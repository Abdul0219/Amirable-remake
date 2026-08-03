import React, { useState } from 'react';
import { KeyRound, Shield, AlertCircle, Sparkles } from 'lucide-react';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';

export const LoginModal: React.FC = () => {
  const users = useDataStore(s => s.users);
  const currentUser = useAuthStore(s => s.currentUser);
  const showChangePassPrompt = useAuthStore(s => s.showChangePassPrompt);
  const login = useAuthStore(s => s.login);
  const updateCurrentUser = useAuthStore(s => s.updateCurrentUser);
  const setShowChangePassPrompt = useAuthStore(s => s.setShowChangePassPrompt);

  const [username, setUsername] = useState('A.Adam');
  const [password, setPassword] = useState('235711');
  const [error, setError] = useState<string | null>(null);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password.trim()) {
      setError('Please enter both username and password.');
      return;
    }

    const user = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());

    if (!user) {
      setError('Invalid username or password.');
      return;
    }

    if (user.status !== 'Active') {
      setError('Your account is disabled. Contact your administrator.');
      return;
    }

    if (user.failedAttempts >= 5) {
      setError('Account locked due to 5 failed login attempts. Contact Administrator.');
      return;
    }

    if (user.password !== password.trim()) {
      const updatedAttempts = (user.failedAttempts || 0) + 1;
      user.failedAttempts = updatedAttempts;
      setError(`Invalid password. Attempt ${updatedAttempts} of 5.`);
      return;
    }

    // Success
    user.failedAttempts = 0;
    user.lastLogin = new Date().toISOString();
    login(user);
  };

  const handlePasswordChangeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!newPass.trim() || !confirmPass.trim()) {
      setError('Please fill in both password fields.');
      return;
    }

    if (!/^\d{6}$/.test(newPass.trim())) {
      setError('Password must be exactly 6 numeric digits.');
      return;
    }

    if (newPass !== confirmPass) {
      setError('Passwords do not match.');
      return;
    }

    if (currentUser) {
      updateCurrentUser({ password: newPass.trim(), mustChangePassword: false });
      setShowChangePassPrompt(false);
    }
  };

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

        {showChangePassPrompt && currentUser ? (
          /* Password Update Form */
          <form onSubmit={handlePasswordChangeSubmit} className="space-y-4">
            <div className="text-center bg-[color:var(--surface-cream)] p-3 border border-[color:var(--gold)] rounded">
              <span className="font-semibold text-[color:var(--gold-dark)] text-xs">
                Security Notice: Update Password
              </span>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">New 6-Digit Password *</label>
              <input
                type="password"
                maxLength={6}
                value={newPass}
                onChange={e => setNewPass(e.target.value)}
                placeholder="6 digits"
                className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Confirm New Password *</label>
              <input
                type="password"
                maxLength={6}
                value={confirmPass}
                onChange={e => setConfirmPass(e.target.value)}
                placeholder="Confirm password"
                className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-gradient-to-r from-[color:var(--brand)] to-[color:var(--brand-light)] text-white font-bold rounded shadow hover:opacity-95"
            >
              UPDATE PASSWORD & ENTER SYSTEM
            </button>
          </form>
        ) : (
          /* Normal Sign-In Form */
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Username *</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. A.Adam"
                className="w-full p-2.5 border border-gray-300 rounded font-medium focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Password (6 Digits) *</label>
              <input
                type="password"
                maxLength={6}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="6-digit password"
                className="w-full p-2.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-gradient-to-r from-[color:var(--brand)] to-[color:var(--brand-light)] text-white text-xs font-bold rounded shadow-md hover:opacity-95 transition-transform hover:-translate-y-0.5"
            >
              SIGN IN TO AMIRABLE HM
            </button>
          </form>
        )}

        <div className="text-center text-[10px] text-gray-500 border-t pt-3">
          &copy; 2026 Amirable Hotel & Hospitality. Standalone Offline Desktop Utility.
        </div>
      </div>
    </div>
  );
};
