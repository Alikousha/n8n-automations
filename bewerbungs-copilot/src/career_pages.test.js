// Tests the weekly career-page check: the full node "Karriereseiten prüfen" from workflow.json (fictional companies, no network).
// Run: node --test bewerbungs-copilot/src/career_pages.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflow.json'), 'utf8'));
const codeOf = name => wf.nodes.find(n => n.name === name).parameters.jsCode;
const settings = new Function('$', '$input', codeOf('Settings').replace(/'PASTE_[A-Z_]+'/g, "'test'"))(
  () => ({ isExecuted: false }), { all: () => [{ json: {} }] })[0].json.settings;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
// setTimeout is left undefined, so the pauses between two requests are skipped.
const node = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'setTimeout', codeOf('Karriereseiten prüfen'));

const SITE = 'https://beispiel-netz.example';
const notFound = () => Object.assign(new Error('404 - not found'), { httpCode: '404' });

// One weekly run. `web` = { url: answer }; every other address is a 404. Returns the row update of the first company, the jobs and the requests.
async function run(firm, web = {}) {
  const requests = [];
  const http = async o => {
    requests.push(o.url);
    if (!(o.url in web)) throw notFound();
    if (web[o.url] instanceof Error) throw web[o.url];
    return web[o.url];
  };
  const store = { usersVersion: 1, users: { test: { profile: { roles: [] } } } };
  const $ = () => ({ first: () => ({ json: { settings, source: 'careers' } }) });
  const rows = [].concat(firm).map(f => ({ json: { Firma: 'Beispiel Netz GmbH', Status: 'neu', ...f } }));
  const out = (await node.call({ helpers: { httpRequest: http } }, $, { all: () => rows }, () => store, undefined)).map(o => o.json);
  return { row: out.find(o => o.isFirm), jobs: out.find(o => o.doScore)?.bundles[0].jobs || [], report: out.at(-1).replyText,
    requests: requests.filter(u => !u.endsWith('/robots.txt')) };
}

const personio = `<workzag-jobs><position><id>7</id><office>Bonn</office><name><![CDATA[IT Administrator (m/w/d)]]></name>
  <jobDescriptions><jobDescription><value><![CDATA[<p>Linux &amp; VPN</p>]]></value></jobDescription></jobDescriptions></position></workzag-jobs>`;
const personioFeed = 'https://beispiel.jobs.personio.de/xml?language=de';

test('job system linked on the homepage: the feed is read and the jobs are passed on', async () => {
  const r = await run({ Website: SITE }, { [SITE]: '<a href="https://beispiel.jobs.personio.de">Jobs</a>', [personioFeed]: personio });
  assert.deepEqual([r.row.ATS, r.row['ATS-Slug'], r.row.Status, r.row.Treffer], ['personio', 'beispiel', 'aktiv', 1]);
  assert.equal(r.jobs.length, 1);
  const { title, location, url, text, company } = r.jobs[0];
  assert.deepEqual({ title, location, url, text, company }, { title: 'IT Administrator (m/w/d)', location: 'Bonn',
    url: 'https://beispiel.jobs.personio.de/job/7', text: 'Linux & VPN', company: 'Beispiel Netz GmbH' });
});

test('every job system is recognised by its usual link', async () => {
  const links = {
    'personio beispiel': 'https://beispiel.jobs.personio.com/', 'greenhouse beispiel': 'https://boards.greenhouse.io/beispiel',
    'lever beispiel': 'https://jobs.lever.co/beispiel/123', 'smartrecruiters Beispiel': 'https://careers.smartrecruiters.com/Beispiel',
    'recruitee beispiel': 'https://beispiel.recruitee.com/', 'ashby beispiel': 'https://jobs.ashbyhq.com/beispiel',
    'workday beispiel/wd3/Karriere': 'https://beispiel.wd3.myworkdayjobs.com/de-DE/Karriere', 'softgarden beispiel': 'https://beispiel.softgarden.io/',
    'join beispiel': 'https://join.com/companies/beispiel',
  };
  for (const [want, href] of Object.entries(links)) {
    const { row } = await run({ Website: SITE }, { [SITE]: `<a href="${href}">Offene Stellen</a>` });
    assert.equal(`${row.ATS} ${row['ATS-Slug']}`, want, href);
  }
});

test('embedded job lists: the Greenhouse script and a static file before the real address', async () => {
  const pages = {
    'greenhouse beispiel': '<script src="https://boards.greenhouse.io/embed/job_board/js?for=beispiel"></script>',
    'softgarden beispiel': '<script src="https://static.softgarden.io/x.js"></script><a href="https://beispiel.softgarden.io">Jobs</a>',
  };
  for (const [want, html] of Object.entries(pages)) {
    const { row } = await run({ Website: SITE }, { [SITE]: html });
    assert.equal(`${row.ATS} ${row['ATS-Slug']}`, want);
  }
});

test('no job system on the homepage: follows the careers link', async () => {
  for (const [href, next] of [['/karriere', SITE + '/karriere'], ['offene-stellen.html', SITE + '/offene-stellen.html'],
    ['//jobs.beispiel-netz.example/', 'https://jobs.beispiel-netz.example/'], ['/jobs?lang=de&amp;ort=bonn', SITE + '/jobs?lang=de&ort=bonn']]) {
    const r = await run({ Website: SITE + '/' }, { [SITE + '/']: `<a href="${href}">Karriere</a>`, [next]: 'beispiel.jobs.personio.de', [personioFeed]: personio });
    assert.deepEqual([r.row.Karriereseite, r.row.ATS, r.row.Status], [next, 'personio', 'aktiv'], href);
  }
});

test('careers link: e-mail addresses, style sheets and the order page are not career pages', async () => {
  for (const href of ['mailto:jobs@beispiel-netz.example', '/css/jobs.css?v=2', '/bestellen', '/img/karriere.jpg']) {
    const only = await run({ Website: SITE }, { [SITE]: `<a href="${href}">x</a>` });
    assert.deepEqual([only.row.Karriereseite, only.row.Status, only.requests], [undefined, 'nur Webseite', [SITE]], href);
    const both = await run({ Website: SITE }, { [SITE]: `<a href="${href}">x</a> <a href="/karriere">Karriere</a>`, [SITE + '/karriere']: 'We are hiring.' });
    assert.equal(both.row.Karriereseite, SITE + '/karriere', href);
  }
});

test('never opens pages that forbid it: LinkedIn and co., robots.txt, robots.txt not reachable', async () => {
  const linkedin = await run({ Karriereseite: 'https://www.linkedin.com/company/beispiel' });
  assert.deepEqual([linkedin.row.Status, linkedin.requests], ['manuell', []]);
  const link = await run({ Website: SITE }, { [SITE]: '<a href="https://www.xing.com/beispiel/jobs">Jobs</a>' });
  assert.deepEqual(link.requests, [SITE]);
  for (const robots of ['User-agent: *\nDisallow: /karriere', Object.assign(new Error('503'), { httpCode: '503' })]) {
    const r = await run({ Karriereseite: SITE + '/karriere' }, { [SITE + '/robots.txt']: robots, [SITE + '/karriere']: 'beispiel.jobs.personio.de' });
    assert.deepEqual([r.row.Status, r.requests], ['manuell', []]);
  }
});

test('a dead careers address falls back to the homepage', async () => {
  const r = await run({ Karriereseite: SITE + '/alt', Website: SITE }, { [SITE]: '<a href="/jobs">Jobs</a>', [SITE + '/jobs']: 'No openings.' });
  assert.deepEqual([r.row.Karriereseite, r.row.Status], [SITE + '/jobs', 'nur Webseite']);
});

test('one broken company does not stop the others, and is listed in the report', async () => {
  const r = await run([{ Firma: 'Kaputt GmbH', ATS: 'lever', 'ATS-Slug': 'kaputt' }, { ATS: 'personio', 'ATS-Slug': 'beispiel' }], { [personioFeed]: personio });
  assert.equal(r.row.Status, 'manuell');
  assert.match(r.row.Notiz, /^Fehler: 404/);
  assert.equal(r.jobs.length, 1);
});
