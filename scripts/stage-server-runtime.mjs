/**
 * Stage the shared-server sidecar for the Tauri desktop bundle.
 *
 *   node scripts/stage-server-runtime.mjs
 *
 * Produces (all gitignored):
 *   server-dist/index.cjs        esbuild bundle of server/ (uses node:sqlite)
 *   src-tauri/runtime/node.exe   portable Node 22 runtime placed next to it
 *
 * tauri.conf.json maps those two files into `<resource_dir>/server-src/`, which
 * is where the Rust `start_server_sidecar` command looks for them. This script
 * only needs to run in CI (and on a dev machine that wants to test the
 * "this device is the server machine" wizard path); the committed config stays
 * valid because both files are produced before `tauri build` runs.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const serverDist = path.join(root, 'server-dist');
const runtimeDir = path.join(root, 'src-tauri', 'runtime');
const runtimeExe = path.join(runtimeDir, 'node.exe');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32', ...options });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited with ${result.status ?? 'null'}`);
  }
}

// 1. Bundle the shared server (same invocation as `npm run build:server`).
fs.mkdirSync(serverDist, { recursive: true });
run('npx', ['esbuild', 'server/index.ts', '--bundle', '--platform=node', '--format=cjs', '--target=node22',
  '--outfile=server-dist/index.cjs', '--external:node:*']);
if (!fs.existsSync(path.join(serverDist, 'index.cjs'))) {
  throw new Error('server-dist/index.cjs was not produced.');
}

// 2. Stage a portable Node runtime next to the sidecar. CI downloads the
//    official win-x64 zip and extracts node.exe here; a local run copies the
//    node that is already running this script so `tauri dev` works too.
fs.mkdirSync(runtimeDir, { recursive: true });
if (fs.existsSync(runtimeExe)) {
  console.log(`[stage-server-runtime] Keeping existing ${runtimeExe}`);
} else if (process.platform === 'win32' && process.execPath.toLowerCase().endsWith('node.exe')) {
  fs.copyFileSync(process.execPath, runtimeExe);
  console.log(`[stage-server-runtime] Copied ${process.execPath} -> ${runtimeExe}`);
} else {
  console.log('[stage-server-runtime] No Windows node.exe available; the desktop app will fall back to a system Node.js install.');
}
console.log('[stage-server-runtime] Sidecar staged:', path.join(serverDist, 'index.cjs'));
