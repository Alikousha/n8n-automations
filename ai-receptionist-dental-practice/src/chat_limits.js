// Protects the public demo: message length, messages per chat, messages per day.
const store = $getWorkflowStaticData('global');
const item = $input.first().json;
const s = item.settings;
const today = DateTime.now().setZone(s.timezone).toISODate();
if (!store.usage || store.usage.date !== today) { store.usage = { date: today, total: 0, sessions: {} }; store.lang = {}; }

const sid = String(item.sessionId || 'anon');
const text = String(item.chatInput || '').trim();
// Language check in code (the small AI model does not switch language reliably).
const count = re => (text.toLowerCase().match(re) || []).length;
const deScore = count(/[äöüß]|\b(ich|und|termin|bitte|hallo|guten|zahn|zähne|ist|haben|kann|möchte|wann|einen|eine|nicht|sie|mit|(?<!\bi )am|um|uhr|ja|nein|danke|morgen|heute|woche)\b/g);
const enScore = count(/\b(i|and|appointment|please|hello|hi|can|could|would|need|want|the|is|are|my|you|when|tomorrow|today|week|yes|no|thanks|thank|book|at|on|come)\b/g);
store.lang = store.lang || {};
const lang = deScore > enScore ? 'German' : enScore > deScore ? 'English' : (store.lang[sid] || 'German');
store.lang[sid] = lang;
const de = lang === 'German';
const phone = s.practice.phone;

let blocked = null;
if (!text) {
  blocked = de ? 'Bitte schreiben Sie Ihre Frage. 😊' : 'Please type your question. 😊';
} else if (text.length > s.limits.maxCharacters) {
  blocked = de ? `Ihre Nachricht ist leider zu lang. Bitte kürzen Sie sie auf ${s.limits.maxCharacters} Zeichen.`
               : `Sorry, your message is too long. Please keep it under ${s.limits.maxCharacters} characters.`;
} else if (store.usage.total >= s.limits.messagesPerDay) {
  blocked = de ? `Der Chat ist heute leider ausgelastet. Bitte rufen Sie uns an: ${phone}.`
               : `Sorry, the chat is busy today. Please call us: ${phone}.`;
} else if ((store.usage.sessions[sid] || 0) >= s.limits.messagesPerChat) {
  blocked = de ? `Dieser Chat hat das Nachrichtenlimit erreicht. Bitte rufen Sie uns an: ${phone}.`
               : `This chat has reached its message limit. Please call us: ${phone}.`;
}

if (!blocked) {
  store.usage.total += 1;
  store.usage.sessions[sid] = (store.usage.sessions[sid] || 0) + 1;
}

return [{ json: { ...item, lang, blocked: blocked ? 'yes' : 'no', output: blocked || '' } }];