// Runs the n8n Code node scripts locally with a small mock of the n8n Code node environment.
// node test_nodes.js <test-invoices folder>
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const SRC = __dirname;
const core = fs.readFileSync(path.join(SRC, 'core.js'), 'utf8').split('\n').filter(l => !l.includes('EXPORT-LINE')).join('\n');
const nodeCode = (f, withCore) => (withCore ? core + '\n' : '') + fs.readFileSync(path.join(SRC, 'nodes', f), 'utf8');

const staticData = {};
const outputs = {};          // node name -> items
const executed = new Set();
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

async function run(name, file, input, withCore = false) {
  const $ = n => ({
    get isExecuted() { return executed.has(n); },
    first: () => outputs[n][0],
    all: () => outputs[n],
    itemMatching: i => outputs[n][i],
  });
  const $input = { all: () => input, first: () => input[0] };
  const helpers = {
    getBinaryDataBuffer: async (i, key) => Buffer.from(input[i].binary[key].data, 'base64'),
    prepareBinaryData: async (buf, fileName, mimeType) => ({ data: buf.toString('base64'), fileName, mimeType }),
  };
  const fn = new AsyncFunction('$input', '$', '$getWorkflowStaticData', 'require', 'Buffer', nodeCode(file, withCore));
  const res = await fn.call({ helpers }, $input, $, () => staticData, require, Buffer);
  outputs[name] = res;
  executed.add(name);
  return res;
}

const file = f => ({ data: fs.readFileSync(path.join(dir, f)).toString('base64'), fileName: f, mimeType: f.endsWith('.pdf') ? 'application/pdf' : 'text/xml' });

(async () => {
  // Intake from the upload form with all 5 test invoices.
  executed.add('Upload-Formular');
  const files = fs.readdirSync(dir).sort();
  const form = [{ json: { submittedAt: 'now' }, binary: Object.fromEntries(files.map((f, i) => [`Rechnung_${i}`, file(f)])) }];
  let settings;
  try { await run('Settings', 'settings.js', form); } catch (e) { console.log('settings guard works:', e.message); }
  // Fill placeholders for the test.
  const sCode = fs.readFileSync(path.join(SRC, 'nodes', 'settings.js'), 'utf8').replace(/'PASTE_[A-Z_]+'/g, "'test'");
  const sres = await (new AsyncFunction('$input', '$', sCode)).call({}, { all: () => form }, n => ({ get isExecuted() { return executed.has(n); } }));
  outputs['Settings'] = sres;
  console.log('source:', sres[0].json.source);

  const split = await run('Dateien aufteilen', 'split_files.js', sres);
  console.log('files:', split.map(i => i.json.fileName + ' ' + i.json.fileType).join(' | '));
  const read = await run('Rechnung lesen', 'read_invoice.js', split, true);
  read.forEach(i => console.log('read:', i.json.fileName, '→', i.json.readBy, i.json.needsAI, i.json.invoice?.format || '', i.json.note));

  // AI branch: fake Gemini answer for the plain PDF.
  const aiItems = read.filter(i => i.json.needsAI === 'yes');
  const fake = [{ json: { candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify({
    invoiceNumber: '2026-311', issueDate: '2026-11-07', dueDate: '2026-11-21', currency: 'EUR', buyerName: 'Muster Handels GmbH',
    sellerName: 'Café & Catering Lindner', sellerVatId: 'DE 999000444', sellerStreet: 'Berger Straße 77', sellerPostcode: '60316', sellerCity: 'Frankfurt am Main',
    iban: 'DE60 1234 5678 0003 1100 77', paymentTerms: 'Bitte überweisen Sie den Betrag innerhalb von 14 Tagen.', net: 258, vat: 49.02, gross: 307.02,
    vatBreakdown: [{ rate: 19, base: 258, amount: 49.02 }], lines: [{ name: 'Catering', qty: 12, unitPrice: 18.5, net: 222, vatRate: 19 }, { name: 'Getränke', qty: 1, unitPrice: 36, net: 36, vatRate: 19 }],
  }) + '\n```' }] } }] } }];
  outputs['Rechnung lesen'] = aiItems; // itemMatching(i) maps to the AI item
  const ai = await run('KI-Antwort lesen', 'parse_ai.js', fake, true);
  outputs['Rechnung lesen'] = read;
  console.log('ai invoice:', ai[0].json.invoice.seller.vatId, ai[0].json.invoice.iban, ai[0].json.invoice.gross);

  const toCheck = [...read.filter(i => i.json.needsAI === 'no'), ...ai];
  const checked = await run('Rechnung prüfen', 'check_invoice.js', toCheck, true);
  checked.forEach(i => console.log('\n' + i.json.row['Status'], '|', i.json.archiveName, '\n' + i.json.telegram.text));

  // Drive upload result → register row
  const drive = checked.map((_, k) => ({ json: { id: 'drivefile' + k } }));
  const rows = await run('Zeile vorbereiten', 'register_row.js', drive);
  console.log('\nrow keys:', Object.keys(rows[0].json).join(', '));
  console.log('archive link:', rows[0].json['Archiv-Link']);

  // Approval link
  executed.clear(); executed.add('Freigabe-Link');
  const id = checked[0].json.row['ID'];
  const tok = new URL(checked[0].json.telegram.okUrl).searchParams.get('t');
  console.log('\ndecision ok:', JSON.stringify(await run('Freigabe prüfen', 'decision.js', [{ json: { query: { id, d: 'ok', t: tok } } }])));
  console.log('decision again:', JSON.stringify(await run('Freigabe prüfen', 'decision.js', [{ json: { query: { id, d: 'ok', t: tok } } }])));
  console.log('decision bad token:', JSON.stringify(await run('Freigabe prüfen', 'decision.js', [{ json: { query: { id: checked[1].json.row['ID'], d: 'ok', t: 'x' } } }])));

  // Sheet rows as Google Sheets returns them (German formatted numbers, approved)
  const sheet = rows.map(r => ({ json: { ...r.json, Status: 'Freigegeben', Brutto: String(r.json['Brutto']).replace('.', ','), 'Skonto %': r.json['Skonto %'] } }));
  sheet.push({ json: { ...rows[0].json, ID: 'OLD', Status: 'Wartet auf Freigabe', Eingang: '2026-11-01', Lieferant: 'Alt GmbH' } });
  const due = await run('Fällige finden', 'due_soon.js', sheet);
  console.log('\nreminder:\n' + (due[0]?.json.text || '(none)'));
  const exp = await run('Export-CSV bauen', 'build_export.js', sheet);
  console.log('\nexport:', exp[0].json.caption);
  console.log(Buffer.from(exp[0].binary.data.data, 'base64').toString('utf8'));
  console.log('mark:', JSON.stringify(await run('Als exportiert markieren', 'mark_exported.js', exp)));
})().catch(e => { console.error('FAILED', e); process.exit(1); });
