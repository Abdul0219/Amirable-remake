import React, { useState } from 'react';
import { Users, Search, Edit2, Trash2, Plus, X } from 'lucide-react';
import { Guest } from '../types';
import { requestConfirm } from '../lib/dialogs';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { useTableSort } from '../lib/tableSort';

const GUEST_SORT = {
  guest_id: (g: Guest) => g.guest_id,
  name: (g: Guest) => `${g.firstname} ${g.surname}`,
  designation: (g: Guest) => g.designation || '',
  nationality: (g: Guest) => g.nationality || '',
  phone: (g: Guest) => g.phone || '',
} as const;

interface GuestListProps {}

export const GuestList: React.FC<GuestListProps> = () => {
  const guests = useDataStore(s => s.guests);
  const currentUser = useAuthStore(s => s.currentUser);
  const showToast = useUIStore(s => s.showToast);
  const isAdmin = currentUser?.role === 'Admin';

  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editGuest, setEditGuest] = useState<Guest | null>(null);

  const [firstname, setFirstname] = useState('');
  const [surname, setSurname] = useState('');
  const [phone, setPhone] = useState('');
  const [nationality, setNationality] = useState('Nigerian');
  const [address, setAddress] = useState('');
  const [designation, setDesignation] = useState('Mr');
  const [sex, setSex] = useState('M');

  const filteredGuests = guests.filter(g => {
    const q = search.toLowerCase();
    return (
      !q ||
      g.firstname.toLowerCase().includes(q) ||
      g.surname.toLowerCase().includes(q) ||
      (g.phone && g.phone.includes(q)) ||
      g.nationality.toLowerCase().includes(q) ||
      g.guest_id.toLowerCase().includes(q)
    );
  });

  const { sorted: sortedGuests, sortBy, indicator, ariaSort } = useTableSort(filteredGuests, GUEST_SORT);

  const openEdit = (g: Guest) => {
    setEditGuest(g);
    setFirstname(g.firstname);
    setSurname(g.surname);
    setPhone(g.phone || '');
    setNationality(g.nationality || 'Nigerian');
    setAddress(g.address || '');
    setDesignation(g.designation || 'Mr');
    setSex(g.sex || 'M');
  };

  const openAdd = () => {
    setEditGuest(null);
    setFirstname('');
    setSurname('');
    setPhone('');
    setNationality('Nigerian');
    setAddress('');
    setDesignation('Mr');
    setSex('M');
    setShowAddModal(true);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstname.trim() || !surname.trim()) {
      showToast('First name and surname are required.', 'error');
      return;
    }
    const newG: Guest = {
      id: Date.now(),
      guest_id: String(Math.floor(1000 + Math.random() * 9000)),
      firstname: firstname.trim(),
      surname: surname.trim(),
      phone,
      nationality,
      address,
      designation,
      sex,
      created_at: new Date().toISOString()
    };
    useDataStore.getState().addGuest(newG);
    showToast(`Guest ${newG.firstname} ${newG.surname} added.`, 'success');
    setShowAddModal(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editGuest) return;
    if (!firstname.trim() || !surname.trim()) {
      showToast('First name and surname are required.', 'error');
      return;
    }
    useDataStore.getState().updateGuest(editGuest.id, {
      ...editGuest,
      firstname: firstname.trim(),
      surname: surname.trim(),
      phone,
      nationality,
      address,
      designation,
      sex
    });
    showToast('Guest updated.', 'success');
    setEditGuest(null);
  };

  const editModalOpen = editGuest !== null;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex justify-between items-center border-b border-[color:var(--border-beige-light)] pb-3">
        <div>
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Users className="w-6 h-6 text-[color:var(--gold)]" />
            GUEST DIRECTORY
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Master directory of all registered hotel guests</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-500" />
            <input
              type="text"
              placeholder="Search by name, phone, ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[color:var(--border-beige-mid)] rounded focus:outline-none focus:border-[color:var(--gold)]"
            />
          </div>

          {isAdmin && (
            <button
              onClick={openAdd}
              className="px-3 py-1.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-bold rounded flex items-center gap-1 shadow transition-colors"
            >
              <Plus className="w-4 h-4" /> ADD GUEST
            </button>
          )}
        </div>
      </div>

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 z-[1000] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-md w-full p-6 border border-[color:var(--gold)]">
            <h3 className="font-serif font-bold text-base text-[color:var(--brand)] border-b pb-2 mb-4">
              Create New Guest Profile
            </h3>
            <form onSubmit={handleAddSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-designation-0">Designation</label>
                  <input id="guestlist-designation-0" type="text" value={designation} onChange={e => setDesignation(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-sex-1">Sex</label>
                  <select id="guestlist-sex-1" value={sex} onChange={e => setSex(e.target.value)} className="w-full p-2 border border-gray-300 rounded">
                    <option value="M">Male</option>
                    <option value="F">Female</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-first-name-2">First Name *</label>
                  <input id="guestlist-first-name-2" type="text" value={firstname} onChange={e => setFirstname(e.target.value)} className="w-full p-2 border border-gray-300 rounded" required />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-surname-3">Surname *</label>
                  <input id="guestlist-surname-3" type="text" value={surname} onChange={e => setSurname(e.target.value)} className="w-full p-2 border border-gray-300 rounded" required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-phone-number-4">Phone Number</label>
                  <input id="guestlist-phone-number-4" type="text" value={phone} onChange={e => setPhone(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-nationality-5">Nationality</label>
                  <input id="guestlist-nationality-5" type="text" value={nationality} onChange={e => setNationality(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-address-6">Address</label>
                <input id="guestlist-address-6" type="text" value={address} onChange={e => setAddress(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 border border-gray-300 rounded text-gray-700">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-[color:var(--brand)] text-white font-bold rounded hover:bg-[color:var(--brand-dark)]">SAVE GUEST PROFILE</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[1000] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-md w-full p-6 border border-[color:var(--gold)]">
            <div className="flex justify-between items-center border-b pb-2 mb-4">
              <h3 className="font-serif font-bold text-base text-[color:var(--brand)]">Edit Guest Profile</h3>
              <button onClick={() => setEditGuest(null)} className="p-1 hover:bg-gray-100 rounded">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-designation-7">Designation</label>
                  <input id="guestlist-designation-7" type="text" value={designation} onChange={e => setDesignation(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-sex-8">Sex</label>
                  <select id="guestlist-sex-8" value={sex} onChange={e => setSex(e.target.value)} className="w-full p-2 border border-gray-300 rounded">
                    <option value="M">Male</option>
                    <option value="F">Female</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-first-name-9">First Name *</label>
                  <input id="guestlist-first-name-9" type="text" value={firstname} onChange={e => setFirstname(e.target.value)} className="w-full p-2 border border-gray-300 rounded" required />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-surname-10">Surname *</label>
                  <input id="guestlist-surname-10" type="text" value={surname} onChange={e => setSurname(e.target.value)} className="w-full p-2 border border-gray-300 rounded" required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-phone-number-11">Phone Number</label>
                  <input id="guestlist-phone-number-11" type="text" value={phone} onChange={e => setPhone(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-nationality-12">Nationality</label>
                  <input id="guestlist-nationality-12" type="text" value={nationality} onChange={e => setNationality(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="guestlist-address-13">Address</label>
                <input id="guestlist-address-13" type="text" value={address} onChange={e => setAddress(e.target.value)} className="w-full p-2 border border-gray-300 rounded" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setEditGuest(null)} className="px-4 py-2 border border-gray-300 rounded text-gray-700">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-[color:var(--brand)] text-white font-bold rounded hover:bg-[color:var(--brand-dark)]">UPDATE GUEST PROFILE</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="bg-white rounded border border-[color:var(--border-beige)] shadow-sm max-h-[65vh] overflow-auto">
        <table className="w-full text-xs text-left">
          <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white font-semibold">
            <tr>
              <th className="p-3" aria-sort={ariaSort('guest_id')}>
                <button type="button" onClick={() => sortBy('guest_id')} className="inline-flex items-center gap-1 hover:underline">Guest ID <span aria-hidden="true">{indicator('guest_id')}</span></button>
              </th>
              <th className="p-3" aria-sort={ariaSort('name')}>
                <button type="button" onClick={() => sortBy('name')} className="inline-flex items-center gap-1 hover:underline">Full Name <span aria-hidden="true">{indicator('name')}</span></button>
              </th>
              <th className="p-3">Sex</th>
              <th className="p-3" aria-sort={ariaSort('designation')}>
                <button type="button" onClick={() => sortBy('designation')} className="inline-flex items-center gap-1 hover:underline">Designation <span aria-hidden="true">{indicator('designation')}</span></button>
              </th>
              <th className="p-3" aria-sort={ariaSort('nationality')}>
                <button type="button" onClick={() => sortBy('nationality')} className="inline-flex items-center gap-1 hover:underline">Nationality <span aria-hidden="true">{indicator('nationality')}</span></button>
              </th>
              <th className="p-3" aria-sort={ariaSort('phone')}>
                <button type="button" onClick={() => sortBy('phone')} className="inline-flex items-center gap-1 hover:underline">Phone Number <span aria-hidden="true">{indicator('phone')}</span></button>
              </th>
              <th className="p-3">Address</th>
              {isAdmin && <th className="p-3 text-center">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {sortedGuests.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 8 : 7} className="p-8 text-center text-gray-500">
                  No guest records found.
                </td>
              </tr>
            ) : (
              sortedGuests.map(g => (
                <tr key={g.id} className="hover:bg-[color:var(--surface-cream)]">
                  <td className="p-3 font-mono font-bold text-[color:var(--brand)]">{g.guest_id}</td>
                  <td className="p-3 font-medium">
                    {g.designation} {g.firstname} {g.surname}
                  </td>
                  <td className="p-3">{g.sex}</td>
                  <td className="p-3">{g.designation || '-'}</td>
                  <td className="p-3">{g.nationality}</td>
                  <td className="p-3">{g.phone || '-'}</td>
                  <td className="p-3">{g.address || '-'}</td>
                  {isAdmin && (
                    <td className="p-3 text-center">
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => openEdit(g)}
                          className="p-1 bg-[color:var(--brand)] text-white rounded hover:bg-[color:var(--brand-dark)]"
                          title="Edit Guest"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={async () => {
                            const ok = await requestConfirm('Delete this guest profile?', `${g.firstname} ${g.surname} will be removed from the guest directory.`, { confirmLabel: 'Delete', tone: 'danger' });
                            if (ok) {
                              useDataStore.getState().removeGuest(g.id);
                              showToast('Guest deleted.', 'info');
                            }
                          }}
                          className="p-1 bg-[color:var(--red)] text-white rounded hover:bg-[color:var(--red-dark)]"
                          title="Delete Guest"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
