/**
 * Local rotating diagnostic log.
 * Keeps the most recent 500 entries in browser localStorage (Tauri desktop
 * builds also get tauri-plugin-log in debug mode). No external services.
 */
export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  ts: string;
  level: LogLevel;
  message: string;
  detail?: string;
}

const LOG_KEY = 'AmirableHM_appLog';
const MAX_ENTRIES = 500;

function readLog(): LogEntry[] {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function write(entry: LogEntry): void {
  try {
    const log = readLog();
    log.unshift(entry);
    localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(0, MAX_ENTRIES)));
  } catch {
    // Logging must never crash the app (e.g. storage full)
  }
}

export function logMessage(level: LogLevel, message: string, detail?: string): void {
  const entry: LogEntry = { ts: new Date().toISOString(), level, message, detail };
  if (level === 'error') console.error(message, detail || '');
  else if (level === 'warn') console.warn(message, detail || '');
  write(entry);
}

export const logger = {
  info: (message: string, detail?: string) => logMessage('info', message, detail),
  warn: (message: string, detail?: string) => logMessage('warn', message, detail),
  error: (message: string, detail?: string) => logMessage('error', message, detail),
};

export function getAppLog(): LogEntry[] {
  return readLog();
}

export function clearAppLog(): void {
  try { localStorage.removeItem(LOG_KEY); } catch { /* ignore */ }
}

export function downloadAppLog(): void {
  const text = getAppLog()
    .map(e => `[${e.ts}] ${e.level.toUpperCase()} ${e.message}${e.detail ? '\n  ' + e.detail : ''}`)
    .join('\n');
  const blob = new Blob([text || 'No log entries.'], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `AmirableHM_Diagnostics_${new Date().toISOString().slice(0, 10)}.log`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Install global handlers so uncaught errors/rejections are always recorded. */
export function installGlobalErrorLogging(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (e) => {
    logger.error('Uncaught error', `${e.message}\n${e.filename || ''}:${e.lineno || 0}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason;
    logger.error('Unhandled promise rejection', reason?.stack || String(reason));
  });
}
