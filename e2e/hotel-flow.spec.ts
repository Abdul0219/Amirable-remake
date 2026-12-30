import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ADMIN_USER = 'e2eadmin';
const ADMIN_PASS = 'Str0ngPass!23';
const HOTEL_NAME = 'Amirable E2E Hotel';

async function freshStart(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

async function completeSetup(page: Page, seedSampleData = true) {
  await freshStart(page);
  await expect(page.getByText('Amirable Hotel & Hospitality Initial Setup')).toBeVisible();

  await page.getByPlaceholder('e.g. A.Adam').fill(ADMIN_USER);
  await page.getByPlaceholder('Full name').fill('E2E Administrator');
  await page.getByPlaceholder('8+ chars, letters & numbers').fill(ADMIN_PASS);
  await page.getByPlaceholder('Confirm password').fill(ADMIN_PASS);
  await page.getByRole('button', { name: /CONTINUE TO HOTEL PROFILE/ }).click();

  await page.getByPlaceholder('Hotel name').fill(HOTEL_NAME);
  await page.getByPlaceholder('Hotel address').fill('Yola, Adamawa State');
  await page.getByRole('button', { name: /CONTINUE TO TAX DEFAULTS/ }).click();

  if (!seedSampleData) {
    await page.getByLabel(/Pre-load Standard Categories/).uncheck();
  }
  await page.getByRole('button', { name: /FINISH & INITIALIZE SYSTEM/ }).click();
  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible();
  await expect(page.getByText(HOTEL_NAME, { exact: false }).first()).toBeVisible();
}

async function openUtility(page: Page, name: RegExp) {
  await page.getByRole('menuitem', { name: 'Utilities' }).click();
  await page.getByRole('menu', { name: 'Utilities' }).getByRole('menuitem', { name }).click();
}

async function openCityLedger(page: Page) {
  await page.getByRole('menuitem', { name: 'General Ledger' }).click();
  await page.getByRole('menu', { name: 'General Ledger' }).getByRole('menuitem', { name: 'City Ledger' }).click();
}

async function checkInAndLeaveUnpaid(page: Page, room: string, first: string, last: string) {
  await page.getByText(room, { exact: true }).click();
  await page.getByPlaceholder('First name').fill(first);
  await page.getByPlaceholder('Last name').fill(last);
  await page.getByRole('button', { name: /COMPLETE CHECK-IN/ }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByText(room, { exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Payments/ }).click();
  await page.locator('main input[type=number]').nth(1).fill('0');
  await page.getByRole('button', { name: /^CHECK OUT$/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Add to guest ledger/ }).click();
  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible();
}

async function signIn(page: Page, username = ADMIN_USER, password = ADMIN_PASS) {
  await page.getByPlaceholder('Enter your username').fill(username);
  await page.getByPlaceholder('Enter your password').fill(password);
  await page.getByRole('button', { name: /SIGN IN TO AMIRABLE HM/ }).click();
}

test('first-run setup stores hashed password and login session is memory-only', async ({ page }) => {
  await completeSetup(page);

  // No plaintext password anywhere in persisted state
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_users') || '[]'));
  expect(stored).toHaveLength(1);
  expect(stored[0].passwordHash).toMatch(/^pbkdf2_sha256\$310000\$/);
  expect(stored[0].password).toBeUndefined();
  expect(JSON.stringify(stored)).not.toContain(ADMIN_PASS);

  // Reload requires sign-in again (no persistent session)
  await page.reload();
  await expect(page.getByRole('button', { name: /SIGN IN TO AMIRABLE HM/ })).toBeVisible();

  // Wrong password is rejected
  await signIn(page, ADMIN_USER, 'WrongPass!99');
  await expect(page.getByText(/Invalid password/i)).toBeVisible({ timeout: 15_000 });

  // Correct hashed password signs in
  await signIn(page);
  await expect(page.getByRole('button', { name: /SIGN IN TO AMIRABLE HM/ })).not.toBeVisible();
  await expect(page.getByText(HOTEL_NAME, { exact: false }).first()).toBeVisible();
});

test('backup exports a versioned full snapshot and restore round-trips through the UI', async ({ page }) => {
  await completeSetup(page);
  await openUtility(page, /Backup & Restore/);
  await expect(page.getByText(/Single-workstation use only/)).toBeVisible();

  // Export versioned JSON backup
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /EXPORT COMPLETE BACKUP \(JSON\)/ }).click(),
  ]);
  const exportPath = await download.path();
  expect(exportPath).toBeTruthy();
  const backup = JSON.parse(fs.readFileSync(exportPath!, 'utf8'));
  expect(backup.format).toBe('amirable-hm-backup');
  expect(backup.schemaVersion).toBe(1);
  expect(Object.keys(backup.data).length).toBe(20);
  expect(backup.data.settings.hotel_name).toBe(HOTEL_NAME);
  expect(backup.data.users[0].passwordHash).toMatch(/^pbkdf2_sha256\$/);

  // Modify the backup and restore it through the UI
  backup.data.settings.hotel_name = 'Restored E2E Hotel';
  const modifiedPath = path.join(path.dirname(exportPath!), 'modified-backup.json');
  fs.writeFileSync(modifiedPath, JSON.stringify(backup));
  await page.locator('input[type="file"]').setInputFiles(modifiedPath);
  await expect(page.getByText('Restore Preview')).toBeVisible();
  await expect(page.getByText(/sections will change/)).toBeVisible();
  await expect(page.getByText('Hotel settings').first()).toBeVisible();
  await page.getByRole('button', { name: 'Create safety backup & restore' }).click();
  await expect(page.getByText(/Backup restored: 19 sections/)).toBeVisible({ timeout: 15_000 });

  // The header banner renders settings.hotel_name live from the store
  await expect(page.getByText('Restored E2E Hotel', { exact: true })).toBeVisible();
});

test('check-in -> charge -> payment -> checkout settles the folio and writes audit entries', async ({ page }) => {
  await completeSetup(page);

  // Check in to Rm 101
  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByPlaceholder('First name').fill('Musa');
  await page.getByPlaceholder('Last name').fill('Bello');
  await page.getByRole('button', { name: /COMPLETE CHECK-IN/ }).click();
  await expect(page.getByText('Musa Bello', { exact: true })).toBeVisible();

  // Post an incidental charge of 5,000 (room is 100,000/night => 105,000 total)
  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByRole('button', { name: /Add Bill/ }).click();
  const chargeDialog = page.getByRole('dialog');
  await expect(chargeDialog.getByText('Add Folio Charge')).toBeVisible();
  await chargeDialog.getByLabel(/Description/).fill('Room Service');
  await chargeDialog.getByPlaceholder('0.00').fill('5000');
  await expect(chargeDialog.getByText('₦105,000.00')).toBeVisible();
  await chargeDialog.getByRole('button', { name: 'Add charge', exact: true }).click();
  // Assert persisted financial state rather than an auto-dismissing toast.
  await expect.poll(async () => page.evaluate(() => {
    const charges = JSON.parse(localStorage.getItem('AmirableHM_folioCharges') || '[]');
    return charges.some((c: any) => c.description === 'Room Service' && c.amount === 5000);
  })).toBe(true);

  // Go to the settlement page and settle the full 105,000
  await page.getByRole('dialog').getByRole('button', { name: /Payments/ }).click();
  await expect(page.getByText('₦105,000.00').first()).toBeVisible();
  await page.locator('main input[type=number]').nth(1).fill('105000');
  await page.getByRole('button', { name: /^CHECK OUT$/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Pay now/ }).click();

  await expect.poll(async () => page.evaluate(() => {
    const folios = JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]');
    return folios[0]?.status;
  })).toBe('CHECKED_OUT');

  const state = await page.evaluate(() => ({
    folios: JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]'),
    charges: JSON.parse(localStorage.getItem('AmirableHM_folioCharges') || '[]'),
    payments: JSON.parse(localStorage.getItem('AmirableHM_paymentsLog') || '[]'),
    audit: JSON.parse(localStorage.getItem('AmirableHM_auditLog') || '[]'),
  }));
  expect(state.folios[0].balance).toBe(0);
  expect(state.charges.some((c: any) => c.description === 'Room Service' && c.amount === 5000)).toBe(true);
  expect(state.payments.some((p: any) => p.amount === 105000)).toBe(true);
  expect(state.audit.some((a: any) => a.entity === 'payments' || a.entity === 'folios')).toBe(true);
});

test('night audit and UI actions are recorded in the audit log', async ({ page }) => {
  await completeSetup(page);

  // Night audit posts room charges only for OCCUPIED rooms with ACTIVE folios,
  // so check a guest in first to give the audit a real financial change to log.
  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByPlaceholder('First name').fill('Musa');
  await page.getByPlaceholder('Last name').fill('Bello');
  await page.getByRole('button', { name: /COMPLETE CHECK-IN/ }).click();
  await expect(page.getByText('Musa Bello', { exact: true })).toBeVisible();

  // Let the audit subscription arm (1.5s debounce after hydration)
  await page.waitForTimeout(1600);

  await page.getByRole('menuitem', { name: 'Process' }).click();
  await page.getByRole('menuitem', { name: /Night Audit/ }).click();
  await page.getByRole('button', { name: /RUN NIGHT AUDIT NOW/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Run audit' }).click();

  // Give the async audit dispatch a moment, then inspect the browser audit log
  await expect.poll(async () => {
    return page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_auditLog') || '[]').length);
  }, { timeout: 15_000 }).toBeGreaterThan(0);

  const entries = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_auditLog') || '[]'));
  expect(entries.length).toBeGreaterThan(0);
  expect(entries[0].actor).toBe(ADMIN_USER);
  expect(entries[0].ts).toBeTruthy();

  // Immutable run recorded, no duplicate ROOM charges posted, balances reconciled
  const afterAudit = await page.evaluate(() => ({
    runs: JSON.parse(localStorage.getItem('AmirableHM_nightAuditRuns') || '[]'),
    charges: JSON.parse(localStorage.getItem('AmirableHM_folioCharges') || '[]'),
    folios: JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]')
  }));
  expect(afterAudit.runs).toHaveLength(1);
  expect(afterAudit.runs[0].status).toBe('POSTED');
  expect(afterAudit.runs[0].actor).toBe(ADMIN_USER);
  expect(afterAudit.charges.some((c: any) => c.charge_type === 'ROOM')).toBe(false);
  expect(afterAudit.folios[0].balance).toBe(100000);

  // Same audit date is blocked before a duplicate run can be posted
  await expect(page.getByRole('button', { name: /RUN NIGHT AUDIT NOW/ })).toBeDisabled();
  await expect(page.getByText(/posted audit already exists/)).toBeVisible();

  // Reversal marks the run REVERSED while keeping its history
  await page.getByRole('button', { name: /Reverse latest audit/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reverse audit' }).click();
  await expect(page.getByText(/reversed/)).toBeVisible();
  const reversedRuns = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_nightAuditRuns') || '[]'));
  expect(reversedRuns).toHaveLength(1);
  expect(reversedRuns[0].status).toBe('REVERSED');
  await expect(page.getByRole('button', { name: /RUN NIGHT AUDIT NOW/ })).toBeEnabled();
});

test('legacy plaintext user A.Adam / 235711 can still sign in and is upgraded to a hash', async ({ page }) => {
  await freshStart(page);
  // Simulate state carried over from the old pre-hardening build: a plaintext
  // password and setup already completed, before async migration has run.
  await page.evaluate(() => {
    localStorage.setItem('AmirableHM_firstRunCompleted', 'true');
    localStorage.setItem('AmirableHM_users', JSON.stringify([{
      id: 1,
      username: 'A.Adam',
      password: '235711',
      fullname: 'System Administrator',
      role: 'Admin',
      status: 'Active',
      failedAttempts: 0,
      mustChangePassword: false,
      createdAt: new Date().toISOString()
    }]));
  });
  await page.reload();

  // Case-insensitive username + legacy 6-digit password must be accepted
  await signIn(page, 'A.adam', '235711');

  // Legacy login forces a password change to a policy-compliant one
  await expect(page.getByText('Security Notice: Set Your Password')).toBeVisible({ timeout: 15_000 });
  await page.getByPlaceholder('At least 8 chars with letters and numbers').fill(ADMIN_PASS);
  await page.getByPlaceholder('Confirm password').fill(ADMIN_PASS);
  await page.getByRole('button', { name: /UPDATE PASSWORD & ENTER SYSTEM/ }).click();

  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible({ timeout: 15_000 });

  // Persisted user now holds a salted PBKDF2 hash, no plaintext password
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_users') || '[]'));
  expect(stored[0].passwordHash).toMatch(/^pbkdf2_sha256\$310000\$/);
  expect(stored[0].password).toBeUndefined();
  expect(stored[0].mustChangePassword).toBe(false);
});

test('local diagnostics and admin recovery restore sign-in without losing data', async ({ page }) => {
  await freshStart(page);
  // Simulate an upgraded DB where the stored hash no longer matches 235711,
  // and lockout state was carried over from earlier failed attempts.
  await page.evaluate(() => {
    localStorage.setItem('AmirableHM_firstRunCompleted', 'true');
    localStorage.setItem('AmirableHM_users', JSON.stringify([{
      id: 1,
      username: 'A.Adam',
      passwordHash: 'pbkdf2_sha256$310000$00112233445566778899aabbccddeeff$' + '00'.repeat(32),
      fullname: 'System Administrator',
      role: 'Admin',
      status: 'Active',
      failedAttempts: 5,
      lockedUntil: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      mustChangePassword: false,
      createdAt: new Date().toISOString()
    }]));
    localStorage.setItem('AmirableHM_rooms', JSON.stringify([
      { id: 7, room_number: '707', category_id: 1, status: 'VACANT_CLEAN', rate: 45000 }
    ]));
  });
  await page.reload();

  await page.getByRole('button', { name: /Trouble signing in\?/ }).click();
  await expect(page.getByText('Sign-in diagnostics')).toBeVisible();
  await expect(page.getByText('A.Adam', { exact: true })).toBeVisible();
  await expect(page.getByText(/LOCKED/)).toBeVisible();
  await expect(page.getByText('Accounts found:')).toBeVisible();

  await page.getByLabel('Administrator account *').selectOption('1');
  await page.getByPlaceholder('At least 8 chars with letters and numbers').fill(ADMIN_PASS);
  await page.getByPlaceholder('Confirm password').fill(ADMIN_PASS);
  await page.getByRole('button', { name: /RESET PASSWORD & SIGN IN/ }).click();

  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible({ timeout: 15_000 });

  // Hotel data preserved, lockout cleared, hash upgraded
  const users = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_users') || '[]'));
  const rooms = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_rooms') || '[]'));
  expect(rooms.some((r: any) => r.room_number === '707')).toBe(true);
  expect(users[0].passwordHash).toMatch(/^pbkdf2_sha256\$310000\$/);
  expect(users[0].failedAttempts).toBe(0);
  expect(users[0].lockedUntil).toBeUndefined();
});

test('advertised keyboard shortcuts navigate and toast stays below header controls', async ({ page }) => {
  await completeSetup(page);

  // Toast from setup should be anchored bottom-right, not over the top-bar controls
  const toast = page.getByRole('status').filter({ hasText: /setup complete/i }).first();
  await expect(toast).toBeVisible();
  await expect(toast).toHaveClass(/bottom-4/);
  await expect(toast).not.toHaveClass(/top-4/);

  // Ctrl+O -> Check Out, Ctrl+I -> Whitney Board
  await page.keyboard.press('Control+o');
  await expect(page.getByRole('heading', { name: /Check Out/i }).first()).toBeVisible();
  await page.keyboard.press('Control+i');
  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible();
});

test('inline charge and guest edit forms validate and persist without prompt chains', async ({ page }) => {
  await completeSetup(page);
  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByPlaceholder('First name').fill('Musa');
  await page.getByPlaceholder('Last name').fill('Bello');
  await page.getByRole('button', { name: /COMPLETE CHECK-IN/ }).click();
  await expect(page.getByText('Musa Bello', { exact: true })).toBeVisible();

  // Re-open the occupied room's guest profile and edit via inline form
  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByRole('button', { name: /Edit Profile/ }).click();
  const editDialog = page.getByRole('dialog');
  await expect(editDialog.getByText('Edit Guest Profile')).toBeVisible();
  await editDialog.getByLabel('First name *').fill('MusaUpdated');
  await editDialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/MusaUpdated Bello/).first()).toBeVisible();

  // Charge form rejects empty description and non-positive amounts
  await page.getByRole('button', { name: /Add Bill/ }).click();
  const chargeDialog = page.getByRole('dialog');
  await chargeDialog.getByRole('button', { name: 'Add charge', exact: true }).click();
  await expect(chargeDialog.getByRole('alert')).toContainText('Enter a charge description');
  await chargeDialog.getByLabel(/Description/).fill('Laundry');
  await chargeDialog.getByPlaceholder('0.00').fill('0');
  await chargeDialog.getByRole('button', { name: 'Add charge', exact: true }).click();
  await expect(chargeDialog.getByRole('alert')).toContainText('greater than zero');
  await chargeDialog.getByPlaceholder('0.00').fill('2500');
  await chargeDialog.getByRole('button', { name: 'Add charge', exact: true }).click();
  // Assert persisted financial state rather than an auto-dismissing toast.
  await expect.poll(async () => page.evaluate(() => {
    const charges = JSON.parse(localStorage.getItem('AmirableHM_folioCharges') || '[]');
    return charges.some((c: any) => c.description === 'Laundry' && c.amount === 2500);
  })).toBe(true);

  const charges = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_folioCharges') || '[]'));
  expect(charges.some((c: any) => c.description === 'Laundry' && c.amount === 2500 && c.charge_type === 'OTHER')).toBe(true);
});

test('theme tokens recolor chrome and list headers are sortable', async ({ page }) => {
  await completeSetup(page);

  const accentBefore = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  );
  expect(accentBefore.toLowerCase()).toBe('#2563eb');

  await page.getByRole('button', { name: 'Choose theme' }).click();
  await page.getByRole('menuitemradio', { name: 'Emerald' }).click();
  const accentAfter = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  );
  expect(accentAfter.toLowerCase()).toBe('#0f766e');
  await expect(page.locator('header')).toHaveAttribute('class', /header-bg/);

  // Room Data table exposes sortable headers with aria-sort state
  await page.getByRole('button', { name: 'Rooms', exact: true }).click();
  const rateHeader = page.locator('th', { hasText: 'Daily Rate' });
  await expect(rateHeader).toHaveAttribute('aria-sort', 'none');
  await rateHeader.getByRole('button').click();
  await expect(rateHeader).toHaveAttribute('aria-sort', 'ascending');
  await rateHeader.getByRole('button').click();
  await expect(rateHeader).toHaveAttribute('aria-sort', 'descending');
});

test('partial settlement and charges use unique IDs and keep folio balance consistent', async ({ page }) => {
  await completeSetup(page);
  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByPlaceholder('First name').fill('Musa');
  await page.getByPlaceholder('Last name').fill('Bello');
  await page.getByRole('button', { name: /COMPLETE CHECK-IN/ }).click();

  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByRole('button', { name: /Add Bill/ }).click();
  const chargeDialog = page.getByRole('dialog');
  await chargeDialog.getByLabel(/Description/).fill('Laundry');
  await chargeDialog.getByPlaceholder('0.00').fill('5000');
  await chargeDialog.getByRole('button', { name: 'Add charge', exact: true }).click();

  await page.getByRole('dialog').getByRole('button', { name: /Payments/ }).click();
  await page.locator('main input[type=number]').nth(1).fill('50000');
  await page.getByRole('button', { name: /SETTLE BILL \(WITHOUT CHECKOUT\)/ }).click();
  await expect(page.getByText(/Bill settlement of ₦50,000\.00 recorded/)).toBeVisible();

  const state = await page.evaluate(() => ({
    guests: JSON.parse(localStorage.getItem('AmirableHM_guests') || '[]'),
    folios: JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]'),
    charges: JSON.parse(localStorage.getItem('AmirableHM_folioCharges') || '[]'),
    payments: JSON.parse(localStorage.getItem('AmirableHM_paymentsLog') || '[]')
  }));
  // 100,000 room + 5,000 laundry - 50,000 payment = 55,000 (no double subtraction)
  expect(state.folios[0].balance).toBe(55000);
  expect(state.folios[0].status).toBe('ACTIVE');
  expect(state.payments).toHaveLength(1);

  const ids = [state.guests[0].id, state.folios[0].id, state.charges[0].id, state.payments[0].id];
  expect(new Set(ids).size).toBe(ids.length);
});

test('company City Ledger allocates receipts FIFO and holds surplus as credit', async ({ page }) => {
  test.setTimeout(120_000);
  await completeSetup(page);

  await checkInAndLeaveUnpaid(page, 'Rm 103', 'Musa', 'Bello');
  await checkInAndLeaveUnpaid(page, 'Rm 105', 'Ada', 'Okafor');

  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]'));
  expect(before).toHaveLength(2);
  expect(before.every((f: any) => f.status === 'CHECKED_OUT' && f.balance > 0)).toBe(true);
  const sorted = [...before].sort((a: any, b: any) =>
    (a.arrival_date || '').localeCompare(b.arrival_date || '') || Number(a.folio_number) - Number(b.folio_number));
  const total = sorted.reduce((s: number, f: any) => s + f.balance, 0);

  // Create Acme Ltd with a deposit that is held as on-account credit
  await page.getByRole('button', { name: 'Corporate', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Corporate & Company Payments/ })).toBeVisible();
  await page.getByPlaceholder('Company name').fill('Acme Ltd');
  await page.getByPlaceholder('Amount paid').fill('1000');
  await page.getByRole('button', { name: /RECORD CORPORATE PAYMENT/ }).click();
  await expect(page.getByRole('cell', { name: 'Acme Ltd', exact: true })).toBeVisible();

  // Assign both unpaid checked-out folios to Acme Ltd
  await openCityLedger(page);
  await expect(page.getByRole('heading', { name: 'City Ledger' })).toBeVisible();
  const assigns = page.locator('select[aria-label^="Assign company for Folio"]');
  await expect(assigns).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await assigns.first().selectOption({ label: 'Acme Ltd' });
  }
  await expect(page.getByRole('row', { name: /Acme Ltd/ }).first()).toContainText('₦1,000.00');

  // Record a bulk corporate receipt larger than total outstanding
  await page.getByRole('button', { name: 'Corporate', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Corporate & Company Payments/ })).toBeVisible();
  await page.locator('#companypayments-select-existing-company-3').selectOption({ label: 'Acme Ltd' });
  await page.getByPlaceholder('Amount paid').fill(String(total + 5000));
  await expect(page.getByText(/Auto-allocation preview/)).toBeVisible();
  await page.getByRole('button', { name: /RECORD CORPORATE PAYMENT/ }).click();

  await expect.poll(async () => page.evaluate(() => {
    const folios = JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]');
    return folios.length === 2 && folios.every((f: any) => f.balance === 0);
  })).toBe(true);

  const after = await page.evaluate(() => ({
    payments: JSON.parse(localStorage.getItem('AmirableHM_paymentsLog') || '[]')
  }));
  const allocated = after.payments.filter((p: any) => p.company_id && p.folio_id != null);
  const credits = after.payments.filter((p: any) => p.company_id && p.folio_id == null);
  // FIFO: oldest folio settled in full before the next; surplus held on account
  expect(allocated.reduce((s: number, p: any) => s + p.amount, 0)).toBe(total);
  expect(allocated.some((p: any) => p.folio_id === sorted[0].id && p.amount === sorted[0].balance)).toBe(true);
  expect(credits.reduce((s: number, p: any) => s + p.amount, 0)).toBe(6000);

  await openCityLedger(page);
  await expect(page.getByText('No outstanding city ledger entries.')).toBeVisible();
});

test('guest City Ledger groups multiple rooms and allocates one payment across all of them', async ({ page }) => {
  test.setTimeout(150_000);
  await completeSetup(page);

  // Same guest name in two different rooms (including a duplicate guest record)
  await checkInAndLeaveUnpaid(page, 'Rm 103', 'Musa', 'Bello');
  await checkInAndLeaveUnpaid(page, 'Rm 105', 'MUSA', 'BELLO');

  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]'));
  expect(before).toHaveLength(2);
  const sorted = [...before].sort((a: any, b: any) =>
    (a.arrival_date || '').localeCompare(b.arrival_date || '') || Number(a.folio_number) - Number(b.folio_number));
  const total = Math.round(sorted.reduce((s: number, f: any) => s + f.balance, 0) * 100) / 100;
  const firstPayment = Math.round(total * 0.75 * 100) / 100;
  const remaining = Math.round((total - firstPayment) * 100) / 100;

  await openCityLedger(page);
  await expect(page.getByRole('heading', { name: 'Guest Accounts' })).toBeVisible();
  const guestRow = page.getByRole('row', { name: /musa bello/i }).first();
  await expect(guestRow).toContainText('103');
  await expect(guestRow).toContainText('105');
  await expect(guestRow).toContainText('2');
  await expect(guestRow).toContainText(`₦${total.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`);

  // One payment smaller than the combined debt flows oldest-first across both rooms
  await page.locator('#guestreceipt-select-guest').selectOption('musa bello');
  await page.locator('#guestreceipt-amount').fill(String(firstPayment));
  await expect(page.getByText(/Auto-allocation preview/)).toBeVisible();
  await page.getByRole('button', { name: /RECORD GUEST PAYMENT/ }).click();

  await expect.poll(async () => page.evaluate(({ firstId, secondId, expected }) => {
    const folios = JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]');
    return folios.length === 2
      && folios.every((f: any) => f.balance >= 0)
      && folios.find((f: any) => f.id === firstId)?.balance === 0
      && folios.find((f: any) => f.id === secondId)?.balance === expected;
  }, { firstId: sorted[0].id, secondId: sorted[1].id, expected: remaining })).toBe(true);

  const allocated = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('AmirableHM_paymentsLog') || '[]')
      .filter((p: any) => p.guest_key === 'musa bello' && p.folio_id != null));
  expect(allocated).toHaveLength(2);
  expect(allocated.reduce((s: number, p: any) => s + p.amount, 0)).toBe(firstPayment);
  expect(allocated.some((p: any) => p.folio_id === sorted[0].id && p.amount === sorted[0].balance)).toBe(true);

  // Pay the remaining balance plus a surplus, which is held as guest on-account credit
  await page.locator('#guestreceipt-amount').fill(String(remaining + 20000));
  await page.getByRole('button', { name: /RECORD GUEST PAYMENT/ }).click();

  await expect.poll(async () => page.evaluate(() => {
    const folios = JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]');
    return folios.every((f: any) => f.balance === 0);
  })).toBe(true);
  await expect(page.getByRole('row', { name: /musa bello/i }).first()).toContainText('₦20,000.00');
  await expect(page.getByText('No outstanding city ledger entries.')).toBeVisible();
});

test('bulk clears City Ledger debts by payment or Admin write-off', async ({ page }) => {
  test.setTimeout(150_000);
  await completeSetup(page);

  await checkInAndLeaveUnpaid(page, 'Rm 103', 'Musa', 'Bello');
  await checkInAndLeaveUnpaid(page, 'Rm 105', 'Ada', 'Okafor');

  await openCityLedger(page);
  await page.getByLabel('Select all visible folios').check();
  await page.getByRole('button', { name: /Bulk Clear \(2\)/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Bulk Clear City Ledger Debts')).toBeVisible();
  await dialog.getByLabel('Reference (optional)').fill('BULK-001');
  await dialog.getByRole('button', { name: /CLEAR 2 FOLIOS/ }).click();

  await expect.poll(async () => page.evaluate(() => {
    const folios = JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]');
    return folios.length === 2 && folios.every((f: any) => f.balance === 0);
  })).toBe(true);
  const paid = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_paymentsLog') || '[]'));
  expect(paid.filter((p: any) => p.details?.includes('BULK-001')).length).toBe(2);
  expect(paid.every((p: any) => p.payment_type === 'ADD PAYMENT')).toBe(true);
  await expect(page.getByText('No outstanding city ledger entries.')).toBeVisible();

  // Create one more unpaid folio, then clear it via Admin bad-debt write-off
  await page.getByRole('button', { name: 'Whitney', exact: true }).click();
  await checkInAndLeaveUnpaid(page, 'Rm 101', 'Chidi', 'Nwosu');

  await openCityLedger(page);
  await page.getByLabel('Select all visible folios').check();
  await page.getByRole('button', { name: /Bulk Clear \(1\)/ }).click();
  await page.getByRole('radio', { name: /Write off as bad debt/ }).check();
  await page.getByLabel('Reason / Approval Note').fill('Approved by management');
  await page.getByRole('button', { name: /WRITE OFF 1 FOLIO/ }).click();

  await expect.poll(async () => page.evaluate(() => {
    const folios = JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]');
    return folios.length === 3 && folios.every((f: any) => f.balance === 0);
  })).toBe(true);
  const afterWriteOff = await page.evaluate(() => JSON.parse(localStorage.getItem('AmirableHM_paymentsLog') || '[]'));
  const writeOffs = afterWriteOff.filter((p: any) => p.payment_type === 'WRITE_OFF');
  expect(writeOffs).toHaveLength(1);
  expect(writeOffs[0].amount).toBe(100000);
  expect(writeOffs[0].details).toContain('Approved by management');

  // Write-offs must not inflate Shift Collections (only the 60,000 payment counts)
  await page.getByRole('button', { name: 'Shift', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Shift Collections Report/i })).toBeVisible();
  await expect(page.getByText('₦60,000.00').first()).toBeVisible();
});

test('guest profile CHECK OUT supports partial payment with remainder in guest ledger', async ({ page }) => {
  await completeSetup(page);

  await page.getByText('Rm 101', { exact: true }).click();
  await page.getByPlaceholder('First name').fill('Aisha');
  await page.getByPlaceholder('Last name').fill('Danladi');
  await page.getByRole('button', { name: /COMPLETE CHECK-IN/ }).click();

  // Guest page has exactly one CHECK OUT button.
  await page.getByText('Rm 101', { exact: true }).click();
  const guestDialog = page.getByRole('dialog');
  await expect(guestDialog.getByRole('button', { name: /^CHECK OUT$/ })).toHaveCount(1);
  await guestDialog.getByRole('button', { name: /^CHECK OUT$/ }).click();

  const choiceDialog = page.getByRole('dialog');
  await expect(choiceDialog.getByRole('button', { name: /^Pay now/ })).toBeVisible();
  await expect(choiceDialog.getByRole('button', { name: /Add to guest ledger/ })).toBeVisible();
  await choiceDialog.getByRole('button', { name: /^Pay now/ }).click();

  // Guest page has no amount field, so prompt for the collection amount.
  const promptDialog = page.getByRole('dialog');
  await promptDialog.getByRole('spinbutton').fill('40000');
  await promptDialog.getByRole('button', { name: /Collect & Check Out/ }).click();

  await expect.poll(async () => page.evaluate(() => {
    const folios = JSON.parse(localStorage.getItem('AmirableHM_folios') || '[]');
    return { status: folios[0]?.status, balance: folios[0]?.balance };
  })).toEqual({ status: 'CHECKED_OUT', balance: 60000 });
  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible();
});
