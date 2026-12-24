// Keep only events created by the AI more than X hours ago. These get deleted.
const s = $('Settings').first().json.settings;
const limit = Date.now() - s.deleteDemoBookingsAfterHours * 3600 * 1000;
return $input.all().filter(it => {
  const e = it.json || {};
  return e.id && String(e.description || '').includes('[elAIguide-demo]') && new Date(e.created).getTime() < limit;
});