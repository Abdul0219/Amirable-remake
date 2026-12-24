import React, { useState } from 'react';
import { AlertCircle, Wrench, ChevronLeft } from 'lucide-react';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useSyncStore } from '../store/syncStore';
import { User } from '../types';
import { hashPassword, verifyPassword, verifyLegacyPassword, isHashedPassword, validatePasswordPolicy } from '../lib/crypto';
import { MAX_FAILED_ATTEMPTS, checkLockout, recordFailedAttempt, clearFailedAttempts } from '../lib/auth';

export const LoginModal: React.FC = () => {
  const users = useDataStore(s => s.users);
  const setUsers = useDataStore(s => s.setUsers);
  const currentUser = useAuthStore(s => s.currentUser);
  const showChangePassPrompt = useAuthStore(s => s.showChangePassPrompt);
  const login = useAuthStore(s => s.login);
  const updateCurrentUser = useAuthStore(s => s.updateCurrentUser);
  const setCurrentUser = useAuthStore(s => s.setCurrentUser);
  const setShowChangePassPrompt = useAuthStore(s => s.setShowChangePassPrompt);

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
    <div className="min-h-screen bg-gradient-to-br from-[color:var(--brand-deep)] via-[color:var(--brand)] to-[color:var(--brand-deep)] flex items-center justify-center p-4">
      <div className="bg-[color:var(--surface-cream-light)] rounded-xl shadow-2xl border border-[color:var(--gold)] max-w-md w-full p-8 text-xs text-gray-800 space-y-6">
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
          <p className="text-gray-500 text-xs">Offline Hotel Management System</p>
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

            <button
              type="button"
              onClick={() => { setShowDiagnostics(true); setError(null); }}
              className="w-full text-center text-xs font-semibold text-[color:var(--brand)] hover:underline flex items-center justify-center gap-1"
            >
              <Wrench className="w-3 h-3" /> Trouble signing in? Diagnostics &amp; local recovery
            </button>
          </form>
        )}

        <div className="text-center text-xs text-gray-500 border-t pt-3">
          &copy; 2026 Amirable Hotel & Hospitality. Standalone Offline Desktop Utility.
        </div>
      </div>
    </div>
  );
};
