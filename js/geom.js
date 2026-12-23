/* geom.js — geometry helpers for pose analysis.
 *
 * MediaPipe gives us 33 body points. Each point has x and y between 0 and 1,
 * where x is a fraction of the video WIDTH and y a fraction of the HEIGHT.
 * Because width and height differ, we must rescale x before measuring angles,
 * otherwise every angle comes out distorted. That is what `aspect` does below.
 */

export const L = {
  NOSE: 0,
  L_EYE: 2, R_EYE: 5,
  L_EAR: 7, R_EAR: 8,
  L_SHOULDER: 11, R_SHOULDER: 12,
  L_ELBOW: 13, R_ELBOW: 14,
  L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24,
  L_KNEE: 25, R_KNEE: 26,
  L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30,
  L_TOE: 31, R_TOE: 32,
};

/* Pairs of points to draw as the skeleton overlay. */
export const SKELETON = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32], [27, 29], [28, 30],
];

/* Convert one normalized landmark into square-aspect space. */
export function pt(lms, i, aspect) {
  const p = lms[i];
  if (!p) return null;
  return { x: p.x * aspect, y: p.y, v: p.visibility ?? 1, nx: p.x, ny: p.y };
}

/* Angle at point b, formed by a-b-c, in degrees (0-180). */
export function angle(a, b, c) {
  if (!a || !b || !c) return null;
  const abx = a.x - b.x, aby = a.y - b.y;
  const cbx = c.x - b.x, cby = c.y - b.y;
  const dot = abx * cbx + aby * cby;
  const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (mag < 1e-9) return null;
  let cos = dot / mag;
  cos = Math.max(-1, Math.min(1, cos));
  return (Math.acos(cos) * 180) / Math.PI;
}

/* How far a line from a to b tilts away from straight-up, in degrees.
 * 0 = perfectly vertical (standing tall). 90 = horizontal (bent right over). */
export function tiltFromVertical(a, b) {
  if (!a || !b) return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  return (Math.acos(Math.min(1, Math.abs(dy) / len)) * 180) / Math.PI;
}

/* Perpendicular distance of point p from the line a-b (square-aspect units). */
export function distFromLine(p, a, b) {
  if (!p || !a || !b) return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  return ((p.x - a.x) * dy - (p.y - a.y) * dx) / len; // signed
}

export function mid(a, b) {
  if (!a || !b) return null;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v),
           nx: (a.nx + b.nx) / 2, ny: (a.ny + b.ny) / 2 };
}

export function avgVis(lms, idxs) {
  let s = 0, n = 0;
  for (const i of idxs) { const p = lms[i]; if (p) { s += p.visibility ?? 1; n++; } }
  return n ? s / n : 0;
}

/* Smoothing: damps the jitter in the raw points. It works in milliseconds, not
 * frames, so a slow phone is not smoothed so much that the judging falls behind. */
export class Smoother {
  constructor(ms = 41) { this.ms = ms; this.prev = null; }
  reset() { this.prev = null; }
  push(lms, dt = 33) {
    if (!lms) return null;
    if (!this.prev || this.prev.length !== lms.length) {
      this.prev = lms.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0, visibility: p.visibility ?? 1 }));
      return this.prev;
    }
    const a = 1 - Math.exp(-Math.max(1, dt) / this.ms);
    for (let i = 0; i < lms.length; i++) {
      const n = lms[i], o = this.prev[i];
      o.x += a * (n.x - o.x);
      o.y += a * (n.y - o.y);
      o.z += a * ((n.z ?? 0) - o.z);
      o.visibility = n.visibility ?? 1;
    }
    return this.prev;
  }
}

/* Tracks how far a value has moved over the last stretch of TIME (not a number
 * of frames, because a slow phone delivers half the frames of a fast one). */
export class Wobble {
  constructor(ms = 1600) { this.ms = ms; this.buf = []; }
  reset() { this.buf = []; }
  push(v, t) {
    if (v == null || !isFinite(v)) return;
    this.buf.push([t, v]);
    while (this.buf.length && t - this.buf[0][0] > this.ms) this.buf.shift();
  }
  range() {
    if (this.buf.length < 5) return 0;
    let lo = Infinity, hi = -Infinity;
    for (const [, v] of this.buf) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return hi - lo;
  }
}
