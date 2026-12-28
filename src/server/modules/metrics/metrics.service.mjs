// Flow analytics. Every number is derived at request time from task_events/focus_sessions.
import { all, get } from '../../db/database.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { WIP_LIMIT, STATUSES } from '../../config.mjs';

const DAY = 86400000;
const round = (n, d = 1) => n == null || Number.isNaN(n) ? null : Math.round(n * 10 ** d) / 10 ** d;
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const percentile = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mondayUtc = (d) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x; };
const pctChange = (cur, prev) => (prev === 0 ? (cur === 0 ? 0 : null) : round(((cur - prev) / prev) * 100, 0));

export function overview({ weeks = 8, projectId = null } = {}) {
  const now = new Date();
  const nowIso = now.toISOString();
  const where = ['t.archived_at IS NULL'];
  const params = [];
  if (projectId) { where.push('t.project_id = ?'); params.push(projectId); }
  const projectSql = `LEFT JOIN projects p ON p.id = t.project_id`;
  const tasks = all(`SELECT t.*, p.key AS project_key, COALESCE(u.name, 'Unassigned') AS assignee_name
    FROM tasks t ${projectSql} LEFT JOIN users u ON u.id = t.assignee_id WHERE ${where.join(' AND ')}`, ...params);
  const ids = new Set(tasks.map((t) => t.id));
  const events = all(`SELECT task_id, from_status, to_status, created_at FROM task_events WHERE type = 'status' ORDER BY created_at, id`)
    .filter((e) => ids.has(e.task_id));
  const sessions = all(`SELECT f.task_id, f.user_id, f.started_at, f.ended_at, f.interruptions FROM focus_sessions f`).filter((s) => ids.has(s.task_id));
  const users = all(`SELECT id, name, role FROM users WHERE status = 'active'`);

  const eventsByTask = new Map();
  for (const e of events) { if (!eventsByTask.has(e.task_id)) eventsByTask.set(e.task_id, []); eventsByTask.get(e.task_id).push(e); }
  const statusAt = (task, ts) => {
    let s = 'backlog';
    for (const e of eventsByTask.get(task.id) || []) { if (e.created_at <= ts) s = e.to_status; else break; }
    return s;
  };
  const focusMinutesOf = new Map();
  for (const s of sessions) {
    const end = s.ended_at || nowIso;
    const mins = Math.max(0, Math.min(240, (Date.parse(end) - Date.parse(s.started_at)) / 60000));
    focusMinutesOf.set(s.task_id, (focusMinutesOf.get(s.task_id) || 0) + mins);
  }
  const cycleDays = (t) => (t.started_at && t.completed_at ? (Date.parse(t.completed_at) - Date.parse(t.started_at)) / DAY : null);
  const leadDays = (t) => (t.completed_at ? (Date.parse(t.completed_at) - Date.parse(t.created_at)) / DAY : null);

  // ---- time windows ----
  const msWeek = 7 * DAY;
  const thisWeekStart = mondayUtc(now);
  const weekStarts = Array.from({ length: weeks }, (_, i) => new Date(thisWeekStart.getTime() - (weeks - 1 - i) * msWeek));
  const fmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  const weekly = weekStarts.map((start) => {
    const s = start.getTime();
    const e = Math.min(s + msWeek, now.getTime() + 1);
    const inWeek = (iso) => { const t = Date.parse(iso); return t >= s && t < e; };
    const created = tasks.filter((t) => inWeek(t.created_at));
    const completed = tasks.filter((t) => t.completed_at && inWeek(t.completed_at));
    const wkSessions = sessions.filter((x) => inWeek(x.started_at));
    return {
      week: start.toISOString().slice(0, 10),
      label: fmt.format(start),
      created: created.length,
      completed: completed.length,
      wip_end: tasks.filter((t) => t.created_at <= nowIso && t.created_at < new Date(e).toISOString() && ['in_progress', 'review', 'blocked'].includes(statusAt(t, new Date(e - 1).toISOString()))).length,
      focus_hours: round(wkSessions.reduce((a, x) => a + Math.min(240, (Date.parse(x.ended_at || nowIso) - Date.parse(x.started_at)) / 60000), 0) / 60),
      interruptions: wkSessions.reduce((a, x) => a + x.interruptions, 0),
      sessions: wkSessions.length,
      scope_cum: tasks.filter((t) => Date.parse(t.created_at) < e).length,
      done_cum: tasks.filter((t) => t.completed_at && Date.parse(t.completed_at) < e).length,
    };
  });

  // cumulative flow: status counts at each week end
  const cfd = { labels: weekly.map((w) => w.label), series: Object.fromEntries(STATUSES.map((s) => [s, []])) };
  weekStarts.forEach((start) => {
    const end = Math.min(start.getTime() + msWeek, now.getTime() + 1) - 1;
    const endIso = new Date(end).toISOString();
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const t of tasks) { if (t.created_at <= endIso) counts[statusAt(t, endIso)] += 1; }
    for (const s of STATUSES) cfd.series[s].push(counts[s]);
  });

  // ---- KPI periods: last 4 weeks vs the 4 weeks before ----
  const P = 28 * DAY;
  const cur = { from: now.getTime() - P, to: now.getTime() + 1 };
  const prev = { from: now.getTime() - 2 * P, to: now.getTime() - P };
  const inWin = (iso, w) => { const t = Date.parse(iso); return t >= w.from && t < w.to; };
  const winStats = (w) => {
    const done = tasks.filter((t) => t.completed_at && inWin(t.completed_at, w));
    const created = tasks.filter((t) => inWin(t.created_at, w)).length;
    const s = sessions.filter((x) => inWin(x.started_at, w));
    const focusH = s.reduce((a, x) => a + Math.min(240, (Date.parse(x.ended_at || nowIso) - Date.parse(x.started_at)) / 60000), 0) / 60;
    return {
      throughput: done.length, created,
      cycle_median: median(done.map(cycleDays).filter((v) => v != null)),
      cycle_p85: percentile(done.map(cycleDays).filter((v) => v != null), 0.85),
      lead_median: median(done.map(leadDays).filter((v) => v != null)),
      focus_hours: focusH,
      interruptions: s.reduce((a, x) => a + x.interruptions, 0),
    };
  };
  const curStats = winStats(cur);
  const prevStats = winStats(prev);

  // ---- WIP right now ----
  const wipTasks = tasks.filter((t) => ['in_progress', 'review', 'blocked'].includes(t.status));
  const agingBuckets = [
    { label: '0–2 days', max: 2 }, { label: '3–5 days', max: 5 }, { label: '6–10 days', max: 10 }, { label: '11+ days', max: Infinity },
  ].map((b, i, arr) => ({
    label: b.label,
    count: wipTasks.filter((t) => {
      const age = (now.getTime() - Date.parse(t.started_at || t.created_at)) / DAY;
      const lo = i === 0 ? 0 : arr[i - 1].max;
      return age > lo && age <= b.max;
    }).length,
  }));
  const agingItems = wipTasks
    .map((t) => ({ ref: `${t.project_key}-${t.number}`, id: t.id, title: t.title, status: t.status, assignee: t.assignee_name,
      age_days: Math.round((now.getTime() - Date.parse(t.started_at || t.created_at)) / DAY) }))
    .sort((a, b) => b.age_days - a.age_days).slice(0, 6);

  // ---- per-assignee comparison ----
  const assignees = users.map((u) => {
    const mine = tasks.filter((t) => t.assignee_id === u.id);
    const done = mine.filter((t) => t.completed_at);
    const wip = mine.filter((t) => ['in_progress', 'review', 'blocked'].includes(t.status));
    const focusMins = sessions.filter((s) => s.user_id === u.id).reduce((a, s) => a + Math.min(240, (Date.parse(s.ended_at || nowIso) - Date.parse(s.started_at)) / 60000), 0);
    const eff = done.map((t) => {
      const c = cycleDays(t); if (!c || c <= 0) return null;
      return Math.min(100, (focusMinutesOf.get(t.id) || 0) / (8 * 60 * c) * 100);
    }).filter((v) => v != null);
    return {
      id: u.id, name: u.name, role: u.role, done: done.length, wip: wip.length, open: mine.length - done.length,
      cycle_median: round(median(done.map(cycleDays).filter((v) => v != null)), 1),
      lead_median: round(median(done.map(leadDays).filter((v) => v != null)), 1),
      focus_hours: round(focusMins / 60),
      flow_efficiency: eff.length ? round(eff.reduce((a, b) => a + b, 0) / eff.length) : null,
      interruptions: sessions.filter((s) => s.user_id === u.id).reduce((a, s) => a + s.interruptions, 0),
    };
  }).filter((a) => a.open + a.done > 0 || a.focus_hours > 0).sort((a, b) => b.done - a.done);

  // ---- estimate vs actual (actual = logged Vigil focus hours) ----
  const scatter = tasks.filter((t) => t.completed_at && t.estimate_hours > 0)
    .map((t) => ({ id: t.id, ref: `${t.project_key}-${t.number}`, title: t.title, estimate_hours: t.estimate_hours,
      actual_hours: round((focusMinutesOf.get(t.id) || 0) / 60, 2), assignee: t.assignee_name }));
  const estWithActual = scatter.filter((s) => s.actual_hours > 0);
  const estimateAccuracy = estWithActual.length
    ? round(Math.max(0, 100 * (1 - estWithActual.reduce((a, s) => a + Math.abs(s.estimate_hours - s.actual_hours), 0) / estWithActual.reduce((a, s) => a + s.estimate_hours, 0))), 0)
    : null;

  const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, tasks.filter((t) => t.status === s).length]));
  const overdue = tasks.filter((t) => t.status !== 'done' && t.due_date && t.due_date < nowIso).length;
  const totalFocusMin = sessions.reduce((a, s) => a + Math.min(240, (Date.parse(s.ended_at || nowIso) - Date.parse(s.started_at)) / 60000), 0);

  return {
    meta: {
      generated_at: nowIso, weeks, project_id: projectId, wip_limit: WIP_LIMIT,
      periods: { current: { from: new Date(cur.from).toISOString(), to: nowIso }, previous: { from: new Date(prev.from).toISOString(), to: new Date(prev.to).toISOString() } },
      totals: { tasks: tasks.length, events: events.length, focus_sessions: sessions.length, focus_hours: round(totalFocusMin / 60), interruptions: sessions.reduce((a, s) => a + s.interruptions, 0) },
      definitions: {
        lead_time: 'task created → completed', cycle_time: 'first moved to in_progress → completed',
        throughput: 'tasks completed per period', flow_efficiency: 'Vigil focus minutes ÷ (8h × cycle days), capped at 100%',
        estimate_actual: 'estimate_hours vs logged Vigil focus hours on completed tasks',
      },
    },
    kpis: {
      wip: wipTasks.length, wip_limit: WIP_LIMIT, blocked: statusCounts.blocked, open: tasks.filter((t) => t.status !== 'done').length,
      done: statusCounts.done, overdue,
      throughput: { current: curStats.throughput, previous: prevStats.throughput, delta: pctChange(curStats.throughput, prevStats.throughput) },
      created: { current: curStats.created, previous: prevStats.created, delta: pctChange(curStats.created, prevStats.created) },
      cycle: { current: round(curStats.cycle_median, 1), previous: round(prevStats.cycle_median, 1), p85: round(curStats.cycle_p85, 1), delta: pctChange(curStats.cycle_median, prevStats.cycle_median) },
      lead: { current: round(curStats.lead_median, 1), previous: round(prevStats.lead_median, 1), delta: pctChange(curStats.lead_median, prevStats.lead_median) },
      focus: { current: round(curStats.focus_hours, 1), previous: round(prevStats.focus_hours, 1), delta: pctChange(curStats.focus_hours, prevStats.focus_hours),
        interruptions: curStats.interruptions, interruptions_previous: prevStats.interruptions },
      estimate_accuracy: estimateAccuracy,
    },
    weekly, cfd, assignees, scatter, aging: { buckets: agingBuckets, items: agingItems },
    mix: {
      status: STATUSES.map((s) => ({ key: s, count: statusCounts[s] })),
      priority: ['p0', 'p1', 'p2', 'p3'].map((p) => ({ key: p, count: tasks.filter((t) => t.priority === p && t.status !== 'done').length })),
      type: ['feature', 'bug', 'chore', 'spike'].map((ty) => ({ key: ty, count: tasks.filter((t) => t.type === ty).length })),
    },
  };
}

export function register(router) {
  router.get('/api/metrics/overview', {}, (ctx) => {
    requireUser(ctx.req);
    const weeks = Math.min(Math.max(Number(ctx.url.searchParams.get('weeks')) || 8, 4), 26);
    const project = Number(ctx.url.searchParams.get('project')) || null;
    return { data: overview({ weeks, projectId: project }) };
  });
}
