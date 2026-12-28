// Task detail — the brief, the chronicle (event journal), guarded transitions and the Vigil.
import { get, post, patch } from '../api.js';
import { state, can, refreshFocus } from '../store.js';
import { openModal, toast } from '../ui.js';
import { icons, flame } from '../icons.js';
import {
  esc, statusBadge, priorityBadge, typeChip, initials, STATUS_LABEL, TRANSITIONS, TYPE_LABEL, PRIORITY_LABEL,
  fmtDate, fmtDateTime, relTime, durationMins, clock,
} from '../format.js';

const EV_META = {
  created: { icon: 'spark', say: (e) => `${esc(e.actor_name)} raised this task` },
  status: { icon: 'chevRight', say: (e) => `${esc(e.actor_name)} moved <b class="gold">${esc(STATUS_LABEL[e.from_status] || e.from_status)}</b> → <b class="gold">${esc(STATUS_LABEL[e.to_status] || e.to_status)}</b>` },
  assigned: { icon: 'user', say: (e) => `${esc(e.actor_name)} changed the assignee` },
  updated: { icon: 'sliders', say: (e) => `${esc(e.actor_name)} edited ${esc((e.payload.fields || []).join(', '))}` },
  'focus.started': { icon: 'candle', say: (e) => `${esc(e.actor_name)} lit a Vigil (${e.payload.planned_minutes || 25} min)` },
  'focus.ended': { icon: 'check', say: (e) => `${esc(e.actor_name)} ended a Vigil` },
  'focus.interrupted': { icon: 'alert', say: (e) => `${esc(e.actor_name)} logged an interruption` },
};

export async function render(root, params) {
  const id = Number(params[0]);
  let t;
  try { t = await get(`/api/tasks/${id}`); } catch (err) { root.innerHTML = `<div class="card card-danger"><div class="empty"><p>${esc(err.message)}</p></div></div>`; return; }
  await refreshFocus();

  const canEdit = can('tasks.update') && (state.user.role !== 'developer' || t.reporter_id === state.user.id || t.assignee_id === state.user.id);
  const next = canEdit ? (TRANSITIONS[t.status] || []) : [];
  const fa = state.activeFocus && state.activeFocus.task_id === id ? state.activeFocus : null;
  const canVigil = can('focus.run') && t.status === 'in_progress';
  const overdue = t.status !== 'done' && t.due_date && t.due_date < new Date().toISOString();
  const estMins = (t.estimate_hours || 0) * 60;
  const focusPct = estMins > 0 ? Math.min(100, (t.focus_minutes / estMins) * 100) : 0;

  const events = t.events.map((e) => {
    const meta = EV_META[e.type] || { icon: 'clock', say: () => esc(e.type) };
    return `<li class="ev"><span class="ev-icon">${icons[meta.icon]}</span>
      <div><div>${meta.say(e)}</div><div class="ev-when">${esc(fmtDateTime(e.created_at))} · ${esc(relTime(e.created_at))}</div></div></li>`;
  }).join('');

  const sessions = t.focus_sessions.length ? `<ul class="list-plain">${t.focus_sessions.map((f) => {
    const mins = (Date.parse(f.ended_at || new Date().toISOString()) - Date.parse(f.started_at)) / 60000;
    return `<li>${icons.candle}<span class="grow">${esc(f.user_name)} · ${esc(fmtDate(f.started_at))}${f.interruptions ? ` · <span class="ember-text">${f.interruptions} interruption${f.interruptions === 1 ? '' : 's'}</span>` : ''}</span><span class="pill-soft">${esc(durationMins(mins))}</span></li>`;
  }).join('')}</ul>` : `<p class="chart-note">No Vigil has been lit on this task yet.</p>`;

  const assignees = [{ value: '', label: 'Unassigned' }, ...state.directory.map((u) => ({ value: String(u.id), label: `${u.name} · ${u.role}` }))];

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="kicker"><a href="#/board">${esc(t.project_key)}</a> · ${esc(t.project_name)} · ${esc(t.type)}</div>
        <h1 class="title-lg">${esc(t.title)}</h1>
        <div class="btn-row mt-8">${statusBadge(t.status)} ${priorityBadge(t.priority)} ${typeChip(t.type)}
          ${overdue ? `<span class="delta delta-down">overdue ${esc(fmtDate(t.due_date))}</span>` : t.due_date ? `<span class="pill-soft">due ${esc(fmtDate(t.due_date))}</span>` : ''}</div>
      </div>
      <div class="page-actions">
        <a class="btn btn--ghost" href="#/tasks">${icons.chevLeft} Ledger</a>
        ${canEdit ? `<button class="btn" id="edit-task" type="button">${icons.sliders} Edit</button>` : ''}
        ${canEdit ? `<button class="btn btn--ghost" id="vigil-jump" type="button">${icons.candle} Vigil</button>` : ''}
      </div>
    </div>

    <div class="detail">
      <div class="stack">
        <section class="card card--glass">
          <div class="card-head"><div><div class="kicker">The Brief</div><h3 class="card-title">Description</h3></div></div>
          ${t.description ? `<p class="desc">${esc(t.description)}</p>` : `<p class="chart-note">No description was written for this task.</p>`}
        </section>

        <section class="card card--glass">
          <div class="card-head"><div><div class="kicker">The Chronicle</div><h3 class="card-title">Event journal</h3></div><span class="card-note">${t.events.length} entries · newest first</span></div>
          <ol class="timeline">${events || '<li class="chart-note">No events recorded.</li>'}</ol>
        </section>
      </div>

      <aside class="stack">
        <section class="card">
          <div class="card-head"><div><div class="kicker">Particulars</div><h3 class="card-title">Properties</h3></div></div>
          <dl class="kv">
            <dt>Keeper</dt><dd>${t.assignee_id ? `<span class="who"><span class="avatar avatar--sm" aria-hidden="true">${esc(initials(t.assignee_name))}</span>${esc(t.assignee_name)}</span>` : '<span class="dim">Unassigned</span>'}</dd>
            <dt>Reporter</dt><dd>${esc(t.reporter_name)}</dd>
            <dt>Estimate</dt><dd class="mono">${t.estimate_hours ? `${esc(String(t.estimate_hours))} h` : '—'}</dd>
            <dt>Vigil logged</dt><dd class="mono">${esc(durationMins(t.focus_minutes))}</dd>
            <dt>Raised</dt><dd>${esc(fmtDate(t.created_at))}</dd>
            <dt>Started</dt><dd>${t.started_at ? esc(fmtDate(t.started_at)) : '—'}</dd>
            <dt>Completed</dt><dd>${t.completed_at ? esc(fmtDate(t.completed_at)) : '—'}</dd>
            <dt>Due</dt><dd>${t.due_date ? esc(fmtDate(t.due_date)) : '—'}</dd>
          </dl>
          ${estMins > 0 ? `<div class="mt-12"><div class="btn-row between"><span class="card-note">Logged focus vs estimate</span><span class="mono dim">${Math.round(focusPct)}%</span></div>
            <div class="progress mt-6"><i id="focus-progress" data-w="${focusPct.toFixed(1)}"></i></div></div>` : ''}
        </section>

        <section class="card card--glow">
          <div class="card-head"><div><div class="kicker">The Rite</div><h3 class="card-title">Advance the work</h3></div></div>
          ${next.length ? `<div class="btn-row" id="transition-row">${next.map((to) => `<button type="button" class="btn ${to === 'done' ? 'btn--primary' : ''}" data-to="${to}">${esc(STATUS_LABEL[to])}</button>`).join('')}</div>
            <p class="chart-note">Only transitions in the workflow graph are offered; the server re-validates every move and journals it.</p>`
            : `<p class="chart-note">${canEdit ? 'This stage has no onward move.' : 'Your role cannot move this task.'}</p>`}
        </section>

        <section class="card ${fa ? 'card--glow' : ''}">
          <div class="card-head"><div><div class="kicker">Focus</div><h3 class="card-title">Vigil</h3></div></div>
          <div id="vigil-box">
            ${fa ? `
              ${flame()}
              <div class="vigil-time" id="vigil-clock">${esc(clock((Date.now() - Date.parse(fa.started_at)) / 1000))}</div>
              <p class="chart-note">Vigil burning on this task since ${esc(fmtDateTime(fa.started_at))} · planned ${fa.planned_minutes} min · ${fa.interruptions} interruptions logged</p>
              <div class="btn-row mt-10"><button class="btn" id="btn-interrupt" type="button">${icons.alert} Log interruption</button><button class="btn btn--danger" id="btn-stop" type="button">End Vigil</button></div>`
            : canVigil ? `
              <div class="btn-row"><label class="label" for="planned">Length</label>
                <select class="select" id="planned"><option value="25">25 min</option><option value="50">50 min</option><option value="90">90 min</option></select>
                <button class="btn btn--primary" id="btn-start" type="button">${icons.candle} Light Vigil</button></div>
              <p class="chart-note">A Vigil is a timed focus run. Interruptions you log here feed the dashboard's focus telemetry.</p>`
            : `<p class="chart-note">${t.status === 'in_progress' ? 'Your role cannot light a Vigil.' : 'Move the task to In Progress before lighting a Vigil.'}</p>`}
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><div class="kicker">Record</div><h3 class="card-title">Vigil history</h3></div><span class="card-note">${t.focus_sessions.length} sessions</span></div>
          ${sessions}
        </section>
      </aside>
    </div>`;

  root.querySelectorAll('.hb-fill, #focus-progress').forEach((el) => { if (el.dataset.w) el.style.width = `${el.dataset.w}%`; });
  const prog = root.querySelector('#focus-progress');
  if (prog) prog.style.background = 'linear-gradient(90deg, #b3153d, #d9b45f)';

  // transitions
  root.querySelectorAll('#transition-row [data-to]').forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await post(`/api/tasks/${id}/transition`, { to: btn.dataset.to });
      toast(`Moved to ${STATUS_LABEL[btn.dataset.to]}`, 'ok');
      render(root, params);
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  }));

  const vj = root.querySelector('#vigil-jump');
  if (vj) vj.addEventListener('click', () => root.querySelector('#vigil-box').scrollIntoView({ behavior: 'smooth', block: 'center' }));

  // vigil controls
  const startBtn = root.querySelector('#btn-start');
  if (startBtn) startBtn.addEventListener('click', async () => {
    startBtn.disabled = true;
    try {
      await post(`/api/tasks/${id}/focus/start`, { planned_minutes: Number(root.querySelector('#planned').value) });
      toast('Vigil lit', 'ok');
      render(root, params);
    } catch (err) { toast(err.message, 'error'); startBtn.disabled = false; }
  });
  const stopBtn = root.querySelector('#btn-stop');
  if (stopBtn) stopBtn.addEventListener('click', async () => {
    stopBtn.disabled = true;
    try { await post(`/api/focus/${fa.id}/stop`); toast('Vigil ended', 'ok'); render(root, params); }
    catch (err) { toast(err.message, 'error'); stopBtn.disabled = false; }
  });
  const intBtn = root.querySelector('#btn-interrupt');
  if (intBtn) intBtn.addEventListener('click', async () => {
    try { await post(`/api/focus/${fa.id}/interrupt`); toast('Interruption logged', 'ok'); render(root, params); }
    catch (err) { toast(err.message, 'error'); }
  });
  if (fa) {
    const clockEl = root.querySelector('#vigil-clock');
    window.__vesperTicker = setInterval(() => {
      if (!document.body.contains(clockEl)) return;
      clockEl.textContent = clock((Date.now() - Date.parse(fa.started_at)) / 1000);
    }, 1000);
  }

  // edit modal
  const editBtn = root.querySelector('#edit-task');
  if (editBtn) editBtn.addEventListener('click', () => {
    openModal({
      title: 'Edit task',
      submitLabel: 'Save changes',
      body: `<div class="form-grid">
        <div class="field span-2"><label class="label" for="ed-title">Title</label>
          <input class="input" id="ed-title" name="title" value="${esc(t.title)}" maxlength="140"><div class="field-error" data-error-for="title"></div></div>
        <div class="field"><label class="label" for="ed-type">Type</label>
          <select class="select" id="ed-type" name="type">${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}" ${k === t.type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="ed-priority">Priority</label>
          <select class="select" id="ed-priority" name="priority">${Object.entries(PRIORITY_LABEL).map(([k, v]) => `<option value="${k}" ${k === t.priority ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="ed-assignee">Assignee</label>
          <select class="select" id="ed-assignee" name="assignee_id">${assignees.map((o) => `<option value="${o.value}" ${String(o.value) === String(t.assignee_id ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
          <div class="field-error" data-error-for="assignee_id"></div></div>
        <div class="field"><label class="label" for="ed-est">Estimate (h)</label>
          <input class="input" id="ed-est" name="estimate_hours" type="number" min="0" step="0.5" value="${t.estimate_hours}"><div class="field-error" data-error-for="estimate_hours"></div></div>
        <div class="field"><label class="label" for="ed-due">Due date</label>
          <input class="input" id="ed-due" name="due_date" type="date" value="${t.due_date ? esc(String(t.due_date).slice(0, 10)) : ''}"><div class="field-error" data-error-for="due_date"></div></div>
        <div class="field span-2"><label class="label" for="ed-desc">Description</label>
          <textarea class="textarea" id="ed-desc" name="description">${esc(t.description)}</textarea></div>
      </div>`,
      onSubmit: async (fd) => {
        const body = {
          title: String(fd.get('title') || '').trim(), description: String(fd.get('description') || ''),
          type: fd.get('type'), priority: fd.get('priority'), estimate_hours: Number(fd.get('estimate_hours') || 0),
          assignee_id: fd.get('assignee_id') ? Number(fd.get('assignee_id')) : null,
          due_date: fd.get('due_date') || null,
        };
        await patch(`/api/tasks/${id}`, body);
        toast('Task updated', 'ok');
        render(root, params);
      },
    });
  });
}
