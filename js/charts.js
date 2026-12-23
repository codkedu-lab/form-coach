/* charts.js — small hand-drawn SVG charts. No library, works offline.
 * Every bar and point can be tapped or reached by keyboard for its exact value
 * (see bindTips), and each chart has the same numbers as a table under it. */

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const empty = (msg) => `<p class="chart-empty">${esc(msg)}</p>`;
const W = 340, H = 170, P = { l: 38, r: 10, t: 16, b: 24 };
export const compact = (v) => (v >= 10000 ? `${+(v / 1000).toFixed(1)}K` : v.toLocaleString('en', { maximumFractionDigits: v < 10 ? 1 : 0 }));

function niceTop(v) {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  return [1, 2, 4, 5, 10].map((k) => k * p).find((x) => x >= v);
}
function frame(lo, hi, label, d = 1) {
  const y = (v) => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo));
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="group" aria-label="${esc(label)}">`;
  for (const v of [lo, (lo + hi) / 2, hi]) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P.l - 6}" y="${y(v) + 3}" class="axis" text-anchor="end">${d > 1 ? v.toFixed(d) : compact(v)}</text>`;
  return { s, y };
}
const table = (rows, unit, d = 1) => `<details class="nums"><summary>See the numbers</summary><table>${rows.map((r) =>
  `<tr><td>${esc(r.label)}</td><td>${r.value == null ? '–' : esc(r.value.toLocaleString('en', { maximumFractionDigits: d }))} ${r.value == null ? '' : esc(unit)}</td></tr>`).join('')}</table></details>`;
const xLabel = (rows, i) => { const every = Math.ceil(rows.length / 6); return (rows.length - 1 - i) % every === 0; };
const hit = (x, w, r, unit, d = 1) => `<rect x="${x}" y="0" width="${w}" height="${H}" class="hit" tabindex="0" role="img" aria-label="${esc(r.label)}: ${esc(r.value)} ${esc(unit)}" data-v="${esc(r.value.toLocaleString('en', { maximumFractionDigits: d }))} ${esc(unit)}" data-l="${esc(r.label)}"/>`;

/* rows: [{ label, short, value }] */
export function columns(rows, { unit = '', title = '' } = {}) {
  if (!rows.some((r) => r.value)) return empty('Nothing recorded for this choice yet.');
  const { s: head, y } = frame(0, niceTop(Math.max(...rows.map((r) => r.value))), title);
  const step = (W - P.l - P.r) / rows.length, bw = Math.min(24, Math.max(2, step - 2));
  let s = head;
  rows.forEach((r, i) => {
    const x = P.l + i * step, bx = x + (step - bw) / 2, top = y(r.value), q = Math.min(4, bw / 2, y(0) - top);
    s += '<g class="pt">';
    if (r.value) s += `<path class="bar" d="M${bx} ${y(0)}V${top + q}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}V${y(0)}z"/>`;
    if (xLabel(rows, i)) s += `<text x="${x + step / 2}" y="${H - 7}" class="axis" text-anchor="middle">${esc(r.short)}</text>`;
    s += `${hit(x, step, r, unit)}</g>`;
  });
  return `${s}</svg>${table(rows, unit)}`;
}

/* A line over time. Stretches without data are skipped, never drawn as zero. */
export function line(rows, { unit = '', title = '', lo = null, hi = null, goal = null, digits = 1 } = {}) {
  const pts = rows.map((r, i) => ({ ...r, i })).filter((r) => r.value != null);
  if (!pts.length) return empty('Nothing recorded for this choice yet.');
  if (pts.length === 1) return `<p class="big">${esc(pts[0].value.toLocaleString('en', { maximumFractionDigits: digits }))} ${esc(unit)}</p>${empty('One more result and a line appears here.')}`;
  const vals = [...pts.map((p) => p.value), ...(goal != null ? [goal] : [])];
  if (lo == null) {
    const a = Math.min(...vals), b = Math.max(...vals), pad = Math.max((b - a) * 0.15, b * 0.02, digits > 1 ? 0.02 : 1);
    const st = digits > 1 ? niceTop((b - a + 2 * pad) * 50) / 100 : niceTop((b - a + 2 * pad) / 2) || 1; lo = Math.max(0, Math.floor((a - pad) / st) * st); hi = lo + 2 * st; while (hi < b) hi += 2 * st;
  }
  const { s: head, y } = frame(lo, hi, title, digits);
  const step = (W - P.l - P.r) / rows.length, x = (i) => P.l + (i + 0.5) * step;
  let s = head;
  if (goal != null) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(goal)}" y2="${y(goal)}" class="goal"/><text x="${P.l + 4}" y="${y(goal) - 5}" class="axis">Target ${compact(goal)}</text>`;
  s += `<path class="line" d="${pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(Math.max(lo, p.value)).toFixed(1)}`).join('')}"/>`;
  rows.forEach((r, i) => { if (xLabel(rows, i)) s += `<text x="${x(i)}" y="${H - 7}" class="axis" text-anchor="middle">${esc(r.short)}</text>`; });
  for (const p of pts) s += `<g class="pt"><circle class="dot" cx="${x(p.i)}" cy="${y(Math.max(lo, p.value))}" r="${pts.length > 40 ? 2 : 4}"/>${hit(x(p.i) - Math.max(step, 24) / 2, Math.max(step, 24), p, unit, digits)}</g>`;
  const last = pts[pts.length - 1];
  s += `<text x="${Math.min(x(last.i), W - P.r - 12)}" y="${y(Math.max(lo, last.value)) - 9}" class="endlabel" text-anchor="middle">${digits > 1 ? last.value.toFixed(digits) : compact(last.value)}</text>`;
  return `${s}</svg>${table(rows, unit, digits)}`;
}

/* One square per day; brighter = more sets. */
export function dayGrid(days) {
  const cell = 15, gap = 3, cols = Math.ceil(days.length / 7), w = Math.max(cols, 14) * (cell + gap), h = 7 * (cell + gap);
  return `<svg viewBox="0 0 ${w} ${h}" class="chart daygrid" role="group" aria-label="Training days">${days.map((d, i) => {
    const lvl = !d.n ? 0 : d.n <= 5 ? 1 : d.n <= 12 ? 2 : 3;
    return `<g class="pt"><rect x="${Math.floor(i / 7) * (cell + gap)}" y="${(i % 7) * (cell + gap)}" width="${cell}" height="${cell}" rx="3" class="cell lvl${lvl}" data-v="${d.n} sets" data-l="${esc(d.label)}"/></g>`;
  }).join('')}</svg>`;
}

/* Rows of { label, sub, count } as bars with their number at the end. */
export function ranked(rows, none) {
  if (!rows.length) return empty(none);
  const max = Math.max(...rows.map((r) => r.count));
  return `<div class="fbars">${rows.slice(0, 6).map((r) => `<div class="fbar"><div class="fbar-label">${esc(r.label)}<small>${esc(r.sub || '')}</small></div>
    <div class="fbar-track"><div class="fbar-fill" style="width:${Math.round(100 * r.count / max)}%"></div></div><div class="fbar-n">${r.count}</div></div>`).join('')}</div>`;
}

/* Progress ring for a weekly target. */
export function ring(value, target, label, sub) {
  const pct = target > 0 ? Math.min(1, value / target) : 0, R = 34, C = 2 * Math.PI * R;
  return `<div class="ring-wrap"><svg viewBox="0 0 80 80" class="ring" role="img" aria-label="${esc(label)} ${esc(value)} of ${esc(target)}">
      <circle cx="40" cy="40" r="${R}" class="ring-bg"/>${pct ? `<circle cx="40" cy="40" r="${R}" class="ring-fg" stroke-dasharray="${(C * pct).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 40 40)"/>` : ''}
      <text x="40" y="38" class="ring-v" text-anchor="middle">${esc(value)}</text><text x="40" y="52" class="ring-t" text-anchor="middle">/ ${esc(target)}</text></svg>
    <div class="ring-label">${esc(label)}</div><div class="ring-sub">${esc(sub || '')}</div></div>`;
}

/* One tooltip for every chart on the page. */
export function bindTips(root) {
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true;
  const v = document.createElement('strong'), l = document.createElement('span'); tip.append(v, l); document.body.append(tip);
  const show = (e) => {
    const t = e.target.closest?.('[data-v]'); if (!t) { tip.hidden = true; return; }
    v.textContent = t.dataset.v; l.textContent = t.dataset.l; tip.hidden = false;
    const mark = (t.parentNode.querySelector('.bar, .dot, .cell') || t).getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, mark.left + mark.width / 2 - w / 2))}px`;
    tip.style.top = `${Math.max(8, mark.top - tip.offsetHeight - 8)}px`;
  };
  root.addEventListener('pointerover', show); root.addEventListener('pointerdown', show); root.addEventListener('focusin', show);
  for (const ev of ['pointerleave', 'focusout']) root.addEventListener(ev, () => { tip.hidden = true; });
  addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
}
