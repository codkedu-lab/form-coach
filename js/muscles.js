/* muscles.js — which muscles each exercise uses, and one short cue to use them.
 *
 *   main = the muscles that move the weight. This is where you should feel it.
 *   help = the muscles that assist, or hold you still.
 *   cue  = what to do. An action, because that helps you lift better; it is said
 *          together with the muscle's name, because that helps you find it.
 *
 * This is anatomy and coaching practice, not a measurement: a camera cannot see
 * which muscle is working, and the app never says that it does. */

export const WHERE = {
  Quads: 'front of your thighs', Glutes: 'your bottom', 'Side glutes': 'side of your hips', Hamstrings: 'back of your thighs', 'Inner thighs': 'inside of your thighs',
  Calves: 'back of your lower legs', 'Hip flexors': 'front of your hips', 'Lower back': 'beside your spine, low down', Lats: 'sides of your back, under the armpits',
  'Upper back': 'between your shoulder blades', Traps: 'between neck and shoulders', Chest: 'front of your chest', 'Upper chest': 'just below your collarbones',
  'Front shoulders': 'front of your shoulders', 'Side shoulders': 'outside of your shoulders', 'Rear shoulders': 'back of your shoulders',
  Biceps: 'front of your upper arms', Triceps: 'back of your upper arms', Forearms: 'lower arms and grip', Abs: 'front of your stomach', 'Side waist': 'sides of your stomach',
};
const CODE = { q: 'Quads', g: 'Glutes', sg: 'Side glutes', h: 'Hamstrings', it: 'Inner thighs', ca: 'Calves', hf: 'Hip flexors', lb: 'Lower back', l: 'Lats', ub: 'Upper back', t: 'Traps',
  c: 'Chest', uc: 'Upper chest', fs: 'Front shoulders', ss: 'Side shoulders', rs: 'Rear shoulders', bi: 'Biceps', tri: 'Triceps', fo: 'Forearms', a: 'Abs', sw: 'Side waist' };
const names = (s) => s.split(' ').filter(Boolean).map((k) => { if (!CODE[k]) throw new Error(`muscle ${k}`); return CODE[k]; });
const make = ([main, help, cue]) => ({ main: names(main), help: names(help), cue });

/* Per movement: exceptions first (the first match wins), then the usual answer. */
const RULES = {
  squat: [
    [/overhead/i, 'q g', 'ub ss a it', 'Reach up into the bar, then push the floor away.'],
    [/spanish/i, 'q', 'g', 'Sit straight down, then straighten your knees hard.'],
    [/hack/i, 'q', 'g it', 'Push through your whole foot, and straighten your knees.'],
    [/jump/i, 'q g', 'ca', 'Push the floor away fast, and land softly.'],
    [/front|goblet|zercher/i, 'q g', 'ub a it', 'Chest tall, and push the floor away.'],
    [/box/i, 'q g', 'it lb a', 'Stay tight on the box, then push the floor away.'],
    [/./, 'q g', 'it lb a', 'Push the floor away with your whole foot.'],
  ],
  lunge: [
    [/overhead/i, 'q g', 'fs a sg', 'Reach up tall, and push through your front foot.'],
    [/step-up/i, 'q g', 'sg h', 'Push down through the foot on the box.'],
    [/./, 'q g', 'sg it h', 'Push up through your front foot.'],
  ],
  deadlift: [
    [/trap/i, 'q g', 'h lb t fo', 'Push the floor away with your legs.'],
    [/sumo/i, 'g q', 'it h lb t fo', 'Push your knees out, and the floor away.'],
    [/snatch/i, 'g h', 'ub lb q fo', 'Squeeze your shoulder blades, and push the floor away.'],
    [/./, 'g h', 'lb q ub fo', 'Push the floor away, then squeeze your glutes.'],
  ],
  hinge: [
    [/swing/i, 'g h', 'lb a fo', 'Snap your hips. Your arms only hold on.'],
    [/seated/i, 'lb g', 'h it', 'Fold from your hips, back flat.'],
    [/single leg/i, 'h g', 'sg lb', 'Push your hips back, then squeeze your glutes.'],
    [/./, 'h g', 'lb ub fo', 'Push your hips back, then squeeze your glutes.'],
  ],
  hipthrust: [[/./, 'g', 'h q', 'Squeeze your glutes hard at the top.']],
  hpush: [
    [/close grip/i, 'tri c', 'fs', 'Elbows close, and straighten your arms hard.'],
    [/ring/i, 'c tri', 'fs ub', 'Push the rings down, and keep them close.'],
    [/dip/i, 'c tri', 'fs', 'Push the bars down to the floor.'],
    [/push-up/i, 'c tri', 'fs a', 'Push the floor away, body in one line.'],
    [/incline/i, 'uc fs', 'tri c', 'Push up, and squeeze your upper chest.'],
    [/floor/i, 'c tri', 'fs', 'Push up, and squeeze your chest.'],
    [/dumbbell/i, 'c', 'fs tri', 'Push up, and bring your arms together.'],
    [/./, 'c', 'tri fs', 'Push the bar away, and squeeze your chest.'],
  ],
  vpush: [
    [/curl/i, 'bi fs', 'fo tri ss', 'Curl without swinging, then push up.'],
    [/landmine/i, 'fs uc', 'tri a', 'Push up, and reach forward at the top.'],
    [/push press|jerk/i, 'fs q', 'tri g ca a', 'Drive with your legs, then punch up.'],
    [/z press|seated/i, 'fs', 'ss tri a', 'Sit tall, and push straight up.'],
    [/one arm/i, 'fs', 'ss tri sw a', 'Stand tall, and push up beside your ear.'],
    [/machine/i, 'fs', 'ss tri', 'Push straight up without shrugging.'],
    [/./, 'fs', 'ss tri a', 'Push up until your arms are beside your ears.'],
  ],
  hpull: [
    [/renegade/i, 'l a', 'ub bi sw c', 'Hips still, and pull your elbow to your pocket.'],
    [/wide/i, 'ub rs', 'l bi', 'Elbows wide, and squeeze your shoulder blades.'],
    [/inverted/i, 'ub l', 'rs bi a', 'Pull your chest to the bar.'],
    [/sled/i, 'l ub', 'bi fo a', 'Reach long, then pull your elbows past your ribs.'],
    [/supinated/i, 'l bi', 'ub rs lb', 'Pull your elbows back to your pockets.'],
    [/seated|incline|rack|standing|seal/i, 'l ub', 'rs bi fo', 'Pull your elbows back to your pockets.'],
    [/./, 'l ub', 'rs bi lb fo', 'Pull your elbows back to your pockets.'],
  ],
  vpull: [
    [/muscle-up/i, 'l tri', 'c bi ub a fo', 'Pull the bar to your hips, then push it down.'],
    [/chin/i, 'l bi', 'ub fo a', 'Pull your elbows down to your ribs.'],
    [/pulldown/i, 'l', 'ub bi rs', 'Pull your elbows down to your pockets.'],
    [/./, 'l', 'ub bi fo a', 'Pull your elbows down to your pockets.'],
  ],
  olympic: [
    [/thruster/i, 'q fs', 'g tri a', 'Stand up fast. Let your legs throw it up.'],
    [/wall ball/i, 'q g', 'fs tri a', 'Stand up fast, and throw with your legs.'],
    [/devil/i, 'g fs', 'h c tri a', 'Swing with your hips, then punch up.'],
    [/snatch pull/i, 'g t', 'h q ca ub', 'Jump tall, and shrug.'],
    [/snatch/i, 'g q', 'h t fs ub', 'Jump with your legs, then punch up.'],
    [/jerk|press/i, 'q g', 'fs tri h t', 'Legs lift it, then push it overhead.'],
    [/sandbag/i, 'g h', 'lb ub bi q', 'Hug the bag, then snap your hips through.'],
    [/log/i, 'g h', 'lb ub bi q', 'Hug the log, then snap your hips through.'],
    [/squat clean/i, 'q g', 'h t ub a', 'Jump the bar up, then push the floor away.'],
    [/./, 'g q', 'h t ub ca', 'Jump the bar up with your legs.'],
  ],
  curl: [
    [/hammer/i, 'bi fo', '', 'Thumbs up, elbows still.'],
    [/zottman/i, 'bi fo', '', 'Palms up going up, palms down coming down.'],
    [/./, 'bi', 'fo', 'Elbows still, and squeeze at the top.'],
  ],
  triceps: [
    [/kickback/i, 'tri', 'rs', 'Upper arm still, and straighten your elbow fully.'],
    [/./, 'tri', '', 'Elbows still, and straighten your arms fully.'],
  ],
  raise: [
    [/front/i, 'fs', 'ss uc', 'Lift to shoulder height, no swinging.'],
    [/face pull/i, 'rs ub', 't bi', 'Pull your hands beside your ears.'],
    [/rear|reverse/i, 'rs ub', 't', 'Open your arms wide, no swinging.'],
    [/./, 'ss', 't fs', 'Lead with your elbows, out to the side.'],
  ],
  plank: [
    [/pull-through/i, 'a sw', 'fs g l', 'Stomach tight, and do not let your hips turn.'],
    [/./, 'a', 'sw g fs', 'Squeeze your stomach and glutes hard.'],
  ],
  sideplank: [
    [/copenhagen/i, 'it sw', 'a sg', 'Press your top leg down into the bench.'],
    [/star/i, 'sw sg', 'a ss', 'Push your hips up, top leg high.'],
    [/./, 'sw', 'sg a ss', 'Push your hips up to the ceiling.'],
  ],
  carry: [
    [/suitcase/i, 'sw fo', 't a sg', 'Walk tall, and do not lean.'],
    [/sandbag/i, 'ub g', 'bi a q lb', 'Hug the bag tight, and walk tall.'],
    [/prowler/i, 'q g', 'ca a fs', 'Push the floor away behind you.'],
    [/crawl/i, 'a fs', 'q tri', 'Stomach tight, and push the floor away.'],
    [/overhead/i, 'fs a', 't tri sw', 'Reach up tall, ribs down.'],
    [/./, 'fo t', 'ub a sw g', 'Crush the handles, and walk tall.'],
  ],
  rotation: [
    [/side bend/i, 'sw', 'lb fo', 'Squeeze your waist to stand back up.'],
    [/pallof/i, 'a sw', 'g fs', 'Press out, and do not let it turn you.'],
    [/russian/i, 'sw a', 'hf', 'Turn your ribs, not only your arms.'],
    [/./, 'sw a', 'g fs', 'Long arms, and turn from your waist.'],
  ],
};

/* Exercises that are ticked or logged by hand. */
const HAND = [
  [/^leg press/i, 'q g', 'it', 'Push the plate away with your whole foot.'],
  [/rings/i, 'h', 'g ca', 'Hips up, and pull your heels in.'],
  [/leg curl|hamstring curl/i, 'h', 'ca', 'Pull your heels to your bottom.'],
  [/leg extension|terminal knee/i, 'q', '', 'Straighten your knee fully, and squeeze.'],
  [/adduction/i, 'it', '', 'Squeeze your legs together, slowly.'],
  [/sorenson/i, 'lb g', 'h', 'Squeeze your glutes, body in one line.'],
  [/pullover/i, 'l c', 'tri a', 'Long arms, and pull from your armpits.'],
  [/straight arm/i, 'l', 'tri rs a', 'Long arms, and push down to your pockets.'],
  [/get-up/i, 'fs a', 'g sw q', 'Eyes on the weight, and push it to the ceiling.'],
  [/calf/i, 'ca', '', 'Push up onto your big toes, and pause.'],
  [/ab wheel/i, 'a', 'l hf', 'Stomach tight, and do not let your back sag.'],
  [/hanging leg|toes-to-bar|knees-to-elbow/i, 'a hf', 'l fo', 'Curl your hips up, no swinging.'],
  [/burpee box/i, 'q g', 'c tri ca', 'Push the floor away, then jump with your legs.'],
  [/burpee pull/i, 'l c', 'q bi tri', 'Push the floor away, then pull your elbows down.'],
  [/burpee broad/i, 'q g', 'c tri ca', 'Swing your arms, and jump with your legs.'],
  [/burpee/i, 'c q', 'tri fs g a', 'Push the floor away, then jump.'],
  [/assault|echo/i, 'q g', 'h ub tri', 'Drive with your legs, and pull the handles too.'],
  [/bike/i, 'q g', 'h ca', 'Push down, and pull the pedal round.'],
  [/ski/i, 'l a', 'tri g h', 'Pull down with your stomach, arms last.'],
  [/rowing/i, 'q ub', 'g h l bi', 'Push with your legs first, then pull.'],
  [/^run/i, 'ca q', 'g h hf', 'Run tall, with short quick steps.'],
  [/unders|jump rope/i, 'ca', 'fo q', 'Small bounces, and turn from your wrists.'],
  [/jumping jack/i, 'ca ss', 'sg', 'Stay light on the front of your feet.'],
  [/box jump|broad jump/i, 'q g', 'ca h', 'Push the floor away fast, and land softly.'],
  [/sit-up|v-up/i, 'a', 'hf', 'Bring your ribs to your hips.'],
  [/hollow/i, 'a', 'hf', 'Press your lower back into the floor.'],
  [/handstand push/i, 'fs tri', 'ss ub a', 'Push the floor away, body in one line.'],
  [/handstand|wall walk/i, 'fs a', 'tri ss t', 'Push tall, and keep your stomach tight.'],
  [/rope climb/i, 'l bi', 'fo ub a', 'Stand up on the rope, then pull.'],
  [/sled pull/i, 'h ub', 'g l bi', 'Lean back, and pull with your whole body.'],
  [/slam/i, 'l a', 'tri fs g', 'Reach tall, then throw it down with your stomach.'],
  [/mountain/i, 'a hf', 'fs q', 'Hips low, and drive your knees in.'],
  [/wall sit/i, 'q', 'g', 'Back flat on the wall, and push through your feet.'],
  [/dead hang/i, 'fo', 'l ub', 'Crush the bar, and breathe.'],
  [/tyre/i, 'g q', 'h lb c ub', 'Chest to the tyre, and drive with your legs.'],
];

const seen = new Map();
/* { main, help, cue } for an exercise, or null when it is not a known movement. */
export function musclesFor(name, patternId = null) {
  const key = `${patternId}|${name}`;
  if (!seen.has(key)) {
    const r = (RULES[patternId] || HAND).find(([re]) => re.test(name));
    seen.set(key, r ? make(r.slice(1)) : null);
  }
  return seen.get(key);
}
/* The lower back helps by holding still. Feeling it most of all is a sign to stop. */
export const backWarning = (m) => (m.help.includes('Lower back') ? 'Your lower back only holds still. If you feel it more than the main muscles, use less weight.' : '');
/* "Quads, glutes" */
export const list = (a) => a.map((m, i) => (i ? m.toLowerCase() : m)).join(', ');
const and = (a) => a.map((m) => m.toLowerCase()).join(' and ');
/* What the voice says before the set. */
export const spoken = (m) => `Use your ${and(m.main)}. ${m.cue}`;

/* ---------- the picture of a body, front and back ---------- */

// Drawn as one half, then mirrored. 100 wide, 200 high, the middle is x = 50.
const LIMBS = '<path d="M50 32h7c1 5 5 7 12 8 8 1 12 6 13 14l3 24 5 29c1 5-5 7-7 2l-8-28-5-22-2 26c-1 6 3 12 3 22l-2 42-1 14-3 34c0 5-9 5-9 0l-2-34 1-14-4-38h-3z"/>';
const PART = {
  front: {
    Chest: '<path d="M51.500 45c7-2 14-1 17 3 1 7-3 13-9 14-4 0-7-1-8-3z"/>', 'Upper chest': '<path d="M51.500 42c6-2 13-1 17 4-6 1-12 2-17 5z"/>',
    'Front shoulders': '<path d="M68 42c6 0 10 4 11 11-5 1-9-1-10-4z"/>', 'Side shoulders': '<path d="M74 42c5 1 8 6 8 13l-4 0c0-5-1-9-4-13z"/>',
    Biceps: '<ellipse cx="77" cy="66" rx="4" ry="10" transform="rotate(-9 77 66)"/>', Forearms: '<ellipse cx="83" cy="89" rx="3.600" ry="12" transform="rotate(-12 83 89)"/>',
    Abs: '<path d="M51 64h8l-1 30-7 5z"/>', 'Side waist': '<path d="M60.500 65l6-3-1 20 1 12-6 4z"/>', 'Hip flexors': '<path d="M60 100l8-5 1 9-6 6z"/>',
    Quads: '<path d="M57 111c5-4 11-4 13 0l-2 38c-3 5-8 5-9 0z"/>', 'Inner thighs': '<path d="M51 104l5 7 2 24-3-2z"/>', Traps: '<path d="M54 33l3 0c1 4 4 6 8 7l-9 0z"/>',
  },
  back: {
    Traps: '<path d="M51 30h5c1 5 5 8 11 10l-9 6-7 14z"/>', 'Upper back': '<path d="M51.500 47l8-1 9 4-3 12-14 6z"/>', Lats: '<path d="M52 70l14-9 2 4-4 18-9 8z"/>',
    'Rear shoulders': '<path d="M69 41c8 0 12 5 12 13-6 0-10-3-12-7z"/>', 'Side shoulders': '<path d="M75 42c5 1 8 6 8 13l-3 0c0-5-2-9-5-13z"/>',
    Triceps: '<ellipse cx="77" cy="66" rx="4.200" ry="10.500" transform="rotate(-9 77 66)"/>', Forearms: '<ellipse cx="83" cy="89" rx="3.600" ry="12" transform="rotate(-12 83 89)"/>',
    'Lower back': '<path d="M51 73l3 19 6-3 0 9-9 2z"/>', 'Side glutes': '<path d="M60 97l7-4 2 10-5 1z"/>', Glutes: '<path d="M51 102c7-5 16-4 19 3 1 9-4 14-10 14-5 0-9-2-9-5z"/>',
    Hamstrings: '<path d="M56 122c5 2 10 1 14-2l-2 30c-3 4-8 4-9 0z"/>', Calves: '<ellipse cx="63" cy="168" rx="5" ry="13"/>',
  },
};
/* Which side of the body shows more of it. */
function figure(side, m) {
  const draw = (k, cls) => (PART[side][k] ? `<g class="${cls}">${PART[side][k]}</g>` : '');
  const half = `<g class="skin">${LIMBS}</g>${m.help.map((k) => draw(k, 'mhelp')).join('')}${m.main.map((k) => draw(k, 'mmain')).join('')}`;
  return `<svg viewBox="6 5 88 197"><ellipse class="skin" cx="50" cy="19" rx="9.500" ry="12"/>${half}<g transform="matrix(-1 0 0 1 100 0)">${half}</g></svg>`;
}
export const bodyPicture = (m) => `<div class="bodies" aria-hidden="true"><figure>${figure('front', m)}<figcaption>Front</figcaption></figure><figure>${figure('back', m)}<figcaption>Back</figcaption></figure></div>`;
export const drawable = (k) => !!(PART.front[k] || PART.back[k]);
