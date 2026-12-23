/* planner.js — what to train today, and how heavy.
 *
 * No storage and no screen code in here, only decisions, so every rule can be
 * tested. The research behind each rule is listed in science.js.
 */

import { BY_NAME, BY_ID } from './catalog.js';

export const GOALS = {
  both: { label: 'Get stronger + lose fat', main: [3, 4, 6, 2, 180], acc: [3, 8, 12, 2, 90], iso: [2, 12, 15, 1, 60], cardio: 12,
    why: 'Heavy sets first to build strength, moderate sets to keep muscle, and a short cardio finish. Fat loss itself comes mostly from what you eat; lifting is what protects your muscle while it happens.' },
  strength: { label: 'Get stronger', main: [4, 3, 5, 2, 180], acc: [3, 6, 10, 2, 120], iso: [2, 10, 15, 1, 75], cardio: 0,
    why: 'Heavy weights, few reps and long rests on the big lifts.' },
  fatloss: { label: 'Lose fat', main: [3, 6, 8, 2, 120], acc: [3, 8, 12, 2, 75], iso: [2, 12, 15, 1, 45], cardio: 20,
    why: 'Weights stay challenging so you keep muscle, rests are shorter and there is more cardio. Fat loss itself comes mostly from what you eat.' },
  muscle: { label: 'Build muscle', main: [3, 6, 10, 2, 150], acc: [3, 8, 12, 1, 90], iso: [3, 10, 15, 1, 60], cardio: 0,
    why: 'More total sets, taken close to your limit.' },
  fitness: { label: 'General fitness', main: [3, 8, 10, 3, 90], acc: [2, 10, 12, 3, 75], iso: [2, 12, 15, 2, 45], cardio: 20,
    why: 'A balance of comfortable strength work and cardio.' },
};

export const DEFAULT_PROFILE = { goal: 'both', days: 4, minutes: 60, equip: 'gym', avoid: [] };
export const AVOID = { back: 'Lower back', knees: 'Knees', shoulders: 'Shoulders' };

/* Each slot is a job to be done, with the exercises that can do it. Order =
 * preference. `hits` is how many sets each muscle group gets per set done. */
const SLOTS = {
  squat: { kind: 'main', hits: { Quads: 1, Glutes: 0.5 }, gym: ['Back Squat', 'Front Squat', 'Box Squat', 'Zercher Squat', 'Leg Press'], db: ['Goblet Squat', 'Dual Dumbbell Front Squat'] },
  hinge: { kind: 'main', hits: { Hamstrings: 1, Glutes: 1 }, gym: ['Deadlift', 'Trap Bar Deadlift', 'Sumo Deadlift', 'Barbell Hip Thrust'], db: ['Dumbbell Romanian Deadlift', 'Single Leg Dumbbell Hip Thrust'] },
  hinge2: { kind: 'acc', hits: { Hamstrings: 1, Glutes: 0.5 }, gym: ['Romanian Deadlift', 'Dumbbell Romanian Deadlift', 'Single Leg Romanian Deadlift', 'Machine Leg Curl'], db: ['Single Leg Romanian Deadlift', 'Dumbbell Romanian Deadlift', 'Dumbbell Hamstring Curl'] },
  hip: { kind: 'acc', hits: { Glutes: 1, Hamstrings: 0.5 }, gym: ['Barbell Hip Thrust', 'Barbell Glute Bridge', 'B-Stance Barbell Hip Thrust'], db: ['Single Leg Dumbbell Hip Thrust'] },
  single: { kind: 'acc', hits: { Quads: 1, Glutes: 0.5 }, gym: ['Dumbbell Bulgarian Split Squat', 'Barbell Bulgarian Split Squat', 'Weighted Single Leg Step-Up', 'Dumbbell Split Squat', 'Terminal Knee Extension'], db: ['Dumbbell Bulgarian Split Squat', 'Dumbbell Split Squat', 'Weighted Single Leg Step-Up'] },
  press: { kind: 'main', hits: { Chest: 1, Arms: 0.5, Shoulders: 0.5 }, gym: ['Barbell Bench Press', 'Barbell Incline Bench Press', 'Weighted Push-Up'], db: ['Dumbbell Flat Bench Press', 'Weighted Push-Up'] },
  press2: { kind: 'acc', hits: { Chest: 1, Arms: 0.5 }, gym: ['Dumbbell Incline Bench Press', 'Dumbbell Flat Bench Press', 'Weighted Push-Up'], db: ['Dumbbell Incline Bench Press', 'Weighted Push-Up'] },
  ohp: { kind: 'main', hits: { Shoulders: 1, Arms: 0.5 }, gym: ['Shoulder Press', 'Push Press', 'Half Kneeling Landmine Press'], db: ['Dual Dumbbell Shoulder Press', 'Dumbbell Z Press', 'Dumbbell Lateral Raise'] },
  row: { kind: 'acc', hits: { Back: 1, Arms: 0.5 }, gym: ['Pendlay Row', 'Barbell Seal Row', 'Kettlebell Gorilla Row', 'Chest-Supported Wide Grip Dumbbell Row'], db: ['Dumbbell One-Arm Bent-Over Row', 'Chest-Supported Wide Grip Dumbbell Row'] },
  pull: { kind: 'acc', hits: { Back: 1, Arms: 0.5 }, gym: ['Cable Lat Pulldown', 'Weighted Pull-Up', 'Self-Assisted Pull-Up'], db: ['Dumbbell Pullover', 'Dual Dumbbell Bent-Over Row'] },
  side: { kind: 'iso', hits: { Shoulders: 1 }, gym: ['Cable One-Arm Lateral Raise', 'Dumbbell Lateral Raise'], db: ['Dumbbell Lateral Raise'] },
  rear: { kind: 'iso', hits: { Shoulders: 1 }, gym: ['Rear Delt Fly', 'Cable Face Pull', 'Cable Reverse Fly'], db: ['Dumbbell Reverse Fly', 'Dumbbell Bent Over Reverse Fly'] },
  bi: { kind: 'iso', hits: { Arms: 1 }, gym: ['Dumbbell Hammer Curl', 'Cable Bar Bicep Curl', 'Dumbbell Bicep Curl'], db: ['Dumbbell Hammer Curl', 'Dumbbell Bicep Curl'] },
  tri: { kind: 'iso', hits: { Arms: 1 }, gym: ['Standing Rope Tricep Pushdown', 'Dumbbell Skull Crusher'], db: ['Dumbbell Skull Crusher', 'Dumbbell Triceps Kickback'] },
  core: { kind: 'core', hits: { Core: 1 }, gym: ['Front Plank', 'Side Plank Hold on Forearm', 'RKC Plank'], db: ['Front Plank', 'Side Plank Hold on Forearm', 'RKC Plank'] },
};

/* '!' marks the heavy lift of the day. */
const WEEKS = {
  2: [['Full body A', 'squat! press! row hinge2 side core'], ['Full body B', 'hinge! ohp! pull single press2 core']],
  3: [['Full body A', 'squat! press! row rear bi core'], ['Full body B', 'hinge! ohp! pull single tri core'], ['Full body C', 'press2 squat pull row hip side core']],
  4: [['Upper 1', 'press! row press2 pull side tri'], ['Lower 1', 'squat! hinge2 single hip core'],
    ['Upper 2', 'ohp! pull press2 row rear bi'], ['Lower 2', 'hinge! squat single hip core']],
  5: [['Upper', 'press! row ohp pull side'], ['Lower', 'squat! hinge2 single core'], ['Push', 'ohp! press2 press side tri'],
    ['Pull', 'pull row rear bi core'], ['Legs', 'hinge! squat single hinge2 core']],
  6: [['Push 1', 'press! ohp press2 side tri'], ['Pull 1', 'row pull rear bi core'], ['Legs 1', 'squat! hinge2 single core'],
    ['Push 2', 'ohp! press2 press side tri'], ['Pull 2', 'pull row rear bi core'], ['Legs 2', 'hinge! squat hip core']],
};

const RISKY = {
  back: ['Deadlift', 'Sumo Deadlift', 'Trap Bar Deadlift', 'Romanian Deadlift', 'Dumbbell Romanian Deadlift', 'Pendlay Row', 'Kettlebell Gorilla Row', 'Zercher Squat', 'Back Squat', 'Push Press', 'Dual Dumbbell Bent-Over Row', 'Dumbbell Bent Over Reverse Fly', 'Dumbbell Z Press'],
  knees: ['Back Squat', 'Front Squat', 'Zercher Squat', 'Goblet Squat', 'Dual Dumbbell Front Squat', 'Dumbbell Bulgarian Split Squat', 'Barbell Bulgarian Split Squat', 'Weighted Single Leg Step-Up', 'Dumbbell Split Squat'],
  shoulders: ['Shoulder Press', 'Push Press', 'Dual Dumbbell Shoulder Press', 'Dumbbell Z Press', 'Barbell Bench Press', 'Barbell Incline Bench Press', 'Weighted Pull-Up', 'Dumbbell Pullover', 'Dumbbell Flat Bench Press'],
};

/* Exercises for a slot after removing what you asked to protect. Empty means
 * the slot is dropped: better a shorter session than a wrong exercise. */
export function options(slot, profile) {
  const bad = new Set(profile.avoid.flatMap((a) => RISKY[a] || []));
  return SLOTS[slot][profile.equip].filter((n) => !bad.has(n));
}

const secondsFor = (it) => 90 + it.sets * (it.rest + 40);

/* Build the whole week. `block` counts four-week blocks: the big lifts stay the
 * same so progress can be measured, the smaller ones rotate. */
export function buildWeek(profile, block = 0, swaps = {}) {
  const g = GOALS[profile.goal];
  const used = {};
  return WEEKS[profile.days].map(([title, spec], day) => {
    let items = [];
    for (const token of spec.split(' ')) {
      const heavy = token.endsWith('!');
      const slot = token.replace('!', '');
      const pool = options(slot, profile).filter((n) => !items.some((it) => it.name === n));
      if (!pool.length) continue;
      const S = SLOTS[slot];
      const nth = used[slot] || 0; used[slot] = nth + 1;
      const key = `${day}-${slot}`;
      const auto = pool[(nth + (heavy ? 0 : block)) % pool.length];
      const name = pool.includes(swaps[key]) ? swaps[key] : heavy ? pool[0] : auto;
      const kind = heavy ? 'main' : S.kind === 'main' ? 'acc' : S.kind;
      const [sets, lo, hi, rir, rest] = kind === 'core' ? [3, 30, 60, 0, 45] : g[kind];
      items.push({ key, slot, name, id: BY_NAME[name.toLowerCase()].id, kind, sets, lo, hi, rir, rest,
        unit: kind === 'core' ? 's' : 'reps', hits: S.hits });
    }
    // Fit the time you have: drop the smallest work first, never the main lift.
    const cardio = profile.minutes <= 30 ? Math.min(g.cardio, 6) : g.cardio;
    const total = () => 6 * 60 + cardio * 60 + items.reduce((s, it) => s + secondsFor(it), 0);
    while (total() > (profile.minutes + 3) * 60 && items.length > 2) {
      const order = ['iso', 'core', 'acc'];
      const kind = order.find((k) => items.some((it) => it.kind === k));
      if (!kind) break;
      items.splice(items.map((it) => it.kind).lastIndexOf(kind), 1);
    }
    return { day, title, items, cardio, minutes: Math.round(total() / 60) };
  });
}

export function weeklySets(week) {
  const out = { Quads: 0, Hamstrings: 0, Glutes: 0, Chest: 0, Back: 0, Shoulders: 0, Arms: 0, Core: 0 };
  for (const d of week) for (const it of d.items) for (const [m, k] of Object.entries(it.hits)) out[m] += it.sets * k;
  return out;
}

/* ===================== how heavy ===================== */

const LB = 0.45359237;
export const toKg = (w, unit) => (unit === 'lb' ? w * LB : w);
export const fromKg = (kg, unit) => (unit === 'lb' ? kg / LB : kg);

/* The smallest sensible jump for this kind of equipment, in the unit you use. */
export function stepFor(entry, unit) {
  const n = entry.name.toLowerCase();
  const small = unit === 'lb' ? 5 : 2.5;
  if (/dumbbell|hammer curl|zottman|kickback|rear delt|goblet|renegade|step-up/.test(n)) return unit === 'lb' ? 5 : 2;
  if (/kettlebell|gorilla/.test(n)) return unit === 'lb' ? 9 : 4;
  if (['squat', 'hinge', 'hipthrust'].includes(entry.patternId) || /leg press/.test(n)) return small * 2;
  return small;
}

export const isBodyweight = (entry) => /pull-up|push-up|chin-up|dip|plank|muscle-up/i.test(entry.name);

const e1rm = (kg, reps, rir) => kg * (1 + Math.min(12, reps + (rir ?? 1)) / 30);

/* Every set of one exercise, newest day first, camera and hand-logged together. */
export function historyFor(db, entry) {
  const rows = [];
  for (const s of db.sessions) {
    if (s.exerciseId !== entry.id) continue;
    const reps = s.repLog || [];
    rows.push({ date: s.date, ts: s.ts, kg: s.weight == null ? null : toKg(s.weight, s.unit), reps: s.reps, sec: s.holdSec,
      rir: s.rir ?? null, score: s.avgScore ?? null, danger: reps.length ? reps.filter((r) => r.danger).length / reps.length : 0 });
  }
  for (const l of db.lifts) {
    if (l.name.toLowerCase() !== entry.name.toLowerCase()) continue;
    for (let i = 0; i < (l.sets || 1); i++) rows.push({ date: l.date, ts: l.ts, kg: toKg(l.weight || 0, l.unit), reps: l.reps, rir: l.rir ?? null, score: null, danger: 0 });
  }
  const byDay = new Map();
  for (const r of rows.sort((a, b) => b.ts - a.ts)) { if (!byDay.has(r.date)) byDay.set(r.date, []); byDay.get(r.date).push(r); }
  return [...byDay.entries()].map(([date, sets]) => ({ date, sets }));
}

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/* The weight for the next session of this exercise, and the reason in words.
 * target = { lo, hi, rir }. Form is judged first: you never earn more weight
 * on reps that were flagged. */
export function suggest(db, entry, target, today, unit = 'kg') {
  const { lo, hi, rir = 2 } = target;
  const step = stepFor(entry, unit);
  const nice = (kg, dir = 'round') => Math.max(0, Math[dir](fromKg(kg, unit) / step + (dir === 'floor' ? 1e-6 : 0)) * step);
  const out = (action, weight, why) => ({ action, weight: weight == null ? null : Math.round(weight * 100) / 100, unit, lo, hi, why });

  const days = historyFor(db, entry).filter((d) => d.sets.some((s) => s.kg != null && s.reps > 0));
  if (!days.length) {
    return out('start', isBodyweight(entry) ? 0 : null, isBodyweight(entry)
      ? `First time here: just your bodyweight. Aim for ${lo}–${hi} clean reps.`
      : `No weight recorded yet. Pick one you could lift about ${hi + rir} times, and do ${lo}–${hi}. After this set I can suggest the next one.`);
  }

  const last = days[0].sets.filter((s) => s.kg != null && s.reps > 0);
  const top = Math.max(...last.map((s) => s.kg));
  const work = last.filter((s) => s.kg >= top * 0.95);
  const lastW = fromKg(top, unit);
  const w = `${Math.round(lastW * 10) / 10} ${unit}`;
  const scores = work.map((s) => s.score).filter((x) => x != null);
  const form = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const danger = Math.max(...work.map((s) => s.danger));
  const bodyweightOnly = top === 0;

  // 1. Form comes first.
  if (danger >= 0.25) {
    return out('down', bodyweightOnly ? 0 : nice(top * 0.9, 'floor'), 'Red warnings showed up on several reps last time. Go about 10% lighter and make every rep clean first.');
  }
  if (form != null && form < 70) {
    return out('hold', lastW, `Your form score was ${Math.round(form)} last time. Stay at this weight until it is 70 or more.`);
  }

  // 2. A long break.
  const gap = daysBetween(days[0].date, today);
  if (gap > 21 && !bodyweightOnly) {
    return out('down', nice(top * 0.9, 'floor'), `${gap} days since you last did this. Start about 10% lighter and build back.`);
  }

  // 3. The rep target has changed (for example 10s last time, 5s now).
  const best = Math.max(...work.map((s) => s.reps)), worst = Math.min(...work.map((s) => s.reps));
  if (!isBodyweight(entry) && (best < lo - 2 || worst > hi + 2)) {
    const est = Math.max(...days.slice(0, 3).flatMap((d) => d.sets).filter((s) => s.kg && s.reps).map((s) => e1rm(s.kg, s.reps, s.rir)));
    const kg = Math.min(est / (1 + (hi + rir) / 30), top * 1.1);
    return out(kg > top ? 'up' : 'down', nice(kg, 'floor'), `Your last sets were ${best} reps at ${w}. This is worked out from that for ${lo}–${hi} reps.`);
  }

  // 4. Earned it: every set at the top of the range, with something left.
  const left = work.map((s) => s.rir).filter((x) => x != null);
  const hadMore = !left.length || Math.min(...left) >= 1;
  if (worst >= hi && hadMore) {
    if (!bodyweightOnly && step / lastW > 0.1) {
      return best >= hi + 2
        ? out('up', lastW + step, `You passed ${hi} reps with room to spare. The next size up is a big jump, so expect fewer reps at first.`)
        : out('hold', lastW, `You hit ${hi} reps. The next weight is more than a 10% jump, so first reach ${hi + 2} reps here.`);
    }
    return out('up', lastW + step, `You did ${hi} or more reps on every set at ${bodyweightOnly ? 'bodyweight' : w}. Time to go up.`);
  }

  // 5. Missed the range twice in a row.
  const prev = days[1]?.sets.filter((s) => s.kg != null && s.reps > 0) || [];
  if (best < lo) {
    const again = prev.length && Math.max(...prev.map((s) => s.reps)) < lo && Math.max(...prev.map((s) => s.kg)) >= top * 0.95;
    if (again && !bodyweightOnly) return out('down', nice(top * 0.93, 'floor'), `Under ${lo} reps two sessions running. Drop back a little and build up again.`);
    return out('hold', lastW, `You got ${best} reps last time. Same weight, and aim for at least ${lo}.`);
  }
  return out('hold', lastW, `You got ${worst === best ? best : `${worst}–${best}`} reps last time. Same weight, one more rep. At ${hi} on every set, you go up.`);
}

/* Planks and carries progress in seconds. */
export function suggestHold(db, entry, target) {
  const d = historyFor(db, entry).find((x) => x.sets.some((s) => s.sec));
  if (!d) return { action: 'start', seconds: target.lo, why: `Start with ${target.lo} seconds and keep it perfect.` };
  const best = Math.max(...d.sets.map((s) => s.sec || 0));
  const score = d.sets.find((s) => s.sec === best).score;
  if (score != null && score < 70) return { action: 'hold', seconds: Math.max(10, Math.round(best * 0.8 / 5) * 5), why: `Your hold scored ${score}. Go a bit shorter and keep the line.` };
  if (best >= target.hi) return { action: 'up', seconds: target.hi, why: `You held ${best} seconds. Stay at ${target.hi} and make it harder, for example with a plate on your back.` };
  return { action: 'up', seconds: Math.min(target.hi, Math.max(target.lo, best + 5)), why: `You held ${best} seconds last time. Add a little.` };
}

/* ===================== where you are in the program ===================== */

export function newPlan(profile, today) {
  return { profile: { ...DEFAULT_PROFILE, ...profile }, startedOn: today, next: 0, swaps: {}, today: null };
}

/* Today's session. If you trained on an earlier day and forgot to press
 * Finish, it moves on by itself; if you did nothing, it waits for you. */
export function current(plan, today) {
  if (plan.today && plan.today.date !== today) {
    if (Object.keys(plan.today.done).length && !plan.today.finished) plan.next += 1;
    plan.today = null;
  }
  const block = Math.floor(Math.max(0, daysBetween(plan.startedOn, today)) / 28);
  const week = buildWeek(plan.profile, block, plan.swaps);
  const finished = !!plan.today?.finished;
  const idx = (finished ? plan.next - 1 : plan.next) % week.length;
  return { week, block, idx, session: week[idx], done: plan.today?.done || {}, finished };
}

export function markDone(plan, today, entryId, sets = 1) {
  const c = current(plan, today);
  if (c.finished) return;
  const it = c.session.items.find((x) => x.id === entryId);
  if (!it) return;
  plan.today ||= { date: today, done: {}, finished: false };
  plan.today.done[it.key] = (plan.today.done[it.key] || 0) + sets;
}

export function finishDay(plan, today) {
  current(plan, today);
  if (plan.today?.finished) return;
  plan.today = { date: today, done: plan.today?.done || {}, finished: true };
  plan.next += 1;
}

export function swap(plan, today, key) {
  const c = current(plan, today);
  const it = c.week.flatMap((d) => d.items).find((x) => x.key === key);
  if (!it) return;
  const taken = c.week[Number(key.split('-')[0])].items.map((x) => x.name);
  const pool = options(it.slot, plan.profile).filter((n) => n === it.name || !taken.includes(n));
  plan.swaps[key] = pool[(pool.indexOf(it.name) + 1) % pool.length];
}

export const entryOf = (it) => BY_ID[it.id];

/* The next set, once you have already started this exercise today. */
export function nextSet(db, entry, target, today, unit = 'kg') {
  const before = { sessions: db.sessions.filter((s) => s.date !== today), lifts: db.lifts.filter((l) => l.date !== today) };
  const day = historyFor(db, entry).find((d) => d.date === today);
  const last = day?.sets.find((s) => s.kg != null && s.reps > 0);
  if (!last) return suggest(before, entry, target, today, unit);
  const step = stepFor(entry, unit);
  const w = Math.round(fromKg(last.kg, unit) * 100) / 100;
  const lighter = Math.max(0, Math.round(Math.floor(w * 0.92 / step + 1e-6) * step * 100) / 100);
  const base = { unit, lo: target.lo, hi: target.hi };
  if (last.danger >= 0.25 && w > 0) return { ...base, action: 'down', weight: lighter, why: 'Red warnings on your last set. Go lighter now and make it clean.' };
  if (last.reps < target.lo && w > 0) return { ...base, action: 'down', weight: lighter, why: `Only ${last.reps} reps last set. A little lighter keeps you in ${target.lo}–${target.hi}.` };
  return { ...base, action: 'hold', weight: w, why: 'Same weight as your last set.' };
}

/* The rep target for an exercise: from your program if it is in it, otherwise
 * the range your goal uses for that size of lift. */
export function targetFor(plan, today, entry) {
  const c = current(plan, today);
  const it = c.session.items.find((x) => x.id === entry.id) || c.week.flatMap((d) => d.items).find((x) => x.id === entry.id);
  if (it) return it;
  const g = GOALS[plan.profile.goal];
  const small = ['curl', 'triceps', 'raise', 'rotation'].includes(entry.patternId);
  const [sets, lo, hi, rir, rest] = entry.pattern?.type === 'hold' ? [3, 30, 60, 0, 45] : small ? g.iso : g.acc;
  return { sets, lo, hi, rir, rest, unit: entry.pattern?.type === 'hold' ? 's' : 'reps' };
}
