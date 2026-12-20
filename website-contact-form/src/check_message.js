// Clean and check the form fields. Spam (hidden "website" field filled) is dropped silently.
const b = $json.body || {};
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

const name = clean(b.name, 100);
const email = clean(b.email, 200);
const company = clean(b.company, 150);
const message = String(b.message ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000);
const services = {
  'quote': 'Request a quote',
  'booking': 'Booking / appointment',
  'support': 'Support question',
  'partnership': 'Partnership',
  'other': 'Something else',
};
const service = services[b.service] || 'Something else';
const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

// Flood guard: at most 30 messages per hour (change the limit below) (only counts in the active workflow)
const data = $getWorkflowStaticData('global');
const hour = new Date().toISOString().slice(0, 13);
if (data.hour !== hour) { data.hour = hour; data.count = 0; }
data.count = (data.count || 0) + 1;

let route = 0; // 0 = send email, 1 = spam (pretend success), 2 = error
if (clean(b.website, 200)) route = 1;
else if (!name || !emailOk || message.length < 5) route = 2;
else if (data.count > 30) route = 2;

return [{ json: { route, name, email, company, service, message } }];
