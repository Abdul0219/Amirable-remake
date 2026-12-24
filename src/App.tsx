import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useDataStore } from './store/dataStore';
import { useAuthStore } from './store/authStore';
import { useUIStore } from './store/uiStore';
import {
  Room, RoomCategory, Guest, Folio, FolioCharge, Payment,
  MenuItem, Reservation, User, Company, SystemSettings, PayrollRecord
} from './types';
import { saveJSON, saveRolePermissions, loadAllFromBackend, isTauri, todayStr, formatCurrency, rebillFolio } from './lib/storage';
import { addBillToCalendar } from './lib/calendar';
import { migrateLegacyPasswords } from './lib/crypto';
import { IDLE_TIMEOUT_MS } from './lib/auth';
import { isRestoreInProgress, getRestoreGeneration } from './lib/backupIO';
import { diffAudit } from './lib/audit';
import { dispatchAudit } from './lib/auditIO';

import { Header } from './components/Header';
import { WhitneyBoard } from './components/WhitneyBoard';
import { DirtyRoomModal } from './components/DirtyRoomModal';
import { UnavailableRoomModal } from './components/UnavailableRoomModal';
import { FirstTimeSetupWizard } from './components/FirstTimeSetupWizard';
import { LoginModal } from './components/LoginModal';
import { DialogHost } from './components/DialogHost';
import { requestConfirm } from './lib/dialogs';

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

  // Persistence + audit: store -> localStorage + Tauri, and diff financial/user changes
  useEffect(() => {
    let prevStr = JSON.stringify(ds());
    let prevSnapshot = JSON.parse(prevStr);
    let lastRestoreGen = getRestoreGeneration();
    let auditArmed = false;
    // Arm auditing once initial hydration has settled (avoids logging startup load as edits)
    const armTimer = setTimeout(() => { auditArmed = true; }, 1500);

    const unsub = useDataStore.subscribe(() => {
      if (isRestoreInProgress()) return;
      const currStr = JSON.stringify(ds());
      if (currStr === prevStr) return;
      const currSnapshot = JSON.parse(currStr);
      prevStr = currStr;
      persistAll();

      const gen = getRestoreGeneration();
      if (gen !== lastRestoreGen) {
        lastRestoreGen = gen;
        prevSnapshot = currSnapshot;
        return; // restore already persisted atomically; resync baseline
      }
      if (auditArmed) {
        const deltas = diffAudit(prevSnapshot, currSnapshot);
        if (deltas.length) {
          const actor = useAuthStore.getState().currentUser?.username || 'system';
          void dispatchAudit(deltas, actor);
        }
      }
      prevSnapshot = currSnapshot;
    });
    return () => { clearTimeout(armTimer); unsub(); };
  }, []);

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
    if (isTauri()) return;
    let cancelled = false;
    migrateLegacyPasswords(useDataStore.getState().users).then(({ users: migrated, changed }) => {
      if (changed && !cancelled) useDataStore.getState().setUsers(migrated as User[]);
    }).catch(err => console.error('Password migration failed', err));
    return () => { cancelled = true; };
  }, []);

  // Tauri: initial load from SQLite on mount. Migrate legacy users BEFORE
  // pushing any hydrated section into the store so no intermediate persistAll()
  // can transiently write stale/default users over the freshly loaded database.
  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    loadAllFromBackend().then(async (data) => {
      if (!data || cancelled) return;
      let migratedUsers: User[] | undefined;
      if (data.users) {
        try {
          migratedUsers = (await migrateLegacyPasswords(data.users as User[])).users as User[];
        } catch {
          migratedUsers = data.users as User[];
        }
      }
      if (cancelled) return;
      const dataStore = useDataStore.getState();
      if (data.rooms) dataStore.setRooms(data.rooms as Room[]);
      if (data.guests) dataStore.setGuests(data.guests as Guest[]);
      if (data.folios) dataStore.setFolios(data.folios as Folio[]);
      if (data.folioCharges) dataStore.setCharges(data.folioCharges as FolioCharge[]);
      if (data.paymentsLog) dataStore.setPayments(data.paymentsLog as Payment[]);
      if (data.companies) dataStore.setCompanies(data.companies as Company[]);
      if (data.chartAccounts) dataStore.setAccounts(data.chartAccounts as any[]);
      if (data.reservations) dataStore.setReservations(data.reservations as Reservation[]);
      if (data.menuItems) dataStore.setMenuItems(data.menuItems as MenuItem[]);
      if (data.stockItems) dataStore.setStockItems(data.stockItems as any[]);
      if (data.stockMovements) dataStore.setMovements(data.stockMovements as any[]);
      if (data.employees) dataStore.setEmployees(data.employees as any[]);
      if (migratedUsers) dataStore.setUsers(migratedUsers);
      if (data.settings) dataStore.setSettings(data.settings as SystemSettings);
      if (data.journalEntries) dataStore.setTransactions(data.journalEntries as any[]);
      const authStore = useAuthStore.getState();
      if (data.firstRunCompleted !== undefined) authStore.setIsFirstRun(!data.firstRunCompleted);
      // isAuthenticated / currentUser are deliberately ignored — session is always memory-only.
    });
    return () => { cancelled = true; };
  }, []);

  const handleCompleteFirstTimeSetup = (payload: { adminUser: User; settings: SystemSettings; seedSampleData: boolean }) => {
    const d = useDataStore.getState();
    const a = useAuthStore.getState();
    a.setIsFirstRun(false);
    a.setCurrentUser(payload.adminUser);
    a.setIsAuthenticated(true);
    d.setSettings(payload.settings);
    d.setUsers([payload.adminUser]);
    saveJSON('firstRunCompleted', true);

    if (payload.seedSampleData) {
      const defaultCats: RoomCategory[] = [
        { id: 1, name: 'Block Annex', base_rate: 40000 },
        { id: 2, name: 'Main', base_rate: 30000 },
        { id: 3, name: 'Standard', base_rate: 20000 },
        { id: 4, name: 'Bronx', base_rate: 25000 }
      ];
      d.setCategories(defaultCats);
      saveJSON('categories', defaultCats);

      d.setRooms([
        { id: 1, room_number: '101', category_id: 1, status: 'VACANT_CLEAN', rate: 100000 },
        { id: 2, room_number: '102', category_id: 1, status: 'VACANT_DIRTY', rate: 40000 },
        { id: 3, room_number: '103', category_id: 1, status: 'VACANT_CLEAN', rate: 35000 },
        { id: 4, room_number: '104', category_id: 1, status: 'VACANT_DIRTY', rate: 20000 },
        { id: 5, room_number: '105', category_id: 1, status: 'VACANT_CLEAN', rate: 25000 },
        { id: 6, room_number: '201', category_id: 2, status: 'VACANT_CLEAN', rate: 100000 }
      ]);

      d.setMenuItems([
        { id: 1, category: 'Food', name: 'Jollof Rice & Chicken', price: 3500 },
        { id: 2, category: 'Food', name: 'Fried Rice & Beef', price: 3000 },
        { id: 3, category: 'Drinks', name: 'Bottled Water', price: 300 },
        { id: 4, category: 'Drinks', name: 'Malt Drink', price: 500 }
      ]);
    } else {
      d.setRooms([]);
      d.setGuests([]);
      d.setFolios([]);
      d.setCharges([]);
      d.setPayments([]);
    }

    showToast('System initial setup complete! Please log in.', 'success');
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
    if (!selectedRoom) return;
    const d = useDataStore.getState();
    let guestId = payload.existingGuestId;

    if (guestId) {
      d.updateGuest(guestId, payload.guestData);
    } else {
      const newGuest: Guest = {
        id: Date.now(),
        guest_id: String(Math.floor(1000 + Math.random() * 9000)),
        ...payload.guestData,
        created_at: new Date().toISOString()
      };
      guestId = newGuest.id;
      d.addGuest(newGuest);
    }

    const baseCharge = selectedRoom.rate * payload.folioData.nights;
    const isCompFolio = !!payload.folioData.isComp;
    const discAmount = isCompFolio ? baseCharge : (payload.folioData.discountAmount || 0);
    const discPct = isCompFolio ? 100 : (baseCharge > 0 ? Math.round(discAmount / baseCharge * 100) : 0);
    const newFolio: Folio = {
      id: Date.now(),
      folio_number: String(Math.floor(5000 + Math.random() * 5000)),
      guest_id: guestId,
      room_id: selectedRoom.id,
      arrival_date: payload.folioData.arrivalDate,
      departure_date: payload.folioData.departureDate,
      nights: payload.folioData.nights,
      rate_per_night: selectedRoom.rate,
      discount_pct: discPct,
      discount_amount: discAmount,
      bill_to: payload.folioData.billTo,
      notification: payload.folioData.notification,
      bill_comment: payload.folioData.billComment,
      balance: payload.folioData.payableVal + (payload.folioData.cityLedgerBalance || 0),
      status: 'ACTIVE',
      created_at: new Date().toISOString()
    };

    if (payload.folioData.cityLedgerBalance > 0) {
      d.addCharge({
        id: Date.now() + 1,
        folio_id: newFolio.id,
        description: 'Transferred City Ledger Debt',
        amount: payload.folioData.cityLedgerBalance,
        charge_type: 'OTHER',
        posted_at: todayStr()
      });
    }

    d.addFolio(newFolio);
    d.updateRoom(selectedRoom.id, { status: 'OCCUPIED' });
    closeModal();
    showToast(`Check-in completed for ${payload.guestData.firstname} ${payload.guestData.surname}`, 'success');
  };

  const handleSettleCheckout = (payload: any) => {
    const { roomId, folioId, collectingAmt, paymentMethod, currency, confirmedBy, notes, newRoomId } = payload;
    const d = useDataStore.getState();
    const folio = d.folios.find(f => f.id === folioId);
    if (!folio) return;

    if (collectingAmt > 0) {
      d.addPayment({
        id: Date.now(),
        folio_id: folio.id,
        amount: collectingAmt,
        payment_method: paymentMethod,
        payment_type: 'ADD PAYMENT',
        currency,
        confirmed_by: confirmedBy,
        details: notes || 'Checkout Settlement',
        doc_date: todayStr(),
        posted_at: todayStr()
      });
    }

    const rebill = rebillFolio(
      folio,
      d.charges.filter(c => c.folio_id === folio.id),
      d.payments.filter(c => c.folio_id === folio.id),
      todayStr()
    );
    d.updateFolio(folioId, { status: 'CHECKED_OUT', balance: Math.max(0, rebill.balance - collectingAmt) });

    if (newRoomId) {
      d.updateRoom(roomId, { status: 'VACANT_DIRTY' });
      d.updateRoom(newRoomId, { status: 'OCCUPIED' });
    } else {
      d.updateRoom(roomId, { status: 'VACANT_DIRTY' });
    }

    setCurrentPage('whitney-board');
    showToast('Check-out completed and room marked Vacant Dirty.', 'success');
  };

  const handleSettleWithoutCheckout = (payload: any) => {
    const { roomId, folioId, collectingAmt, paymentMethod, currency, confirmedBy, notes } = payload;
    const d = useDataStore.getState();
    const folio = d.folios.find(f => f.id === folioId);
    if (!folio) return;

    if (collectingAmt <= 0) {
      showToast('Payment amount must be greater than zero.', 'error');
      return;
    }

    d.addPayment({
      id: Date.now(),
      folio_id: folio.id,
      amount: collectingAmt,
      payment_method: paymentMethod || 'Cash',
      payment_type: 'SETTLE BILL (NO CHECKOUT)',
      currency: currency || 'NAIRA',
      confirmed_by: confirmedBy || currentUser?.fullname || 'FrontDesk',
      details: notes || 'Mid-stay bill settlement',
      doc_date: todayStr(),
      posted_at: todayStr()
    });

    const rebill = rebillFolio(
      folio,
      d.charges.filter(c => c.folio_id === folio.id),
      d.payments.filter(c => c.folio_id === folio.id),
      todayStr()
    );
    d.updateFolio(folioId, { balance: Math.max(0, rebill.balance - collectingAmt) });

    const targetRoom = d.rooms.find(r => r.id === roomId);
    showToast(
      `Bill settlement of ${formatCurrency(collectingAmt)} recorded for Room ${targetRoom?.room_number || ''}. Guest remains checked-in.`,
      'success'
    );
  };

  const handleRunNightAudit = async (auditDate: string) => {
    const confirmed = await requestConfirm(
      `Run Night Audit for ${auditDate}?`,
      'Daily room charges will be posted to all occupied folios. This action can be reviewed from the General Ledger.',
      { confirmLabel: 'Run audit', tone: 'danger' }
    );
    if (!confirmed) return;
    const d = useDataStore.getState();
    let count = 0;
    let totalPosted = 0;
    let skipped = 0;
    const newCharges: FolioCharge[] = [];

    d.rooms.forEach(r => {
      if (r.status === 'OCCUPIED') {
        const folio = d.folios.find(f => f.room_id === r.id && f.status === 'ACTIVE');
        if (folio) {
          const alreadyPosted = d.charges.some(
            c => c.folio_id === folio.id && c.description === `Room charge - ${auditDate}`
          );
          if (alreadyPosted) {
            skipped++;
            return;
          }
          count++;
          totalPosted += r.rate;
          newCharges.push({
            id: Date.now() + Math.random(),
            folio_id: folio.id,
            description: `Room charge - ${auditDate}`,
            amount: r.rate,
            charge_type: 'ROOM',
            posted_at: auditDate
          });
        }
      }
    });

    newCharges.forEach(c => d.addCharge(c));
    newCharges.forEach(c => {
      const folio = d.folios.find(f => f.id === c.folio_id);
      if (folio) {
        d.updateFolio(folio.id, { balance: (folio.balance || 0) + c.amount });
      }
    });

    if (count === 0 && skipped === 0) {
      showToast('Night Audit: No occupied rooms with active folios found.', 'info');
      return;
    }
    showToast(
      `Night Audit Complete: Posted ${formatCurrency(totalPosted)} across ${count} rooms${skipped > 0 ? ` (${skipped} already posted for this date)` : ''}.`,
      'success'
    );

    addBillToCalendar({
      title: `Night Audit — ${auditDate} (${formatCurrency(totalPosted)})`,
      description: `Night Audit for ${auditDate}\nTotal posted: ${formatCurrency(totalPosted)}\nRooms charged: ${count}${skipped > 0 ? `\nSkipped (already posted): ${skipped}` : ''}`,
      date: auditDate
    });
  };

  if (isFirstRun) {
    return <FirstTimeSetupWizard onCompleteSetup={handleCompleteFirstTimeSetup} />;
  }

  if (!isAuthenticated) {
    return <LoginModal />;
  }

  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading…</div>}>
    <div className="h-dvh min-h-screen bg-[color:var(--app-bg)] text-slate-800 flex flex-col font-sans">
      {toastMsg && (
          <div
            role="status"
            aria-live={toastMsg.type === 'error' || toastMsg.type === 'warning' ? 'assertive' : 'polite'}
            aria-atomic="true"
            className={`fixed right-4 bottom-4 z-[2000] flex max-w-[min(420px,calc(100vw-2rem))] items-start gap-3 rounded-md border px-4 py-3 text-sm font-semibold text-white shadow-xl ${
              toastMsg.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-800'
                : toastMsg.type === 'error'
                  ? 'border-rose-500/40 bg-rose-800'
                  : toastMsg.type === 'warning'
                    ? 'border-amber-500/40 bg-amber-800'
                    : 'border-blue-500/40 bg-blue-800'
            }`}
          >
            <span className="min-w-0 flex-1 leading-5">{toastMsg.msg}</span>
            <button
              type="button"
              onClick={clearToast}
              className="shrink-0 rounded p-0.5 text-white/80 hover:bg-white/10 hover:text-white"
              aria-label="Dismiss notification"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
      )}

      <Header />

      <main className="desktop-scrollbar flex-1 overflow-auto pb-12">
        {currentPage === 'whitney-board' && (
          <WhitneyBoard onRoomClick={handleRoomClick} onAddRoomClick={() => setCurrentPage('room-data')} />
        )}

        {currentPage === 'checkout-page' && (
          <CheckoutPage
            selectedRoomId={selectedRoom?.id}
            onRoomSelect={(id) => setSelectedRoom(rooms.find(r => r.id === id) || null)}
            onAddCharge={(chg) => {
            const d = useDataStore.getState();
            d.addCharge({ id: Date.now(), ...chg });
            const targetFolio = d.folios.find(f => f.id === chg.folio_id);
            if (targetFolio) {
              d.updateFolio(targetFolio.id, { balance: (targetFolio.balance || 0) + Number(chg.amount || 0) });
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
              useDataStore.getState().removeCharge(cid);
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

        {(currentPage === 'company-payments' || currentPage === 'city-ledger') && (
          <CompanyPayments
            viewMode={currentPage as 'company-payments' | 'city-ledger'}
            onAddCompanyPayment={(p) => {
              const d = useDataStore.getState();
              if (!p.companyId && p.name) {
                d.addCompany({ id: Date.now(), name: p.name, contact: p.contact, phone: p.phone });
              }
              if (p.folioId) {
                d.addPayment({
                  id: Date.now(),
                  folio_id: p.folioId,
                  amount: p.amount,
                  payment_method: p.method,
                  payment_type: 'ADD PAYMENT',
                  details: `Corporate Payment: ${p.name} Ref #${p.reference}`,
                  doc_date: todayStr()
                });
                const clFolio = d.folios.find(f => f.id === p.folioId);
                if (clFolio) {
                  d.updateFolio(p.folioId, { balance: Math.max(0, clFolio.balance - p.amount) });
                }
              }
              showToast(`Corporate payment of ${formatCurrency(p.amount)} recorded.`, 'success');
            }}
          />
        )}

        {currentPage === 'room-transfer-page' && (
          <RoomTransferPage
            initialSrcRoomId={selectedRoom?.id}
            onPerformTransfer={(srcId, dstId, reason, notes) => {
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
              const d = useDataStore.getState();
              d.addReservation({
                id: Date.now(),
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
          <NightAudit onRunNightAudit={handleRunNightAudit} />
        )}

        {currentPage === 'chart-accounts' || currentPage === 'journal-entries' ? (
          <GeneralLedger />
        ) : null}

        {currentPage === 'pos' || currentPage === 'menu-items' ? (
          <POS
            onAddMenuItem={(m) => {
              useDataStore.getState().addMenuItem({ id: Date.now(), ...m } as MenuItem);
              showToast(`Menu item ${m.name} created.`, 'success');
            }}
            onRemoveMenuItem={(mid) => useDataStore.getState().removeMenuItem(mid)}
            onChargePOSOrder={(payload) => {
              if (payload.folioId) {
                const desc = payload.cart.map((c: any) => `${c.name} x${c.qty}`).join(', ');
                useDataStore.getState().addCharge({
                  id: Date.now(),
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
              useDataStore.getState().addStockItem({ id: Date.now(), ...s } as any);
              showToast(`Stock item ${s.name} created.`, 'success');
            }}
            onRecordMovement={(m) => {
              const d = useDataStore.getState();
              d.addMovement({ id: Date.now(), ...m } as any);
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
              useDataStore.getState().addEmployee({ id: Date.now(), ...emp } as any);
              showToast(`Staff member ${emp.name} added.`, 'success');
            }}
            onProcessPayroll={async () => {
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
                  id: Date.now() + Math.random(),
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
            'company-payments', 'city-ledger', 'room-transfer-page',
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
          onOpenCheckout={() => {
            setActiveModal(null);
            setCurrentPage('checkout-page');
          }}
          onEditGuestProfile={(gid) => {
            setEditGuestId(gid);
            setActiveModal('edit-guest-modal');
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
              const d = useDataStore.getState();
              d.addCharge({
                id: Date.now(),
                folio_id: folio.id,
                description,
                amount,
                charge_type: chargeType,
                posted_at: todayStr()
              });
              d.updateFolio(folio.id, { balance: (folio.balance || 0) + amount });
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
            useDataStore.getState().updateRoom(rid, { status: 'VACANT_CLEAN' });
            showToast(`Room ${selectedRoom.room_number} confirmed Clean & Ready!`, 'success');
            closeModal();
          }}
          onDirectCheckIn={(rid) => {
            useDataStore.getState().updateRoom(rid, { status: 'VACANT_CLEAN' });
            setIsNewCheckIn(true);
            setActiveModal('guest-profile');
          }}
          onSetUnavailable={(rid) => {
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
