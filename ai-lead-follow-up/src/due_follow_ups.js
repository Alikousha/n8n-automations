// Daily: find leads that are still "waiting" and due for a follow-up. Returns nothing if no lead is due.
// Stop follow-ups for a lead by setting its Status in the sheet to anything else (replied, won, lost ...).
// Leads who answered by email are found automatically in the next nodes (Find Replies, Skip Replied).
const s = $('Settings').first().json.settings;
const today = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const text = {
  de: [
    (r) => `Hallo ${r.Name},\n\nich wollte kurz nachfragen, ob Sie unsere Nachricht zu Ihrer Anfrage erhalten haben. Gern kommen wir für eine kostenlose Besichtigung vorbei und erstellen Ihnen danach ein festes Angebot.\n\nTermin wählen: ${s.bookingUrl}\nOder antworten Sie einfach auf diese E-Mail.`,
    (r) => `Hallo ${r.Name},\n\nwir möchten Sie nicht mit E-Mails überhäufen, daher ist dies unsere letzte Nachricht zu Ihrer Anfrage. Wenn das Thema später wieder aktuell wird, antworten Sie einfach auf diese E-Mail. Wir helfen gern.`,
  ],
  en: [
    (r) => `Hi ${r.Name.split(' ')[0]},\n\njust checking that you got our reply to your request. We are happy to come by for a free on-site visit and send you a fixed quote afterwards.\n\nBook a time: ${s.bookingUrl}\nOr simply reply to this email.`,
    (r) => `Hi ${r.Name.split(' ')[0]},\n\nwe don't want to fill your inbox, so this is our last message about your request. If it becomes relevant again later, just reply to this email. We are happy to help.`,
  ],
};
const sign = { de: `\n\nViele Grüße\nIhr Team von ${s.business}`, en: `\n\nBest regards\nThe ${s.business} team` };

const out = [];
for (const item of $input.all()) {
  const r = item.json;
  if (String(r.Status).trim().toLowerCase() !== 'waiting' || !r.Email || !r.LastContact) continue;
  const n = Number(r.FollowUps) || 0;
  if (n >= s.followUpDays.length) continue;
  if (addDays(String(r.LastContact).slice(0, 10), s.followUpDays[n]) > today) continue;
  const lang = r.Language === 'de' ? 'de' : 'en';
  const last = n === s.followUpDays.length - 1;
  const steps = text[lang];
  out.push({ json: {
    ID: r.ID, Name: r.Name, Email: String(r.Email).trim().toLowerCase(), SentBefore: String(r.LastContact).slice(0, 10),
    emailSubject: (lang === 'de' ? 'Re: Ihre Anfrage bei ' : 'Re: Your request to ') + s.business,
    emailText: steps[Math.min(n, steps.length - 1)](r) + sign[lang],
    FollowUps: n + 1,
    LastContact: today,
    Status: last ? 'closed (no reply)' : 'waiting',
    NextFollowUp: last ? '' : addDays(today, s.followUpDays[n + 1]),
  } });
}
// One Gmail search for all due leads: messages from any of them since the oldest last contact.
if (out.length) {
  const since = out.map(i => i.json.SentBefore).sort()[0];
  const q = `from:(${out.map(i => i.json.Email).join(' OR ')}) after:${Math.floor(Date.parse(since + 'T00:00:00Z') / 1000)}`;
  for (const i of out) i.json.replyQuery = q;
}
return out;
