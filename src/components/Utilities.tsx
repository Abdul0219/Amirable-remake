import React, { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Settings, Shield, UserCheck, Database, Download, Upload, Plus, Trash2, RotateCcw, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { RolePermissions } from '../types';
import { saveJSON, saveRolePermissions, DEFAULT_PERMISSIONS_MATRIX, getNationalities, getDesignations, getDepartments, getPOSCategories, getStockCategories, getPaymentMethods, getPaymentDetails, getBillToOptions, getSexOptions, getCleaningItems, getRoles, exportToCSV, todayStr, isTauri } from '../lib/storage';
import { requestConfirm, requestPrompt } from '../lib/dialogs';
import { hashPassword, validatePasswordPolicy } from '../lib/crypto';
import { validateBackup, previewRestore, buildBackupSnapshot, type BackupEnvelope } from '../lib/backup';
import { nextId } from '../lib/ids';
import { downloadAppLog } from '../lib/logger';
import {
  downloadCurrentBackup, createAutoBackupBeforeRestore, createNativeDbBackup,
  applyBackupSnapshot, readBackupStatus, runScheduledBackupCheck, type BackupStatus
} from '../lib/backupIO';
import { isServerMode } from '../lib/transport';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { Card, ModalShell } from './ui';

interface UtilitiesProps {
  viewMode: 'file-maintenance' | 'user-management' | 'role-settings' | 'system-settings' | 'export-data' | 'about-app' | 'about';
  onResetApp: () => void;
  onResetFinances: () => void;
}

const PERMISSION_CATALOG: { key: string; label: string; group: string }[] = [
  { key: 'whitney-board', label: 'Whitney Board', group: 'Front Desk' },
  { key: 'checkout-page', label: 'Check Out & Settlement', group: 'Front Desk' },
  { key: 'guest-list', label: 'Guest List', group: 'Front Desk' },
  { key: 'guest-checks', label: 'Guest Checks / Folios', group: 'Front Desk' },
  { key: 'company-payments', label: 'Corporate Payments', group: 'Front Desk' },
  { key: 'account-status', label: 'Guest Statements', group: 'Front Desk' },
  { key: 'room-transfer-page', label: 'Room Transfer', group: 'Front Desk' },
  { key: 'new-reservation', label: 'New Reservation', group: 'Front Desk' },
  { key: 'reservation-list', label: 'Reservation List', group: 'Front Desk' },
  { key: 'room-data', label: 'Room Data', group: 'Front Desk' },
  { key: 'pos', label: 'Point of Sale (POS)', group: 'Front Desk' },
  { key: 'sales-report', label: 'Sales Report', group: 'Reports' },
  { key: 'shift-report', label: 'Shift Report', group: 'Reports' },
  { key: 'occupancy', label: 'Occupancy', group: 'Reports' },
  { key: 'night-audit', label: 'Night Audit', group: 'Operations' },
  { key: 'menu-items', label: 'Menu Items', group: 'Operations' },
  { key: 'stock-items', label: 'Stock Items', group: 'Operations' },
  { key: 'stock-movement', label: 'Stock Movement', group: 'Operations' },
  { key: 'chart-accounts', label: 'Chart of Accounts', group: 'Accounting' },
  { key: 'journal-entries', label: 'Journal Entries', group: 'Accounting' },
  { key: 'city-ledger', label: 'City Ledger', group: 'Accounting' },
  { key: 'transfer-void-guest', label: 'Transfer / Void Guest Check', group: 'Accounting' },
  { key: 'transfer-void-group', label: 'Transfer / Void Group Trans.', group: 'Accounting' },
  { key: 'room-rebate', label: 'Room Rebate', group: 'Accounting' },
  { key: 'debit-credit-notes', label: 'Debit / Credit Notes', group: 'Accounting' },
  { key: 'employees', label: 'Employees', group: 'HR & Payroll' },
  { key: 'process-payroll', label: 'Process Payroll', group: 'HR & Payroll' },
  { key: 'file-maintenance', label: 'File Maintenance (Master Data)', group: 'Administration' },
  { key: 'user-management', label: 'User Management', group: 'Administration' },
  { key: 'system-settings', label: 'System Settings', group: 'Administration' },
  { key: 'role-settings', label: 'Role Settings', group: 'Administration' },
  { key: 'export-data', label: 'Backup, Restore & Data Export', group: 'Administration' },
  { key: 'about-app', label: 'About Amirable HM', group: 'Administration' }
];

export const Utilities: React.FC<UtilitiesProps> = ({
  viewMode,
  onResetApp,
  onResetFinances,
}) => {
  const settings = useDataStore(s => s.settings);
  const users = useDataStore(s => s.users);
  const rolePermissions = useDataStore(s => s.rolePermissions);
  const categories = useDataStore(s => s.categories);
  const currentUser = useAuthStore(s => s.currentUser);
  const showToast = useUIStore(s => s.showToast);
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [restoreCandidate, setRestoreCandidate] = useState<{
    envelope: Partial<BackupEnvelope>;
    snapshot: Record<string, unknown>;
    migratedFrom: number | null;
  } | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (viewMode !== 'export-data') return;
    let alive = true;
    void runScheduledBackupCheck().then(s => { if (alive) setBackupStatus(s); });
    return () => { alive = false; };
  }, [viewMode]);
  // useShallow keeps this multi-field snapshot referentially stable; without it
  // Zustand v5's useSyncExternalStore loops with "Maximum update depth exceeded".
  const allAppData = useDataStore(useShallow(s => ({
    rooms: s.rooms,
    categories: s.categories,
    guests: s.guests,
    folios: s.folios,
    charges: s.charges,
    payments: s.payments,
    companies: s.companies,
    accounts: s.accounts,
    reservations: s.reservations,
    menuItems: s.menuItems,
    stockItems: s.stockItems,
    movements: s.movements,
    employees: s.employees,
    users: s.users,
    settings: s.settings,
    rolePermissions: s.rolePermissions
  })));

  // System Settings Form
  const [hotelName, setHotelName] = useState(settings.hotel_name || '');
  const [address, setAddress] = useState(settings.hotel_address || '');
  const [phone, setPhone] = useState(settings.hotel_phone || '');
  const [currency, setCurrency] = useState(settings.currency || 'NAIRA');
  const [footerText, setFooterText] = useState(settings.footer_text || '');

  // Master Data Editor State
  const [activeMasterTable, setActiveMasterTable] = useState<string>('nationalities');
  const [masterVersion, setMasterVersion] = useState(0);

  // New User Form State
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newFullname, setNewFullname] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('Front Desk');

  // Role Settings State
  const [draftPermissions, setDraftPermissions] = useState<RolePermissions>(() => {
    const clone: RolePermissions = {};
    const roles = getRoles();
    roles.forEach(r => {
      clone[r] = [...(rolePermissions[r] || [])];
    });
    return clone;
  });

  const isAdmin = currentUser?.role === 'Admin';

  const handleSaveSystemSettings = (e: React.FormEvent) => {
    e.preventDefault();
    useDataStore.getState().setSettings({
      hotel_name: hotelName.trim(),
      hotel_address: address.trim(),
      hotel_phone: phone.trim(),
      currency,
      footer_text: footerText.trim()
    });
    showToast('System settings saved.', 'success');
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newFullname.trim() || !newPassword.trim()) {
      showToast('All fields are required.', 'error');
      return;
    }

    const policyError = validatePasswordPolicy(newPassword);
    if (policyError) {
      showToast(policyError, 'error');
      return;
    }

    let passwordHash: string;
    try {
      passwordHash = await hashPassword(newPassword);
    } catch {
      showToast('Unable to secure password. Please try again.', 'error');
      return;
    }

    const newUser: any = {
      id: nextId(),
      username: newUsername.trim(),
      passwordHash,
      fullname: newFullname.trim(),
      role: newRole,
      status: 'Active',
      failedAttempts: 0,
      lockedUntil: undefined,
      mustChangePassword: true,
      createdAt: new Date().toISOString()
    };

    useDataStore.getState().setUsers([...users, newUser]);
    setShowAddUser(false);
    setNewUsername('');
    setNewFullname('');
    setNewPassword('');
    showToast('User created successfully.', 'success');
  };

  const toggleUserStatus = (userId: number) => {
    const updated = users.map(u => {
      if (u.id === userId) {
        return { ...u, status: u.status === 'Active' ? 'Disabled' : 'Active' } as any;
      }
      return u;
    });
    useDataStore.getState().setUsers(updated);
    showToast('Users list updated.', 'success');
  };

  const resetUserLockout = async (userId: number) => {
    const newPass = await requestPrompt('Reset user password', 'Enter a new password (min 8 chars, letters and numbers) for this user.', {
      label: 'New password',
      inputType: 'password',
      confirmLabel: 'Reset password'
    });
    if (!newPass) return;
    const policyError = validatePasswordPolicy(newPass);
    if (policyError) {
      showToast(policyError, 'error');
      return;
    }

    let passwordHash: string;
    try {
      passwordHash = await hashPassword(newPass);
    } catch {
      showToast('Unable to secure password. Please try again.', 'error');
      return;
    }

    const updated = users.map(u => {
      if (u.id === userId) {
        return {
          ...u,
          passwordHash,
          failedAttempts: 0,
          lockedUntil: undefined,
          mustChangePassword: true
        } as any;
      }
      return u;
    });
    useDataStore.getState().setUsers(updated);
    showToast('User password reset successfully.', 'success');
  };

  const togglePermission = (role: string, perm: string) => {
    setDraftPermissions(prev => {
      const current = prev[role] || [];
      const updated = current.includes(perm)
        ? current.filter(p => p !== perm)
        : [...current, perm];
      return { ...prev, [role]: updated };
    });
  };

  const setRoleAll = (role: string, enabled: boolean) => {
    setDraftPermissions(prev => ({
      ...prev,
      [role]: enabled ? PERMISSION_CATALOG.map(p => p.key) : []
    }));
  };

  const handleSaveRolePermissions = () => {
    useDataStore.getState().setRolePermissions(draftPermissions);
    saveRolePermissions(draftPermissions);
    showToast('Role permissions updated successfully.', 'success');
  };

  const handleResetRolePermissions = async () => {
    const ok = await requestConfirm(
      'Reset role permissions?',
      'All roles will be reset to the default permission matrix.',
      { confirmLabel: 'Reset', tone: 'danger' }
    );
    if (!ok) return;
    const defaults = JSON.parse(JSON.stringify(DEFAULT_PERMISSIONS_MATRIX));
    setDraftPermissions(defaults);
    useDataStore.getState().setRolePermissions(defaults);
    saveRolePermissions(defaults);
    showToast('Role permissions reset to defaults.', 'success');
  };

  // Export versioned JSON Backup (all 20 state sections + schema metadata)
  const handleExportJSON = () => {
    downloadCurrentBackup();
    const d = useDataStore.getState();
    d.setSettings({ ...d.settings, lastBackupAt: new Date().toISOString() });
    showToast('Complete backup exported.', 'success');
  };

  // On-demand native SQLite / server safety backup
  const handleNativeBackup = async () => {
    try {
      const path = await createNativeDbBackup();
      if (path) showToast(`Database safety backup saved to: ${path}`, 'success');
      setBackupStatus(await readBackupStatus());
    } catch (err) {
      showToast('Could not create database backup.', 'error');
    }
  };

  // Import JSON Backup: validate, show an exact per-section preview, then restore atomically
  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = ev => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(ev.target?.result as string);
      } catch {
        showToast('Invalid JSON backup file.', 'error');
        return;
      }

      const check = validateBackup(parsed);
      if (check.ok === false) {
        showToast(check.error, 'error');
        return;
      }

      const envelope = (parsed && typeof parsed === 'object' ? parsed : {}) as Partial<BackupEnvelope>;
      setRestoreCandidate({ envelope, snapshot: check.snapshot, migratedFrom: check.migratedFrom });
    };
    reader.readAsText(file);
  };

  const confirmRestore = async () => {
    if (!restoreCandidate) return;
    setRestoring(true);
    try {
      const safetyPath = await createAutoBackupBeforeRestore();
      const count = await applyBackupSnapshot(restoreCandidate.snapshot);
      const note = restoreCandidate.migratedFrom !== null
        ? ` (migrated from legacy schema ${restoreCandidate.migratedFrom})`
        : '';
      const safetyNote = safetyPath ? ` Safety backup: ${safetyPath}` : '';
      setRestoreCandidate(null);
      showToast(`Backup restored: ${count} sections${note}.${safetyNote}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not restore backup.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const restorePreview = restoreCandidate
    ? previewRestore(
        buildBackupSnapshot(useDataStore.getState(), !useAuthStore.getState().isFirstRun).data,
        restoreCandidate.snapshot,
        restoreCandidate.envelope
      )
    : null;

  // File Maintenance List Master Data Editor
  const getMasterDataList = (table: string): string[] => {
    if (table === 'nationalities') return getNationalities();
    if (table === 'designations') return getDesignations();
    if (table === 'departments') return getDepartments();
    if (table === 'posCategories') return getPOSCategories();
    if (table === 'stockCategories') return getStockCategories();
    if (table === 'paymentMethods') return getPaymentMethods();
    if (table === 'paymentDetails') return getPaymentDetails();
    if (table === 'billToOptions') return getBillToOptions();
    if (table === 'sexOptions') return getSexOptions();
    if (table === 'cleaningItems') return getCleaningItems();
    if (table === 'roles') return getRoles();
    return [];
  };

  const addMasterDataItem = async (table: string) => {
    const val = await requestPrompt('Add master data item', `Enter the new item to add to "${table}".`, {
      label: 'Item name',
      placeholder: 'e.g. Cash',
      confirmLabel: 'Add item'
    });
    if (!val || !val.trim()) return;
    const current = getMasterDataList(table);
    const updated = [...current, val.trim()];
    saveJSON(table, updated);
    setMasterVersion(v => v + 1);
  };

  const deleteMasterDataItem = async (table: string, idx: number) => {
    const ok = await requestConfirm('Delete this item?', 'This will remove the item from the selected list.', { confirmLabel: 'Delete', tone: 'danger' });
    if (!ok) return;
    const current = getMasterDataList(table);
    current.splice(idx, 1);
    saveJSON(table, current);
    setMasterVersion(v => v + 1);
  };

  if (viewMode === 'system-settings') {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-beige-light)] pb-3">
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Settings className="w-6 h-6 text-[color:var(--gold)]" />
            System Settings
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Hotel profile, tax percentages, and default receipt policy</p>
        </div>

        <form onSubmit={handleSaveSystemSettings} className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-hotel-organization-name-0">Hotel / Organization Name *</label>
              <input id="utilities-hotel-organization-name-0"
                type="text"
                value={hotelName}
                onChange={e => setHotelName(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded font-bold text-[color:var(--brand)]"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-phone-number-s-1">Phone Number(s)</label>
              <input id="utilities-phone-number-s-1"
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-hotel-physical-address-2">Hotel Physical Address</label>
              <input id="utilities-hotel-physical-address-2"
                type="text"
                value={address}
                onChange={e => setAddress(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-operating-currency-3">Operating Currency</label>
              <select id="utilities-operating-currency-3"
                value={currency}
                onChange={e => setCurrency(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              >
                <option value="NAIRA">NAIRA (₦)</option>
                <option value="USD">US DOLLAR ($)</option>
                <option value="GBP">POUND STERLING (£)</option>
                <option value="EUR">EURO (€)</option>
                <option value="CFA">CFA FRANC</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-receipt-footer-policy-text-4">Receipt Footer Policy Text</label>
              <textarea id="utilities-receipt-footer-policy-text-4"
                rows={2}
                value={footerText}
                onChange={e => setFooterText(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
          </div>

          <div className="flex justify-end pt-3">
            <button
              type="submit"
              className="px-6 py-2.5 bg-[color:var(--brand)] text-white font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
            >
              SAVE SETTINGS
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (viewMode === 'file-maintenance') {
    const currentList = getMasterDataList(activeMasterTable);
    const MASTER_TABLES = [
      { id: 'nationalities', label: 'Nationalities' },
      { id: 'designations', label: 'Designations' },
      { id: 'departments', label: 'Departments' },
      { id: 'posCategories', label: 'POS Categories' },
      { id: 'stockCategories', label: 'Stock Categories' },
      { id: 'paymentMethods', label: 'Payment Methods' },
      { id: 'paymentDetails', label: 'Payment Details' },
      { id: 'billToOptions', label: 'Bill To Options' },
      { id: 'sexOptions', label: 'Sex Options' },
      { id: 'cleaningItems', label: 'Cleaning Items' },
      { id: 'roles', label: 'Roles' }
    ];

    return (
      <div className="p-6 max-w-5xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-beige-light)] pb-3">
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Database className="w-6 h-6 text-[color:var(--gold)]" />
            File Maintenance (Master Lookup Data)
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Admin-configurable lookup tables and system drop-down options</p>
        </div>

        {/* Master Data Tabs */}
        <div className="flex flex-wrap gap-1 bg-[color:var(--border-beige-light)] p-1.5 rounded border border-[color:var(--border-beige-mid)]">
          {MASTER_TABLES.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveMasterTable(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                activeMasterTable === t.id ? 'bg-[color:var(--brand)] text-white shadow' : 'text-gray-700 hover:bg-white/60'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* List Editor Table */}
        <div className="bg-white rounded-lg border border-[color:var(--border-beige)] p-5 shadow-sm space-y-3">
          <div className="flex justify-between items-center border-b pb-2">
            <h3 className="font-bold text-xs text-[color:var(--brand)] uppercase">
              {MASTER_TABLES.find(t => t.id === activeMasterTable)?.label} Directory
            </h3>
            {isAdmin && (
              <button
                type="button"
                onClick={() => addMasterDataItem(activeMasterTable)}
                className="flex items-center gap-1 px-3 py-1.5 bg-[color:var(--green)] text-white text-xs font-bold rounded hover:bg-[color:var(--green-dark)]"
              >
                <Plus className="w-4 h-4" />
                Add Item
              </button>
            )}
          </div>

          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-2.5">#</th>
                <th className="p-2.5">Option Name</th>
                {isAdmin && <th className="p-2.5 text-center">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {currentList.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-gray-500">
                    No options created for this master list.
                  </td>
                </tr>
              ) : (
                currentList.map((item, idx) => (
                  <tr key={idx} className="hover:bg-[color:var(--surface-cream)]">
                    <td className="p-2.5 font-mono text-gray-500">{idx + 1}</td>
                    <td className="p-2.5 font-semibold text-[color:var(--brand)]">{item}</td>
                    {isAdmin && (
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => deleteMasterDataItem(activeMasterTable, idx)}
                           className="p-1 bg-[color:var(--red)] text-white rounded hover:bg-[color:var(--red-dark)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (viewMode === 'user-management') {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-6">
        <div className="flex justify-between items-center border-b border-[color:var(--border-beige-light)] pb-3">
          <div>
            <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
              <UserCheck className="w-6 h-6 text-[color:var(--gold)]" />
              User Management & Security
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">Manage operator accounts, roles, and password lockouts</p>
          </div>

          {isAdmin && (
            <button
              onClick={() => setShowAddUser(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--green)] text-white text-xs font-bold rounded shadow hover:bg-[color:var(--green-dark)]"
            >
              <Plus className="w-4 h-4" />
              CREATE USER ACCOUNT
            </button>
          )}
        </div>

        {/* Users Roster */}
        <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm max-h-[65vh] overflow-auto">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-3">Username</th>
                <th className="p-3">Full Name</th>
                <th className="p-3">Role</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Failed Logins</th>
                {isAdmin && <th className="p-3 text-center">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map(u => (
                <tr key={u.id} className="hover:bg-[color:var(--surface-cream)]">
                  <td className="p-3 font-bold font-mono text-[color:var(--brand)]">{u.username}</td>
                  <td className="p-3 font-medium">{u.fullname}</td>
                  <td className="p-3">{u.role}</td>
                  <td className="p-3 text-center">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${
                        u.status === 'Active' ? 'bg-[color:var(--surface-cream)] text-[color:var(--green)]' : 'bg-[color:var(--surface-cream)] text-[color:var(--red)]'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="p-3 text-center font-bold">{u.failedAttempts || 0} / 5</td>
                  {isAdmin && (
                    <td className="p-3 text-center">
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => toggleUserStatus(u.id)}
                          className={`px-2.5 py-1 rounded text-xs font-bold text-white ${
                            u.status === 'Active' ? 'bg-[color:var(--red)] hover:bg-[color:var(--red-dark)]' : 'bg-[color:var(--green)] hover:bg-[color:var(--green-dark)]'
                          }`}
                        >
                          {u.status === 'Active' ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          onClick={() => resetUserLockout(u.id)}
                          className="px-2.5 py-1 bg-[color:var(--gold)] text-white rounded text-xs font-bold hover:bg-[color:var(--gold-dark)]"
                        >
                          Reset Pass
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Add User Modal */}
        {showAddUser && (
          <div className="overlay-scroll desktop-scrollbar fixed inset-0 bg-black/60 z-[1000] flex items-center justify-center p-4">
            <div className="bg-white rounded-lg shadow-2xl max-w-md w-full p-6 border border-[color:var(--gold)]">
              <h3 className="font-serif font-bold text-base text-[color:var(--brand)] border-b pb-2 mb-4">
                Create New User Account
              </h3>

              <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-username-5">Username *</label>
                  <input id="utilities-username-5"
                    type="text"
                    value={newUsername}
                    onChange={e => setNewUsername(e.target.value)}
                    placeholder="e.g. A.Adam"
                    className="w-full p-2 border border-gray-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-full-name-6">Full Name *</label>
                  <input id="utilities-full-name-6"
                    type="text"
                    value={newFullname}
                    onChange={e => setNewFullname(e.target.value)}
                    placeholder="e.g. Adam Administrator"
                    className="w-full p-2 border border-gray-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-password-7">Password *</label>
                  <input id="utilities-password-7"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="8+ chars, letters & numbers"
                    className="w-full p-2 border border-gray-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="utilities-assign-role-8">Assign Role</label>
                  <select id="utilities-assign-role-8"
                    value={newRole}
                    onChange={e => setNewRole(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded"
                  >
                    <option value="Admin">Admin</option>
                    <option value="Manager">Manager</option>
                    <option value="Front Desk">Front Desk</option>
                    <option value="Accountant">Accountant</option>
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setShowAddUser(false)}
                    className="px-4 py-2 border rounded text-gray-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[color:var(--brand)] text-white font-bold rounded hover:bg-[color:var(--brand-dark)]"
                  >
                    CREATE USER
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (viewMode === 'role-settings') {
    const groups = [...new Set(PERMISSION_CATALOG.map(p => p.group))];
    const roles = getRoles();

    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap justify-between items-center border-b border-[color:var(--border-beige-light)] pb-3 gap-2">
          <div>
            <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
              <Shield className="w-6 h-6 text-[color:var(--gold)]" />
              Role Settings & Permissions
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">Control which modules and actions each role can access</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleResetRolePermissions}
              className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--surface-cream-2)] hover:bg-[color:var(--surface-cream)] text-gray-800 text-xs font-bold rounded shadow"
            >
              <RotateCcw className="w-4 h-4" />
              RESET TO DEFAULTS
            </button>
            <button
              onClick={handleSaveRolePermissions}
              className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-bold rounded shadow"
            >
              <Upload className="w-4 h-4" />
              SAVE CHANGES
            </button>
          </div>
        </div>

        <p className="text-xs text-[color:var(--gold-dark)] bg-[color:var(--surface-cream)] border border-[color:var(--gold)] rounded p-3">
          <AlertTriangle className="w-4 h-4 inline mr-1 -mt-0.5" />
          Permissions take effect immediately after saving. Keep at least one Administrator role enabled with full access to avoid locking yourself out.
        </p>

        <div className="space-y-6">
          {roles.map(role => {
            const rolePerms = draftPermissions[role] || [];
            const roleCatalog = PERMISSION_CATALOG;
            return (
              <div key={role} className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden">
                <div className="flex flex-wrap justify-between items-center bg-[color:var(--brand)] text-white px-4 py-2.5">
                  <h3 className="font-serif font-bold text-sm flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[color:var(--gold)]" />
                    {role}
                    <span className="text-xs font-semibold bg-white/15 rounded px-2 py-0.5">
                      {rolePerms.length} / {roleCatalog.length} permissions
                    </span>
                  </h3>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setRoleAll(role, true)}
                      className="text-xs px-2.5 py-1 bg-white/15 hover:bg-white/25 rounded font-bold"
                    >
                      Grant All
                    </button>
                    <button
                      onClick={() => setRoleAll(role, false)}
                      className="text-xs px-2.5 py-1 bg-white/15 hover:bg-white/25 rounded font-bold"
                    >
                      Revoke All
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  {groups.map(group => {
                    const perms = roleCatalog.filter(p => p.group === group);
                    return (
                      <div key={group}>
                        <h4 className="text-xs font-bold text-[color:var(--brand)] uppercase tracking-wide border-b border-gray-100 pb-1 mb-2">
                          {group}
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1.5">
                          {perms.map(p => {
                            const checked = rolePerms.includes(p.key);
                            return (
                              <label
                                key={p.key}
                                className="flex items-center gap-2 text-xs cursor-pointer hover:bg-[color:var(--surface-cream)] rounded px-1.5 py-1 select-none"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePermission(role, p.key)}
                                  className="rounded text-[color:var(--brand)]"
                                />
                                <span className={checked ? 'font-medium text-gray-900' : 'text-gray-500'}>{p.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={handleSaveRolePermissions}
            className="flex items-center gap-1.5 px-6 py-2 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-bold rounded shadow"
          >
            <Upload className="w-4 h-4" />
            SAVE ROLE PERMISSIONS
          </button>
        </div>
      </div>
    );
  }

  if (viewMode === 'about-app' || viewMode === 'about') {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-beige-light)] pb-3">
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Download className="w-6 h-6 text-[color:var(--blue-accent)]" />
            About Amirable Hotel &amp; Hospitality
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Offline-first hotel &amp; hospitality management system</p>
        </div>

        <div className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-6">
          <div className="flex items-center gap-4 bg-slate-900 text-white p-4 rounded-lg">
            <img
              src="/logo.jpg"
              alt="Amirable Corporate Logo"
              className="h-16 w-auto object-contain bg-white rounded p-1 shrink-0"
            />
            <div>
              <h2 className="font-bold text-base text-[color:var(--brand-light)] uppercase">
                {settings.hotel_name || 'AMIRABLE HOTEL & HOSPITALITY'}
              </h2>
              <p className="text-xs text-slate-300">Offline-First Hotel Management System</p>
              <p className="text-xs text-slate-400 mt-1">Runs entirely on this computer — no internet connection required.</p>
            </div>
          </div>

          <div className="space-y-3 text-xs text-gray-700">
            <h3 className="font-bold text-sm text-[color:var(--brand)] border-b pb-1">About this application</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Offline-First:</strong> All data is stored locally on this machine and works without an internet connection.</li>
              <li><strong>Local Persistence:</strong> Room statuses, guest check-ins, folios, sales, and inventory are saved to local storage.</li>
              <li><strong>SQLite Backend:</strong> On the Windows desktop build, data is mirrored to an embedded SQLite database.</li>
              <li><strong>Whitney Board Matrix:</strong> Click any room to check in guests or view live statements.</li>
              <li><strong>JSON Backup:</strong> Versioned full-database snapshot backup and restore via the Backup &amp; Restore page.</li>
              <li><strong>Single Workstation:</strong> Designed for one dedicated local PC. Do not place the database on a network share or run it on multiple machines.</li>
            </ul>
            <div className="pt-2">
              <button
                onClick={downloadAppLog}
                className="px-4 py-2 border border-[color:var(--border-beige-mid)] rounded font-semibold text-gray-700 hover:bg-[color:var(--surface-cream)] flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                Download Diagnostic Log
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Backup & Restore View
  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Database className="w-6 h-6 text-[color:var(--gold)]" />
          Backup, Restore & Data Export
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Versioned JSON backups, CSV data exports, and system reset</p>
      </div>

      {!isServerMode() && (
        <div className="bg-amber-50 border border-amber-300 rounded p-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Single-workstation use only.</strong> Keep the database on this PC's local drive and export daily backups to an external drive.
            Do not copy the database to a network share, cloud-sync folder, or second computer — concurrent access will corrupt data. See <code>docs/DEPLOYMENT.md</code>.
          </span>
        </div>
      )}

      {/* Scheduled / rolling backup status */}
      <Card className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--border-subtle)] pb-2">
          <h3 className="font-bold text-sm text-[color:var(--text-primary)] flex items-center gap-2">
            <Database className="w-4 h-4 text-[color:var(--accent)]" />
            Automatic Backup Status
          </h3>
          <button
            type="button"
            onClick={async () => setBackupStatus(await readBackupStatus())}
            className="ui-btn-ghost !py-1 !px-2 !text-[11px]"
          >
            Refresh status
          </button>
        </div>
        {backupStatus ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                backupStatus.scheduled
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}>
                {backupStatus.scheduled ? `Scheduled every ${backupStatus.intervalHours}h` : 'Manual backups only'}
              </span>
              {backupStatus.lastBackupAt && (
                <span className="text-[11px] text-[color:var(--text-secondary)]">
                  Last safety copy: {new Date(backupStatus.lastBackupAt).toLocaleString()}
                </span>
              )}
              {backupStatus.nextBackupAt && (
                <span className="text-[11px] text-[color:var(--text-tertiary)]">
                  Next: {new Date(backupStatus.nextBackupAt).toLocaleString()}
                </span>
              )}
            </div>
            <p className="text-[color:var(--text-secondary)]">{backupStatus.detail}</p>
            {backupStatus.files.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-left text-[color:var(--text-tertiary)]">
                      <th className="py-1 pr-3">Rolling copy</th>
                      <th className="py-1 pr-3">Size</th>
                      <th className="py-1">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backupStatus.files.map(f => (
                      <tr key={f.name} className="border-t border-[color:var(--border-subtle)]">
                        <td className="py-1 pr-3 font-mono">{f.name}</td>
                        <td className="py-1 pr-3">{(f.size / 1024).toFixed(1)} KB</td>
                        <td className="py-1">{new Date(f.modifiedAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <p className="text-[color:var(--text-tertiary)]">Checking backup status…</p>
        )}
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Full JSON Snapshot */}
        <Card className="space-y-3 text-xs">
          <h3 className="font-bold text-sm text-[color:var(--text-primary)] flex items-center gap-2 border-b border-[color:var(--border-subtle)] pb-2">
            <Download className="w-4 h-4 text-[color:var(--accent)]" />
            Complete Database Backup (JSON)
          </h3>
          <p className="text-[color:var(--text-secondary)]">
            Export a versioned, standalone JSON backup containing every state section — rooms, folios, charges, payments, inventory, master lists, permissions, and user accounts.
          </p>
          <button
            onClick={handleExportJSON}
            className="w-full py-2.5 ui-btn-primary flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            EXPORT COMPLETE BACKUP (JSON)
          </button>
          {(isTauri() || isServerMode()) && (
            <button
              onClick={handleNativeBackup}
              className="w-full py-2 ui-btn-secondary flex items-center justify-center gap-2"
            >
              <Database className="w-4 h-4" />
              Create SQLite Safety Copy Now
            </button>
          )}
        </Card>

        {/* Restore Backup */}
        <Card className="space-y-3 text-xs">
          <h3 className="font-bold text-sm text-[color:var(--text-primary)] flex items-center gap-2 border-b border-[color:var(--border-subtle)] pb-2">
            <Upload className="w-4 h-4 text-[color:var(--green)]" />
            Restore Database Snapshot
          </h3>
          <p className="text-[color:var(--text-secondary)]">
            Restore a previously exported JSON backup file to populate this machine with branch data.
          </p>
          <label className="w-full py-2.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white font-semibold rounded-[var(--radius-sm)] flex items-center justify-center gap-2 cursor-pointer transition-colors">
            <Upload className="w-4 h-4" />
            Import JSON Backup File
            <input type="file" accept=".json" onChange={handleImportJSON} className="hidden" />
          </label>
        </Card>
      </div>

      {/* CSV Export Options */}
      <Card className="space-y-4 text-xs">
        <h3 className="font-bold text-sm text-[color:var(--text-primary)] flex items-center gap-2 border-b border-[color:var(--border-subtle)] pb-2">
          <FileSpreadsheet className="w-4 h-4 text-[color:var(--accent)]" />
          CSV Table Data Exports (PapaParse)
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Export Guests CSV', file: `Guests_Export_${todayStr()}.csv`, rows: allAppData.guests || [] },
            { label: 'Export Folios CSV', file: `Folios_Export_${todayStr()}.csv`, rows: allAppData.folios || [] },
            { label: 'Export Charges CSV', file: `Charges_Export_${todayStr()}.csv`, rows: allAppData.charges || [] },
            { label: 'Export Payments CSV', file: `Payments_Export_${todayStr()}.csv`, rows: allAppData.payments || [] },
          ].map(item => (
            <button
              key={item.label}
              onClick={() => exportToCSV(item.file, item.rows)}
              className="p-3 ui-btn-secondary font-semibold text-center"
            >
              {item.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Danger Zone */}
      {isAdmin && (
        <Card className="space-y-4 text-xs !border-[color:var(--red)]">
          <h3 className="font-bold text-sm text-[color:var(--red)] flex items-center gap-2 border-b border-[color:var(--red)] pb-2">
            <AlertTriangle className="w-5 h-5 text-[color:var(--red)]" />
            Administrative Danger Zone
          </h3>

          <div className="flex flex-col sm:flex-row gap-4">
            <button
              onClick={onResetFinances}
              className="flex-1 py-2.5 bg-[color:var(--gold)] hover:bg-[color:var(--gold-dark)] text-white font-semibold rounded-[var(--radius-sm)] shadow-xs text-center transition-colors"
            >
              Reset Financial Transactions
            </button>
            <button
              onClick={onResetApp}
              className="flex-1 py-2.5 ui-btn-danger text-center"
            >
              Reset Entire System & Wipe All Data
            </button>
          </div>
        </Card>
      )}

      {/* Restore Preview modal — shows exact per-section differences before applying */}
      {restoreCandidate && restorePreview && (
        <ModalShell
          title="Restore Preview"
          subtitle="Review what this backup will change before applying it."
          icon={<Upload className="w-4 h-4" />}
          onClose={() => setRestoreCandidate(null)}
          maxWidthClass="max-w-2xl"
          footer={
            <>
              <button type="button" className="ui-btn-secondary" onClick={() => setRestoreCandidate(null)} disabled={restoring}>
                Cancel
              </button>
              <button type="button" className="ui-btn-danger" onClick={confirmRestore} disabled={restoring}>
                {restoring ? 'Restoring…' : 'Create safety backup & restore'}
              </button>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold">
                {restorePreview.changedCount} of {restorePreview.sections.length} sections will change
              </span>
              {restorePreview.appVersion && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1">Backup v{restorePreview.appVersion}</span>
              )}
              {restorePreview.exportedAt && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1">
                  Exported {new Date(restorePreview.exportedAt).toLocaleString()}
                </span>
              )}
              {restoreCandidate.migratedFrom !== null && (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">
                  Legacy schema {restoreCandidate.migratedFrom} — will be migrated
                </span>
              )}
            </div>

            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[color:var(--border-subtle)]">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-[color:var(--surface-subtle)] text-[10px] uppercase tracking-wide text-[color:var(--text-tertiary)]">
                    <th className="px-3 py-2">Section</th>
                    <th className="px-3 py-2">Current</th>
                    <th className="px-3 py-2">After restore</th>
                    <th className="px-3 py-2">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {restorePreview.sections.map(s => (
                    <tr key={s.key} className="border-t border-[color:var(--border-subtle)]">
                      <td className="px-3 py-1.5 font-semibold">{s.label}</td>
                      <td className="px-3 py-1.5 text-[color:var(--text-secondary)]">{s.current}</td>
                      <td className="px-3 py-1.5">{s.incoming}</td>
                      <td className="px-3 py-1.5">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          s.status === 'same'
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : s.status === 'added'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : s.status === 'removed'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {s.status === 'same' ? 'Unchanged' : s.status === 'added' ? 'Added' : s.status === 'removed' ? 'Cleared' : 'Changed'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-[color:var(--text-tertiary)]">
              A rolling safety backup is created automatically before any data is replaced.
            </p>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
