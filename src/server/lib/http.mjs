import { parseBody } from './validate.mjs';
import { HttpError, notFound } from './errors.mjs';

export class Router {
  constructor() { this.routes = []; }
  add(method, pattern, opts, handler) {
    const keys = [];
    const regex = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    this.routes.push({ method, regex, keys, opts, handler });
  }
  get(p, o, h) { this.add('GET', p, o, h); }
  post(p, o, h) { this.add('POST', p, o, h); }
  patch(p, o, h) { this.add('PATCH', p, o, h); }
  delete(p, o, h) { this.add('DELETE', p, o, h); }
  match(method, pathname) {
    let pathExists = false;
    for (const r of this.routes) {
      const m = r.regex.exec(pathname);
      if (!m) continue;
      pathExists = true;
      if (r.method !== method) continue;
      const params = {};
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { route: r, params };
    }
    if (pathExists) throw new HttpError(405, 'method_not_allowed', `${method} is not allowed on this resource`);
    return null;
  }
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setCookie(res, name, value, { maxAge, httpOnly = true, sameSite = 'Lax', path = '/' } = {}) {
  const bits = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (httpOnly) bits.push('HttpOnly');
  if (maxAge != null) bits.push(`Max-Age=${maxAge}`);
  if (process.env.COOKIE_SECURE === '1') bits.push('Secure');
  res.setHeader('Set-Cookie', bits.join('; '));
}

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
}

export async function readBody(req, limit = 256 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'payload_too_large', 'Request body exceeds limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function handle(router, req, res, extra = {}) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  try {
    const found = router.match(req.method, pathname);
    if (!found) throw notFound('No such endpoint');
    let body = {};
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) body = parseBody(await readBody(req));
    const ctx = { req, res, url, params: found.params, body, ip: extra.ip || req.socket.remoteAddress || 'unknown', ...extra.ctx };
    let out = await found.route.handler(ctx, found.route.opts);
    if (res.writableEnded) return;
    if (out === undefined) out = { data: null };
    sendJson(res, 200, out);
  } catch (err) {
    if (res.writableEnded) return;
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: { code: err.code, message: err.message, fields: err.fields } });
    } else {
      console.error('[error]', req.method, pathname, err);
      sendJson(res, 500, { error: { code: 'internal', message: 'Unexpected server error' } });
    }
  }
}
