/* gym.js — "Gym class" on the Today screen: your gym's workout, from a
 * screenshot of the gym's own app. Reading: shot.js. Understanding: wod.js. */

import { BY_ID, BY_NAME, ALL_NAMES } from './catalog.js';
import { readWorkout, movementsIn } from './wod.js';
import { readPictures } from './shot.js';
import { musclesFor, list as muscleList } from './muscles.js';
import { icon, badge } from './icons.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CARDIO = /bike|run|row|ski|under|rope|burpee/i;
const picture = (it) => badge(it.id ? BY_ID[it.id]?.group : BY_NAME[it.name.toLowerCase()]?.group || (CARDIO.test(it.name) ? 'Cardio' : 'Other'));

/* The main muscles. For the ones you tick by hand there is no other page, so the cue is here too. */
function uses(it) {
  const m = it.id ? BY_ID[it.id]?.muscles : musclesFor(it.name);
  return m ? `<small><b class="mu">${esc(muscleList(m.main))}</b>${it.id ? '' : ` · ${esc(m.cue)}`}</small>` : '';
}

let app = {};            // { toast, open, refresh } from app.js
let draft = null;        // what was read, before you say it is right
let reading = 0;         // goes up when a reading is no longer wanted

export function render() {
  const g = store.gymOn(store.todayISO()), el = $('home-gym');
  if (!g) {
    el.className = 'card';
    el.innerHTML = `<h3>Gym class today?</h3><p class="hint">Take a screenshot of the workout in your gym’s app. I turn it into a list.</p>
      <label class="btn tinted pick">Choose screenshot<input type="file" id="gym-file" accept="image/*" multiple></label>`;
    return;
  }
  const left = g.items.filter((it) => !it.done).length;
  el.className = 'gymcard';
  el.innerHTML = `<h2 class="sec">${esc(g.title || 'Gym class')} <span>${left ? `${left} to do` : 'done'}</span></h2>
    <div class="group pics">${g.items.map((it, i) => `<div class="prow ${it.done ? 'done' : ''}">
      <button class="li" ${it.id ? `data-gym-ex="${i}"` : `data-gym-tick="${i}"`}>${picture(it)}<span class="li-main"><b>${esc(it.name)}</b><small>${esc([it.note, it.id ? 'camera' : ''].filter(Boolean).join(' · ') || 'Tick when done')}</small>${uses(it)}</span></button>
      <button class="tick ${it.done ? 'on' : ''}" data-gym-tick="${i}" aria-pressed="${!!it.done}" aria-label="${esc(it.name)} done">${it.done ? icon('check') : ''}</button></div>`).join('')}</div>
    <div class="pad two"><label class="text pick">New screenshot<input type="file" id="gym-file" accept="image/*" multiple></label><button class="text" id="gym-remove">Remove</button></div>`;
}

/* ---------- checking what was read ---------- */

function drawSheet() {
  const d = draft, c = d?.classes[d.pick];
  $('gym-status').textContent = d ? (c?.items.length ? 'Check it. Switch off anything that is wrong.' : 'I found no movements I know. Try a clearer screenshot, or add them below.') : '';
  $('gym-form').classList.toggle('busy', !d);
  $('gym-save').disabled = !d;
  $('gym-body').hidden = !d;
  if (!d) return;
  $('gym-classes').hidden = d.classes.length < 2;
  $('gym-classes').innerHTML = d.classes.map((x, i) => `<button type="button" class="chip ${i === d.pick ? 'on' : ''}" data-gym-class="${i}">${esc(x.title || `Class ${i + 1}`)}</button>`).join('');
  $('gym-title').value = c?.title || '';
  $('gym-list').innerHTML = (c?.items || []).map((it, i) => `<label class="li">${picture(it)}<span class="li-main"><b>${esc(it.name)}</b><small>${esc(it.note || (it.id ? 'camera' : 'by hand'))}</small></span><input type="checkbox" class="toggle" data-gym-keep="${i}" ${it.off ? '' : 'checked'}></label>`).join('');
  $('gym-list').hidden = !c?.items.length;
  $('gym-unknown').hidden = !c?.unknown.length;
  $('gym-unknown').innerHTML = c?.unknown.length ? `<strong>Not recognised, so left out:</strong><br>${c.unknown.map(esc).join('<br>')}` : '';
}

export async function read(files) {
  files = [...files].filter((f) => f.type.startsWith('image/')).slice(0, 6);
  if (!files.length) return;
  const mine = ++reading;
  draft = null; drawSheet();
  $('gym-date').value = store.todayISO(); $('gym-add').value = '';
  $('gym-names').innerHTML = ALL_NAMES.map((n) => `<option value="${esc(n)}"></option>`).join('');
  $('gym-status').textContent = 'Reading your picture…';
  if (!$('sheet-gym').open) $('sheet-gym').showModal();
  $('sheet-gym').scrollTo(0, 0);
  try {
    const text = await readPictures(files, (p) => { if (mine === reading) $('gym-status').textContent = `Reading your picture… ${Math.round(p * 100)}%`; });
    if (mine !== reading) return;
    const classes = readWorkout(text);
    draft = { classes: classes.length ? classes : [{ title: '', items: [], unknown: [] }], pick: Math.max(0, classes.findIndex((c) => c.items.length)) };
    drawSheet();
  } catch {
    if (mine !== reading) return;
    $('gym-status').textContent = navigator.onLine === false
      ? 'The first time needs internet, to fetch the text reader. Connect, then try again.' : 'I could not read this picture. Please try another screenshot.';
  }
}

function add() {
  const text = $('gym-add').value.trim();
  if (!text || !draft) return;
  const hit = movementsIn(text)[0];
  draft.classes[draft.pick].items.push(hit ? { name: hit.name, id: hit.id, note: '' } : { name: text.slice(0, 60), id: null, note: '' });
  $('gym-add').value = '';
  keepTitle(); drawSheet();
}
const keepTitle = () => { if (draft) draft.classes[draft.pick].title = $('gym-title').value.trim(); };

function save(ev) {
  ev.preventDefault();
  if (!draft) return;
  if ($('gym-add').value.trim()) add();      // typed but not added yet
  keepTitle();
  const c = draft.classes[draft.pick], items = c.items.filter((it) => !it.off).map(({ name, id, note }) => ({ name, id, note, done: false }));
  if (!items.length) { $('gym-status').textContent = 'Nothing in the list yet. Add a movement first.'; return; }
  const date = $('gym-date').value || store.todayISO();
  store.setGym(date, { title: c.title, items });
  $('sheet-gym').close();
  app.toast(date === store.todayISO() ? 'Gym class added' : 'Saved. It shows on that day.');
  app.refresh();
}

/* A screenshot sent here with the phone's Share button waits in the cache. */
export async function takeShared() {
  if (!new URLSearchParams(location.search).has('shared')) return;
  history.replaceState(null, '', `${location.pathname}#home`);
  try {
    const c = await caches.open('shared-pictures'), files = [];
    for (const k of await c.keys()) { files.push(new File([await (await c.match(k)).blob()], 'shot', { type: (await c.match(k)).headers.get('content-type') || 'image/png' })); await c.delete(k); }
    if (files.length) read(files); else app.toast('No picture arrived. Please try again.');
  } catch { app.toast('No picture arrived. Please try again.'); }
}

export function wire(hooks) {
  app = hooks;
  $('home-gym').addEventListener('change', (ev) => { if (ev.target.id === 'gym-file') { const f = [...ev.target.files]; ev.target.value = ''; read(f); } });
  $('home-gym').addEventListener('click', (ev) => {
    const g = store.gymOn(store.todayISO()); if (!g) return;
    const ex = ev.target.closest('[data-gym-ex]'), t = ev.target.closest('[data-gym-tick]');
    if (ex) { app.open(g.items[+ex.dataset.gymEx].id, g.items[+ex.dataset.gymEx]); return; }
    if (t) { const it = g.items[+t.dataset.gymTick]; it.done = !it.done; store.save(); app.refresh(); return; }
    const rm = ev.target.closest('#gym-remove');
    if (rm) { if (rm.dataset.sure) { store.setGym(store.todayISO(), null); app.refresh(); } else { rm.dataset.sure = 1; rm.textContent = 'Tap again to remove'; } }
  });
  $('gym-form').addEventListener('submit', save);
  $('gym-add-btn').addEventListener('click', add);
  $('gym-add').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
  $('sheet-gym').addEventListener('close', () => { if (!$('sheet-gym').open) { reading++; draft = null; } });   // open again already = a new picture
  $('gym-form').addEventListener('click', (ev) => { const b = ev.target.closest('[data-gym-class]'); if (b) { keepTitle(); draft.pick = +b.dataset.gymClass; drawSheet(); } });
  $('gym-list').addEventListener('change', (ev) => { const k = ev.target.dataset.gymKeep; if (k != null) draft.classes[draft.pick].items[+k].off = !ev.target.checked; });
}
