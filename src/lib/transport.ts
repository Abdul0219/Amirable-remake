/**
 * Shared-server transport. When a server URL is configured, clients talk to
 * the LAN/online single-source-of-truth server instead of local SQLite.
 * Local Tauri and browser modes remain unmodified.
 */
export const SERVER_URL_KEY = 'AmirableHM_serverUrl';
export const FORCE_LOCAL_KEY = 'AmirableHM_forceLocal';
export const SERVER_TOKEN_KEY = 'AmirableHM_serverToken';
export const SERVER_REVISION_KEY = 'AmirableHM_serverRevision';

export class ServerAuthError extends Error {
  constructor(message = 'Server session expired. Please sign in again.') {
    super(message);
    this.name = 'ServerAuthError';
  }
}

export class ServerConflictError extends Error {
  revision: number;
  data: Record<string, unknown>;
  constructor(revision: number, data: Record<string, unknown>) {
    super('Another device saved newer data. Reload before saving.');
    this.name = 'ServerConflictError';
    (this as any).nonRetryable = true;
    this.revision = revision;
    this.data = data;
  }
}

export function normalizeServerUrl(raw: string): string {
  let s = (raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new Error('Enter a valid server address, e.g. http://192.168.1.10:4321');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Server address must start with http:// or https://');
  }
  return (u.origin + u.pathname).replace(/\/+$/, '');
}

export function getServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    if (localStorage.getItem(FORCE_LOCAL_KEY) === '1') return '';
    const q = new URLSearchParams(window.location.search).get('server');
    if (q) return normalizeServerUrl(q);
    const saved = localStorage.getItem(SERVER_URL_KEY);
    if (saved) return normalizeServerUrl(saved);
    const buildUrl = (import.meta as any).env?.VITE_SERVER_URL;
    if (buildUrl) return normalizeServerUrl(buildUrl);
  } catch { /* invalid stored URL -> treat as local mode */ }
  return '';
}

export function setServerUrl(raw: string): string {
  const normalized = normalizeServerUrl(raw);
  if (normalized) {
    localStorage.setItem(SERVER_URL_KEY, normalized);
    localStorage.removeItem(FORCE_LOCAL_KEY);
  } else {
    localStorage.removeItem(SERVER_URL_KEY);
  }
  clearServerToken();
  return normalized;
}

export function clearServerUrl(): void {
  localStorage.removeItem(SERVER_URL_KEY);
  localStorage.setItem(FORCE_LOCAL_KEY, '1');
  clearServerToken();
}

export function isServerMode(): boolean {
  return !!getServerUrl();
}

export function getServerToken(): string {
  return typeof localStorage !== 'undefined' ? localStorage.getItem(SERVER_TOKEN_KEY) || '' : '';
}

export function setServerToken(token: string): void {
  if (token) localStorage.setItem(SERVER_TOKEN_KEY, token);
  else localStorage.removeItem(SERVER_TOKEN_KEY);
}

export function clearServerToken(): void {
  localStorage.removeItem(SERVER_TOKEN_KEY);
  localStorage.removeItem(SERVER_REVISION_KEY);
}

export function getServerRevision(): number {
  return Number(localStorage.getItem(SERVER_REVISION_KEY) || '0') || 0;
}

export function setServerRevision(revision: number): void {
  if (Number.isFinite(revision)) localStorage.setItem(SERVER_REVISION_KEY, String(revision));
}

export interface HealthResponse {
  ok: boolean;
  appVersion: string;
  schemaVersion: number;
  revision: number;
  serverTime: string;
  authRequired: boolean;
  /** True only while a fresh server database has no user accounts yet. */
  bootstrapRequired?: boolean;
}

export async function testServerConnection(url?: string): Promise<HealthResponse> {
  const base = url ? normalizeServerUrl(url) : getServerUrl();
  if (!base) throw new Error('Enter a server address first.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${base}/api/health`, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`Server returned HTTP ${res.status}.`);
    const json = await res.json();
    if (!json?.ok) throw new Error('Server is not an Amirable HM server.');
    return json as HealthResponse;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('Server did not respond in time. Check the address and firewall.');
    throw new Error(`Cannot reach server: ${e?.message || 'network error'}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function serverFetch<T = any>(
  path: string,
  init: RequestInit = {},
  tokenOverride?: string
): Promise<T> {
  const base = getServerUrl();
  if (!base) throw new Error('No server configured.');
  const token = tokenOverride ?? getServerToken();
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new Error('Cannot reach the Amirable server. Check the network connection.');
  }

  const refreshed = res.headers.get('X-Session-Token');
  if (refreshed) setServerToken(refreshed);

  let json: any = null;
  try { json = await res.json(); } catch { /* non-json error */ }

  if (res.status === 401) {
    clearServerToken();
    throw new ServerAuthError(json?.error);
  }
  if (res.status === 409 && path === '/api/state') {
    throw new ServerConflictError(Number(json?.revision) || 0, json?.data || {});
  }
  if (!res.ok) {
    throw new Error(json?.error || `Server error (HTTP ${res.status}).`);
  }
  return json as T;
}

export async function serverLogin(username: string, password: string): Promise<{
  token: string;
  revision: number;
  user: { id: number; username: string; role: string; mustChangePassword: boolean };
}> {
  const result = await serverFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
  setServerToken(result.token);
  setServerRevision(result.revision);
  return result;
}

export async function fetchServerState(): Promise<{ revision: number; data: Record<string, unknown> }> {
  const result = await serverFetch('/api/state');
  setServerRevision(result.revision);
  return result;
}

export async function saveServerState(data: Record<string, unknown>, expectedRevision?: number): Promise<number> {
  const rev = expectedRevision ?? getServerRevision();
  const result = await serverFetch('/api/state', {
    method: 'PUT',
    headers: rev ? { 'X-Revision': String(rev) } : {},
    body: JSON.stringify({ revision: rev || null, data })
  });
  setServerRevision(result.revision);
  return result.revision;
}

export async function serverCreateBackup(): Promise<string> {
  const r = await serverFetch('/api/backup', { method: 'POST' });
  return r.path;
}

export async function serverRestoreBackup(envelope: Record<string, unknown>): Promise<{ sections: number; safetyPath: string }> {
  const r = await serverFetch('/api/restore', { method: 'POST', body: JSON.stringify(envelope) });
  const s = await fetchServerState();
  void s;
  return r;
}
