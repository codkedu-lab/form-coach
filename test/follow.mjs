/* follow.mjs — does it watch the right person, and look in the right place?
 * Uses a make-believe tracker: node test/follow.mjs */
import { Follow, boxOf, possible } from '../js/follow.js';

let pass = 0, fail = 0;
const check = (ok, text) => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); };

/* A standing figure: x = middle, y = hips, s = trunk length. bent: trunk level. */
function person(x, y, s, bent = false) {
  const l = Array.from({ length: 33 }, () => ({ x, y, z: 0, visibility: 0.9 }));
  const put = (i, dx, dy) => { l[i] = { x: x + dx * s, y: y + dy * s, z: 0, visibility: 0.9 }; };
  if (bent) { put(0, -1.3, 0); put(11, -1, 0); put(12, -1, 0.05); put(15, -1, 1); put(16, -1, 1); }
  else { put(0, 0, -1.6); put(11, -0.3, -1); put(12, 0.3, -1); put(15, -0.5, 0.1); put(16, 0.5, 0.1); }
  put(23, -0.2, 0); put(24, 0.2, 0); put(25, -0.2, 0.9); put(26, 0.2, 0.9); put(27, -0.2, 1.8); put(28, 0.2, 1.8);
  return l;
}

/* Like the real tracker: it holds on to one person until told to forget, and only
 * sees someone whose head is in the part it looks at. New: whoever is first in the list. */
function world() {
  const w = { people: [], held: null, moves: 0 };
  const inside = (l, r) => !r || (l[0].x > r.x0 && l[0].x < r.x1 && l[0].y > r.y0 && l[0].y < r.y1);
  w.follow = new Follow({
    look: (_, region, t, only) => {
      if (w.held != null && !(w.people[w.held] && inside(w.people[w.held], region))) w.held = null;
      if (w.held == null) { const i = w.people.findIndex((p) => p && inside(p, region) && inside(p, only)); w.held = i < 0 ? null : i; }
      return w.held == null ? null : w.people[w.held];
    },
    scout: () => w.people.filter(Boolean),
    forget: () => { w.moves++; w.held = null; },
  });
  w.t = 0;
  w.run = (sec, busy, each) => { let l; for (let i = 0; i < sec * 10; i++) { each?.(i / (sec * 10)); w.t += 100; l = w.follow.step(null, 0.6, w.t, busy); } return l; };
  return w;
}
const at = (l) => (l ? (l[23].x + l[24].x) / 2 : null);

{
  const w = world(), me = person(0.55, 0.55, 0.22), other = person(0.05, 0.5, 0.16);
  w.people = [other, me];
  check(Math.abs(at(w.run(4, false)) - 0.55) < 0.01, 'a bystander at the edge was seen first: it moves on to you');
  check(w.follow.who === 1, 'and says so once, so that the count starts afresh');
  w.people = [person(0.45, 0.5, 0.3), me];
  check(Math.abs(at(w.run(5, true)) - 0.55) < 0.01, 'somebody walks past in front during your set: it stays with you');
}
{
  const w = world(), me = person(0.5, 0.55, 0.22);
  w.people = [me]; w.run(5, false); const who = w.follow.who;
  w.people = [null]; w.run(1, false); w.people = [me];
  check(w.run(2, false) && w.follow.who === who, 'lost for a second and found again: still the same person');
}
{
  const w = world(); w.people = [null, person(0.5, 0.55, 0.22)];
  w.run(5, false);
  w.people = [person(0.95, 0.4, 0.09), null];
  check(w.run(5, true) == null, 'you leave during a set: the stranger at the back is not taken for you');
}
{
  // Long time bent over the bar, then standing up fast: the head must not leave the view for long.
  const w = world(); let lost = 0;
  w.people = [person(0.5, 0.6, 0.2, true)]; w.run(20, false);
  const down = person(0.5, 0.6, 0.2, true), up = person(0.5, 0.58, 0.2);
  for (let i = 1; i <= 20; i++) {      // up in 0.8 s, faster than in any of the films
    const k = Math.min(1, i / 8);
    w.people = [down.map((p, j) => ({ ...p, x: p.x + k * (up[j].x - p.x), y: p.y + k * (up[j].y - p.y) }))];
    if (!w.run(0.1, true)) lost++;
  }
  check(lost === 0, `standing up after a long time bent over: never lost (${lost / 10} s)`);
}
{
  const w = world(); w.people = [person(0.5, 0.6, 0.12)];
  w.run(8, false);
  const r = w.follow.region, area = r ? (r.x1 - r.x0) * (r.y1 - r.y0) : 1, moves = w.moves;
  check(area < 0.6, `small in the picture: it looks closer (at ${Math.round(area * 100)} % of the picture)`);
  const b = boxOf(w.people[0]);
  check(r && r.x0 < b.x0 && r.x1 > b.x1 && r.y0 < b.y0 && r.y1 > b.y1, 'with all of you in it');
  w.run(30, true, (k) => { w.people = [person(0.5 + 0.01 * Math.sin(k * 90), 0.6 - 0.05 * Math.abs(Math.sin(k * 30)), 0.12)]; });
  check(w.moves - moves <= 2, `and it does not keep moving the view during reps (${w.moves - moves} times in 30 s)`);
}
{
  // The tracker sits wrongly on you until told to look afresh.
  const me = person(0.5, 0.55, 0.22), wrong = person(0.5, 0.67, 0.2);
  let stuck = true, resets = 0;
  const f = new Follow({ look: () => (stuck ? wrong : me), scout: () => [me], forget: () => { stuck = false; resets++; } });
  let l; for (let t = 0; t < 4000; t += 100) l = f.step(null, 0.6, t, false);
  check(Math.abs(l[11].y - me[11].y) < 0.01, 'lines sitting wrong on the body are noticed and put right before the set');
  const g = new Follow({ look: () => me, scout: () => [wrong], forget: () => resets++ }); resets = 0;
  for (let t = 0; t < 30000; t += 100) g.step(null, 0.6, t, false);
  check(resets <= 5, `and if they never agree it stops trying (${resets} times)`);
}
{
  // Bands across the face: found close up only. And the lines sometimes jump onto something else.
  const me = person(0.5, 0.55, 0.15), upside = me.map((p) => ({ ...p, y: 0.6 - (p.y - 0.55) })), faint = me.map((p) => ({ ...p, visibility: 0.1 }));
  let held = true, odd = null, got = 0, nonsense = 0;
  const f = new Follow({ scout: () => [me], forget: () => { held = false; },
    look: (_, r) => { if (odd && held) return odd; if (!held && r && r.y1 - r.y0 < 0.85) held = true; return held ? me : null; } });
  for (let t = 0; t < 20000; t += 200) {
    if (t % 3000 === 0) held = false;
    odd = t % 5000 === 1000 ? upside : t % 5000 === 2600 ? faint : null;
    const l = f.step(null, 0.6, t, t > 4000);
    if (l === upside) nonsense++; else if (l) got++;
  }
  check(got >= 90, `lost behind the bands: found again at once, close up (seen in ${got} of 100 pictures)`);
  check(nonsense === 0, 'lines that turn upside down between two pictures are not believed');
}
{
  const me = person(0.5, 0.55, 0.2), bow = person(0.5, 0.6, 0.2, true), odd = bow.map((p, i) => (i === 0 ? { ...p, x: 0.62 } : p));
  check(possible(me, 0.6) && possible(bow, 0.6) && !possible(odd, 0.6), 'a head behind the hips is not a body');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
