/* charts.js — small hand-drawn SVG charts.
 *
 * Deliberately no charting library: fewer moving parts, works offline, and the
 * whole thing stays readable.
 */

const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Bars of weekly volume, with a dashed line showing your weekly target. */
export function weeklyBars(rows, { target = null, unit = '' } = {}) {
  if (!rows.length) return empty('No weeks logged yet.');
  const W = 320, H = 150, pad = { l: 6, r: 6, t: 14, b: 22 };
  const max = Math.max(target || 0, ...rows.map((r) => r.value), 1) * 1.15;
  const iw = W - pad.l - pad.r;
  const bw = Math.max(6, Math.min(34, (iw / rows.length) * 0.62));
  const step = iw / rows.length;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Weekly volume">`;
  if (target) {
    const y = pad.t + (H - pad.t - pad.b) * (1 - target / max);
    s += `<line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${W - pad.r}" y2="${y.toFixed(1)}" class="target-line"/>`;
    s += `<text x="${W - pad.r}" y="${(y - 4).toFixed(1)}" class="target-label" text-anchor="end">target ${esc(target)}</text>`;
  }
  rows.forEach((r, i) => {
    const h = (H - pad.t - pad.b) * (r.value / max);
    const x = pad.l + i * step + (step - bw) / 2;
    const y = H - pad.b - h;
    const hit = target && r.value >= target;
    s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3" class="bar ${hit ? 'bar-hit' : ''}"><title>${esc(r.label)}: ${esc(r.value)}${esc(unit)}</title></rect>`;
    if (r.value > 0) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" class="bar-value" text-anchor="middle">${esc(r.value)}</text>`;
    s += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 7}" class="axis" text-anchor="middle">${esc(r.short)}</text>`;
  });
  return `${s}</svg>`;
}

/* A calendar of dots — one per day — so consistency is visible at a glance. */
export function dayGrid(days) {
  if (!days.length) return empty('No days logged yet.');
  const cols = Math.ceil(days.length / 7);
  const cell = 15, gap = 3, W = cols * (cell + gap), H = 7 * (cell + gap) + 16;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart daygrid" role="img" aria-label="Training days">`;
  days.forEach((d, i) => {
    const col = Math.floor(i / 7), row = i % 7;
    const x = col * (cell + gap), y = row * (cell + gap);
    const lvl = d.sets === 0 ? 0 : d.sets <= 2 ? 1 : d.sets <= 5 ? 2 : 3;
    s += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" class="cell lvl${lvl}"><title>${esc(d.date)}: ${esc(d.sets)} set(s)</title></rect>`;
  });
  s += `<text x="0" y="${H - 2}" class="axis">${esc(days[0].date)}</text>`;
  s += `<text x="${W}" y="${H - 2}" class="axis" text-anchor="end">today</text>`;
  return `${s}</svg>`;
}

/* Form score over time — are your corrections actually sticking? */
export function scoreLine(points) {
  if (points.length < 2) return empty('Record at least two sets to see a form trend.');
  const W = 320, H = 130, pad = { l: 26, r: 8, t: 12, b: 20 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const xs = (i) => pad.l + (iw * i) / (points.length - 1);
  const ys = (v) => pad.t + ih * (1 - (v - 40) / 60); // 40..100 range
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Form score trend">`;
  for (const g of [50, 75, 100]) {
    s += `<line x1="${pad.l}" y1="${ys(g).toFixed(1)}" x2="${W - pad.r}" y2="${ys(g).toFixed(1)}" class="grid"/>`;
    s += `<text x="${pad.l - 5}" y="${(ys(g) + 3).toFixed(1)}" class="axis" text-anchor="end">${g}</text>`;
  }
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(Math.max(40, p.score)).toFixed(1)}`).join(' ');
  s += `<path d="${d}" class="line"/>`;
  points.forEach((p, i) => {
    s += `<circle cx="${xs(i).toFixed(1)}" cy="${ys(Math.max(40, p.score)).toFixed(1)}" r="3.2" class="dot"><title>${esc(p.name)} ${esc(p.date)}: ${esc(p.score)}</title></circle>`;
  });
  return `${s}</svg>`;
}

/* Which mistakes you make most — the thing to actually work on. */
export function faultBars(rows, labelFor) {
  if (!rows.length) return empty('No form faults recorded. Either flawless, or no sets yet.');
  const max = Math.max(...rows.map((r) => r.count), 1);
  let s = '<div class="fbars">';
  for (const r of rows.slice(0, 6)) {
    const pct = Math.round((r.count / max) * 100);
    s += `<div class="fbar"><div class="fbar-label">${esc(labelFor(r.id))}</div>`
       + `<div class="fbar-track"><div class="fbar-fill" style="width:${pct}%"></div></div>`
       + `<div class="fbar-n">${esc(r.count)}</div></div>`;
  }
  return `${s}</div>`;
}

/* A progress ring for a weekly target. */
export function ring(value, target, label, sub) {
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  const R = 34, C = 2 * Math.PI * R;
  const done = pct >= 1;
  return `<div class="ring-wrap">
    <svg viewBox="0 0 80 80" class="ring ${done ? 'ring-done' : ''}" role="img" aria-label="${esc(label)} ${esc(value)} of ${esc(target)}">
      <circle cx="40" cy="40" r="${R}" class="ring-bg"/>
      <circle cx="40" cy="40" r="${R}" class="ring-fg"
        stroke-dasharray="${(C * pct).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 40 40)"/>
      <text x="40" y="38" class="ring-v" text-anchor="middle">${esc(value)}</text>
      <text x="40" y="52" class="ring-t" text-anchor="middle">/ ${esc(target)}</text>
    </svg>
    <div class="ring-label">${esc(label)}</div>
    <div class="ring-sub">${esc(sub || '')}</div>
  </div>`;
}

function empty(msg) { return `<p class="chart-empty">${esc(msg)}</p>`; }
