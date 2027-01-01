// Hard checks, duplicate detection, register row and Telegram approval message.
const store = $getWorkflowStaticData('global');
store.seen = store.seen || {};
store.tokens = store.tokens || {};

const tz = 'Europe/Berlin';
const today = new Date().toLocaleDateString('sv-SE', { timeZone: tz });
const deDate = iso => (iso ? iso.split('-').reverse().join('.') : '–');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unit = c => { const u = String(c || 'EUR').trim().toUpperCase(); return u === 'EUR' ? '€' : esc(u); }; // USD, CHF … stay as they are
const deMoney = (n, cur) => (n == null ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + unit(cur));
const safe = s => String(s || '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const token = () => Array.from({ length: 24 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('');

const out = [];
const items = $input.all();
for (let i = 0; i < items.length; i++) {
  const it = items[i].json;
  const s = it.settings;
  const inv = it.invoice;
  const checks = inv
    ? checkInvoice(inv, { today, tolerance: s.tolerance, buyerName: s.company })
    : [{ level: 'error', code: 'UNREADABLE', text: it.note || 'Rechnung konnte nicht gelesen werden.' }];
  if (inv && it.note) checks.push({ level: 'warning', code: 'NOTE', text: it.note });

  const id = 'ER-' + Date.now().toString(36).toUpperCase() + '-' + (i + 1);
  const dupKey = inv && inv.invoiceNumber ? `${inv.seller.vatId || inv.seller.name}|${inv.invoiceNumber}` : null;
  if (dupKey && store.seen[dupKey]) {
    checks.push({ level: 'error', code: 'DUPLICATE', text: `Doppelt: dieselbe Rechnung wurde am ${deDate(store.seen[dupKey].at)} schon erfasst (${store.seen[dupKey].id}).` });
  } else if (dupKey) {
    store.seen[dupKey] = { id, at: today };
  }
  const t = token();
  store.tokens[id] = t;
  const ids = Object.keys(store.tokens);
  if (ids.length > 1000) ids.slice(0, ids.length - 1000).forEach(k => delete store.tokens[k]);

  const errors = checks.filter(c => c.level === 'error');
  const warnings = checks.filter(c => c.level === 'warning');
  const status = errors.length ? 'Prüfen' : 'Wartet auf Freigabe';
  const rate = inv?.vatBreakdown?.[0]?.rate ?? inv?.lines?.[0]?.vatRate ?? '';
  const sk = inv?.skonto;
  const ext = it.fileType === 'pdf' ? 'pdf' : 'xml';

  const row = {
    'ID': id,
    'Eingang': today,
    'Status': status,
    'Lieferant': inv?.seller?.name || '',
    'USt-IdNr.': inv?.seller?.vatId || inv?.seller?.taxNumber || '',
    'Rechnungsnr.': inv?.invoiceNumber || '',
    'Rechnungsdatum': inv?.issueDate || '',
    'Fällig am': inv?.dueDate || '',
    'Netto': inv?.net ?? '',
    'USt': inv?.vat ?? '',
    'USt-Satz': rate,
    'Brutto': inv?.gross ?? '',
    'Währung': inv?.currency || 'EUR',
    'IBAN': inv?.iban || '',
    'Skonto %': sk ? sk.percent : '',
    'Skonto bis': sk ? sk.until : '',
    'Format': (inv?.format || (it.fileType === 'xml' ? 'XML (unbekannt)' : 'PDF')) + (inv?.typeCode === '381' ? ' · Gutschrift' : ''), // the export and the reminders look for this word
    'Gelesen von': it.readBy || '',
    'Prüfung': checks.length ? checks.map(c => (c.level === 'error' ? '❌ ' : '⚠️ ') + c.text).join('\n') : '✓ alles korrekt',
    'Positionen': (inv?.lines || []).map(l => `${l.qty ?? ''} × ${l.name}`).join('; ').slice(0, 500),
    'Datei': it.fileName,
    'Archiv-Link': '',
    'Absender': it.from || '',
    'Freigabe am': '',
    'Exportiert': '',
  };

  const credit = inv?.typeCode === '381'; // the supplier pays, so there is no due date and no Skonto to show
  const lines = [
    `${errors.length ? '🔴' : warnings.length ? '🟡' : '🟢'} <b>Neue ${credit ? 'Gutschrift' : 'Rechnung'}: ${esc(row['Lieferant'] || it.fileName)}</b>`,
    `Nr. ${esc(row['Rechnungsnr.'] || '–')} · ${deDate(row['Rechnungsdatum'])}`,
    `Brutto <b>${deMoney(inv?.gross, inv?.currency)}</b> (Netto ${deMoney(inv?.net, inv?.currency)} + USt ${deMoney(inv?.vat, inv?.currency)})`,
    ...(credit ? [] : [`Fällig: ${deDate(row['Fällig am'])}` + (sk ? ` · 💰 ${sk.percent} % Skonto bis ${deDate(sk.until)}` : '')]),
    `Format: ${esc(row['Format'])} · gelesen von ${esc(row['Gelesen von'])}`,
    '',
    checks.length ? checks.map(c => (c.level === 'error' ? '❌ ' : '⚠️ ') + esc(c.text)).join('\n') : '✅ Alle Prüfungen bestanden.',
  ];

  out.push({
    json: {
      row,
      archiveName: `${row['Rechnungsdatum'] || today}_${safe(row['Lieferant']) || 'Unbekannt'}_${safe(row['Rechnungsnr.']) || id}.${ext}`,
      telegram: {
        text: lines.join('\n'),
        okUrl: `${s.decisionUrl}?id=${encodeURIComponent(id)}&d=ok&t=${t}`,
        noUrl: `${s.decisionUrl}?id=${encodeURIComponent(id)}&d=no&t=${t}`,
      },
    },
    binary: items[i].binary,
    pairedItem: { item: i },
  });
}
return out;
