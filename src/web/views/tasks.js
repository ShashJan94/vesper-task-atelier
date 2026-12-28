// Task Ledger — filterable table over every work item.
import { get } from '../api.js';
import { state, can } from '../store.js';
import { pageHead, toast } from '../ui.js';
import { icons } from '../icons.js';
import { esc, statusBadge, priorityBadge, typeChip, initials, STATUS_ORDER, STATUS_LABEL, durationMins, relTime } from '../format.js';
import { openNewTask } from './newTask.js';

const filters = { project: '', status: '', assignee: '', q: '' };

export async function render(root) {
  const refocus = document.activeElement?.id === 'tf-q';
  root.innerHTML = pageHead({
    kicker: 'The Ledger',
    title: 'Task Ledger',
    sub: 'Every task Vesper remembers, with its stage, its keeper and the Vigil time invested in it.',
    actions: can('tasks.create') ? `<button class="btn btn--primary" id="new-task-btn" type="button">${icons.plus} Raise task</button>` : '',
  }) + `
    <div class="card card--glass">
      <div class="filters">
        <div class="field field--grow"><label class="label" for="tf-q">Search</label>
          <input class="input" id="tf-q" type="search" placeholder="Title or description…" value="${esc(filters.q)}"></div>
        <div class="field"><label class="label" for="tf-project">Project</label>
          <select class="select" id="tf-project"><option value="">All projects</option>${state.projects.map((p) => `<option value="${p.id}" ${String(p.id) === filters.project ? 'selected' : ''}>${esc(p.key)}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="tf-status">Stage</label>
          <select class="select" id="tf-status"><option value="">Any stage</option>${STATUS_ORDER.map((s) => `<option value="${s}" ${s === filters.status ? 'selected' : ''}>${esc(STATUS_LABEL[s])}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="tf-assignee">Assignee</label>
          <select class="select" id="tf-assignee"><option value="">Anyone</option><option value="me" ${filters.assignee === 'me' ? 'selected' : ''}>Me</option>${state.directory.map((u) => `<option value="${u.id}" ${String(u.id) === filters.assignee ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
      </div>
      <div id="tasks-host"><div class="skeleton skeleton--panel"></div></div>
    </div>`;

  root.querySelector('#tf-project').addEventListener('change', (e) => { filters.project = e.target.value; render(root); });
  root.querySelector('#tf-status').addEventListener('change', (e) => { filters.status = e.target.value; render(root); });
  root.querySelector('#tf-assignee').addEventListener('change', (e) => { filters.assignee = e.target.value; render(root); });
  let timer;
  root.querySelector('#tf-q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { filters.q = e.target.value.trim(); render(root); }, 320); });
  const newBtn = root.querySelector('#new-task-btn');
  if (newBtn) newBtn.addEventListener('click', () => openNewTask(() => render(root), { project_id: filters.project }));

  const q = new URLSearchParams();
  if (filters.project) q.set('project', filters.project);
  if (filters.status) q.set('status', filters.status);
  if (filters.assignee) q.set('assignee', filters.assignee);
  if (filters.q) q.set('q', filters.q);

  let tasks;
  try { tasks = await get(`/api/tasks?${q}`); } catch (err) { toast(err.message, 'error'); return; }
  const host = root.querySelector('#tasks-host');
  host.innerHTML = tasks.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Ref</th><th>Task</th><th>Stage</th><th>Priority</th><th>Assignee</th><th class="num">Est.</th><th class="num">Vigil</th><th class="num">Updated</th></tr></thead>
      <tbody>${tasks.map((t) => `<tr class="clickable" data-href="#/tasks/${t.id}" tabindex="0">
        <td><span class="ref">${esc(t.project_key)}-${t.number}</span></td>
        <td><div class="task-cell"><b>${esc(t.title)}</b><span class="dim">${typeChip(t.type)} ${esc(t.project_key)}</span></div></td>
        <td>${statusBadge(t.status)}</td>
        <td>${priorityBadge(t.priority)}</td>
        <td>${t.assignee_id ? `<span class="who"><span class="avatar avatar--sm" aria-hidden="true">${esc(initials(t.assignee_name))}</span>${esc(t.assignee_name)}</span>` : '<span class="dim">Unassigned</span>'}</td>
        <td class="num">${t.estimate_hours ? `${esc(String(t.estimate_hours))}h` : '—'}</td>
        <td class="num">${t.focus_minutes ? esc(durationMins(t.focus_minutes)) : '—'}</td>
        <td class="num">${esc(relTime(t.updated_at))}</td>
      </tr>`).join('')}</tbody></table></div>`
    : `<div class="empty"><div class="display">Empty ledger</div><p>No tasks match these filters. Loosen them, or raise a new task.</p></div>`;

  host.querySelectorAll('tr[data-href]').forEach((tr) => {
    tr.addEventListener('click', (e) => { if (!e.target.closest('a,button')) location.hash = tr.dataset.href; });
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') location.hash = tr.dataset.href; });
  });

  if (refocus) { const el = root.querySelector('#tf-q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
}
