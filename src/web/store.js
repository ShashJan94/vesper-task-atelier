// Shared client state: who am I, what may I do, reference data.
import { api } from './api.js';

export const state = {
  user: null,
  caps: new Set(),
  projects: [],
  directory: [],
  activeFocus: null,
};

export function setSession(data) {
  state.user = data.user;
  state.caps = new Set(data.capabilities || []);
  if (!data.user) { state.projects = []; state.directory = []; state.activeFocus = null; }
}

export const can = (cap) => state.caps.has(cap);

export async function loadReference() {
  const [projects, directory] = await Promise.all([
    api('/api/projects').catch(() => []),
    api('/api/directory').catch(() => []),
  ]);
  state.projects = projects || [];
  state.directory = directory || [];
}

export async function refreshFocus() {
  try { state.activeFocus = await api('/api/focus/active'); } catch { state.activeFocus = null; }
  return state.activeFocus;
}
