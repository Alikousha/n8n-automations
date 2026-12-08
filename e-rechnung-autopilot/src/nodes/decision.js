// Approve / reject link from Telegram. Checks the one-time token.
const q = $input.first().json.query || {};
const store = $getWorkflowStaticData('global');
store.tokens = store.tokens || {};
store.decided = store.decided || {};

const now = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 16);
const valid = q.id && store.tokens[q.id] && store.tokens[q.id] === q.t && (q.d === 'ok' || q.d === 'no');
if (!valid) return [{ json: { result: 'invalid', message: 'Dieser Link ist ungültig oder abgelaufen.' } }];
if (store.decided[q.id]) {
  const d = store.decided[q.id];
  return [{ json: { result: 'invalid', message: `Schon entschieden: ${d.status} am ${d.at}.` } }];
}
const status = q.d === 'ok' ? 'Freigegeben' : 'Abgelehnt';
store.decided[q.id] = { status, at: now };
return [{ json: { 'ID': q.id, 'Status': status, 'Freigabe am': now } }];
