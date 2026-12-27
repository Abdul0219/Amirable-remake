import React, { useState } from 'react';
import { BedDouble, Plus, Edit2, Trash2 } from 'lucide-react';
import { Room, RoomCategory, RoomStatus } from '../types';
import { formatCurrency } from '../lib/storage';
import { requestConfirm } from '../lib/dialogs';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { useTableSort } from '../lib/tableSort';
import { nextId } from '../lib/ids';

const ROOM_SORT = {
  room_number: (r: Room) => r.room_number,
  rate: (r: Room) => r.rate || 0,
  status: (r: Room) => r.status,
} as const;

interface RoomDataProps {}

export const RoomData: React.FC<RoomDataProps> = () => {
  const rooms = useDataStore(s => s.rooms);
  const categories = useDataStore(s => s.categories);
  const currentUser = useAuthStore(s => s.currentUser);
  const showToast = useUIStore(s => s.showToast);
  const isAdmin = currentUser?.role === 'Admin';

  const [showModal, setShowModal] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const { sorted: sortedRooms, sortBy, indicator, ariaSort } = useTableSort(rooms, ROOM_SORT);

  const [roomNumber, setRoomNumber] = useState('');
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id || 1);
  const [rate, setRate] = useState<number>(20000);
  const [status, setStatus] = useState<RoomStatus>('VACANT_CLEAN');

  const [newCatName, setNewCatName] = useState('');
  const [newCatRate, setNewCatRate] = useState<number>(20000);

  // Category Edit State
  const [editingCategory, setEditingCategory] = useState<RoomCategory | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatRate, setEditCatRate] = useState<number>(20000);

  const openAdd = () => {
    setEditingRoom(null);
    setRoomNumber('');
    setRate(20000);
    setStatus('VACANT_CLEAN');
    setShowModal(true);
  };

  const openEdit = (r: Room) => {
    setEditingRoom(r);
    setRoomNumber(r.room_number);
    setCategoryId(r.category_id);
    setRate(r.rate);
    setStatus(r.status);
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomNumber.trim() || rate <= 0) {
      showToast('Please enter a room number and valid rate.', 'error');
      return;
    }

    if (editingRoom) {
      useDataStore.getState().updateRoom(editingRoom.id, {
        room_number: roomNumber.trim(),
        category_id: categoryId,
        rate: Number(rate),
        status
      });
      showToast(`Room ${roomNumber.trim()} updated.`, 'success');
    } else {
      useDataStore.getState().addRoom({
        id: nextId(),
        room_number: roomNumber.trim(),
        category_id: categoryId,
        rate: Number(rate),
        status
      });
      showToast(`Room ${roomNumber.trim()} added.`, 'success');
    }

    setShowModal(false);
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex justify-between items-center border-b border-[color:var(--border-beige-light)] pb-3">
        <div>
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <BedDouble className="w-6 h-6 text-[color:var(--gold)]" />
            Room Inventory Data
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Manage room numbers, category classifications, and rates</p>
        </div>

        {isAdmin && (
          <button
            onClick={openAdd}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded shadow transition-opacity hover:opacity-80 bg-[color:var(--green)] text-white"
          >
            <Plus className="w-4 h-4" />
            ADD NEW ROOM
          </button>
        )}
      </div>

      <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm max-h-[65vh] overflow-auto">
        <table className="w-full text-xs text-left">
          <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white font-semibold">
            <tr>
              <th className="p-3" aria-sort={ariaSort('room_number')}>
                <button type="button" onClick={() => sortBy('room_number')} className="inline-flex items-center gap-1 hover:underline">Room Number <span aria-hidden="true">{indicator('room_number')}</span></button>
              </th>
              <th className="p-3">Category</th>
              <th className="p-3 text-right" aria-sort={ariaSort('rate')}>
                <button type="button" onClick={() => sortBy('rate')} className="inline-flex items-center gap-1 hover:underline">Daily Rate (₦) <span aria-hidden="true">{indicator('rate')}</span></button>
              </th>
              <th className="p-3 text-center" aria-sort={ariaSort('status')}>
                <button type="button" onClick={() => sortBy('status')} className="inline-flex items-center gap-1 hover:underline">Status <span aria-hidden="true">{indicator('status')}</span></button>
              </th>
              {isAdmin && <th className="p-3 text-center">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {sortedRooms.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 5 : 4} className="p-8 text-center text-gray-500">
                  No rooms created yet. Click Add New Room to set up inventory.
                </td>
              </tr>
            ) : (
              sortedRooms.map(r => {
                const cat = categories.find(c => c.id === r.category_id);
                const badgeStyle =
                  r.status === 'VACANT_CLEAN'
                    ? 'bg-[color:var(--status-clean-bg)] text-[color:var(--status-clean-fg)] font-bold'
                    : r.status === 'VACANT_DIRTY'
                    ? 'bg-[color:var(--status-dirty-bg)] text-[color:var(--status-dirty-fg)] font-bold'
                    : r.status === 'OCCUPIED'
                    ? 'bg-[color:var(--status-occupied-bg)] text-[color:var(--status-occupied-fg)] font-bold'
                    : 'bg-[color:var(--status-unavailable-bg)] text-[color:var(--status-unavailable-fg)] font-bold';

                return (
                  <tr key={r.id} className="hover:bg-[color:var(--surface-cream)]">
                    <td className="p-3 font-bold text-[color:var(--brand)]">Rm {r.room_number}</td>
                    <td className="p-3 font-medium">{cat ? cat.name : 'Unassigned'}</td>
                    <td className="p-3 text-right font-semibold">{formatCurrency(r.rate)}</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 text-xs uppercase rounded shadow-2xs ${badgeStyle}`}>
                        {r.status.replace('_', ' ')}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="p-3 text-center">
                        <div className="flex justify-center gap-2">
                          <button
                            onClick={() => openEdit(r)}
                            className="p-1.5 rounded hover:opacity-80 transition-opacity bg-[color:var(--brand)] text-white"
                            title="Edit Room"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              const ok = await requestConfirm('Delete room?', `Room ${r.room_number} will be removed. This cannot be undone.`, { confirmLabel: 'Delete', tone: 'danger' });
                              if (ok) {
                                useDataStore.getState().removeRoom(r.id);
                                showToast('Room deleted.', 'info');
                              }
                            }}
                            className="p-1.5 rounded hover:opacity-80 transition-opacity bg-[color:var(--red)] text-white"
                            title="Delete Room"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Room Category Management */}
      <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm p-4 space-y-3 text-xs">
        <div className="border-b pb-2 flex justify-between items-center">
          <h3 className="font-bold text-sm text-[color:var(--brand)]">ROOM CATEGORIES MANAGEMENT</h3>
          <span className="text-xs text-gray-500">Add, edit, or delete room classification categories</span>
        </div>

          <div className="flex flex-wrap gap-2 items-center bg-slate-50 p-3 rounded border border-slate-200">
            <input
              type="text"
              placeholder="Category Name (e.g. Executive Suite)"
              value={newCatName}
              onChange={e => setNewCatName(e.target.value)}
              className="p-2 border border-gray-300 rounded flex-1 text-xs"
            />
            <input
              type="number"
              placeholder="Base Rate (₦)"
              value={newCatRate}
              onChange={e => setNewCatRate(Number(e.target.value))}
              className="p-2 border border-gray-300 rounded w-32 text-xs font-semibold"
            />
            <button
              onClick={() => {
                if (newCatName.trim()) {
                  const newCat: RoomCategory = { id: nextId(), name: newCatName.trim(), base_rate: newCatRate || 20000 };
                  useDataStore.getState().setCategories([...useDataStore.getState().categories, newCat]);
                  setNewCatName('');
                  setNewCatRate(20000);
                  showToast(`Category ${newCatName.trim()} added.`, 'success');
                }
              }}
              className="px-4 py-2 font-bold rounded flex items-center gap-1 shrink-0 hover:opacity-80 transition-opacity bg-[color:var(--green-dark)] text-white"
            >
              <Plus className="w-4 h-4" /> ADD CATEGORY
            </button>
          </div>

          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 z-10 bg-slate-800 text-white">
              <tr>
                <th className="p-2">Category Name</th>
                <th className="p-2 text-right">Base Rate (₦)</th>
                <th className="p-2 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {categories.map(cat => (
                  <tr key={cat.id} className="hover:bg-slate-50">
                    <td className="p-2 font-bold text-slate-800">{cat.name}</td>
                    <td className="p-2 text-right font-semibold">{formatCurrency(cat.base_rate || 20000)}</td>
                      <td className="p-2 text-center">
                    <div className="flex justify-center gap-2">
                      <button
                        onClick={() => {
                  setEditingCategory(cat);
                  setEditCatName(cat.name);
                  setEditCatRate(cat.base_rate || 20000);
                        }}
                        className="px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 hover:opacity-80 transition-opacity bg-[color:var(--brand)] text-white"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> EDIT
                      </button>
                      <button
                        onClick={async () => {
                          const ok = await requestConfirm('Delete room category?', `Category "${cat.name}" will be removed.`, { confirmLabel: 'Delete', tone: 'danger' });
                          if (ok) {
                            useDataStore.getState().setCategories(useDataStore.getState().categories.filter(c => c.id !== cat.id));
                            showToast('Category deleted.', 'info');
                          }
                        }}
                        className="px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 hover:opacity-80 transition-opacity bg-[color:var(--red)] text-white"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> DELETE
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
      </div>

      {/* Edit Category Modal */}
      {editingCategory && (
        <div className="overlay-scroll desktop-scrollbar fixed inset-0 bg-black/60 z-[1000] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-md w-full p-6 border border-[color:var(--brand)]">
            <h3 className="font-serif font-bold text-base text-[color:var(--brand)] border-b pb-2 mb-4 flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-[color:var(--blue-accent)]" />
              Edit Room Category
            </h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                if (editCatName.trim() && editingCategory) {
                  useDataStore.getState().setCategories(useDataStore.getState().categories.map(c =>
                    c.id === editingCategory.id ? { ...c, name: editCatName.trim(), base_rate: Number(editCatRate) } : c
                  ));
                  setEditingCategory(null);
                  showToast(`Category ${editCatName.trim()} updated.`, 'success');
                }
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="roomdata-category-name-0">Category Name *</label>
                <input id="roomdata-category-name-0"
                  type="text"
                  value={editCatName}
                  onChange={e => setEditCatName(e.target.value)}
                  className="w-full p-2 border border-gray-300 rounded font-semibold"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="roomdata-standard-base-rate-1">Standard Base Rate (₦) *</label>
                <input id="roomdata-standard-base-rate-1"
                  type="number"
                  value={editCatRate}
                  onChange={e => setEditCatRate(Number(e.target.value))}
                  className="w-full p-2 border border-gray-300 rounded font-bold"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="px-4 py-2 border rounded font-semibold hover:bg-gray-50 transition-colors bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] border-[color:var(--popover-border)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold rounded hover:opacity-80 transition-opacity bg-[color:var(--brand)] text-white"
                >
                  UPDATE CATEGORY
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="overlay-scroll desktop-scrollbar fixed inset-0 bg-black/60 z-[1000] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-md w-full p-6 border border-[color:var(--gold)]">
            <h3 className="font-serif font-bold text-base text-[color:var(--brand)] border-b pb-2 mb-4">
              {editingRoom ? `Edit Room ${editingRoom.room_number}` : 'Add New Room'}
            </h3>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="roomdata-room-number-2">Room Number *</label>
                <input id="roomdata-room-number-2"
                  type="text"
                  value={roomNumber}
                  onChange={e => setRoomNumber(e.target.value)}
                  placeholder="e.g. 101, 202"
                  className="w-full p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="roomdata-category-3">Category</label>
                <select id="roomdata-category-3"
                  value={categoryId}
                  onChange={e => setCategoryId(Number(e.target.value))}
                  className="w-full p-2 border border-gray-300 rounded"
                >
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="roomdata-daily-rate-4">Daily Rate (₦) *</label>
                <input id="roomdata-daily-rate-4"
                  type="number"
                  value={rate}
                  onChange={e => setRate(Number(e.target.value))}
                  className="w-full p-2 border border-gray-300 rounded font-bold"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1" htmlFor="roomdata-initial-status-5">Initial Status</label>
                <select id="roomdata-initial-status-5"
                  value={status}
                  onChange={e => setStatus(e.target.value as RoomStatus)}
                  className="w-full p-2 border border-gray-300 rounded"
                >
                  <option value="VACANT_CLEAN">Vacant Clean</option>
                  <option value="VACANT_DIRTY">Vacant Dirty</option>
                  <option value="OCCUPIED">Occupied</option>
                  <option value="UNAVAILABLE">Unavailable</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border rounded font-semibold hover:bg-gray-50 transition-colors bg-[color:var(--popover-bg)] text-[color:var(--popover-fg)] border-[color:var(--popover-border)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold rounded hover:opacity-80 transition-opacity bg-[color:var(--brand)] text-white"
                >
                  SAVE ROOM
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
