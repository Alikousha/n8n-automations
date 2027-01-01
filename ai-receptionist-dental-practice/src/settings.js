// =====================================================
// SETTINGS: this is the only node you need to edit.
// Everything here is FICTIONAL demo data (see PRACTICE.md).
// =====================================================
const settings = {
  practice: {
    name: 'Zahnarztpraxis Dr. Weber',
    dentist: 'Dr. Anna Weber',
    address: 'Musterstraße 12, 10115 Berlin',
    phone: '030 0000000',
    city: 'Berlin',
    // Adds the extra public holidays of your state: BW BY BE BB HB HH HE MV NI NW RP SL SN ST SH TH ('' = only the nine shared ones).
    state: 'BE',
    // Who helps in the evening, at night, on weekends and holidays. The AI says this to patients in pain.
    emergencyService: 'the Berlin dental emergency service (zahnärztlicher Notdienst Berlin)'
  },
  timezone: 'Europe/Berlin',

  // Google Calendar for bookings. 'primary' = the main calendar of the demo Google account.
  // For another calendar: Google Calendar → ⋮ next to the calendar → Settings and sharing → "Calendar ID".
  calendarId: 'primary',

  // The AI's booking tools call this workflow's own webhook. Keep both as they are.
  toolUrl: 'https://YOUR_N8N_DOMAIN/webhook/YOUR_WEBHOOK_PATH/tools',
  toolSecret: 'CHANGE_ME_RANDOM_SECRET',

  // Opening hours. 1 = Monday … 5 = Friday. Days not listed are closed. Gaps = lunch break.
  openingHours: {
    1: [['08:00', '13:00'], ['14:00', '18:00']],
    2: [['08:00', '13:00'], ['14:00', '18:00']],
    3: [['08:00', '13:00']],
    4: [['08:00', '13:00'], ['14:00', '18:00']],
    5: [['08:00', '14:00']]
  },

  // Closed days: only your practice holiday. Public holidays are calculated below for every year:
  // the nine that all German states share and the extra ones of practice.state.
  // Local holiday (README → "Other cities")? Add it here, one line per day.
  // Open on a public holiday? Add the date with false, for example '2027-10-03': false.
  closedDays: {
    '2026-12-24': 'Praxisurlaub / practice holiday',
    '2026-12-28': 'Praxisurlaub / practice holiday',
    '2026-12-29': 'Praxisurlaub / practice holiday',
    '2026-12-30': 'Praxisurlaub / practice holiday',
    '2026-12-31': 'Praxisurlaub / practice holiday'
  },

  // Appointments the AI may book.
  appointmentTypes: [
    { key: 'checkup',   de: 'Kontrolluntersuchung',               en: 'Check-up',               minutes: 30 },
    { key: 'cleaning',  de: 'Professionelle Zahnreinigung (PZR)', en: 'Professional cleaning',  minutes: 60 },
    { key: 'child',     de: 'Kinder-Kontrolle',                   en: 'Child check-up',         minutes: 30 },
    { key: 'whitening', de: 'Beratung Bleaching',                 en: 'Whitening consultation', minutes: 30 }
  ],
  slotStepMinutes: 30,  // appointments start at :00 or :30
  minLeadHours: 2,      // earliest booking: 2 hours from now
  maxWeeksAhead: 8,     // latest booking: 8 weeks ahead
  maxSlotsOffered: 6,
  maxSlotsPerDay: 3,

  // Protection for the public demo chat (stops strangers from burning the AI budget).
  limits: { messagesPerChat: 30, messagesPerDay: 400, maxCharacters: 800 },

  // Demo bookings are deleted automatically after this many hours (privacy).
  deleteDemoBookingsAfterHours: 48,

  faq: `- New patients: yes, statutory (gesetzlich) and private patients are welcome. Bring the insurance card (Versichertenkarte) and ID.
- Prices: the ONLY price you may say is: Professional cleaning (PZR) 95 €. Usually not paid by statutory insurance; some insurers pay part, ask your insurer. Bleaching price: only in the consultation.
- Getting there: street parking; U-Bahn "Musterplatz" (U6) is 3 minutes on foot.
- Wheelchair access: yes, ground floor.
- Anxious patients (Angstpatienten): welcome, Dr. Weber takes extra time. Mention it when booking (put it in notes).
- Check-ups: usually every 6 months; statutory insurance covers a check-up twice a year (general info, not medical advice).`
};

const tz = settings.timezone;
const now = DateTime.now().setZone(tz);

// The nine public holidays of all German states + the extra ones of one state. Some move with Easter (Gregorian calendar).
const STATES = ['BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH'];
function publicHolidays(year, state) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  const easter = DateTime.fromObject({ year, month: Math.floor(n / 31), day: (n % 31) + 1 }, { zone: tz });
  const fromEaster = days => easter.plus({ days }).toISODate();
  const nov22 = DateTime.fromObject({ year, month: 11, day: 22 }, { zone: tz });
  const extra = [ // [states, date, name]
    ['BW BY ST', `${year}-01-06`, 'Heilige Drei Könige / Epiphany'],
    ['BE MV', `${year}-03-08`, 'Frauentag / Women\'s Day'],
    ['BW BY HE NW RP SL', fromEaster(60), 'Fronleichnam / Corpus Christi'],
    ['SL', `${year}-08-15`, 'Mariä Himmelfahrt / Assumption Day'],
    ['TH', `${year}-09-20`, 'Weltkindertag / Children\'s Day'],
    ['BB HB HH MV NI SH SN ST TH', `${year}-10-31`, 'Reformationstag / Reformation Day'],
    ['BW BY NW RP SL', `${year}-11-01`, 'Allerheiligen / All Saints\' Day'],
    ['SN', nov22.minus({ days: (nov22.weekday + 4) % 7 }).toISODate(), 'Buß- und Bettag / Repentance Day'] // last Wednesday before 23 November
  ].filter(([states]) => state && states.split(' ').includes(state)).map(([, day, name]) => [day, name]);
  return {
    ...Object.fromEntries(extra),
    [`${year}-01-01`]: 'Neujahr / New Year',
    [fromEaster(-2)]: 'Karfreitag / Good Friday',
    [fromEaster(1)]: 'Ostermontag / Easter Monday',
    [`${year}-05-01`]: 'Tag der Arbeit / Labour Day',
    [fromEaster(39)]: 'Christi Himmelfahrt / Ascension Day',
    [fromEaster(50)]: 'Pfingstmontag / Whit Monday',
    [`${year}-10-03`]: 'Tag der Deutschen Einheit / Day of German Unity',
    [`${year}-12-25`]: '1. Weihnachtstag / Christmas Day',
    [`${year}-12-26`]: '2. Weihnachtstag / Boxing Day'
  };
}
const state = String(settings.practice.state || '').trim().toUpperCase();
// A typing error must not make holidays bookable, so the workflow stops with a clear message.
if (state && !STATES.includes(state)) throw new Error(`Settings: practice.state "${state}" is unknown. Use one of: ${STATES.join(', ')}`);
settings.closedDays = { ...publicHolidays(now.year, state), ...publicHolidays(now.year + 1, state), ...settings.closedDays }; // your own list wins
const out = [];

for (const item of $input.all()) {
  const j = item.json;
  const source = j.chatInput !== undefined ? 'chat' : (j.body && j.body.action ? 'tool' : 'cleanup');
  const extra = {};

  if (source === 'chat') {
    // Date table for the AI: it must never calculate weekdays itself.
    const hours = r => r.map(x => x.join('–')).join(' and ');
    const rows = [];
    for (let i = 0; i < 21; i++) {
      const d = now.startOf('day').plus({ days: i });
      const iso = d.toISODate();
      const r = settings.openingHours[d.weekday];
      const status = settings.closedDays[iso] ? `CLOSED (${settings.closedDays[iso]})` : r ? `open ${hours(r)}` : 'CLOSED (weekend)';
      const tag = i === 0 ? ' [today]' : i === 1 ? ' [tomorrow]' : '';
      rows.push(`${iso} ${d.setLocale('en').toFormat('ccc')} / ${d.setLocale('de').toFormat('ccc')}${tag}: ${status}`);
    }
    extra.dateTable = rows.join('\n');

    // Closed days within the booking horizon, so the AI also knows holidays after the date table ends.
    const today = now.toISODate(), last = now.plus({ weeks: settings.maxWeeksAhead }).toISODate();
    const closedSoon = Object.entries(settings.closedDays).filter(([iso, why]) => why && iso >= today && iso <= last).sort().map(([iso, why]) => `${iso} (${why})`);

    const p = settings.practice;
    const dayNames = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri' };
    extra.practiceText = [
      `Practice: ${p.name}, dentist ${p.dentist}`,
      `Address: ${p.address}`,
      `Phone: ${p.phone}`,
      `Opening hours: ${Object.entries(settings.openingHours).map(([d, r]) => `${dayNames[d]} ${hours(r)}`).join('; ')}; Sat + Sun closed. Holidays in the next ${settings.maxWeeksAhead} weeks: ${closedSoon.join(', ') || 'none'}.`,
      `Bookable appointments (internal tool key, never shown to patients: German / English, length): ${settings.appointmentTypes.map(t => `${t.key}: ${t.de} / ${t.en}, ${t.minutes} min`).join('; ')}`,
      `Bookings: at least ${settings.minLeadHours} hours ahead, at most ${settings.maxWeeksAhead} weeks ahead.`,
      'FAQ:',
      settings.faq
    ].join('\n');
  }

  out.push({ json: { ...j, settings, source, ...extra } });
}

return out;