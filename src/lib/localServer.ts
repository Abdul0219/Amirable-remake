/**
 * Desktop "this PC is the server" launcher.
 *
 * The Windows/macOS/Linux desktop build (Tauri) bundles the shared-server
 * bundle (`server-dist/index.cjs`) as an application resource. When the
 * operator ticks "this device is the server machine" in the first-run wizard
 * we spawn that server as a detached background process (`node index.cjs
 * --host 0.0.0.0 --port 4321 --data-dir <app-data>/server-data`), point this
 * client at it over loopback, and tell the operator the LAN URL other devices
 * should use.
 *
 * Only the Tauri shell can spawn processes; in browser builds this module is
 * inert and the wizard falls back to the manual Shared Server Connection form.
 */
import { isTauri } from './storage';
import { setServerUrl, testServerConnection, normalizeServerUrl } from './transport';

export interface LocalServerResult {
  url: string;
  lanUrl: string | null;
  lanIp: string | null;
}

/** True when the running shell can start the bundled server (desktop app only). */
export function canStartLocalServer(): boolean {
  return isTauri();
}

function defaultLanIp(): string | null {
  // Fallback when the native command is unavailable (older build / browser).
  try {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') return host;
  } catch { /* ignore */ }
  return null;
}

/**
 * Start the bundled shared server on this machine and return the URLs.
 * Idempotent: if something is already listening on the port the native command
 * reuses it instead of spawning a second process.
 */
export async function startLocalServer(port = 4321): Promise<LocalServerResult> {
  if (!isTauri()) {
    throw new Error('Starting the built-in server is only available in the desktop app.');
  }

  const { invoke } = await import('@tauri-apps/api/core');

  let rawUrl: string;
  try {
    rawUrl = await invoke<string>('start_server_sidecar', {
      port,
      dataDir: null
    });
  } catch (e: any) {
    throw new Error(typeof e === 'string' ? e : e?.message || 'Could not start the built-in server.');
  }

  const url = normalizeServerUrl(rawUrl);
  if (!url) throw new Error('The built-in server did not return a valid address.');

  // Verify the API answers before switching the client into server mode.
  await testServerConnection(url);

  let lanIp: string | null = null;
  try {
    lanIp = (await invoke<string | null>('get_lan_ip')) || null;
  } catch { /* optional */ }
  if (!lanIp) lanIp = defaultLanIp();

  const lanUrl = lanIp ? `http://${lanIp}:${port}` : null;

  // Point this client at the loopback URL so it uses the same single source of
  // truth as every other device on the LAN.
  setServerUrl(url);

  return { url, lanUrl, lanIp };
}

/** Best-effort LAN address of this PC, for display only. */
export async function getLocalLanUrl(port = 4321): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const ip = (await invoke<string | null>('get_lan_ip')) || defaultLanIp();
    return ip ? `http://${ip}:${port}` : null;
  } catch {
    return null;
  }
}
