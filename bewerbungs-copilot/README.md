# Bewerbungs-Copilot

A multi-user Telegram job-search agent for the German job market, built with n8n. It finds jobs, scores them honestly, and writes a tailored cover letter and CV, but **nothing is sent without human approval** (or, if you opt in, a 2-hour ✋ Stop window), and **code checks every claim the AI writes**.

## Quick import

1. Download [`workflow.json`](https://raw.githubusercontent.com/Alikousha/n8n-automations/main/bewerbungs-copilot/workflow.json) (right-click → *Save link as*).
2. n8n → **Workflows → Import from file** → select it.
3. Connect credentials: Telegram, Google Gemini, Google Sheets (OAuth2); optional: Gmail, HTTP Bearer (Tavily).
4. Search the workflow for these placeholders and replace them: `PASTE_GOOGLE_SHEET_URL`, `PASTE_TELEGRAM_CHAT_ID`.

Then follow [Setup](#setup) for the service-side steps and a test plan.

## Problem and result

Searching job boards, reading ads, and adapting a CV and cover letter for each application takes hours per day. Generic AI tools speed up the writing, but they also invent skills and numbers.

The Bewerbungs-Copilot:

- **Searches daily** in the official Jobbörse of the Bundesagentur für Arbeit (REST API), Arbeitnow, the web (Tavily) and public company career feeds (Greenhouse, Lever, Personio, SmartRecruiters, Workday, Recruitee, Ashby; robots.txt respected).
- **Pre-filters and deduplicates in code**, then **scores** each job with a cheap LLM call. Hard rules in code cap the score (e.g. required German level C1/C2, security clearance).
- **Writes a cover letter and a job-specific CV** with a stronger model, in the language of the ad.
- **Honesty guard:** code compares every sentence against the confirmed CV facts and removes sentences with numbers, tools or job titles that are not in the CV. Removed CV bullets fall back to the original wording.
- **Renders PDFs** with Gotenberg (HTML → PDF) and sends them to Telegram with ✅ / ✏️ / ❌ buttons.
- **Applies only after ✅:** by email via Gmail when the ad has an email address, otherwise it prepares copy-ready answers for the portal.
- **Auto-apply (opt-in, off by default):** every hour from 08:00 to 19:00 it picks email jobs scoring 70+, at most one per company and 5 per day, and skips companies that already replied. It first sends a Telegram notice with a **✋ Stop** button, then mails the application 2 hours later unless stopped. Portal jobs stay manual; it never logs in anywhere.
- **Daily report** at 19:00 in Telegram, and Gmail replies from companies are read so they are never contacted twice.
- **Tracks everything** in Google Sheets and reminds the user to follow up after 10 days.
- **Multi-user:** each Telegram chat uploads its own CV (PDF or photo), confirms the extracted facts, and picks job types. Data export (`/export`) and deletion (`/delete_my_data`) are built in.

Result: a daily, short list of genuinely fitting jobs with ready-to-review applications, instead of hours of manual searching and writing.

## Architecture

```mermaid
flowchart TD
    T[Telegram trigger<br/>commands, CV upload, buttons] --> S[Settings + Route]
    C1[Daily 07:30] --> S
    C2[Weekly career-page sweep] --> S
    C3[Monthly new companies OSM] --> S
    C4[Daily 09:00 follow-ups] --> S

    S --> J[Job boards<br/>BA Jobbörse API · Arbeitnow]
    S --> WS[Web search · Tavily]
    S --> CP[Career pages<br/>public ATS feeds]
    J --> F[Filter + dedupe in code]
    WS --> F
    CP --> F
    F --> SC[LLM score<br/>Gemini flash-lite]
    SC --> RU[Hard rules in code<br/>language level, clearance, caps]
    RU --> WR[LLM writes letter + CV<br/>Gemini flash]
    WR --> G[Honesty guard in code<br/>drops unconfirmed claims]
    G --> P[Gotenberg<br/>HTML → PDF]
    P --> TG[Telegram: ✅ / ✏️ / ❌]
    TG -->|✅| SEND{Email in ad?}
    SEND -->|yes| GM[Gmail: send application]
    SEND -->|no| PK[Telegram: portal answer pack]
    G -.->|auto-apply opt-in, score ≥ 70| AN[Telegram: ✋ Stop notice]
    AN -.->|2 h, not stopped| GM
    GM --> SH[Google Sheet tracker<br/>Jobs + Firmen]
    PK --> SH
    SH --> FU[Follow-up reminder after 10 days]
```

## Tech

| Area | Used |
|---|---|
| Orchestration | n8n (self-hosted, Docker), ~60 nodes, shared JS core tree-shaken into each Code node at build time |
| Data sources | Bundesagentur für Arbeit Jobbörse REST API, Arbeitnow API, Tavily search API, public ATS JSON/XML feeds, OpenStreetMap Overpass API |
| AI | Google Gemini: flash-lite for scoring, flash for writing, structured JSON output (response schema) |
| Guardrails | Deterministic JavaScript fact checker against the confirmed CV facts |
| Documents | Gotenberg (Docker, internal network only) for HTML → PDF |
| Interaction | Telegram bot (EN / DE interface), Gmail |
| Storage | Google Sheets, n8n workflow static data (per-user state) |

## Repository contents

| Path | What it is |
|---|---|
| `workflow.json` | Importable n8n workflow (sanitized). The **demo build**: the CV in the Settings node belongs to a fictional candidate. |
| `sheet-header-jobs.csv` | Header row for the `Jobs` tab |
| `src/honesty_guard.js` | The honesty guard (part of the node *Entwurf prüfen*), with tests and `build.py` |
| `src/score_rules.test.js` | Tests for the hard score rules in the node *Bewertung lesen* |
| `src/job_filter.test.js` | Tests for the filter before the AI in the node *Jobs filtern* |
| `src/career_pages.test.js` | Tests for the weekly career-page check in the node *Karriereseiten prüfen* |

## Setup

1. **Gotenberg:** add a `gotenberg/gotenberg` service to the same Docker Compose network as n8n (no public ports). n8n reaches it at `http://gotenberg:3000`.
2. **Telegram:** create a bot with @BotFather; send `/start` and note your chat ID.
3. **Google Sheet:** create a sheet with tabs `Jobs` (paste `sheet-header-jobs.csv` into row 1) and `Firmen`.
4. **Import** `workflow.json` and connect credentials: Telegram, Google Gemini, Google Sheets, Gmail (optional), Tavily (HTTP bearer, optional).
5. **Settings node:** set `telegramChatId`, `sheetUrl`, search queries and locations, and replace the demo CV facts with your own.
6. **Activate** the workflow, then send `/start` to the bot, choose a language and upload a CV.

> The Jobbörse API uses its publicly documented client ID (`X-API-Key: jobboerse-jobsuche`); it is not a secret. Check the API terms before commercial use.

## Tests

The honesty guard lives in [`src/honesty_guard.js`](src/honesty_guard.js) and is copied into `workflow.json` by `python3 src/build.py`. Nine unit tests (also in CI) feed it invented numbers, tools and job titles, honest gap sentences and everyday words; one of them runs the whole node and checks that invented claims never reach the letter or the CV:

```bash
node --test bewerbungs-copilot/src/honesty_guard.test.js
node --test bewerbungs-copilot/src/score_rules.test.js
node --test bewerbungs-copilot/src/job_filter.test.js
node --test bewerbungs-copilot/src/career_pages.test.js
```

Eight more tests check the hard score rules in the node *Bewertung lesen*: German level, security clearance and citizenship, region, years of experience, and that an email address invented by the AI is never used.

Another nine run the node *Jobs filtern*, which decides what the AI sees at all: title words, region and remote jobs (a job with only "Remote" as its location goes to the AI, which looks for the country in the ad text), excluded companies, old ads, duplicates from several portals, the limits per company and per run, and links you send yourself.

The last eight run the node *Karriereseiten prüfen* against fictional company websites, without network: which job system a page uses (Personio, Greenhouse, Workday and others), finding the careers link, never opening sites that forbid it (`robots.txt`, LinkedIn and similar), and carrying on when one company's page is broken.

The guard is a pattern check for numbers, known tools and job titles. It does not catch every wrong sentence, so read each draft before you approve it.

## Screenshots

![n8n workflow canvas](docs/workflow.svg)

*Diagram generated from `workflow.json`. Gold = triggers, purple = AI, blue = logic/code, green = integrations.*

---

## Deutsch

Der **Bewerbungs-Copilot** ist ein Telegram-Agent für die Jobsuche in Deutschland. Er durchsucht täglich die Jobbörse der Bundesagentur für Arbeit, Arbeitnow, das Web und Karriereseiten, bewertet jede Stelle ehrlich (KI-Score plus feste Regeln im Code) und schreibt passende Anschreiben und Lebensläufe als PDF.
**Besonderheit:** Ein Prüfschritt im Code vergleicht jeden Satz mit den bestätigten Lebenslauf-Daten und entfernt erfundene Zahlen, Tools oder Jobtitel. Versendet wird erst nach Freigabe (✅) per Telegram, oder optional automatisch (Score ab 70, max. 5 pro Tag, 2 Stunden ✋-Stopp-Fenster).
**Technik:** n8n, Google Gemini, Gotenberg, Telegram, Gmail, Google Sheets, Docker.
