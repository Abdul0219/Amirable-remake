import React, { useState } from 'react';
import { Shield, Building2, CheckCircle2, Sparkles, Server } from 'lucide-react';
import { User, SystemSettings } from '../types';
import { useUIStore } from '../store/uiStore';
import { hashPassword, validatePasswordPolicy } from '../lib/crypto';
import { canStartLocalServer } from '../lib/localServer';

interface FirstTimeSetupWizardProps {
  onCompleteSetup: (payload: {
    adminUser: User;
    settings: SystemSettings;
    seedSampleData: boolean;
    /** Operator ticked "this device is the server machine". */
    startLocalServer?: boolean;
    /**
     * Plaintext admin password (never persisted). Only used to sign the
     * operator in against the just-started loopback server after bootstrap.
     */
    adminPassword?: string;
  }) => void | Promise<void>;
}

export const FirstTimeSetupWizard: React.FC<FirstTimeSetupWizardProps> = ({ onCompleteSetup }) => {
  const showToast = useUIStore(s => s.showToast);
  const [step, setStep] = useState<number>(1);

  // Step 1: Admin Account — no seeded credentials; operator must choose their own
  const [username, setUsername] = useState('');
  const [fullname, setFullname] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  // Step 2: Hotel Profile
  const [hotelName, setHotelName] = useState('Amirable Hotel & Hospitality');
  const [address, setAddress] = useState('No. 3 Park Lane Street, Jiyola, Adamawa State');
  const [phone, setPhone] = useState('09139184899, 09121412994');
  const [currency, setCurrency] = useState('NAIRA');

  // Step 3: Seed Data
  const [seedSampleData, setSeedSampleData] = useState(true);

  // Step 3: Server role — only offered when the desktop shell can spawn the
  // bundled shared server (browser builds cannot).
  const [isServerMachine, setIsServerMachine] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const canHostServer = canStartLocalServer();

  const handleNextStep1 = () => {
    if (!username.trim() || !fullname.trim() || !password.trim()) {
      showToast('All fields are required.', 'error');
      return;
    }

    const policyError = validatePasswordPolicy(password);
    if (policyError) {
      showToast(policyError, 'error');
      return;
    }

    if (password !== confirmPass) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    setStep(2);
  };

  const handleNextStep2 = () => {
    if (!hotelName.trim()) {
      showToast('Hotel Name is required.', 'error');
      return;
    }
    setStep(3);
  };

  const handleFinish = async () => {
    const policyError = validatePasswordPolicy(password);
    if (policyError) {
      showToast(policyError, 'error');
      setStep(1);
      return;
    }
    let passwordHash: string;
    try {
      passwordHash = await hashPassword(password);
    } catch {
      showToast('Unable to secure password. Please try again.', 'error');
      return;
    }
    const adminUser: User = {
      id: 1,
      username: username.trim(),
      passwordHash,
      fullname: fullname.trim(),
      role: 'Admin',
      status: 'Active',
      failedAttempts: 0,
      mustChangePassword: false,
      createdAt: new Date().toISOString()
    };

    const settings: SystemSettings = {
      hotel_name: hotelName.trim(),
      hotel_address: address.trim(),
      hotel_phone: phone.trim(),
      currency,
      footer_text: 'Cheques not acceptable unless previously approved'
    };

    if (finishing) return;
    setFinishing(true);
    try {
      await onCompleteSetup({
        adminUser,
        settings,
        seedSampleData,
        startLocalServer: canHostServer && isServerMachine,
        adminPassword: password
      });
    } finally {
      setFinishing(false);
    }
  };

  return (
    <div className="overlay-scroll desktop-scrollbar h-dvh bg-gradient-to-br from-[color:var(--brand-deep)] via-[color:var(--brand)] to-[color:var(--brand-deep)] flex items-center justify-center p-4">
      <div className="modal-modern bg-[color:var(--surface)] rounded-[var(--radius-xl)] shadow-[var(--shadow-modal)] border border-[color:var(--border-subtle)] max-w-xl w-full p-8 space-y-6 text-xs text-[color:var(--text-primary)]">
        {/* Header */}
        <div className="text-center space-y-2 border-b border-[color:var(--border-beige)] pb-4">
          <img
            src="/logo.jpg"
            alt="Amirable Hotel & Hospitality Logo"
            className="h-16 w-auto mx-auto object-contain bg-white rounded-lg p-1 border border-slate-200 shadow-sm"
          />
          <div className="flex justify-center items-center gap-2">
            <Sparkles className="w-5 h-5 text-[color:var(--blue-accent)]" />
            <h1 className="font-bold text-xl text-[color:var(--brand)] uppercase tracking-wide">
              Amirable Hotel & Hospitality Initial Setup
            </h1>
          </div>
          <p className="text-gray-500 text-xs">Configure system defaults & offline operation options</p>

          {/* Steps Indicator */}
          <div className="flex justify-between items-center pt-3 text-xs font-bold text-gray-500 max-w-md mx-auto">
            <span className={step >= 1 ? 'text-[color:var(--brand)]' : ''}>1. Admin</span>
            <span>→</span>
            <span className={step >= 2 ? 'text-[color:var(--brand)]' : ''}>2. Profile</span>
            <span>→</span>
            <span className={step >= 3 ? 'text-[color:var(--brand)]' : ''}>3. Complete</span>
          </div>
        </div>

        {/* Step 1: Admin Account */}
        {step === 1 && (
          <div className="space-y-4">
            <h3 className="font-semibold text-sm text-[color:var(--brand)] flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[color:var(--gold)]" />
              Step 1: Create Administrator Credentials
            </h3>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-admin-username-0">Admin Username *</label>
              <input id="firsttimesetupwizard-admin-username-0"
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. A.Adam"
                className="w-full p-2 border border-gray-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-administrator-full-name-1">Administrator Full Name *</label>
              <input id="firsttimesetupwizard-administrator-full-name-1"
                type="text"
                value={fullname}
                onChange={e => setFullname(e.target.value)}
                placeholder="Full name"
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-password-2">Password *</label>
                <input id="firsttimesetupwizard-password-2"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="8+ chars, letters & numbers"
                  className="w-full p-2 border border-gray-300 rounded"
                />
                <p className="text-xs text-gray-500 mt-1">Min 8 chars, at least one letter and one number.</p>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-confirm-password-3">Confirm Password *</label>
                <input id="firsttimesetupwizard-confirm-password-3"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPass}
                  onChange={e => setConfirmPass(e.target.value)}
                  placeholder="Confirm password"
                  className="w-full p-2 border border-gray-300 rounded"
                />
              </div>
            </div>

            <button
              onClick={handleNextStep1}
              className="w-full py-2.5 bg-[color:var(--brand)] text-white font-bold rounded shadow hover:bg-[color:var(--brand-dark)] mt-4"
            >
              CONTINUE TO HOTEL PROFILE →
            </button>
          </div>
        )}

        {/* Step 2: Hotel Profile */}
        {step === 2 && (
          <div className="space-y-4">
            <h3 className="font-semibold text-sm text-[color:var(--brand)] flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-[color:var(--gold)]" />
              Step 2: Hotel & Organization Profile
            </h3>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-hotel-organization-name-4">Hotel / Organization Name *</label>
              <input id="firsttimesetupwizard-hotel-organization-name-4"
                type="text"
                value={hotelName}
                onChange={e => setHotelName(e.target.value)}
                placeholder="Hotel name"
                className="w-full p-2 border border-gray-300 rounded font-bold text-[color:var(--brand)]"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-full-physical-address-5">Full Physical Address</label>
              <input id="firsttimesetupwizard-full-physical-address-5"
                type="text"
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Hotel address"
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-telephone-numbers-6">Telephone Numbers</label>
              <input id="firsttimesetupwizard-telephone-numbers-6"
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="e.g. 09139184899, 09121412994"
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="firsttimesetupwizard-operating-currency-7">Operating Currency</label>
              <select id="firsttimesetupwizard-operating-currency-7"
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

            <div className="flex justify-between gap-3 pt-2">
              <button
                onClick={() => setStep(1)}
                className="px-4 py-2 border rounded font-semibold text-gray-700"
              >
                ← Back
              </button>
              <button
                onClick={handleNextStep2}
                className="px-6 py-2 bg-[color:var(--brand)] text-white font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
              >
                CONTINUE TO TAX DEFAULTS →
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Complete & Optional Seed */}
        {step === 3 && (
          <div className="space-y-4">
            <h3 className="font-semibold text-sm text-[color:var(--brand)] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[color:var(--green)]" />
              Step 3: Initial Data Seed Selection
            </h3>

            <div className="p-4 bg-gray-50 border border-gray-200 rounded space-y-2">
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedSampleData}
                  onChange={e => setSeedSampleData(e.target.checked)}
                  className="w-4 h-4 text-[color:var(--brand)]"
                />
                Pre-load Standard Categories & Demonstration Inventory
              </label>
              <p className="text-gray-500 text-xs pl-6">
                Check this option to pre-populate standard room categories (Block Annex, Main, Standard, Bronx), sample rooms, and menu items.
                Uncheck for a 100% blank hotel database.
              </p>
            </div>

            {canHostServer && (
              <div className="p-4 bg-blue-50 border border-blue-200 rounded space-y-2">
                <label className="flex items-center gap-2 font-semibold cursor-pointer text-[color:var(--brand)]">
                  <input
                    type="checkbox"
                    checked={isServerMachine}
                    onChange={e => setIsServerMachine(e.target.checked)}
                    className="w-4 h-4 text-[color:var(--brand)]"
                    disabled={finishing}
                  />
                  <Server className="w-4 h-4 text-[color:var(--brand)]" />
                  This device is the server machine
                </label>
                <p className="text-gray-600 text-xs pl-6">
                  Tick this on the ONE computer that will hold the hotel's records. Other
                  PCs, tablets and phones connect to it across the hotel network. The
                  shared server starts automatically with the app; other devices enter
                  this computer's address on their sign-in screen.
                </p>
                <p className="text-gray-500 text-xs pl-6">
                  Do not tick this on a computer that will only connect to another server.
                </p>
              </div>
            )}

            <div className="flex justify-between gap-3 pt-2">
              <button
                onClick={() => setStep(2)}
                disabled={finishing}
                className="px-4 py-2 border rounded font-semibold text-gray-700 disabled:opacity-50"
              >
                ← Back
              </button>
              <button
                onClick={handleFinish}
                disabled={finishing}
                className="px-8 py-2.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white font-bold text-sm rounded shadow transition-transform hover:scale-105 disabled:opacity-60 disabled:hover:scale-100"
              >
                {finishing
                  ? (isServerMachine ? 'STARTING SHARED SERVER…' : 'INITIALIZING…')
                  : 'FINISH & INITIALIZE SYSTEM'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
