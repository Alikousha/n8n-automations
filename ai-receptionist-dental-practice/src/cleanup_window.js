// Daily privacy cleanup: find demo bookings made by the AI.
// The window follows the Settings node: one week of reserve in case n8n was off for some nights.
const s = $json.settings;
const now = DateTime.now().setZone(s.timezone);
return [{ json: {
  timeMin: now.minus({ hours: s.deleteDemoBookingsAfterHours }).minus({ days: 7 }).toISO(),
  timeMax: now.plus({ weeks: s.maxWeeksAhead + 1 }).toISO()
} }];