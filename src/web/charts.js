// Hand-built SVG charts for Vesper's dashboards. Pure strings; every mark carries a <title> for hover + assistive tech.
import { esc, num } from './format.js';

const W = 660;
let gid = 0;

function niceMax(v) {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  const norm = v / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  const nice = step * mag;
  const quarters = Math.ceil(v / 4) * 4;
  return quarters >= v && quarters <= nice ? quarters : nice;
}

const fmt = (v, digits = 1) => (Number.isInteger(v) ? String(v) : Number(v).toFixed(digits).replace(/\.0+$/, ''));

function axes({ padL, padR, padT, padB, height, max, yFormat, labels, showX = true }) {
  const plotW = W - padL - padR;
  const plotH = height - padT - padB;
  let g = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i += 1) {
    const v = (max / ticks) * i;
    const y = padT + plotH - (plotH * i) / ticks;
    g += `<line class="grid" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"/>`;
    g += `<text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(yFormat ? yFormat(v) : fmt(v))}</text>`;
  }
  g += `<line class="axis" x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}"/>`;
  if (showX) g += xLabels(labels, padL, plotW, height - 10, labels.length > 10 ? 2 : 1);
  return { g, plotW, plotH };
}

function xLabels(labels, padL, plotW, y, every = 1) {
  const n = labels.length;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    if (i % every !== 0 && i !== n - 1) continue;
    const x = n <= 1 ? padL + plotW / 2 : padL + (plotW * i) / (n - 1);
    out.push(`<text x="${x.toFixed(1)}" y="${y}" text-anchor="middle">${esc(labels[i])}</text>`);
  }
  return out.join('');
}

// Inline style attributes are blocked by CSP, so legends use classes-free swatch spans sized by SVG instead.
export function legend(items) {
  return `<div class="chart-legend">${items.map((s) => `<span class="lg-item"><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="${s.color}"/></svg>${esc(s.name)}</span>`).join('')}</div>`;
}

export function lineChart({ labels, series, height = 250, yFormat, yMax }) {
  const padL = 46, padR = 14, padT = 16, padB = 30;
  const n = labels.length;
  if (!n) return '<div class="chart-empty">No data in this window yet.</div>';
  const max = yMax ?? niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const { g, plotW, plotH } = axes({ padL, padR, padT, padB, height, max, yFormat, labels });
  const x = (i) => (n <= 1 ? padL + plotW / 2 : padL + (plotW * i) / (n - 1));
  const y = (v) => padT + plotH - (Math.min(max, Math.max(0, v)) / max) * plotH;
  let body = g;
  for (const s of series) {
    const pts = s.values.map((v, i) => [x(i), y(v)]);
    const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
    if (s.area) {
      const id = `lg${++gid}`;
      body += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${s.color}" stop-opacity="0.34"/><stop offset="100%" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>`;
      body += `<path d="${d} L${pts[pts.length - 1][0].toFixed(1)} ${padT + plotH} L${pts[0][0].toFixed(1)} ${padT + plotH} Z" fill="url(#${id})"/>`;
    }
    body += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${s.dashed ? 'stroke-dasharray="5 5"' : ''}/>`;
    if (s.dots !== false) {
      for (let i = 0; i < pts.length; i += 1) {
        body += `<circle cx="${pts[i][0].toFixed(1)}" cy="${pts[i][1].toFixed(1)}" r="3" fill="#0d0b14" stroke="${s.color}" stroke-width="1.6"><title>${esc(labels[i])} · ${esc(s.name)}: ${esc(fmt(s.values[i], 1))}</title></circle>`;
      }
    }
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(series.map((s) => `${s.name} ${s.values.join(', ')}`).join('; '))}">${body}</svg>${legend(series)}`;
}

export function barChart({ labels, series, height = 240, yFormat, stack = false }) {
  const padL = 46, padR = 14, padT = 18, padB = 30;
  const n = labels.length;
  if (!n) return '<div class="chart-empty">No data in this window yet.</div>';
  const totals = labels.map((_, i) => (stack ? series.reduce((a, s) => a + s.values[i], 0) : Math.max(...series.map((s) => s.values[i]))));
  const max = niceMax(Math.max(1, ...totals));
  const { g, plotW, plotH } = axes({ padL, padR, padT, padB, height, max, yFormat, labels });
  const band = plotW / n;
  const y = (v) => padT + plotH - (Math.min(max, Math.max(0, v)) / max) * plotH;
  let body = g;
  labels.forEach((label, i) => {
    const baseX = padL + i * band;
    if (stack) {
      let acc = 0;
      const bw = Math.min(46, band * 0.56);
      series.forEach((s) => {
        const v = s.values[i];
        if (!v) { acc += v; return; }
        const yTop = y(acc + v);
        const yBot = y(acc);
        body += `<rect class="hoverable" x="${(baseX + (band - bw) / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, yBot - yTop).toFixed(1)}" rx="2" fill="${s.color}"><title>${esc(label)} · ${esc(s.name)}: ${esc(fmt(v, 1))}</title></rect>`;
        acc += v;
      });
    } else {
      const groupW = band * 0.64;
      const bw = groupW / series.length;
      series.forEach((s, k) => {
        const v = s.values[i];
        const bx = baseX + (band - groupW) / 2 + k * bw;
        const top = y(v);
        const h = Math.max(v > 0 ? 1.5 : 0, padT + plotH - top);
        body += `<rect class="hoverable" x="${(bx + 1).toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${s.color}"><title>${esc(label)} · ${esc(s.name)}: ${esc(fmt(v, 1))}</title></rect>`;
        if (series.length === 1 && v > 0) body += `<text class="val" x="${(bx + bw / 2).toFixed(1)}" y="${(top - 5).toFixed(1)}" text-anchor="middle">${esc(fmt(v, 0))}</text>`;
      });
    }
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="Bar chart, ${esc(series.map((s) => s.name).join(' and '))} across ${n} periods">${body}</svg>${legend(series)}`;
}

export function stackedArea({ labels, keys, series, height = 270 }) {
  const padL = 46, padR = 14, padT = 16, padB = 30;
  const n = labels.length;
  if (!n) return '<div class="chart-empty">No data in this window yet.</div>';
  const totals = labels.map((_, i) => keys.reduce((a, k) => a + (series[k.key]?.[i] || 0), 0));
  const max = niceMax(Math.max(1, ...totals));
  const { g, plotW, plotH } = axes({ padL, padR, padT, padB, height, max, labels });
  const x = (i) => (n <= 1 ? padL + plotW / 2 : padL + (plotW * i) / (n - 1));
  const y = (v) => padT + plotH - (Math.min(max, v) / max) * plotH;
  const cum = keys.map(() => new Array(n).fill(0));
  keys.forEach((k, ki) => {
    for (let i = 0; i < n; i += 1) cum[ki][i] = (series[k.key]?.[i] || 0) + (ki > 0 ? cum[ki - 1][i] : 0);
  });
  let body = g;
  keys.forEach((k, ki) => {
    const upper = cum[ki].map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`);
    const lower = (ki > 0 ? cum[ki - 1] : new Array(n).fill(0)).map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).reverse();
    body += `<path class="hoverable" d="M${upper.join(' L')} L${lower.join(' L')} Z" fill="${k.color}" fill-opacity="0.72" stroke="${k.color}" stroke-width="0.8"><title>${esc(k.name)} · latest: ${esc(fmt(cum[ki][n - 1]))}</title></path>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="Cumulative flow of work across statuses">${body}</svg>${legend(keys.map((k) => ({ name: k.name, color: k.color })))}`;
}

export function donut({ items, centerValue, centerLabel }) {
  const total = items.reduce((a, b) => a + b.count, 0);
  const r = 72;
  let offset = 0;
  let segs = '';
  for (const it of items) {
    if (!it.count) continue;
    const pct = (it.count / total) * 100;
    segs += `<circle class="hoverable" cx="100" cy="100" r="${r}" fill="none" stroke="${it.color}" stroke-width="20" pathLength="100" stroke-dasharray="${pct.toFixed(2)} ${(100 - pct).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 100 100)"><title>${esc(it.label)}: ${it.count} (${pct.toFixed(0)}%)</title></circle>`;
    offset += pct;
  }
  const ticks = Array.from({ length: 24 }, (_, i) => {
    const long = i % 3 === 0;
    return `<line x1="100" y1="${long ? 86 : 88}" x2="100" y2="92" transform="rotate(${i * 15} 100 100)" stroke="#d9b45f" stroke-width="${long ? 1 : 0.5}" opacity="${long ? 0.55 : 0.3}"/>`;
  }).join('');
  return `<svg class="chart donut" viewBox="0 0 200 200" role="img" aria-label="Status distribution: ${esc(items.map((i) => `${i.label} ${i.count}`).join(', '))}">
    <circle cx="100" cy="100" r="${r}" fill="none" stroke="rgba(239,231,216,0.07)" stroke-width="20"/>
    ${segs}${ticks}
    <circle cx="100" cy="100" r="57" fill="none" stroke="#d9b45f" stroke-width="0.6" opacity="0.35" stroke-dasharray="2 4"/>
    <circle cx="100" cy="100" r="50" fill="#0b0911" stroke="rgba(217,180,95,0.3)" stroke-width="0.7"/>
    <text x="100" y="99" text-anchor="middle" fill="#efe7d8" font-family="Cormorant Garamond, serif" font-size="30" font-weight="600">${esc(String(centerValue ?? total))}</text>
    <text x="100" y="115" text-anchor="middle" fill="#a79fb9" font-size="8.5" letter-spacing="1.6" font-weight="600">${esc(String(centerLabel || 'TOTAL').toUpperCase())}</text>
  </svg>`;
}

export function scatter({ points, height = 270, xLabel = 'Estimate (h)', yLabel = 'Logged Vigil hours' }) {
  const padL = 46, padR = 16, padT = 16, padB = 36;
  if (!points.length) return '<div class="chart-empty">No completed tasks with estimates and logged Vigils yet.</div>';
  const maxRaw = Math.max(4, ...points.map((p) => Math.max(p.x, p.y)));
  const max = niceMax(maxRaw);
  const plotW = W - padL - padR;
  const plotH = height - padT - padB;
  const x = (v) => padL + (v / max) * plotW;
  const y = (v) => padT + plotH - (Math.min(max, v) / max) * plotH;
  let body = '';
  for (let i = 0; i <= 4; i += 1) {
    const v = (max / 4) * i;
    body += `<line class="grid" x1="${padL}" y1="${y(v).toFixed(1)}" x2="${W - padR}" y2="${y(v).toFixed(1)}"/>`;
    body += `<text x="${padL - 8}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${esc(fmt(v, 0))}</text>`;
    body += `<text x="${x(v).toFixed(1)}" y="${height - 14}" text-anchor="middle">${esc(fmt(v, 0))}</text>`;
  }
  body += `<line class="axis" x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}"/>`;
  body += `<line x1="${x(0)}" y1="${y(0)}" x2="${x(max)}" y2="${y(max)}" stroke="#d9b45f" stroke-width="1" stroke-dasharray="4 5" opacity="0.55"/>`;
  for (const p of points) {
    body += `<circle cx="${x(p.x).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="3.6" fill="#e8556c" fill-opacity="0.72" stroke="#f4dc97" stroke-width="1"><title>${esc(p.title || '')}: estimate ${esc(fmt(p.x, 1))}h · actual ${esc(fmt(p.y, 1))}h</title></circle>`;
  }
  body += `<text x="${W - padR}" y="${height - 1}" text-anchor="end" font-size="10">${esc(xLabel)}</text>`;
  body += `<text x="${padL + 4}" y="${padT + 8}" font-size="10">${esc(yLabel)}</text>`;
  body += `<text x="${(x(max) - 6).toFixed(1)}" y="${(y(max) + 14).toFixed(1)}" text-anchor="end" font-size="10" fill="#d9b45f">ideal estimate</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img" aria-label="Scatter plot of estimate versus logged focus hours for completed tasks">${body}</svg>`;
}

export function sparkline(values, color = '#d9b45f', w = 112, h = 30) {
  const xs = values.length ? values : [0, 0];
  const max = Math.max(1, ...xs);
  const pts = xs.map((v, i) => `${(2 + (i * (w - 4)) / Math.max(1, xs.length - 1)).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" class="spark"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" opacity="0.85"/><polyline points="${pts} ${w - 2},${h} 2,${h}" fill="${color}" opacity="0.12"/></svg>`;
}

// HTML horizontal bar comparison rows (assignee table, aging buckets)
export function hbars(rows) {
  return rows.map((r) => `<div class="hb"><span class="hb-label" title="${esc(r.label)}">${r.avatar || ''}<span>${esc(r.label)}</span></span><span class="hb-track"><span class="hb-fill" data-w="${Math.max(0, Math.min(100, r.pct)).toFixed(1)}" data-c="${esc(r.color || '#d9b45f')}"></span></span><span class="hb-val">${esc(r.display)}</span></div>`).join('');
}

// Applies widths/colors to .hb-fill via CSSOM (allowed under style-src 'self'; inline style attributes are not).
export function hydrateBars(root) {
  root.querySelectorAll('.hb-fill[data-w]').forEach((el) => {
    el.style.width = `${el.dataset.w}%`;
    el.style.background = `linear-gradient(90deg, ${el.dataset.c}, ${el.dataset.c}aa)`;
  });
}
