/* patterns.js — what good form means, by movement pattern.
 *
 * There are far more exercises than there are ways of moving. A Zercher squat,
 * a goblet squat and a box squat are all the squat pattern: the rules that
 * matter are the same. So rules live here, by pattern, and catalog.js maps
 * every exercise name onto one. Adding an exercise is then one line, not a
 * new set of maths.
 *
 * Each check has a severity:
 *   danger — stop and fix. Red alert, and the voice cuts in.
 *   fault  — the rep was poor. Yellow banner and a spoken cue.
 *   tip    — worth improving. Shown in the set summary, not shouted at you.
 */

export const SEVERITY = { DANGER: 'danger', FAULT: 'fault', TIP: 'tip' };

export const CAM = {
  side: {
    best: 'side',
    where: 'Stand side-on. Phone level with your hip, 2.5–3 m away, whole body in shot.',
    why: 'From the side I can see depth, how far your chest drops and whether your back stays flat. From the front I cannot.',
  },
  front: {
    best: 'front',
    where: 'Face the phone. 2.5–3 m away, with room above your head.',
    why: 'From the front I can see both sides at once — whether your knees cave in, and whether one arm is doing more work.',
  },
  back: {
    best: 'back',
    where: 'Face away from the phone. 2.5–3 m away, whole body in shot.',
    why: 'From behind I can see your shoulders and hips staying level, and your knees tracking.',
  },
};

/* One best angle per movement. `same` lists any other angle that reads just as
 * well (front and back, for raises and pull-ups). Everything else is a wrong
 * angle: reps are still counted, but form is not judged. The choice was measured
 * by filming 3D recordings of real workouts from every side (see README.md). */
function cam(best, same, where, why, alt) {
  return { best, same: same || [], where, why, alt: alt || {} };
}

/* Is one side finishing the movement further than the other? Compares each
 * side's own best point in the rep, and only when both sides actually moved,
 * so alternating or single-arm work is not called uneven. */
function uneven(r, name, end, limit, moved) {
  const L = `${name}L`, R = `${name}R`;
  if ([r.min[L], r.min[R], r.max[L], r.max[R]].some((x) => x == null)) return false;
  if (r.max[L] - r.min[L] < moved || r.max[R] - r.min[R] < moved) return false;
  // The middle of all the pictures near that end of the movement: one bad picture must not decide.
  const both = r.frames.filter((m) => m[L] != null && m[R] != null).map((m) => ({ at: (m[L] + m[R]) / 2, gap: m[L] - m[R] }));
  const at = both.map((b) => b.at).sort((a, b) => a - b), lo = at[Math.floor(at.length * 0.1)], hi = at[Math.floor(at.length * 0.9)];
  const near = both.filter((b) => (end === 'min' ? b.at <= lo + 0.3 * (hi - lo) : b.at >= hi - 0.3 * (hi - lo))).map((b) => b.gap).sort((a, b) => a - b);
  return near.length > 0 && Math.abs(near[near.length >> 1]) > limit;
}

/* Behind the plates the tracker makes up your legs, often folded as if you sat on your heels.
 * Nobody lifts a bar off the floor like that, so then the legs are not judged. */
const legsClear = (m) => m.seen.knees >= 0.8 && m.seen.feet >= 0.8 && m.knee >= 70;

export const PATTERNS = {

  /* ---------------- SQUAT ---------------- */
  squat: {
    id: 'squat', name: 'Squat', group: 'Legs', type: 'rep',
    camera: cam('side', [],
      'Stand side-on. Phone at hip height, 2.5–3 m away, head to feet in shot.',
      'From the side I can measure your depth, your knees and how far your chest folds forward. From the front I would only be guessing.'),
    brief: [
      'Brace as if you are about to be punched in the stomach, then break at the hips and knees together.',
      'Push your knees out over your toes the whole way down.',
      'Go until your hip crease is at least level with the top of your knee.',
      'Drive the floor away and squeeze your glutes at the top.',
    ],
    rep: { metric: 'hipKneeGap', relative: true, minSwing: 0.16, share: 0.33, bend: 135, count: 'up', downLabel: 'Bottom', upLabel: 'Standing' },
    depth: { metric: 'hipKneeGap', good: 0.1, label: 'Depth (hip vs knee)', lowerIsBetter: true },
    checks: [
      { id: 'depth', when: 'rep', severity: 'fault', penalty: 22,
        cue: 'Go deeper — hips to parallel',
        fix: 'You stopped above parallel. Slow the way down, sit between your heels rather than straight down, and if your ankles are tight try a slightly wider stance with your toes turned out a little.',
        // Seen from the front the knees come toward the camera and look lower than
        // they are, so the same squat reads shallower. Allow for that.
        test: (r) => r.min.hipKneeGap != null && r.min.hipKneeGap > r.ref * (r.view === 'side' ? 0.26 : 0.34) },
      { id: 'lockout', when: 'rep', severity: 'tip', penalty: 8,
        cue: 'Stand all the way up',
        fix: 'You are not finishing the rep standing tall. Squeeze your glutes at the top of every rep — that is where the hip gets strong.',
        views: ['side'],
        test: (r) => r.max.knee != null && r.max.knee < 158 },
      { id: 'torso', when: 'frame', severity: 'fault', penalty: 18,
        cue: 'Chest up — you are folding forward',
        fix: 'Your torso is dropping toward the floor, which moves the work off your legs and onto your lower back. Keep your chest proud and push your knees forward over your toes as you descend.',
        views: ['side'],
        active: (m) => m.hipKneeGap != null && m.repRef && m.hipKneeGap < m.repRef * 0.55,
        test: (m) => m.torsoTilt != null && m.torsoTilt > 58 },
      { id: 'valgus', when: 'frame', severity: 'danger', penalty: 24,
        cue: 'Knees caving in — push them out',
        fix: 'Your knees are collapsing inward. In jumping and landing sports this pattern predicts knee injury; under a slow barbell the evidence is thinner, but it is still wasted force. Screw your feet into the floor and think about spreading it apart. Drop the weight until you can hold the knees out.',
        views: ['front', 'back'],
        active: (m) => m.kneeGapRatio != null && m.hipKneeGap != null && m.repRef && m.hipKneeGap < m.repRef * 0.9,
        test: (m) => m.kneeGapRatio < 0.72 },
      { id: 'heels', when: 'frame', severity: 'fault', penalty: 14,
        cue: 'Keep your heels down',
        fix: 'Your heels are lifting, so the weight is tipping onto your toes. Usually tight ankles. Try shoes with a raised heel, or sit back a little more.',
        views: ['side'],
        active: (m) => m.hipKneeGap != null && m.repRef && m.hipKneeGap < m.repRef * 0.55,
        test: (m) => m.heelRise > 0.15 },
      { id: 'asym', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Your hips are tipping to one side',
        fix: 'One hip is dropping lower than the other, so one leg is probably taking more of the load. Add some single-leg work to even it out.',
        views: ['front', 'back'],
        active: (m) => m.hipTilt != null && m.repRef && m.hipKneeGap < m.repRef * 0.6,
        test: (m) => m.hipTilt > 12 },
    ],
  },

  /* ---------------- HINGE ---------------- */
  hinge: {
    id: 'hinge', name: 'Hip hinge', group: 'Hinge', type: 'rep',
    camera: cam('side', [],
      'Stand side-on. Phone at hip height, 2.5–3 m away. This one really must be from the side.',
      'A hinge is judged almost entirely by your back angle and the bar path, and neither is visible from the front.'),
    brief: [
      'Push your hips back, do not bend your knees — your shins stay nearly vertical.',
      'Keep the bar touching your legs the whole way. Any gap is load on your lower back.',
      'Chest proud, long neck. The back stays flat, never rounds.',
      'Stop when you feel the hamstrings stretch, then drive the hips forward.',
    ],
    rep: { metric: 'lean', minSwing: 24, count: 'up', downLabel: 'Stretch', upLabel: 'Standing' },
    depth: { metric: 'lean', good: 105, label: 'Hinge depth' },
    checks: [
      { id: 'rounding', when: 'frame', severity: 'danger', penalty: 26,
        cue: 'Back is rounding — chest up',
        fix: 'Your upper back looks rounded under load. Lab studies link repeated bending under load to disc damage; studies of real people are mixed. The careful choice is to keep it flat. Lighten the bar, set your shoulder blades back before you start, and keep your eyes on a spot on the floor three metres ahead.',
        approximate: true,
        active: (m) => m.neck != null && m.lean != null && m.lean < 140,
        test: (m) => m.neck < 128 },
      // Knees and bar path are judged at the bottom of the rep, and only with the legs in plain
      // view: behind the plates the tracker makes them up.
      { id: 'squatting', when: 'rep', severity: 'fault', penalty: 22,
        cue: 'You are squatting it — push your hips back',
        fix: 'Your knees are bending too much, so this has turned into a squat and your hamstrings are not doing the work. Keep the shins vertical and send your hips backwards toward the wall behind you.',
        test: (r) => legsClear(r.low) && r.low.knee < 138 },
      { id: 'bardrift', when: 'rep', severity: 'danger', penalty: 20,
        cue: 'Bar is drifting away — keep it on your legs',
        fix: 'The bar has come away from your body. The further the bar is from you, the longer the lever pulling on your lower back. Think about dragging the bar down your thighs.',
        test: (r) => legsClear(r.low) && r.low.barOverMidfoot > 0.95 },
      { id: 'depth', when: 'rep', severity: 'fault', penalty: 16,
        cue: 'Hinge further',
        fix: 'You are cutting the range short. Push the hips back until you feel a real stretch in the hamstrings — that stretch is the point of the lift.',
        test: (r) => r.min.lean != null && r.min.lean > 132 },
      { id: 'lockout', when: 'rep', severity: 'tip', penalty: 10,
        cue: 'Stand tall and squeeze at the top',
        fix: 'Finish each rep standing fully upright with the glutes squeezed. Do not lean back past straight.',
        test: (r) => r.max.lean != null && r.max.lean < 158 },
    ],
  },

  /* ---------------- HIP THRUST / BRIDGE ---------------- */
  hipthrust: {
    id: 'hipthrust', name: 'Hip thrust', group: 'Glutes', type: 'rep',
    camera: cam('side', [],
      'Phone laid on its side, on the floor or a low box, side-on to you, 2–2.5 m away. Shoulders to feet in the picture.',
      'The whole lift is a hip angle, which only reads from the side.'),
    brief: [
      'Shins vertical at the top — if they angle forward, move your feet out.',
      'Tuck your chin and keep your ribs down; do not arch your lower back to get higher.',
      'Drive through your heels and squeeze the glutes hard at the top for a second.',
      'Lower under control; do not just drop.',
    ],
    rep: { metric: 'hipOpen', minSwing: 22, count: 'up', downLabel: 'Bottom', upLabel: 'Locked out' },
    depth: { metric: 'hipOpen', good: 172, label: 'Lockout', higherIsBetter: true },
    checks: [
      { id: 'lockout', when: 'rep', severity: 'fault', penalty: 22,
        cue: 'Get to full lockout — squeeze',
        fix: 'You are not reaching full hip extension, which is the only part of this lift that matters. Pause and squeeze at the top of every rep.',
        test: (r) => r.max.hipOpen != null && r.max.hipOpen < 160 },
      { id: 'shins', when: 'frame', severity: 'tip', penalty: 10,
        cue: 'Move your feet — shins should be vertical at the top',
        fix: 'At lockout your shins should point straight up. If your knees are past your ankles, walk your feet further away; if behind, bring them in.',
        active: (m) => m.hipOpen != null && m.hipOpen > 160,
        test: (m) => m.shinTilt != null && m.shinTilt > 22 },
      { id: 'depth', when: 'rep', severity: 'tip', penalty: 10,
        cue: 'Lower further between reps',
        fix: 'You are cutting the bottom short. Let the hips come most of the way down so the glutes work through a full range.',
        test: (r) => r.min.hipOpen != null && r.min.hipOpen > 145 },
    ],
  },

  /* ---------------- LUNGE / SPLIT SQUAT / STEP-UP ---------------- */
  lunge: {
    id: 'lunge', name: 'Lunge / split squat', group: 'Legs', type: 'rep',
    camera: cam('side', [],
      'Stand side-on, 2.5–3 m away, so the phone sees your stepping leg from the side.',
      'A lunge is measured by how far the front knee bends, and that bend points straight at a front-on camera, so it cannot be read. This one really does need a side view.'),
    brief: [
      'Most of your weight on the front foot; the back leg is a kickstand.',
      'Drop straight down until the back knee is just above the floor.',
      'Stay tall — do not lean over the front leg.',
      'Push through the whole front foot, not the toes.',
    ],
    rep: { metric: 'kneeFront', minSwing: 35, count: 'up', downLabel: 'Bottom', upLabel: 'Standing' },
    depth: { metric: 'kneeFront', good: 95, label: 'Front knee bend' },
    checks: [
      { id: 'depth', when: 'rep', severity: 'fault', penalty: 20,
        cue: 'Deeper — back knee toward the floor',
        fix: 'Short range. Drop until the back knee is a few centimetres off the floor; that is where the front glute actually works.',
        test: (r) => r.min.kneeFront != null && r.min.kneeFront > 103 },
      { id: 'torso', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Stay tall — stop leaning forward',
        fix: 'You are tipping over the front leg, which shifts the work to your lower back. Keep your chest stacked over your hips.',
        views: ['side'],
        active: (m) => m.kneeFront != null && m.kneeFront < 135,
        test: (m) => m.torsoTilt != null && m.torsoTilt > 28 },
      { id: 'overToe', when: 'frame', severity: 'tip', penalty: 6,
        cue: 'Front knee is well past your toes',
        fix: 'Some knee travel past the toes is normal and fine. This much loads the knee more and the hip less, so if your knee aches, take a longer step.',
        views: ['side'],
        active: (m) => m.kneePastToe != null && m.kneeFront != null && m.kneeFront < 115,
        test: (m) => m.kneePastToe > 0.25 },
    ],
  },

  /* ---------------- HORIZONTAL PUSH ---------------- */
  hpush: {
    id: 'hpush', name: 'Horizontal push', group: 'Chest', type: 'rep',
    camera: cam('side', [],
      'Phone laid on its side, level with your body, 2–2.5 m away. Head, hands and hips must stay in the picture.',
      'Lying down, only a side view shows your depth and whether your hips sag. Face-on I would just see the bar.'),
    brief: [
      'Elbows at roughly 45 degrees to your body, not flared straight out.',
      'Lower under control until your chest is at the bottom of the range.',
      'Keep a straight line from your head to your heels — no sagging, no piking.',
      'Press all the way to locked-out arms.',
    ],
    rep: { metric: 'elbow', minSwing: 35, count: 'up', downLabel: 'Chest down', upLabel: 'Locked' },
    depth: { metric: 'elbow', good: 90, label: 'Depth' },
    checks: [
      { id: 'depth', when: 'rep', severity: 'fault', penalty: 22,
        cue: 'Lower further',
        fix: 'Half reps. Bring the chest right down to the bottom of your range — a fuller range trains more of the muscle.',
        test: (r) => r.min.elbow != null && r.min.elbow > 97 },
      { id: 'lockout', when: 'rep', severity: 'tip', penalty: 10,
        cue: 'Push to straight arms',
        fix: 'Finish each rep with the arms locked out. Stopping short keeps tension on but costs you the triceps.',
        test: (r) => r.max.elbow != null && r.max.elbow < 150 },
      { id: 'sag', when: 'frame', severity: 'fault', penalty: 20,
        cue: 'Hips sagging — squeeze your glutes',
        fix: 'Your hips are dropping, which arches your lower back. Squeeze the glutes and brace the stomach so you move as one plank.',
        views: ['side'],
        test: (m) => m.sag != null && m.sag > 14 },
      { id: 'pike', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Hips too high — bring them in line',
        fix: 'Your hips are riding up, which shortens the rep. Drop them so your body is one straight line.',
        views: ['side'],
        test: (m) => m.sag != null && m.sag < -25 },
    ],
  },

  /* ---------------- VERTICAL PUSH ---------------- */
  vpush: {
    id: 'vpush', name: 'Overhead press', group: 'Shoulders', type: 'rep',
    camera: cam('side', [],
      'Stand side-on, 2.5–3 m away, with clear space above your head in shot.',
      'From the side I can see whether you lean back and whether the bar travels straight.',
      { front: { where: 'Face the phone. 2.5–3 m away, with clear space above your head in shot.',
        why: 'With dumbbells your elbows point out to the sides, so I can only measure your arms when you face me.' } }),
    brief: [
      'Squeeze your glutes and brace hard — that is what stops you leaning back.',
      'Bar travels in a straight vertical line; move your head out of the way, not the bar around it.',
      'Finish with the bar over the middle of your foot, biceps by your ears.',
      'Wrists stacked over the elbows, not bent back.',
    ],
    rep: { metric: 'handUp', minSwing: 0.3, count: 'up', downLabel: 'Racked', upLabel: 'Locked out' },
    depth: { metric: 'pressElbow', good: 90, label: 'Bottom position' },
    checks: [
      { id: 'leanback', when: 'frame', severity: 'danger', penalty: 22,
        cue: 'Stop leaning back — brace',
        fix: 'You are arching backwards to get the weight up, which puts the load straight into your lower back. Squeeze the glutes, pull your ribs down, and drop the weight if you cannot press without arching.',
        views: ['side'],
        test: (m) => m.torsoTilt != null && m.torsoTilt > 17 },
      { id: 'lockout', when: 'rep', severity: 'fault', penalty: 18,
        cue: 'Press all the way to locked out',
        fix: 'You are stopping short overhead. Push until the elbows are straight and your head comes through, or the shoulder never gets the top of the range.',
        test: (r) => r.max.pressElbow != null && r.max.pressElbow < 142 },
      { id: 'depth', when: 'rep', severity: 'fault', penalty: 16,
        cue: 'Bring it down to chin level',
        fix: 'Short reps. Lower until the bar or dumbbells are at about chin height before pressing again.',
        test: (r) => r.min.pressElbow != null && r.min.pressElbow > 102 },
      { id: 'wrists', when: 'frame', severity: 'tip', penalty: 12,
        cue: 'Stack your wrists over your elbows',
        fix: 'Your wrists are bent back behind the elbows, which leaks force and aches over time. Keep the forearm straight under the weight.',
        active: (m) => m.wristOverElbow != null && m.pressElbow != null && m.pressElbow > 140,
        test: (m) => m.wristOverElbow > 0.30 },
      { id: 'barpath', when: 'frame', severity: 'tip', penalty: 10,
        cue: 'Press in a straight line',
        fix: 'The bar is travelling forward and back instead of straight up. Pull your head back out of the way at the start, then let it come through at the top.',
        views: ['side'],
        active: (m) => m.barDrift != null,
        test: (m) => m.barDrift > 0.42 },
      { id: 'asym', when: 'rep', severity: 'fault', penalty: 14,
        cue: 'One arm is lagging behind',
        fix: 'One arm locks out before the other. Press single-arm for a few weeks to even it up.',
        views: ['front', 'back'],
        test: (r) => !r.max.oneArm && uneven(r, 'elbow', 'max', 25, 35) },
    ],
  },

  /* ---------------- HORIZONTAL PULL ---------------- */
  hpull: {
    id: 'hpull', name: 'Row', group: 'Back', type: 'rep',
    camera: cam('side', [],
      'Stand side-on. Phone laid on its side at hip height, 2.5–3 m away. Head to feet in the picture when you bend over.',
      'The thing that goes wrong in a row is the torso rising to help, and that only shows from the side.'),
    brief: [
      'Set your torso angle before the first rep, then do not let it change.',
      'Pull with the elbows, not the hands — think of driving them back past your ribs.',
      'Squeeze the shoulder blades together at the top of each rep.',
      'Lower all the way until the arms are long; do not cut the stretch.',
    ],
    rep: { metric: 'elbow', minSwing: 35, count: 'down', downLabel: 'Pulled in', upLabel: 'Arms long' },
    depth: { metric: 'elbow', good: 80, label: 'Pull depth' },
    checks: [
      { id: 'heave', when: 'rep', severity: 'fault', penalty: 20,
        cue: 'Keep your chest down — stop heaving',
        fix: 'Your torso is swinging up to help the weight, which turns a back exercise into a lower-back exercise. Lighten it and hold the hinge still.',
        views: ['side'],
        // Pulling lifts your shoulders a little: 10–15° on good reps filmed in a gym.
        // Only during the pull: before the first one you are still bending down into place.
        test: (r) => { const v = r.work.map((m) => m.torsoTilt).filter((x) => x != null); return v.length > 2 && Math.max(...v) - Math.min(...v) > 22; } },
      { id: 'upright', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Hinge over more',
        fix: 'You are standing too upright, so the weight is barely challenging your back. Push the hips back until your chest is closer to parallel with the floor.',
        views: ['side'],
        active: (m) => m.hinge != null,
        test: (m) => m.hinge > 150 },
      { id: 'rom', when: 'rep', severity: 'fault', penalty: 18,
        cue: 'Pull it all the way to your body',
        fix: 'Short pulls. Bring the weight right to your ribs and squeeze before you lower it.',
        views: ['side'],
        test: (r) => r.min.elbow != null && r.min.elbow > 100 },
      { id: 'stretch', when: 'rep', severity: 'tip', penalty: 10,
        cue: 'Let the arms straighten at the bottom',
        fix: 'You are not letting the weight down fully. A fuller range trains more of the muscle.',
        views: ['side'],
        test: (r) => r.max.elbow != null && r.max.elbow < 155 },
    ],
  },

  /* ---------------- VERTICAL PULL ---------------- */
  vpull: {
    id: 'vpull', name: 'Pull-up / pulldown', group: 'Back', type: 'rep',
    camera: cam('front', ['back'],
      'Face the phone, or turn your back to it, 3 m away, with the bar and your whole body in shot.',
      'I can see how high you get, how far you hang, and whether both arms bend the same. I cannot see your back muscles working, your shoulder blades, or swinging forwards and back.'),
    brief: [
      'Start from a full dead hang with straight arms.',
      'Pull your elbows down to your ribs; think of driving them into your back pockets.',
      'Chin clearly over the bar, chest toward the bar.',
      'Lower under control — no dropping, no kipping unless you mean to.',
    ],
    rep: { metric: 'elbow', minSwing: 45, count: 'down', downLabel: 'Chin up', upLabel: 'Dead hang' },
    depth: { metric: 'elbow', good: 70, label: 'Pull height' },
    checks: [
      { id: 'top', when: 'rep', severity: 'fault', penalty: 22,
        cue: 'Pull higher — chin over the bar',
        fix: 'You are not finishing the pull. If you cannot reach the top, use a band or do slow lowering reps until you can.',
        test: (r) => r.min.elbow != null && r.min.elbow > 92 },
      { id: 'bottom', when: 'rep', severity: 'fault', penalty: 16,
        cue: 'Full hang at the bottom',
        fix: 'You are stopping short at the bottom. A full dead hang each rep builds the stretch and keeps the shoulder healthy.',
        test: (r) => r.max.elbow != null && r.max.elbow < 148 },
      { id: 'kipping', when: 'frame', severity: 'fault', penalty: 18,
        cue: 'You are swinging — control it',
        fix: 'Your hips are swinging from side to side. Squeeze your glutes and point your toes slightly forward to lock your body still.',
        active: (m) => m.hipSwing != null,
        test: (m) => m.hipSwing > 0.45 },
      { id: 'asym', when: 'rep', severity: 'fault', penalty: 16,
        cue: 'Pull evenly with both arms',
        fix: 'You are drifting toward one side as you pull. Pause halfway up and even yourself out before finishing.',
        views: ['front', 'back'],
        test: (r) => uneven(r, 'elbow', 'min', 25, 35) },
    ],
  },

  /* ---------------- OLYMPIC / EXPLOSIVE ---------------- */
  olympic: {
    id: 'olympic', name: 'Olympic lift', group: 'Power', type: 'rep',
    limited: true,
    camera: cam('side', [],
      'Stand side-on, 3 m away, whole body and the full bar path in shot.',
      'Your back angle and hip drive only show from the side.'),
    brief: [
      'The bar stays close to your body the entire pull — it should brush your thighs.',
      'Finish the pull with a full, violent hip extension before the arms do anything.',
      'Get under it fast; do not try to curl it up.',
      'Reset your back angle before every single rep.',
    ],
    rep: { metric: 'handHeight', minSwing: 0.6, count: 'up', downLabel: 'Pull', upLabel: 'Extended' },
    depth: null,
    note: 'These lifts are fast and the plates often hide your hands, so I only count reps and check your back and hips. I cannot judge the bar path.',
    checks: [
      { id: 'rounding', when: 'frame', severity: 'danger', penalty: 26,
        cue: 'Flat back — set your position',
        fix: 'Your back is rounding at the start of the pull. Reset before every rep: chest up, shoulder blades set, air in the stomach.',
        approximate: true,
        active: (m) => m.neck != null && m.hip != null && m.hip < 140,
        test: (m) => m.neck < 125 },
      { id: 'extension', when: 'rep', severity: 'fault', penalty: 18,
        cue: 'Finish the pull — full hip extension',
        fix: 'You are cutting the second pull short and trying to muscle the bar up with your arms. Stand all the way tall before you pull under.',
        views: ['side'],
        test: (r) => r.max.hip != null && r.max.hip < 160 },
    ],
  },

  /* ---------------- CURL ---------------- */
  curl: {
    id: 'curl', name: 'Curl', group: 'Arms', type: 'rep',
    camera: cam('side', [],
      'Stand side-on, 2.5 m away, head to knees in shot. I count and judge the arm nearest the phone.',
      'From the side I can measure how far your arm really bends and straightens. From the front it points at me and I cannot.'),
    brief: [
      'Elbows pinned at your sides — they should not travel forward.',
      'Straighten the arms fully at the bottom of every rep.',
      'No swinging. If your body moves, the weight is too heavy.',
      'Squeeze at the top rather than snatching through it.',
    ],
    rep: { metric: 'handHeight', minSwing: 0.2, count: 'up', downLabel: 'Arms down', upLabel: 'Curled' },
    depth: { metric: 'elbow', good: 50, label: 'Curl height' },
    checks: [
      { id: 'rom', when: 'rep', severity: 'fault', penalty: 18,
        cue: 'Straighten your arms at the bottom',
        fix: 'You are only working the top half. Let the arms go fully straight each rep — a fuller range trains more of the muscle.',
        views: ['side'],
        test: (r) => r.max.elbow != null && r.max.elbow < 140 },
      { id: 'top', when: 'rep', severity: 'tip', penalty: 12,
        cue: 'Curl higher and squeeze',
        fix: 'Finish the rep with a hard squeeze rather than stopping halfway.',
        views: ['side'],
        test: (r) => r.min.elbow != null && r.min.elbow > 80 },
      { id: 'drift', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Keep your elbows pinned to your sides',
        fix: 'Your elbows are drifting forward, which hands the work to the front of your shoulder. Keep the upper arm vertical and still.',
        active: (m) => m.elbowDrift != null,
        test: (m) => m.elbowDrift > 0.40 },
      { id: 'swing', when: 'frame', severity: 'fault', penalty: 18,
        cue: 'Stop swinging — let the arms work',
        fix: 'You are using your body to throw the weight up. Drop the weight, stand against a wall, and move only at the elbow.',
        active: (m) => m.torsoWobble != null,
        test: (m) => m.torsoWobble > 9 },
      { id: 'asym', when: 'rep', severity: 'tip', penalty: 12,
        cue: 'One arm is doing more',
        fix: 'Your arms are not matching. Lead with the weaker side and let the stronger one match it.',
        views: ['front', 'back'],
        test: (r) => uneven(r, 'handHeight', 'max', 0.2, 0.2) },
    ],
  },

  /* ---------------- TRICEPS EXTENSION ---------------- */
  triceps: {
    id: 'triceps', name: 'Triceps extension', group: 'Arms', type: 'rep',
    camera: cam('side', [],
      'Stand side-on, 2.5 m away, head to hips in shot.',
      'From the side I can see whether your elbows stay still and whether you lean into the weight.'),
    brief: [
      'Only the forearm moves — the upper arm stays locked in place.',
      'Extend to fully straight and squeeze.',
      'Keep your torso still; do not lean over the weight to help.',
    ],
    rep: { metric: 'elbow', minSwing: 30, count: 'up', downLabel: 'Bent', upLabel: 'Extended' },
    depth: { metric: 'elbow', good: 170, label: 'Lockout', higherIsBetter: true },
    checks: [
      { id: 'lockout', when: 'rep', severity: 'fault', penalty: 18,
        cue: 'Extend all the way',
        fix: 'You are stopping short of straight. The last few degrees are where the triceps actually finishes the job.',
        views: ['side'],
        test: (r) => r.max.elbow != null && r.max.elbow < 150 },
      { id: 'drift', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Keep your elbows still',
        fix: 'Your elbows are moving, so your shoulders and back are helping. Pin the upper arms and let only the forearms move.',
        active: (m) => m.elbowDrift != null,
        test: (m) => m.elbowDrift > 0.36 },
      { id: 'lean', when: 'frame', severity: 'tip', penalty: 12,
        cue: 'Stop leaning into it',
        fix: 'You are pushing your bodyweight into the weight. Stand tall and keep the torso still.',
        active: (m) => m.torsoWobble != null,
        test: (m) => m.torsoWobble > 9 },
    ],
  },

  /* ---------------- RAISES / FLYES ---------------- */
  raise: {
    id: 'raise', name: 'Raise / fly', group: 'Shoulders', type: 'rep',
    camera: cam('front', ['back'],
      'Face the phone. Phone laid on its side at chest height, 2.5–3 m away. Hold your arms out: both hands must be in the picture.',
      'Raises are judged by how high and how evenly your arms travel, which needs a front or back view.',
      { side: { where: 'Stand side-on, 2.5–3 m away, head to hips in shot.', why: 'Your arms go up in front of you, so I can only measure how high from the side.' } }),
    brief: [
      'Lead with the elbows, not the hands.',
      'Stop at shoulder height — going higher just shrugs your traps in.',
      'Lower slowly; do not just drop the weight.',
      'No bouncing from the hips.',
    ],
    rep: { metric: 'armpit', minSwing: 28, count: 'up', downLabel: 'Down', upLabel: 'Raised' },
    depth: { metric: 'armpit', good: 85, label: 'Raise height', higherIsBetter: true },
    checks: [
      { id: 'height', when: 'rep', severity: 'fault', penalty: 18,
        cue: 'Raise to shoulder height',
        fix: 'You are not getting the arms up to shoulder level. Drop the weight until you can.',
        test: (r) => r.max.armpit != null && r.max.armpit < 76 },
      { id: 'toohigh', when: 'rep', severity: 'tip', penalty: 10,
        cue: 'Do not go above shoulder height',
        fix: 'Past shoulder height your traps take over and the side delt stops working. Stop level with your shoulder.',
        // Arms level read about 100 here, because the trunk narrows towards the hips.
        test: (r) => r.max.armpit != null && r.max.armpit > 130 },
      { id: 'swing', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Stop bouncing from the hips',
        fix: 'You are using your legs and back to throw the weight up. Lighter weight, slower reps.',
        active: (m) => m.torsoWobble != null,
        test: (m) => m.torsoWobble > 8 },
      { id: 'asym', when: 'rep', severity: 'fault', penalty: 14,
        cue: 'One arm is higher than the other',
        fix: 'Your arms are not matching. Watch the lower one and bring it up to meet the other.',
        views: ['front', 'back'],
        test: (r) => uneven(r, 'armpit', 'max', 20, 25) },
      { id: 'level', when: 'frame', severity: 'tip', penalty: 10,
        cue: 'Keep your shoulders level',
        fix: 'One shoulder is riding higher. Keep both down and back, and do not shrug into the rep.',
        views: ['front', 'back'],
        active: (m) => m.shoulderTilt != null,
        test: (m) => m.shoulderTilt > 11 },
    ],
  },

  /* ---------------- PLANK ---------------- */
  plank: {
    id: 'plank', name: 'Plank', group: 'Core', type: 'hold',
    camera: cam('side', [],
      'Phone laid on its side, on the floor, side-on to you, 2 m away. Head to heels in the picture.',
      'A plank is judged by one straight line, which is only visible from the side.'),
    brief: [
      'Straight line from head to heels — no sagging, no peak.',
      'Squeeze the glutes and tuck the pelvis slightly under.',
      'Shoulders directly over your elbows.',
      'Breathe. Holding your breath is not bracing.',
    ],
    checks: [
      { id: 'sag', when: 'frame', severity: 'danger', penalty: 25,
        cue: 'Hips dropping — squeeze and brace',
        fix: 'Your hips are sinking, which arches and loads your lower back. Squeeze your glutes hard and pull your belly button in. If you cannot hold it, stop the set — a sagging plank does nothing good.',
        test: (m) => m.sag != null && m.sag > 9 },
      { id: 'pike', when: 'frame', severity: 'fault', penalty: 20,
        cue: 'Hips too high — lower them into line',
        fix: 'You are peaking at the hips, which is a rest position. Drop them until your body is one straight line.',
        test: (m) => m.sag != null && m.sag < -25 },
      { id: 'neck', when: 'frame', severity: 'tip', penalty: 10,
        cue: 'Long neck — look at the floor',
        fix: 'Your head is dropping or craning. Keep your neck in line with your spine and look at a spot just ahead of your hands.',
        active: (m) => m.neck != null,
        test: (m) => m.neck < 130 },
    ],
  },

  /* ---------------- SIDE PLANK ---------------- */
  sideplank: {
    id: 'sideplank', name: 'Side plank', group: 'Core', type: 'hold',
    camera: cam('front', ['back'],
      'Phone on the floor in front of you, 2 m away, so it sees your whole side-on body shape.',
      'I need to see the line from your shoulder to your ankle, which faces the phone when you are on your side.'),
    brief: [
      'One straight line from ear to ankle.',
      'Stack the shoulder directly over the elbow.',
      'Drive the hip up toward the ceiling, do not let it sink.',
      'Keep the top shoulder from rolling forward.',
    ],
    checks: [
      { id: 'sag', when: 'frame', severity: 'fault', penalty: 24,
        cue: 'Lift your hip — you are sinking',
        fix: 'Your hip has dropped toward the floor, which means the side of your core has given up. Push the floor away and drive the hip up.',
        active: (m) => m.bodyLine != null,
        test: (m) => m.bodyLine < 168 },
    ],
  },

  /* ---------------- CARRY ---------------- */
  carry: {
    id: 'carry', name: 'Loaded carry', group: 'Carry', type: 'hold',
    camera: cam('front', ['back'],
      'Phone facing you at the end of your walk, 4–5 m away, so you walk toward it.',
      'Carries go wrong by leaning and by one shoulder dropping — both of which only show from the front or back.'),
    brief: [
      'Stand tall; ribs down, shoulders back and level.',
      'Do not lean away from the weight — brace against it instead.',
      'Short, controlled steps. Do not shuffle or rush.',
      'Breathe steadily; do not hold your breath the whole way.',
    ],
    checks: [
      { id: 'lean', when: 'frame', severity: 'fault', penalty: 22,
        cue: 'Stop leaning — stand tall',
        fix: 'You are bending sideways away from the weight. That is your lower back taking the load instead of your core. Lighter weight, and brace as if someone is about to push you over.',
        active: (m) => m.sideBend != null,
        test: (m) => Math.abs(m.sideBend) > 0.2 },
      { id: 'shoulders', when: 'frame', severity: 'fault', penalty: 16,
        cue: 'Level your shoulders',
        fix: 'One shoulder is dropping under the weight. Pull it back and down and keep both level the whole way.',
        active: (m) => m.shoulderTilt != null,
        test: (m) => m.shoulderTilt > 10 },
      { id: 'hips', when: 'frame', severity: 'tip', penalty: 10,
        cue: 'Keep your hips level',
        fix: 'Your hips are rocking side to side. Shorten your stride and keep the pelvis steady.',
        active: (m) => m.hipTilt != null,
        test: (m) => m.hipTilt > 10 },
    ],
  },

  /* ---------------- ROTATION / ANTI-ROTATION ---------------- */
  rotation: {
    id: 'rotation', name: 'Rotation', group: 'Core', type: 'rep',
    camera: cam('front', [],
      'Face the phone, 2.5–3 m away, with room to both sides in shot.',
      'Rotation is side-to-side movement, which needs a front view to measure.'),
    brief: [
      'Turn from the ribs, not just the arms.',
      'Keep your hips facing forward unless the movement is meant to turn them.',
      'Control the return — do not let the weight fling you back.',
      'Stay tall; do not collapse toward the weight.',
    ],
    rep: { metric: 'handOffset', minSwing: 0.45, count: 'up', downLabel: 'Left', upLabel: 'Right' },
    depth: null,
    checks: [
      { id: 'collapse', when: 'frame', severity: 'fault', penalty: 18,
        cue: 'Stay tall — do not collapse sideways',
        fix: 'You are bending toward the weight instead of rotating against it. Keep your chest up and turn through the middle of your body.',
        views: ['front', 'back'],
        active: (m) => m.sideBend != null,
        test: (m) => Math.abs(m.sideBend) > 0.35 },
      { id: 'control', when: 'frame', severity: 'tip', penalty: 10,
        cue: 'Slow it down',
        fix: 'The weight is swinging you rather than the other way round. Halve the speed and own both ends of the movement.',
        active: (m) => m.barDrift != null,
        test: (m) => m.barDrift > 2.6 },
    ],
  },
};

/* Lifting from the floor is not the same as a Romanian deadlift: the knees are
 * meant to bend at the start, so "you are squatting it" would be wrong here. */
PATTERNS.deadlift = {
  ...PATTERNS.hinge, id: 'deadlift', name: 'Deadlift',
  camera: cam('side', [], 'Stand side-on. Phone at hip height, 2.5–3 m away. It is fine if the plates hide your feet.',
    'Your back angle and the bar path only show from the side.'),
  brief: [
    'Bar over the middle of your foot, shins close to it. Bend your knees until you can grip it.',
    'Chest up, arms long, squeeze your armpits shut before the bar moves.',
    'Push the floor away. Hips and shoulders rise together, bar sliding up your legs.',
    'Finish standing tall. Do not lean back.',
  ],
  checks: PATTERNS.hinge.checks.filter((c) => !['squatting', 'depth'].includes(c.id)).map((c) => ({ ...c })),
};

/* Which body regions must be visible before this pattern can be judged. A
 * shoulder press does not need your feet in the picture; a squat does. */
const LEGS = ['shoulders', 'hips', 'knees', 'feet'];
const ARMS = ['shoulders', 'elbows', 'hands', 'hips'];
const NEEDS = {
  // Plates hide the legs from the side, so lifts from the floor must work without them.
  hinge: LEGS.slice(0, 2), deadlift: LEGS.slice(0, 2), olympic: LEGS.slice(0, 3),
  squat: LEGS, hipthrust: LEGS, lunge: LEGS, plank: LEGS, sideplank: LEGS,
  carry: LEGS, hpush: ARMS, hpull: [...ARMS, 'knees'],
  vpush: ARMS.slice(0, 3), vpull: ARMS.slice(0, 3), curl: ARMS, triceps: ARMS, raise: ['shoulders', 'elbows', 'hips'], rotation: ARMS,
};

/* How each pattern was checked: on video of real people, or only on photos of
 * real people at the start and end of the movement. The app says which. */
const CHECKED_ON_REAL_VIDEO = new Set(['squat', 'deadlift', 'lunge', 'plank', 'curl', 'hpush', 'hpull', 'vpull', 'vpush', 'triceps', 'raise', 'olympic', 'carry']);

/* The five parts of the posture score. */
export const AREAS = {
  spine: 'Back & trunk',
  align: 'Knees, feet & joints',
  range: 'Range of motion',
  control: 'Control',
  balance: 'Left–right balance',
};
const AREA_OF = {
  torso: 'spine', rounding: 'spine', leanback: 'spine', sag: 'spine', pike: 'spine', neck: 'spine',
  upright: 'spine', lean: 'spine', collapse: 'spine',
  valgus: 'align', heels: 'align', squatting: 'align', shins: 'align', overToe: 'align', flare: 'align',
  wrists: 'align', drift: 'align', shoulders: 'align',
  depth: 'range', lockout: 'range', rom: 'range', stretch: 'range', top: 'range', bottom: 'range',
  height: 'range', toohigh: 'range', extension: 'range',
  bardrift: 'control', barpath: 'control', heave: 'control', kipping: 'control', swing: 'control', control: 'control',
  asym: 'balance', level: 'balance', hips: 'balance',
};
for (const p of Object.values(PATTERNS)) {
  p.needs = NEEDS[p.id];
  p.realVideo = CHECKED_ON_REAL_VIDEO.has(p.id);
  for (const c of p.checks) {
    c.area = AREA_OF[c.id] || 'control';
    // Trunk and swing checks need the hips in shot; body-line checks the feet too.
    if (['spine', 'control'].includes(c.area)) c.region = ['sag', 'pike'].includes(c.id) || (c.id === 'bardrift' && !['olympic', 'hinge', 'deadlift'].includes(p.id)) ? 'feet' : 'hips';
  }
}
// Under a carry, a dropped shoulder is a balance problem, not a joint one.
PATTERNS.carry.checks.find((c) => c.id === 'shoulders').area = 'balance';

export const PATTERN_LIST = Object.values(PATTERNS);
