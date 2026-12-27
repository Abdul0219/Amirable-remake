import { create } from 'zustand';
import { Room } from '../types';
import { hasPermission } from '../lib/auth';
import { useAuthStore } from './authStore';
import { useDataStore } from './dataStore';

const THEMES = [
  { id: 'classic', name: 'Classic Navy' },
  { id: 'emerald', name: 'Emerald' },
  { id: 'royal', name: 'Royal Purple' },
  { id: 'crimson', name: 'Crimson' }
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

const THEME_KEY = 'amirable_theme';

function loadTheme(): ThemeId {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t && THEMES.some(x => x.id === t)) return t as ThemeId;
  } catch {
    /* ignore */
  }
  return 'classic';
}

interface UIState {
  currentPage: string;
  selectedRoom: Room | null;
  isNewCheckIn: boolean;
  activeModal: string | null;
  toastMsg: { msg: string; type: 'success' | 'error' | 'info' | 'warning' } | null;
  theme: ThemeId;

  setCurrentPage: (p: string) => boolean;
  setSelectedRoom: (r: Room | null) => void;
  setIsNewCheckIn: (v: boolean) => void;
  setActiveModal: (m: string | null) => void;
  setTheme: (t: ThemeId) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  clearToast: () => void;
  closeModal: () => void;
}

let toastTimer: number | undefined;

export const useUIStore = create<UIState>((set) => ({
  currentPage: 'whitney-board',
  selectedRoom: null,
  isNewCheckIn: false,
  activeModal: null,
  toastMsg: null,
  theme: loadTheme(),

  setCurrentPage: (p) => {
    const user = useAuthStore.getState().currentUser;
    if (user && p !== 'about-app' && p !== 'change-password') {
      const perms = useDataStore.getState().rolePermissions;
      if (!hasPermission(user, perms, p)) {
        useUIStore.getState().showToast('You do not have permission to open that page.', 'error');
        return false;
      }
    }
    set({ currentPage: p });
    return true;
  },
  setSelectedRoom: (r) => set({ selectedRoom: r }),
  setIsNewCheckIn: (v) => set({ isNewCheckIn: v }),
  setActiveModal: (m) => set({ activeModal: m }),
  setTheme: (t) => {
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {
      /* ignore */
    }
    set({ theme: t });
  },
  showToast: (msg, type = 'success') => {
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    set({ toastMsg: { msg, type } });
    // Errors stay visible until dismissed or replaced; a transient 4.5s error
    // toast is too easy to miss during a save failure or permission denial.
    if (type !== 'error') {
      toastTimer = window.setTimeout(() => set({ toastMsg: null }), 4500);
    }
  },
  clearToast: () => set({ toastMsg: null }),
  closeModal: () => set({ activeModal: null, selectedRoom: null }),
}));
