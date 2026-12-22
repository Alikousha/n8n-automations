// Builds the page behind docs/example-reply.png (open it and take a screenshot): two sample first replies (DE + EN) that run through the real
// Settings, Check Lead and Parse AI code, so guards, signature and AI notice are the real ones.
// Only the leads and the AI drafts below are written by hand. All data is fictional.
// Run: node ai-lead-follow-up/src/example_reply.js [output.html]
const fs = require('fs');
const os = require('os');
const path = require('path');

const SAMPLES = [
  {
    label: 'German enquiry',
    lead: { name: 'Jana Becker', email: 'jana.becker@example.com', message: 'Hallo, wir möchten unsere Altbauwohnung (3 Zimmer, ca. 75 m²) in Ehrenfeld streichen lassen, am liebsten Anfang März. Was brauchen Sie für ein Angebot?' },
    ai: { language: 'de', score: 5, category: 'quote', summary: '3-Zimmer-Altbauwohnung in Ehrenfeld streichen, Anfang März',
      reply: 'Hallo Jana Becker,\n\nvielen Dank für Ihre Anfrage. Ihre 3-Zimmer-Altbauwohnung in Ehrenfeld liegt in unserem Einsatzgebiet, und Innenanstriche gehören zu unseren Kernleistungen.\n\nFür ein Angebot helfen uns zwei Angaben: Sollen auch die Decken gestrichen werden? Und gibt es Risse oder alte Tapeten, die vorher weg müssen?\n\nAm schnellsten geht es mit einem kostenlosen Termin vor Ort: {booking}' },
  },
  {
    label: 'English enquiry',
    lead: { name: 'Tom Harris', email: 'tom.harris@example.com', message: 'Hi, we are moving into a small office near Cologne and need new flooring and white walls, about 60 sqm. Can you do both?' },
    ai: { language: 'en', score: 4, category: 'quote', summary: 'Office near Cologne, flooring and white walls, about 60 sqm',
      reply: 'Hi Tom,\n\nthank you for your message. Yes, we do both: flooring and interior painting, so you only need one team for your office.\n\nTwo questions for the quote: which floor would you like (for example vinyl or laminate), and when do you move in?\n\nThe quickest next step is a free on-site visit: {booking}' },
  },
];

const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
function firstReply({ lead, ai }) {
  const out = { 'New Lead': [{ json: { body: lead } }] };
  const $ = n => ({ isExecuted: n in out, first: () => out[n][0] });
  const run = (file, input) => new Function('$input', '$', '$getWorkflowStaticData', read(file))({ first: () => input }, $, () => ({}));
  out.Settings = run('settings.js');
  const s = out.Settings[0].json.settings;
  s.bookingUrl = 'https://malerbetrieb-kraus.example/termin';
  out['Check Lead'] = run('check_lead.js');
  const text = JSON.stringify({ ...ai, reply: ai.reply.replace('{booking}', s.bookingUrl) });
  const r = run('parse_ai.js', { json: { text } })[0].json;
  if (r.ReplyBy !== 'AI') throw new Error(`Sample for ${lead.name} was rejected by the Parse AI guards`);
  return { ...r, business: s.business };
}

const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const card = sample => {
  const r = firstReply(sample);
  const [body, notice] = r.emailText.split('\n\n—\n');
  return `<section>
  <h2>${sample.label} <span>Score ${r.Score}/5 · ${r.Category}</span></h2>
  <div class="lead"><b>${esc(r.Name)}</b> wrote:<br>${esc(r.Message)}</div>
  <article>
    <header><b>${esc(r.emailSubject)}</b><br>From: ${esc(r.business)}<br>To: ${esc(r.Email)}</header>
    <p>${esc(body).replace(/https:\/\/\S+/g, u => `<a>${u}</a>`)}</p>
    <footer>${esc(notice)}</footer>
  </article>
</section>`;
};

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Example first replies</title><style>
*{box-sizing:border-box}body{margin:0;width:1280px;padding:36px;background:#111;color:#f5f1e8;font:16px/1.5 Inter,"Helvetica Neue",Arial,sans-serif}
main{display:grid;grid-template-columns:1fr 1fr;gap:28px}section{display:flex;flex-direction:column}
h2{margin:0 0 14px;font-size:20px;color:#d4a94e;display:flex;justify-content:space-between;align-items:center}
h2 span{font-size:13px;font-weight:500;border:1px solid #d4a94e;border-radius:99px;padding:3px 12px}
.lead{background:#222;border-left:3px solid #d4a94e;border-radius:6px;padding:14px 16px;margin-bottom:16px;font-size:15px;min-height:122px}
article{flex:1;display:flex;flex-direction:column;background:#fbf9f4;color:#1c1c1c;border-radius:10px;padding:22px 24px}
header{border-bottom:1px solid #ddd6c6;padding-bottom:12px;font-size:14px;color:#5a5a5a}header b{font-size:18px;color:#1c1c1c}
p{white-space:pre-line;margin:16px 0}a{color:#8a6414;text-decoration:underline}
footer{margin-top:auto;border-top:1px solid #ddd6c6;padding-top:12px;font-size:13px;color:#5a5a5a}
</style><main>${SAMPLES.map(card).join('\n')}</main></html>\n`;
const target = process.argv[2] || path.join(os.tmpdir(), 'example-reply.html');
fs.writeFileSync(target, html);
console.log(`wrote ${target}`);
