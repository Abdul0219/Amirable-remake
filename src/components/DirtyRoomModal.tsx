import React, { useRef, useState } from 'react';
import { Sparkles, CheckCircle2, ShieldCheck, X, BedDouble, AlertTriangle, ArrowRight } from 'lucide-react';
import { Room } from '../types';
import { formatCurrency } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useModalA11y } from '../lib/useModalA11y';

interface DirtyRoomModalProps {
  room: Room;
  onClose: () => void;
  onConfirmClean: (roomId: number) => void;
  onDirectCheckIn: (roomId: number) => void;
  onSetUnavailable?: (roomId: number) => void;
}

export const DirtyRoomModal: React.FC<DirtyRoomModalProps> = ({
  room,
  onClose,
  onConfirmClean,
  onDirectCheckIn,
  onSetUnavailable
}) => {
  const settings = useDataStore(s => s.settings);
  const categories = useDataStore(s => s.categories);
  const category = categories.find(c => c.id === room.category_id);
  const overlayRef = useRef<HTMLDivElement>(null);

  useModalA11y(onClose, true, overlayRef);

  const [checklist, setChecklist] = useState({
    linen: true,
    bathroom: true,
    towels: true,
    floor: true,
    inspection: true
  });
  const [notes, setNotes] = useState('Housekeeping cleaning and inspection completed.');

  const allChecked = Object.values(checklist).every(Boolean);

  const toggleItem = (key: keyof typeof checklist) => {
    setChecklist(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Housekeeping confirmation for Room ${room.room_number}`}
      className="mobile-sheet overlay-scroll desktop-scrollbar fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] z-[1000] flex items-center justify-center p-4"
    >
      <div className="modal-modern bg-[color:var(--surface)] rounded-[var(--radius-xl)] shadow-[var(--shadow-modal)] max-w-lg w-full border border-[color:var(--border-subtle)] overflow-hidden text-xs text-[color:var(--text-primary)]">
        {/* Corporate Header */}
        <div className="bg-slate-900 text-white p-4 flex items-center justify-between border-b-2 border-red-600">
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
              <p className="text-xs text-red-400 font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Housekeeping Inspection & Clean Confirmation
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close dialog" className="text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Room Info */}
        <div className="p-4 bg-red-50/50 border-b border-red-100 flex justify-between items-center">
          <div>
            <div className="font-extrabold text-base text-[color:var(--brand)] flex items-center gap-2">
              <BedDouble className="w-5 h-5 text-[color:var(--red)]" />
              Room {room.room_number}
            </div>
            <div className="text-xs text-slate-600 font-medium mt-0.5">
              Daily Rate: <span className="font-bold text-slate-900">{formatCurrency(room.rate)}</span>
            </div>
          </div>
          <span className="px-3 py-1 rounded font-bold text-xs bg-[color:var(--red)] text-white shadow-xs uppercase tracking-wide">
            VACANT DIRTY
          </span>
        </div>

        {/* Inspection Form */}
        <div className="p-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded p-3 space-y-2">
            <h3 className="font-bold text-xs text-slate-900 flex items-center gap-1.5 uppercase border-b pb-1">
              <ShieldCheck className="w-4 h-4 text-[color:var(--green)]" />
              Housekeeping Inspection Checklist
            </h3>

            <div className="space-y-2 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={checklist.linen}
                  onChange={() => toggleItem('linen')}
                  className="rounded text-[color:var(--green)] focus:ring-[color:var(--green)] w-4 h-4"
                />
                <span className="font-medium">Bed linens, pillow covers & blankets fresh and replaced</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={checklist.bathroom}
                  onChange={() => toggleItem('bathroom')}
                  className="rounded text-[color:var(--green)] focus:ring-[color:var(--green)] w-4 h-4"
                />
                <span className="font-medium">Bathroom disinfected, sanitized, and mirrors polished</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={checklist.towels}
                  onChange={() => toggleItem('towels')}
                  className="rounded text-[color:var(--green)] focus:ring-[color:var(--green)] w-4 h-4"
                />
                <span className="font-medium">Fresh towels, soap, and guest toiletries restocked</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={checklist.floor}
                  onChange={() => toggleItem('floor')}
                  className="rounded text-[color:var(--green)] focus:ring-[color:var(--green)] w-4 h-4"
                />
                <span className="font-medium">Floors swept/vacuumed & trash bins emptied</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={checklist.inspection}
                  onChange={() => toggleItem('inspection')}
                  className="rounded text-[color:var(--green)] focus:ring-[color:var(--green)] w-4 h-4"
                />
                <span className="font-medium">Final Supervisor Inspection & Smell Test Passed</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1" htmlFor="dirtyroommodal-housekeeping-remarks-notes-0">Housekeeping Remarks / Notes</label>
            <input id="dirtyroommodal-housekeeping-remarks-notes-0"
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full p-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-[color:var(--green)]"
            />
          </div>

          <div className="bg-[color:var(--surface-cream)] border border-[color:var(--gold)] p-2.5 rounded text-xs text-[color:var(--gold-dark)] flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[color:var(--gold)] shrink-0 mt-0.5" />
            <div>
              <strong>Housekeeping Confirmation Notice:</strong> Confirming this room will update its status from <span className="font-bold text-[color:var(--red)]">VACANT DIRTY</span> to <span className="font-bold text-[color:var(--gold-dark)]">VACANT CLEAN</span> in real-time.
            </div>
          </div>
        </div>

        {/* Actions Footer */}
        <div className="bg-slate-100 px-5 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          {onSetUnavailable && (
            <button
              type="button"
              onClick={() => onSetUnavailable(room.id)}
              className="px-3 py-1.5 bg-[color:var(--blue-accent)] hover:bg-[color:var(--brand-light)] text-white rounded font-semibold text-xs transition-colors"
            >
              Set Unavailable (Maintenance)
            </button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => onDirectCheckIn(room.id)}
              className="px-3 py-1.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white rounded font-bold text-xs flex items-center gap-1 shadow-xs"
            >
              Check-In Guest Directly <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onConfirmClean(room.id)}
              className="px-4 py-2 bg-[color:var(--gold)] hover:bg-[color:var(--gold-dark)] text-slate-950 font-extrabold rounded shadow-md flex items-center gap-1 text-xs uppercase tracking-wide"
            >
              <CheckCircle2 className="w-4 h-4 text-slate-950" />
              Confirm Clean
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
