// A booking tool of the AI called this webhook. Check the secret and set the calendar time window.
const item = $input.first().json;
const s = item.settings;
const body = item.body || {};
const headers = item.headers || {};
const reject = error => [{ json: { ok: 'no', result: { ok: false, error } } }];

if (headers['x-demo-key'] !== s.toolSecret) return reject('unauthorized');

const tz = s.timezone;
const now = DateTime.now().setZone(tz);
const today = now.startOf('day');
const action = String(body.action || '');
let from, to;

if (action === 'availability') {
  let d = DateTime.fromISO(String(body.date || ''), { zone: tz });
  if (!d.isValid) d = today;
  from = DateTime.max(d.startOf('day'), today);
  to = from.plus({ days: 15 });
} else if (action === 'book') {
  const start = DateTime.fromISO(String(body.start || ''), { zone: tz });
  if (!start.isValid) return reject('Invalid start. Use the format YYYY-MM-DDTHH:mm exactly as Check Availability returned it, e.g. 2026-10-22T09:30.');
  from = DateTime.max(start.startOf('day'), today);
  to = from.plus({ days: 4 });
} else if (action === 'callback') {
  from = now;
  to = now.plus({ hours: 1 });
} else {
  return reject('Unknown action.');
}

return [{ json: { ok: 'yes', action, body, timeMin: from.toISO(), timeMax: to.toISO() } }];