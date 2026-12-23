/* test/planner.mjs — the weight and program rules.   node test/planner.mjs */
import * as P from '../js/planner.js';
import { BY_NAME } from '../js/catalog.js';
let bad = 0; const ok = (l, c, n = '') => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'}  ${l} ${n}`); };
const E = (n) => BY_NAME[n.toLowerCase()];
const lift = (name, date, weight, reps, sets = 3, x = {}) => ({ name, date, ts: Date.parse(date), weight, reps, sets, unit: 'kg', ...x });
const cam = (id, date, weight, reps, avgScore, danger = false) => ({ exerciseId: id, date, ts: Date.parse(date), weight, unit: 'kg', reps, avgScore, repLog: Array.from({ length: reps }, () => ({ danger })) });
const s = (lifts, sessions, n, t, unit) => P.suggest({ lifts, sessions }, E(n), t, '2026-12-23', unit);
const T = { lo: 4, hi: 6, rir: 2 };
let r;
r = s([], [], 'Back Squat', T); ok('no history: asks, never invents a number', r.weight === null && r.action === 'start');
r = s([lift('Back Squat', '2026-12-20', 100, 6)], [], 'Back Squat', T); ok('6,6,6 at 100 goes up 5', r.weight === 105 && r.action === 'up', r.why);
r = s([lift('Barbell Bench Press', '2026-12-20', 60, 6)], [], 'Barbell Bench Press', T); ok('bench goes up 2.5', r.weight === 62.5);
r = s([lift('Back Squat', '2026-12-20', 100, 6, 3, { rir: 0 })], [], 'Back Squat', T); ok('hit the reps but nothing left: stay', r.weight === 100 && r.action === 'hold');
r = s([lift('Back Squat', '2026-12-20', 100, 5)], [], 'Back Squat', T); ok('mid-range: same weight, more reps', r.weight === 100 && r.action === 'hold');
r = s([lift('Back Squat', '2026-12-20', 100, 3)], [], 'Back Squat', T); ok('one bad day: hold', r.weight === 100);
r = s([lift('Back Squat', '2026-12-20', 100, 3), lift('Back Squat', '2026-12-16', 100, 3)], [], 'Back Squat', T); ok('two bad days: back off', r.weight === 90 && r.action === 'down', String(r.weight));
r = s([], [cam('deadlift', '2026-12-20', 140, 6, 50, true)], 'Deadlift', T); ok('red warnings beat good reps', r.action === 'down' && r.weight === 125, String(r.weight));
r = s([], [cam('deadlift', '2026-12-20', 140, 6, 65)], 'Deadlift', T); ok('poor form: no increase', r.weight === 140 && r.action === 'hold');
r = s([lift('Back Squat', '2026-11-01', 100, 6)], [], 'Back Squat', T); ok('after a long break: lighter', r.weight === 90);
r = s([lift('Back Squat', '2026-12-20', 80, 12)], [], 'Back Squat', T); ok('12s to 4-6s: heavier, capped at 10%', r.weight === 85 && r.action === 'up', String(r.weight));
r = s([lift('Back Squat', '2026-12-20', 100, 5)], [], 'Back Squat', { lo: 10, hi: 12, rir: 2 }); ok('5s to 10-12s: lighter', r.weight < 90 && r.weight >= 75, String(r.weight));
r = s([lift('Dumbbell Lateral Raise', '2026-12-20', 8, 15)], [], 'Dumbbell Lateral Raise', { lo: 12, hi: 15, rir: 1 }); ok('small dumbbells: more reps before a 25% jump', r.weight === 8 && r.action === 'hold', r.why);
r = s([lift('Barbell Bench Press', '2026-12-20', 135, 6, 3, { unit: 'lb' })], [], 'Barbell Bench Press', T, 'lb'); ok('works in pounds', r.weight === 140, String(r.weight));
r = s([lift('Weighted Pull-Up', '2026-12-20', 0, 12)], [], 'Weighted Pull-Up', { lo: 8, hi: 12, rir: 2 }); ok('bodyweight pull-ups earn added weight', r.weight === 2.5);

r = s([lift('Barbell Bench Press', '2026-12-20', 91, 6)], [], 'Barbell Bench Press', T); ok('suggests a weight you can load', r.weight === 92.5, String(r.weight));

let combos = 0; const broken = new Set();
const targets = [null, { type: 'improve', name: 'Pull-Up' }, { type: 'lift', name: 'Deadlift', kg: 200 }, { type: 'reps', name: 'Pull-Up', reps: 15 }, { type: 'hold', name: 'Front Plank', seconds: 180 }, { type: 'lift', name: 'Dumbbell Hammer Curl', kg: 30 }, { type: 'weight', kg: 70 }];
for (const goal of Object.keys(P.GOALS)) for (const second of [null, 'fatloss', 'power', 'strongman', 'core']) for (const days of [2, 3, 4, 5, 6]) for (const minutes of [30, 45, 60, 90])
  for (const equip of ['gym', 'db']) for (const avoid of [[], ['back'], ['knees'], ['back', 'knees', 'shoulders']]) for (const [ti, target] of targets.entries()) {
    combos++; const focus = [[], ['Back', 'Shoulders', 'Arms'], ['Chest', 'Core'], ['Back'], ['Arms', 'Chest'], [], ['Quads', 'Glutes']][ti]; const legs = ['balanced', 'quads', 'glutes'][combos % 3];
    const prof = { goal, second, days, minutes, equip, avoid, target, focus, legs }; const w = P.buildWeek(prof, combos % 6);
    const tag = JSON.stringify(prof);
    if (w.length !== days) broken.add('days ' + tag);
    for (const d of w) {
      if (d.items.length < 2) broken.add(`${d.items.length} items ${d.title} ${tag}`);
      if (d.minutes > minutes + 5) broken.add(`${d.minutes} min ${d.title} ${tag}`);
      if (new Set(d.items.map((x) => x.name)).size !== d.items.length) broken.add('duplicate ' + tag);
      if (d.items.some((x) => !(x.lo > 0) || x.hi < x.lo || !x.sets)) broken.add('range ' + tag);
    }
    if (P.isLiftTarget(target) && w.filter((d) => d.items.some((x) => x.target)).length !== 2) broken.add('target not twice ' + tag);
  }
ok(`${combos} program settings all give a sane week`, !broken.size, `${broken.size} ${[...broken].slice(0, 4).join(' | ')}`);
const wk = P.buildWeek(P.DEFAULT_PROFILE); const sets = P.weeklySets(wk);
ok('default week gives big muscles about 10 sets', ['Quads', 'Hamstrings', 'Glutes', 'Back', 'Chest', 'Shoulders'].every((m) => sets[m] >= 8), JSON.stringify(sets));
const show = (t, w) => { console.log(`   ${t}`); for (const d of w) console.log(`      ${d.title} (${d.minutes} min): ${d.items.map((x) => `${x.name} ${x.sets}x${x.lo}-${x.hi}${x.unit === 's' ? 's' : ''}`).join(', ')}${d.cardio ? `, cardio ${d.cardio}` : ''}`); };
show('stronger + lose fat', wk);
show('target: deadlift 200', P.buildWeek({ ...P.DEFAULT_PROFILE, second: null, target: targets[2] }));
const mine = P.buildWeek(P.MY_PROFILE), ms = P.weeklySets(mine);
show('MY PROGRAM: strong all round, pull-ups, shoulders, lats, arms, quads', mine);
ok('my program: back, shoulders and arms get the most work', Math.min(ms.Back, ms.Shoulders, ms.Arms) >= 12 && ms.Chest >= 6, JSON.stringify(ms));
ok('my program: legs lean to quads, not glutes', ms.Quads > ms.Glutes * 1.3 && ms.Hamstrings >= 3);
ok('my program: pull-ups twice, heavy and clean', mine.filter((d) => d.items.some((x) => /Pull-Up/.test(x.name))).length === 2);
show('power', P.buildWeek({ ...P.DEFAULT_PROFILE, goal: 'power', second: null }));
const f0 = P.weeklySets(P.buildWeek({ ...P.DEFAULT_PROFILE, second: null, minutes: 90 })), f1 = P.weeklySets(P.buildWeek({ ...P.DEFAULT_PROFILE, second: null, minutes: 90, focus: ['Chest'] }));
ok('focus on chest gives chest more sets', f1.Chest > f0.Chest, `${f0.Chest} -> ${f1.Chest}`);
r = s([lift('Pull-Up', '2026-12-20', 0, 8)], [], 'Pull-Up', { lo: 8, hi: 15, rir: 1, noLoad: true }); ok('reps target: never adds weight', r.weight === 0 && /try 9/.test(r.why), r.why);
const db = { sessions: [], lifts: [['2026-11-01', 150], ['2026-11-15', 155], ['2026-12-01', 160], ['2026-12-20', 165]].map(([d, k]) => lift('Deadlift', d, k, 1, 1)), body: [] };
let st = P.targetStatus(db, { type: 'lift', name: 'Deadlift', kg: 200, by: '2027-02-01' }, '2026-12-23'); ok('target: finds your progress and says when you are behind', Math.round(st.now) === 165 && /Behind/.test(st.text), st.text);
st = P.targetStatus(db, { type: 'lift', name: 'Deadlift', kg: 160 }, '2026-12-23'); ok('target reached', st.reached);
ok('warns about losing weight too fast', /safer/.test(P.targetWarning({ ...db, body: [{ date: '2026-12-20', kg: 90 }] }, { type: 'weight', kg: 80, by: '2027-01-20' }, '2026-12-23')));

const plan = P.newPlan({}, '2026-12-01');
P.markDone(plan, '2026-12-01', P.current(plan, '2026-12-01').session.items[0].id);
ok('forgot to press Finish: moves on next day', P.current(plan, '2026-12-02').idx === 1);
ok('skipped a day: the workout waits', P.current(plan, '2026-12-05').idx === 1);
P.finishDay(plan, '2026-12-05'); ok('finished: still shows today as done', P.current(plan, '2026-12-05').idx === 1 && P.current(plan, '2026-12-05').finished);
ok('next day is the next workout', P.current(plan, '2026-12-06').idx === 2);
const k = P.current(plan, '2026-12-06').session.items[1]; P.swap(plan, '2026-12-06', k.key); ok('swap changes the exercise', P.current(plan, '2026-12-06').session.items[1].name !== k.name);
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
