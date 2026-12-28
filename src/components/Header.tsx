import React, { useEffect, useRef, useState } from 'react';
import { UserPlus, Banknote, FileCheck, Building2, UserCog, Users, BarChart, Calendar, LogOut, BedDouble, PieChart, LayoutGrid, Shield, KeyRound, Palette, Menu, X } from 'lucide-react';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { useSyncStore } from '../store/syncStore';
import { useDialogStore } from '../store/dialogStore';
import { requestConfirm } from '../lib/dialogs';
import { hasPermission as checkPermission } from '../lib/auth';
import { retryPendingSave, flushPendingSync, discardPendingSync } from '../lib/storage';
import { downloadCurrentBackup } from '../lib/backupIO';

// Global shortcuts advertised in the Process menu. Maps Ctrl+<key> to a page action.
const SHORTCUTS: Record<string, string> = {
  i: 'whitney-board', // Check In / Whitney Board
  o: 'checkout-page', // Check Out
  p: 'whitney-board', // Guest Payments
};

interface HeaderProps {}

export const Header: React.FC<HeaderProps> = () => {
  const settings = useDataStore(s => s.settings);
  const rooms = useDataStore(s => s.rooms);
  const rolePermissions = useDataStore(s => s.rolePermissions);
  const currentUser = useAuthStore(s => s.currentUser);
  const currentPage = useUIStore(s => s.currentPage);
  const setCurrentPage = useUIStore(s => s.setCurrentPage);
  const theme = useUIStore(s => s.theme);
  const setTheme = useUIStore(s => s.setTheme);
  const logout = useAuthStore(s => s.logout);
  const setShowChangePassPrompt = useAuthStore(s => s.setShowChangePassPrompt);

  const hasPermission = (perm: string): boolean => checkPermission(currentUser, rolePermissions, perm);

  const handleLogout = async () => {
    const confirmed = await requestConfirm(
      'Sign out of Amirable HM?',
      'Your locally stored hotel data will remain on this computer. You can sign back in at any time.',
      { confirmLabel: 'Sign out', tone: 'danger' }
    );
    if (!confirmed) return;
    logout();
    setCurrentPage('whitney-board');
  };

  const [activeMenu, setActiveMenu] = useState<number | null>(null);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [saveHelpOpen, setSaveHelpOpen] = useState(false);
  const [syncHelpOpen, setSyncHelpOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menubarRef = useRef<HTMLDivElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  // Close any open menus when clicking or pressing Escape outside the menu bar,
  // and handle the global keyboard shortcuts shown in the Process menu.
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menubarRef.current && !menubarRef.current.contains(target)) {
        setActiveMenu(null);
      }
      if (themeMenuRef.current && !themeMenuRef.current.contains(target)) {
        setThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveMenu(null);
        setThemeMenuOpen(false);
        setSaveHelpOpen(false);
        setSyncHelpOpen(false);
        setMobileNavOpen(false);
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.repeat) return;
      const target = SHORTCUTS[event.key.toLowerCase()];
      if (!target) return;
      // Ignore while a modal or confirm/prompt dialog is open so shortcuts never
      // change the page underneath an active workflow.
      if (useUIStore.getState().activeModal || useDialogStore.getState().request) return;
      const auth = useAuthStore.getState();
      if (!checkPermission(auth.currentUser, useDataStore.getState().rolePermissions, target)) return;
      event.preventDefault();
      setActiveMenu(null);
      setThemeMenuOpen(false);
      useUIStore.getState().setCurrentPage(target);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const openNextMenu = (current: number, delta: number) => {
    const next = current + delta;
    if (next >= 0 && next < MENUS.length) {
      setActiveMenu(next);
    }
  };

  const backendMode = useSyncStore(s => s.backendMode);
  const lastSavedAt = useSyncStore(s => s.lastSavedAt);
  const saveError = useSyncStore(s => s.saveError);
  const pendingActions = useSyncStore(s => s.pendingActions);
  const pendingSince = useSyncStore(s => s.pendingSince);
  const pendingKeys = useSyncStore(s => s.pendingKeys);
  const pendingConflict = useSyncStore(s => s.pendingConflict);

  const lastSavedLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  const THEME_OPTIONS = [
    { id: 'classic', name: 'Classic Navy' },
    { id: 'emerald', name: 'Emerald' },
    { id: 'royal', name: 'Royal Purple' },
    { id: 'crimson', name: 'Crimson' }
  ] as const;

  const stats = {
    total: rooms.length,
    occupied: rooms.filter(r => r.status === 'OCCUPIED').length,
    vacantClean: rooms.filter(r => r.status === 'VACANT_CLEAN').length,
    vacantDirty: rooms.filter(r => r.status === 'VACANT_DIRTY').length,
    unavailable: rooms.filter(r => r.status === 'UNAVAILABLE').length,
    occupancyRate: rooms.length ? Math.round((rooms.filter(r => r.status === 'OCCUPIED').length / rooms.length) * 100) : 0
  };

  const MENUS = [
    {
      label: 'Process',
      items: [
        { label: 'Check In / Whitney Board', action: 'whitney-board', shortcut: 'Ctrl+I' },
        { label: 'Check Out', action: 'checkout-page', shortcut: 'Ctrl+O' },
        { label: 'Room Transfer', action: 'room-transfer-page' },
        { label: 'Guest Payments', action: 'whitney-board', shortcut: 'Ctrl+P' },
        { sep: true },
        { label: 'Night Audit', action: 'night-audit' }
      ]
    },
    {
      label: 'Reports',
      items: [
        { label: 'Sales Report', action: 'sales-report' },
        { label: 'Shift Report', action: 'shift-report' },
        { label: 'Occupancy Report', action: 'occupancy' }
      ]
    },
    {
      label: 'Reservation',
      items: [
        { label: 'New Reservation', action: 'new-reservation' },
        { label: 'Reservation List', action: 'reservation-list' }
      ]
    },
    {
      label: 'General Ledger',
      items: [
        { label: 'Chart of Accounts', action: 'chart-accounts' },
        { label: 'Journal Entries', action: 'journal-entries' },
        { sep: true },
        { label: 'City Ledger', action: 'city-ledger' },
        { label: 'Receipts & Void / Refund', action: 'receipts' }
      ]
    },
    {
      label: 'Payroll',
      items: [
        { label: 'Employees', action: 'employees' },
        { label: 'Process Payroll', action: 'process-payroll' }
      ]
    },
    {
      label: 'Restaurant',
      items: [
        { label: 'Point of Sale (POS)', action: 'pos' },
        { label: 'Menu Items', action: 'menu-items' }
      ]
    },
    {
      label: 'Stores Inventory',
      items: [
        { label: 'Stock Items', action: 'stock-items' },
        { label: 'Stock Movement', action: 'stock-movement' }
      ]
    },
    {
      label: 'Utilities',
      items: [
        { label: 'File Maintenance (Master Data)', action: 'file-maintenance' },
        { label: 'User Management', action: 'user-management' },
        { label: 'Role Settings', action: 'role-settings' },
        { label: 'Audit Trail', action: 'audit-trail' },
        { label: 'Transfer or Void Guest Check', action: 'transfer-void-guest' },
        { label: 'Transfer or Void Group Trans.', action: 'transfer-void-group' },
        { sep: true },
        { label: 'Room Rebate', action: 'room-rebate' },
        { label: 'Debit / Credit Notes', action: 'debit-credit-notes' },
        { sep: true },
        { label: 'SQLite Schema & Sandbox', action: 'sqlite-schema' },
        { label: 'System Settings', action: 'system-settings' },
        { label: 'Change Password', action: 'change-password' },
        { sep: true },
        { label: 'Backup & Restore (JSON/CSV)', action: 'export-data' },
        { label: 'About Amirable HM', action: 'about-app' },
        { sep: true },
        { label: 'Logout', action: 'logout' }
      ]
    }
  ];

  const TOOLBAR = [
    { id: 'checkin', label: 'Check In', icon: UserPlus, page: 'whitney-board' },
    { id: 'guest-payments', label: 'Payments', icon: Banknote, page: 'whitney-board' },
    { id: 'guest-checks', label: 'Folios', icon: FileCheck, page: 'guest-checks' },
    { id: 'company-payments', label: 'Corporate', icon: Building2, page: 'company-payments' },
    { id: 'account-status', label: 'Statement', icon: UserCog, page: 'account-status' },
    { id: 'guest-list', label: 'Guests', icon: Users, page: 'guest-list' },
    { id: 'sales-report', label: 'Sales', icon: BarChart, page: 'sales-report' },
    { id: 'shift-report', label: 'Shift', icon: Calendar, page: 'shift-report' },
    { id: 'checkout', label: 'Check Out', icon: LogOut, page: 'checkout-page' },
    { id: 'room-data', label: 'Rooms', icon: BedDouble, page: 'room-data' },
    { id: 'occupancy', label: 'Occupancy', icon: PieChart, page: 'occupancy' },
    { id: 'whitney-board', label: 'Whitney', icon: LayoutGrid, page: 'whitney-board' }
  ];

  return (
    <header className="flex flex-col select-none bg-[color:var(--header-bg)] text-white border-b border-white/10">
      {/* Top Bar — brand, live status, user controls */}
      <div className="flex items-center justify-between px-3 md:px-4 py-1.5 bg-[color:var(--chrome-bg)] min-h-[46px]">
        <div className="flex items-center gap-2 md:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
            className="md:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[color:var(--chrome-chip-border)] bg-[color:var(--chrome-chip-bg)] text-[color:var(--chrome-chip-fg)]"
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
          </button>
          <img
            src="/logo.jpg"
            alt="Amirable Hotel & Hospitality Logo"
            className="h-8 w-auto object-contain bg-white rounded-lg p-0.5 shadow-sm shrink-0"
          />
          <div className="min-w-0">
            <div className="font-semibold text-[13px] leading-tight text-[color:var(--chrome-strong)] tracking-tight truncate">
              {settings.hotel_name || 'Amirable Hotel & Hospitality'}
            </div>
            <div className="text-[10px] leading-tight text-[color:var(--chrome-icon-muted)] hidden lg:block">
              Offline Hotel Management System
            </div>
          </div>

          <span className="hidden xl:inline-flex items-center gap-1.5 ml-1 rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-[11px] text-[color:var(--chrome-fg)]">
            <BedDouble className="w-3 h-3 text-[color:var(--chrome-link)]" aria-hidden="true" />
            {stats.occupied}/{stats.total} occupied · {stats.occupancyRate}%
          </span>

          {(pendingActions > 0 || pendingConflict) && (
            <div className="relative ml-1">
              <button
                type="button"
                role="status"
                aria-expanded={syncHelpOpen}
                onClick={() => { setSyncHelpOpen(o => !o); setSaveHelpOpen(false); }}
                title={pendingConflict?.message || 'Offline changes waiting to sync'}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  pendingConflict
                    ? 'border-rose-400/40 bg-rose-950/70 text-rose-200'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${pendingConflict ? 'bg-rose-400' : 'bg-amber-400'}`} />
                {pendingConflict ? 'Sync conflict' : `Pending sync${pendingActions ? ` (${pendingActions})` : ''}`}
              </button>
              {syncHelpOpen && (
                <div
                  role="dialog"
                  aria-label="Offline sync status"
                  className="absolute top-full left-0 mt-2 z-[120] w-[min(22rem,calc(100vw-2rem))] rounded-[var(--radius-md)] border border-amber-300 bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] p-3.5 shadow-[var(--shadow-popover)] space-y-2"
                >
                  <p className="text-xs font-semibold">
                    {pendingConflict ? 'Sync conflict detected' : `${pendingActions} offline change(s) queued`}
                  </p>
                  <p className="text-xs text-[color:var(--popover-muted)]">
                    {pendingConflict
                      ? pendingConflict.message
                      : 'Your edits are safely stored on this device and will sync automatically when the server is reachable.'}
                  </p>
                  {pendingSince && (
                    <p className="text-[11px] text-[color:var(--popover-muted)]">
                      Latest edit: {new Date(pendingSince).toLocaleString()} · Sections: {pendingKeys.join(', ')}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await flushPendingSync();
                        if (r.ok) {
                          setSyncHelpOpen(false);
                          useUIStore.getState().showToast(`${r.count} offline change(s) synced.`, 'success');
                        }
                      }}
                      className="flex-1 rounded-[var(--radius-sm)] bg-[color:var(--brand)] px-2 py-1.5 text-xs font-semibold text-white hover:bg-[color:var(--brand-dark)]"
                    >
                      Sync now
                    </button>
                    {pendingConflict && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await flushPendingSync({ force: true });
                            if (r.ok) {
                              setSyncHelpOpen(false);
                              useUIStore.getState().showToast('Your offline changes were applied to the server.', 'success');
                            }
                          }}
                          className="flex-1 rounded-[var(--radius-sm)] border border-amber-400 bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-900"
                        >
                          Keep my changes
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await discardPendingSync();
                            setSyncHelpOpen(false);
                            useUIStore.getState().showToast('Loaded the latest server data.', 'info');
                          }}
                          className="flex-1 rounded-[var(--radius-sm)] border border-[color:var(--popover-border)] px-2 py-1.5 text-xs font-semibold hover:bg-[color:var(--popover-hover)]"
                        >
                          Use server data
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        downloadCurrentBackup('AmirableHM_EmergencyBackup');
                        useUIStore.getState().showToast('Emergency JSON backup downloaded.', 'success');
                      }}
                      className="rounded-[var(--radius-sm)] border border-[color:var(--popover-border)] px-2 py-1.5 text-xs font-semibold hover:bg-[color:var(--popover-hover)]"
                    >
                      Export backup
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {(saveError && !(pendingActions > 0 || pendingConflict)) ? (
            <div className="relative ml-1">
              <button
                type="button"
                role="alert"
                aria-expanded={saveHelpOpen}
                onClick={() => setSaveHelpOpen(o => !o)}
                title={saveError}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-950/70 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/80"
              >
                <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rounded-full bg-rose-400" />
                Save error
              </button>
              {saveHelpOpen && (
                <div
                  role="dialog"
                  aria-label="Save error recovery"
                  className="absolute top-full left-0 mt-2 z-[120] w-[min(20rem,calc(100vw-2rem))] rounded-[var(--radius-md)] border border-rose-300 bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] p-3.5 shadow-[var(--shadow-popover)] space-y-2"
                >
                  <p className="text-xs font-semibold text-rose-700">{saveError}</p>
                  <p className="text-xs text-[color:var(--popover-muted)]">
                    Your changes are still in memory. Retry the save, or export an emergency JSON backup before closing the app.
                  </p>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await retryPendingSave();
                        if (ok) {
                          setSaveHelpOpen(false);
                          useUIStore.getState().showToast('Pending changes saved successfully.', 'success');
                        }
                      }}
                      className="flex-1 rounded-[var(--radius-sm)] bg-[color:var(--brand)] px-2 py-1.5 text-xs font-semibold text-white hover:bg-[color:var(--brand-dark)]"
                    >
                      Retry save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadCurrentBackup('AmirableHM_EmergencyBackup');
                        useUIStore.getState().showToast('Emergency JSON backup downloaded.', 'success');
                      }}
                      className="flex-1 rounded-[var(--radius-sm)] border border-[color:var(--popover-border)] px-2 py-1.5 text-xs font-semibold hover:bg-[color:var(--popover-hover)]"
                    >
                      Export backup
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : !(pendingActions > 0 || pendingConflict) && (
            <span
              role="status"
              aria-live="polite"
              title="Your data is saved locally on this computer and works without an internet connection."
              className="hidden md:inline-flex items-center gap-1.5 ml-1 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300"
            >
              <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {`${backendMode === 'server' ? 'Server' : backendMode === 'tauri' ? 'SQLite' : 'Local'}${lastSavedLabel ? ` · Saved ${lastSavedLabel}` : ' · Not saved yet'}`}
            </span>
          )}
        </div>

        {/* User Info & Actions */}
        <div className="flex items-center gap-1.5 text-xs">
          {currentUser && (
            <div className="flex items-center gap-1.5 rounded-full bg-[color:var(--chrome-chip-bg)] border border-[color:var(--chrome-chip-border)] px-2.5 py-1 text-[color:var(--chrome-chip-fg)]">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--accent)]/25 text-[color:var(--chrome-link)]">
                <Shield className="w-3 h-3" aria-hidden="true" />
              </span>
                <span className="text-[11px]">
                <strong className="font-semibold">{currentUser.username}</strong>
                <span className="hidden sm:inline text-[color:var(--chrome-icon-muted)]"> · {currentUser.role}</span>
              </span>
            </div>
          )}
          <div className="relative" ref={themeMenuRef}>
            <button
              onClick={() => setThemeMenuOpen(o => !o)}
              aria-label="Choose theme"
              aria-haspopup="menu"
              aria-expanded={themeMenuOpen}
              aria-controls="theme-menu"
              className="flex items-center gap-1 rounded-full px-2 py-1 border border-[color:var(--chrome-chip-border)] bg-[color:var(--chrome-chip-bg)] text-[color:var(--chrome-chip-muted)] transition-colors hover:text-white hover:bg-white/10"
              title="Choose theme (all users)"
            >
              <Palette className="w-3.5 h-3.5 text-[color:var(--gold)]" aria-hidden="true" />
              <span className="hidden lg:inline text-[11px]">Theme</span>
            </button>
            {themeMenuOpen && (
              <div
                id="theme-menu"
                role="menu"
                aria-label="Choose theme"
                className="absolute top-full right-0 mt-2 rounded-[var(--radius-md)] border shadow-[var(--shadow-popover)] py-1 min-w-[170px] z-[100] bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] border-[color:var(--popover-border)]"
                onMouseLeave={() => setThemeMenuOpen(false)}
              >
                {THEME_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    role="menuitemradio"
                    aria-checked={theme === opt.id}
                    onClick={() => {
                      setTheme(opt.id);
                      setThemeMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 flex justify-between items-center text-xs rounded-[var(--radius-sm)] transition-colors hover:bg-[color:var(--popover-hover)] ${
                      theme === opt.id
                        ? 'bg-[color:var(--popover-selected-bg)] text-[color:var(--popover-selected-fg)] font-semibold'
                        : ''
                    }`}
                  >
                    <span>{opt.name}</span>
                    {theme === opt.id && <span className="text-[color:var(--check-mark)]">&#10003;</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => setShowChangePassPrompt(true)}
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[color:var(--chrome-chip-muted)] hover:text-white hover:bg-white/10 transition-colors"
            title="Change Password"
            aria-label="Change Password"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline text-[11px]">Password</span>
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[color:var(--chrome-danger)] hover:bg-rose-500/15 hover:text-rose-100 transition-colors"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline text-[11px]">Logout</span>
          </button>
        </div>
      </div>

      {/* Menu Bar — compact classic navigation retained for keyboard & muscle memory */}
      <div
        ref={menubarRef}
        role="menubar"
        aria-label="Main navigation"
        className="hidden md:flex bg-[color:var(--menu-bg)] border-b border-white/10 items-stretch px-2 text-[11px] relative z-50 min-h-[30px]"
      >
        {MENUS.map((menu, idx) => {
          const visibleItems = menu.items.filter(
            item =>
              item.sep ||
              item.action === 'logout' ||
              item.action === 'change-password' ||
              item.action === 'about-app' ||
              !item.action ||
              hasPermission(item.action)
          );

          if (visibleItems.length === 0) return null;

          const isOpen = activeMenu === idx;
          const menuId = `menu-${idx}`;

          return (
            <div key={idx} className="relative group">
              <button
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-controls={menuId}
                onClick={() => setActiveMenu(isOpen ? null : idx)}
                onMouseEnter={() => activeMenu !== null && setActiveMenu(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') openNextMenu(idx, 1);
                  if (e.key === 'ArrowLeft') openNextMenu(idx, -1);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveMenu(idx);
                    window.setTimeout(() => {
                      document.getElementById(menuId)?.querySelector<HTMLButtonElement>('button[role="menuitem"]')?.focus();
                    }, 0);
                  }
                }}
                className={`px-2.5 my-0.5 rounded-[var(--radius-sm)] transition-colors text-[11px] font-medium ${
                  isOpen ? 'text-white bg-[color:var(--accent)]' : 'text-[color:var(--chrome-chip-muted)] hover:bg-white/10 hover:text-white'
                }`}
              >
                {menu.label}
              </button>

              {isOpen && (
                <div
                  id={menuId}
                  role="menu"
                  aria-label={menu.label}
                  className="absolute top-full left-0 mt-1 rounded-[var(--radius-md)] border shadow-[var(--shadow-popover)] py-1 min-w-[225px] z-50 bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] border-[color:var(--popover-border)]"
                  onMouseLeave={() => setActiveMenu(null)}
                >
                  {visibleItems.map((item, itemIdx) => {
                    if (item.sep) {
                      return <div key={itemIdx} role="separator" className="border-t border-[color:var(--popover-border)] my-1" />;
                    }

                    return (
                      <button
                        key={itemIdx}
                        role="menuitem"
                        onClick={() => {
                          setActiveMenu(null);
                          if (item.action === 'logout') {
                            handleLogout();
                          } else if (item.action === 'change-password') {
                            setShowChangePassPrompt(true);
                          } else if (item.action) {
                            setCurrentPage(item.action);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setActiveMenu(null);
                            return;
                          }
                          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                            e.preventDefault();
                            const siblings = Array.from(
                              (e.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') || []
                            );
                            const current = siblings.indexOf(e.currentTarget as HTMLButtonElement);
                            const nextIdx = (current + (e.key === 'ArrowDown' ? 1 : -1) + siblings.length) % siblings.length;
                            siblings[nextIdx]?.focus();
                          }
                        }}
                        className="w-full text-left px-3 py-1.5 rounded-[var(--radius-sm)] hover:bg-[color:var(--popover-hover)] cursor-pointer flex justify-between items-center text-xs transition-colors"
                      >
                        <span>{item.label}</span>
                        {item.shortcut && (
                          <span className="font-mono ml-3 text-[10px] text-[color:var(--popover-muted)]">{item.shortcut}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Toolbar — soft elevated quick actions */}
      <div className="hidden sm:flex bg-[color:var(--toolbar-bg)] border-b border-[color:var(--border-beige)] px-2 py-1.5 items-center gap-1.5 overflow-x-auto">
        {TOOLBAR.map(tool => {
          if (!hasPermission(tool.page)) return null;
          const IconComponent = tool.icon;
          const isActive = currentPage === tool.page;

          return (
            <button
              key={tool.id}
              onClick={() => setCurrentPage(tool.page)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-w-[58px] h-[42px] px-1.5 py-0.5 rounded-[var(--radius-md)] border text-center transition-all ${
                isActive
                  ? 'bg-[color:var(--toolbar-active-bg)] border-[color:var(--toolbar-active-border)] text-[color:var(--toolbar-active-fg)] shadow-sm'
                  : 'bg-[color:var(--toolbar-btn-bg)] border-[color:var(--toolbar-btn-border)] text-[color:var(--toolbar-btn-fg)] hover:border-[color:var(--accent)]/50 hover:shadow-xs'
              }`}
            >
              <IconComponent
                style={{ strokeWidth: 2 }}
                className={`w-[17px] h-[17px] ${
                  isActive ? 'text-[color:var(--toolbar-active-icon)]' : 'text-[color:var(--toolbar-btn-icon)]'
                }`}
                aria-hidden="true"
              />
              <span className="text-[10px] mt-0.5 leading-tight font-semibold">{tool.label}</span>
            </button>
          );
        })}
      </div>

      {/* Phone: fixed bottom quick-navigation bar */}
      <nav
        aria-label="Quick navigation"
        className="mobile-nav-safe fixed bottom-0 inset-x-0 z-[60] md:hidden flex items-stretch border-t border-white/10 bg-[color:var(--chrome-bg)] text-[color:var(--chrome-chip-muted)] shadow-[0_-4px_16px_rgba(15,23,42,0.18)]"
      >
        {([
          { label: 'Whitney', page: 'whitney-board', Icon: LayoutGrid },
          { label: 'Check Out', page: 'checkout-page', Icon: LogOut },
          { label: 'Folios', page: 'guest-checks', Icon: FileCheck },
          { label: 'City Ledger', page: 'city-ledger', Icon: Building2 },
          { label: 'Menu', page: '__menu__', Icon: Menu }
        ] as const).map(item => {
          const Icon = item.Icon;
          const active = currentPage === item.page;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                if (item.page === '__menu__') setMobileNavOpen(true);
                else {
                  setActiveMenu(null);
                  setCurrentPage(item.page);
                }
              }}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold ${
                active ? 'text-[color:var(--chrome-link)]' : 'hover:text-white'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Phone: full navigation bottom-sheet drawer */}
      {mobileNavOpen && (
        <div
          className="mobile-sheet overlay-scroll fixed inset-0 z-[1500] flex items-end bg-slate-950/55 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileNavOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="w-full max-h-[90dvh] overflow-y-auto rounded-t-[var(--radius-xl)] bg-[color:var(--surface)] text-[color:var(--text-primary)] shadow-[var(--shadow-modal)]"
            onClick={e => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[color:var(--border-subtle)] bg-[color:var(--surface)] px-4 py-3">
              <h2 className="text-sm font-bold">Navigation</h2>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-[var(--radius-sm)] p-1.5 text-[color:var(--text-tertiary)] hover:bg-[color:var(--surface-hover)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="px-4 py-3 space-y-4">
              <div>
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[color:var(--text-tertiary)]">Quick actions</div>
                <div className="grid grid-cols-3 gap-2">
                  {TOOLBAR.filter(tool => hasPermission(tool.page)).map(tool => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => { setMobileNavOpen(false); setCurrentPage(tool.page); }}
                        className={`flex flex-col items-center gap-1 rounded-[var(--radius-md)] border px-2 py-2.5 text-[11px] font-semibold ${
                          currentPage === tool.page
                            ? 'border-[color:var(--toolbar-active-border)] bg-[color:var(--toolbar-active-bg)] text-[color:var(--toolbar-active-fg)]'
                            : 'border-[color:var(--border-subtle)] bg-[color:var(--surface-subtle)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                        {tool.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {MENUS.map((menu, idx) => {
                const visible = menu.items.filter(item =>
                  item.sep || ['logout', 'change-password', 'about-app'].includes(item.action || '') ||
                  !item.action || hasPermission(item.action)
                );
                if (visible.length === 0) return null;
                return (
                  <div key={idx}>
                    <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[color:var(--text-tertiary)]">{menu.label}</div>
                    <div className="divide-y divide-[color:var(--border-subtle)] rounded-[var(--radius-md)] border border-[color:var(--border-subtle)]">
                      {visible.map((item, itemIdx) => item.sep ? null : (
                        <button
                          key={itemIdx}
                          type="button"
                          onClick={() => {
                            setMobileNavOpen(false);
                            if (item.action === 'logout') handleLogout();
                            else if (item.action === 'change-password') setShowChangePassPrompt(true);
                            else if (item.action) setCurrentPage(item.action);
                          }}
                          className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs hover:bg-[color:var(--surface-hover)]"
                        >
                          <span>{item.label}</span>
                          {item.shortcut && <span className="font-mono text-[10px] text-[color:var(--text-tertiary)]">{item.shortcut}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
