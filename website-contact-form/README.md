# Website Contact Form → Email

A small, production-tested n8n workflow that replaces a contact-form plugin or a paid form service: a plain HTML form posts to n8n, code checks the message, and the owner gets a clean email with **Reply-To** set to the sender, so answering is one click.

## Quick import

1. Download [`workflow.json`](https://raw.githubusercontent.com/Alikousha/n8n-automations/main/website-contact-form/workflow.json) (right-click → *Save link as*).
2. n8n → **Workflows → Import from file** → select it.
3. Connect credentials: Gmail (OAuth2). Optional: Google Sheets (OAuth2) for the message log.
4. Search the workflow for these placeholders and replace them: `YOUR_WEBHOOK_PATH`, `YOUR_WEBSITE`, `owner@example.com`.

Then follow [Setup](#setup).

## Problem and result

Small business websites often lose messages: form plugins break on updates, form services cost money per month, and spam bots fill the inbox.

This workflow:

- **Receives the form** as a normal HTML `POST` (no JavaScript needed on the website).
- **Cleans every field** in code: strips control characters, limits lengths, validates the email format.
- **Drops spam silently** with a honeypot field: bots that fill the hidden `website` field still see the "thank you" page, but no email is sent.
- **Limits floods** to 30 messages per hour.
- **Emails the owner** with name, company, topic and message; *Reply* answers the customer directly.
- **Logs every message (optional):** enable the *Log to Sheet* node and each message becomes a row in Google Sheets (date, name, email, company, topic, message). It is off by default and never blocks the thank-you page if Sheets is down.
- **Safe against formulas in the form:** a value such as `=IMPORTXML(...)` is written to the sheet as plain text (`cellFormat: RAW`, checked in CI), so Google Sheets never runs it. If you export the sheet as CSV and open it in Excel, that protection is gone: look at the file in a text editor first.
- **Stores less personal data:** successful runs are not kept in the n8n execution log (workflow setting *Save successful production executions* = *Do not save*). Failed runs are kept, so a message is not lost when Gmail is down.
- **Redirects** the visitor to a thank-you page, or back to the form with `?error=1` if the input is invalid.

## Architecture

```mermaid
flowchart LR
    F[HTML form] -->|POST| W[Webhook]
    W --> C[Check Message<br/>clean, validate,<br/>honeypot, rate limit]
    C --> R{Route}
    R -->|ok| E[Email Owner<br/>Gmail, Reply-To = sender]
    E --> L[Log to Sheet<br/>optional, off by default]
    L --> T[303 → thanks.html]
    R -->|spam| T
    R -->|invalid| X[303 → contact.html?error=1]
```

## Tech

| Part | Used |
|---|---|
| Trigger | n8n Webhook (POST, response by node) |
| Logic | JavaScript Code node: sanitising, email check, honeypot, hourly counter in workflow static data |
| Email | Gmail node (OAuth2) |
| Log (optional) | Google Sheets node, append one row per message (disabled until you enable it) |
| Response | Respond to Webhook (303 redirects) |

## Setup

1. **Import** `workflow.json` and select your Gmail credential in *Email Owner*.
2. **Replace placeholders:** the webhook path in *Contact Form*, `owner@example.com` in *Email Owner*, and `https://YOUR_WEBSITE` in both redirect nodes.
3. **Adjust topics:** edit the `services` list in *Check Message* to match the `<select>` options on your form.
4. **Activate** the workflow and copy the production webhook URL.
5. **Website form:**

   ```html
   <form method="post" action="https://YOUR_N8N_DOMAIN/webhook/YOUR_WEBHOOK_PATH">
     <input name="name" required>
     <input name="email" type="email" required>
     <input name="company">
     <select name="service">
       <option value="quote">Request a quote</option>
       <option value="booking">Booking / appointment</option>
       <option value="support">Support question</option>
       <option value="other">Something else</option>
     </select>
     <textarea name="message" required></textarea>
     <!-- honeypot: hidden from people, filled by bots -->
     <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px">
     <button type="submit">Send</button>
   </form>
   ```

   Ready-to-copy pages: [`example/contact.html`](example/contact.html) (form with labels, honeypot and an error box for `?error=1`) and [`example/thanks.html`](example/thanks.html). Replace the webhook URL and upload both next to your site.
   German version for DACH sites: [`example/kontakt.html`](example/kontakt.html) + [`example/danke.html`](example/danke.html) (with a privacy line linking to `datenschutz.html`); point the redirect nodes to `kontakt.html?error=1` and `danke.html`.
   Privacy page: [`example/datenschutz-hinweis.md`](example/datenschutz-hinweis.md) lists what the workflow stores and where (including failed runs in the n8n execution log) and has a German template text to adapt. Not legal advice.

6. **Optional message log:** create a Google Sheet with a tab named `Messages`, paste [`sheet-header.csv`](sheet-header.csv) into row 1, open *Log to Sheet*, paste the sheet URL over `PASTE_GOOGLE_SHEET_URL`, pick your Google Sheets credential and enable the node (right-click → *Activate*, or press `D`).
7. **Test:** a normal message (email arrives, thank-you page), an invalid email such as `test@x` (back to the form with `?error=1`), and a message with the hidden field filled (thank-you page, no email).

> Successful production runs do not appear under *Executions*. That is on purpose. To debug, use a test run in the editor, or switch *Workflow settings → Save successful production executions* back to *Save* for a short time.

> The hourly counter uses workflow static data, which n8n only persists in production executions.

## Tests

The *Check Message* code lives in [`src/check_message.js`](src/check_message.js) and is copied into `workflow.json` by `python3 src/build.py`. Five unit tests cover the honeypot, invalid emails, field cleaning and the hourly flood guard (also in CI):

```bash
node --test website-contact-form/src/check_message.test.js
```

## Screenshots

![n8n workflow canvas](docs/workflow.svg)

*Diagram generated from `workflow.json`. Gold = triggers, blue = logic/code, green = integrations.*

---

## Deutsch

Ein schlankes n8n-Kontaktformular für Unternehmenswebsites: Ein normales HTML-Formular sendet an einen Webhook, Code bereinigt und prüft die Eingaben (E-Mail-Format, Honeypot gegen Spam, max. 30 Nachrichten pro Stunde), und der Inhaber erhält eine E-Mail mit Reply-To auf den Absender. Kein Plugin, kein kostenpflichtiger Formulardienst. Optional speichert der Knoten *Log to Sheet* jede Nachricht als Zeile in Google Sheets.
