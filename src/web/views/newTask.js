// Shared "raise a task" dialog used by Board and Tasks.
import { post } from '../api.js';
import { state } from '../store.js';
import { openModal, toast } from '../ui.js';
import { esc, TYPE_LABEL, PRIORITY_LABEL } from '../format.js';

const opts = (map) => Object.entries(map).map(([value, label]) => ({ value, label }));

export function openNewTask(onCreated, defaults = {}) {
  const projects = state.projects;
  if (!projects.length) { toast('No projects exist yet. A maintainer must create one first.', 'error'); return; }
  const assignees = [{ value: '', label: 'Unassigned' }, ...state.directory.map((u) => ({ value: String(u.id), label: `${u.name} · ${u.role}` }))];
  const sel = (name, label, options, value) => `<div class="field"><label class="label" for="nt-${name}">${esc(label)}</label>
    <select class="select" id="nt-${name}" name="${name}">${options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
    <div class="field-error" data-error-for="${name}"></div></div>`;

  openModal({
    title: 'Raise a task',
    submitLabel: 'Enter the ledger',
    body: `<div class="form-grid">
      <div class="field span-2"><label class="label" for="nt-title">Title</label>
        <input class="input" id="nt-title" name="title" maxlength="140" placeholder="What must be done?" required>
        <div class="field-error" data-error-for="title"></div></div>
      ${sel('project_id', 'Project', projects.map((p) => ({ value: String(p.id), label: `${p.key} · ${p.name}` })), defaults.project_id || projects[0].id)}
      ${sel('type', 'Type', opts(TYPE_LABEL), 'feature')}
      ${sel('priority', 'Priority', opts(PRIORITY_LABEL), 'p2')}
      ${sel('assignee_id', 'Assignee', assignees, defaults.assignee_id || '')}
      <div class="field"><label class="label" for="nt-estimate_hours">Estimate (hours)</label>
        <input class="input" id="nt-estimate_hours" name="estimate_hours" type="number" min="0" max="500" step="0.5" value="4">
        <div class="field-error" data-error-for="estimate_hours"></div></div>
      <div class="field"><label class="label" for="nt-due_date">Due date</label>
        <input class="input" id="nt-due_date" name="due_date" type="date">
        <div class="field-error" data-error-for="due_date"></div></div>
      <div class="field span-2"><label class="label" for="nt-description">Description</label>
        <textarea class="textarea" id="nt-description" name="description" maxlength="4000" placeholder="Acceptance criteria, reproduction steps, links…"></textarea>
        <div class="field-error" data-error-for="description"></div></div>
    </div>`,
    onSubmit: async (fd) => {
      const body = {
        project_id: Number(fd.get('project_id')),
        title: String(fd.get('title') || '').trim(),
        description: String(fd.get('description') || ''),
        type: fd.get('type'),
        priority: fd.get('priority'),
        estimate_hours: Number(fd.get('estimate_hours') || 0),
      };
      if (fd.get('assignee_id')) body.assignee_id = Number(fd.get('assignee_id'));
      if (fd.get('due_date')) body.due_date = fd.get('due_date');
      await post('/api/tasks', body);
      toast('Task entered into the ledger', 'ok');
      onCreated();
    },
  });
}
