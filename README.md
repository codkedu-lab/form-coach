# Form Coach — an AI personal trainer that runs on your phone

Point your phone at yourself. It watches you train, counts your reps, tells you
out loud what to fix, and keeps a record so you can see yourself improving.

No account. No subscription. No API key. Nothing is uploaded.

---

## What it does

**Camera coaching** for nine movements — Squat, Push-up, Plank, Lunge,
Shoulder Press, Romanian Deadlift, Pull-up, Bicep Curl and Bent-over Row.
For each one it counts reps, draws a skeleton over you so you can see what it
sees, scores every rep out of 100, and speaks corrections while you move
("go deeper", "chest up", "hips are sagging", "stop swinging").

**A weight log** for bench press, deadlifts, machines and anything else — the
lifts a camera genuinely cannot judge, because you are lying down or the bar
hides your body. These still count toward your weekly targets.

**Progress tracking** against two weekly targets: working sets (are you getting
stronger?) and days trained (are you turning up?). Plus total weight lifted per
week, a form-score trend, your most common mistakes, and estimated one-rep-max
personal bests.

## How the "AI" part works

Body tracking is Google's **MediaPipe Pose Landmarker** — a real neural network
that finds 33 points on your body, about 30 times a second. Both the model and
the engine that runs it are served from this app's own folder, so it runs
**entirely on your device**.

Form judgement is not a chatbot. It measures the angles at your knees, hips,
elbows, shoulders and spine and compares them with what good form actually
looks like. That is how gym software does it, and it is why the feedback
arrives instantly and costs nothing.

**Your camera feed never leaves the phone.** No frame is recorded, saved or
sent anywhere. There is no server.

## Privacy and your data

Everything — every set, every score — is stored in your phone's own browser
storage. That means:

- Nobody else can see it, including me.
- Clearing your browser data deletes it. **Settings → Copy backup** gives you a
  text backup you can email to yourself.

## Not medical advice

A camera cannot see your spine, your joints or your pain. If something hurts,
stop. If you are new to barbell training, have a human coach watch your first
sessions. The Romanian Deadlift back-rounding check in particular is an
approximation from your head and shoulder position — treat it as a nudge, not a
verdict.

## Installing it on your phone

See the step-by-step guide in [INSTALL.md](INSTALL.md). Short version: turn
on GitHub Pages in the repository's Settings, open the address it gives you on
your phone, and use **Add to Home Screen**.

## Running it on your own computer

It is plain HTML, CSS and JavaScript with no build step.

```bash
python3 -m http.server 8777
```

Then open `http://127.0.0.1:8777`. The camera needs either `localhost` or an
`https://` address — browsers block it otherwise.

## Testing the form rules

`test/sim.mjs` feeds simulated good and bad reps through the analyser and
prints what it detected, so you can change a threshold and see the effect
without going to the gym.

```bash
node test/sim.mjs
```

## What is in here

| Path | What it is |
|---|---|
| `index.html` | All five screens |
| `js/geom.js` | Angle maths and smoothing |
| `js/exercises.js` | **What "good form" means** — the thresholds and spoken cues |
| `js/analyzer.js` | Rep counting and form scoring |
| `js/pose.js` | Camera and the pose model |
| `js/coach.js` | The speaking voice |
| `js/store.js` | Your saved workouts |
| `js/charts.js` | The progress charts |
| `js/app.js` | Screens, navigation, the live loop |
| `vendor/`, `models/` | Google's MediaPipe engine and model (Apache 2.0) |

To make a cue stricter or gentler, change one number in `js/exercises.js` —
for example `test: (r) => r.min.knee > 103` is the squat depth rule.

## Licence

MIT for this app. MediaPipe is Apache 2.0 — see `vendor/LICENSE-mediapipe.txt`.
