import React, { useState } from 'react';
import { Search, Bed, User, AlertCircle, PlusCircle, Sparkles } from 'lucide-react';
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

  const STATUS_STYLES: Record<string, { bg: string; text: string; label: string; border: string }> = {
    VACANT_CLEAN: { bg: '#facc15', text: '#0f172a', label: 'Vacant Clean', border: '#eab308' },
    VACANT_DIRTY: { bg: '#991b1b', text: '#ffffff', label: 'Vacant Dirty', border: '#7f1d1d' },
    OCCUPIED: { bg: '#15803d', text: '#ffffff', label: 'Occupied', border: '#166534' },
    UNAVAILABLE: { bg: '#2563eb', text: '#ffffff', label: 'Unavailable', border: '#1d4ed8' }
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
          <p className="text-[11px] text-slate-500">Real-time room status matrix and housekeeping overview</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Status Filter Tabs */}
          <div className="flex bg-slate-200 border border-slate-300 rounded-xs p-0.5 text-[11px]">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-2 py-0.5 rounded-xs transition-colors ${
                statusFilter === 'ALL' ? 'bg-slate-800 text-white font-semibold' : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              All ({rooms.length})
            </button>
            <button
              onClick={() => setStatusFilter('VACANT_CLEAN')}
              className={`px-2 py-0.5 rounded-xs transition-colors ${
                statusFilter === 'VACANT_CLEAN' ? 'bg-[#facc15] text-slate-900 font-bold' : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              Clean ({rooms.filter(r => r.status === 'VACANT_CLEAN').length})
            </button>
            <button
              onClick={() => setStatusFilter('OCCUPIED')}
              className={`px-2 py-0.5 rounded-xs transition-colors ${
                statusFilter === 'OCCUPIED' ? 'bg-[color:var(--green)] text-white font-bold' : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              Occupied ({rooms.filter(r => r.status === 'OCCUPIED').length})
            </button>
            <button
              onClick={() => setStatusFilter('VACANT_DIRTY')}
              className={`px-2 py-0.5 rounded-xs transition-colors ${
                statusFilter === 'VACANT_DIRTY' ? 'bg-[color:var(--red)] text-white font-bold' : 'text-slate-900 hover:bg-slate-300'
              }`}
            >
              Dirty ({rooms.filter(r => r.status === 'VACANT_DIRTY').length})
            </button>
          </div>

          {/* Search Box */}
          <div className="relative flex-1 sm:w-48">
            <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-slate-500" />
            <input
              type="text"
              placeholder="Filter rooms..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-7 pr-2 py-1 text-xs bg-white border border-slate-300 rounded-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {isAdmin && onAddRoomClick && (
            <button
              onClick={onAddRoomClick}
              className="flex items-center gap-1 px-2.5 py-1 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-semibold rounded-xs transition-colors shadow-2xs"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Add Room
            </button>
          )}
        </div>
      </div>

      {/* Room Grid */}
      {filteredRooms.length === 0 ? (
        <div className="bg-white border border-slate-300 rounded-xs p-8 text-center text-slate-500">
          <AlertCircle className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="text-xs font-semibold text-slate-700">No rooms match filter criteria.</p>
          <p className="text-[11px] text-slate-500 mt-1">Try clearing search filters or add new rooms from Room Data.</p>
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
                onClick={() => onRoomClick(room)}
                style={{ backgroundColor: style.bg, color: style.text }}
                className="relative rounded-xs p-2 min-h-[96px] cursor-pointer shadow-2xs hover:shadow-md transition-all border border-black/20 flex flex-col justify-between select-none group"
              >
                {/* Room ID Tag */}
                <div>
                  <div className="font-bold text-[11px] tracking-tight opacity-95">
                    Rm {room.room_number}
                  </div>
                  <div className="font-extrabold text-xs mt-0.5">
                    {folio ? formatCurrency(folio.balance) : formatCurrency(room.rate)}
                  </div>
                </div>

                {/* Guest Name if Occupied */}
                {guest ? (
                  <div className="text-[11px] font-semibold truncate my-0.5 flex items-center gap-1 opacity-95">
                    <User className="w-3 h-3 shrink-0" />
                    <span className="truncate">{guest.firstname} {guest.surname}</span>
                  </div>
                ) : (
                  <div className="text-[10px] font-medium opacity-80 my-0.5">
                    {style.label}
                  </div>
                )}

                {/* Room Number Footer */}
                <div className="flex justify-end items-end text-[11px] font-bold border-t border-black/15 pt-0.5 mt-0.5 opacity-90">
                  <span className="text-[9px] uppercase px-1 rounded-xs bg-black/15 font-mono">
                    {room.status === 'VACANT_CLEAN' ? 'CLEAN' : room.status === 'OCCUPIED' ? 'OCC' : room.status === 'VACANT_DIRTY' ? 'DIRTY' : 'OUT'}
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
