
// ===== SETTINGS (edit here) =====
const OWN_IG_ID = 'YOUR_IG_ACCOUNT_ID'; // your Instagram account id: ignore own comments/replies
const GIFTS = {
  DEMO:     ['Demo', 'the demo walkthrough'],
  INVOICE:  ['Invoice', 'the E-Rechnung invoice automation guide'],
  INBOX:    ['Inbox', 'the AI inbox agent checklist'],
  BETA:     ['Beta', 'the beta tester spot'],
  CALLS:    ['Calls', 'the missed-calls automation guide'],
  BOT:      ['Bot', 'the bot starter guide'],
  AGENT:    ['Agent', 'the AI agent starter guide'],
  EMAIL:    ['Email', 'the email automation templates'],
  PROMPT:   ['Prompt', 'the prompt pack'],
  LIST:     ['List', 'the automation ideas list'],
  SERVER:   ['Server', 'the n8n server setup guide'],
  GUIDE:    ['Guide', 'the free automation guide'],
  AUTOMATE: ['Automate', 'the free automation guide'],
  VIDEO:    ['Video', 'the full video walkthrough'],
};
const publicReply = (u) => `Thanks${u ? ' @' + u : ''}! Sent you a DM 📩`;
const dmText = (what) => `Hi, thanks for your comment on my Reel! You'll find ${what} in the link on my profile. Questions? Just reply here. – YOUR_NAME`;
// =================================
// Fuzzy AUTOMATE: any case, accents, typos, stretched letters, spaced letters, German
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1)); return d[a.length][b.length]; };
const looksLikeAutomate = (words, norm) => {
  if (norm.replace(/[^A-Z]/g, '').replace(/(.)\1+/g, '$1').includes('AUTOMAT')) return true;
  return words.some(w => {
    const c = w.replace(/(.)\1+/g, '$1');
    if (/^(AUTOMA|AUTMA|ATOMA|AUTOMT)/.test(c)) return true;
    return c.length >= 6 && Math.min(lev(c, 'AUTOMATE'), lev(c, 'AUTOMATION')) <= (c.length >= 8 ? 2 : 1);
  });
};
const body = $input.first().json.body || $input.first().json;
const sd = $getWorkflowStaticData('global');
sd.sent = sd.sent || {};
const out = [];
for (const entry of (body.entry || [])) {
  for (const ch of (entry.changes || [])) {
    if (ch.field !== 'comments') continue;
    const v = ch.value || {};
    const text = String(v.text || '');
    const from = v.from || {};
    if (!v.id || !from.id) continue;
    if (/^Thanks( @\S+)?! Sent you a DM/.test(text)) continue;
    if (OWN_IG_ID && String(from.id) === OWN_IG_ID) continue;
    const norm = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
      .replace(/@/g, 'A').replace(/0/g, 'O').replace(/4/g, 'A').replace(/3/g, 'E');
    const words = norm.split(/[^A-Z0-9]+/).filter(Boolean);
    const ALIAS = { AUTOMATION: 'AUTOMATE', AUTOMATIONS: 'AUTOMATE', AUTOMATED: 'AUTOMATE', LEITFADEN: 'GUIDE', GUIDES: 'GUIDE', BOTS: 'BOT', AGENTS: 'AGENT', EMAILS: 'EMAIL', PROMPTS: 'PROMPT', VIDEOS: 'VIDEO', INVOICES: 'INVOICE' };
    const kw = Object.keys(GIFTS).find(k => words.includes(k)) || words.map(w => ALIAS[w]).find(Boolean) || (looksLikeAutomate(words, norm) ? 'AUTOMATE' : undefined);
    if (!kw) continue;
    const key = from.id + ':' + kw;
    if (sd.sent[key]) continue;
    sd.sent[key] = Date.now();
    out.push({ json: { commentId: String(v.id), keyword: kw, username: from.username || '', publicReply: publicReply(from.username), dm: dmText(GIFTS[kw][1]) } });
  }
}
return out;
