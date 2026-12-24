/* grip.js — are you hanging from the bar, and how far below it are you?
 *
 * A bent elbow alone does not make a pull-up: reaching for the bar, jumping to
 * it, dropping off and walking away all bend the elbows too. What only happens
 * in a pull-up is that the hands stay where they are while the shoulders rise.
 * So this finds the bar (both hands above the shoulders and not moving), and
 * then measures shoulder height against it. Let go and nothing counts until you
 * take hold again.
 *
 * Lengths are in "torso units" (shoulder to hip).
 */

const SETTLE_MS = 350;     // hands still this long = holding on
const STEADY = 0.14;       // how still
const REACH = 0.35;        // hands at least this far above the shoulders
const AWAY = 0.3;          // hands this far from the bar have let go…
const AWAY_MS = 300;       // …if it lasts (one bad frame does not)

export class Grip {
  constructor() { this.reset(); }
  reset() { this.bar = null; this.recent = []; this.awayT = null; }

  get on() { return this.bar != null; }

  /* Returns the readings to count: [{ v, t }], where v is how far the shoulders
   * are below the bar. Empty when you are not on it. */
  push(m, t) {
    if (this.bar != null) {
      const off = (m.barY - this.bar) / this.size;
      if (Math.abs(off) <= AWAY) {
        this.awayT = null;
        return [{ v: (m.bodyY - this.bar) / this.size, t }];
      }
      this.awayT ??= t;
      if (t - this.awayT < AWAY_MS) return [];
      this.reset();
    }
    const up = m.barHeightOverShoulder != null && m.barHeightOverShoulder > REACH
      && m.handHeightL > 0.9 && m.handHeightR > 0.9;
    if (!up) { this.recent = []; return []; }
    this.recent.push({ t, y: m.barY, body: m.bodyY, size: m.torsoLen });
    // Always keep three readings: a slow phone may take longer than this to get them.
    while (this.recent.length > 3 && t - this.recent[0].t > SETTLE_MS * 1.5) this.recent.shift();
    if (t - this.recent[0].t < SETTLE_MS || this.recent.length < 3) return [];
    const mid = (k) => this.recent.map((r) => r[k]).sort((a, b) => a - b)[this.recent.length >> 1];
    const size = mid('size'), at = mid('y');
    // One jumpy reading is the camera, not you.
    if (this.recent.filter((r) => Math.abs(r.y - at) > STEADY / 2 * size).length > 1) return [];
    this.bar = at; this.size = size;
    // Include the last moments, so a pull that began straight away is not missed,
    // but only from when the hands were there: before that you were jumping up.
    const held = [];
    for (const r of [...this.recent].reverse()) { if (Math.abs(r.y - at) > STEADY / 2 * size) break; held.unshift(r); }
    this.recent = [];
    return held.map((r) => ({ v: (r.body - this.bar) / size, t: r.t }));
  }
}
