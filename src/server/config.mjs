import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PORT = Number(process.env.PORT || 4173);
export const HOST = process.env.HOST || '127.0.0.1';
export const DB_PATH = process.env.VESPER_DB || path.join(ROOT, 'data', 'vesper.db');
export const WEB_DIR = path.join(ROOT, 'src', 'web');
export const SESSION_COOKIE = 'vesper_sid';
export const SESSION_TTL_HOURS = 12;
export const INVITE_TTL_HOURS = 72;
export const APP_NAME = 'Vesper';
export const MIN_PASSWORD = 10;
export const ROLES = ['admin', 'maintainer', 'developer', 'viewer'];
export const STATUSES = ['backlog', 'ready', 'in_progress', 'review', 'blocked', 'done'];
export const TYPES = ['feature', 'bug', 'chore', 'spike'];
export const PRIORITIES = ['p0', 'p1', 'p2', 'p3'];
export const WIP_LIMIT = 5;
