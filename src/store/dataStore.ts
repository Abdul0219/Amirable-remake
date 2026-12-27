import { create } from 'zustand';
import {
  Room, RoomCategory, Guest, Folio, FolioCharge, Payment,
  ChartOfAccount, Reservation, MenuItem, StockItem, StockMovement,
  Employee, PayrollRecord, User, Company, SystemSettings, RolePermissions, GLTransaction, NightAuditRun
} from '../types';
import { loadJSON, getCategories, getRolePermissions } from '../lib/storage';

export interface BulkClearUpdate {
  payments: Payment[];
  folioBalances: Array<{ id: number; balance: number }>;
}

interface DataState {
  settings: SystemSettings;
  categories: RoomCategory[];
  rooms: Room[];
  guests: Guest[];
  folios: Folio[];
  charges: FolioCharge[];
  payments: Payment[];
  companies: Company[];
  accounts: ChartOfAccount[];
  reservations: Reservation[];
  menuItems: MenuItem[];
  stockItems: StockItem[];
  movements: StockMovement[];
  employees: Employee[];
  payrollRecords: PayrollRecord[];
  users: User[];
  rolePermissions: RolePermissions;
  transactions: GLTransaction[];
  nightAuditRuns: NightAuditRun[];

  setSettings: (s: SystemSettings) => void;
  setCategories: (c: RoomCategory[]) => void;
  setRooms: (r: Room[]) => void;
  setGuests: (g: Guest[]) => void;
  setFolios: (f: Folio[]) => void;
  setCharges: (c: FolioCharge[]) => void;
  setPayments: (p: Payment[]) => void;
  setCompanies: (c: Company[]) => void;
  setAccounts: (a: ChartOfAccount[]) => void;
  setReservations: (r: Reservation[]) => void;
  setMenuItems: (m: MenuItem[]) => void;
  setStockItems: (s: StockItem[]) => void;
  setMovements: (m: StockMovement[]) => void;
  setEmployees: (e: Employee[]) => void;
  setPayrollRecords: (p: PayrollRecord[]) => void;
  setUsers: (u: User[]) => void;
  setRolePermissions: (r: RolePermissions) => void;
  setTransactions: (t: GLTransaction[]) => void;
  setNightAuditRuns: (r: NightAuditRun[]) => void;

  addRoom: (r: Room) => void;
  updateRoom: (id: number, partial: Partial<Room>) => void;
  removeRoom: (id: number) => void;
  addGuest: (g: Guest) => void;
  updateGuest: (id: number, partial: Partial<Guest>) => void;
  removeGuest: (id: number) => void;
  addFolio: (f: Folio) => void;
  updateFolio: (id: number, partial: Partial<Folio>) => void;
  addCharge: (c: FolioCharge) => void;
  removeCharge: (id: number) => void;
  addPayment: (p: Payment) => void;
  /** Apply many payments + folio balance recalculations in ONE atomic state update. */
  applyBulkClear: (update: BulkClearUpdate) => void;
  addCompany: (c: Company) => void;
  addReservation: (r: Reservation) => void;
  updateReservation: (id: number, partial: Partial<Reservation>) => void;
  addMenuItem: (m: MenuItem) => void;
  removeMenuItem: (id: number) => void;
  addStockItem: (s: StockItem) => void;
  updateStockItem: (id: number, partial: Partial<StockItem>) => void;
  addMovement: (m: StockMovement) => void;
  addEmployee: (e: Employee) => void;
  addAccount: (a: ChartOfAccount) => void;
  addTransaction: (t: GLTransaction) => void;
}

export const useDataStore = create<DataState>((set) => ({
  settings: loadJSON<SystemSettings>('settings', {
    hotel_name: 'Amirable Hotel & Hospitality',
    hotel_address: 'No. 3 Park Lane Street, Jiyola, Adamawa State',
    hotel_phone: '09139184899, 09121412994',
    currency: 'NAIRA',
    footer_text: 'Cheques not acceptable unless previously approved'
  }),
  categories: getCategories(),
  rooms: loadJSON<Room[]>('rooms', []),
  guests: loadJSON<Guest[]>('guests', []),
  folios: loadJSON<Folio[]>('folios', []),
  charges: loadJSON<FolioCharge[]>('folioCharges', []),
  payments: loadJSON<Payment[]>('paymentsLog', []),
  companies: loadJSON<Company[]>('companies', []),
  accounts: loadJSON<ChartOfAccount[]>('chartAccounts', []),
  reservations: loadJSON<Reservation[]>('reservations', []),
  menuItems: loadJSON<MenuItem[]>('menuItems', []),
  stockItems: loadJSON<StockItem[]>('stockItems', []),
  movements: loadJSON<StockMovement[]>('stockMovements', []),
  employees: loadJSON<Employee[]>('employees', []),
  payrollRecords: loadJSON<PayrollRecord[]>('payrollRecords', []),
  users: loadJSON<User[]>('users', []),
  rolePermissions: getRolePermissions(),
  transactions: loadJSON<GLTransaction[]>('journalEntries', []),
  nightAuditRuns: loadJSON<NightAuditRun[]>('nightAuditRuns', []),

  setSettings: (s) => set({ settings: s }),
  setCategories: (c) => set({ categories: c }),
  setRooms: (r) => set({ rooms: r }),
  setGuests: (g) => set({ guests: g }),
  setFolios: (f) => set({ folios: f }),
  setCharges: (c) => set({ charges: c }),
  setPayments: (p) => set({ payments: p }),
  setCompanies: (c) => set({ companies: c }),
  setAccounts: (a) => set({ accounts: a }),
  setReservations: (r) => set({ reservations: r }),
  setMenuItems: (m) => set({ menuItems: m }),
  setStockItems: (s) => set({ stockItems: s }),
  setMovements: (m) => set({ movements: m }),
  setEmployees: (e) => set({ employees: e }),
  setPayrollRecords: (p) => set({ payrollRecords: p }),
  setUsers: (u) => set({ users: u }),
  setRolePermissions: (r) => set({ rolePermissions: r }),
  setTransactions: (t) => set({ transactions: t }),
  setNightAuditRuns: (r) => set({ nightAuditRuns: r }),

  addRoom: (r) => set((s) => ({ rooms: [...s.rooms, r] })),
  updateRoom: (id, partial) => set((s) => ({ rooms: s.rooms.map((r) => (r.id === id ? { ...r, ...partial } : r)) })),
  removeRoom: (id) => set((s) => ({ rooms: s.rooms.filter((r) => r.id !== id) })),
  addGuest: (g) => set((s) => ({ guests: [...s.guests, g] })),
  updateGuest: (id, partial) => set((s) => ({ guests: s.guests.map((g) => (g.id === id ? { ...g, ...partial } : g)) })),
  removeGuest: (id) => set((s) => ({ guests: s.guests.filter((g) => g.id !== id) })),
  addFolio: (f) => set((s) => ({ folios: [...s.folios, f] })),
  updateFolio: (id, partial) => set((s) => ({ folios: s.folios.map((f) => (f.id === id ? { ...f, ...partial } : f)) })),
  addCharge: (c) => set((s) => ({ charges: [...s.charges, c] })),
  removeCharge: (id) => set((s) => ({ charges: s.charges.filter((c) => c.id !== id) })),
  addPayment: (p) => set((s) => ({ payments: [...s.payments, p] })),
  applyBulkClear: ({ payments: added, folioBalances }) => set((s) => {
    if (!added.length && !folioBalances.length) return s;
    const balanceMap = new Map(folioBalances.map(b => [b.id, Math.max(0, b.balance)]));
    return {
      payments: added.length ? [...s.payments, ...added] : s.payments,
      folios: balanceMap.size
        ? s.folios.map(f => balanceMap.has(f.id) ? { ...f, balance: balanceMap.get(f.id)! } : f)
        : s.folios
    };
  }),
  addCompany: (c) => set((s) => ({ companies: [...s.companies, c] })),
  addReservation: (r) => set((s) => ({ reservations: [...s.reservations, r] })),
  updateReservation: (id, partial) => set((s) => ({ reservations: s.reservations.map((r) => (r.id === id ? { ...r, ...partial } : r)) })),
  addMenuItem: (m) => set((s) => ({ menuItems: [...s.menuItems, m] })),
  removeMenuItem: (id) => set((s) => ({ menuItems: s.menuItems.filter((m) => m.id !== id) })),
  addStockItem: (s) => set((st) => ({ stockItems: [...st.stockItems, s] })),
  updateStockItem: (id, partial) => set((s) => ({ stockItems: s.stockItems.map((i) => (i.id === id ? { ...i, ...partial } : i)) })),
  addMovement: (m) => set((s) => ({ movements: [...s.movements, m] })),
  addEmployee: (e) => set((s) => ({ employees: [...s.employees, e] })),
  addAccount: (a) => set((s) => ({ accounts: [...s.accounts, a] })),
  addTransaction: (t) => set((s) => ({ transactions: [...s.transactions, t] })),
}));
