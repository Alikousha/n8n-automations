# AI Receptionist – Dental Practice (Demo)

A 24/7 bilingual (German / English) AI chat receptionist for a **fictional** dental practice, "Zahnarztpraxis Dr. Weber, Berlin". It answers questions from the practice data only and books appointments into Google Calendar, with all booking rules enforced in code.

## Quick import

1. Download [`workflow.json`](https://raw.githubusercontent.com/Alikousha/n8n-automations/main/ai-receptionist-dental-practice/workflow.json) (right-click → *Save link as*).
2. n8n → **Workflows → Import from file** → select it.
3. Connect credentials: Google Gemini, Google Calendar (OAuth2).
4. Search the workflow for these placeholders and replace them: `CHANGE_ME_RANDOM_SECRET`, `YOUR_N8N_DOMAIN`, `YOUR_WEBHOOK_PATH`.

Then follow [Setup](#setup) for the service-side steps and a test plan.

## Problem and result

Small practices lose patients when nobody answers the phone: during treatments, at lunch, in the evening and at weekends. A simple chatbot is not enough, because it may invent prices or book impossible times.

This receptionist:

- **Answers FAQs** (hours, address, new patients, parking, prices) strictly from the practice data, and says so when it does not know.
- **Books appointments into Google Calendar:** it checks free slots, offers 2–4 options, repeats the details, and books only after the patient confirms.
- **Enforces rules in code, not only in the prompt:** opening hours, lunch break, closed afternoons, weekends, public holidays, practice holidays, minimum lead time, maximum booking horizon, appointment length, no double booking. If the AI requests an invalid time, the code refuses and returns alternatives.
- **Detects the language in code** and injects it into the prompt, because small models do not follow language rules reliably.
- **Hands over to humans:** for pain, cancellations, cost questions or complaints, it saves a colour-coded callback note in the calendar.
- **Protects the budget:** message length, messages per chat and per day are limited.
- **Protects privacy:** a nightly job deletes demo bookings older than 48 hours.

Result: patients get an answer or a booked appointment in seconds, at any hour, and the team only handles real callbacks.

## Example chats

![Two example chats, one German and one English, each ending with a booked appointment](docs/example-chat.png)

*Fictional patients. The wording of the messages is a hand-written sample; the free times, the closed day and the calendar entries come from the real node code ([`src/example_chat.js`](src/example_chat.js)).*

## Architecture

```mermaid
flowchart TD
    P[Patient · public web chat] --> CT[Chat trigger]
    CT --> S[Settings<br/>practice data, hours, rules]
    S --> L[Chat limits + language detection]
    L --> OK{Allowed?}
    OK -->|no| LM[Limit message]
    OK -->|yes| AG[AI Agent<br/>Gemini + window memory]
    AG -.tool.-> T1[Check availability]
    AG -.tool.-> T2[Book appointment]
    AG -.tool.-> T3[Request callback]

    T1 --> WH[Booking tools webhook<br/>shared secret header]
    T2 --> WH
    T3 --> WH
    WH --> V{Request valid?}
    V -->|no| RJ[Reject]
    V -->|yes| RC[Read Google Calendar]
    RC --> BR[Booking rules in code<br/>hours, holidays, lead time, overlaps]
    BR --> NX{Next step}
    NX -->|book| CA[Create appointment]
    NX -->|callback| CB[Save callback note]
    NX -->|slots| RA[Respond to AI]
    CA --> RA
    CB --> RA

    N[Every night 03:00] --> FD[Find demo bookings > 48 h] --> DD[Delete]
```

## Tech

| Area | Used |
|---|---|
| Orchestration | n8n (self-hosted), Chat trigger, AI Agent node with HTTP request tools |
| AI | Google Gemini (flash-lite) with a buffer window memory |
| Calendar | Google Calendar API (OAuth2) |
| Guardrails | JavaScript booking engine behind a webhook protected by a shared secret |
| Infrastructure | Linux VPS, Docker Compose, Caddy |

## Setup

1. **Google Cloud:** create a project, enable the Google Calendar API, create an OAuth client, and add the n8n OAuth redirect URL. Use a separate demo Google account.
2. **Import** `workflow.json` and connect credentials: Google Gemini and Google Calendar.
3. **Settings node:** set `toolUrl` to `https://YOUR_N8N_DOMAIN/webhook/YOUR_WEBHOOK_PATH/tools`, set `toolSecret` to a long random string, and adjust the practice data, opening hours, holidays and appointment types.
4. **Webhook node** *Booking Tools*: set the same path as in `toolUrl`.
5. **Activate** the workflow and open the chat URL from the *Patient Chat* node.
6. Outside Berlin, change the city, the state and the emergency service in the Settings node: see [Other cities](#other-cities).
7. Test: opening hours question, FAQ, booking on a weekday, booking on a weekend or holiday (must be refused), double booking (must be refused), and a pain message (must create a callback note).

## Other cities

The demo practice is in Berlin. For another German city, edit only the **Settings node**:

1. **`practice.state`:** the short code of your state from the table, for example `state: 'NW'` for Cologne. The code then adds the extra public holidays of this state for every year. The booking code refuses these days and tells the patient the reason. A wrong code stops the workflow with a clear message, so no holiday becomes bookable by mistake.
2. **`practice`:** set `address`, `phone`, `city` and `emergencyService` (who helps patients in pain when the practice is closed). The AI prompt reads all of them from here.
3. **`closedDays`, every year:** add your practice holiday and, if you have one, the local holiday from the notes below the table. One line per day, for example `'2027-08-15': 'Mariä Himmelfahrt / Assumption Day',`.

Nine days are holidays in every state: New Year, Good Friday, Easter Monday, 1 May, Ascension Day, Whit Monday, 3 October, 25 and 26 December. The code calculates them for every year (Easter included), so they need no entry. Open on a public holiday? Add the date with `false`, for example `'2027-10-03': false,`. Extra days in 2027:

| State | `state` | Extra public holidays 2027 |
|---|---|---|
| Baden-Württemberg | `BW` | 6 Jan, 27 May, 1 Nov |
| Bayern | `BY` | 6 Jan, 27 May, 15 Aug ¹, 1 Nov |
| Berlin | `BE` | 8 Mar |
| Brandenburg | `BB` | 31 Oct ² |
| Bremen, Hamburg, Niedersachsen, Schleswig-Holstein | `HB`, `HH`, `NI`, `SH` | 31 Oct |
| Hessen | `HE` | 27 May |
| Mecklenburg-Vorpommern | `MV` | 8 Mar, 31 Oct |
| Nordrhein-Westfalen, Rheinland-Pfalz | `NW`, `RP` | 27 May, 1 Nov |
| Saarland | `SL` | 27 May, 15 Aug, 1 Nov |
| Sachsen | `SN` | 31 Oct, 17 Nov ³ |
| Sachsen-Anhalt | `ST` | 6 Jan, 31 Oct |
| Thüringen | `TH` | 20 Sep, 31 Oct ³ |

¹ 15 Aug only in towns with a Catholic majority, so the code does not add it: put it in `closedDays` yourself. Augsburg also has 8 Aug. ² Easter Sunday and Whit Sunday are holidays too, but the practice is closed on Sundays anyway. ³ Corpus Christi (27 May) is also a holiday in some Catholic towns: add it yourself there.

In 2027, 15 Aug, 3 Oct, 31 Oct and 26 Dec are Sundays and 1 May and 25 Dec are Saturdays, so they only matter if you open at weekends.

## Tests

The booking code lives in [`src/`](src/) and is built into `workflow.json` by `python3 src/build.py`. Sixteen unit tests run it with a fixed clock and fake calendar events (also in CI): opening hours, lunch break, holidays, lead time, double booking, free slots, callbacks, the calculated holidays of 2027 and 2028, the extra holidays of all 16 states, the holiday list the AI sees, and a prompt without a fixed city. Eight more cover the public chat: language detection and the message limits per chat and per day. Another eight cover the nightly cleanup: only events with the demo mark that are older than the limit are deleted.

```bash
npm install --no-save luxon@3
node --test ai-receptionist-dental-practice/src/*.test.js
```

## Screenshots

![n8n workflow canvas](docs/workflow.svg)

*Diagram generated from `workflow.json`. Gold = triggers, purple = AI, blue = logic/code, green = integrations.*

---

## Deutsch

**KI-Rezeption für eine (fiktive) Zahnarztpraxis:** ein Web-Chat auf Deutsch und Englisch, rund um die Uhr. Er beantwortet Fragen ausschließlich aus den Praxisdaten und bucht Termine direkt in Google Kalender.
**Besonderheit:** Öffnungszeiten, Feiertage, Mindestvorlauf und Doppelbuchungen werden im Code geprüft, nicht nur im Prompt. Bei Schmerzen, Absagen oder Kostenfragen wird ein Rückruf-Eintrag im Kalender angelegt. Demo-Buchungen werden nach 48 Stunden automatisch gelöscht.
**Technik:** n8n AI Agent, Google Gemini, Google Calendar API, Webhooks, Docker, Caddy.
