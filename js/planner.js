/* planner.js — what to train today, and how heavy.
 *
 * No storage and no screen code in here, only decisions, so every rule can be
 * tested. The research behind each rule is listed in science.js.
 */

import { BY_NAME, BY_ID } from './catalog.js';
import { oneRepMax, share } from './onerm.js';

/* What each goal trains. Numbers are [sets, fewest reps, most reps, reps to
 * leave in you, seconds of rest]. `extra` = special work the goal needs. */
export const GOALS = {
  strength: { label: 'Get stronger', main: [3, 3, 5, 2, 180], acc: [3, 6, 10, 2, 120], iso: [2, 10, 15, 1, 75], cardio: 0, extra: [],
    why: 'Heavy weights and few reps on the big lifts, because heavy loads build the most strength.' },
  muscle: { label: 'Build muscle', main: [3, 6, 10, 2, 120], acc: [3, 8, 12, 1, 90], iso: [3, 10, 15, 1, 75], cardio: 0, extra: [],
    why: 'More total sets, taken close to your limit.' },
  recomp: { label: 'Build muscle and lose fat together', main: [3, 5, 8, 2, 150], acc: [3, 8, 12, 1, 90], iso: [3, 10, 15, 1, 60], cardio: 10, extra: [],
    why: 'Enough hard sets to grow, with a little cardio. For this one, food decides as much as training: plenty of protein, and only a small calorie cut or none.' },
  fatloss: { label: 'Lose fat', main: [3, 6, 8, 2, 120], acc: [3, 8, 12, 2, 75], iso: [2, 12, 15, 1, 60], cardio: 20, extra: [],
    why: 'Challenging weights so you keep muscle, plus cardio. Fat loss itself comes mostly from what you eat.' },
  power: { label: 'Power and Olympic lifts', main: [3, 3, 5, 2, 180], acc: [3, 6, 8, 2, 120], iso: [2, 10, 12, 2, 60], cardio: 0, extra: ['oly!'],
    why: 'A fast, explosive lift first while you are fresh, then strength.' },
  strongman: { label: 'Strongman and carries', main: [3, 4, 6, 2, 180], acc: [3, 6, 10, 2, 120], iso: [2, 10, 15, 1, 60], cardio: 0, extra: ['odd', 'carry'],
    why: 'Sandbags, logs and loaded carries on top of the big lifts.' },
  endurance: { label: 'Muscle endurance', main: [3, 12, 15, 2, 75], acc: [3, 15, 20, 1, 60], iso: [2, 15, 25, 1, 45], cardio: 20, extra: [],
    why: 'Lighter weights, many reps and short rests, plus cardio.' },
  core: { label: 'Core and posture', main: [3, 6, 10, 3, 120], acc: [3, 10, 12, 3, 75], iso: [2, 12, 15, 2, 60], cardio: 0, extra: ['core2', 'rear'],
    why: 'Extra planks, side planks and upper-back work every day, with easier big lifts done carefully.' },
  fitness: { label: 'Stay fit and healthy', main: [3, 8, 10, 3, 90], acc: [2, 10, 12, 3, 75], iso: [2, 12, 15, 2, 60], cardio: 20, extra: [],
    why: 'Comfortable strength work and cardio in balance.' },
};
export const FOCUS = { Chest: 'press2', Back: 'row', Shoulders: 'side', Arms: 'bi', Quads: 'single', Hamstrings: 'hinge2', Glutes: 'hip', Core: 'core2' };

export const DEFAULT_PROFILE = { goal: 'strength', second: 'fatloss', focus: [], legs: 'balanced', target: null, days: 4, minutes: 60, equip: 'gym', avoid: [] };
/* The program this app starts with: its owner's own goal. Strong all round,
 * better pull-ups, more shoulders, lats and arms, and quad-focused leg work. */
export const MY_PROFILE = { ...DEFAULT_PROFILE, goal: 'strength', second: 'recomp', focus: ['Back', 'Shoulders', 'Arms'], legs: 'quads',
  target: { type: 'improve', name: 'Pull-Up', by: null } };
export const LEGS = { balanced: 'Balanced', quads: 'More front of thigh (quads)', glutes: 'More glutes and hamstrings' };
export const AVOID = { back: 'Lower back', knees: 'Knees', shoulders: 'Shoulders' };

/* Two goals become one set of numbers: the first decides how you lift, the
 * second adds its cardio and special work. */
export function scheme(profile) {
  const a = GOALS[profile.goal], b = GOALS[profile.second];
  if (!b || b === a) return { ...a, labels: a.label };
  // A muscle-building second goal also shapes the smaller lifts, not only the last ones.
  const acc = [...(['muscle', 'recomp'].includes(profile.second) ? b.acc : a.acc)];
  if (b.cardio) acc[4] = Math.min(acc[4], 80);   // shorter rests make room for the cardio
  return { ...a, acc, iso: b.iso, cardio: Math.max(a.cardio, Math.round(b.cardio * 0.6)), extra: [...new Set([...a.extra, ...b.extra])],
    labels: `${a.label} + ${b.label.toLowerCase()}`, why: `${a.why} ${b.why}` };
}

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
  oly: { kind: 'power', hits: { Quads: 0.5, Glutes: 0.5, Back: 0.5 }, gym: ['Power Clean', 'Hang Power Clean', 'Push Press', 'Hang Snatch', 'Dumbbell Squat Jump'], db: ['Dumbbell Power Clean and Push Press', 'Dumbbell Hang Squat Clean Thruster', 'Dumbbell Squat Jump', 'Dumbbell Push Press'] },
  odd: { kind: 'acc', hits: { Glutes: 0.5, Back: 1 }, gym: ['Sandbag Over Shoulder', 'Log Clean and Press', 'Sandbag Clean', 'Wall Ball Shots'], db: ["Devil's Press", 'Dumbbell Hang Squat Clean Thruster'] },
  carry: { kind: 'core', hits: { Core: 1, Back: 0.5 }, gym: ['Suitcase Carry', 'Sandbag Carry', 'Farmer Carry'], db: ['Suitcase Carry', 'Farmer Carry'] },
  core2: { kind: 'core', hits: { Core: 1 }, gym: ['Side Plank Hold on Forearm', 'Copenhagen Plank', 'Suitcase Carry'], db: ['Side Plank Hold on Forearm', 'Copenhagen Plank', 'Suitcase Carry'] },
  core: { kind: 'core', hits: { Core: 1 }, gym: ['Front Plank', 'Side Plank Hold on Forearm', 'RKC Plank'], db: ['Front Plank', 'Side Plank Hold on Forearm', 'RKC Plank'] },
};

/* Leg work leaning one way. Trap bar deadlifts load the knees more than a straight
 * bar does, and leg curls keep the hamstrings strong without adding glute work. */
const LEG_STYLE = {
  quads: {
    gym: { hinge: ['Trap Bar Deadlift', 'Deadlift', 'Leg Press'], squat: ['Back Squat', 'Front Squat', 'Leg Press', 'Box Squat'], hinge2: ['Machine Leg Curl', 'Hamstring Curl in Rings', 'Romanian Deadlift'],
      single: ['Dumbbell Split Squat', 'Leg Extension', 'Spanish Squat', 'Terminal Knee Extension'], hip: ['Leg Extension', 'Spanish Squat', 'Leg Press'] },
    db: { hinge2: ['Dumbbell Hamstring Curl', 'Dumbbell Romanian Deadlift'], hip: ['Spanish Squat', 'Dumbbell Split Squat'] },
  },
  glutes: {
    gym: { single: ['Weighted Single Leg Step-Up', 'Dumbbell Bulgarian Split Squat', 'Barbell Bulgarian Split Squat', 'Terminal Knee Extension'] }, db: {},
  },
};
/* What an exercise really trains, where it differs from the rest of its slot. */
const HITS = {
  'Trap Bar Deadlift': { Quads: 0.75, Hamstrings: 0.5, Glutes: 0.75 }, 'Leg Press': { Quads: 1, Glutes: 0.5 },
  'Machine Leg Curl': { Hamstrings: 1 }, 'Hamstring Curl in Rings': { Hamstrings: 1 }, 'Dumbbell Hamstring Curl': { Hamstrings: 1 },
  'Leg Extension': { Quads: 1 }, 'Spanish Squat': { Quads: 1 }, 'Terminal Knee Extension': { Quads: 1 },
};

/* '!' marks the heavy lift of the day, '+' work that is never cut for time. */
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

/* For people who want most of the work above the waist: legs still get trained
 * hard twice a week, everything else goes to back, shoulders and arms. */
const UPPER_WEEKS = {
  3: [['Upper: heavy', 'pull! press! row side bi tri'], ['Legs and shoulders', 'squat! ohp! hinge2 single side core'], ['Trap bar, back and arms', 'hinge! pull press2 rear bi tri']],
  4: [['Pull-ups and press', 'pull! press! row side bi tri'], ['Squat', 'squat! hinge2 single side core'],
    ['Shoulders, lats and arms', 'ohp! pull press2+ side bi tri'], ['Deadlift and back', 'hinge! squat row rear bi core']],
  5: [['Pull-ups and press', 'pull! press! row side bi tri'], ['Squat', 'squat! hinge2 single core'], ['Shoulders and arms', 'ohp! press2+ side rear bi tri'],
    ['Deadlift', 'hinge! squat hinge2 core'], ['Lats, shoulders and arms', 'pull row press2 side bi tri']],
};
const UPPER = ['Chest', 'Back', 'Shoulders', 'Arms'];
const wantsUpper = (p) => (p.focus || []).length >= 2 && p.focus.every((m) => UPPER.includes(m)) && !!UPPER_WEEKS[p.days];

const RISKY = {
  back: ['Deadlift', 'Sumo Deadlift', 'Trap Bar Deadlift', 'Romanian Deadlift', 'Dumbbell Romanian Deadlift', 'Pendlay Row', 'Kettlebell Gorilla Row', 'Zercher Squat', 'Back Squat', 'Push Press', 'Dual Dumbbell Bent-Over Row', 'Power Clean', 'Hang Power Clean', 'Hang Snatch', 'Sandbag Over Shoulder', 'Sandbag Clean', 'Log Clean and Press', "Devil's Press", 'Dumbbell Power Clean and Push Press', 'Dumbbell Hang Squat Clean Thruster', 'Dumbbell Bent Over Reverse Fly', 'Dumbbell Z Press'],
  knees: ['Leg Extension', 'Spanish Squat', 'Dumbbell Squat Jump', 'Wall Ball Shots', 'Dumbbell Hang Squat Clean Thruster', 'Back Squat', 'Front Squat', 'Zercher Squat', 'Goblet Squat', 'Dual Dumbbell Front Squat', 'Dumbbell Bulgarian Split Squat', 'Barbell Bulgarian Split Squat', 'Weighted Single Leg Step-Up', 'Dumbbell Split Squat'],
  shoulders: ['Hang Snatch', 'Log Clean and Press', "Devil's Press", 'Dumbbell Power Clean and Push Press', 'Dumbbell Push Press', 'Dumbbell Hang Squat Clean Thruster', 'Shoulder Press', 'Push Press', 'Dual Dumbbell Shoulder Press', 'Dumbbell Z Press', 'Barbell Bench Press', 'Barbell Incline Bench Press', 'Weighted Pull-Up', 'Dumbbell Pullover', 'Dumbbell Flat Bench Press'],
};

/* Exercises for a slot after removing what you asked to protect. Empty means
 * the slot is dropped: better a shorter session than a wrong exercise. */
export function options(slot, profile) {
  const bad = new Set(profile.avoid.flatMap((a) => RISKY[a] || []));
  const pool = LEG_STYLE[profile.legs]?.[profile.equip][slot] || SLOTS[slot][profile.equip];
  return pool.filter((n) => !bad.has(n));
}

// Two small exercises done back to back share their rest.
const secondsFor = (it) => 90 + it.sets * ((it.pair ? it.rest / 2 : it.rest) + 40);

/* Which slot does an exercise belong to? */
const BY_PATTERN = { squat: 'squat', hinge: 'hinge2', deadlift: 'hinge', hipthrust: 'hip', lunge: 'single', hpush: 'press', vpush: 'ohp', hpull: 'row', vpull: 'pull',
  olympic: 'oly', curl: 'bi', triceps: 'tri', raise: 'side', plank: 'core', sideplank: 'core2', carry: 'carry', rotation: 'core' };
export function slotOf(entry) {
  const own = Object.keys(SLOTS).find((k) => SLOTS[k].gym.includes(entry.name) || SLOTS[k].db.includes(entry.name));
  return own || BY_PATTERN[entry.patternId] || 'single';
}
export const isLiftTarget = (t) => !!t && ['lift', 'reps', 'hold', 'improve'].includes(t.type);
/* A pull-up target is trained with added weight on the hard day. */
const HEAVY = { 'Pull-Up': 'Weighted Pull-Up' };
const FAMILY = { 'Pull-Up': ['Pull-Up', 'Weighted Pull-Up'] };

/* Build the whole week. `block` counts four-week blocks: the big lifts stay the
 * same so progress can be measured, the smaller ones rotate.
 *
 * Three things bend the standard week toward you: your goals (rep ranges, rest,
 * special work), the muscles you want to bring up (extra sets), and your own
 * target (that exact exercise, trained twice a week: once hard, once lighter). */
export function buildWeek(profile, block = 0, swaps = {}) {
  const g = scheme(profile);
  const tEntry = isLiftTarget(profile.target) ? BY_NAME[profile.target.name.toLowerCase()] : null;
  const tSlot = tEntry ? slotOf(tEntry) : null;

  const upper = wantsUpper(profile);
  const days = (upper ? UPPER_WEEKS : WEEKS)[profile.days].map(([title, spec]) => ({ title, slots: spec.split(' ').map((x) => ({ slot: x.replace(/[!+]/, ''), heavy: x.endsWith('!'), special: x.endsWith('+') })) }));
  const has = (d, slot) => d.slots.some((x) => x.slot === slot);

  // Special work for the goal: explosive lifts go first, the rest after the main lifts.
  for (const [n, x] of g.extra.entries()) {
    const slot = x.replace('!', '');
    days.forEach((d, i) => {
      if (has(d, slot) || (slot !== 'core2' && i % 2 !== (slot === 'carry' ? 1 : 0) && profile.days > 2)) return;
      const it = { slot, special: true };
      if (x.endsWith('!')) d.slots.unshift(it); else d.slots.splice(Math.min(d.slots.length, 3 + n), 0, it);
    });
  }
  // Muscles to bring up: two more places in the week.
  if (!upper) for (const m of profile.focus || []) {
    const slot = FOCUS[m]; let left = 2;
    const free = [...days].sort((a, b) => a.slots.length - b.slots.length);
    for (const d of free) if (left && !has(d, slot)) { d.slots.splice(2, 0, { slot, special: true }); left--; }
    for (const d of free) if (left) { const x = d.slots.find((y) => y.slot === slot && !y.more); if (x) { x.more = true; x.special = true; left--; } }
  }
  // Your own target exercise, on two days as far apart as the week allows.
  if (tEntry) {
    const n = days.length;
    let first = days.findIndex((d) => d.slots.some((x) => x.slot === tSlot && x.heavy));
    if (first < 0) first = Math.max(0, days.findIndex((d) => has(d, tSlot)));
    // The lighter day: a day that already has this kind of work, if there is one.
    const others = days.map((d, i) => i).filter((i) => i !== first);
    const second = others.sort((a, b) => (has(days[b], tSlot) - has(days[a], tSlot)) || Math.abs(Math.abs(a - first) - n / 2) - Math.abs(Math.abs(b - first) - n / 2))[0];
    for (const [i, role] of [[first, 'hard'], [second, 'easy']]) {
      const rest = days[i].slots.filter((x) => x.slot !== tSlot);
      const at = role === 'hard' ? 0 : rest.filter((x) => x.heavy).length;   // the easy day comes after that day's big lift
      rest.splice(at, 0, { slot: tSlot, target: role });
      days[i].slots = rest;
    }
  }

  const used = {};
  return days.map((d, day) => {
    let items = [];
    for (const { slot, heavy, special, more, target } of d.slots) {
      const S = SLOTS[slot];
      const pool = options(slot, profile).filter((n) => !items.some((it) => it.name === n) && !(tEntry && !target && (FAMILY[tEntry.name] || [tEntry.name]).includes(n)));
      if (!target && !pool.length) continue;
      const nth = used[slot] || 0; used[slot] = nth + 1;
      const key = `${day}-${slot}`;
      const name = target ? (target === 'hard' && ['improve', 'reps'].includes(profile.target.type) && profile.equip === 'gym' && HEAVY[tEntry.name]) || tEntry.name : pool.includes(swaps[key]) ? swaps[key] : heavy ? pool[0] : pool[(nth + block) % pool.length];
      let kind = heavy || target === 'hard' ? 'main' : S.kind === 'main' || target ? 'acc' : S.kind;
      const entry = BY_NAME[name.toLowerCase()], hits = HITS[name] || S.hits;
      const timed = entry.pattern?.type === 'hold';
      if (timed) kind = 'core';
      let [sets, lo, hi, rir, rest] = timed ? [3, 30, 60, 0, 60] : kind === 'core' ? [3, 10, 15, 2, 60] : kind === 'power' ? [4, 2, 3, 3, 150] : g[kind];
      let noLoad = false;
      const weighted = name !== tEntry?.name;
      if (target && (profile.target.type === 'improve' || (weighted && target === 'hard'))) {
        // Strength on one day, clean repetitions on the other.
        [sets, lo, hi, rir, rest] = target === 'hard' ? [4, 3, 5, 2, 180] : [4, 5, 12, 2, 120];
        noLoad = target === 'easy' && isBodyweight(entry);
      } else if (target && profile.target.type === 'reps') {   // more reps with the same weight
        const goal = profile.target.reps; noLoad = true;
        [sets, lo, hi, rir, rest] = target === 'hard' ? [4, Math.max(1, Math.round(goal * 0.5)), goal, 1, 150] : [3, Math.max(1, Math.round(goal * 0.4)), Math.max(2, Math.round(goal * 0.7)), 3, 90];
      }
      if (target && profile.target.type === 'lift') [sets, lo, hi, rir, rest] = target === 'hard' ? [4, 3, 5, 2, 180] : [3, 5, 8, 3, 120];
      if (target && profile.target.type === 'hold') [lo, hi] = [Math.round(profile.target.seconds * 0.5), profile.target.seconds];
      if (more) sets += 1;
      items.push({ key, slot, name, id: entry.id, kind, sets, lo, hi, rir, rest, noLoad, target: target || null, keep: !!(special || target), hot: upper && Object.keys(hits).some((m) => profile.focus.includes(m) && hits[m] === 1),
        unit: timed ? 's' : 'reps', hits });
    }
    // Pair neighbouring small lifts for different muscles, so more fits in the hour.
    for (let i = 0; i + 1 < items.length; i++) {
      const [x, y] = [items[i], items[i + 1]];
      if (x.kind === 'iso' && y.kind === 'iso' && !x.pair && x.slot !== y.slot && x.sets === y.sets) { x.pair = y.name; y.pair = x.name; }
    }
    // Fit the time you have: drop the smallest work first, never the main lift,
    // your target, or the special work your goal needs.
    let cardio = profile.minutes <= 30 ? Math.min(g.cardio, 6) : g.cardio;
    const total = () => 6 * 60 + cardio * 60 + items.reduce((s, it) => s + secondsFor(it), 0);
    const limit = (profile.minutes + 3) * 60;
    while (total() > limit && items.length > 2) {
      const free = items.filter((it) => !it.keep && !it.hot && it.kind !== 'main').length ? items.filter((it) => !it.keep && !it.hot && it.kind !== 'main')
        : items.filter((it) => !it.keep && it.kind !== 'main');
      const pick = ['iso', 'core', 'acc'].map((k) => free.filter((it) => it.kind === k).pop()).find(Boolean)
        || items.filter((it) => !it.target).pop();
      if (!pick) break;
      items = items.filter((it) => it !== pick);
      for (const it of items) if (it.pair === pick.name) it.pair = null;
    }
    if (total() > limit) cardio = Math.max(0, cardio - Math.ceil((total() - limit) / 60));
    while (total() > limit) { const it = items.filter((x) => x.sets > 2).sort((a, b) => b.sets * b.rest - a.sets * a.rest)[0]; if (!it) break; it.sets--; }
    return { day, title: d.title, items, cardio, minutes: Math.round(total() / 60) };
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
  if (['squat', 'hinge', 'deadlift', 'hipthrust'].includes(entry.patternId) || /leg press/.test(n)) return small * 2;
  return small;
}

export const isBodyweight = (entry) => /pull-up|push-up|chin-up|dip|plank|muscle-up/i.test(entry.name);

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
  const { lo, hi, rir = 2, noLoad = false } = target;
  const step = stepFor(entry, unit);
  // The next weight you can really load: 91 kg goes to 92.5, not 93.5.
  const up = (w) => Math.ceil((w + step * 0.5) / step - 1e-6) * step;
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
  if (!noLoad && !isBodyweight(entry) && (best < lo - 2 || worst > hi + 2)) {
    const est = Math.max(...days.slice(0, 3).flatMap((d) => d.sets).filter((s) => s.kg && s.reps).map((s) => oneRepMax(s.kg, s.reps, s.rir ?? 1, entry)));
    const kg = Math.min(est * share(hi + rir, entry), top * 1.1);
    return out(kg > top ? 'up' : 'down', nice(kg, 'floor'), `Your last sets were ${best} reps at ${w}. This is worked out from that for ${lo}–${hi} reps.`);
  }

  if (noLoad) {
    return out('hold', lastW, best >= hi ? `You did ${best}. That is your target. Set a new one!` : `Your target is more reps, not more weight. You did ${best} last time: try ${best + 1}.`);
  }

  // 4. Earned it: every set at the top of the range, with something left.
  const left = work.map((s) => s.rir).filter((x) => x != null);
  const hadMore = !left.length || Math.min(...left) >= 1;
  if (worst >= hi && hadMore) {
    if (!bodyweightOnly && step / lastW > 0.1) {
      return best >= hi + 2
        ? out('up', up(lastW), `You passed ${hi} reps with room to spare. The next size up is a big jump, so expect fewer reps at first.`)
        : out('hold', lastW, `You hit ${hi} reps. The next weight is more than a 10% jump, so first reach ${hi + 2} reps here.`);
    }
    return out('up', up(lastW), `You did ${hi} or more reps on every set at ${bodyweightOnly ? 'bodyweight' : w}. Time to go up.`);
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
  const p = { ...DEFAULT_PROFILE, ...profile };
  p.focus ||= [];
  if (!GOALS[p.goal]) { p.goal = 'strength'; p.second = 'fatloss'; }   // plans from older versions
  return { profile: p, startedOn: today, next: 0, swaps: {}, today: null };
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
  if (it.target) return;   // your target exercise is the point of the program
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
  const g = scheme(plan.profile);
  const small = ['curl', 'triceps', 'raise', 'rotation'].includes(entry.patternId);
  const [sets, lo, hi, rir, rest] = entry.pattern?.type === 'hold' ? [3, 30, 60, 0, 45] : small ? g.iso : g.acc;
  return { sets, lo, hi, rir, rest, unit: entry.pattern?.type === 'hold' ? 's' : 'reps' };
}

/* ===================== your own target ===================== */

/* Every measurement that counts toward the target, oldest first. */
export function targetPoints(db, t) {
  if (!t) return [];
  if (t.type === 'weight') return (db.body || []).filter((b) => b.kg).map((b) => ({ date: b.date, v: b.kg }));
  if (t.type === 'cardio') return [];
  const entry = BY_NAME[t.name.toLowerCase()];
  const byReps = t.type === 'reps' || (t.type === 'improve' && isBodyweight(entry));
  return historyFor(db, entry).map((d) => {
    const v = d.sets.map((s) => (t.type === 'hold' ? s.sec || 0 : byReps ? s.reps || 0 : oneRepMax(s.kg, s.reps, s.rir ?? 0, entry)));
    return { date: d.date, v: Math.max(0, ...v) };
  }).filter((p) => p.v > 0).reverse();
}

/* Where you are, and whether the date still looks right. The pace is a straight
 * line through your last ten weeks, which is a simple guess and says so. */
export function targetStatus(db, t, today) {
  const goal = { lift: t.kg, reps: t.reps, hold: t.seconds, weight: t.kg }[t.type];
  const pts = targetPoints(db, t);
  if (t.type === 'improve') {
    if (!pts.length) return { goal: null, now: null, start: null, share: 0, points: pts, text: 'Do one set as far as you can with clean form. That becomes your starting point.' };
    const start = t.start ?? pts[0].v, now = Math.max(...pts.slice(-4).map((p) => p.v));
    return { goal: null, now, start, share: 1, points: pts, text: now > start ? `Up from ${Math.round(start * 10) / 10} when you started. Keep going.` : 'This is your starting point. Trained twice a week: once heavy, once for clean reps.' };
  }
  if (!pts.length) return { goal, now: null, start: null, share: 0, points: pts, text: 'No result yet. Record one and I will track it from there.' };
  const start = t.start ?? pts[0].v;
  const now = t.type === 'weight' ? pts[pts.length - 1].v : Math.max(...pts.slice(-4).map((p) => p.v));
  const down = goal < start;
  const reached = down ? now <= goal : now >= goal;
  const done = goal === start ? 1 : Math.max(0, Math.min(1, (now - start) / (goal - start)));
  if (reached) return { goal, now, start, share: 1, reached, points: pts, text: 'Target reached. Well done! Set a new one.' };

  const recent = pts.filter((p) => daysBetween(p.date, today) <= 70);
  let text = 'Keep recording. After two weeks of results I can estimate your date.';
  let eta = null;
  if (recent.length >= 3 && daysBetween(recent[0].date, recent[recent.length - 1].date) >= 14) {
    const x = recent.map((p) => daysBetween(recent[0].date, p.date)), y = recent.map((p) => p.v);
    const mx = x.reduce((a, b) => a + b) / x.length, my = y.reduce((a, b) => a + b) / y.length;
    const slope = x.reduce((a, xi, i) => a + (xi - mx) * (y[i] - my), 0) / x.reduce((a, xi) => a + (xi - mx) ** 2, 0);
    const need = (goal - now) / slope;
    if (!(need > 0) || need > 1100) text = 'Not moving toward the target right now. Check your sleep, food and missed sessions.';
    else {
      eta = new Date(Date.parse(today) + need * 86400000).toISOString().slice(0, 10);
      text = !t.by ? `At this pace: around ${eta}.` : eta <= t.by ? `On track: around ${eta}, before your date.` : `Behind: at this pace around ${eta}. Your date is ${t.by}.`;
    }
  }
  return { goal, now, start, share: done, points: pts, eta, text };
}

/* Is the target sensible? Said once, plainly, when it is set. */
export function targetWarning(db, t, today) {
  if (!t?.by) return '';
  const weeks = daysBetween(today, t.by) / 7;
  if (weeks <= 0) return 'That date has already passed.';
  const { now, goal } = targetStatus(db, t, today);
  if (now == null) return '';
  if (t.type === 'weight' && goal < now && (now - goal) / now / weeks > 0.01) return `That is more than 1% of your body weight a week. A slower date, about ${Math.ceil((now - goal) / now / 0.0075)} weeks, is safer.`;
  if (t.type === 'lift' && goal > now && (goal - now) / now / weeks > 0.015) return 'That is a very fast increase for this lift. Treat the date as a hope, not a plan.';
  return '';
}

/* Best added weight on the heavy version (pull-ups with a belt), if there is one. */
export function heavyBest(db, name) {
  const h = HEAVY[name] && BY_NAME[HEAVY[name].toLowerCase()];
  if (!h) return null;
  const sets = historyFor(db, h).flatMap((d) => d.sets).filter((x) => x.kg > 0 && x.reps > 0);
  return sets.length ? sets.sort((a, b) => b.kg - a.kg || b.reps - a.reps)[0] : null;
}
