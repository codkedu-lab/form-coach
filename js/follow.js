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
const GLIDE = 0.08;          // the view moves by at most this share of itself per picture, or the tracker loses you
const STEADY_MS = 400;       // seen this long without a break: that is really you…
const AGO_MS = 250;          // …as you were this long ago
const AGREE_MS = 250;        // two looks within this time may back each other up
const SOON_MS = 1500;        // so soon after seeing you, a body that is somewhere else is not yours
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

/* Your trunk, from hips to shoulders, and where its middle is. */
function trunkOf(l, aspect) {
  const sx = (l[11].x + l[12].x) / 2 * aspect, sy = (l[11].y + l[12].y) / 2, hx = (l[23].x + l[24].x) / 2 * aspect, hy = (l[23].y + l[24].y) / 2;
  return { x: sx - hx, y: sy - hy, cx: (sx + hx) / 2, cy: (sy + hy) / 2 };
}

/* Can a body look like this? The head sits past the shoulders, never back at the hips. Behind
 * plates and bands the lines sometimes do that and stay so for seconds. Not judged when
 * the trunk points at the camera: then it is too short to tell. */
export function possible(l, aspect) {
  const t = trunkOf(l, aspect), size = Math.hypot(t.x, t.y), wide = Math.hypot((l[11].x - l[12].x) * aspect, l[11].y - l[12].y);
  if (size < 0.6 * wide) return true;
  const nx = l[0].x * aspect, sx = t.cx + t.x / 2, sy = t.cy + t.y / 2, hx = t.cx - t.x / 2, hy = t.cy - t.y / 2;
  const past = ((nx - sx) * t.x + (l[0].y - sy) * t.y) / (size * size);
  return past > -0.3 && Math.hypot(nx - sx, l[0].y - sy) < Math.hypot(nx - hx, l[0].y - hy);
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
  reset() { this.region = null; this.want = null; this.checkedAt = -Infinity; this.who = 0; this.past = []; this.doubts = 0; this.sure = null; this.doubted = null; this.lately = []; this.tries = 0; }

  go(region) { this.region = region; this.want = null; this.forget(); }

  /* Lost you. With bands across your face the tracker hardly ever finds you in a wide view,
   * but mostly does close up: so first right where you were, then wider, then everywhere.
   * Bent over you may be standing by now, and your face can be seen: first with room for that. */
  find(source, aspect, t, wrong, good) {
    let at = null;
    if (this.sure) {
      const { l } = this.sure, close = regionFor(boxOf(l), aspect), room = regionFor(roomOf(l, aspect), aspect);
      at = (upright(l, aspect) ? [close, close, room, null] : [room, null, close, room])[this.tries % 4];
    }
    if (!at && !this.region && !wrong) return null;          // it was looking everywhere already
    this.tries++;
    this.go(at || null);
    const l = this.look(source, this.region, t);
    if (good(l)) return l;
    if (l) this.forget();
    return null;
  }

  /* Just before the tracker loses you the lines are often wrong already. So what counts as
   * you is a moment ago, and only when you had been seen without a break. */
  trust(l, t) {
    if (!l) { this.lately = []; return; }
    this.tries = 0;
    this.lately.push({ t, l });
    while (t - this.lately[1]?.t >= STEADY_MS) this.lately.shift();
    if (this.lately.length > 2 && t - this.lately[0].t >= STEADY_MS) this.sure = [...this.lately].reverse().find((x) => t - x.t >= AGO_MS);
    else this.sure ??= { t, l };
  }

  /* No body turns over or crosses the room in a moment: then the lines sit on something else. */
  jumped(l, aspect, t) {
    if (!this.sure || t - this.sure.t > SOON_MS) return false;
    const a = trunkOf(this.sure.l, aspect), b = trunkOf(l, aspect), size = Math.hypot(a.x, a.y), sec = (t - this.sure.t) / 1000;
    return Math.hypot(a.x - b.x, a.y - b.y) > (0.4 + 0.9 * sec) * size || Math.hypot(a.cx - b.cx, a.cy - b.cy) > (0.7 + 3 * sec) * size;
  }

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
    const body = (l) => l && boxOf(l) && possible(l, aspect) && !(busy && this.stranger(l, aspect));
    const good = (l) => {
      if (!body(l)) return false;
      if (!this.jumped(l, aspect, t)) return true;
      // Too fast to be true. But when a fresh look says the same, it is.
      const d = this.doubted;
      this.doubted = { t, l };
      return !!d && t - d.t <= AGREE_MS && apart(l, d.l, aspect) < (d.t === t ? 0.3 : 0.6);
    };
    let l = this.look(source, this.region, t);
    if (!good(l)) l = this.find(source, aspect, t, !!l, good);
    this.trust(l, t);

    if (this.scout && !busy && t - this.checkedAt >= CHECK_MS) {
      this.checkedAt = t;
      const all = this.scout(source).filter((p) => boxOf(p) && possible(p, aspect)).sort((a, b) => claim(b, aspect) - claim(a, aspect));
      const best = all[0];
      if (best && (!l || (overlap(boxOf(best), boxOf(l)) < 0.3 && claim(best, aspect) > 1.25 * claim(l, aspect)))) {
        this.go(regionFor(boxOf(best), aspect));
        this.sure = { t, l: best }; this.lately = []; this.tries = 0;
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
        if (++this.doubts <= 3) { this.go(regionFor(boxOf(same), aspect)); l = this.look(source, this.region, t); if (!l || !boxOf(l) || !possible(l, aspect)) l = same; this.sure = { t, l }; this.lately = []; }
      } else if (same) this.doubts = 0;
    }
    if (l) this.aim(l, aspect, t);
    return l;
  }

  /* Move the view only when you leave it, or when it could be much closer. It glides there:
   * after a jump the tracker would have to find you again. */
  aim(l, aspect, t) {
    const b = boxOf(l), r = this.region || { x0: 0, y0: 0, x1: 1, y1: 1 };
    if (!b) return;
    // Bent over or lying down you will stand up again, so always keep the room for it.
    this.past.push({ t, b, room: upright(l, aspect) ? b : roomOf(l, aspect) });
    while (t - this.past[0].t > PAST_MS) this.past.shift();
    const area = (q) => (q.x1 - q.x0) * (q.y1 - q.y0), need = regionFor(this.past.map((p) => p.room).reduce(around), aspect);
    const out = (b.x0 < r.x0 + 0.02 && r.x0 > 0) || (b.x1 > r.x1 - 0.02 && r.x1 < 1) || (b.y0 < r.y0 + 0.02 && r.y0 > 0) || (b.y1 > r.y1 - 0.02 && r.y1 < 1);
    if (out) this.want = regionFor(around(roomOf(l, aspect), b), aspect);
    else if (area(need) > 1.5 * area(r)) this.want = need;           // found close up: widen again
    else if (t - this.past[0].t >= KNOWN_MS && area(need) < 0.65 * area(r)) this.want = need;
    if (this.want) this.glide(r);
  }
  glide(r) {
    const step = GLIDE * Math.max(r.x1 - r.x0, r.y1 - r.y0), q = {};
    let there = true;
    for (const k in r) { const d = this.want[k] - r[k]; q[k] = r[k] + Math.max(-step, Math.min(step, d)); if (Math.abs(d) > step) there = false; }
    this.region = q;
    if (there) this.want = null;
  }
}
