// Creates fake German supplier invoices for testing the E-Rechnung Autopilot.
// All companies, VAT IDs and IBANs are fictional.
// Run: NODE_PATH=<folder with pdf-lib> node make_test_invoices.js <output folder>
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb, AFRelationship } = require('pdf-lib');

const OUT = process.argv[2];

const BUYER = { name: 'Muster Handels GmbH', street: 'Poppelsdorfer Allee 12', postcode: '53115', city: 'Bonn', vatId: 'DE999000100', ref: '04011000-12345-67' };

function iban(blz, account) {
  const bban = blz + account.padStart(10, '0');
  const num = (bban + '1314' + '00').split('').reduce((r, d) => (r * 10 + Number(d)) % 97, 0);
  return 'DE' + String(98 - num).padStart(2, '0') + bban;
}
const r2 = n => Math.round(n * 100) / 100;
const f2 = n => r2(n).toFixed(2);

function totals(inv) {
  const lines = inv.lines.map(l => ({ ...l, net: r2(l.qty * l.price) }));
  const net = r2(lines.reduce((s, l) => s + l.net, 0));
  const vat = r2(net * inv.rate / 100);
  return { lines, net, vat, gross: r2(net + vat) };
}

const INVOICES = {
  schneider: {
    number: 'RE-2026-1147', issue: '2026-11-03', due: '2026-12-03', rate: 19,
    seller: { name: 'Bürobedarf Schneider GmbH', street: 'Venloer Straße 210', postcode: '50823', city: 'Köln', vatId: 'DE999000111' },
    iban: iban('12345678', '4711001'),
    terms: 'Zahlbar innerhalb 30 Tagen. 2 % Skonto bei Zahlung innerhalb 10 Tagen.',
    skontoCode: '#SKONTO#TAGE=10#PROZENT=2.00#',
    lines: [
      { name: 'Druckerpapier A4, 500 Blatt', qty: 10, unit: 'H87', price: 4.9 },
      { name: 'Toner HP 59A schwarz', qty: 2, unit: 'H87', price: 89.5 },
      { name: 'Ordner A4, 8 cm, blau', qty: 20, unit: 'H87', price: 2.45 },
    ],
  },
  rheinland: {
    number: '2026-0892', issue: '2026-11-05', due: '2026-11-19', rate: 19,
    seller: { name: 'Rheinland IT-Service GmbH', street: 'Godesberger Allee 99', postcode: '53175', city: 'Bonn', vatId: 'DE999000222' },
    iban: iban('12345678', '8800221'),
    terms: 'Zahlbar innerhalb 14 Tagen ohne Abzug.',
    lines: [
      { name: 'IT-Support vor Ort (Stunden)', qty: 6, unit: 'HUR', price: 85 },
      { name: 'Netzwerk-Switch 24 Port', qty: 1, unit: 'H87', price: 239 },
    ],
    // Deliberate mistake: the header net total does not match the line items (749.00).
    wrongNet: 794.0,
  },
  weber: {
    number: 'DW-55213', issue: '2026-11-06', due: '2026-12-06', rate: 19,
    seller: { name: 'Druckerei Weber & Söhne KG', street: 'Kölner Landstraße 48', postcode: '40591', city: 'Düsseldorf', vatId: 'DE999000333' },
    iban: iban('12345678', '5521300'),
    terms: 'Zahlbar innerhalb 30 Tagen. 3 % Skonto bei Zahlung innerhalb 8 Tagen.',
    skontoCode: '#SKONTO#TAGE=8#PROZENT=3.00#',
    lines: [
      { name: 'Flyer A5, 4/4-farbig, 135 g', qty: 2000, unit: 'H87', price: 0.085 },
      { name: 'Visitenkarten, 350 g, matt', qty: 500, unit: 'H87', price: 0.09 },
    ],
  },
  lindner: {
    number: '2026-311', issue: '2026-11-07', due: '2026-11-21', rate: 19,
    seller: { name: 'Café & Catering Lindner', street: 'Berger Straße 77', postcode: '60316', city: 'Frankfurt am Main', vatId: 'DE999000444' },
    iban: iban('12345678', '3110077'),
    terms: 'Bitte überweisen Sie den Betrag innerhalb von 14 Tagen.',
    lines: [
      { name: 'Catering Business-Lunch (Personen)', qty: 12, unit: 'H87', price: 18.5 },
      { name: 'Getränkepauschale', qty: 1, unit: 'H87', price: 36 },
    ],
  },
};

// Credit notes (type 381) for a part of the invoices above: positive amounts, no IBAN and no due date.
INVOICES.schneiderCredit = {
  ...INVOICES.schneider, number: 'GS-2026-0031', issue: '2026-11-06', due: '', credits: INVOICES.schneider,
  terms: 'Rückgabe 1 Toner. Der Betrag wird mit der nächsten Rechnung verrechnet.', skontoCode: '',
  lines: [{ name: 'Toner HP 59A schwarz (Rückgabe)', qty: 1, unit: 'H87', price: 89.5 }],
};
INVOICES.weberCredit = {
  ...INVOICES.weber, number: 'DW-G-1042', issue: '2026-11-08', due: '', credits: INVOICES.weber,
  terms: 'Fehldruck Visitenkarten. Der Betrag wird mit der nächsten Rechnung verrechnet.', skontoCode: '',
  lines: [{ name: 'Visitenkarten, 350 g, matt (Fehldruck)', qty: 500, unit: 'H87', price: 0.09 }],
};

// ------------------------------------------------------------------ XRechnung UBL
function ubl(inv) {
  const t = totals(inv);
  const doc = inv.credits ? 'CreditNote' : 'Invoice', qty = inv.credits ? 'CreditedQuantity' : 'InvoicedQuantity';
  const lines = t.lines.map((l, i) => `
  <cac:${doc}Line>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:${qty} unitCode="${l.unit}">${l.qty}</cbc:${qty}>
    <cbc:LineExtensionAmount currencyID="EUR">${f2(l.net)}</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>${l.name}</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${inv.rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">${l.price}</cbc:PriceAmount></cac:Price>
  </cac:${doc}Line>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ubl:${doc} xmlns:ubl="urn:oasis:names:specification:ubl:schema:xsd:${doc}-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>${inv.number}</cbc:ID>
  <cbc:IssueDate>${inv.issue}</cbc:IssueDate>${inv.due ? `
  <cbc:DueDate>${inv.due}</cbc:DueDate>` : ''}
  <cbc:${doc}TypeCode>${inv.credits ? 381 : 380}</cbc:${doc}TypeCode>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cbc:BuyerReference>${BUYER.ref}</cbc:BuyerReference>${inv.credits ? `
  <cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${inv.credits.number}</cbc:ID><cbc:IssueDate>${inv.credits.issue}</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>` : ''}
  <cac:AccountingSupplierParty><cac:Party>
    <cac:PostalAddress><cbc:StreetName>${inv.seller.street}</cbc:StreetName><cbc:CityName>${inv.seller.city}</cbc:CityName><cbc:PostalZone>${inv.seller.postcode}</cbc:PostalZone><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
    <cac:PartyTaxScheme><cbc:CompanyID>${inv.seller.vatId}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>${inv.seller.name.replace('&', '&amp;')}</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party>
    <cac:PostalAddress><cbc:StreetName>${BUYER.street}</cbc:StreetName><cbc:CityName>${BUYER.city}</cbc:CityName><cbc:PostalZone>${BUYER.postcode}</cbc:PostalZone><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
    <cac:PartyLegalEntity><cbc:RegistrationName>${BUYER.name}</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingCustomerParty>
  <cac:PaymentMeans>${inv.credits ? '<cbc:PaymentMeansCode>97</cbc:PaymentMeansCode>' : `<cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cac:PayeeFinancialAccount><cbc:ID>${inv.iban}</cbc:ID></cac:PayeeFinancialAccount>`}</cac:PaymentMeans>
  <cac:PaymentTerms><cbc:Note>${inv.skontoCode ? inv.skontoCode + '\n' : ''}${inv.terms}</cbc:Note></cac:PaymentTerms>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">${f2(t.vat)}</cbc:TaxAmount>
    <cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">${f2(t.net)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">${f2(t.vat)}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${inv.rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">${f2(t.net)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">${f2(t.net)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">${f2(t.gross)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">${f2(t.gross)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>${lines}
</ubl:${doc}>
`;
}

// ------------------------------------------------------------------ CII (XRechnung CII / ZUGFeRD)
const d102 = iso => iso.replace(/-/g, '');
function cii(inv, profile) {
  const t = totals(inv);
  const net = inv.wrongNet ?? t.net;
  const vat = r2(net * inv.rate / 100);
  const gross = r2(net + vat);
  const lines = t.lines.map((l, i) => `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>${l.name}</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${l.price}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${l.unit}">${l.qty}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>${inv.rate}</ram:RateApplicablePercent></ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${f2(l.net)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
  xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
  xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${profile}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${inv.number}</ram:ID>
    <ram:TypeCode>${inv.credits ? 381 : 380}</ram:TypeCode>
    <ram:IssueDateTime><udt:DateTimeString format="102">${d102(inv.issue)}</udt:DateTimeString></ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${lines}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>${BUYER.ref}</ram:BuyerReference>
      <ram:SellerTradeParty>
        <ram:Name>${inv.seller.name.replace('&', '&amp;')}</ram:Name>
        <ram:PostalTradeAddress><ram:PostcodeCode>${inv.seller.postcode}</ram:PostcodeCode><ram:LineOne>${inv.seller.street}</ram:LineOne><ram:CityName>${inv.seller.city}</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>
        <ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${inv.seller.vatId}</ram:ID></ram:SpecifiedTaxRegistration>
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${BUYER.name}</ram:Name>
        <ram:PostalTradeAddress><ram:PostcodeCode>${BUYER.postcode}</ram:PostcodeCode><ram:LineOne>${BUYER.street}</ram:LineOne><ram:CityName>${BUYER.city}</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery/>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans>${inv.credits ? '<ram:TypeCode>97</ram:TypeCode>' : `<ram:TypeCode>58</ram:TypeCode><ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${inv.iban}</ram:IBANID></ram:PayeePartyCreditorFinancialAccount>`}</ram:SpecifiedTradeSettlementPaymentMeans>
      <ram:ApplicableTradeTax><ram:CalculatedAmount>${f2(vat)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>${f2(net)}</ram:BasisAmount><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>${inv.rate}</ram:RateApplicablePercent></ram:ApplicableTradeTax>
      <ram:SpecifiedTradePaymentTerms>
        <ram:Description>${inv.skontoCode ? inv.skontoCode + '\n' : ''}${inv.terms}</ram:Description>${inv.due ? `
        <ram:DueDateDateTime><udt:DateTimeString format="102">${d102(inv.due)}</udt:DateTimeString></ram:DueDateDateTime>` : ''}
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${f2(net)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${f2(net)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${f2(vat)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${f2(gross)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${f2(gross)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>${inv.credits ? `
      <ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${inv.credits.number}</ram:IssuerAssignedID></ram:InvoiceReferencedDocument>` : ''}
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;
}

// ------------------------------------------------------------------ visual PDF invoice
const de = n => r2(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const deDate = iso => iso.split('-').reverse().join('.');

async function pdf(inv, xml) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const t = totals(inv);
  const ink = rgb(0.1, 0.1, 0.1), grey = rgb(0.45, 0.45, 0.45);
  const text = (s, x, y, o = {}) => page.drawText(String(s), { x, y, size: o.size || 10, font: o.bold ? bold : font, color: o.color || ink });
  const right = (s, x, y, o = {}) => text(s, x - (o.bold ? bold : font).widthOfTextAtSize(String(s), o.size || 10), y, o);

  text(inv.seller.name, 50, 780, { size: 18, bold: true });
  text(`${inv.seller.street} · ${inv.seller.postcode} ${inv.seller.city}`, 50, 762, { color: grey });
  text(`${inv.seller.name} · ${inv.seller.street} · ${inv.seller.postcode} ${inv.seller.city}`, 50, 700, { size: 7, color: grey });
  [BUYER.name, BUYER.street, `${BUYER.postcode} ${BUYER.city}`].forEach((s, i) => text(s, 50, 685 - i * 14));
  [['Rechnungsnr.', inv.number], ['Rechnungsdatum', deDate(inv.issue)], ['Fällig am', deDate(inv.due)], ['Ihre Referenz', BUYER.ref]]
    .forEach(([k, v], i) => { text(k, 360, 685 - i * 14, { color: grey }); right(v, 545, 685 - i * 14); });
  text('Rechnung', 50, 590, { size: 16, bold: true });

  let y = 555;
  text('Pos.', 50, y, { bold: true }); text('Bezeichnung', 85, y, { bold: true });
  right('Menge', 360, y, { bold: true }); right('Einzelpreis', 455, y, { bold: true }); right('Gesamt', 545, y, { bold: true });
  page.drawLine({ start: { x: 50, y: y - 6 }, end: { x: 545, y: y - 6 }, thickness: 0.7, color: grey });
  t.lines.forEach((l, i) => {
    y -= 22;
    text(i + 1, 50, y); text(l.name, 85, y);
    right(l.qty.toLocaleString('de-DE'), 360, y); right(`${l.price.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} €`, 455, y); right(`${de(l.net)} €`, 545, y);
  });
  y -= 14;
  page.drawLine({ start: { x: 330, y }, end: { x: 545, y }, thickness: 0.7, color: grey });
  [['Nettobetrag', t.net], [`zzgl. ${inv.rate} % USt.`, t.vat]].forEach(([k, v]) => { y -= 18; text(k, 330, y); right(`${de(v)} €`, 545, y); });
  y -= 22; text('Rechnungsbetrag', 330, y, { bold: true }); right(`${de(t.gross)} €`, 545, y, { bold: true });

  y -= 50; text(inv.terms, 50, y);
  y -= 16; text(`Bankverbindung: IBAN ${inv.iban.replace(/(.{4})/g, '$1 ').trim()}`, 50, y);
  text(`USt-IdNr.: ${inv.seller.vatId}`, 50, 60, { size: 8, color: grey });
  text('Testrechnung – alle Firmen und Daten sind frei erfunden.', 50, 46, { size: 8, color: grey });

  if (xml) {
    text('ZUGFeRD 2 · EN 16931 – maschinenlesbare Daten eingebettet', 330, 60, { size: 8, color: grey });
    await doc.attach(Buffer.from(xml, 'utf8'), 'factur-x.xml', {
      mimeType: 'text/xml', description: 'Factur-X / ZUGFeRD invoice data',
      creationDate: new Date(inv.issue), modificationDate: new Date(inv.issue), afRelationship: AFRelationship.Alternative,
    });
  }
  doc.setTitle(`Rechnung ${inv.number}`);
  doc.setProducer('elAIguide test invoice generator');
  return Buffer.from(await doc.save());
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const w = (name, data) => fs.writeFileSync(path.join(OUT, name), data);
  w('01_XRechnung-UBL_Buerobedarf-Schneider_RE-2026-1147.xml', ubl(INVOICES.schneider));
  w('02_XRechnung-CII_Rheinland-IT_2026-0892_SUM-ERROR.xml', cii(INVOICES.rheinland, 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0'));
  w('03_ZUGFeRD_Druckerei-Weber_DW-55213.pdf', await pdf(INVOICES.weber, cii(INVOICES.weber, 'urn:cen.eu:en16931:2017')));
  w('04_PDF-only_Cafe-Lindner_2026-311.pdf', await pdf(INVOICES.lindner, null));
  w('05_DUPLICATE_Buerobedarf-Schneider_RE-2026-1147.xml', ubl(INVOICES.schneider));
  w('06_CREDIT-NOTE-UBL_Buerobedarf-Schneider_GS-2026-0031.xml', ubl(INVOICES.schneiderCredit));
  w('07_CREDIT-NOTE-CII_Druckerei-Weber_DW-G-1042.xml', cii(INVOICES.weberCredit, 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0'));
  console.log('ok');
})();
