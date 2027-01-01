// Unit tests for the Code nodes behind approval, reminders and accounting export (fictional data).
// Run: node --test e-rechnung-autopilot/src/nodes.test.js   (Node 18+, no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const core = fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8').split('\n').filter(l => !l.includes('EXPORT-LINE')).join('\n');

// The nodes ask for "now", so the tests use a fixed day: 9 November 2026, 08:00 in Berlin.
class FixedDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super('2026-11-09T07:00:00Z'); }
  static now() { return new FixedDate().getTime(); }
}
const settings = {
  company: 'Muster Handels GmbH', tolerance: 0.02, remindDaysBefore: 3, decisionUrl: 'https://n8n.example.com/webhook/approval',
  datev: { expenseAccount: '4900', creditorAccount: '70000', buKey: { 19: '9', 7: '8', 0: '' } },
};

// Small mock of the n8n Code node.
async function run(file, input, { nodes = {}, store = {}, withCore = false } = {}) {
  const code = (withCore ? core + '\n' : '') + fs.readFileSync(path.join(__dirname, 'nodes', file), 'utf8');
  const items = input.map(json => ({ json }));
  const all = { Settings: [{ json: { settings } }], ...nodes };
  const fn = new AsyncFunction('$input', '$', '$getWorkflowStaticData', 'Date', code);
  const helpers = { prepareBinaryData: async (buf, fileName, mimeType) => ({ data: buf.toString('base64'), fileName, mimeType }) };
  return fn.call({ helpers }, { all: () => items, first: () => items[0] }, n => ({ first: () => all[n][0] }), () => store, FixedDate);
}
const row = extra => ({
  ID: 'ER-1', Status: 'Freigegeben', Eingang: '2026-11-09', Lieferant: 'Bürobedarf Schneider GmbH', 'Rechnungsnr.': 'RE-1',
  Rechnungsdatum: '2026-11-03', 'Fällig am': '2026-12-03', Brutto: 119, 'USt-Satz': 19, 'Währung': 'EUR', 'Skonto %': '', 'Skonto bis': '',
  Format: 'XRechnung (UBL)', Datei: 're-1.xml', 'Archiv-Link': 'https://example.com/file', Exportiert: '', ...extra,
});
const csvOf = out => Buffer.from(out[0].binary.data.data, 'base64').toString('utf8');
const csvRows = out => csvOf(out).trim().split('\r\n').slice(1).map(l => l.split(';'));

test('reminder: Skonto, due soon, overdue and waiting invoices', async () => {
  const [{ json: { text } }] = await run('due_soon.js', [
    row({ Lieferant: 'Skonto GmbH', Brutto: '1.000,00', 'Skonto %': 2, 'Skonto bis': '2026-11-12' }),
    row({ Lieferant: 'Bald & Co', 'Fällig am': '2026-11-12' }),
    row({ Lieferant: 'Spät GmbH', 'Fällig am': '2026-11-08' }),
    row({ Lieferant: 'Wartet GmbH', Status: 'Prüfen', Eingang: '2026-11-07' }),
  ]);
  assert.match(text, /Skonto GmbH: bis 12\.11\.2026 zahlen → 20,00 € sparen/);
  assert.match(text, /📅 Bald &amp; Co · 119,00 € · fällig 12\.11\.2026/);
  assert.match(text, /🔴 überfällig Spät GmbH/);
  assert.match(text, /⏳ Wartet GmbH · Prüfen seit 07\.11\.2026/);
});

test('reminder: no message when nothing is due', async () => {
  assert.deepEqual(await run('due_soon.js', [
    row({ 'Fällig am': '2026-11-13' }),                              // one day after the limit
    row({ 'Skonto %': 2, 'Skonto bis': '2026-11-08' }),              // Skonto is over
    row({ Status: 'Abgelehnt', 'Fällig am': '2026-11-01' }),
    row({ Status: 'Wartet auf Freigabe', Eingang: '2026-11-08' }),   // waiting for one day only
  ]), []);
});

test('reminder: credit notes are never reminded as payments', async () => {
  assert.deepEqual(await run('due_soon.js', [
    row({ Format: 'XRechnung (UBL) · Gutschrift', 'Fällig am': '2026-11-01', 'Skonto %': 2, 'Skonto bis': '2026-11-10' }),
  ]), []);
});

test('export: German numbers, accounts, tax keys and quotes', async () => {
  const out = await run('build_export.js', [
    row({ Brutto: '1.234,50', Lieferant: 'Café "Linde"' }),
    row({ ID: 'ER-2', Brutto: 107, 'USt-Satz': '7' }),
    row({ ID: 'ER-3', Brutto: 50, 'USt-Satz': 0 }),
  ]);
  assert.ok(csvOf(out).startsWith('\uFEFF"Umsatz'), 'BOM for Excel, then the header');
  const [a, b, c] = csvRows(out);
  assert.deepEqual(a, ['1234,50', 'S', 'EUR', '4900', '70000', '9', '0311', '"RE-1"', '"Café ""Linde"""', '2026-12-03', '"https://example.com/file"']);
  assert.deepEqual([b[0], b[5]], ['107,00', '8']);
  assert.deepEqual([c[0], c[5]], ['50,00', '']);
  assert.equal(out[0].binary.data.fileName, 'Buchungsstapel_2026-11-09.csv');
  assert.match(out[0].json.caption, /3 Rechnung\(en\), Summe 1\.391,50 €/);
});

test('export: only approved invoices that were not exported before', async () => {
  const rest = [row({ ID: 'ER-2', Exportiert: '2026-11-01' }), row({ ID: 'ER-3', Status: 'Prüfen' }), row({ ID: 'ER-4', Status: 'Abgelehnt' })];
  assert.deepEqual((await run('build_export.js', [row(), ...rest]))[0].json.ids, ['ER-1']);
  assert.deepEqual(await run('build_export.js', rest), []);
});

test('paid invoices: no reminder any more, but still exported once', async () => {
  const paid = ['Bezahlt', 'bezahlt '].map((Status, i) => row({ ID: `ER-${i + 1}`, Status, 'Fällig am': '2026-11-01', 'Skonto %': 2, 'Skonto bis': '2026-11-10' }));
  assert.deepEqual(await run('due_soon.js', paid), []);
  assert.deepEqual((await run('build_export.js', paid))[0].json.ids, ['ER-1', 'ER-2']);
  assert.deepEqual(await run('build_export.js', paid.map(r => ({ ...r, Exportiert: '2026-11-01' }))), []);
});

test('export: credit notes are booked as H with a positive amount', async () => {
  const out = await run('build_export.js', [
    row({ Brutto: 200 }),
    row({ ID: 'ER-2', Brutto: 50, Format: 'ZUGFeRD / Factur-X · Gutschrift' }),
    row({ ID: 'ER-3', Brutto: '-30,00' }),
  ]);
  assert.deepEqual(csvRows(out).map(r => r.slice(0, 2)), [['200,00', 'S'], ['50,00', 'H'], ['30,00', 'H']]);
  assert.match(out[0].json.caption, /Summe 120,00 €/);
});

test('export: supplier texts cannot run as formulas or add columns', async () => {
  const out = await run('build_export.js', [
    row({ Lieferant: '=HYPERLINK("https://example.com";"Rechnung")', 'Rechnungsnr.': '@SUM(1)', 'Währung': 'EUR;=1+1' }),
    row({ ID: 'ER-2', Lieferant: ' +49 Handel GmbH', 'Rechnungsnr.': -5 }),
    row({ ID: 'ER-3', Lieferant: 'Müller-Lüdenscheidt = Söhne', 'Rechnungsnr.': 'RE-2026-1' }),
  ]);
  const lines = csvOf(out).trim().split('\r\n').slice(1);
  assert.ok(lines[0].includes(`"'=HYPERLINK(""https://example.com"";""Rechnung"")"`));
  assert.ok(lines[0].includes(`;"'@SUM(1)";`));
  assert.ok(lines[0].startsWith('119,00;S;"EUR;=1+1";4900;'), 'a broken currency stays in its own column');
  assert.ok(lines[1].includes(`"'-5";"' +49 Handel GmbH"`));
  assert.ok(lines[2].includes('"RE-2026-1";"Müller-Lüdenscheidt = Söhne"'), 'normal names are not changed');
});

test('mark exported: one row per exported invoice with today\'s date', async () => {
  const out = await run('mark_exported.js', [], { nodes: { 'Export-CSV bauen': [{ json: { ids: ['ER-1', 'ER-2'] } }] } });
  assert.deepEqual(out.map(i => i.json), [{ ID: 'ER-1', Exportiert: '2026-11-09' }, { ID: 'ER-2', Exportiert: '2026-11-09' }]);
});

test('approval link: works once, and only with the right token', async () => {
  const store = { tokens: { 'ER-1': 'secret' } };
  const click = async query => (await run('decision.js', [{ query }], { store }))[0].json;
  assert.equal((await click({ id: 'ER-1', d: 'ok', t: 'wrong' })).result, 'invalid');
  assert.equal((await click({ id: 'ER-1', d: 'delete', t: 'secret' })).result, 'invalid');
  assert.equal((await click({})).result, 'invalid');
  assert.deepEqual(await click({ id: 'ER-1', d: 'ok', t: 'secret' }), { ID: 'ER-1', Status: 'Freigegeben', 'Freigabe am': '2026-11-09 08:00' });
  assert.match((await click({ id: 'ER-1', d: 'no', t: 'secret' })).message, /Schon entschieden: Freigegeben/);
});

test('check: credit note is marked in the register, the same invoice twice is stopped', async () => {
  const invoice = {
    format: 'XRechnung (UBL)', typeCode: '381', invoiceNumber: 'GS-7', issueDate: '2026-11-03', dueDate: '2026-12-03', currency: 'EUR',
    seller: { name: 'Bürobedarf Schneider GmbH', vatId: 'DE999000111' }, buyer: { name: 'Muster Handels GmbH' },
    iban: 'DE89370400440532013000', net: 100, vat: 19, gross: 119, vatBreakdown: [{ rate: 19, base: 100, amount: 19 }], lines: [],
  };
  const item = { settings, invoice, fileName: 'gs-7.xml', fileType: 'xml', readBy: 'Code (exakt)' };
  const [first, second] = (await run('check_invoice.js', [item, item], { withCore: true })).map(i => i.json);
  assert.equal(first.row.Format, 'XRechnung (UBL) · Gutschrift');
  assert.equal(first.row.Status, 'Wartet auf Freigabe');
  assert.equal(second.row.Status, 'Prüfen');
  assert.match(second.row['Prüfung'], /Doppelt/);
});

test('Telegram message: a credit note is called Gutschrift and has no due line', async () => {
  const invoice = {
    format: 'XRechnung (UBL)', typeCode: '380', invoiceNumber: 'RE-8', issueDate: '2026-11-03', dueDate: '2026-12-03', currency: 'EUR',
    seller: { name: 'Bürobedarf Schneider GmbH', vatId: 'DE999000111' }, buyer: { name: 'Muster Handels GmbH' },
    iban: 'DE89370400440532013000', net: 100, vat: 19, gross: 119, vatBreakdown: [{ rate: 19, base: 100, amount: 19 }], lines: [],
    skonto: { percent: 2, until: '2026-11-13' },
  };
  const item = inv => ({ settings, invoice: inv, fileName: 'x.xml', fileType: 'xml', readBy: 'Code (exakt)' });
  const items = [item(invoice), item({ ...invoice, typeCode: '381', invoiceNumber: 'GS-8' })];
  const [bill, credit] = (await run('check_invoice.js', items, { withCore: true })).map(i => i.json.telegram.text);
  assert.match(bill, /Neue Rechnung: Bürobedarf Schneider GmbH/);
  assert.match(bill, /Fällig: 03\.12\.2026 · 💰 2 % Skonto bis 13\.11\.2026/);
  assert.match(credit, /Neue Gutschrift: Bürobedarf Schneider GmbH/);
  assert.doesNotMatch(credit, /Neue Rechnung|Fällig|Skonto/);
});

test('currency: approval, checks, reminder and export show the currency of the invoice, never add two of them up', async () => {
  const invoice = {
    format: 'XRechnung (UBL)', typeCode: '380', invoiceNumber: 'CH-1', issueDate: '2026-11-03', dueDate: '2026-11-12', currency: 'CHF',
    seller: { name: 'Alpen Muster AG', vatId: 'CH123456' }, buyer: { name: 'Muster Handels GmbH' },
    iban: 'DE89370400440532013000', net: 100, vat: 19, gross: 120, vatBreakdown: [], lines: [],
  };
  const item = extra => ({ settings, invoice: { ...invoice, ...extra }, fileName: 'x.xml', fileType: 'xml', readBy: 'Code (exakt)' });
  const items = [item(), item({ invoiceNumber: 'X-2', currency: '<b>' }), item({ invoiceNumber: 'X-3', currency: '' })];
  const [chf, broken, empty] = (await run('check_invoice.js', items, { withCore: true })).map(i => i.json.telegram.text);
  assert.match(chf, /Brutto <b>120,00 CHF<\/b> \(Netto 100,00 CHF \+ USt 19,00 CHF\)/);
  assert.match(chf, /Netto \+ USt \(119,00 CHF\) ≠ Brutto \(120,00 CHF\)/);
  assert.doesNotMatch(chf, /€/);
  assert.match(broken, /120,00 &lt;B&gt;/); // text from the file cannot break the Telegram HTML
  assert.match(empty, /Brutto <b>120,00 €/);

  const rows = [row({ Brutto: 200 }), row({ ID: 'ER-2', Brutto: 1000, 'Währung': 'USD', 'Fällig am': '2026-11-12', 'Skonto %': 2, 'Skonto bis': '2026-11-10' }),
    row({ ID: 'ER-3', Brutto: 50, 'Währung': 'usd', Format: 'XRechnung (UBL) · Gutschrift' })];
  const [{ json: { text } }] = await run('due_soon.js', rows);
  assert.match(text, /20,00 USD sparen/);
  assert.match(text, /· 1\.000,00 USD · fällig/);
  assert.match((await run('build_export.js', rows))[0].json.caption, /3 Rechnung\(en\), Summe 200,00 € \+ 950,00 USD$/);
});

test('credit note files: from the XML to the register to the export as H', async () => {
  const dir = path.join(__dirname, '..', 'test-invoices');
  const { readXmlInvoice } = require('./core.js');
  const items = fs.readdirSync(dir).filter(f => f.includes('CREDIT-NOTE')).sort().map(fileName => (
    { settings, invoice: readXmlInvoice(fs.readFileSync(path.join(dir, fileName), 'utf8')), fileName, fileType: 'xml', readBy: 'Code (exakt)' }));
  const rows = (await run('check_invoice.js', items, { withCore: true })).map(i => i.json.row);
  assert.deepEqual(rows.map(r => r.Status), ['Wartet auf Freigabe', 'Wartet auf Freigabe']);
  const out = await run('build_export.js', rows.map(r => ({ ...r, Status: 'Freigegeben' })));
  assert.deepEqual(csvRows(out).map(r => r.slice(0, 2)), [['106,51', 'H'], ['53,55', 'H']]);
});
