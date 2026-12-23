/* analyzer.js — turns a stream of body points into reps, faults and a score.
 *
 * Rep counting uses two thresholds with a gap between them (hysteresis), so a
 * small wobble at the turnaround cannot double-count. After a rep is counted we
 * keep watching for a short "settle" window, which is how we can tell whether
 * you actually finished the movement at the top.
 */

import { L, pt, avgVis, Smoother, Wobble } from './geom.js';

const SETTLE_MS = 450;        // keep judging the top of the rep for this long
const FAULT_SHARE = 0.25;     // a frame-fault counts if it held for 25% of the rep
const MIN_FAULT_FRAMES = 5;
const VIS_THRESHOLD = 0.55;
const MIN_REP_MS = 350;       // ignore anything faster than this — it is noise

export class Analyzer {
  constructor(exercise) {
    this.ex = exercise;
    this.smoother = new Smoother(0.55);
    this.wobbles = {};
    this.reset();
  }

  reset() {
    this.smoother.reset();
    for (const w of Object.values(this.wobbles)) w.reset();
    this.phase = 'up';
    this.reps = 0;
    this.repLog = [];
    this.pending = null;
    this.current = null;
    this.holdMs = 0;
    this.holdGood = 0;
    this.holdTotal = 0;
    this.lastT = null;
    this.side = 'L';
    this.sideHold = 0;
  }

  /* Choose whichever side of the body the camera can see better, and stick with
   * it for a moment so the readout does not flicker between left and right. */
  pickSide(lms) {
    const score = (keys) => avgVis(lms, keys);
    const lv = score([L.L_SHOULDER, L.L_ELBOW, L.L_WRIST, L.L_HIP, L.L_KNEE, L.L_ANKLE]);
    const rv = score([L.R_SHOULDER, L.R_ELBOW, L.R_WRIST, L.R_HIP, L.R_KNEE, L.R_ANKLE]);
    const want = rv > lv + 0.06 ? 'R' : lv > rv + 0.06 ? 'L' : this.side;
    if (want === this.side) { this.sideHold = 0; return; }
    if (++this.sideHold > 10) { this.side = want; this.sideHold = 0; }
  }

  helpers(lms, aspect) {
    const side = this.side;
    const self = this;
    const get = (name, s) => pt(lms, L[`${s}_${name}`], aspect);
    const sl = get('SHOULDER', 'L'), sr = get('SHOULDER', 'R');
    const shoulderWidth = sl && sr ? Math.abs(sl.x - sr.x) : 0.2;
    return {
      aspect,
      shoulderWidth,
      lms,
      side,
      p: (name) => get(name, side),
      both: (name) => [get(name, 'L'), get(name, 'R')],
      pt: (idx) => pt(lms, idx, aspect),
      wobble: (name) => (self.wobbles[name] ? self.wobbles[name].range() : null),
    };
  }

  /* landmarks: array of 33 points, or null when nobody is in frame.
   * aspect: video width / height. tMs: timestamp in milliseconds. */
  update(landmarks, aspect, tMs) {
    const dt = this.lastT == null ? 0 : Math.max(0, Math.min(250, tMs - this.lastT));
    this.lastT = tMs;

    if (!landmarks || landmarks.length < 33) {
      this.smoother.reset();
      return this.out({ ok: false, guidance: 'Step into frame so I can see you.' });
    }

    const lms = this.smoother.push(landmarks);
    this.pickSide(lms);

    const vis = avgVis(lms, this.ex.required);
    if (vis < VIS_THRESHOLD) {
      return this.out({
        ok: false,
        guidance: this.ex.view === 'side'
          ? 'Step back and turn side-on — I need your whole body in frame.'
          : 'Step back — I need your whole body in frame.',
      });
    }

    const h = this.helpers(lms, aspect);
    const m = this.ex.metrics(h);

    // Feed this frame's numbers into the wobble windows, for swing detection.
    for (const [k, v] of Object.entries(m)) {
      if (typeof v !== 'number' || !isFinite(v)) continue;
      if (!this.wobbles[k]) this.wobbles[k] = new Wobble(20);
      this.wobbles[k].push(v);
    }

    const activeFaults = this.frameFaults(m);

    if (this.ex.type === 'hold') return this.updateHold(m, activeFaults, dt, lms);
    return this.updateReps(m, activeFaults, dt, lms, tMs);
  }

  frameFaults(m) {
    const out = [];
    for (const c of this.ex.checks) {
      if (c.when !== 'frame') continue;
      if (c.active && !c.active(m)) continue;
      let bad = false;
      try { bad = !!c.test(m); } catch { bad = false; }
      if (bad) out.push(c);
    }
    return out;
  }

  updateHold(m, activeFaults, dt, lms) {
    this.holdMs += dt;
    this.holdTotal += dt;
    if (!activeFaults.length) this.holdGood += dt;
    const score = this.holdTotal > 0 ? Math.round((this.holdGood / this.holdTotal) * 100) : 100;
    return this.out({ ok: true, metrics: m, lms, activeFaults, holdMs: this.holdMs, formScore: score });
  }

  updateReps(m, activeFaults, dt, lms, tMs) {
    const cfg = this.ex.rep;
    const v = m[cfg.metric];
    let newRep = null;

    // Finish judging the top of the previous rep.
    if (this.pending) {
      this.trackMax(this.pending, m, cfg.metric);
      if (tMs - this.pending.countedAt >= SETTLE_MS) {
        newRep = this.finalizeRep(this.pending);
        this.pending = null;
      }
    }

    if (v != null && isFinite(v)) {
      if (this.phase === 'up' && v < cfg.downBelow) {
        // Descent begins — open a new rep record.
        this.phase = 'down';
        this.current = {
          startedAt: tMs,
          frames: 0,
          min: {},
          max: {},
          ascentMax: -Infinity,
          faultFrames: {},
          activeFrames: {},
        };
      } else if (this.phase === 'down' && v > cfg.upAbove) {
        // Came back up — the rep counts now, form verdict follows after settling.
        this.phase = 'up';
        if (this.current && tMs - this.current.startedAt >= MIN_REP_MS) {
          this.reps += 1;
          this.current.countedAt = tMs;
          this.current.durationMs = tMs - this.current.startedAt;
          this.current.index = this.reps;
          if (this.pending) { newRep = this.finalizeRep(this.pending); }
          this.pending = this.current;
        }
        this.current = null;
      }
    }

    // Accumulate this frame into whichever rep is open.
    const rec = this.current || this.pending;
    if (rec) {
      rec.frames++;
      for (const [k, val] of Object.entries(m)) {
        if (typeof val !== 'number' || !isFinite(val)) continue;
        if (rec.min[k] == null || val < rec.min[k]) rec.min[k] = val;
        if (rec.max[k] == null || val > rec.max[k]) rec.max[k] = val;
      }
      this.trackMax(rec, m, cfg.metric);
      for (const c of this.ex.checks) {
        if (c.when !== 'frame') continue;
        if (c.active && !c.active(m)) continue;
        rec.activeFrames[c.id] = (rec.activeFrames[c.id] || 0) + 1;
        if (activeFaults.includes(c)) rec.faultFrames[c.id] = (rec.faultFrames[c.id] || 0) + 1;
      }
    }

    return this.out({
      ok: true, metrics: m, lms, activeFaults, newRep,
      formScore: this.averageScore(),
    });
  }

  /* The top of the rep: only start recording the peak once we are clearly on
   * the way back up, so the starting position does not count as the finish. */
  trackMax(rec, m, metric) {
    const v = m[metric];
    if (v == null || !isFinite(v)) return;
    const bottom = rec.min[metric];
    if (bottom != null && v >= bottom + 8) {
      if (v > rec.ascentMax) rec.ascentMax = v;
    }
  }

  finalizeRep(rec) {
    const cfg = this.ex.rep;
    const max = { ...rec.max };
    if (rec.ascentMax > -Infinity) max[cfg.metric] = rec.ascentMax;
    const summary = { min: rec.min, max, frames: rec.frames, durationMs: rec.durationMs };

    const faults = [];
    let penalty = 0;
    for (const c of this.ex.checks) {
      let bad = false;
      if (c.when === 'rep') {
        try { bad = !!c.test(summary); } catch { bad = false; }
      } else {
        const act = rec.activeFrames[c.id] || 0;
        const bf = rec.faultFrames[c.id] || 0;
        bad = act >= MIN_FAULT_FRAMES && bf / act > FAULT_SHARE;
      }
      if (bad) { faults.push({ id: c.id, cue: c.cue, approximate: !!c.approximate }); penalty += c.penalty ?? 15; }
    }

    const score = Math.max(0, Math.min(100, 100 - penalty));
    const depth = this.ex.depth ? (rec.min[this.ex.depth.metric] ?? null) : null;
    const rep = {
      index: rec.index,
      score,
      faults,
      depth: depth == null ? null : Math.round(depth),
      durationMs: Math.round(rec.durationMs || 0),
    };
    this.repLog.push(rep);
    return rep;
  }

  averageScore() {
    if (!this.repLog.length) return null;
    const s = this.repLog.reduce((a, r) => a + r.score, 0);
    return Math.round(s / this.repLog.length);
  }

  out(o) {
    return {
      ok: false, guidance: null, metrics: null, lms: null, activeFaults: [],
      newRep: null, reps: this.reps, holdMs: this.holdMs,
      formScore: this.ex.type === 'hold'
        ? (this.holdTotal > 0 ? Math.round((this.holdGood / this.holdTotal) * 100) : null)
        : this.averageScore(),
      phase: this.phase, side: this.side,
      ...o,
    };
  }
}
