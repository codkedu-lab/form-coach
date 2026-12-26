/* test/muscles.mjs — does every movement say which muscles to use, and how?
 *   node test/muscles.mjs          (add --list to read them all)            */
import { CATALOG } from '../js/catalog.js';
import { musclesFor, WHERE, drawable, list } from '../js/muscles.js';
import { HAND_NAMES } from '../js/wod.js';
let bad = 0;
const ok = (label, wrong) => { if (wrong.length) bad++; console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${label} ${wrong.join('; ')}`); };
const all = [...CATALOG.filter((e) => e.name !== 'Other').map((e) => [e.name, e.muscles]), ...HAND_NAMES.map((n) => [n, musclesFor(n)])];
if (process.argv.includes('--list')) for (const [n, m] of all) console.log(`${n}: ${m && `${list(m.main)} | ${list(m.help)} | ${m.cue}`}`);
ok(`all ${all.length} movements have a main muscle and a cue`, all.filter(([, m]) => !m || !m.main.length || !m.cue).map(([n]) => n));
ok('one or two main muscles, never the same one twice', all.filter(([, m]) => m && (m.main.length > 2 || new Set([...m.main, ...m.help]).size !== m.main.length + m.help.length)).map(([n]) => n));
ok('cues are short enough to say between two reps', all.filter(([, m]) => m && m.cue.split(' ').length > 11).map(([n, m]) => `${n}: ${m.cue}`));
ok('every muscle is explained and can be drawn', Object.keys(WHERE).filter((k) => !drawable(k)));
const is = (name, main) => { const m = CATALOG.find((e) => e.name === name).muscles; return m.main.join() === main ? [] : [`${name}: ${m.main}`]; };
ok('spot checks', [...is('Pull-Up', 'Lats'), ...is('Back Squat', 'Quads,Glutes'), ...is('Trap Bar Deadlift', 'Quads,Glutes'), ...is('Romanian Deadlift', 'Hamstrings,Glutes'), ...is('Barbell Bench Press', 'Chest'),
  ...is('Cable Face Pull', 'Rear shoulders,Upper back'), ...is('Leg Extension', 'Quads'), ...is('Dumbbell Hang Squat Clean Thruster', 'Quads,Front shoulders'), ...is('Copenhagen Plank', 'Inner thighs,Side waist')]);
process.exit(bad ? 1 : 0);
