import { create } from 'zustand';
import type { PendingSyncConflict } from '../lib/offlineQueue';

interface SyncState {
  backendMode: 'server' | 'tauri' | 'browser';
  hydrated: boolean;
  lastSavedAt: number | null;
  lastSyncedAt: number | null;
  saveError: string | null;
  pendingActions: number;
  pendingSince: string | null;
  pendingKeys: string[];
  pendingConflict: PendingSyncConflict | null;
  setBackendMode: (mode: 'server' | 'tauri' | 'browser') => void;
  setHydrated: (v: boolean) => void;
  markSaved: (ts: number) => void;
  markSaveError: (message: string) => void;
  clearSaveError: () => void;
  setPendingSync: (count: number, since: string | null, keys: string[]) => void;
  markSynced: (ts: number) => void;
  setPendingConflict: (conflict: PendingSyncConflict | null) => void;
}

const SAVE_THROTTLE_MS = 1500;

export const useSyncStore = create<SyncState>((set) => ({
  backendMode: 'browser',
  hydrated: false,
  lastSavedAt: null,
  lastSyncedAt: null,
  saveError: null,
  pendingActions: 0,
  pendingSince: null,
  pendingKeys: [],
  pendingConflict: null,
  setBackendMode: (mode) => set({ backendMode: mode }),
  setHydrated: (v) => set({ hydrated: v }),
  markSaved: (ts) =>
    set((state) => {
      if (state.lastSavedAt && ts - state.lastSavedAt < SAVE_THROTTLE_MS) return state;
      return { lastSavedAt: ts, saveError: null };
    }),
  markSaveError: (message) => set({ saveError: message }),
  clearSaveError: () => set({ saveError: null }),
  setPendingSync: (count, since, keys) => set({ pendingActions: count, pendingSince: since, pendingKeys: keys }),
  markSynced: (ts) => set({ lastSyncedAt: ts }),
  setPendingConflict: (conflict) => set({ pendingConflict: conflict }),
}));
