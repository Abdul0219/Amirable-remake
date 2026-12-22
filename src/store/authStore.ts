import { create } from 'zustand';
import { User } from '../types';
import { loadJSON } from '../lib/storage';

interface AuthState {
  isFirstRun: boolean;
  isAuthenticated: boolean;
  currentUser: User | null;
  showChangePassPrompt: boolean;

  setIsFirstRun: (v: boolean) => void;
  setIsAuthenticated: (v: boolean) => void;
  setCurrentUser: (u: User | null) => void;
  setShowChangePassPrompt: (v: boolean) => void;
  login: (user: User) => void;
  logout: () => void;
  updateCurrentUser: (partial: Partial<User>) => void;
}

// Session state is memory-only: isAuthenticated and currentUser are never
// restored from localStorage/SQLite, so reopening the app always requires sign-in.
export const useAuthStore = create<AuthState>((set) => ({
  isFirstRun: loadJSON<boolean | null>('firstRunCompleted', null) === null,
  isAuthenticated: false,
  currentUser: null,
  showChangePassPrompt: false,

  setIsFirstRun: (v) => set({ isFirstRun: v }),
  setIsAuthenticated: (v) => set({ isAuthenticated: v }),
  setCurrentUser: (u) => set({ currentUser: u }),
  setShowChangePassPrompt: (v) => set({ showChangePassPrompt: v }),
  login: (user) => set({ currentUser: user, isAuthenticated: true }),
  logout: () => set({ currentUser: null, isAuthenticated: false, showChangePassPrompt: false }),
  updateCurrentUser: (partial) => set((s) => ({ currentUser: s.currentUser ? { ...s.currentUser, ...partial } : null })),
}));
