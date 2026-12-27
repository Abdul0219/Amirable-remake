import { create } from 'zustand';

interface SyncState {
  backendMode: 'server' | 'tauri' | 'browser';
  hydrated: boolean;
  lastSavedAt: number | null;
  saveError: string | null;
  setBackendMode: (mode: 'server' | 'tauri' | 'browser') => void;
  setHydrated: (v: boolean) => void;
  markSaved: (ts: number) => void;
  markSaveError: (message: string) => void;
  clearSaveError: () => void;
}

const SAVE_THROTTLE_MS = 1500;

export const useSyncStore = create<SyncState>((set) => ({
  backendMode: 'browser',
  hydrated: false,
  lastSavedAt: null,
  saveError: null,
  setBackendMode: (mode) => set({ backendMode: mode }),
  setHydrated: (v) => set({ hydrated: v }),
  markSaved: (ts) =>
    set((state) => {
      if (state.lastSavedAt && ts - state.lastSavedAt < SAVE_THROTTLE_MS) return state;
      return { lastSavedAt: ts, saveError: null };
    }),
  markSaveError: (message) => set({ saveError: message }),
  clearSaveError: () => set({ saveError: null }),
}));
