/* test/sim.mjs — drive fake good and bad reps through the coach.
 *
 * Builds stick figures with known joint angles, plays them as a movement, and
 * prints what the analyser detected. Lets you change a threshold in
 * patterns.js and see the effect without going to the gym.
 *
 *   node test/sim.mjs
 */

import { Analyzer } from '../js/analyzer.js';
import { BY_NAME, COACHED, checksFor } from '../js/catalog.js';

const D = Math.PI / 180;
const rot = (v, d) => ({ x: v.x * Math.cos(d * D) - v.y * Math.sin(d * D),
                         y: v.x * Math.sin(d * D) + v.y * Math.cos(d * D) });
const norm = (v) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
const blank = () => Array.from({ length: 33 },
  () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* Place an elbow so the upper arm and forearm both keep their length and the
 * hand lands where we asked. Without this the "elbow angle" in a test figure is
 * whatever the arithmetic happens to produce, not the angle we meant. */
function elbowFor(S, W, l1, l2, bend) {
  let d = dist(S, W);
  if (d < 1e-6) d = 1e-6;
  const u = norm({ x: W.x - S.x, y: W.y - S.y });
  const clamped = Math.min(d, (l1 + l2) * 0.999);
  const a = (l1 * l1 - l2 * l2 + clamped * clamped) / (2 * clamped);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const base = add(S, u, a);
  return { x: base.x - u.y * h * bend, y: base.y + u.x * h * bend };
}

/* ---- SIDE-ON figure: the two shoulders nearly overlap ---- */
function side({ knee = 175, tilt = 10, hinge = null, elbow = 170, neck = 165,
                heelLift = 0, armLift = 0, barAt = null, pressReach = null }) {
  const A = { x: 0.50, y: 0.88 }, K = { x: 0.52, y: 0.70 };
  const uKA = norm({ x: A.x - K.x, y: A.y - K.y });
  const H = add(K, rot(uKA, knee), 0.19);
  let S;
  if (hinge != null) {
    const uHK = norm({ x: K.x - H.x, y: K.y - H.y });
    S = add(H, rot(uHK, -hinge), 0.26);
  } else {
    S = add(H, rot({ x: 0, y: -1 }, tilt), 0.26);
  }
  const uSH = norm({ x: H.x - S.x, y: H.y - S.y });
  const EAR = add(S, rot({ x: -uSH.x, y: -uSH.y }, 180 - neck), 0.10);
  let E, W;
  if (pressReach != null) {
    // Overhead press: the bar travels straight up from the shoulder.
    W = { x: S.x + (barAt == null ? 0 : barAt), y: S.y - pressReach };
    E = elbowFor(S, W, 0.14, 0.14, 1);
  } else {
    const uSE = norm(rot({ x: 0, y: 1 }, -armLift));
    E = add(S, uSE, 0.14);
    W = add(E, norm(rot(uSE, 180 - elbow)), 0.14);
    if (barAt != null) {           // lats holding the bar in against the legs
      W = { x: barAt, y: W.y };
      E = elbowFor(S, W, 0.14, 0.14, 1);
    }
  }
  const lm = blank();
  const set = (i, p, dx = 0, dy = 0) => { lm[i] = { x: p.x + dx, y: p.y + dy, z: 0, visibility: 0.95 }; };
  set(0, EAR, 0.03); set(2, EAR, 0.02); set(5, EAR, 0.02);
  set(7, EAR, -0.005); set(8, EAR, 0.005);
  set(11, S, -0.012); set(12, S, 0.012);
  set(13, E, -0.012); set(14, E, 0.012);
  set(15, W, -0.012); set(16, W, 0.012);
  set(19, W, -0.012, 0.03); set(20, W, 0.012, 0.03);
  set(23, H, -0.015); set(24, H, 0.015);
  set(25, K, -0.02); set(26, K, 0.02);
  set(27, A, -0.02); set(28, A, 0.02);
  set(29, A, -0.045, -heelLift); set(30, A, 0.045, -heelLift);
  set(31, A, -0.085, 0.012); set(32, A, 0.085, 0.012);
  return lm;
}

/* ---- FACING / BACK-ON figure: shoulders spread wide.
 * Facing the camera, YOUR left shoulder appears on the picture's right. ---- */
function facing({ sink = 0, kneeGap = 1, armpit = 10, reach = null,
                  back = false, shoulderTilt = 0, lean = 0 }) {
  const f = back ? -1 : 1;                     // flips left and right
  const hipY = 0.50 + sink, kneeY = 0.70, ankY = 0.90;
  const shY = hipY - 0.26;
  const lm = blank();
  const set = (i, x, y) => { lm[i] = { x, y, z: 0, visibility: 0.95 }; };
  const cx = 0.5 + lean;
  set(0, cx, shY - 0.16); set(2, cx - 0.02, shY - 0.17); set(5, cx + 0.02, shY - 0.17);
  set(7, cx - 0.045 * f, shY - 0.15); set(8, cx + 0.045 * f, shY - 0.15);
  set(11, cx + 0.10 * f, shY + shoulderTilt); set(12, cx - 0.10 * f, shY);
  set(23, cx + 0.07 * f, hipY); set(24, cx - 0.07 * f, hipY);
  // Hands either hang at a chosen angle from the body, or are a chosen
  // distance straight above the shoulder (hanging from a bar, or pressing).
  const SL = { x: cx + 0.10 * f, y: shY + shoulderTilt };
  const SR = { x: cx - 0.10 * f, y: shY };
  let WL, WR;
  if (reach != null) {
    WL = { x: SL.x + 0.02 * f, y: SL.y - reach };
    WR = { x: SR.x - 0.02 * f, y: SR.y - reach };
  } else {
    const dir = (sign) => norm(rot({ x: 0, y: 1 }, -armpit * sign));
    WL = add(SL, dir(f), 0.28);
    WR = add(SR, dir(-f), 0.28);
  }
  const EL = elbowFor(SL, WL, 0.14, 0.14, -f);
  const ER = elbowFor(SR, WR, 0.14, 0.14, f);
  set(13, EL.x, EL.y); set(14, ER.x, ER.y);
  set(15, WL.x, WL.y); set(16, WR.x, WR.y);
  set(19, WL.x, WL.y + 0.03); set(20, WR.x, WR.y + 0.03);
  set(23, cx + 0.07 * f, hipY); set(24, cx - 0.07 * f, hipY);
  set(25, cx + 0.075 * kneeGap * f, kneeY); set(26, cx - 0.075 * kneeGap * f, kneeY);
  set(27, cx + 0.075 * f, ankY); set(28, cx - 0.075 * f, ankY);
  set(29, cx + 0.075 * f, ankY + 0.01); set(30, cx - 0.075 * f, ankY + 0.01);
  set(31, cx + 0.08 * f, ankY + 0.03); set(32, cx - 0.08 * f, ankY + 0.03);
  return lm;
}

/* ---- face-down figure for push-ups and planks ---- */
function prone({ elbow = 170, hipSag = 0 }) {
  const S = { x: 0.28, y: 0.60 }, A = { x: 0.82, y: 0.64 };
  const H = { x: 0.55, y: 0.62 + hipSag }, K = { x: 0.69, y: 0.63 };
  const uSE = norm({ x: 0.1, y: 1 });
  const E = add(S, uSE, 0.13);
  const W = add(E, norm(rot(uSE, 180 - elbow)), 0.13);
  const lm = blank();
  const set = (i, p, dx = 0, dy = 0) => { lm[i] = { x: p.x + dx, y: p.y + dy, z: 0, visibility: 0.95 }; };
  set(0, S, -0.09, -0.03); set(2, S, -0.08, -0.035); set(5, S, -0.08, -0.025);
  set(7, S, -0.065, -0.02); set(8, S, -0.065, -0.015);
  set(11, S, 0, -0.008); set(12, S, 0, 0.008);
  set(13, E, 0, -0.008); set(14, E, 0, 0.008);
  set(15, W, 0, -0.008); set(16, W, 0, 0.008);
  set(19, W, 0.02, -0.008); set(20, W, 0.02, 0.008);
  set(23, H, 0, -0.008); set(24, H, 0, 0.008);
  set(25, K, 0, -0.008); set(26, K, 0, 0.008);
  set(27, A, 0, -0.008); set(28, A, 0, 0.008);
  set(29, A, 0.02, -0.008); set(30, A, 0.02, 0.008);
  set(31, A, 0.05, -0.008); set(32, A, 0.05, 0.008);
  return lm;
}

/* ---- play a movement: hold, descend, pause, return, settle ---- */
const shrink = (lm) => lm.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 0.8, y: 0.14 + p.y * 0.8 }));
/* The same figure as a tall phone picture sees it. */
const portrait = (lm) => shrink(lm).map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) / 0.5625 * 0.9, y: 0.5 + (p.y - 0.5) * 0.9 }));

/* Lying hip thrust: shoulders on a bench, `drop` = how far the hips are lowered. */
function thrust(drop) {
  const lm = blank(); const set = (is, x, y) => is.forEach((i, k) => { lm[i] = { x: x + k * 0.01, y, z: 0, visibility: 0.95 }; });
  set([0, 2, 5, 7, 8], 0.22, 0.52); set([11, 12], 0.30, 0.55); set([13, 14], 0.33, 0.62); set([15, 16], 0.42, 0.6);
  set([23, 24], 0.47, 0.55 + drop); set([25, 26], 0.64, 0.55); set([27, 28], 0.64, 0.75); set([29, 30], 0.62, 0.77); set([31, 32], 0.70, 0.77);
  return lm;
}
/* Facing the phone with both hands held `off` to one side; `bend` tips the trunk. */
function hands(off, bend = 0) {
  const lm = facing({});
  for (const i of [13, 14]) lm[i].x += off / 2;
  for (const i of [15, 16, 19, 20]) { lm[i].x = 0.5 + off + (i % 2 ? 0.02 : -0.02); lm[i].y = 0.42; }
  for (let i = 0; i < 17; i++) lm[i].x += bend;
  return lm;
}
/* Lying on one side, chest to the phone. */
function lyingSide(drop) {
  const lm = blank(); const set = (i, x, y) => { lm[i] = { x, y, z: 0, visibility: 0.95 }; };
  for (const [l, r, x, y] of [[11, 12, 0.3, 0.5], [23, 24, 0.55, 0.58 + drop], [25, 26, 0.7, 0.62], [27, 28, 0.84, 0.66], [29, 30, 0.86, 0.66], [31, 32, 0.86, 0.68]]) { set(l, x, y - 0.08); set(r, x, y + 0.08); }
  set(0, 0.2, 0.47); set(7, 0.2, 0.44); set(8, 0.2, 0.5); set(13, 0.3, 0.3); set(14, 0.3, 0.7); set(15, 0.3, 0.2); set(16, 0.25, 0.72);
  return lm;
}

function play(an, build, top, bottom, { frames = 30, pause = 5, rest = 40, warm = 36, aspect = 1, view = shrink } = {}) {
  const path = [];
  for (let i = 0; i < warm; i++) path.push(top);          // stand still: calibration
  const half = Math.floor(frames / 2);
  for (let i = 0; i <= half; i++) path.push(top + (bottom - top) * (i / half));
  for (let i = 0; i < pause; i++) path.push(bottom);
  for (let i = 1; i <= half; i++) path.push(bottom + (top - bottom) * (i / half));
  for (let i = 0; i < rest; i++) path.push(top);
  let t = an.lastT || 0;
  const out = [];
  for (const v of path) { t += 33; out.push(an.update(view(build(v)), aspect, t)); }
  return out;
}

let pass = 0, fail = 0;
function check(label, states, want) {
  const reps = states.filter((s) => s.newRep).map((s) => s.newRep);
  const last = states[states.length - 1];
  const got = {
    reps: last.reps,
    faults: [...new Set(reps.flatMap((r) => r.faults.map((f) => f.id)))].sort(),
    view: last.view,
  };
  const wantFaults = (want.faults || []).slice().sort();
  const ok = got.reps === want.reps
    && JSON.stringify(got.faults) === JSON.stringify(wantFaults)
    && (!want.view || got.view === want.view);
  (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) {
    console.log(`        wanted ${want.reps} rep(s), faults [${wantFaults}]${want.view ? `, view ${want.view}` : ''}`);
    console.log(`        got    ${got.reps} rep(s), faults [${got.faults}], view ${got.view}`);
  } else if (reps.length) {
    const r = reps[0];
    console.log(`        rep 1 scored ${r.score}/100${r.faults.length ? ` — ${r.faults.map((f) => `${f.id}(${f.severity})`).join(', ')}` : ''}`);
  }
}

const A = (name) => new Analyzer(BY_NAME[name.toLowerCase()]);

console.log('\n=== CAMERA POSITION DETECTION ===');
for (const [label, build, want] of [
  ['stood side-on is recognised as a side view', () => side({ knee: 175 }), 'side'],
  ['facing the phone is recognised as a front view', () => facing({}), 'front'],
  ['back to the phone is recognised as a back view', () => facing({ back: true }), 'back'],
]) {
  const an = A('Back Squat');
  let st;
  for (let i = 0, t = 0; i < 25; i++) { t += 33; st = an.update(build(), 1.0, t); }
  const ok = st.view === want;
  (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` — got "${st.view}"`}`);
}

console.log('\n=== SQUAT, FILMED FROM THE SIDE ===');
check('deep, upright, heels down', play(A('Back Squat'), (v) => side({ knee: v, tilt: 22 }), 175, 78),
  { reps: 1, faults: [], view: 'side' });
check('stops well above parallel', play(A('Back Squat'), (v) => side({ knee: v, tilt: 22 }), 175, 120),
  { reps: 1, faults: ['depth'] });
check('folds forward through the bottom half',
  play(A('Back Squat'), (v) => side({ knee: v, tilt: v < 140 ? 64 : 22 }), 175, 78),
  { reps: 1, faults: ['torso'] });
check('heels lifting off the floor',
  play(A('Back Squat'), (v) => side({ knee: v, tilt: 22, heelLift: v < 140 ? 0.045 : 0 }), 175, 78),
  { reps: 1, faults: ['heels'] });
check('tiny dip is ignored', play(A('Back Squat'), (v) => side({ knee: v, tilt: 22 }), 175, 162),
  { reps: 0, faults: [] });
check('standing perfectly still counts nothing',
  play(A('Back Squat'), (v) => side({ knee: v, tilt: 22 }), 175, 175), { reps: 0, faults: [] });

console.log('\n=== SQUAT, FILMED FROM THE FRONT (knee bend is hidden, depth still works) ===');
check('deep squat still counts from the front',
  play(A('Back Squat'), (v) => facing({ sink: v }), 0, 0.21, { warm: 250 }),
  { reps: 1, faults: [], view: 'front' });
check('at a wrong angle nothing is said, not even about the knees',
  play(A('Back Squat'), (v) => facing({ sink: v, kneeGap: v > 0.07 ? 0.45 : 1 }), 0, 0.21, { warm: 250 }),
  { reps: 1, faults: [] });

console.log('\n=== HINGE / DEADLIFT ===');
check('clean RDL: shins vertical, flat back, bar on the legs',
  play(A('Romanian Deadlift'), (v) => side({ knee: 168, hinge: v, neck: 168, barAt: 0.50 }), 172, 95),
  { reps: 1, faults: [] });
check('RDL with the bar drifting away from the legs is DANGER',
  play(A('Romanian Deadlift'), (v) => side({ knee: 168, hinge: v, neck: 168, barAt: 0.14 }), 172, 95),
  { reps: 1, faults: ['bardrift'] });
check('turning it into a squat',
  play(A('Romanian Deadlift'), (v) => side({ knee: 172 - (172 - v) * 0.65, hinge: v, neck: 168, barAt: 0.50 }), 172, 95),
  { reps: 1, faults: ['depth', 'squatting'] });
check('back rounding is flagged as DANGER',
  play(A('Deadlift'), (v) => side({ knee: 168, hinge: v, neck: v < 145 ? 112 : 168, barAt: 0.50 }), 172, 95),
  { reps: 1, faults: ['rounding'] });

console.log('\n=== PUSH ===');
check('clean push-up', play(A('Push-Up'), (v) => prone({ elbow: v }), 172, 80),
  { reps: 1, faults: [] });
check('hips sagging', play(A('Push-Up'), (v) => prone({ elbow: v, hipSag: 0.06 }), 172, 80),
  { reps: 1, faults: ['sag'] });
check('half-range push-up', play(A('Push-Up'), (v) => prone({ elbow: v }), 172, 120),
  { reps: 1, faults: ['depth'] });
check('bench press ignores the hip checks it cannot use',
  play(A('Barbell Bench Press'), (v) => prone({ elbow: v, hipSag: 0.06 }), 172, 80),
  { reps: 1, faults: [] });

console.log('\n=== OVERHEAD PRESS ===');
check('clean press: straight bar path, no lean',
  play(A('Shoulder Press'), (v) => side({ knee: 172, tilt: 8, pressReach: v, barAt: 0 }), 0.279, 0.19),
  { reps: 1, faults: [] });
check('leaning back to press is DANGER',
  play(A('Shoulder Press'), (v) => side({ knee: 172, tilt: v < 0.24 ? 26 : 8, pressReach: v, barAt: 0 }), 0.279, 0.19),
  { reps: 1, faults: ['leanback'] });

console.log('\n=== PULL ===');
/* Hanging from a bar: the hands stay put and the whole body goes up. */
function onBar(reach) { return facing({ reach }).map((p) => ({ ...p, y: p.y - (0.275 - reach) })); }
{
  /* The whole story, second by second: walk in, reach, jump up, hang, three
   * pull-ups, drop off, shake the arms out, walk away. Only three may count. */
  const an = A('Pull-Up'), log = [];
  let t = 0;
  const go = (sec, f) => { for (let i = 0; i < sec * 30; i++) { t += 33; const st = an.update(shrink(f(i / (sec * 30))), 1, t); log.push(st.reps); } };
  const move = (pts, dx, dy) => pts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2, arms = (k) => Math.abs(Math.sin(k * Math.PI * 3));
  const mix = (a, b, k) => a.map((p, i) => ({ ...p, x: p.x + (b[i].x - p.x) * k, y: p.y + (b[i].y - p.y) * k }));
  const ground = 0.09, stand = move(facing({}), 0, ground), hang = onBar(0.275), ready = move(facing({ reach: 0.12 }), 0, ground);
  go(2, (k) => move(facing({ armpit: 10 + 30 * arms(k) }), 0.2 * (1 - k), ground));        // walk in, arms swinging
  go(1.2, () => stand);                                                                     // stand still
  go(0.6, (k) => mix(stand, ready, ease(k)));                                               // hands up by the head
  go(0.5, () => ready);
  go(0.35, (k) => mix(ready, hang, ease(k)));                                               // jump to the bar
  go(1, () => hang);
  const before = an.reps;
  for (let r = 0; r < 3; r++) go(2.4, (k) => onBar(0.275 - 0.155 * ease(k < 0.5 ? k * 2 : 2 - k * 2)));
  go(0.4, () => hang);
  const after = an.reps;
  go(0.3, (k) => mix(hang, ready, k));                                                      // let go and land
  go(0.6, (k) => mix(ready, stand, ease(k)));
  go(3, (k) => move(facing({ armpit: 10 + 60 * arms(k) }), 0, ground));                     // shake the arms
  go(2, (k) => move(facing({ armpit: 10 + 30 * arms(k) }), 0.2 * k, ground));               // walk off
  an.finish();
  const ok = before === 0 && after === 3 && an.reps === 3 && Math.max(...log) === 3;
  (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  pull-ups: jumping up and dropping off do not count (before ${before}, after three ${after}, at the end ${an.reps})`);
}
/* Film a story: each part lasts `sec` seconds and draws the figure for k = 0…1. */
function story(an) {
  let t = 0;
  const go = (sec, f) => { for (let i = 0; i < sec * 15; i++) { t += 66; go.last = an.update(shrink(f(i / (sec * 15))), 1, t); for (const c of go.last.activeFaults) go.said.add(c.id); } };
  go.said = new Set();
  return go;
}
const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2, there = (k) => ease(k < 0.5 ? k * 2 : 2 - k * 2);
const verdict = (ok, text) => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); };
{
  // A band and a box: hang, step up on the box to rest, three pull-ups, step off.
  const an = A('Pull-Up'), go = story(an), up = (d) => facing({ reach: 0.27 - d }).map((p) => ({ ...p, y: p.y - d }));
  go(1.5, () => facing({ armpit: 12 })); go(1.5, () => up(0));
  go(0.6, (k) => up(0.09 * ease(k))); go(3, () => up(0.09)); go(0.6, (k) => up(0.09 - 0.09 * ease(k))); const before = an.reps;
  for (let r = 0; r < 3; r++) { go(1, () => up(0)); go(2, (k) => up(0.18 * there(k))); }
  go(1, () => up(0)); go(0.6, (k) => up(0.09 * ease(k))); go(2, () => up(0.09)); an.finish();
  verdict(before === 0 && an.reps === 3, `stepping up onto a box is not a pull-up (${before} before, ${an.reps} of 3)`);
}
{
  // Between reps up on the box for a rest: more than half a pull-up, but you stay there. A tired rep comes down.
  const an = A('Pull-Up'), go = story(an), up = (d) => facing({ reach: 0.27 - d }).map((p) => ({ ...p, y: p.y - d }));
  const pull = (n, d) => { for (let r = 0; r < n; r++) { go(1, () => up(0)); go(2, (k) => up(d * there(k))); } go(1, () => up(0)); };
  go(1.5, () => facing({ armpit: 12 })); pull(3, 0.18);
  go(0.6, (k) => up(0.115 * ease(k))); go(4, () => up(0.115)); go(0.6, (k) => up(0.115 - 0.115 * ease(k))); const box = an.reps;
  pull(2, 0.115); an.finish();
  verdict(box === 3 && an.reps === 5, `resting high on the box is not a pull-up, a short tired one is (${box} of 3, then ${an.reps} of 5)`);
}
{
  // Three pull-ups, a rest, take hold again and change legs on the box, two more.
  const an = A('Pull-Up'), go = story(an), up = (d) => facing({ reach: 0.27 - d }).map((p) => ({ ...p, y: p.y - d }));
  const pull = (n) => { for (let r = 0; r < n; r++) { go(1, () => up(0)); go(2, (k) => up(0.18 * there(k))); } go(1, () => up(0)); };
  go(1.5, () => facing({ armpit: 12 })); pull(3); go(4, () => facing({ armpit: 12 }));
  go(0.7, () => up(0)); go(1.2, (k) => up(0.108 * there(k))); const swap = an.reps; pull(2); an.finish();
  verdict(swap === 3 && an.reps === 5, `changing legs on the box after a rest is not a pull-up (${swap} of 3, then ${an.reps} of 5)`);
}
{
  // Deadlifts with big plates: the legs are hidden, so the tracker makes them up, badly.
  const run = (name, bottom, pickUp) => {
    const an = A(name), go = story(an);
    let n = 0;
    const pose = (tilt) => {
      const p = side({ knee: 172, tilt }), wild = ++n % 7 < 4 ? 0.22 : -0.2;
      if (tilt > 20) for (const i of [25, 26, 27, 28]) p[i] = { ...p[i], x: p[i].x + wild, y: p[i].y - 0.05, visibility: 0.6 };
      return p.map((q, i) => (i < 25 ? { ...q, y: q.y + 0.1 * Math.max(0, tilt - 60) / 25 } : q));
    };
    go(3, () => pose(8)); go(1, (k) => pose(8 + 75 * ease(k)));                        // stand, bend down to the bar
    go(3, (k) => pose(83 + 5 * Math.sin(k * 20)));                                     // fiddle with the grip
    if (pickUp) { go(1, (k) => pose(83 - 75 * ease(k))); go(1.5, () => pose(8)); for (let r = 0; r < 5; r++) go(3, (k) => pose(8 + (bottom - 8) * there(k))); }
    else for (let r = 0; r < 5; r++) { go(1, (k) => pose(83 - 75 * ease(k))); go(1, () => pose(8)); if (r < 4) { go(1, (k) => pose(8 + 75 * ease(k))); go(0.6, () => pose(83)); } }
    go(2, () => pose(8)); an.finish();
    const said = new Set([...go.said, ...an.repLog.flatMap((r) => r.faults.map((f) => f.id))]);
    return { reps: an.reps, said: [...said].filter((x) => ['squatting', 'bardrift'].includes(x)) };
  };
  const a = run('Romanian Deadlift', 83, false), b = run('Deadlift', 83, false), c = run('Romanian Deadlift', 60, true);
  verdict(a.reps === 5 && !a.said.length && b.reps === 5 && !b.said.length, `deadlifts behind plates: counted right, and nothing made up about the knees (${a.reps} and ${b.reps} of 5) ${a.said}${b.said}`);
  verdict(c.reps === 5, `picking the bar up from the floor is not a Romanian deadlift (${c.reps} of 5)`);
}
{
  // Bend down to look at the bar, stand up, talk; then five reps; let go of it and stand up.
  const an = A('Romanian Deadlift'), go = story(an);
  const pose = (tilt, bar) => side({ knee: 172, tilt }).map((q, i) => (i >= 15 && i <= 22 && bar ? { ...q, visibility: 0.25 } : q));
  const updown = (bar) => { go(1, (k) => pose(8 + 75 * ease(k), bar)); go(0.5, () => pose(83, bar)); go(1, (k) => pose(83 - 75 * ease(k), bar)); go(1, () => pose(8, bar)); };
  go(3, () => pose(8)); updown(false); go(3, () => pose(8));
  for (let r = 0; r < 5; r++) updown(true);
  go(1, (k) => pose(8 + 65 * ease(k), true)); go(1, (k) => pose(73 - 65 * ease(k), false)); go(3, () => pose(8)); an.finish();
  verdict(an.reps === 5, `bending down and standing up without the bar is not a deadlift (${an.reps} of 5)`);
}
{
  // One dumbbell: five presses with one arm, change hands, five with the other, put it down.
  const an = A('Dual Dumbbell Shoulder Press'), go = story(an);
  const low = facing({ armpit: 12 });
  const arm = (q, reach, wave = 0) => { const a = facing({ reach }), free = facing({ armpit: 12 + wave }); return a.map((p, i) => ([11, 13, 15, 17, 19, 21].includes(i) === (q === 'L') || i < 11 || i > 22 ? p : free[i])); };
  const mix = (a, b, k) => a.map((p, i) => ({ ...p, x: p.x + (b[i].x - p.x) * k, y: p.y + (b[i].y - p.y) * k }));
  go(2, () => low);
  for (const q of ['L', 'R']) {
    go(1, (k) => mix(low, arm(q, 0.06), ease(k))); go(0.8, () => arm(q, 0.06));
    for (let r = 0; r < 5; r++) go(1.8, (k) => arm(q, 0.06 + 0.2 * there(k), r === 0 ? 70 * there(k) : 0));      // the free arm waves for balance
    go(1, (k) => mix(arm(q, 0.06), low, ease(k))); go(2, () => low);
  }
  an.finish();
  const said = an.repLog.flatMap((r) => r.faults.map((f) => f.id));
  verdict(an.reps === 10 && !said.includes('depth') && !said.includes('asym'), `one-arm presses: changing hands does not count (${an.reps} of 10) ${[...new Set(said)]}`);
}
{
  // The same idea for weights: lift them up, five presses, put them down, walk off.
  const an = A('Shoulder Press'); let t = 0;
  const go = (sec, f) => { for (let i = 0; i < sec * 30; i++) { t += 33; an.update(shrink(f(i / (sec * 30))), 1, t); } };
  const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2, mix = (a, b, k) => a.map((p, i) => ({ ...p, x: p.x + (b[i].x - p.x) * k, y: p.y + (b[i].y - p.y) * k }));
  const down = facing({ armpit: 12 }), rack = facing({ reach: 0.12 });
  const swingArms = (k) => mix(down, facing({ reach: 0.02 }), Math.abs(Math.sin(k * Math.PI * 2)));
  go(1.5, () => down); go(3, swingArms); go(1.5, (k) => mix(down, rack, ease(k))); go(1, () => rack);
  for (let r = 0; r < 5; r++) go(2.2, (k) => facing({ reach: 0.12 + 0.155 * ease(k < 0.5 ? k * 2 : 2 - k * 2) }));
  go(0.8, () => rack); go(1, (k) => mix(rack, down, ease(k))); go(3, swingArms); go(2, () => down);
  an.finish(); const ok = an.reps === 5; (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  presses: lifting the weights and putting them down do not count (${an.reps} of 5)`);
}
{
  // Reaching for the bar again and again without ever hanging is nothing.
  const an = A('Pull-Up'); let t = 0;
  for (let i = 0; i < 300; i++) { t += 33; an.update(shrink(facing({ reach: 0.2 + 0.075 * Math.sin(i / 8) })), 1, t); }
  an.finish(); const ok = an.reps === 0; (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  moving the hands up and down is not a pull-up (${an.reps})`);
}
check('full-range pull-up', play(A('Pull-Up'), onBar, 0.275, 0.12),
  { reps: 1, faults: [] });
check('half pull-up is counted and flagged',
  play(A('Pull-Up'), onBar, 0.275, 0.205),
  { reps: 1, faults: ['top'] });

console.log('\n=== EVERY OTHER PATTERN: does it count, and stay quiet on a clean rep? ===');
check('bent-over row', play(A('Pendlay Row'), (v) => side({ knee: 160, hinge: 105, elbow: v }), 172, 75), { reps: 1, faults: [] });
check('row, heaving with the back', play(A('Pendlay Row'), (v) => side({ knee: 160, hinge: 105 + (172 - v) * 0.4, elbow: v }), 172, 75), { reps: 1, faults: ['heave'] });
check('triceps pushdown', play(A('Cable Triceps Push-Down'), (v) => side({ knee: 172, tilt: 5, elbow: v }), 85, 172), { reps: 1, faults: [] });
check('lateral raise', play(A('Dumbbell Lateral Raise'), (v) => facing({ armpit: v }), 8, 90), { reps: 1, faults: [] });
check('lateral raise, too low', play(A('Dumbbell Lateral Raise'), (v) => facing({ armpit: v }), 8, 64), { reps: 1, faults: ['height'] });
check('hip thrust', play(A('Barbell Hip Thrust'), thrust, 0, 0.14), { reps: 1, faults: [] });
check('clean and press: one lift is one rep', play(A('Log Clean and Press'), (v) => side({ knee: 170, tilt: 5, pressReach: v }), -0.26, 0.26, { frames: 20 }), { reps: 1, faults: [] });
check('lunge', play(A('Dumbbell Split Squat'), (v) => side({ knee: v, tilt: 6 }), 165, 88), { reps: 1, faults: [] });
{ // rotation swings left and right of centre rather than away and back
  const an = A('Kettlebell Woodchop'); let t = 0, st;
  for (let i = 0; i < 36; i++) st = an.update(shrink(hands(0)), 1, t += 33);
  for (let i = 0; i < 180; i++) st = an.update(shrink(hands(0.2 * Math.sin(-i / 60 * 2 * Math.PI))), 1, t += 33);
  const ok = st.reps === 3; (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  rotation counts 3 full swings (${st.reps})`);
}
for (const [name, build, want] of [['Suitcase Carry', () => hands(0, 0), []], ['Suitcase Carry', () => hands(0, 0.08), ['lean']],
  ['Side Plank Hold on Forearm', () => lyingSide(0), []], ['Side Plank Hold on Forearm', () => lyingSide(0.09), ['sag']]]) {
  const an = A(name); let t = 0, st;
  for (let i = 0; i < 70; i++) st = an.update(shrink(build()), 1, t += 33);
  const got = st.activeFaults.map((f) => f.id);
  const ok = String(got) === String(want) && st.holdMs > 800 && st.guidance?.level !== 'view';
  (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: expected [${want}], got [${got}]${st.guidance ? ' — ' + st.guidance.text : ''}`);
}

console.log('\n=== PHONE HELD UPRIGHT (tall picture) ===');
check('squat from the side', play(A('Back Squat'), (v) => side({ knee: v, tilt: 22 }), 175, 78, { aspect: 0.5625, view: portrait }), { reps: 1, faults: [], view: 'side' });
check('squat from the front', play(A('Back Squat'), (v) => facing({ sink: v }), 0, 0.21, { warm: 250, aspect: 0.5625, view: portrait }), { reps: 1, faults: [], view: 'front' });

console.log('\n=== HOLDS ===');
{
  const an = A('Front Plank');
  let t = 0, st;
  for (let i = 0; i < 130; i++) { t += 33; st = an.update(prone({ elbow: 90 }), 1.0, t); }
  const ok = st.formScore >= 90 && st.holdMs > 2500;
  (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  good plank scores well (${st.formScore}/100 over ${Math.round(st.holdMs / 1000)}s)`);
}
{
  const an = A('Front Plank');
  let t = 0, st;
  for (let i = 0; i < 90; i++) { t += 33; st = an.update(prone({ elbow: 90, hipSag: 0.07 }), 1.0, t); }
  const sagging = st.activeFaults.some((f) => f.id === 'sag' && f.severity === 'danger');
  const ok = sagging && st.formScore < 40;
  (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  sagging plank is a live DANGER alert (${st.formScore}/100)`);
}

console.log('\n=== CAMERA IN THE WRONG PLACE ===');
{
  const an = A('Romanian Deadlift');          // wants a side view
  let t = 0, st;
  for (let i = 0; i < 30; i++) { t += 33; st = an.update(facing({}), 1.0, t); }
  const ok = st.guidance && st.guidance.level === 'view' && /side/i.test(st.guidance.text);
  (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  facing the phone for an RDL asks you to turn side-on`);
  if (ok) console.log(`        says: "${st.guidance.text.slice(0, 80)}…"`);
}
{
  const an = A('Pull-Up');                    // wants a front view
  let t = 0, st;
  for (let i = 0; i < 30; i++) { t += 33; st = an.update(side({ knee: 175 }), 1.0, t); }
  const ok = st.guidance && st.guidance.level === 'view';
  (ok ? pass++ : fail++);
  console.log(`${ok ? 'PASS' : 'FAIL'}  standing side-on for a pull-up asks you to turn and face`);
}

{
  const say = (label, ok, note = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} ${note}`); };
  for (const [from, build] of [['the front', (v) => facing({ sink: v })], ['behind', (v) => facing({ sink: v, back: true })]]) {
    const an = A('Back Squat'); const st = play(an, build, 0, 0.09, { warm: 250 }).at(-1);   // a shallow squat
    say(`back squat from ${from}: counted, but no score and no comment`, an.reps === 1 && an.repLog[0].score === null && !an.repLog[0].faults.length && st.formScore === null && st.guidance?.want === 'side', JSON.stringify(an.repLog.map((r) => r.faults.map((f) => f.id))));
  }
  { // facing the phone, then turning: it waits for the turn and then starts
    const an = A('Back Squat'); let t = 0, st; const go = [];
    for (let i = 0; i < 90; i++) { st = an.update(shrink(facing({})), 1, t += 33); if (st.started) go.push('early'); }
    for (let i = 0; i < 70; i++) { st = an.update(shrink(side({ knee: 175, tilt: 5 })), 1, t += 33); if (st.started) go.push('after'); }
    say('waits for you to turn, then says go', String(go) === 'after' && !st.guidance, String(go));
  }
  { const an = A('Front Plank'); let t = 0, st; for (let i = 0; i < 330; i++) st = an.update(shrink(facing({})), 1, t += 33);
    say('a hold at a wrong angle is timed but not scored', st.holdMs > 1000 && st.formScore === null && an.unjudged() >= 1); }
  const odd = COACHED.filter((e) => !e.goodViews.includes(e.view) || !e.camera?.where || !e.camera?.why || (e.goodViews.includes('side') && e.goodViews.length > 1) || !checksFor(e, e.view).length);
  say('every movement has one best angle, a reason, and something to check from there', !odd.length, `${COACHED.length} movements ${odd.map((e) => e.name)}`);
}

console.log('\n=== GETTING READY AND FINISHING IS NOT TRAINING ===');
{
  const say = (label, ok, note = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} ${note}`); };
  const shift = (lm, dx) => lm.map((p) => ({ ...p, x: p.x + dx }));
  const mix = (a, b, k) => a.map((p, i) => ({ ...p, x: p.x + (b[i].x - p.x) * k, y: p.y + (b[i].y - p.y) * k }));
  /* Plays one picture per step at the speed of a phone. Returns every state. */
  const film = (an, n, at) => { const out = []; let t = an.lastT || 0; for (let i = 0; i < n; i++) out.push(an.update(shrink(at(i / n, i)), 1, t += 66)); return out; };
  const wave = (k, reps) => (1 - Math.cos(k * reps * 2 * Math.PI)) / 2;
  const most = (states) => Math.max(...states.map((s) => s.reps));
  const cues = (states) => [...new Set(states.flatMap((s) => s.activeFaults.map((f) => f.id)))];

  { // raising your arms while walking in, then six raises, then walking off
    const an = A('Dumbbell Lateral Raise');
    const before = film(an, 60, (k) => shift(facing({ armpit: 8 + 70 * wave(k, 2) }), -0.35 + 0.35 * k));
    film(an, 40, () => facing({ armpit: 8 }));
    film(an, 240, (k) => facing({ armpit: 8 + 82 * wave(k, 6) }));
    const set = an.reps; film(an, 24, (k) => shift(facing({ armpit: 8 + 70 * wave(k, 1) }), 0.35 * k));   // about half a metre a second
    say('raises: walking in and out is not counted', most(before) === 0 && set === 6 && an.reps === 6, `${most(before)} / ${set} / ${an.reps}`);
  }
  { // lifting the bar out of the rack: a small dip with a step back
    const an = A('Back Squat'), stand = side({ knee: 175, tilt: 5 });
    film(an, 45, () => stand);
    const rack = film(an, 60, (k) => shift(side({ knee: 175 - 25 * wave(Math.min(1, k * 2), 1), tilt: 8 }), k > 0.4 ? 0.12 * (k - 0.4) / 0.6 : 0));
    film(an, 25, () => shift(stand, 0.12));
    film(an, 200, (k) => shift(side({ knee: 175 - 97 * wave(k, 5), tilt: 15 }), 0.12));
    say('squat: ducking under the bar is not a rep', most(rack) === 0 && an.reps === 5, `${most(rack)} / ${an.reps}`);
  }
  { // standing with the dumbbells, then bending over
    const an = A('Dual Dumbbell Bent-Over Row'), up = side({ knee: 172, tilt: 4 }), over = side({ knee: 160, hinge: 95, elbow: 170 });
    const before = [...film(an, 40, () => up), ...film(an, 20, (k) => mix(up, over, k))];
    film(an, 30, () => over);
    const during = film(an, 200, (k) => side({ knee: 160, hinge: 95, elbow: 170 - 95 * wave(k, 5) }));
    say('row: standing and bending over gives no count and no form comment', most(before) === 0 && !cues(before).length && an.reps === 5, `${most(before)} [${cues(before)}] ${an.reps}`);
    say('row: tells you to bend over first', before.some((s) => /Bend over/.test(s.guidance?.text)));
    say('row: the count goes up during the set, not after it', during.some((s) => s.reps === 3), '');
  }
  { // hands that will not fit in a narrow picture
    const an = A('Dumbbell Lateral Raise'); let st;
    for (let i = 0, t = 0; i < 25; i++) st = an.update(facing({ armpit: 8 }).map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 1.5 })), 1 / 1.5, t += 66);
    say('raise: warns before the set when your hands will leave the picture', st.guidance?.level === 'room', st.guidance?.text);
  }
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
