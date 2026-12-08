// Turns the AI answer into the same invoice format the code reader produces.
const out = [];
const items = $input.all();
for (let i = 0; i < items.length; i++) {
  const src = $('Rechnung lesen').itemMatching(i);
  let inv = null, note = src.json.note || '';
  try {
    const text = (items[i].json.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    const a = JSON.parse(text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim());
    const n = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));
    inv = {
      format: 'PDF (KI gelesen)', profile: '', typeCode: '380',
      invoiceNumber: a.invoiceNumber || '', issueDate: a.issueDate || '', dueDate: a.dueDate || '',
      currency: a.currency || 'EUR', buyerReference: '',
      seller: { name: a.sellerName || '', vatId: (a.sellerVatId || '').replace(/\s/g, ''), taxNumber: a.sellerTaxNumber || '',
        street: a.sellerStreet || '', postcode: a.sellerPostcode || '', city: a.sellerCity || '', country: 'DE' },
      buyer: { name: a.buyerName || '' },
      iban: (a.iban || '').replace(/\s/g, ''), paymentTerms: a.paymentTerms || '',
      skonto: parseSkonto(a.paymentTerms || '', a.issueDate || ''),
      net: n(a.net), linesTotal: null, vat: n(a.vat), gross: n(a.gross), payable: n(a.gross),
      vatBreakdown: (a.vatBreakdown || []).map(b => ({ rate: n(b.rate), base: n(b.base), amount: n(b.amount) })),
      lines: (a.lines || []).map(l => ({ name: l.name || '', qty: n(l.qty), unitPrice: n(l.unitPrice), net: n(l.net), vatRate: n(l.vatRate) })),
    };
  } catch (e) {
    note = 'KI-Antwort konnte nicht gelesen werden: ' + e.message;
  }
  const json = { ...src.json, invoice: inv, note };
  delete json.geminiBody;
  out.push({ json, binary: src.binary, pairedItem: { item: i } });
}
return out;
