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
 * From a wrong angle reps are still counted, but they get no form score.
 */

import { Smoother, Wobble } from './geom.js';
import { AREAS } from './patterns.js';
import { Metrics } from './metrics.js';
import { Grip } from './grip.js';
import { SetFinder, lookOf, HALF } from './sets.js';
import { Place } from './place.js';
import { checksFor } from './catalog.js';

const SURE_REPS = 2;          // so many alike and you have clearly begun
const IDLE_MS = 900;          // no new high or low for this long = the rep is over
const KEEP_MS = 12000;        // how much recent movement is kept for judging
const FAULT_SHARE = 0.25;     // a fault counts if it held for 25% of the rep
const MIN_FAULT_FRAMES = 3;
const VIS_THRESHOLD = 0.5;
const STILL_MS = 900;         // hold still this long and the set begins
const ARM_ANYWAY_MS = 5000;   // …or it begins anyway after this long in position
const WRONG_VIEW_MS = 8000;    // at a wrong angle, wait this long for you to turn
const STEP = 0.15;            // your feet went this far (torso units): that was a step
const WAITED_MS = 1500;       // stood ready this long: compare reps by where you set off
const LOST_MS = 1500;         // out of shot this long and a half-done rep is dropped
const MIN_RISE = 0.25;        // on a bar: the shoulders must rise this much (torso units)
const SMALL_PULL = 0.4;       // …less than this (a full pull-up is about 0.7) only counts if you come straight down again
const STAY_MS = 2000;         // up there longer than this: you are standing on something
const JUST_HELD_MS = 2000;    // on a bar: this soon after taking hold…
const CLEAR = 0.75;           // …a pull must be this much of your usual one
const LASTING_MS = 300;       // a form warning must hold this long: one bad frame is not a fault
const RESTING_MS = 5000;      // no movement for this long: between reps nothing is said about form
const DANGER_CAP = 59;        // a rep with a red warning can never score well

/* What each severity takes off the score of the body area it belongs to. */
const AREA_LOSS = { danger: 70, fault: 45, tip: 15 };

export class Analyzer {
  constructor(entry) {
    this.entry = entry;                      // a catalog entry
    this.pattern = entry.pattern;
    this.smoother = new Smoother();
    this.metrics = new Metrics();
    this.grip = entry.fixedBar ? new Grip() : null;
    this.place = new Place(entry);
    this.checkCache = {};
    this.reset();
  }

  reset() {
    this.smoother.reset();
    this.metrics.reset();
    this.grip?.reset();
    const metric = this.pattern.rep?.metric;
    const joint = ['hipKneeGap', 'kneeFront', 'lean', 'hipOpen'].includes(metric) ? 'knee' : metric === 'armpit' ? 'armpit' : 'elbow';
    this.set = new SetFinder({ walks: this.entry.walks,
      legs: joint === 'knee', joint, hands: this.pattern.id === 'hpush' && this.place.anchor?.part === 'body', trust: !!this.grip, press: metric === 'handUp', floor: this.place.anchor?.part === 'hips' });   // sorts real reps from the rest
    this.frames = [];            // recent frames, for judging a finished rep
    this.swing = null;           // see countSwings()
    this.lastRep = null;
    this.last3 = [];
    this.open = null;            // a counted rep that has not been judged yet
    this.waiting = [];           // what you did before it was sure you had begun
    this.holdMs = 0;
    this.holdGood = 0;
    this.holdTotal = 0;
    this.lastT = null;
    this.viewSeen = null;
    this.ref = null;             // your own standing/top value, measured live
    this.tall = [];              // the readings it is taken from
    this.tallInPlace = false;
    this.since = {};             // how long each form warning has been true
    this.settled = false;        // in position, and not on your way somewhere
    this.armed = false;
    this.sure = false;           // really begun: you stood ready first, or did a few alike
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
      // Often somebody else at the back of the gym, so it is only said after a while.
      return { level: 'setup', patience: 6000, text: 'You are too far away. Come a couple of steps closer.' };
    }
    if (m.view !== 'unclear' && m.viewConfidence > 0.7 && !this.canJudge(m.view)) {
      const how = want === 'side'
        ? 'Turn so your side faces the phone.'
        : want === 'front' ? 'Turn to face the phone.' : 'Turn so your back faces the phone.';
      return { level: 'view', want, text: `${how} ${this.entry.camera.why}` };
    }
    return this.room(m);
  }

  /* Will your hands still be in the picture at the top? Better to say so before the
   * set than to lose them halfway through every rep. Only advice: it stops nothing. */
  room(m) {
    if (this.reps > 0 || !this.place.posed(m)) return null;
    const say = (text) => ({ level: 'room', text });
    if (this.pattern.id === 'raise' && this.entry.view !== 'side') {
      const out = ['L', 'R'].filter((q) => m.reach[q] < -0.02 || m.reach[q] > 1.02);
      if (out.length === 2) return say('Your hands will leave the picture. Step back, or lay the phone on its side.');
      if (out.length) return say(`Your ${out[0] === 'L' ? 'left' : 'right'} hand will leave the picture. Step back, or turn the phone a little to that side.`);
    }
    if (this.pattern.id === 'vpush' && m.reachUp < -0.02) return say('Your hands will leave the picture at the top. Step back, or tilt the phone up a little.');
    return null;
  }

  /* Can form be judged from this angle? If not, reps are counted and no more. */
  canJudge(view) { return this.entry.goodViews.includes(view); }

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
      if (tMs - this.lostSince > LOST_MS) { this.letGo(tMs); this.waiting = []; this.grip?.reset(); }
      if (!this.armed) { this.goodSince = null; this.stillX.reset(); this.stillY.reset(); this.stillH.reset(); }
      return this.out({ ok: false, lms, metrics: m, guidance: frame });
    }
    this.lostSince = null;

    // Hands-free start: get into position, hold still for a moment, and it goes.
    let started = false;
    if (this.grip) {
      // On a bar, taking hold of it is the start, and letting go is the end.
      const was = this.grip.on, readings = this.grip.push(m, tMs);
      if (!this.grip.on) {
        this.letGo(tMs);
        return this.out({ ok: this.armed, lms, metrics: m,
          guidance: frame || (this.reps ? { level: 'setup', quiet: true, text: 'Off the bar, not counting. Take hold again to carry on.' }
            : { level: 'setup', text: 'Take hold of the bar. I start counting when you hang.' }) });
      }
      if (!was) { started = !this.armed; this.armed = true; this.heldT = tMs; }
      this.readings = readings;
    } else if (!this.armed) {
      // Standing with the dumbbells before a row, or sitting on the bench before a
      // press: still, but not in position. Say what is missing instead of "Go".
      if (!this.place.posed(m)) {
        this.goodSince = null; this.stillX.reset(); this.stillY.reset(); this.stillH.reset();
        this.waiting = [];
        return this.out({ ok: false, lms, metrics: m, guidance: { level: 'setup', text: this.place.posture.say } });
      }
      this.goodSince ??= tMs;
      this.stillX.push(m.bodyX, tMs); this.stillY.push(m.bodyY, tMs); this.stillH.push(m.handHeight, tMs);
      const waited = tMs - this.goodSince;
      // Bent over with your shoulders still: that alone says you are ready.
      const still = waited >= STILL_MS && (this.isStill(m)
        || (this.place.posture?.front && this.stillX.range() < 0.2 * m.torsoLen && this.stillY.range() < 0.2 * m.torsoLen));
      // At a wrong angle, give you time to turn before the set begins.
      const turnFirst = frame?.level === 'view';
      const angleKnown = m.viewConfidence > 0.7;      // a slow phone needs a moment to see which way you face
      if ((still && angleKnown && !turnFirst) || this.entry.patternId === 'carry') { 
        this.armed = started = this.sure = true;
        if (this.place.posture?.front && this.pattern.type !== 'hold') for (const w of this.waiting) this.updateReps(w.m, w.t);
      }
      else if (waited > (turnFirst ? WRONG_VIEW_MS : ARM_ANYWAY_MS)) {
        // You never stood still because you were already training. Go back over
        // those seconds so the first reps are not lost.
        this.armed = !this.waiting.length || this.pattern.type === 'hold' || this.place.settled(this.waiting, tMs);
        started = this.armed && (turnFirst || this.pattern.type === 'hold');
        if (!this.armed) {        // still walking about: keep waiting
          this.waiting.push({ m, t: tMs });
          if (this.waiting.length > 400) this.waiting.shift();
          return this.out({ ok: false, lms, metrics: m, guidance: frame || { level: 'setup', text: 'Get into position and hold still for a second…' } });
        }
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
    if (!this.sure) {
      this.stillX.push(m.bodyX, tMs); this.stillY.push(m.bodyY, tMs); this.stillH.push(m.handHeight, tMs);
      if (this.set.reps.length > SURE_REPS) this.sure = true;
      else if (this.isStill(m) && this.place.posed(m)) this.sure = started = true;
    }
    const { active, newRep } = this.updateReps(m, tMs);
    const posed = this.place.posed(m);
    return this.out({ ok: true, metrics: m, lms, activeFaults: active, newRep,
                      guidance: posed ? frame : { level: 'setup', quiet: this.reps > 0, text: this.place.posture.say },
                      formScore: this.averageScore(), started });
  }

  isStill(m) {
    return this.stillX.range() < 0.12 * m.torsoLen && this.stillY.range() < 0.12 * m.torsoLen && this.stillH.range() < 0.2;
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
    }
    if (counting && this.canJudge(m.view)) {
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
    if (cfg.relative && v != null && isFinite(v)) this.learnTall(v, this.settled);
    m.repRef = this.ref;

    // Stepping off the box swings you too: not judged until the first pull-up since taking hold.
    const wrong = this.frameFaults(m).filter((c) => !(c.id === 'kipping' && this.grip && !(this.lastRep?.t > this.heldT)));
    const watched = [], areas = new Set();
    for (const c of this.checks(m.view)) {
      if (c.region && m.seen[c.region] < VIS_THRESHOLD) continue;
      areas.add(c.area);
      if (c.when === 'frame' && (!c.active || c.active(m))) watched.push(c.id);
    }
    this.frames.push({ t, v, s: this.grip ? this.readings.at(-1)?.v : v, m, watched, areas, bad: wrong.map((c) => c.id) });
    while (this.frames.length && t - this.frames[0].t > KEEP_MS) this.frames.shift();

    this.settled = this.place.settled(this.frames, t);

    this.justDone = null;
    // The middle of the last three readings: one bad frame must never be a rep.
    const readings = this.grip ? this.readings : v != null && isFinite(v) ? [{ v, t }] : [];
    for (const q of readings) {
      this.last3.push(q.v); if (this.last3.length > 3) this.last3.shift();
      this.countSwings([...this.last3].sort((a, b) => a - b)[this.last3.length >> 1], q.t);
    }
    if (this.swing?.dir && t - this.swing.extT > IDLE_MS) {
      if (!(this.open && this.shortPull(this.open))) this.judgeOpen(t);     // that one waits until you come down
      // Lifting the weights off the floor, a pause, then the first rep: two
      // movements the same way. Start afresh after a pause, or the first rep is lost
      // in the lift. Not once the set is going: a pause halfway is still one rep.
      const s = this.swing, now = this.last3.at(-1);
      const going = this.set.reps.length > 1 && this.set.reps.includes(this.lastRep);
      if (!going && s.dir === this.workDir && Math.abs(now - s.ext) < this.minSwing * 0.2) {
        this.swing = { ...s, dir: 0, lo: now, hi: now, loT: t, hiT: t };
      }
    }
    // Only while you are really at it: not on the way to the rack, not between reps.
    const busy = this.settled && this.swing?.dir && t - this.swing.extT < RESTING_MS;
    if (this.open) {
      const now = lookOf(m, this.place.anchor?.part);
      // Letting go of the bar once you are up does not undo the rep.
      if (t - (this.open.upT ??= t) <= 1000) this.open.hands = now.hands; else now.hands = this.open.hands;
      this.open.counts = this.isRep(this.open, t) && this.set.expects(this.open.start, this.open.t, now);
    }
    for (const id in this.since) if (!wrong.some((c) => c.id === id)) delete this.since[id];
    for (const c of wrong) this.since[c.id] ??= t;
    const active = busy ? wrong.filter((c) => t - this.since[c.id] >= LASTING_MS) : [];
    return { active, newRep: this.justDone };
  }

  /* Your own standing height: the middle of the highest readings, not the single
   * highest. One bad frame would otherwise make every rep look unfinished. */
  learnTall(v, inPlace) {
    // Walking up to the phone changes how tall you look. In place counts, the rest does not.
    if (inPlace && !this.tallInPlace) { this.tall = []; this.tallInPlace = true; }
    if (!inPlace && this.tallInPlace) return;
    const top = Math.max(v, ...this.tall);
    this.tall.push(v);
    this.tall = this.tall.filter((x) => x >= top * 0.85).slice(-150);
    this.ref = [...this.tall].sort((a, b) => a - b)[this.tall.length >> 1];
  }

  /* The moment a movement really set off. The turning point itself can be much
   * earlier, when you were still walking up or sitting down. */
  setOff(from, fromT, ext, to) {
    let t = fromT;
    for (const f of this.frames) if (f.t > t && f.t < to && f.s != null && Math.abs(f.s - from) <= Math.abs(ext - from) * 0.2) t = f.t;
    return t;
  }

  /* How long you were near the top of this movement. */
  stayed(rec, to) {
    const top = this.swing.ext, near = Math.abs(top - rec.from) * 0.35;
    const f = this.frames.filter((x) => x.t > rec.fromT && x.s != null && Math.abs(x.s - top) <= near);
    return f.length ? Math.max(to, f[f.length - 1].t) - f[0].t : 0;
  }

  /* Can this movement be a rep of the exercise? back: you have already turned round. */
  isRep(rec, to, back) {
    const { share, bend } = this.pattern.rep, swing = Math.abs(this.swing.ext - rec.from);
    const frames = this.frames.filter((f) => f.t >= rec.setOff && f.t <= to);
    // On a bar: stepping up onto the box lifts you too, but only half as high as a pull-up, and there you stay.
    // Having just taken hold you may still be changing legs on it, so that first one must be a clear pull.
    const part = rec.fromT - this.heldT < JUST_HELD_MS ? CLEAR : HALF;
    if (this.grip && (swing < part * this.usualSwing(2) || (swing < SMALL_PULL && !(back && this.stayed(rec, to) < STAY_MS)))) return false;
    // Smaller than your usual pull: a tired rep comes down again, on the box you stay up.
    if (this.shortPull(rec) && !(back && this.stayed(rec, to) < STAY_MS)) return false;
    // Ducking under the bar to lift it out of the rack is a dip, not a squat: a small
    // movement with nearly straight legs, and the feet step just before it or along with it.
    if (share && !(swing >= share * this.ref) && !(rec.start.knee < bend)
      && this.place.travel(this.frames.filter((f) => f.t >= rec.setOff - WAITED_MS && f.t <= to)) > STEP) return false;
    return this.place.allows(frames);
  }

  shortPull(rec) { const swing = Math.abs(this.swing.ext - rec.from); return !!this.grip && swing >= SMALL_PULL && swing < CLEAR * this.usualSwing(2); }

  /* The size of your reps, from the set itself and not from how you got to it. */
  usualSwing(least = 3) {
    const v = this.set.reps.slice(-6).map((r) => r.swing).sort((a, b) => a - b);
    return v.length >= least ? v[v.length >> 1] : 0;
  }

  /* Off the bar, or out of shot: judge a rep that was already counted, and
   * forget the movement so far so that it cannot turn into another one. */
  letGo(t) { this.judgeOpen(t, !!this.open && !!this.swing && this.shortPull(this.open)); this.swing = null; this.last3 = []; }

  /* Follow the measurement up and down. A turn is only believed once it has come
   * back by `need`, which is what keeps wobbles from counting. */
  countSwings(v, t) {
    const { minSwing } = this;
    if (!this.swing) { this.swing = { dir: 0, lo: v, hi: v, loT: t, hiT: t, ext: v, extT: t, pivots: [] }; return; }
    const s = this.swing;
    const usual = this.usualSwing();
    const need = Math.max(minSwing, Math.min(usual * 0.4, minSwing * 1.6));

    if (s.dir === 0) {
      if (v < s.lo) { s.lo = v; s.loT = t; }
      if (v > s.hi) { s.hi = v; s.hiT = t; }
      if (v - s.lo >= need && v >= s.hi) this.turn(1, s.lo, s.loT, v, t);
      else if (s.hi - v >= need && v <= s.lo) this.turn(-1, s.hi, s.hiT, v, t);
      return;
    }
    const further = s.dir > 0 ? v > s.ext : v < s.ext;
    if (further) {
      if (Math.abs(v - s.ext) > minSwing * 0.04) s.extT = t;   // ignore tiny drift when timing the end
      s.ext = v;
    } else if (Math.abs(v - s.ext) >= need) this.turn(-s.dir, s.ext, s.extT, v, t);
  }

  /* Which way counts as the work, and the smallest movement that can be a rep. */
  get workDir() { return this.pattern.rep.count === 'down' ? -1 : 1; }
  get minSwing() { return this.grip ? MIN_RISE : this.pattern.rep.minSwing; }

  /* How many reps so far: the finished ones, plus the one you are in. */
  get reps() {
    const n = this.set.reps.length + (this.open?.counts ? 1 : 0);
    // Never stood ready? Then one or two movements may still be you getting set.
    return this.sure || this.grip || n > SURE_REPS ? n : 0;
  }
  get repLog() { return this.set.reps; }

  /* The body position at a moment that has just passed. */
  lookAt(t) {
    let best = this.frames[this.frames.length - 1];
    for (const f of this.frames) if (Math.abs(f.t - t) < Math.abs(best.t - t)) best = f;
    return lookOf(best.m, this.place.anchor?.part);
  }

  /* A new swing has been confirmed, starting from the turning point `from`. */
  turn(dir, from, fromT, v, t) {
    const s = this.swing;
    this.judgeOpen(t, true);
    s.pivots.push({ v: from, t: fromT });
    if (s.pivots.length > 3) s.pivots.shift();
    s.dir = dir; s.ext = v; s.extT = t;
    if (dir === this.workDir) {
      const setOff = this.setOff(from, fromT, v, t), start = this.lookAt(setOff - fromT > WAITED_MS ? setOff : fromT);
      this.open = { from, fromT, setOff, start, t, counts: false, prev: s.pivots[s.pivots.length - 2] || null };
    }
  }

  /* Judge the counted rep, using every frame from the start of the movement
   * into the turning point, through to where it ended. */
  judgeOpen(t, back) {
    const rec = this.open;
    if (!rec) return;
    this.open = null;
    const s = this.swing, to = s.ext;
    let startT = rec.prev ? rec.prev.t : rec.fromT;
    if (rec.prev) {   // skip any standing about before the movement began
      const near = Math.abs(rec.prev.v - rec.from) * 0.15;
      for (const f of this.frames) if (f.t > startT && f.t < rec.fromT && Math.abs(f.s - rec.prev.v) <= near) startT = f.t;
    }
    const fr = this.frames.filter((f) => f.t >= startT && f.t <= Math.max(s.extT, rec.fromT) + 150);
    if (!fr.length || !this.isRep(rec, s.extT, back)) return;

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
    if (!this.grip) {     // on a bar the swing is in body height, not in this measurement
      const metric = this.pattern.rep.metric;
      min[metric] = Math.min(rec.from, to); max[metric] = Math.max(rec.from, to);
    }
    const view = Object.entries(views).sort((a, b) => b[1] - a[1])[0][0];
    const low = fr.reduce((a, f) => (f.v != null && (a.v == null || f.v < a.v) ? f : a)).m;
    const summary = { min, max, view, low, frames: fr.map((f) => f.m), work: fr.filter((f) => f.t >= rec.fromT).map((f) => f.m), ref: this.ref ?? 1 };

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

    const judged = this.canJudge(view);
    let score = judged ? Math.max(0, 100 - penalty) : null;
    if (judged && faults.some((f) => f.severity === 'danger')) score = Math.min(score, DANGER_CAP);

    // The same rep, split by part of the body. An area with no check that works
    // from this camera angle is left out, not given a free 100.
    const areas = {};
    for (const [a, n] of Object.entries(areaSeen)) if (n > fr.length / 2) areas[a] = 100;
    for (const f of faults) areas[f.area] = Math.max(0, (areas[f.area] ?? 100) - AREA_LOSS[f.severity]);

    // Trunk against shin at the deepest point: which one leans more decides
    // whether the thighs or the hips do more of the work.
    let quad = null;
    if (['squat', 'lunge'].includes(this.pattern.id) && view === 'side') {
      if (low.seen.feet >= VIS_THRESHOLD && low.shinTilt != null) quad = Math.round(low.shinTilt - low.torsoTilt);
    }

    const d = this.pattern.depth;
    const depth = d ? (d.higherIsBetter ? max[d.metric] : min[d.metric]) : null;
    // The moment you got there, not what you did afterwards from that position.
    const swing = Math.abs(to - rec.from);
    const there = fr.find((f) => f.t > rec.fromT && f.s != null && Math.abs(f.s - to) <= swing * 0.15);
    const arrived = there ? there.t : s.extT;
    const hands = this.frames.filter((f) => f.t >= arrived && f.t <= arrived + 1000).map((f) => f.m.seen.hands).sort((a, b) => a - b);
    const rep = { score, areas, faults, depth: depth == null ? null : Math.round(depth * 100) / 100,
      durationMs: Math.round(s.extT - startT), view, quad, swing, peak: this.workDir * to, hands: hands[hands.length >> 1], start: rec.start, turn: { ...this.lookAt(arrived), swing }, t: arrived };
    this.lastRep = rep;
    if (!this.set.add(rep)) return;
    this.set.reps.forEach((r, i) => { r.index = i + 1; });
    this.justDone = rep;
  }

  /* Call when the set ends, so the very last rep is judged too. */
  /* Never adds a rep that the screen had not shown yet: walking up to the phone looks like one. */
  finish() { if (this.open && !this.open.counts) this.open = null; this.judgeOpen(this.lastT); this.sure = true; }

  /* Average over the set, or null when it could not be seen. */
  quadLean() {
    const v = this.repLog.map((r) => r.quad).filter((x) => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }

  averageScore() {
    const v = this.repLog.map((r) => r.score).filter((x) => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }

  /* Reps (or seconds of a hold) done at an angle that form cannot be judged from. */
  unjudged() {
    if (this.pattern.type === 'hold') return Math.round((this.holdMs - this.holdTotal) / 1000);
    return this.repLog.filter((r) => r.score == null).length;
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
      view: this.viewSeen, armed: this.armed, started: false, settled: this.settled,
      ...o,
    };
  }
}
