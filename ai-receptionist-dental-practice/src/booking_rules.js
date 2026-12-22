// Hard booking rules: opening hours, lunch break, holidays, lead time, no double booking.
// The AI can only book what passes these checks.
const req = $('Check Tool Request').first().json;
const s = $('Settings').first().json.settings;
const tz = s.timezone;
const now = DateTime.now().setZone(tz);
const b = req.body || {};
const earliest = now.plus({ hours: s.minLeadHours });
const latest = now.plus({ weeks: s.maxWeeksAhead }).endOf('day');
const MARK = '[elAIguide-demo]';

// Busy times from the calendar (transparent events such as callback notes don't block).
const busy = [];
for (const it of $('Read Calendar').all()) {
  const e = it.json || {};
  if (!e.start || e.status === 'cancelled' || e.transparency === 'transparent') continue;
  if (e.start.dateTime) busy.push([DateTime.fromISO(e.start.dateTime, { zone: tz }), DateTime.fromISO(e.end.dateTime, { zone: tz })]);
  else if (e.start.date) busy.push([DateTime.fromISO(e.start.date, { zone: tz }), DateTime.fromISO(e.end.date, { zone: tz })]);
}
const isFree = (a, z) => !busy.some(([x, y]) => a < y && z > x);

const at = (d, hhmm) => { const [h, m] = hhmm.split(':').map(Number); return d.set({ hour: h, minute: m, second: 0, millisecond: 0 }); };
const dayRanges = d => {
  const iso = d.toISODate();
  if (s.closedDays[iso]) return { ranges: [], reason: s.closedDays[iso] };
  const r = s.openingHours[d.weekday];
  if (!r) return { ranges: [], reason: 'Wochenende / weekend' };
  return { ranges: r.map(([a, z]) => [at(d, a), at(d, z)]), reason: null };
};
const label = dt => ({
  start: dt.toFormat("yyyy-MM-dd'T'HH:mm"),
  de: dt.setLocale('de').toFormat("cccc, d. LLLL, HH:mm 'Uhr'"),
  en: dt.setLocale('en').toFormat('cccc d LLLL, HH:mm')
});

// Free slots from fromDay on, spread over the day (not all at 08:00).
const freeSlots = (fromDay, days, minutes, maxTotal, perDay, part) => {
  const slots = [], closed = [];
  for (let i = 0; i < days && slots.length < maxTotal; i++) {
    const d = fromDay.plus({ days: i });
    if (d > latest) break;
    const { ranges, reason } = dayRanges(d);
    if (!ranges.length) { closed.push(`${d.toISODate()} ${d.setLocale('en').toFormat('ccc')}: closed (${reason})`); continue; }
    const dayFree = [];
    for (const [a, z] of ranges) {
      for (let st = a; st.plus({ minutes }) <= z; st = st.plus({ minutes: s.slotStepMinutes })) {
        if (st < earliest) continue;
        if (part === 'morning' && st.hour >= 12) continue;
        if (part === 'afternoon' && st.hour < 12) continue;
        if (isFree(st, st.plus({ minutes }))) dayFree.push(st);
      }
    }
    let pick = dayFree;
    if (dayFree.length > perDay) {
      pick = [];
      for (let k = 0; k < perDay; k++) pick.push(dayFree[Math.round(k * (dayFree.length - 1) / Math.max(1, perDay - 1))]);
    }
    for (const st of pick) if (slots.length < maxTotal) slots.push(label(st));
  }
  return { slots, closed };
};

const keys = s.appointmentTypes.map(t => t.key).join(', ');
const type = s.appointmentTypes.find(t => t.key === String(b.appointment_type || '').trim().toLowerCase());
const fromDay = DateTime.fromISO(req.timeMin, { zone: tz }).startOf('day');
let next = 'respond', event = null, result;

if (req.action === 'availability') {
  if (!type) {
    result = { ok: false, error: `Unknown appointment_type. Use one of: ${keys}` };
  } else {
    const asked = DateTime.fromISO(String(b.date || ''), { zone: tz });
    const askedDay = asked.isValid ? dayRanges(asked.startOf('day')) : null;
    const part = ['morning', 'afternoon'].includes(b.time_of_day) ? b.time_of_day : 'any';
    const { slots, closed } = freeSlots(fromDay, 14, type.minutes, s.maxSlotsOffered, s.maxSlotsPerDay, part);
    result = {
      ok: true,
      appointment: { de: type.de, en: type.en, minutes: type.minutes },
      requestedDay: asked.isValid ? { date: asked.toISODate(), open: askedDay.ranges.length > 0, closedReason: askedDay.reason, inPast: asked.endOf('day') < now } : null,
      freeSlots: slots,
      closedDays: closed.slice(0, 6),
      note: slots.length
        ? 'Offer 2-4 of these times. Use ONLY these times. When booking, pass "start" exactly as given.'
        : 'No free time found in the next 14 days. Apologise and offer a callback (Request Callback).'
    };
  }
} else if (req.action === 'book') {
  const start = DateTime.fromISO(String(b.start), { zone: tz });
  const name = String(b.name || '').trim();
  const contact = String(b.contact || '').trim();
  let error = null;
  if (!type) error = `Unknown appointment_type. Use one of: ${keys}`;
  else {
    const end = start.plus({ minutes: type.minutes });
    const { ranges, reason } = dayRanges(start.startOf('day'));
    if (!ranges.length) error = `The practice is closed on that day (${reason}).`;
    else if (!ranges.some(([a, z]) => start >= a && end <= z)) error = 'That time is outside the opening hours or in the lunch break (13:00-14:00).';
    else if (start.minute % s.slotStepMinutes !== 0) error = 'Appointments start only at :00 or :30.';
    else if (start < earliest) error = `That time is in the past or less than ${s.minLeadHours} hours from now.`;
    else if (start > latest) error = `Bookings are possible only up to ${s.maxWeeksAhead} weeks ahead.`;
    else if (!isFree(start, end)) error = 'Sorry, that time was just taken.';
    else if (name.length < 2) error = 'The full name of the patient is missing. Ask for it.';
    else if (!(contact.includes('@') || contact.replace(/\D/g, '').length >= 6)) error = 'A phone number or email address is missing. Ask for it.';

    if (!error) {
      next = 'book';
      event = {
        start: start.toISO(),
        end: end.toISO(),
        summary: `${type.de} – ${name}`,
        description: [
          `Patient: ${name}`,
          `Contact: ${contact}`,
          `Language: ${b.language || '-'}`,
          `Notes: ${String(b.notes || '-').slice(0, 300)}`,
          '',
          `Booked by the AI chat assistant. ${MARK}`
        ].join('\n')
      };
      result = { ok: true, booked: label(start), appointment: { de: type.de, en: type.en, minutes: type.minutes }, name, contact,
                 note: 'Booked. Confirm day, date, time and address to the patient and remind them to bring the insurance card.' };
    }
  }
  if (error) {
    const alt = type ? freeSlots(fromDay, 4, type.minutes, 3, 2, 'any').slots : [];
    result = { ok: false, error, alternatives: alt, note: 'NOT booked. Explain briefly and offer the alternatives (if any).' };
  }
} else if (req.action === 'callback') {
  const name = String(b.name || '').trim();
  const phone = String(b.phone || '').trim();
  const urgent = b.urgent === true || b.urgent === 'true';
  if (name.length < 2 || phone.replace(/\D/g, '').length < 6) {
    result = { ok: false, error: 'Name and phone number are needed for a callback. Ask for them.' };
  } else {
    const st = now.plus({ minutes: 5 - (now.minute % 5) }).set({ second: 0, millisecond: 0 });
    const openNow = dayRanges(now.startOf('day')).ranges.some(([a, z]) => now >= a && now < z);
    next = 'callback';
    event = {
      start: st.toISO(),
      end: st.plus({ minutes: 15 }).toISO(),
      summary: `📞 Rückruf${urgent ? ' DRINGEND' : ''}: ${name}`,
      description: [`Phone: ${phone}`, `Reason: ${String(b.reason || '-').slice(0, 300)}`, `Urgent: ${urgent ? 'yes' : 'no'}`, '', `Saved by the AI chat assistant. ${MARK}`].join('\n'),
      color: urgent ? '11' : '5'
    };
    result = { ok: true, practiceOpenNow: openNow,
               note: openNow ? 'Callback saved. Tell the patient the team will call back today.' : 'Callback saved. The practice is closed now: tell the patient the team will call back on the next working day.' };
  }
}

return [{ json: { next, event, result } }];