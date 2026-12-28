import { HttpError, unprocessable } from './errors.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export const str = (v, { min = 1, max = 500, trim = true } = {}) => {
  if (typeof v !== 'string') return null;
  const s = trim ? v.trim() : v;
  return s.length >= min && s.length <= max ? s : null;
};

export function check(body, spec) {
  const fields = {};
  const out = {};
  for (const [key, rule] of Object.entries(spec)) {
    const raw = body?.[key];
    const optional = rule.optional;
    if (raw === undefined || raw === null || raw === '') {
      if (optional) { out[key] = rule.fallback ?? null; continue; }
      fields[key] = 'required'; continue;
    }
    switch (rule.type) {
      case 'email': {
        const email = String(raw).trim().toLowerCase();
        if (!EMAIL_RE.test(email) || email.length > 254) fields[key] = 'must be a valid email address';
        else out[key] = email;
        break;
      }
      case 'password':
        if (typeof raw !== 'string' || raw.length < (rule.min ?? 10)) fields[key] = `must be at least ${rule.min ?? 10} characters`;
        else if (raw.length > 200) fields[key] = 'must be at most 200 characters';
        else out[key] = raw;
        break;
      case 'enum':
        if (!rule.values.includes(raw)) fields[key] = `must be one of: ${rule.values.join(', ')}`;
        else out[key] = raw;
        break;
      case 'int': {
        const n = Number(raw);
        if (!Number.isInteger(n) || n < (rule.min ?? -1e9) || n > (rule.max ?? 1e9)) fields[key] = 'must be a whole number in range';
        else out[key] = n;
        break;
      }
      case 'number': {
        const n = Number(raw);
        if (!Number.isFinite(n) || n < (rule.min ?? 0) || n > (rule.max ?? 1e6)) fields[key] = 'must be a number in range';
        else out[key] = n;
        break;
      }
      case 'date':
        if (Number.isNaN(Date.parse(raw))) fields[key] = 'must be a valid date';
        else out[key] = new Date(raw).toISOString();
        break;
      default: {
        const s = str(raw, rule);
        if (s === null) fields[key] = `must be a string of ${rule.min ?? 1}-${rule.max ?? 500} characters`;
        else out[key] = s;
      }
    }
  }
  if (Object.keys(fields).length) throw unprocessable('Some fields need attention', fields);
  return out;
}

export function parseBody(raw) {
  if (!raw || !raw.trim()) return {};
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON'); }
}
