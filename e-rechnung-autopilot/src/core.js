// E-Rechnung Autopilot: reading and checking logic.
// build.py copies these functions into the n8n Code nodes; test_core.js runs them locally.

// ---------------------------------------------------------------- tiny XML parser (no libraries)
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>';
    if (k === 'quot') return '"'; if (k === 'apos') return "'";
    return String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
  });
}

function parseXml(xml) {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs = {};
      (m[4] || '').replace(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_, k, a, b) => { attrs[k.replace(/^.*:/, '')] = decodeEntities(a ?? b); return ''; });
      const node = { name: m[3].replace(/^.*:/, ''), attrs, children: [], text: '' };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined) top.text += decodeEntities(m[6]);
  }
  return root;
}

// path like 'A/B/C' (local names); returns the first match or null
function x(node, path) {
  if (!node) return null;
  let cur = [node];
  for (const part of path.split('/')) {
    const next = [];
    for (const c of cur) for (const ch of c.children) if (ch.name === part) next.push(ch);
    if (!next.length) return null;
    cur = next;
  }
  return cur[0];
}
function xs(node, path) {
  if (!node) return [];
  const parts = path.split('/');
  let cur = [node];
  for (const part of parts) {
    const next = [];
    for (const c of cur) for (const ch of c.children) if (ch.name === part) next.push(ch);
    cur = next;
  }
  return cur;
}
const t = (node, path) => { const n = path ? x(node, path) : node; return n ? n.text.trim() : ''; };
const num = s => { if (s === '' || s == null) return null; const v = Number(String(s).replace(',', '.')); return Number.isFinite(v) ? v : null; };
const r2 = n => (n == null ? null : Math.round(n * 100) / 100);
const ciiDate = s => (/^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s || '');

// ---------------------------------------------------------------- Skonto from payment terms
// XRechnung convention: #SKONTO#TAGE=10#PROZENT=2.00#  · also free text "2 % Skonto ... 10 Tagen"
function parseSkonto(terms, issueDate) {
  if (!terms) return null;
  let days = null, percent = null;
  const code = terms.match(/#SKONTO#TAGE=(\d+)#PROZENT=([\d.,]+)#/i);
  if (code) { days = Number(code[1]); percent = num(code[2]); }
  else {
    const free = terms.match(/([\d.,]+)\s*%\s*Skonto[^0-9]{0,40}?(\d+)\s*Tag/i);
    if (free) { percent = num(free[1]); days = Number(free[2]); }
  }
  if (days == null || percent == null) return null;
  let until = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(issueDate || '')) {
    const d = new Date(issueDate + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days);
    until = d.toISOString().slice(0, 10);
  }
  return { percent, days, until };
}

// ---------------------------------------------------------------- UBL (XRechnung UBL)
function mapUbl(inv) {
  const sup = x(inv, 'AccountingSupplierParty/Party');
  const cus = x(inv, 'AccountingCustomerParty/Party');
  const tot = x(inv, 'LegalMonetaryTotal');
  const terms = xs(inv, 'PaymentTerms/Note').map(n => n.text.trim()).join('\n');
  const issueDate = t(inv, 'IssueDate');
  return {
    format: 'XRechnung (UBL)',
    profile: t(inv, 'CustomizationID'),
    invoiceNumber: t(inv, 'ID'),
    typeCode: t(inv, 'InvoiceTypeCode') || t(inv, 'CreditNoteTypeCode'),
    issueDate,
    dueDate: t(inv, 'DueDate') || t(inv, 'PaymentMeans/PaymentDueDate'), // credit notes use the second one
    currency: t(inv, 'DocumentCurrencyCode') || 'EUR',
    buyerReference: t(inv, 'BuyerReference'),
    seller: {
      name: t(sup, 'PartyLegalEntity/RegistrationName') || t(sup, 'PartyName/Name'),
      vatId: xs(sup, 'PartyTaxScheme').map(p => t(p, 'CompanyID')).find(v => /^[A-Z]{2}/.test(v)) || '',
      taxNumber: xs(sup, 'PartyTaxScheme').map(p => t(p, 'CompanyID')).find(v => !/^[A-Z]{2}/.test(v)) || '',
      street: t(sup, 'PostalAddress/StreetName'), postcode: t(sup, 'PostalAddress/PostalZone'),
      city: t(sup, 'PostalAddress/CityName'), country: t(sup, 'PostalAddress/Country/IdentificationCode'),
    },
    buyer: { name: t(cus, 'PartyLegalEntity/RegistrationName') || t(cus, 'PartyName/Name') },
    iban: t(inv, 'PaymentMeans/PayeeFinancialAccount/ID').replace(/\s/g, ''),
    paymentTerms: terms,
    skonto: parseSkonto(terms, issueDate),
    net: num(t(tot, 'TaxExclusiveAmount')),
    linesTotal: num(t(tot, 'LineExtensionAmount')),
    vat: num(t(x(inv, 'TaxTotal'), 'TaxAmount')),
    gross: num(t(tot, 'TaxInclusiveAmount')),
    payable: num(t(tot, 'PayableAmount')),
    vatBreakdown: xs(inv, 'TaxTotal/TaxSubtotal').map(s => ({
      rate: num(t(s, 'TaxCategory/Percent')), base: num(t(s, 'TaxableAmount')), amount: num(t(s, 'TaxAmount')),
    })),
    lines: [...xs(inv, 'InvoiceLine'), ...xs(inv, 'CreditNoteLine')].map(l => ({
      name: t(l, 'Item/Name'), qty: num(t(l, 'InvoicedQuantity') || t(l, 'CreditedQuantity')), unitPrice: num(t(l, 'Price/PriceAmount')),
      net: num(t(l, 'LineExtensionAmount')), vatRate: num(t(l, 'Item/ClassifiedTaxCategory/Percent')),
    })),
  };
}

// ---------------------------------------------------------------- CII (XRechnung CII and ZUGFeRD / Factur-X)
function mapCii(doc, format) {
  const tr = x(doc, 'SupplyChainTradeTransaction');
  const agr = x(tr, 'ApplicableHeaderTradeAgreement');
  const set = x(tr, 'ApplicableHeaderTradeSettlement');
  const sum = x(set, 'SpecifiedTradeSettlementHeaderMonetarySummation');
  const sel = x(agr, 'SellerTradeParty');
  const regs = xs(sel, 'SpecifiedTaxRegistration/ID');
  const issueDate = ciiDate(t(doc, 'ExchangedDocument/IssueDateTime/DateTimeString'));
  const termsNodes = xs(set, 'SpecifiedTradePaymentTerms');
  const terms = termsNodes.map(n => t(n, 'Description')).filter(Boolean).join('\n');
  return {
    format,
    profile: t(doc, 'ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID'),
    invoiceNumber: t(doc, 'ExchangedDocument/ID'),
    typeCode: t(doc, 'ExchangedDocument/TypeCode'),
    issueDate,
    dueDate: ciiDate(termsNodes.map(n => t(n, 'DueDateDateTime/DateTimeString')).find(Boolean) || ''),
    currency: t(set, 'InvoiceCurrencyCode') || 'EUR',
    buyerReference: t(agr, 'BuyerReference'),
    seller: {
      name: t(sel, 'Name'),
      vatId: (regs.find(r => r.attrs.schemeID === 'VA') || { text: '' }).text.trim(),
      taxNumber: (regs.find(r => r.attrs.schemeID === 'FC') || { text: '' }).text.trim(),
      street: t(sel, 'PostalTradeAddress/LineOne'), postcode: t(sel, 'PostalTradeAddress/PostcodeCode'),
      city: t(sel, 'PostalTradeAddress/CityName'), country: t(sel, 'PostalTradeAddress/CountryID'),
    },
    buyer: { name: t(agr, 'BuyerTradeParty/Name') },
    iban: t(set, 'SpecifiedTradeSettlementPaymentMeans/PayeePartyCreditorFinancialAccount/IBANID').replace(/\s/g, ''),
    paymentTerms: terms,
    skonto: parseSkonto(terms, issueDate),
    net: num(t(sum, 'TaxBasisTotalAmount')),
    linesTotal: num(t(sum, 'LineTotalAmount')),
    vat: num(t(sum, 'TaxTotalAmount')),
    gross: num(t(sum, 'GrandTotalAmount')),
    payable: num(t(sum, 'DuePayableAmount')),
    vatBreakdown: xs(set, 'ApplicableTradeTax').map(s => ({
      rate: num(t(s, 'RateApplicablePercent')), base: num(t(s, 'BasisAmount')), amount: num(t(s, 'CalculatedAmount')),
    })),
    lines: xs(tr, 'IncludedSupplyChainTradeLineItem').map(l => ({
      name: t(l, 'SpecifiedTradeProduct/Name'),
      qty: num(t(l, 'SpecifiedLineTradeDelivery/BilledQuantity')),
      unitPrice: num(t(l, 'SpecifiedLineTradeAgreement/NetPriceProductTradePrice/ChargeAmount')),
      net: num(t(l, 'SpecifiedLineTradeSettlement/SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount')),
      vatRate: num(t(l, 'SpecifiedLineTradeSettlement/ApplicableTradeTax/RateApplicablePercent')),
    })),
  };
}

function readXmlInvoice(xmlText, formatHint) {
  const root = parseXml(xmlText);
  const top = root.children[0];
  if (!top) return null;
  if (top.name === 'Invoice' || top.name === 'CreditNote') return mapUbl(top);
  if (top.name === 'CrossIndustryInvoice') return mapCii(top, formatHint || 'XRechnung (CII)');
  return null;
}

// ---------------------------------------------------------------- ZUGFeRD: find the XML inside a PDF
// inflateSync = zlib.inflateSync (pass null if zlib is not allowed; then only uncompressed streams are checked)
function findEmbeddedXml(pdfBuffer, inflateSync) {
  const bin = pdfBuffer.toString('latin1');
  const hasMarker = /factur-x\.xml|zugferd-invoice\.xml|ZUGFeRD-invoice\.xml|xrechnung\.xml/i.test(bin);
  const re = /<<((?:(?!>>\s*stream)[\s\S])*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = re.exec(bin))) {
    const dict = m[1];
    const start = m.index + m[0].length;
    let end;
    const len = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
    if (len) end = start + Number(len[1]);
    else end = bin.indexOf('endstream', start);
    if (end < 0) continue;
    let data = pdfBuffer.subarray(start, end);
    if (/\/FlateDecode/.test(dict)) {
      if (!inflateSync) continue;
      try { data = inflateSync(data); } catch (e) { continue; }
    } else if (/\/Filter/.test(dict)) continue;
    const s = data.toString('utf8');
    if (s.includes('CrossIndustryInvoice') || s.includes('urn:oasis:names:specification:ubl:schema:xsd:Invoice-2')) {
      return { xml: s.slice(s.indexOf('<')), hasMarker };
    }
  }
  return { xml: null, hasMarker };
}

// ---------------------------------------------------------------- checks
function ibanValid(iban) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban || '')) return false;
  const s = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let r = 0; for (const d of s) r = (r * 10 + Number(d)) % 97;
  return r === 1;
}
const VAT_RE = { DE: /^DE\d{9}$/, AT: /^ATU\d{8}$/, NL: /^NL\d{9}B\d{2}$/, FR: /^FR[0-9A-Z]{2}\d{9}$/, IT: /^IT\d{11}$/, BE: /^BE[01]\d{9}$/ };
function vatIdValid(v) {
  if (!v) return false;
  const re = VAT_RE[v.slice(0, 2)];
  return re ? re.test(v) : /^[A-Z]{2}[0-9A-Z]{2,13}$/.test(v);
}

function checkInvoice(inv, opts) {
  const tol = opts.tolerance ?? 0.02;
  const today = opts.today; // 'YYYY-MM-DD'
  const out = [];
  const add = (level, code, text) => out.push({ level, code, text });
  const eq = (a, b) => a != null && b != null && Math.abs(a - b) <= tol;
  const unit = !inv.currency || inv.currency === 'EUR' ? '€' : inv.currency;
  const de = n => (n == null ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + unit);

  if (inv.format === 'PDF (KI gelesen)') {
    add('warning', 'NO_EINVOICE', 'Keine E-Rechnung (nur PDF). Ab 2027/2028 Pflicht: XRechnung oder ZUGFeRD beim Lieferanten anfordern.');
    add('warning', 'AI_READ', 'Daten wurden von KI gelesen: bitte Beträge kurz prüfen.');
  }
  if (inv.typeCode === '381') add('warning', 'CREDIT_NOTE', 'Gutschrift (Typ 381), keine Rechnung.');
  const missing = [];
  if (!inv.invoiceNumber) missing.push('Rechnungsnummer');
  if (!inv.issueDate) missing.push('Rechnungsdatum');
  if (!inv.seller?.name) missing.push('Lieferant');
  if (!inv.seller?.vatId && !inv.seller?.taxNumber) missing.push('USt-IdNr. oder Steuernummer');
  if (inv.gross == null) missing.push('Bruttobetrag');
  if (missing.length) add('error', 'MISSING', 'Pflichtangaben fehlen: ' + missing.join(', ') + '.');

  if (inv.lines?.length) {
    const sumLines = r2(inv.lines.reduce((s, l) => s + (l.net || 0), 0));
    const header = inv.linesTotal ?? inv.net;
    if (!eq(sumLines, header)) add('error', 'LINES_SUM', `Summe der Positionen (${de(sumLines)}) ≠ Nettosumme der Rechnung (${de(header)}).`);
    inv.lines.forEach((l, i) => {
      if (l.qty != null && l.unitPrice != null && l.net != null && !eq(r2(l.qty * l.unitPrice), l.net))
        add('error', 'LINE_CALC', `Position ${i + 1}: Menge × Preis (${de(r2(l.qty * l.unitPrice))}) ≠ ${de(l.net)}.`);
    });
  }
  if (inv.net != null && inv.vat != null && inv.gross != null && !eq(r2(inv.net + inv.vat), inv.gross))
    add('error', 'TOTAL', `Netto + USt (${de(r2(inv.net + inv.vat))}) ≠ Brutto (${de(inv.gross)}).`);
  (inv.vatBreakdown || []).forEach(b => {
    if (b.rate != null && b.base != null && b.amount != null && !eq(r2(b.base * b.rate / 100), b.amount))
      add('error', 'VAT_CALC', `USt ${b.rate} %: ${de(b.base)} × ${b.rate} % = ${de(r2(b.base * b.rate / 100))}, auf der Rechnung ${de(b.amount)}.`);
    if (b.rate != null && ![0, 7, 19].includes(b.rate)) add('warning', 'VAT_RATE', `Ungewöhnlicher Steuersatz ${b.rate} % (DE: 19 % / 7 % / 0 %).`);
  });
  if (inv.seller?.vatId && !vatIdValid(inv.seller.vatId)) add('error', 'VAT_ID', `USt-IdNr. „${inv.seller.vatId}“ hat ein ungültiges Format.`);
  const credit = inv.typeCode === '381'; // the supplier pays us, so no IBAN and no due date are needed
  if (!inv.iban) credit || add('warning', 'NO_IBAN', 'Keine IBAN angegeben.');
  else if (!ibanValid(inv.iban)) add('error', 'IBAN', `IBAN ${inv.iban} ist ungültig (Prüfziffer falsch).`);
  if (opts.buyerName && inv.buyer?.name && !inv.buyer.name.toLowerCase().includes(opts.buyerName.toLowerCase().split(' ')[0]))
    add('warning', 'BUYER', `Rechnungsempfänger „${inv.buyer.name}“ ist nicht ${opts.buyerName}.`);
  if (today) {
    if (inv.issueDate && inv.issueDate > today) add('warning', 'FUTURE', 'Rechnungsdatum liegt in der Zukunft.');
    if (!inv.dueDate) credit || add('warning', 'NO_DUE', 'Kein Fälligkeitsdatum angegeben.');
    else if (inv.dueDate < today && !credit) add('warning', 'OVERDUE', `Bereits fällig seit ${inv.dueDate}.`);
  }
  return out;
}

if (typeof module === 'object' && module.exports) module.exports = { parseXml, readXmlInvoice, findEmbeddedXml, checkInvoice, parseSkonto, ibanValid, vatIdValid }; // EXPORT-LINE
