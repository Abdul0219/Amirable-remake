import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Company, Folio, FolioCharge, Guest, Payment, Room } from '../src/types.ts';
import {
  folioOutstanding,
  getCityLedgerFolios,
  getCompanyCredit,
  getCompanySummaries,
  getGuestCredit,
  getGuestSummaries,
  normalizeGuestKey,
  planBulkClear,
  planGuestReceiptAllocation,
  planReceiptAllocation
} from '../src/lib/cityLedger.ts';

const AS_OF = '2026-03-10';

function makeFolio(overrides: Partial<Folio> = {}): Folio {
  return {
    id: 1,
    folio_number: '5001',
    guest_id: 1,
    room_id: 1,
    arrival_date: '2026-03-01',
    departure_date: '2026-03-03',
    nights: 2,
    rate_per_night: 10000,
    balance: 999999,
    status: 'CHECKED_OUT',
    ...overrides
  };
}

const companies: Company[] = [
  { id: 10, name: 'Acme Ltd', contact: 'Ada', phone: '0801' },
  { id: 11, name: 'Globe Inc', contact: 'Ben', phone: '0802' }
];

const folios: Folio[] = [
  makeFolio({ id: 1, folio_number: '5002', arrival_date: '2026-03-02', departure_date: '2026-03-04', company_id: 10, bill_to: 'Acme Ltd' }),
  makeFolio({ id: 2, folio_number: '5001', arrival_date: '2026-03-01', departure_date: '2026-03-03', company_id: 10, bill_to: 'Acme Ltd' }),
  makeFolio({ id: 3, folio_number: '5003', arrival_date: '2026-03-01', departure_date: '2026-03-03', company_id: 11, bill_to: 'Globe Inc' }),
  makeFolio({ id: 4, folio_number: '5004', arrival_date: '2026-03-01', departure_date: '2026-03-03' }),
  makeFolio({ id: 5, folio_number: '5005', arrival_date: '2026-03-01', departure_date: '2026-03-03', company_id: 10, status: 'ACTIVE' })
];

const charges: FolioCharge[] = [
  { id: 1, folio_id: 1, description: 'Bar', amount: 2000, charge_type: 'FOOD' },
  { id: 2, folio_id: 2, description: 'Laundry', amount: 1000, charge_type: 'LAUNDRY' },
  { id: 3, folio_id: 3, description: 'Bar', amount: 5000, charge_type: 'FOOD' }
];

const payments: Payment[] = [
  { id: 1, folio_id: 2, amount: 5000, payment_method: 'Cash', payment_type: 'ADD PAYMENT', doc_date: AS_OF }
];

test('folioOutstanding derives from rebill rather than the stored balance', () => {
  assert.equal(folioOutstanding(folios[0], charges, payments, AS_OF), 22000);
  assert.equal(folioOutstanding(folios[1], charges, payments, AS_OF), 16000);
});

test('getCityLedgerFolios returns unpaid checked-out folios oldest first', () => {
  const entries = getCityLedgerFolios({ folios, charges, payments, throughDate: AS_OF });
  assert.deepEqual(entries.map(e => e.folio.id), [2, 3, 4, 1]);
  assert.deepEqual(entries.map(e => e.outstanding), [16000, 25000, 20000, 22000]);
});

test('getCityLedgerFolios scopes by company including unassigned only', () => {
  const acme = getCityLedgerFolios({ folios, charges, payments, throughDate: AS_OF, companyId: 10 });
  assert.deepEqual(acme.map(e => e.folio.id), [2, 1]);
  const unassigned = getCityLedgerFolios({ folios, charges, payments, throughDate: AS_OF, companyId: null });
  assert.deepEqual(unassigned.map(e => e.folio.id), [4]);
});

test('getCompanyCredit counts only unallocated receipts for that company', () => {
  const withCredits: Payment[] = [
    ...payments,
    { id: 2, folio_id: null, company_id: 10, amount: 3000, payment_method: 'Transfer', payment_type: 'ADD PAYMENT', doc_date: AS_OF },
    { id: 3, folio_id: null, company_id: 11, amount: 1000, payment_method: 'Transfer', payment_type: 'ADD PAYMENT', doc_date: AS_OF },
    { id: 4, folio_id: 1, company_id: 10, amount: 4000, payment_method: 'Transfer', payment_type: 'ADD PAYMENT', doc_date: AS_OF }
  ];
  assert.equal(getCompanyCredit(10, withCredits), 3000);
  assert.equal(getCompanyCredit(11, withCredits), 1000);
  assert.equal(getCompanyCredit(null, withCredits), 0);
});

test('getCompanySummaries reports outstanding, credit and net balance per company', () => {
  const creditPayments: Payment[] = [
    ...payments,
    { id: 2, folio_id: null, company_id: 10, amount: 5000, payment_method: 'Transfer', payment_type: 'ADD PAYMENT', doc_date: AS_OF }
  ];
  const summaries = getCompanySummaries({ companies, folios, charges, payments: creditPayments, throughDate: AS_OF });
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].company.name, 'Acme Ltd');
  assert.equal(summaries[0].outstanding, 38000);
  assert.equal(summaries[0].credit, 5000);
  assert.equal(summaries[0].netBalance, 33000);
  assert.equal(summaries[0].folios.length, 2);
  assert.equal(summaries[1].company.name, 'Globe Inc');
  assert.equal(summaries[1].outstanding, 25000);
  assert.equal(summaries[1].netBalance, 25000);
});

test('planReceiptAllocation applies FIFO and holds excess as on-account credit', () => {
  const plan = planReceiptAllocation({ companyId: 10, amount: 20000, folios, charges, payments, throughDate: AS_OF });
  assert.deepEqual(plan.allocations, [
    { folioId: 2, folioNumber: '5001', amount: 16000 },
    { folioId: 1, folioNumber: '5002', amount: 4000 }
  ]);
  assert.equal(plan.applied, 20000);
  assert.equal(plan.unallocated, 0);
});

test('planReceiptAllocation credits surplus and ignores non-company folios', () => {
  const plan = planReceiptAllocation({ companyId: 10, amount: 50000, folios, charges, payments, throughDate: AS_OF });
  assert.equal(plan.applied, 38000);
  assert.equal(plan.unallocated, 12000);
  assert.deepEqual(plan.allocations.map(a => a.folioId), [2, 1]);
});

test('posting planned payments makes rebill balances consistent with the plan', () => {
  const plan = planReceiptAllocation({ companyId: 10, amount: 20000, folios, charges, payments, throughDate: AS_OF });
  const posted: Payment[] = plan.allocations.map((a, i) => ({
    id: 100 + i,
    folio_id: a.folioId,
    company_id: 10,
    amount: a.amount,
    payment_method: 'Transfer',
    payment_type: 'ADD PAYMENT',
    doc_date: AS_OF
  }));
  const allPayments = [...payments, ...posted];
  assert.equal(folioOutstanding(folios[1], charges, allPayments, AS_OF), 0);
  assert.equal(folioOutstanding(folios[0], charges, allPayments, AS_OF), 18000);
  assert.equal(getCityLedgerFolios({ folios, charges, payments: allPayments, throughDate: AS_OF, companyId: 10 }).length, 1);
});

test('planReceiptAllocation rejects non-positive amounts and missing company', () => {
  assert.deepEqual(planReceiptAllocation({ companyId: 0, amount: 1000, folios, charges, payments, throughDate: AS_OF }),
    { allocations: [], applied: 0, unallocated: 1000 });
  assert.deepEqual(planReceiptAllocation({ companyId: 10, amount: 0, folios, charges, payments, throughDate: AS_OF }),
    { allocations: [], applied: 0, unallocated: 0 });
});

test('planBulkClear computes rebill-consistent amounts and ignores non-ledger folios', () => {
  const plan = planBulkClear({
    folioIds: [1, 2, 2, 3, 4, 5, 999],
    folios,
    charges,
    payments,
    throughDate: AS_OF
  });
  assert.deepEqual(plan, [
    { folioId: 2, folioNumber: '5001', companyId: 10, amount: 16000 },
    { folioId: 3, folioNumber: '5003', companyId: 11, amount: 25000 },
    { folioId: 4, folioNumber: '5004', companyId: null, amount: 20000 },
    { folioId: 1, folioNumber: '5002', companyId: 10, amount: 22000 }
  ]);
});

test('planBulkClear excludes already-settled folios', () => {
  const settledPayment: Payment = {
    id: 9,
    folio_id: 1,
    company_id: 10,
    amount: 22000,
    payment_method: 'Transfer',
    payment_type: 'ADD PAYMENT',
    doc_date: AS_OF
  };
  const plan = planBulkClear({
    folioIds: [1, 2],
    folios,
    charges,
    payments: [...payments, settledPayment],
    throughDate: AS_OF
  });
  assert.deepEqual(plan, [{ folioId: 2, folioNumber: '5001', companyId: 10, amount: 16000 }]);
});

// ---- Guest-level City Ledger accounts (one guest, multiple rooms) ----

const guests: Guest[] = [
  { id: 1, guest_id: '1001', designation: 'Mr', firstname: 'Musa', surname: 'Bello', sex: 'M', nationality: 'NG' },
  { id: 2, guest_id: '1002', designation: 'Mr', firstname: 'musa', surname: 'BELLO', sex: 'M', nationality: 'NG' },
  { id: 3, guest_id: '1003', designation: 'Mrs', firstname: 'Ada', surname: 'Okafor', sex: 'F', nationality: 'NG' }
];

const rooms: Room[] = [
  { id: 1, room_number: '101', category_id: 1, status: 'VACANT_CLEAN', rate: 10000 },
  { id: 2, room_number: '102', category_id: 1, status: 'VACANT_CLEAN', rate: 10000 },
  { id: 3, room_number: '103', category_id: 1, status: 'VACANT_CLEAN', rate: 10000 }
];

const guestFolios: Folio[] = [
  makeFolio({ id: 101, folio_number: '6001', guest_id: 1, room_id: 1, arrival_date: '2026-03-01', departure_date: '2026-03-03' }),
  makeFolio({ id: 102, folio_number: '6002', guest_id: 2, room_id: 2, arrival_date: '2026-03-02', departure_date: '2026-03-04' }),
  makeFolio({ id: 103, folio_number: '6003', guest_id: 3, room_id: 3, arrival_date: '2026-03-01', departure_date: '2026-03-03' })
];

const guestLedger = { folios: guestFolios, charges: [] as FolioCharge[], payments: [] as Payment[], guests, rooms, throughDate: AS_OF };
const MUSA_KEY = 'musa bello';

test('normalizeGuestKey merges casing and spacing variations', () => {
  assert.equal(normalizeGuestKey(' Musa ', 'BELLO'), MUSA_KEY);
  assert.equal(normalizeGuestKey('musa', 'bello'), MUSA_KEY);
  assert.equal(normalizeGuestKey('', ''), '');
});

test('getGuestSummaries groups duplicate guest records and all their rooms into one account', () => {
  const summaries = getGuestSummaries(guestLedger);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].guestKey, 'ada okafor');
  assert.equal(summaries[1].guestKey, MUSA_KEY);
  assert.equal(summaries[1].name, 'Musa Bello');
  assert.deepEqual(summaries[1].guestIds, [1, 2]);
  assert.deepEqual(summaries[1].rooms, ['101', '102']);
  assert.deepEqual(summaries[1].folios.map(e => e.folio.id), [101, 102]);
  assert.equal(summaries[1].outstanding, 40000);
  assert.equal(summaries[1].credit, 0);
  assert.equal(summaries[1].netBalance, 40000);
});

test('getGuestCredit counts only unallocated guest receipts and excludes write-offs', () => {
  const withCredits: Payment[] = [
    { id: 1, folio_id: null, guest_key: MUSA_KEY, amount: 3000, payment_method: 'Cash', payment_type: 'ADD PAYMENT', doc_date: AS_OF },
    { id: 2, folio_id: 101, guest_key: MUSA_KEY, amount: 1000, payment_method: 'Cash', payment_type: 'ADD PAYMENT', doc_date: AS_OF },
    { id: 3, folio_id: null, guest_key: MUSA_KEY, amount: 5000, payment_method: 'Write Off', payment_type: 'WRITE_OFF', doc_date: AS_OF },
    { id: 4, folio_id: null, guest_key: 'ada okafor', amount: 700, payment_method: 'Cash', payment_type: 'ADD PAYMENT', doc_date: AS_OF }
  ];
  assert.equal(getGuestCredit(MUSA_KEY, withCredits), 3000);
  assert.equal(getGuestCredit('ada okafor', withCredits), 700);
  assert.equal(getGuestCredit(null, withCredits), 0);
  // 40,000 outstanding − 1,000 folio payment − 3,000 guest credit = 36,000 net
  assert.equal(getGuestSummaries({ ...guestLedger, payments: withCredits })[1].netBalance, 36000);
});

test('getCityLedgerFolios scopes by guest key across duplicate guest records', () => {
  const entries = getCityLedgerFolios({ ...guestLedger, guestKey: MUSA_KEY });
  assert.deepEqual(entries.map(e => e.folio.id), [101, 102]);
  assert.deepEqual(getCityLedgerFolios({ ...guestLedger, guestKey: 'ada okafor' }).map(e => e.folio.id), [103]);
});

test('planGuestReceiptAllocation spreads one payment FIFO across all rooms and holds surplus as credit', () => {
  const partial = planGuestReceiptAllocation({ ...guestLedger, guestKey: MUSA_KEY, amount: 25000 });
  assert.deepEqual(partial.allocations, [
    { folioId: 101, folioNumber: '6001', amount: 20000 },
    { folioId: 102, folioNumber: '6002', amount: 5000 }
  ]);
  assert.equal(partial.applied, 25000);
  assert.equal(partial.unallocated, 0);

  const surplus = planGuestReceiptAllocation({ ...guestLedger, guestKey: MUSA_KEY, amount: 45000 });
  assert.equal(surplus.applied, 40000);
  assert.equal(surplus.unallocated, 5000);
  assert.deepEqual(surplus.allocations.map(a => a.folioId), [101, 102]);
});

test('planGuestReceiptAllocation can prioritize the folio the cashier clicked Pay on', () => {
  const plan = planGuestReceiptAllocation({ ...guestLedger, guestKey: MUSA_KEY, amount: 25000, priorityFolioId: 102 });
  assert.deepEqual(plan.allocations, [
    { folioId: 102, folioNumber: '6002', amount: 20000 },
    { folioId: 101, folioNumber: '6001', amount: 5000 }
  ]);
});

test('posting a guest payment makes every touched room folio rebill-consistent', () => {
  const plan = planGuestReceiptAllocation({ ...guestLedger, guestKey: MUSA_KEY, amount: 25000 });
  const posted: Payment[] = plan.allocations.map((a, i) => ({
    id: 200 + i,
    folio_id: a.folioId,
    guest_key: MUSA_KEY,
    amount: a.amount,
    payment_method: 'Cash',
    payment_type: 'ADD PAYMENT',
    doc_date: AS_OF
  }));
  const allPayments = [...posted];
  assert.equal(folioOutstanding(guestFolios[0], [], allPayments, AS_OF), 0);
  assert.equal(folioOutstanding(guestFolios[1], [], allPayments, AS_OF), 15000);
  assert.equal(getCityLedgerFolios({ ...guestLedger, payments: allPayments, guestKey: MUSA_KEY }).length, 1);
});

