// Daily: approved invoices due soon, Skonto deadlines, and invoices waiting too long.
const s = $('Settings').first().json.settings;
const tz = 'Europe/Berlin';
const today = new Date().toLocaleDateString('sv-SE', { timeZone: tz });
const addDays = (iso, d) => { const x = new Date(iso + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const limit = addDays(today, s.remindDaysBefore);
const deDate = iso => (iso ? String(iso).split('-').reverse().join('.') : '–');
const deMoney = (n, cur) => (n === '' || n == null ? '–' : toNum(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + unit(cur));
const toNum = v => (typeof v === 'number' ? v : String(v ?? '').includes(',') ? Number(String(v).replace(/\./g, '').replace(',', '.')) : Number(v));
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unit = c => { const u = String(c || 'EUR').trim().toUpperCase(); return u === 'EUR' ? '€' : esc(u); }; // USD, CHF … stay as they are

const skonto = [], due = [], waiting = [];
for (const { json: r } of $input.all()) {
  const st = r['Status'];
  const toPay = st === 'Freigegeben' && !/Gutschrift/.test(r['Format'] || ''); // a credit note is not paid; status "Bezahlt" = already paid
  if (toPay && r['Skonto bis'] && r['Skonto bis'] >= today && r['Skonto bis'] <= limit) {
    const save = toNum(r['Brutto']) * toNum(r['Skonto %']) / 100;
    skonto.push(`💰 ${esc(r['Lieferant'])}: bis ${deDate(r['Skonto bis'])} zahlen → ${deMoney(save, r['Währung'])} sparen`);
  }
  if (toPay && r['Fällig am'] && r['Fällig am'] <= limit) {
    due.push(`${r['Fällig am'] < today ? '🔴 überfällig' : '📅'} ${esc(r['Lieferant'])} · ${deMoney(r['Brutto'], r['Währung'])} · fällig ${deDate(r['Fällig am'])}`);
  }
  if ((st === 'Wartet auf Freigabe' || st === 'Prüfen') && r['Eingang'] && r['Eingang'] <= addDays(today, -2)) {
    waiting.push(`⏳ ${esc(r['Lieferant'] || r['Datei'])} · ${st} seit ${deDate(r['Eingang'])}`);
  }
}
if (!skonto.length && !due.length && !waiting.length) return [];
const parts = ['<b>Rechnungen: Erinnerung</b>'];
if (skonto.length) parts.push('', '<b>Skonto nutzen</b>', ...skonto);
if (due.length) parts.push('', '<b>Bald fällig</b>', ...due);
if (waiting.length) parts.push('', '<b>Warten auf Entscheidung</b>', ...waiting);
return [{ json: { text: parts.join('\n') } }];
