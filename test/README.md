# How the app was checked

| Check | What it uses |
|---|---|
| `sim.mjs` | stick figures: the logic of every movement pattern |
| `follow.mjs` | a make-believe tracker: does it watch the right person, and look in the right place |
| `real.mjs` | body tracks from video of a real person (see `real/README.md`) |
| `planner.mjs` | weight suggestions, targets, and 38,400 program settings |

Also run during development. The material is not stored here because it is not ours to share:

- **MM-Fit** (20 workout recordings, reps counted by people). Rules were adjusted on 10 of them.
  The other 10+ were kept aside. First run on those, 258 sets and 2,589 reps: 2,509 counted,
  239 sets (93%) within one rep, 198 (77%) exact. Largest misses: push-ups and rows filmed from
  the wrong side. One message bug found there was fixed afterwards.
- **54 gym clips** (Kinetics): deadlift, bench press, triceps pushdown, front raise, clean and jerk,
  snatch, carry. A sample was checked by eye.
- **Photo pairs** (free-exercise-db) of the start and end position: hip thrust, glute bridge,
  Romanian deadlift, good morning, side plank, twists. No real video was found for these.

**Getting ready and finishing (added later).** The first MM-Fit run only had about a second around
each set, so it could not show movements before and after being counted. With up to 12 s before and
8 s after, the old counter was within one rep in 111 of 254 kept-aside sets (67 exact); the current one
in 239 (192 exact). Weakest: rows, curls and push-ups, exact in about two of three. The later rules were
adjusted on the first 10 recordings, but the results on the others were looked at more than once.

**Pull-ups:** 17 Kinetics clips (walking in, jumping up, dropping off), real reps counted by eye: 15 right.
The 2 misses are a clip that starts in mid-air and one where the camera itself moves.

Rep counts were compared with the truth. The form warnings were not compared with a coach's opinion.

**Real gym sets with the phone on a tripod (version 12).** 11 sets, 94 reps, two to three minutes each
with the getting ready and walking off: squat, dumbbell bench press, bent-over row, lateral raise. Reps
counted by eye. Version 11 ended on the right number in 10 of 11, but during the sets it showed false reps
(lifting the bar out, picking up weights), lagged behind, and commented on form while the person was still
getting ready. Version 12 ends right in all 11. The rules were adjusted on these same 11, so expect
somewhat less on new ones. On MM-Fit the kept-aside recordings (looked at before) gave 205 of 258
sets exact and 238 within one rep (version 11: 191 and 239). The films are private and not stored here; `sim.mjs` has stick-figure copies
of what went wrong. Form scores were compared with the pictures by eye, not with a coach's opinion.

**Busy gym, plates and bands (version 13).** 9 more sets, 67 reps, by the same person: Romanian deadlift
from the floor, pull-ups with bands, single-arm shoulder press. Version 12 was right in 1 of 9. It followed
a bystander, lost the person behind the bands, and called deadlifts "squatting" because the plates hide the
knees and the tracker makes them up. Version 13 picks the person training and looks only at that part of the
picture (`js/follow.js`), counts deadlifts by the trunk, and judges knees and bar path only when the legs are
in view. It ends right in all 9, and still in the earlier 11. Again, the rules were adjusted on these films,
so expect somewhat less on new ones. They were played back at 10 pictures a second on a computer, not on a
phone. The 17 pull-up clips still give 15 right.


**The same films, made harder (version 14).** The 9 sets were played again with the picture dark, 35 % of the pictures missing, half the
pictures, the person smaller, and mirrored. Sets counted exactly, version 13 → 14: dark 7 → 9, missing pictures
6 → 9, half the pictures (5 a second) 6 → 7, and with version 14 small 9 and mirrored 9 of 9; all 20 films as they
are: 20. The rules were adjusted on these films, so expect somewhat less on new ones. What came out of it: when the tracker loses
you behind bands, a fresh look in a wide view finds you in 13-29 % of the pictures, close up in 56-71 %. Bent
over it is the other way round, so the search depends on your position. Just before it loses you it is often
wrong already, so the position it searches from is a moment older. And two checks on every reading: a head
sits past the shoulders, never at the hips (0 % of the good readings, 93 % of one long wrong one), and a trunk
does not turn faster than people do (at most 0.65 trunk lengths in 0.3 s and 1.0 in 0.6 s in all films), unless
a second, fresh look says the same.