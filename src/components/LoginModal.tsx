import React, { useState } from 'react';
import { AlertCircle, Wrench, ChevronLeft, Server, CheckCircle2, Loader2 } from 'lucide-react';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useSyncStore } from '../store/syncStore';
import { User } from '../types';
import { hashPassword, verifyPassword, verifyLegacyPassword, isHashedPassword, validatePasswordPolicy } from '../lib/crypto';
import { MAX_FAILED_ATTEMPTS, checkLockout, recordFailedAttempt, clearFailedAttempts } from '../lib/auth';
import { isTauri, runSilently, seedSaveQueue, loadAllFromBackend } from '../lib/storage';
import {
  isServerMode, getServerUrl, setServerUrl, clearServerUrl,
  testServerConnection, serverLogin, fetchServerState, clearServerToken, serverFetch
} from '../lib/transport';
import { hydrateStoresFromData } from '../lib/serverHydration';
import { canStartLocalServer, startLocalServer } from '../lib/localServer';
import { buildBackupSnapshot } from '../lib/backup';

export const LoginModal: React.FC = () => {
  const users = useDataStore(s => s.users);
  const setUsers = useDataStore(s => s.setUsers);
  const currentUser = useAuthStore(s => s.currentUser);
  const showChangePassPrompt = useAuthStore(s => s.showChangePassPrompt);
  const login = useAuthStore(s => s.login);
  const updateCurrentUser = useAuthStore(s => s.updateCurrentUser);
  const setCurrentUser = useAuthStore(s => s.setCurrentUser);
  const setShowChangePassPrompt = useAuthStore(s => s.setShowChangePassPrompt);
  const setBackendMode = useSyncStore(s => s.setBackendMode);
  const setHydrated = useSyncStore(s => s.setHydrated);

  const [serverUrlInput, setServerUrlInput] = useState(getServerUrl());
  const [serverNotice, setServerNotice] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [startingLocal, setStartingLocal] = useState(false);
  const canHostServer = canStartLocalServer();
  const [serverMode, setServerMode] = useState(isServerMode());

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  // Local diagnostics + admin password recovery (single-workstation offline model)
  const backendMode = useSyncStore(s => s.backendMode);
  const hydrated = useSyncStore(s => s.hydrated);
  const saveError = useSyncStore(s => s.saveError);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [recoveryId, setRecoveryId] = useState<number | ''>('');
  const [recoveryPass, setRecoveryPass] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const handleConnectServer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setServerNotice(null);
    setConnecting(true);
    try {
      const normalized = setServerUrl(serverUrlInput);
      const health = await testServerConnection(normalized);
      setServerUrlInput(normalized);
      setServerMode(true);
      setBackendMode('server');
      setHydrated(false);
      setServerNotice(`Connected to ${normalized} (schema ${health.schemaVersion}). Sign in below.`);
      setError(null);
    } catch (err: any) {
      setServerMode(false);
      setServerNotice(err?.message || 'Could not connect to server.');
    } finally {
      setConnecting(false);
    }
  };

  /**
   * Upgrade path: turn an already-installed desktop PC into the shared server.
   * First-run installations tick the equivalent checkbox in the wizard; an
   * upgraded install skips that wizard, so this button starts the same bundled
   * sidecar and bootstraps the fresh server DB from this PC's local data.
   */
  const handlePromoteToServer = async () => {
    if (startingLocal || serverMode) return;
    setServerNotice(null);
    setError(null);
    setStartingLocal(true);
    try {
      // Make sure local SQLite data is fully loaded before copying it over.
      if (backendMode === 'tauri' && !hydrated) {
        await loadAllFromBackend();
      }
      const local = await startLocalServer();
      const health = await testServerConnection(local.url);
      if (health.bootstrapRequired) {
        const snapshot = buildBackupSnapshot(useDataStore.getState(), true).data;
        const localUsers = Array.isArray(snapshot.users) ? snapshot.users as any[] : [];
        const hasAdmin = localUsers.some(u => u && String(u.role ?? '').toLowerCase() === 'admin');
        if (!hasAdmin) {
          throw new Error('No Administrator account was found in this PC\'s data. Sign in locally and create an Admin first.');
        }
        await serverFetch('/api/bootstrap', {
          method: 'POST',
          body: JSON.stringify({ users: localUsers, data: snapshot })
        });
        setServerNotice(
          `Shared server started with this PC's existing data. Other devices: ${local.lanUrl || local.url}. Sign in below.`
        );
      } else {
        setServerNotice(`Shared server is already running at ${local.url} with existing accounts. Sign in below.`);
      }
      setServerUrlInput(local.url);
      setServerMode(true);
      setBackendMode('server');
      setHydrated(false);
    } catch (err: any) {
      const message = err?.message || 'Could not start the built-in shared server.';
      clearServerUrl();
      setServerMode(false);
      setBackendMode(isTauri() ? 'tauri' : 'browser');
      setHydrated(isTauri());
      setServerNotice(message);
    } finally {
      setStartingLocal(false);
    }
  };

  const handleUseLocalMode = () => {
    clearServerUrl();
    clearServerToken();
    if (window.location.search.includes('server=')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    setServerMode(false);
    setBackendMode(isTauri() ? 'tauri' : 'browser');
    setHydrated(isTauri());
    setServerNotice('Switched to local workstation storage.');
    setError(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setBusy(true);
    try {
      if (serverMode) {
        const result = await serverLogin(username.trim(), password);
        const { data } = await fetchServerState();
        await hydrateStoresFromData(data);
        seedSaveQueue(data);
        const matched = (Array.isArray(data.users) ? data.users as User[] : [])
          .find(u => u.id === result.user.id || u.username === result.user.username);
        const activeUser: User = matched ?? {
          id: result.user.id,
          username: result.user.username,
          role: result.user.role,
          passwordHash: '',
          fullname: result.user.username,
          status: 'Active'
        } as User;
        setPassword('');
        if (result.user.mustChangePassword || activeUser.mustChangePassword) {
          setCurrentUser(activeUser);
          setShowChangePassPrompt(true);
        } else {
          login(activeUser);
        }
        return;
      }

      const idx = users.findIndex(u => u.username.toLowerCase() === username.trim().toLowerCase());
      if (idx < 0) {
        setError('Invalid username or password.');
        return;
      }

      const user = users[idx];
      if (user.status !== 'Active') {
        setError('Your account is disabled. Contact your administrator.');
        return;
      }

      const lock = checkLockout(user);
      if (lock.locked) {
        const mins = Math.ceil(lock.remainingMs / 60000);
        setError(`Account locked. Try again in ${mins} minute${mins === 1 ? '' : 's'} or contact Administrator.`);
        return;
      }

      const legacyUser = user as User & { password?: string };
      let ok = await verifyPassword(password, user.passwordHash);
      // Upgrade path: if the async legacy-password migration has not finished
      // (or did not run), still accept an account that retains a plaintext
      // `password` field by comparing against it directly, then hash it now.
      let legacyUpgradeHash: string | null = null;
      if (!ok && !isHashedPassword(user.passwordHash) && legacyUser.password && verifyLegacyPassword(password, legacyUser.password)) {
        ok = true;
        legacyUpgradeHash = await hashPassword(password);
      }
      if (!ok) {
        const updates = recordFailedAttempt(user);
        const updated: User = { ...user, ...updates };
        const next = [...users];
        next[idx] = updated;
        setUsers(next); // persists via the dataStore subscription
        if (updates.lockedUntil) {
          setError(`Invalid password. Account locked for 15 minutes after ${MAX_FAILED_ATTEMPTS} failed attempts.`);
        } else {
          setError(`Invalid password. Attempt ${updates.failedAttempts} of ${MAX_FAILED_ATTEMPTS}.`);
        }
        return;
      }

      // Success: reset lockout, record login, and remove any legacy plaintext
      // password while persisting the freshly derived hash.
      const { password: _legacy, ...withoutLegacy } = legacyUser;
      const updated: User = {
        ...withoutLegacy,
        passwordHash: legacyUpgradeHash ?? user.passwordHash,
        mustChangePassword: legacyUpgradeHash ? true : !!user.mustChangePassword,
        ...clearFailedAttempts(),
        lastLogin: new Date().toISOString()
      };
      const next = [...users];
      next[idx] = updated;
      setUsers(next);
      setPassword('');
      if (updated.mustChangePassword) {
        // currentUser is null on a fresh sign-in; updateCurrentUser would be a
        // no-op, so set it explicitly before showing the password-change form.
        setCurrentUser(updated);
        setShowChangePassPrompt(true);
      } else {
        login(updated);
      }
    } catch {
      setError('Unable to verify credentials. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (!newPass || !confirmPass) {
      setError('Please fill in both password fields.');
      return;
    }

    const policyError = validatePasswordPolicy(newPass);
    if (policyError) {
      setError(policyError);
      return;
    }

    if (newPass !== confirmPass) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const passwordHash = await hashPassword(newPass);
      if (currentUser) {
        const updated: User = { ...currentUser, passwordHash, mustChangePassword: false };
        const next = users.map(u => (u.id === updated.id ? updated : u));
        setUsers(next);
        updateCurrentUser(updated);
        login(updated);
        setShowChangePassPrompt(false);
        setNewPass('');
        setConfirmPass('');
      }
    } catch {
      setError('Unable to update password. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    const target = users.find(u => u.id === Number(recoveryId));
    if (!target) {
      setRecoveryError('Select an account to reset.');
      return;
    }
    if (target.role !== 'Admin') {
      setRecoveryError('Local recovery is restricted to an Administrator account.');
      return;
    }
    const policyError = validatePasswordPolicy(recoveryPass);
    if (policyError) {
      setRecoveryError(policyError);
      return;
    }
    if (recoveryPass !== recoveryConfirm) {
      setRecoveryError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const passwordHash = await hashPassword(recoveryPass);
      const { password: _legacy, ...withoutLegacy } = target as User & { password?: string };
      const updated: User = {
        ...withoutLegacy,
        passwordHash,
        mustChangePassword: false,
        ...clearFailedAttempts(),
        lastLogin: new Date().toISOString()
      };
      setUsers(users.map(u => (u.id === updated.id ? updated : u)));
      setCurrentUser(updated);
      setShowChangePassPrompt(false);
      login(updated);
      setShowDiagnostics(false);
      setRecoveryPass('');
      setRecoveryConfirm('');
      setRecoveryId('');
    } catch {
      setRecoveryError('Unable to reset the password. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const adminUsers = users.filter(u => u.role === 'Admin');

  return (
    <div className="overlay-scroll desktop-scrollbar h-dvh bg-gradient-to-br from-[color:var(--brand-deep)] via-[color:var(--brand)] to-[color:var(--brand-deep)] flex items-center justify-center p-4">
      <div className="modal-modern bg-[color:var(--surface)] rounded-[var(--radius-xl)] shadow-[var(--shadow-modal)] border border-[color:var(--border-subtle)] max-w-md w-full p-8 text-xs text-[color:var(--text-primary)] space-y-6">
        {/* Logo Banner */}
        <div className="text-center space-y-2">
          <img
            src="/logo.jpg"
            alt="Amirable Hotel & Hospitality Logo"
            className="h-20 w-auto mx-auto object-contain bg-white rounded-lg p-1.5 border border-slate-200 shadow-sm"
          />

          <h2 className="font-bold text-xl text-[color:var(--brand)] tracking-wide uppercase">
            AMIRABLE HOTEL & HOSPITALITY
          </h2>
          <p className="text-gray-500 text-xs">{serverMode ? 'Shared Network Edition' : 'Offline Hotel Management System'}</p>
        </div>

        {/* Server connection: LAN IP or HTTPS tunnel URL */}
        <div className="bg-[color:var(--surface-cream)] border border-[color:var(--border-subtle)] rounded p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-[color:var(--brand)] text-xs">
            <Server className="w-3.5 h-3.5" /> Shared Server Connection
          </div>
          <form onSubmit={handleConnectServer} className="flex gap-1.5">
            <input
              type="text"
              value={serverUrlInput}
              onChange={e => setServerUrlInput(e.target.value)}
              placeholder="http://192.168.1.10:4321"
              aria-label="Shared server URL"
              className="flex-1 min-w-0 p-2 border border-gray-300 rounded text-xs focus:border-[color:var(--gold)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={connecting}
              className="px-3 py-2 bg-[color:var(--brand)] text-white text-xs font-bold rounded hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
            >
              {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Connect'}
            </button>
          </form>
          {serverNotice && (
            <div className={`text-[11px] flex items-center gap-1 ${serverNotice.startsWith('Connected') || serverNotice.startsWith('Shared server') ? 'text-emerald-700' : 'text-[color:var(--red)]'}`}>
              {(serverNotice.startsWith('Connected') || serverNotice.startsWith('Shared server')) && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
              <span>{serverNotice}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 text-[11px] text-gray-600">
            <span>{serverMode ? 'Using shared server data' : 'Using this PC\'s local storage'}</span>
            <button type="button" onClick={serverMode ? handleUseLocalMode : handleConnectServer} className="font-semibold text-[color:var(--brand)] hover:underline">
              {serverMode ? 'Use this PC only' : 'Connect to server'}
            </button>
          </div>
          {canHostServer && !serverMode && (
            <button
              type="button"
              onClick={handlePromoteToServer}
              disabled={startingLocal || connecting}
              className="w-full mt-1 py-1.5 border border-[color:var(--brand)] text-[color:var(--brand)] rounded font-semibold text-[11px] hover:bg-[color:var(--surface)] disabled:opacity-60 flex items-center justify-center gap-1.5"
            >
              <Server className="w-3.5 h-3.5" />
              {startingLocal ? 'STARTING SHARED SERVER…' : 'This device is the server machine'}
            </button>
          )}
        </div>

        {error && (
          <div className="bg-[color:var(--surface-cream)] border border-[color:var(--red)] text-[color:var(--red)] p-3 rounded text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-[color:var(--red)]" />
            <span>{error}</span>
          </div>
        )}

        {showDiagnostics ? (
          /* Diagnostics + local Administrator password recovery */
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => { setShowDiagnostics(false); setRecoveryError(null); }}
              className="flex items-center gap-1 text-xs font-semibold text-[color:var(--brand)] hover:underline"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Back to sign in
            </button>

            <div className="bg-[color:var(--surface-cream)] border border-[color:var(--gold)] rounded p-3 space-y-1.5">
              <div className="font-semibold text-[color:var(--gold-dark)] text-xs flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" /> Sign-in diagnostics
              </div>
              <div className="text-xs text-gray-700">Storage: <b>{backendMode === 'tauri' ? 'SQLite (desktop)' : 'Browser localStorage'}</b></div>
              <div className="text-xs text-gray-700">Database loaded: <b>{backendMode === 'tauri' ? (hydrated ? 'Yes' : 'No — still loading or read failed') : 'N/A'}</b></div>
              {saveError && <div className="text-xs text-[color:var(--red)]">Storage error: {saveError}</div>}
              <div className="text-xs text-gray-700">Accounts found: <b>{users.length}</b></div>
              {users.length === 0 ? (
                <div className="text-xs text-[color:var(--red)]">
                  No accounts loaded. If this is an upgrade, the database may not be readable — see the storage status above.
                </div>
              ) : (
                <ul className="mt-1 space-y-1 max-h-32 overflow-auto border-t border-[color:var(--gold)] pt-1.5">
                  {users.map(u => {
                    const lu = u as User & { password?: string };
                    const storage = isHashedPassword(u.passwordHash)
                      ? 'PBKDF2 hash'
                      : lu.password ? 'legacy plaintext' : 'NO PASSWORD';
                    const lock = checkLockout(u);
                    return (
                      <li key={u.id} className="text-xs text-gray-700 flex flex-wrap gap-x-2">
                        <b>{u.username}</b>
                        <span>({u.role}, {u.status})</span>
                        <span>· {storage}</span>
                        {lock.locked && <span className="text-[color:var(--red)]">· LOCKED {Math.ceil(lock.remainingMs / 60000)}m</span>}
                        {u.mustChangePassword && <span>· change required</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {adminUsers.length > 0 && (
              <form onSubmit={handleRecoverySubmit} className="space-y-3 border-t border-gray-300 pt-3">
                <div className="font-semibold text-[color:var(--brand)] text-xs">
                  Local Administrator Password Recovery
                </div>
                <p className="text-xs text-gray-600">
                  Available on this workstation only. Resets the selected Administrator password and clears any lockout — all hotel data is preserved.
                </p>
                {recoveryError && (
                  <div className="bg-[color:var(--surface-cream)] border border-[color:var(--red)] text-[color:var(--red)] p-2 rounded text-xs">
                    {recoveryError}
                  </div>
                )}
                <div>
                  <label htmlFor="recovery-account" className="block font-semibold text-gray-700 mb-1">Administrator account *</label>
                  <select
                    id="recovery-account"
                    value={recoveryId}
                    onChange={e => setRecoveryId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full p-2 border border-gray-300 rounded text-xs focus:border-[color:var(--gold)] focus:outline-none"
                  >
                    <option value="">Select account…</option>
                    {adminUsers.map(u => (
                      <option key={u.id} value={u.id}>{u.username} ({u.fullname})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="loginmodal-new-password-0">New password *</label>
                  <input id="loginmodal-new-password-0"
                    type="password"
                    value={recoveryPass}
                    onChange={e => setRecoveryPass(e.target.value)}
                    placeholder="At least 8 chars with letters and numbers"
                    className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="loginmodal-confirm-new-password-1">Confirm new password *</label>
                  <input id="loginmodal-confirm-new-password-1"
                    type="password"
                    value={recoveryConfirm}
                    onChange={e => setRecoveryConfirm(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-gradient-to-r from-[color:var(--brand)] to-[color:var(--brand-light)] text-white font-bold rounded shadow hover:opacity-95 disabled:opacity-60"
                >
                  {busy ? 'RESETTING...' : 'RESET PASSWORD & SIGN IN'}
                </button>
              </form>
            )}
          </div>
        ) : showChangePassPrompt && currentUser ? (
          /* Password Update Form */
          <form onSubmit={handlePasswordChangeSubmit} className="space-y-4">
            <div className="text-center bg-[color:var(--surface-cream)] p-3 border border-[color:var(--gold)] rounded">
              <span className="font-semibold text-[color:var(--gold-dark)] text-xs">
                Security Notice: Set Your Password
              </span>
              <p className="text-xs text-gray-600 mt-1">
                Minimum 8 characters, including at least one letter and one number.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="loginmodal-new-password-2">New Password *</label>
              <input id="loginmodal-new-password-2"
                type="password"
                value={newPass}
                onChange={e => setNewPass(e.target.value)}
                placeholder="At least 8 chars with letters and numbers"
                className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="loginmodal-confirm-new-password-3">Confirm New Password *</label>
              <input id="loginmodal-confirm-new-password-3"
                type="password"
                value={confirmPass}
                onChange={e => setConfirmPass(e.target.value)}
                placeholder="Confirm password"
                className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-gradient-to-r from-[color:var(--brand)] to-[color:var(--brand-light)] text-white font-bold rounded shadow hover:opacity-95 disabled:opacity-60"
            >
              {busy ? 'UPDATING...' : 'UPDATE PASSWORD & ENTER SYSTEM'}
            </button>
          </form>
        ) : (
          /* Normal Sign-In Form */
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="loginmodal-username-4">Username *</label>
              <input id="loginmodal-username-4"
                type="text"
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Enter your username"
                className="w-full p-2.5 border border-gray-300 rounded font-medium focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="loginmodal-password-5">Password *</label>
              <input id="loginmodal-password-5"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 bg-gradient-to-r from-[color:var(--brand)] to-[color:var(--brand-light)] text-white text-xs font-bold rounded shadow-md hover:opacity-95 transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              {busy ? 'SIGNING IN...' : 'SIGN IN TO AMIRABLE HM'}
            </button>

            {serverMode ? (
              <p className="text-[11px] text-gray-500 text-center">
                Shared server mode — ask the server administrator to reset passwords or create accounts.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => { setShowDiagnostics(true); setError(null); }}
                className="w-full text-center text-xs font-semibold text-[color:var(--brand)] hover:underline flex items-center justify-center gap-1"
              >
                <Wrench className="w-3 h-3" /> Trouble signing in? Diagnostics &amp; local recovery
              </button>
            )}
          </form>
        )}

        <div className="text-center text-xs text-gray-500 border-t pt-3">
          &copy; 2026 Amirable Hotel & Hospitality. {serverMode ? 'Shared Network Edition.' : 'Standalone Offline Desktop Utility.'}
        </div>
      </div>
    </div>
  );
};
