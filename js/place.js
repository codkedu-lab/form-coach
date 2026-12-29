/* place.js — are you in position for this exercise, and staying there?
 *
 * Bending down for the dumbbells, lifting the bar out of the rack and walking off
 * bend the same joints as a rep. But in a real rep one part of you stays put: your
 * feet in a squat, your shoulders in a lateral raise or a bench press. While you
 * get ready, that part travels. And a bench press is only a bench press lying down.
 *
 * Set by replaying films of real training sets, getting ready and walking off included.
 */

const TRAVEL = 0.42;           // further than this (torso lengths) is not a rep
const SETTLE_MS = 1600;        // moving about in this time: say nothing about form

/* Which part must stay where it is? null = moving about belongs to the exercise. */
function anchorOf(e) {
  if (e.walks || e.fixedBar || /jump|jerk|burpee|sled|devil/i.test(e.name)) return null;
  switch (e.patternId) {
    case 'squat': return { part: 'feet', limit: TRAVEL };
    case 'hinge': case 'deadlift': return { part: 'feet', limit: 0.9 };    // plates hide the feet, so they are seen less well
    case 'raise': case 'curl': case 'triceps': case 'rotation': case 'vpull': return { part: 'body', limit: TRAVEL };
    case 'vpush': return /push press|to press/i.test(e.name) ? { part: 'feet', limit: TRAVEL } : { part: 'body', limit: TRAVEL };
    case 'hpull': return /inverted/i.test(e.name) ? null : { part: 'body', limit: 0.9 };    // heaving is a fault, but still a rep
    case 'hpush': return /press/i.test(e.name) ? { part: 'body', limit: TRAVEL } : null;
    default: return null;
  }
}

/* How your trunk must be, in degrees from upright, seen from the side. */
function postureOf(e) {
  if (/bench press|floor press|skull|lying/i.test(e.name)) return { min: /incline/i.test(e.name) ? 22 : 45, say: 'Lie down to start. I am not counting yet.' };
  if (/push-up/i.test(e.name)) return { min: 40, say: 'Get down into position. I am not counting yet.' };
  if (e.patternId === 'hpull' && !e.disable.has('upright')) return { min: 18, front: 5.5, say: 'Bend over to start. I am not counting yet.' };
  // Upright work: bent down means you are at the weights, not lifting them.
  if ((e.patternId === 'raise' && !/rear|reverse|face pull/i.test(e.name)) || (e.patternId === 'curl' && !/incline|preacher|concentration/i.test(e.name))
    || (e.patternId === 'vpush' && !/landmine/i.test(e.name))) return { max: 45, say: 'Get up straight to start. I am not counting yet.' };
  return null;
}

export class Place {
  constructor(entry) { this.anchor = anchorOf(entry); this.posture = postureOf(entry); }

  /* In the position this exercise is done in? From the front a lean looks much
   * smaller than it is. Lying down it cannot be measured at all, but someone standing
   * tall can still be told from someone lying down. */
  posed(m) {
    if (!this.posture || m.torsoTilt == null) return true;
    if (this.posture.max) return m.torsoTilt <= this.posture.max;
    if (m.view === 'side') return m.torsoTilt >= this.posture.min;
    if (!this.posture.front) return !m.standing;
    return !(m.torsoTilt < this.posture.front) || m.feetY - m.hipY > 1.65 * m.torsoLen;   // bent towards the phone the trunk looks short
  }

  /* How far the fixed part went in these frames, in torso lengths. */
  travel(frames) {
    if (!this.anchor || frames.length < 2) return 0;
    const feet = this.anchor.part === 'feet', xs = [], ys = [];
    let size = 0;
    for (const { m } of frames) {
      if (feet && m.seen.feet < 0.5) continue;
      const x = feet ? m.feetX : m.bodyX, y = feet ? m.feetY : m.bodyY;
      if (x == null || y == null) continue;
      xs.push(x); ys.push(y); size = Math.max(size, m.torsoLen);
    }
    if (xs.length < 2) return 0;
    // One badly seen frame at either end must not decide.
    const span = (v) => { v.sort((a, b) => a - b); const c = v.length > 9 ? 1 : 0; return v[v.length - 1 - c] - v[c]; };
    return Math.hypot(span(xs), span(ys)) / size;
  }

  /* Could these frames be a rep of this exercise? */
  allows(frames) {
    if (!frames.length) return true;
    if (this.posture && frames.filter((f) => this.posed(f.m)).length < frames.length * 0.7) return false;
    return !this.anchor || this.travel(frames) <= this.anchor.limit;
  }

  /* Settled now: in position and not on your way somewhere. */
  settled(frames, t) {
    const last = frames[frames.length - 1];
    if (!last || !this.posed(last.m)) return false;
    return !this.anchor || this.travel(frames.filter((f) => t - f.t <= SETTLE_MS)) <= this.anchor.limit;
  }
}
