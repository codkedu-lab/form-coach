/* analyzer.js — turns measurements into reps, warnings and a score.
 *
 * Counting follows the movement itself: every measurement that rises and falls
 * by enough is a swing, and one swing in the working direction is one rep. No
 * fixed "bottom" or "top" angle is needed, so it works for short and tall
 * people, from different camera angles and with alternating arms. It was checked
 * against sets whose reps were counted by people (see test/README.md).
 *
 * Which checks run depends on where the camera is: a camera at your side cannot
 * see your knees caving in, so that check is not applied rather than guessed.
 */

import { Smoother, Wobble } from './geom.js';
import { AREAS, CAM } from './patterns.js';
import { Metrics } from './metrics.js';
import { checksFor } from './catalog.js';

const IDLE_MS = 900;          // no new high or low for this long = the rep is over
const KEEP_MS = 12000;        // how much recent movement is kept for judging
const FAULT_SHARE = 0.25;     // a fault counts if it held for 25% of the rep
const MIN_FAULT_FRAMES = 3;
const VIS_THRESHOLD = 0.5;
const STILL_MS = 900;         // hold still this long and the set begins
const ARM_ANYWAY_MS = 5000;   // …or it begins anyway after this long in position
const LOST_MS = 1500;         // out of shot this long and a half-done rep is dropped
const DANGER_CAP = 59;        // a rep with a red warning can never score well

/* What each severity takes off the score of the body area it belongs to. */
const AREA_LOSS = { danger: 70, fault: 45, tip: 15 };

export class Analyzer {
  constructor(entry) {
    this.entry = entry;                      // a catalog entry
    this.pattern = entry.pattern;
    this.smoother = new Smoother();
    this.metrics = new Metrics();
    this.checkCache = {};
    this.reset();
  }

  reset() {
    this.smoother.reset();
    this.metrics.reset();
    this.reps = 0;
    this.repLog = [];
    this.frames = [];            // recent frames, for judging a finished rep
    this.swing = null;           // see countSwings()
    this.last3 = [];
    this.open = null;            // a counted rep that has not been judged yet
    this.waiting = [];           // what you did before it was sure you had begun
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
    // Seen end-on (a push-up from the front) the trunk looks tiny, so go by size overall.
    if (m.bodySize != null && m.bodySize < 0.07) {
      return { level: 'setup', text: 'You are too far away. Come a couple of steps closer.' };
    }
    if (want && m.view && m.view !== 'unclear' && m.viewConfidence > 0.7) {
      const ok = [want, this.pattern.camera.best, ...this.pattern.camera.also].includes(m.view);
      if (!ok) {
        const how = want === 'side'
          ? 'Turn so your side faces the phone.'
          : want === 'front' ? 'Turn to face the phone.' : 'Turn so your back faces the phone.';
        return { level: 'view', text: `${how} ${want === this.pattern.camera.best ? this.pattern.camera.why : CAM[want].why}` };
      }
    }
    return null;
  }

  /* lms: raw landmarks. aspect: videoWidth / videoHeight. tMs: milliseconds. */
  update(landmarks, aspect, tMs) {
    const dt = this.lastT == null ? 0 : Math.max(0, Math.min(250, tMs - this.lastT));
    this.lastT = tMs;

    if (!landmarks || landmarks.length < 33) {
      this.raw = null;
      this.smoother.reset();
      return this.out({ ok: false, guidance: { level: 'setup', text: 'Step into frame so I can see you.' } });
    }

    this.raw = landmarks;      // drawn as it is; only the judging uses the smoothed copy
    const lms = this.smoother.push(landmarks, dt);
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
      if (tMs - this.lostSince > LOST_MS) { this.judgeOpen(tMs); this.swing = null; this.waiting = []; }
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
      if (still || this.entry.patternId === 'carry') { this.armed = started = true; }
      else if (waited > ARM_ANYWAY_MS) {
        // You never stood still because you were already training. Go back over
        // those seconds so the first reps are not lost.
        this.armed = started = true;
        if (this.pattern.type !== 'hold') for (const w of this.waiting) this.updateReps(w.m, w.t);
      } else {
        this.waiting.push({ m, t: tMs });
        return this.out({ ok: false, lms, metrics: m,
          guidance: frame || { level: 'setup', text: 'Get into position and hold still for a second…' } });
      }
    }

    if (this.pattern.type === 'hold') {
      return { ...this.updateHold(m, this.frameFaults(m), dt, lms, frame), started };
    }
    const { active, newRep } = this.updateReps(m, tMs);
    return this.out({ ok: true, metrics: m, lms, activeFaults: active, newRep, guidance: frame,
                      formScore: this.averageScore(), started });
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

  /* One frame of a rep exercise. Returns the live faults, and a rep if one was
   * just finished and judged. */
  updateReps(m, t) {
    const cfg = this.pattern.rep;
    const v = m[cfg.metric];
    // Learn this person's own standing height before judging depth against it.
    if (cfg.relative && v != null && isFinite(v) && (this.ref == null || v > this.ref)) this.ref = v;
    m.repRef = this.ref;

    const active = this.frameFaults(m);
    const watched = [], areas = new Set();
    for (const c of this.checks(m.view)) {
      if (c.region && m.seen[c.region] < VIS_THRESHOLD) continue;
      areas.add(c.area);
      if (c.when === 'frame' && (!c.active || c.active(m))) watched.push(c.id);
    }
    this.frames.push({ t, v, m, watched, areas, bad: active.map((c) => c.id) });
    while (this.frames.length && t - this.frames[0].t > KEEP_MS) this.frames.shift();

    const before = this.repLog.length;
    // The middle of the last three readings: one bad frame must never be a rep.
    if (v != null && isFinite(v)) {
      this.last3.push(v); if (this.last3.length > 3) this.last3.shift();
      this.countSwings([...this.last3].sort((a, b) => a - b)[this.last3.length >> 1], t);
    }
    if (this.open && t - this.swing.extT > IDLE_MS) this.judgeOpen(t);
    return { active, newRep: this.repLog.length > before ? this.repLog[this.repLog.length - 1] : null };
  }

  /* Follow the measurement up and down. A turn is only believed once it has come
   * back by `need`, which is what keeps wobbles from counting. */
  countSwings(v, t) {
    const cfg = this.pattern.rep;
    if (!this.swing) { this.swing = { dir: 0, lo: v, hi: v, loT: t, hiT: t, ext: v, extT: t, amps: [], pivots: [] }; return; }
    const s = this.swing;
    const usual = s.amps.length ? [...s.amps].sort((a, b) => a - b)[s.amps.length >> 1] : 0;
    const need = Math.max(cfg.minSwing, usual * 0.4);

    if (s.dir === 0) {
      if (v < s.lo) { s.lo = v; s.loT = t; }
      if (v > s.hi) { s.hi = v; s.hiT = t; }
      if (v - s.lo >= need && v >= s.hi) this.turn(1, s.lo, s.loT, v, t);
      else if (s.hi - v >= need && v <= s.lo) this.turn(-1, s.hi, s.hiT, v, t);
      return;
    }
    const further = s.dir > 0 ? v > s.ext : v < s.ext;
    if (further) {
      if (Math.abs(v - s.ext) > cfg.minSwing * 0.04) s.extT = t;   // ignore tiny drift when timing the end
      s.ext = v;
    } else if (Math.abs(v - s.ext) >= need) this.turn(-s.dir, s.ext, s.extT, v, t);
  }

  /* A new swing has been confirmed, starting from the turning point `from`. */
  turn(dir, from, fromT, v, t) {
    const s = this.swing;
    this.judgeOpen(t);
    const last = s.pivots[s.pivots.length - 1];
    if (last) { s.amps.push(Math.abs(from - last.v)); if (s.amps.length > 6) s.amps.shift(); }
    s.pivots.push({ v: from, t: fromT });
    if (s.pivots.length > 3) s.pivots.shift();
    s.dir = dir; s.ext = v; s.extT = t;
    if (dir === (this.pattern.rep.count === 'down' ? -1 : 1)) {
      this.reps += 1;
      this.open = { index: this.reps, from, fromT, prev: s.pivots[s.pivots.length - 2] || null };
    }
  }

  /* Judge the counted rep, using every frame from the start of the movement
   * into the turning point, through to where it ended. */
  judgeOpen(t) {
    const rec = this.open;
    if (!rec) return;
    this.open = null;
    const s = this.swing, to = s.ext;
    let startT = rec.prev ? rec.prev.t : rec.fromT;
    if (rec.prev) {   // skip any standing about before the movement began
      const near = Math.abs(rec.prev.v - rec.from) * 0.15;
      for (const f of this.frames) if (f.t > startT && f.t < rec.fromT && Math.abs(f.v - rec.prev.v) <= near) startT = f.t;
    }
    const fr = this.frames.filter((f) => f.t >= startT && f.t <= Math.max(s.extT, rec.fromT) + 150);
    if (!fr.length) return;

    const min = {}, max = {}, watched = {}, bad = {}, areaSeen = {}, views = {};
    for (const f of fr) {
      views[f.m.view] = (views[f.m.view] || 0) + 1;
      for (const [k, x] of Object.entries(f.m)) {
        if (typeof x !== 'number' || !isFinite(x)) continue;
        if (min[k] == null || x < min[k]) min[k] = x;
        if (max[k] == null || x > max[k]) max[k] = x;
      }
      for (const id of f.watched) watched[id] = (watched[id] || 0) + 1;
      for (const id of f.bad) bad[id] = (bad[id] || 0) + 1;
      for (const a of f.areas) areaSeen[a] = (areaSeen[a] || 0) + 1;
    }
    const metric = this.pattern.rep.metric;
    min[metric] = Math.min(rec.from, to); max[metric] = Math.max(rec.from, to);
    const view = Object.entries(views).sort((a, b) => b[1] - a[1])[0][0];
    const summary = { min, max, view, ref: this.ref ?? 1 };

    const faults = [];
    let penalty = 0;
    for (const c of this.checks(view)) {
      let wrong = false;
      if (c.when === 'rep') { try { wrong = !!c.test(summary); } catch { wrong = false; } }
      else wrong = (bad[c.id] || 0) >= MIN_FAULT_FRAMES && bad[c.id] / watched[c.id] > FAULT_SHARE;
      if (!wrong) continue;
      faults.push({ id: c.id, cue: c.cue, fix: c.fix, severity: c.severity, area: c.area, approximate: !!c.approximate });
      penalty += c.penalty ?? 15;
    }
    const rank = { danger: 0, fault: 1, tip: 2 };
    faults.sort((a, b) => rank[a.severity] - rank[b.severity]);

    let score = Math.max(0, 100 - penalty);
    if (faults.some((f) => f.severity === 'danger')) score = Math.min(score, DANGER_CAP);

    // The same rep, split by part of the body. An area with no check that works
    // from this camera angle is left out, not given a free 100.
    const areas = {};
    for (const [a, n] of Object.entries(areaSeen)) if (n > fr.length / 2) areas[a] = 100;
    for (const f of faults) areas[f.area] = Math.max(0, (areas[f.area] ?? 100) - AREA_LOSS[f.severity]);

    // Trunk against shin at the deepest point: which one leans more decides
    // whether the thighs or the hips do more of the work.
    let quad = null;
    if (['squat', 'lunge'].includes(this.pattern.id) && view === 'side') {
      const low = fr.reduce((a, f) => (f.v != null && (a == null || f.v < a.v) ? f : a), null);
      if (low && low.m.seen.feet >= VIS_THRESHOLD && low.m.shinTilt != null) quad = Math.round(low.m.shinTilt - low.m.torsoTilt);
    }

    const d = this.pattern.depth;
    const depth = d ? (d.higherIsBetter ? max[d.metric] : min[d.metric]) : null;
    this.repLog.push({ index: rec.index, score, areas, faults, depth: depth == null ? null : Math.round(depth * 100) / 100,
      durationMs: Math.round(s.extT - startT), view, quad });
  }

  /* Call when the set ends, so the very last rep is judged too. */
  finish() { this.judgeOpen(this.lastT); }

  /* Average over the set, or null when it could not be seen. */
  quadLean() {
    const v = this.repLog.map((r) => r.quad).filter((x) => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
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
      ok: false, guidance: null, metrics: null, lms: null, raw: this.raw, activeFaults: [],
      newRep: null, reps: this.reps, holdMs: this.holdMs,
      formScore: this.pattern.type === 'hold'
        ? (this.holdTotal > 0 ? Math.round((this.holdGood / this.holdTotal) * 100) : null)
        : this.averageScore(),
      view: this.viewSeen, armed: this.armed, started: false,
      ...o,
    };
  }
}
