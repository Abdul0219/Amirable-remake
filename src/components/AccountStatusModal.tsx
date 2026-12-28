import React, { useRef, useState } from 'react';
import { X, Printer, Download, FileText } from 'lucide-react';
import { Room } from '../types';
import { discountLabel, formatCurrency, rebillFolio, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useModalA11y } from '../lib/useModalA11y';

interface AccountStatusModalProps {
  room: Room;
  onClose: () => void;
}

export const AccountStatusModal: React.FC<AccountStatusModalProps> = ({
  room,
  onClose
}) => {
  const allCharges = useDataStore(s => s.charges);
  const allPayments = useDataStore(s => s.payments);
  const settings = useDataStore(s => s.settings);
  const guests = useDataStore(s => s.guests);
  const folios = useDataStore(s => s.folios);
  const categories = useDataStore(s => s.categories);

  const folio = folios.find(f => f.room_id === room.id && f.status === 'ACTIVE')!;
  const guest = guests.find(g => g.id === folio?.guest_id)!;
  const category = categories.find(c => c.id === room.category_id);
  const charges = allCharges.filter(c => c.folio_id === folio?.id);
  const payments = allPayments.filter(p => p.folio_id === folio?.id);

  const rebill = folio ? rebillFolio(folio, charges, payments, todayStr()) : null;
  const roomChargeTotal = rebill ? rebill.roomCharge : 0;
  const actualNights = rebill ? rebill.nights : (folio?.nights || 0);
  const discountAmt = rebill ? rebill.discountAmount : 0;
  const discountText = discountAmt > 0 ? discountLabel(folio) : '';
  const extraChargesTotal = rebill ? rebill.extraCharges : 0;
  const totalCharges = rebill ? rebill.totalCharges : 0;
  const totalPayments = rebill ? rebill.totalPaid : 0;
  const balance = rebill ? rebill.balance : 0;

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  useModalA11y(onClose, true, overlayRef);

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = async () => {
    setIsGeneratingPdf(true);
    try {
      const filename = `Invoice_Folio_${folio.folio_number}_${guest.surname || 'Guest'}.pdf`;

      // Create temporary offscreen container with pure standard inline CSS (hex colors only, no oklch)
      const container = document.createElement('div');
      container.style.position = 'absolute';
      container.style.left = '-9999px';
      container.style.top = '-9999px';
      container.style.width = '750px';
      container.style.backgroundColor = '#ffffff';
      container.style.color = '#111111';
      container.style.fontFamily = 'serif';
      container.style.padding = '30px';

      container.innerHTML = `
        <div style="text-align: center; border-bottom: 2px solid #1B3A5C; padding-bottom: 15px; margin-bottom: 20px;">
          <img src="/logo.jpg" alt="Logo" style="height: 60px; max-width: 200px; display: block; margin: 0 auto 10px auto;" />
          <h1 style="color: #1B3A5C; font-size: 20px; font-weight: bold; text-transform: uppercase; margin: 4px 0;">${settings.hotel_name || 'AMIRABLE HOTEL & HOSPITALITY'}</h1>
          <p style="font-size: 11px; color: #555555; margin: 2px 0;">${settings.hotel_address || ''}</p>
          <p style="font-size: 11px; color: #555555; margin: 2px 0;">TEL: ${settings.hotel_phone || ''}</p>
          <div style="display: inline-block; border: 2px solid #1B3A5C; background-color: #FAF8F5; padding: 4px 20px; font-weight: bold; font-size: 12px; margin-top: 10px; text-transform: uppercase; letter-spacing: 1px;">
            GUEST INVOICE & STATEMENT
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; background-color: #FAF8F5; padding: 12px; border: 1px solid #E0D8D0; border-radius: 4px; font-size: 11px; margin-bottom: 20px;">
          <div style="line-height: 1.6;">
            <div><strong>GUEST NAME:</strong> ${guest.designation || ''} ${guest.firstname} ${guest.surname}</div>
            <div><strong>GUEST ID:</strong> #${guest.guest_id}</div>
            <div><strong>ADDRESS:</strong> ${guest.address || 'N/A'}</div>
            <div><strong>PHONE:</strong> ${guest.phone || 'N/A'}</div>
            <div><strong>NATIONALITY:</strong> ${guest.nationality || 'N/A'}</div>
          </div>
          <div style="text-align: right; line-height: 1.6;">
            <div><strong>FOLIO NO:</strong> #${folio.folio_number}</div>
            <div><strong>ROOM:</strong> ${room.room_number}</div>
            <div><strong>RATE / NIGHT:</strong> ${formatCurrency(folio.rate_per_night)}</div>
            <div><strong>CHECK-IN / OUT:</strong> ${folio.arrival_date} &rarr; ${folio.departure_date} (${actualNights} nights)</div>
            <div><strong>BILL TO:</strong> ${folio.bill_to || 'Self'}</div>
          </div>
        </div>

        <h3 style="font-size: 12px; font-weight: bold; color: #1B3A5C; text-transform: uppercase; margin-bottom: 8px;">DETAILED CHARGES</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 20px;">
          <thead>
            <tr style="background-color: #1B3A5C; color: #ffffff;">
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: left;">Date</th>
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: left;">Description</th>
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: left;">Type</th>
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="border: 1px solid #cccccc; padding: 6px 8px;">${folio.arrival_date}</td>
              <td style="border: 1px solid #cccccc; padding: 6px 8px;">ACCOMMODATION (${actualNights} nights @ ${formatCurrency(folio.rate_per_night)})</td>
              <td style="border: 1px solid #cccccc; padding: 6px 8px;">ROOM</td>
              <td style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right;">${formatCurrency(roomChargeTotal)}</td>
            </tr>
            ${discountAmt > 0 ? `<tr><td style="border: 1px solid #cccccc; padding: 6px 8px;">${folio.arrival_date}</td><td style="border: 1px solid #cccccc; padding: 6px 8px;">Discount (${discountText})</td><td style="border: 1px solid #cccccc; padding: 6px 8px;">DISCOUNT</td><td style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right; color: #15803d;">-${formatCurrency(discountAmt)}</td></tr>` : ''}
            ${charges.map(c => `<tr><td style="border: 1px solid #cccccc; padding: 6px 8px;">${c.date || folio.arrival_date}</td><td style="border: 1px solid #cccccc; padding: 6px 8px;">${c.description}</td><td style="border: 1px solid #cccccc; padding: 6px 8px;">${c.charge_type}</td><td style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right;">${formatCurrency(c.amount)}</td></tr>`).join('')}
          </tbody>
          <tfoot>
            <tr style="font-weight: bold; background-color: #f3f4f6;">
              <td colspan="3" style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right;">TOTAL CHARGES:</td>
              <td style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right;">${formatCurrency(totalCharges)}</td>
            </tr>
          </tfoot>
        </table>

        ${payments.length > 0 ? `
        <h3 style="font-size: 12px; font-weight: bold; color: #1B3A5C; text-transform: uppercase; margin-bottom: 8px;">PAYMENTS RECEIVED</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 20px;">
          <thead>
            <tr style="background-color: #374151; color: #ffffff;">
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: left;">Date</th>
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: left;">Method</th>
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: left;">Details</th>
              <th style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${payments.map(p => `<tr><td style="border: 1px solid #cccccc; padding: 6px 8px;">${p.doc_date}</td><td style="border: 1px solid #cccccc; padding: 6px 8px;">${p.payment_method}</td><td style="border: 1px solid #cccccc; padding: 6px 8px;">${p.details || '-'}</td><td style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right; color: #15803d;">${formatCurrency(p.amount)}</td></tr>`).join('')}
          </tbody>
          <tfoot>
            <tr style="font-weight: bold; background-color: #f3f4f6;">
              <td colspan="3" style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right;">TOTAL PAYMENTS:</td>
              <td style="border: 1px solid #cccccc; padding: 6px 8px; text-align: right; color: #15803d;">${formatCurrency(totalPayments)}</td>
            </tr>
          </tfoot>
        </table>
        ` : ''}

        <div style="display: flex; justify-content: space-between; align-items: center; background-color: #FFF3E0; border: 2px solid #C8A45C; padding: 12px; border-radius: 4px; font-weight: bold; font-size: 13px; margin-bottom: 20px;">
          <span style="color: #1B3A5C;">OUTSTANDING BALANCE DUE:</span>
          <span style="color: ${balance > 0 ? '#b91c1c' : '#15803d'}; font-weight: 800; font-size: 15px;">${formatCurrency(balance)}</span>
        </div>

        <div style="text-align: center; font-size: 10px; color: #6b7280; font-style: italic; border-top: 1px solid #e5e7eb; padding-top: 12px;">
          ${settings.footer_text || 'Cheques not acceptable unless previously approved.'}
        </div>
      `;

      document.body.appendChild(container);

      const opt = {
        margin: 8,
        filename: filename,
        image: { type: 'jpeg' as const, quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const }
      };

      // Load the heavy PDF library only when the user actually exports a PDF.
      const html2pdfFunc = (window as any).html2pdf || (await import('html2pdf.js')).default;
      if (typeof html2pdfFunc === 'function') {
        await html2pdfFunc().set(opt).from(container).save();
      } else if (html2pdfFunc) {
        await (html2pdfFunc as any)().set(opt).from(container).save();
      } else {
        window.print();
      }

      document.body.removeChild(container);
    } catch (err) {
      console.error('PDF generation error:', err);
      window.print();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Account statement for Room ${room.room_number}`}
      className="mobile-sheet overlay-scroll desktop-scrollbar fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] z-[1000] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="modal-content modal-modern max-w-4xl w-[95%] bg-[color:var(--surface)] border border-[color:var(--border-subtle)] rounded-[var(--radius-xl)] shadow-[var(--shadow-modal)] overflow-hidden my-4"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-[color:var(--brand)] text-white px-5 py-3 font-semibold text-sm flex justify-between items-center print:hidden">
          <span className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[color:var(--gold)]" />
            Guest Invoice & Account Statement Preview — Folio #{folio.folio_number}
          </span>
          <button onClick={onClose} aria-label="Close account statement" className="hover:bg-white/20 p-1 rounded text-white/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Statement Sheet */}
        <div id="invoice-statement-printable" className="p-8 text-xs text-gray-800 space-y-6 font-serif print:p-0 bg-white">
          {/* Header */}
          <div className="text-center space-y-1 pb-4 border-b-2 border-[color:var(--brand)] flex flex-col items-center">
            <img
              src="/logo.jpg"
              alt="Amirable Hotel & Hospitality Logo"
              className="h-16 w-auto object-contain mb-2 max-w-[200px]"
            />
            <h1 className="font-bold text-xl text-[color:var(--brand)] tracking-wider uppercase">
              {settings.hotel_name || 'AMIRABLE HOTEL & HOSPITALITY'}
            </h1>
            <p className="text-gray-600 text-xs">{settings.hotel_address}</p>
            <p className="text-gray-600 text-xs">TEL: {settings.hotel_phone}</p>
            <div className="inline-block border-2 border-[color:var(--brand)] px-6 py-1 mt-3 font-bold text-sm tracking-widest uppercase bg-[color:var(--surface-cream)]">
              GUEST INVOICE & STATEMENT
            </div>
          </div>

          {/* Guest & Room Info Grid */}
          <div className="grid grid-cols-2 gap-6 bg-[color:var(--surface-cream)] p-4 rounded border border-[color:var(--border-beige)]">
            <div className="space-y-1.5">
              <div><strong>GUEST NAME:</strong> {guest.designation} {guest.firstname} {guest.surname}</div>
              <div><strong>GUEST ID:</strong> #{guest.guest_id}</div>
              <div><strong>ADDRESS:</strong> {guest.address || 'N/A'}</div>
              <div><strong>PHONE:</strong> {guest.phone || 'N/A'}</div>
              <div><strong>NATIONALITY:</strong> {guest.nationality}</div>
            </div>
            <div className="space-y-1.5 text-right">
              <div><strong>FOLIO NO:</strong> #{folio.folio_number}</div>
              <div><strong>ROOM:</strong> {room.room_number}</div>
              <div><strong>RATE / NIGHT:</strong> {formatCurrency(folio.rate_per_night)}</div>
              <div><strong>CHECK-IN / OUT:</strong> {folio.arrival_date} → {folio.departure_date}</div>
              <div><strong>BILL TO:</strong> {folio.bill_to || 'Self'}</div>
            </div>
          </div>

          {/* Consumptions & Charges Table */}
          <div>
            <h3 className="font-bold text-xs text-[color:var(--brand)] uppercase mb-2">Detailed Charges</h3>
            <table className="w-full border-collapse border border-gray-300">
              <thead>
                <tr className="bg-[color:var(--brand)] text-white">
                  <th className="border border-gray-300 p-2 text-left">Date</th>
                  <th className="border border-gray-300 p-2 text-left">Description</th>
                  <th className="border border-gray-300 p-2 text-left">Type</th>
                  <th className="border border-gray-300 p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-gray-300 p-2">{folio.arrival_date}</td>
                  <td className="border border-gray-300 p-2">ACCOMMODATION ({actualNights} nights @ {formatCurrency(folio.rate_per_night)})</td>
                  <td className="border border-gray-300 p-2">ROOM</td>
                  <td className="border border-gray-300 p-2 text-right">{formatCurrency(roomChargeTotal)}</td>
                </tr>

                {discountAmt > 0 && (
                  <tr>
                    <td className="border border-gray-300 p-2">{folio.arrival_date}</td>
                    <td className="border border-gray-300 p-2">Discount ({discountText})</td>
                    <td className="border border-gray-300 p-2">DISCOUNT</td>
                    <td className="border border-gray-300 p-2 text-right text-[color:var(--green)]">-{formatCurrency(discountAmt)}</td>
                  </tr>
                )}

                {charges.map(c => (
                  <tr key={c.id}>
                    <td className="border border-gray-300 p-2">{c.date || folio.arrival_date}</td>
                    <td className="border border-gray-300 p-2">{c.description}</td>
                    <td className="border border-gray-300 p-2">{c.charge_type}</td>
                    <td className="border border-gray-300 p-2 text-right">{formatCurrency(c.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold bg-[color:var(--surface-cream)]">
                  <td colSpan={3} className="border border-gray-300 p-2 text-right">TOTAL CHARGES:</td>
                  <td className="border border-gray-300 p-2 text-right">{formatCurrency(totalCharges)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Payments Table */}
          {payments.length > 0 && (
            <div>
              <h3 className="font-bold text-xs text-[color:var(--brand)] uppercase mb-2">Payments Received</h3>
              <table className="w-full border-collapse border border-gray-300">
                <thead>
                  <tr className="bg-[color:var(--brand-dark)] text-white">
                    <th className="border border-gray-300 p-2 text-left">Date</th>
                    <th className="border border-gray-300 p-2 text-left">Method</th>
                    <th className="border border-gray-300 p-2 text-left">Details</th>
                    <th className="border border-gray-300 p-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map(p => (
                    <tr key={p.id}>
                      <td className="border border-gray-300 p-2">{p.doc_date}</td>
                      <td className="border border-gray-300 p-2">{p.payment_method}</td>
                      <td className="border border-gray-300 p-2">{p.details || '-'}</td>
                      <td className="border border-gray-300 p-2 text-right text-[color:var(--green)]">{formatCurrency(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                   <tr className="font-bold bg-[color:var(--surface-cream)]">
                    <td colSpan={3} className="border border-gray-300 p-2 text-right">TOTAL PAYMENTS:</td>
                    <td className="border border-gray-300 p-2 text-right text-[color:var(--green)]">{formatCurrency(totalPayments)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Summary Footer */}
          <div className="flex justify-between items-center p-4 bg-[color:var(--amber-bg)] border-2 border-[color:var(--gold)] rounded">
            <span className="font-bold text-sm text-[color:var(--brand)]">OUTSTANDING BALANCE DUE:</span>
            <span className={`text-base font-extrabold ${balance > 0 ? 'text-[color:var(--red)]' : 'text-[color:var(--green)]'}`}>
              {formatCurrency(balance)}
            </span>
          </div>

          <div className="text-center text-[10px] text-gray-500 italic pt-4 border-t border-gray-200">
            {settings.footer_text || 'Cheques not acceptable unless previously approved.'}
          </div>
        </div>

        {/* Modal Controls Footer */}
        <div className="bg-[color:var(--surface-cream)] p-4 flex justify-end gap-3 print:hidden">
          <button
            onClick={handleDownload}
            disabled={isGeneratingPdf}
            className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-semibold rounded shadow-xs disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {isGeneratingPdf ? 'Generating PDF...' : 'Download Invoice (PDF)'}
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-4 py-2 bg-[color:var(--brand)] text-white text-xs font-semibold rounded hover:bg-[color:var(--brand-dark)] shadow-xs"
          >
            <Printer className="w-4 h-4" />
            Print Statement / Invoice
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2 border border-gray-300 rounded text-xs font-semibold text-gray-700 hover:bg-[color:var(--surface-cream-2)]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
