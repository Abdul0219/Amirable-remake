import React, { useMemo, useState } from 'react';
import { Search, Bed, User, AlertCircle, PlusCircle, CheckCircle2, Sparkles, DoorOpen, LayoutGrid, Rows3, FolderTree, Wallet } from 'lucide-react';
import { Room } from '../types';
import { formatCurrency, todayStr } from '../lib/storage';
import { getGuestSummaries, guestDisplayName, normalizeGuestKey } from '../lib/cityLedger';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { Button, StatTile } from './ui';

interface WhitneyBoardProps {
  onRoomClick: (room: Room) => void;
  onAddRoomClick?: () => void;
}

type StatusKey = 'VACANT_CLEAN' | 'VACANT_DIRTY' | 'OCCUPIED' | 'UNAVAILABLE';

const STATUS_META: Record<StatusKey, {
  label: string; short: string; bg: string; bgEnd: string; fg: string; border: string; dot: string;
}> = {
  VACANT_CLEAN: {
    label: 'Vacant Clean', short: 'CLEAN',
    bg: 'var(--tile-clean-bg)', bgEnd: 'var(--tile-clean-bg-end)',
    fg: '#FFFFFF', border: 'var(--tile-clean-border)', dot: 'var(--tile-clean-dot)'
  },
  VACANT_DIRTY: {
    label: 'Vacant Dirty', short: 'DIRTY',
    bg: 'var(--tile-dirty-bg)', bgEnd: 'var(--tile-dirty-bg-end)',
    fg: '#FFFFFF', border: 'var(--tile-dirty-border)', dot: 'var(--tile-dirty-dot)'
  },
  OCCUPIED: {
    label: 'Occupied', short: 'OCC',
    bg: 'var(--tile-occupied-bg)', bgEnd: 'var(--tile-occupied-bg-end)',
    fg: '#FFFFFF', border: 'var(--tile-occupied-border)', dot: 'var(--tile-occupied-dot)'
  },
  UNAVAILABLE: {
    label: 'Unavailable', short: 'OUT',
    bg: 'var(--tile-unavailable-bg)', bgEnd: 'var(--tile-unavailable-bg-end)',
    fg: '#FFFFFF', border: 'var(--tile-unavailable-border)', dot: 'var(--tile-unavailable-dot)'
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
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const currentUser = useAuthStore(s => s.currentUser);
  const isAdmin = currentUser?.role === 'Admin';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [compact, setCompact] = useState(false);
  const [groupByCategory, setGroupByCategory] = useState(false);

  const guestById = useMemo(() => new Map(guests.map(g => [g.id, g])), [guests]);
  const debtByGuestKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of getGuestSummaries({ guests, rooms, folios, charges, payments, throughDate: todayStr() })) {
      if (s.outstanding > 0) map.set(s.guestKey, s.outstanding);
    }
    return map;
  }, [guests, rooms, folios, charges, payments]);

  const counts = {
    all: rooms.length,
    clean: rooms.filter(r => r.status === 'VACANT_CLEAN').length,
    occupied: rooms.filter(r => r.status === 'OCCUPIED').length,
    dirty: rooms.filter(r => r.status === 'VACANT_DIRTY').length,
    unavailable: rooms.filter(r => r.status === 'UNAVAILABLE').length,
  };
  const occupancyRate = counts.all ? Math.round((counts.occupied / counts.all) * 100) : 0;

  const getCategoryName = (catId: number): string => categories.find(c => c.id === catId)?.name || '';

  const filteredRooms = rooms.filter(r => {
    const catName = getCategoryName(r.category_id).toLowerCase();
    const roomNum = r.room_number.toLowerCase();
    const activeFolio = folios.find(f => f.room_id === r.id && f.status === 'ACTIVE');
    const guest = activeFolio ? guestById.get(activeFolio.guest_id) : null;
    const guestName = guest ? guestDisplayName(guest).toLowerCase() : '';
    const query = searchQuery.toLowerCase();
    const matchesQuery = !query || roomNum.includes(query) || catName.includes(query) || guestName.includes(query);
    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
    const matchesCategory = categoryFilter === 'ALL' || String(r.category_id) === categoryFilter;
    return matchesQuery && matchesStatus && matchesCategory;
  });

  const FILTERS: { id: string; label: string; count: number; dot?: string }[] = [
    { id: 'ALL', label: 'All', count: counts.all },
    { id: 'VACANT_CLEAN', label: 'Clean', count: counts.clean, dot: 'var(--status-clean-dot)' },
    { id: 'OCCUPIED', label: 'Occupied', count: counts.occupied, dot: 'var(--status-occupied-dot)' },
    { id: 'VACANT_DIRTY', label: 'Dirty', count: counts.dirty, dot: 'var(--status-dirty-dot)' },
    { id: 'UNAVAILABLE', label: 'Out', count: counts.unavailable, dot: 'var(--status-unavailable-dot)' },
  ];

  const gridClass = compact
    ? 'grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-2'
    : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3';

  /** Arrow-key navigation across the rendered tile grid. */
  const handleTileKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, room: Room) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onRoomClick(room);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-room-tile]'));
    const idx = tiles.findIndex(t => t.dataset.roomTile === String(room.id));
    if (idx < 0) return;
    const grid = tiles[idx].parentElement;
    let cols = 1;
    if (grid) {
      const template = getComputedStyle(grid).gridTemplateColumns;
      cols = template ? template.split(' ').filter(Boolean).length : 1;
    }
    const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1
      : e.key === 'ArrowUp' ? -cols : cols;
    const next = tiles[idx + delta];
    next?.focus();
  };

  const renderTile = (room: Room) => {
    const folio = folios.find(f => f.room_id === room.id && f.status === 'ACTIVE');
    const guest = folio ? guestById.get(folio.guest_id) : null;
    const meta = STATUS_META[room.status as StatusKey] || STATUS_META.VACANT_CLEAN;
    const priorDebt = guest
      ? debtByGuestKey.get(normalizeGuestKey(guest.firstname, guest.surname)) || 0
      : 0;

    return (
      <div
        key={room.id}
        data-room-tile={room.id}
        role="button"
        tabIndex={0}
        aria-label={`Room ${room.room_number}, ${meta.label}${guest ? `, guest ${guest.firstname} ${guest.surname}` : ''}${priorDebt > 0 ? `, prior debt ${formatCurrency(priorDebt)}` : ''}`}
        onClick={() => onRoomClick(room)}
        onKeyDown={e => handleTileKeyDown(e, room)}
        style={{
          backgroundImage: `linear-gradient(135deg, ${meta.bg}, ${meta.bgEnd})`,
          borderColor: meta.border,
          color: meta.fg,
        }}
        className={`relative rounded-[var(--radius-lg)] border cursor-pointer shadow-[var(--shadow-card)] hover:brightness-110 hover:shadow-[var(--shadow-popover)] hover:-translate-y-0.5 transition-all flex flex-col justify-between select-none ${
          compact ? 'p-2 min-h-[84px]' : 'p-3 min-h-[116px]'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-[13px] text-white">Rm {room.room_number}</span>
            <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: meta.dot }} aria-hidden="true" />
          </div>
          <div className="mt-1 text-[15px] font-bold tabular-nums tracking-tight text-white">
            {folio ? formatCurrency(folio.balance) : formatCurrency(room.rate)}
          </div>
        </div>

        {guest ? (
          <div className="text-[11px] font-medium truncate flex items-center gap-1 text-white/90">
            <User className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{guest.firstname} {guest.surname}</span>
          </div>
        ) : (
          <div className="text-[11px] text-white/85">{meta.label}</div>
        )}

        <div className="flex items-center justify-between gap-1 pt-1">
          {priorDebt > 0 ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/95 px-1.5 py-0.5 text-[9px] font-bold text-slate-900"
              title={`Outstanding City Ledger debt from previous stays: ${formatCurrency(priorDebt)}`}>
              <Wallet className="w-2.5 h-2.5" /> {formatCurrency(priorDebt)}
            </span>
          ) : <span />}
          <span
            className="rounded-full px-2 py-0.5 text-[9px] font-bold tracking-wide"
            style={{
              backgroundColor: 'var(--tile-chip-bg)',
              border: '1px solid var(--tile-chip-border)',
              color: meta.fg
            }}
          >
            {meta.short}
          </span>
        </div>
      </div>
    );
  };

  const groupedCategories = categories.filter(c => filteredRooms.some(r => r.category_id === c.id));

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

          <select aria-label="Filter by category" className="ui-input !w-auto !py-1"
            value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="ALL">All categories</option>
            {categories.map(c => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </select>

          <div className="relative sm:w-52">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[color:var(--text-tertiary)]" aria-hidden="true" />
            <input
              type="text"
              aria-label="Filter rooms"
              placeholder="Room, category or guest..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="ui-input !pl-8"
            />
          </div>

          <Button size="sm" variant={compact ? 'primary' : 'secondary'} onClick={() => setCompact(v => !v)}
            title="Toggle compact tile density">
            {compact ? <Rows3 className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
            {compact ? 'Compact' : 'Standard'}
          </Button>
          <Button size="sm" variant={groupByCategory ? 'primary' : 'secondary'} onClick={() => setGroupByCategory(v => !v)}
            title="Group rooms by category">
            <FolderTree className="w-3.5 h-3.5" /> Group
          </Button>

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

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[color:var(--text-secondary)]">
        {(Object.keys(STATUS_META) as StatusKey[]).map(key => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: STATUS_META[key].bg }} aria-hidden="true" />
            {STATUS_META[key].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold text-slate-900" aria-hidden="true">
            <Wallet className="w-2.5 h-2.5" /> ₦
          </span>
          Prior City Ledger debt
        </span>
        <span className="text-[color:var(--text-tertiary)]">Tip: use arrow keys to move between room tiles</span>
      </div>

      {/* Room Grid */}
      {filteredRooms.length === 0 ? (
        <div className="ui-card p-10 text-center">
          <AlertCircle className="w-8 h-8 mx-auto text-[color:var(--text-tertiary)] mb-2" />
          <p className="text-sm font-semibold text-[color:var(--text-primary)]">No rooms match filter criteria.</p>
          <p className="mt-1 text-xs text-[color:var(--text-tertiary)]">Try clearing search filters or add new rooms from Room Data.</p>
        </div>
      ) : groupByCategory ? (
        <div className="space-y-5">
          {groupedCategories.map(cat => (
            <div key={cat.id} className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[color:var(--text-secondary)]">
                {cat.name} <span className="font-normal text-[color:var(--text-tertiary)]">
                  ({filteredRooms.filter(r => r.category_id === cat.id).length} rooms)
                </span>
              </h2>
              <div className={gridClass}>{filteredRooms.filter(r => r.category_id === cat.id).map(renderTile)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className={gridClass}>
          {filteredRooms.map(renderTile)}
        </div>
      )}
    </div>
  );
};
