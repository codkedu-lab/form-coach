/* analyzer.js — turns measurements into reps, warnings and a score.
 *
 * Rep counting uses two thresholds with a gap between them, so a wobble at the
 * turnaround cannot double-count. After a rep is counted we keep watching for a
 * short settle window, which is how we can tell whether you actually finished
 * the movement at the top.
 *
 * Which checks run depends on where your phone is standing: a camera at your
 * side cannot see your knees caving in, so that check is simply not applied
 * rather than guessed at.
 */

import { Smoother } from './geom.js';
import { Metrics } from './metrics.js';
import { checksFor } from './catalog.js';

const SETTLE_MS = 450;
const FAULT_SHARE = 0.25;
const MIN_FAULT_FRAMES = 5;
const MIN_REP_MS = 320;
const VIS_THRESHOLD = 0.55;
const CALIBRATION_FRAMES = 24;   // about 0.8 s of watching you stand there

export class Analyzer {
  constructor(entry) {
    this.entry = entry;                      // a catalog entry
    this.pattern = entry.pattern;
    this.smoother = new Smoother(0.55);
    this.metrics = new Metrics();
    this.checkCache = {};
    this.reset();
  }

  reset() {
    this.smoother.reset();
    this.metrics.reset();
    this.phase = 'up';
    this.reps = 0;
    this.repLog = [];
    this.pending = null;
    this.current = null;
    this.holdMs = 0;
    this.holdGood = 0;
    this.holdTotal = 0;
    this.lastT = null;
    this.viewSeen = null;
    this.viewWarned = false;
    this.lastMetrics = null;
    this.ref = null;             // your own standing/top value, measured live
    this.calFrames = 0;
  }

  /* Some measurements are distances, not angles, so they depend on how long
   * your legs and arms are. Rather than assume average proportions we watch
   * you for the first second and scale every threshold to YOUR body. */
  get calibrated() {
    const cfg = this.pattern.rep;
    if (!cfg || !cfg.relative) return true;
    return this.calFrames >= CALIBRATION_FRAMES && this.ref != null;
  }

  thresholds() {
    const cfg = this.pattern.rep;
    if (!cfg) return null;
    if (!cfg.relative) return { down: cfg.downBelow, up: cfg.upAbove };
    if (this.ref == null) return null;
    return { down: this.ref * cfg.downBelow, up: this.ref * cfg.upAbove };
  }

  /* Only the checks that make sense from where the camera is standing. */
  checks(view) {
    const key = view || 'any';
    if (!this.checkCache[key]) this.checkCache[key] = checksFor(this.entry, view);
    return this.checkCache[key];
  }

  /* Is the camera in the right place, and are you fully in shot?
   * Returns the single most useful thing to say, or null if all is well. */
  framing(m) {
    const want = this.entry.view;
    if (!m.fullBody) {
      if (!m.feetInFrame && !m.headInFrame) return { level: 'setup', text: 'Step back — I need your whole body in shot, head to feet.' };
      if (!m.feetInFrame) return { level: 'setup', text: 'I cannot see your feet. Step back, or tilt the phone down.' };
      if (!m.headInFrame) return { level: 'setup', text: 'I cannot see your head. Step back, or tilt the phone up.' };
    }
    if (m.torsoLen != null && m.torsoLen < 0.07) {
      return { level: 'setup', text: 'You are too far away. Come a couple of steps closer.' };
    }
    if (m.bodyHeightFrac != null && m.bodyHeightFrac > 0.97) {
      return { level: 'setup', text: 'Too close — step back until there is space above your head.' };
    }
    if (want && m.view && m.view !== 'unclear' && m.viewConfidence > 0.7) {
      const ok = want === m.view
        || (this.pattern?.camera.also || []).includes(m.view);
      if (!ok) {
        const how = want === 'side'
          ? 'Turn so your side faces the phone.'
          : want === 'front' ? 'Turn to face the phone.' : 'Turn so your back faces the phone.';
        return { level: 'view', text: `${how} ${this.pattern.camera.why}` };
      }
    }
    return null;
  }

  /* lms: raw landmarks. aspect: videoWidth / videoHeight. tMs: milliseconds. */
  update(landmarks, aspect, tMs) {
    const dt = this.lastT == null ? 0 : Math.max(0, Math.min(250, tMs - this.lastT));
    this.lastT = tMs;

    if (!landmarks || landmarks.length < 33) {
      this.smoother.reset();
      return this.out({ ok: false, guidance: { level: 'setup', text: 'Step into frame so I can see you.' } });
    }

    const lms = this.smoother.push(landmarks);
    const m = this.metrics.compute(lms, aspect);
    // Share the body-size reference BEFORE any check runs, or every rule that
    // scales to your proportions silently sees nothing and never fires.
    m.repRef = this.ref;
    this.lastMetrics = m;
    this.viewSeen = m.view;

    if (m.visBody < VIS_THRESHOLD) {
      return this.out({ ok: false, lms, metrics: m,
        guidance: { level: 'setup', text: 'I am losing track of you. More light, or a plainer background behind you.' } });
    }

    const frame = this.framing(m);
    const active = this.frameFaults(m);

    if (this.pattern.type === 'hold') return this.updateHold(m, active, dt, lms, frame);
    return this.updateReps(m, active, dt, lms, tMs, frame);
  }

  frameFaults(m) {
    const out = [];
    for (const c of this.checks(m.view)) {
      if (c.when !== 'frame') continue;
      if (c.active && !c.active(m)) continue;
      let bad = false;
      try { bad = !!c.test(m); } catch { bad = false; }
      if (bad) out.push(c);
    }
    // Worst first, so the one we shout about is the one that matters.
    const rank = { danger: 0, fault: 1, tip: 2 };
    out.sort((a, b) => rank[a.severity] - rank[b.severity]);
    return out;
  }

  updateHold(m, active, dt, lms, frame) {
    const counting = !frame || frame.level === 'view';
    if (counting) {
      this.holdMs += dt;
      this.holdTotal += dt;
      if (!active.length) this.holdGood += dt;
      else if (!active.some((c) => c.severity !== 'tip')) this.holdGood += dt * 0.6;
    }
    const score = this.holdTotal > 0 ? Math.round((this.holdGood / this.holdTotal) * 100) : null;
    return this.out({ ok: true, metrics: m, lms, activeFaults: active, guidance: frame,
                      holdMs: this.holdMs, formScore: score });
  }

  updateReps(m, active, dt, lms, tMs, frame) {
    const cfg = this.pattern.rep;
    const v = m[cfg.metric];
    let newRep = null;

    // Learn this person's own range before judging anything against it.
    if (cfg.relative && v != null && isFinite(v)) {
      this.calFrames++;
      if (this.ref == null || v > this.ref) this.ref = v;
      m.repRef = this.ref;
    }
    const th = this.thresholds();
    if (!th || !this.calibrated) {
      return this.out({ ok: true, metrics: m, lms, activeFaults: active,
        guidance: frame || { level: 'setup', text: 'Stand still for a second so I can size you up…' },
        formScore: this.averageScore() });
    }

    if (this.pending) {
      this.trackTop(this.pending, m, cfg.metric);
      if (tMs - this.pending.countedAt >= SETTLE_MS) {
        newRep = this.finalize(this.pending);
        this.pending = null;
      }
    }

    if (v != null && isFinite(v)) {
      if (this.phase === 'up' && v < th.down) {
        this.phase = 'down';
        this.current = { startedAt: tMs, frames: 0, min: {}, max: {},
                         topMax: -Infinity, faultFrames: {}, activeFrames: {},
                         bottomAt: tMs, view: m.view };
      } else if (this.phase === 'down' && v > th.up) {
        this.phase = 'up';
        if (this.current && tMs - this.current.startedAt >= MIN_REP_MS) {
          this.reps += 1;
          this.current.countedAt = tMs;
          this.current.durationMs = tMs - this.current.startedAt;
          this.current.index = this.reps;
          if (this.pending) newRep = this.finalize(this.pending);
          this.pending = this.current;
        }
        this.current = null;
      }
    }

    const rec = this.current || this.pending;
    if (rec) {
      rec.frames++;
      for (const [k, val] of Object.entries(m)) {
        if (typeof val !== 'number' || !isFinite(val)) continue;
        if (rec.min[k] == null || val < rec.min[k]) rec.min[k] = val;
        if (rec.max[k] == null || val > rec.max[k]) rec.max[k] = val;
      }
      this.trackTop(rec, m, cfg.metric);
      for (const c of this.checks(m.view)) {
        if (c.when !== 'frame') continue;
        if (c.active && !c.active(m)) continue;
        rec.activeFrames[c.id] = (rec.activeFrames[c.id] || 0) + 1;
        if (active.includes(c)) rec.faultFrames[c.id] = (rec.faultFrames[c.id] || 0) + 1;
      }
    }

    return this.out({ ok: true, metrics: m, lms, activeFaults: active, newRep,
                      guidance: frame, formScore: this.averageScore() });
  }

  /* The finish of the rep: only record the peak once we are clearly on the way
   * back, so the starting position is not mistaken for the finish. */
  trackTop(rec, m, metric) {
    const v = m[metric];
    if (v == null || !isFinite(v)) return;
    const bottom = rec.min[metric];
    const th = this.thresholds();
    const span = th ? Math.abs(th.up - th.down) * 0.35 : 4;
    if (bottom != null && v >= bottom + Math.max(4, span)) {
      if (v > rec.topMax) rec.topMax = v;
    }
  }

  finalize(rec) {
    const cfg = this.pattern.rep;
    const max = { ...rec.max };
    if (rec.topMax > -Infinity) max[cfg.metric] = rec.topMax;
    const summary = { min: rec.min, max, frames: rec.frames, durationMs: rec.durationMs,
                      view: rec.view, ref: this.ref ?? 1 };

    const faults = [];
    let penalty = 0;
    for (const c of this.checks(rec.view)) {
      let bad = false;
      if (c.when === 'rep') {
        try { bad = !!c.test(summary); } catch { bad = false; }
      } else {
        const act = rec.activeFrames[c.id] || 0;
        const bf = rec.faultFrames[c.id] || 0;
        bad = act >= MIN_FAULT_FRAMES && bf / act > FAULT_SHARE;
      }
      if (bad) {
        faults.push({ id: c.id, cue: c.cue, fix: c.fix, severity: c.severity,
                      approximate: !!c.approximate });
        penalty += c.penalty ?? 15;
      }
    }

    const rank = { danger: 0, fault: 1, tip: 2 };
    faults.sort((a, b) => rank[a.severity] - rank[b.severity]);

    const d = this.pattern.depth;
    const depthVal = d ? (d.higherIsBetter ? rec.max[d.metric] : rec.min[d.metric]) : null;
    const rep = {
      index: rec.index,
      score: Math.max(0, Math.min(100, 100 - penalty)),
      faults,
      depth: depthVal == null ? null : Math.round(depthVal),
      durationMs: Math.round(rec.durationMs || 0),
      view: rec.view,
    };
    this.repLog.push(rep);
    return rep;
  }

  averageScore() {
    if (!this.repLog.length) return null;
    return Math.round(this.repLog.reduce((a, r) => a + r.score, 0) / this.repLog.length);
  }

  /* What to tell them afterwards, worst problem first. */
  coaching() {
    const tally = new Map();
    for (const r of this.repLog) {
      for (const f of r.faults) {
        const cur = tally.get(f.id) || { ...f, count: 0 };
        cur.count++;
        tally.set(f.id, cur);
      }
    }
    const rank = { danger: 0, fault: 1, tip: 2 };
    return [...tally.values()].sort((a, b) =>
      rank[a.severity] - rank[b.severity] || b.count - a.count);
  }

  out(o) {
    return {
      ok: false, guidance: null, metrics: null, lms: null, activeFaults: [],
      newRep: null, reps: this.reps, holdMs: this.holdMs,
      formScore: this.pattern.type === 'hold'
        ? (this.holdTotal > 0 ? Math.round((this.holdGood / this.holdTotal) * 100) : null)
        : this.averageScore(),
      phase: this.phase, view: this.viewSeen,
      ...o,
    };
  }
}
