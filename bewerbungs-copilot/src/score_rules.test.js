// Tests the hard score rules: applyRules() and the full node "Bewertung lesen" from workflow.json (fictional demo CV).
// Run: node --test bewerbungs-copilot/src/score_rules.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflow.json'), 'utf8'));
const codeOf = name => wf.nodes.find(n => n.name === name).parameters.jsCode;
const nodeCode = codeOf('Bewertung lesen');
// Everything above this line is helper functions, below it the node starts to run.
const MARK = '// ============================================================ node';
assert.equal(nodeCode.split(MARK).length, 2, 'marker found exactly once');
const { applyRules, germanLevel } = new Function(nodeCode.split(MARK)[0] + '\nreturn { applyRules, germanLevel };')();

// The demo settings; the demo candidate is a native speaker, so the tests set the German level they need.
const demo = new Function('$', '$input', codeOf('Settings').replace(/'PASTE_[A-Z_]+'/g, "'test'"))(
  () => ({ isExecuted: false }), { all: () => [{ json: {} }] })[0].json.settings;
const withGerman = level => ({ ...demo, cv: { ...demo.cv,
  de: { ...demo.cv.de, langs: `Deutsch ${level} · Englisch C1` }, en: { ...demo.cv.en, langs: `German ${level} · English C1` } } });
const ad = { source: 'Arbeitnow', title: 'IT Administrator', company: 'Beispiel Netz GmbH', text: 'Apply to jobs@example.com' };
const ai = { score: 90, germanRequired: 'unspecified', keywords: [], reasons: [], missing: [], inRegion: true, seniority: 'mid', yearsRequired: 2, lang: 'en', track: 'A' };
const rules = (extra, level = 'B2', job = {}) => applyRules({ ...ai, ...extra }, { ...ad, ...job }, withGerman(level), 'en');

test('German: enough, one level short, two or more levels short', () => {
  const { capC1, capC2 } = demo.scoring;
  for (const need of ['none', 'unspecified', 'B1', 'B2']) assert.deepEqual([rules({ germanRequired: need }).score, rules({ germanRequired: need }).germanFit], [90, 'ok'], need);
  const c1 = rules({ germanRequired: 'C1' });
  assert.deepEqual([c1.score, c1.germanFit, c1.notes], [capC1, 'knapp', ['German C1 asked (you: B2)']]);
  for (const need of ['C2', 'native']) assert.deepEqual([rules({ germanRequired: need }).score, rules({ germanRequired: need }).germanFit], [capC2, 'nein'], need);
  assert.equal(rules({ germanRequired: 'native' }, '(native)').score, 90);
});

test('a cap never raises a low score', () => {
  const a = rules({ score: 20, germanRequired: 'C1' });
  assert.deepEqual([a.score, a.notes], [20, []]);
});

test('German level from the CV: CEFR level, native speaker or plain words', () => {
  const level = text => germanLevel(withGerman(text));
  assert.deepEqual(['A2', '(telc B2)', 'C1', '(Muttersprache)', '(native)'].map(level), [1, 3, 4, 6, 6]);
  assert.deepEqual(['(verhandlungssicher)', '(fließend)', '(fluent)', '(sehr gut)', '(good)', '(Grundkenntnisse)'].map(level), [4, 4, 4, 4, 3, 1]);
  assert.equal(level('(fluent, C2)'), 4, 'the text up to the first comma counts');
  assert.equal(level(''), -1);
  assert.equal(rules({ germanRequired: 'B2' }, '(fließend)').score, 90, 'fluent German is enough for a B2 job');
});

test('clearance and citizenship stop a job, whatever the AI score is', () => {
  for (const extra of [{ clearanceRequired: true }, { nationalityRequired: true }]) {
    const a = rules({ score: 100, ...extra });
    assert.deepEqual([a.score, a.visaFit], [15, 'nein']);
  }
});

test('region and years of experience cap the score, a job link sent by the user skips the region rule', () => {
  assert.equal(rules({ inRegion: false }).score, 40);
  assert.equal(rules({ inRegion: false }, 'B2', { source: 'Telegram' }).score, 90);
  assert.equal(rules({ seniority: 'senior', yearsRequired: 6 }).score, 50);
  assert.equal(rules({ seniority: 'senior', yearsRequired: 5 }).score, 90);
});

test('a very early start costs points, the score stays between 0 and 100', () => {
  assert.equal(rules({ fastStart: true }).score, 90 - demo.scoring.fastStartMinus);
  assert.equal(rules({ score: 5, fastStart: true }).score, 0);
  assert.equal(rules({ score: 250 }).score, 100);
  assert.equal(rules({ score: 'great' }).score, 0);
});

test('an email address the AI invented is never used', () => {
  assert.deepEqual([rules({ applyEmail: 'Jobs@example.com' }).applyEmail, rules({ applyEmail: 'Jobs@example.com' }).method], ['jobs@example.com', 'email']);
  assert.deepEqual([rules({ applyEmail: 'hr@example.com' }).applyEmail, rules({ applyEmail: 'hr@example.com' }).method], ['', 'portal']);
});

test('full node: only the job that passes the rules gets a draft', () => {
  const jobs = ['Good', 'Clearance', 'Far away'].map((title, i) => ({ ...ad, title, key: 'k' + i, url: 'https://example.com/' + i }));
  const answers = [{}, { clearanceRequired: true }, { inRegion: false }].map(x => ({ ...ai, isJobAd: true, ...x }));
  const nodes = {
    'Settings': { first: () => ({ json: { settings: withGerman('B2') } }) },
    'Jobs filtern': { itemMatching: i => ({ json: { job: jobs[i], chatId: 'test' } }) },
  };
  const input = answers.map(x => ({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(x) }] } }] } }));
  const store = {};
  const out = new Function('$', '$input', '$getWorkflowStaticData', nodeCode)(name => nodes[name], { all: () => input }, () => store);
  assert.deepEqual(out.filter(o => o.json.isStatus).map(o => [o.json.Titel, o.json.Score, o.json.doWrite, o.json.Status]),
    [['Good', 90, true, 'Zur Freigabe'], ['Clearance', 15, false, 'Passt nicht'], ['Far away', 40, false, 'Passt nicht']]);
});
