import React, { useRef } from 'react';
import { X, Wrench, Sparkles, AlertTriangle, BedDouble } from 'lucide-react';
import { Room } from '../types';
import { formatCurrency } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useModalA11y } from '../lib/useModalA11y';

interface UnavailableRoomModalProps {
  room: Room;
  onClose: () => void;
  onChangeStatus: (roomId: number, newStatus: 'VACANT_CLEAN' | 'VACANT_DIRTY') => void;
}

export const UnavailableRoomModal: React.FC<UnavailableRoomModalProps> = ({
  room,
  onClose,
  onChangeStatus
}) => {
  const settings = useDataStore(s => s.settings);
  const categories = useDataStore(s => s.categories);
  const category = categories.find(c => c.id === room.category_id);
  const overlayRef = useRef<HTMLDivElement>(null);

  useModalA11y(onClose, true, overlayRef);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Availability options for Room ${room.room_number}`}
      className="mobile-sheet overlay-scroll desktop-scrollbar fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] z-[1000] flex items-center justify-center p-4"
    >
      <div className="modal-modern bg-[color:var(--surface)] rounded-[var(--radius-xl)] shadow-[var(--shadow-modal)] max-w-lg w-full border border-[color:var(--border-subtle)] overflow-hidden text-xs text-[color:var(--text-primary)]">
        {/* Header */}
        <div className="bg-slate-900 text-white p-4 flex items-center justify-between border-b-2 border-blue-600">
          <div className="flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt="Hotel Logo"
              className="h-10 w-auto object-contain bg-white rounded p-0.5 border border-slate-700"
            />
            <div>
              <h2 className="font-bold text-sm text-slate-100 uppercase tracking-wide">
                {settings.hotel_name || 'AMIRABLE HOTEL & HOSPITALITY'}
              </h2>
              <p className="text-xs text-[color:var(--brand-light)] font-semibold flex items-center gap-1">
                <Wrench className="w-3.5 h-3.5" /> Room Maintenance & Availability Status
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close dialog" className="text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Room Info */}
        <div className="p-4 bg-[color:var(--surface-cream)] border-b border-[color:var(--border-beige)] flex justify-between items-center">
          <div>
            <div className="font-extrabold text-base text-[color:var(--brand)] flex items-center gap-2">
              <BedDouble className="w-5 h-5 text-[color:var(--brand-light)]" />
              Room {room.room_number}
            </div>
            <div className="text-xs text-slate-600 font-medium mt-0.5">
              Daily Rate: <span className="font-bold text-slate-900">{formatCurrency(room.rate)}</span>
            </div>
          </div>
          <span className="px-3 py-1 rounded font-bold text-xs bg-[color:var(--blue-accent)] text-white shadow-xs uppercase tracking-wide">
            UNAVAILABLE
          </span>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded p-4 space-y-2">
            <h3 className="font-bold text-xs text-slate-900 flex items-center gap-1.5 uppercase border-b pb-1">
              <Wrench className="w-4 h-4 text-[color:var(--brand-light)]" />
              Re-open Room Options
            </h3>
            <p className="text-slate-600 text-xs leading-relaxed">
              This room is currently marked as <strong className="text-[color:var(--brand-light)]">UNAVAILABLE / OUT OF SERVICE</strong>. Please select how you wish to update this room's operational status:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {/* Vacant Clean Option */}
            <button
              onClick={() => onChangeStatus(room.id, 'VACANT_CLEAN')}
              className="p-3.5 bg-[color:var(--surface-cream)] hover:bg-[color:var(--surface-cream-2)] border-2 border-[color:var(--gold)] rounded-lg text-left transition-all hover:shadow-md group flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-1.5 font-extrabold text-[color:var(--gold-dark)] text-xs uppercase mb-1">
                  <Sparkles className="w-4 h-4 text-[color:var(--gold)]" />
                  Vacant Clean
                </div>
                <p className="text-xs text-[color:var(--gold-dark)] leading-snug">
                  Mark room as inspected, cleaned, and immediately available for new guest check-ins.
                </p>
              </div>
              <div className="mt-3 flex items-center gap-1 text-xs font-bold text-[color:var(--gold-dark)] group-hover:translate-x-1 transition-transform">
                Set Vacant Clean &rarr;
              </div>
            </button>

            {/* Vacant Dirty Option */}
            <button
              onClick={() => onChangeStatus(room.id, 'VACANT_DIRTY')}
              className="p-3.5 bg-[color:var(--surface-cream)] hover:bg-[color:var(--surface-cream-2)] border-2 border-[color:var(--red)] rounded-lg text-left transition-all hover:shadow-md group flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-1.5 font-extrabold text-[color:var(--red)] text-xs uppercase mb-1">
                  <AlertTriangle className="w-4 h-4 text-[color:var(--red)]" />
                  Vacant Dirty
                </div>
                <p className="text-xs text-[color:var(--red)] leading-snug">
                  Mark room as vacant but requiring housekeeping cleaning and inspection first.
                </p>
              </div>
              <div className="mt-3 flex items-center gap-1 text-xs font-bold text-[color:var(--red)] group-hover:translate-x-1 transition-transform">
                Set Vacant Dirty &rarr;
              </div>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-100 px-5 py-3 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 text-slate-700 rounded font-semibold text-xs hover:bg-slate-200 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
