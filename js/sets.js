/* sets.js — which of the counted movements really belong to your set?
 *
 * Picking up the weights, walking over, putting them down again: all of it bends
 * the same joints as a rep does. What gives a real rep away is that it looks like
 * the others: same spot, same body position where it starts and where it turns.
 * So movements are sorted into groups that look alike, and the biggest group is
 * your set. The rest is not counted.
 *
 * A movement in the rhythm of the set gets the benefit of the doubt, so a tired
 * or sloppy rep still counts (and is corrected). One that comes long before or
 * after the others has to look right.
 */

/* What is compared, and how big a difference is a clear difference. */
const LOOK = { torsoTilt: 25, knee: 40, barHeightOverShoulder: 0.5, elbow: 45, armpit: 40 };
const ARMS = ['barHeightOverShoulder', 'elbow', 'armpit'];   // skipped when only the legs do the exercise
const SPOT = 0.5;                     // moved to another place, in torso units (unless walking is the exercise)
const SIZE = 0.3;                     // nearer to or further from the phone
const AMOUNT = 0.4;                   // a bigger or smaller movement
const CAP = 9;                        // one badly seen joint must not decide alone
const LIMIT = 1;                      // average difference above which it is another movement
const LIMIT_APART = 0.2;              // the same, for a movement out of rhythm
const APART = 2;                      // out of rhythm: this many times your usual pace
export const HALF = 0.55;              // on a bar, less than this much of your usual pull is not a pull-up
const RECENT = 5;                     // compared with your latest reps: form changes as you tire

/* `part`: what stays put. Your feet, your shoulders (a press, a raise) or your hips (a
 * deadlift). Legs outside the picture or behind plates are only guessed at, so they are left out. */
export function lookOf(m, part) {
  const o = { size: m.torsoLen, spot: part === 'body' ? m.bodyX : part === 'hips' ? m.hipsX : m.feetX, y: m.bodyY, hands: m.seen.hands };
  for (const k in LOOK) o[k] = m[k];
  if (part === 'hips' || (part === 'body' && (m.seen.knees < 0.5 || m.seen.feet < 0.5))) o.knee = null;
  return o;
}

function middle(list) { const v = list.filter((x) => x != null && isFinite(x)).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; }

function difference(a, others, { walks, legs, joint, hands }, lenient) {
  const ref = (k) => middle(others.map((o) => o[k]));
  const size = ref('size') || a.size;
  let sum = 0, n = 0;
  const add = (d, cap = CAP) => { if (isFinite(d)) { sum += Math.min(cap, d * d); n++; } };
  const gap = (k) => { const r = ref(k); return r == null || a[k] == null ? NaN : a[k] - r; };
  // Between walking lunges you also take small steps, and those are not reps.
  if (walks) lenient = false;
  // Lying down or in a push-up the camera often loses an arm behind the body, and
  // nobody gets ready for anything else in that position. In a press the hands say it all.
  const noArms = legs || (!hands && ref('torsoTilt') > 60);
  for (const k in LOOK) if (!noArms || !ARMS.includes(k)) add(gap(k) / LOOK[k], lenient && k === joint ? 1 : CAP);
  if (!walks) { add(gap('spot') / size / SPOT); add(Math.log(a.size / size) / SIZE); }
  if (a.swing) add(Math.log(a.swing / ref('swing')) / AMOUNT, lenient ? 1.5 : CAP);
  return n ? sum / n : 0;
}

/* Holding a bar, the plates hide your hands from the side. Reps with the hands in plain
 * view, among reps where they are hidden, were done without the bar. */
const HIDDEN = 0.65, PLAIN = 0.27, CLEARLY = 0.7;
const emptyHanded = (hands, others) => { const o = others.map((r) => r.hands).filter((h) => h < HIDDEN); return o.length > 1 && o.length >= others.length / 2 && hands > CLEARLY && hands > middle(o) + PLAIN; };

export class SetFinder {
  /* walks: moving about is part of the exercise. legs: what the arms do says nothing.
   * joint: the one doing the work. How far it bends is what a shallow rep gets wrong.
   * hands: they tell a rep apart even when you lie down (a bench press).
   * press: overhead, so lifting the weights to your shoulders ends far too low.
   * floor: the bar lies on the floor, so you bend down to it more than once before you lift.
   * trust: something else already proves it is a rep (your hands are on a bar). */
  constructor({ walks, legs, joint, hands, trust, press, floor }) { this.kind = { walks, legs, joint, hands }; this.trust = trust; this.press = press; this.floor = floor; this.groups = []; }

  /* The set: the biggest group, and the newest one if two are as big. */
  get main() { let best = null; for (const g of this.groups) if (!best || g.length >= best.length) best = g; return best; }
  get reps() { return this.main || []; }

  alike(rep, others, lenient) {
    const limit = lenient ? LIMIT : LIMIT_APART;
    return difference(rep.start, others.map((r) => r.start), this.kind, lenient) < limit
      && (!rep.turn || difference(rep.turn, others.map((r) => r.turn), this.kind, lenient) < limit);
  }

  /* Your usual time from one rep to the next. */
  pace(g) { return g.length < 3 ? Infinity : middle(g.slice(1).map((r, i) => r.t - g[i].t)); }

  fits(g, rep) {
    if (this.trust) return true;
    const apart = rep.t - g[g.length - 1].t > APART * this.pace(g);
    return this.alike(rep, g.slice(-RECENT), !apart);
  }

  /* Will this movement, still going on, be one more rep of the set? `now` is how you
   * look at this moment: putting the weights down, your hands go the other way. */
  expects(start, t, now) {
    if (!this.main) return true;
    if (this.floor && now?.hands != null && emptyHanded(now.hands, this.main)) return false;
    const way = middle(this.main.map((r) => r.turn.barHeightOverShoulder - r.start.barHeightOverShoulder));
    const went = now ? now.barHeightOverShoulder - start.barHeightOverShoulder : NaN;
    if (this.main.length > 1 && !this.kind.legs && Math.abs(way) > 0.3 && Math.abs(went) > 0.15 && went * way < 0) return false;
    return this.fits(this.main, { start, t });
  }

  /* Returns true if the movement is part of the set. */
  add(rep) {
    if (this.floor && emptyHanded(rep.hands, this.reps)) { this.groups.unshift([rep]); return false; }
    const order = [this.main, ...this.groups.filter((g) => g !== this.main).reverse()].filter(Boolean);
    let g = order.find((x) => this.fits(x, rep));
    if (!g) this.groups.push(g = []);
    g.push(rep);
    if (!this.trust) {
      if (this.press && g.length === 3) {
        const top = middle(g.map((r) => r.peak));
        if (g[0].peak < 0.65 * top) g.shift();
      }
      // Bent down to look at the bar, long before the set. Or picked it up from the floor, for
      // reps that stop above the floor: then you were much lower that first time.
      if (this.floor && g.length > 2 && g.some((r) => emptyHanded(r.hands, g))) { const real = g.filter((r) => !emptyHanded(r.hands, g)); g.splice(0, g.length, ...real); }
      if (this.floor && g.length === 3 && (g[1].t - g[0].t > APART * (g[2].t - g[1].t)
        || g[0].start.y - Math.max(g[1].start.y, g[2].start.y) > 0.35 * g[1].start.size)) g.shift();
      if (g.length >= 4) this.dropWarmUp(g);
      if (g !== this.main) this.resume(g);
      this.fillGaps();
    } else if (g.length === 3) {      // was the first one just stepping up to the bar?
      const usual = middle(g.map((r) => r.turn.swing));
      g.splice(0, 3, ...g.filter((r) => r.turn.swing >= HALF * usual));
    }
    return this.reps.includes(rep);
  }

  /* After a breather in the middle of a set, one odd movement is not trusted. Two in
   * a row that look like your reps are: you have carried on. */
  resume(g) {
    const set = this.main, last = g.slice(-2);
    if (last.length < 2 || set.length < 2 || last[0].t < set[set.length - 1].t) return;
    if (last[1].t - last[0].t > APART * this.pace(set)) return;
    if (!last.every((r) => this.alike(r, set.slice(-RECENT), true))) return;
    set.push(...last);
    g.splice(-2);
    this.groups = this.groups.filter((x) => x.length);
  }

  /* An arm the camera could not see well makes a real rep look different. But in
   * the middle of a set, on the same spot and about as big, it can only be a rep. */
  fillGaps() {
    const set = this.main, n = set.length;
    if (n < 3) return;
    const of = (f) => middle(set.map(f)), swing = of((r) => r.turn.swing), size = of((r) => r.start.size);
    const tilt = of((r) => r.start.torsoTilt), spot = of((r) => r.start.spot);
    const belongs = (r) => r.t > set[0].t && r.t < set[n - 1].t
      && Math.abs(Math.log(r.turn.swing / swing)) < 0.5 && Math.abs(r.start.torsoTilt - tilt) < 20
      && (this.kind.walks || !(Math.abs(r.start.spot - spot) > SPOT * size));
    for (const g of this.groups) {
      if (g === set) continue;
      const found = g.filter(belongs);
      if (!found.length) continue;
      set.push(...found);
      for (const r of found) g.splice(g.indexOf(r), 1);
    }
    if (set.length === n) return;
    set.sort((a, b) => a.t - b.t);
    this.groups = this.groups.filter((g) => g.length);
  }

  /* Now that the set is clear, look again at what came before it. */
  dropWarmUp(g) {
    // Less than half a movement right before the first full one: getting into place.
    const full = middle(g.map((r) => r.turn.swing));
    // …but a press that ended as high as the others was only seen from halfway up.
    const top = middle(g.map((r) => r.peak));
    while (g.length > 3 && g[0].turn.swing < full / 2 && !(this.press && g[0].peak > 0.85 * top)) g.shift();
    const pace = this.pace(g);
    for (let i = Math.min(3, g.length - 3); i >= 1; i--) {
      if (g[i].t - g[i - 1].t <= APART * pace) continue;
      const rest = g.slice(i, i + RECENT);
      const keep = this.floor ? [] : g.slice(0, i).filter((r) => this.alike(r, rest, false));
      if (keep.length < i) g.splice(0, i, ...keep);
      return;
    }
  }
}
