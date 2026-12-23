// Runs the Code node scripts with a small mock of the n8n Code node environment.
// Run: node --test ai-lead-follow-up/src/nodes.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
function runner(staticData = {}) {
  const outputs = {};
  const $ = n => ({ get isExecuted() { return n in outputs; }, first: () => outputs[n][0], all: () => outputs[n], item: outputs[n]?.[0] });
  return {
    outputs,
    async run(name, file, input = []) {
      const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
      const $input = { all: () => input, first: () => input[0] };
      const fn = new AsyncFunction('$input', '$', '$getWorkflowStaticData', src);
      outputs[name] = await fn($input, $, () => staticData);
      return outputs[name];
    },
  };
}
const lead = body => [{ json: { body } }];
const good = { name: 'Jana Becker', email: 'Jana@Example.com', phone: '+49 000 0000000', message: 'Hallo, wir möchten unsere Wohnung (3 Zimmer) streichen lassen.' };

async function intake(body, staticData = {}) {
  const r = runner(staticData);
  r.outputs['New Lead'] = lead(body);
  await r.run('Settings', 'settings.js');
  const [c] = await r.run('Check Lead', 'check_lead.js');
  return { r, c: c.json };
}

test('Settings routes form leads to 0 and the schedule to 1', async () => {
  const r = runner();
  assert.equal((await r.run('Settings', 'settings.js'))[0].json.route, 1);
  r.outputs['New Lead'] = lead(good);
  assert.equal((await r.run('Settings', 'settings.js'))[0].json.route, 0);
});

test('Check Lead: valid German lead', async () => {
  const { c } = await intake(good);
  assert.equal(c.route, 0);
  assert.equal(c.email, 'jana@example.com');
  assert.equal(c.language, 'de');
  assert.match(c.id, /^L-\d{8}-[A-Z0-9]{5}$/);
});

test('Check Lead: honeypot, invalid email, duplicate, flood guard', async () => {
  assert.equal((await intake({ ...good, website: 'http://spam' })).c.route, 1);
  assert.equal((await intake({ ...good, email: 'test@x' })).c.route, 2);
  const data = {};
  assert.equal((await intake(good, data)).c.route, 0);
  const dup = (await intake(good, data)).c;
  assert.equal(dup.route, 1);
  assert.equal(dup.reason, 'duplicate');
  const flood = { hour: new Date().toISOString().slice(0, 13), count: 30 };
  assert.equal((await intake({ ...good, email: 'new@example.com' }, flood)).c.reason, 'rate limit');
});

async function parse(text, body = good) {
  const { r } = await intake(body);
  const [p] = await r.run('Parse AI', 'parse_ai.js', [{ json: { text } }]);
  return p.json;
}

test('Parse AI: uses a good AI reply and adds the AI notice', async () => {
  const reply = 'Hallo Jana Becker,\n\nvielen Dank für Ihre Anfrage. Sie möchten eine 3-Zimmer-Wohnung streichen lassen. Wie viele Quadratmeter sind es ungefähr? Einen kostenlosen Besichtigungstermin können Sie hier wählen: https://YOUR_WEBSITE/termin';
  const p = await parse('```json\n' + JSON.stringify({ language: 'de', score: 5, category: 'quote', summary: 'Wants a 3-room flat painted.', reply }) + '\n```');
  assert.equal(p.ReplyBy, 'AI');
  assert.equal(p.Score, 5);
  assert.equal(p.Category, 'quote');
  assert.equal(p.Status, 'waiting');
  assert.equal(p.FollowUps, 0);
  assert.match(p.emailText, /automatisch mit KI erstellt/);
  assert.equal(p.emailSubject, 'Ihre Anfrage bei Malerbetrieb Kraus');
});

test('Parse AI: falls back to the template on bad JSON, prices or foreign links', async () => {
  assert.equal((await parse('not json')).ReplyBy, 'template');
  const long = 'Hallo Jana Becker, danke für Ihre Anfrage. Das Streichen kostet etwa 900 € für die ganze Wohnung, wir kommen gern vorbei.';
  assert.equal((await parse(JSON.stringify({ language: 'de', reply: long }))).ReplyBy, 'template');
  const link = 'Hello, thank you for your request. Please send the details through our other form at https://evil.example.org/form so we can reply.';
  const p = await parse(JSON.stringify({ language: 'en', score: 9, category: 'hack', reply: link }));
  assert.equal(p.ReplyBy, 'template');
  assert.equal(p.Score, 5);
  assert.equal(p.Category, 'other');
});

test('Due Follow-ups: day 2 first follow-up, last one closes the lead, others skipped', async () => {
  const r = runner();
  await r.run('Settings', 'settings.js');
  const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const rows = [
    { ID: 'A', Name: 'Jana Becker', Email: 'a@example.com', Language: 'de', Status: 'waiting', FollowUps: 0, LastContact: day(2) },
    { ID: 'B', Name: 'Tom Hill', Email: 'b@example.com', Language: 'en', Status: 'waiting', FollowUps: 1, LastContact: day(5) },
    { ID: 'C', Name: 'Not Due', Email: 'c@example.com', Language: 'en', Status: 'waiting', FollowUps: 0, LastContact: day(1) },
    { ID: 'D', Name: 'Replied', Email: 'd@example.com', Language: 'en', Status: 'replied', FollowUps: 0, LastContact: day(9) },
    { ID: 'E', Name: 'Done', Email: 'e@example.com', Language: 'en', Status: 'waiting', FollowUps: 2, LastContact: day(9) },
  ].map(json => ({ json }));
  const out = (await r.run('Due Follow-ups', 'due_follow_ups.js', rows)).map(i => i.json);
  assert.deepEqual(out.map(o => o.ID), ['A', 'B']);
  assert.equal(out[0].Status, 'waiting');
  assert.equal(out[0].FollowUps, 1);
  assert.match(out[0].emailText, /^Hallo Jana Becker/);
  assert.equal(out[1].Status, 'closed (no reply)');
  assert.equal(out[1].NextFollowUp, '');
  assert.match(out[1].emailText, /^Hi Tom,/);
});

test('Skip Replied: a lead who answered since our last email gets no follow-up', async () => {
  const r = runner();
  await r.run('Settings', 'settings.js');
  const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const rows = [
    { ID: 'A', Name: 'Jana Becker', Email: 'A@Example.com', Language: 'de', Status: 'waiting', FollowUps: 0, LastContact: day(2) },
    { ID: 'B', Name: 'Tom Hill', Email: 'b@example.com', Language: 'en', Status: 'waiting', FollowUps: 1, LastContact: day(5) },
  ].map(json => ({ json }));
  const due = await r.run('Due Follow-ups', 'due_follow_ups.js', rows);
  const since = Math.floor(Date.parse(day(5) + 'T00:00:00Z') / 1000);
  assert.equal(due[0].json.replyQuery, `from:(a@example.com OR b@example.com) after:${since}`);

  const msgs = [
    { id: '1', From: 'Jana Becker <a@example.com>', internalDate: String(Date.now() - 864e5) },   // reply after our email
    { id: '2', From: 'Tom Hill <b@example.com>', internalDate: String(Date.now() - 9 * 864e5) }, // older than our email
  ].map(json => ({ json }));
  const out = (await r.run('Skip Replied', 'skip_replied.js', msgs)).map(i => i.json);
  assert.deepEqual(out.map(o => [o.ID, o.route, o.Status]), [['A', 1, 'replied'], ['B', 0, 'closed (no reply)']]);
  assert.equal(out[0].FollowUps, 0);
  assert.equal(out[0].LastContact, day(2));
  assert.equal(out[0].emailText, undefined);
  assert.equal(out[0].ownerLine, 'Jana Becker (a@example.com) answered your email: no follow-up sent, Status set to replied.');
  assert.equal(out[1].ownerLine, undefined);
  assert.match(out[1].emailText, /^Hi Tom,/);

  // Empty or failed Gmail search: everybody gets the follow-up
  for (const input of [[{ json: {} }], [{ json: { error: 'Gmail down' } }]]) {
    const all = (await r.run('Skip Replied', 'skip_replied.js', input)).map(i => i.json.route);
    assert.deepEqual(all, [0, 0]);
  }
});

test('Owner notes: English by default, German with ownerLanguage de', async () => {
  const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const rows = ['a', 'b'].map(x => ({ json: { ID: x, Name: x === 'a' ? 'Jana Becker' : 'Tom Hill', Email: `${x}@example.com`, Language: 'en', Status: 'waiting', FollowUps: 0, LastContact: day(2) } }));
  const msgs = ['a', 'b'].map(x => ({ json: { id: x, From: `${x}@example.com`, internalDate: String(Date.now()) } }));
  const notes = async ownerLanguage => {
    const { r } = await intake(good);
    r.outputs.Settings[0].json.settings.ownerLanguage = ownerLanguage;
    const [p] = await r.run('Parse AI', 'parse_ai.js', [{ json: { text: JSON.stringify({ language: 'de', score: 4, category: 'quote', summary: 'Kurz.' }) } }]);
    await r.run('Due Follow-ups', 'due_follow_ups.js', rows);
    const replied = await r.run('Skip Replied', 'skip_replied.js', msgs);
    return { lead: p.json, replied: replied[0].json };
  };
  for (const lang of ['en', undefined]) { // undefined: Settings from an older version of the workflow
    const { lead, replied } = await notes(lang);
    assert.equal(lead.ownerSubject, 'New lead (4/5): Jana Becker, quote');
    assert.match(lead.ownerText, /^Kurz\.\n\nName: Jana Becker\nEmail: jana@example\.com\n[^]*First reply: sent \(template\)/);
    assert.equal(replied.ownerSubject, 'Lead replied: Jana Becker, Tom Hill');
    assert.match(replied.ownerText, /Tom Hill \(b@example\.com\) answered[^]*Please answer them yourself/);
  }
  const { lead, replied } = await notes('de');
  assert.equal(lead.ownerSubject, 'Neue Anfrage (4/5): Jana Becker, Angebot');
  assert.match(lead.ownerText, /Erste Antwort: gesendet \(Vorlage\)/);
  assert.equal(lead.Category, 'quote'); // the sheet stays the same
  assert.equal(replied.ownerSubject, 'Antwort erhalten: Jana Becker, Tom Hill');
  assert.match(replied.ownerText, /hat auf Ihre E-Mail geantwortet[^]*Bitte antworten Sie selbst/);
  assert.equal(replied.Status, 'replied');
});

test('Parse AI guards: price formats and look-alike links are blocked, the booking link is not', async () => {
  const base = 'Hallo Jana Becker, vielen Dank für Ihre Anfrage zu Ihrer Wohnung mit 3 Zimmern und 75 m². Wie viele Räume sind es genau? ';
  const by = async extra => (await parse(JSON.stringify({ language: 'de', reply: base + extra }))).ReplyBy;
  for (const ok of ['', 'Termin: https://YOUR_WEBSITE/termin.', '(https://YOUR_WEBSITE/termin)', 'Mehr dazu besprechen wir gern vor Ort.']) {
    assert.equal(await by(ok), 'AI', ok);
  }
  for (const bad of ['Das kostet 900 €.', 'Das kostet 900,- €.', 'Das kostet 1.200,00 EUR.', 'Das kostet EUR 900.', 'Das kostet €900.', 'Etwa 900 Euro.',
    'Siehe www.evil.example', 'Siehe HTTPS://evil.example/x', 'https://YOUR_WEBSITE/termin.evil.example/x']) {
    assert.equal(await by(bad), 'template', bad);
  }
});
