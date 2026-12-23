import { Analyzer } from '/home/user/ai-trainer/js/analyzer.js';
import { BY_ID } from '/home/user/ai-trainer/js/exercises.js';

const D = Math.PI / 180;
function rot(v, deg) { const c = Math.cos(deg * D), s = Math.sin(deg * D);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }; }
function norm(v) { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; }
function add(p, v, k) { return { x: p.x + v.x * k, y: p.y + v.y * k }; }

/* Build a side-on stick figure with the knee bent to `knee` degrees and the
 * torso tilted `tilt` degrees from vertical. kneeGap scales knee separation. */
function figure({ knee = 175, tilt = 10, kneeGap = 1.0, elbow = 170, hinge = null, neck = 160, prone = false, hipSag = 0 }) {
  if (prone) return proneFigure({ elbow, hipSag });
  const A = { x: 0.50, y: 0.90 };                       // ankle
  const K = { x: 0.52, y: 0.72 };                       // knee
  const uKA = norm({ x: A.x - K.x, y: A.y - K.y });
  const H = add(K, rot(uKA, knee), 0.19);               // hip, realizing knee angle
  let S;
  if (hinge != null) {                                   // realize a hip angle instead
    const uHK = norm({ x: K.x - H.x, y: K.y - H.y });
    S = add(H, rot(uHK, -hinge), 0.26);
  } else {
    S = add(H, rot({ x: 0, y: -1 }, tilt), 0.26);
  }
  const uSH = norm({ x: H.x - S.x, y: H.y - S.y });
  const EAR = add(S, rot({ x: -uSH.x, y: -uSH.y }, 180 - neck), 0.10);
  const uSE = norm({ x: 1, y: 0.2 });
  const E = add(S, uSE, 0.14);
  const uEW = norm(rot(uSE, 180 - elbow));
  const W = add(E, uEW, 0.14);
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  const set = (i, p, dx = 0) => { lm[i] = { x: p.x + dx, y: p.y, z: 0, visibility: 0.95 }; };
  set(0, EAR, 0.03); set(7, EAR, -0.01); set(8, EAR, 0.01);
  set(11, S, -0.01); set(12, S, 0.01);
  set(13, E, -0.01); set(14, E, 0.01);
  set(15, W, -0.01); set(16, W, 0.01);
  set(23, H, -0.02); set(24, H, 0.02);
  const halfGap = 0.045 * kneeGap;
  set(25, K, -halfGap); set(26, K, halfGap);
  set(27, A, -0.045); set(28, A, 0.045);
  set(29, A, -0.05); set(30, A, 0.05);
  set(31, { x: A.x, y: A.y + 0.01 }, -0.09); set(32, { x: A.x, y: A.y + 0.01 }, 0.09);
  return lm;
}

/* A horizontal body (push-up / plank), hips offset by hipSag (down = +). */
function proneFigure({ elbow = 170, hipSag = 0 }) {
  const S = { x: 0.30, y: 0.60 }, A = { x: 0.80, y: 0.64 };
  const H = { x: 0.55, y: 0.62 + hipSag };
  const uSE = norm({ x: 0.1, y: 1 });
  const E = add(S, uSE, 0.13);
  const W = add(E, norm(rot(uSE, 180 - elbow)), 0.13);
  const K = { x: 0.68, y: 0.63 };
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  const set = (i, p, dx = 0, dy = 0) => { lm[i] = { x: p.x + dx, y: p.y + dy, z: 0, visibility: 0.95 }; };
  set(0, S, -0.09, -0.03); set(7, S, -0.07, -0.02); set(8, S, -0.07, -0.02);
  set(11, S); set(12, S, 0, 0.01); set(13, E); set(14, E, 0, 0.01);
  set(15, W); set(16, W, 0, 0.01); set(23, H); set(24, H, 0, 0.01);
  set(25, K); set(26, K, 0, 0.01); set(27, A); set(28, A, 0, 0.01);
  set(29, A, 0.02); set(30, A, 0.02); set(31, A, 0.05); set(32, A, 0.05);
  return lm;
}

/* Play a movement: value goes start -> bottom -> start, then rests. */
function cycle(an, build, top, bottom, frames = 36, extra = {}) {
  let t = an.lastT || 0;
  const path = [];
  const half = Math.floor(frames / 2);
  for (let i = 0; i <= half; i++) path.push(top + (bottom - top) * (i / half));
  for (let i = 0; i < 4; i++) path.push(bottom);          // real reps pause at the bottom
  for (let i = 1; i <= half; i++) path.push(bottom + (top - bottom) * (i / half));
  for (let i = 0; i < 25; i++) path.push(top);           // settle at the top
  const out = [];
  for (const v of path) { t += 33; out.push(an.update(build(v, extra), 1.0, t)); }
  return out;
}

function report(label, states) {
  const reps = states.filter((s) => s.newRep).map((s) => s.newRep);
  const last = states[states.length - 1];
  console.log(`\n${label}`);
  console.log(`  reps counted: ${last.reps}   avg form score: ${last.formScore}`);
  for (const r of reps) console.log(`  rep ${r.index}: score ${r.score}, depth ${r.depth}°, faults: ${r.faults.map((f) => f.id).join(', ') || 'none'}`);
  return { reps, last };
}

// ---- SQUAT ----
let an = new Analyzer(BY_ID.squat);
report('SQUAT — deep, upright, knees tracking (should be ~1 rep, no faults)',
  cycle(an, (v) => figure({ knee: v, tilt: 20 }), 175, 78));

an = new Analyzer(BY_ID.squat);
report('SQUAT — only half way down (should COUNT the rep and flag depth)',
  cycle(an, (v) => figure({ knee: v, tilt: 20 }), 175, 112));

an = new Analyzer(BY_ID.squat);
report('SQUAT — tiny dip, barely moving (should count NOTHING)',
  cycle(an, (v) => figure({ knee: v, tilt: 20 }), 175, 150));

an = new Analyzer(BY_ID.squat);
report('SQUAT — standing perfectly still (should count NOTHING)',
  cycle(an, (v) => figure({ knee: v, tilt: 20 }), 175, 175));

an = new Analyzer(BY_ID.squat);
report('SQUAT — deep but folding forward (should flag torso)',
  cycle(an, (v) => figure({ knee: v, tilt: 20 + (175 - v) * 0.45 }), 175, 78));

an = new Analyzer(BY_ID.squat);
report('SQUAT — deep but knees caving in (should flag valgus)',
  cycle(an, (v) => figure({ knee: v, tilt: 20, kneeGap: v < 140 ? 0.5 : 1.0 }), 175, 78));

an = new Analyzer(BY_ID.squat);
report('SQUAT — three good reps in a row (should count 3)',
  [...cycle(an, (v) => figure({ knee: v, tilt: 20 }), 175, 78),
   ...cycle(an, (v) => figure({ knee: v, tilt: 20 }), 175, 78),
   ...cycle(an, (v) => figure({ knee: v, tilt: 20 }), 175, 78)]);

// ---- PUSH-UP ----
an = new Analyzer(BY_ID.pushup);
report('PUSH-UP — full depth, straight body (should be 1 rep, no faults)',
  cycle(an, (v) => figure({ prone: true, elbow: v }), 172, 80));

an = new Analyzer(BY_ID.pushup);
report('PUSH-UP — hips sagging (should flag sag)',
  cycle(an, (v) => figure({ prone: true, elbow: v, hipSag: 0.06 }), 172, 80));

an = new Analyzer(BY_ID.pushup);
report('PUSH-UP — only half way down (should count, flag depth)',
  cycle(an, (v) => figure({ prone: true, elbow: v }), 172, 120));

// ---- RDL ----
an = new Analyzer(BY_ID.rdl);
report('RDL — good hinge, shins vertical (should be 1 rep, no faults)',
  cycle(an, (v) => figure({ knee: 168, hinge: v, neck: 165 }), 172, 95));

an = new Analyzer(BY_ID.rdl);
report('RDL — turning it into a squat (should flag squatting)',
  cycle(an, (v) => figure({ knee: 172 - (172 - v) * 0.75, hinge: v, neck: 165 }), 172, 95));

// ---- PULL-UP ----
an = new Analyzer(BY_ID.pullup);
report('PULL-UP — chin over bar, full hang (should be 1 rep, no faults)',
  cycle(an, (v) => figure({ knee: 172, tilt: 5, elbow: v }), 170, 62));

an = new Analyzer(BY_ID.pullup);
report('PULL-UP — half reps only (should COUNT and flag top)',
  cycle(an, (v) => figure({ knee: 172, tilt: 5, elbow: v }), 170, 100));
