// Settings: the only node you need to edit. Both triggers run through here.
const settings = {
  business: 'Malerbetrieb Kraus',            // fictional demo business
  city: 'Köln',
  services: 'Innenanstrich, Fassade, Tapezieren, Lackierarbeiten, Bodenbeläge',
  serviceArea: 'Köln und 30 km Umkreis',
  hours: 'Mo–Fr 7:30–17:00',
  bookingUrl: 'https://YOUR_WEBSITE/termin', // link for a free on-site visit
  ownerEmail: 'owner@example.com',           // gets a short note for every new lead
  ownerLanguage: 'en',                       // language of the emails to the owner: 'en' or 'de'
  sheetUrl: 'PASTE_GOOGLE_SHEET_URL',
  sheetTab: 'Leads',
  followUpDays: [2, 5],                      // days after the last email; one entry per follow-up
  dedupeDays: 30,                            // same email again within N days = no new reply
  maxPerHour: 30,                            // flood guard for the form
};

const fromForm = $('New Lead').isExecuted;
return [{ json: { settings, route: fromForm ? 0 : 1 } }];
