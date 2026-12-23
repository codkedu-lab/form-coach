# Form Coach — an AI personal trainer that runs on your phone

Point your phone at yourself. It watches you train, counts your reps, tells you
out loud what to fix, and keeps a record so you can see yourself improving.

No account. No subscription. No API key. Nothing is uploaded.

---

## What it does

**Camera coaching for 165 exercises** — barbell, dumbbell, kettlebell, cable,
Olympic lifts, strongman, carries and planks. It counts reps, draws a skeleton
over you, scores every rep out of 100, and speaks corrections while you move
("go deeper", "chest up", "bar is drifting away from your legs", "stop
swinging").

**It tells you where to stand.** Every exercise says whether the phone should
be at your side, in front of you, or behind you — and why. Then it *checks*:
if you set up facing the phone for a deadlift, it says so and tells you to turn,
because a hinge cannot be judged from the front.

**Three levels of warning.** A technique slip gets a yellow banner and a spoken
cue. Something that could injure you — a rounding back, knees caving in,
leaning back under an overhead press — flashes the whole screen red, buzzes the
phone, and interrupts whatever the voice was saying.

**Written advice after every set**, not just a score: what went wrong, how many
times, and specifically what to change next set.

**A weight log** for the 20 lifts a camera genuinely cannot judge — leg press,
Turkish get-ups, machine work — plus anything else you want to record. These
still count toward your weekly targets, and still come with written technique
notes.

**Progress tracking** against two weekly targets: working sets (are you getting
stronger?) and days trained (are you turning up?). Plus total weight lifted per
week, a form-score trend, your most common mistakes, and estimated one-rep-max
personal bests.

## How the "AI" part works

Body tracking is Google's **MediaPipe Pose Landmarker** — a real neural network
that finds 33 points on your body, about 30 times a second. Both the model and
the engine that runs it are served from this app's own folder, so it runs
**entirely on your device**.

Form judgement is not a chatbot. Every frame, all 33 points are turned into
about 85 measurements — joint angles on both sides, trunk lean, hip hinge,
stance width, bar path, heel lift, left-right symmetry, and which way you are
facing — and those are compared with what good form actually looks like. That
is how gym software does it, and it is why the feedback arrives instantly and
costs nothing.

Two things are worth knowing about how it decides:

- **A joint angle can only be measured when the bend faces the camera.** A
  squat filmed head-on shows almost no knee bend, because the bend points at
  the lens. So depth is measured from hip height instead, which reads correctly
  from any angle — and checks that genuinely need a particular view (knees
  caving in needs a front view) are simply not run from the wrong one, rather
  than guessed at.
- **It calibrates to your body.** Limb proportions vary a lot, so anything
  measured as a distance is scaled to your own torso and to your own standing
  height, measured during the first second of each set.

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
sessions.

In particular, **the back-rounding warning is an estimate.** It is inferred
from your head and shoulder position, because no camera can see your spine. The
app marks it as approximate wherever it appears. Treat it as a nudge to film
yourself and check, not as a verdict.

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

`test/sim.mjs` builds stick figures with known joint angles, plays them as
movements from the side, the front and the back, and checks what the analyser
detected. 27 cases covering camera-angle detection, rep counting, every
severity level, and the "you are standing in the wrong place" warnings. Change
a threshold and see the effect without going to the gym.

```bash
node test/sim.mjs
```

## What is in here

| Path | What it is |
|---|---|
| `index.html` | All five screens |
| `js/geom.js` | Angle maths and smoothing |
| `js/metrics.js` | ~85 measurements per frame, from all 33 body points |
| `js/patterns.js` | **What "good form" means** — 16 movement patterns, their camera angles, thresholds and spoken cues |
| `js/catalog.js` | 185 exercises mapped onto those patterns |
| `js/analyzer.js` | Rep counting, calibration, camera-position checking, scoring |
| `js/pose.js` | Camera and the pose model |
| `js/coach.js` | The speaking voice |
| `js/store.js` | Your saved workouts |
| `js/charts.js` | The progress charts |
| `js/app.js` | Screens, navigation, the live loop |
| `vendor/`, `models/` | Google's MediaPipe engine and model (Apache 2.0) |

There are far more exercises than there are ways of moving, so the rules live
once per *pattern* and every exercise points at one. A Zercher squat, a goblet
squat and a box squat are all the squat pattern. Adding an exercise is one line
in `js/catalog.js`; changing how strict a cue is, is one number in
`js/patterns.js`.

Each check declares its severity — `danger`, `fault` or `tip` — and which
camera angles it is valid from.

## Licence

MIT for this app. MediaPipe is Apache 2.0 — see `vendor/LICENSE-mediapipe.txt`.
