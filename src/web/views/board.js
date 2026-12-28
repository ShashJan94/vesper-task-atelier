// Board of Works — kanban columns with guarded transitions and WIP-limit signal.
import { get, post } from '../api.js';
import { state, can } from '../store.js';
import { pageHead, toast } from '../ui.js';
import { icons } from '../icons.js';
import { esc, statusBadge, priorityBadge, typeChip, initials, STATUS_ORDER, STATUS_LABEL, TRANSITIONS, durationMins, relTime } from '../format.js';
import { openNewTask } from './newTask.js';

const filters = { project: '', assignee: '', q: '' };
const SHORT = { backlog: 'Backlog', ready: 'Ready', in_progress: 'Progress', review: 'Review', blocked: 'Block', done: 'Done' };

export async function render(root) {
  root.innerHTML = pageHead({
    kicker: 'The Nave',
    title: 'Board of Works',
    sub: 'Six stages, one direction at a time. Every move is validated against the workflow graph and written to the event journal.',
    actions: can('tasks.create') ? `<button class="btn btn--primary" id="new-task-btn" type="button">${icons.plus} Raise task</button>` : '',
  }) + `<div class="filters" id="board-filters">
      <div class="field"><label class="label" for="bf-project">Project</label>
        <select class="select" id="bf-project"><option value="">All projects</option>${state.projects.map((p) => `<option value="${p.id}" ${String(p.id) === filters.project ? 'selected' : ''}>${esc(p.key)} · ${esc(p.name)}</option>`).join('')}</select></div>
      <div class="field"><label class="label" for="bf-assignee">Assignee</label>
        <select class="select" id="bf-assignee"><option value="">Anyone</option><option value="me" ${filters.assignee === 'me' ? 'selected' : ''}>Me</option>${state.directory.map((u) => `<option value="${u.id}" ${String(u.id) === filters.assignee ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
      <div class="field field--grow"><label class="label" for="bf-q">Search</label>
        <input class="input" id="bf-q" type="search" placeholder="Title or description…" value="${esc(filters.q)}"></div>
    </div>
    <div id="board-host"><div class="skeleton skeleton--panel"></div></div>`;

  const pSel = root.querySelector('#bf-project');
  const aSel = root.querySelector('#bf-assignee');
  const qInput = root.querySelector('#bf-q');
  pSel.addEventListener('change', () => { filters.project = pSel.value; render(root); });
  aSel.addEventListener('change', () => { filters.assignee = aSel.value; render(root); });
  let timer;
  qInput.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { filters.q = qInput.value.trim(); render(root); }, 320); });
  const newBtn = root.querySelector('#new-task-btn');
  if (newBtn) newBtn.addEventListener('click', () => openNewTask(() => render(root), { project_id: filters.project }));

  const q = new URLSearchParams();
  if (filters.project) q.set('project', filters.project);
  if (filters.assignee) q.set('assignee', filters.assignee);
  if (filters.q) q.set('q', filters.q);
  let tasks;
  try { tasks = await get(`/api/tasks?${q}`); } catch (err) { toast(err.message, 'error'); return; }

  const host = root.querySelector('#board-host');
  const canMove = (t) => can('tasks.transition') && (state.user.role !== 'developer' || t.reporter_id === state.user.id || t.assignee_id === state.user.id);

  const cols = STATUS_ORDER.map((status) => {
    let items = tasks.filter((t) => t.status === status);
    const total = items.length;
    if (status === 'done') items = items.sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at))).slice(0, 12);
    const over = status === 'in_progress' && total > 5;
    const cards = items.map((t) => {
      const next = TRANSITIONS[t.status] || [];
      const moves = canMove(t) ? `<span class="tcard-move">${next.map((to) => `<button type="button" data-move="${t.id}:${to}" title="Move to ${esc(STATUS_LABEL[to])}" aria-label="Move ${esc(t.project_key)}-${t.number} to ${esc(STATUS_LABEL[to])}">${esc(SHORT[to] || to)}</button>`).join('')}</span>` : '';
      return `<article class="tcard">
        <a class="tcard-link" href="#/tasks/${t.id}">
          <div class="tcard-top"><span class="tcard-ref">${esc(t.project_key)}-${t.number}</span>${priorityBadge(t.priority)}</div>
          <div class="tcard-title">${esc(t.title)}</div>
        </a>
        <div class="tcard-foot">
          <span class="who"><span class="avatar avatar--sm" aria-hidden="true">${esc(initials(t.assignee_name))}</span><span>${esc(t.type)} · ${esc(t.assignee_name.split(' ')[0])}${t.focus_minutes ? ` · ${esc(durationMins(t.focus_minutes))}` : ''}</span></span>
          ${moves}
        </div>
      </article>`;
    }).join('');
    return `<section class="col ${over ? 'col--over' : ''}" aria-label="${esc(STATUS_LABEL[status])} column">
      <div class="col-head"><span class="col-title"><span class="dot" data-tone="${status}"></span>${esc(STATUS_LABEL[status])}</span>
        <span class="col-count">${total}${over ? ' · over WIP' : ''}</span></div>
      ${cards || `<p class="chart-note">Nothing here.</p>`}
    </section>`;
  }).join('');

  host.innerHTML = `<div class="board">${cols}</div>
    <p class="chart-note">${tasks.length} tasks in view. Move buttons follow the workflow graph: backlog → ready → in progress → review → done, with blocked as a detour.</p>`;

  host.querySelectorAll('.col-title .dot').forEach((el) => { el.style.background = `var(--st-${el.dataset.tone === 'in_progress' ? 'progress' : el.dataset.tone})`; });

  host.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-move]');
    if (!btn) return;
    const [id, to] = btn.dataset.move.split(':');
    btn.disabled = true;
    try {
      await post(`/api/tasks/${id}/transition`, { to });
      toast(`Moved to ${STATUS_LABEL[to]}`, 'ok');
      render(root);
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  });
}
