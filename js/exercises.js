/* exercises.js — what "good form" means for each movement.
 *
 * Every exercise says:
 *   metrics(h)  -> the joint angles we measure this frame
 *   rep         -> which angle counts reps, and the two thresholds
 *   checks      -> the form faults, each with the spoken cue
 *
 * A check with when:'frame' is tested on every frame; if it fails on more than
 * a quarter of the rep it is recorded as a fault for that rep.
 * A check with when:'rep' is tested once, on the rep's summary.
 */

import { L, angle, tiltFromVertical, mid } from './geom.js';

const BODY = [11, 12, 23, 24, 25, 26, 27, 28];
const UPPER = [11, 12, 13, 14, 15, 16, 23, 24];
const ARMS_TORSO = [11, 12, 13, 14, 15, 16, 23, 24];

/* Where the hip sits relative to the shoulder-to-ankle line.
 * Positive = hips sagging toward the floor. Negative = hips piked up. */
function hipDeviation(S, H, A) {
  if (!S || !H || !A) return null;
  const span = A.x - S.x;
  // Only trust this when the body really is laid out across the frame.
  if (Math.abs(span) < 0.15) return null;
  const t = (H.x - S.x) / span;
  const expectedY = S.y + t * (A.y - S.y);
  return H.y - expectedY; // screen y grows downward
}

export const EXERCISES = [
  {
    id: 'squat',
    name: 'Squat',
    group: 'Legs',
    type: 'rep',
    view: 'side',
    setup: 'Stand side-on to the phone, about 2.5 m away. Whole body in frame, feet to head.',
    required: BODY,
    rep: { metric: 'knee', downBelow: 125, upAbove: 150, downLabel: 'Bottom', upLabel: 'Standing' },
    depth: { metric: 'knee', good: 95, label: 'Squat depth' },
    metrics(h) {
      const HIP = h.p('HIP'), KNEE = h.p('KNEE'), ANK = h.p('ANKLE'), SH = h.p('SHOULDER');
      const kl = h.both('KNEE'), al = h.both('ANKLE');
      let kneeGap = null;
      if (kl[0] && kl[1] && al[0] && al[1]) {
        const ankSpan = Math.abs(al[0].x - al[1].x);
        if (ankSpan > 1e-4) kneeGap = Math.abs(kl[0].x - kl[1].x) / ankSpan;
      }
      return {
        knee: angle(HIP, KNEE, ANK),
        torsoTilt: tiltFromVertical(SH, HIP),
        kneeGap,
      };
    },
    checks: [
      { id: 'depth', when: 'rep', penalty: 22, cue: 'Go deeper — thighs to parallel',
        test: (r) => r.min.knee != null && r.min.knee > 103 },
      { id: 'lockout', when: 'rep', penalty: 10, cue: 'Stand all the way up at the top',
        test: (r) => r.max.knee != null && r.max.knee < 162 },
      { id: 'torso', when: 'frame', penalty: 18, cue: 'Chest up — you are folding forward',
        active: (m) => m.knee != null && m.knee < 130,
        test: (m) => m.torsoTilt != null && m.torsoTilt > 58 },
      { id: 'valgus', when: 'frame', penalty: 20, cue: 'Push your knees out, they are caving in',
        active: (m) => m.kneeGap != null && m.knee != null && m.knee < 140,
        test: (m) => m.kneeGap < 0.72 },
    ],
  },

  {
    id: 'pushup',
    name: 'Push-up',
    group: 'Chest',
    type: 'rep',
    view: 'side',
    setup: 'Phone on the floor, side-on to you, about 2 m away. Head to heels in frame.',
    required: BODY,
    rep: { metric: 'elbow', downBelow: 130, upAbove: 148, downLabel: 'Chest down', upLabel: 'Arms locked' },
    depth: { metric: 'elbow', good: 90, label: 'Depth' },
    metrics(h) {
      const SH = h.p('SHOULDER'), EL = h.p('ELBOW'), WR = h.p('WRIST');
      const HIP = h.p('HIP'), ANK = h.p('ANKLE');
      return {
        elbow: angle(SH, EL, WR),
        bodyLine: angle(SH, HIP, ANK),
        hipDev: hipDeviation(SH, HIP, ANK),
      };
    },
    checks: [
      { id: 'depth', when: 'rep', penalty: 22, cue: 'Lower your chest closer to the floor',
        test: (r) => r.min.elbow != null && r.min.elbow > 97 },
      { id: 'lockout', when: 'rep', penalty: 10, cue: 'Push all the way to straight arms',
        test: (r) => r.max.elbow != null && r.max.elbow < 158 },
      { id: 'sag', when: 'frame', penalty: 20, cue: 'Hips are sagging — squeeze your glutes',
        test: (m) => m.hipDev != null && m.hipDev > 0.035 },
      { id: 'pike', when: 'frame', penalty: 16, cue: 'Hips too high — bring them in line',
        test: (m) => m.hipDev != null && m.hipDev < -0.035 },
    ],
  },

  {
    id: 'plank',
    name: 'Plank',
    group: 'Core',
    type: 'hold',
    view: 'side',
    setup: 'Phone on the floor, side-on, about 2 m away. Head to heels in frame.',
    required: BODY,
    metrics(h) {
      const SH = h.p('SHOULDER'), EL = h.p('ELBOW'), HIP = h.p('HIP'), ANK = h.p('ANKLE');
      let stack = null;
      if (SH && EL) stack = Math.abs(SH.x - EL.x) / Math.max(1e-4, h.shoulderWidth);
      return {
        bodyLine: angle(SH, HIP, ANK),
        hipDev: hipDeviation(SH, HIP, ANK),
        stack,
      };
    },
    checks: [
      { id: 'sag', when: 'frame', penalty: 25, cue: 'Hips dropping — squeeze your glutes and brace',
        test: (m) => m.hipDev != null && m.hipDev > 0.03 },
      { id: 'pike', when: 'frame', penalty: 20, cue: 'Hips too high — lower them into line',
        test: (m) => m.hipDev != null && m.hipDev < -0.03 },
      { id: 'stack', when: 'frame', penalty: 12, cue: 'Shoulders over your elbows',
        active: (m) => m.stack != null,
        test: (m) => m.stack > 0.7 },
    ],
  },

  {
    id: 'lunge',
    name: 'Lunge',
    group: 'Legs',
    type: 'rep',
    view: 'side',
    setup: 'Stand side-on, 2.5 m away. Step forward with the leg nearest the phone.',
    required: BODY,
    rep: { metric: 'knee', downBelow: 135, upAbove: 150, downLabel: 'Bottom', upLabel: 'Standing' },
    depth: { metric: 'knee', good: 95, label: 'Front knee bend' },
    metrics(h) {
      const HIP = h.p('HIP'), KNEE = h.p('KNEE'), ANK = h.p('ANKLE'), SH = h.p('SHOULDER');
      let overToe = null;
      if (KNEE && ANK) {
        const shin = Math.hypot(KNEE.x - ANK.x, KNEE.y - ANK.y);
        if (shin > 1e-4) overToe = Math.abs(KNEE.x - ANK.x) / shin;
      }
      return {
        knee: angle(HIP, KNEE, ANK),
        torsoTilt: tiltFromVertical(SH, HIP),
        overToe,
      };
    },
    checks: [
      { id: 'depth', when: 'rep', penalty: 20, cue: 'Deeper — drop your back knee toward the floor',
        test: (r) => r.min.knee != null && r.min.knee > 103 },
      { id: 'torso', when: 'frame', penalty: 16, cue: 'Stay tall — stop leaning forward',
        active: (m) => m.knee != null && m.knee < 135,
        test: (m) => m.torsoTilt != null && m.torsoTilt > 28 },
      { id: 'overToe', when: 'frame', penalty: 14, cue: 'Front knee is drifting past your toes',
        active: (m) => m.overToe != null && m.knee != null && m.knee < 120,
        test: (m) => m.overToe > 0.45 },
    ],
  },

  {
    id: 'shoulderpress',
    name: 'Shoulder Press',
    group: 'Shoulders',
    type: 'rep',
    view: 'front',
    setup: 'Face the phone, 2.5 m away. Head and hips in frame with room above your head.',
    required: ARMS_TORSO,
    rep: { metric: 'elbow', downBelow: 120, upAbove: 148, downLabel: 'Racked', upLabel: 'Locked out' },
    depth: { metric: 'elbow', good: 90, label: 'Bottom position' },
    metrics(h) {
      const SH = h.p('SHOULDER'), EL = h.p('ELBOW'), WR = h.p('WRIST'), HIP = h.p('HIP');
      let wristStack = null;
      if (WR && EL) wristStack = Math.abs(WR.x - EL.x) / Math.max(1e-4, h.shoulderWidth);
      return {
        elbow: angle(SH, EL, WR),
        torsoTilt: tiltFromVertical(SH, HIP),
        wristStack,
        overhead: SH && WR ? SH.y - WR.y : null,
      };
    },
    checks: [
      { id: 'depth', when: 'rep', penalty: 18, cue: 'Bring the weight down to chin level',
        test: (r) => r.min.elbow != null && r.min.elbow > 100 },
      { id: 'lockout', when: 'rep', penalty: 16, cue: 'Press all the way to locked-out arms',
        test: (r) => r.max.elbow != null && r.max.elbow < 163 },
      { id: 'leanback', when: 'frame', penalty: 20, cue: 'Stop leaning back — brace your core',
        test: (m) => m.torsoTilt != null && m.torsoTilt > 16 },
      { id: 'wrists', when: 'frame', penalty: 12, cue: 'Stack your wrists over your elbows',
        active: (m) => m.wristStack != null && m.elbow != null && m.elbow > 140,
        test: (m) => m.wristStack > 0.38 },
    ],
  },

  {
    id: 'rdl',
    name: 'Romanian Deadlift',
    group: 'Hinge',
    type: 'rep',
    view: 'side',
    setup: 'Stand side-on, 2.5 m away. Whole body in frame. Keep the bar close to your legs.',
    required: BODY,
    rep: { metric: 'hinge', downBelow: 145, upAbove: 160, downLabel: 'Stretch', upLabel: 'Standing' },
    depth: { metric: 'hinge', good: 105, label: 'Hinge depth' },
    metrics(h) {
      const SH = h.p('SHOULDER'), HIP = h.p('HIP'), KNEE = h.p('KNEE'), ANK = h.p('ANKLE');
      const EAR = h.p('EAR');
      return {
        hinge: angle(SH, HIP, KNEE),
        knee: angle(HIP, KNEE, ANK),
        neck: angle(EAR, SH, HIP),
        shinTilt: tiltFromVertical(KNEE, ANK),
      };
    },
    checks: [
      { id: 'squatting', when: 'frame', penalty: 24, cue: 'You are squatting it — push your hips back, shins stay vertical',
        active: (m) => m.hinge != null && m.hinge < 150,
        test: (m) => m.knee != null && m.knee < 138 },
      { id: 'depth', when: 'rep', penalty: 18, cue: 'Hinge further — push the hips back until you feel the hamstrings',
        test: (r) => r.min.hinge != null && r.min.hinge > 128 },
      { id: 'lockout', when: 'rep', penalty: 12, cue: 'Stand tall and squeeze your glutes at the top',
        test: (r) => r.max.hinge != null && r.max.hinge < 168 },
      { id: 'rounding', when: 'frame', penalty: 20, cue: 'Keep your chest proud — your upper back is rounding',
        active: (m) => m.neck != null && m.hinge != null && m.hinge < 140,
        test: (m) => m.neck < 128,
        approximate: true },
    ],
  },

  {
    id: 'pullup',
    name: 'Pull-up',
    group: 'Back',
    type: 'rep',
    view: 'front',
    setup: 'Face the phone, 3 m away, bar and full body in frame.',
    required: UPPER,
    rep: { metric: 'elbow', downBelow: 125, upAbove: 145, downLabel: 'Chin up', upLabel: 'Dead hang' },
    depth: { metric: 'elbow', good: 70, label: 'Pull height' },
    metrics(h) {
      const SH = h.p('SHOULDER'), EL = h.p('ELBOW'), WR = h.p('WRIST'), HIP = h.p('HIP');
      const NOSE = h.pt(L.NOSE);
      return {
        elbow: angle(SH, EL, WR),
        chinOverBar: NOSE && WR ? WR.y - NOSE.y : null,
        hipX: HIP ? HIP.x : null,
        swing: h.wobble('hipX'),
      };
    },
    checks: [
      { id: 'top', when: 'rep', penalty: 22, cue: 'Pull higher — get your chin over the bar',
        test: (r) => r.min.elbow != null && r.min.elbow > 92 },
      { id: 'bottom', when: 'rep', penalty: 16, cue: 'Full dead hang at the bottom, straighten your arms',
        test: (r) => r.max.elbow != null && r.max.elbow < 158 },
      { id: 'kipping', when: 'frame', penalty: 18, cue: 'You are swinging — control it, no kipping',
        active: (m) => m.swing != null,
        test: (m) => m.swing > 0.12 },
    ],
  },

  {
    id: 'curl',
    name: 'Bicep Curl',
    group: 'Arms',
    type: 'rep',
    view: 'front',
    setup: 'Face the phone, 2.5 m away. Head to knees in frame.',
    required: ARMS_TORSO,
    rep: { metric: 'elbow', downBelow: 110, upAbove: 140, downLabel: 'Squeeze', upLabel: 'Extended' },
    depth: { metric: 'elbow', good: 50, label: 'Curl height' },
    metrics(h) {
      const SH = h.p('SHOULDER'), EL = h.p('ELBOW'), WR = h.p('WRIST'), HIP = h.p('HIP');
      let drift = null;
      if (EL && SH) drift = Math.abs(EL.x - SH.x) / Math.max(1e-4, h.shoulderWidth);
      const tilt = tiltFromVertical(SH, HIP);
      return { elbow: angle(SH, EL, WR), drift, torsoTilt: tilt, swing: h.wobble('torsoTilt') };
    },
    checks: [
      { id: 'rom', when: 'rep', penalty: 18, cue: 'Lower all the way — straighten your arms at the bottom',
        test: (r) => r.max.elbow != null && r.max.elbow < 152 },
      { id: 'top', when: 'rep', penalty: 14, cue: 'Curl higher and squeeze at the top',
        test: (r) => r.min.elbow != null && r.min.elbow > 62 },
      { id: 'drift', when: 'frame', penalty: 16, cue: 'Keep your elbows pinned to your sides',
        active: (m) => m.drift != null,
        test: (m) => m.drift > 0.55 },
      { id: 'swing', when: 'frame', penalty: 18, cue: 'Stop swinging your body — let the arms do the work',
        active: (m) => m.swing != null,
        test: (m) => m.swing > 9 },
    ],
  },

  {
    id: 'row',
    name: 'Bent-over Row',
    group: 'Back',
    type: 'rep',
    view: 'side',
    setup: 'Stand side-on, 2.5 m away, hinged over. Whole body in frame.',
    required: BODY,
    rep: { metric: 'elbow', downBelow: 125, upAbove: 145, downLabel: 'Pulled in', upLabel: 'Arms long' },
    depth: { metric: 'elbow', good: 80, label: 'Pull depth' },
    metrics(h) {
      const SH = h.p('SHOULDER'), EL = h.p('ELBOW'), WR = h.p('WRIST');
      const HIP = h.p('HIP'), KNEE = h.p('KNEE');
      const hinge = angle(SH, HIP, KNEE);
      return { elbow: angle(SH, EL, WR), hinge, rise: h.wobble('hinge') };
    },
    checks: [
      { id: 'rom', when: 'rep', penalty: 18, cue: 'Pull the weight all the way to your body',
        test: (r) => r.min.elbow != null && r.min.elbow > 100 },
      { id: 'upright', when: 'frame', penalty: 18, cue: 'Hinge over more — chest toward the floor',
        active: (m) => m.hinge != null,
        test: (m) => m.hinge > 148 },
      { id: 'rise', when: 'frame', penalty: 20, cue: 'Keep your chest down — you are heaving with your back',
        active: (m) => m.rise != null,
        test: (m) => m.rise > 17 },
    ],
  },
];

export const BY_ID = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));

/* Lifts the camera cannot judge reliably, but that still count toward your
 * strength progress. These are logged by hand in the Log tab. */
export const MANUAL_LIFTS = [
  'Bench Press', 'Incline Bench Press', 'Dumbbell Bench Press',
  'Barbell Deadlift', 'Sumo Deadlift', 'Barbell Back Squat', 'Front Squat',
  'Overhead Press', 'Barbell Row', 'Pendlay Row', 'Lat Pulldown',
  'Seated Cable Row', 'Leg Press', 'Leg Curl', 'Leg Extension',
  'Hip Thrust', 'Dumbbell Shoulder Press', 'Lateral Raise', 'Face Pull',
  'Dumbbell Curl', 'Hammer Curl', 'Tricep Pushdown', 'Skullcrusher',
  'Dip', 'Calf Raise', 'Farmer Carry', 'Other',
];
