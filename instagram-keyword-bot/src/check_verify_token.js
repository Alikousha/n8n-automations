
const VERIFY_TOKEN = 'CHANGE_ME_VERIFY_TOKEN'; // same text you type in the Meta webhook setup
const q = $input.first().json.query || {};
const ok = q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === VERIFY_TOKEN;
return [{ json: { ok, challenge: ok ? String(q['hub.challenge']) : 'forbidden' } }];
