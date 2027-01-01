// Runs the booking Code nodes with a small mock of the n8n Code node environment and a fixed clock.
// Needs luxon (n8n has it built in): npm install --no-save luxon@3
// Run: node --test ai-receptionist-dental-practice/src/booking.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DateTime, Settings: Luxon } = require('luxon');

const setNow = iso => { const ms = DateTime.fromISO(iso, { zone: 'Europe/Berlin' }).toMillis(); Luxon.now = () => ms; };
const load = (file, ...args) => new Function(...args, fs.readFileSync(path.join(__dirname, file), 'utf8'));
const settingsNode = load('settings.js', '$input', 'DateTime');
const checkNode = load('check_tool_request.js', '$input', 'DateTime');
const rulesNode = load('booking_rules.js', '$', 'DateTime');

// One tool call of the AI: Settings → Check Tool Request → Booking Rules, with the given calendar events.
function call(body, { events = [], key, change = {} } = {}) {
  const [settings] = settingsNode({ all: () => [{ json: { body, headers: {} } }] }, DateTime);
  Object.assign(settings.json.settings, change);
  settings.json.headers = { 'x-demo-key': key ?? settings.json.settings.toolSecret };
  const checked = checkNode({ first: () => settings }, DateTime);
  if (checked[0].json.ok !== 'yes') return checked[0].json;
  const out = { Settings: [settings], 'Check Tool Request': checked, 'Read Calendar': events.map(json => ({ json })) };
  const $ = n => ({ first: () => out[n][0], all: () => out[n] });
  return rulesNode($, DateTime)[0].json;
}
const event = (start, end, extra = {}) => ({ start: { dateTime: `${start}+01:00` }, end: { dateTime: `${end}+01:00` }, ...extra });
const patient = { action: 'book', appointment_type: 'checkup', name: 'Lena Vogel', contact: 'lena@example.com' };
const book = (start, opts, extra) => call({ ...patient, start, ...extra }, opts);
const refused = (r, pattern) => { assert.equal(r.next, 'respond'); assert.equal(r.event, null); assert.equal(r.result.ok, false); assert.match(r.result.error, pattern); };

// Monday 11 January 2027, 09:10 in Berlin.
test.beforeEach(() => setNow('2027-01-11T09:10'));

test('wrong secret, unknown action and unreadable start are rejected before the calendar is read', () => {
  assert.equal(call(patient, { key: 'wrong' }).result.error, 'unauthorized');
  assert.equal(call({ action: 'delete_all' }).result.error, 'Unknown action.');
  assert.match(book('next Tuesday').result.error, /Invalid start/);
});

test('valid booking creates an event with the right length', () => {
  const r = book('2027-01-12T09:30');
  assert.equal(r.next, 'book');
  assert.equal(r.event.start, '2027-01-12T09:30:00.000+01:00');
  assert.equal(r.event.end, '2027-01-12T10:00:00.000+01:00');
  const cleaning = book('2027-01-12T09:30', {}, { appointment_type: 'cleaning' });
  assert.equal(cleaning.event.end, '2027-01-12T10:30:00.000+01:00');
});

test('opening hours: before opening, lunch break, closed afternoon and running past closing time', () => {
  refused(book('2027-01-12T07:30'), /outside the opening hours/);
  refused(book('2027-01-12T13:00'), /lunch break/);
  refused(book('2027-01-13T14:00'), /outside the opening hours/); // Wednesday afternoon
  refused(book('2027-01-12T12:30', {}, { appointment_type: 'cleaning' }), /outside the opening hours/); // would end 13:30
  assert.equal(book('2027-01-12T12:30').next, 'book'); // 30 min ends exactly at 13:00
});

test('weekends and public holidays are closed', () => {
  refused(book('2027-01-16T10:00'), /closed on that day/);
  setNow('2027-03-01T09:00');
  refused(book('2027-03-08T10:00'), /Frauentag/);
});

test('slot grid, minimum lead time and booking horizon', () => {
  refused(book('2027-01-12T09:15'), /only at :00 or :30/);
  refused(book('2027-01-11T11:00'), /less than 2 hours/);
  assert.equal(book('2027-01-11T11:30').next, 'book');
  refused(book('2027-04-12T10:00'), /up to 8 weeks/);
});

test('no double booking: overlaps are refused with free alternatives, back-to-back is fine', () => {
  const events = [event('2027-01-12T09:30:00', '2027-01-12T10:30:00')];
  const r = book('2027-01-12T10:00', { events });
  refused(r, /just taken/);
  assert.ok(r.result.alternatives.length > 0);
  for (const a of r.result.alternatives) assert.equal(book(a.start, { events }).next, 'book', a.start);
  refused(book('2027-01-12T09:00', { events }, { appointment_type: 'cleaning' }), /just taken/); // ends inside
  assert.equal(book('2027-01-12T09:00', { events }).next, 'book');
  assert.equal(book('2027-01-12T10:30', { events }).next, 'book');
});

test('all-day events block the day; cancelled events and callback notes do not', () => {
  refused(book('2027-01-12T10:00', { events: [{ start: { date: '2027-01-12' }, end: { date: '2027-01-13' } }] }), /just taken/);
  for (const extra of [{ status: 'cancelled' }, { transparency: 'transparent' }]) {
    assert.equal(book('2027-01-12T10:00', { events: [event('2027-01-12T10:00:00', '2027-01-12T10:30:00', extra)] }).next, 'book');
  }
});

test('booking needs a known appointment type, a name and a contact', () => {
  refused(book('2027-01-12T09:30', {}, { appointment_type: 'surgery' }), /Unknown appointment_type/);
  refused(book('2027-01-12T09:30', {}, { name: ' ' }), /full name/);
  refused(book('2027-01-12T09:30', {}, { contact: '123' }), /phone number or email/);
});

test('availability: every offered slot can be booked, limits and time of day are respected', () => {
  const events = [event('2027-01-12T08:00:00', '2027-01-12T11:00:00')];
  const ask = (extra, opts) => call({ action: 'availability', appointment_type: 'cleaning', date: '2027-01-12', ...extra }, { events, ...opts }).result;
  const { freeSlots } = ask();
  assert.equal(freeSlots.length, 6);
  assert.equal(freeSlots.filter(f => f.start.startsWith('2027-01-12')).length, 3);
  for (const f of freeSlots) assert.equal(book(f.start, { events }, { appointment_type: 'cleaning' }).next, 'book', f.start);
  assert.ok(ask({ time_of_day: 'morning' }).freeSlots.every(f => f.start.slice(11) < '12:00'));
  assert.ok(ask({ time_of_day: 'afternoon' }).freeSlots.every(f => f.start.slice(11) >= '12:00'));
});

test('availability on a closed day says why and offers the next open days', () => {
  const { requestedDay, freeSlots } = call({ action: 'availability', appointment_type: 'checkup', date: '2027-01-16' }).result;
  assert.equal(requestedDay.open, false);
  assert.match(requestedDay.closedReason, /weekend/);
  assert.ok(freeSlots[0].start.startsWith('2027-01-18'));
});

test('maxSlotsPerDay: 1 offers one slot per day', () => {
  const { freeSlots } = call({ action: 'availability', appointment_type: 'checkup', date: '2027-01-12' }, { change: { maxSlotsPerDay: 1 } }).result;
  const days = freeSlots.map(f => f.start.slice(0, 10));
  assert.equal(days.length, 6);
  assert.equal(new Set(days).size, 6);
});

test('callback: needs name and phone, marks urgent ones, knows if the practice is open', () => {
  const cb = { action: 'callback', name: 'Lena Vogel', phone: '030 0000000', reason: 'Zahnschmerzen', urgent: 'true' };
  const r = call(cb);
  assert.equal(r.next, 'callback');
  assert.match(r.event.summary, /DRINGEND/);
  assert.equal(r.result.practiceOpenNow, true);
  assert.equal(call({ ...cb, phone: '' }).result.ok, false);
  setNow('2027-01-11T20:00');
  assert.equal(call(cb).result.practiceOpenNow, false);
});

test('other cities: a holiday of the state is refused and listed for the AI only inside the booking horizon', () => {
  const source = fs.readFileSync(path.join(__dirname, 'settings.js'), 'utf8');
  const cologne = source.replace("state: 'BE'", "state: 'NW'");
  assert.notEqual(cologne, source);
  const chat = code => new Function('$input', 'DateTime', code)({ all: () => [{ json: { chatInput: 'Hallo' } }] }, DateTime)[0].json;
  setNow('2027-04-12T09:00');
  const { practiceText, settings } = chat(cologne);
  assert.match(practiceText, /2027-05-27 \(Fronleichnam/);
  assert.doesNotMatch(practiceText, /Berlin public holidays|2027-03-29/);
  refused(book('2027-05-27T10:00', { change: { closedDays: settings.closedDays } }), /Fronleichnam/);
  setNow('2027-01-11T09:10');
  assert.match(chat(cologne).practiceText, /Holidays in the next 8 weeks: none/);
  assert.match(chat(source).practiceText, /2027-03-08 \(Frauentag/); // last day of the 8 weeks
});

test('other cities: the system message has no fixed city, every practice value comes from Settings', () => {
  const { nodes } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflow.json'), 'utf8'));
  const { systemMessage } = nodes.find(n => n.name === 'AI Receptionist').parameters.options;
  assert.doesNotMatch(systemMessage.replaceAll('Europe/Berlin', ''), /Berlin/);
  const { practice } = settingsNode({ all: () => [{ json: { chatInput: 'Hallo' } }] }, DateTime)[0].json.settings;
  const used = [...systemMessage.matchAll(/settings\.practice\.(\w+)/g)].map(m => m[1]);
  assert.ok(used.includes('city') && used.includes('emergencyService'));
  for (const key of used) assert.ok(practice[key], `Settings has practice.${key}`);
});

test('other cities: practice.state adds the extra holidays of each state, a typing error stops the workflow', () => {
  const source = fs.readFileSync(path.join(__dirname, 'settings.js'), 'utf8');
  setNow('2027-01-02T09:00');
  const daysOf = (state, year) => {
    const code = source.replace("state: 'BE'", `state: '${state}'`);
    const [{ json }] = new Function('$input', 'DateTime', code)({ all: () => [{ json: {} }] }, DateTime);
    return Object.keys(json.settings.closedDays).filter(d => d.startsWith(year)).sort();
  };
  const shared = daysOf('', '2027');
  assert.equal(shared.length, 9);
  const extra = (state, year = '2027') => daysOf(state, year).filter(d => !daysOf('', year).includes(d)).map(d => d.slice(5)).join(' ');
  const official = { // the table in the README
    BW: '01-06 05-27 11-01', BY: '01-06 05-27 11-01', BE: '03-08', BB: '10-31', HB: '10-31', HH: '10-31', HE: '05-27', MV: '03-08 10-31',
    NI: '10-31', NW: '05-27 11-01', RP: '05-27 11-01', SL: '05-27 08-15 11-01', SN: '10-31 11-17', ST: '01-06 10-31', SH: '10-31', TH: '09-20 10-31',
  };
  for (const [state, days] of Object.entries(official)) assert.equal(extra(state), days, state);
  assert.equal(extra('SN', '2028'), '10-31 11-22'); // Buß- und Bettag and Corpus Christi move every year
  assert.equal(extra('NW', '2028'), '06-15 11-01');
  assert.equal(extra(' nw '), official.NW);
  assert.throws(() => daysOf('Köln', '2027'), /practice\.state "KÖLN" is unknown\. Use one of: BW, BY/);
});

test('shared holidays are calculated for every year, the list in Settings wins', () => {
  const settingsAt = iso => { setNow(iso); return settingsNode({ all: () => [{ json: { chatInput: 'Hallo' } }] }, DateTime)[0].json; };
  const { closedDays } = settingsAt('2027-06-01T09:00').settings;
  const official = { // Good Friday, Easter Monday, Ascension Day, Whit Monday
    2027: ['2027-03-26', '2027-03-29', '2027-05-06', '2027-05-17'],
    2028: ['2028-04-14', '2028-04-17', '2028-05-25', '2028-06-05'],
  };
  for (const [year, moving] of Object.entries(official)) {
    for (const day of [`${year}-01-01`, ...moving, `${year}-05-01`, `${year}-10-03`, `${year}-12-25`, `${year}-12-26`]) assert.ok(closedDays[day], day);
  }
  // After the last date of the list: Whit Monday 2028 is refused and the AI knows it.
  const later = settingsAt('2028-05-02T09:00');
  assert.match(later.practiceText, /2028-05-25 \(Christi Himmelfahrt.*2028-06-05 \(Pfingstmontag/);
  refused(book('2028-06-05T10:00'), /Pfingstmontag/);
  assert.equal(book('2028-06-06T10:00').next, 'book');
  // A shared holiday set to false is a normal working day, for the booking code and for the AI.
  const open = { ...later.settings.closedDays, '2028-06-05': false };
  assert.equal(book('2028-06-05T10:00', { change: { closedDays: open } }).next, 'book');
  const source = fs.readFileSync(path.join(__dirname, 'settings.js'), 'utf8').replace('closedDays: {', "closedDays: { '2028-06-05': false,");
  assert.doesNotMatch(new Function('$input', 'DateTime', source)({ all: () => [{ json: { chatInput: 'Hallo' } }] }, DateTime)[0].json.practiceText, /2028-06-05/);
});
