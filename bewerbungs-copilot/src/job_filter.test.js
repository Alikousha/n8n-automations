// Tests the filter that runs before any AI call: the full node "Jobs filtern" from workflow.json (fictional demo Settings and jobs).
// Run: node --test bewerbungs-copilot/src/job_filter.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflow.json'), 'utf8'));
const codeOf = name => wf.nodes.find(n => n.name === name).parameters.jsCode;
const demo = new Function('$', '$input', codeOf('Settings').replace(/'PASTE_[A-Z_]+'/g, "'test'"))(
  () => ({ isExecuted: false }), { all: () => [{ json: {} }] })[0].json.settings;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const node = new AsyncFunction('$', '$input', '$getWorkflowStaticData', codeOf('Jobs filtern'));

const daysAgo = n => new Date(Date.now() - n * 86400000).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 10);
const ad = { source: 'Arbeitnow', title: 'IT Administrator', company: 'Beispiel Netz GmbH', location: 'Bonn', text: 'Fictional job ad.', url: 'https://example.com/1' };

// One run for the owner. Returns the jobs that go to the AI, the numbers for the daily report and the memory.
async function run(jobs, { store = {}, scoring = {}, search = {}, bundle = {}, http } = {}) {
  const settings = { ...demo, scoring: { ...demo.scoring, ...scoring }, search: { ...demo.search, ...search } };
  const $ = () => ({ first: () => ({ json: { settings, source: 'search' } }) });
  const input = { all: () => [{ json: { bundles: [{ chatId: 'test', jobs: jobs.map(j => ({ ...ad, ...j })), ...bundle }] } }] };
  const self = { helpers: { httpRequest: http || (() => { throw new Error('no HTTP request expected'); }) } };
  const out = await node.call(self, $, input, () => store);
  return { out, titles: out.map(o => o.json.job.title), stats: store.users.test.lastStats, store };
}
const passes = async job => (await run([job])).out.length === 1;
const why = async job => Object.keys((await run([job])).stats.dropped)[0];

test('title: needs a matching word and no excluded one', async () => {
  for (const title of ['Netzwerkadministrator (m/w/d)', 'Linux Engineer', 'KI-Spezialist']) assert.ok(await passes({ title }), title);
  assert.equal(await why({ title: 'Bäcker (m/w/d)' }), 'Titel passt nicht');
  for (const title of ['Werkstudent IT-Support', 'Ausbildung Systemadministrator', 'Head of Cloud']) assert.equal(await why({ title }), 'Titel ausgeschlossen', title);
});

test('region: a city from Settings, or remote in Germany', async () => {
  for (const location of ['Köln, NRW', 'Cologne', 'Office (Düsseldorf)', 'Remote (Deutschland)', 'Remote, Germany', '']) {
    assert.ok(await passes({ location, remote: true }), location);
  }
  for (const location of ['München', 'Remote, USA', 'London']) assert.equal(await why({ location, remote: true }), 'Ort', location);
  assert.equal(await why({ location: '', remote: false }), 'Ort');
});

test('region: "Remote" without a country goes to the AI, which reads the ad text', async () => {
  for (const location of ['Remote', 'remote', '100% Remote', 'Fully remote', 'Home Office', 'Homeoffice (100 %)', 'Remote / Home Office']) {
    assert.ok(await passes({ location }), location);
    assert.equal((await run([{ location }], { search: { acceptRemote: false } })).out.length, 0, `${location}, remote jobs switched off`);
  }
  for (const location of ['Remote, USA', 'Remote - Poland', 'Remote (worldwide)', 'Home Office, Wien']) assert.equal(await why({ location }), 'Ort', location);
  const filterOf = name => codeOf(name).match(/function prefilter[\s\S]*?\n}/)[0];
  assert.equal(filterOf('Karriereseiten prüfen'), filterOf('Jobs filtern'), 'career pages use the same filter');
  assert.ok(await passes({ location: 'München', source: 'Jobbörse BA' }), 'the Jobbörse search is already limited to the region');
});

test('excluded companies and old ads are dropped', async () => {
  const [excluded] = demo.search.excludeCompanies;
  assert.equal(await why({ company: `${excluded} GmbH` }), 'Firma ausgeschlossen');
  assert.ok(await passes({ postedAt: daysAgo(demo.search.maxAgeDays) }));
  assert.equal(await why({ postedAt: daysAgo(demo.search.maxAgeDays + 1) }), 'zu alt');
});

test('duplicates: same job from two portals counts once, also on the next day, and again after 60 days', async () => {
  const store = {};
  const twice = [{}, { title: 'IT Administrator (all genders)', company: 'Beispiel Netz', source: 'Adzuna' }];
  const first = await run(twice, { store });
  assert.deepEqual([first.out.length, first.stats.duplicates], [1, 1]);
  assert.deepEqual([(await run(twice, { store })).out.length, store.users.test.lastStats.duplicates], [0, 2]);
  for (const key of Object.keys(store.users.test.seen)) store.users.test.seen[key] = daysAgo(62);
  assert.equal((await run(twice, { store })).out.length, 1);
});

test('duplicates: only the gender note in brackets is ignored, not a product or a city', async () => {
  const same = ['(m/w/d)', '(w/m/x)', '(d/m/w)', '(männlich/weiblich/divers)', '(all genders)', '(m/w/d, Vollzeit)'];
  assert.equal((await run(same.map(x => ({ title: `IT Administrator ${x}` })))).out.length, 1);
  const different = ['(Windows)', '(M365)', '(Düsseldorf)', '(Wesseling)'];
  assert.equal((await run(different.map(x => ({ title: `IT Administrator ${x}` })), { scoring: { maxPerCompany: 9 } })).out.length, 4);
});

test('limits: best titles first, max per company, max per run; the rest waits for the next run', async () => {
  const store = {};
  const jobs = [{ title: 'IT Support' }, { title: 'Netzwerk Administrator Linux' }, { title: 'Linux Administrator' }, { title: 'IT Support', company: 'Muster Funk AG' }];
  const r = await run(jobs, { store });
  assert.deepEqual(r.titles, ['Netzwerk Administrator Linux', 'Linux Administrator', 'IT Support']);
  assert.deepEqual([r.out[2].json.job.company, r.stats.scored, r.stats.waiting], ['Muster Funk AG', 3, 1]);
  assert.deepEqual((await run(jobs, { store })).out.map(o => o.json.job.company), ['Beispiel Netz GmbH']);
  assert.deepEqual((await run(jobs, { scoring: { maxScorePerRun: 1 } })).titles, ['Netzwerk Administrator Linux']);
});

test('a link sent by the user skips every filter', async () => {
  const store = {};
  const link = { title: 'Bäcker', location: 'München', postedAt: daysAgo(300), source: 'Telegram' };
  for (let i = 0; i < 2; i++) assert.equal((await run([link], { store, bundle: { force: true } })).out.length, 1);
});

test('the full text is loaded only for jobs that passed; a failed request does not stop the run', async () => {
  const urls = [];
  const http = async o => { urls.push(o.url); if (o.url.endsWith('/broken')) throw new Error('timeout'); return { stellenangebotsBeschreibung: 'Full   text' }; };
  const ba = (id, title, company) => ({ source: 'Jobbörse BA', title, company, text: '', needsDetail: `https://example.com/${id}` });
  const { out } = await run([ba('ok', 'Linux Administrator', 'A-Netz'), ba('broken', 'IT Support', 'B-Netz'), ba('no', 'Bäcker', 'C-Brot')], { http });
  assert.deepEqual(urls, ['https://example.com/ok', 'https://example.com/broken']);
  assert.deepEqual(out.map(o => [o.json.job.text, o.json.job.detailError]), [['Full text', undefined], ['', 'timeout']]);
  assert.match(out[0].json.scoringBody.contents[0].parts[0].text, /Full text/);
});
