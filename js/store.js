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
    muscles: true,            // say and show which muscle to use during the set
    unit: 'kg',
    mirror: true,
    cueGapMs: 3200,
    weeklySetsTarget: 60,     // "get stronger": total working sets per week
    weeklyDaysTarget: 4,      // "general fitness": days trained per week
    recordSound: false,
    recordAuto: false,
    model: 'accurate',
  },
  sessions: [],  // camera-coached sets
  lifts: [],     // hand-logged weight training
  cardio: [],    // { date, minutes }
  body: [],      // { date, kg, waist, shoulders, arm }  lengths in cm
  plan: null,    // your program, see planner.js
  gym: {},       // your gym's class per day: { '2026-12-24': { title, items: [{ name, id, note, done }] } }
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
      body: Array.isArray(parsed.body) ? parsed.body : [],
      gym: parsed.gym && typeof parsed.gym === 'object' ? parsed.gym : {},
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

export function gymOn(date) { return load().gym[date] || null; }

/* Your gym's class for one day, or null to remove it. Old ones are cleared away. */
export function setGym(date, g) {
  const db = load();
  if (g) db.gym[date] = g; else delete db.gym[date];
  const old = todayISO(new Date(Date.now() - 90 * 864e5));
  for (const d of Object.keys(db.gym)) if (d < old) delete db.gym[d];
  save();
}

/* A set was saved: tick the same movement in today's gym class. */
export function tickGym(id) {
  const it = gymOn(todayISO())?.items.find((x) => x.id === id && !x.done);
  if (it) { it.done = true; save(); }
}
const gymDone = (date) => !!gymOn(date)?.items.some((it) => it.done);

export function addCardio(minutes) {
  load().cardio.push({ ts: Date.now(), date: todayISO(), minutes });
  save();
}

export function cardioThisWeek() {
  const ws = weekStart(todayISO());
  return load().cardio.filter((c) => weekStart(c.date) === ws).reduce((a, c) => a + c.minutes, 0);
}

export function addBody(values) {
  const db = load(), date = todayISO();
  const old = db.body.find((b) => b.date === date) || { date };
  db.body = db.body.filter((b) => b.date !== date);
  db.body.push({ ...old, ...values });
  save();
}

export function removeEntry(kind, id) {
  if (kind === 'cardio') { const c = load().cardio, i = c.findIndex((x) => String(x.ts) === String(id)); if (i >= 0) { c.splice(i, 1); save(); } return i >= 0; }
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

export function trainedOn(dateISO) { return setsOn(dateISO) > 0 || gymDone(dateISO); }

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
  for (const d of Object.keys(db.gym)) if (inWeek(d) && gymDone(d)) days.add(d);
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
