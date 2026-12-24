import React, { useState } from 'react';
import { Search, Bed, User, AlertCircle, PlusCircle } from 'lucide-react';
import { Room } from '../types';
import { formatCurrency } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';

interface WhitneyBoardProps {
  onRoomClick: (room: Room) => void;
  onAddRoomClick?: () => void;
}

export const WhitneyBoard: React.FC<WhitneyBoardProps> = ({
  onRoomClick,
  onAddRoomClick
}) => {
  const rooms = useDataStore(s => s.rooms);
  const categories = useDataStore(s => s.categories);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const currentUser = useAuthStore(s => s.currentUser);
  const isAdmin = currentUser?.role === 'Admin';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const getCategoryName = (catId: number): string => {
    const cat = categories.find(c => c.id === catId);
    return cat ? cat.name : '';
  };

  const filteredRooms = rooms.filter(r => {
    const catName = getCategoryName(r.category_id).toLowerCase();
    const roomNum = r.room_number.toLowerCase();
    const query = searchQuery.toLowerCase();

    const matchesQuery = !query || roomNum.includes(query) || catName.includes(query);
    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;

    return matchesQuery && matchesStatus;
  });

  const STATUS_STYLES: Record<string, { bg: string; text: string; label: string; short: string }> = {
    VACANT_CLEAN: { bg: 'var(--status-clean-bg)', text: 'var(--status-clean-fg)', label: 'Vacant Clean', short: 'CLEAN' },
    VACANT_DIRTY: { bg: 'var(--status-dirty-bg)', text: 'var(--status-dirty-fg)', label: 'Vacant Dirty', short: 'DIRTY' },
    OCCUPIED: { bg: 'var(--status-occupied-bg)', text: 'var(--status-occupied-fg)', label: 'Occupied', short: 'OCC' },
    UNAVAILABLE: { bg: 'var(--status-unavailable-bg)', text: 'var(--status-unavailable-fg)', label: 'Unavailable', short: 'OUT' }
  };

  return (
    <div className="p-3 max-w-7xl mx-auto text-xs">
      {/* Board Header & Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-2 mb-3 border-b border-slate-300">
        <div>
          <h1 className="font-bold text-lg text-slate-800 tracking-tight flex items-center gap-1.5 uppercase">
            <Bed className="w-5 h-5 text-[color:var(--blue-accent)]" />
            Whitney Board
          </h1>
          <p className="text-xs text-slate-500">Real-time room status matrix and housekeeping overview</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Status Filter Tabs */}
          <div className="flex bg-slate-200 border border-slate-300 rounded p-0.5 text-xs">
            <button
              type="button"
              aria-pressed={statusFilter === 'ALL'}
              onClick={() => setStatusFilter('ALL')}
              className={`px-2 py-0.5 rounded transition-colors ${
                statusFilter === 'ALL' ? 'bg-slate-800 text-white font-semibold' : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              All ({rooms.length})
            </button>
            <button
              type="button"
              aria-pressed={statusFilter === 'VACANT_CLEAN'}
              onClick={() => setStatusFilter('VACANT_CLEAN')}
              className={`px-2 py-0.5 rounded transition-colors ${
                statusFilter === 'VACANT_CLEAN'
                  ? 'bg-[color:var(--status-clean-bg)] text-[color:var(--status-clean-fg)] font-bold'
                  : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              Clean ({rooms.filter(r => r.status === 'VACANT_CLEAN').length})
            </button>
            <button
              type="button"
              aria-pressed={statusFilter === 'OCCUPIED'}
              onClick={() => setStatusFilter('OCCUPIED')}
              className={`px-2 py-0.5 rounded transition-colors ${
                statusFilter === 'OCCUPIED'
                  ? 'bg-[color:var(--status-occupied-bg)] text-[color:var(--status-occupied-fg)] font-bold'
                  : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              Occupied ({rooms.filter(r => r.status === 'OCCUPIED').length})
            </button>
            <button
              type="button"
              aria-pressed={statusFilter === 'VACANT_DIRTY'}
              onClick={() => setStatusFilter('VACANT_DIRTY')}
              className={`px-2 py-0.5 rounded transition-colors ${
                statusFilter === 'VACANT_DIRTY'
                  ? 'bg-[color:var(--status-dirty-bg)] text-[color:var(--status-dirty-fg)] font-bold'
                  : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              Dirty ({rooms.filter(r => r.status === 'VACANT_DIRTY').length})
            </button>
          </div>

          {/* Search Box */}
          <div className="relative flex-1 sm:w-48">
            <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-slate-500" aria-hidden="true" />
            <input
              type="text"
              aria-label="Filter rooms"
              placeholder="Filter rooms..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-7 pr-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)] focus:ring-1 focus:ring-[color:var(--accent)]"
            />
          </div>

          {isAdmin && onAddRoomClick && (
            <button
              onClick={onAddRoomClick}
              className="flex items-center gap-1 px-2.5 py-1 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-semibold rounded transition-colors shadow-xs"
            >
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Add Room
            </button>
          )}
        </div>
      </div>

      {/* Room Grid */}
      {filteredRooms.length === 0 ? (
        <div className="bg-white border border-slate-300 rounded p-8 text-center text-slate-500">
          <AlertCircle className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="text-xs font-semibold text-slate-700">No rooms match filter criteria.</p>
          <p className="text-xs text-slate-500 mt-1">Try clearing search filters or add new rooms from Room Data.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-2">
          {filteredRooms.map(room => {
            const folio = folios.find(f => f.room_id === room.id && f.status === 'ACTIVE');
            const guest = folio ? guests.find(g => g.id === folio.guest_id) : null;
            const style = STATUS_STYLES[room.status] || STATUS_STYLES.VACANT_CLEAN;

            return (
              <div
                key={room.id}
                role="button"
                tabIndex={0}
                aria-label={`Room ${room.room_number}, ${style.label}${guest ? `, guest ${guest.firstname} ${guest.surname}` : ''}`}
                onClick={() => onRoomClick(room)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onRoomClick(room);
                  }
                }}
                style={{ backgroundColor: style.bg, color: style.text }}
                className="relative rounded p-2 min-h-[96px] cursor-pointer shadow-xs hover:shadow-md transition-all border border-black/20 flex flex-col justify-between select-none"
              >
                {/* Room ID Tag */}
                <div>
                  <div className="font-bold text-xs tracking-tight opacity-95">
                    Rm {room.room_number}
                  </div>
                  <div className="font-extrabold text-sm mt-0.5">
                    {folio ? formatCurrency(folio.balance) : formatCurrency(room.rate)}
                  </div>
                </div>

                {/* Guest Name if Occupied */}
                {guest ? (
                  <div className="text-xs font-semibold truncate my-0.5 flex items-center gap-1 opacity-95">
                    <User className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{guest.firstname} {guest.surname}</span>
                  </div>
                ) : (
                  <div className="text-xs font-medium opacity-80 my-0.5">
                    {style.label}
                  </div>
                )}

                {/* Room Number Footer */}
                <div className="flex justify-end items-end border-t border-black/15 pt-0.5 mt-0.5 opacity-90">
                  <span className="text-xs uppercase px-1 rounded-sm bg-black/15 font-mono">
                    {style.short}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
