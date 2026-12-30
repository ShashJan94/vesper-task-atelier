// Thin fetch wrapper. Every call carries the CSRF header and same-origin cookies.
export class ApiError extends Error {
  constructor(message, status, code, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields || {};
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'vesper', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    const err = json?.error || {};
    throw new ApiError(err.message || `Request failed (${res.status})`, res.status, err.code, err.fields);
  }
  return json?.data;
}

export async function apiFull(path) {
  const res = await fetch(path, { credentials: 'same-origin', headers: { 'X-Requested-With': 'vesper' } });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = json?.error || {};
    throw new ApiError(err.message || `Request failed (${res.status})`, res.status, err.code, err.fields);
  }
  return json || {};
}

export const get = (path) => api(path);
export const post = (path, body = {}) => api(path, { method: 'POST', body });
export const patch = (path, body = {}) => api(path, { method: 'PATCH', body });
export const del = (path) => api(path, { method: 'DELETE' });
