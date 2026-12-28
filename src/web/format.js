// Formatting + tiny DOM-safety helpers shared by all views.
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${fmtDate(iso)} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function relTime(iso) {
  if (!iso) return '—';
  const diff = Date.now() - Date.parse(iso);
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const suffix = diff >= 0 ? 'ago' : 'from now';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ${suffix}`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ${suffix}`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ${suffix}`;
  return fmtDate(iso);
}

export const STATUS_LABEL = { backlog: 'Backlog', ready: 'Ready', in_progress: 'In Progress', review: 'Review', blocked: 'Blocked', done: 'Done' };
export const STATUS_ORDER = ['backlog', 'ready', 'in_progress', 'review', 'blocked', 'done'];
export const STATUS_COLOR = { backlog: '#7a7391', ready: '#7d5cff', in_progress: '#d9b45f', review: '#5b8def', blocked: '#e8556c', done: '#2fb3a0' };
export const ROLE_LABEL = { admin: 'Administrator', maintainer: 'Maintainer', developer: 'Developer', viewer: 'Viewer' };
export const TYPE_LABEL = { feature: 'Feature', bug: 'Bug', chore: 'Chore', spike: 'Spike' };
export const PRIORITY_LABEL = { p0: 'P0', p1: 'P1', p2: 'P2', p3: 'P3' };
export const PLANNED = [25, 50, 90];
// Workflow graph — mirrors src/server/modules/tasks/tasks.controller.mjs (TRANSITIONS).
export const TRANSITIONS = {
  backlog: ['ready'],
  ready: ['in_progress', 'backlog'],
  in_progress: ['review', 'blocked', 'done'],
  review: ['done', 'in_progress'],
  blocked: ['in_progress', 'ready'],
  done: ['in_progress'],
};

export const statusBadge = (s) => `<span class="st st-${esc(s)}">${esc(STATUS_LABEL[s] || s)}</span>`;
export const priorityBadge = (p) => `<span class="pr pr-${esc(p)}">${esc(PRIORITY_LABEL[p] || p)}</span>`;
export const typeChip = (t) => `<span class="type-chip type-${esc(t)}">${esc(TYPE_LABEL[t] || t)}</span>`;
export const roleChip = (r) => `<span class="role-chip role-${esc(r)}">${esc(ROLE_LABEL[r] || r)}</span>`;

export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}

export function num(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(digits).replace(/\.0+$/, '');
}

// delta chip; `goodWhen` = 'up' | 'down' | null (neutral)
export function deltaChip(delta, goodWhen = 'up', unit = '%') {
  if (delta === null || delta === undefined) return `<span class="delta delta-flat">—</span>`;
  if (delta === 0) return `<span class="delta delta-flat">0${unit}</span>`;
  const up = delta > 0;
  const good = goodWhen == null ? null : (goodWhen === 'up' ? up : !up);
  const cls = good === null ? 'delta-flat' : good ? 'delta-up' : 'delta-down';
  const arrow = up ? '▲' : '▼';
  return `<span class="delta ${cls}">${arrow} ${Math.abs(delta)}${unit}</span>`;
}

export function durationMins(mins) {
  if (mins == null) return '—';
  const m = Math.round(mins);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
