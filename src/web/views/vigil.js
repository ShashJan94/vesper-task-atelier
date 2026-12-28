// Vigil — the focus cockpit: run a timed session, log interruptions, review the record.
import { get, post } from '../api.js';
import { state, refreshFocus } from '../store.js';
import { pageHead, toast } from '../ui.js';
import { icons, flame } from '../icons.js';
import { esc, fmtDateTime, fmtDate, durationMins, clock } from '../format.js';

export async function render(root) {
  await refreshFocus();
  const fa = state.activeFocus;
  const [recent, inProgress] = await Promise.all([get('/api/focus/recent'), get('/api/tasks?status=in_progress').catch(() => [])]);

  const mine = inProgress.filter((t) => t.assignee_id === state.user.id);
  const others = inProgress.filter((t) => t.assignee_id !== state.user.id);
  const ordered = [...mine, ...others];

  const weekAgo = Date.now() - 7 * 86400000;
  const thisWeek = recent.filter((s) => Date.parse(s.started_at) >= weekAgo);
  const weekMins = thisWeek.reduce((a, s) => a + (Date.parse(s.ended_at || new Date().toISOString()) - Date.parse(s.started_at)) / 60000, 0);
  const weekInt = thisWeek.reduce((a, s) => a + s.interruptions, 0);

  const taskRow = (t) => `<li>
      <a class="ref" href="#/tasks/${t.id}">${esc(t.project_key)}-${t.number}</a>
      <span class="grow">${esc(t.title)}</span>
      <span class="dim">${esc(t.assignee_name)}</span>
      ${fa ? '' : `<button class="btn btn--sm" type="button" data-light="${t.id}">${icons.candle} Light</button>`}
    </li>`;

  root.innerHTML = `${pageHead({
    kicker: 'The Vigil', title: 'Vigil',
    sub: 'A timed run of focused work on one task. Interruptions are logged, never judged — they become the telemetry behind flow efficiency.',
  })}
  <div class="vigil-grid">
    <section class="card vigil-stage ${fa ? 'lit' : ''}" aria-live="polite">
      ${fa ? `
        ${flame()}
        <div class="kicker">Vigil burning · ${esc(fa.project_key)}-${esc(String(fa.task_number))}</div>
        <div class="vigil-time" id="vigil-big-clock">${esc(clock((Date.now() - Date.parse(fa.started_at)) / 1000))}</div>
        <p class="sub">${esc(fa.task_title)}</p>
        <p class="chart-note">Lit ${esc(fmtDateTime(fa.started_at))} · planned ${fa.planned_minutes} min · ${fa.interruptions} interruption${fa.interruptions === 1 ? '' : 's'}</p>
        <div class="btn-row">
          <button class="btn" id="btn-interrupt" type="button">${icons.alert} Log interruption</button>
          <button class="btn btn--danger" id="btn-stop" type="button">End Vigil</button>
        </div>
        <div class="btn-row"><a class="btn btn--ghost btn--sm" href="#/tasks/${fa.task_id}">Open the task ${icons.chevRight}</a></div>`
      : `<div class="vigil-idle">${icons.candle}</div>
        <div class="empty"><div class="display">No flame is lit</div><p>Choose a task in progress from the list and light a Vigil. The clock is yours; the interruptions are the data.</p></div>`}
    </section>

    <div class="stack">
      <section class="card card--glass">
        <div class="card-head"><div><div class="kicker">Start</div><h3 class="card-title">Light a Vigil</h3></div><span class="card-note">${ordered.length} tasks in progress</span></div>
        ${ordered.length ? `<div class="inline-form">
          <div class="field"><label class="label" for="planned-min">Length</label>
            <select class="select" id="planned-min"><option value="25">25 minutes</option><option value="50">50 minutes</option><option value="90">90 minutes</option></select></div>
          ${fa ? '<span class="card-note">End the burning Vigil before lighting another.</span>' : ''}
        </div>
        <ul class="list-plain">${ordered.map(taskRow).join('')}</ul>` : `<div class="empty"><p>No task is In Progress. Take a task to In Progress from the Board first.</p></div>`}
      </section>

      <div class="stat-row">
        <div class="stat"><b>${esc(durationMins(weekMins))}</b><span>focus · 7 days</span></div>
        <div class="stat"><b>${thisWeek.length}</b><span>vigils · 7 days</span></div>
        <div class="stat"><b>${weekMins > 0 ? (weekInt / (weekMins / 60)).toFixed(1) : '0.0'}</b><span>interruptions / h</span></div>
      </div>
    </div>
  </div>

  <section class="card card--glass mt-18">
    <div class="card-head"><div><div class="kicker">Record</div><h3 class="card-title">Recent Vigils</h3></div><span class="card-note">your last ${recent.length}</span></div>
    ${recent.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>When</th><th>Task</th><th class="num">Length</th><th class="num">Planned</th><th class="num">Interruptions</th></tr></thead>
      <tbody>${recent.map((s) => {
        const mins = (Date.parse(s.ended_at || new Date().toISOString()) - Date.parse(s.started_at)) / 60000;
        return `<tr><td class="nowrap">${esc(fmtDate(s.started_at))} <span class="dim">${esc(new Date(s.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span></td>
          <td><a class="ref" href="#/tasks/${s.task_id}">${esc(s.project_key)}-${s.task_number}</a> <span class="dim">${esc(s.task_title)}</span></td>
          <td class="num">${esc(durationMins(mins))}</td><td class="num">${s.planned_minutes}m</td>
          <td class="num">${s.ended_at ? s.interruptions : 'burning'}</td></tr>`;
      }).join('')}</tbody></table></div>` : `<div class="empty"><p>No Vigils yet. Light one and it will be recorded here.</p></div>`}
  </section>`;

  const light = async (taskId, btn) => {
    const planned = Number(root.querySelector('#planned-min')?.value || 25);
    btn.disabled = true;
    try { await post(`/api/tasks/${taskId}/focus/start`, { planned_minutes: planned }); toast('Vigil lit', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
  root.querySelectorAll('[data-light]').forEach((b) => b.addEventListener('click', () => light(b.dataset.light, b)));

  const stopBtn = root.querySelector('#btn-stop');
  if (stopBtn) stopBtn.addEventListener('click', async () => {
    stopBtn.disabled = true;
    try { await post(`/api/focus/${fa.id}/stop`); toast('Vigil ended', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); stopBtn.disabled = false; }
  });
  const intBtn = root.querySelector('#btn-interrupt');
  if (intBtn) intBtn.addEventListener('click', async () => {
    try { await post(`/api/focus/${fa.id}/interrupt`); toast('Interruption logged', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); }
  });

  if (fa) {
    const clockEl = root.querySelector('#vigil-big-clock');
    window.__vesperTicker = setInterval(() => {
      if (!document.body.contains(clockEl)) return;
      clockEl.textContent = clock((Date.now() - Date.parse(fa.started_at)) / 1000);
    }, 1000);
  }
}
