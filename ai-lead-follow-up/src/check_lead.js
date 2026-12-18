// Clean and check the incoming lead. route: 0 = new lead, 1 = ignore (spam or duplicate), 2 = invalid.
const s = $('Settings').first().json.settings;
const b = $('New Lead').first().json.body || {};
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

const name = clean(b.name, 100);
const email = clean(b.email, 200).toLowerCase();
const phone = clean(b.phone, 40).replace(/[^\d+()\/\s-]/g, '');
const company = clean(b.company, 150);
const source = clean(b.source, 60) || 'website';
const message = String(b.message ?? '').replace(/\r\n/g, '\n').trim().slice(0, 3000);
const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

// Simple language guess, used if the AI step fails. The AI decides in the normal case.
const de = /[äöüß]|\b(ich|wir|und|bitte|möchte|angebot|wohnung|hallo|guten)\b/i.test(message);
const language = de ? 'de' : 'en';

const data = $getWorkflowStaticData('global');
const now = Date.now();
const hour = new Date(now).toISOString().slice(0, 13);
if (data.hour !== hour) { data.hour = hour; data.count = 0; }
data.count = (data.count || 0) + 1;
data.seen = data.seen || {};
for (const [k, t] of Object.entries(data.seen)) if (now - t > s.dedupeDays * 864e5) delete data.seen[k];

let route = 0, reason = 'new';
if (clean(b.website, 200)) { route = 1; reason = 'spam (honeypot)'; }
else if (!name || !emailOk || message.length < 10) { route = 2; reason = 'invalid'; }
else if (data.count > s.maxPerHour) { route = 2; reason = 'rate limit'; }
else if (data.seen[email]) { route = 1; reason = 'duplicate'; }
if (route === 0) data.seen[email] = now;

const id = 'L-' + new Date(now).toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
return [{ json: { route, reason, id, received: new Date(now).toISOString(), name, email, phone, company, source, message, language } }];
