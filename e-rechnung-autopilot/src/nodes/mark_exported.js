// One item per exported invoice, so the register gets the export date.
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
return $('Export-CSV bauen').first().json.ids.map(id => ({ json: { 'ID': id, 'Exportiert': today } }));
