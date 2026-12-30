/* metrics.js — every measurement the coach can make, from all 33 body points.
 *
 * MediaPipe gives 33 points. This file turns them into about 40 named numbers
 * once per frame: joint angles on BOTH sides, trunk posture, stance, bar path,
 * left-right symmetry, which way you are facing, and whether you are even fully
 * in shot. Every exercise rule reads from this one object, so adding a new
 * movement never means re-doing the maths.
 *
 * Angles are degrees. Lengths are in "torso units" (the distance from your
 * shoulders to your hips), so they mean the same thing whether you are near the
 * phone or far from it, tall or short.
 */

import { L, angle, tiltFromVertical, mid, pt, avgVis, Wobble } from './geom.js';

const VIS = 0.5;                       // below this, a point is a guess

/* ---------- small helpers ---------- */

function lineAngleFromHorizontal(a, b) {
  if (!a || !b) return null;
  return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
}

function dist(a, b) { return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null; }

function safeRatio(n, d) { return (n == null || !d || d < 1e-6) ? null : n / d; }

/* ---------- the view detector ---------- */
/* MediaPipe names points anatomically: index 11 is YOUR left shoulder. If you
 * face the camera your left shoulder appears on the right of the picture, so
 * comparing the two x values tells us which way you are facing. When the two
 * shoulders nearly overlap you must be side-on. */
export class ViewDetector {
  constructor() { this.votes = []; this.current = 'unclear'; }
  reset() { this.votes = []; this.current = 'unclear'; }

  push(lms, aspect = 1) {
    // x is a fraction of the width and y of the height, so x must be rescaled
    // before the two are compared. Without this a wide picture makes everyone
    // look side-on and a tall phone picture makes everyone look face-on.
    const q = (i) => (lms[i] ? { x: lms[i].x * aspect, y: lms[i].y } : null);
    const ls = q(L.L_SHOULDER), rs = q(L.R_SHOULDER);
    const lh = q(L.L_HIP), rh = q(L.R_HIP);
    if (!ls || !rs || !lh || !rh) return this.current;
    const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const hipMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
    const torso = Math.hypot(shoulderMid.x - hipMid.x, shoulderMid.y - hipMid.y);
    let vote = 'unclear';
    if (torso > 1e-4) {
      // Measured along the shoulder line and compared with the spine direction,
      // so it also works lying down, as in a side plank.
      const ex = ls.x - rs.x, ey = ls.y - rs.y;
      const span = Math.hypot(ex, ey) / torso;
      const turn = (hipMid.x - shoulderMid.x) * ey - (hipMid.y - shoulderMid.y) * ex;
      if (span < 0.42) vote = 'side';
      else vote = turn < 0 ? 'front' : 'back';
    }
    this.votes.push(vote);
    if (this.votes.length > 20) this.votes.shift();
    // Settle on whichever answer wins clearly, so the banner does not flicker.
    const tally = {};
    for (const v of this.votes) tally[v] = (tally[v] || 0) + 1;
    let best = this.current, bestN = 0;
    for (const [k, n] of Object.entries(tally)) if (n > bestN) { best = k; bestN = n; }
    if (this.votes.length >= 8 && bestN / this.votes.length >= 0.6) this.current = best;
    return this.current;
  }

  get confidence() {
    if (this.votes.length < 8) return 0;
    const n = this.votes.filter((v) => v === this.current).length;
    return n / this.votes.length;
  }
}

/* ---------- the measurement pass ---------- */

export class Metrics {
  constructor() {
    this.view = new ViewDetector();
    this.wobbles = {};
    this.armSide = 'L';
    this.jerk = { L: 0, R: 0 };
    this.elbowPast = { L: [], R: [] };
    this.frontLeg = 'L';
    this.legVotes = 0;
    this.heelFlat = {};
  }

  reset() {
    this.view.reset();
    for (const w of Object.values(this.wobbles)) w.reset();
    this.legVotes = 0;
    this.jerk = { L: 0, R: 0 };
    this.elbowPast = { L: [], R: [] };
    this.heelFlat = {};
    this.arm = 0;
  }

  track(name, value, t, ms = 1600) {
    if (!this.wobbles[name]) this.wobbles[name] = new Wobble(ms);
    this.wobbles[name].push(value, t);
    return this.wobbles[name].range();
  }

  /* lms: raw (unmirrored) landmarks. aspect: videoWidth / videoHeight. */
  compute(lms, aspect, t = 0) {
    const P = (i) => pt(lms, i, aspect);
    const v = (i) => lms[i]?.visibility ?? 0;

    // --- the points we care about, both sides ---
    const S = { L: P(L.L_SHOULDER), R: P(L.R_SHOULDER) };
    const E = { L: P(L.L_ELBOW), R: P(L.R_ELBOW) };
    const W = { L: P(L.L_WRIST), R: P(L.R_WRIST) };
    const IX = { L: P(19), R: P(20) };                    // index fingers
    const H = { L: P(L.L_HIP), R: P(L.R_HIP) };
    const K = { L: P(L.L_KNEE), R: P(L.R_KNEE) };
    const A = { L: P(L.L_ANKLE), R: P(L.R_ANKLE) };
    const HE = { L: P(L.L_HEEL), R: P(L.R_HEEL) };
    const T = { L: P(L.L_TOE), R: P(L.R_TOE) };
    const EAR = { L: P(L.L_EAR), R: P(L.R_EAR) };
    const NOSE = P(L.NOSE);

    const shoulderMid = mid(S.L, S.R);
    const hipMid = mid(H.L, H.R);
    const kneeMid = mid(K.L, K.R);
    const ankleMid = mid(A.L, A.R);
    const wristMid = mid(W.L, W.R);
    const earMid = mid(EAR.L, EAR.R);

    const torsoLen = dist(shoulderMid, hipMid) || 0.2;
    const shoulderSpan = dist(S.L, S.R);
    const hipSpan = dist(H.L, H.R);

    const m = {};

    // --- which way am I facing ---
    m.view = this.view.push(lms, aspect);
    m.viewConfidence = this.view.confidence;

    // --- am I actually in shot, region by region ---
    // The better-seen side is what counts: from the side, your far arm and leg
    // are hidden behind you and that is perfectly normal.
    const inFrame = (i) => { const p = lms[i]; return p && p.x > 0.01 && p.x < 0.99 && p.y > 0.005 && p.y < 0.995; };
    const seen = (l, r) => Math.max(inFrame(l) ? v(l) : 0, inFrame(r) ? v(r) : 0);
    m.seen = {
      shoulders: seen(11, 12), elbows: seen(13, 14), hands: seen(15, 16),
      hips: seen(23, 24), knees: seen(25, 26), feet: seen(27, 28),
    };

    // --- joint angles, left and right separately ---
    m.elbowL = angle(S.L, E.L, W.L);
    m.elbowR = angle(S.R, E.R, W.R);
    m.kneeL = angle(H.L, K.L, A.L);
    m.kneeR = angle(H.R, K.R, A.R);
    m.hipL = angle(S.L, H.L, K.L);
    m.hipR = angle(S.R, H.R, K.R);
    m.ankleL = angle(K.L, A.L, T.L);
    m.ankleR = angle(K.R, A.R, T.R);
    m.armpitL = angle(H.L, S.L, E.L);     // how far the upper arm is from the body
    m.armpitR = angle(H.R, S.R, E.R);
    m.wristL = angle(E.L, W.L, IX.L);
    m.wristR = angle(E.R, W.R, IX.R);

    // A hand or elbow outside the picture is only a guess, so nothing is measured from it.
    for (const [q, el, wr] of [['L', 13, 15], ['R', 14, 16]]) {
      if (!inFrame(el)) m[`armpit${q}`] = null;
      if (!inFrame(el) || !inFrame(wr)) m[`elbow${q}`] = null;
    }

    // --- which side to believe ---
    // Side-on, one arm is hidden and the tracker is guessing at it, so averaging
    // the two would halve every angle. Use the arm that is clearly visible, or
    // the one clearly doing the work in a single-arm lift.
    const rangeL = this.track('eL', m.elbowL, t, 3000), rangeR = this.track('eR', m.elbowR, t, 3000);
    const arm = { L: v(13) + v(15), R: v(14) + v(16) };
    const other = this.armSide === 'L' ? 'R' : 'L';
    const rng = { L: rangeL, R: rangeR };
    // A hidden arm gives itself away by jumping about, so measure how jerky each
    // one is and trust the smooth one, as long as it is also moving.
    for (const q of ['L', 'R']) {
      const now = m[`elbow${q}`], h = this.elbowPast[q];
      if (now == null) continue;
      if (h.length === 2) this.jerk[q] += 0.08 * (Math.abs(now - 2 * h[1] + h[0]) - this.jerk[q]);
      h.push(now); if (h.length > 2) h.shift();
    }
    const calmer = this.jerk[other] * 1.7 < this.jerk[this.armSide] && rng[other] > 0.55 * rng[this.armSide];
    const working = rng[other] > 40 && rng[other] > 1.6 * rng[this.armSide] && this.jerk[other] < 1.7 * this.jerk[this.armSide] + 2;
    const clearer = arm[other] > arm[this.armSide] + 0.5 && rng[this.armSide] < 1.6 * rng[other];
    if (calmer || working || clearer) this.armSide = other;
    const legSide = v(25) + v(27) >= v(26) + v(28) ? 'L' : 'R';
    m.armSide = this.armSide;
    const sideOn = m.view === 'side';

    const pair = (name, side) => {
      const a = m[`${name}L`], b = m[`${name}R`];
      const vals = [a, b].filter((x) => x != null);
      m[`${name}Diff`] = vals.length === 2 ? Math.abs(a - b) : null;
      if (!vals.length) m[name] = null;
      else if (sideOn && m[name + side] != null) m[name] = m[name + side];
      else m[name] = vals.reduce((x, y) => x + y, 0) / vals.length;
    };
    pair('elbow', this.armSide); pair('armpit', this.armSide);
    pair('knee', legSide); pair('hip', legSide); pair('ankle', legSide);

    // Under a barbell the plates hide the near hip; the far one usually stays in view.
    m.hipOpen = Math.max(m.hipL ?? 0, m.hipR ?? 0) || null;

    // Which leg is in front? The one whose foot is further along the way the
    // toes point. Used by lunges and split squats.
    const facing = (T.L.x - HE.L.x) + (T.R.x - HE.R.x) >= 0 ? 1 : -1;
    const lead = (A.L.x - A.R.x) * facing > 0 ? 'L' : 'R';
    if (lead !== this.frontLeg) { if (++this.legVotes > 6) { this.frontLeg = lead; this.legVotes = 0; } }
    else this.legVotes = 0;
    const f = this.frontLeg;
    m.kneeFront = m[`knee${f}`];

    // --- trunk ---
    m.torsoTilt = tiltFromVertical(shoulderMid, hipMid);
    m.hinge = angle(shoulderMid, hipMid, kneeMid);
    // The same bend read from the trunk alone: 180 standing, 90 with a flat back. Plates
    // hide the knees in a deadlift, but never the trunk.
    m.lean = m.torsoTilt == null ? null : 180 - m.torsoTilt;
    m.neck = angle(earMid, shoulderMid, hipMid);
    m.bodyLine = angle(shoulderMid, hipMid, ankleMid);
    m.shoulderTilt = shoulderSpan > 1e-4 ? Math.abs(lineAngleFromHorizontal(S.L, S.R)) : null;
    if (m.shoulderTilt != null && m.shoulderTilt > 90) m.shoulderTilt = 180 - m.shoulderTilt;
    m.hipTilt = hipSpan > 1e-4 ? Math.abs(lineAngleFromHorizontal(H.L, H.R)) : null;
    if (m.hipTilt != null && m.hipTilt > 90) m.hipTilt = 180 - m.hipTilt;
    m.sideBend = safeRatio(shoulderMid && hipMid ? shoulderMid.x - hipMid.x : null, torsoLen);

    // Bend at the hips when the body is laid out flat, in degrees.
    // Positive = hips sagging to the floor, negative = hips pushed up.
    m.sag = null;
    if (shoulderMid && hipMid && ankleMid && m.bodyLine != null) {
      const span = ankleMid.x - shoulderMid.x;
      if (Math.abs(span) > torsoLen) {
        const k = (hipMid.x - shoulderMid.x) / span;
        const below = hipMid.y - (shoulderMid.y + k * (ankleMid.y - shoulderMid.y));
        m.sag = (180 - m.bodyLine) * Math.sign(below);
      }
    }

    // --- lower body ---
    m.stanceRatio = safeRatio(dist(A.L, A.R), shoulderSpan);
    m.kneeGapRatio = safeRatio(dist(K.L, K.R), dist(A.L, A.R));
    // Hip below knee = below parallel. Screen y grows downward, so positive is deep.
    m.depthBelowParallel = (hipMid && kneeMid) ? (hipMid.y - kneeMid.y) / torsoLen : null;
    /* How far the hip sits ABOVE the knee, in torso units. Standing it is large;
     * at parallel it is zero; below parallel it goes negative. Unlike the knee
     * angle this reads correctly from the front as well as the side, because it
     * is a height difference rather than a bend pointing at the camera. */
    m.hipKneeGap = (hipMid && kneeMid) ? (kneeMid.y - hipMid.y) / torsoLen : null;
    // How far the FRONT knee is past the front toes, in shin lengths.
    const shin = dist(K[f], A[f]);
    m.kneePastToe = safeRatio((K[f].x - T[f].x) * facing, shin);
    m.shinTilt = tiltFromVertical(K[legSide], A[legSide]);
    // A heel coming off the floor shows as the heel rising above the toe.
    m.heelLiftL = (HE.L && T.L) ? (T.L.y - HE.L.y) / torsoLen : null;
    m.heelLiftR = (HE.R && T.R) ? (T.R.y - HE.R.y) / torsoLen : null;

    // Judge the heel against where it was standing up, so lifting shoes or small plates
    // under the heels are not mistaken for the heel coming up. Only the foot nearest
    // the phone: the far one is hidden behind it, and the tracker guesses.
    const near = v(29) + v(31) >= v(30) + v(32) ? 'L' : 'R', lift = m[`heelLift${near}`];
    this.nearFoot = near === this.nearWas ? (this.nearFoot || 0) + 1 : 0; this.nearWas = near;
    if (lift != null && m.knee > 155) {
      const flat = (this.heelFlat[near] ||= []);
      flat.push(lift); if (flat.length > 40) flat.shift();
    }
    const flat = this.heelFlat[near];
    m.heelRise = lift != null && this.nearFoot >= 3 && flat?.length >= 5 ? lift - [...flat].sort((x, y) => x - y)[flat.length >> 1] : null;

    // --- the bar / hands ---
    const hand = sideOn ? W[this.armSide] : wristMid;
    m.barX = hand ? hand.x : null;
    m.barY = hand ? hand.y : null;
    m.barHeightOverShoulder = (hand && shoulderMid) ? (shoulderMid.y - hand.y) / torsoLen : null;
    m.barOverMidfoot = safeRatio(
      (hand && ankleMid) ? Math.abs(hand.x - ankleMid.x) : null, torsoLen);
    m.gripRatio = safeRatio(dist(W.L, W.R), shoulderSpan);
    m.handOffset = safeRatio(
      (hand && hipMid) ? hand.x - hipMid.x : null, torsoLen);
    m.handHeight = safeRatio(
      (hand && hipMid) ? hipMid.y - hand.y : null, torsoLen);
    // Scaled by torso length, never by shoulder width: seen from the side the
    // two shoulders overlap, so shoulder width is near zero and useless here.
    m.wristOverElbowL = safeRatio(W.L && E.L ? Math.abs(W.L.x - E.L.x) : null, torsoLen);
    m.wristOverElbowR = safeRatio(W.R && E.R ? Math.abs(W.R.x - E.R.x) : null, torsoLen);
    m.wristOverElbow = sideOn ? m[`wristOverElbow${this.armSide}`] : Math.max(m.wristOverElbowL ?? 0, m.wristOverElbowR ?? 0);
    m.elbowDriftL = safeRatio(E.L && S.L ? Math.abs(E.L.x - S.L.x) : null, torsoLen);
    m.elbowDriftR = safeRatio(E.R && S.R ? Math.abs(E.R.x - S.R.x) : null, torsoLen);
    m.elbowDrift = sideOn ? m[`elbowDrift${this.armSide}`] : Math.max(m.elbowDriftL ?? 0, m.elbowDriftR ?? 0);
    m.chinOverBar = (NOSE && hand) ? (hand.y - NOSE.y) / torsoLen : null;
    m.overheadLockout = (hand && shoulderMid && m.elbow != null)
      ? (hand.y < shoulderMid.y && m.elbow > 160) : null;

    /* Pressing: the higher hand, because with one arm the other just hangs or waves about.
     * Below the shoulder is all the same: picking the weight up or putting it down is no press. */
    const up = (q) => (W[q] && S[q] ? (shoulderMid.y - W[q].y) / torsoLen : null);
    const hl = up('L'), hr = up('R');
    m.handUp = hl == null && hr == null ? null : Math.max(0, hl ?? 0, hr ?? 0);
    m.oneArm = hl != null && hr != null && Math.abs(hl - hr) > 0.5 ? 1 : 0;
    const lifting = m.oneArm ? (hl > hr ? 'L' : 'R') : null;
    m.pressElbow = lifting ? m[`elbow${lifting}`] : m.elbow;
    if (lifting) m.wristOverElbow = m[`wristOverElbow${lifting}`];

    // --- left vs right balance ---
    for (const q of ['L', 'R']) m[`handHeight${q}`] = safeRatio(W[q] && H[q] ? H[q].y - W[q].y : null, torsoLen);
    m.handDiff = safeRatio(W.L && W.R ? Math.abs(W.L.y - W.R.y) : null, torsoLen);
    m.shoulderHeightDiff = safeRatio(S.L && S.R ? Math.abs(S.L.y - S.R.y) : null, torsoLen);
    m.hipHeightDiff = safeRatio(H.L && H.R ? Math.abs(H.L.y - H.R.y) : null, torsoLen);
    m.weightShift = safeRatio(
      (hipMid && ankleMid) ? hipMid.x - ankleMid.x : null, torsoLen);

    // --- things that only make sense over several frames ---
    // Measure the movement first, THEN scale it. Scaling each frame first turns
    // tiny flickers in body size into large fake movement.
    m.barDrift = this.track('barX', m.barX, t) / torsoLen;
    m.hipSwing = this.track('hipX', hipMid ? hipMid.x : null, t) / torsoLen;
    m.torsoWobble = this.track('torsoTilt', m.torsoTilt, t);
    m.hingeWobble = this.track('hinge', m.hinge, t);

    // --- scale, for drawing and for "are you far enough away" ---
    m.torsoLen = torsoLen;
    m.bodySize = Math.max(torsoLen, (shoulderSpan || 0) * 1.3, dist(H[legSide], K[legSide]) || 0);
    // Where each hand gets to when that arm is held straight out to the side, and overhead.
    m.reach = {};
    for (const [q, i] of [['L', 11], ['R', 12]]) {
      const arm = v(i + 2) >= VIS && v(i + 4) >= VIS ? dist(S[q], E[q]) + dist(E[q], W[q]) : 0;
      this.arm = Math.max((this.arm || 0) * 0.995, Math.min(arm, 1.5 * torsoLen));
      m.reach[q] = S[q] && (S[q].x + (S[q].x > shoulderMid.x ? 1 : -1) * this.arm) / aspect;
    }
    m.reachUp = shoulderMid ? shoulderMid.y - this.arm : null;
    m.bodyX = shoulderMid ? shoulderMid.x : null;
    m.bodyY = shoulderMid ? shoulderMid.y : null;
    m.feetX = ankleMid ? ankleMid.x : null;
    m.feetY = ankleMid ? ankleMid.y : null;
    m.hipsX = hipMid ? hipMid.x : null;
    m.hipY = m.hipsY = hipMid ? hipMid.y : null;
    // Standing tall, from any angle: legs straight and longer than the trunk below it.
    // Lying with your feet to the phone, the trunk looks short against the shoulders.
    m.standing = !!(m.torsoTilt != null && m.torsoTilt < 25 && m.knee > 150 && shoulderMid.y < hipMid.y
      && ankleMid.y - hipMid.y > 1.1 * torsoLen && shoulderSpan < 1.1 * torsoLen);
    m.bodyHeightFrac = (NOSE && ankleMid) ? Math.abs(ankleMid.y - NOSE.y) : null;

    return m;
  }
}

/* Plain-English name for each measurement, for the on-screen readout. */
export const METRIC_LABELS = {
  elbow: 'Elbow angle', knee: 'Knee angle', hip: 'Hip angle', ankle: 'Ankle angle',
  hinge: 'Hip hinge', lean: 'Hip hinge', torsoTilt: 'Torso lean', neck: 'Neck/upper back',
  bodyLine: 'Body line', depthBelowParallel: 'Squat depth', kneeGapRatio: 'Knee tracking',
  barDrift: 'Bar path', elbowDiff: 'Left/right arms', kneeDiff: 'Left/right legs',
  armpit: 'Arm angle from body', stanceRatio: 'Stance width',
};
