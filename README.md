# n8n Automations – Portfolio

[![Validate workflows](https://github.com/Alikousha/n8n-automations/actions/workflows/validate.yml/badge.svg)](https://github.com/Alikousha/n8n-automations/actions/workflows/validate.yml)

> **What's new in [v1.5.0](https://github.com/Alikousha/n8n-automations/releases/tag/v1.5.0):** 104 unit tests in CI, public holidays of all German states calculated for every year in the AI receptionist, a `Bezahlt` status and proper credit notes in the E-Rechnung Autopilot, and a job filter that no longer loses jobs in "Remote (Deutschland)". See the [changelog](CHANGELOG.md).

Production n8n workflows built and run by **Ali Kousha**, Freelance Technical Specialist (Web & AI) at [elAIguide](https://elaiguide.com).
Each open-source folder contains an importable, sanitized workflow JSON, a README with the architecture, and setup steps. One folder is a showcase only (marked below).

All of them run (or ran) in production on a self-hosted n8n instance. The design rule is the same everywhere:
**use AI only where it is needed, and let deterministic code check everything the AI produces.**

*Tests* = unit tests for the Code nodes, run by [CI](.github/workflows/validate.yml) on every push.

| Automation | Business problem | Result | Key tech | Tests |
|---|---|---|---|---|
| [E-Rechnung Autopilot](e-rechnung-autopilot/) | German supplier invoices (XRechnung, ZUGFeRD, PDF) are typed and checked by hand | Invoices read, checked (sums, VAT, IBAN, duplicates), archived and approved in Telegram; monthly DATEV-style CSV | n8n, custom XML/PDF parser in JS, Gemini (PDF fallback), Google Sheets/Drive, Telegram | ✅ 27 unit tests |
| [Bewerbungs-Copilot](bewerbungs-copilot/) | Job search across many portals takes hours per day | Daily search, honest AI scoring, tailored cover letter + CV as PDF, human approval or opt-in auto-apply with a ✋ Stop window | n8n, Bundesagentur für Arbeit API, Gemini, Gotenberg, Telegram, Gmail | ✅ 34 unit tests |
| [AI Receptionist (dental practice demo)](ai-receptionist-dental-practice/) | Practices miss calls and messages outside opening hours | 24/7 web chat in German and English that answers FAQs and books into Google Calendar, with booking rules enforced in code | n8n AI Agent, Gemini, Google Calendar, webhooks | ✅ 32 unit tests |
| [Instagram Keyword Bot](instagram-keyword-bot/) | Comments asking for a resource need a manual reply + DM | Keyword comment → public reply + one private DM within seconds, deduplicated | n8n, Meta Graph API webhooks, JavaScript | ✅ 8 unit tests |
| [Website Contact Form → Email](website-contact-form/) | Form plugins break, form services cost money, spam fills the inbox | Plain HTML form → checked in code (honeypot, rate limit, email format) → owner email with one-click reply | n8n webhook, JavaScript, Gmail | ✅ 5 unit tests |
| [AI Lead Follow-up](ai-lead-follow-up/) *(new, unit-tested, not yet in production)* | Enquiries wait hours for an answer and nobody follows up | Personal first reply in German or English within a minute, AI checked in code, follow-ups on day 2 and 5, every lead scored and logged | n8n, Gemini, JavaScript, Gmail, Google Sheets | ✅ 9 unit tests |
| [Jarvis voice assistant (Mac)](jarvis-voice-assistant/) | Owners check mail, calendar and stats in many apps every morning | Double clap or "Hey Jarvis" → spoken briefing, follow-up questions and apps opened by voice; all AI runs locally | Python, Ollama (local LLM), faster-whisper, Kokoro TTS, n8n webhooks, EventKit | – |
| [Instagram AI Community Manager](instagram-ai-community-manager/) *(showcase, not open source)* | Many DMs and comments with the same questions; "link in bio" makes people search | AI DM answers grounded in official sources, comment replies, and a keyword that DMs the guide section matching each post's caption; followers only | n8n AI Agent, Gemini, search tool, Meta Graph API, JavaScript | – |

## Use cases by industry / Anwendungsfälle nach Branche

| Industry (Branche) | Typical pain | Start with |
|---|---|---|
| **Trades** (Handwerk: Elektriker, Sanitär, Maler, Dachdecker) | Enquiries come in while the team is on site; supplier invoices pile up | [AI Lead Follow-up](ai-lead-follow-up/) (Anfragen automatisch beantworten), [E-Rechnung Autopilot](e-rechnung-autopilot/) (Eingangsrechnungen prüfen), [Website Contact Form](website-contact-form/) (Kontaktformular ohne Plugin) |
| **Practices** (Praxis: Zahnarzt, Physiotherapie, Kanzlei) | Phone rings all day; patients ask the same questions after hours | [AI Receptionist](ai-receptionist-dental-practice/) (KI-Terminbuchung 24/7), [Website Contact Form](website-contact-form/), [E-Rechnung Autopilot](e-rechnung-autopilot/) |
| **Agencies & service businesses** (Agentur, Beratung, Coaching) | Leads go cold; social comments ask for the same resource | [AI Lead Follow-up](ai-lead-follow-up/) (Lead-Nachverfolgung), [Instagram Keyword Bot](instagram-keyword-bot/) (Kommentar → DM), [Website Contact Form](website-contact-form/) |
| **Any German business** (jedes Unternehmen in Deutschland) | E-Rechnung must be received since 2025 (XRechnung, ZUGFeRD) | [E-Rechnung Autopilot](e-rechnung-autopilot/) (E-Rechnung n8n, XRechnung/ZUGFeRD einlesen) |
| **Job seekers** (Bewerber) | Hours per day on job portals | [Bewerbungs-Copilot](bewerbungs-copilot/) (Bewerbung automatisieren) |

## How the AI is checked

A prompt is a request, not a guarantee. So plain code has the last word on the parts that must not go wrong:

| Workflow | The AI does | Code decides |
|---|---|---|
| [AI Lead Follow-up](ai-lead-follow-up/) | Writes the first reply | No prices, no foreign links, sensible length; otherwise a safe template goes out |
| [AI Receptionist](ai-receptionist-dental-practice/) | Talks to the patient | Opening hours, holidays, lead time and double bookings, on every booking request |
| [E-Rechnung Autopilot](e-rechnung-autopilot/) | Reads PDFs that contain no XML | Sums, VAT, IBAN checksum and duplicates; a person approves in Telegram |
| [Bewerbungs-Copilot](bewerbungs-copilot/) | Writes the cover letter and CV | Removes numbers, tools and job titles that are not in the confirmed CV |

Example from [`parse_ai.js`](ai-lead-follow-up/src/parse_ai.js), the last step before an email goes to a customer:

```js
// Guards: no links except the booking link, no prices, sensible length.
let reply = String(ai.reply || '').trim();
const bare = url => url.replace(/[\/.,;:!?)\]>"'*]+$/, ''); // ignore punctuation after the link
const links = reply.match(/(?:https?:\/\/|www\.)\S+/gi) || [];
const badLink = links.some(l => bare(l) !== bare(s.bookingUrl));
const price = /\d[.,\s]*[-–—]*\s?(?:€|euro?\b)|(?:€|\beuro?\b)\s?\d/i.test(reply);
const usedAI = reply.length >= 80 && reply.length <= 1500 && !badLink && !price;
```

If `usedAI` is false (also when the AI is down or returns broken JSON), the customer gets a fixed template and the owner sees `template` in the log. [Unit tests](ai-lead-follow-up/src/nodes.test.js) feed the guard replies with prices, foreign links and broken JSON on every push. Pattern checks do not catch every wrong sentence, so each first reply also says that it was written with AI and that a person reads the enquiry.

## Infrastructure

```mermaid
flowchart LR
    U[Users / Webhooks] -->|HTTPS| C[Caddy reverse proxy<br/>TLS, basic auth on editor]
    C --> N[n8n<br/>Docker]
    N --> G[Gotenberg<br/>HTML → PDF, internal only]
    N --> AI[Google Gemini API]
    N --> GW[Google Workspace APIs]
    N --> T[Telegram Bot API]
    subgraph VPS [Linux VPS · Docker Compose]
        C
        N
        G
    end
```

- **Hosting:** Linux VPS (Hetzner), Docker Compose, automated backups.
- **Reverse proxy:** Caddy with automatic TLS. The n8n editor sits behind basic auth; only `/webhook/*` and `/form/*` are public.
- **Internal services:** Gotenberg runs in the same Docker network without exposed ports.
- **Secrets:** all API keys and OAuth tokens live in n8n's encrypted credential store, never in the workflow JSON.

## How to import a workflow

1. n8n → **Workflows → Import from file** → choose `workflow.json` from a folder.
2. Open each node with a red warning and connect your own credentials.
3. Open the **Settings** code node and replace every `PASTE_…` / `YOUR_…` / `CHANGE_ME_…` placeholder.
4. Save, test, then activate.

## Sanitization

Before publishing, every workflow was sanitized: credential IDs and names, webhook IDs and paths, Google Sheet/Drive IDs, Telegram chat IDs, server domain and IP, account IDs, shared secrets and personal names were replaced with placeholders. Personal data in demos is fictional (`example.com` addresses, `000` phone numbers).

---

## Deutsch

Produktive n8n-Workflows von **Ali Kousha**, Freelance Technical Specialist (Web & AI). Jeder Ordner enthält einen importierbaren, bereinigten Workflow (JSON), eine Architektur-Übersicht und eine Einrichtungsanleitung.
Grundprinzip: **KI nur dort, wo sie nötig ist – und Code prüft alles, was die KI erzeugt.**
Themen: E-Rechnung (XRechnung/ZUGFeRD), Bewerbungsautomatisierung, KI-Terminbuchung für Praxen, Lead-Nachverfolgung mit KI, Instagram-Automatisierung.
Betrieb: selbst gehostetes n8n auf einem Linux-VPS mit Docker Compose, Caddy (TLS) und Gotenberg.

## License

[MIT](LICENSE)

Exception: `instagram-ai-community-manager/` is a showcase of a client workflow. Its workflow is not published and is not covered by the MIT license (all rights reserved).
