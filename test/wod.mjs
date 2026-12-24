/* test/wod.mjs — does it understand the ways gyms write a workout?
 *   node test/wod.mjs                                                        */
import { readWorkout, movementsIn } from '../js/wod.js';
import { CATALOG } from '../js/catalog.js';
import fs from 'node:fs';
let bad = 0;
const ok = (label, pass, note = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${label} ${pass ? '' : note}`); };
const same = (label, text, want) => { const got = readWorkout(text).map((b) => [b.title, ...b.items.map((i) => `${i.name} | ${i.note}`)].join('\n')).join('\n--\n'); ok(label, got.trim() === want.trim(), `\n${got}`); };

same('two classes on one screen, with menus and broken lines', `3 WiFi 13:42 5 E -
= @& Timeline Feed | [0 Q (+) oO
In Mon Tue Wed Thu Fri Sat sun M
Today
+f» Engine Class
@® LogResult i= Leaderboard
A. intro
B. 10 minute AMRAP of Sandbag Carries, Assault
Bike, and Double-Unders
C. 21-15-9 Dumbbell Thrusters and Burpee Box
Jump-Overs
D. 10 minute AMRAP of Prowler Pushes, SkiErgs,
and Wall Ball Shots
<&y Barbell Club
@® LogResult i= Leaderboard
A. Deadlift 5-5-5`, `Engine Class
Sandbag Carry | B · 10 min AMRAP
Assault Bike | B · 10 min AMRAP
Double-Unders | B · 10 min AMRAP
Dumbbell Thruster | C · 21-15-9
Burpee Box Jump-Over | C · 21-15-9
Prowler Push | D · 10 min AMRAP
SkiErg | D · 10 min AMRAP
Wall Ball Shots | D · 10 min AMRAP
--
Barbell Club
Deadlift | A · 5-5-5`);
same('strength, then rounds with one line each', `Strength
Back Squat 5x5 @ 75%
3 sets of 10 DB Bench Press
Metcon
5 rounds for time:
15 Wall Balls (20/14 lb)
12 Toes-to-Bar
400m Run
15/12 Cal Row`, `
Back Squat | 5 × 5
Dumbbell Flat Bench Press | 3 × 10
Wall Ball Shots | 5 rounds, for time · 15 reps
Toes-to-Bar | 5 rounds, for time · 12 reps
Run | 5 rounds, for time · 400 m
Rowing Machine | 5 rounds, for time · 15 cal`);
same('minute by minute, and short names', `A) Front Squat
5-5-3-3-1
B) EMOM 12
Min 1: 10 Pull-ups
Min 2: 12 Strict Press
C) 3x12 RDLs and Face Pulls`, `
Front Squat | A · 5-5-3-3-1
Pull-Up | B · 12 min EMOM · 10 reps
Shoulder Press | B · 12 min EMOM · 12 reps
Romanian Deadlift | C · 3 × 12
Cable Face Pull | C · 3 × 12`);
ok('one misread letter is forgiven', movementsIn('100 Dounle Unders')[0]?.name === 'Double-Unders');
ok('a lost dash is put back', readWorkout('C. 2115-9 Thrusters')[0].items[0].note === 'C · 21-15-9');
ok('nothing is dropped quietly', readWorkout('A. 10 Pull-ups\nB. Something new with bands')[0].unknown.join().includes('Something new'));
ok('ordinary words are not movements', !movementsIn('Post total rounds and rest as needed, see your coach').length);
const odd = CATALOG.filter((e) => e.name !== 'Other' && !/\+|Devil/.test(e.name) && movementsIn(e.name).map((m) => m.name).join() !== e.name);
ok('it knows every movement in the app by its own name', !odd.length, odd.map((e) => e.name).join('; '));
const v = [fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8').match(/formcoach-app-(\d+)/)[1], fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').match(/VERSION = (\d+)/)[1]];
ok('the version in Settings is the released one', v[0] === v[1], v.join(' / '));
const shell = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const missing = fs.readdirSync(new URL('../js/', import.meta.url)).filter((f) => !shell.includes(`'${f.replace('.js', '')}'`));
ok('every file is saved for use without internet', !missing.length, missing.join());
process.exit(bad ? 1 : 0);
