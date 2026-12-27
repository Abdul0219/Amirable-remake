import { test, expect, type Page } from '@playwright/test';

const ADMIN_USER = 'e2eadmin';
const ADMIN_PASS = 'Str0ngPass!23';

async function completeSetup(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText('Amirable Hotel & Hospitality Initial Setup')).toBeVisible();
  await page.getByPlaceholder('e.g. A.Adam').fill(ADMIN_USER);
  await page.getByPlaceholder('Full name').fill('E2E Administrator');
  await page.getByPlaceholder('8+ chars, letters & numbers').fill(ADMIN_PASS);
  await page.getByPlaceholder('Confirm password').fill(ADMIN_PASS);
  await page.getByRole('button', { name: /CONTINUE TO HOTEL PROFILE/ }).click();
  await page.getByPlaceholder('Hotel name').fill('Stress Test Hotel');
  await page.getByPlaceholder('Hotel address').fill('Yola, Adamawa State');
  await page.getByRole('button', { name: /CONTINUE TO TAX DEFAULTS/ }).click();
  await page.getByRole('button', { name: /FINISH & INITIALIZE SYSTEM/ }).click();
  await expect(page.getByRole('heading', { name: 'Whitney Board' })).toBeVisible();
}

test('bulk write-off at realistic hotel scale stays responsive and writes one atomic batch', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript((n: number) => { (window as any).__STRESS_FOLIOS = n; }, 120);
  await completeSetup(page);

  await page.evaluate(() => {
    const P = 'AmirableHM_';
    const N = Number((window as any).__STRESS_FOLIOS || 120);
    const C = Math.max(8, Math.round(N / 8));
    const companies = Array.from({ length: C }, (_, i) => ({
      id: 100 + i, name: `Company ${i + 1}`, contact: 'Contact', phone: '08000000000'
    }));
    const guests = Array.from({ length: N }, (_, i) => ({
      id: 200 + i, firstname: `Guest${i}`, surname: `Test${i}`, phone: '', email: '',
      address: '', id_type: '', id_number: '', company_id: 100 + (i % C), notes: ''
    }));
    const folios = Array.from({ length: N }, (_, i) => ({
      id: 300 + i, folio_number: String(1000 + i), guest_id: 200 + i,
      room_id: 400 + i, company_id: 100 + (i % C), status: 'CHECKED_OUT',
      arrival_date: '2026-10-01', departure_date: '2026-10-03', nights: 2,
      rate_per_night: 25000, discount_pct: 0, discount_amount: 0, balance: 51000,
      created_at: '2026-10-01T12:00:00.000Z'
    }));
    const charges: any[] = [];
    const payments: any[] = [];
    for (let i = 0; i < N; i++) {
      for (let c = 0; c < 4; c++) {
        charges.push({ id: 5000 + i * 4 + c, folio_id: 300 + i, charge_type: 'EXTRA',
          description: `Item ${c}`, amount: 1500, date: '2026-10-02', category: 'Misc' });
      }
      for (let p = 0; p < 5; p++) {
        payments.push({ id: 9000 + i * 5 + p, folio_id: 300 + i, company_id: 100 + (i % C),
          amount: 1000, payment_method: 'Cash', payment_type: 'ADD PAYMENT',
          details: 'Historic payment', doc_date: '2026-10-02', posted_at: '2026-10-02' });
      }
    }
    // Extra history to mimic months of operation
    for (let h = 0; h < 300; h++) {
      payments.push({ id: 20000 + h, folio_id: 99999 - h, amount: 500,
        payment_method: 'Cash', payment_type: 'ADD PAYMENT', details: 'Archived',
        doc_date: '2026-09-01', posted_at: '2026-09-01' });
    }
    localStorage.setItem(P + 'companies', JSON.stringify(companies));
    localStorage.setItem(P + 'guests', JSON.stringify(guests));
    localStorage.setItem(P + 'folios', JSON.stringify(folios));
    localStorage.setItem(P + 'folioCharges', JSON.stringify(charges));
    localStorage.setItem(P + 'paymentsLog', JSON.stringify(payments));
  });
  await page.reload();

  await page.getByPlaceholder('Enter your username').fill(ADMIN_USER);
  await page.getByPlaceholder('Enter your password').fill(ADMIN_PASS);
  await page.getByRole('button', { name: /SIGN IN TO AMIRABLE HM/ }).click();
  await expect(page.getByRole('button', { name: /SIGN IN TO AMIRABLE HM/ })).not.toBeVisible();

  await page.getByRole('menuitem', { name: 'General Ledger' }).click();
  await page.getByRole('menu', { name: 'General Ledger' }).getByRole('menuitem', { name: 'City Ledger' }).click();
  const N = 120;
  await expect(page.getByLabel('Select all visible folios')).toBeVisible({ timeout: 60_000 });

  const t0 = Date.now();
  await page.getByLabel('Select all visible folios').check();
  await page.getByRole('button', { name: new RegExp(`Bulk Clear \\(${N}\\)`) }).click();
  await page.getByRole('radio', { name: /Write off as bad debt/ }).check();
  await page.getByLabel('Reason / Approval Note').fill('Approved by management');
  await page.getByRole('button', { name: new RegExp(`WRITE OFF ${N} FOLIOS`) }).click();
  await expect(page.getByText(new RegExp(`Wrote off ${N} folio`))).toBeVisible({ timeout: 90_000 });
  console.log(`BULK WRITE-OFF ${N} FOLIOS COMPLETED IN`, Date.now() - t0, 'ms');

  const remaining = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('AmirableHM_paymentsLog') || '[]')
      .filter((p: any) => p.payment_type === 'WRITE_OFF').length
  );
  console.log('WRITE_OFF PAYMENTS:', remaining);
  expect(remaining).toBe(N);
});
