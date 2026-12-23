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

let combos = 0, broken = [];
for (const goal of Object.keys(P.GOALS)) for (const days of [2, 3, 4, 5, 6]) for (const minutes of [30, 45, 60, 75, 90]) for (const equip of ['gym', 'db'])
  for (const avoid of [[], ['back'], ['knees'], ['shoulders'], ['back', 'knees', 'shoulders']]) for (const block of [0, 1, 5]) {
    combos++; const prof = { goal, days, minutes, equip, avoid }; const w = P.buildWeek(prof, block);
    const tag = JSON.stringify(prof);
    if (w.length !== days) broken.push('days ' + tag);
    for (const d of w) {
      if (d.items.length < 2) broken.push(`only ${d.items.length} items ${d.title} ${tag}`);
      if (d.minutes > minutes + 8) broken.push(`${d.minutes}min ${d.title} ${tag}`);
      if (new Set(d.items.map((i) => i.name)).size !== d.items.length) broken.push('duplicate ' + tag);
    }
  }
ok(`${combos} program settings all give a sane week`, !broken.length, broken.slice(0, 4).join(' | '));
const wk = P.buildWeek(P.DEFAULT_PROFILE); const sets = P.weeklySets(wk);
ok('default week gives big muscles about 10 sets', ['Quads', 'Hamstrings', 'Glutes', 'Back', 'Chest', 'Shoulders'].every((m) => sets[m] >= 8), JSON.stringify(sets));
for (const d of wk) console.log(`      ${d.title} (${d.minutes} min): ${d.items.map((i) => `${i.name} ${i.sets}x${i.lo}-${i.hi}`).join(', ')}${d.cardio ? `, cardio ${d.cardio} min` : ''}`);

const plan = P.newPlan({}, '2026-12-01');
P.markDone(plan, '2026-12-01', P.current(plan, '2026-12-01').session.items[0].id);
ok('forgot to press Finish: moves on next day', P.current(plan, '2026-12-02').idx === 1);
ok('skipped a day: the workout waits', P.current(plan, '2026-12-05').idx === 1);
P.finishDay(plan, '2026-12-05'); ok('finished: still shows today as done', P.current(plan, '2026-12-05').idx === 1 && P.current(plan, '2026-12-05').finished);
ok('next day is the next workout', P.current(plan, '2026-12-06').idx === 2);
const k = P.current(plan, '2026-12-06').session.items[1]; P.swap(plan, '2026-12-06', k.key); ok('swap changes the exercise', P.current(plan, '2026-12-06').session.items[1].name !== k.name);
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
