// Runs the Chat Limits Code node with a small mock of the n8n Code node environment and a fixed clock.
// Needs luxon (n8n has it built in): npm install --no-save luxon@3
// Run: node --test ai-receptionist-dental-practice/src/chat_limits.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DateTime, Settings: Luxon } = require('luxon');

const setNow = iso => { const ms = DateTime.fromISO(iso, { zone: 'Europe/Berlin' }).toMillis(); Luxon.now = () => ms; };
const load = (file, ...args) => new Function(...args, fs.readFileSync(path.join(__dirname, file), 'utf8'));
const settingsNode = load('settings.js', '$input', 'DateTime');
const limitsNode = load('chat_limits.js', '$input', '$getWorkflowStaticData', 'DateTime');

// One public chat with its own memory (workflow static data). limits = overrides of the Settings node.
function newChat(limits = {}) {
  const store = {};
  return (chatInput, sessionId = 'a') => {
    const [item] = settingsNode({ all: () => [{ json: { chatInput, sessionId } }] }, DateTime);
    Object.assign(item.json.settings.limits, limits);
    return limitsNode({ first: () => item }, () => store, DateTime)[0].json;
  };
}

test.beforeEach(() => setNow('2027-01-11T09:10'));

test('detects German and English', () => {
  const say = newChat();
  assert.equal(say('Guten Tag, ich möchte einen Termin').lang, 'German');
  assert.equal(say('Hello, can I book an appointment?').lang, 'English');
  assert.equal(say('Haben Sie morgen um 10 Uhr Zeit?').lang, 'German');
});

test('"I am" counts as English, although "am" is also a German word', () => {
  assert.equal(newChat()('I am Tom Miller').lang, 'English');
  assert.equal(newChat()("I'm free Monday").lang, 'English');
  assert.equal(newChat()('Am Montag').lang, 'German');
});

test('a message without language keeps the language of that chat only', () => {
  const say = newChat();
  say('Hello, I need an appointment', 'english');
  say('Hallo, ich brauche einen Termin', 'german');
  assert.equal(say('Tom Miller', 'english').lang, 'English');
  assert.equal(say('Tom Miller', 'german').lang, 'German');
  assert.equal(say('Tom Miller', 'new').lang, 'German');
});

test('a patient can switch the language in the same chat', () => {
  const say = newChat();
  assert.equal(say('Hallo, ich brauche einen Termin').lang, 'German');
  assert.equal(say('Can we speak English please?').lang, 'English');
});

test('empty and too long messages are blocked and do not use up the budget', () => {
  const say = newChat({ messagesPerChat: 1, maxCharacters: 50 });
  assert.equal(say('   ').blocked, 'yes');
  const long = say('Hello, can you please '.repeat(5));
  assert.equal(long.blocked, 'yes');
  assert.match(long.output, /under 50 characters/);
  assert.equal(say('x'.repeat(50)).blocked, 'no');
});

test('message limit per chat: the next message gets the phone number, other chats go on', () => {
  const say = newChat({ messagesPerChat: 2 });
  assert.equal(say('Hallo', 'a').blocked, 'no');
  assert.equal(say('Hallo', 'a').blocked, 'no');
  const r = say('Hallo', 'a');
  assert.equal(r.blocked, 'yes');
  assert.match(r.output, /Nachrichtenlimit.*030 0000000/);
  assert.equal(say('Hallo', 'b').blocked, 'no');
});

test('message limit per day counts all chats and starts again at midnight in Berlin', () => {
  const say = newChat({ messagesPerDay: 2 });
  say('Hello', 'a');
  say('Hello', 'b');
  const r = say('Hello', 'c');
  assert.equal(r.blocked, 'yes');
  assert.match(r.output, /busy today.*030 0000000/);
  setNow('2027-01-11T23:59');
  assert.equal(say('Hello', 'c').blocked, 'yes');
  setNow('2027-01-12T00:00');
  assert.equal(say('Hello', 'c').blocked, 'no');
});

test('an allowed message goes on to the AI unchanged and without an answer text', () => {
  const r = newChat()('Hallo, haben Sie Parkplätze?');
  assert.equal(r.blocked, 'no');
  assert.equal(r.output, '');
  assert.equal(r.chatInput, 'Hallo, haben Sie Parkplätze?');
  assert.ok(r.practiceText && r.dateTable);
});
