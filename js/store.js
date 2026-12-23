/* store.js — everything the app remembers, kept in this phone's own storage.
 *
 * Nothing is uploaded. If you clear your browser data it is gone, so the
 * Settings tab offers a backup file you can save or email to yourself.
 */

const KEY = 'aptrainer.v1';

const DEFAULTS = {
  v: 1,
  settings: {
    voice: true,
    unit: 'kg',
    mirror: true,
    cueGapMs: 3200,
    weeklySetsTarget: 60,     // "get stronger": total working sets per week
    weeklyDaysTarget: 4,      // "general fitness": days trained per week
    bodyweightKg: null,
    model: 'accurate',
  },
  sessions: [],  // camera-coached sets
  lifts: [],     // hand-logged weight training
  cardio: [],    // { date, minutes }
  plan: null,    // your program, see planner.js
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

let cache = null;

export function load() {
  if (cache) return cache;
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { raw = null; }
  if (!raw) { cache = clone(DEFAULTS); return cache; }
  try {
    const parsed = JSON.parse(raw);
    cache = {
      ...clone(DEFAULTS),
      ...parsed,
      settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      lifts: Array.isArray(parsed.lifts) ? parsed.lifts : [],
      cardio: Array.isArray(parsed.cardio) ? parsed.cardio : [],
    };
  } catch {
    cache = clone(DEFAULTS);
  }
  return cache;
}

export function save() {
  if (!cache) return false;
  try { localStorage.setItem(KEY, JSON.stringify(cache)); return true; }
  catch { return false; }
}

export function settings() { return load().settings; }

export function setSetting(k, v) { load().settings[k] = v; save(); }

export function todayISO(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

export function addSession(s) {
  const db = load();
  const rec = { id: `s${Date.now()}${Math.floor(Math.random() * 1000)}`, ts: Date.now(), date: todayISO(), ...s };
  db.sessions.push(rec);
  save();
  return rec;
}

export function addLift(l) {
  const db = load();
  const rec = { id: `l${Date.now()}${Math.floor(Math.random() * 1000)}`, ts: Date.now(), date: todayISO(), ...l };
  db.lifts.push(rec);
  save();
  return rec;
}

export function addCardio(minutes) {
  load().cardio.push({ ts: Date.now(), date: todayISO(), minutes });
  save();
}

export function cardioThisWeek() {
  const ws = weekStart(todayISO());
  return load().cardio.filter((c) => weekStart(c.date) === ws).reduce((a, c) => a + c.minutes, 0);
}

export function removeEntry(kind, id) {
  const db = load();
  const arr = kind === 'lift' ? db.lifts : db.sessions;
  const i = arr.findIndex((x) => x.id === id);
  if (i >= 0) { arr.splice(i, 1); save(); return true; }
  return false;
}

/* ---------- dates ---------- */

/* Monday-based week key, e.g. "2026-W52". Weeks are how we judge your targets. */
export function weekStart(dateISO) {
  const d = new Date(`${dateISO}T12:00:00`);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return todayISO(d);
}

export function lastNWeeks(n) {
  const out = [];
  const d = new Date();
  let ws = weekStart(todayISO(d));
  for (let i = 0; i < n; i++) {
    out.unshift(ws);
    const p = new Date(`${ws}T12:00:00`);
    p.setDate(p.getDate() - 7);
    ws = todayISO(p);
  }
  return out;
}

export function lastNDays(n) {
  const out = [];
  const d = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setDate(x.getDate() - i);
    out.push(todayISO(x));
  }
  return out;
}

/* ---------- progress numbers ---------- */

export function allEntries() {
  const db = load();
  return [
    ...db.sessions.map((s) => ({ ...s, kind: 'camera' })),
    ...db.lifts.map((l) => ({ ...l, kind: 'lift' })),
  ].sort((a, b) => b.ts - a.ts);
}

export function setsOn(dateISO) {
  const db = load();
  let n = 0;
  for (const s of db.sessions) if (s.date === dateISO) n += s.sets || 1;
  for (const l of db.lifts) if (l.date === dateISO) n += l.sets || 1;
  return n;
}

export function trainedOn(dateISO) { return setsOn(dateISO) > 0; }

export function weekSummary(ws) {
  const db = load();
  const days = new Set();
  let sets = 0, reps = 0, volumeKg = 0, scoreSum = 0, scoreN = 0, holdSec = 0;
  const inWeek = (d) => weekStart(d) === ws;
  for (const s of db.sessions) {
    if (!inWeek(s.date)) continue;
    days.add(s.date);
    sets += s.sets || 1;
    reps += s.reps || 0;
    holdSec += s.holdSec || 0;
    if (s.weight) volumeKg += (s.unit === 'lb' ? s.weight * 0.4536 : s.weight) * (s.reps || 0);
    if (typeof s.avgScore === 'number') { scoreSum += s.avgScore; scoreN++; }
  }
  for (const l of db.lifts) {
    if (!inWeek(l.date)) continue;
    days.add(l.date);
    sets += l.sets || 1;
    reps += (l.reps || 0) * (l.sets || 1);
    const kg = l.unit === 'lb' ? (l.weight || 0) * 0.4536 : (l.weight || 0);
    volumeKg += kg * (l.reps || 0) * (l.sets || 1);
  }
  return { ws, days: days.size, sets, reps, volumeKg: Math.round(volumeKg), holdSec,
           avgScore: scoreN ? Math.round(scoreSum / scoreN) : null };
}

export function streakDays() {
  let n = 0;
  const d = new Date();
  // Today not counting yet is fine — the streak starts from the last day trained.
  if (!trainedOn(todayISO(d))) d.setDate(d.getDate() - 1);
  for (;;) {
    if (!trainedOn(todayISO(d))) break;
    n++;
    d.setDate(d.getDate() - 1);
    if (n > 3650) break;
  }
  return n;
}

/* Epley estimate of a one-rep max — the standard way to compare sets of
 * different weights and reps on the same lift. */
export function est1RM(weight, reps) {
  if (!weight || !reps) return 0;
  return weight * (1 + reps / 30);
}

export function personalBests() {
  const db = load();
  const best = new Map();
  for (const l of [...db.lifts, ...db.sessions]) {
    if (!l.weight || !l.reps) continue;
    const kg = l.unit === 'lb' ? l.weight * 0.4536 : l.weight;
    const e = est1RM(kg, l.reps || 0);
    const cur = best.get(l.name);
    if (!cur || e > cur.est) best.set(l.name, { name: l.name, est: e, weight: l.weight, unit: l.unit, reps: l.reps, date: l.date });
  }
  return [...best.values()].sort((a, b) => b.est - a.est);
}

export function faultTally(exerciseId = null) {
  const db = load();
  const t = new Map();
  for (const s of db.sessions) {
    if (exerciseId && s.exerciseId !== exerciseId) continue;
    for (const [id, c] of Object.entries(s.faults || {})) t.set(id, (t.get(id) || 0) + c);
  }
  return [...t.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
}

/* Average posture score per body area over a window of days, e.g. (0, 28) is
 * the last four weeks and (28, 56) the four before. */
export function postureAverage(fromDaysAgo, toDaysAgo) {
  const now = Date.now(), day = 86400000, sums = {};
  for (const s of load().sessions) {
    const age = (now - s.ts) / day;
    if (age < fromDaysAgo || age >= toDaysAgo || !s.posture) continue;
    for (const [a, v] of Object.entries(s.posture)) {
      if (v == null) continue;
      (sums[a] ||= []).push(v);
    }
  }
  return Object.fromEntries(Object.entries(sums).map(([a, v]) => [a, Math.round(v.reduce((x, y) => x + y, 0) / v.length)]));
}

export function scoreHistory(exerciseId = null, limit = 30) {
  const db = load();
  return db.sessions
    .filter((s) => (!exerciseId || s.exerciseId === exerciseId) && typeof s.avgScore === 'number')
    .slice(-limit)
    .map((s) => ({ date: s.date, score: s.avgScore, name: s.name }));
}

export function exportJSON() { return JSON.stringify(load(), null, 2); }

export function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') throw new Error('Not a backup file');
  if (!Array.isArray(parsed.sessions) || !Array.isArray(parsed.lifts)) throw new Error('Not a trainer backup file');
  cache = {
    ...clone(DEFAULTS),
    ...parsed,
    settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
  };
  save();
  return true;
}

export function wipe() { cache = clone(DEFAULTS); save(); }
