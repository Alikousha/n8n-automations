// Runs the nightly privacy cleanup Code nodes with a small mock of the n8n Code node environment and a fixed clock.
// Needs luxon (n8n has it built in): npm install --no-save luxon@3
// Run: node --test ai-receptionist-dental-practice/src/cleanup.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DateTime, Settings: Luxon } = require('luxon');

const load = (file, ...args) => new Function(...args, fs.readFileSync(path.join(__dirname, file), 'utf8'));
const settingsNode = load('settings.js', '$input', 'DateTime');
const windowNode = load('cleanup_window.js', '$json', 'DateTime');
const olderNode = load('older_than_limit.js', '$', '$input', 'Date');

const berlin = iso => DateTime.fromISO(iso, { zone: 'Europe/Berlin' });
const NIGHT = berlin('2027-01-14T03:00'); // the nightly run
class FakeDate extends Date { static now() { return NIGHT.toMillis(); } }

// One nightly run: Settings → Cleanup Window → Find Demo Bookings (mocked) → Older Than 48 h.
// Returns the ids that would be deleted. Google Calendar filters by event end > timeMin and start < timeMax.
function cleanup(events, change = {}) {
  const [settings] = settingsNode({ all: () => [{ json: {} }] }, DateTime);
  assert.equal(settings.json.source, 'cleanup');
  Object.assign(settings.json.settings, change);
  const [{ json: w }] = windowNode(settings.json, DateTime);
  const found = events.filter(e => berlin(e.end) > DateTime.fromISO(w.timeMin) && berlin(e.start) < DateTime.fromISO(w.timeMax));
  const $ = () => ({ first: () => settings });
  return olderNode($, { all: () => found.map(json => ({ json })) }, FakeDate).map(i => i.json.id);
}
const booking = (id, hoursOld, extra = {}) => ({
  id, created: NIGHT.minus({ hours: hoursOld }).toUTC().toISO(),
  start: '2027-01-20T09:00', end: '2027-01-20T09:30', description: 'Booked by the AI\n[elAIguide-demo]', ...extra
});

test.beforeEach(() => { Luxon.now = () => NIGHT.toMillis(); });

test('deletes demo bookings older than 48 hours and keeps newer ones', () => {
  assert.deepEqual(cleanup([booking('old', 49), booking('new', 47)]), ['old']);
});

test('never deletes an event without the demo mark, however old it is', () => {
  assert.deepEqual(cleanup([
    booking('team meeting', 5000, { description: 'Team meeting' }),
    booking('no description', 5000, { description: undefined }),
    booking('only mentions it', 5000, { description: 'Ask about elAIguide-demo' })
  ]), []);
});

test('an event without id or creation date is never deleted', () => {
  assert.deepEqual(cleanup([booking(undefined, 100), booking('no date', 100, { created: undefined })]), []);
});

test('an empty calendar gives no deletions', () => {
  assert.deepEqual(cleanup([]), []);
});

test('the time limit comes from the Settings node', () => {
  const events = [booking('3 days', 72), booking('8 days', 192)];
  assert.deepEqual(cleanup(events, { deleteDemoBookingsAfterHours: 168 }), ['8 days']);
});

test('finds bookings whose appointment is already over, also with a longer time limit', () => {
  const past = booking('past', 170, { start: '2027-01-07T08:00', end: '2027-01-07T08:30' });
  assert.deepEqual(cleanup([past], { deleteDemoBookingsAfterHours: 168 }), ['past']);
});

test('finds old bookings after n8n was off for some nights', () => {
  const past = booking('missed', 150, { start: '2027-01-08T08:00', end: '2027-01-08T08:30' });
  assert.deepEqual(cleanup([past]), ['missed']);
});

test('finds bookings at the far end of the booking horizon', () => {
  const far = booking('far', 60, { start: '2027-04-07T09:00', end: '2027-04-07T09:30' });
  assert.deepEqual(cleanup([far], { maxWeeksAhead: 12 }), ['far']);
});
