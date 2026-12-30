import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle, X } from 'lucide-react';
import { useDataStore } from './store/dataStore';
import { useAuthStore } from './store/authStore';
import { useUIStore } from './store/uiStore';
import { useSyncStore } from './store/syncStore';
import {
  Room, RoomCategory, Guest, Folio, FolioCharge, Payment,
  MenuItem, Reservation, User, Company, SystemSettings, PayrollRecord
} from './types';
import { saveJSON, saveRolePermissions, loadAllFromBackend, isTauri, runSilently, seedSaveQueue, todayStr, formatCurrency, rebillFolio, buildCheckInDiscount, flushPendingSync, getRolePermissions } from './lib/storage';
import { isServerMode, getServerToken, clearServerToken, ServerAuthError, serverFetch, serverLogin, fetchServerState } from './lib/transport';
import { startLocalServer } from './lib/localServer';
import { hydrateStoresFromData } from './lib/serverHydration';
import { addBillToCalendar } from './lib/calendar';
import { migrateLegacyPasswords } from './lib/crypto';
import { IDLE_TIMEOUT_MS, hasPermission } from './lib/auth';
import { nextId } from './lib/ids';
import {
  buildLedgerIndexes, folioOutstanding, getCompanyCredit, getGuestCredit,
  normalizeGuestKey, planGuestReceiptAllocation, planReceiptAllocation
} from './lib/cityLedger';
import { runNightAudit as computeNightAudit, reverseNightAudit, latestPostedRun } from './lib/nightAudit';
import { nextReceiptNumber, voidPayment, buildRefundPayment } from './lib/receipts';
import { createShiftClosing } from './lib/shift';
import { isRestoreInProgress, getRestoreGeneration } from './lib/backupIO';
import { diffAudit } from './lib/audit';
import { dispatchAudit } from './lib/auditIO';
import { migrateLegacyDiscounts } from './lib/migrateDiscounts';

import { Header } from './components/Header';
import { WhitneyBoard } from './components/WhitneyBoard';
import { DirtyRoomModal } from './components/DirtyRoomModal';
import { UnavailableRoomModal } from './components/UnavailableRoomModal';
import { FirstTimeSetupWizard } from './components/FirstTimeSetupWizard';
import { LoginModal } from './components/LoginModal';
import { DialogHost } from './components/DialogHost';
import { requestChoice, requestConfirm, requestPrompt } from './lib/dialogs';

// Lazy-load heavy screens so the app shell starts fast; vendor libraries
// (charts, PDF) are fetched only when their screens are opened.
const GuestProfileModal = lazy(() => import('./components/GuestProfileModal').then(m => ({ default: m.GuestProfileModal })));
const AccountStatusModal = lazy(() => import('./components/AccountStatusModal').then(m => ({ default: m.AccountStatusModal })));
const CheckoutPage = lazy(() => import('./components/CheckoutPage').then(m => ({ default: m.CheckoutPage })));
const GuestList = lazy(() => import('./components/GuestList').then(m => ({ default: m.GuestList })));
const GuestChecks = lazy(() => import('./components/GuestChecks').then(m => ({ default: m.GuestChecks })));
const CompanyPayments = lazy(() => import('./components/CompanyPayments').then(m => ({ default: m.CompanyPayments })));
const RoomTransferPage = lazy(() => import('./components/RoomTransferPage').then(m => ({ default: m.RoomTransferPage })));
const Reports = lazy(() => import('./components/Reports').then(m => ({ default: m.Reports })));
const RoomData = lazy(() => import('./components/RoomData').then(m => ({ default: m.RoomData })));
const Reservations = lazy(() => import('./components/Reservations').then(m => ({ default: m.Reservations })));
const NightAudit = lazy(() => import('./components/NightAudit').then(m => ({ default: m.NightAudit })));
const GeneralLedger = lazy(() => import('./components/GeneralLedger').then(m => ({ default: m.GeneralLedger })));
const POS = lazy(() => import('./components/POS').then(m => ({ default: m.POS })));
const Inventory = lazy(() => import('./components/Inventory').then(m => ({ default: m.Inventory })));
const Payroll = lazy(() => import('./components/Payroll').then(m => ({ default: m.Payroll })));
const Utilities = lazy(() => import('./components/Utilities').then(m => ({ default: m.Utilities })));
const SchemaView = lazy(() => import('./components/SchemaView').then(m => ({ default: m.SchemaView })));
const AddChargeModal = lazy(() => import('./components/AddChargeModal').then(m => ({ default: m.AddChargeModal })));
const EditGuestModal = lazy(() => import('./components/EditGuestModal').then(m => ({ default: m.EditGuestModal })));
const Receipts = lazy(() => import('./components/Receipts').then(m => ({ default: m.Receipts })));
const AuditTrail = lazy(() => import('./components/AuditTrail').then(m => ({ default: m.AuditTrail })));

const persistKeys: [string, () => any][] = [
  ['settings', () => useDataStore.getState().settings],
  ['categories', () => useDataStore.getState().categories],
  ['rooms', () => useDataStore.getState().rooms],
  ['guests', () => useDataStore.getState().guests],
  ['folios', () => useDataStore.getState().folios],
  ['folioCharges', () => useDataStore.getState().charges],
  ['paymentsLog', () => useDataStore.getState().payments],
  ['companies', () => useDataStore.getState().companies],
  ['chartAccounts', () => useDataStore.getState().accounts],
  ['reservations', () => useDataStore.getState().reservations],
  ['menuItems', () => useDataStore.getState().menuItems],
  ['stockItems', () => useDataStore.getState().stockItems],
  ['stockMovements', () => useDataStore.getState().movements],
  ['employees', () => useDataStore.getState().employees],
  ['payrollRecords', () => useDataStore.getState().payrollRecords],
  ['users', () => useDataStore.getState().users],
  ['journalEntries', () => useDataStore.getState().transactions],
  ['nightAuditRuns', () => useDataStore.getState().nightAuditRuns],
];

function persistAll() {
  for (const [key, getter] of persistKeys) {
    saveJSON(key, getter());
  }
  saveRolePermissions(useDataStore.getState().rolePermissions);
}

export default function App() {
  const isFirstRun = useAuthStore(s => s.isFirstRun);
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const currentUser = useAuthStore(s => s.currentUser);
  const showChangePassPrompt = useAuthStore(s => s.showChangePassPrompt);
  const currentPage = useUIStore(s => s.currentPage);
  const activeModal = useUIStore(s => s.activeModal);
  const selectedRoom = useUIStore(s => s.selectedRoom);
  const isNewCheckIn = useUIStore(s => s.isNewCheckIn);
  const toastMsg = useUIStore(s => s.toastMsg);
  const clearToast = useUIStore(s => s.clearToast);
  const theme = useUIStore(s => s.theme);
  const [chargeRoomId, setChargeRoomId] = useState<number | null>(null);
  const [editGuestId, setEditGuestId] = useState<number | null>(null);

  const rooms = useDataStore(s => s.rooms);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const categories = useDataStore(s => s.categories);
  const settings = useDataStore(s => s.settings);
  const rolePermissions = useDataStore(s => s.rolePermissions);
  const users = useDataStore(s => s.users);
  const companies = useDataStore(s => s.companies);
  const accounts = useDataStore(s => s.accounts);
  const reservations = useDataStore(s => s.reservations);
  const menuItems = useDataStore(s => s.menuItems);
  const stockItems = useDataStore(s => s.stockItems);
  const movements = useDataStore(s => s.movements);
  const employees = useDataStore(s => s.employees);
  const transactions = useDataStore(s => s.transactions);

  const showToast = useUIStore(s => s.showToast);
  const setCurrentPage = useUIStore(s => s.setCurrentPage);
  const setSelectedRoom = useUIStore(s => s.setSelectedRoom);
  const setActiveModal = useUIStore(s => s.setActiveModal);
  const setIsNewCheckIn = useUIStore(s => s.setIsNewCheckIn);
  const closeModal = useUIStore(s => s.closeModal);

  const setIsAuthenticated = useAuthStore(s => s.setIsAuthenticated);
  const setCurrentUser = useAuthStore(s => s.setCurrentUser);
  const setIsFirstRun = useAuthStore(s => s.setIsFirstRun);

  const ds = useDataStore.getState;

  // Central action-level authorization gate. Navigation visibility is only the
  // first layer; every state-changing handler must also pass this check.
  const requirePermission = (permission: string): boolean => {
    const auth = useAuthStore.getState();
    if (hasPermission(auth.currentUser, useDataStore.getState().rolePermissions, permission)) return true;
    showToast('You do not have permission to perform this action.', 'error');
    return false;
  };

  /** Issue the next daily sequential receipt number and persist the counter. */
  const issueReceiptNo = (prefix = 'RCPT'): string => {
    const st = useDataStore.getState();
    const { number, counters } = nextReceiptNumber(st.settings.receiptCounters, todayStr(), prefix);
    st.setSettings({ ...st.settings, receiptCounters: counters });
    return number;
  };

  // Persistence + audit: coalesce bursts of synchronous store updates into ONE
  // full-state save and ONE audit diff. Bulk operations (e.g. City Ledger
  // write-off of dozens of folios) otherwise trigger N × 21 localStorage writes
  // and N full-state diffs on the UI thread, which can hang the WebView2 renderer.
  useEffect(() => {
    let prevSnapshot = JSON.parse(JSON.stringify(ds()));
    let lastRestoreGen = getRestoreGeneration();
    let auditArmed = false;
    let scheduled = false;
    let dirty = false;
    // Arm auditing once initial hydration has settled (avoids logging startup load as edits)
    const armTimer = setTimeout(() => { auditArmed = true; }, 1500);

    const commit = () => {
      scheduled = false;
      if (!dirty) return;
      dirty = false;
      if (isRestoreInProgress()) return;
      const currSnapshot = JSON.parse(JSON.stringify(ds()));
      const gen = getRestoreGeneration();
      if (gen !== lastRestoreGen) {
        lastRestoreGen = gen;
        prevSnapshot = currSnapshot;
        return; // restore already persisted atomically; resync baseline
      }
      persistAll();
      if (auditArmed) {
        const deltas = diffAudit(prevSnapshot, currSnapshot);
        if (deltas.length) {
          const actor = useAuthStore.getState().currentUser?.username || 'system';
          void dispatchAudit(deltas, actor);
        }
      }
      prevSnapshot = currSnapshot;
    };

    const unsub = useDataStore.subscribe(() => {
      if (isRestoreInProgress()) return;
      dirty = true;
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(commit);
      }
    });
    return () => { clearTimeout(armTimer); unsub(); };
  }, []);

  // Server-mode offline queue: replay pending edits on sign-in, when the
  // browser/network reports reconnect, and periodically while offline.
  useEffect(() => {
    if (!isAuthenticated || !isServerMode()) return;
    void flushPendingSync();
    const onOnline = () => { void flushPendingSync(); };
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (useSyncStore.getState().pendingActions > 0) void flushPendingSync();
    }, 15000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, [isAuthenticated]);

  // Apply theme on <html> so all scoped CSS variables take effect
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Auto-logout on idle: sign out after 30 minutes of no activity while authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => useAuthStore.getState().logout(), IDLE_TIMEOUT_MS);
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach(ev => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach(ev => window.removeEventListener(ev, reset));
    };
  }, [isAuthenticated]);

  // Browser mode: one-time migration of legacy plaintext passwords to salted hashes.
  // In Tauri mode, migration runs on the authoritative SQLite data during hydration below.
  useEffect(() => {
    if (isTauri() || isServerMode()) return;
    let cancelled = false;
    migrateLegacyPasswords(useDataStore.getState().users).then(({ users: migrated, changed }) => {
      if (changed && !cancelled) useDataStore.getState().setUsers(migrated as User[]);
    }).catch(err => console.error('Password migration failed', err));
    return () => { cancelled = true; };
  }, []);

  // Browser mode: repair folios whose fixed naira discount was stored as a
  // rounded percentage. The store loads from localStorage on creation, so this
  // runs once on mount; the migration is idempotent.
  useEffect(() => {
    if (isTauri() || isServerMode()) return;
    const d = useDataStore.getState();
    const repair = migrateLegacyDiscounts(d.folios);
    if (repair.changed > 0) {
      useDataStore.getState().setFolios(repair.folios);
      saveJSON('folios', repair.folios);
      void dispatchAudit([{
        ts: new Date().toISOString(),
        action: 'update',
        entity: 'folios',
        entityId: `legacy-discount-migration:${repair.changed}`,
        before: null,
        after: `Repaired ${repair.changed} folio(s): fixed naira discounts stored as a rounded percentage were restored to their exact amount.`
      }], 'system');
    }
  }, []);

  // Tauri: initial load from SQLite on mount. Migrate legacy users BEFORE
  // pushing any hydrated section into the store so no intermediate persistAll()
  // can transiently write stale/default users over the freshly loaded database.
  useEffect(() => {
    if (!isTauri() && !isServerMode()) return;
    let cancelled = false;
    loadAllFromBackend().then(async (data) => {
      if (!data || cancelled) {
        if (isServerMode() && !getServerToken()) {
          useSyncStore.getState().setHydrated(true);
          useSyncStore.getState().setBackendMode('server');
        }
        return;
      }
      let migratedUsers: User[] | undefined;
      if (data.users) {
        try {
          migratedUsers = (await migrateLegacyPasswords(data.users as User[])).users as User[];
        } catch {
          migratedUsers = data.users as User[];
        }
      }
      // One-time repair of folios written by the old check-in form: a fixed
      // naira discount was stored as a rounded whole percent, which
      // rebillFolio() then preferred over the amount. Idempotent — a folio that
      // has already been repaired is skipped.
      let migratedFolios = data.folios as Folio[] | undefined;
      let discountRepaired = 0;
      if (Array.isArray(migratedFolios)) {
        const repair = migrateLegacyDiscounts(migratedFolios);
        if (repair.changed > 0) {
          migratedFolios = repair.folios;
          discountRepaired = repair.changed;
        }
      }
      if (cancelled) return;
      runSilently(() => {
        const dataStore = useDataStore.getState();
        if (Array.isArray(data.categories)) dataStore.setCategories(data.categories as any[]);
        if (data.rooms) dataStore.setRooms(data.rooms as Room[]);
        if (data.guests) dataStore.setGuests(data.guests as Guest[]);
        if (Array.isArray(migratedFolios) && migratedFolios !== data.folios) {
          dataStore.setFolios(migratedFolios);
        } else if (data.folios) {
          dataStore.setFolios(data.folios as Folio[]);
        }
        if (data.folioCharges) dataStore.setCharges(data.folioCharges as FolioCharge[]);
        if (data.paymentsLog) dataStore.setPayments(data.paymentsLog as Payment[]);
        if (data.companies) dataStore.setCompanies(data.companies as Company[]);
        if (data.chartAccounts) dataStore.setAccounts(data.chartAccounts as any[]);
        if (data.reservations) dataStore.setReservations(data.reservations as Reservation[]);
        if (data.menuItems) dataStore.setMenuItems(data.menuItems as MenuItem[]);
        if (data.stockItems) dataStore.setStockItems(data.stockItems as any[]);
        if (data.stockMovements) dataStore.setMovements(data.stockMovements as any[]);
        if (data.employees) dataStore.setEmployees(data.employees as any[]);
        if (data.payrollRecords) dataStore.setPayrollRecords(data.payrollRecords as any[]);
        if (migratedUsers) dataStore.setUsers(migratedUsers);
        if (data.settings) dataStore.setSettings(data.settings as SystemSettings);
        if (data.journalEntries) dataStore.setTransactions(data.journalEntries as any[]);
        if (data.nightAuditRuns) dataStore.setNightAuditRuns(data.nightAuditRuns as any[]);
        if (data.rolePermissions) dataStore.setRolePermissions(data.rolePermissions as any);
        const authStore = useAuthStore.getState();
        if (data.firstRunCompleted !== undefined) authStore.setIsFirstRun(!data.firstRunCompleted);
      });
      if (isServerMode()) seedSaveQueue(data);
      if (discountRepaired > 0) {
        // Persist only the repaired folios (not the whole state) and record
        // one audit entry describing the repair.
        saveJSON('folios', migratedFolios);
        void dispatchAudit([{
          ts: new Date().toISOString(),
          action: 'update',
          entity: 'folios',
          entityId: `legacy-discount-migration:${discountRepaired}`,
          before: null,
          after: `Repaired ${discountRepaired} folio(s): fixed naira discounts stored as a rounded percentage were restored to their exact amount.`
        }], 'system');
      }
      // isAuthenticated / currentUser are deliberately ignored — session is always memory-only.
    }).catch(e => {
      if (e instanceof ServerAuthError) clearServerToken();
      console.error('Hydration failed', e);
    });
    return () => { cancelled = true; };
  }, []);

  const handleCompleteFirstTimeSetup = async (payload: {
    adminUser: User;
    settings: SystemSettings;
    seedSampleData: boolean;
    startLocalServer?: boolean;
    adminPassword?: string;
  }) => {
    const d = useDataStore.getState();
    const a = useAuthStore.getState();

    // Same starter data the local first-run wizard seeds, kept in one place
    // so the "this device is the server" path can bootstrap the shared server
    // with an identical baseline.
    const defaultCats: RoomCategory[] = [
      { id: 1, name: 'Block Annex', base_rate: 40000 },
      { id: 2, name: 'Main', base_rate: 30000 },
      { id: 3, name: 'Standard', base_rate: 20000 },
      { id: 4, name: 'Bronx', base_rate: 25000 }
    ];
    const sampleRooms: Room[] = [
      { id: 1, room_number: '101', category_id: 1, status: 'VACANT_CLEAN', rate: 100000 },
      { id: 2, room_number: '102', category_id: 1, status: 'VACANT_DIRTY', rate: 40000 },
      { id: 3, room_number: '103', category_id: 1, status: 'VACANT_CLEAN', rate: 35000 },
      { id: 4, room_number: '104', category_id: 1, status: 'VACANT_DIRTY', rate: 20000 },
      { id: 5, room_number: '105', category_id: 1, status: 'VACANT_CLEAN', rate: 25000 },
      { id: 6, room_number: '201', category_id: 2, status: 'VACANT_CLEAN', rate: 100000 }
    ];
    const sampleMenu: MenuItem[] = [
      { id: 1, category: 'Food', name: 'Jollof Rice & Chicken', price: 3500 },
      { id: 2, category: 'Food', name: 'Fried Rice & Beef', price: 3000 },
      { id: 3, category: 'Drinks', name: 'Bottled Water', price: 300 },
      { id: 4, category: 'Drinks', name: 'Malt Drink', price: 500 }
    ];
    const categories = payload.seedSampleData ? defaultCats : [];
    const rooms = payload.seedSampleData ? sampleRooms : [];
    const menuItems = payload.seedSampleData ? sampleMenu : [];

    // ---------------------------------------------------------------------
    // "This device is the server machine" — start the bundled shared server
    // and bootstrap the very first Admin account into it (Route A).
    // ---------------------------------------------------------------------
    if (payload.startLocalServer) {
      try {
        const local = await startLocalServer();
        if (!payload.adminPassword) {
          throw new Error('The admin password is missing. Please restart setup.');
        }
        // One-time bootstrap: /api/bootstrap is hard-disabled as soon as any
        // user exists, so this can only ever initialise a brand-new database.
        await serverFetch('/api/bootstrap', {
          method: 'POST',
          body: JSON.stringify({
            users: [payload.adminUser],
            data: {
              settings: payload.settings,
              categories,
              rooms,
              menuItems,
              guests: [],
              folios: [],
              folioCharges: [],
              paymentsLog: [],
              companies: [],
              chartAccounts: [],
              reservations: [],
              stockItems: [],
              stockMovements: [],
              employees: [],
              payrollRecords: [],
              journalEntries: [],
              nightAuditRuns: [],
              rolePermissions: getRolePermissions(),
              firstRunCompleted: true
            }
          })
        });

        // Sign the operator in against the loopback server so this client is
        // immediately on the same single source of truth as every LAN device.
        const result = await serverLogin(payload.adminUser.username, payload.adminPassword);
        const { data } = await fetchServerState();
        await hydrateStoresFromData(data);
        seedSaveQueue(data);
        useSyncStore.getState().setBackendMode('server');
        useSyncStore.getState().setHydrated(true);

        const matched = (Array.isArray(data.users) ? data.users as User[] : [])
          .find(u => u.id === result.user.id || u.username === result.user.username) || payload.adminUser;
        a.setIsFirstRun(false);
        a.login(matched);
        showToast(
          local.lanUrl
            ? `Shared server started. Other devices: ${local.lanUrl}`
            : 'Shared server started on this PC. Other devices connect over the hotel network.',
          'success'
        );
        return;
      } catch (e: any) {
        console.error('Could not start the built-in shared server', e);
        const message = e?.message || 'Could not start the built-in shared server.';
        showToast(`Setup could not start the shared server: ${message}`, 'error');
        // Fall through to local setup so the operator is never stranded; they
        // can connect to a server later from the sign-in screen.
      }
    }

    a.setIsFirstRun(false);
    a.setCurrentUser(payload.adminUser);
    a.setIsAuthenticated(true);
    d.setSettings(payload.settings);
    d.setUsers([payload.adminUser]);
    saveJSON('firstRunCompleted', true);

    if (payload.seedSampleData) {
      d.setCategories(categories);
      saveJSON('categories', categories);

      d.setRooms(rooms);

      d.setMenuItems(menuItems);
    } else {
      d.setRooms([]);
      d.setGuests([]);
      d.setFolios([]);
      d.setCharges([]);
      d.setPayments([]);
    }

    showToast('System setup complete. Welcome to Amirable HM.', 'success');
  };

  const handleRoomClick = (room: Room) => {
    setSelectedRoom(room);
    if (room.status === 'OCCUPIED') {
      setIsNewCheckIn(false);
      setActiveModal('guest-profile');
    } else if (room.status === 'VACANT_CLEAN') {
      setIsNewCheckIn(true);
      setActiveModal('guest-profile');
    } else if (room.status === 'VACANT_DIRTY') {
      setActiveModal('dirty-room-modal');
    } else if (room.status === 'UNAVAILABLE') {
      setActiveModal('unavailable-room-modal');
    }
  };

  const handleCheckInSubmit = (payload: any) => {
    if (!requirePermission('whitney-board')) return;
    if (!selectedRoom) return;
    const d = useDataStore.getState();
    let guestId = payload.existingGuestId;

    if (guestId) {
      d.updateGuest(guestId, payload.guestData);
    } else {
      const newGuest: Guest = {
        id: nextId(),
        guest_id: String(Math.floor(1000 + Math.random() * 9000)),
        ...payload.guestData,
        created_at: new Date().toISOString()
      };
      guestId = newGuest.id;
      d.addGuest(newGuest);
    }

    const isCompFolio = !!payload.folioData.isComp;
    // The entered discount is a per-night concession so it repeats on every
    // booked and extended night. A fixed naira discount must never be turned
    // into a rounded whole percent: rebillFolio() prefers discount_pct when it
    // is non-zero, so a rounded percentage would silently replace what the
    // front desk typed.
    const discount = buildCheckInDiscount(
      payload.folioData.discountAmount || 0,
      selectedRoom.rate,
      payload.folioData.discountMode === 'percent' ? 'percent' : 'per_night',
      isCompFolio,
      payload.folioData.nights
    );
    const companyId = payload.folioData.companyId ?? null;
    const company = companyId ? d.companies.find(c => c.id === companyId) : null;
    const newFolio: Folio = {
      id: nextId(),
      folio_number: String(Math.floor(5000 + Math.random() * 5000)),
      guest_id: guestId,
      room_id: selectedRoom.id,
      arrival_date: payload.folioData.arrivalDate,
      departure_date: payload.folioData.departureDate,
      nights: payload.folioData.nights,
      rate_per_night: selectedRoom.rate,
      discount_pct: discount.discount_pct,
      discount_per_night: discount.discount_per_night,
      discount_amount: discount.discount_amount,
      bill_to: company?.name || payload.folioData.billTo,
      company_id: companyId,
      notification: payload.folioData.notification,
      bill_comment: payload.folioData.billComment,
      balance: 0,
      status: 'ACTIVE',
      created_at: new Date().toISOString()
    };

    // Seed the stored balance from the same calculation the rest of the app
    // reads (rebillFolio), never from the form input. This guarantees the
    // folio opens showing exactly what was billed.
    const startRebill = rebillFolio(newFolio, d.charges, d.payments, todayStr());
    newFolio.balance = Math.max(0, startRebill.balance);

    d.addFolio(newFolio);

    // Apply any unallocated company receipt credit to the new company folio.
    if (companyId && newFolio.balance > 0) {
      const credit = getCompanyCredit(companyId, d.payments);
      const applied = Math.min(credit, newFolio.balance);
      if (applied > 0) {
        const date = todayStr();
        d.addPayment({
          id: nextId(),
          folio_id: newFolio.id,
          company_id: companyId,
          amount: applied,
          payment_method: 'Account Credit',
          payment_type: 'ADD PAYMENT',
          receipt_no: issueReceiptNo('CRDT'),
          details: `Company on-account credit applied: ${company?.name || ''}`,
          doc_date: date,
          posted_at: date
        });
        const fresh = useDataStore.getState();
        const rebill = rebillFolio(newFolio, fresh.charges, fresh.payments, date);
        fresh.updateFolio(newFolio.id, { balance: Math.max(0, rebill.balance) });
      }
    }

    // Apply any unallocated guest receipt credit to a returning guest's new folio.
    const guestKey = normalizeGuestKey(payload.guestData.firstname, payload.guestData.surname);
    if (guestKey) {
      const fresh = useDataStore.getState();
      const folioNow = fresh.folios.find(f => f.id === newFolio.id) || newFolio;
      const credit = getGuestCredit(guestKey, fresh.payments);
      const applied = Math.min(credit, Math.max(0, folioNow.balance));
      if (applied > 0) {
        const date = todayStr();
        fresh.addPayment({
          id: nextId(),
          folio_id: newFolio.id,
          company_id: companyId,
          guest_key: guestKey,
          amount: applied,
          payment_method: 'Account Credit',
          payment_type: 'ADD PAYMENT',
          receipt_no: issueReceiptNo('CRDT'),
          details: `Guest on-account credit applied: ${payload.guestData.firstname} ${payload.guestData.surname}`,
          doc_date: date,
          posted_at: date
        });
        const latest = useDataStore.getState();
        const rebill = rebillFolio(folioNow, latest.charges, latest.payments, date);
        latest.updateFolio(newFolio.id, { balance: Math.max(0, rebill.balance) });
      }
    }

    d.updateRoom(selectedRoom.id, { status: 'OCCUPIED' });
    closeModal();
    showToast(`Check-in completed for ${payload.guestData.firstname} ${payload.guestData.surname}`, 'success');
  };

  const handleSettleCheckout = async (payload: any) => {
    if (!requirePermission('checkout-page')) return;
    const { roomId, folioId, collectingAmt, paymentMethod, currency, confirmedBy, notes, newRoomId } = payload;
    const d = useDataStore.getState();
    const folio = d.folios.find(f => f.id === folioId);
    if (!folio) return;

    // Always re-derive what is owed from the rebill engine before asking.
    const outstandingNow = Math.max(0, rebillFolio(
      folio,
      d.charges.filter(c => c.folio_id === folio.id),
      d.payments.filter(p => p.folio_id === folio.id),
      todayStr()
    ).balance);

    let collect = Math.min(Math.max(0, Number(collectingAmt) || 0), outstandingNow);
    if (outstandingNow > 0) {
      const choice = await requestChoice(
        'Outstanding balance on this folio',
        `Folio #${folio.folio_number} owes ${formatCurrency(outstandingNow)}. Pay now with the amount entered (a partial payment is allowed — any remainder goes to the guest ledger), or check out and post the full balance to the guest ledger.`,
        [
          {
            value: 'pay-now',
            label: 'Pay now',
            description: collect > 0
              ? `Collect ${formatCurrency(collect)} now; any remainder goes to the guest ledger`
              : 'Enter an amount to pay part or all now; any remainder goes to the guest ledger',
            tone: 'primary'
          },
          {
            value: 'ledger',
            label: 'Add to guest ledger',
            description: `Check out without collecting now; ${formatCurrency(outstandingNow)} goes to the ledger`
          }
        ],
        'Cancel'
      );
      if (!choice) return;
      if (choice === 'pay-now' && collect <= 0) {
        const amountStr = await requestPrompt(
          'Amount collecting now',
          `Folio #${folio.folio_number} owes ${formatCurrency(outstandingNow)}. Enter the amount to collect now (partial payment allowed; the remainder goes to the guest ledger).`,
          {
            label: `Amount (₦) — max ${formatCurrency(outstandingNow)}`,
            inputType: 'number',
            defaultValue: String(outstandingNow),
            confirmLabel: 'Collect & Check Out'
          }
        );
        if (amountStr === null) return;
        collect = Math.min(Math.max(0, Number(amountStr) || 0), outstandingNow);
        if (collect <= 0) {
          showToast('Enter a payment amount greater than ₦0 to pay now, or choose "Add to guest ledger".', 'error');
          return;
        }
      }
      if (choice === 'ledger') collect = 0;
    } else {
      // No debt: ignore any stale amount in the form rather than creating credit.
      collect = 0;
    }

    if (collect > 0) {
      d.addPayment({
        id: nextId(),
        folio_id: folio.id,
        company_id: folio.company_id ?? null,
        amount: collect,
        payment_method: paymentMethod,
        payment_type: 'ADD PAYMENT',
        receipt_no: issueReceiptNo('RCPT'),
        currency,
        confirmed_by: confirmedBy,
        details: notes || 'Checkout Settlement',
        doc_date: todayStr(),
        posted_at: todayStr()
      });
    }

    // Re-read state after writes so rebillFolio sees the new payment.
    // rebillFolio is the single source of truth for balance; subtracting
    // collect here again would double-count the payment.
    const fresh = useDataStore.getState();
    const rebill = rebillFolio(
      folio,
      fresh.charges.filter(c => c.folio_id === folio.id),
      fresh.payments.filter(c => c.folio_id === folio.id),
      todayStr()
    );
    const remaining = Math.max(0, rebill.balance);
    fresh.updateFolio(folioId, { status: 'CHECKED_OUT', balance: remaining });

    if (newRoomId) {
      fresh.updateRoom(roomId, { status: 'VACANT_DIRTY' });
      fresh.updateRoom(newRoomId, { status: 'OCCUPIED' });
    } else {
      fresh.updateRoom(roomId, { status: 'VACANT_DIRTY' });
    }

    setCurrentPage('whitney-board');
    showToast(
      remaining > 0
        ? `Check-out completed. ${formatCurrency(remaining)} posted to the guest ledger and room marked Vacant Dirty.`
        : 'Check-out completed and room marked Vacant Dirty.',
      'success'
    );
  };

  const handleSettleWithoutCheckout = (payload: any) => {
    if (!requirePermission('checkout-page')) return;
    const { roomId, folioId, collectingAmt, paymentMethod, currency, confirmedBy, notes } = payload;
    const d = useDataStore.getState();
    const folio = d.folios.find(f => f.id === folioId);
    if (!folio) return;

    if (collectingAmt <= 0) {
      showToast('Payment amount must be greater than zero.', 'error');
      return;
    }

    d.addPayment({
      id: nextId(),
      folio_id: folio.id,
      company_id: folio.company_id ?? null,
      amount: collectingAmt,
      payment_method: paymentMethod || 'Cash',
      payment_type: 'SETTLE BILL (NO CHECKOUT)',
      receipt_no: issueReceiptNo('RCPT'),
      currency: currency || 'NAIRA',
      confirmed_by: confirmedBy || currentUser?.fullname || 'FrontDesk',
      details: notes || 'Mid-stay bill settlement',
      doc_date: todayStr(),
      posted_at: todayStr()
    });

    const fresh = useDataStore.getState();
    const rebill = rebillFolio(
      folio,
      fresh.charges.filter(c => c.folio_id === folio.id),
      fresh.payments.filter(c => c.folio_id === folio.id),
      todayStr()
    );
    fresh.updateFolio(folioId, { balance: Math.max(0, rebill.balance) });

    const targetRoom = fresh.rooms.find(r => r.id === roomId);
    showToast(
      `Bill settlement of ${formatCurrency(collectingAmt)} recorded for Room ${targetRoom?.room_number || ''}. Guest remains checked-in.`,
      'success'
    );
  };

  const handleRunNightAudit = async (auditDate: string) => {
    if (!requirePermission('night-audit')) return;
    const d = useDataStore.getState();
    if (d.nightAuditRuns.some(r => r.status === 'POSTED' && r.auditDate === auditDate)) {
      showToast(`Night Audit for ${auditDate} has already been posted.`, 'warning');
      return;
    }
    const confirmed = await requestConfirm(
      `Run Night Audit for ${auditDate}?`,
      'Day-end room revenue will be recorded in an immutable audit run and active folio balances will be reconciled. This action can be reviewed from the General Ledger.',
      { confirmLabel: 'Run audit', tone: 'danger' }
    );
    if (!confirmed) return;

    const actor = useAuthStore.getState().currentUser?.username || 'system';
    const result = computeNightAudit({
      auditDate,
      actor,
      rooms: d.rooms,
      folios: d.folios,
      charges: d.charges,
      payments: d.payments,
      runs: d.nightAuditRuns
    });

    const REASONS: Record<string, string> = {
      INVALID_DATE: 'Select a valid audit date.',
      DUPLICATE_DATE: `Night Audit for ${auditDate} has already been posted.`,
      NO_OCCUPIED_ROOMS: 'Night Audit: No occupied rooms with active folios found.'
    };
    if (!result.ok || !result.run) {
      showToast(REASONS[result.reason || ''] || 'Night Audit could not be completed.', result.reason === 'NO_OCCUPIED_ROOMS' ? 'info' : 'error');
      return;
    }

    result.updatedFolios.forEach(f => d.updateFolio(f.id, { balance: f.balance }));
    useDataStore.getState().setNightAuditRuns([...useDataStore.getState().nightAuditRuns, result.run]);

    showToast(
      `Night Audit Complete: Posted ${formatCurrency(result.totalPosted)} across ${result.roomsCharged} rooms.`,
      'success'
    );

    addBillToCalendar({
      title: `Night Audit — ${auditDate} (${formatCurrency(result.totalPosted)})`,
      description: `Night Audit for ${auditDate}\nTotal posted: ${formatCurrency(result.totalPosted)}\nRooms charged: ${result.roomsCharged}`,
      date: auditDate
    });
  };

  const handleReverseNightAudit = async () => {
    if (!requirePermission('night-audit')) return;
    const latest = latestPostedRun(useDataStore.getState().nightAuditRuns);
    if (!latest) return;
    const confirmed = await requestConfirm(
      `Reverse Night Audit for ${latest.auditDate}?`,
      'The run record stays in the audit trail marked REVERSED and active folio balances are reconciled again.',
      { confirmLabel: 'Reverse audit', tone: 'danger' }
    );
    if (!confirmed) return;
    const d = useDataStore.getState();
    const actor = useAuthStore.getState().currentUser?.username || 'system';
    const result = reverseNightAudit(latest.id, d.nightAuditRuns, d.folios, d.charges, d.payments, actor);
    if (!result.ok || !result.run) {
      showToast('This Night Audit run cannot be reversed.', 'error');
      return;
    }
    result.updatedFolios.forEach(f => d.updateFolio(f.id, { balance: f.balance }));
    useDataStore.getState().setNightAuditRuns(
      useDataStore.getState().nightAuditRuns.map(r => (r.id === result.run!.id ? result.run! : r))
    );
    showToast(`Night Audit for ${latest.auditDate} reversed.`, 'info');
  };

  if (isFirstRun && !isServerMode()) {
    return <FirstTimeSetupWizard onCompleteSetup={handleCompleteFirstTimeSetup} />;
  }

  if (!isAuthenticated) {
    return <LoginModal />;
  }

  // Defense-in-depth: even if currentPage was set before a role change or via
  // a stale state, never render a screen the active user is not allowed to use.
  const pageAllowed =
    !currentUser ||
    currentPage === 'about-app' ||
    currentPage === 'change-password' ||
    hasPermission(currentUser, rolePermissions, currentPage);

  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading…</div>}>
    <div className="h-dvh min-h-screen bg-[color:var(--app-bg)] text-slate-800 flex flex-col font-sans">
      {toastMsg && (() => {
        const TOAST_STYLES = {
          success: { box: 'border-emerald-200 bg-white text-emerald-950', icon: 'text-emerald-600', bar: 'bg-emerald-500', Icon: CheckCircle2 },
          error: { box: 'border-rose-200 bg-white text-rose-950', icon: 'text-rose-600', bar: 'bg-rose-500', Icon: XCircle },
          warning: { box: 'border-amber-200 bg-white text-amber-950', icon: 'text-amber-600', bar: 'bg-amber-500', Icon: AlertTriangle },
          info: { box: 'border-blue-200 bg-white text-blue-950', icon: 'text-blue-600', bar: 'bg-blue-500', Icon: Info }
        }[toastMsg.type];
        const ToastIcon = TOAST_STYLES.Icon;
        return (
          <div
            role="status"
            aria-live={toastMsg.type === 'error' || toastMsg.type === 'warning' ? 'assertive' : 'polite'}
            aria-atomic="true"
            className={`fixed right-4 bottom-4 z-[2000] flex max-w-[min(420px,calc(100vw-2rem))] items-start gap-3 overflow-hidden rounded-[var(--radius-lg)] border px-4 py-3 text-xs font-semibold shadow-[var(--shadow-popover)] ${TOAST_STYLES.box}`}
          >
            <ToastIcon className={`w-4 h-4 shrink-0 mt-0.5 ${TOAST_STYLES.icon}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 leading-5">{toastMsg.msg}</span>
            <button
              type="button"
              onClick={clearToast}
              className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {toastMsg.type !== 'error' && (
              <span aria-hidden="true" className={`absolute left-0 bottom-0 h-[2px] w-full origin-left ${TOAST_STYLES.bar} animate-[toast-shrink_4.5s_linear_forwards]`} />
            )}
          </div>
        );
      })()}

      <Header />

      <main className="desktop-scrollbar flex-1 overflow-auto pb-20 md:pb-12">
        {!pageAllowed ? (
          <div className="p-6 max-w-2xl mx-auto">
            <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm p-8 text-center space-y-4">
              <AlertTriangle className="w-10 h-10 mx-auto text-amber-500" />
              <h2 className="font-serif font-bold text-xl text-[color:var(--brand)]">Access Denied</h2>
              <p className="text-xs text-gray-600">
                Your role ({currentUser?.role}) does not have permission to view this page.
              </p>
              <button
                onClick={() => setCurrentPage('whitney-board')}
                className="px-6 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded shadow"
              >
                Return to Whitney Board
              </button>
            </div>
          </div>
        ) : (
        <>
        {currentPage === 'whitney-board' && (
          <WhitneyBoard onRoomClick={handleRoomClick} onAddRoomClick={() => setCurrentPage('room-data')} />
        )}

        {currentPage === 'checkout-page' && (
          <CheckoutPage
            selectedRoomId={selectedRoom?.id}
            onRoomSelect={(id) => setSelectedRoom(rooms.find(r => r.id === id) || null)}
            onAddCharge={(chg) => {
            if (!requirePermission('checkout-page')) return;
            const d = useDataStore.getState();
            d.addCharge({ id: nextId(), ...chg });
            // Re-derive the stored balance from the rebill engine; adjusting by
            // hand drifts from what the folio screens compute.
            const fresh = useDataStore.getState();
            const targetFolio = fresh.folios.find(f => f.id === chg.folio_id);
            if (targetFolio) {
              const rebill = rebillFolio(
                targetFolio,
                fresh.charges.filter(c => c.folio_id === targetFolio.id),
                fresh.payments.filter(p => p.folio_id === targetFolio.id),
                todayStr()
              );
              fresh.updateFolio(targetFolio.id, { balance: Math.max(0, rebill.balance) });
            }
            showToast('Charge added to folio.', 'success');

            const room = rooms.find(r => r.id === targetFolio?.room_id);
            const roomNum = room?.room_number || '?';
            addBillToCalendar({
              title: `${chg.description} — Room ${roomNum} (${formatCurrency(Number(chg.amount))})`,
              description: `Room: ${roomNum}\nCharge: ${chg.description}\nAmount: ${formatCurrency(Number(chg.amount))}\nDate: ${chg.posted_at || todayStr()}`,
              date: chg.posted_at || todayStr()
            });
          }}
            onRemoveCharge={(cid) => {
              if (!requirePermission('checkout-page')) return;
              const d = useDataStore.getState();
              const removed = d.charges.find(c => c.id === cid);
              d.removeCharge(cid);
              if (removed) {
                const fresh = useDataStore.getState();
                const folio = fresh.folios.find(f => f.id === removed.folio_id);
                if (folio) {
                  const rebill = rebillFolio(
                    folio,
                    fresh.charges.filter(c => c.folio_id === folio.id),
                    fresh.payments.filter(p => p.folio_id === folio.id),
                    todayStr()
                  );
                  fresh.updateFolio(folio.id, { balance: Math.max(0, rebill.balance) });
                }
              }
              showToast('Charge removed.', 'info');
            }}
            onSettleCheckout={handleSettleCheckout}
            onSettleWithoutCheckout={handleSettleWithoutCheckout}
            onPreviewInvoice={(rid) => {
              setSelectedRoom(rooms.find(r => r.id === rid) || null);
              setActiveModal('account-status-modal');
            }}
          />
        )}

        {currentPage === 'guest-list' && <GuestList />}

        {currentPage === 'guest-checks' && (
          <GuestChecks
            onSelectFolio={(fid) => {
              const f = folios.find(fl => fl.id === fid);
              if (f) {
                setSelectedRoom(rooms.find(r => r.id === f.room_id) || null);
                setActiveModal('account-status-modal');
              }
            }}
          />
        )}

        {currentPage === 'receipts' && <Receipts />}
        {currentPage === 'audit-trail' && <AuditTrail />}

        {(currentPage === 'company-payments' || currentPage === 'city-ledger') && (
          <CompanyPayments
            viewMode={currentPage as 'company-payments' | 'city-ledger'}
            isAdmin={currentUser?.role === 'Admin'}
            onAssignFolioCompany={(folioId, companyId) => {
              if (!requirePermission('company-payments')) return;
              const d = useDataStore.getState();
              const company = companyId ? d.companies.find(c => c.id === companyId) : null;
              d.updateFolio(folioId, {
                company_id: company?.id ?? null,
                bill_to: company?.name || 'Self'
              });
              showToast(company ? `Folio assigned to ${company.name}.` : 'Folio company assignment cleared.', 'success');
            }}
            onAddCompanyPayment={(p) => {
              if (!requirePermission('company-payments')) return;
              const d = useDataStore.getState();
              const date = todayStr();
              let companyId = p.companyId ?? null;
              let companyName = p.name || '';

              if (!companyId && p.createCompany !== false && companyName.trim()) {
                const existing = d.companies.find(c =>
                  c.name.toLowerCase() === companyName.trim().toLowerCase());
                if (existing) {
                  companyId = existing.id;
                  companyName = existing.name;
                } else {
                  const created: Company = {
                    id: nextId(),
                    name: companyName.trim(),
                    contact: p.contact || '',
                    phone: p.phone || ''
                  };
                  d.addCompany(created);
                  companyId = created.id;
                }
              } else if (companyId) {
                companyName = d.companies.find(c => c.id === companyId)?.name || companyName;
              }

              const isGuestReceipt = !!p.guestKey;
              const ref = p.reference || `${isGuestReceipt ? 'GUEST' : 'CORP'}-${date}-${nextId()}`;
              const receiptNo = issueReceiptNo(isGuestReceipt ? 'GUEST' : 'CORP');
              const accountLabel = isGuestReceipt
                ? `Guest Payment: ${p.guestName || 'Guest'}`
                : `Corporate Payment: ${companyName || 'City Ledger'}`;
              const postPayment = (folioId: number | null, amount: number, note: string) => {
                d.addPayment({
                  id: nextId(),
                  folio_id: folioId,
                  company_id: isGuestReceipt ? null : companyId,
                  guest_key: isGuestReceipt ? p.guestKey : undefined,
                  amount,
                  payment_method: p.method,
                  payment_type: 'ADD PAYMENT',
                  receipt_no: receiptNo,
                  details: `${accountLabel} Ref #${ref}${note}`,
                  doc_date: date,
                  posted_at: date
                });
              };

              const touched = new Set<number>();
              let credited = 0;
              if (isGuestReceipt && p.autoAllocate !== false) {
                const state = useDataStore.getState();
                const plan = planGuestReceiptAllocation({
                  guestKey: p.guestKey!,
                  amount: p.amount,
                  priorityFolioId: p.folioId ?? null,
                  folios: state.folios,
                  charges: state.charges,
                  payments: state.payments,
                  guests: state.guests,
                  throughDate: date
                });
                if (plan.allocations.length === 0) {
                  showToast('No outstanding folios for this guest. Receipt held as on-account credit.', 'success');
                }
                for (const a of plan.allocations) {
                  const folio = state.folios.find(f => f.id === a.folioId);
                  postPayment(a.folioId, a.amount, ` (allocated to Folio #${folio?.folio_number || a.folioNumber})`);
                  touched.add(a.folioId);
                }
                if (plan.unallocated > 0) {
                  postPayment(null, plan.unallocated, ' (on-account credit)');
                }
                credited = p.amount;
              } else if (p.folioId) {
                postPayment(p.folioId, p.amount, '');
                touched.add(p.folioId);
                credited = p.amount;
              } else if (companyId && p.autoAllocate !== false) {
                const state = useDataStore.getState();
                const plan = planReceiptAllocation({
                  companyId,
                  amount: p.amount,
                  folios: state.folios,
                  charges: state.charges,
                  payments: state.payments,
                  throughDate: date
                });
                if (plan.allocations.length === 0) {
                  showToast('No outstanding folios for this company. Receipt held as on-account credit.', 'success');
                }
                for (const a of plan.allocations) {
                  const folio = state.folios.find(f => f.id === a.folioId);
                  postPayment(a.folioId, a.amount, ` (allocated to Folio #${folio?.folio_number || a.folioNumber})`);
                  touched.add(a.folioId);
                }
                if (plan.unallocated > 0) {
                  postPayment(null, plan.unallocated, ' (on-account credit)');
                }
                credited = p.amount;
              }

              // Single source of truth: refresh every touched folio via rebillFolio.
              if (touched.size > 0) {
                const fresh = useDataStore.getState();
                for (const id of touched) {
                  const folio = fresh.folios.find(f => f.id === id);
                  if (!folio) continue;
                  const rebill = rebillFolio(
                    folio,
                    fresh.charges.filter(c => c.folio_id === folio.id),
                    fresh.payments.filter(c => c.folio_id === folio.id),
                    date
                  );
                  fresh.updateFolio(id, { balance: Math.max(0, rebill.balance) });
                }
              }

              if (credited > 0) {
                showToast(`${isGuestReceipt ? 'Guest' : 'Corporate'} payment of ${formatCurrency(credited)} recorded.`, 'success');
              }
            }}
            onBulkClearCityLedger={(req) => {
              if (!requirePermission('company-payments')) return;
              const isWriteOff = req.mode === 'WRITE_OFF';
              if (isWriteOff && currentUser?.role !== 'Admin') {
                showToast('Only Administrators can write off City Ledger debts.', 'error');
                return;
              }
              const d = useDataStore.getState();
              const date = todayStr();
              const ref = req.reference || `${isWriteOff ? 'WO' : 'BC'}-${date}-${nextId()}`;
              const indexes = buildLedgerIndexes(d.charges, d.payments);
              const folioById = new Map(d.folios.map(f => [f.id, f]));
              const companyNames = new Map(d.companies.map(c => [c.id, c.name]));
              const workingPayments: Payment[] = [...d.payments];
              const addedPayments: Payment[] = [];
              const seen = new Set<number>();
              let clearedTotal = 0;

              for (const item of req.items) {
                if (seen.has(item.folioId)) continue;
                const folio = folioById.get(item.folioId);
                if (!folio) continue;
                seen.add(item.folioId);
                const outstanding = folioOutstanding(folio, d.charges, workingPayments, date, indexes);
                if (outstanding <= 0) continue;
                const companyName = folio.company_id
                  ? companyNames.get(folio.company_id) || 'Company'
                  : 'Guest';
                const payment: Payment = {
                  id: nextId(),
                  folio_id: folio.id,
                  company_id: folio.company_id ?? null,
                  amount: outstanding,
                  payment_method: isWriteOff ? 'Write Off' : req.method,
                  payment_type: isWriteOff ? 'WRITE_OFF' : 'ADD PAYMENT',
                  receipt_no: isWriteOff ? undefined : ref,
                  details: `${isWriteOff ? 'City Ledger write-off' : 'Bulk City Ledger clearance'} (${companyName})${req.notes ? ` — ${req.notes}` : ''} Ref #${ref}`,
                  doc_date: date,
                  posted_at: date
                };
                addedPayments.push(payment);
                workingPayments.push(payment);
                const indexed = indexes.paymentsByFolio.get(folio.id);
                if (indexed) indexed.push(payment);
                else indexes.paymentsByFolio.set(folio.id, [payment]);
                clearedTotal += outstanding;
              }

              if (addedPayments.length === 0) {
                showToast('No outstanding folios remain selected.', 'error');
                return;
              }

              const folioBalances = addedPayments
                .filter(p => p.folio_id != null)
                .map(p => {
                  const folio = folioById.get(p.folio_id!)!;
                  const rebill = rebillFolio(folio, d.charges, workingPayments, date, indexes);
                  return { id: folio.id, balance: Math.max(0, rebill.balance) };
                });
              // ONE store update -> ONE persistence pass + ONE audit diff + ONE React render.
              d.applyBulkClear({ payments: addedPayments, folioBalances });
              showToast(`${isWriteOff ? 'Wrote off' : 'Cleared'} ${addedPayments.length} folio(s) totaling ${formatCurrency(clearedTotal)}.`, 'success');
            }}
          />
        )}

        {currentPage === 'room-transfer-page' && (
          <RoomTransferPage
            initialSrcRoomId={selectedRoom?.id}
            onPerformTransfer={(srcId, dstId, reason, notes) => {
              if (!requirePermission('room-transfer-page')) return;
              const d = useDataStore.getState();
              const folio = d.folios.find(f => f.room_id === srcId && f.status === 'ACTIVE');
              const dstRoom = d.rooms.find(r => r.id === dstId);
              if (folio && dstRoom) {
                d.updateFolio(folio.id, { room_id: dstId, rate_per_night: dstRoom.rate });
                d.updateRoom(srcId, { status: 'VACANT_DIRTY' });
                d.updateRoom(dstId, { status: 'OCCUPIED' });
                showToast(`Room transfer executed (${reason}).`, 'success');
                setCurrentPage('whitney-board');
              }
            }}
          />
        )}

        {(currentPage === 'sales-report' || currentPage === 'shift-report' || currentPage === 'occupancy') && (
          <Reports type={currentPage === 'sales-report' ? 'sales' : currentPage === 'shift-report' ? 'shift' : 'occupancy'} />
        )}

        {currentPage === 'room-data' && <RoomData />}

        {currentPage === 'new-reservation' || currentPage === 'reservation-list' ? (
          <Reservations
            onAddReservation={(rsv) => {
              if (!requirePermission('new-reservation')) return;
              const d = useDataStore.getState();
              d.addReservation({
                id: nextId(),
                name: rsv.name || '',
                phone: rsv.phone,
                email: rsv.email,
                arrival: rsv.arrival || todayStr(),
                departure: rsv.departure || todayStr(),
                category_id: rsv.category_id || 1,
                status: rsv.status || 'Confirmed',
                requests: rsv.requests
              });
              showToast(`Reservation created for ${rsv.name}`, 'success');
              setCurrentPage('reservation-list');
            }}
            onConvertToCheckIn={(rsvId) => {
              if (!requirePermission('new-reservation')) return;
              const r = reservations.find(rez => rez.id === rsvId);
              if (r) {
                const matchingRoom = rooms.find(rm => rm.status === 'VACANT_CLEAN' && rm.category_id === r.category_id);
                if (matchingRoom) {
                  setSelectedRoom(matchingRoom);
                  setIsNewCheckIn(true);
                  setActiveModal('guest-profile');
                  useDataStore.getState().updateReservation(rsvId, { status: 'Checked In' });
                } else {
                  showToast('No matching vacant clean room available for this category.', 'error');
                }
              }
            }}
          />
        ) : null}

        {currentPage === 'night-audit' && (
          <NightAudit
            onRunNightAudit={handleRunNightAudit}
            onReverseNightAudit={handleReverseNightAudit}
          />
        )}

        {currentPage === 'chart-accounts' || currentPage === 'journal-entries' ? (
          <GeneralLedger />
        ) : null}

        {currentPage === 'pos' || currentPage === 'menu-items' ? (
          <POS
            onAddMenuItem={(m) => {
              if (!requirePermission('menu-items')) return;
              useDataStore.getState().addMenuItem({ id: nextId(), ...m } as MenuItem);
              showToast(`Menu item ${m.name} created.`, 'success');
            }}
            onRemoveMenuItem={(mid) => {
              if (requirePermission('menu-items')) useDataStore.getState().removeMenuItem(mid);
            }}
            onChargePOSOrder={(payload) => {
              if (!requirePermission('pos')) return;
              if (payload.folioId) {
                const desc = payload.cart.map((c: any) => `${c.name} x${c.qty}`).join(', ');
                useDataStore.getState().addCharge({
                  id: nextId(),
                  folio_id: payload.folioId,
                  description: `POS: ${desc}`,
                  amount: payload.total,
                  charge_type: 'FOOD',
                  posted_at: todayStr()
                });
                showToast(`Order charged to guest folio (${formatCurrency(payload.total)})`, 'success');
              } else {
                showToast(`Walk-in cash sale completed (${formatCurrency(payload.total)})`, 'success');
              }
            }}
          />
        ) : null}

        {currentPage === 'stock-items' || currentPage === 'stock-movement' ? (
          <Inventory
            onAddStockItem={(s) => {
              if (!requirePermission('stock-items')) return;
              useDataStore.getState().addStockItem({ id: nextId(), ...s } as any);
              showToast(`Stock item ${s.name} created.`, 'success');
            }}
            onRecordMovement={(m) => {
              if (!requirePermission('stock-movement')) return;
              const d = useDataStore.getState();
              d.addMovement({ id: nextId(), ...m } as any);
              if (m.item_id) {
                const item = d.stockItems.find(i => i.id === m.item_id);
                if (item) {
                  const newQty = m.type === 'IN' ? item.quantity + (m.qty || 0) : item.quantity - (m.qty || 0);
                  d.updateStockItem(m.item_id, { quantity: Math.max(0, newQty) });
                }
              }
              showToast('Stock movement logged.', 'success');
            }}
          />
        ) : null}

        {currentPage === 'employees' || currentPage === 'process-payroll' ? (
          <Payroll
            onAddEmployee={(emp) => {
              if (!requirePermission('employees')) return;
              useDataStore.getState().addEmployee({ id: nextId(), ...emp } as any);
              showToast(`Staff member ${emp.name} added.`, 'success');
            }}
            onProcessPayroll={async () => {
              if (!requirePermission('process-payroll')) return;
              const d = useDataStore.getState();
              const activeEmployees = d.employees.filter(e => e.status === 'Active');
              if (activeEmployees.length === 0) {
                showToast('No active employees registered. Add staff first.', 'error');
                return;
              }
              const period = todayStr().slice(0, 7);
              if (d.payrollRecords.some(r => r.period === period)) {
                showToast(`Monthly payroll for ${period} has already been processed.`, 'error');
                return;
              }
              const confirmed = await requestConfirm(
                `Process monthly payroll for ${period}?`,
                `${activeEmployees.length} active staff will be paid and the payroll records will be saved locally.`,
                { confirmLabel: 'Process payroll', tone: 'danger' }
              );
              if (!confirmed) return;

              const records: PayrollRecord[] = activeEmployees.map(emp => {
                const base = Number(emp.salary) || 0;
                const allowance = Number(emp.allowance) || 0;
                const gross = base + allowance;
                const taxRate = (Number(emp.tax_rate) || 0) / 100;
                const deductions = gross * taxRate;
                return {
                  id: nextId(),
                  employee_id: emp.id,
                  employee_name: emp.name,
                  period,
                  gross_pay: gross,
                  allowance,
                  deductions,
                  net_pay: Math.max(0, gross - deductions),
                  processed_at: new Date().toISOString(),
                  status: 'PAID' as const
                };
              });

              d.setPayrollRecords([...d.payrollRecords, ...records]);
              const totalNet = records.reduce((s, r) => s + r.net_pay, 0);
              const totalGross = records.reduce((s, r) => s + r.gross_pay, 0);
              showToast(
                `Payroll processed for ${period}: ${records.length} staff, Gross ${formatCurrency(totalGross)}, Net ${formatCurrency(totalNet)}.`,
                'success'
              );
            }}
          />
        ) : null}

        {currentPage === 'sqlite-schema' && <SchemaView />}

        {(currentPage === 'file-maintenance' || currentPage === 'user-management' ||
          currentPage === 'role-settings' || currentPage === 'system-settings' ||
          currentPage === 'export-data' || currentPage === 'about-app') && (
          <Utilities
            viewMode={currentPage as 'file-maintenance' | 'user-management' | 'role-settings' | 'system-settings' | 'export-data' | 'about-app'}
            onResetApp={async () => {
              if (!requirePermission('system-settings')) return;
              localStorage.clear();
              if (isTauri()) {
                try {
                  const { invoke } = await import('@tauri-apps/api/core');
                  await invoke('clear_state');
                } catch {}
              }
              window.location.reload();
            }}
            onResetFinances={() => {
              if (!requirePermission('system-settings')) return;
              const d = useDataStore.getState();
              d.setFolios([]);
              d.setCharges([]);
              d.setPayments([]);
              d.setTransactions([]);
              showToast('Financial transactions reset.', 'info');
            }}
          />
        )}

        {(() => {
          const KNOWN_PAGES = [
            'whitney-board', 'checkout-page', 'guest-list', 'guest-checks',
            'company-payments', 'city-ledger', 'receipts', 'audit-trail', 'room-transfer-page',
            'sales-report', 'shift-report', 'occupancy', 'room-data',
            'new-reservation', 'reservation-list', 'night-audit',
            'chart-accounts', 'journal-entries', 'pos', 'menu-items',
            'stock-items', 'stock-movement', 'employees', 'process-payroll',
            'sqlite-schema', 'file-maintenance', 'user-management',
            'role-settings', 'system-settings', 'export-data', 'about-app'
          ];
          if (KNOWN_PAGES.includes(currentPage)) return null;

          const FALLBACK_INFO: Record<string, { title: string; hint: string; goTo: string }> = {
            'account-status': {
              title: 'Guest Statement / Account Status',
              hint: 'Statements are opened from an occupied room on the Whitney Board. Click an occupied room to view its statement.',
              goTo: 'whitney-board'
            },
            'transfer-void-guest': {
              title: 'Transfer / Void Guest Check',
              hint: 'Guest folio transfers are performed from the Guest Checks screen.',
              goTo: 'guest-checks'
            },
            'transfer-void-group': {
              title: 'Transfer / Void Group Transaction',
              hint: 'Group transaction transfers are performed from the Guest Checks screen.',
              goTo: 'guest-checks'
            },
            'room-rebate': {
              title: 'Room Rebate',
              hint: 'Rebates are recorded as journal entries in the General Ledger.',
              goTo: 'journal-entries'
            },
            'debit-credit-notes': {
              title: 'Debit / Credit Notes',
              hint: 'Notes are recorded as journal entries in the General Ledger.',
              goTo: 'journal-entries'
            }
          };

          const info = FALLBACK_INFO[currentPage];
          return (
            <div className="p-6 max-w-2xl mx-auto">
              <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm p-8 text-center space-y-4">
                <AlertTriangle className="w-10 h-10 mx-auto text-amber-500" />
                <h2 className="font-serif font-bold text-xl text-[color:var(--brand)]">
                  {info ? info.title : 'Page Not Available'}
                </h2>
                <p className="text-xs text-gray-600">
                  {info ? info.hint : `The requested page "${currentPage}" is not available in this build.`}
                </p>
                <button
                  onClick={() => setCurrentPage(info ? info.goTo : 'whitney-board')}
                  className="px-6 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded shadow"
                >
                  Continue
                </button>
              </div>
            </div>
          );
        })()}
        </>
        )}
      </main>

      {activeModal === 'guest-profile' && selectedRoom && (
        <GuestProfileModal
          room={selectedRoom}
          isNewCheckIn={isNewCheckIn}
          onClose={closeModal}
          onCheckInSubmit={handleCheckInSubmit}
          onOpenPayments={() => {
            setActiveModal(null);
            setCurrentPage('checkout-page');
          }}
          onOpenAddBill={(rid) => {
            setChargeRoomId(rid);
            setActiveModal('add-charge-modal');
          }}
          onOpenAccountStatus={() => setActiveModal('account-status-modal')}
          onOpenRoomTransfer={() => {
            setActiveModal(null);
            setCurrentPage('room-transfer-page');
          }}
          onEditGuestProfile={(gid) => {
            setEditGuestId(gid);
            setActiveModal('edit-guest-modal');
          }}
          onSettleWithoutCheckout={(p: any) => {
            if (!requirePermission('checkout-page')) return;
            handleSettleWithoutCheckout({ ...p, roomId: p.roomId ?? selectedRoom.id });
            setActiveModal(null);
          }}
          onCheckout={(p) => {
            if (!requirePermission('checkout-page')) return;
            setActiveModal(null);
            void handleSettleCheckout({
              ...p,
              collectingAmt: 0,
              paymentMethod: 'Cash',
              currency: 'NAIRA',
              confirmedBy: currentUser?.fullname || 'FrontDesk',
              notes: 'Checkout from guest profile'
            });
          }}
        />
      )}

      {activeModal === 'add-charge-modal' && chargeRoomId !== null && (() => {
        const folio = folios.find(fl => fl.room_id === chargeRoomId && fl.status === 'ACTIVE');
        if (!folio) return null;
        const guest = guests.find(g => g.id === folio.guest_id);
        const room = rooms.find(r => r.id === chargeRoomId);
        return (
          <AddChargeModal
            roomNumber={room?.room_number || '?'}
            guestName={guest ? `${guest.firstname} ${guest.surname}` : 'Guest'}
            folioNumber={folio.folio_number}
            currentBalance={folio.balance || 0}
            onClose={() => setActiveModal('guest-profile')}
            onSubmit={({ description, amount, chargeType }) => {
              if (!requirePermission('whitney-board')) return;
              const d = useDataStore.getState();
              d.addCharge({
                id: nextId(),
                folio_id: folio.id,
                description,
                amount,
                charge_type: chargeType,
                posted_at: todayStr()
              });
              // Recompute from the rebill engine rather than adding to the
              // stored balance so the two can never drift apart.
              const fresh = useDataStore.getState();
              const rebill = rebillFolio(
                folio,
                fresh.charges.filter(c => c.folio_id === folio.id),
                fresh.payments.filter(p => p.folio_id === folio.id),
                todayStr()
              );
              fresh.updateFolio(folio.id, { balance: Math.max(0, rebill.balance) });
              showToast('Bill charge added to guest folio.', 'success');

              const guestName = guest ? `${guest.firstname} ${guest.surname}` : 'Guest';
              const roomNum = room?.room_number || '?';
              addBillToCalendar({
                title: `Bill: ${description} — Room ${roomNum} (${formatCurrency(amount)})`,
                description: `Guest: ${guestName}\nRoom: ${roomNum}\nFolio: #${folio.folio_number}\nCharge: ${description}\nAmount: ${formatCurrency(amount)}\nDate: ${todayStr()}`,
                date: todayStr()
              });
              setActiveModal('guest-profile');
            }}
          />
        );
      })()}

      {activeModal === 'edit-guest-modal' && editGuestId !== null && (() => {
        const guest = guests.find(g => g.id === editGuestId);
        if (!guest) return null;
        return (
          <EditGuestModal
            guest={guest}
            onClose={() => setActiveModal('guest-profile')}
            onSubmit={(updates) => {
              if (!requirePermission('whitney-board')) return;
              useDataStore.getState().updateGuest(editGuestId, updates);
              showToast('Guest profile updated.', 'success');
              setActiveModal('guest-profile');
            }}
          />
        );
      })()}

      {activeModal === 'dirty-room-modal' && selectedRoom && (
        <DirtyRoomModal
          room={selectedRoom}
          onClose={closeModal}
          onConfirmClean={(rid) => {
            if (!requirePermission('whitney-board')) return;
            useDataStore.getState().updateRoom(rid, { status: 'VACANT_CLEAN' });
            showToast(`Room ${selectedRoom.room_number} confirmed Clean & Ready!`, 'success');
            closeModal();
          }}
          onDirectCheckIn={(rid) => {
            if (!requirePermission('whitney-board')) return;
            useDataStore.getState().updateRoom(rid, { status: 'VACANT_CLEAN' });
            setIsNewCheckIn(true);
            setActiveModal('guest-profile');
          }}
          onSetUnavailable={(rid) => {
            if (!requirePermission('whitney-board')) return;
            useDataStore.getState().updateRoom(rid, { status: 'UNAVAILABLE' });
            showToast(`Room ${selectedRoom.room_number} set to Unavailable.`, 'info');
            closeModal();
          }}
        />
      )}

      {activeModal === 'account-status-modal' && selectedRoom && (
        <AccountStatusModal
          room={selectedRoom}
          onClose={closeModal}
        />
      )}

      {activeModal === 'unavailable-room-modal' && selectedRoom && (
        <UnavailableRoomModal
          room={selectedRoom}
          onClose={closeModal}
          onChangeStatus={(rid, newStatus) => {
            if (!requirePermission('whitney-board')) return;
            useDataStore.getState().updateRoom(rid, { status: newStatus });
            const label = newStatus === 'VACANT_CLEAN' ? 'Vacant Clean' : 'Vacant Dirty';
            showToast(`Room ${selectedRoom.room_number} status updated to ${label}.`, 'success');
            closeModal();
          }}
        />
      )}

      <DialogHost />
    </div>
    </Suspense>
  );
}
