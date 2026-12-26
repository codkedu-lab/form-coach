/* wod.js — turns the words read from a screenshot of your gym's app into a list
 * of movements. Reading the picture itself is in shot.js.
 *
 * It only ever finds movements it knows. Lines it cannot place are handed back,
 * so the app can show them to you and never quietly drops part of a workout. */

import { CATALOG, BY_NAME } from './catalog.js';

/* What gyms write → what this app calls it. */
const SAME = {
  'Pull-Up': ['strict pull up', 'kipping pull up', 'butterfly pull up', 'chest to bar pull up', 'chest to bar', 'c2b'],
  'Push-Up': ['hand release push up', 'press up'], 'Dip': ['bar dip', 'strict dip'], 'Muscle-Up': ['bar muscle up', 'ring muscle up'],
  'Shoulder Press': ['strict press', 'barbell strict press', 'military press', 'barbell shoulder press'], 'Overhead Press': ['barbell overhead press'],
  'Dual Dumbbell Shoulder Press': ['dumbbell shoulder press', 'dumbbell strict press', 'dumbbell overhead press', 'dumbbell press', 'shoulder to overhead'],
  'Dumbbell Flat Bench Press': ['dumbbell bench press', 'dumbbell bench'], 'Barbell Bench Press': ['bench', 'flat bench press'],
  'Dumbbell Incline Bench Press': ['incline dumbbell bench press', 'incline dumbbell press'], 'Barbell Incline Bench Press': ['incline bench press', 'incline bench'],
  'Inverted Row': ['ring row', 'australian pull up'], 'Bent-Over Barbell Row': ['barbell row', 'bent over row', 'barbell bent over row'],
  'Dual Dumbbell Bent-Over Row': ['dumbbell row', 'dumbbell bent over row'], 'Dumbbell One-Arm Bent-Over Row': ['single arm dumbbell row', 'one arm dumbbell row'], 'Kettlebell Gorilla Row': ['gorilla row'],
  'Kettlebell Swing': ['american swing', 'russian swing', 'american kettlebell swing', 'russian kettlebell swing'],
  'Wall Ball Shots': ['wall ball', 'wall ball shot'], 'Barbell Thruster': ['thruster'], 'Dumbbell Thruster': ['kettlebell thruster'],
  'Power Clean': ['clean', 'dumbbell power clean', 'dumbbell clean', 'dumbbell hang clean'], 'Hang Power Clean': ['hang clean'], 'Squat Clean': ['hang squat clean', 'full clean'],
  'Power Snatch': ['hang power snatch'], 'Dumbbell Snatch': ['single arm dumbbell snatch', 'alternating dumbbell snatch', 'dumbbell hang snatch', 'kettlebell snatch'],
  'Clean and Jerk': ['clean jerk', 'dumbbell clean and jerk', 'ground to overhead'], 'Push Jerk': ['jerk', 'dumbbell push jerk'],
  'Walking Lunge': ['lunge', 'sandbag lunge', 'sandbag walking lunge', 'front rack lunge', 'forward lunge'], 'Dumbbell Walking Lunges': ['dumbbell lunge'],
  'Dumbbell Bulgarian Split Squat': ['bulgarian split squat'], 'Dumbbell Split Squat': ['split squat'], 'Step-Up': ['box step up', 'step over', 'box step over'], 'Weighted Single Leg Step-Up': ['dumbbell step up', 'weighted step up', 'dumbbell box step up'],
  'Air Squat': ['bodyweight squat'], 'Dumbbell Squat Jump': ['jump squat', 'jumping squat', 'squat jump'], 'Goblet Squat': ['kettlebell goblet squat', 'dumbbell goblet squat'],
  'Romanian Deadlift': ['rdl', 'barbell romanian deadlift', 'stiff leg deadlift'], 'Dumbbell Romanian Deadlift': ['dumbbell rdl', 'kettlebell romanian deadlift'], 'Single Leg Romanian Deadlift': ['single leg rdl', 'single leg deadlift'],
  'Deadlift': ['barbell deadlift', 'conventional deadlift', 'dumbbell deadlift', 'kettlebell deadlift'], 'Trap Bar Deadlift': ['hex bar deadlift'], 'Barbell Good Morning': ['good morning'],
  'Farmer Carry': ['farmer walk', 'farmer hold', 'kettlebell carry', 'kettlebell farmer carry', 'dumbbell farmer carry'], 'Sandbag Carry': ['bear hug carry', 'sandbag bear hug carry'], 'Prowler Push': ['sled push'], 'Weighted Bear Crawl': ['bear crawl'],
  'Dumbbell Bicep Curl': ['bicep curl', 'dumbbell curl', 'curl'], 'Barbell Bicep Curl': ['barbell curl'], 'Dumbbell Hammer Curl': ['hammer curl'], 'Cable Triceps Push-Down': ['tricep pushdown', 'triceps pushdown', 'tricep push down'], 'Dumbbell Skull Crusher': ['skull crusher'],
  'Cable Face Pull': ['face pull', 'banded face pull'], 'Lat Pulldown': ['lat pull down'], 'Dumbbell Russian Twist': ['russian twist'], 'Plank': ['plank hold'], 'Side Plank Hold on Forearm': ['side plank'], 'Weighted Sorenson Hold': ['sorenson hold'],
};

/* Things the camera cannot judge. You tick these off by hand. */
const BY_HAND = {
  'Assault Bike': ['air bike', 'assaultbike'], 'Echo Bike': [], 'BikeErg': ['bike erg'], 'Bike': ['cycle', 'cycling'], 'SkiErg': ['ski erg', 'ski'], 'Rowing Machine': ['row', 'rowing', 'row erg', 'rower', 'c2 row'],
  'Run': ['running', 'shuttle run', 'treadmill run', 'sprint'], 'Double-Unders': ['double under', 'dubs'], 'Single-Unders': ['single under', 'single skip'], 'Jump Rope': ['skipping', 'skipping rope'],
  'Burpee': ['bar facing burpee', 'burpee over bar', 'burpee over the bar', 'lateral burpee'], 'Burpee Box Jump-Over': ['burpee box jump over', 'burpee box jump'], 'Burpee Broad Jump': [], 'Burpee Pull-Up': [],
  'Box Jump': [], 'Box Jump-Over': ['box jump over'], 'Toes-to-Bar': ['toe to bar', 't2b', 'ttb', 'toes to bar'], 'Knees-to-Elbow': ['knee to elbow', 'hanging knee raise', 'knee raise'],
  'Sit-Up': ['abmat sit up', 'ghd sit up', 'situp'], 'V-Up': ['v up', 'tuck up'], 'Hollow Hold': ['hollow body hold', 'hollow rock'], 'Handstand Push-Up': ['hspu', 'strict handstand push up', 'pike push up'], 'Handstand Walk': ['handstand hold'], 'Wall Walk': [],
  'Rope Climb': ['legless rope climb'], 'Sled Pull': ['sled drag'], 'Ball Slam': ['slam ball', 'med ball slam'], 'Mountain Climber': [], 'Jumping Jack': [], 'Wall Sit': [], 'Dead Hang': ['bar hang'], 'Broad Jump': [], 'Tyre Flip': ['tire flip'],
};

export const HAND_NAMES = Object.keys(BY_HAND);

const SHORT = { db: 'dumbbell', dbs: 'dumbbell', kb: 'kettlebell', kbs: 'kettlebell', bb: 'barbell', oh: 'overhead', alt: 'alternating', sa: 'single arm', bss: 'bulgarian split squat', ghd: 'ghd', dus: 'double under', du: 'double under' };

/* "Wall-Ball Shots" → ['wall','ball','shot'], so spelling and plurals do not matter. */
function words(text) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9|/]+/g, ' ').trim().split(' ').filter(Boolean)
    .flatMap((w) => (SHORT[w] || w).split(' '))
    .map((w) => (/^[a-z]+$/.test(w) && w.length > 2 ? w.replace(/ies$/, 'y').replace(/(sh|ss|ch|x)es$/, '$1').replace(/([^s])s$/, '$1') : w));
}

const KNOWN = new Map();     // joined words → { name, id }
{
  const add = (text, to) => { const k = words(text).join(''); if (!KNOWN.has(k)) KNOWN.set(k, to); };
  const entry = (name) => { const e = BY_NAME[name.toLowerCase()]; return { name: e.name, id: e.cameraCoached ? e.id : null }; };
  for (const e of CATALOG) if (e.name !== 'Other') add(e.name, entry(e.name));
  for (const [name, list] of Object.entries(SAME)) for (const a of list) add(a, entry(name));
  for (const [name, list] of Object.entries(BY_HAND)) for (const a of [name, ...list]) add(a, { name, id: null });
}
const LONG = [...KNOWN.keys()].filter((k) => k.length >= 9);

/* Do two words differ by at most one letter? A picture is sometimes misread. */
function nearly(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.length >= b.length ? a.slice(i + 1) : a.slice(i), y = b.length >= a.length ? b.slice(i + 1) : b.slice(i);
  return x === y;
}
function lookup(key) {
  if (KNOWN.has(key)) return KNOWN.get(key);
  if (key.length < 9) return null;
  const near = LONG.find((k) => nearly(k, key));
  return near ? KNOWN.get(near) : null;
}

/* Every movement in a piece of text, in order, with the number written before it. */
export function movementsIn(text) {
  const w = words(text), out = [];
  for (let i = 0; i < w.length; i++) {
    for (let n = Math.min(8, w.length - i); n > 0; n--) {
      const part = w.slice(i, i + n);
      if (part.includes('|') || !/^[a-z]/.test(part[0])) continue;
      const hit = lookup(part.join(''));
      if (!hit) continue;
      const before = w.slice(Math.max(0, i - 3), i).join(' ');
      const m = before.match(/(\d+)(?:\/\d+)? ?(cal|calorie|m|km|meter|metre|sec|second|min|minute|rep)?$/);
      const unit = m && ({ calorie: 'cal', meter: 'm', metre: 'm', second: 'sec', minute: 'min', rep: 'reps' }[m[2]] || m[2] || 'reps');
      out.push({ ...hit, count: m ? `${m[1]} ${unit}` : '' });
      i += n - 1;
      break;
    }
  }
  return out;
}

/* How the piece is meant to be done: "10 min AMRAP", "21-15-9", "5 × 5". */
export function schemeIn(text) {
  const t = text.toLowerCase(), found = [];
  const get = (re, f) => { const m = t.match(re); if (m) found.push(f(m)); return !!m; };
  get(/(\d+)\s*-?\s*min(?:ute)?s?\.?\s*(amrap|emom|cap)/, (m) => `${m[1]} min ${m[2] === 'cap' ? 'cap' : m[2].toUpperCase()}`)
    || get(/(amrap|emom)\s*(?:in\s*)?(\d+)/, (m) => `${m[2]} min ${m[1].toUpperCase()}`) || get(/\b(amrap|emom)\b/, (m) => m[1].toUpperCase());
  get(/(\d+)\s*[x×]\s*(\d+)(?!\s*m\b)/, (m) => `${m[1]} × ${m[2]}`) || get(/(\d+)\s*sets?\s*(?:of|x)\s*(\d+)/, (m) => `${m[1]} × ${m[2]}`)
    || get(/\b(\d+(?:\s?-\s?\d+){2,})\b/, (m) => m[1].replace(/\s/g, '')) || get(/(\d+)\s*sets?\b/, (m) => `${m[1]} sets`);
  get(/(\d+)\s*(?:rounds?|rft)\b/, (m) => `${m[1]} rounds`);
  if (/for time|\brft\b/.test(t)) found.push('for time');
  return found.join(', ');
}

/* Buttons, menus and the phone's own status bar. Not part of the workout. */
const NOISE = /^(today|tomorrow|timeline|feed)$|timeline\s+feed|water cooler|questions about today|post a message|leave a comment|show (full|less)|wifi|^\W*(mon|tue|wed|thu|fri|sat|sun)\b.*\b(mon|tue|wed|thu|fri|sat|sun)\b|^share\?/i;
const BUTTONS = /log\s*result|leader\s*board/i;
const tidy = (l) => l.replace(/^(?:\S*[^\w\s("'&.,:+/-]\S*\s+)+/, '').replace(/^[^\w("']+/, '').replace(/\s+/g, ' ').trim();
const wordy = (l) => (l.match(/[a-z]{3,}/gi) || []).length > 0;

const HEADING = /^(intro|warm.?up|cool.?down|rest|stretch(ing)?|mobility|strength|skill|metcon|wod|workout|conditioning|accessor(y|ies)|finisher|notes?|part \w)\b.{0,24}$/i;

const DATE = /^(mon|tues|wednes|thurs|fri|satur|sun)day\b.{0,24}$|^\d{1,2} \w+( \d{4})?$/i;

/* Put sentences back together that the screen broke over two lines. */
function unwrap(lines) {
  const out = []; let last = '';
  for (const l of lines) {
    const goesOn = out.length && !/^\d/.test(l) && (last.length >= 34 || /(,|-|&|\b(and|of|with|or|the|a))$/i.test(last) || /^[a-z]/.test(l));
    if (goesOn) out[out.length - 1] += ` ${l}`; else out.push(l);
    last = l;
  }
  return out;
}

/* Text of one or more screenshots → the classes on them.
 * [{ title, items: [{ name, id, note }], unknown: [text] }] */
export function readWorkout(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const blocks = [{ title: '', parts: [] }];
  const now = () => blocks[blocks.length - 1];
  for (const raw of lines) {
    if (BUTTONS.test(raw)) {
      // The class name sits right above its buttons.
      const last = now().parts.pop();
      const title = last?.lines.pop() || '';
      if (last?.lines.length) now().parts.push(last);
      if (blocks.some((b) => title && b.title === title)) { blocks.push(blocks.splice(blocks.findIndex((b) => b.title === title), 1)[0]); continue; }  // two overlapping pictures
      blocks.push({ title, parts: [] });
      continue;
    }
    if (NOISE.test(raw)) continue;
    const m = raw.match(/^\W{0,2}([A-J])\s?[.):]\s*(.+)$/);
    const line = (m ? m[2] : tidy(raw)).replace(/\b(\d\d)(\d\d)-(\d{1,2})\b/g, (all, a, b, c) => (+a > +b && +b > +c ? `${a}-${b}-${c}` : all));   // a lost dash: 2115-9
    if (!line || !(wordy(line) || /\d/.test(line))) continue;
    if (m) now().parts.push({ letter: m[1], lines: [line] });
    else if (now().parts.length) now().parts[now().parts.length - 1].lines.push(line);
    else now().parts.push({ letter: '', lines: [line] });
  }
  const out = [];
  for (const b of blocks) {
    const items = [], unknown = [];
    for (const p of b.parts) {
      let carry = '', lone = [];           // "5 rounds for time" above a list counts for the lines below it
      for (const s of unwrap(p.lines)) {
        const found = movementsIn(s), own = schemeIn(s);
        if (!found.length) {
          if (lone.length && own && !/[a-z]{4,}/i.test(s.replace(/sets?|reps?/gi, ''))) { for (const x of lone) x.note = [p.letter, own].filter(Boolean).join(' · '); }   // "Front Squat", then "5-5-3-3-1" below it
          else if (own || HEADING.test(s)) carry = own;
          else if (wordy(s) && !DATE.test(s)) unknown.push(`${p.letter ? `${p.letter}. ` : ''}${s}`.slice(0, 140));
          lone = [];
          continue;
        }
        lone = [];
        if (/AMRAP|EMOM|round|time|cap/.test(own)) carry = own;
        const scheme = own || carry;
        for (const f of found) {
          const note = [p.letter, scheme, f.count && !(own && own.includes(f.count.split(' ')[0])) ? f.count : ''].filter(Boolean).join(' · ');
          if (items.some((x) => x.name === f.name && x.note === note)) continue;
          items.push({ name: f.name, id: f.id, note });
          if (!own && !f.count) lone.push(items[items.length - 1]);
        }
      }
    }
    if (items.length || (b.title && unknown.length)) out.push({ title: tidy(b.title), items, unknown });
  }
  return out;
}
