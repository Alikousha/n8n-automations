// Builds the page behind docs/example-chat.png (open it and take a screenshot): two sample chats (DE + EN).
// Free times, the closed day and the calendar entries come from the real Settings, Check Tool Request and Booking Rules code.
// Only the wording of the messages is written by hand. All data is fictional.
// Needs luxon: npm install --no-save luxon@3
// Run: node ai-receptionist-dental-practice/src/example_chat.js [output.html]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DateTime, Settings: Luxon } = require('luxon');

// Monday 11 January 2027, 20:40 in Berlin: the practice is closed.
const clock = DateTime.fromISO('2027-01-11T20:40', { zone: 'Europe/Berlin' }).toMillis();
Luxon.now = () => clock;

const node = (file, ...args) => new Function(...args, fs.readFileSync(path.join(__dirname, file), 'utf8'));
const EVENTS = [['2027-01-14T14:00', '2027-01-14T15:00'], ['2027-01-18T08:00', '2027-01-18T09:30']]
  .map(([a, z]) => ({ json: { start: { dateTime: `${a}:00+01:00` }, end: { dateTime: `${z}:00+01:00` } } }));

// One tool call of the AI, like in the workflow.
function tool(body) {
  const [settings] = node('settings.js', '$input', 'DateTime')({ all: () => [{ json: { body, headers: {} } }] }, DateTime);
  settings.json.headers = { 'x-demo-key': settings.json.settings.toolSecret };
  const checked = node('check_tool_request.js', '$input', 'DateTime')({ first: () => settings }, DateTime);
  const out = { Settings: [settings], 'Check Tool Request': checked, 'Read Calendar': EVENTS };
  const r = node('booking_rules.js', '$', 'DateTime')(n => ({ first: () => out[n][0], all: () => out[n] }), DateTime)[0].json;
  if (!r.result.ok) throw new Error(`The booking code refused the sample: ${r.result.error}`);
  return { ...r, practice: settings.json.settings.practice };
}
const book = (appointment_type, slot, name, contact, language) =>
  tool({ action: 'book', appointment_type, start: slot.start, name, contact, language });
const bullets = (slots, lang) => slots.map(s => `• ${s[lang]}`).join('\n');

function german() {
  const { result } = tool({ action: 'availability', appointment_type: 'cleaning', date: '2027-01-14', time_of_day: 'afternoon' });
  const slots = result.freeSlots.filter(s => s.start.startsWith('2027-01-14'));
  const pick = slots[1], type = result.appointment.de;
  const done = book('cleaning', pick, 'Lena Vogel', 'lena.vogel@example.com', 'German');
  return { label: 'German chat', event: done.event, messages: [
    ['patient', 'Guten Abend, was kostet eine Zahnreinigung? Und haben Sie am Donnerstagnachmittag etwas frei?'],
    ['ai', `Guten Abend, ich bin der KI-Assistent der Praxis. Die Professionelle Zahnreinigung (PZR) kostet 95 €. Am Donnerstag sind diese Zeiten frei:\n${bullets(slots, 'de')}\nWelche Zeit passt Ihnen?`],
    ['patient', `${pick.start.slice(11)} Uhr, bitte. Lena Vogel, lena.vogel@example.com`],
    ['ai', `Ich fasse zusammen: ${type}, ${pick.de}, Lena Vogel, lena.vogel@example.com. Soll ich den Termin so verbindlich buchen?`],
    ['patient', 'Ja, gerne.'],
    ['ai', `Ihr Termin ist gebucht: ${done.result.booked.de}, ${done.practice.address}. Bitte bringen Sie Ihre Versichertenkarte mit.`],
  ] };
}

function english() {
  const { result } = tool({ action: 'availability', appointment_type: 'checkup', date: '2027-01-16' });
  if (result.requestedDay.open) throw new Error('The sample needs a closed day');
  const slots = result.freeSlots.slice(0, 3);
  const pick = slots[0], type = result.appointment.en;
  const done = book('checkup', pick, 'Tom Harris', 'tom.harris@example.com', 'English');
  return { label: 'English chat', event: done.event, messages: [
    ['patient', 'Hi, can I come in for a check-up this Saturday?'],
    ['ai', `Hello, I'm the practice's AI assistant. We are closed at the weekend, but these times are free for a check-up (${result.appointment.minutes} minutes):\n${bullets(slots, 'en')}\nWould one of these work for you?`],
    ['patient', 'The first one, please. Tom Harris, tom.harris@example.com'],
    ['ai', `Let me repeat: ${type}, ${pick.en}, Tom Harris, tom.harris@example.com. Shall I book this appointment?`],
    ['patient', 'Yes, please.'],
    ['ai', `Your appointment is booked: ${done.result.booked.en}, ${done.practice.address}. Please bring your insurance card.`],
  ] };
}

const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const time = iso => DateTime.fromISO(iso, { zone: 'Europe/Berlin' });
const card = ({ label, messages, event }) => `<section>
  <h2>${label} <span>Monday 20:40 · practice closed</span></h2>
  <article>
    <header><b>Zahnarztpraxis Dr. Weber</b><br>Termine &amp; Fragen · Appointments &amp; questions (Demo)</header>
    <div class="chat">${messages.map(([who, text]) => `<p class="${who}">${esc(text)}</p>`).join('\n')}</div>
  </article>
  <div class="event"><small>New entry in Google Calendar</small><b>${esc(event.summary)}</b><br>${time(event.start).setLocale('en').toFormat('ccc d LLL yyyy, HH:mm')}–${time(event.end).toFormat('HH:mm')}</div>
</section>`;

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Example chats</title><style>
*{box-sizing:border-box}body{margin:0;width:1280px;padding:36px;background:#111;color:#f5f1e8;font:15px/1.5 Inter,"Helvetica Neue",Arial,sans-serif}
main{display:grid;grid-template-columns:1fr 1fr;gap:28px}section{display:flex;flex-direction:column}
h2{margin:0 0 14px;font-size:20px;color:#d4a94e;display:flex;justify-content:space-between;align-items:center}
h2 span{font-size:13px;font-weight:500;border:1px solid #d4a94e;border-radius:99px;padding:3px 12px}
article{flex:1;background:#fbf9f4;color:#1c1c1c;border-radius:10px;overflow:hidden}
header{background:#0f2f2d;color:#d5e3e1;padding:14px 20px;font-size:13px}header b{font-size:17px;color:#fff}
.chat{display:flex;flex-direction:column;gap:12px;padding:20px}
p{margin:0;padding:10px 14px;border-radius:12px;max-width:84%;white-space:pre-line}
.patient{align-self:flex-end;background:#0f766e;color:#fff;border-bottom-right-radius:3px}
.ai{align-self:flex-start;background:#fff;border:1px solid #ddd6c6;border-bottom-left-radius:3px}
.event{margin-top:16px;background:#222;border-left:3px solid #d4a94e;border-radius:6px;padding:12px 16px}
.event small{display:block;color:#d4a94e;font-size:13px}
</style><main>${[german(), english()].map(card).join('\n')}</main></html>\n`;
const target = process.argv[2] || path.join(os.tmpdir(), 'example-chat.html');
fs.writeFileSync(target, html);
console.log(`wrote ${target}`);
