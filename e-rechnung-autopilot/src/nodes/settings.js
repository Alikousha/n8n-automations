// =====================================================
// SETTINGS: the only node you need to edit.
// =====================================================
const settings = {
  // Your company name as it appears on supplier invoices (used to check the invoice is really for you).
  company: 'Muster Handels GmbH',

  // Google Sheet "Rechnungseingangsbuch": paste the full URL of the sheet. The tab name must match.
  sheetUrl: 'PASTE_GOOGLE_SHEET_URL',
  sheetTab: 'Rechnungen',

  // Google Drive folder for the unchanged originals (German rules: keep 8 years, original format).
  driveFolderUrl: 'PASTE_DRIVE_FOLDER_URL',

  // Telegram chat that gets the approval buttons, reminders and the export file.
  telegramChatId: 'PASTE_TELEGRAM_CHAT_ID',

  // Production URL of the node "Freigabe-Link" (approve / reject buttons open this URL).
  decisionUrl: 'https://YOUR_N8N_DOMAIN/webhook/YOUR_WEBHOOK_PATH-approval',

  // AI only for plain PDFs without e-invoice data.
  geminiModel: 'gemini-3.5-flash-lite',

  // Rounding tolerance for sum checks (EUR).
  tolerance: 0.02,

  // Reminder: days before the due date / Skonto deadline.
  remindDaysBefore: 3,

  // Accounting export (DATEV-style, SKR03 example: ask your tax advisor for the right accounts).
  datev: {
    expenseAccount: '4900',     // Sonstige betriebliche Aufwendungen
    creditorAccount: '70000',   // Sammelkreditor
    buKey: { 19: '9', 7: '8', 0: '' }, // BU-Schlüssel Vorsteuer 19 % / 7 %
  },
};

// Which trigger started this run?
const SOURCES = {
  'Gmail: Neue Rechnung': 'intake',
  'Upload-Formular': 'intake',
  'Freigabe-Link': 'decision',
  'Täglich 08:00': 'reminder',
  'Monatlicher Export': 'export',
  'Export jetzt starten': 'export',
};
let source = 'intake';
for (const [node, key] of Object.entries(SOURCES)) {
  try { if ($(node).isExecuted) { source = key; break; } } catch (e) { /* node not in this run */ }
}

for (const [k, v] of Object.entries(settings)) {
  if (typeof v === 'string' && v.startsWith('PASTE_')) throw new Error(`Settings: please fill in "${k}" first.`);
}

return $input.all().map((item, i) => ({
  json: { ...item.json, settings, source },
  binary: item.binary,
  pairedItem: { item: i },
}));
