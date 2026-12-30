import React, { useEffect, useRef, useState } from 'react';
import { X, Search, Calculator, CheckCircle2, User, CreditCard, FileText, ArrowRightLeft, Edit3, DollarSign, LogOut } from 'lucide-react';
import { Room } from '../types';
import { SettleBillModal } from './SettleBillModal';
import { formatCurrency, getDesignations, getSexOptions, getNationalities, getBillToOptions, rebillFolio, todayStr } from '../lib/storage';
import { getCompanyCredit } from '../lib/cityLedger';
import { findGuestMatches } from '../lib/guests';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';
import { useModalA11y } from '../lib/useModalA11y';

interface GuestProfileModalProps {
  room: Room;
  isNewCheckIn: boolean;
  onClose: () => void;
  onCheckInSubmit: (checkInPayload: any) => void;
  onOpenPayments: (roomId: number) => void;
  onOpenAddBill: (roomId: number) => void;
  onOpenAccountStatus: (roomId: number) => void;
  onOpenRoomTransfer: (roomId: number) => void;
  onEditGuestProfile: (guestId: number) => void;
  onSettleWithoutCheckout?: (payload: any) => void;
  onCheckout?: (payload: { roomId: number; folioId: number }) => void;
}

export const GuestProfileModal: React.FC<GuestProfileModalProps> = ({
  room,
  isNewCheckIn,
  onClose,
  onCheckInSubmit,
  onOpenPayments,
  onOpenAddBill,
  onOpenAccountStatus,
  onOpenRoomTransfer,
  onEditGuestProfile,
  onSettleWithoutCheckout,
  onCheckout
}) => {
  const settings = useDataStore(s => s.settings);
  const showToast = useUIStore(s => s.showToast);
  const guests = useDataStore(s => s.guests);
  const folios = useDataStore(s => s.folios);
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const categories = useDataStore(s => s.categories);
  const companies = useDataStore(s => s.companies);

  const category = categories.find(c => c.id === room.category_id);
  const folio = folios.find(f => f.room_id === room.id && f.status === 'ACTIVE') ?? null;
  const guest = folio ? guests.find(g => g.id === folio.guest_id) ?? null : null;

  const folioCharges = folio ? charges.filter(c => c.folio_id === folio.id) : [];
  const folioPayments = folio ? payments.filter(p => p.folio_id === folio.id) : [];
  const folioRebill = folio ? rebillFolio(folio, folioCharges, folioPayments) : null;
  const nightsStayed = folioRebill ? folioRebill.nights : (folio?.nights || 0);
  const outstandingBalance = folioRebill ? folioRebill.balance : (folio?.balance || 0);

  const designations = getDesignations();
  const sexOptions = getSexOptions();
  const nationalities = getNationalities();
  const billToOptions = getBillToOptions();

  const tmrStr = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  };

  // Form states for New Check-In
  const [designation, setDesignation] = useState('MR');
  const [sex, setSex] = useState<'M' | 'F'>('M');
  const [firstname, setFirstname] = useState('');
  const [surname, setSurname] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [nationality, setNationality] = useState('NIGERIAN');
  const [residencePermit, setResidencePermit] = useState('');
  const [passportNo, setPassportNo] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [occupation, setOccupation] = useState('');

  const [arrivalDate, setArrivalDate] = useState(todayStr());
  const [departureDate, setDepartureDate] = useState(tmrStr());
  const [discountInput, setDiscountInput] = useState('0');
  const [discountAmt, setDiscountAmt] = useState(0);
  const [isComp, setIsComp] = useState(false);
  const [payableVal, setPayableVal] = useState<number | string>(room.rate);

  const [billTo, setBillTo] = useState('Self');
  const [notification, setNotification] = useState('');
  const [billComment, setBillComment] = useState('');

  // Lookup modal state
  const [showLookup, setShowLookup] = useState(false);
  const [showSettleModal, setShowSettleModal] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  useModalA11y(onClose, !showLookup && !showSettleModal, overlayRef);
  const [lookupMode, setLookupMode] = useState<'profile' | 'ledger'>('profile');
  const [lookupQuery, setLookupQuery] = useState('');
  const [companyId, setCompanyId] = useState<number | ''>('');
  const [selectedExistingGuestId, setSelectedExistingGuestId] = useState<number | null>(null);
  const [dismissedMatches, setDismissedMatches] = useState<string>('');

  const allGuests = useDataStore(s => s.guests);
  const potentialMatches = !selectedExistingGuestId && firstname.trim() && surname.trim()
    ? findGuestMatches(allGuests, { firstname, surname, phone, email }).slice(0, 3)
    : [];
  const matchKey = `${firstname.trim().toLowerCase()}|${surname.trim().toLowerCase()}|${phone.trim()}`;
  const showMatchBanner = potentialMatches.length > 0 && dismissedMatches !== matchKey;

  const snapToThousand = (val: number) => Math.max(0, Math.round(val / 1000) * 1000);
  const calcNights = () => Math.max(1, Math.round((new Date(departureDate).getTime() - new Date(arrivalDate).getTime()) / 86400000));

  // Keep the payable total aligned with the booked nights and the per-night
  // discount whenever the stay dates or discount change.
  useEffect(() => {
    if (isComp) {
      setPayableVal(0);
      return;
    }
    const perNight = snapToThousand(Number(discountInput) || 0);
    setPayableVal(Math.max(0, (room.rate - perNight) * calcNights()));
  }, [arrivalDate, departureDate, isComp, discountInput, room.rate]);

  // Recalculates payable when the per-night discount changes
  const handleDiscountChange = (val: number) => {
    setDiscountInput(String(val));
    if (isComp) {
      setPayableVal(0);
      return;
    }
    const perNight = Math.max(0, Number(val) || 0);
    setPayableVal(Math.max(0, (room.rate - perNight) * calcNights()));
  };

  const handleDiscountBlur = () => {
    const snapped = snapToThousand(Number(discountInput) || 0);
    setDiscountInput(String(snapped));
    setDiscountAmt(snapped);
    if (isComp) {
      setPayableVal(0);
      return;
    }
    setPayableVal(Math.max(0, (room.rate - snapped) * calcNights()));
  };

  const handlePayableChange = (val: number) => {
    setPayableVal(val);
    const nights = calcNights();
    const base = room.rate * nights;
    if (!room.rate || val <= 0 || val >= base) {
      setDiscountInput('0');
      setDiscountAmt(0);
      return;
    }
    const perNight = snapToThousand((base - val) / nights);
    setDiscountAmt(perNight);
    setDiscountInput(String(perNight));
    setPayableVal(Math.max(0, base - perNight * nights));
  };

  const handleFormSubmit = () => {
    if (!firstname.trim() || !surname.trim()) {
      showToast('Firstname and Surname are required.', 'error');
      return;
    }

    const nights = Math.max(1, Math.round((new Date(departureDate).getTime() - new Date(arrivalDate).getTime()) / 86400000));

    onCheckInSubmit({
      existingGuestId: selectedExistingGuestId,
      guestData: {
        designation,
        firstname: firstname.trim(),
        surname: surname.trim(),
        sex,
        address,
        phone,
        email,
        nationality,
        residence_permit: residencePermit,
        passport_no: passportNo,
        vehicle_number: vehicleNumber,
        from_location: fromLocation,
        to_location: toLocation,
        occupation
      },
      folioData: {
        arrivalDate,
        departureDate,
        nights,
        discountAmount: isComp ? room.rate : Math.min(room.rate, snapToThousand(Number(discountInput) || 0)),
        isComp: isComp ? 1 : 0,
        payableVal: Number(payableVal),
        billTo,
        companyId: /company/i.test(billTo) && companyId ? Number(companyId) : null,
        notification,
        billComment
      }
    });
  };

  // Populate form from selected existing guest
  const selectGuestLookup = (g: any) => {
    setSelectedExistingGuestId(g.id);
    setDesignation(g.designation || 'MR');
    setSex(g.sex || 'M');
    setFirstname(g.firstname);
    setSurname(g.surname);
    setAddress(g.address || '');
    setPhone(g.phone || '');
    setEmail(g.email || '');
    setNationality(g.nationality || 'NIGERIAN');
    setResidencePermit(g.residence_permit || '');
    setPassportNo(g.passport_no || '');
    setVehicleNumber(g.vehicle_number || '');
    setFromLocation(g.from_location || '');
    setToLocation(g.to_location || '');
    setOccupation(g.occupation || '');

    setShowLookup(false);
  };

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={isNewCheckIn ? `Guest check-in for Room ${room.room_number}` : `Guest profile for Room ${room.room_number}`}
      className="mobile-sheet overlay-scroll desktop-scrollbar fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] z-[1000] overflow-y-auto"
      onClick={onClose}
    >
      <div className="flex min-h-full items-start sm:items-center justify-center p-4">
        <div
          className="sheet-card modal-modern max-w-4xl w-full bg-[color:var(--surface)] border border-[color:var(--border-subtle)] rounded-[var(--radius-xl)] shadow-[var(--shadow-modal)] overflow-hidden"
          onClick={e => e.stopPropagation()}
        >
        {/* Modal Header */}
        <div className="bg-[color:var(--brand)] text-white px-6 py-3.5 font-semibold text-sm flex justify-between items-center">
          <span className="flex items-center gap-2">
            <User className="w-4 h-4 text-[color:var(--gold)]" />
            {isNewCheckIn ? `Guest Check-In — Room ${room.room_number}` : `Guest Profile — Room ${room.room_number}`}
          </span>
          <button onClick={onClose} aria-label="Close guest profile" className="hover:bg-white/20 p-1 rounded transition-colors text-white/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {/* Corporate Header Banner */}
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-gray-200">
            <div className="flex items-center gap-3">
              <img
                src="/logo.jpg"
                alt="Amirable Hotel & Hospitality Logo"
                className="h-12 w-auto object-contain rounded border border-slate-200 bg-white p-1"
              />
              <div>
                <h2 className="font-bold text-base text-[color:var(--brand)] tracking-tight uppercase">
                  {settings.hotel_name || 'AMIRABLE HOTEL & HOSPITALITY'}
                </h2>
                <p className="text-xs text-gray-500">{settings.hotel_address || 'Official Guest Registration & Folio'}</p>
              </div>
            </div>
            <div className="text-right text-xs text-gray-500 hidden sm:block">
              <div><strong>Room:</strong> {room.room_number}</div>
              <div><strong>Status:</strong> {room.status}</div>
            </div>
          </div>

          {/* View Mode: Existing Guest Profile */}
          {!isNewCheckIn && guest && folio ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white p-5 rounded border border-[color:var(--border-beige)] shadow-sm">
                <div>
                  <h3 className="font-serif font-bold text-lg text-[color:var(--brand)] mb-3 border-b pb-2">
                    {guest.designation} {guest.firstname} {guest.surname}
                  </h3>

                  <div className="space-y-2 text-xs text-gray-700">
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Folio Number:</span>
                      <span className="font-semibold">#{folio.folio_number}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Guest ID:</span>
                      <span className="font-medium">{guest.guest_id}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Gender / Sex:</span>
                      <span>{guest.sex}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Phone:</span>
                      <span>{guest.phone || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Email:</span>
                      <span>{guest.email || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Address:</span>
                      <span>{guest.address || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Nationality:</span>
                      <span>{guest.nationality}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="font-serif font-bold text-lg text-[color:var(--brand)] mb-3 border-b pb-2">
                    Stay & Billing Details
                  </h3>

                  <div className="space-y-2 text-xs text-gray-700">
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Room:</span>
                      <span className="font-semibold">{room.room_number}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Rate per Night:</span>
                      <span>{formatCurrency(folio.rate_per_night)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Arrival Date:</span>
                      <span>{folio.arrival_date}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Departure Date:</span>
                      <span>{folio.departure_date}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Nights Stayed:</span>
                      <span>{nightsStayed} night(s)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Bill To:</span>
                      <span className="font-medium">{folio.bill_to || 'Self'}</span>
                    </div>
                    <div className="flex justify-between py-2 border-t-2 border-[color:var(--gold)] text-sm font-bold bg-[color:var(--surface-cream)] px-2 rounded">
                      <span className="text-[color:var(--brand)]">Outstanding Balance:</span>
                      <span className={outstandingBalance > 0 ? 'text-[color:var(--red)]' : 'text-[color:var(--green)]'}>
                        {formatCurrency(outstandingBalance)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons for Active Folio */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-gray-200">
                {onCheckout && (
                  <button
                    onClick={() => onCheckout({ roomId: room.id, folioId: folio.id })}
                    className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--red)] hover:bg-[color:var(--red-dark)] text-white text-xs font-bold rounded shadow-sm transition-transform hover:-translate-y-0.5"
                  >
                    <LogOut className="w-4 h-4" />
                    CHECK OUT
                  </button>
                )}
                <button
                  onClick={() => setShowSettleModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-bold rounded shadow-sm transition-transform hover:-translate-y-0.5"
                >
                  <DollarSign className="w-4 h-4 text-white" />
                  Settle Bill (No Checkout)
                </button>
                <button
                  onClick={() => onOpenPayments(room.id)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-semibold rounded shadow-sm transition-transform hover:-translate-y-0.5"
                >
                  <CreditCard className="w-4 h-4" />
                  Payments
                </button>
                <button
                  onClick={() => onOpenAddBill(room.id)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-semibold rounded shadow-sm transition-transform hover:-translate-y-0.5"
                >
                  <Calculator className="w-4 h-4" />
                  Add Bill
                </button>
                <button
                  onClick={() => onOpenAccountStatus(room.id)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--brand-dark)] hover:bg-[color:var(--brand-deep)] text-white text-xs font-semibold rounded shadow-sm transition-transform hover:-translate-y-0.5"
                >
                  <FileText className="w-4 h-4" />
                  Statement
                </button>
                <button
                  onClick={() => onOpenRoomTransfer(room.id)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--blue-accent)] hover:bg-[color:var(--brand-light)] text-white text-xs font-semibold rounded shadow-sm transition-transform hover:-translate-y-0.5"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  Transfer Room
                </button>
                <button
                  onClick={() => onEditGuestProfile(guest.id)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--gold)] hover:bg-[color:var(--gold-dark)] text-white text-xs font-semibold rounded shadow-sm transition-transform hover:-translate-y-0.5"
                >
                  <Edit3 className="w-4 h-4" />
                  Edit Profile
                </button>
              </div>
            </div>
          ) : (
            /* New Check-In Form */
            <div className="space-y-4">
              <div className="flex justify-between items-center bg-[color:var(--surface-cream-2)] p-3 rounded border border-[color:var(--border-beige)]">
                  <span className="text-xs font-semibold text-[color:var(--brand)]">
                    Room: {room.room_number} — {formatCurrency(room.rate)} / night
                  </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setLookupMode('profile');
                      setShowLookup(true);
                    }}
                    className="flex items-center gap-1 px-3 py-1 bg-[color:var(--brand)] text-white text-xs rounded hover:bg-[color:var(--brand-dark)]"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Lookup Existing Guest
                  </button>
                </div>
              </div>

              {/* Form Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Left Column: Guest Bio */}
                <div className="space-y-3 bg-white p-4 rounded border border-[color:var(--border-beige)]">
                  <h4 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">Guest Identification</h4>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-title-0">Title</label>
                      <select id="guestprofilemodal-title-0"
                        value={designation}
                        onChange={e => setDesignation(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      >
                        {designations.map(d => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-gender-1">Gender</label>
                      <select id="guestprofilemodal-gender-1"
                        value={sex}
                        onChange={e => setSex(e.target.value as 'M' | 'F')}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      >
                        {sexOptions.map(s => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-nationality-2">Nationality</label>
                      <select id="guestprofilemodal-nationality-2"
                        value={nationality}
                        onChange={e => setNationality(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      >
                        {nationalities.map(n => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-firstname-3">Firstname *</label>
                      <input id="guestprofilemodal-firstname-3"
                        type="text"
                        value={firstname}
                        onChange={e => setFirstname(e.target.value)}
                        placeholder="First name"
                        className="w-full text-xs p-1.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-surname-4">Surname *</label>
                      <input id="guestprofilemodal-surname-4"
                        type="text"
                        value={surname}
                        onChange={e => setSurname(e.target.value)}
                        placeholder="Last name"
                        className="w-full text-xs p-1.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-phone-number-5">Phone Number</label>
                    <input id="guestprofilemodal-phone-number-5"
                      type="text"
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      placeholder="e.g. 08012345678"
                      className="w-full text-xs p-1.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-address-6">Address</label>
                    <input id="guestprofilemodal-address-6"
                      type="text"
                      value={address}
                      onChange={e => setAddress(e.target.value)}
                      placeholder="Residential / Business Address"
                      className="w-full text-xs p-1.5 border border-gray-300 rounded focus:border-[color:var(--gold)] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-passport-id-no-7">Passport / ID No.</label>
                      <input id="guestprofilemodal-passport-id-no-7"
                        type="text"
                        value={passportNo}
                        onChange={e => setPassportNo(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-vehicle-reg-no-8">Vehicle Reg No.</label>
                      <input id="guestprofilemodal-vehicle-reg-no-8"
                        type="text"
                        value={vehicleNumber}
                        onChange={e => setVehicleNumber(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-arriving-from-9">Arriving From</label>
                      <input id="guestprofilemodal-arriving-from-9"
                        type="text"
                        value={fromLocation}
                        onChange={e => setFromLocation(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-destination-10">Destination</label>
                      <input id="guestprofilemodal-destination-10"
                        type="text"
                        value={toLocation}
                        onChange={e => setToLocation(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      />
                    </div>
                  </div>
                </div>

                {/* Right Column: Stay & Billing Setup */}
                <div className="space-y-3 bg-white p-4 rounded border border-[color:var(--border-beige)]">
                  <h4 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">Stay & Billing Calculation</h4>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-arrival-date-11">Arrival Date</label>
                      <input id="guestprofilemodal-arrival-date-11"
                        type="date"
                        value={arrivalDate}
                        onChange={e => setArrivalDate(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-departure-date-12">Departure Date</label>
                      <input id="guestprofilemodal-departure-date-12"
                        type="date"
                        value={departureDate}
                        onChange={e => setDepartureDate(e.target.value)}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 items-center">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofilemodal-discount-amount-13">Discount per Night (₦)</label>
                      <input id="guestprofilemodal-discount-amount-13"
                        type="number"
                        min="0"
                        max={room.rate}
                        value={discountInput}
                        onChange={e => handleDiscountChange(Number(e.target.value))}
                        onBlur={handleDiscountBlur}
                        disabled={isComp}
                        className="w-full text-xs p-1.5 border border-gray-300 rounded"
                      />
                      <p className="text-xs text-gray-500 mt-0.5">Applied to every night · rounds to nearest thousand</p>
                    </div>

                    <div className="pt-4">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isComp}
                          onChange={e => {
                            const on = e.target.checked;
                            setIsComp(on);
                            if (on) {
                              setPayableVal(0);
                            } else {
                              const snapped = snapToThousand(Number(discountInput) || 0);
                              setDiscountAmt(snapped);
                              setDiscountInput(String(snapped));
                              setPayableVal(Math.max(0, (room.rate - snapped) * calcNights()));
                            }
                          }}
                          className="rounded text-[color:var(--brand)]"
                        />
                        Complimentary Stay
                      </label>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="checkin-total-payable" className="block text-xs font-bold text-[color:var(--brand)]">Total Payable Amount (₦)</label>
                    <input
                      id="checkin-total-payable"
                      type="number"
                      min="0"
                      value={payableVal}
                      onChange={e => handlePayableChange(Number(e.target.value))}
                      className="w-full text-sm font-bold p-2 border-2 border-[color:var(--gold)] rounded bg-[color:var(--surface-cream)] text-[color:var(--brand)]"
                    />
                    <p className="mt-1 text-xs text-gray-600" aria-live="polite">
                      Formatted total: <strong className="text-[color:var(--brand)]">{formatCurrency(payableVal)}</strong>
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600">Bill To</label>
                    <div className="flex gap-4 mt-1">
                      {billToOptions.map(b => (
                        <label key={b} className="inline-flex items-center gap-1 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="billToRadio"
                            value={b}
                            checked={billTo === b}
                            onChange={() => setBillTo(b)}
                          />
                          {b}
                        </label>
                      ))}
                    </div>
                  </div>

                  {/company/i.test(billTo) && (
                    <div className="mt-2">
                      <label className="block text-xs font-semibold text-gray-600" htmlFor="guestprofile-company-account">
                        Corporate Account
                      </label>
                      <select
                        id="guestprofile-company-account"
                        value={companyId}
                        onChange={e => setCompanyId(e.target.value ? Number(e.target.value) : '')}
                        className="w-full text-xs p-2 border border-gray-300 rounded"
                      >
                        <option value="">-- Select Company Account --</option>
                        {companies.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/company/i.test(billTo) && companyId && getCompanyCredit(Number(companyId), payments) > 0 && (
                    <div className="mt-2 p-2 bg-[color:var(--surface-cream)] border border-[color:var(--gold)] rounded text-xs text-[color:var(--gold-dark)] font-medium">
                      On-account credit ({formatCurrency(getCompanyCredit(Number(companyId), payments))}) will be applied to this folio.
                    </div>
                  )}
                </div>
              </div>

              {/* Duplicate-guest detection */}
              {showMatchBanner && (
                <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2 font-bold text-amber-900">
                    <span>Possible existing guest profile found</span>
                    <button type="button" onClick={() => setDismissedMatches(matchKey)}
                      className="text-[11px] font-semibold text-amber-800 hover:underline">
                      Create new anyway
                    </button>
                  </div>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    Reusing the existing profile keeps all folios and City Ledger debts together.
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {potentialMatches.map(({ guest, reason }) => (
                      <div key={guest.id} className="flex items-center justify-between gap-2 rounded border border-amber-200 bg-white px-2.5 py-1.5">
                        <span className="text-[color:var(--text-primary)]">
                          {guest.firstname} {guest.surname}
                          <span className="ml-1.5 text-[10px] text-[color:var(--text-tertiary)]">
                            {guest.phone || guest.guest_id} · matched by {reason.replace('-', ' ')}
                          </span>
                        </span>
                        <button type="button" onClick={() => selectGuestLookup(guest)}
                          className="rounded bg-[color:var(--brand)] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90">
                          Use this profile
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Submit Buttons */}
              <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 border border-gray-300 rounded text-xs font-semibold text-gray-700 hover:bg-gray-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleFormSubmit}
                  className="flex items-center gap-1.5 px-6 py-2 bg-gradient-to-r from-[color:var(--brand)] to-[color:var(--brand-light)] text-white text-xs font-bold rounded shadow hover:opacity-95"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  COMPLETE CHECK-IN
                </button>
              </div>
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Guest Lookup Overlay */}
      {showLookup && (
        <div
          className="overlay-scroll desktop-scrollbar fixed inset-0 bg-black/60 z-[1100] flex items-center justify-center p-4"
          onClick={e => e.stopPropagation()}
        >
          <div className="bg-white rounded-lg shadow-2xl max-w-xl w-full p-5 border border-[color:var(--gold)]">
            <div className="flex justify-between items-center border-b pb-2 mb-3">
              <h3 className="font-semibold text-sm text-[color:var(--brand)]">
                Guest Directory Lookup
              </h3>
              <button onClick={() => setShowLookup(false)} className="text-gray-500 hover:text-black">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3">
              <input
                type="text"
                placeholder="Search guest name or phone..."
                value={lookupQuery}
                onChange={e => setLookupQuery(e.target.value)}
                className="w-full text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
              />
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1">
              {guests
                .filter(g =>
                  !lookupQuery ||
                  g.firstname.toLowerCase().includes(lookupQuery.toLowerCase()) ||
                  g.surname.toLowerCase().includes(lookupQuery.toLowerCase()) ||
                  (g.phone && g.phone.includes(lookupQuery))
                )
                .map(g => (
                    <div
                      key={g.id}
                      onClick={e => { e.stopPropagation(); selectGuestLookup(g); }}
                    className="flex justify-between items-center p-2.5 text-xs hover:bg-[color:var(--surface-cream)] cursor-pointer border-b border-gray-100 rounded"
                  >
                    <div>
                      <div className="font-bold text-[color:var(--brand)]">
                        {g.designation} {g.firstname} {g.surname}
                      </div>
                      <div className="text-gray-500 text-xs">{g.phone || 'No phone'} | {g.nationality}</div>
                    </div>
                    <button className="px-3 py-1 bg-[color:var(--brand)] text-white text-xs font-semibold rounded">
                      SELECT
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
      {/* Settle Bill Without Checkout Modal */}
      {showSettleModal && folio && guest && (
        <SettleBillModal
          room={room}
          folio={folio}
          guest={guest}
          onClose={() => setShowSettleModal(false)}
          onSettleSubmit={payload => {
            if (onSettleWithoutCheckout) {
              onSettleWithoutCheckout({
                roomId: room.id,
                folioId: folio.id,
                collectingAmt: payload.collectingAmt,
                paymentMethod: payload.paymentMethod,
                currency: payload.currency,
                confirmedBy: payload.confirmedBy,
                notes: payload.notes
              });
            }
            setShowSettleModal(false);
          }}
        />
      )}
    </div>
  );
};
