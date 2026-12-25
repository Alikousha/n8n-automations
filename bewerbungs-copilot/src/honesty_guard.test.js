// Tests the honesty guard alone and inside the full node "Entwurf prüfen" from workflow.json (fictional demo CV).
// Run: node --test bewerbungs-copilot/src/honesty_guard.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflow.json'), 'utf8'));
const codeOf = name => wf.nodes.find(n => n.name === name).parameters.jsCode;
const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); // same helper as in the node
const { factsText, guardText } = new Function('clean',
  fs.readFileSync(path.join(__dirname, 'honesty_guard.js'), 'utf8') + '\nreturn { factsText, guardText };')(clean);

// The demo candidate from the Settings node.
const settings = new Function('$', '$input', codeOf('Settings').replace(/'PASTE_[A-Z_]+'/g, "'test'"))(
  () => ({ isExecuted: false }), { all: () => [{ json: {} }] })[0].json.settings;
const facts = factsText(settings);
const guard = (text, adTitle) => guardText(text, facts, [], adTitle);
const kept = (text, adTitle) => assert.deepEqual(guard(text, adTitle), { text, removed: [] });
const removed = (text, why, adTitle) => assert.deepEqual(guard(text, adTitle), { text: '', removed: [{ sentence: text, why }] });

test('confirmed facts stay, in German and English', () => {
  kept('I manage Microsoft 365 and Intune for 140 devices.');
  kept('Ich betreibe LAN, WLAN und VPN zwischen 3 Standorten.');
  kept('I automate processes with n8n and Python.');
});

test('numbers that are not in the CV are removed', () => {
  removed('I saved 40% of the support time.', '#40');
  removed('Ich betreue 1.200 Geräte.', '#1200');
});

test('tools that are not in the CV are removed', () => {
  removed('I have managed Kubernetes clusters.', 'Kubernetes');
  removed('Ich entwickle in C# und Python.', 'C#');
});

test('only the invented sentence goes, the rest of the text stays', () => {
  const r = guard('I run VPN between 3 sites. I also build Terraform modules. I document solutions in the wiki.');
  assert.equal(r.text, 'I run VPN between 3 sites. I document solutions in the wiki.');
  assert.deepEqual(r.removed.map(x => x.why), ['Terraform']);
});

test('an honest gap sentence may name a missing tool, but not a new number', () => {
  kept('Kubernetes habe ich noch nicht eingesetzt, arbeite mich aber gern ein.');
  removed('I have not yet used Azure, but 9 other clouds.', '#9');
});

test('job titles: only from the CV, or the title of the ad', () => {
  removed('As a network engineer I look after the firewall.', 'engineer');
  kept('The Network Engineer role fits my experience.', 'Network Engineer');
  removed('Als Netzwerkingenieurin betreue ich die Firewall.', 'Netzwerkingenieurin');
});

test('everyday words are not mistaken for products (ran, teams, react, exchange)', () => {
  kept('I ran the network for 120 staff.');
  kept('I work well with teams and react fast.');
  kept('I exchange ideas with colleagues.');
  removed('I build apps with React.', 'React');
  removed('I ran Exchange for the company.', 'Exchange');
});

test('abbreviations and decimals do not split a sentence', () => {
  const r = guard('Ich nutze Tools, z. B. Terraform. Ich nutze Python.');
  assert.equal(r.text, 'Ich nutze Python.');
  assert.equal(r.removed.length, 1);
});

// The whole node, with an AI answer that mixes true and invented claims.
async function draft(ai) {
  const job = { id: 'J1', key: 'k', title: 'IT Administrator', company: 'Beispiel Netz GmbH', text: 'We look for an IT administrator.' };
  const a = { lang: 'en', track: 'A', score: 80, matched: [], unmatched: [] };
  const store = {};
  const nodes = {
    'Settings': { first: () => ({ json: { settings } }) },
    'Entwurf vorbereiten': { itemMatching: () => ({ json: { job, a, chatId: 'test' } }) },
  };
  const AsyncFunction = (async () => {}).constructor;
  const run = new AsyncFunction('$', '$input', '$getWorkflowStaticData', codeOf('Entwurf prüfen'));
  const out = await run.call({ helpers: { prepareBinaryData: async b => b } }, name => nodes[name],
    { all: () => [{ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(ai) }] } }] } }] }, () => store);
  return out[0].json;
}

test('full node: invented claims never reach the letter or the CV', async () => {
  const bullets = settings.cv.en.jobs[0].bullets;
  const { html } = await draft({
    hook: 'I look after the network of a logistics company.', proofIntro: 'What I bring:',
    proofBullets: ['I manage Microsoft 365 for 120 staff.', 'I cut costs by 35% with Terraform.'],
    gap: '', extra: '', profile: 'IT administrator with 5 years of experience.', emailBody: 'Please find my application attached.', motivation: '',
    bulletOrder: {}, skillsOrder: [],
    cvBullets: { admin: ['Ran Kubernetes in 7 data centres', ...bullets.slice(1)] },
  });
  assert.match(html, /I manage Microsoft 365 for 120 staff/);
  assert.doesNotMatch(html, /Terraform|35%|Kubernetes|data centres/);
  assert.ok(html.includes(bullets[0]), 'the CV bullet falls back to the original wording');
});
