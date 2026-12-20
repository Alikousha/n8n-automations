// Runs the Check Message Code node with a small mock of the n8n Code node environment.
// Run: node --test website-contact-form/src/check_message.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'check_message.js'), 'utf8');
const node = new Function('$json', '$getWorkflowStaticData', src);
const check = (body, staticData = {}) => node({ body }, () => staticData)[0].json;
const good = { name: 'Lena Vogel', email: 'lena@example.com', company: 'Vogel GmbH', service: 'quote', message: 'Bitte ein Angebot für zwei Büroräume.' };

test('valid message goes to route 0 with the topic label', () => {
  const r = check(good);
  assert.equal(r.route, 0);
  assert.equal(r.service, 'Request a quote');
  assert.equal(r.company, 'Vogel GmbH');
});

test('honeypot filled: route 1 (thank-you page, no email)', () => {
  assert.equal(check({ ...good, website: 'http://spam.example' }).route, 1);
});

test('invalid input: route 2 (back to the form)', () => {
  for (const email of ['test@x', 'no-at-sign.de', 'a b@example.com', '']) {
    assert.equal(check({ ...good, email }).route, 2, email);
  }
  assert.equal(check({ ...good, name: '   ' }).route, 2);
  assert.equal(check({ ...good, message: 'hi' }).route, 2);
  assert.equal(check(undefined).route, 2);
});

test('cleans control characters, limits lengths, unknown topic falls back', () => {
  const r = check({ ...good, name: 'Lena\u0000\nVogel' + 'x'.repeat(200), service: 'free-iphone', message: 'Hallo\r\nZeile 2' + 'y'.repeat(5000) });
  assert.equal(r.name.length, 100);
  assert.ok(r.name.startsWith('Lena Vogel'));
  assert.equal(r.service, 'Something else');
  assert.equal(r.message.length, 4000);
  assert.ok(r.message.startsWith('Hallo\nZeile 2'));
});

test('flood guard: message 31 in the same hour goes to route 2, new hour resets', () => {
  const data = {};
  for (let i = 0; i < 30; i++) assert.equal(check(good, data).route, 0);
  assert.equal(check(good, data).route, 2);
  data.hour = '2000-01-01T00';
  assert.equal(check(good, data).route, 0);
  assert.equal(data.count, 1);
});
