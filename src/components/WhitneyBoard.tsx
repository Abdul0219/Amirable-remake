import React, { useState } from 'react';
import { Search, Bed, User, AlertCircle, PlusCircle, CheckCircle2, Sparkles, DoorOpen } from 'lucide-react';
import { Room } from '../types';
import { formatCurrency } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { Button, StatTile } from './ui';

interface WhitneyBoardProps {
  onRoomClick: (room: Room) => void;
  onAddRoomClick?: () => void;
}

type StatusKey = 'VACANT_CLEAN' | 'VACANT_DIRTY' | 'OCCUPIED' | 'UNAVAILABLE';

const STATUS_META: Record<StatusKey, { label: string; short: string; bg: string; fg: string; border: string; dot: string }> = {
  VACANT_CLEAN: {
    label: 'Vacant Clean', short: 'CLEAN',
    bg: 'var(--status-clean-bg)', fg: 'var(--status-clean-fg)',
    border: 'var(--status-clean-border)', dot: 'var(--status-clean-dot)'
  },
  VACANT_DIRTY: {
    label: 'Vacant Dirty', short: 'DIRTY',
    bg: 'var(--status-dirty-bg)', fg: 'var(--status-dirty-fg)',
    border: 'var(--status-dirty-border)', dot: 'var(--status-dirty-dot)'
  },
  OCCUPIED: {
    label: 'Occupied', short: 'OCC',
    bg: 'var(--status-occupied-bg)', fg: 'var(--status-occupied-fg)',
    border: 'var(--status-occupied-border)', dot: 'var(--status-occupied-dot)'
  },
  UNAVAILABLE: {
    label: 'Unavailable', short: 'OUT',
    bg: 'var(--status-unavailable-bg)', fg: 'var(--status-unavailable-fg)',
    border: 'var(--status-unavailable-border)', dot: 'var(--status-unavailable-dot)'
  }
};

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

  const counts = {
    all: rooms.length,
    clean: rooms.filter(r => r.status === 'VACANT_CLEAN').length,
    occupied: rooms.filter(r => r.status === 'OCCUPIED').length,
    dirty: rooms.filter(r => r.status === 'VACANT_DIRTY').length,
    unavailable: rooms.filter(r => r.status === 'UNAVAILABLE').length,
  };
  const occupancyRate = counts.all ? Math.round((counts.occupied / counts.all) * 100) : 0;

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

  const FILTERS: { id: string; label: string; count: number; dot?: string }[] = [
    { id: 'ALL', label: 'All', count: counts.all },
    { id: 'VACANT_CLEAN', label: 'Clean', count: counts.clean, dot: 'var(--status-clean-dot)' },
    { id: 'OCCUPIED', label: 'Occupied', count: counts.occupied, dot: 'var(--status-occupied-dot)' },
    { id: 'VACANT_DIRTY', label: 'Dirty', count: counts.dirty, dot: 'var(--status-dirty-dot)' },
  ];

  return (
    <div className="p-5 max-w-[1440px] mx-auto space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[color:var(--text-primary)] flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[color:var(--accent-soft-bg)] text-[color:var(--accent-soft-fg)]">
              <Bed className="w-5 h-5" aria-hidden="true" />
            </span>
            Whitney Board
          </h1>
          <p className="mt-1 text-xs text-[color:var(--text-tertiary)]">
            Real-time room status matrix and housekeeping overview
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[color:var(--border-subtle)] bg-[color:var(--surface)] p-1 shadow-xs">
            {FILTERS.map(f => {
              const active = statusFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(f.id)}
                  className={`flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-[color:var(--accent-soft-bg)] text-[color:var(--accent-soft-fg)]'
                      : 'text-[color:var(--text-secondary)] hover:bg-[color:var(--surface-hover)]'
                  }`}
                >
                  {f.dot && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: f.dot }} aria-hidden="true" />}
                  {f.label} <span className="tabular-nums opacity-75">({f.count})</span>
                </button>
              );
            })}
          </div>

          <div className="relative sm:w-48">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[color:var(--text-tertiary)]" aria-hidden="true" />
            <input
              type="text"
              aria-label="Filter rooms"
              placeholder="Filter rooms..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="ui-input !pl-8"
            />
          </div>

          {isAdmin && onAddRoomClick && (
            <Button variant="secondary" size="sm" onClick={onAddRoomClick}>
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Add Room
            </Button>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Occupancy" value={`${occupancyRate}%`} hint={`${counts.occupied} of ${counts.all} rooms`} tone="info" icon={<DoorOpen className="w-4 h-4" aria-hidden="true" />} />
        <StatTile label="Vacant Clean" value={counts.clean} hint="Ready for check-in" tone="success" icon={<CheckCircle2 className="w-4 h-4" aria-hidden="true" />} />
        <StatTile label="Needs Cleaning" value={counts.dirty} hint="Vacant dirty rooms" tone="danger" icon={<Sparkles className="w-4 h-4" aria-hidden="true" />} />
        <StatTile label="Out of Service" value={counts.unavailable} hint="Unavailable rooms" tone="neutral" icon={<AlertCircle className="w-4 h-4" aria-hidden="true" />} />
      </div>

      {/* Room Grid */}
      {filteredRooms.length === 0 ? (
        <div className="ui-card p-10 text-center">
          <AlertCircle className="w-8 h-8 mx-auto text-[color:var(--text-tertiary)] mb-2" />
          <p className="text-sm font-semibold text-[color:var(--text-primary)]">No rooms match filter criteria.</p>
          <p className="mt-1 text-xs text-[color:var(--text-tertiary)]">Try clearing search filters or add new rooms from Room Data.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3">
          {filteredRooms.map(room => {
            const folio = folios.find(f => f.room_id === room.id && f.status === 'ACTIVE');
            const guest = folio ? guests.find(g => g.id === folio.guest_id) : null;
            const meta = STATUS_META[room.status as StatusKey] || STATUS_META.VACANT_CLEAN;

            return (
              <div
                key={room.id}
                role="button"
                tabIndex={0}
                aria-label={`Room ${room.room_number}, ${meta.label}${guest ? `, guest ${guest.firstname} ${guest.surname}` : ''}`}
                onClick={() => onRoomClick(room)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onRoomClick(room);
                  }
                }}
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: meta.border,
                  color: meta.fg,
                  borderLeftColor: meta.dot,
                }}
                className="relative rounded-[var(--radius-lg)] border border-l-[3px] p-3 min-h-[116px] cursor-pointer shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-popover)] hover:-translate-y-0.5 transition-all flex flex-col justify-between select-none"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-[13px] text-[color:var(--text-primary)]">Rm {room.room_number}</span>
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: meta.dot }} aria-hidden="true" />
                  </div>
                  <div className="mt-1 text-[15px] font-bold tabular-nums tracking-tight">
                    {folio ? formatCurrency(folio.balance) : formatCurrency(room.rate)}
                  </div>
                </div>

                {guest ? (
                  <div className="text-[11px] font-medium truncate flex items-center gap-1 text-[color:var(--text-secondary)]">
                    <User className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{guest.firstname} {guest.surname}</span>
                  </div>
                ) : (
                  <div className="text-[11px] opacity-80">{meta.label}</div>
                )}

                <div className="flex justify-end pt-1">
                  <span
                    className="rounded-full px-2 py-0.5 text-[9px] font-bold tracking-wide"
                    style={{ backgroundColor: meta.bg, color: meta.fg }}
                  >
                    {meta.short}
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
