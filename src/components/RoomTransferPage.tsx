import React, { useState } from 'react';
import { ArrowRightLeft, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface RoomTransferPageProps {
  initialSrcRoomId?: number;
  onPerformTransfer: (srcRoomId: number, dstRoomId: number, reason: string, notes: string) => void;
}

export const RoomTransferPage: React.FC<RoomTransferPageProps> = ({
  initialSrcRoomId,
  onPerformTransfer
}) => {
  const rooms = useDataStore(s => s.rooms);
  const categories = useDataStore(s => s.categories);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const showToast = useUIStore(s => s.showToast);

  const [srcRoomId, setSrcRoomId] = useState<number | ''>(initialSrcRoomId || '');
  const [dstRoomId, setDstRoomId] = useState<number | ''>('');
  const [reason, setReason] = useState('Guest Request');
  const [notes, setNotes] = useState('');

  const occupiedRooms = rooms.filter(r => r.status === 'OCCUPIED');
  const vacantCleanRooms = rooms.filter(r => r.status === 'VACANT_CLEAN' && r.id !== srcRoomId);

  const activeSrcFolio = srcRoomId ? folios.find(f => f.room_id === srcRoomId && f.status === 'ACTIVE') : null;
  const activeSrcGuest = activeSrcFolio ? guests.find(g => g.id === activeSrcFolio.guest_id) : null;
  const srcRoom = rooms.find(r => r.id === srcRoomId);
  const dstRoom = rooms.find(r => r.id === dstRoomId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcRoomId || !dstRoomId) {
      showToast('Please select both a source occupied room and a vacant clean destination room.', 'error');
      return;
    }

    onPerformTransfer(Number(srcRoomId), Number(dstRoomId), reason, notes);
    setSrcRoomId('');
    setDstRoomId('');
    setNotes('');
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <ArrowRightLeft className="w-6 h-6 text-[color:var(--gold)]" />
          ROOM TRANSFER MANAGEMENT
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Transfer active guest folios to a new room</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Source Room */}
          <div className="space-y-3 bg-[color:var(--surface-cream)] p-4 rounded border border-[color:var(--border-beige)]">
            <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">1. Source (Current Room)</h3>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="roomtransferpage-select-occupied-room-0">Select Occupied Room *</label>
              <select id="roomtransferpage-select-occupied-room-0"
                value={srcRoomId}
                onChange={e => setSrcRoomId(e.target.value ? Number(e.target.value) : '')}
                className="w-full text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
              >
                <option value="">-- Choose Occupied Room --</option>
                {occupiedRooms.map(r => {
                  const f = folios.find(fl => fl.room_id === r.id && fl.status === 'ACTIVE');
                  const g = f ? guests.find(gt => gt.id === f.guest_id) : null;
                  return (
                    <option key={r.id} value={r.id}>
                      Rm {r.room_number} — {g ? `${g.firstname} ${g.surname}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            {srcRoom && activeSrcGuest && activeSrcFolio && (
              <div className="text-xs space-y-1 pt-2 border-t text-gray-700">
                <div><strong>Guest:</strong> {activeSrcGuest.firstname} {activeSrcGuest.surname}</div>
                <div><strong>Current Rate:</strong> {formatCurrency(srcRoom.rate)} / night</div>
                <div><strong>Folio #:</strong> #{activeSrcFolio.folio_number}</div>
                <div><strong>Stay:</strong> {activeSrcFolio.arrival_date} → {activeSrcFolio.departure_date}</div>
              </div>
            )}
          </div>

          {/* Destination Room */}
          <div className="space-y-3 bg-[color:var(--surface-cream)] p-4 rounded border border-[color:var(--border-beige)]">
            <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">2. Destination (New Room)</h3>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="roomtransferpage-select-vacant-clean-room-1">Select Vacant Clean Room *</label>
              <select id="roomtransferpage-select-vacant-clean-room-1"
                value={dstRoomId}
                onChange={e => setDstRoomId(e.target.value ? Number(e.target.value) : '')}
                className="w-full text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
              >
                <option value="">-- Choose Vacant Clean Room --</option>
                {vacantCleanRooms.map(r => {
                  const cat = categories.find(c => c.id === r.category_id);
                  return (
                    <option key={r.id} value={r.id}>
                      Rm {r.room_number} — {formatCurrency(r.rate)} / night
                    </option>
                  );
                })}
              </select>
            </div>

            {dstRoom && (
              <div className="text-xs space-y-1 pt-2 border-t text-gray-700">
                <div><strong>New Room Rate:</strong> {formatCurrency(dstRoom.rate)} / night</div>
                <div className="text-[color:var(--gold-dark)] bg-[color:var(--surface-cream)] p-2 rounded border border-[color:var(--gold)] mt-2">
                  Note: Folio daily rate will be updated to the new room rate ({formatCurrency(dstRoom.rate)}) upon transfer.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Transfer Reason & Notes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="roomtransferpage-reason-for-transfer-2">Reason for Transfer</label>
            <select id="roomtransferpage-reason-for-transfer-2"
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="w-full text-xs p-2 border border-gray-300 rounded"
            >
              <option value="Guest Request">Guest Request</option>
              <option value="Maintenance / AC Issue">Maintenance / AC Issue</option>
              <option value="Room Upgrade">Room Upgrade</option>
              <option value="Room Downgrade">Room Downgrade</option>
              <option value="Other Reason">Other Reason</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="roomtransferpage-notes-max-100-chars-3">Notes (Max 100 chars)</label>
            <input id="roomtransferpage-notes-max-100-chars-3"
              type="text"
              maxLength={100}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="e.g. Move due to AC cooling fault"
              className="w-full text-xs p-2 border border-gray-300 rounded"
            />
          </div>
        </div>

        <div className="flex justify-end pt-3">
          <button
            type="submit"
            className="flex items-center gap-1.5 px-6 py-2.5 bg-[color:var(--brand)] text-white text-xs font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
          >
            <CheckCircle2 className="w-4 h-4" />
            EXECUTE ROOM TRANSFER
          </button>
        </div>
      </form>
    </div>
  );
};
