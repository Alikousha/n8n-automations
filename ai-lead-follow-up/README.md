# AI Lead Follow-up

**English** · [Deutsch](#deutsch)

Every new enquiry from the website gets a personal first reply within a minute, in German or English, and polite follow-ups on day 2 and day 5 if the lead goes quiet. The owner gets a one-line summary with a score, and every lead lands in a Google Sheet. Demo business: *Malerbetrieb Kraus, Köln* (fictional painting company).

> New in this repo: built and unit-tested here, not yet run in production. Test it with your own data before going live.

## Quick import

1. Download [`workflow.json`](https://raw.githubusercontent.com/Alikousha/n8n-automations/main/ai-lead-follow-up/workflow.json) (right-click → *Save link as*).
2. n8n → **Workflows → Import from file** → select it.
3. Connect credentials: Gmail (OAuth2), Google Sheets (OAuth2), Google Gemini.
4. Edit the **Settings** node: business facts, `bookingUrl`, `ownerEmail`, `sheetUrl`. Replace `YOUR_WEBHOOK_PATH` in *New Lead*.

## Problem and result

Most small businesses answer a new enquiry hours or days later, and almost nobody follows up when the customer goes quiet. Leads that get a fast, specific answer book far more often.

This workflow:

- **Checks the lead in code:** cleans every field, validates the email, drops bots with a honeypot field, ignores the same email again within 30 days, and limits floods to 30 leads per hour.
- **Lets AI do only the language part:** Gemini detects German or English, scores the lead 1–5, picks a category and writes a short reply that shows it understood the job and asks at most two questions for a quote.
- **Checks the AI in code:** the reply must be valid JSON, 80–1500 characters, contain no price and no link except your booking link. If anything fails (or the AI is down), a safe template reply is sent instead. The lead message is treated as data, so instructions hidden in it are ignored.
- **Is transparent:** every first reply says it was written with AI and that a person reads the enquiry (EU AI Act).
- **Logs every lead** in Google Sheets and sends the owner a short note: score, category, one-sentence summary, contact data.
- **Follows up daily at 09:00:** leads still `waiting` get a friendly nudge on day 2 and a short closing message on day 5, then they are marked `closed (no reply)`. Change Status in the sheet to `replied`, `won` or `lost` and the follow-ups stop.
- **Stops by itself when the lead answers:** before each follow-up, one Gmail search looks for an email from the lead since your last message. If there is one, no follow-up goes out, Status becomes `replied` and the owner gets one short email naming the lead, so the answer is not missed. If the search fails, follow-ups run as before.
- **Safe against formulas in the form:** a value such as `=IMPORTXML(...)` is written to the sheet as plain text (`cellFormat: RAW`, checked in CI), so Google Sheets never runs it. If you export the sheet as CSV and open it in Excel, that protection is gone: look at the file in a text editor first.
- **Stores less personal data:** successful runs are not kept in the n8n execution log (workflow setting *Save successful production executions* = *Do not save*). Failed runs are kept for debugging.

## Example replies

![Two example first replies, one German and one English](docs/example-reply.png)

*Fictional leads. The AI drafts are hand-written samples; the guards, subject, signature and AI notice come from the real node code ([`src/example_reply.js`](src/example_reply.js)).*

## Architecture

```mermaid
flowchart LR
    F[Website form] -->|POST| W[New Lead]
    S[Daily 09:00] --> ST[Settings]
    W --> ST --> WT{Which trigger}
    WT -->|form| C[Check Lead<br/>clean, honeypot,<br/>duplicates, flood guard]
    C --> R{Route}
    R -->|new| OK[200 OK] --> AI[Qualify & Draft<br/>Gemini]
    R -->|spam / duplicate| IG[200 OK, nothing sent]
    R -->|invalid| BAD[400]
    AI --> P[Parse AI<br/>guards + template fallback]
    P --> M[Reply to Lead<br/>Gmail] --> L[Log Lead<br/>Sheets] --> O[Notify Owner]
    WT -->|daily| RL[Read Leads] --> D[Due Follow-ups<br/>day 2 / day 5] --> FR[Find Replies<br/>Gmail search] --> SR{Skip Replied}
    SR -->|no reply| SF[Send Follow-up] --> U[Update Lead]
    SR -->|replied| U
    SR -->|replied| NR[Notify Reply<br/>owner note]
```

## Tech

| Part | Used |
|---|---|
| Triggers | Webhook (POST, responds before the AI step), Schedule (09:00 daily) |
| Logic | 5 JavaScript Code nodes; duplicate and flood counters in workflow static data |
| AI | Basic LLM Chain + Google Gemini (`gemini-2.5-flash`), JSON output checked in code |
| Integrations | Gmail (replies, owner notes, reply search), Google Sheets (lead log, status, follow-up count) |

## Setup

1. **Google Sheet:** create a tab named `Leads` and paste [`sheet-header.csv`](sheet-header.csv) into row 1.
2. **Import** `workflow.json` and connect the three credentials.
3. **Settings node:** business name, city, services, service area, hours, `bookingUrl`, `ownerEmail`, `ownerLanguage` (`'en'` or `'de'`, for the emails you get), `sheetUrl`. Change `followUpDays` (default `[2, 5]`) if you want other steps.
4. **Activate** the workflow and copy the production URL of *New Lead*.
5. **Website form** (or any tool that can POST JSON or form data):

   ```html
   <form method="post" action="https://YOUR_N8N_DOMAIN/webhook/YOUR_WEBHOOK_PATH">
     <input name="name" required>
     <input name="email" type="email" required>
     <input name="phone">
     <input name="company">
     <textarea name="message" required></textarea>
     <input type="hidden" name="source" value="website">
     <!-- honeypot: hidden from people, filled by bots -->
     <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px">
     <button type="submit">Send</button>
   </form>
   ```

6. **Test:** send one German and one English enquiry to your own address, then the same email again (no second reply), then one with the hidden field filled (nothing sent). For the follow-up branch, set `LastContact` of a test row two days back and run *Daily 09:00* manually. Then answer that test email from the lead's address and run it again: the row turns `replied`, no follow-up is sent and the owner gets a "Lead replied" email.

7. **Privacy page:** [`datenschutz-hinweis.md`](datenschutz-hinweis.md) lists what the workflow stores and sends to Gemini, Sheets and Gmail, how to store less, and has a German template text to adapt. Not legal advice.

> Successful production runs do not appear under *Executions*. That is on purpose. To debug, use a test run in the editor, or switch *Workflow settings → Save successful production executions* back to *Save* for a short time.

> Duplicate and flood counters use workflow static data, which n8n only persists in production executions.

## Tests

The Code nodes live in [`src/`](src/) and are built into `workflow.json` by `python3 src/build.py`. Nine unit tests run them with a small mock of the n8n Code node (also in CI):

```bash
node --test ai-lead-follow-up/src/nodes.test.js
```

## Screenshots

![n8n workflow canvas](docs/workflow.svg)

*Diagram generated from `workflow.json` with `scripts/render_diagram.py`. Gold = triggers, purple = AI, blue = logic/code, green = integrations.*

---

## Deutsch

**AI Lead Follow-up** beantwortet jede neue Website-Anfrage innerhalb einer Minute persönlich, auf Deutsch oder Englisch, und fasst am Tag 2 und Tag 5 freundlich nach, wenn keine Antwort kommt. Code prüft die Anfrage (Honeypot gegen Spam, Dubletten, max. 30 Anfragen pro Stunde) und auch die KI-Antwort (keine Preise, keine fremden Links, sinnvolle Länge; sonst geht eine sichere Vorlage raus). Jede erste Antwort weist darauf hin, dass sie mit KI erstellt wurde. Alle Leads stehen in Google Sheets; der Inhaber erhält eine kurze Zusammenfassung mit Bewertung (1–5). Antwortet der Lead per E-Mail, findet eine Gmail-Suche das vor jeder Nachfass-E-Mail und setzt den Status automatisch auf `replied`; der Inhaber bekommt dazu eine kurze E-Mail. Oder Status in der Tabelle auf `won` oder `lost` setzen, dann stoppen die Nachfass-E-Mails. Mit `ownerLanguage: 'de'` im Settings-Knoten kommen die E-Mails an den Inhaber auf Deutsch.
**Technik:** n8n, JavaScript, Google Gemini, Gmail, Google Sheets.

[↑ English](#ai-lead-follow-up)
