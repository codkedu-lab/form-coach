# How the app was checked

| Check | What it uses |
|---|---|
| `sim.mjs` | stick figures: the logic of every movement pattern |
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
