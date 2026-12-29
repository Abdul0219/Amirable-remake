export type RoomStatus = 'VACANT_CLEAN' | 'VACANT_DIRTY' | 'OCCUPIED' | 'UNAVAILABLE';

export interface RoomCategory {
  id: number;
  name: string;
  base_rate: number;
}

export interface Room {
  id: number;
  room_number: string;
  category_id: number;
  status: RoomStatus;
  rate: number;
  comment?: string;
}

export interface Guest {
  id: number;
  guest_id: string;
  designation: string;
  firstname: string;
  surname: string;
  sex: 'M' | 'F';
  address?: string;
  phone?: string;
  email?: string;
  nationality: string;
  residence_permit?: string;
  passport_no?: string;
  vehicle_number?: string;
  from_location?: string;
  to_location?: string;
  occupation?: string;
  company_name?: string;
  group_name?: string;
  send_sms?: number;
  created_at?: string;
}

export interface Folio {
  id: number;
  folio_number: string;
  guest_id: number;
  room_id: number;
  arrival_date: string;
  departure_date: string;
  nights: number;
  rate_per_night: number;
  discount_pct?: number;
  /** Fixed discount applied to EACH billed night (new check-ins). */
  discount_per_night?: number;
  /** Whole-stay fixed discount retained for legacy folios without discount_per_night. */
  discount_amount?: number;
  is_complimentary?: number;
  bill_to?: string;
  company_id?: number | null;
  notification?: string;
  bill_comment?: string;
  balance: number;
  total_charges?: number;
  total_payments?: number;
  status: 'ACTIVE' | 'CHECKED_OUT' | 'CLOSED';
  created_at?: string;
}

export interface FolioCharge {
  id: number;
  folio_id: number;
  description: string;
  amount: number;
  charge_type: 'ROOM' | 'FOOD' | 'LAUNDRY' | 'MINIBAR' | 'PHONE' | 'REBATE' | 'DEBIT_NOTE' | 'CREDIT_NOTE' | 'OTHER';
  posted_at?: string;
  date?: string;
}

export interface Payment {
  id: number;
  folio_id: number | null;
  company_id?: number | null;
  /** Normalized guest full name for guest-level City Ledger receipts/credits. */
  guest_key?: string | null;
  amount: number;
  payment_method: string;
  payment_type: 'ADD PAYMENT' | 'REFUND' | 'DEPOSIT' | 'ADVANCE' | 'VOID' | string;
  currency?: string;
  debit_account?: string;
  credit_account?: string;
  details?: string;
  receipt_no?: string;
  confirmed_by?: string;
  voided_at?: string;
  void_reason?: string;
  voided_by?: string;
  doc_date: string;
  posted_at?: string;
}

export interface ChartOfAccount {
  id?: number;
  code: string;
  name: string;
  type?: string;
}

export interface GLTransaction {
  id: number;
  account_code: string;
  amount: number;
  description: string;
  debit?: string;
  credit?: string;
  transaction_date: string;
}

export interface ShiftReport {
  id: number;
  report_date: string;
  cash_total: number;
  pos_total: number;
  transfer_total: number;
  cheque_total: number;
  total_transactions: number;
  closed_by: string;
}

export interface Reservation {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  arrival: string;
  departure: string;
  category_id: number;
  group_name?: string;
  status: 'Confirmed' | 'Waitlisted' | 'Cancelled' | 'Checked In';
  requests?: string;
  folio_id?: number;
}

export interface MenuItem {
  id: number;
  category: string;
  name: string;
  price: number;
}

export interface StockItem {
  id: number;
  name: string;
  category: string;
  quantity: number;
  unit_cost: number;
  reorder_level: number;
}

export interface StockMovement {
  id: number;
  item_id: number;
  type: 'IN' | 'OUT';
  qty: number;
  destination?: string;
  notes?: string;
  date: string;
}

export interface Employee {
  id: number;
  name: string;
  position: string;
  department: string;
  phone?: string;
  status: 'Active' | 'Inactive';
  salary?: number;
  allowance?: number;
  tax_rate?: number;
  bank_name?: string;
  account_number?: string;
}

export interface PayrollRecord {
  id: number;
  employee_id: number;
  employee_name: string;
  period: string;
  gross_pay: number;
  allowance: number;
  deductions: number;
  net_pay: number;
  processed_at: string;
  status: 'PAID' | 'PENDING';
}

export interface User {
  id: number;
  username: string;
  /** Salted PBKDF2-SHA256 hash (pbkdf2_sha256$iterations$salt$hash). Never plaintext. */
  passwordHash: string;
  fullname: string;
  role: 'Admin' | 'Manager' | 'Front Desk' | 'Accountant' | string;
  status: 'Active' | 'Disabled';
  failedAttempts: number;
  lockedUntil?: string;
  mustChangePassword?: boolean;
  createdAt?: string;
  lastLogin?: string;
}

export interface Company {
  id: number;
  name: string;
  contact?: string;
  phone?: string;
  balance?: number;
}

export interface CityLedgerEntry {
  id: number;
  name: string;
  contact?: string;
  phone?: string;
  balance: number;
  folio_ref?: string;
  date?: string;
  source?: string;
  room_number?: string;
}

export interface CleaningLog {
  id?: number;
  roomId: number;
  roomNumber: string;
  itemsCleaned: string;
  damages: string;
  staff: string;
  notes: string;
  date: string;
}

export interface ShiftClosing {
  id: number;
  closedAt: string;
  closedBy: string;
  shiftDate: string;
  /** Snapshot of collections since the previous closing, by payment method. */
  byMethod: Record<string, number>;
  total: number;
  countedCash: number;
  variance: number;
  notes: string;
}

export interface SystemSettings {
  hotel_name: string;
  hotel_address: string;
  hotel_phone: string;
  currency: string;
  footer_text: string;
  /** Daily sequential receipt counters, persisted inside settings. */
  receiptCounters?: Record<string, number>;
  /** Immutable history of cashier shift reconciliations. */
  shiftClosings?: ShiftClosing[];
  /** Timestamp of the most recent server/native safety backup. */
  lastBackupAt?: string;
}

export interface RolePermissions {
  [role: string]: string[];
}

export interface NightAuditEntry {
  folioId: number;
  roomId: number;
  amount: number;
}

/** Immutable record of a day-end audit run; never deleted, only reversed. */
export interface NightAuditRun {
  id: number;
  auditDate: string;
  status: 'POSTED' | 'REVERSED';
  actor: string;
  roomsCharged: number;
  totalPosted: number;
  entries: NightAuditEntry[];
  createdAt: string;
  reversedAt?: string;
  reversedBy?: string;
}
