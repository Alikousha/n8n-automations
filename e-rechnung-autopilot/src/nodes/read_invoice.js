// Reads the invoice with code: XRechnung (UBL/CII) and ZUGFeRD. Plain PDFs go to the AI.
let zlib = null;
try { zlib = require('zlib'); } catch (e) { /* zlib not allowed: ZUGFeRD falls back to AI (see SETUP) */ }

const helpers = this.helpers;
async function getBuf(i, item) {
  try { return await helpers.getBinaryDataBuffer(i, 'file'); } catch (e) { return Buffer.from(item.binary.file.data, 'base64'); }
}

const AI_PROMPT = `Du liest eine deutsche Eingangsrechnung (PDF). Antworte NUR mit JSON in genau diesem Format:
{"invoiceNumber":"","issueDate":"YYYY-MM-DD","dueDate":"YYYY-MM-DD","currency":"EUR","buyerName":"",
"sellerName":"","sellerVatId":"","sellerTaxNumber":"","sellerStreet":"","sellerPostcode":"","sellerCity":"",
"iban":"","paymentTerms":"","net":0,"vat":0,"gross":0,
"vatBreakdown":[{"rate":19,"base":0,"amount":0}],
"lines":[{"name":"","qty":0,"unitPrice":0,"net":0,"vatRate":19}]}
Regeln: Zahlen als Dezimalzahl mit Punkt (1234.56). Daten im Format YYYY-MM-DD. IBAN ohne Leerzeichen.
Wenn eine Angabe fehlt: leerer Text "" oder null. Nichts erfinden, nichts schätzen.`;

const out = [];
const items = $input.all();
for (let i = 0; i < items.length; i++) {
  const item = items[i];
  const buf = await getBuf(i, item);
  let inv = null, note = '';
  if (item.json.fileType === 'xml') {
    inv = readXmlInvoice(buf.toString('utf8'));
    if (!inv) note = 'XML-Datei ist keine bekannte E-Rechnung (weder UBL noch CII).';
  } else {
    const found = findEmbeddedXml(buf, zlib ? zlib.inflateSync : null);
    if (found.xml) inv = readXmlInvoice(found.xml, 'ZUGFeRD / Factur-X');
    else if (found.hasMarker && !zlib) note = 'ZUGFeRD erkannt, aber der Code-Node darf zlib nicht nutzen: von KI gelesen (siehe SETUP, Schritt 1).';
  }
  const json = { ...item.json, invoice: inv, readBy: inv ? 'Code (exakt)' : 'KI', note, needsAI: 'no' };
  if (!inv && item.json.fileType === 'pdf') {
    json.needsAI = 'yes';
    json.geminiBody = {
      contents: [{ parts: [{ inline_data: { mime_type: 'application/pdf', data: buf.toString('base64') } }, { text: AI_PROMPT }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    };
  }
  out.push({ json, binary: item.binary, pairedItem: { item: i } });
}
return out;
