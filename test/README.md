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

Rep counts were compared with the truth. The form warnings were not compared with a coach's opinion.
