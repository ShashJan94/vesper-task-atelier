// The Watch — flow dashboard: KPI tiles with period deltas, burn-up, CFD, comparison charts.
import { get } from '../api.js';
import { state } from '../store.js';
import { pageHead, toast } from '../ui.js';
import * as C from '../charts.js';
import { esc, num, deltaChip, STATUS_LABEL, STATUS_COLOR, STATUS_ORDER, relTime, initials } from '../format.js';

let weeks = 8;
let projectId = '';

function kpi({ label, value, unit = '', tone = 'gold', sub = '', spark = '' }) {
  return `<div class="kpi kpi--${tone}">
    <div class="kpi-label">${esc(label)}</div>
    <div class="kpi-value">${esc(String(value))}${unit ? `<small>${esc(unit)}</small>` : ''}</div>
    <div class="kpi-sub">${sub}</div>
    ${spark}
  </div>`;
}

function insight(tone, title, text) {
  return `<div class="insight insight--${tone}"><div class="kicker">${esc(title)}</div><p>${esc(text)}</p></div>`;
}

export async function render(root) {
  const projectOptions = [{ value: '', label: 'All projects' }, ...state.projects.map((p) => ({ value: String(p.id), label: `${p.key} · ${p.name}` }))];
  root.innerHTML = `
    ${pageHead({
      kicker: 'Observatory',
      title: 'The Watch',
      sub: 'Eight weeks of flow signals. Comparison uses the previous four-week period as the baseline.',
      actions: `
        <div class="field"><label class="label" for="dash-project">Project</label>
          <select class="select" id="dash-project">${projectOptions.map((o) => `<option value="${esc(o.value)}" ${o.value === projectId ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="dash-weeks">Window</label>
          <select class="select" id="dash-weeks">${[4, 8, 12, 26].map((w) => `<option value="${w}" ${w === weeks ? 'selected' : ''}>${w} weeks</option>`).join('')}</select></div>`,
    })}
    <div class="dash" id="dash-body"><div class="span-12 skeleton skeleton--panel"></div></div>`;

  root.querySelector('#dash-project').addEventListener('change', (e) => { projectId = e.target.value; render(root); });
  root.querySelector('#dash-weeks').addEventListener('change', (e) => { weeks = Number(e.target.value); render(root); });

  let d;
  try {
    const q = new URLSearchParams({ weeks: String(weeks) });
    if (projectId) q.set('project', projectId);
    d = await get(`/api/metrics/overview?${q}`);
  } catch (err) {
    toast(err.message, 'error');
    root.querySelector('#dash-body').innerHTML = `<div class="span-12 card card-danger"><div class="empty"><p>${esc(err.message)}</p></div></div>`;
    return;
  }

  const k = d.kpis;
  const labels = d.weekly.map((w) => w.label);
  const wipTone = k.wip > k.wip_limit ? 'crimson' : 'gold';

  const kpis = `
    ${kpi({ label: 'Throughput · 28d', value: k.throughput.current, unit: 'done', tone: 'teal',
      sub: `${deltaChip(k.throughput.delta, 'up')}<span>vs ${k.throughput.previous} prior</span>`, spark: C.sparkline(d.weekly.map((w) => w.completed), '#2fb3a0') })}
    ${kpi({ label: 'Cycle time · median', value: num(k.cycle.current), unit: 'days', tone: 'gold',
      sub: `${deltaChip(k.cycle.delta, 'down')}<span>p85 ${num(k.cycle.p85)}d</span>`, spark: C.sparkline(d.weekly.map((w) => w.completed), '#d9b45f') })}
    ${kpi({ label: 'Lead time · median', value: num(k.lead.current), unit: 'days', tone: 'violet',
      sub: `${deltaChip(k.lead.delta, 'down')}<span>created → done</span>` })}
    ${kpi({ label: 'Work in progress', value: k.wip, unit: `/ ${k.wip_limit} limit`, tone: wipTone,
      sub: k.wip > k.wip_limit ? `<span class="delta delta-down">over limit</span><span>${k.blocked} blocked</span>` : `<span>${k.blocked} blocked</span>` })}
    ${kpi({ label: 'Vigil focus · 28d', value: num(k.focus.current), unit: 'h', tone: 'crimson',
      sub: `${deltaChip(k.focus.delta, 'up')}<span>${k.focus.interruptions} interruptions</span>` })}
    ${kpi({ label: 'Estimate accuracy', value: k.estimate_accuracy == null ? '—' : `${k.estimate_accuracy}%`, tone: 'azure',
      sub: `<span>Vigil hours vs estimate</span>` })}`;

  const statusItems = d.mix.status.map((s) => ({ label: STATUS_LABEL[s.key], count: s.count, color: STATUS_COLOR[s.key] }));

  const assigneeMaxCycle = Math.max(1, ...d.assignees.map((a) => a.cycle_median || 0));
  const cycleRows = C.hbars(d.assignees.filter((a) => a.cycle_median != null).map((a) => ({
    label: a.name, pct: ((a.cycle_median || 0) / assigneeMaxCycle) * 100, display: `${num(a.cycle_median)}d`, color: '#d9b45f', avatar: '',
  })));
  const assigneeTable = `<div class="table-wrap"><table class="table">
    <thead><tr><th>Member</th><th class="num">Done</th><th class="num">WIP</th><th class="num">Cycle</th><th class="num">Focus h</th><th class="num">Flow eff.</th></tr></thead>
    <tbody>${d.assignees.map((a) => `<tr>
      <td class="nowrap"><span class="name-cell"><span class="avatar avatar--sm" aria-hidden="true">${esc(initials(a.name))}</span><b>${esc(a.name)}</b></span></td>
      <td class="num">${a.done}</td><td class="num">${a.wip}</td>
      <td class="num">${a.cycle_median == null ? '—' : `${num(a.cycle_median)}d`}</td>
      <td class="num">${num(a.focus_hours)}</td>
      <td class="num">${a.flow_efficiency == null ? '—' : `${num(a.flow_efficiency)}%`}</td></tr>`).join('')}</tbody></table></div>`;

  const agingMax = Math.max(1, ...d.aging.buckets.map((b) => b.count));
  const agingRows = C.hbars(d.aging.buckets.map((b) => ({ label: b.label, pct: (b.count / agingMax) * 100, display: String(b.count), color: b.label === '11+ days' ? '#e8556c' : '#7d5cff' })));
  const agingList = d.aging.items.length
    ? `<ul class="list-plain">${d.aging.items.map((t) => `<li><a class="ref" href="#/tasks/${t.id}">${esc(t.ref)}</a><span class="grow">${esc(t.title)}</span><span class="dim">${esc(t.assignee)}</span><span class="pill-soft">${t.age_days}d</span></li>`).join('')}</ul>`
    : `<p class="chart-note">No work in progress — the board is at rest.</p>`;

  const scatterPoints = d.scatter.map((s) => ({ x: s.estimate_hours, y: s.actual_hours, title: s.ref }));

  const priorityMax = Math.max(1, ...d.mix.priority.map((p) => p.count));
  const priorityRows = C.hbars(d.mix.priority.map((p) => ({ label: { p0: 'P0 · critical', p1: 'P1 · high', p2: 'P2 · normal', p3: 'P3 · low' }[p.key], pct: (p.count / priorityMax) * 100, display: String(p.count), color: { p0: '#e8556c', p1: '#d98a3f', p2: '#d9b45f', p3: '#8a84a0' }[p.key] })));

  const insights = [];
  if (k.wip > k.wip_limit) insights.push(insight('warn', 'Constraint', `WIP is ${k.wip} against a limit of ${k.wip_limit}. Little's Law says cycle time grows with WIP — finish before starting.`));
  else insights.push(insight('ok', 'Constraint', `WIP is ${k.wip} of a ${k.wip_limit} limit — there is room to pull work.`));
  if (k.cycle.delta != null) insights.push(insight(k.cycle.delta <= 0 ? 'ok' : 'warn', 'Speed', `Median cycle time moved ${Math.abs(k.cycle.delta)}% versus the previous 28 days (${num(k.cycle.previous)}d → ${num(k.cycle.current)}d).`));
  if (k.throughput.delta != null) insights.push(insight(k.throughput.delta >= 0 ? 'ok' : 'warn', 'Delivery', `${k.throughput.current} tasks completed in 28 days, ${k.throughput.delta >= 0 ? 'up' : 'down'} ${Math.abs(k.throughput.delta)}% on the prior window.`));
  if (k.overdue > 0) insights.push(insight('warn', 'Deadlines', `${k.overdue} open tasks sit past their due date; ${k.blocked} are blocked right now.`));

  root.querySelector('#dash-body').innerHTML = `
    <div class="kpis">${kpis}</div>

    <section class="card card--glass card--glow span-8">
      <div class="card-head"><div><div class="kicker">Flow</div><h3 class="card-title">Burn-up · scope against completion</h3></div><span class="card-note">${weeks} weeks · cumulative</span></div>
      ${C.lineChart({ labels, series: [
        { name: 'Scope (created)', color: '#d9b45f', values: d.weekly.map((w) => w.scope_cum), dashed: true, dots: false },
        { name: 'Completed', color: '#2fb3a0', values: d.weekly.map((w) => w.done_cum), area: true },
      ], height: 258 })}
      <p class="chart-note">Read the gap: when the gilt scope line rises faster than the teal completion line, work is arriving faster than it is being finished. Flat scope with a rising teal line is healthy delivery.</p>
    </section>

    <section class="card card--glass span-4">
      <div class="card-head"><div><div class="kicker">Rites</div><h3 class="card-title">Status distribution</h3></div></div>
      <div class="donut-layout">
        ${C.donut({ items: statusItems, centerValue: d.meta.totals.tasks, centerLabel: 'tasks' })}
        <div class="donut-legend">${statusItems.map((s) => `<div class="row"><i data-c="${s.color}"></i>${esc(s.label)}<b>${s.count}</b></div>`).join('')}</div>
      </div>
      <p class="chart-note">Every living task in the ledger, coloured by the stage of its rite.</p>
    </section>

    <section class="card card--glass span-6">
      <div class="card-head"><div><div class="kicker">Comparison</div><h3 class="card-title">Created vs completed · per week</h3></div><span class="card-note">${weeks} weeks</span></div>
      ${C.barChart({ labels, series: [
        { name: 'Created', color: '#7d5cff', values: d.weekly.map((w) => w.created) },
        { name: 'Completed', color: '#2fb3a0', values: d.weekly.map((w) => w.completed) },
      ], height: 250 })}
      <p class="chart-note">Weeks where violet out-tops teal add to the backlog. Two consecutive weeks in that state is a signal worth acting on.</p>
    </section>

    <section class="card card--glass span-6">
      <div class="card-head"><div><div class="kicker">Flow</div><h3 class="card-title">Cumulative flow · where work pools</h3></div></div>
      ${C.stackedArea({ labels, height: 258, keys: STATUS_ORDER.map((s) => ({ key: s, name: STATUS_LABEL[s], color: STATUS_COLOR[s] })), series: Object.fromEntries(STATUS_ORDER.map((s) => [s, d.cfd.series[s]])) })}
      <p class="chart-note">A widening band means work is pooling in that stage — the bottleneck. A healthy flow keeps each band roughly even in thickness.</p>
    </section>

    <section class="card card--glass span-7">
      <div class="card-head"><div><div class="kicker">Comparison</div><h3 class="card-title">By hand · cycle time, throughput, focus</h3></div><span class="card-note">all completed work</span></div>
      <div class="mb-10">${cycleRows || '<p class="chart-note">No completed tasks yet.</p>'}</div>
      ${assigneeTable}
      <p class="chart-note">Flow efficiency = logged Vigil minutes ÷ (8h × cycle days), capped at 100%. Treat it as a diagnostic, not a performance score.</p>
    </section>

    <section class="card card--glass span-5">
      <div class="card-head"><div><div class="kicker">Calibration</div><h3 class="card-title">Estimate vs logged Vigil hours</h3></div><span class="card-note">accuracy ${k.estimate_accuracy == null ? '—' : `${k.estimate_accuracy}%`}</span></div>
      ${C.scatter({ points: scatterPoints, height: 260 })}
      <p class="chart-note">Dots below the diagonal mean the task needed less logged focus than estimated; well below may mean Vigils were not lit. Compare like with like.</p>
    </section>

    <section class="card card--glass span-6">
      <div class="card-head"><div><div class="kicker">Constraint</div><h3 class="card-title">Aging WIP · days in flight</h3></div><span class="card-note">oldest ${d.aging.items.length}</span></div>
      ${agingRows}
      <div class="spacer-10"></div>
      ${agingList}
    </section>

    <section class="card card--glass span-6">
      <div class="card-head"><div><div class="kicker">Telemetry</div><h3 class="card-title">Vigil focus hours · per week</h3></div><span class="card-note">${num(d.meta.totals.focus_hours)} h total · ${d.meta.totals.interruptions} interruptions</span></div>
      ${C.barChart({ labels, series: [{ name: 'Focus hours', color: '#e8556c', values: d.weekly.map((w) => w.focus_hours) }], height: 230 })}
      <p class="chart-note">Vesper's own metric: deep-work hours logged through Vigils. ${k.focus.interruptions} interruptions this month against ${k.focus.interruptions_previous} the month before.</p>
    </section>

    <section class="card card--glass span-6">
      <div class="card-head"><div><div class="kicker">Backlog</div><h3 class="card-title">Open work by priority</h3></div><span class="card-note">${k.open} open · ${k.overdue} overdue</span></div>
      ${priorityRows}
      <p class="chart-note">Only unfinished tasks. A growing P0/P1 band with a flat completion line is the signal to stop starting and start finishing.</p>
    </section>

    <section class="card span-6">
      <div class="card-head"><div><div class="kicker">Reading</div><h3 class="card-title">What the numbers say</h3></div><span class="card-note">auto-generated · ${relTime(d.meta.generated_at)}</span></div>
      <div class="insights">${insights.join('')}</div>
    </section>`;

  // Paint swatches + bar widths via CSSOM (no inline style attributes under CSP).
  root.querySelectorAll('.donut-legend i[data-c]').forEach((el) => { el.style.background = el.dataset.c; });
  C.hydrateBars(root);
}
