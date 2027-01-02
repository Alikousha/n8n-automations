# Changelog

All notable changes to this repository. Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **ai-receptionist-dental-practice:** `practice.state` in the Settings node (for example `'NW'`) adds the extra public holidays of that state for every year, Corpus Christi and the Saxon Buß- und Bettag included. `closedDays` now only needs the practice holiday. An unknown code stops the workflow with a clear message. 1 new unit test.
- **bewerbungs-copilot:** 8 unit tests in CI for the weekly career-page check (job systems, careers link, `robots.txt`, broken pages), with fictional companies and no network.

### Changed

- **Diagrams:** `scripts/render_diagram.py` keeps a gap between neighbouring boxes. Redrawn for **bewerbungs-copilot** and **ai-receptionist-dental-practice**.
- **bewerbungs-copilot:** several rows of nodes lay on top of each other on the n8n canvas. They now have their own space; only positions changed.

### Fixed

- **e-rechnung-autopilot:** the Telegram messages always showed "€", also for invoices in USD or CHF. Approval, check results, reminders and the export now show the currency of the invoice, and the export has one sum per currency. 1 new unit test.
- **bewerbungs-copilot:** jobs whose location is only "Remote", "100% Remote" or "Home Office" were dropped as outside the region. They now go to the AI, which looks for the country in the ad text. "Remote, USA" and similar are still dropped. 1 new unit test.
- **bewerbungs-copilot:** the career-page check took the first link with "jobs" or "stellen" in it, also `mailto:jobs@…`, a style sheet or `/bestellen`, and saved it as the careers page. These are skipped now. Job lists embedded with the Greenhouse script are recognised, and a static file of a job system no longer hides the real address.

## [1.5.0] – 2026-12-31

Ready for 2027: public holidays calculated for every year, paid invoices and credit notes handled properly, and 104 unit tests in CI.

### Added

- **e-rechnung-autopilot:** status `Bezahlt` in the Google Sheet. Paid invoices get no more due-date reminders but are still exported, with 1 new unit test.
- **e-rechnung-autopilot:** two fictional credit notes (UBL and CII) in `test-invoices/`, used by 2 new unit tests from the XML to the export.
- **bewerbungs-copilot:** 8 unit tests in CI for the job filter before the AI (title, region, duplicates, limits per company and per run).
- **CI:** `validate_workflows.py` fails when a Google Sheets node writes without `cellFormat: RAW`, because a form field such as `=IMPORTXML(...)` would then run as a formula. All nine writing nodes already had it. README notes in **website-contact-form** and **ai-lead-follow-up**.

### Changed

- **ai-receptionist-dental-practice:** the nine public holidays of all German states are calculated for every year. Before, the list ended in May 2027 and later holidays would have been bookable. `closedDays` now only needs the practice holiday and the extra days of your state. 1 new unit test.
- **ai-receptionist-dental-practice:** city and dental emergency service are now in the Settings node (`practice.city`, `practice.emergencyService`) instead of the AI prompt, so another city needs only one node. 1 new unit test.
- **e-rechnung-autopilot:** `src/build.py` gives every node the same id on every build, so a rebuild only shows real changes in git. The output path is now optional.
- **Diagrams:** `scripts/render_diagram.py` draws a colour legend, shows direct Gemini requests as AI and shortens long names so they stay in the box. Redrawn for **e-rechnung-autopilot**, **instagram-keyword-bot**, **ai-lead-follow-up** and **website-contact-form**.

### Fixed

- **bewerbungs-copilot:** the job filter deleted every bracket that starts with m, w, d, f or x, not only "(m/w/d)". "Remote (Deutschland)" and "Office (Düsseldorf)" were dropped as outside the region, and "IT Administrator (Windows)" and "(M365)" at one company counted as the same job. Only real gender notes are ignored now.
- **e-rechnung-autopilot:** credit notes got warnings about a missing IBAN and due date, although the supplier is the one who pays. Both warnings now only appear for invoices.
- **e-rechnung-autopilot:** the Telegram message for a credit note said "Neue Rechnung" and "Fällig: –". It now says "Neue Gutschrift" and has no due line. 1 new unit test.

## [1.4.0] – 2026-12-28

Invoices, job scores and privacy: credit notes are booked the right way, 90 unit tests in CI, and less personal data in the n8n log.

### Added

- **ai-lead-follow-up:** `datenschutz-hinweis.md`, a German privacy template with a table of what goes to Gemini, Google Sheets, Gmail and the n8n log, and how to store less.
- **bewerbungs-copilot:** honesty guard in `src/` with 9 unit tests in CI (invented numbers, tools and job titles, honest gap sentences, one run of the full node).
- **e-rechnung-autopilot:** 10 more unit tests in CI (approval link, reminders, accounting export, credit notes).
- **CI:** [`scripts/check_test_counts.py`](scripts/check_test_counts.py) fails when the *Tests* column in the README does not match the real number of unit tests.
- **bewerbungs-copilot:** 8 unit tests in CI for the hard score rules (German level, clearance, region, experience, invented email addresses).
- **ai-receptionist-dental-practice:** *Other cities* section in the README with the extra public holidays of all 16 German states for 2027, and 1 new unit test.
- **ai-receptionist-dental-practice:** example chats (German and English) as an image in the README, with times and bookings from the real node code.

### Changed

- **website-contact-form:** successful runs are no longer kept in the n8n execution log (`saveDataSuccessExecution: none`), so less personal data is stored. Failed runs are still kept. README and privacy template updated.
- **ai-lead-follow-up:** the same: successful runs, with the lead's data and the AI answer, are no longer kept in the n8n execution log. README and privacy template updated.
- **CI:** current major versions of the GitHub actions (`checkout`, `setup-node`, `setup-python` v7) and Node 26 LTS instead of Node 20, which is end of life.

### Fixed

- **ai-receptionist-dental-practice:** the AI was always told "closed on Berlin public holidays", also after `closedDays` was changed. It now gets the real closed days of the whole booking horizon from the Settings node.
- **bewerbungs-copilot:** the honesty guard removed honest sentences with everyday words that are also product names, such as "I ran the network" (RAN) or "I work well with teams" (Teams). These names now need the exact spelling.
- **e-rechnung-autopilot:** credit notes were exported like normal expenses. They are now booked as `H` (credit) and left out of payment reminders. UBL credit notes are also recognised (type, lines, due date), which they were not before. Credit notes already in your sheet: add `· Gutschrift` to their *Format* cell.
- **bewerbungs-copilot:** a CV that says "German (fluent)" or "verhandlungssicher" without a level such as C1 counted as no German at all, so jobs that ask for B2 were capped at 30 points. These words are now read the same way as in the job ads.
- **e-rechnung-autopilot:** a supplier name or invoice number that starts with `=`, `+`, `-` or `@` could run as a formula when the export CSV is opened in Excel. It now gets a leading `'`. A currency or due date with unexpected characters can no longer shift the columns. 1 new test.

## [1.3.0] – 2026-12-24

More tested code: 61 unit tests in CI, a check that the tested code is the code you import, and a German option for the lead follow-up.

### Added

- **ai-lead-follow-up:** *Notify Reply* sends the owner one short email when a lead is auto-marked `replied`, so the answer is not missed.
- **ai-lead-follow-up:** example first replies (German and English) as an image in the README, built from the real node code.
- **ai-receptionist-dental-practice:** booking code in `src/` with 12 unit tests in CI (opening hours, holidays, lead time, double booking, free slots, callbacks).
- **ai-receptionist-dental-practice:** *Chat Limits* code in `src/` with 8 unit tests in CI (language detection, message length, limits per chat and per day).
- **ai-receptionist-dental-practice:** nightly cleanup code in `src/` with 8 unit tests in CI (only events with the demo mark are deleted, only after the time limit).
- **instagram-keyword-bot:** Code nodes in `src/` with 8 unit tests in CI (keywords, typos, loop protection, one DM per person, webhook verification).
- **website-contact-form:** `example/datenschutz-hinweis.md`, a German privacy template with a table of what the workflow stores and for how long.
- **ai-lead-follow-up:** `ownerLanguage` setting (`'en'` or `'de'`) for the emails to the owner (new lead, lead replied) and the AI summary; 1 new test.
- **CI:** [`scripts/check_builds.py`](scripts/check_builds.py) rebuilds every workflow that has a `src/build.py` and fails when the committed `workflow.json` is different, so the tested code is the code you import.
- **README:** *How the AI is checked* section with the guard code from *Parse AI*.

### Changed

- **bewerbungs-copilot:** the bot interface is now English and German only.
- **instagram-keyword-bot:** fuzzy matching and aliases now cover English and German only (new alias `LEITFADEN` → `GUIDE`).
- **e-rechnung-autopilot:** `src/build.py` now writes the same credential placeholders as the published `workflow.json`.
- **website-contact-form:** `kontakt.html` now informs about data use instead of asking for consent, to match the privacy template.

### Fixed

- **ai-receptionist-dental-practice:** the nightly cleanup missed past bookings when `deleteDemoBookingsAfterHours` was raised or n8n was off for some nights. The search window now follows the settings, with one week of reserve.
- **ai-receptionist-dental-practice:** a message such as "I am Tom Miller" was detected as German, because "am" is also a German word.
- **ai-receptionist-dental-practice:** *Check Availability* crashed when `maxSlotsPerDay` was set to 1.
- **ai-lead-follow-up:** the *Parse AI* guards now also catch prices such as `900,- €` and `EUR 900`, links without `https://` (`www.…`) and links that only start like the booking link; 1 new test.

## [1.2.0] – 2026-12-21

Smarter lead follow-up, a message log and a ready-made form for the contact workflow, and test counts in the README.

### Added

- **ai-lead-follow-up:** follow-ups stop by themselves when the lead answers. One Gmail search per daily run (Find Replies → Skip Replied) sets Status to `replied`; 7 unit tests.
- **website-contact-form:** optional *Log to Sheet* node (off by default) keeps every message as a row in Google Sheets; `sheet-header.csv`.
- **website-contact-form:** *Check Message* code in `src/` with 5 unit tests in CI.
- **website-contact-form:** ready-to-copy `example/contact.html` (honeypot, error box) and `example/thanks.html`.
- **README:** *Tests* column shows the unit tests per workflow (23 in CI).

## [1.1.0] – 2026-12-19

Three new workflows, unit tests in CI and easier imports.

### Added

| Folder | What it does | Nodes |
|---|---|---|
| [`ai-lead-follow-up/`](ai-lead-follow-up/) | First personal reply to every website lead within a minute (DE/EN), follow-ups on day 2 and 5, lead score and a Google Sheet log. Fictional painting business. | 20 |
| [`website-contact-form/`](website-contact-form/) | Plain HTML form → n8n → owner email with Reply-To set to the sender; honeypot and rate limit against spam. | 7 |
| [`jarvis-voice-assistant/`](jarvis-voice-assistant/) | Local voice assistant for a Mac (Ollama, faster-whisper, Kokoro) that reads mail, calendar and stats aloud through n8n. No cloud LLM. | – |

- **Bewerbungs-Copilot:** opt-in auto-apply (off by default) with a Telegram ✋ Stop window, daily report and reply tracking (now 70 nodes).
- **Tests:** 11 unit tests for the XRechnung/ZUGFeRD parser and 6 for the lead follow-up code nodes, run in CI on every push.
- **Diagrams:** [`scripts/render_diagram.py`](scripts/render_diagram.py) builds `docs/workflow.svg` from `workflow.json`; CI checks every workflow has one.
- **Docs:** Quick import section in every workflow README; English/German toggle and full German setup for `e-rechnung-autopilot`.
- **Community:** issue forms (bug, question, workflow request) and `CONTRIBUTING.md`.
- **Social preview:** [`.github/social-preview.png`](.github/social-preview.png) (1280×640).

### Changed

- **AI Receptionist:** the assistant introduces itself as "KI-Assistent / AI assistant" instead of "digital assistant", so users know they are talking to AI (EU AI Act transparency).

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

[1.5.0]: https://github.com/Alikousha/n8n-automations/releases/tag/v1.5.0
[1.4.0]: https://github.com/Alikousha/n8n-automations/releases/tag/v1.4.0
[1.3.0]: https://github.com/Alikousha/n8n-automations/releases/tag/v1.3.0
[1.2.0]: https://github.com/Alikousha/n8n-automations/releases/tag/v1.2.0
[1.1.0]: https://github.com/Alikousha/n8n-automations/releases/tag/v1.1.0
[1.0.0]: https://github.com/Alikousha/n8n-automations/releases/tag/v1.0.0
