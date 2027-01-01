// Approved or paid, not yet exported invoices → DATEV-style booking CSV (simplified; check the format with your tax advisor).
const s = $('Settings').first().json.settings;
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
// "Bezahlt" is typed into the sheet by hand after paying, so spaces and capitals do not matter.
const isBooked = st => ['freigegeben', 'bezahlt'].includes(String(st ?? '').trim().toLowerCase());
const rows = $input.all().map(i => i.json).filter(r => isBooked(r['Status']) && !r['Exportiert']);
if (!rows.length) return [];

const toNum = v => (typeof v === 'number' ? v : String(v ?? '').includes(',') ? Number(String(v).replace(/\./g, '').replace(',', '.')) : Number(v));
const money = n => toNum(n).toFixed(2).replace('.', ',');
// Credit notes are booked the other way round (H) and the amount is always positive.
const isCredit = r => /Gutschrift/.test(r['Format'] || '') || toNum(r['Brutto']) < 0;
const ddmm = iso => (iso ? iso.slice(8, 10) + iso.slice(5, 7) : '');
const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
// Supplier texts come from outside: a leading ' stops Excel from running them as a formula (=, +, -, @).
const text = v => String(v ?? '').replace(/^(?=\s*[=+\-@])/, "'");
// Short codes and dates stay without quotes; anything else is treated as text.
const plain = v => (/^(\w[\w.-]*)?$/.test(v ?? '') ? v ?? '' : q(text(v)));
const head = ['Umsatz (ohne Soll/Haben-Kz)', 'Soll/Haben-Kennzeichen', 'WKZ Umsatz', 'Konto', 'Gegenkonto (ohne BU-Schlüssel)',
  'BU-Schlüssel', 'Belegdatum', 'Belegfeld 1', 'Buchungstext', 'Fälligkeit', 'Beleglink'];
const lines = rows.map(r => [
  money(Math.abs(toNum(r['Brutto']))), isCredit(r) ? 'H' : 'S', plain(r['Währung'] || 'EUR'), s.datev.expenseAccount, s.datev.creditorAccount,
  s.datev.buKey[toNum(r['USt-Satz'])] ?? '', ddmm(r['Rechnungsdatum']), q(text(r['Rechnungsnr.']).slice(0, 36)),
  q(text(r['Lieferant']).slice(0, 60)), plain(r['Fällig am']), q(text(r['Archiv-Link'])),
].join(';'));
const csv = '﻿' + [head.map(q).join(';'), ...lines].join('\r\n') + '\r\n';
const fileName = `Buchungsstapel_${today}.csv`;
const buf = Buffer.from(csv, 'utf8');
let data;
try { data = await this.helpers.prepareBinaryData(buf, fileName, 'text/csv'); }
catch (e) { data = { data: buf.toString('base64'), mimeType: 'text/csv', fileName, fileExtension: 'csv' }; }
// One sum per currency: euros and dollars are never added up.
const sums = {};
for (const r of rows) {
  const cur = String(r['Währung'] || 'EUR').trim().toUpperCase();
  sums[cur] = (sums[cur] || 0) + (Math.abs(toNum(r['Brutto'])) || 0) * (isCredit(r) ? -1 : 1);
}
const sumText = Object.entries(sums).map(([cur, n]) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur === 'EUR' ? '€' : cur}`).join(' + ');
return [{
  json: {
    ids: rows.map(r => r['ID']),
    caption: `📤 Buchungsexport: ${rows.length} Rechnung(en), Summe ${sumText}`,
  },
  binary: { data },
}];
