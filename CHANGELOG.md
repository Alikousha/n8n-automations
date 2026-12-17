# Changelog

All notable changes to this repository. Versions follow [Semantic Versioning](https://semver.org/).

## [1.0.0] – 2026-12-17

First stable release. Four importable, sanitized n8n workflows that run (or ran) in production, plus one showcase.

### Workflows

| Folder | What it does | Nodes | Triggers |
|---|---|---|---|
| [`e-rechnung-autopilot/`](e-rechnung-autopilot/) | Reads German supplier invoices (XRechnung UBL/CII, ZUGFeRD / Factur-X, plain PDF), checks sums, VAT, IBAN and duplicates in code, archives to Google Drive, asks for approval in Telegram, exports a monthly DATEV-style CSV. Gemini is only a fallback for PDFs without XML. | 36 | Gmail, upload form, webhook, schedule |
| [`bewerbungs-copilot/`](bewerbungs-copilot/) | Multi-user Telegram job-search agent: daily search via the Bundesagentur für Arbeit API, honest AI scoring, tailored cover letter + CV as PDF (Gotenberg). Code checks every claim; nothing is sent without approval. | 63 | Telegram, schedule |
| [`ai-receptionist-dental-practice/`](ai-receptionist-dental-practice/) | 24/7 German/English chat receptionist for a fictional dental practice. Answers from practice data only and books into Google Calendar; opening hours, slot length and double bookings are enforced in code. | 31 | Chat, webhook, schedule |
| [`instagram-keyword-bot/`](instagram-keyword-bot/) | Comment with a keyword → public reply + one private DM within seconds via Meta Graph API webhooks, deduplicated. | 8 | Webhook |
| [`instagram-ai-community-manager/`](instagram-ai-community-manager/) | Showcase only (README + diagram). Not open source, not MIT. | – | – |

### How to import (3 steps)

1. n8n → **Workflows → Import from file** → choose `workflow.json` from a folder.
2. Connect your own credentials on every node with a red warning.
3. Replace every `PASTE_…` / `YOUR_…` / `CHANGE_ME_…` placeholder in the **Settings** node, test, then activate.

Each folder's README has the full setup guide.

### Quality

- CI ([`validate.yml`](.github/workflows/validate.yml)) checks on every push that each workflow is valid JSON, every connection points to an existing node, and no secrets, credential IDs or real webhook URLs leaked.
- All demo data is fictional (`example.com` addresses, `000` phone numbers).

[1.0.0]: https://github.com/Alikousha/n8n-automations/releases/tag/v1.0.0
