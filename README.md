# Form Coach

A personal trainer that runs on your phone. It watches you through the camera,
counts reps, scores your posture, corrects you out loud, suggests your weights
and plans your week. No account, no subscription, no API key. Video never
leaves the phone.

## What it does

- **My program** – builds your week from your goal, days, time and equipment. Big lifts stay, smaller ones rotate every four weeks.
- **Suggested weight** – for every exercise, with the reason. Good form comes first: flagged reps never earn more weight.
- **Camera coach** – 165 exercises. Tells you where to stand, starts by itself when you hold still, and speaks corrections.
- **Posture score** – five parts: back and trunk; knees, feet and joints; range of motion; control; left–right balance. Parts the camera cannot see from that angle are left blank.
- **Weight log** – for lifts the camera cannot judge.

## How sure is it?

- The science behind each rule, and how strong it is, is in **Settings → The science behind this app** (`js/science.js`).
- The angle limits are this app's own settings, not from a study.
- Checked on video of real people: squat, lunge, push-up, plank, curl, pull-up and overhead press patterns. The other patterns (deadlift, row, hip thrust, triceps, raises, Olympic lifts, side plank, carries, rotation) have only been checked with simulated bodies. The app says so on those exercises.
- A bend can only be measured when it happens **across** the picture. A bend toward or away from the camera is almost invisible, which is why the camera position matters.
- It cannot see your spine or feel your pain. It is not medical advice.

## Put it on your phone

See [INSTALL.md](INSTALL.md).

## For whoever edits the code

Plain HTML, CSS and JavaScript, no build step. Change `VERSION` in `sw.js` on every release so phones update.

| File | Job |
|---|---|
| `js/metrics.js` | body points → measurements |
| `js/patterns.js` | form rules for 16 movement patterns |
| `js/catalog.js` | 185 exercises → patterns |
| `js/analyzer.js` | rep counting and scoring |
| `js/planner.js` | weekly program and weight suggestions |
| `js/science.js` | sources |

```bash
node test/sim.mjs && node test/real.mjs && node test/planner.mjs
```

MIT licence. MediaPipe engine and models: Apache 2.0.
