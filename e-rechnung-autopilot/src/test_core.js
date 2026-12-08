// Local test: node test_core.js <test-invoices folder>
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const core = require('./core.js');

const dir = process.argv[2];
const today = '2026-11-09';
for (const f of fs.readdirSync(dir).sort()) {
  const buf = fs.readFileSync(path.join(dir, f));
  let inv = null, note = '';
  if (f.endsWith('.xml')) inv = core.readXmlInvoice(buf.toString('utf8'));
  else {
    const found = core.findEmbeddedXml(buf, zlib.inflateSync);
    if (found.xml) inv = core.readXmlInvoice(found.xml, 'ZUGFeRD / Factur-X');
    else note = `PDF only (marker: ${found.hasMarker}) → AI path`;
  }
  console.log('\n=== ' + f);
  if (!inv) { console.log(note); continue; }
  const { lines, vatBreakdown, ...head } = inv;
  console.log(JSON.stringify(head));
  console.log('lines:', lines.length, 'vat:', JSON.stringify(vatBreakdown));
  console.log('checks:', JSON.stringify(core.checkInvoice(inv, { today, buyerName: 'Muster Handels GmbH' }), null, 1));
}
// without zlib, ZUGFeRD falls back to AI
const z = fs.readdirSync(dir).find(f => f.includes('ZUGFeRD'));
console.log('\nno-zlib fallback:', JSON.stringify(core.findEmbeddedXml(fs.readFileSync(path.join(dir, z)), null).xml === null));
