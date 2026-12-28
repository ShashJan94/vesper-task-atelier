// Visual QA run: signs in, walks every view, captures screenshots at desktop / tablet / phone widths.
// Usage: node scripts/visual.mjs [baseUrl]
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'docs', 'metrics', 'screenshots');
mkdirSync(OUT, { recursive: true });
const BASE = process.argv[2] || 'http://127.0.0.1:4173';
const EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@vesper.dev';
const PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'vesper-gothic-2026';

const only = process.argv[3] || 'all';
const b = await launch({ port: 9333, width: 1440, height: 900 });
const shots = [];

try {
  await b.goto(`${BASE}/`, { ready: `!!document.querySelector('.auth-card')` });
  shots.push(await b.screenshot(path.join(OUT, '01-login.png')));
  if (only === 'login') throw { done: true };

  // sign in through the same endpoint the form uses
  const login = await b.evaluate(`fetch('/api/auth/login', {method:'POST', headers:{'Content-Type':'application/json','X-Requested-With':'vesper'}, body: JSON.stringify({email:${JSON.stringify(EMAIL)}, password:${JSON.stringify(PASSWORD)}})}).then(r => r.status)`);
  console.log('login status', login);

  await b.evaluate(`location.hash = '#/dashboard'; location.reload()`);
  await b.waitFor(`!!document.querySelector('.kpis') && !!document.querySelector('.chart')`, { timeout: 20000, label: 'dashboard after login' });
  await new Promise((r) => setTimeout(r, 900));
  shots.push(await b.screenshot(path.join(OUT, '02-dashboard.png'), { fullPage: true }));
  console.log('dashboard text:', (await b.evaluate(`document.querySelector('.kpi-value')?.textContent + ' | ' + document.querySelectorAll('.chart').length + ' charts'`)));

  await b.goto(`${BASE}/#/board`, { ready: `!!document.querySelector('.board')`, settle: 500 });
  shots.push(await b.screenshot(path.join(OUT, '03-board.png'), { fullPage: true }));

  await b.goto(`${BASE}/#/tasks`, { ready: `!!document.querySelector('.table')`, settle: 400 });
  shots.push(await b.screenshot(path.join(OUT, '04-tasks.png')));

  // pick an in-progress task to show the full detail (timeline + vigil controls)
  const taskId = await b.evaluate(`fetch('/api/tasks?status=in_progress').then(r=>r.json()).then(j => j.data[0]?.id)`);
  console.log('in-progress task id', taskId);
  await b.goto(`${BASE}/#/tasks/${taskId}`, { ready: `!!document.querySelector('.detail') && !!document.querySelector('.timeline')`, settle: 500 });
  shots.push(await b.screenshot(path.join(OUT, '05-task.png'), { fullPage: true }));

  await b.goto(`${BASE}/#/vigil`, { ready: `!!document.querySelector('.vigil-grid')`, settle: 500 });
  shots.push(await b.screenshot(path.join(OUT, '06-vigil.png'), { fullPage: true }));

  // invite a fresh member through the API the Members form calls, so the page shows a live result row
  const stamp = Date.now().toString(36);
  const inviteEmail = `qa.${stamp}@vesper.dev`;
  const inv = await b.evaluate(`fetch('/api/invitations', {method:'POST', headers:{'Content-Type':'application/json','X-Requested-With':'vesper'}, body: JSON.stringify({email:${JSON.stringify(inviteEmail)}, role:'developer'})}).then(r=>r.json())`);
  console.log('invite issued:', inv?.data?.email, Boolean(inv?.data?.link));

  await b.goto(`${BASE}/#/members`, { ready: `!!document.querySelector('#invite-form') && !!document.querySelector('.table')`, settle: 500 });
  shots.push(await b.screenshot(path.join(OUT, '07-members.png'), { fullPage: true }));

  await b.goto(`${BASE}/#/outbox`, { ready: `!!document.querySelector('.letter')`, settle: 400 });
  shots.push(await b.screenshot(path.join(OUT, '08-outbox.png'), { fullPage: true }));

  await b.goto(`${BASE}/#/audit`, { ready: `!!document.querySelector('.table')`, settle: 400 });
  shots.push(await b.screenshot(path.join(OUT, '09-audit.png')));

  // responsive checks
  await b.goto(`${BASE}/#/dashboard`, { ready: `!!document.querySelector('.kpis')`, settle: 600 });
  await b.viewport(390, 844);
  shots.push(await b.screenshot(path.join(OUT, '10-mobile-dashboard.png')));
  await b.goto(`${BASE}/#/board`, { ready: `!!document.querySelector('.board')`, settle: 500 });
  shots.push(await b.screenshot(path.join(OUT, '11-mobile-board.png')));
  const overflow = await b.evaluate(`document.documentElement.scrollWidth > window.innerWidth + 2`);
  console.log('mobile horizontal overflow:', overflow);
  await b.viewport(768, 1024);
  await b.goto(`${BASE}/#/dashboard`, { ready: `!!document.querySelector('.kpis')`, settle: 600 });
  shots.push(await b.screenshot(path.join(OUT, '12-tablet-dashboard.png')));
} catch (err) {
  if (!err?.done) { console.error('visual run failed:', err.message || err); process.exitCode = 1; }
} finally {
  console.log('console errors:', b.consoleErrors.length, b.consoleErrors.slice(0, 12));
  console.log('page errors:', b.pageErrors.length, b.pageErrors.slice(0, 6));
  console.log('shots:', shots.map((s) => path.basename(s)).join(', '));
  await b.close();
}
