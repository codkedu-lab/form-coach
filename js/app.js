/* app.js — screens, navigation and the live coaching loop. */

import { CATALOG, BY_ID, BY_NAME, ALL_NAMES, COACHED, search, checksFor } from './catalog.js';
import { Analyzer } from './analyzer.js';
import { PoseEngine, MODELS } from './pose.js';
import { Coach } from './coach.js';
import { SKELETON } from './geom.js';
import * as store from './store.js';
import * as planner from './planner.js';
import { AREAS } from './patterns.js';
import { SCIENCE, SURE } from './science.js';
import * as charts from './charts.js';
import * as stats from './stats.js';
import { Recorder, saveVideo } from './recorder.js';
import * as album from './album.js';
import * as gym from './gym.js';
import { WHERE, list as muscleList, spoken, bodyPicture, backWarning } from './muscles.js';
import { icon, badge, shotPicture } from './icons.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TABS = ['home', 'plan', 'train', 'log', 'progress', 'settings'];
const VERSION = 14;        // same number as in sw.js, shown in Settings
/* Phone upright or on its side, you standing or lying: as this exercise needs it. */
const onItsSide = (e) => /laid on its side/.test(e.camera.where);
const lying = (e) => (e.patternId === 'plank' || /push-up/i.test(e.name) ? 'down' : e.patternId === 'hipthrust' || (e.patternId === 'hpush' && /press/i.test(e.name)) ? 'up' : '');
const shotFor = (e) => shotPicture(e.view, onItsSide(e), lying(e));
const stance = (e) => (e.view === 'front' ? 'Face the phone' : e.view === 'back' ? 'Turn your back to the phone' : lying(e) ? 'Side to the phone' : 'Stand side-on');
const TURN = { side: 'Turn side-on', front: 'Turn to face the phone', back: 'Turn your back to the phone' };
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
  if (updateReady) { location.reload(); return; }
  if (!TABS.includes(tab)) tab = 'home';
  if (session.running && tab !== 'train') stopLive(false);
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  document.body.classList.remove('flow');
  for (const t of TABS) $(`view-${t}`).classList.toggle('active', t === tab);
  const lit = { log: 'train', settings: 'home' }[tab] || tab;
  for (const a of document.querySelectorAll('.tabs a')) { a.classList.toggle('on', a.dataset.tab === lit); a.toggleAttribute('aria-current', a.dataset.tab === lit); }
  window.scrollTo(0, 0);
  ({ home: renderHome, plan: renderPlan, log: renderLog, progress: renderProgress, settings: renderSettings,
     train: () => trainStep('choose') }[tab] || (() => {}))();
}

function route() {
  if (location.hash === '#train' && ['live', 'result'].includes(session.step)) return;   // kept open by the back button, see wire()
  show((location.hash || '#home').slice(1).split('?')[0]);
}

/* A new version was downloaded in the background. Switch to it, but never in the
 * middle of a set or while something is being typed. */
let updateReady = false;
function applyUpdate() {
  const busy = session.running || session.step === 'result' || session.step === 'setup' || document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
  if (busy) updateReady = true; else location.reload();
}

/* 2026-12-24 is for computers. People read "Today" or "24 Dec". */
function niceDate(d) {
  const ago = Math.round((Date.parse(today()) - Date.parse(d)) / 864e5);
  if (ago === 0 || ago === 1) return ago ? 'Yesterday' : 'Today';
  const x = new Date(`${d}T12:00:00`);
  return `${x.getDate()} ${x.toLocaleString('en', { month: 'short' })}${x.getFullYear() === new Date().getFullYear() ? '' : ` ${x.getFullYear()}`}`;
}

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  (document.querySelector('dialog[open]') || $('app')).append(el);   // a sheet would cover it otherwise
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}



/* ===================== home ===================== */

function weekNow() {
  const s = store.settings();
  return { s, sum: store.weekSummary(store.weekStart(store.todayISO())) };
}

function renderRings(into) {
  const { s, sum } = weekNow(), streak = store.streakDays();
  into.innerHTML = `${charts.rings([[sum.days, s.weeklyDaysTarget, 'Days'], [sum.sets, s.weeklySetsTarget, 'Sets']])}
    <div class="legend"><p class="l0"><b>${sum.days}/${esc(s.weeklyDaysTarget)}</b> days</p><p class="l1"><b>${sum.sets}/${esc(s.weeklySetsTarget)}</b> sets</p>
    <p>${streak > 1 ? `${streak} days in a row` : 'This week'}</p></div>`;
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
  el.innerHTML = `<button class="text" id="install-x">Hide</button><h3>Add to your Home Screen</h3>
    ${isIOS()
      ? '<ol><li>In Safari, tap <strong>Share</strong>.</li><li>Tap <strong>Add to Home Screen</strong>.</li></ol>'
      : '<ol><li>In Chrome, tap <strong>⋮</strong> at the top right.</li><li>Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.</li></ol>'}`;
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
  const p = plan();
  const c = planner.current(p, today());
  store.save();
  $('home-date').textContent = new Date().toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
  renderInstallHint();
  renderRings($('home-rings'));
  const items = c.session.items, left = items.filter((it) => (c.done[it.key] || 0) < it.sets), begun = items.some((it) => c.done[it.key]);
  const shown = (left.length ? left : items).slice(0, 3), more = (left.length || items.length) - shown.length;
  $('home-plan').innerHTML = `<h3>${esc(c.session.title)}</h3>
    <p class="meta">${c.finished ? 'Done for today. Rest well.' : begun ? `${items.length - left.length} of ${items.length} exercises done` : `${items.length} exercises · about ${c.session.minutes} min`}</p>
    ${c.finished ? '' : `<div class="mini-list">${shown.map((it) => `<div>${badge(planner.entryOf(it).group)}<span>${esc(it.name)}</span><small>${it.sets} × ${range(it)}</small></div>`).join('')}
      ${more > 0 ? `<div><small>+ ${more} more</small></div>` : ''}</div>`}
    <button class="btn ${c.finished ? 'tinted' : 'primary'}" data-goto="plan">${c.finished ? 'See my program' : begun ? 'Continue' : 'Start workout'}</button>`;

  gym.render();
  $('home-exercises').className = 'group pics';
  $('home-exercises').innerHTML = favourites(4).map((e) => exRow(e)).join('');
  const recent = store.allEntries().slice(0, 4);
  $('home-recent-title').hidden = $('home-recent').hidden = !recent.length;
  $('home-recent').className = 'group pics';
  $('home-recent').innerHTML = recent.map(entryRow).join('');
}

const range = (it) => `${it.lo}–${it.hi}${it.unit === 's' ? ' s' : ''}`;

function exRow(e) {
  return `<button class="li exrow" data-ex="${esc(e.id)}">${badge(e.group)}<span class="li-main"><b>${esc(e.name)}</b>
    <small>${[e.muscles && esc(muscleList(e.muscles.main)), e.cameraCoached ? `<span class="nowrap">film ${esc(VIEW_WORD[e.view].toLowerCase())}</span>` : 'log by hand'].filter(Boolean).join(' · ')}</small></span>${icon('chevron')}</button>`;
}

const scoreClass = (n) => (n >= 80 ? 'good' : n >= 65 ? 'ok' : 'poor');
const groupOf = (name) => BY_NAME[String(name).toLowerCase()]?.group || 'Other';

function entryRow(e) {
  const load = e.weight ? `${e.weight} ${e.unit || 'kg'} × ` : '';
  const what = e.kind === 'lift' ? `${load}${e.reps}${e.sets > 1 ? ` × ${e.sets} sets` : load ? '' : ' reps'}`
    : e.holdSec ? `${e.holdSec} s` : `${load}${e.reps}${load ? '' : ' reps'}`;
  return `<div class="li">${badge(groupOf(e.name))}<span class="li-main"><b>${esc(e.name)}</b><small>${niceDate(e.date)} · ${esc(what)}</small></span>
    ${e.kind !== 'lift' && e.avgScore != null ? `<span class="pill ${scoreClass(e.avgScore)}">${e.avgScore}</span>` : ''}</div>`;
}

/* ===================== choosing an exercise ===================== */

const FILTERS = [
  ['all', 'All'], ['Legs', 'Legs'], ['Hinge', 'Hinge'], ['Glutes', 'Glutes'],
  ['Chest', 'Chest'], ['Back', 'Back'], ['Shoulders', 'Shoulders'], ['Arms', 'Arms'],
  ['Power', 'Power'], ['Core', 'Core'], ['Carry', 'Carry'], ['Other', 'Other'],
];

function renderChoose() {
  $('ex-filters').innerHTML = FILTERS.map(([k, label]) =>
    `<button class="chip ${session.filter === k ? 'on' : ''}" data-filter="${esc(k)}">${esc(label)}</button>`).join('');
  const q = $('ex-search').value;
  let list = search(q);
  if (session.filter !== 'all') list = list.filter((e) => e.group === session.filter);
  $('train-exercises').className = 'group pics';
  $('train-exercises').innerHTML = list.length ? list.map((e) => exRow(e)).join('')
    : `<p class="empty">Nothing matches “${esc(q)}”. You can still log it by hand.</p>`;
}

function chooseExercise(id, again = false, fromGym = null) {
  const e = BY_ID[id];
  if (!e) return;
  // Not location.hash: that would fire a second render and jump back to the list.
  if (!again) history.pushState(null, '', '#train');
  show('train');
  session.entry = e;
  if (!again) session.gym = fromGym;

  $('setup-name').textContent = e.name;
  $('setup-status').textContent = '';
  $('setup-status').className = 'status';

  const a = adviceFor(e);
  const used = session.weight;
  session.weight = a.weight ?? null;
  const goal = a.seconds ? `Hold for ${a.seconds} seconds` : `${a.target.lo}–${a.target.hi} reps${a.target.rir ? `, stop with ${a.target.rir} left in you` : ', as many as you can with good form'}`;
  $('setup-load').hidden = false;
  if (session.gym) session.weight = again ? used : null;   // a class has its own weights, not my strength advice
  $('setup-load').innerHTML = session.gym
    ? `<h3>${esc(session.gym.note || 'Gym class')}</h3><p class="hint">From your gym class. Use the weight your coach gives you.</p>${e.pattern?.type === 'hold' || !e.cameraCoached ? '' : weightField('setup-weight', session.weight)}`
    : `<h3>${esc(goal)}</h3><p class="hint">${esc(a.why)}</p>${a.seconds || !e.cameraCoached ? '' : weightField('setup-weight', a.weight)}`;

  const cam = e.cameraCoached;
  document.querySelector('.shotcard').hidden = false;
  $('setup-diagram').hidden = !cam;
  $('setup-tips').hidden = !cam;
  $('setup-tips').open = $('setup-note').open = false;
  $('setup-rec').hidden = !cam || !Recorder.supported();
  $('setup-pattern').textContent = e.group === 'Other' ? '' : e.group;
  $('setup-muscles').hidden = !e.muscles;
  $('setup-muscles').innerHTML = e.muscles ? musclesHTML(e.muscles) : '';
  $('setup-brief').innerHTML = briefHTML(e);
  if (!cam) {
    $('setup-viewname').textContent = 'Log this one by hand';
    $('setup-text').textContent = 'The camera cannot see enough here to judge it honestly, so I will not guess.';
    $('setup-note').hidden = true;
    $('setup-start').textContent = 'Log a set';
    trainStep('setup');
    return;
  }

  $('setup-viewname').textContent = stance(e);
  $('setup-text').textContent = e.camera.where.replace(/^(Stand side-on|Face the phone|Face away from the phone)\.\s*/, '');
  if (onItsSide(e)) $('setup-text').textContent += ' Screen does not turn? Switch on Auto-rotate.';
  $('setup-diagram').innerHTML = shotFor(e);
  $('setup-why').textContent = e.camera.why;
  const notes = [e.note, e.pattern.realVideo ? null : 'This movement was only tested on photos of real people, not video. Expect some wrong calls, and trust your own feeling first.'].filter(Boolean);
  $('setup-note').hidden = !notes.length;
  $('setup-note').innerHTML = `<summary>Good to know</summary>${notes.map((n) => `<p>${esc(n)}</p>`).join('')}`;
  $('setup-start').textContent = 'Start camera';
  $('rec-auto').checked = !!store.settings().recordAuto;
  trainStep('setup');
}

/* Which muscles to use: a picture, their names in plain words, and one cue. */
function musclesHTML(m) {
  const warn = backWarning(m);
  return `<h3>Use these muscles</h3><div class="mus">${bodyPicture(m)}<div>
      ${m.main.map((k) => `<p class="mm"><i class="dot main"></i><b>${esc(k)}</b><small>${esc(WHERE[k])}</small></p>`).join('')}
      ${m.help.length ? `<p class="mm"><i class="dot help"></i><span>Helping</span><small>${esc(muscleList(m.help))}</small></p>` : ''}</div></div>
    <p class="mcue">${esc(m.cue)}</p>${warn ? `<p class="hint">${esc(warn)}</p>` : ''}`;
}

function briefHTML(e) {
  const quads = plan().profile.legs === 'quads' ? { squat: ['For more quads: heels on small plates or lifting shoes, chest tall, knees forward over your toes.'], lunge: ['For more quads: stay upright, take a shorter step and let the front knee travel forward.'],
    deadlift: [/trap/i.test(e.name) ? 'For more legs: start with your hips a little lower and your chest up, then push the floor away.' : 'A deadlift is always mostly hips and back. For more legs, use the trap bar.'] }[e.patternId] || [] : [];
  const points = [...quads, ...(e.pattern?.brief || []), ...e.tips];
  if (!points.length) return '<h3>How to do it well</h3><p class="hint">No special notes for this one.</p>';
  const watching = e.cameraCoached
    ? checksFor(e, e.view).filter((c) => c.severity !== 'tip').map((c) => c.cue)
    : [];
  return `<h3>How to do it well</h3><ol class="brief">${points.map((t) => `<li><span>${esc(t)}</span></li>`).join('')}</ol>
    ${watching.length ? `<p class="hint watch"><strong>I will watch for:</strong> ${watching.map((w) => esc(w.toLowerCase())).join(' · ')}</p>` : ''}`;
}

function trainStep(step) {
  for (const s of ['choose', 'setup', 'live', 'result']) $(`train-${s}`).hidden = s !== step;
  session.step = step;
  document.body.classList.toggle('flow', step !== 'choose');   // one thing at a time: no tab bar during a set
  window.scrollTo(0, 0);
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
  if (store.settings().recordAuto) await album.allow();      // also only allowed from a tap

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
  pose.newSet();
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

  session.guideSaid = performance.now(); session.turnSaid = 0; session.roomSaid = 0; session.wasWrong = session.praised = false; session.counted = 0; clearVerdict();
  const muscles = store.settings().muscles !== false ? e.muscles : null;
  session.muscles = muscles; session.lastRepAt = 0; session.remindedAt = -1; session.heldTo = 15;
  $('hud-muscle').innerHTML = muscles ? `<b>${esc(muscleList(muscles.main))}</b> ${esc(muscles.cue)}` : '';
  coach.say(`${e.name}. ${stance(e)}, ${e.fixedBar ? 'then take hold of the bar and hang' : 'and hold still when you are ready'}.`);
  if (muscles) coach.say(spoken(muscles));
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
function speakGuidance(state, now) {
  // Walking about before or after the set: which way you face means nothing yet.
  const guidance = state.guidance?.level === 'view' && !state.settled ? null : state.guidance;
  const text = guidance && !guidance.quiet ? guidance.text.split(/(?<=[.…])\s/)[0] : '';
  if (text !== session.guideText) { session.guideText = text; session.guideSince = now; return; }
  const turn = guidance?.level === 'view';
  // After the first rep it is usually just you putting the weights down.
  const patience = guidance?.patience || (state.reps ? 5000 : 2000);
  if (!text || now - session.guideSince < patience || now - session.guideSaid < (turn && !session.turnSaid ? 5000 : 9000)) return;
  if (turn && ++session.turnSaid > 3) return;      // said three times: the banner stays, the voice stops nagging
  if (guidance.level === 'room' && ++session.roomSaid > 2) return;
  session.guideSaid = now;
  coach.say(text);
}

function clearVerdict() {
  session.verdictTill = 0;
  $('hud-verdict').textContent = ''; $('hud-verdict').hidden = true;
  $('hud-count').dataset.rep = '';
  if (session.entry.pattern.type !== 'hold') $('hud-countsub').textContent = 'reps';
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
  const who = pose.who;
  const lms = pose.detect(shot || video, now, session.analyzer.reps > 0 || session.analyzer.holdMs > 0, session.analyzer.armed);
  if (pose.who !== who) { session.analyzer.reset(); session.counted = 0; }       // that was somebody else: start afresh with you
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
    ? `${VIEW_WORD[state.view] || state.view}${wrongView ? ' ✕' : ' ✓'}` : 'Finding you…';
  chip.classList.toggle('bad', !!wrongView);

  const g = $('hud-guidance');
  if (state.guidance) {
    // At a wrong angle: a picture of how to stand. Once the set is going it moves to
    // the top, out of the way, and gives up its place to a form warning.
    const key = `${state.guidance.text}${wrongView}${state.armed}`;
    if (g.dataset.key !== key) {
      g.dataset.key = key;
      if (wrongView) g.innerHTML = `${shotFor(e)}<div><strong>${esc(TURN[state.guidance.want])}</strong><span>${state.armed ? (e.pattern.type === 'hold' ? 'Timing you, but not judging your form from here.' : 'Counting your reps, but not judging your form from here.') : 'I cannot judge your form from this angle.'}</span></div>`;
      else g.textContent = state.guidance.text;
    }
    g.classList.toggle('turn', !!wrongView);
    g.classList.toggle('small', !!wrongView && state.armed);
    g.hidden = !!wrongView && state.armed && state.activeFaults.length > 0;
  } else g.hidden = true;
  if (wrongView) session.wasWrong ||= state.settled;
  // Only useful before the set, and once is enough.
  else if (session.wasWrong && session.turnSaid > 0 && !session.praised && !state.reps && state.settled && e.goodViews.includes(state.view)) { session.praised = true; coach.say('Good. That is the right angle.'); }
  speakGuidance(state, now);
  if (state.started) {
    const go = e.pattern.type === 'hold' ? 'Go. Hold it there.' : 'Go.';
    coach.say(wrongView ? `${go} I will ${e.pattern.type === 'hold' ? 'time you' : 'count'}, but I cannot judge your form from this angle.` : go, { interrupt: true });
  }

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

  // What was seen in the rep you just finished, readable from three metres: the big
  // number turns green, or orange with what to change at the top.
  const verdict = $('hud-verdict');
  if (state.newRep && state.newRep.score != null) {
    const worst = state.newRep.faults[0];
    verdict.textContent = worst ? `Rep ${state.newRep.index}: ${worst.cue}` : '';
    $('hud-count').dataset.rep = worst ? 'fix' : 'good';
    $('hud-countsub').textContent = worst ? 'reps' : 'reps ✓ good form';
    session.verdictTill = now + (worst ? 2500 : 1500);
  }
  if (session.verdictTill && now > session.verdictTill) clearVerdict();
  verdict.hidden = !verdict.textContent || !cueEl.hidden || !!wrongView;

  // Between corrections: the muscle to use. A form warning always goes first.
  $('hud-muscle').hidden = !session.muscles || !cueEl.hidden || !!wrongView || !verdict.hidden;

  recorder.frame((ctx, w, h) => paint(ctx, w, h, video, state, shot), {
    name: e.name, date: today(), count: $('hud-count').textContent, countLabel: $('hud-countsub').textContent.replace(' form', ''),
    score: $('hud-score').textContent, cue: state.ok && top ? { text: top.cue, severity: top.severity } : null,
  });

  if (session.muscles && e.pattern.type === 'hold' && !top && state.holdMs >= session.heldTo * 1000) { session.heldTo += 20; coach.say(session.muscles.cue); }
  if (state.newRep) {
    const r = state.newRep;
    const worst = r.faults[0];
    if (worst && worst.severity !== 'tip') coach.cue(worst.id, worst.cue, { interrupt: worst.severity === 'danger' });
    // Getting ready was taken out of the count: the voice never says a number twice, or a lower one.
    else if (r.index > session.counted && (r.score == null || r.score >= 85)) {
      // From rep 3, about every fourth good rep: the number, then the cue. Not on fast reps: no time for it.
      const slow = session.lastRepAt && now - session.lastRepAt > 2000;
      if (session.muscles && slow && r.index - session.remindedAt >= 4) { session.remindedAt = r.index; coach.say(`${r.index}. ${session.muscles.cue}`); }
      else coach.count(r.index);
    }
    session.lastRepAt = now;
    session.counted = Math.max(session.counted, r.index);
  }
}

/* How the camera picture fills a space. On a tall phone it fills it all. On an
 * unfolded or sideways phone that would cut off your head and feet, so there the
 * whole picture is shown instead. */
function fit(w, h, vw, vh) {
  const cover = Math.max(w / vw, h / vh), whole = Math.min(w / vw, h / vh);
  const lostHeight = 1 - h / (vh * cover), lostWidth = 1 - w / (vw * cover);
  return lostHeight > 0.06 || lostWidth > 0.32 ? whole : cover;
}

/* Draw the camera picture (optional) and the skeleton to fill a w × h area. The
 * screen and the recording use the same code, so they can never disagree. */
function paint(ctx, w, h, video, state, picture) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) return;
  const scale = fit(w, h, vw, vh);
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
    : worst?.severity === 'danger' ? '#ff453a' : worst ? '#ff9f0a' : '#30d158';
  const size = Math.max(0.8, vh * scale / 860);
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
  if (video.videoWidth) video.style.objectFit = fit(w, h, video.videoWidth, video.videoHeight) * video.videoHeight > h - 1 && fit(w, h, video.videoWidth, video.videoHeight) * video.videoWidth > w - 1 ? 'cover' : 'contain';
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  paint(ctx, w, h, video, state, null);
}

/* ===================== recording ===================== */

async function startRecording() {
  if (recorder.active || !session.running) return;
  if (!Recorder.supported()) { toast('This browser cannot record. Update your phone, or use Safari or Chrome.'); return; }
  const box = $('overlay'), cam = $('cam');
  const shape = cam.style.objectFit === 'contain' ? cam.videoHeight / cam.videoWidth : box.clientHeight / box.clientWidth;   // no black bars in the video
  try {
    await recorder.start(shape, !!store.settings().recordSound, () => { toast('Stopped at 10 minutes'); stopRecording(); });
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
  const file = new File([blob], `FormCoach-${name}-${today()}-${stamp}${String(new Date().getSeconds()).padStart(2, '0')}.${/webm/.test(blob.type) ? 'webm' : 'mp4'}`, { type: blob.type });
  dropVideo();
  session.video = { file, url: URL.createObjectURL(blob) }; session.videoSaved = false;
  // Android can save it straight away. An iPhone only allows it from a tap.
  if (!isIOS()) await keepVideo(true);
  else if (session.running) toast('Recording stopped. You can save it after the set.');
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
  const { file } = session.video;
  box.innerHTML = `<h3>Your video</h3><video controls playsinline preload="metadata" src="${session.video.url}"></video>
    ${isIOS() ? `<button class="btn tinted" id="video-save">Save to my phone · ${mb} MB</button>
    <p class="hint" id="video-help">In the list that opens, tap <strong>Save Video</strong>. It goes to Photos.</p>`
    : session.video.inAlbum ? `<p class="saved" id="video-help"><strong>Saved in your album “${esc(album.name())}”</strong><br>${esc(file.name)}</p>
    <p class="hint">Open Gallery or Photos, then Albums. A new album can take a minute to appear.</p>`
    : `<p class="saved" id="video-help"><strong>Sent to your phone’s Download folder</strong><br>${esc(file.name)}</p>
    ${album.supported() ? (album.name() ? `<button class="btn primary" id="video-album">Save to my album “${esc(album.name())}”</button>`
      : `<div class="albumhelp"><h3>Want videos in your photo album?</h3><p class="hint">Do this once. After that it happens by itself.</p>
    <ol><li>Tap the blue button. Your phone’s folder page opens.</li><li>Open <strong>Pictures</strong>. Tap <strong>New folder</strong> (or ⋮, then New folder) and name it <strong>Form Coach</strong>.</li><li>Tap <strong>Use this folder</strong>, then <strong>Allow</strong>.</li></ol>
    <button class="btn primary" id="video-album">Make my album</button></div>`)
      : '<p class="hint">In Gallery or Photos, look under Albums for “Download”.</p>'}
    ${navigator.canShare?.({ files: [file] }) ? '<button class="btn tinted" id="video-share">Send to another app</button>' : ''}
    <button class="btn text" id="video-save">Save to Download again · ${mb} MB</button>`}`;
}

async function keepVideo(first = false) {
  const v = session.video;
  if (first && album.name() && await album.save(v.file)) {
    v.inAlbum = session.videoSaved = true;
    toast(`Video saved in your album “${album.name()}”`);
    return;
  }
  const how = await saveVideo(session.video.file, isIOS());
  if (how === 'cancelled') return;
  session.videoSaved = true;
  toast(how === 'shared' ? 'Done. Check your Photos.' : 'Video saved in your Download folder');
}

/* Choose the album (once) and put this video, if there is one, in it. */
async function setAlbum(change) {
  try {
    if (change || !album.name()) { if (!await album.choose()) return; } else if (!await album.allow()) { toast('Your phone did not allow it. Tap again and choose Allow.'); return; }
  } catch { toast('Your phone did not open the folder page. Videos stay in Download.'); return; }
  const v = session.video;
  if (v) {
    toast('Saving…');
    if (await album.save(v.file)) { v.inAlbum = session.videoSaved = true; toast(`Saved in your album “${album.name()}”`); }
    else { await album.forget(); toast('That folder did not work. Please choose another one.'); }
    if (session.video === v) showVideo();
  } else toast(`Videos now go to “${album.name()}”`);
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

  $('result-name').textContent = e.name;
  $('result-head').innerHTML = `<div><div class="result-big">${esc(main)}</div><div class="result-label">${hold ? 'seconds' : `rep${sum.reps === 1 ? '' : 's'}`}</div></div>
    <div>${charts.gauge(sum.avgScore, 'form score', scoreClass(sum.avgScore))}</div>`;

  session.rir = null;
  $('result-load').innerHTML = hold ? '' : `<h3>Check the numbers</h3>
    ${stepper('result-repcount', 'reps', sum.reps, 1)}${weightField('result-weight', session.weight)}
    <p class="lab">How many more could you have done?</p>
    <div class="seg" id="result-rir">${['0', '1', '2', '3', '4+'].map((t, i) => `<button type="button" class="chip" data-rir="${i}" aria-pressed="false">${t}</button>`).join('')}</div>`;
  $('result-load').hidden = hold;
  $('result-posture').innerHTML = `<h3>Posture</h3><div>${postureBars(sum.posture)}</div>
    ${e.pattern.realVideo ? '' : '<p class="hint">Still learning: this movement was only tested on photos of real people, not video. Trust your own feeling first.</p>'}`;
  $('result-posture').hidden = sum.avgScore == null;
  $('result-quad').hidden = sum.quad == null;
  $('result-quad').innerHTML = sum.quad == null ? '' : quadCard(sum.quad);

  // Say plainly what was not judged, and which way to stand next time.
  const missed = session.analyzer.unjudged(), total = hold ? sum.holdSec : sum.repLog.length;
  const noForm = total > 0 && sum.avgScore == null;
  $('result-angle').hidden = !(noForm || missed > total * 0.2);
  $('result-angle').innerHTML = `${shotFor(e)}<div><h3>${noForm ? (hold ? 'Timed, but form not judged' : 'Reps counted, but form not judged') : hold ? `${missed} seconds not judged` : `${missed} of ${total} reps not judged`}</h3>
    <p>${e.view === 'side' ? 'Next time stand side-on to the phone.' : e.view === 'front' ? 'Next time face the phone.' : 'Next time turn your back to the phone.'} ${esc(e.camera.why)}</p></div>`;

  // Problem and fix together, worst first, never more than three at once.
  const advice = session.analyzer.coaching();
  $('result-faults').hidden = noForm && !advice.length;     // never call a set clean that was not judged
  $('result-faults').innerHTML = advice.length
    ? `<h3>Work on this next</h3><div>${advice.slice(0, 3).map((f) =>
        `<div class="fault-item sev-${f.severity}"><div class="fault-top"><strong>${esc(f.cue)}</strong>${f.severity === 'danger' ? '<span class="tag-danger">Stop and fix</span>' : ''}<span class="fault-n">${esc(f.count)}${f.unit || '×'}</span></div>
         <p>${esc(f.fix || '')}</p>${f.approximate ? '<p class="approx">An estimate from your head and shoulders. A camera cannot see your spine.</p>' : ''}</div>`).join('')}</div>`
    : !hold && !sum.repLog.length ? '<h3>No full reps seen</h3><p class="hint">Check that your whole body was in the picture. You can still type your reps below.</p>'
    : `<h3>Clean set</h3><p class="hint">${hold ? 'You held the line. Next time add ten seconds, or add weight.' : 'Nothing to fix. Next time add a rep, or add weight.'}</p>`;

  $('result-reps').hidden = sum.avgScore == null;
  $('result-reps').innerHTML = hold
    ? `<h3>Hold quality</h3><p class="hint">Good position for ${sum.avgScore}% of the time.</p>`
    : `<h3>Rep by rep</h3><div class="repdots">${sum.repLog.map((r, i) =>
        `<span class="repdot ${r.score == null ? 'none' : scoreClass(r.score)}" role="img" aria-label="Rep ${i + 1}: ${r.score == null ? 'not judged' : `${r.score} of 100`}">${r.score ?? '–'}</span>`).join('')}</div>`;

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
  toast('Set saved');
  dropVideo();
  const home = session.gym || !planItem(session.entry.id) ? '#home' : '#plan';
  if (again) chooseExercise(session.entry.id, true);
  else if (location.hash === '#train') { session.step = 'choose'; history.replaceState(null, '', home); route(); }
  else location.hash = home;
}

/* 8 degrees: the point where a squat became quad-led in the one study that
 * measured it (see science.js). */
const QUAD_AT = 8;
function quadCard(q) {
  const wants = plan().profile.legs === 'quads';
  return `<h3>${q >= QUAD_AT ? 'Quads led' : q <= -QUAD_AT ? 'Hips led' : 'Quads and hips shared the work'}</h3>
    <p class="hint">At the bottom your shin leaned ${q >= 0 ? `${q}° more` : `${-q}° less`} than your back. From ${QUAD_AT}° more, the quads lead.${wants && q < QUAD_AT
    ? ' To get there: heels on small plates or lifting shoes, chest tall, knees forward over your toes.' : ''}</p>`;
}

/* ===================== posture ===================== */

const word = (n) => (n >= 90 ? 'Excellent' : n >= 80 ? 'Good' : n >= 65 ? 'Fair' : 'Needs work');

function postureBars(p, before = {}) {
  return Object.entries(AREAS).map(([a, label]) => {
    const v = p[a];
    if (v == null) return `<div class="pbar off"><span>${esc(label)}</span><span class="pnone">not visible from here</span></div>`;
    const d = before[a] == null ? 0 : v - before[a];
    return `<div class="pbar"><span>${esc(label)}</span><span><small>${d > 1 ? `▲ ${d}  ` : d < -1 ? `▼ ${-d}  ` : ''}${word(v)}</small> <b>${v}</b></span>
      <div class="ptrack"><i class="${scoreClass(v)}" style="width:${Math.max(3, v)}%"></i></div></div>`;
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
function markDone(id, sets) { store.tickGym(id); planner.markDone(plan(), today(), id, sets); store.save(); }

function adviceFor(e) {
  const target = planner.targetFor(plan(), today(), e);
  const db = store.load(), unit = store.settings().unit || 'kg';
  return { target, ...(target.unit === 's' ? planner.suggestHold(db, e, target) : planner.nextSet(db, e, target, today(), unit)) };
}
function loadText(a) {
  if (a.seconds) return `${a.seconds} seconds`;
  if (a.weight == null) return 'choose a weight';
  return a.weight === 0 ? 'bodyweight' : `${a.weight} ${a.unit}`;
}
/* A number with big − and + buttons: easier than a keyboard with chalk on your hands. */
function stepper(id, label, value, step) {
  return `<div class="stepper"><button type="button" data-step="${-step}" data-for="${id}" aria-label="Less">${icon('minus')}</button>
    <label for="${id}"><input type="number" id="${id}" inputmode="decimal" min="0" step="any" value="${value == null ? '' : esc(value)}" placeholder="–">${label}</label>
    <button type="button" data-step="${step}" data-for="${id}" aria-label="More">${icon('plus')}</button></div>`;
}
function weightField(id, value) {
  const u = unitNow();
  const e = session.entry;
  return stepper(id, /dumbbell/i.test(e.name) ? `${u}, one dumbbell` : planner.isBodyweight(e) ? `${u} extra, 0 = just you` : u, value, u === 'lb' ? 5 : 2.5);
}

function readWeight(id) {
  const v = parseFloat($(id).value);
  return isFinite(v) && v >= 0 ? v : null;
}

function sessionRows(c) {
  return c.session.items.map((it) => {
    const e = planner.entryOf(it), a = adviceFor(e), n = c.done[it.key] || 0, done = n >= it.sets;
    const load = a.seconds ? `${it.sets} × ${a.seconds} s` : `${a.weight == null ? '' : `<span class="act-${a.action}">${esc(loadText(a))}</span> · `}${it.sets} × ${range(it)}`;
    return `<div class="prow ${done ? 'done' : ''}">
      <button class="li prow-go" data-ex="${esc(it.id)}">${done ? `<span class="badge">${icon('check')}</span>` : badge(e.group)}
        <span class="li-main"><b>${esc(it.name)}</b><small>${load}</small>${it.pair ? `<small>Take turns with ${esc(c.session.items.findIndex((x) => x.name === it.pair) > c.session.items.indexOf(it) ? 'the next one' : 'the one above')}</small>` : ''}</span>
        ${n && !done ? `<span class="count-pill">${n}/${it.sets}</span>` : ''}</button>
      ${it.target ? '<span class="star" role="img" aria-label="My priority">★</span>' : `<button class="swap" data-swap="${esc(it.key)}" aria-label="Swap ${esc(it.name)} for another exercise">${icon('swap')}</button>`}</div>`;
  }).join('');
}

function renderPlan() {
  const p = plan(), c = planner.current(p, today()), g = planner.scheme(p.profile);
  store.save();
  renderTarget($('plan-target'));
  $('plan-goal').textContent = `${g.labels} · ${p.profile.days} days a week`;
  $('plan-today').innerHTML = `<h2 class="sec">${esc(c.session.title)} <span>${c.finished ? 'done' : `about ${c.session.minutes} min`}</span></h2>
    <div class="group pics">${sessionRows(c)}</div>
    ${c.finished ? '<p class="foot">Finished for today. Rest well.</p>' : '<p class="foot">Warm up with 2–3 lighter sets of the first lift.</p><div class="pad"><button class="btn primary" id="plan-finish">Finish workout</button></div>'}`;
  const done = store.cardioThisWeek();
  $('plan-cardio').innerHTML = `<h2 class="sec">Cardio <span>${done} of 150 min this week</span></h2>
    <div class="card"><div class="ptrack"><i class="good" style="width:${Math.min(100, done / 1.5)}%"></i></div>
    <div class="pills">${[10, 20, 30].map((m) => `<button class="btn tinted" data-cardio="${m}">+${m} min</button>`).join('')}</div></div>
    <p class="foot">Brisk walking, cycling or rowing. You should be able to talk but not sing.</p>`;
  const sets = planner.weeklySets(c.week);
  $('plan-week').innerHTML = `<h2 class="sec">My week</h2><div class="group">
    ${c.week.map((d, i) => `<details class="li-more ${i === c.idx ? 'now' : ''}"><summary><b>${esc(d.title)}</b><small>${d.minutes} min</small></summary>
      <ul>${d.items.map((it) => `<li>${esc(it.name)} — ${it.sets} × ${range(it)}</li>`).join('')}${d.cardio ? `<li>Cardio — ${d.cardio} min</li>` : ''}</ul></details>`).join('')}
    <details class="li-more"><summary>Why this program</summary><p>${esc(g.why)}</p><p>The big lifts stay the same so you can see progress. Smaller ones change every four weeks.</p>
      <p>Sets per muscle each week: ${Object.entries(sets).map(([m, n]) => `${m} ${Math.round(n)}`).join(', ')}.</p></details></div>${proteinLine(p.profile)}`;
  $('pf-goal').innerHTML = Object.entries(planner.GOALS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  $('pf-second').innerHTML = `<option value="">None</option>${$('pf-goal').innerHTML}`;
  $('pf-second').value = p.profile.second || '';
  $('pf-focus').innerHTML = Object.keys(planner.FOCUS).map((m) => `<button type="button" class="chip ${p.profile.focus.includes(m) ? 'on' : ''}" data-focus="${m}" aria-pressed="${p.profile.focus.includes(m)}">${m}</button>`).join('');
  $('pf-legs').innerHTML = Object.entries(planner.LEGS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
  $('pf-legs').value = p.profile.legs || 'balanced';
  fillTargetForm(p.profile.target);
  $('pf-days').innerHTML = [2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n} days</option>`).join('');
  $('pf-minutes').innerHTML = [30, 45, 60, 75, 90].map((n) => `<option value="${n}">${n} min</option>`).join('');
  $('pf-goal').value = p.profile.goal; $('pf-days').value = p.profile.days;
  $('pf-minutes').value = p.profile.minutes; $('pf-equip').value = p.profile.equip;
  $('pf-avoid').innerHTML = Object.entries(planner.AVOID).map(([k, l]) =>
    `<label class="li"><span>${l}</span><input type="checkbox" class="toggle" value="${k}" ${p.profile.avoid.includes(k) ? 'checked' : ''}></label>`).join('');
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
  if (type === 'improve') return e.pattern?.type === 'hold' ? 'For a hold, choose “Hold for a time”.' : { type, by: null, name: e.name };
  if (type === 'hold' && e.pattern?.type !== 'hold') return `${e.name} is not a hold. Choose a plank or a carry, or change the target type.`;
  if (type !== 'hold' && e.pattern?.type === 'hold') return `${e.name} is measured in time. Change the target to “Hold for a time”.`;
  return { ...t, name: e.name, ...(type === 'lift' ? { kg: planner.toKg(v, unitNow()) } : type === 'reps' ? { reps: Math.round(v) } : { seconds: Math.round(v) }) };
}

/* Eating matters as much as training for changing your shape, so say how much. */
function proteinLine(profile) {
  if (![profile.goal, profile.second].some((g) => ['recomp', 'fatloss'].includes(g))) return '';
  const kg = (store.load().body || []).filter((b) => b.kg).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.kg;
  return `<p class="foot"><strong>Protein:</strong> ${kg ? `about ${Math.round(kg * 1.9 / 5) * 5} g a day at your weight` : 'about 1.9 g a day for every kg you weigh. Save your weight in Results and I will work it out'}. Have kidney problems? Ask your doctor first.</p>`;
}

function submitPlan(ev) {
  ev.preventDefault();
  const db = store.load();
  const target = readTarget();
  if (typeof target === 'string') { $('pf-error').textContent = target; $('sheet-goal').scrollTo(0, 0); return; }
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
  syncTargets(db.plan); store.save(); $('sheet-goal').close(); renderPlan(); window.scrollTo(0, 0);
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
    el.innerHTML = `<p class="eyebrow">My priority</p><h3>${esc(t.name)}: ${esc(val(st.now))}</h3>${hv ? `<p>Heaviest: +${inUnit(hv.kg)} ${unitNow()} × ${hv.reps}</p>` : ''}<p class="hint">${esc(st.text)}</p>`;
    return;
  }
  const show = (v) => (v == null ? '–' : t.type === 'reps' ? `${v} reps` : t.type === 'hold' ? `${v} s` : `${inUnit(v)} ${unitNow()}`);
  const what = t.type === 'weight' ? `Body weight ${show(t.kg)}` : `${t.name}: ${show(st.goal)}`;
  const warn = planner.targetWarning(store.load(), t, today());
  el.innerHTML = `<p class="eyebrow">My target${t.by ? ` by ${niceDate(t.by)}` : ''}</p><h3>${esc(what)}</h3>
    <div class="ptrack"><i class="good" style="width:${Math.round(st.share * 100)}%"></i></div>
    <p>Now ${esc(show(st.now))}${t.type === 'lift' && st.now ? ' <span class="opt">(estimate for one rep)</span>' : ''} · ${Math.round(st.share * 100)}% there</p>
    <p class="hint">${esc(st.text.replace(/\d{4}-\d\d-\d\d/g, niceDate))}${warn ? ` ${esc(warn)}` : ''}</p>`;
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
    store.addBody(v); ev.target.reset(); $('sheet-body').close(); renderProgress(); toast('Saved');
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
  $('body-unit').textContent = u;

  const span = stats.period(f, today(), all);
  const rs = stats.pick(all, f, span), t = stats.totals(rs);
  const prev = span.before ? stats.pick(all, f, span.before) : [], tp = prev.length ? stats.totals(prev) : null;
  const { size, list } = stats.buckets(rs, span);
  const d1 = nameDate(span.from, 'day').label, d2 = nameDate(span.to, 'day').label;
  $('d-span').textContent = `${d1} – ${d2}`;
  const series = (fn) => list.map((b) => ({ ...nameDate(b.key, size), value: fn(b) }));
  const per = `per ${size}`;
  const change = (now, was, unit = '') => { if (was == null || now == null) return ''; const d = Math.round(now - was); return `<small>${d ? `${d > 0 ? '▲' : '▼'} ${charts.compact(Math.abs(d))}${unit} vs before` : 'Same as before'}</small>`; };
  const tile = (label, value, delta) => `<div class="tile"><span>${label}</span><b>${value}</b>${delta}</div>`;
  const card = (title, hint, body) => `<div class="card"><h3>${title}</h3>${hint ? `<p class="hint">${hint}</p>` : ''}${body}</div>`;

  const post = stats.posture(rs), best = stats.bests(rs);
  const isTarget = plan().profile.target, goalKg = isTarget?.type === 'lift' && isTarget.name === f.name ? inUnit(isTarget.kg) : null;
  const result = (r) => (r.kind === 'cardio' ? `${r.minutes} min` : r.sec ? `${r.sec} s` : `${r.shown ? `${r.shown} ${esc(r.unit)} × ` : ''}${r.perSet ? `${r.perSet}${r.sets > 1 ? ` × ${r.sets} sets` : ''}` : r.reps}`);
  const body = (db.body || []).filter((b) => b.date >= span.from && b.date <= span.to).sort((a, b) => (a.date < b.date ? -1 : 1));

  const histRow = (r) => `<div class="li">${badge(r.kind === 'cardio' ? 'Cardio' : r.group)}<span class="li-main"><b class="item-title">${esc(r.name)}</b><small>${niceDate(r.date)} · ${result(r)}</small></span>
    <span class="right">${r.score != null ? `<span class="pill ${scoreClass(r.score)}">${r.score}</span>` : ''}<button class="del" data-del-row="${esc(r.ref)}" data-from="${r.from}" aria-label="Delete ${esc(r.name)} ${esc(r.date)}">✕</button></span></div>`;

  $('dash').innerHTML = `
    <div class="card" id="d-target" hidden></div>
    <div class="tiles">
      ${tile('Days trained', t.days, change(t.days, tp?.days))}
      ${tile('Sets', charts.compact(t.sets), change(t.sets, tp?.sets))}
      ${tile(`Weight moved (${u})`, charts.compact(Math.round(planner.fromKg(t.moved, u))), change(planner.fromKg(t.moved, u), tp && planner.fromKg(tp.moved, u)))}
      ${tile('Posture score', t.score == null ? '–' : Math.round(t.score), change(t.score, tp?.score))}
      ${t.minutes || f.kind === 'cardio' ? tile('Cardio minutes', t.minutes, change(t.minutes, tp?.minutes)) : ''}
    </div>
    <div class="cards">
    ${!all.length ? card('Nothing here yet', '', '<p class="hint">Do your first set and your results appear here.</p>') : ''}
    ${f.name && best[0]?.max ? card('My strength', `Best estimated one-rep max ${per}, in ${u}. Tap a point for its value.`, charts.line(series((b) => (b.max ? inUnit(b.max) : null)), { unit: u, title: 'Estimated one-rep max', goal: goalKg })) : ''}
    ${!all.length ? '' : f.kind === 'cardio' ? card('Cardio', `Minutes ${per}`, charts.columns(series((b) => b.minutes), { unit: 'min', title: 'Cardio minutes' }))
      : card('Sets', `${per[0].toUpperCase()}${per.slice(1)}`, charts.columns(series((b) => b.sets), { unit: 'sets', title: 'Sets' }))
      + card('Weight moved', `${u} ${per}`, charts.columns(series((b) => Math.round(planner.fromKg(b.moved, u))), { unit: u, title: 'Weight moved' }))
      + card('Posture score', `Average ${per}, out of 100`, charts.line(series((b) => (b.score == null ? null : Math.round(b.score))), { title: 'Posture score', lo: 0, hi: 100 }))
      + (rs.some((r) => r.quad != null) ? card('Quads or hips?', `Side-on squats and lunges. ${QUAD_AT}° or more means the quads lead.`, charts.line(series((b) => (b.quad == null ? null : Math.round(b.quad))), { unit: '°', title: 'Quad lean', lo: -40, hi: 40, goal: QUAD_AT })) : '')
      + card('Posture by body part', tp ? 'The arrow compares with the same length of time before.' : '', Object.keys(post).length ? postureBars(post, stats.posture(prev)) : charts.empty('Do a camera set to see this.'))
      + card('My most common mistakes', 'How many reps had each one. Work on the top one first.', charts.ranked(stats.mistakes(rs), 'No mistakes recorded for this choice.'))}
    ${[['kg', 'Body weight', u, (b) => inUnit(b.kg)], ['ratio', 'Shoulders compared with waist', '', (b) => Math.round(100 * b.shoulders / b.waist) / 100], ['shoulders', 'Shoulders', 'cm', (b) => b.shoulders], ['arm', 'Upper arm', 'cm', (b) => b.arm], ['waist', 'Waist', 'cm', (b) => b.waist]].map(([k, title, unit, fn]) => {
      const pts = body.filter((b) => (k === 'ratio' ? b.shoulders && b.waist : b[k]));
      return pts.length ? card(title, k === 'ratio' ? 'Shoulders ÷ waist. Going up means a wider upper body and a smaller waist.' : unit === 'cm' ? 'In cm' : `In ${unit}`,
        charts.line(pts.map((b) => ({ ...nameDate(b.date, 'day'), value: fn(b) })), { unit, title, digits: k === 'ratio' ? 2 : 1, goal: k === 'kg' && isTarget?.type === 'weight' ? inUnit(isTarget.kg) : null })) : '';
    }).join('')}
    ${best.length && !f.name ? card('My best results', '', `<div class="group pics">${best.slice(0, 6).map((r) => `<button class="li" data-name="${esc(r.name)}">${badge(groupOf(r.name))}<span class="li-main"><b>${esc(r.name)}</b><small>${niceDate(r.date)} · ${result(r)}</small></span>
      ${r.max ? `<span class="right"><span><b>${Math.round(planner.fromKg(r.max, u))} ${u}</b><small>one rep, est.</small></span></span>` : ''}${icon('chevron')}</button>`).join('')}</div>`) : ''}
    ${rs.length ? card('All results', `${rs.length} in this period`, `<div class="hist group pics">${rs.slice(0, 5).map(histRow).join('')}${rs.length > 5 ? `<details class="li-more hist-more"><summary><b>Show ${rs.length > 60 ? 'the newest 60' : 'all'}</b></summary></details>${rs.slice(5, 60).map((r) => histRow(r).replace('class="li"', 'class="li later"')).join('')}` : ''}</div>`) : ''}</div>`;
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
  const e = BY_NAME[$('lift-name').value.trim().toLowerCase()];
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
  $('log-list').className = 'group pics';
  $('log-list').innerHTML = lifts.length
    ? lifts.map((l) => `<div class="li">${badge(groupOf(l.name))}<span class="li-main"><b>${esc(l.name)}</b>
        <small>${niceDate(l.date)} · ${l.weight ? `${esc(l.weight)} ${esc(l.unit || 'kg')}` : 'bodyweight'} × ${esc(l.reps)} · ${esc(l.sets)} set${l.sets === 1 ? '' : 's'}${l.note ? ` · ${esc(l.note)}` : ''}</small></span>
        <button class="del" data-del-lift="${esc(l.id)}" aria-label="Delete ${esc(l.name)} ${esc(l.date)}">✕</button></div>`).join('')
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
  $('set-muscles').checked = s.muscles !== false;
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
  $('science').innerHTML = SCIENCE.map((x) => `<details class="li-more"><summary><span>${esc(x.topic)}</span><span class="sure ${x.sure}">${SURE[x.sure]}</span></summary>
    <p>${esc(x.text)}</p><p>Used for: ${esc(x.used)}.${x.year ? ` Published ${x.year}.` : ''}${x.link ? ` <a href="${esc(x.link)}" target="_blank" rel="noopener">Read the source</a>` : ''}</p></details>`).join('');
  $('set-album').hidden = !album.supported() || isIOS();
  $('album-name').textContent = album.name() || 'Not set';
  $('about-version').textContent = VERSION;
  $('about-engine').textContent = pose.ready
    ? `Tracking is loaded (${pose.modelKey}, ${pose.delegate}).` : '';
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
  $('set-album').addEventListener('click', async () => { await setAlbum(true); renderSettings(); });
  $('set-muscles').addEventListener('change', () => store.setSetting('muscles', $('set-muscles').checked));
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
  // The phone's own back button: never throw away a set by accident.
  window.addEventListener('popstate', () => {
    if (session.step === 'live' || session.step === 'result') {
      history.pushState(null, '', '#train');
      if (session.running) stopLive(true); else toast('Save or discard this set first');
    } else if (session.step === 'setup' && location.hash === '#train') trainStep('choose');
  });
  $('plan-edit').addEventListener('click', () => { renderPlan(); $('pf-error').textContent = ''; $('sheet-goal').showModal(); $('sheet-goal').scrollTo(0, 0); });
  $('body-open').addEventListener('click', () => $('sheet-body').showModal());
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (ev) => { if (ev.target === d || ev.target.closest('[data-close]')) d.close(); });

  document.addEventListener('click', (ev) => {
    const st = ev.target.closest('[data-step]');
    if (st) {
      const el = $(st.dataset.for);
      el.value = Math.max(0, Math.round(((parseFloat(el.value) || 0) + +st.dataset.step) * 100) / 100);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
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
      for (const b of document.querySelectorAll('[data-rir]')) { b.classList.toggle('on', b === ri); b.setAttribute('aria-pressed', b === ri); }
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

  $('setup-back').addEventListener('click', () => history.back());
  $('setup-start').addEventListener('click', startLive);
  $('btn-finish').addEventListener('click', () => stopLive(true));
  $('btn-flip').addEventListener('click', async () => {
    session.facing = session.facing === 'user' ? 'environment' : 'user';
    try {
      await pose.startCamera($('cam'), session.facing);
      pose.newSet();
      document.querySelector('.stage').classList.toggle(
        'mirror', session.facing === 'user' && store.settings().mirror !== false);
    } catch { toast('Could not switch camera'); }
  });

  $('result-save').addEventListener('click', () => saveSet(false));
  $('result-again').addEventListener('click', () => saveSet(true));
  $('result-discard').addEventListener('click', () => { if (mayLeave()) { dropVideo(); trainStep('choose'); history.back(); } });
  $('btn-rec').addEventListener('click', () => { if (recorder.active) stopRecording(); else { album.allow(); startRecording(); } });
  $('rec-auto').addEventListener('change', () => store.setSetting('recordAuto', $('rec-auto').checked));
  $('set-recsound').addEventListener('change', () => store.setSetting('recordSound', $('set-recsound').checked));
  $('result-video').addEventListener('click', (ev) => { if (ev.target.closest('#video-save')) keepVideo(); if (ev.target.closest('#video-album')) setAlbum(); if (ev.target.closest('#video-share')) saveVideo(session.video.file, true); });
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
gym.wire({ toast, refresh: renderHome, open: (id, item) => (BY_ID[id] ? chooseExercise(id, false, item) : toast('Tick it off by hand')) });
album.load();
route();
gym.takeShared();

if ('serviceWorker' in navigator) {
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) applyUpdate(); had = true; });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline mode simply off */ });
  });
}
