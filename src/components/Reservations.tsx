import React, { useState } from 'react';
import { Calendar, UserCheck } from 'lucide-react';
import { Reservation } from '../types';
import { todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface ReservationsProps {
  onAddReservation: (reservation: Partial<Reservation>) => void;
  onConvertToCheckIn: (reservationId: number) => void;
}

export const Reservations: React.FC<ReservationsProps> = ({
  onAddReservation,
  onConvertToCheckIn
}) => {
  const reservations = useDataStore(s => s.reservations);
  const categories = useDataStore(s => s.categories);
  const showToast = useUIStore(s => s.showToast);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [arrival, setArrival] = useState(todayStr());
  const [departure, setDeparture] = useState(todayStr());
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 1);
  const [status, setStatus] = useState<'Confirmed' | 'Waitlisted' | 'Cancelled'>('Confirmed');
  const [requests, setRequests] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Guest name is required.', 'error');
      return;
    }

    onAddReservation({
      name: name.trim(),
      phone,
      email,
      arrival,
      departure,
      category_id: categoryId,
      status,
      requests
    });

    setName('');
    setPhone('');
    setEmail('');
    setRequests('');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Calendar className="w-6 h-6 text-[color:var(--gold)]" />
          RESERVATION MANAGEMENT
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Book advance reservations and convert to active guest check-ins</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <form onSubmit={handleSubmit} className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-3 text-xs">
          <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">New Advance Reservation</h3>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-guest-name-0">Guest Name *</label>
            <input id="reservations-guest-name-0"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Full name"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-phone-1">Phone</label>
              <input id="reservations-phone-1"
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-email-2">Email</label>
              <input id="reservations-email-2"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-arrival-date-3">Arrival Date</label>
              <input id="reservations-arrival-date-3"
                type="date"
                value={arrival}
                onChange={e => setArrival(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-departure-date-4">Departure Date</label>
              <input id="reservations-departure-date-4"
                type="date"
                value={departure}
                onChange={e => setDeparture(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-category-5">Category</label>
              <select id="reservations-category-5"
                value={categoryId}
                onChange={e => setCategoryId(Number(e.target.value))}
                className="w-full p-2 border border-gray-300 rounded"
              >
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-status-6">Status</label>
            <select id="reservations-status-6"
              value={status}
              onChange={e => setStatus(e.target.value as any)}
              className="w-full p-2 border border-gray-300 rounded"
            >
              <option value="Confirmed">Confirmed</option>
              <option value="Waitlisted">Waitlisted</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="reservations-special-requests-7">Special Requests</label>
            <textarea id="reservations-special-requests-7"
              rows={2}
              value={requests}
              onChange={e => setRequests(e.target.value)}
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[color:var(--brand)] text-white font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
          >
            CREATE RESERVATION
          </button>
        </form>

        {/* List */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden p-4 space-y-2">
          <h3 className="font-semibold text-xs text-[color:var(--brand)]">Upcoming Reservation Books</h3>
          <table className="w-full text-xs text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-2.5">Guest</th>
                <th className="p-2.5">Arrival → Departure</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Check-In</th>
              </tr>
            </thead>
            <tbody>
                {reservations.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-gray-500">
                    No active reservations recorded.
                  </td>
                </tr>
              ) : (
                reservations.map(r => (
                  <tr key={r.id} className="border-t border-gray-100 hover:bg-[color:var(--surface-cream)]">
                    <td className="p-2.5">
                      <div className="font-bold text-[color:var(--brand)]">{r.name}</div>
                      <div className="text-xs text-gray-500">{r.phone || 'No phone'}</div>
                    </td>
                    <td className="p-2.5">{r.arrival} → {r.departure}</td>
                    <td className="p-2.5 text-center">
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-gray-100 uppercase">
                        {r.status}
                      </span>
                    </td>
                    <td className="p-2.5 text-center">
                      {r.status !== 'Checked In' && r.status !== 'Cancelled' ? (
                        <button
                          onClick={() => onConvertToCheckIn(r.id)}
                          className="flex items-center gap-1 mx-auto px-2.5 py-1 bg-[color:var(--green)] text-white rounded text-xs font-bold hover:bg-[color:var(--green-dark)]"
                        >
                          <UserCheck className="w-3 h-3" />
                          Check-In
                        </button>
                      ) : (
                        <span className="text-xs text-gray-500 font-medium">N/A</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
