/* app.js — screens, navigation and the live coaching loop. */

import { CATALOG, BY_ID, ALL_NAMES, COACHED, search, checksFor } from './catalog.js';
import { Analyzer } from './analyzer.js';
import { PoseEngine, MODELS } from './pose.js';
import { Coach } from './coach.js';
import { SKELETON } from './geom.js';
import * as store from './store.js';
import * as charts from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TABS = ['home', 'train', 'log', 'progress', 'settings'];
const VIEW_WORD = { side: 'Side-on', front: 'Facing you', back: 'From behind' };

const pose = new PoseEngine();
const coach = new Coach(() => store.settings());

const session = {
  entry: null, analyzer: null, running: false, rafId: null,
  facing: 'user', wakeLock: null, shownCue: '', lastBuzz: 0, filter: 'all',
};

/* ===================== navigation ===================== */

function show(tab) {
  if (!TABS.includes(tab)) tab = 'home';
  if (session.running && tab !== 'train') stopLive(false);
  for (const t of TABS) $(`view-${t}`).classList.toggle('active', t === tab);
  for (const a of document.querySelectorAll('.tabs a')) a.classList.toggle('on', a.dataset.tab === tab);
  window.scrollTo(0, 0);
  ({ home: renderHome, log: renderLog, progress: renderProgress, settings: renderSettings,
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
  renderRings($('home-rings'));
  renderInstallHint();
  const today = store.todayISO();
  const setsToday = store.setsOn(today);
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

const scoreClass = (n) => (n >= 85 ? 'good' : n >= 65 ? 'ok' : 'poor');

function entryRow(e) {
  if (e.kind === 'lift') {
    const w = e.weight ? `${e.weight} ${esc(e.unit || 'kg')}` : 'bodyweight';
    return `<div class="item"><div class="item-main">
        <div class="item-title">${esc(e.name)}</div>
        <div class="item-sub">${esc(e.date)} · ${w} × ${esc(e.reps)} × ${esc(e.sets)} set${e.sets === 1 ? '' : 's'}${e.note ? ` · ${esc(e.note)}` : ''}</div>
      </div><div class="item-right"><span class="pill ok">logged</span></div></div>`;
  }
  const detail = e.holdSec ? `${e.holdSec}s hold` : `${e.reps} rep${e.reps === 1 ? '' : 's'}`;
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
  if (location.hash !== '#train') { location.hash = '#train'; }
  show('train');

  $('setup-name').textContent = e.name;
  $('setup-status').textContent = '';
  $('setup-status').className = 'status';

  if (!e.cameraCoached) {
    $('setup-pattern').textContent = 'The camera cannot judge this one honestly.';
    $('setup-viewname').textContent = 'Log this one by hand';
    $('setup-text').textContent = 'Either you are lying down, supported by a machine, or the weight hides the joints I would need to measure. Rather than guess, here is the technique that matters.';
    $('setup-diagram').innerHTML = '';
    $('setup-why').textContent = '';
    $('setup-brief').innerHTML = briefHTML(e, true);
    $('setup-note').hidden = true;
    $('setup-start').textContent = 'Log a set instead';
    trainStep('setup');
    return;
  }

  const c = e.pattern.camera;
  $('setup-pattern').textContent = `${e.pattern.name} · ${e.group}`;
  $('setup-viewname').textContent = `Stand ${e.view === 'side' ? 'side-on' : e.view === 'front' ? 'facing the phone' : 'with your back to the phone'}`;
  $('setup-text').textContent = e.view === c.best ? c.where : c.where;
  $('setup-diagram').innerHTML = diagram(e.view);
  $('setup-why').textContent = c.why;
  $('setup-brief').innerHTML = briefHTML(e, false);
  if (e.note) { $('setup-note').hidden = false; $('setup-note').innerHTML = `<strong>Worth knowing.</strong> <p style="margin:6px 0 0">${esc(e.note)}</p>`; }
  else $('setup-note').hidden = true;
  $('setup-start').textContent = 'Start camera';
  trainStep('setup');
}

function briefHTML(e, logOnly) {
  const points = [...(e.pattern?.brief || []), ...e.tips];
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
  if (!e.cameraCoached) { location.hash = '#log'; prefillLog(e.name); return; }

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

  coach.say(`${e.name}. ${e.view === 'side' ? 'Stand side-on' : e.view === 'front' ? 'Face me' : 'Turn your back to me'}, and give me a second to size you up.`);
  await requestWakeLock();
  loop();
}

async function requestWakeLock() {
  try { if ('wakeLock' in navigator) session.wakeLock = await navigator.wakeLock.request('screen'); }
  catch { /* not critical */ }
}
function releaseWakeLock() {
  try { session.wakeLock?.release(); } catch { /* ignore */ }
  session.wakeLock = null;
}

function buzz(pattern) {
  if (!store.settings().vibrate) return;
  const now = Date.now();
  if (now - session.lastBuzz < 2500) return;
  session.lastBuzz = now;
  try { navigator.vibrate?.(pattern); } catch { /* ignore */ }
}

function loop() {
  if (!session.running) return;
  session.rafId = requestAnimationFrame(loop);

  const video = $('cam');
  const e = session.entry;
  const now = performance.now();
  const lms = pose.detect(video, now);
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 1;
  const state = session.analyzer.update(lms, aspect, now);

  draw(video, state);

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

  // The live correction: worst problem wins, and a dangerous one shouts.
  const cueEl = $('hud-cue');
  const top = state.activeFaults[0];
  if (state.ok && top) {
    if (session.shownCue !== top.id) { cueEl.textContent = top.cue; session.shownCue = top.id; }
    cueEl.hidden = false;
    cueEl.className = `hud-cue sev-${top.severity}`;
    $('danger-frame').hidden = top.severity !== 'danger';
    if (top.severity === 'danger') {
      buzz([180, 90, 180]);
      coach.cue(top.id, top.cue, { interrupt: true, urgent: true });
    } else if (top.severity === 'fault') {
      coach.cue(top.id, top.cue);
    }
  } else {
    cueEl.hidden = true;
    $('danger-frame').hidden = true;
    session.shownCue = '';
  }

  if (state.newRep) {
    const r = state.newRep;
    const worst = r.faults[0];
    if (worst && worst.severity !== 'tip') coach.cue(worst.id, worst.cue, { interrupt: worst.severity === 'danger' });
    else if (r.score >= 85) coach.count(r.index);
  }
}

function draw(video, state) {
  const cv = $('overlay');
  const w = cv.clientWidth, h = cv.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!state.lms || !video.videoWidth) return;

  const vw = video.videoWidth, vh = video.videoHeight;
  const scale = Math.max(w / vw, h / vh);
  const ox = (w - vw * scale) / 2, oy = (h - vh * scale) / 2;
  const mirrored = document.querySelector('.stage').classList.contains('mirror');
  const X = (nx) => { const px = ox + nx * vw * scale; return mirrored ? w - px : px; };
  const Y = (ny) => oy + ny * vh * scale;

  const worst = state.activeFaults[0];
  const colour = !state.ok ? 'rgba(255,255,255,.45)'
    : worst?.severity === 'danger' ? '#ff5c5c'
    : worst ? '#ffb020' : '#38e07b';

  ctx.lineWidth = 4; ctx.strokeStyle = colour; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b] of SKELETON) {
    const pa = state.lms[a], pb = state.lms[b];
    if (!pa || !pb) continue;
    if ((pa.visibility ?? 1) < 0.4 || (pb.visibility ?? 1) < 0.4) continue;
    ctx.moveTo(X(pa.x), Y(pa.y)); ctx.lineTo(X(pb.x), Y(pb.y));
  }
  ctx.stroke();
  ctx.fillStyle = colour;
  for (let i = 11; i < 33; i++) {
    const p = state.lms[i];
    if (!p || (p.visibility ?? 1) < 0.4) continue;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 4.5, 0, Math.PI * 2); ctx.fill();
  }
}

function stopLive(toResult = true) {
  session.running = false;
  if (session.rafId) cancelAnimationFrame(session.rafId);
  session.rafId = null;
  pose.stopCamera();
  coach.stop();
  releaseWakeLock();
  const v = $('cam'); if (v) v.srcObject = null;
  if (toResult) showResult(); else trainStep('choose');
}

/* ===================== the set summary ===================== */

function currentSummary() {
  const a = session.analyzer, e = session.entry;
  if (!a || !e) return null;
  const faults = {};
  for (const r of a.repLog) for (const f of r.faults) faults[f.id] = (faults[f.id] || 0) + 1;
  const hold = e.pattern.type === 'hold';
  return {
    exerciseId: e.id, name: e.name, mode: 'camera', pattern: e.patternId,
    type: e.pattern.type, view: a.viewSeen,
    reps: hold ? 0 : a.reps,
    holdSec: hold ? Math.round(a.holdMs / 1000) : 0,
    sets: 1,
    avgScore: hold ? (a.holdTotal > 0 ? Math.round((a.holdGood / a.holdTotal) * 100) : null)
                   : a.averageScore(),
    faults,
    repLog: a.repLog.map((r) => ({ score: r.score, depth: r.depth, faults: r.faults.map((f) => f.id) })),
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

  const advice = session.analyzer.coaching();
  $('result-faults').innerHTML = advice.length
    ? `<h3>What went wrong</h3>${advice.map((f) =>
        `<div class="fault-item sev-${f.severity}"><span class="fault-n">${esc(f.count)}×</span>
         <span><strong>${esc(f.cue)}</strong>${f.severity === 'danger'
           ? ' <span class="tag-danger">injury risk</span>' : ''}</span></div>`).join('')}`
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

  $('result-reps').innerHTML = hold
    ? `<h3>Hold quality</h3><p class="hint" style="margin:0">You held good alignment for ${
        sum.avgScore == null ? 'an unknown share' : `${sum.avgScore}%`} of the time.</p>`
    : `<h3>Rep by rep</h3>` + (sum.repLog.length
        ? `<div class="repdots">${sum.repLog.map((r, i) =>
            `<span class="repdot ${scoreClass(r.score)}" title="Rep ${i + 1}: ${r.score}/100">${r.score}</span>`).join('')}</div>`
        : '<p class="hint" style="margin:0">No complete reps recorded.</p>');

  const nothing = hold ? sum.holdSec < 3 : sum.reps < 1;
  $('result-save').disabled = nothing;
  $('result-again').disabled = nothing;
}

function saveSet(again) {
  const sum = currentSummary();
  if (!sum) return;
  store.addSession(sum);
  toast(`Saved — ${sum.name}`);
  if (again) trainStep('setup'); else location.hash = '#home';
}

/* ===================== log ===================== */

function prefillLog(name) {
  show('log');
  $('lift-name').value = name;
  $('lift-weight').focus();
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
  store.addLift({ name, weight, reps, sets, unit, note: $('lift-note').value.trim() });
  store.setSetting('unit', unit);
  st.className = 'status ok';
  st.textContent = `Added ${name}.`;
  $('lift-reps').value = ''; $('lift-note').value = '';
  renderLog();
  toast(`Logged ${name}`);
}

/* ===================== progress ===================== */

function renderProgress() {
  renderRings($('prog-rings'));
  const s = store.settings();
  const weeks = store.lastNWeeks(8);
  const sums = weeks.map((w) => store.weekSummary(w));
  const shortOf = (ws) => { const d = new Date(`${ws}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };

  $('chart-sets').innerHTML = charts.weeklyBars(
    sums.map((x) => ({ label: `week of ${x.ws}`, short: shortOf(x.ws), value: x.sets })),
    { target: s.weeklySetsTarget });
  $('chart-days').innerHTML = charts.dayGrid(
    store.lastNDays(56).map((d) => ({ date: d, sets: store.setsOn(d) })));
  $('chart-volume').innerHTML = charts.weeklyBars(
    sums.map((x) => ({ label: `week of ${x.ws}`, short: shortOf(x.ws), value: x.volumeKg })),
    { unit: ' kg' });
  $('chart-score').innerHTML = charts.scoreLine(store.scoreHistory(null, 24));

  const labelAny = (id) => {
    for (const e of COACHED) {
      const c = e.pattern.checks.find((x) => x.id === id);
      if (c) return c.cue;
    }
    return id;
  };
  $('chart-faults').innerHTML = charts.faultBars(store.faultTally(), labelAny);

  const pbs = store.personalBests();
  $('prog-pbs').innerHTML = pbs.length
    ? pbs.slice(0, 10).map((p) => `<div class="item"><div class="item-main">
        <div class="item-title">${esc(p.name)}</div>
        <div class="item-sub">${esc(p.weight)} ${esc(p.unit || 'kg')} × ${esc(p.reps)} on ${esc(p.date)}</div>
      </div><div class="item-right"><div class="item-title">${Math.round(p.est)} kg</div>
        <div class="item-sub">est. 1RM</div></div></div>`).join('')
    : '<p class="empty">Log a few lifts and your bests will show here.</p>';
}

/* ===================== settings ===================== */

function renderSettings() {
  const s = store.settings();
  $('set-sets').value = s.weeklySetsTarget;
  $('set-days').value = s.weeklyDaysTarget;
  $('set-bw').value = s.bodyweightKg ?? '';
  $('set-voice').checked = s.voice !== false;
  $('set-mirror').checked = s.mirror !== false;
  $('set-vibrate').checked = s.vibrate !== false;
  $('set-gap').value = Math.round((s.cueGapMs ?? 3200) / 1000);
  $('set-unit').value = s.unit || 'kg';
  $('set-model').innerHTML = Object.entries(MODELS)
    .map(([k, m]) => `<option value="${esc(k)}">${esc(m.label)}</option>`).join('');
  $('set-model').value = s.model || 'accurate';
  $('model-hint').textContent = (s.model || 'accurate') === 'accurate'
    ? 'Finds your joints more precisely. Use this unless the camera feels laggy.'
    : 'Lighter on older phones, a little less precise about small angles.';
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
  $('set-bw').addEventListener('change', () => {
    const v = parseFloat($('set-bw').value);
    store.setSetting('bodyweightKg', isFinite(v) && v > 0 ? v : null); toast('Saved');
  });
  $('set-voice').addEventListener('change', () => {
    store.setSetting('voice', $('set-voice').checked);
    if ($('set-voice').checked) { coach.unlock(); coach.say('Voice coaching on.'); }
  });
  $('set-mirror').addEventListener('change', () => store.setSetting('mirror', $('set-mirror').checked));
  $('set-vibrate').addEventListener('change', () => {
    store.setSetting('vibrate', $('set-vibrate').checked);
    if ($('set-vibrate').checked) { try { navigator.vibrate?.(120); } catch { /* ignore */ } }
  });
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
  $('result-discard').addEventListener('click', () => { location.hash = '#home'; });

  $('lift-form').addEventListener('submit', submitLift);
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
