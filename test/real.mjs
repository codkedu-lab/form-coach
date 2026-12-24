/* test/real.mjs — replay body tracks from video of a REAL person.
 *   node test/real.mjs
 * Stick figures (sim.mjs) prove the logic; this proves it on a human body. Each
 * expectation comes from looking at the clip itself. The limits in patterns.js
 * were adjusted with these same clips, so a pass here is a good sign, not proof. */
import fs from 'node:fs';
import { Analyzer } from '../js/analyzer.js';
import { BY_NAME } from '../js/catalog.js';

function replay(file, name) {
  const raw = JSON.parse(fs.readFileSync(new URL(`./real/${file}.json`, import.meta.url)));
  const an = new Analyzer(BY_NAME[name.toLowerCase()]);
  const live = []; let st;
  raw.forEach((l, i) => {
    const pts = Array.from({ length: 33 }, (_, k) => ({ x: l[k * 3], y: l[k * 3 + 1], z: 0, visibility: l[k * 3 + 2] }));
    st = an.update(pts, 16 / 9, i * 1000 / 15);
    for (const f of st.activeFaults) live.push([f.id, i / 15]);
    if (st.newRep) st.newRep.at = i / 15;
  });
  an.finish();
  const during = (id, a, b) => live.filter(([x, t]) => x === id && t >= a && t <= b).length;
  return { an, st, during, reps: an.repLog };
}
let bad = 0;
const ok = (label, pass, note = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${label} ${note}`); };

let r = replay('squat', 'Back Squat');
ok('squat clip is seen as filmed from the front', r.st.view === 'front', r.st.view);
{ const shallow = r.reps.find((x) => Math.abs(x.t - 6400) < 600);
  ok('squat: the shallow rep (at 6 s) reads clearly shallower than the deep ones', shallow?.depth > 0.12 && r.reps.every((x) => x === shallow || x.depth < shallow.depth - 0.1), JSON.stringify(r.reps.map((x) => x.depth))); }
ok('squat from the front: reps counted, form not scored, asked to turn', r.reps.length === 7 && r.an.averageScore() === null && r.st.guidance?.want === 'side', String(r.reps.length));

r = replay('lunge', 'Dumbbell Split Squat');
ok('lunge: all 5 reps counted', r.reps.length === 5, String(r.reps.length));
ok('lunge: the forward-leaning rep (3) is flagged, reps 1-2 are clean', r.reps[2].faults.some((f) => f.id === 'torso') && r.reps[0].score === 100 && r.reps[1].score === 100);

r = replay('plank', 'Front Plank');
ok('plank: nothing flagged in the good part (1-4.5s)', r.during('sag', 1, 4.5) + r.during('pike', 1, 4.5) === 0);
ok('plank: sagging hips caught (6-8s)', r.during('sag', 6, 8) > 20);
ok('plank: hips too high caught (10-12s)', r.during('pike', 10, 12) > 20);

r = replay('bc', 'Dumbbell Bicep Curl');
ok('curl: early reps not called swinging, leaning back (14-20s) is', r.during('swing', 1, 6) === 0 && r.during('swing', 14, 20) > 20);
ok('curl: loose elbow caught (10-12s)', r.during('drift', 10, 12) > 5);
process.exit(bad ? 1 : 0);
