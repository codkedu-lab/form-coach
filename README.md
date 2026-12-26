# Form Coach

A personal trainer that runs on your phone. It watches you through the camera,
counts reps, scores your posture, corrects you out loud, suggests your weights
and plans your week. No account, no subscription, no API key. Video never
leaves the phone.

## What it does

- **My program** – built from your main goal, a second goal, muscles to bring up, and your own target (for example deadlift 200 kg by June). Eight goals to choose from.
- **Gym class** – turns a screenshot of your gym app's workout into a list for today. Read on the phone.
- **Muscles** – shows and says which muscles to use on every movement, with one cue (`js/muscles.js`). It is guidance: a camera cannot see which muscle works.
- **Record** – films the set with skeleton, reps, score and the coach's words, and saves it to your phone.
- **Results** – strength, sets, weight moved, posture, mistakes and best results, filtered by date, movement, body part or type.
- **Suggested weight** – for every exercise, with the reason. Good form comes first: flagged reps never earn more weight.
- **Camera coach** – 165 exercises. Tells you where to stand, starts by itself when you hold still, and speaks corrections.
- **Posture score** – five parts: back and trunk; knees, feet and joints; range of motion; control; left–right balance. Parts the camera cannot see from that angle are left blank.
- **Weight log** – for lifts the camera cannot judge.

## Best camera angle

One best angle per movement. From any other angle the app asks you to turn, still counts, and gives no form score.

| Movement | Stand |
|---|---|
| Squats, lunges, deadlifts, hinges, hip thrusts | side-on |
| Bench press, push-ups, dips, rows, planks | side-on |
| Barbell overhead press, cleans and snatches | side-on |
| Curls, triceps, front raises | side-on |
| Dumbbell and machine shoulder press | facing the phone (from behind also works) |
| Pull-ups, lat pulldowns, side raises, side planks, carries | facing the phone (from behind also works) |
| Twists | facing the phone |

How it was chosen: 3D recordings of real workouts (MM-Fit) were filmed by a virtual camera every 15 degrees. Example, back squat: from the side the knee angle is off by about 3 degrees and the back angle by 1; from the front by 23 and 27. Squats, push-ups, dumbbell presses, lunges, rows, curls and side raises were measured this way; the others follow from which way the joint bends.

## How sure is it?

- The science behind each rule, and how strong it is, is in **Settings → The science behind this app** (`js/science.js`).
- The angle limits are this app's own settings, not from a study.
- Research used is from 2022 or later, except for the strongman goal, where the latest full review is from 2019.
- On recordings kept aside for testing, the rep count was within one of a human count in 93% of sets. Details: [test/README.md](test/README.md).
- Hip thrusts, Romanian deadlifts, side planks and twists were only checked on photos of real people, not video. The app says so on those.
- A bend can only be measured when it happens **across** the picture. A bend toward or away from the camera is almost invisible, which is why the camera position matters.
- It cannot see your spine or feel your pain. It is not medical advice.

## Put it on your phone

Address: https://codkedu-lab.github.io/form-coach/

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
| `js/recorder.js` | video recording |
| `js/album.js` | saves videos in a folder you choose, so they show as an album (Android) |
| `js/shot.js`, `js/wod.js`, `js/gym.js` | read a screenshot, understand the workout, show it |
| `js/stats.js`, `js/charts.js` | dashboard |
| `js/science.js` | sources |

```bash
node test/sim.mjs && node test/real.mjs && node test/planner.mjs && node test/wod.mjs && node test/muscles.mjs
```

MIT licence. MediaPipe engine and models: Apache 2.0. Text reader ([Tesseract.js](https://github.com/naptha/tesseract.js) and its English data): Apache 2.0 (`vendor/ocr/LICENSE`).

The typeface is [Inter](https://github.com/rsms/inter), under the SIL Open Font License (`fonts/LICENSE`).
