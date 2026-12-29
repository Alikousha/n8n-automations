// Unit tests for the XRechnung / ZUGFeRD parser and checks in core.js.
// Run: node --test e-rechnung-autopilot/src/core.test.js   (Node 18+, no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const core = require('./core.js');

const DIR = path.join(__dirname, '..', 'test-invoices');
const read = f => fs.readFileSync(path.join(DIR, f));
const OPTS = { today: '2026-11-09', buyerName: 'Muster Handels GmbH' };
const codes = inv => core.checkInvoice(inv, OPTS).map(c => c.code);

test('XRechnung UBL: reads header, seller, totals and Skonto', () => {
  const inv = core.readXmlInvoice(read('01_XRechnung-UBL_Buerobedarf-Schneider_RE-2026-1147.xml').toString('utf8'));
  assert.equal(inv.format, 'XRechnung (UBL)');
  assert.equal(inv.invoiceNumber, 'RE-2026-1147');
  assert.equal(inv.issueDate, '2026-11-03');
  assert.equal(inv.dueDate, '2026-12-03');
  assert.equal(inv.currency, 'EUR');
  assert.equal(inv.seller.name, 'Bürobedarf Schneider GmbH');
  assert.equal(inv.seller.vatId, 'DE999000111');
  assert.equal(inv.lines.length, 3);
  assert.equal(inv.net, 277);
  assert.equal(inv.vat, 52.63);
  assert.equal(inv.gross, 329.63);
  assert.deepEqual(inv.vatBreakdown, [{ rate: 19, base: 277, amount: 52.63 }]);
  assert.deepEqual(inv.skonto, { percent: 2, days: 10, until: '2026-11-13' });
  assert.deepEqual(codes(inv), []);
});

test('XRechnung CII: wrong line sum is reported as LINES_SUM error', () => {
  const inv = core.readXmlInvoice(read('02_XRechnung-CII_Rheinland-IT_2026-0892_SUM-ERROR.xml').toString('utf8'));
  assert.equal(inv.format, 'XRechnung (CII)');
  assert.equal(inv.invoiceNumber, '2026-0892');
  assert.equal(inv.dueDate, '2026-11-19');
  assert.equal(inv.gross, 944.86);
  assert.equal(inv.skonto, null);
  const checks = core.checkInvoice(inv, OPTS);
  assert.deepEqual(checks.map(c => c.code), ['LINES_SUM']);
  assert.equal(checks[0].level, 'error');
  assert.match(checks[0].text, /749,00 €.*794,00 €/);
});

test('ZUGFeRD PDF: finds and reads the embedded XML', () => {
  const found = core.findEmbeddedXml(read('03_ZUGFeRD_Druckerei-Weber_DW-55213.pdf'), zlib.inflateSync);
  assert.ok(found.xml, 'embedded XML found');
  const inv = core.readXmlInvoice(found.xml, 'ZUGFeRD / Factur-X');
  assert.equal(inv.format, 'ZUGFeRD / Factur-X');
  assert.equal(inv.invoiceNumber, 'DW-55213');
  assert.equal(inv.seller.city, 'Düsseldorf');
  assert.equal(inv.skonto.percent, 3);
  assert.equal(inv.skonto.days, 8);
  assert.deepEqual(codes(inv), []);
});

test('ZUGFeRD PDF without zlib falls back to the AI path', () => {
  const found = core.findEmbeddedXml(read('03_ZUGFeRD_Druckerei-Weber_DW-55213.pdf'), null);
  assert.equal(found.xml, null);
});

test('plain PDF has no embedded XML (goes to AI path)', () => {
  const found = core.findEmbeddedXml(read('04_PDF-only_Cafe-Lindner_2026-311.pdf'), zlib.inflateSync);
  assert.equal(found.xml, null);
  assert.equal(found.hasMarker, false);
});

test('duplicate file parses to the same invoice number as the original', () => {
  const a = core.readXmlInvoice(read('01_XRechnung-UBL_Buerobedarf-Schneider_RE-2026-1147.xml').toString('utf8'));
  const b = core.readXmlInvoice(read('05_DUPLICATE_Buerobedarf-Schneider_RE-2026-1147.xml').toString('utf8'));
  assert.equal(a.invoiceNumber, b.invoiceNumber);
  assert.equal(a.seller.vatId, b.seller.vatId);
});

test('parseSkonto: XRechnung code, free text and none', () => {
  assert.deepEqual(core.parseSkonto('#SKONTO#TAGE=14#PROZENT=2.50#', '2026-12-30'), { percent: 2.5, days: 14, until: '2027-01-13' });
  assert.deepEqual(core.parseSkonto('3 % Skonto bei Zahlung innerhalb 7 Tagen', '2026-11-01'), { percent: 3, days: 7, until: '2026-11-08' });
  assert.equal(core.parseSkonto('Zahlbar innerhalb 14 Tagen ohne Abzug.', '2026-11-01'), null);
  assert.equal(core.parseSkonto('', '2026-11-01'), null);
});

test('ibanValid: checksum', () => {
  assert.equal(core.ibanValid('DE89370400440532013000'), true);
  assert.equal(core.ibanValid('DE89370400440532013001'), false);
  assert.equal(core.ibanValid('not an iban'), false);
});

test('vatIdValid: country formats', () => {
  assert.equal(core.vatIdValid('DE123456789'), true);
  assert.equal(core.vatIdValid('DE12345678'), false);
  assert.equal(core.vatIdValid('ATU12345678'), true);
  assert.equal(core.vatIdValid(''), false);
});

test('checkInvoice: wrong totals, VAT, IBAN, missing fields and overdue', () => {
  const inv = {
    format: 'XRechnung (UBL)', typeCode: '380', invoiceNumber: '', issueDate: '2026-10-01', dueDate: '2026-10-31',
    seller: { name: 'Beispiel GmbH', vatId: 'DE123' }, buyer: { name: 'Andere Firma AG' },
    iban: 'DE89370400440532013001', net: 100, vat: 20, gross: 119,
    lines: [{ qty: 2, unitPrice: 40, net: 100 }],
    vatBreakdown: [{ rate: 19, base: 100, amount: 20 }],
  };
  const c = codes(inv);
  for (const code of ['MISSING', 'LINE_CALC', 'TOTAL', 'VAT_CALC', 'VAT_ID', 'IBAN', 'BUYER', 'OVERDUE'])
    assert.ok(c.includes(code), `expected ${code} in ${c}`);
});

test('checkInvoice: AI-read PDF and credit note get warnings', () => {
  const c = codes({ format: 'PDF (KI gelesen)', typeCode: '381', invoiceNumber: '1', issueDate: '2026-11-01', dueDate: '2026-12-01',
    seller: { name: 'X', taxNumber: '123/456/78901' }, gross: 10, iban: 'DE89370400440532013000' });
  assert.deepEqual(c.sort(), ['AI_READ', 'CREDIT_NOTE', 'NO_EINVOICE']);
});

test('XRechnung UBL credit note: type, lines and due date are read', () => {
  // Built from the UBL test invoice: a credit note uses other element names for the same data.
  const xml = read('01_XRechnung-UBL_Buerobedarf-Schneider_RE-2026-1147.xml').toString('utf8')
    .replace(/ubl:Invoice\b/g, 'ubl:CreditNote').replace('schema:xsd:Invoice-2', 'schema:xsd:CreditNote-2')
    .replace(/<cbc:InvoiceTypeCode>380<\/cbc:InvoiceTypeCode>/, '<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>')
    .replace(/InvoiceLine>/g, 'CreditNoteLine>').replace(/InvoicedQuantity/g, 'CreditedQuantity')
    .replace(/<cbc:DueDate>.*?<\/cbc:DueDate>/, '')
    .replace('</cbc:PaymentMeansCode>', '</cbc:PaymentMeansCode><cbc:PaymentDueDate>2026-12-03</cbc:PaymentDueDate>');
  const inv = core.readXmlInvoice(xml);
  assert.equal(inv.typeCode, '381');
  assert.equal(inv.dueDate, '2026-12-03');
  assert.equal(inv.lines.length, 3);
  assert.ok(inv.lines.every(l => l.qty > 0));
  assert.deepEqual(codes(inv), ['CREDIT_NOTE']);
});

test('credit note files (UBL and CII): read completely, no warning about a missing IBAN or due date', () => {
  const ubl = core.readXmlInvoice(read('06_CREDIT-NOTE-UBL_Buerobedarf-Schneider_GS-2026-0031.xml').toString('utf8'));
  const cii = core.readXmlInvoice(read('07_CREDIT-NOTE-CII_Druckerei-Weber_DW-G-1042.xml').toString('utf8'));
  assert.deepEqual([ubl.format, ubl.invoiceNumber, ubl.net, ubl.vat, ubl.gross], ['XRechnung (UBL)', 'GS-2026-0031', 89.5, 17.01, 106.51]);
  assert.deepEqual([cii.format, cii.invoiceNumber, cii.net, cii.vat, cii.gross], ['XRechnung (CII)', 'DW-G-1042', 45, 8.55, 53.55]);
  for (const inv of [ubl, cii]) {
    assert.equal(inv.typeCode, '381');
    assert.equal(inv.lines.length, 1);
    assert.deepEqual(codes(inv), ['CREDIT_NOTE']);
    assert.deepEqual(codes({ ...inv, typeCode: '380' }), ['NO_IBAN', 'NO_DUE'], 'a normal invoice still gets both warnings');
  }
});
