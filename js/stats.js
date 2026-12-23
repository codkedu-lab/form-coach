/* stats.js — the numbers behind the dashboard. One filtered list of results goes
 * in, every tile and chart comes out of that same list, so they always agree. */

import { BY_ID, BY_NAME } from './catalog.js';
import { PATTERNS } from './patterns.js';
import { oneRepMax } from './onerm.js';

const DAY = 86400000;
export const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const shift = (d, n) => iso(Date.parse(d) + n * DAY);
export const RANGES = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 365: 'Last 12 months', all: 'All time', custom: 'Choose dates' };

/* Everything recorded, in one shape. */
export function rows(db) {
  const kg = (w, u) => (w ? (u === 'lb' ? w * 0.45359237 : w) : 0);
  const out = [];
  for (const s of db.sessions) {
    const e = BY_ID[s.exerciseId], w = kg(s.weight, s.unit);
    out.push({ ref: s.id, from: 'session', kind: 'camera', date: s.date, ts: s.ts, name: s.name, group: e?.group || 'Other', pattern: s.pattern,
      sets: 1, reps: s.reps || 0, sec: s.holdSec || 0, kg: w, moved: w * (s.reps || 0), max: oneRepMax(w, s.reps, s.rir, e),
      score: s.avgScore ?? null, posture: s.posture || null, quad: s.quad ?? null, faults: s.faults || {}, shown: s.weight, unit: s.unit });
  }
  for (const l of db.lifts) {
    const e = BY_NAME[l.name.toLowerCase()], w = kg(l.weight, l.unit), n = l.sets || 1;
    out.push({ ref: l.id, from: 'lift', kind: 'log', date: l.date, ts: l.ts, name: l.name, group: e?.group || 'Other', pattern: null,
      sets: n, reps: (l.reps || 0) * n, sec: 0, kg: w, moved: w * (l.reps || 0) * n, max: oneRepMax(w, l.reps, l.rir, e),
      score: null, posture: null, faults: {}, shown: l.weight, unit: l.unit, perSet: l.reps });
  }
  for (const c of db.cardio || []) {
    out.push({ ref: c.ts, from: 'cardio', kind: 'cardio', date: c.date, ts: c.ts, name: 'Cardio', group: 'Cardio', sets: 0, reps: 0, sec: c.minutes * 60,
      minutes: c.minutes, kg: 0, moved: 0, max: 0, score: null, posture: null, faults: {} });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

/* Turn the date filter into real dates, plus the same length of time before it. */
export function period(f, today, all) {
  if (f.range === 'all') {
    const first = all.length ? all.reduce((a, r) => (r.date < a ? r.date : a), today) : today;
    return { from: first, to: today, before: null };
  }
  let from = f.from || today, to = f.to || today;
  if (f.range !== 'custom') { to = today; from = shift(today, 1 - Number(f.range)); }
  if (from > to) [from, to] = [to, from];
  const len = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  return { from, to, before: { from: shift(from, -len), to: shift(from, -1) } };
}

export function pick(all, f, span) {
  return all.filter((r) => r.date >= span.from && r.date <= span.to
    && (!f.name || r.name === f.name) && (!f.group || r.group === f.group) && (!f.kind || r.kind === f.kind));
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function totals(rs) {
  return { days: new Set(rs.map((r) => r.date)).size, sets: rs.reduce((a, r) => a + r.sets, 0), reps: rs.reduce((a, r) => a + r.reps, 0),
    moved: Math.round(rs.reduce((a, r) => a + r.moved, 0)), minutes: rs.reduce((a, r) => a + (r.minutes || 0), 0),
    score: mean(rs.map((r) => r.score).filter((x) => x != null)), quad: mean(rs.map((r) => r.quad).filter((x) => x != null)) };
}

/* Group by day, week or month depending on how much time is shown. Empty
 * stretches are kept, because a missed week is information too. */
export function buckets(rs, span) {
  const len = Math.round((Date.parse(span.to) - Date.parse(span.from)) / DAY) + 1;
  const size = len <= 14 ? 'day' : len <= 190 ? 'week' : 'month';
  const keyOf = (d) => {
    if (size === 'day') return d;
    if (size === 'month') return `${d.slice(0, 7)}-01`;
    return shift(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  };
  const map = new Map();
  for (let d = span.from; d <= span.to; d = shift(d, 1)) if (!map.has(keyOf(d))) map.set(keyOf(d), []);
  for (const r of rs) map.get(keyOf(r.date))?.push(r);
  return { size, list: [...map.entries()].map(([key, items]) => ({ key, ...totals(items), max: Math.max(0, ...items.map((r) => r.max)), any: items.length > 0 })) };
}

export function posture(rs) {
  const sums = {};
  for (const r of rs) for (const [a, v] of Object.entries(r.posture || {})) if (v != null) (sums[a] ||= []).push(v);
  return Object.fromEntries(Object.entries(sums).map(([a, v]) => [a, Math.round(mean(v))]));
}

export function mistakes(rs) {
  const t = new Map();
  for (const r of rs) for (const [id, n] of Object.entries(r.faults)) {
    const c = PATTERNS[r.pattern]?.checks.find((x) => x.id === id);
    if (!c) continue;
    const k = `${r.pattern}:${id}`; const cur = t.get(k) || { id: k, label: c.cue, sub: PATTERNS[r.pattern].name, count: 0 };
    cur.count += n; t.set(k, cur);
  }
  return [...t.values()].sort((a, b) => b.count - a.count);
}

/* Best result per movement: strongest set, or longest hold. */
export function bests(rs) {
  const t = new Map();
  for (const r of rs) {
    const v = r.max || (r.kind === 'cardio' ? 0 : r.sec) || (r.kind === 'cardio' ? 0 : r.reps / Math.max(1, r.sets));
    if (v && (!t.has(r.name) || v > t.get(r.name).v)) t.set(r.name, { v, r });
  }
  return [...t.values()].sort((a, b) => b.r.max - a.r.max || b.v - a.v).map((x) => x.r);
}
