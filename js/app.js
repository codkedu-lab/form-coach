/* app.js — screens, navigation and the live coaching loop. */

import { CATALOG, BY_ID, BY_NAME, ALL_NAMES, COACHED, search, checksFor } from './catalog.js';
import { Analyzer } from './analyzer.js';
import { PoseEngine, MODELS } from './pose.js';
import { Coach } from './coach.js';
import { SKELETON } from './geom.js';
import * as store from './store.js';
import * as planner from './planner.js';
import { AREAS, CAM } from './patterns.js';
import { SCIENCE, SURE } from './science.js';
import * as charts from './charts.js';
import * as stats from './stats.js';
import { Recorder, saveVideo } from './recorder.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TABS = ['home', 'plan', 'train', 'log', 'progress', 'settings'];
const VIEW_WORD = { side: 'Side-on', front: 'Facing you', back: 'From behind' };

const pose = new PoseEngine();
const coach = new Coach(() => store.settings());

const recorder = new Recorder();
coach.onSay = (t) => { if (!/^\d+$/.test(t)) recorder.say(t); };   // the rep count is already on screen

const session = {
  video: null, videoSaved: true, clip: 0,
  entry: null, analyzer: null, running: false, rafId: null,
  facing: 'user', wakeLock: null, shownCue: '', filter: 'all',
  weight: null, rir: null, guideText: '', guideSince: 0, guideSaid: 0,
};

/* ===================== navigation ===================== */

function show(tab) {
  if (!TABS.includes(tab)) tab = 'home';
  if (session.running && tab !== 'train') stopLive(false);
  for (const t of TABS) $(`view-${t}`).classList.toggle('active', t === tab);
  for (const a of document.querySelectorAll('.tabs a')) a.classList.toggle('on', a.dataset.tab === tab);
  window.scrollTo(0, 0);
  ({ home: renderHome, plan: renderPlan, log: renderLog, progress: renderProgress, settings: renderSettings,
     train: () => trainStep('choose') }[tab] || (() => {}))();
}
function route() { show((location.hash || '#home').slice(1).split('?')[0]); }

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ===================== camera-position diagram ===================== */
/* A tiny picture is worth more than a sentence when you are stood in a gym. */
function diagram(view) {
  const phone = '<rect x="4" y="30" width="13" height="22" rx="2.5" class="d-phone"/>'
              + '<circle cx="10.5" cy="41" r="2.6" class="d-lens"/>';
  const body = (kind) => {
    if (kind === 'side') {
      return '<circle cx="56" cy="22" r="7" class="d-body"/>'
           + '<path d="M56 29 L56 46 M56 46 L52 60 M56 46 L61 60 M56 34 L63 40" class="d-limb"/>';
    }
    if (kind === 'front') {
      return '<circle cx="56" cy="22" r="7" class="d-body"/>'
           + '<path d="M56 29 L56 46 M56 46 L49 60 M56 46 L63 60 M56 33 L46 40 M56 33 L66 40" class="d-limb"/>'
           + '<circle cx="53" cy="21" r="1.2" class="d-face"/><circle cx="59" cy="21" r="1.2" class="d-face"/>';
    }
    return '<circle cx="56" cy="22" r="7" class="d-body"/>'
         + '<path d="M56 29 L56 46 M56 46 L49 60 M56 46 L63 60 M56 33 L46 40 M56 33 L66 40" class="d-limb"/>'
         + '<path d="M51 26 Q56 30 61 26" class="d-limb"/>';
  };
  const arrow = '<path d="M20 41 L38 41" class="d-ray"/><path d="M38 41 l-5 -3 l0 6 z" class="d-rayhead"/>';
  return `<svg viewBox="0 0 74 66" class="camsvg" role="img" aria-label="Camera position: ${esc(view)}">
    ${phone}${arrow}${body(view)}</svg>`;
}

/* ===================== home ===================== */

function weekNow() {
  const s = store.settings();
  return { s, sum: store.weekSummary(store.weekStart(store.todayISO())) };
}

function renderRings(into) {
  const { s, sum } = weekNow();
  into.innerHTML = charts.ring(sum.sets, s.weeklySetsTarget, 'Sets', 'this week')
                 + charts.ring(sum.days, s.weeklyDaysTarget, 'Days', 'this week');
}

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches
      || window.navigator.standalone === true;
}
function isIOS() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function renderInstallHint() {
  const el = $('home-install');
  let dismissed = false;
  try { dismissed = localStorage.getItem('aptrainer.installHidden') === '1'; } catch { /* ignore */ }
  if (isStandalone() || dismissed) { el.hidden = true; return; }
  el.hidden = false;
  el.className = 'card install';
  el.innerHTML = `<button class="card-x" id="install-x" aria-label="Hide">✕</button>
    <h3>Put this on your home screen</h3>
    <p class="hint" style="margin-bottom:4px">It then opens full screen like a normal app, and works with no internet.</p>
    ${isIOS()
      ? `<ol><li>Tap the <strong>Share</strong> button at the bottom of Safari.</li>
           <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
           <li>Tap <strong>Add</strong>.</li></ol>
         <p class="hint" style="margin:10px 0 0">On iPhone this must be done in <strong>Safari</strong>.</p>`
      : `<ol><li>Tap the <strong>⋮</strong> menu at the top right of Chrome.</li>
           <li>Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.</li>
           <li>Tap <strong>Install</strong>.</li></ol>`}`;
  $('install-x').addEventListener('click', () => {
    try { localStorage.setItem('aptrainer.installHidden', '1'); } catch { /* ignore */ }
    el.hidden = true;
  });
}

/* Your own most-trained movements float to the top of the home screen. */
function favourites(n = 4) {
  const counts = new Map();
  for (const s of store.load().sessions) counts.set(s.exerciseId, (counts.get(s.exerciseId) || 0) + 1);
  const mine = [...counts.entries()].sort((a, b) => b[1] - a[1])
    .map(([id]) => BY_ID[id]).filter(Boolean);
  const defaults = ['back-squat', 'deadlift', 'barbell-bench-press', 'pull-up']
    .map((id) => BY_ID[id]).filter(Boolean);
  const out = [];
  for (const e of [...mine, ...defaults]) {
    if (out.length >= n) break;
    if (!out.includes(e)) out.push(e);
  }
  return out;
}

function renderHome() {
  plan();
  renderRings($('home-rings'));
  renderInstallHint();
  const c = planner.current(plan(), today());
  store.save();
  $('home-plan').innerHTML = `<h3>${c.finished ? 'Done today' : 'Today’s workout'}: ${esc(c.session.title)}</h3>
    <p class="hint">${c.session.items.map((it) => esc(it.name)).join(' · ')}</p>
    <button class="btn ${c.finished ? 'ghost' : 'primary'}" data-goto="plan" style="width:100%">${c.finished ? 'See my program' : `Start · about ${c.session.minutes} min`}</button>`;
  const setsToday = store.setsOn(today());
  const streak = store.streakDays();
  const { sum } = weekNow();
  $('home-today').innerHTML = `
    <h3>Today</h3>
    <p class="big">${setsToday === 0
      ? 'Nothing logged yet. One set is better than none.'
      : `${setsToday} set${setsToday === 1 ? '' : 's'} done.`}</p>
    <p class="hint" style="margin:0">
      Streak: <strong>${streak} day${streak === 1 ? '' : 's'}</strong>
      &nbsp;·&nbsp; This week: ${sum.sets} sets over ${sum.days} day${sum.days === 1 ? '' : 's'}
      ${sum.avgScore != null ? `&nbsp;·&nbsp; Form ${sum.avgScore}/100` : ''}</p>`;

  $('home-exercises').innerHTML = favourites(4).map(exCard).join('')
    + `<button class="ex" data-goto="train"><span class="ex-name">All movements →</span>
        <span class="ex-meta">${COACHED.length} the camera can coach</span></button>`
    + `<button class="ex" data-goto="log"><span class="ex-name">Log a lift →</span>
        <span class="ex-meta">weight, reps and sets</span></button>`;

  const recent = store.allEntries().slice(0, 6);
  $('home-recent').innerHTML = recent.length
    ? recent.map(entryRow).join('') : '<p class="empty">Your sets will appear here.</p>';
}

function exCard(e) {
  return `<button class="ex" data-ex="${esc(e.id)}">
    <span class="ex-name">${esc(e.name)}</span>
    <span class="ex-meta">${esc(e.group)} · <span class="ex-view">${esc(VIEW_WORD[e.view] || 'log only')}</span></span>
  </button>`;
}

const scoreClass = (n) => (n >= 80 ? 'good' : n >= 65 ? 'ok' : 'poor');

function entryRow(e) {
  if (e.kind === 'lift') {
    const w = e.weight ? `${e.weight} ${esc(e.unit || 'kg')}` : 'bodyweight';
    return `<div class="item"><div class="item-main">
        <div class="item-title">${esc(e.name)}</div>
        <div class="item-sub">${esc(e.date)} · ${w} × ${esc(e.reps)} × ${esc(e.sets)} set${e.sets === 1 ? '' : 's'}${e.note ? ` · ${esc(e.note)}` : ''}</div>
      </div><div class="item-right"><span class="pill ok">logged</span></div></div>`;
  }
  const detail = e.holdSec ? `${e.holdSec}s hold` : `${e.weight ? `${e.weight} ${e.unit} × ` : ''}${e.reps} rep${e.reps === 1 ? '' : 's'}`;
  return `<div class="item"><div class="item-main">
      <div class="item-title">${esc(e.name)}</div>
      <div class="item-sub">${esc(e.date)} · ${detail} · camera</div>
    </div><div class="item-right">${e.avgScore != null
      ? `<span class="pill ${scoreClass(e.avgScore)}">${e.avgScore}</span>` : ''}</div></div>`;
}

/* ===================== choosing an exercise ===================== */

const FILTERS = [
  ['all', 'All'], ['Legs', 'Legs'], ['Hinge', 'Hinge'], ['Glutes', 'Glutes'],
  ['Chest', 'Chest'], ['Back', 'Back'], ['Shoulders', 'Shoulders'], ['Arms', 'Arms'],
  ['Power', 'Power'], ['Core', 'Core'], ['Carry', 'Carry'], ['Other', 'Log only'],
];

function renderChoose() {
  $('ex-filters').innerHTML = FILTERS.map(([k, label]) =>
    `<button class="chip ${session.filter === k ? 'on' : ''}" data-filter="${esc(k)}">${esc(label)}</button>`).join('');
  const q = $('ex-search').value;
  let list = search(q);
  if (session.filter !== 'all') list = list.filter((e) => e.group === session.filter);
  $('train-exercises').innerHTML = list.length
    ? list.map((e) => `<button class="exrow ${e.cameraCoached ? '' : 'logonly'}" data-ex="${esc(e.id)}">
        <span class="exrow-main">
          <span class="exrow-name">${esc(e.name)}</span>
          <span class="exrow-meta">${esc(e.group)}${e.cameraCoached
            ? ` · ${esc(e.pattern.name)}` : ' · log only, with written advice'}</span>
        </span>
        <span class="exrow-view">${e.cameraCoached ? esc(VIEW_WORD[e.view]) : '✎'}</span>
      </button>`).join('')
    : `<p class="empty">Nothing matches “${esc(q)}”. Log it by hand in the Log tab — it still counts.</p>`;
}

function chooseExercise(id) {
  const e = BY_ID[id];
  if (!e) return;
  session.entry = e;
  // Not location.hash: that would fire a second render and jump back to the list.
  if (location.hash !== '#train') history.pushState(null, '', '#train');
  show('train');

  $('setup-name').textContent = e.name;
  $('setup-status').textContent = '';
  $('setup-status').className = 'status';

  const a = adviceFor(e);
  session.weight = a.weight ?? null;
  $('setup-load').hidden = false;
  $('setup-load').innerHTML = `<h3>${a.seconds ? 'Hold for' : a.weight == null ? 'First time' : 'Suggested weight'}: <span class="act-${a.action}">${esc(loadText(a))}</span></h3>
    <p class="big">${a.seconds ? '' : `${a.target.lo}–${a.target.hi} reps, ${a.target.rir ? `stop with about ${a.target.rir} left in you.` : 'as many as you can with good form.'}`}</p>
    <p class="hint">${esc(a.why)}</p>${a.seconds || !e.cameraCoached ? '' : weightField('setup-weight', a.weight)}`;

  if (!e.cameraCoached) {
    $('setup-pattern').textContent = 'The camera cannot judge this one honestly.';
    $('setup-viewname').textContent = 'Log this one by hand';
    $('setup-text').textContent = 'Either you are lying down, supported by a machine, or the weight hides the joints I would need to measure. Rather than guess, here is the technique that matters.';
    $('setup-diagram').innerHTML = '';
    $('setup-why').textContent = '';
    $('setup-brief').innerHTML = briefHTML(e, true);
    $('setup-note').hidden = true;
    $('setup-start').textContent = 'Log a set instead';
    $('setup-rec').hidden = true;
    trainStep('setup');
    return;
  }

  const c = e.pattern.camera;
  $('setup-pattern').textContent = `${e.pattern.name} · ${e.group}`;
  $('setup-viewname').textContent = `Stand ${e.view === 'side' ? 'side-on' : e.view === 'front' ? 'facing the phone' : 'with your back to the phone'}`;
  const own = e.view === c.best ? c : CAM[e.view];   // some exercises need a different view from the rest of their family
  $('setup-text').textContent = own.where;
  $('setup-diagram').innerHTML = diagram(e.view);
  $('setup-why').textContent = own.why;
  $('setup-brief').innerHTML = briefHTML(e, false);
  const notes = [e.note, e.pattern.realVideo ? null : 'This movement was only tested on photos of real people, not video. Expect some wrong calls, and trust your own feeling first.'].filter(Boolean);
  if (notes.length) { $('setup-note').hidden = false; $('setup-note').innerHTML = `<strong>Worth knowing.</strong> ${notes.map((n) => `<p style="margin:6px 0 0">${esc(n)}</p>`).join('')}`; }
  else $('setup-note').hidden = true;
  $('setup-start').textContent = 'Start camera';
  $('setup-rec').hidden = !Recorder.supported();
  $('rec-auto').checked = !!store.settings().recordAuto;
  trainStep('setup');
}

function briefHTML(e, logOnly) {
  const quads = plan().profile.legs === 'quads' ? { squat: ['For more quads: heels on small plates or lifting shoes, chest tall, knees forward over your toes.'], lunge: ['For more quads: stay upright, take a shorter step and let the front knee travel forward.'],
    deadlift: [/trap/i.test(e.name) ? 'For more legs: start with your hips a little lower and your chest up, then push the floor away.' : 'A deadlift is always mostly hips and back. For more legs, use the trap bar.'] }[e.patternId] || [] : [];
  const points = [...quads, ...(e.pattern?.brief || []), ...e.tips];
  if (!points.length) return '<h3>Technique</h3><p class="hint" style="margin:0">No specific notes for this one.</p>';
  const watching = e.cameraCoached
    ? checksFor(e, e.view).filter((c) => c.severity !== 'tip').map((c) => c.cue)
    : [];
  return `<h3>How to do it well</h3>
    <ol class="brief">${points.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
    ${watching.length ? `<p class="hint" style="margin:12px 0 0"><strong>I will be watching for:</strong> ${
      watching.map((w) => esc(w.toLowerCase())).join(' · ')}</p>` : ''}
    ${logOnly ? '' : ''}`;
}

function trainStep(step) {
  for (const s of ['choose', 'setup', 'live', 'result']) $(`train-${s}`).hidden = s !== step;
  if (step === 'choose') renderChoose();
}

/* ===================== the live session ===================== */

async function startLive() {
  const e = session.entry;
  if (!e) return;
  if (!e.cameraCoached) { prefillLog(e.name); return; }
  if ($('setup-weight')) session.weight = readWeight('setup-weight');

  const st = $('setup-status');
  const btn = $('setup-start');
  btn.disabled = true;
  coach.unlock();                       // must happen inside the tap, for iPhone

  try {
    st.className = 'status';
    st.textContent = 'Loading the movement model… the first time can take a moment.';
    await pose.init((msg) => { if (msg) st.textContent = msg; }, store.settings().model || 'accurate');
    st.textContent = 'Asking for the camera…';
    trainStep('live');
    await pose.startCamera($('cam'), session.facing);
  } catch (err) {
    trainStep('setup');
    btn.disabled = false;
    st.className = 'status err';
    const n = err && err.name;
    st.textContent =
      (n === 'NotAllowedError' || n === 'SecurityError')
        ? 'Camera permission was refused. Allow camera access for this site in your browser settings, then try again.'
      : (n === 'NotFoundError' || n === 'OverconstrainedError') ? 'No camera was found on this device.'
      : (err && err.message === 'NO_CAMERA_API') ? 'This browser cannot reach the camera. Open the app over https in Safari or Chrome.'
      : `Could not start: ${esc(n || err)}. Reload and try again.`;
    return;
  }

  btn.disabled = false;
  st.textContent = '';
  session.analyzer = new Analyzer(e);
  session.running = true;
  session.shownCue = '';
  coach.reset();

  $('hud-name').textContent = e.name;
  $('hud-count').textContent = '0';
  $('hud-countsub').textContent = e.pattern.type === 'hold' ? 'seconds' : 'reps';
  $('hud-score').textContent = '—';
  $('danger-frame').hidden = true;
  document.querySelector('.stage').classList.toggle(
    'mirror', session.facing === 'user' && store.settings().mirror !== false);

  session.guideSaid = performance.now();
  coach.say(`${e.name}. ${e.view === 'side' ? 'Stand side-on' : e.view === 'front' ? 'Face the phone' : 'Turn your back to the phone'}, and hold still when you are ready.`);
  await requestWakeLock();
  loop();
  if (store.settings().recordAuto) startRecording();
}

async function requestWakeLock() {
  try { if ('wakeLock' in navigator) session.wakeLock = await navigator.wakeLock.request('screen'); }
  catch { /* not critical */ }
}
function releaseWakeLock() {
  try { session.wakeLock?.release(); } catch { /* ignore */ }
  session.wakeLock = null;
}

/* You are standing three metres from the screen, so setup advice is spoken too:
 * once it has been true for two seconds, then every nine. */
function speakGuidance(guidance, now) {
  const text = guidance ? guidance.text.split(/(?<=[.…])\s/)[0] : '';
  if (text !== session.guideText) { session.guideText = text; session.guideSince = now; return; }
  if (!text || now - session.guideSince < 2000 || now - session.guideSaid < 9000) return;
  session.guideSaid = now;
  coach.say(text);
}

function loop() {
  if (!session.running) return;
  session.rafId = requestAnimationFrame(loop);

  const video = $('cam');
  const e = session.entry;
  const now = performance.now();
  // Finding your joints takes a moment. Keep the exact picture they were found in,
  // so the skeleton in a recording sits on the body and does not trail behind it.
  const shot = recorder.active ? recorder.grab(video) : null;
  const lms = pose.detect(shot || video, now);
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 1;
  const state = session.analyzer.update(lms, aspect, now);

  draw(video, state);
  if (recorder.active) $('rec-label').textContent = `${Math.floor(recorder.seconds() / 60)}:${String(recorder.seconds() % 60).padStart(2, '0')}`;

  $('hud-count').textContent = e.pattern.type === 'hold'
    ? String(Math.floor(state.holdMs / 1000)) : String(state.reps);
  $('hud-score').textContent = state.formScore == null ? '—' : String(state.formScore);

  // Is the camera where it should be?
  const chip = $('hud-view');
  const wrongView = state.guidance && state.guidance.level === 'view';
  chip.textContent = state.view && state.view !== 'unclear'
    ? `${VIEW_WORD[state.view] || state.view}${wrongView ? ' ✕' : ' ✓'}` : 'finding you…';
  chip.classList.toggle('bad', !!wrongView);

  const g = $('hud-guidance');
  if (state.guidance) { g.textContent = state.guidance.text; g.hidden = false; }
  else g.hidden = true;
  speakGuidance(state.guidance, now);
  if (state.started) coach.say(e.pattern.type === 'hold' ? 'Go. Hold it there.' : 'Go.', { interrupt: true });

  // The live correction: worst problem wins, and a dangerous one shouts.
  const cueEl = $('hud-cue');
  const top = state.activeFaults[0];
  if (state.ok && top) {
    if (session.shownCue !== top.id) { cueEl.textContent = top.cue; session.shownCue = top.id; }
    cueEl.hidden = false;
    cueEl.className = `hud-cue sev-${top.severity}`;
    $('danger-frame').hidden = top.severity !== 'danger';
    if (top.severity === 'danger') {
      coach.cue(top.id, top.cue, { interrupt: true, urgent: true });
    } else if (top.severity === 'fault') {
      coach.cue(top.id, top.cue);
    }
  } else {
    cueEl.hidden = true;
    $('danger-frame').hidden = true;
    session.shownCue = '';
  }

  recorder.frame((ctx, w, h) => paint(ctx, w, h, video, state, shot), {
    name: e.name, date: today(), count: $('hud-count').textContent, countLabel: $('hud-countsub').textContent,
    score: $('hud-score').textContent, cue: state.ok && top ? { text: top.cue, severity: top.severity } : null,
  });

  if (state.newRep) {
    const r = state.newRep;
    const worst = r.faults[0];
    if (worst && worst.severity !== 'tip') coach.cue(worst.id, worst.cue, { interrupt: worst.severity === 'danger' });
    else if (r.score >= 85) coach.count(r.index);
  }
}

/* Draw the camera picture (optional) and the skeleton to fill a w × h area. The
 * screen and the recording use the same code, so they can never disagree. */
function paint(ctx, w, h, video, state, picture) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) return;
  const scale = Math.max(w / vw, h / vh);
  const ox = (w - vw * scale) / 2, oy = (h - vh * scale) / 2;
  const mirrored = document.querySelector('.stage').classList.contains('mirror');
  if (picture) {
    ctx.save();
    if (mirrored) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(picture, ox, oy, vw * scale, vh * scale);
    ctx.restore();
  }
  if (!state.raw) return;
  const X = (nx) => { const px = ox + nx * vw * scale; return mirrored ? w - px : px; };
  const Y = (ny) => oy + ny * vh * scale;
  const worst = state.activeFaults[0];
  const colour = !state.ok ? 'rgba(255,255,255,.45)'
    : worst?.severity === 'danger' ? '#ff5c5c' : worst ? '#ffb020' : '#38e07b';
  const size = w / 410;
  const seen = (p) => p && (p.visibility ?? 1) >= 0.4;

  ctx.lineWidth = 4 * size; ctx.strokeStyle = colour; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b] of SKELETON) {
    const pa = state.raw[a], pb = state.raw[b];
    if (!seen(pa) || !seen(pb)) continue;
    ctx.moveTo(X(pa.x), Y(pa.y)); ctx.lineTo(X(pb.x), Y(pb.y));
  }
  ctx.stroke();
  ctx.fillStyle = colour;
  for (let i = 11; i < 33; i++) {
    const p = state.raw[i];
    if (!seen(p)) continue;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 4.5 * size, 0, Math.PI * 2); ctx.fill();
  }
}

function draw(video, state) {
  const cv = $('overlay');
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  paint(ctx, w, h, video, state, null);
}

/* ===================== recording ===================== */

async function startRecording() {
  if (recorder.active || !session.running) return;
  if (!Recorder.supported()) { toast('This browser cannot record. Update your phone, or use Safari or Chrome.'); return; }
  const box = $('overlay');
  try {
    await recorder.start(box.clientHeight / box.clientWidth, !!store.settings().recordSound, () => { toast('Stopped at 10 minutes'); stopRecording(); });
  } catch { toast('Recording could not start on this phone.'); return; }
  $('btn-rec').classList.add('on'); $('btn-rec').setAttribute('aria-pressed', 'true');
}

async function stopRecording() {
  if (!recorder.active) return;
  $('btn-rec').classList.remove('on'); $('btn-rec').setAttribute('aria-pressed', 'false');
  $('rec-label').textContent = 'Record';
  const name = session.entry.name.replace(/[^A-Za-z0-9]+/g, '-');
  const blob = await recorder.stop();
  if (!blob) { toast('The recording came out empty.'); return; }
  const stamp = new Date().toTimeString().slice(0, 5).replace(':', '');
  const file = new File([blob], `FormCoach-${name}-${today()}-${stamp}.${/webm/.test(blob.type) ? 'webm' : 'mp4'}`, { type: blob.type });
  dropVideo();
  session.video = { file, url: URL.createObjectURL(blob) }; session.videoSaved = false;
  if (session.running) toast('Recording stopped. You can save it after the set.');
  showVideo();
}

function dropVideo() {
  if (session.video) URL.revokeObjectURL(session.video.url);
  session.video = null; session.videoSaved = true; $('result-video').hidden = true; $('result-video').innerHTML = '';
}

function showVideo() {
  const box = $('result-video');
  box.hidden = !session.video;
  if (!session.video) return;
  const mb = (session.video.file.size / 1e6).toFixed(1);
  box.innerHTML = `<h3>Your video</h3><video controls playsinline preload="metadata" src="${session.video.url}"></video>
    <button class="btn primary" id="video-save" style="width:100%;margin-top:10px">Save to my phone · ${mb} MB</button>
    <p class="hint" id="video-help" style="margin:10px 0 0">${isIOS() ? 'In the list that opens, tap <strong>Save Video</strong>. It goes to Photos.' : 'It is saved in Downloads and shows up in your Gallery.'}</p>`;
}

async function keepVideo() {
  const how = await saveVideo(session.video.file, isIOS());
  if (how === 'cancelled') return;
  session.videoSaved = true;
  toast(how === 'shared' ? 'Done. Check your Photos.' : 'Saved to Downloads');
}

/* Leaving with an unsaved video needs a second tap. */
function mayLeave() {
  if (session.videoSaved) return true;
  session.videoSaved = true;
  toast('Your video is not saved yet. Tap again to leave without it.');
  $('result-video').scrollIntoView({ behavior: 'smooth', block: 'center' });
  return false;
}

function stopLive(toResult = true) {
  stopRecording();
  session.running = false;
  if (session.rafId) cancelAnimationFrame(session.rafId);
  session.rafId = null;
  pose.stopCamera();
  coach.stop();
  releaseWakeLock();
  session.analyzer?.finish();
  const v = $('cam'); if (v) v.srcObject = null;
  if (toResult) showResult(); else trainStep('choose');
}

/* ===================== the set summary ===================== */

function currentSummary() {
  const a = session.analyzer, e = session.entry;
  if (!a || !e) return null;
  const faults = {};
  for (const f of a.coaching()) faults[f.id] = f.unit === 's' ? 1 : f.count;
  const hold = e.pattern.type === 'hold';
  return {
    exerciseId: e.id, name: e.name, mode: 'camera', pattern: e.patternId,
    type: e.pattern.type, view: a.viewSeen,
    reps: hold ? 0 : a.reps,
    holdSec: hold ? Math.round(a.holdMs / 1000) : 0,
    sets: 1,
    avgScore: hold ? (a.holdTotal > 0 ? Math.round((a.holdGood / a.holdTotal) * 100) : null)
                   : a.averageScore(),
    faults, posture: a.posture(), quad: hold ? null : a.quadLean(),
    weight: hold ? null : session.weight, unit: store.settings().unit, rir: session.rir,
    repLog: a.repLog.map((r) => ({ score: r.score, depth: r.depth, danger: r.faults.some((f) => f.severity === 'danger') })),
  };
}

function showResult() {
  const sum = currentSummary();
  const e = session.entry;
  trainStep('result');
  if (!sum) { $('result-head').innerHTML = '<p>Nothing recorded.</p>'; return; }
  const hold = e.pattern.type === 'hold';
  const main = hold ? `${sum.holdSec}` : `${sum.reps}`;

  $('result-head').innerHTML = `
    <div class="result-split">
      <div><div class="result-big">${esc(main)}</div><div class="result-label">${hold ? 'seconds held' : 'reps'}</div></div>
      <div><div class="result-big">${sum.avgScore == null ? '—' : esc(sum.avgScore)}</div>
           <div class="result-label">form score</div></div>
    </div>
    <p class="hint" style="margin-top:12px">${esc(e.name)}${sum.view ? ` · filmed ${esc((VIEW_WORD[sum.view] || sum.view).toLowerCase())}` : ''}</p>`;

  session.rir = null;
  $('result-load').innerHTML = hold ? '' : `<h3>Check the numbers</h3>
    <label for="result-repcount">Reps <span class="opt">change it if I counted wrong</span></label>
    <input type="number" id="result-repcount" inputmode="numeric" min="0" step="1" value="${sum.reps}">${weightField('result-weight', session.weight)}
    <p class="lab">How many more reps could you have done?</p>
    <div class="rir" id="result-rir">${['0', '1', '2', '3', '4+'].map((t, i) => `<button type="button" class="chip" data-rir="${i}">${t}</button>`).join('')}</div>
    <p class="hint" style="margin:10px 0 0">I use both to pick your next weight.</p>`;
  $('result-load').hidden = hold;
  $('result-posture').innerHTML = `<h3>Posture score</h3>${postureBars(sum.posture)}
    ${e.pattern.realVideo ? '' : '<p class="hint" style="margin:10px 0 0">Still learning: this movement was only tested on photos of real people, not video. Trust your own feeling first.</p>'}`;
  $('result-posture').hidden = sum.avgScore == null;
  $('result-quad').hidden = sum.quad == null;
  $('result-quad').innerHTML = sum.quad == null ? '' : quadCard(sum.quad);

  const advice = session.analyzer.coaching();
  $('result-faults').innerHTML = advice.length
    ? `<h3>What went wrong</h3>${advice.map((f) =>
        `<div class="fault-item sev-${f.severity}"><span class="fault-n">${esc(f.count)}${f.unit || '×'}</span>
         <span><strong>${esc(f.cue)}</strong>${f.severity === 'danger'
           ? ' <span class="tag-danger">stop and fix</span>' : ''}</span></div>`).join('')}`
    : `<h3>What went wrong</h3><p class="hint" style="margin:0">Nothing flagged. ${
        hold ? 'You held the line.' : 'Every rep was clean.'}</p>`;

  $('result-advice').innerHTML = advice.length
    ? `<h3>How to fix it next set</h3>${advice.slice(0, 3).map((f, i) =>
        `<div class="advice"><div class="advice-n">${i + 1}</div><div>
          <div class="advice-head">${esc(f.cue)}</div>
          <p class="advice-body">${esc(f.fix || '')}</p>
          ${f.approximate ? '<p class="advice-approx">This one is an estimate from your head and shoulder position — a camera cannot see your spine. Treat it as a nudge.</p>' : ''}
        </div></div>`).join('')}`
    : `<h3>Next set</h3><p class="hint" style="margin:0">${hold
        ? 'Add ten seconds, or add load.'
        : 'Add a rep, or add weight. You have earned it.'}</p>`;

  $('result-reps').hidden = !hold && !sum.repLog.length;
  $('result-reps').innerHTML = hold
    ? `<h3>Hold quality</h3><p class="hint" style="margin:0">You held good alignment for ${
        sum.avgScore == null ? 'an unknown share' : `${sum.avgScore}%`} of the time.</p>`
    : `<h3>Rep by rep</h3>` + (sum.repLog.length
        ? `<div class="repdots">${sum.repLog.map((r, i) =>
            `<span class="repdot ${scoreClass(r.score)}" title="Rep ${i + 1}: ${r.score}/100">${r.score}</span>`).join('')}</div>`
        : '<p class="hint" style="margin:0">No complete reps recorded.</p>');

  const check = () => {
    const nothing = hold ? sum.holdSec < 3 : !(parseInt($('result-repcount').value, 10) > 0);
    $('result-save').disabled = nothing;
    $('result-again').disabled = nothing;
  };
  check();
  if (!hold) $('result-repcount').addEventListener('input', check);
}

function saveSet(again) {
  if (!mayLeave()) return;
  if ($('result-weight')) session.weight = readWeight('result-weight');
  const sum = currentSummary();
  if (!sum) return;
  if ($('result-repcount')) sum.reps = Math.min(500, Math.max(0, parseInt($('result-repcount').value, 10) || 0));
  store.addSession(sum);
  markDone(session.entry.id, 1);
  toast(`Saved — ${sum.name}`);
  dropVideo();
  if (again) chooseExercise(session.entry.id);
  else location.hash = planItem(session.entry.id) ? '#plan' : '#home';
}

/* 8 degrees: the point where a squat became quad-led in the one study that
 * measured it (see science.js). */
const QUAD_AT = 8;
function quadCard(q) {
  const wants = plan().profile.legs === 'quads';
  return `<h3>Quads or hips?</h3><p class="big" style="margin:0 0 6px">${q >= QUAD_AT ? 'Quad-led' : q <= -QUAD_AT ? 'Hip-led' : 'Shared between quads and hips'}</p>
    <p class="hint" style="margin:0">At the bottom your shin leaned ${q >= 0 ? `${q}° more` : `${-q}° less`} than your back. ${QUAD_AT}° more or above means the quads lead.${wants && q < QUAD_AT
    ? ' To get there: raise your heels on small plates or wear lifting shoes, keep your chest tall, and let your knees travel forward over your toes.' : ''}</p>`;
}

/* ===================== posture ===================== */

const word = (n) => (n >= 90 ? 'Excellent' : n >= 80 ? 'Good' : n >= 65 ? 'Fair' : 'Needs work');

function postureBars(p, before = {}) {
  return Object.entries(AREAS).map(([a, label]) => {
    const v = p[a];
    if (v == null) return `<div class="pbar off"><span>${esc(label)}</span><span class="pnone">not visible from this angle</span></div>`;
    const d = before[a] == null ? '' : v - before[a];
    const trend = d === '' ? '' : d > 1 ? ` ▲ ${d}` : d < -1 ? ` ▼ ${-d}` : ' =';
    return `<div class="pbar"><span>${esc(label)}</span><b class="${scoreClass(v)}">${v}<small>${trend}</small></b>
      <div class="ptrack"><i class="${scoreClass(v)}" style="width:${Math.max(3, v)}%"></i></div><em>${word(v)}</em></div>`;
  }).join('');
}

/* ===================== program ===================== */

const today = () => store.todayISO();

function plan() {
  const db = store.load();
  // No plan yet, or one from an older version of the app.
  if (!db.plan || !planner.GOALS[db.plan.profile?.goal] || !db.plan.profile.focus) {
    db.plan = { ...planner.newPlan(db.plan ? db.plan.profile : planner.MY_PROFILE, today()), next: db.plan?.next || 0 };
    syncTargets(db.plan); store.save();
  }
  return db.plan;
}
/* The weekly rings follow the program, so the two can never disagree. */
function syncTargets(p) {
  const week = planner.buildWeek(p.profile, 0, p.swaps);
  store.setSetting('weeklyDaysTarget', p.profile.days);
  store.setSetting('weeklySetsTarget', week.reduce((a, d) => a + d.items.reduce((x, it) => x + it.sets, 0), 0));
}
const planItem = (id) => planner.current(plan(), today()).session.items.find((it) => it.id === id);
function markDone(id, sets) { planner.markDone(plan(), today(), id, sets); store.save(); }

function adviceFor(e) {
  const target = planner.targetFor(plan(), today(), e);
  const db = store.load(), unit = store.settings().unit || 'kg';
  return { target, ...(target.unit === 's' ? planner.suggestHold(db, e, target) : planner.nextSet(db, e, target, today(), unit)) };
}
const ICON = { up: '▲', down: '▼', hold: '=', start: '★' };
function loadText(a) {
  if (a.seconds) return `${a.seconds} seconds`;
  if (a.weight == null) return 'choose a weight';
  return a.weight === 0 ? 'bodyweight' : `${a.weight} ${a.unit}`;
}
function weightField(id, value) {
  const u = store.settings().unit || 'kg';
  return `<label for="${id}">Weight (${u}) <span class="opt">0 = bodyweight. Dumbbells: the weight of one.</span></label>
    <input type="number" id="${id}" inputmode="decimal" min="0" step="any" value="${value == null ? '' : esc(value)}" placeholder="type your weight">`;
}
function readWeight(id) {
  const v = parseFloat($(id).value);
  return isFinite(v) && v >= 0 ? v : null;
}

function sessionRows(c) {
  return c.session.items.map((it) => {
    const e = planner.entryOf(it), a = adviceFor(e), n = c.done[it.key] || 0;
    return `<div class="prow ${n >= it.sets ? 'done' : ''}">
      <button class="prow-go" data-ex="${esc(it.id)}">
        <span class="exrow-name">${esc(it.name)}</span>
        <span class="prow-load"><i class="act-${a.action}">${ICON[a.action]}</i> ${esc(loadText(a))} · ${it.sets} × ${it.lo}–${it.hi}${it.unit === 's' ? ' s' : ''}</span>
        <span class="exrow-meta">${it.pair ? `Do it back to back with ${esc(it.pair)}, then rest. ` : ''}${esc(a.why)} Rest ${it.rest >= 120 ? `${it.rest / 60} min` : `${it.rest} s`}.</span>
      </button>
      <span class="prow-side"><b>${n}/${it.sets}</b>${it.target ? '<small class="pill good">my target</small>' : `<button class="mini" data-swap="${esc(it.key)}" aria-label="Swap ${esc(it.name)} for another exercise">Swap</button>`}</span></div>`;
  }).join('');
}

function renderPlan() {
  const p = plan(), c = planner.current(p, today()), g = planner.scheme(p.profile);
  store.save();
  renderTarget($('plan-target'));
  $('plan-goal').textContent = `${g.labels} · ${p.profile.days} days a week`;
  $('plan-today').innerHTML = `<h3>${c.finished ? 'Done today' : 'Today'}: ${esc(c.session.title)}</h3>
    <p class="hint">About ${c.session.minutes} minutes. Warm up first with 2–3 lighter sets of the first lift.</p>
    ${sessionRows(c)}
    ${c.finished ? '<p class="status ok" style="margin:12px 0 0">Finished. Rest well.</p>' : '<button class="btn primary" id="plan-finish" style="width:100%;margin-top:14px">Finish workout</button>'}`;
  const done = store.cardioThisWeek();
  $('plan-cardio').innerHTML = `<h3>Cardio this week: ${done} of 150 min</h3>
    <p class="hint">${c.session.cardio ? `Today: ${c.session.cardio} minutes. ` : ''}Brisk walking, cycling or rowing all count. You should be able to talk but not sing.</p>
    <div class="row" style="margin:0">${[10, 20, 30].map((m) => `<button class="btn ghost" data-cardio="${m}">+${m} min</button>`).join('')}</div>`;
  const sets = planner.weeklySets(c.week);
  $('plan-week').innerHTML = `<h3>My week</h3><p class="hint">${esc(g.why)}</p>${proteinLine(p.profile)}
    ${c.week.map((d, i) => `<details ${i === c.idx ? 'class="now"' : ''}><summary>${esc(d.title)} <span class="opt">${d.minutes} min</span></summary>
      <ul>${d.items.map((it) => `<li>${esc(it.name)} — ${it.sets} × ${it.lo}–${it.hi}${it.unit === 's' ? ' s' : ''}</li>`).join('')}${d.cardio ? `<li>Cardio — ${d.cardio} min</li>` : ''}</ul></details>`).join('')}
    <p class="hint" style="margin:12px 0 0"><strong>Sets per muscle each week:</strong> ${Object.entries(sets).map(([m, n]) => `${m} ${Math.round(n)}`).join(' · ')}</p>
    <p class="hint" style="margin:8px 0 0">The big lifts stay the same so you can see progress. Smaller ones change every four weeks.</p>`;
  $('pf-goal').innerHTML = Object.entries(planner.GOALS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  $('pf-second').innerHTML = `<option value="">None</option>${$('pf-goal').innerHTML}`;
  $('pf-second').value = p.profile.second || '';
  $('pf-focus').innerHTML = Object.keys(planner.FOCUS).map((m) => `<button type="button" class="chip ${p.profile.focus.includes(m) ? 'on' : ''}" data-focus="${m}" aria-pressed="${p.profile.focus.includes(m)}">${m}</button>`).join('');
  $('pf-legs').innerHTML = Object.entries(planner.LEGS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
  $('pf-legs').value = p.profile.legs || 'balanced';
  fillTargetForm(p.profile.target);
  $('pf-days').innerHTML = [2, 3, 4, 5, 6].map((n) => `<option>${n}</option>`).join('');
  $('pf-minutes').innerHTML = [30, 45, 60, 75, 90].map((n) => `<option>${n}</option>`).join('');
  $('pf-goal').value = p.profile.goal; $('pf-days').value = p.profile.days;
  $('pf-minutes').value = p.profile.minutes; $('pf-equip').value = p.profile.equip;
  $('pf-avoid').innerHTML = Object.entries(planner.AVOID).map(([k, l]) =>
    `<label class="switch"><input type="checkbox" value="${k}" ${p.profile.avoid.includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('');
}

const TARGET_LABEL = { lift: 'Weight', reps: 'Reps in one set', hold: 'Seconds', weight: 'Body weight' };
const unitNow = () => store.settings().unit || 'kg';
const inUnit = (kg) => Math.round(planner.fromKg(kg, unitNow()) * 10) / 10;

function fillTargetForm(t) {
  $('lift-names').innerHTML ||= ALL_NAMES.map((n) => `<option value="${esc(n)}"></option>`).join('');
  $('pf-type').value = t?.type || '';
  $('pf-ex').value = t?.name || '';
  $('pf-value').value = !t ? '' : t.kg ? inUnit(t.kg) : t.reps || t.seconds || '';
  $('pf-by').value = t?.by || '';
  showTargetFields();
}
function showTargetFields() {
  const type = $('pf-type').value;
  $('pf-target').hidden = !type; $('pf-ex-wrap').hidden = type === 'weight';
  $('pf-value-wrap').hidden = $('pf-by-wrap').hidden = type === 'improve';
  $('pf-value-label').textContent = type && type !== 'improve' ? `${TARGET_LABEL[type]}${['lift', 'weight'].includes(type) ? ` (${unitNow()})` : ''}` : '';
}

/* Returns the target, null for none, or a sentence saying what is missing. */
function readTarget() {
  const type = $('pf-type').value;
  if (!type) return null;
  const v = parseFloat($('pf-value').value);
  if (type !== 'improve' && !(v > 0)) return 'Type a number for your target.';
  const t = { type, by: $('pf-by').value || null };
  if (type === 'weight') return { ...t, kg: planner.toKg(v, unitNow()) };
  const e = BY_NAME[$('pf-ex').value.trim().toLowerCase()];
  if (!e || e.name === 'Other') return 'Choose the exercise from the list.';
  if (type === 'improve') return e.pattern?.type === 'hold' ? 'For a hold, choose “Hold for a certain time”.' : { type, by: null, name: e.name };
  if (type === 'hold' && e.pattern?.type !== 'hold') return `${e.name} is not a hold. Choose a plank or a carry, or change the target type.`;
  if (type !== 'hold' && e.pattern?.type === 'hold') return `${e.name} is measured in time. Change the target type to “Hold for a certain time”.`;
  return { ...t, name: e.name, ...(type === 'lift' ? { kg: planner.toKg(v, unitNow()) } : type === 'reps' ? { reps: Math.round(v) } : { seconds: Math.round(v) }) };
}

/* Eating matters as much as training for changing your shape, so say how much. */
function proteinLine(profile) {
  if (![profile.goal, profile.second].some((g) => ['recomp', 'fatloss'].includes(g))) return '';
  const kg = (store.load().body || []).filter((b) => b.kg).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.kg;
  return `<p class="hint"><strong>Protein:</strong> ${kg ? `about ${Math.round(kg * 1.9 / 5) * 5} g a day at your weight` : 'about 1.9 g a day for every kg you weigh. Save your weight in Results and I will work it out'}. Have kidney problems? Ask your doctor first.</p>`;
}

function submitPlan(ev) {
  ev.preventDefault();
  const db = store.load();
  const target = readTarget();
  if (typeof target === 'string') { $('pf-error').textContent = target; return; }
  $('pf-error').textContent = '';
  if (target) {
    // Progress is counted from where you are today, unless the target is unchanged.
    const old = db.plan?.profile.target;
    const same = old && old.type === target.type && old.name === target.name;
    target.start = same ? old.start : planner.targetStatus(db, target, today()).now;
  }
  const second = $('pf-second').value;
  db.plan = planner.newPlan({ goal: $('pf-goal').value, second: second && second !== $('pf-goal').value ? second : null, target, legs: $('pf-legs').value,
    focus: [...document.querySelectorAll('#pf-focus .on')].map((x) => x.dataset.focus),
    days: +$('pf-days').value, minutes: +$('pf-minutes').value, equip: $('pf-equip').value,
    avoid: [...document.querySelectorAll('#pf-avoid input:checked')].map((x) => x.value) }, today());
  syncTargets(db.plan); store.save(); renderPlan(); window.scrollTo(0, 0);
  toast('Your new program is ready');
}

function renderTarget(el) {
  const t = plan().profile.target;
  el.hidden = !t;
  if (!t) return;
  const st = planner.targetStatus(store.load(), t, today());
  if (t.start == null && st.start != null) t.start = st.start;
  if (t.type === 'improve') {
    const body = planner.isBodyweight(BY_NAME[t.name.toLowerCase()]), hv = planner.heavyBest(store.load(), t.name);
    const val = (v) => (v == null ? 'not tested yet' : body ? `${v} reps` : `${inUnit(v)} ${unitNow()} for one rep (estimate)`);
    el.innerHTML = `<h3>My priority: ${esc(t.name)}</h3><p class="big" style="margin:0 0 4px">Best lately: ${esc(val(st.now))}${hv ? ` · heaviest +${inUnit(hv.kg)} ${unitNow()} × ${hv.reps}` : ''}</p><p class="hint" style="margin:0">${esc(st.text)}</p>`;
    return;
  }
  const show = (v) => (v == null ? '–' : t.type === 'reps' ? `${v} reps` : t.type === 'hold' ? `${v} s` : `${inUnit(v)} ${unitNow()}`);
  const what = t.type === 'weight' ? `Body weight ${show(t.kg)}` : `${t.name}: ${show(st.goal)}`;
  const warn = planner.targetWarning(store.load(), t, today());
  el.innerHTML = `<h3>My target: ${esc(what)}${t.by ? ` <span class="opt">by ${esc(t.by)}</span>` : ''}</h3>
    <div class="ptrack"><i class="good" style="width:${Math.round(st.share * 100)}%"></i></div>
    <p class="big" style="margin:10px 0 4px">Now ${esc(show(st.now))}${t.type === 'lift' && st.now ? ' <span class="opt">estimated for one rep</span>' : ''} · ${Math.round(st.share * 100)}% of the way</p>
    <p class="hint" style="margin:0">${esc(st.text)}${warn ? ` ${esc(warn)}` : ''}</p>`;
}

/* ===================== dashboard ===================== */

const filter = { range: '30', from: '', to: '', name: '', group: '', kind: '' };
const nameDate = (d, size) => {
  const x = new Date(`${d}T12:00:00`), m = x.toLocaleString('en', { month: 'short' });
  return size === 'month' ? { short: m, label: `${m} ${x.getFullYear()}` } : { short: `${x.getDate()} ${m}`, label: size === 'week' ? `Week of ${x.getDate()} ${m}` : `${x.getDate()} ${m} ${x.getFullYear()}` };
};

function wireDashboard() {
  $('d-range').innerHTML = Object.entries(stats.RANGES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('d-range').value = filter.range;
  const on = (id, key) => $(id).addEventListener('change', () => { filter[key] = $(id).value; renderProgress(); });
  on('d-name', 'name'); on('d-group', 'group'); on('d-kind', 'kind'); on('d-from', 'from'); on('d-to', 'to');
  $('d-range').addEventListener('change', () => {
    filter.range = $('d-range').value;
    if (filter.range === 'custom' && !filter.from) { filter.from = stats.iso(Date.parse(today()) - 29 * 864e5); filter.to = today(); }
    renderProgress();
  });
  $('d-clear').addEventListener('click', () => { Object.assign(filter, { range: '30', from: '', to: '', name: '', group: '', kind: '' }); $('d-range').value = '30'; renderProgress(); });
  $('body-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = {};
    for (const k of ['kg', 'waist', 'shoulders', 'arm']) {
      const x = parseFloat($(`body-${k}`).value);
      if (x > 0) v[k] = k === 'kg' ? planner.toKg(x, unitNow()) : x;
    }
    if (!Object.keys(v).length) { toast('Fill in at least one'); return; }
    store.addBody(v); ev.target.reset(); renderProgress(); toast('Saved');
  });
  $('dash').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-del-row]');
    if (!b) { const n = ev.target.closest('[data-name]'); if (n) { filter.name = n.dataset.name; renderProgress(); window.scrollTo(0, 0); } return; }
    if (!b.classList.contains('sure-del')) { b.classList.add('sure-del'); b.textContent = 'Delete?'; setTimeout(() => { b.classList.remove('sure-del'); b.textContent = '✕'; }, 4000); return; }
    store.removeEntry(b.dataset.from, b.dataset.delRow); renderProgress(); toast('Deleted');
  });
  charts.bindTips($('dash'));
}

function options(el, all, list, value) {
  el.innerHTML = `<option value="">${all}</option>${list.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}`;
  el.value = list.includes(value) ? value : '';
}

function renderProgress() {
  const db = store.load(), all = stats.rows(db), u = unitNow();
  const f = filter;
  options($('d-name'), 'All movements', [...new Set(all.map((r) => r.name))].sort(), f.name); f.name = $('d-name').value;
  options($('d-group'), 'All body parts', [...new Set(all.map((r) => r.group))].sort(), f.group); f.group = $('d-group').value;
  $('d-kind').value = f.kind; $('d-custom').hidden = f.range !== 'custom'; $('d-from').value = f.from; $('d-to').value = f.to;
  $('d-clear').hidden = !(f.name || f.group || f.kind || f.range !== '30');
  $('body-unit').textContent = `(${u})`;

  const span = stats.period(f, today(), all);
  const rs = stats.pick(all, f, span), t = stats.totals(rs);
  const prev = span.before ? stats.pick(all, f, span.before) : [], tp = prev.length ? stats.totals(prev) : null;
  const { size, list } = stats.buckets(rs, span);
  const d1 = nameDate(span.from, 'day').label, d2 = nameDate(span.to, 'day').label;
  $('d-span').textContent = `${d1} – ${d2}`;
  const series = (fn) => list.map((b) => ({ ...nameDate(b.key, size), value: fn(b) }));
  const per = `per ${size}`;
  const change = (now, was, unit = '') => { if (was == null || now == null) return ''; const d = Math.round(now - was); return `<small>${d > 0 ? '▲ +' : d < 0 ? '▼ ' : '= '}${d ? charts.compact(d).replace('-', '−') : 'same'}${d ? unit : ''} vs before</small>`; };
  const tile = (label, value, delta) => `<div class="tile"><span>${label}</span><b>${value}</b>${delta}</div>`;
  const card = (title, hint, body) => `<div class="card"><h3>${title}</h3>${hint ? `<p class="hint">${hint}</p>` : ''}${body}</div>`;

  const post = stats.posture(rs), best = stats.bests(rs);
  const isTarget = plan().profile.target, goalKg = isTarget?.type === 'lift' && isTarget.name === f.name ? inUnit(isTarget.kg) : null;
  const result = (r) => (r.kind === 'cardio' ? `${r.minutes} min` : r.sec ? `${r.sec} s` : `${r.shown ? `${r.shown} ${esc(r.unit)} × ` : ''}${r.perSet ? `${r.perSet}${r.sets > 1 ? ` × ${r.sets} sets` : ''}` : r.reps}`);
  const body = (db.body || []).filter((b) => b.date >= span.from && b.date <= span.to).sort((a, b) => (a.date < b.date ? -1 : 1));

  $('dash').innerHTML = `
    <div class="card" id="d-target" hidden></div>
    <div class="tiles">
      ${tile('Days trained', t.days, change(t.days, tp?.days))}
      ${tile('Sets', charts.compact(t.sets), change(t.sets, tp?.sets))}
      ${tile(`Weight moved (${u})`, charts.compact(Math.round(planner.fromKg(t.moved, u))), change(planner.fromKg(t.moved, u), tp && planner.fromKg(tp.moved, u)))}
      ${tile('Posture score', t.score == null ? '–' : Math.round(t.score), change(t.score, tp?.score))}
      ${t.minutes || f.kind === 'cardio' ? tile('Cardio minutes', t.minutes, change(t.minutes, tp?.minutes)) : ''}
    </div>
    ${!all.length ? card('Nothing here yet', '', '<p class="big">Do your first set and your results appear here.</p>') : ''}
    ${f.name && best[0]?.max ? card('My strength', `Best estimated one-rep max ${per}, in ${u}. Tap a point for its value.`, charts.line(series((b) => (b.max ? inUnit(b.max) : null)), { unit: u, title: 'Estimated one-rep max', goal: goalKg })) : ''}
    ${f.kind === 'cardio' ? card('Cardio', `Minutes ${per}`, charts.columns(series((b) => b.minutes), { unit: 'min', title: 'Cardio minutes' }))
      : card('Sets', `How much you trained ${per}`, charts.columns(series((b) => b.sets), { unit: 'sets', title: 'Sets' }))
      + card('Weight moved', `Weight × reps, ${per}, in ${u}`, charts.columns(series((b) => Math.round(planner.fromKg(b.moved, u))), { unit: u, title: 'Weight moved' }))
      + card('Posture score', `Average ${per}, out of 100`, charts.line(series((b) => (b.score == null ? null : Math.round(b.score))), { title: 'Posture score', lo: 0, hi: 100 }))
      + (rs.some((r) => r.quad != null) ? card('Quads or hips?', `Squats and lunges filmed from the side. How much more your shin leans than your back, in degrees. ${QUAD_AT} or more means the quads lead.`, charts.line(series((b) => (b.quad == null ? null : Math.round(b.quad))), { unit: '°', title: 'Quad lean', lo: -40, hi: 40, goal: QUAD_AT })) : '')
      + card('Posture by body part', tp ? 'The arrow compares with the same length of time before.' : '', Object.keys(post).length ? postureBars(post, stats.posture(prev)) : charts.empty('Do a camera set to see this.'))
      + card('My most common mistakes', 'How many reps had each one. Work on the top one first.', charts.ranked(stats.mistakes(rs), 'No mistakes recorded for this choice.'))}
    ${[['kg', 'Body weight', u, (b) => inUnit(b.kg)], ['ratio', 'Shoulders compared with waist', '', (b) => Math.round(100 * b.shoulders / b.waist) / 100], ['shoulders', 'Shoulders', 'cm', (b) => b.shoulders], ['arm', 'Upper arm', 'cm', (b) => b.arm], ['waist', 'Waist', 'cm', (b) => b.waist]].map(([k, title, unit, fn]) => {
      const pts = body.filter((b) => (k === 'ratio' ? b.shoulders && b.waist : b[k]));
      return pts.length ? card(title, k === 'ratio' ? 'Shoulders ÷ waist. Going up means a wider upper body and a smaller waist.' : unit === 'cm' ? 'In cm' : `In ${unit}`,
        charts.line(pts.map((b) => ({ ...nameDate(b.date, 'day'), value: fn(b) })), { unit, title, digits: k === 'ratio' ? 2 : 1, goal: k === 'kg' && isTarget?.type === 'weight' ? inUnit(isTarget.kg) : null })) : '';
    }).join('')}
    ${best.length && !f.name ? card('My best results', 'Tap one to see only that movement.', best.slice(0, 8).map((r) => `<button class="item wide" data-name="${esc(r.name)}"><span class="item-main"><span class="item-title">${esc(r.name)}</span><span class="item-sub">${result(r)} on ${esc(r.date)}</span></span>
      <span class="item-right">${r.max ? `<span class="item-title">${Math.round(planner.fromKg(r.max, u))} ${u}</span><span class="item-sub">est. one rep</span>` : ''}</span></button>`).join('')) : ''}
    ${rs.length ? card('All results', `${rs.length} in this period, newest first`, `<div class="hist">${rs.slice(0, 60).map((r) => `<div class="item"><div class="item-main"><div class="item-title">${esc(r.name)}</div>
      <div class="item-sub">${esc(r.date)} · ${result(r)}${r.kind === 'camera' ? ' · camera' : ''}</div></div>
      <div class="item-right">${r.score != null ? `<span class="pill ${scoreClass(r.score)}">${r.score}</span>` : ''}<button class="del" data-del-row="${esc(r.ref)}" data-from="${r.from}" aria-label="Delete ${esc(r.name)} ${esc(r.date)}">✕</button></div></div>`).join('')}</div>${rs.length > 60 ? '<p class="hint" style="margin:10px 0 0">Showing the newest 60. Use the filters to see older ones.</p>' : ''}`) : ''}`;
  renderTarget($('d-target'));
}

/* ===================== log ===================== */

function prefillLog(name) {
  if (location.hash !== '#log') history.pushState(null, '', '#log');   // no second render that would clear the form
  show('log');
  $('lift-name').value = name;
  suggestInLog();
  $('lift-reps').focus();
}

function suggestInLog() {
  const e = CATALOG.find((x) => x.name.toLowerCase() === $('lift-name').value.trim().toLowerCase());
  $('lift-suggest').textContent = '';
  if (!e || e.name === 'Other') return;
  const a = adviceFor(e);
  $('lift-suggest').textContent = `Suggested: ${loadText(a)}${a.seconds ? '' : `, ${a.target.lo}–${a.target.hi} reps`}. ${a.why}`;
  if (a.weight != null) { $('lift-weight').value = a.weight; $('lift-unit').value = a.unit; }
}

function renderLog() {
  $('lift-names').innerHTML = ALL_NAMES.map((n) => `<option value="${esc(n)}"></option>`).join('');
  $('lift-unit').value = store.settings().unit || 'kg';
  const lifts = store.load().lifts.slice().reverse().slice(0, 40);
  $('log-list').innerHTML = lifts.length
    ? lifts.map((l) => {
        const w = l.weight ? `${esc(l.weight)} ${esc(l.unit || 'kg')}` : 'bodyweight';
        return `<div class="item"><div class="item-main">
            <div class="item-title">${esc(l.name)}</div>
            <div class="item-sub">${esc(l.date)} · ${w} × ${esc(l.reps)} reps × ${esc(l.sets)} set${l.sets === 1 ? '' : 's'}${l.note ? ` · ${esc(l.note)}` : ''}</div>
          </div><button class="del" data-del-lift="${esc(l.id)}" aria-label="Delete">✕</button></div>`;
      }).join('')
    : '<p class="empty">Nothing logged yet.</p>';
}

function submitLift(ev) {
  ev.preventDefault();
  const name = $('lift-name').value.trim();
  const reps = parseInt($('lift-reps').value, 10);
  const sets = parseInt($('lift-sets').value, 10);
  const raw = $('lift-weight').value.trim();
  const weight = raw === '' ? 0 : parseFloat(raw);
  const st = $('lift-status');
  const bad = (msg) => { st.className = 'status err'; st.textContent = msg; };
  if (!name) return bad('Give the exercise a name.');
  if (!reps || reps < 1) return bad('Reps must be 1 or more.');
  if (!sets || sets < 1) return bad('Sets must be 1 or more.');
  if (!isFinite(weight) || weight < 0) return bad('Weight does not look right.');

  const unit = $('lift-unit').value;
  const rir = $('lift-rir').value;
  store.addLift({ name, weight, reps, sets, unit, rir: rir === '' ? null : +rir, note: $('lift-note').value.trim() });
  const known = CATALOG.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (known) markDone(known.id, sets);
  store.setSetting('unit', unit);
  st.className = 'status ok';
  st.textContent = `Added ${name}.`;
  $('lift-reps').value = ''; $('lift-note').value = ''; $('lift-rir').value = ''; $('lift-suggest').textContent = '';
  renderLog();
  toast(`Logged ${name}`);
}

/* ===================== settings ===================== */

function renderSettings() {
  const s = store.settings();
  $('set-sets').value = s.weeklySetsTarget;
  $('set-days').value = s.weeklyDaysTarget;
  $('set-voice').checked = s.voice !== false;
  $('set-mirror').checked = s.mirror !== false;
  $('set-recsound').checked = !!s.recordSound;
  $('set-gap').value = Math.round((s.cueGapMs ?? 3200) / 1000);
  $('set-unit').value = s.unit || 'kg';
  $('set-model').innerHTML = Object.entries(MODELS)
    .map(([k, m]) => `<option value="${esc(k)}">${esc(m.label)}</option>`).join('');
  $('set-model').value = s.model || 'accurate';
  $('model-hint').textContent = (s.model || 'accurate') === 'accurate'
    ? 'Finds your joints more precisely. Use this unless the camera feels laggy.'
    : 'Lighter on older phones, a little less precise about small angles.';
  $('science').innerHTML = SCIENCE.map((x) => `<details><summary>${esc(x.topic)} <span class="sure ${x.sure}">${SURE[x.sure]}</span></summary>${x.year ? `<p class="hint" style="margin:0">Published ${x.year}</p>` : ''}
    <p>${esc(x.text)}</p><p class="hint"><strong>Used for:</strong> ${esc(x.used)}${x.link ? ` · <a href="${esc(x.link)}" target="_blank" rel="noopener">Read the source</a>` : ''}</p></details>`).join('');
  $('about-engine').textContent = pose.ready
    ? `Model loaded (${pose.modelKey}), running in ${pose.delegate} mode.`
    : 'The model loads the first time you start the camera.';
}

function wireSettings() {
  const num = (id, key, min, max, tf = (v) => v) => {
    $(id).addEventListener('change', () => {
      let v = parseFloat($(id).value);
      if (!isFinite(v)) return renderSettings();
      v = Math.max(min, Math.min(max, v));
      store.setSetting(key, tf(v)); renderSettings(); toast('Saved');
    });
  };
  num('set-sets', 'weeklySetsTarget', 1, 500);
  num('set-days', 'weeklyDaysTarget', 1, 7);
  num('set-gap', 'cueGapMs', 1, 15, (v) => Math.round(v * 1000));
  $('set-voice').addEventListener('change', () => {
    store.setSetting('voice', $('set-voice').checked);
    if ($('set-voice').checked) { coach.unlock(); coach.say('Voice coaching on.'); }
  });
  $('set-mirror').addEventListener('change', () => store.setSetting('mirror', $('set-mirror').checked));
  $('set-unit').addEventListener('change', () => store.setSetting('unit', $('set-unit').value));
  $('set-model').addEventListener('change', () => {
    store.setSetting('model', $('set-model').value);
    renderSettings();
    toast('Will take effect on your next set');
  });

  $('btn-export').addEventListener('click', async () => {
    const st = $('data-status');
    try {
      await navigator.clipboard.writeText(store.exportJSON());
      st.className = 'status ok';
      st.textContent = 'Backup copied. Paste it somewhere safe — an email to yourself works.';
    } catch {
      st.className = 'status err';
      st.textContent = 'Could not reach the clipboard. Your backup is in the box below — select it and copy by hand.';
      $('import-text').value = store.exportJSON();
    }
  });
  $('btn-import').addEventListener('click', () => {
    const st = $('data-status');
    const txt = $('import-text').value.trim();
    if (!txt) { st.className = 'status err'; st.textContent = 'Paste a backup first.'; return; }
    try {
      store.importJSON(txt);
      st.className = 'status ok'; st.textContent = 'Restored.';
      $('import-text').value = ''; renderSettings(); toast('Backup restored');
    } catch (e) {
      st.className = 'status err';
      st.textContent = `That does not look like a backup file (${esc(e.message)}).`;
    }
  });

  let armed = false;
  $('btn-wipe').addEventListener('click', () => {
    const st = $('data-status');
    if (!armed) {
      armed = true;
      $('btn-wipe').textContent = 'Tap again to erase everything';
      st.className = 'status err';
      st.textContent = 'This cannot be undone. Export a backup first if you want to keep it.';
      setTimeout(() => { armed = false; $('btn-wipe').textContent = 'Erase everything'; }, 6000);
      return;
    }
    store.wipe(); armed = false;
    $('btn-wipe').textContent = 'Erase everything';
    st.className = 'status'; st.textContent = 'All data erased.';
    renderSettings(); toast('Erased');
  });
}

/* ===================== wiring ===================== */

function wire() {
  window.addEventListener('hashchange', route);

  document.addEventListener('click', (ev) => {
    const exBtn = ev.target.closest('[data-ex]');
    if (exBtn) return chooseExercise(exBtn.dataset.ex);
    const go = ev.target.closest('[data-goto]');
    if (go) { location.hash = `#${go.dataset.goto}`; return; }
    const fo = ev.target.closest('[data-focus]');
    if (fo) {
      const on = !fo.classList.contains('on');
      if (on && document.querySelectorAll('#pf-focus .on').length >= 3) { toast('Three at most, so the rest still gets trained'); return; }
      fo.classList.toggle('on', on); fo.setAttribute('aria-pressed', on);
      return;
    }
    const sw = ev.target.closest('[data-swap]');
    if (sw) { planner.swap(plan(), today(), sw.dataset.swap); store.save(); renderPlan(); return; }
    const cd = ev.target.closest('[data-cardio]');
    if (cd) { store.addCardio(+cd.dataset.cardio); renderPlan(); toast('Cardio added'); return; }
    if (ev.target.closest('#plan-finish')) { planner.finishDay(plan(), today()); store.save(); renderPlan(); toast('Workout finished'); return; }
    const ri = ev.target.closest('[data-rir]');
    if (ri) {
      session.rir = +ri.dataset.rir;
      for (const b of document.querySelectorAll('[data-rir]')) b.classList.toggle('on', b === ri);
      return;
    }
    const f = ev.target.closest('[data-filter]');
    if (f) { session.filter = f.dataset.filter; renderChoose(); return; }
    const del = ev.target.closest('[data-del-lift]');
    if (del) { store.removeEntry('lift', del.dataset.delLift); renderLog(); toast('Deleted'); }
  });

  let searchTimer = null;
  $('ex-search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderChoose, 90);
  });

  $('setup-back').addEventListener('click', () => trainStep('choose'));
  $('setup-start').addEventListener('click', startLive);
  $('btn-finish').addEventListener('click', () => stopLive(true));
  $('btn-flip').addEventListener('click', async () => {
    session.facing = session.facing === 'user' ? 'environment' : 'user';
    try {
      await pose.startCamera($('cam'), session.facing);
      document.querySelector('.stage').classList.toggle(
        'mirror', session.facing === 'user' && store.settings().mirror !== false);
    } catch { toast('Could not switch camera'); }
  });

  $('result-save').addEventListener('click', () => saveSet(false));
  $('result-again').addEventListener('click', () => saveSet(true));
  $('result-discard').addEventListener('click', () => { if (mayLeave()) { dropVideo(); location.hash = '#home'; } });
  $('btn-rec').addEventListener('click', () => (recorder.active ? stopRecording() : startRecording()));
  $('rec-auto').addEventListener('change', () => store.setSetting('recordAuto', $('rec-auto').checked));
  $('set-recsound').addEventListener('change', () => store.setSetting('recordSound', $('set-recsound').checked));
  $('result-video').addEventListener('click', (ev) => { if (ev.target.closest('#video-save')) keepVideo(); });
  wireDashboard();

  $('lift-form').addEventListener('submit', submitLift);
  $('lift-name').addEventListener('change', suggestInLog);
  $('plan-form').addEventListener('submit', submitPlan);
  $('pf-type').addEventListener('change', showTargetFields);
  wireSettings();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session.running) stopLive(true);
  });
}

wire();
route();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline mode simply off */ });
  });
}
