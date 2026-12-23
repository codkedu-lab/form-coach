/* app.js — screens, navigation and the live coaching loop. */

import { EXERCISES, BY_ID, MANUAL_LIFTS } from './exercises.js';
import { Analyzer } from './analyzer.js';
import { PoseEngine } from './pose.js';
import { Coach } from './coach.js';
import { SKELETON } from './geom.js';
import * as store from './store.js';
import * as charts from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TABS = ['home', 'train', 'log', 'progress', 'settings'];

const pose = new PoseEngine();
const coach = new Coach(() => store.settings());

const session = {
  exercise: null,
  analyzer: null,
  running: false,
  rafId: null,
  facing: 'user',
  startedAt: 0,
  wakeLock: null,
  lastCueShown: '',
};

/* ===================== navigation ===================== */

function show(tab) {
  if (!TABS.includes(tab)) tab = 'home';
  if (session.running && tab !== 'train') stopLive(false);
  for (const t of TABS) {
    $(`view-${t}`).classList.toggle('active', t === tab);
  }
  for (const a of document.querySelectorAll('.tabs a')) {
    a.classList.toggle('on', a.dataset.tab === tab);
  }
  window.scrollTo(0, 0);
  if (tab === 'home') renderHome();
  if (tab === 'log') renderLog();
  if (tab === 'progress') renderProgress();
  if (tab === 'settings') renderSettings();
  if (tab === 'train') trainStep('choose');
}

function route() { show((location.hash || '#home').slice(1).split('?')[0]); }

/* ===================== toast ===================== */

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ===================== home ===================== */

function weekTargets() {
  const s = store.settings();
  const ws = store.weekStart(store.todayISO());
  const sum = store.weekSummary(ws);
  return { s, sum };
}

function renderRings(into) {
  const { s, sum } = weekTargets();
  into.innerHTML =
    charts.ring(sum.sets, s.weeklySetsTarget, 'Sets', 'this week') +
    charts.ring(sum.days, s.weeklyDaysTarget, 'Days', 'this week');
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

/* Shown until the app is added to the home screen, because that is the step
 * that turns a web page into something that behaves like an app. */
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
      ? `<ol><li>Tap the <strong>Share</strong> button at the bottom of Safari (the square with an arrow).</li>
           <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
           <li>Tap <strong>Add</strong>. Open it from the new icon from now on.</li></ol>
         <p class="hint" style="margin:10px 0 0">On iPhone this must be done in <strong>Safari</strong>. Chrome on iPhone cannot add it.</p>`
      : `<ol><li>Tap the <strong>⋮</strong> menu at the top right of Chrome.</li>
           <li>Tap <strong>Add to Home screen</strong> (or <strong>Install app</strong>).</li>
           <li>Tap <strong>Install</strong>. Open it from the new icon from now on.</li></ol>`}`;
  $('install-x').addEventListener('click', () => {
    try { localStorage.setItem('aptrainer.installHidden', '1'); } catch { /* ignore */ }
    el.hidden = true;
  });
}

function renderHome() {
  renderRings($('home-rings'));
  renderInstallHint();

  const today = store.todayISO();
  const setsToday = store.setsOn(today);
  const streak = store.streakDays();
  const { sum } = weekTargets();
  $('home-today').innerHTML = `
    <h3>Today</h3>
    <p class="big">${setsToday === 0
      ? 'Nothing logged yet. One set is better than none.'
      : `${setsToday} set${setsToday === 1 ? '' : 's'} done.`}</p>
    <p class="hint" style="margin:0">
      Streak: <strong>${streak} day${streak === 1 ? '' : 's'}</strong>
      &nbsp;·&nbsp; This week: ${sum.sets} sets over ${sum.days} day${sum.days === 1 ? '' : 's'}
      ${sum.avgScore != null ? `&nbsp;·&nbsp; Form ${sum.avgScore}/100` : ''}
    </p>`;

  $('home-exercises').innerHTML = EXERCISES.slice(0, 4).map(exCard).join('')
    + `<button class="ex" data-goto="train"><span class="ex-name">All movements →</span>
        <span class="ex-meta">9 the camera can coach</span></button>`
    + `<button class="ex" data-goto="log"><span class="ex-name">Log a lift →</span>
        <span class="ex-meta">bench, deadlift, machines</span></button>`;

  const recent = store.allEntries().slice(0, 6);
  $('home-recent').innerHTML = recent.length
    ? recent.map(entryRow).join('')
    : '<p class="empty">Your sets will appear here.</p>';
}

function exCard(e) {
  return `<button class="ex" data-ex="${esc(e.id)}">
    <span class="ex-name">${esc(e.name)}</span>
    <span class="ex-meta">${esc(e.group)} · <span class="ex-view">${esc(e.view)} view</span></span>
  </button>`;
}

function scoreClass(n) { return n >= 85 ? 'good' : n >= 65 ? 'ok' : 'poor'; }

function entryRow(e) {
  if (e.kind === 'lift') {
    const w = e.weight ? `${e.weight} ${esc(e.unit || 'kg')}` : 'bodyweight';
    return `<div class="item"><div class="item-main">
        <div class="item-title">${esc(e.name)}</div>
        <div class="item-sub">${esc(e.date)} · ${w} × ${esc(e.reps)} × ${esc(e.sets)} set${e.sets === 1 ? '' : 's'}${e.note ? ` · ${esc(e.note)}` : ''}</div>
      </div><div class="item-right"><span class="pill ok">logged</span></div></div>`;
  }
  const detail = e.holdSec
    ? `${e.holdSec}s hold`
    : `${e.reps} rep${e.reps === 1 ? '' : 's'}`;
  return `<div class="item"><div class="item-main">
      <div class="item-title">${esc(e.name)}</div>
      <div class="item-sub">${esc(e.date)} · ${detail} · camera</div>
    </div><div class="item-right">${e.avgScore != null
      ? `<span class="pill ${scoreClass(e.avgScore)}">${e.avgScore}</span>` : ''}</div></div>`;
}

/* ===================== train ===================== */

function trainStep(step) {
  for (const s of ['choose', 'setup', 'live', 'result']) {
    $(`train-${s}`).hidden = s !== step;
  }
  if (step === 'choose') {
    $('train-exercises').innerHTML = EXERCISES.map(exCard).join('');
  }
}

function chooseExercise(id) {
  const ex = BY_ID[id];
  if (!ex) return;
  session.exercise = ex;
  $('setup-name').textContent = ex.name;
  $('setup-text').textContent = ex.setup;
  $('setup-status').textContent = '';
  $('setup-status').className = 'status';
  if (location.hash !== '#train') location.hash = '#train';
  show('train');
  trainStep('setup');
}

async function startLive() {
  const ex = session.exercise;
  if (!ex) return;
  const st = $('setup-status');
  const btn = $('setup-start');
  btn.disabled = true;
  coach.unlock();                       // must happen inside this tap, for iPhone

  try {
    st.className = 'status';
    st.textContent = 'Loading the movement model… first time can take a moment.';
    await pose.init((m) => { if (m) st.textContent = m; });

    st.textContent = 'Asking for the camera…';
    trainStep('live');
    await pose.startCamera($('cam'), session.facing);
  } catch (err) {
    trainStep('setup');
    btn.disabled = false;
    st.className = 'status err';
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      st.textContent = 'Camera permission was refused. Allow camera access for this site in your browser settings, then try again.';
    } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      st.textContent = 'No camera was found on this device.';
    } else if (err && err.message === 'NO_CAMERA_API') {
      st.textContent = 'This browser cannot reach the camera. Open the app over https in Safari or Chrome.';
    } else {
      st.textContent = `Could not start: ${esc(name || err)}. Reload and try again.`;
    }
    return;
  }

  btn.disabled = false;
  st.textContent = '';
  session.analyzer = new Analyzer(ex);
  session.running = true;
  session.startedAt = performance.now();
  session.lastCueShown = '';
  coach.reset();

  $('hud-name').textContent = ex.name;
  $('hud-count').textContent = '0';
  $('hud-countsub').textContent = ex.type === 'hold' ? 'seconds' : 'reps';
  $('hud-score').textContent = '—';
  document.querySelector('.stage').classList.toggle(
    'mirror', session.facing === 'user' && store.settings().mirror !== false);

  coach.say(ex.type === 'hold'
    ? `${ex.name}. Get into position, I am watching.`
    : `${ex.name}. Ready when you are.`);

  await requestWakeLock();
  loop();
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) session.wakeLock = await navigator.wakeLock.request('screen');
  } catch { /* not critical */ }
}
function releaseWakeLock() {
  try { session.wakeLock?.release(); } catch { /* ignore */ }
  session.wakeLock = null;
}

function loop() {
  if (!session.running) return;
  session.rafId = requestAnimationFrame(loop);

  const video = $('cam');
  const ex = session.exercise;
  const now = performance.now();
  const lms = pose.detect(video, now);
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 1;
  const state = session.analyzer.update(lms, aspect, now);

  draw(video, state);

  // counter
  if (ex.type === 'hold') {
    $('hud-count').textContent = String(Math.floor(state.holdMs / 1000));
  } else {
    $('hud-count').textContent = String(state.reps);
  }
  $('hud-score').textContent = state.formScore == null ? '—' : String(state.formScore);

  // "I cannot see you" banner
  const g = $('hud-guidance');
  if (!state.ok && state.guidance) {
    g.textContent = state.guidance;
    g.hidden = false;
  } else {
    g.hidden = true;
  }

  // live correction banner + voice
  const cueEl = $('hud-cue');
  const top = state.activeFaults[0];
  if (state.ok && top) {
    if (session.lastCueShown !== top.id) {
      cueEl.textContent = top.cue;
      session.lastCueShown = top.id;
    }
    cueEl.hidden = false;
    coach.cue(top.id, top.cue);
  } else {
    cueEl.hidden = true;
    session.lastCueShown = '';
  }

  // a finished rep: either praise it or name its worst mistake
  if (state.newRep) {
    const r = state.newRep;
    if (r.faults.length) coach.cue(r.faults[0].id, r.faults[0].cue);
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

  // The video fills the box with object-fit: cover, so match that mapping.
  const vw = video.videoWidth, vh = video.videoHeight;
  const scale = Math.max(w / vw, h / vh);
  const ox = (w - vw * scale) / 2, oy = (h - vh * scale) / 2;
  const mirrored = document.querySelector('.stage').classList.contains('mirror');
  const X = (nx) => { const px = ox + nx * vw * scale; return mirrored ? w - px : px; };
  const Y = (ny) => oy + ny * vh * scale;

  const bad = state.activeFaults.length > 0;
  const colour = !state.ok ? 'rgba(255,255,255,.45)' : bad ? '#ffb020' : '#38e07b';

  ctx.lineWidth = 4;
  ctx.strokeStyle = colour;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b] of SKELETON) {
    const pa = state.lms[a], pb = state.lms[b];
    if (!pa || !pb) continue;
    if ((pa.visibility ?? 1) < 0.4 || (pb.visibility ?? 1) < 0.4) continue;
    ctx.moveTo(X(pa.x), Y(pa.y));
    ctx.lineTo(X(pb.x), Y(pb.y));
  }
  ctx.stroke();

  ctx.fillStyle = colour;
  for (let i = 11; i < 33; i++) {
    const p = state.lms[i];
    if (!p || (p.visibility ?? 1) < 0.4) continue;
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function stopLive(toResult = true) {
  session.running = false;
  if (session.rafId) cancelAnimationFrame(session.rafId);
  session.rafId = null;
  pose.stopCamera();
  coach.stop();
  releaseWakeLock();
  const v = $('cam');
  if (v) v.srcObject = null;
  if (toResult) showResult();
  else trainStep('choose');
}

function currentSummary() {
  const a = session.analyzer;
  const ex = session.exercise;
  if (!a || !ex) return null;
  const faults = {};
  for (const r of a.repLog) for (const f of r.faults) faults[f.id] = (faults[f.id] || 0) + 1;
  return {
    exerciseId: ex.id,
    name: ex.name,
    mode: 'camera',
    type: ex.type,
    reps: ex.type === 'hold' ? 0 : a.reps,
    holdSec: ex.type === 'hold' ? Math.round(a.holdMs / 1000) : 0,
    sets: 1,
    avgScore: ex.type === 'hold'
      ? (a.holdTotal > 0 ? Math.round((a.holdGood / a.holdTotal) * 100) : null)
      : a.averageScore(),
    faults,
    repLog: a.repLog.map((r) => ({ score: r.score, depth: r.depth, faults: r.faults.map((f) => f.id) })),
  };
}

function labelForFault(ex, id) {
  const c = ex?.checks?.find((x) => x.id === id);
  return c ? c.cue : id;
}

function showResult() {
  const sum = currentSummary();
  const ex = session.exercise;
  trainStep('result');
  if (!sum) { $('result-head').innerHTML = '<p>Nothing recorded.</p>'; return; }

  const main = ex.type === 'hold' ? `${sum.holdSec}` : `${sum.reps}`;
  const mainLabel = ex.type === 'hold' ? 'seconds held' : 'reps';
  $('result-head').innerHTML = `
    <div class="result-split">
      <div><div class="result-big">${esc(main)}</div><div class="result-label">${mainLabel}</div></div>
      <div><div class="result-big">${sum.avgScore == null ? '—' : esc(sum.avgScore)}</div>
           <div class="result-label">form score</div></div>
    </div>
    <p class="hint" style="margin-top:12px">${esc(ex.name)}</p>`;

  const fl = Object.entries(sum.faults).sort((a, b) => b[1] - a[1]);
  $('result-faults').innerHTML = fl.length
    ? `<h3>What to fix</h3>` + fl.map(([id, n]) =>
        `<div class="fault-item"><span class="fault-n">${esc(n)}×</span>
         <span>${esc(labelForFault(ex, id))}</span></div>`).join('')
    : `<h3>What to fix</h3><p class="hint" style="margin:0">Nothing flagged. ${
        ex.type === 'hold' ? 'You held the line.' : 'Every rep was clean.'}</p>`;

  if (ex.type === 'hold') {
    $('result-reps').innerHTML = `<h3>Hold quality</h3>
      <p class="hint" style="margin:0">You held good alignment for
      ${sum.avgScore == null ? 'an unknown share' : `${sum.avgScore}%`} of the time.</p>`;
  } else {
    $('result-reps').innerHTML = `<h3>Rep by rep</h3>` + (sum.repLog.length
      ? `<div class="repdots">${sum.repLog.map((r, i) =>
          `<span class="repdot ${scoreClass(r.score)}" title="Rep ${i + 1}: ${r.score}/100">${r.score}</span>`).join('')}</div>`
      : '<p class="hint" style="margin:0">No complete reps recorded.</p>');
  }

  const nothing = (ex.type === 'hold' ? sum.holdSec < 3 : sum.reps < 1);
  $('result-save').disabled = nothing;
  $('result-again').disabled = nothing;
}

function saveSet(again) {
  const sum = currentSummary();
  if (!sum) return;
  store.addSession(sum);
  toast(`Saved — ${sum.name}`);
  if (again) { trainStep('setup'); }
  else { location.hash = '#home'; }
}

/* ===================== log ===================== */

function renderLog() {
  $('lift-names').innerHTML = MANUAL_LIFTS.map((n) => `<option value="${esc(n)}"></option>`).join('');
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

function submitLift(e) {
  e.preventDefault();
  const name = $('lift-name').value.trim();
  const reps = parseInt($('lift-reps').value, 10);
  const sets = parseInt($('lift-sets').value, 10);
  const weightRaw = $('lift-weight').value.trim();
  const weight = weightRaw === '' ? 0 : parseFloat(weightRaw);
  const st = $('lift-status');
  if (!name) { st.className = 'status err'; st.textContent = 'Give the exercise a name.'; return; }
  if (!reps || reps < 1) { st.className = 'status err'; st.textContent = 'Reps must be 1 or more.'; return; }
  if (!sets || sets < 1) { st.className = 'status err'; st.textContent = 'Sets must be 1 or more.'; return; }
  if (!isFinite(weight) || weight < 0) { st.className = 'status err'; st.textContent = 'Weight does not look right.'; return; }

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

  const shortOf = (ws) => {
    const d = new Date(`${ws}T12:00:00`);
    return `${d.getDate()}/${d.getMonth() + 1}`;
  };

  $('chart-sets').innerHTML = charts.weeklyBars(
    sums.map((x) => ({ label: `week of ${x.ws}`, short: shortOf(x.ws), value: x.sets })),
    { target: s.weeklySetsTarget });

  $('chart-days').innerHTML = charts.dayGrid(
    store.lastNDays(56).map((d) => ({ date: d, sets: store.setsOn(d) })));

  $('chart-volume').innerHTML = charts.weeklyBars(
    sums.map((x) => ({ label: `week of ${x.ws}`, short: shortOf(x.ws), value: x.volumeKg })),
    { unit: ' kg' });

  const hist = store.scoreHistory(null, 24);
  $('chart-score').innerHTML = charts.scoreLine(hist);

  const tally = store.faultTally();
  const labelAny = (id) => {
    for (const ex of EXERCISES) {
      const c = ex.checks.find((x) => x.id === id);
      if (c) return c.cue;
    }
    return id;
  };
  $('chart-faults').innerHTML = charts.faultBars(tally, labelAny);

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
  $('set-gap').value = Math.round((s.cueGapMs ?? 3200) / 1000);
  $('set-unit').value = s.unit || 'kg';
  $('about-engine').textContent = pose.ready
    ? `Model loaded, running in ${pose.delegate} mode.`
    : 'Model loads the first time you start the camera.';
}

function wireSettings() {
  const num = (id, key, min, max, transform = (v) => v) => {
    $(id).addEventListener('change', () => {
      let v = parseFloat($(id).value);
      if (!isFinite(v)) { renderSettings(); return; }
      v = Math.max(min, Math.min(max, v));
      store.setSetting(key, transform(v));
      renderSettings();
      toast('Saved');
    });
  };
  num('set-sets', 'weeklySetsTarget', 1, 500);
  num('set-days', 'weeklyDaysTarget', 1, 7);
  num('set-gap', 'cueGapMs', 1, 15, (v) => Math.round(v * 1000));
  $('set-bw').addEventListener('change', () => {
    const v = parseFloat($('set-bw').value);
    store.setSetting('bodyweightKg', isFinite(v) && v > 0 ? v : null);
    toast('Saved');
  });
  $('set-voice').addEventListener('change', () => {
    store.setSetting('voice', $('set-voice').checked);
    if ($('set-voice').checked) { coach.unlock(); coach.say('Voice coaching on.'); }
  });
  $('set-mirror').addEventListener('change', () => store.setSetting('mirror', $('set-mirror').checked));
  $('set-unit').addEventListener('change', () => store.setSetting('unit', $('set-unit').value));

  $('btn-export').addEventListener('click', async () => {
    const st = $('data-status');
    try {
      await navigator.clipboard.writeText(store.exportJSON());
      st.className = 'status ok';
      st.textContent = 'Backup copied. Paste it somewhere safe — an email to yourself works.';
    } catch {
      st.className = 'status err';
      st.textContent = 'Could not reach the clipboard. Long-press the box below and paste manually after exporting again.';
      $('import-text').value = store.exportJSON();
    }
  });

  $('btn-import').addEventListener('click', () => {
    const st = $('data-status');
    const txt = $('import-text').value.trim();
    if (!txt) { st.className = 'status err'; st.textContent = 'Paste a backup first.'; return; }
    try {
      store.importJSON(txt);
      st.className = 'status ok';
      st.textContent = 'Restored.';
      $('import-text').value = '';
      renderSettings();
      toast('Backup restored');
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
    store.wipe();
    armed = false;
    $('btn-wipe').textContent = 'Erase everything';
    st.className = 'status';
    st.textContent = 'All data erased.';
    renderSettings();
    toast('Erased');
  });
}

/* ===================== wiring ===================== */

function wire() {
  window.addEventListener('hashchange', route);

  document.addEventListener('click', (e) => {
    const exBtn = e.target.closest('[data-ex]');
    if (exBtn) { chooseExercise(exBtn.dataset.ex); return; }
    const go = e.target.closest('[data-goto]');
    if (go) { location.hash = `#${go.dataset.goto}`; return; }
    const del = e.target.closest('[data-del-lift]');
    if (del) {
      store.removeEntry('lift', del.dataset.delLift);
      renderLog();
      toast('Deleted');
    }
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

  // Put the camera away if the phone is locked or the app is backgrounded.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session.running) stopLive(true);
  });
}

/* ===================== start ===================== */

wire();
route();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline mode simply off */ });
  });
}
