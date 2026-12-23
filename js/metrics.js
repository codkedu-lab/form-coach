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

  push(lms) {
    const ls = lms[L.L_SHOULDER], rs = lms[L.R_SHOULDER];
    const lh = lms[L.L_HIP], rh = lms[L.R_HIP];
    if (!ls || !rs || !lh || !rh) return this.current;
    const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const hipMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
    const torso = Math.hypot(shoulderMid.x - hipMid.x, shoulderMid.y - hipMid.y);
    let vote = 'unclear';
    if (torso > 1e-4) {
      const span = Math.abs(ls.x - rs.x) / torso;
      if (span < 0.42) vote = 'side';
      else vote = ls.x > rs.x ? 'front' : 'back';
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
    this.prev = null;
  }

  reset() {
    this.view.reset();
    for (const w of Object.values(this.wobbles)) w.reset();
    this.prev = null;
  }

  track(name, value, size = 24) {
    if (value == null || !isFinite(value)) return null;
    if (!this.wobbles[name]) this.wobbles[name] = new Wobble(size);
    const w = this.wobbles[name];
    const range = w.range();
    w.push(value);
    return range;
  }

  /* lms: raw (unmirrored) landmarks. aspect: videoWidth / videoHeight. */
  compute(lms, aspect) {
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
    m.view = this.view.push(lms);
    m.viewConfidence = this.view.confidence;

    // --- am I actually in shot ---
    m.visHead = (v(L.NOSE) + v(L.L_EAR) + v(L.R_EAR)) / 3;
    m.visArms = (v(L.L_ELBOW) + v(L.R_ELBOW) + v(L.L_WRIST) + v(L.R_WRIST)) / 4;
    m.visHips = (v(L.L_HIP) + v(L.R_HIP)) / 2;
    m.visKnees = (v(L.L_KNEE) + v(L.R_KNEE)) / 2;
    m.visFeet = (v(L.L_ANKLE) + v(L.R_ANKLE) + v(L.L_HEEL) + v(L.R_HEEL)) / 4;
    m.visBody = avgVis(lms, [11, 12, 23, 24, 25, 26, 27, 28]);
    // A point pushed outside the picture means that part of you is cropped off.
    const inFrame = (p) => p && p.nx > 0.02 && p.nx < 0.98 && p.ny > 0.02 && p.ny < 0.98;
    m.headInFrame = inFrame(NOSE) && m.visHead > VIS;
    m.feetInFrame = (inFrame(A.L) || inFrame(A.R)) && m.visFeet > VIS;
    m.handsInFrame = (inFrame(W.L) || inFrame(W.R)) && m.visArms > VIS;
    m.fullBody = m.headInFrame && m.feetInFrame && m.visBody > 0.6;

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

    // --- combined versions, so a rule can just say "the elbow" ---
    const pair = (a, b, name) => {
      const vals = [a, b].filter((x) => x != null);
      if (!vals.length) { m[name] = null; m[`${name}Diff`] = null; m[`${name}Max`] = null; return; }
      m[name] = vals.reduce((s, x) => s + x, 0) / vals.length;   // average
      m[`${name}Min`] = Math.min(...vals);
      m[`${name}Max`] = Math.max(...vals);
      m[`${name}Diff`] = vals.length === 2 ? Math.abs(a - b) : 0;
    };
    pair(m.elbowL, m.elbowR, 'elbow');
    pair(m.kneeL, m.kneeR, 'knee');
    pair(m.hipL, m.hipR, 'hip');
    pair(m.ankleL, m.ankleR, 'ankle');
    pair(m.armpitL, m.armpitR, 'armpit');

    // --- trunk ---
    m.torsoTilt = tiltFromVertical(shoulderMid, hipMid);
    m.hinge = angle(shoulderMid, hipMid, kneeMid);
    m.neck = angle(earMid, shoulderMid, hipMid);
    m.bodyLine = angle(shoulderMid, hipMid, ankleMid);
    m.shoulderTilt = shoulderSpan > 1e-4 ? Math.abs(lineAngleFromHorizontal(S.L, S.R)) : null;
    if (m.shoulderTilt != null && m.shoulderTilt > 90) m.shoulderTilt = 180 - m.shoulderTilt;
    m.hipTilt = hipSpan > 1e-4 ? Math.abs(lineAngleFromHorizontal(H.L, H.R)) : null;
    if (m.hipTilt != null && m.hipTilt > 90) m.hipTilt = 180 - m.hipTilt;
    m.sideBend = safeRatio(shoulderMid && hipMid ? shoulderMid.x - hipMid.x : null, torsoLen);

    // Where the hips sit against the shoulder-to-ankle line (planks, push-ups).
    // Only meaningful when the body is laid out across the frame.
    m.hipDev = null;
    if (shoulderMid && hipMid && ankleMid) {
      const span = ankleMid.x - shoulderMid.x;
      if (Math.abs(span) > 0.15) {
        const t = (hipMid.x - shoulderMid.x) / span;
        m.hipDev = hipMid.y - (shoulderMid.y + t * (ankleMid.y - shoulderMid.y));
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
    const shin = { L: dist(K.L, A.L), R: dist(K.R, A.R) };
    m.kneeOverToeL = safeRatio(K.L && A.L ? Math.abs(K.L.x - A.L.x) : null, shin.L);
    m.kneeOverToeR = safeRatio(K.R && A.R ? Math.abs(K.R.x - A.R.x) : null, shin.R);
    m.kneeOverToe = Math.max(m.kneeOverToeL ?? 0, m.kneeOverToeR ?? 0) || null;
    m.shinTilt = tiltFromVertical(K.L || K.R, A.L || A.R);
    // A heel coming off the floor shows as the heel rising above the toe.
    m.heelLiftL = (HE.L && T.L) ? (T.L.y - HE.L.y) / torsoLen : null;
    m.heelLiftR = (HE.R && T.R) ? (T.R.y - HE.R.y) / torsoLen : null;

    // --- the bar / hands ---
    m.barX = wristMid ? wristMid.x : null;
    m.barY = wristMid ? wristMid.y : null;
    m.barHeightOverShoulder = (wristMid && shoulderMid) ? (shoulderMid.y - wristMid.y) / torsoLen : null;
    m.barOverMidfoot = safeRatio(
      (wristMid && ankleMid) ? Math.abs(wristMid.x - ankleMid.x) : null, torsoLen);
    m.gripRatio = safeRatio(dist(W.L, W.R), shoulderSpan);
    m.handOffset = safeRatio(
      (wristMid && hipMid) ? wristMid.x - hipMid.x : null, torsoLen);
    m.handHeight = safeRatio(
      (wristMid && hipMid) ? hipMid.y - wristMid.y : null, torsoLen);
    // Scaled by torso length, never by shoulder width: seen from the side the
    // two shoulders overlap, so shoulder width is near zero and useless here.
    m.wristOverElbowL = safeRatio(W.L && E.L ? Math.abs(W.L.x - E.L.x) : null, torsoLen);
    m.wristOverElbowR = safeRatio(W.R && E.R ? Math.abs(W.R.x - E.R.x) : null, torsoLen);
    m.wristOverElbow = Math.max(m.wristOverElbowL ?? 0, m.wristOverElbowR ?? 0) || null;
    m.elbowBehindBodyL = safeRatio(E.L && S.L ? E.L.x - S.L.x : null, torsoLen);
    m.elbowBehindBodyR = safeRatio(E.R && S.R ? E.R.x - S.R.x : null, torsoLen);
    m.elbowDriftL = safeRatio(E.L && S.L ? Math.abs(E.L.x - S.L.x) : null, torsoLen);
    m.elbowDriftR = safeRatio(E.R && S.R ? Math.abs(E.R.x - S.R.x) : null, torsoLen);
    m.elbowDrift = Math.max(m.elbowDriftL ?? 0, m.elbowDriftR ?? 0) || null;
    m.chinOverBar = (NOSE && wristMid) ? (wristMid.y - NOSE.y) / torsoLen : null;
    m.overheadLockout = (wristMid && shoulderMid && m.elbow != null)
      ? (wristMid.y < shoulderMid.y && m.elbow > 160) : null;

    // --- left vs right balance ---
    m.shoulderHeightDiff = safeRatio(S.L && S.R ? Math.abs(S.L.y - S.R.y) : null, torsoLen);
    m.hipHeightDiff = safeRatio(H.L && H.R ? Math.abs(H.L.y - H.R.y) : null, torsoLen);
    m.weightShift = safeRatio(
      (hipMid && ankleMid) ? hipMid.x - ankleMid.x : null, torsoLen);

    // --- things that only make sense over several frames ---
    // Movement over time, all in torso units so distance from the phone and
    // body size do not change the numbers.
    m.barDrift = this.track('barX', m.barX == null ? null : m.barX / torsoLen, 24);
    m.torsoWobble = this.track('torsoTilt', m.torsoTilt, 24);
    m.hingeWobble = this.track('hinge', m.hinge, 24);
    m.hipSwing = this.track('hipX', hipMid ? hipMid.x / torsoLen : null, 24);
    m.shoulderSway = this.track('shoulderX', shoulderMid ? shoulderMid.x / torsoLen : null, 24);

    // --- scale, for drawing and for "are you far enough away" ---
    m.torsoLen = torsoLen;
    m.bodyHeightFrac = (NOSE && ankleMid) ? Math.abs(ankleMid.y - NOSE.y) : null;

    return m;
  }
}

/* Plain-English name for each measurement, for the on-screen readout. */
export const METRIC_LABELS = {
  elbow: 'Elbow angle', knee: 'Knee angle', hip: 'Hip angle', ankle: 'Ankle angle',
  hinge: 'Hip hinge', torsoTilt: 'Torso lean', neck: 'Neck/upper back',
  bodyLine: 'Body line', depthBelowParallel: 'Squat depth', kneeGapRatio: 'Knee tracking',
  barDrift: 'Bar path', elbowDiff: 'Left/right arms', kneeDiff: 'Left/right legs',
  armpit: 'Arm angle from body', stanceRatio: 'Stance width',
};
