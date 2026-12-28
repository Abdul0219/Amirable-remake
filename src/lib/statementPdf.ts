/**
 * Branded guest statement & receipt slip PDF export (lazy-loaded html2pdf.js).
 */
import type { SystemSettings } from '../types.ts';
import { formatCurrency, todayStr } from './billing.ts';

export interface StatementFolioRow {
  folioNumber: string;
  room: string;
  arrival: string;
  departure: string;
  charges: number;
  payments: number;
  outstanding: number;
}

function escapeHtml(s: string): string {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function htmlContainer(inner: string): HTMLElement {
  const el = document.createElement('div');
  el.style.background = '#FFFFFF';
  el.style.padding = '24px';
  el.style.fontFamily = 'Segoe UI, Tahoma, sans-serif';
  el.style.color = '#0F172A';
  el.innerHTML = inner;
  return el;
}

async function savePdf(el: HTMLElement, filename: string): Promise<void> {
  const mod = await import('html2pdf.js');
  const html2pdf = mod.default || (mod as any);
  await html2pdf().set({
    margin: 10,
    filename,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, backgroundColor: '#FFFFFF' },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
  }).from(el).save();
}

/** One consolidated PDF statement covering every room/folio for a guest. */
export async function downloadGuestStatement(input: {
  guestName: string;
  settings: SystemSettings;
  rows: StatementFolioRow[];
}): Promise<void> {
  const total = input.rows.reduce((s, r) => s + r.outstanding, 0);
  const rowsHtml = input.rows.map(r => `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #E2E8F0">${escapeHtml(r.folioNumber)}</td>
      <td style="padding:8px;border-bottom:1px solid #E2E8F0">${escapeHtml(r.room)}</td>
      <td style="padding:8px;border-bottom:1px solid #E2E8F0">${escapeHtml(r.arrival)} → ${escapeHtml(r.departure)}</td>
      <td style="padding:8px;border-bottom:1px solid #E2E8F0;text-align:right">${escapeHtml(formatCurrency(r.charges))}</td>
      <td style="padding:8px;border-bottom:1px solid #E2E8F0;text-align:right">${escapeHtml(formatCurrency(r.payments))}</td>
      <td style="padding:8px;border-bottom:1px solid #E2E8F0;text-align:right;font-weight:700;color:#DC2626">${escapeHtml(formatCurrency(r.outstanding))}</td>
    </tr>`).join('');
  const html = `
    <div style="border-bottom:3px solid #1B3A5C;padding-bottom:12px;margin-bottom:18px">
      <div style="font-size:20px;font-weight:700;color:#1B3A5C">${escapeHtml(input.settings.hotel_name)}</div>
      <div style="font-size:11px;color:#475569;margin-top:3px">${escapeHtml(input.settings.hotel_address)} · ${escapeHtml(input.settings.hotel_phone)}</div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px">
      <div>
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748B">Guest Consolidated Statement</div>
        <div style="font-size:16px;font-weight:700;margin-top:2px">${escapeHtml(input.guestName)}</div>
      </div>
      <div style="font-size:11px;color:#64748B">Generated ${escapeHtml(todayStr())}</div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:11px">
      <thead>
        <tr style="background:#1B3A5C;color:#FFFFFF">
          <th style="padding:8px;text-align:left">Folio</th>
          <th style="padding:8px;text-align:left">Room</th>
          <th style="padding:8px;text-align:left">Stay</th>
          <th style="padding:8px;text-align:right">Charges</th>
          <th style="padding:8px;text-align:right">Payments</th>
          <th style="padding:8px;text-align:right">Outstanding</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || '<tr><td colspan="6" style="padding:18px;text-align:center;color:#64748B">No outstanding folios.</td></tr>'}</tbody>
    </table>
    <div style="margin-top:16px;padding:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;display:flex;justify-content:space-between;font-size:13px">
      <span style="font-weight:600">Total Outstanding (${input.rows.length} folio${input.rows.length !== 1 ? 's' : ''})</span>
      <span style="font-weight:700;color:#DC2626">${escapeHtml(formatCurrency(total))}</span>
    </div>
    <div style="margin-top:24px;font-size:10px;color:#64748B">${escapeHtml(input.settings.footer_text || '')}</div>`;
  const el = htmlContainer(html);
  document.body.appendChild(el);
  try {
    await savePdf(el, `Guest_Statement_${input.guestName.replace(/[^a-z0-9]+/gi, '_')}_${todayStr()}.pdf`);
  } finally {
    document.body.removeChild(el);
  }
}

/** Generic branded tabular report PDF (Sales / Shift / Reconciliation). */
export async function downloadReportPdf(input: {
  title: string;
  subtitle: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  settings: SystemSettings;
  filename: string;
}): Promise<void> {
  const head = input.headers.map(h => `<th style="padding:8px;border-bottom:2px solid #1B3A5C;text-align:left">${escapeHtml(h)}</th>`).join('');
  const body = input.rows.map(r => `<tr>${r.map((cell, i) =>
    `<td style="padding:7px;border-bottom:1px solid #E2E8F0;text-align:${i === 0 ? 'left' : 'right'}">${escapeHtml(String(cell))}</td>`
  ).join('')}</tr>`).join('');
  const html = `
    <div style="border-bottom:3px solid #1B3A5C;padding-bottom:10px;margin-bottom:14px">
      <div style="font-size:18px;font-weight:700;color:#1B3A5C">${escapeHtml(input.settings.hotel_name)}</div>
      <div style="font-size:11px;color:#475569">${escapeHtml(input.settings.hotel_address)}</div>
    </div>
    <div style="font-size:15px;font-weight:700;margin-bottom:2px">${escapeHtml(input.title)}</div>
    <div style="font-size:11px;color:#64748B;margin-bottom:14px">${escapeHtml(input.subtitle)} · Generated ${escapeHtml(todayStr())}</div>
    <table style="width:100%;border-collapse:collapse;font-size:11px">
      <thead><tr style="background:#F1F5F9;color:#0F172A">${head}</tr></thead>
      <tbody>${body}</tbody>
    </table>
    <div style="margin-top:20px;font-size:10px;color:#64748B">${escapeHtml(input.settings.footer_text || '')}</div>`;
  const el = htmlContainer(html);
  document.body.appendChild(el);
  try {
    await savePdf(el, input.filename);
  } finally {
    document.body.removeChild(el);
  }
}

/** Printable single-receipt PDF slip. */
export async function downloadReceiptSlip(input: {
  settings: SystemSettings;
  receiptNo: string;
  amount: number;
  method: string;
  date: string;
  details: string;
  guestOrCompany: string;
}): Promise<void> {
  const html = `
    <div style="max-width:420px;margin:auto;border:1px solid #CBD5E1;border-radius:10px;padding:20px">
      <div style="text-align:center;border-bottom:2px solid #1B3A5C;padding-bottom:10px">
        <div style="font-size:16px;font-weight:700;color:#1B3A5C">${escapeHtml(input.settings.hotel_name)}</div>
        <div style="font-size:10px;color:#475569">${escapeHtml(input.settings.hotel_address)}</div>
      </div>
      <div style="text-align:center;font-size:11px;font-weight:700;letter-spacing:0.1em;margin:14px 0">OFFICIAL RECEIPT</div>
      <table style="width:100%;font-size:11px;line-height:1.9">
        <tr><td>Receipt No.</td><td style="text-align:right;font-weight:700">${escapeHtml(input.receiptNo)}</td></tr>
        <tr><td>Date</td><td style="text-align:right">${escapeHtml(input.date)}</td></tr>
        <tr><td>Received From</td><td style="text-align:right">${escapeHtml(input.guestOrCompany)}</td></tr>
        <tr><td>Method</td><td style="text-align:right">${escapeHtml(input.method)}</td></tr>
        <tr><td>Amount</td><td style="text-align:right;font-size:15px;font-weight:700;color:#059669">${escapeHtml(formatCurrency(input.amount))}</td></tr>
      </table>
      <div style="margin-top:10px;padding-top:10px;border-top:1px dashed #CBD5E1;font-size:10px;color:#475569">${escapeHtml(input.details)}</div>
      <div style="margin-top:20px;text-align:center;font-size:10px;color:#64748B">Thank you for your patronage</div>
    </div>`;
  const el = htmlContainer(html);
  document.body.appendChild(el);
  try {
    await savePdf(el, `Receipt_${input.receiptNo}.pdf`);
  } finally {
    document.body.removeChild(el);
  }
}
