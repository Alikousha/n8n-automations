// Runs the Code nodes with a small mock of the n8n Code node environment.
// Run: node --test instagram-keyword-bot/src/keyword.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const load = file => new Function('$input', '$getWorkflowStaticData', fs.readFileSync(path.join(__dirname, file), 'utf8'));
const matchNode = load('match_keyword.js');
const verifyNode = load('check_verify_token.js');

const comment = (text, from = { id: '1001', username: 'lena.example' }, id = 'c1') => ({ field: 'comments', value: { id, text, from } });
const run = (changes, data = {}) => matchNode({ first: () => ({ json: { body: { entry: [{ changes }] } } }) }, () => data).map(i => i.json);
const keyword = text => run([comment(text)])[0]?.keyword;

test('keyword in any case and position gives a public reply and a DM', () => {
  const [r] = run([comment('Please send me the invoice guide!')]);
  assert.equal(r.commentId, 'c1');
  assert.equal(r.keyword, 'INVOICE');
  assert.match(r.publicReply, /@lena\.example/);
  assert.match(r.dm, /E-Rechnung invoice automation guide/);
});

test('aliases and plurals map to the main keyword', () => {
  for (const [text, kw] of [['prompts', 'PROMPT'], ['Agents 🔥', 'AGENT'], ['automation please', 'AUTOMATE'], ['Emails', 'EMAIL'], ['Leitfaden bitte', 'GUIDE']]) {
    assert.equal(keyword(text), kw, text);
  }
});

test('AUTOMATE is recognised with typos, accents, leetspeak, stretched and spaced letters', () => {
  for (const text of ['autmate', 'AUTOMTE', 'Autómate', '4ut0m4te', 'AUTOMAAATE!!!', 'a u t o m a t e', 'Automatisierung']) {
    assert.equal(keyword(text), 'AUTOMATE', text);
  }
});

test('normal comments and words that only contain a keyword are ignored', () => {
  for (const text of ['Great explanation', 'I love robots', 'listen to this', 'autumn vibes', '🔥🔥', '']) {
    assert.equal(keyword(text), undefined, text);
  }
});

test('no loops: own account and own public replies are skipped', () => {
  assert.equal(run([comment('AUTOMATE', { id: 'YOUR_IG_ACCOUNT_ID' })]).length, 0);
  const [r] = run([comment('GUIDE')]);
  assert.equal(run([comment(r.publicReply + ' GUIDE', { id: '2002' })]).length, 0);
});

test('one DM per person and keyword, also when Meta sends the event again', () => {
  const data = {};
  assert.equal(run([comment('BOT')], data).length, 1);
  assert.equal(run([comment('BOT')], data).length, 0);
  assert.equal(run([comment('bots', undefined, 'c2')], data).length, 0);
  assert.equal(run([comment('GUIDE', undefined, 'c3')], data).length, 1);
  assert.equal(run([comment('BOT', { id: '2002' }, 'c4')], data).length, 1);
});

test('several comments in one webhook call, other events and broken payloads', () => {
  const r = run([comment('BOT'), { field: 'likes', value: {} }, comment('GUIDE', { id: '2002' }, 'c2'), { field: 'comments' }]);
  assert.deepEqual(r.map(x => x.commentId), ['c1', 'c2']);
  assert.deepEqual(matchNode({ first: () => ({ json: {} }) }, () => ({})), []);
});

test('webhook verification returns the challenge only for the right token', () => {
  const verify = query => verifyNode({ first: () => ({ json: { query } }) })[0].json;
  const query = { 'hub.mode': 'subscribe', 'hub.verify_token': 'CHANGE_ME_VERIFY_TOKEN', 'hub.challenge': 12345 };
  assert.deepEqual(verify(query), { ok: true, challenge: '12345' });
  assert.equal(verify({ ...query, 'hub.verify_token': 'wrong' }).challenge, 'forbidden');
  assert.equal(verify(undefined).ok, false);
});
