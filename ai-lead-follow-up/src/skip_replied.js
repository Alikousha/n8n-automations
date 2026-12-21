// Leads who answered our last email get no follow-up: their Status becomes "replied".
// Input: the messages from Find Replies (Gmail search). Empty or failed search = nobody replied.
const due = $('Due Follow-ups').all().map(i => i.json);
const messages = $input.all().map(i => i.json).filter(m => m && !m.error && (m.id || m.From || m.from));

const sender = m => String(m.From ?? m.from?.text ?? m.from?.value?.[0]?.address ?? m.from ?? '').toLowerCase();
const sentAt = m => Number(m.internalDate) || Date.parse(m.date || m.Date || '') || 0;

return due.map(lead => {
  const after = Date.parse(lead.SentBefore + 'T00:00:00Z');
  const replied = messages.some(m => {
    if (!sender(m).includes(lead.Email)) return false;
    const t = sentAt(m);
    return !t || t >= after; // no date in the result: the Gmail query already limited it by date
  });
  if (!replied) return { json: { ...lead, route: 0 } };
  return { json: {
    ID: lead.ID, Name: lead.Name, Email: lead.Email, route: 1,
    Status: 'replied', FollowUps: lead.FollowUps - 1, LastContact: lead.SentBefore, NextFollowUp: '',
    ownerLine: `${lead.Name || lead.Email} (${lead.Email}) answered your email: no follow-up sent, Status set to replied.`,
  } };
});
