# E-Rechnung Autopilot

**English** · [Deutsch](#deutsch)

Automated intake, validation and approval of German supplier invoices (XRechnung, ZUGFeRD / Factur-X and plain PDF) with n8n.

Also listed in [awesome-n8n-templates](https://github.com/enescingoz/awesome-n8n-templates), a community collection of n8n workflows.

## Quick import

1. Download [`workflow.json`](https://raw.githubusercontent.com/Alikousha/n8n-automations/main/e-rechnung-autopilot/workflow.json) (right-click → *Save link as*).
2. n8n → **Workflows → Import from file** → select it.
3. Connect credentials: Telegram, Google Gemini, Gmail, Google Sheets, Google Drive (OAuth2).
4. Search the workflow for these placeholders and replace them: `PASTE_DRIVE_FOLDER_URL`, `PASTE_GOOGLE_SHEET_URL`, `PASTE_TELEGRAM_CHAT_ID`, `YOUR_N8N_DOMAIN`, `YOUR_WEBHOOK_PATH`.

Then follow [Setup](#setup) for the service-side steps and a test plan.

## Problem and result

Since 2025, German businesses must be able to receive e-invoices (E-Rechnung). In practice, invoices still arrive in mixed formats by email, and someone types the data into a spreadsheet, checks the totals, files the PDF and chases due dates.

The E-Rechnung Autopilot does this automatically:

- **Reads XRechnung (UBL and CII) and ZUGFeRD with code**, not AI: a custom XML parser plus `zlib` to extract the XML embedded in ZUGFeRD PDFs. Results are exact and cost nothing per invoice.
- **Uses AI (Gemini) only for plain PDFs** that contain no structured data, and flags them as "no e-invoice".
- **Checks every invoice:** line items vs. net total, VAT calculation, IBAN checksum, VAT ID format, invoice addressed to the right company, plausible dates, and duplicates.
- **Archives the unchanged original** in Google Drive (retention requirement) and writes one row per invoice into a Google Sheet ("Rechnungseingangsbuch").
- **Asks for approval in Telegram** with one-time, token-protected approve/reject links.
- **Reminds daily** about Skonto deadlines and due dates, and **exports a DATEV-style booking CSV** every month. Credit notes (type 381) are booked the other way round (`H`) and never reminded as payments. Supplier texts that look like spreadsheet formulas are made harmless in the CSV.
- **Knows paid invoices:** after paying, change the *Status* in the sheet from `Freigegeben` to `Bezahlt`. The reminders stop, and the invoice is still in the next export.

Result: invoice processing goes from minutes of manual typing per invoice to a single tap in Telegram, with every check documented in the sheet.

## Architecture

```mermaid
flowchart TD
    A[Gmail trigger<br/>subject contains 'Rechnung'] --> S[Settings + Route]
    B[Upload form] --> S
    W[Approval link webhook] --> S
    D[Daily 08:00] --> S
    M[Monthly / manual export] --> S

    S -->|intake| F[Split attachments]
    F --> R[Read invoice in code<br/>XRechnung UBL/CII · ZUGFeRD]
    R --> Q{Structured data found?}
    Q -->|no, plain PDF| AI[Gemini reads PDF<br/>JSON schema output]
    AI --> P[Parse AI answer]
    Q -->|yes| C[Checks: sums, VAT, IBAN,<br/>VAT ID, buyer, dates, duplicates]
    P --> C
    C --> GD[Archive original<br/>Google Drive]
    GD --> GS[Append row<br/>Google Sheet]
    GS --> TG[Telegram: approve / reject<br/>one-time token links]

    S -->|decision| V[Validate token] --> U[Update status in sheet] --> H[HTML result page]
    S -->|reminder| RS[Read sheet] --> DS[Find Skonto / due dates] --> TR[Telegram reminder]
    S -->|export| RE[Read approved invoices] --> CSV[Build DATEV-style CSV] --> TC[Telegram: send file] --> MX[Mark as exported]
```

## Tech

| Area | Used |
|---|---|
| Orchestration | n8n (self-hosted, Docker) |
| Parsing | JavaScript Code nodes: own XML parser for UBL and CII, PDF stream extraction with Node `zlib` |
| AI | Google Gemini (`gemini-3.5-flash-lite`) with a JSON response schema, only for non-structured PDFs |
| Storage | Google Sheets (invoice register), Google Drive (archive) |
| Interaction | Telegram bot (approvals, reminders, CSV export), n8n Form trigger (upload) |
| State | n8n workflow static data (duplicate index, one-time tokens) |
| Infrastructure | Linux VPS, Docker Compose, Caddy reverse proxy |

## Repository contents

| Path | What it is |
|---|---|
| `workflow.json` | Importable n8n workflow (sanitized) |
| `sheet-header.csv` | Header row for the Google Sheet (25 columns) |
| `src/` | Source of all Code nodes, the build script that generates `workflow.json`, and local tests |
| `test-invoices/` | 7 fictional files: XRechnung UBL, XRechnung CII with a sum error, ZUGFeRD, plain PDF, duplicate, and two credit notes (UBL and CII) |

Run the tests locally:

```bash
node --test src/core.test.js         # 13 unit tests (parser + checks), also run in CI
node --test src/nodes.test.js        # 14 unit tests (approval, reminders, export), also run in CI
cd src
node test_core.js ../test-invoices
node test_nodes.js ../test-invoices
python3 build.py                    # rebuild ../workflow.json from source
```

## Setup

1. **Server:** add `NODE_FUNCTION_ALLOW_BUILTIN=zlib` to the n8n container environment (needed to read ZUGFeRD in code; without it the AI reads those PDFs).
2. **Google Sheet:** create a sheet with a tab named `Rechnungen` and paste `sheet-header.csv` into row 1.
3. **Google Drive:** create an archive folder.
4. **Telegram:** create a bot with @BotFather and get your chat ID.
5. **Import** `workflow.json` into n8n and connect credentials: Telegram, Google Sheets, Google Drive, Gmail, Google Gemini.
6. **Settings node:** fill in `company`, `sheetUrl`, `driveFolderUrl`, `telegramChatId` and `decisionUrl` (the production URL of the node *Freigabe-Link*).
7. **Activate** the workflow and upload the files from `test-invoices/` through the form's production URL.

> Duplicate detection and approval tokens use workflow static data, which n8n only persists in production executions. Test with the production form URL, not with "Test workflow".

## Screenshots

![n8n workflow canvas](docs/workflow.svg)

*Diagram generated from `workflow.json`. Gold = triggers, purple = AI, blue = logic/code, green = integrations.*

---

## Deutsch

**E-Rechnung Autopilot** verarbeitet eingehende Lieferantenrechnungen automatisch: XRechnung (UBL/CII) und ZUGFeRD werden per Code ausgelesen, reine PDFs per KI (Gemini). Jede Rechnung wird geprüft (Summen, Umsatzsteuer, IBAN, USt-IdNr., Empfänger, Datum, Dubletten), das Original in Google Drive archiviert und im Rechnungseingangsbuch (Google Sheets) erfasst. Die Freigabe erfolgt per Telegram mit Einmal-Links, täglich gibt es Erinnerungen zu Skonto und Fälligkeit, monatlich einen Buchungsexport im DATEV-Stil (CSV).
**Ergebnis:** statt manueller Erfassung genügt ein Klick zur Freigabe – nachvollziehbar dokumentiert.
**Technik:** n8n, JavaScript (eigener XML-Parser, zlib), Google Gemini, Google Sheets/Drive, Telegram, Docker, Caddy.

### E-Rechnung mit n8n: Schnellimport

1. [`workflow.json`](https://raw.githubusercontent.com/Alikousha/n8n-automations/main/e-rechnung-autopilot/workflow.json) herunterladen (Rechtsklick → *Link speichern unter*).
2. n8n → **Workflows → Import from file** → Datei auswählen.
3. Zugangsdaten verbinden: Telegram, Google Gemini, Gmail, Google Sheets, Google Drive (OAuth2).
4. Platzhalter im Workflow ersetzen: `PASTE_DRIVE_FOLDER_URL`, `PASTE_GOOGLE_SHEET_URL`, `PASTE_TELEGRAM_CHAT_ID`, `YOUR_N8N_DOMAIN`, `YOUR_WEBHOOK_PATH`.

### Einrichtung

1. **Server:** `NODE_FUNCTION_ALLOW_BUILTIN=zlib` in der Umgebung des n8n-Containers setzen (damit ZUGFeRD per Code gelesen wird; ohne zlib liest die KI diese PDFs).
2. **Google Sheet:** Tabellenblatt `Rechnungen` anlegen und `sheet-header.csv` in Zeile 1 einfügen.
3. **Google Drive:** Archivordner anlegen.
4. **Telegram:** Bot über @BotFather erstellen und die Chat-ID ermitteln.
5. **Settings-Node:** `company`, `sheetUrl`, `driveFolderUrl`, `telegramChatId` und `decisionUrl` (Produktions-URL des Nodes *Freigabe-Link*) eintragen.
6. **Aktivieren** und die Dateien aus `test-invoices/` über die Produktions-URL des Formulars hochladen.

> Dublettenerkennung und Freigabe-Tokens nutzen Workflow Static Data, die n8n nur in Produktionsausführungen speichert. Bitte mit der Produktions-URL testen, nicht mit „Test workflow“.

### Was geprüft wird

Positionen gegen Nettosumme, Netto + USt = Brutto, USt-Berechnung je Steuersatz, ungewöhnliche Steuersätze, IBAN-Prüfziffer, Format der USt-IdNr., Pflichtangaben (Rechnungsnummer, Datum, Lieferant, Steuernummer/USt-IdNr., Bruttobetrag), richtiger Rechnungsempfänger, Datum in der Zukunft, Fälligkeit, Gutschriften und Dubletten. Alle Prüfungen sind mit 13 Unit-Tests abgedeckt (`node --test src/core.test.js`), Freigabe, Erinnerungen und Export mit 14 weiteren (`src/nodes.test.js`). Beide laufen auch in der CI. Gutschriften (Typ 381) werden im Export mit `H` gebucht. Nach der Zahlung den *Status* im Sheet von `Freigegeben` auf `Bezahlt` ändern: Die Erinnerungen enden, exportiert wird die Rechnung trotzdem.

[↑ English](#e-rechnung-autopilot)
