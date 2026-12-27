import { test, expect, type Page } from '@playwright/test';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4329;
const BASE = `http://127.0.0.1:${PORT}`;
const CLI = path.resolve('server-dist/index.cjs');
let dataDir: string;
let proc: ChildProcess;

test.beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amirable_e2e_server_'));
  execFileSync(process.execPath, [
    CLI, '--data-dir', dataDir, '--create-admin', 'admin', '--password', 'AdminPass123'
  ], { stdio: 'pipe' });
  proc = spawn(process.execPath, [
    CLI, '--data-dir', dataDir, '--host', '127.0.0.1', '--port', String(PORT)
  ], { stdio: 'pipe' });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('Shared server did not start');
});

test.afterAll(async () => {
  proc?.kill();
  await new Promise(r => setTimeout(r, 600));
  if (dataDir) {
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* Windows may briefly hold the SQLite file */ }
  }
});

async function connectAndSignIn(page: Page): Promise<void> {
  await page.goto(BASE);
  await page.getByLabel('Shared server URL').fill(BASE);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText(/Connected to .*schema/)).toBeVisible();
  await page.getByPlaceholder('Enter your username').fill('admin');
  await page.getByPlaceholder('Enter your password').fill('AdminPass123');
  await page.getByRole('button', { name: /SIGN IN TO AMIRABLE HM/ }).click();
  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible();
}

test('two devices share the same server data and persist changes centrally', async ({ page, browser }) => {
  await connectAndSignIn(page);

  // Device A changes the hotel profile
  await page.getByRole('menuitem', { name: 'Utilities' }).click();
  await page.getByRole('menu', { name: 'Utilities' }).getByRole('menuitem', { name: /System Settings/ }).click();
  await page.locator('#utilities-hotel-organization-name-0').fill('Shared Sync Hotel');
  await page.getByRole('button', { name: 'SAVE SETTINGS' }).click();

  // Confirm the authoritative server received the change
  const token = await page.evaluate(() => localStorage.getItem('AmirableHM_serverToken'));
  expect(token).toBeTruthy();
  await expect.poll(async () => {
    const res = await fetch(`${BASE}/api/state`, { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json();
    return json?.data?.settings?.hotel_name;
  }).toBe('Shared Sync Hotel');

  // Device B (separate browser context) signs in and sees the same data
  const contextB = await browser.newContext();
  try {
    const pageB = await contextB.newPage();
    await connectAndSignIn(pageB);
    await expect(pageB.getByText('Shared Sync Hotel', { exact: false }).first()).toBeVisible();
  } finally {
    await contextB.close();
  }
});
