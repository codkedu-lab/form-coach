/* catalog.js — every exercise, and which movement pattern it belongs to.
 *
 * Format: [name, patternId, options]
 *   patternId null  = the camera cannot judge this one honestly. It still gets
 *                     written technique advice and goes in your weight log.
 *   options.disable = checks from the pattern that do not apply here
 *                     (a bench press cannot have sagging hips).
 *   options.fixedBar = your hands hold a bar that stays put and your body moves
 *                     (pull-ups). Counted by the body rising, see grip.js.
 *   options.view    = overrides the pattern's usual camera position.
 *   options.tips    = advice specific to this exercise, shown before the set.
 */

import { PATTERNS, CAM } from './patterns.js';
import { musclesFor } from './muscles.js';

const E = [
  /* ---------------- SQUAT ---------------- */
  ['Back Squat', 'squat'],
  ['Front Squat', 'squat', { tips: ['Keep the elbows high — if they drop, the bar rolls off and you fold forward.'] }],
  ['Goblet Squat', 'squat', { tips: ['Let the elbows travel inside your knees at the bottom to push them out.'] }],
  ['Box Squat', 'squat', { tips: ['Sit back onto the box, pause, then drive up. Do not bounce off it.'] }],
  ['Zercher Squat', 'squat', { tips: ['The bar in your elbows will pull you forward — fight it by keeping the chest tall.'] }],
  ['Spanish Squat', 'squat', { tips: ['The band holds your shins back, so expect less forward knee travel than usual.'] }],
  ['Bottom to Top Back Squat', 'squat', { tips: ['Starting from a dead stop at the bottom. Brace fully before you move.'] }],
  ['Dual Dumbbell Front Squat', 'squat'],
  ['Dumbbell Squat Jump', 'squat', { tips: ['Land softly through the whole foot with bent knees. Quality over height.'] }],
  ['Barbell Back Squat', 'squat'],
  ['Hack Squat', 'squat'],
  ['Overhead Squat', 'squat', { tips: ['The bar must stay over the middle of your foot. If it drifts forward, stop the set.'] }],
  ['Air Squat', 'squat'],

  /* ---------------- LUNGE / SPLIT ---------------- */
  ['Dumbbell Walking Lunges', 'lunge'],
  ['Barbell Overhead Walking Lunge', 'lunge', { tips: ['Lock the arms and keep the bar behind your ears the whole way.'] }],
  ['Overhead Walking Plate Lunge Steps', 'lunge'],
  ['Dumbbell One-Arm Overhead Walking Lunge Steps', 'lunge', { tips: ['Resist bending toward the empty side — that is the real work.'] }],
  ['Barbell Bulgarian Split Squat', 'lunge'],
  ['Dumbbell Bulgarian Split Squat', 'lunge', { tips: ['Front foot far enough forward that the shin stays near vertical at the bottom.'] }],
  ['Dumbbell Split Squat', 'lunge'],
  ['Deficit Split Squat', 'lunge', { tips: ['The deficit means more range — only go as deep as you can without the hips tipping.'] }],
  ['Front Foot Elevated Dumbbell Split Squat', 'lunge'],
  ['Weighted Single Leg Step-Up', 'lunge', { tips: ['Drive through the top foot. Do not push off the floor with the trailing leg.'] }],
  ['Step-Up', 'lunge'],
  ['Reverse Lunge', 'lunge'],
  ['Walking Lunge', 'lunge'],

  /* ---------------- HINGE ---------------- */
  ['Deadlift', 'deadlift', { tips: ['Bar over mid-foot before you pull. Take the slack out of the bar, then push the floor away.'] }],
  ['Sumo Deadlift', 'deadlift', { tips: ['Wide stance, knees pushed out hard, torso more upright than a conventional pull.'] }],
  ['Trap Bar Deadlift', 'deadlift', { tips: ['More knee bend than a barbell pull is normal here — it sits between a squat and a hinge.'] }],
  ['Snatch Grip Deadlift', 'deadlift', { tips: ['The wide grip drops you lower. Expect a harder time keeping the back flat; go lighter.'] }],
  ['Pause Deadlift', 'deadlift', { tips: ['Hold the pause without letting the chest drop — that is the whole point.'] }],
  ['Banded Deadlift', 'deadlift'],
  ['Romanian Deadlift', 'hinge', { tips: ['Stop just below the knees and go up again. If the bar touches the floor every rep, that is a deadlift: pick Deadlift in the list.'] }],
  ['Dumbbell Romanian Deadlift', 'hinge'],
  ['Single Leg Romanian Deadlift', 'hinge', { tips: ['Hips stay square to the floor — do not let the free hip roll open.'] }],
  ['Barbell Good Morning', 'hinge', { tips: ['Go lighter than you think. The bar on your back magnifies every bit of rounding.'] }],
  ['Barbell Seated Good Morning', 'hinge', { view: 'side' }],
  ['Kettlebell Swing', 'hinge', { disable: ['squatting', 'bardrift'], tips: ['This is a hinge thrown fast, not a squat and not a front raise. The arms are rope.'] }],
  ['Barbell Hip Hinge', 'hinge'],

  /* ---------------- HIP THRUST ---------------- */
  ['Barbell Hip Thrust', 'hipthrust', { disable: ['lockout', 'depth'], note: 'Big plates hide your hips from the side. I count your reps, but I cannot judge how high you get. Check the number after the set and correct it if needed.' }],
  ['B-Stance Barbell Hip Thrust', 'hipthrust', { disable: ['lockout', 'depth'], note: 'Big plates hide your hips from the side. I count your reps, but I cannot judge how high you get. Check the number after the set and correct it if needed.', tips: ['The back foot is a kickstand only — about 70% of the drive is the front leg.'] }],
  ['Barbell Glute Bridge', 'hipthrust', { disable: ['lockout', 'depth'], note: 'Big plates hide your hips from the side. I count your reps, but I cannot judge how high you get. Check the number after the set and correct it if needed.' }],
  ['Single Leg Dumbbell Hip Thrust', 'hipthrust', { tips: ['Keep both hips level at the top; do not let the free side drop.'] }],
  ['Hip Thrust', 'hipthrust'],
  ['Glute Bridge', 'hipthrust'],

  /* ---------------- HORIZONTAL PUSH ---------------- */
  ['Barbell Bench Press', 'hpush', { disable: ['sag', 'pike'], tips: ['Shoulder blades pinched and tucked down before you unrack. Feet planted, slight arch, bar to the lower chest.'] }],
  ['Barbell Incline Bench Press', 'hpush', { disable: ['sag', 'pike'], tips: ['Bar touches higher on the chest than a flat press — around the collarbone.'] }],
  ['Dumbbell Flat Bench Press', 'hpush', { disable: ['sag', 'pike'] }],
  ['Dumbbell Incline Bench Press', 'hpush', { disable: ['sag', 'pike'] }],
  ['Bench Press', 'hpush', { disable: ['sag', 'pike'] }],
  ['Floor Press', 'hpush', { disable: ['sag', 'pike'] }],
  ['Push-Up', 'hpush'],
  ['Weighted Push-Up', 'hpush'],
  ['Dip', 'hpush', { disable: ['sag', 'pike'], tips: ['Lean forward slightly for chest, stay upright for triceps. Do not drop below a comfortable shoulder stretch.'] }],
  ['Ring Dip', 'hpush', { disable: ['sag', 'pike'] }],
  ['Isometric Ring Dip Hold + Eccentric Ring Dip + Bottom of Ring Dip Hold', 'hpush', { disable: ['sag', 'pike'], tips: ['This is a hold-and-lower drill. Rep counting will be rough; watch the elbow angle readout instead.'] }],

  /* ---------------- VERTICAL PUSH ---------------- */
  ['Shoulder Press', 'vpush'],
  ['Overhead Press', 'vpush'],
  ['Machine Shoulder Press', 'vpush', { view: 'front', disable: ['leanback', 'barpath'], tips: ['The machine fixes your path, so just chase a full range and even arms.'] }],
  ['One Arm Dumbbell Shoulder Press', 'vpush', { view: 'front', tips: ['Resist leaning away from the loaded side. Squeeze the opposite glute.'] }],
  ['Dual Dumbbell Shoulder Press', 'vpush', { view: 'front' }],
  ['Dual Dumbbell Seated press', 'vpush', { view: 'front', disable: ['leanback'] }],
  ['Alternating One Arm Dumbbell Shoulder Press', 'vpush', { view: 'front', disable: ['asym'] }],
  ['Dumbbell Arnold Press', 'vpush', { view: 'front', tips: ['Rotate the palms as you press. The rotation is the exercise, so do not rush it.'] }],
  ['Dumbbell Z Press', 'vpush', { view: 'front', disable: ['leanback'], tips: ['Sitting on the floor with no leg drive exposes every bit of back arch. Go light.'] }],
  ['Push Press', 'vpush', { tips: ['Short, vertical dip then drive. The dip is shallow — knees only, chest stays upright.'] }],
  ['Dumbbell Push Press', 'vpush', { view: 'front' }],
  ['Split Jerk', 'vpush', { tips: ['Punch yourself under the bar rather than pressing it up. Front shin vertical in the catch.'] }],
  ['Push Jerk', 'vpush'],
  ['Single Arm Dumbbell Push Jerk', 'vpush', { view: 'front' }],
  ['Half Kneeling Landmine Press', 'vpush', { disable: ['leanback', 'asym'], tips: ['Squeeze the down-side glute hard; it stops you arching.'] }],
  ['Dumbbell Hammer Curl To Press', 'vpush', { disable: ['depth'] }],
  ['Landmine Press', 'vpush', { disable: ['asym'] }],

  /* ---------------- HORIZONTAL PULL ---------------- */
  ['Bent-Over Barbell Row', 'hpull'],
  ['Supinated Barbell Bent Over Row', 'hpull', { tips: ['Underhand grip brings the biceps in and lets you row lower on the belly.'] }],
  ['Pendlay Row', 'hpull', { tips: ['The bar returns to the floor every rep. Torso stays parallel to the floor throughout.'] }],
  ['Dumbbell One-Arm Bent-Over Row', 'hpull'],
  ['Dual Dumbbell Bent-Over Row', 'hpull'],
  ['Dumbbell Incline Bent-Over Row', 'hpull', { disable: ['heave', 'upright'] }],
  ['Chest-Supported Wide Grip Dumbbell Row', 'hpull', { disable: ['heave', 'upright'], tips: ['Chest supported means no cheating — just pull and squeeze.'] }],
  ['Barbell Seal Row', 'hpull', { disable: ['heave', 'upright'] }],
  ['Dumbbell Rack Row', 'hpull'],
  ['Cable Seated Row', 'hpull', { disable: ['upright'], tips: ['Do not rock back and forth. Only the arms and shoulder blades move.'] }],
  ['Cable Standing Low Row', 'hpull', { disable: ['upright'] }],
  ['Kettlebell Gorilla Row', 'hpull'],
  ['Renegade Row', 'hpull', { disable: ['heave', 'upright'], tips: ['Keep the hips square to the floor. If they twist, widen your feet.'] }],
  ['Single Arm Renegade Row', 'hpull', { disable: ['heave', 'upright'] }],
  ['Seated Rope Sled Pull', 'hpull', { disable: ['upright', 'heave'] }],
  ['T-Bar Row', 'hpull'],
  ['Inverted Row', 'hpull', { disable: ['upright'] }],

  /* ---------------- VERTICAL PULL ---------------- */
  ['Pull-Up', 'vpull', { fixedBar: true }],
  ['Weighted Pull-Up', 'vpull', { fixedBar: true }],
  ['Self-Assisted Pull-Up', 'vpull', { fixedBar: true, tips: ['Use the least help that still lets you reach the top. The top half is the point.'] }],
  ['Chin-Up', 'vpull', { fixedBar: true }],
  ['Cable Lat Pulldown', 'vpull', { disable: ['kipping'], tips: ['Lean back no more than about 15 degrees and hold it there. Do not rock.'] }],
  ['Lat Pulldown', 'vpull', { disable: ['kipping'] }],
  ['Muscle-Up', 'vpull', { fixedBar: true, disable: ['kipping'] }],

  /* ---------------- OLYMPIC / EXPLOSIVE ---------------- */
  ['Power Clean', 'olympic'],
  ['Hang Power Clean', 'olympic'],
  ['Hang Power Clean and Jerk', 'olympic'],
  ['High Hang Power Clean', 'olympic'],
  ['High Hang Power Clean + Hang Power Clean', 'olympic'],
  ['Hang Muscle Clean', 'olympic'],
  ['Hang Snatch', 'olympic'],
  ['Hang Snatch Pull', 'olympic'],
  ['Clean and Jerk', 'olympic'],
  ['Snatch', 'olympic'],
  ['Power Snatch', 'olympic'],
  ['Dumbbell Snatch', 'olympic'],
  ['Squat Clean', 'olympic'],
  ['Sandbag Clean', 'olympic', { tips: ['An odd object shifts as you lift. Brace harder and expect a slower pull.'] }],
  ['Sandbag Over Shoulder', 'olympic'],
  ['Log Clean', 'olympic'],
  ['Log Clean and Press', 'olympic'],
  ['Dumbbell Power Clean and Push Press', 'olympic'],
  ['Dumbbell Hang Squat Clean Thruster', 'olympic'],
  ['Barbell Thruster', 'olympic', { tips: ['Full squat then drive straight into the press in one movement. Elbows high out of the hole.'] }],
  ['Dumbbell Thruster', 'olympic', { tips: ['Full squat then drive straight into the press in one movement. Keep the dumbbells on your shoulders until your legs have finished.'] }],
  ['Devil\u2019s Press', 'olympic'],
  ["Devil's Press", 'olympic'],
  ['Single Arm Dumbbell Devil\u2019s Press', 'olympic'],
  ["Single Arm Dumbbell Devil's Press", 'olympic'],
  ['Wall Ball Shots', 'olympic', { tips: ['Squat to full depth every rep. The throw comes from the legs, not the arms.'] }],

  /* ---------------- CURL ---------------- */
  ['Dumbbell Bicep Curl', 'curl'],
  ['Barbell Bicep Curl', 'curl'],
  ['Dumbbell Hammer Curl', 'curl'],
  ['Seated Dumbbell Hammer Curl', 'curl', { disable: ['swing'] }],
  ['Dumbbell Zottman Curl', 'curl', { tips: ['Rotate at the top and lower with the palms down. The lowering half is the point.'] }],
  ['Incline 1 1/2 Dumbbell Curl', 'curl', { disable: ['swing', 'rom'], tips: ['One and a half reps: full curl, half down, half up, then all the way down. Expect the counter to read low.'] }],
  ['Cable Bar Bicep Curl', 'curl'],
  ['Preacher Curl', 'curl', { disable: ['swing', 'drift'] }],
  ['Concentration Curl', 'curl', { disable: ['swing', 'asym'] }],

  /* ---------------- TRICEPS ---------------- */
  ['Standing Rope Tricep Pushdown', 'triceps'],
  ['Cable Triceps Push-Down', 'triceps'],
  ['Banded Tricep Pushdown', 'triceps'],
  ['Cable Standing Tricep Extension', 'triceps'],
  ['Dumbbell Triceps Kickback', 'triceps', { tips: ['The upper arm stays parallel to the floor and completely still.'] }],
  ['Dumbbell Skull Crusher', 'triceps', { disable: ['lean'] }],
  ['Lying Dumbbell Tricep Extension', 'triceps', { disable: ['lean'] }],
  ['Close Grip Bench Press', 'hpush', { disable: ['sag', 'pike'] }],

  /* ---------------- RAISES / FLYES ---------------- */
  ['Dumbbell Lateral Raise', 'raise'],
  ['Cable One-Arm Lateral Raise', 'raise', { disable: ['asym'] }],
  ['Cable Crossover Lateral Raise', 'raise'],
  ['Dumbbell Front Lateral Raise', 'raise', { view: 'side' }],
  ['Rear Delt Fly', 'raise', { tips: ['Hinge over first and keep that angle. Lead with the elbows and squeeze the shoulder blades.'] }],
  ['Dumbbell Reverse Fly', 'raise'],
  ['Dumbbell Bent Over Reverse Fly', 'raise'],
  ['Cable Reverse Fly', 'raise'],
  ['Cable Face Pull', 'raise', { tips: ['Pull toward your forehead with the elbows high, and finish with the hands beside your ears.'] }],
  ['Lateral Raise', 'raise'],
  ['Front Raise', 'raise', { view: 'side' }],

  /* ---------------- PLANKS / CORE HOLDS ---------------- */
  ['Front Plank', 'plank'],
  ['Forearm Front Plank', 'plank'],
  ['Weighted Front Plank', 'plank'],
  ['RKC Plank', 'plank', { tips: ['Maximum tension everywhere for a short hold. 10–20 seconds done properly beats two minutes of sagging.'] }],
  ['Plank Pull-Through', 'plank', { tips: ['The hips must not rotate as you reach through. Widen your feet if they do.'] }],
  ['Side Plank Hold on Forearm', 'sideplank'],
  ['Star Plank on Elbow', 'sideplank'],
  ['Copenhagen Plank', 'sideplank', { tips: ['Brutal on the adductor. Start with the knee on the bench, not the foot.'] }],
  ['Plank', 'plank'],

  /* ---------------- CARRIES ---------------- */
  ['Suitcase Carry', 'carry', { tips: ['The whole point is not leaning. Stand as if you were carrying nothing.'] }],
  ['Sandbag Carry', 'carry'],
  ['Farmer Carry', 'carry'],
  ['Prowler Push', 'carry', { view: 'side', disable: ['shoulders', 'hips'], tips: ['Long arms, body at about 45 degrees, short choppy steps. Do not let the hips sag.'] }],
  ['Weighted Bear Crawl', 'carry', { view: 'side', disable: ['lean', 'shoulders'], tips: ['Knees just off the floor and hips low. Opposite hand and foot move together.'] }],
  ['Overhead Carry', 'carry'],

  /* ---------------- ROTATION ---------------- */
  ['Dumbbell Russian Twist', 'rotation'],
  ['Kettlebell Woodchop', 'rotation'],
  ['Standing Straight Arm Landmine Rotation', 'rotation'],
  ['Kettlebell Side Bend', 'rotation', { tips: ['Bend straight sideways, no twisting, and only load one side at a time.'] }],
  ['Pallof Press', 'rotation', { tips: ['This is anti-rotation: the goal is for nothing to move at all.'] }],

  /* ---------------- LOG ONLY: the camera cannot judge these honestly ---------------- */
  ['Leg Press', null, { tips: ['Do not let your lower back round off the pad at the bottom — that is where people get hurt. Stop the range before it happens.'] }],
  ['Machine Leg Curl', null, { tips: ['Control the lowering. Keep your hips pressed down into the pad.'] }],
  ['Leg Extension', null, { tips: ['Pause and squeeze at the top. Avoid snapping into full lockout under heavy load.'] }],
  ['Hamstring Curl in Rings', null, { tips: ['Keep the hips extended the whole time — if they sag, it becomes a hip exercise.'] }],
  ['Dumbbell Hamstring Curl', null, { tips: ['Squeeze the dumbbell with your feet and keep the hips up.'] }],
  ['Cable Hip Adduction', null, { tips: ['Slow and controlled through a full range. Do not let the cable yank the leg back out.'] }],
  ['Terminal Knee Extension', null, { tips: ['Small movement, big purpose. Fully straighten the knee and squeeze the quad for a second each rep.'] }],
  ['Weighted Sorenson Hold', null, { tips: ['Body in one straight line, no arching up. Stop the set the moment your hips start to sag.'] }],
  ['Dumbbell Pullover', null, { tips: ['Only go as far back as your shoulders allow without the ribs flaring. Keep a slight bend in the elbows.'] }],
  ['Barbell Straight Arm Pullover', null, { tips: ['Go much lighter than feels necessary. This loads the shoulder in a long, vulnerable position.'] }],
  ['Straight Arm Banded Lat Pulldown', null, { tips: ['Arms stay straight. Drive the hands down to your thighs with the lats, not the triceps.'] }],
  ['Straight Arm Rope Pulldown', null, { tips: ['Hinge slightly, lock the elbows, and pull in a wide arc.'] }],
  ['Bent Over Cable Straight Arm Pulldown', null, { tips: ['Hold the hinge still. Any torso movement and the lats stop working.'] }],
  ['Turkish Get-Up', null, { tips: ['Eyes on the weight the whole way up and down. Learn it unloaded, then with a shoe on your fist, then a kettlebell. Never rush a get-up.'] }],
  ['Line Facing Burpee', null, { tips: ['Chest and thighs to the floor, full jump with the hands overhead at the top.'] }],
  ['Calf Raise', null, { tips: ['Full stretch at the bottom, a one-second squeeze at the top. Range beats weight here.'] }],
  ['Seated Calf Raise', null],
  ['Ab Wheel Rollout', null, { tips: ['Ribs down and glutes squeezed. Only roll as far as you can go without the lower back arching.'] }],
  ['Hanging Leg Raise', null, { tips: ['Curl the pelvis up rather than just lifting the legs, and stop the swing between reps.'] }],
  ['Other', null],
];

/* ---------- build the lookup ---------- */

function build() {
  const out = [];
  const seen = new Set();
  for (const [name, patternId, opts = {}] of E) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const pattern = patternId ? PATTERNS[patternId] : null;
    if (patternId && !pattern) throw new Error(`Unknown pattern "${patternId}" for ${name}`);
    const view = opts.view || (pattern ? pattern.camera.best : null);
    const own = pattern && view === pattern.camera.best;
    out.push({
      id: key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      name,
      patternId: patternId || null,
      pattern,
      cameraCoached: !!pattern,
      muscles: musclesFor(name, patternId || null),
      group: pattern ? pattern.group : 'Other',
      disable: new Set(opts.disable || []),
      fixedBar: !!opts.fixedBar,         // you hang from a bar that cannot move
      // Moving across the floor is part of these, so changing place says nothing.
      walks: ['carry', 'olympic'].includes(patternId) || /walking|step/i.test(name),
      needs: pattern ? pattern.needs : [],
      view,                              // the one best place for the camera
      // Every angle good enough to judge form from.
      goodViews: !pattern ? [] : own ? [view, ...pattern.camera.same] : view === 'front' ? ['front', 'back'] : [view],
      camera: !pattern ? null : own ? pattern.camera : { ...CAM[view], ...pattern.camera.alt[view] },
      tips: opts.tips || [],
      note: opts.note || (pattern && pattern.note) || null,
    });
  }
  return out;
}

export const CATALOG = build();
export const BY_ID = Object.fromEntries(CATALOG.map((e) => [e.id, e]));
export const BY_NAME = Object.fromEntries(CATALOG.map((e) => [e.name.toLowerCase(), e]));
export const COACHED = CATALOG.filter((e) => e.cameraCoached);
export const ALL_NAMES = CATALOG.map((e) => e.name).sort((a, b) => a.localeCompare(b));

/* The checks that actually apply to one exercise, given its pattern, the
 * checks it disables, and where the camera is standing. */
export function checksFor(entry, view) {
  if (!entry.pattern) return [];
  return entry.pattern.checks.filter((c) => {
    if (entry.disable.has(c.id)) return false;
    // From a wrong angle nothing is checked: the app has told you it is not
    // judging. From a good one, a check may still need one angle in particular.
    return !view || (entry.goodViews.includes(view) && (!c.views || c.views.includes(view)));
  });
}

export function search(q) {
  const s = q.trim().toLowerCase();
  if (!s) return CATALOG;
  const words = s.split(/\s+/);
  return CATALOG
    .map((e) => {
      const n = e.name.toLowerCase();
      let score = 0;
      if (n === s) score = 100;
      else if (n.startsWith(s)) score = 60;
      else if (n.includes(s)) score = 40;
      else if (words.every((w) => n.includes(w))) score = 25;
      else if (e.muscles?.main.some((m) => m.toLowerCase().includes(s))) score = 10;   // "lats", "quads"
      else return null;
      if (e.cameraCoached) score += 5;
      return { e, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name))
    .map((x) => x.e);
}
