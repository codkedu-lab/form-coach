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

import { Smoother, Wobble } from './geom.js';
import { AREAS } from './patterns.js';
import { Metrics } from './metrics.js';
import { checksFor } from './catalog.js';

const SETTLE_MS = 450;
const FAULT_SHARE = 0.25;
const MIN_FAULT_FRAMES = 3;
const MIN_REP_MS = 320;
const VIS_THRESHOLD = 0.5;
const STILL_MS = 900;         // hold still this long and the set begins
const ARM_ANYWAY_MS = 7000;   // …or it begins anyway after this long in position
const LOST_MS = 1500;         // out of shot this long and a half-done rep is dropped
const DANGER_CAP = 59;        // a rep with a red warning can never score well

/* What each severity takes off the score of the body area it belongs to. */
const AREA_LOSS = { danger: 70, fault: 45, tip: 15 };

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
    this.ref = null;             // your own standing/top value, measured live
    this.armed = false;
    this.goodSince = null;
    this.stillX = new Wobble(STILL_MS); this.stillY = new Wobble(STILL_MS);
    this.stillH = new Wobble(STILL_MS);
    this.lostSince = null;
    this.holdFaults = {};
    this.areaFrames = {};        // for holds: ms watched and ms good, per area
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
    const gone = this.entry.needs.filter((r) => m.seen[r] < VIS_THRESHOLD);
    if (gone.length) {
      const text = gone.length >= 3 ? 'Step back — I cannot see enough of you.'
        : gone.includes('feet') ? 'I cannot see your feet. Step back, or tilt the phone down.'
        : gone.includes('hands') || gone.includes('elbows') ? 'I cannot see your hands. Step back, or raise the phone.'
        : `I cannot see your ${gone.join(' or ')}. Step back, or move the phone.`;
      return { level: 'setup', text };
    }
    if (m.torsoLen != null && m.torsoLen < 0.07) {
      return { level: 'setup', text: 'You are too far away. Come a couple of steps closer.' };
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
    const m = this.metrics.compute(lms, aspect, tMs);
    // Share the body-size reference BEFORE any check runs, or every rule that
    // scales to your proportions silently sees nothing and never fires.
    m.repRef = this.ref;
    this.viewSeen = m.view;

    const frame = this.framing(m);

    // Not properly in shot: judge nothing and count nothing. This is also what
    // stops you walking to and from the phone being counted as reps.
    if (frame && frame.level === 'setup') {
      this.lostSince ??= tMs;
      if (tMs - this.lostSince > LOST_MS) { this.current = null; this.phase = 'up'; }
      if (!this.armed) { this.goodSince = null; this.stillX.reset(); this.stillY.reset(); this.stillH.reset(); }
      return this.out({ ok: false, lms, metrics: m, guidance: frame });
    }
    this.lostSince = null;

    // Hands-free start: get into position, hold still for a moment, and it goes.
    let started = false;
    if (!this.armed) {
      this.goodSince ??= tMs;
      this.stillX.push(m.bodyX, tMs); this.stillY.push(m.bodyY, tMs); this.stillH.push(m.handHeight, tMs);
      const waited = tMs - this.goodSince;
      const still = waited >= STILL_MS && this.stillX.range() < 0.12 * m.torsoLen
        && this.stillY.range() < 0.12 * m.torsoLen && this.stillH.range() < 0.2;
      if (still || waited > ARM_ANYWAY_MS || this.entry.patternId === 'carry') { this.armed = started = true; }
      else {
        return this.out({ ok: false, lms, metrics: m,
          guidance: frame || { level: 'setup', text: 'Get into position and hold still for a second…' } });
      }
    }

    const active = this.frameFaults(m);
    const res = this.pattern.type === 'hold' ? this.updateHold(m, active, dt, lms, frame)
      : this.updateReps(m, active, dt, lms, tMs, frame);
    res.started = started;
    return res;
  }

  frameFaults(m) {
    const out = [];
    for (const c of this.checks(m.view)) {
      if (c.when !== 'frame') continue;
      if (c.region && m.seen[c.region] < VIS_THRESHOLD) continue;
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
      const watched = new Set(this.checks(m.view).map((c) => c.area));
      for (const a of watched) {
        const rec = (this.areaFrames[a] ||= { ms: 0, bad: 0 });
        rec.ms += dt;
        const worst = active.find((c) => c.area === a);
        if (worst) rec.bad += dt * (AREA_LOSS[worst.severity] / 100);
      }
      for (const c of active) this.holdFaults[c.id] = { c, ms: (this.holdFaults[c.id]?.ms || 0) + dt };
    }
    const score = this.holdTotal > 0 ? Math.round((this.holdGood / this.holdTotal) * 100) : null;
    return this.out({ ok: true, metrics: m, lms, activeFaults: active, guidance: frame,
                      holdMs: this.holdMs, formScore: score });
  }

  updateReps(m, active, dt, lms, tMs, frame) {
    const cfg = this.pattern.rep;
    const v = m[cfg.metric];
    let newRep = null;

    // Learn this person's own standing height before judging depth against it.
    if (cfg.relative && v != null && isFinite(v) && (this.ref == null || v > this.ref)) this.ref = v;
    m.repRef = this.ref;
    const th = this.thresholds();
    if (!th) return this.out({ ok: true, metrics: m, lms, activeFaults: active, guidance: frame });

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
                         topMax: -Infinity, faultFrames: {}, activeFrames: {}, areaSeen: {},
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
        if (c.when !== 'frame') { rec.areaSeen[c.area] = (rec.areaSeen[c.area] || 0) + 1; continue; }
        if (c.region && m.seen[c.region] < VIS_THRESHOLD) continue;
        rec.areaSeen[c.area] = (rec.areaSeen[c.area] || 0) + 1;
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
        faults.push({ id: c.id, cue: c.cue, fix: c.fix, severity: c.severity, area: c.area,
                      approximate: !!c.approximate });
        penalty += c.penalty ?? 15;
      }
    }

    const rank = { danger: 0, fault: 1, tip: 2 };
    faults.sort((a, b) => rank[a.severity] - rank[b.severity]);

    const d = this.pattern.depth;
    const depthVal = d ? (d.higherIsBetter ? rec.max[d.metric] : rec.min[d.metric]) : null;
    let score = Math.max(0, 100 - penalty);
    if (faults.some((f) => f.severity === 'danger')) score = Math.min(score, DANGER_CAP);

    // The same rep, split by part of the body. An area with no check that works
    // from this camera angle is left out, not given a free 100.
    const areas = {};
    for (const a of Object.keys(rec.areaSeen)) areas[a] = 100;
    for (const f of faults) areas[f.area] = Math.max(0, (areas[f.area] ?? 100) - AREA_LOSS[f.severity]);

    const rep = {
      index: rec.index, areas,
      score,
      faults,
      depth: depthVal == null ? null : Math.round(depthVal),
      durationMs: Math.round(rec.durationMs || 0),
      view: rec.view,
    };
    this.repLog.push(rep);
    return rep;
  }

  /* Call when the set ends, so the very last rep is judged too. */
  finish() {
    if (this.pending) { this.finalize(this.pending); this.pending = null; }
  }

  averageScore() {
    if (!this.repLog.length) return null;
    return Math.round(this.repLog.reduce((a, r) => a + r.score, 0) / this.repLog.length);
  }

  /* The posture report: one score per part of the body, plus what was not
   * visible from where the camera stood. */
  posture() {
    const out = {};
    for (const a of Object.keys(AREAS)) {
      if (this.pattern.type === 'hold') {
        const r = this.areaFrames[a];
        out[a] = r && r.ms > 0 ? Math.round(100 * (1 - r.bad / r.ms)) : null;
      } else {
        const v = this.repLog.map((r) => r.areas[a]).filter((x) => x != null);
        out[a] = v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : null;
      }
    }
    return out;
  }

  /* What to tell them afterwards, worst problem first. */
  coaching() {
    const tally = new Map();
    // For a hold, count seconds spent in the fault instead of reps.
    for (const { c, ms } of Object.values(this.holdFaults)) {
      if (ms >= 1000) tally.set(c.id, { id: c.id, cue: c.cue, fix: c.fix, severity: c.severity, area: c.area, count: Math.round(ms / 1000), unit: 's' });
    }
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
      phase: this.phase, view: this.viewSeen, armed: this.armed, started: false,
      ...o,
    };
  }
}
