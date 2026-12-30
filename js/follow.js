/* follow.js — who to watch, and where to look.
 *
 * In a busy gym the tracker grabs whoever it sees first and stays with them. And
 * in the whole picture you are small, so with bands across your face or your back
 * bent over it loses you. So: pick the person who is training (large, near the
 * middle), then look only at the part of the picture around them.
 *
 * Boxes and points are fractions of the whole picture.
 */

const VIS = 0.4;
const CHECK_MS = 1500;       // how often to look who else is there, before the set
const BLIND_MS = 400;        // nobody found this long: look afresh, where you just were and in the whole picture
const MISFIT = 0.3;          // the two trackers disagree by this much of a trunk length: look afresh
const PAST_MS = 12000;       // the view must hold everything you did in this time…
const KNOWN_MS = 4000;       // …and only closes in after watching you this long

/* The box around the body points that are really seen, or null. */
export function boxOf(l) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0, n = 0;
  for (let i = 0; i < 33; i++) {
    const p = l[i];
    if ((i > 0 && i < 11) || (p.visibility ?? 1) < VIS || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) continue;
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); n++;
  }
  return n < 6 ? null : { x0, y0, x1, y1 };
}

const overlap = (a, b) => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
};

/* How likely is this the person training? Large and near the middle. */
export function claim(l, aspect) {
  const b = boxOf(l);
  if (!b) return 0;
  const mid = { x: (l[11].x + l[12].x) / 2, y: (l[11].y + l[12].y) / 2 }, hip = { x: (l[23].x + l[24].x) / 2, y: (l[23].y + l[24].y) / 2 };
  const trunk = Math.hypot((mid.x - hip.x) * aspect, mid.y - hip.y);
  const off = Math.min(1, Math.abs((mid.x + hip.x) / 2 - 0.5) * 2);
  return trunk * (1 - 0.7 * off * off);
}

const around = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

/* The room you need: bent over the bar you are half as high as a moment later, so
 * leave space above your hips to stand up in, with your arms overhead. */
export function roomOf(l, aspect) {
  const b = boxOf(l), hx = (l[23].x + l[24].x) / 2, hy = (l[23].y + l[24].y) / 2;
  const trunk = Math.hypot(((l[11].x + l[12].x) / 2 - hx) * aspect, (l[11].y + l[12].y) / 2 - hy);
  return around(b, { x0: hx - 1.3 * trunk / aspect, x1: hx + 1.3 * trunk / aspect, y0: hy - 2.6 * trunk, y1: hy + 1.8 * trunk });
}

function upright(l, aspect) {
  const x = ((l[11].x + l[12].x) - (l[23].x + l[24].x)) * aspect, y = (l[23].y + l[24].y) - (l[11].y + l[12].y);
  return y > 0.8 * Math.hypot(x, y);
}

/* The part of the picture to look at: the box with some air, about square. */
export function regionFor(b, aspect) {
  const w = (b.x1 - b.x0) * aspect * 1.3, h = (b.y1 - b.y0) * 1.3, least = 0.75 * Math.max(w, h);
  const fit = (lo, hi, size) => { const s = Math.min(1, size), a = Math.min(Math.max(0, (lo + hi) / 2 - s / 2), 1 - s); return [a, a + s]; };
  const [x0, x1] = fit(b.x0, b.x1, Math.max(w, least) / aspect), [y0, y1] = fit(b.y0, b.y1, Math.max(h, least));
  return { x0, y0, x1, y1 };
}

/* The tracker can settle on a wrong fit, shoulders at the chest and hips at the knees,
 * and keep it for minutes. How far apart are two readings of one body, in trunk lengths? */
function apart(a, b, aspect) {
  const d = (p, q) => Math.hypot((p.x - q.x) * aspect, p.y - q.y), T = [11, 12, 23, 24];
  return T.reduce((s, i) => s + d(a[i], b[i]), 0) / 2 / (d(b[11], b[23]) + d(b[12], b[24]) || 1);
}

export class Follow {
  /* look(source, region, t, only) → points or null (only: hide the rest); scout(source) → everyone in the
   * picture; forget() makes the tracker start afresh. */
  constructor({ look, scout, forget }) { Object.assign(this, { look, scout, forget }); this.reset(); }
  reset() { this.region = null; this.seenAt = null; this.checkedAt = -Infinity; this.outAt = null; this.who = 0; this.past = []; this.doubts = 0; this.last = null; this.tries = 0; }

  go(region) { this.region = region; this.outAt = null; this.forget(); }

  /* You stepped out of the picture and it found somebody else: clearly smaller, and
   * nowhere near where you were. */
  stranger(l, aspect) {
    if (!this.past.length) return false;
    const size = (b) => Math.hypot((b.x1 - b.x0) * aspect, b.y1 - b.y0), b = boxOf(l);
    return size(b) < 0.7 * size(this.past.map((p) => p.b).reduce(around)) && !this.past.slice(-5).some((p) => overlap(p.b, b) > 0.1);
  }

  /* busy: a set is going on. Then nobody else can take over. ready: you are in position.
   * Then the fit is left alone: behind bands the second tracker is the one that is wrong. */
  step(source, aspect, t, busy, ready) {
    this.seenAt ??= t;
    let l = this.look(source, this.region, t);
    if (l && (!boxOf(l) || (busy && this.stranger(l, aspect)))) l = null;

    if (!l) {
      if (t - this.seenAt > BLIND_MS && t - (this.freshAt ?? -Infinity) > BLIND_MS) {
        this.freshAt = t;
        this.go(this.last && this.tries++ % 2 === 0 ? regionFor(this.last, aspect) : null);
      }
    } else { this.seenAt = t; this.last = roomOf(l, aspect); this.tries = 0; }

    if (this.scout && !busy && t - this.checkedAt >= CHECK_MS) {
      this.checkedAt = t;
      const all = this.scout(source).filter((p) => boxOf(p)).sort((a, b) => claim(b, aspect) - claim(a, aspect));
      const best = all[0];
      if (best && (!l || (overlap(boxOf(best), boxOf(l)) < 0.3 && claim(best, aspect) > 1.25 * claim(l, aspect)))) {
        this.go(regionFor(roomOf(best, aspect), aspect));
        this.seenAt = t;
        const was = this.past[this.past.length - 1];
        if (!was || overlap(was.b, boxOf(best)) < 0.3) { this.who++; this.past = []; }      // else: it is you, found again
        // The others may stand in the same part of the picture, so first show only you.
        const b = boxOf(best), mx = 0.15 * (b.x1 - b.x0), my = 0.12 * (b.y1 - b.y0);
        this.doubts = 0;
        return this.look(source, this.region, t, { x0: b.x0 - mx, x1: b.x1 + mx, y0: b.y0 - my, y1: b.y1 + my }) || best;
      }
      // Same person: do both see the same body? Three tries, then the main one may be right.
      const same = l && !ready && all.find((p) => overlap(boxOf(p), boxOf(l)) > 0.5);
      if (same && apart(l, same, aspect) > MISFIT) {
        if (++this.doubts <= 3) { this.forget(); l = this.look(source, this.region, t) || same; }
      } else if (same) this.doubts = 0;
    }
    if (l) this.aim(l, aspect, t);
    return l;
  }

  /* Move the view only when you leave it, or when it could be much closer: every
   * move means finding you again. */
  aim(l, aspect, t) {
    const b = boxOf(l), r = this.region || { x0: 0, y0: 0, x1: 1, y1: 1 };
    // Bent over or lying down you will stand up again, so always keep the room for it.
    this.past.push({ t, b, room: upright(l, aspect) ? b : roomOf(l, aspect) });
    while (t - this.past[0].t > PAST_MS) this.past.shift();
    const out = (b.x0 < r.x0 + 0.02 && r.x0 > 0) || (b.x1 > r.x1 - 0.02 && r.x1 < 1) || (b.y0 < r.y0 + 0.02 && r.y0 > 0) || (b.y1 > r.y1 - 0.02 && r.y1 < 1);
    if (out) {
      this.outAt ??= t;
      if (t - this.outAt >= 200) this.go(regionFor(roomOf(l, aspect), aspect));
      return;
    }
    this.outAt = null;
    if (t - this.past[0].t < KNOWN_MS) return;
    const want = regionFor(this.past.map((p) => p.room).reduce(around), aspect), area = (q) => (q.x1 - q.x0) * (q.y1 - q.y0);
    if (area(want) < 0.65 * area(r)) this.go(want);
  }
}
