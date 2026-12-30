// Vesper server: static SPA + JSON API, zero external dependencies.
import './lib/env.mjs'; // loads .env (SMTP_*, PORT, …) before config is read
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { migrate } from './db/database.mjs';
import { Router, handle, sendJson } from './lib/http.mjs';
import { PORT, HOST, WEB_DIR, APP_NAME } from './config.mjs';

import * as auth from './modules/auth/auth.controller.mjs';
import * as invitations from './modules/invitations/invitations.controller.mjs';
import * as users from './modules/users/users.controller.mjs';
import * as projects from './modules/projects/projects.controller.mjs';
import * as tasks from './modules/tasks/tasks.controller.mjs';
import * as focus from './modules/focus/focus.controller.mjs';
import * as metrics from './modules/metrics/metrics.service.mjs';
import * as outbox from './modules/outbox/outbox.controller.mjs';
import * as audit from './modules/audit/audit.service.mjs';

migrate();

const router = new Router();
for (const mod of [auth, invitations, users, projects, tasks, focus, metrics, outbox, audit]) mod.register(router);
router.get('/api/health', {}, () => ({ data: { status: 'ok', name: APP_NAME, time: new Date().toISOString() } }));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const filePath = path.normalize(path.join(WEB_DIR, rel));
  if (!filePath.startsWith(WEB_DIR)) { res.writeHead(403).end('Forbidden'); return; }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(filePath);
    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  const url = new URL(req.url, 'http://localhost');
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();

  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET' }).end(); return; }
    return serveStatic(req, res, url.pathname);
  }

  // CSRF gate: browsers cannot attach this header cross-origin without a CORS preflight we never grant.
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && req.headers['x-requested-with'] !== 'vesper') {
    sendJson(res, 403, { error: { code: 'csrf', message: 'Missing X-Requested-With header' } });
    return;
  }
  const started = performance.now();
  res.on('finish', () => {
    if (process.env.QUIET !== '1') console.log(`${req.method} ${url.pathname} ${res.statusCode} ${(performance.now() - started).toFixed(1)}ms`);
  });
  await handle(router, req, res, { ip });
});

server.listen(PORT, HOST, () => {
  console.log(`${APP_NAME} ⟡ listening on http://${HOST}:${PORT}`);
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`Port ${PORT} is in use. Set PORT=... and retry.`);
  else console.error(err);
  process.exit(1);
});
