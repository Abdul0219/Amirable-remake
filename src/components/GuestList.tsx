import React, { useState } from 'react';
import { Users, Search, Edit2, Trash2, Plus, UserPlus, Pencil, GitMerge } from 'lucide-react';
import { Guest } from '../types';
import { requestConfirm } from '../lib/dialogs';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { useTableSort } from '../lib/tableSort';
import { nextId } from '../lib/ids';
import { findDuplicateGuestGroups, planGuestMerge } from '../lib/guests';
import { Button, Card, Field, ModalShell } from './ui';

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
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeKeep, setMergeKeep] = useState<Record<number, number>>({});
  const [editGuest, setEditGuest] = useState<Guest | null>(null);
  const duplicateGroups = findDuplicateGuestGroups(guests);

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
      id: nextId(),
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

  const handleMergeGroup = async (group: Guest[], keepId: number) => {
    const duplicates = group.filter(g => g.id !== keepId);
    const ok = await requestConfirm(
      'Merge duplicate guest profiles?',
      `${duplicates.length} duplicate profile${duplicates.length !== 1 ? 's' : ''} will be merged into the selected record. All folios will be reassigned and no financial history is removed.`,
      { confirmLabel: 'Merge profiles', tone: 'danger' }
    );
    if (!ok) return;
    const d = useDataStore.getState();
    const { guests: merged, remap } = planGuestMerge(d.guests, keepId, duplicates.map(g => g.id));
    d.setGuests(merged);
    for (const folio of d.folios) {
      if (remap[folio.guest_id] != null) d.updateFolio(folio.id, { guest_id: remap[folio.guest_id] });
    }
    showToast(`Merged ${duplicates.length + 1} profiles into one guest record.`, 'success');
    if (findDuplicateGuestGroups(merged).length === 0) setShowMergeModal(false);
  };

  const editModalOpen = editGuest !== null;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex justify-between items-center border-b border-[color:var(--border-beige-light)] pb-3">
        <div>
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Users className="w-6 h-6 text-[color:var(--gold)]" />
            Guest Directory
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Master directory of all registered hotel guests</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-[color:var(--text-tertiary)]" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search by name, phone, ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="ui-input !pl-8 !py-1.5"
            />
          </div>

          {(isAdmin || currentUser?.role === 'Manager') && duplicateGroups.length > 0 && (
            <Button variant="secondary" onClick={() => setShowMergeModal(true)}>
              <GitMerge className="w-4 h-4" aria-hidden="true" /> Merge Duplicates ({duplicateGroups.length})
            </Button>
          )}

          {isAdmin && (
            <Button onClick={openAdd}>
              <Plus className="w-4 h-4" aria-hidden="true" /> Add Guest
            </Button>
          )}
        </div>
      </div>

      {/* Duplicate Guest Merge Modal */}
      {showMergeModal && (
        <ModalShell
          title="Merge Duplicate Guest Profiles"
          subtitle="Choose which profile to keep for each duplicate group"
          icon={<GitMerge className="w-4 h-4" />}
          onClose={() => setShowMergeModal(false)}
        >
          <div className="space-y-3">
            <p className="text-xs text-[color:var(--text-secondary)]">
              Duplicate profiles split a guest&apos;s folios and City Ledger debts. Merging reassigns every folio to the kept profile and leaves no financial record behind.
            </p>
            {duplicateGroups.length === 0 ? (
              <p className="text-xs text-[color:var(--text-tertiary)]">No duplicate guest profiles remain.</p>
            ) : duplicateGroups.map((group, idx) => {
              const keeper = group.find(g => g.id === mergeKeep[idx]) || group[0];
              return (
                <div key={idx} className="rounded-lg border border-[color:var(--border-subtle)] p-3 space-y-2">
                  <div className="text-xs font-bold text-[color:var(--text-primary)]">
                    {group.length} profiles for {keeper.firstname} {keeper.surname}
                  </div>
                  <div className="space-y-1">
                    {group.map(g => (
                      <label key={g.id} className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-[color:var(--surface-hover)] cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input type="radio" name={`keep-guest-${idx}`} checked={g.id === keeper.id}
                            onChange={() => setMergeKeep(prev => ({ ...prev, [idx]: g.id }))} />
                          <span className="font-semibold text-[color:var(--text-primary)]">
                            {g.firstname} {g.surname}
                          </span>
                          <span className="text-[11px] text-[color:var(--text-tertiary)]">
                            {g.phone || 'No phone'} · ID {g.guest_id}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <Button size="sm" variant="secondary" onClick={() => handleMergeGroup(group, keeper.id)}>
                      Merge into {keeper.firstname} {keeper.surname}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </ModalShell>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <ModalShell
          title="Create New Guest Profile"
          subtitle="Register a guest in the master directory"
          icon={<UserPlus className="w-4 h-4" />}
          onClose={() => setShowAddModal(false)}
          maxWidthClass="max-w-lg"
          footer={
            <>
              <Button variant="secondary" onClick={() => setShowAddModal(false)}>Cancel</Button>
              <Button type="submit" form="guest-add-form">Save Guest Profile</Button>
            </>
          }
        >
          <form id="guest-add-form" onSubmit={handleAddSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Designation" htmlFor="guestlist-designation-0">
                <input id="guestlist-designation-0" type="text" value={designation} onChange={e => setDesignation(e.target.value)} className="ui-input" />
              </Field>
              <Field label="Sex" htmlFor="guestlist-sex-1">
                <select id="guestlist-sex-1" value={sex} onChange={e => setSex(e.target.value)} className="ui-input">
                  <option value="M">Male</option>
                  <option value="F">Female</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First Name" htmlFor="guestlist-first-name-2" required>
                <input id="guestlist-first-name-2" type="text" value={firstname} onChange={e => setFirstname(e.target.value)} className="ui-input" required />
              </Field>
              <Field label="Surname" htmlFor="guestlist-surname-3" required>
                <input id="guestlist-surname-3" type="text" value={surname} onChange={e => setSurname(e.target.value)} className="ui-input" required />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone Number" htmlFor="guestlist-phone-number-4">
                <input id="guestlist-phone-number-4" type="text" value={phone} onChange={e => setPhone(e.target.value)} className="ui-input" />
              </Field>
              <Field label="Nationality" htmlFor="guestlist-nationality-5">
                <input id="guestlist-nationality-5" type="text" value={nationality} onChange={e => setNationality(e.target.value)} className="ui-input" />
              </Field>
            </div>
            <Field label="Address" htmlFor="guestlist-address-6">
              <input id="guestlist-address-6" type="text" value={address} onChange={e => setAddress(e.target.value)} className="ui-input" />
            </Field>
          </form>
        </ModalShell>
      )}

      {/* Edit Modal */}
      {editModalOpen && (
        <ModalShell
          title="Edit Guest Profile"
          subtitle="Update registration details for this guest"
          icon={<Pencil className="w-4 h-4" />}
          onClose={() => setEditGuest(null)}
          maxWidthClass="max-w-lg"
          footer={
            <>
              <Button variant="secondary" onClick={() => setEditGuest(null)}>Cancel</Button>
              <Button type="submit" form="guest-edit-form">Update Guest Profile</Button>
            </>
          }
        >
          <form id="guest-edit-form" onSubmit={handleEditSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Designation" htmlFor="guestlist-designation-7">
                <input id="guestlist-designation-7" type="text" value={designation} onChange={e => setDesignation(e.target.value)} className="ui-input" />
              </Field>
              <Field label="Sex" htmlFor="guestlist-sex-8">
                <select id="guestlist-sex-8" value={sex} onChange={e => setSex(e.target.value)} className="ui-input">
                  <option value="M">Male</option>
                  <option value="F">Female</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First Name" htmlFor="guestlist-first-name-9" required>
                <input id="guestlist-first-name-9" type="text" value={firstname} onChange={e => setFirstname(e.target.value)} className="ui-input" required />
              </Field>
              <Field label="Surname" htmlFor="guestlist-surname-10" required>
                <input id="guestlist-surname-10" type="text" value={surname} onChange={e => setSurname(e.target.value)} className="ui-input" required />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone Number" htmlFor="guestlist-phone-number-11">
                <input id="guestlist-phone-number-11" type="text" value={phone} onChange={e => setPhone(e.target.value)} className="ui-input" />
              </Field>
              <Field label="Nationality" htmlFor="guestlist-nationality-12">
                <input id="guestlist-nationality-12" type="text" value={nationality} onChange={e => setNationality(e.target.value)} className="ui-input" />
              </Field>
            </div>
            <Field label="Address" htmlFor="guestlist-address-13">
              <input id="guestlist-address-13" type="text" value={address} onChange={e => setAddress(e.target.value)} className="ui-input" />
            </Field>
          </form>
        </ModalShell>
      )}

      <Card padded={false} className="max-h-[65vh] overflow-auto">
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
      </Card>
    </div>
  );
};
