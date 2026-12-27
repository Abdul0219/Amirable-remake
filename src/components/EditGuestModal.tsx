import React, { useState } from 'react';
import { UserCog } from 'lucide-react';
import { Guest } from '../types';
import { Button, Field, ModalShell } from './ui';

interface EditGuestModalProps {
  guest: Guest;
  onClose: () => void;
  onSubmit: (updates: Partial<Guest>) => void;
}

export const EditGuestModal: React.FC<EditGuestModalProps> = ({ guest, onClose, onSubmit }) => {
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
    <ModalShell
      title="Edit Guest Profile"
      subtitle="Update the guest's contact and identification details"
      icon={<UserCog className="w-5 h-5" aria-hidden="true" />}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={handleSubmit}>Save changes</Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" htmlFor="guest-firstname" required>
            <input
              id="guest-firstname"
              autoFocus
              value={firstname}
              onChange={e => { setFirstname(e.target.value); setError(null); }}
              className="ui-input"
            />
          </Field>
          <Field label="Surname" htmlFor="guest-surname" required>
            <input
              id="guest-surname"
              value={surname}
              onChange={e => { setSurname(e.target.value); setError(null); }}
              className="ui-input"
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phone" htmlFor="guest-phone">
            <input
              id="guest-phone"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="ui-input"
            />
          </Field>
          <Field label="Passport / ID No." htmlFor="guest-passport">
            <input
              id="guest-passport"
              value={passportNo}
              onChange={e => setPassportNo(e.target.value)}
              className="ui-input"
            />
          </Field>
        </div>
        <Field label="Address" htmlFor="guest-address">
          <textarea
            id="guest-address"
            rows={2}
            value={address}
            onChange={e => setAddress(e.target.value)}
            className="ui-input !min-h-[64px]"
          />
        </Field>

        {error && (
          <p role="alert" className="rounded-[var(--radius-sm)] border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-[color:var(--red-dark)]">
            {error}
          </p>
        )}
      </form>
    </ModalShell>
  );
};
