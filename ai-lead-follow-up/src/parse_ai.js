// Read the AI answer (JSON), apply guards, and fall back to a safe template if anything is off.
const s = $('Settings').first().json.settings;
const lead = $('Check Lead').first().json;
const raw = String($input.first().json.text || '');

let ai = {};
try { ai = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '').trim()); } catch (e) { ai = {}; }

const language = ['de', 'en'].includes(ai.language) ? ai.language : lead.language;
const score = Math.min(5, Math.max(1, Math.round(Number(ai.score) || 3)));
const categories = ['quote', 'question', 'booking', 'complaint', 'job application', 'other'];
const category = categories.includes(ai.category) ? ai.category : 'other';
const summary = String(ai.summary || lead.message).replace(/\s+/g, ' ').slice(0, 200);

// Guards: no links except the booking link, no prices, sensible length.
let reply = String(ai.reply || '').trim();
const bare = url => url.replace(/[\/.,;:!?)\]>"'*]+$/, ''); // ignore punctuation after the link
const links = reply.match(/(?:https?:\/\/|www\.)\S+/gi) || [];
const badLink = links.some(l => bare(l) !== bare(s.bookingUrl));
const price = /\d[.,\s]*[-–—]*\s?(?:€|euro?\b)|(?:€|\beuro?\b)\s?\d/i.test(reply);
const usedAI = reply.length >= 80 && reply.length <= 1500 && !badLink && !price;

const first = lead.name.split(' ')[0];
if (!usedAI) {
  reply = language === 'de'
    ? `Hallo ${lead.name},\n\nvielen Dank für Ihre Anfrage bei ${s.business}. Wir haben Ihre Nachricht erhalten und melden uns innerhalb eines Werktags persönlich bei Ihnen.\n\nWenn Sie möchten, können Sie hier direkt einen kostenlosen Besichtigungstermin wählen: ${s.bookingUrl}`
    : `Hi ${first},\n\nthank you for contacting ${s.business}. We have received your message and will get back to you personally within one working day.\n\nIf you like, you can book a free on-site visit here: ${s.bookingUrl}`;
}
const sign = language === 'de'
  ? `\n\nViele Grüße\nIhr Team von ${s.business}\n${s.hours}\n\n—\nDiese erste Antwort wurde automatisch mit KI erstellt. Ein Mensch aus unserem Team liest Ihre Anfrage.`
  : `\n\nBest regards\nThe ${s.business} team\n${s.hours}\n\n—\nThis first reply was written automatically with AI. A person from our team reads your message.`;
const subject = language === 'de' ? `Ihre Anfrage bei ${s.business}` : `Your request to ${s.business}`;

// Short note to the owner, in the owner's language. The sheet keeps the English category names.
const by = usedAI ? 'AI' : 'template';
const categoriesDe = { quote: 'Angebot', question: 'Frage', booking: 'Termin', complaint: 'Beschwerde', 'job application': 'Bewerbung', other: 'Sonstiges' };
const note = s.ownerLanguage === 'de'
  ? { subject: `Neue Anfrage (${score}/5): ${lead.name}, ${categoriesDe[category]}`,
      text: `${summary}\n\nName: ${lead.name}\nE-Mail: ${lead.email}\nTelefon: ${lead.phone || '-'}\nQuelle: ${lead.source}\nErste Antwort: gesendet (${usedAI ? 'KI' : 'Vorlage'})\n\nNachricht:\n${lead.message}\n\nTabelle: ${s.sheetUrl}` }
  : { subject: `New lead (${score}/5): ${lead.name}, ${category}`,
      text: `${summary}\n\nName: ${lead.name}\nEmail: ${lead.email}\nPhone: ${lead.phone || '-'}\nSource: ${lead.source}\nFirst reply: sent (${by})\n\nMessage:\n${lead.message}\n\nSheet: ${s.sheetUrl}` };

const followUpDate = new Date(Date.now() + s.followUpDays[0] * 864e5).toISOString().slice(0, 10);
return [{ json: {
  ID: lead.id, Received: lead.received, Name: lead.name, Email: lead.email, Phone: lead.phone, Company: lead.company,
  Source: lead.source, Message: lead.message, Language: language, Score: score, Category: category, Summary: summary,
  Status: 'waiting', FollowUps: 0, LastContact: lead.received.slice(0, 10), NextFollowUp: followUpDate, ReplyBy: by,
  emailSubject: subject, emailText: reply + sign, ownerSubject: note.subject, ownerText: note.text,
} }];
