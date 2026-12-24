import React, { useRef, useState } from 'react';
import { UserCog, X } from 'lucide-react';
import { Guest } from '../types';
import { useModalA11y } from '../lib/useModalA11y';

interface EditGuestModalProps {
  guest: Guest;
  onClose: () => void;
  onSubmit: (updates: Partial<Guest>) => void;
}

export const EditGuestModal: React.FC<EditGuestModalProps> = ({ guest, onClose, onSubmit }) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  useModalA11y(onClose, true, overlayRef);

  const [firstname, setFirstname] = useState(guest.firstname || '');
  const [surname, setSurname] = useState(guest.surname || '');
  const [phone, setPhone] = useState(guest.phone || '');
  const [address, setAddress] = useState(guest.address || '');
  const [passportNo, setPassportNo] = useState(guest.passport_no || '');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!firstname.trim() || !surname.trim()) {
      setError('First name and surname are required.');
      return;
    }
    onSubmit({
      firstname: firstname.trim(),
      surname: surname.trim(),
      phone: phone.trim(),
      address: address.trim(),
      passport_no: passportNo.trim(),
    });
  };

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 bg-black/60 z-[1200] flex items-center justify-center p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-guest-title"
        className="max-w-lg w-full bg-[color:var(--surface-cream-light)] border border-[color:var(--gold)] rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 bg-[color:var(--brand)] text-white px-5 py-3">
          <div className="flex items-center gap-2">
            <UserCog className="w-5 h-5" aria-hidden="true" />
            <h2 id="edit-guest-title" className="font-bold text-sm uppercase tracking-tight">
              Edit Guest Profile
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit guest dialog"
            className="rounded p-1 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="guest-firstname" className="block text-xs font-bold text-[color:var(--brand)] mb-1">First name *</label>
              <input
                id="guest-firstname"
                autoFocus
                value={firstname}
                onChange={e => { setFirstname(e.target.value); setError(null); }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor="guest-surname" className="block text-xs font-bold text-[color:var(--brand)] mb-1">Surname *</label>
              <input
                id="guest-surname"
                value={surname}
                onChange={e => { setSurname(e.target.value); setError(null); }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="guest-phone" className="block text-xs font-bold text-[color:var(--brand)] mb-1">Phone</label>
              <input
                id="guest-phone"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor="guest-passport" className="block text-xs font-bold text-[color:var(--brand)] mb-1">Passport / ID No.</label>
              <input
                id="guest-passport"
                value={passportNo}
                onChange={e => setPassportNo(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="guest-address" className="block text-xs font-bold text-[color:var(--brand)] mb-1">Address</label>
            <textarea
              id="guest-address"
              rows={2}
              value={address}
              onChange={e => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
            />
          </div>

          {error && (
            <p role="alert" className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-[color:var(--red-dark)]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[color:var(--border-beige)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 bg-white rounded text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white rounded text-xs font-bold"
            >
              Save changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
