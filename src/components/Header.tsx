import React, { useEffect, useRef, useState } from 'react';
import { UserPlus, Banknote, FileCheck, Building2, UserCog, Users, BarChart, Calendar, LogOut, BedDouble, PieChart, LayoutGrid, Shield, KeyRound, Palette } from 'lucide-react';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { useSyncStore } from '../store/syncStore';
import { useDialogStore } from '../store/dialogStore';
import { requestConfirm } from '../lib/dialogs';
import { hasPermission as checkPermission } from '../lib/auth';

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
        { label: 'City Ledger', action: 'city-ledger' }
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
    <header className="flex flex-col select-none bg-[color:var(--header-bg)] text-white border-b border-slate-700">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-3 py-1 border-b border-slate-700 bg-[color:var(--chrome-bg)] text-xs">
        <div className="flex items-center gap-2">
          {/* Corporate Amirable Logo */}
          <img
            src="/logo.jpg"
            alt="Amirable Hotel & Hospitality Logo"
            className="h-7 w-auto object-contain bg-white rounded p-0.5 border border-slate-600 shrink-0"
          />
          <span className="font-bold text-sm text-[color:var(--chrome-strong)] tracking-wide uppercase">
            {settings.hotel_name || 'Amirable Hotel & Hospitality'}
          </span>
          <span className="text-xs text-[color:var(--chrome-fg)] hidden sm:inline ml-2 border-l border-slate-700 pl-2">
            Offline Hotel Management System
          </span>
          <span
            role="status"
            aria-live="polite"
            title={saveError ? saveError : 'Your data is saved locally on this computer and works without an internet connection.'}
            className={`hidden md:inline-flex items-center gap-1.5 ml-2 rounded border px-2 py-0.5 text-xs font-semibold ${
              saveError
                ? 'border-rose-500/60 bg-rose-950 text-rose-300'
                : 'border-emerald-600/50 bg-emerald-950/60 text-emerald-300'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                saveError ? 'bg-rose-400' : 'bg-emerald-400'
              }`}
            />
            {saveError
              ? 'Save error — data stays in memory'
              : `${backendMode === 'tauri' ? 'SQLite' : 'Local'}${lastSavedLabel ? ` · Saved ${lastSavedLabel}` : ' · Not saved yet'}`}
          </span>
        </div>

        {/* User Info & Actions */}
        <div className="flex items-center gap-2.5 text-xs">
          {currentUser && (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded border bg-[color:var(--chrome-chip-bg)] text-[color:var(--chrome-chip-fg)] border-[color:var(--chrome-chip-border)]">
              <Shield className="w-3 h-3 text-[color:var(--chrome-link)]" aria-hidden="true" />
              <span>
                <strong>{currentUser.username}</strong> ({currentUser.role})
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
              className="flex items-center gap-1 px-2 py-0.5 rounded border bg-[color:var(--chrome-chip-bg)] text-[color:var(--chrome-chip-muted)] border-[color:var(--chrome-chip-border)] transition-colors hover:text-white"
              title="Choose theme (all users)"
            >
              <Palette className="w-3 h-3 text-[color:var(--gold)]" aria-hidden="true" />
              <span className="hidden lg:inline">Theme</span>
            </button>
            {themeMenuOpen && (
              <div
                id="theme-menu"
                role="menu"
                aria-label="Choose theme"
                className="absolute top-full right-0 mt-1 border shadow-xl py-1 min-w-[160px] rounded z-[100] bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] border-[color:var(--popover-border)]"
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
                    className={`w-full text-left px-3 py-2 flex justify-between items-center text-sm transition-colors hover:bg-[color:var(--popover-hover)] ${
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
            className="flex items-center gap-1 text-[color:var(--chrome-chip-muted)] hover:text-white transition-colors"
            title="Change Password"
            aria-label="Change Password"
          >
            <KeyRound className="w-3 h-3 text-[color:var(--chrome-icon-muted)]" aria-hidden="true" />
            <span className="hidden md:inline">Password</span>
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1 text-[color:var(--chrome-danger)] hover:text-red-100 transition-colors ml-1"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="w-3 h-3" aria-hidden="true" />
            <span className="hidden md:inline">Logout</span>
          </button>
        </div>
      </div>

      {/* Menu Bar */}
      <div
        ref={menubarRef}
        role="menubar"
        aria-label="Main navigation"
        className="bg-[color:var(--menu-bg)] border-b border-slate-700 flex items-stretch px-1 text-xs relative z-50"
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
                className={`px-2.5 py-1 transition-colors text-xs font-medium hover:bg-slate-700 hover:text-white ${
                  isOpen ? 'text-white bg-[color:var(--accent)]' : 'text-[color:var(--chrome-strong)]'
                }`}
              >
                {menu.label}
              </button>

              {isOpen && (
                <div
                  id={menuId}
                  role="menu"
                  aria-label={menu.label}
                  className="absolute top-full left-0 border shadow-xl py-1 min-w-[210px] rounded z-50 bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] border-[color:var(--popover-border)]"
                  onMouseLeave={() => setActiveMenu(null)}
                >
                  {visibleItems.map((item, itemIdx) => {
                    if (item.sep) {
                      return <div key={itemIdx} role="separator" className="border-t border-slate-200 my-1" />;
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
                        className="w-full text-left px-3 py-1.5 hover:bg-[color:var(--popover-hover)] cursor-pointer flex justify-between items-center text-xs transition-colors"
                      >
                        <span>{item.label}</span>
                        {item.shortcut && (
                          <span className="font-mono ml-2 text-[color:var(--popover-muted)]">{item.shortcut}</span>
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

      {/* Toolbar Buttons */}
      <div className="bg-[color:var(--toolbar-bg)] border-b border-slate-300 px-2 py-1 flex items-center gap-1 overflow-x-auto">
        {TOOLBAR.map(tool => {
          if (!hasPermission(tool.page)) return null;
          const IconComponent = tool.icon;
          const isActive = currentPage === tool.page;

          return (
            <button
              key={tool.id}
              onClick={() => setCurrentPage(tool.page)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-w-[60px] h-[46px] px-1 py-0.5 rounded border text-center transition-all font-semibold shadow-sm hover:shadow ${
                isActive
                  ? 'bg-[color:var(--toolbar-active-bg)] border-[color:var(--toolbar-active-border)] text-[color:var(--toolbar-active-fg)] ring-1 ring-[color:var(--toolbar-active-border)]'
                  : 'bg-[color:var(--toolbar-btn-bg)] border-[color:var(--toolbar-btn-border)] text-[color:var(--toolbar-btn-fg)] hover:border-slate-500'
              }`}
            >
              <IconComponent
                style={{ strokeWidth: 2.2 }}
                className={`w-[18px] h-[18px] ${
                  isActive ? 'text-[color:var(--toolbar-active-icon)]' : 'text-[color:var(--toolbar-btn-icon)]'
                }`}
                aria-hidden="true"
              />
              <span className="text-xs mt-0.5 leading-tight font-bold">{tool.label}</span>
            </button>
          );
        })}
      </div>

      {/* Status Legend Bar — shares one status palette with the Whitney Board */}
      <div className="border-t text-xs px-3 py-0.5 flex items-center justify-between bg-[color:var(--chrome-bg)] text-[color:var(--chrome-fg)] border-[color:var(--chrome-chip-border)]">
        <div className="flex items-center gap-3 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[color:var(--status-clean-bg)] border border-black/20" />
            <span className="text-[color:var(--chrome-strong)]">Clean ({stats.vacantClean})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[color:var(--status-dirty-bg)]" />
            <span className="text-[color:var(--chrome-strong)]">Dirty ({stats.vacantDirty})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[color:var(--status-occupied-bg)]" />
            <span className="text-[color:var(--chrome-strong)]">Occupied ({stats.occupied})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[color:var(--status-unavailable-bg)]" />
            <span className="text-[color:var(--chrome-strong)]">Unavailable ({stats.unavailable})</span>
          </div>
        </div>

        <div className="flex items-center gap-3 font-semibold text-xs text-[color:var(--chrome-link)]">
          <span>Total: {stats.total}</span>
          <span>Occ Rate: {stats.occupancyRate}%</span>
        </div>
      </div>
    </header>
  );
};
