"""Builds workflow.json for n8n.  python3 build.py [output file, default ../workflow.json]"""
import json, os, sys, uuid

SRC = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(SRC, '..', 'workflow.json')

def nid(key):
    """The same key always gives the same id, so a rebuild only changes what really changed."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'e-rechnung-autopilot/' + key))

def js(name, with_core=False):
    code = open(os.path.join(SRC, 'nodes', name), encoding='utf-8').read()
    if with_core:
        core = open(os.path.join(SRC, 'core.js'), encoding='utf-8').read()
        core = '\n'.join(l for l in core.split('\n') if 'EXPORT-LINE' not in l)
        code = core + '\n\n// ============================================================ node\n' + code
    return code

S = "$('Settings').first().json.settings"

def node(name, type_, ver, params, pos, **extra):
    n = {"parameters": params, "type": type_, "typeVersion": ver, "position": pos, "id": nid(name), "name": name}
    n.update(extra)
    return n

def code(name, file, pos, with_core=False):
    return node(name, "n8n-nodes-base.code", 2, {"jsCode": js(file, with_core)}, pos)

def if_yes(name, left, pos):
    return node(name, "n8n-nodes-base.if", 2.2, {
        "conditions": {
            "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
            "conditions": [{"id": nid(name + "/condition"), "leftValue": left, "rightValue": "yes",
                            "operator": {"type": "string", "operation": "equals"}}],
            "combinator": "and"},
        "options": {}}, pos)

DOC = {"__rl": True, "mode": "url", "value": "={{ " + S + ".sheetUrl }}"}
TAB = {"__rl": True, "mode": "name", "value": "={{ " + S + ".sheetTab }}"}
SHEET_CRED = {"googleSheetsOAuth2Api": {"id": "", "name": "YOUR_GOOGLE_SHEETS_CREDENTIAL"}}
TG_CRED = {"telegramApi": {"id": "", "name": "YOUR_TELEGRAM_CREDENTIAL"}}

def sheet(name, op, pos, match=None):
    p = {"operation": op, "documentId": DOC, "sheetName": TAB}
    if op in ("append", "update"):
        p["columns"] = {"mappingMode": "autoMapInputData", "value": {}, "matchingColumns": [match] if match else [], "schema": []}
        p["options"] = {"cellFormat": "RAW"}
    else:
        p["options"] = {}
    return node(name, "n8n-nodes-base.googleSheets", 4.5, p, pos, credentials=SHEET_CRED)

def tg_text(name, text, pos, buttons=None):
    p = {"chatId": "={{ " + S + ".telegramChatId }}", "text": text,
         "additionalFields": {"appendAttribution": False, "parse_mode": "HTML", "disable_web_page_preview": True}}
    if buttons:
        p["replyMarkup"] = "inlineKeyboard"
        p["inlineKeyboard"] = {"rows": [{"row": {"buttons": [
            {"text": t, "additionalFields": {"url": u}} for t, u in buttons]}}]}
    return node(name, "n8n-nodes-base.telegram", 1.2, p, pos, credentials=TG_CRED)

PAGE = """<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>E-Rechnung Autopilot</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
background:#0B0B0C;color:#F5F3EE;font-family:system-ui,sans-serif}div{text-align:center;padding:32px}
h1{font-size:44px;margin:0 0 12px}p{color:#C9A253;font-size:20px}</style></head><body><div>"""

def page(name, js_html, pos):
    # The form trigger does not allow "Respond to Webhook" nodes, so the approval link
    # answers with the "html" field of the last node (webhook option "Property Name").
    return node(name, "n8n-nodes-base.code", 2, {"jsCode":
        "const PAGE = " + json.dumps(PAGE) + ";\n"
        + js_html + "\nreturn [{ json: { html: PAGE + inner + '</div></body></html>' } }];"}, pos)

def sticky(content, pos, w, h, color):
    return node(f"Note {pos[0]}_{pos[1]}", "n8n-nodes-base.stickyNote", 1, {"content": content, "height": h, "width": w, "color": color}, pos)

nodes = [
    sticky("## E-Rechnung Autopilot\nSupplier invoices by email or upload → read (XRechnung UBL/CII + ZUGFeRD by code, plain PDF by AI) → hard checks → archive original → register in Google Sheets → approve in Telegram.\n\nDaily 08:00: Skonto and due-date reminders. 1st of the month: DATEV-style booking CSV.\n\n**Edit only the node `Settings`.** Setup: SETUP.md", [-960, -320], 520, 260, 6),
    sticky("### 1 · Intake", [-240, -120], 2180, 380, 7),
    sticky("### 2 · Approve / reject link (from Telegram)", [-240, 300], 940, 360, 7),
    sticky("### 3 · Daily reminders", [-240, 680], 700, 200, 7),
    sticky("### 4 · Accounting export", [-240, 900], 1140, 220, 7),

    node("Gmail: Neue Rechnung", "n8n-nodes-base.gmailTrigger", 1.2, {
        "pollTimes": {"item": [{"mode": "everyMinute"}]},
        "simple": False,
        "filters": {"q": "subject:(Rechnung OR Rechnungen) has:attachment (filename:pdf OR filename:xml)"},
        "options": {"downloadAttachments": True, "dataPropertyAttachmentsPrefixName": "attachment_"}},
        [-900, 0], credentials={"gmailOAuth2": {"id": "", "name": "YOUR_GMAIL_CREDENTIAL"}}),
    node("Upload-Formular", "n8n-nodes-base.formTrigger", 2.2, {
        "formTitle": "Rechnung hochladen",
        "formDescription": "PDF, ZUGFeRD oder XRechnung (XML). Das Ergebnis kommt per Telegram.",
        "formFields": {"values": [{"fieldLabel": "Rechnung", "fieldType": "file", "multipleFiles": True,
                                   "acceptFileTypes": ".pdf,.xml", "requiredField": True}]},
        "options": {"respondWithOptions": {"values": {"formSubmittedText": "Danke! Die Rechnung wird geprüft – das Ergebnis kommt per Telegram."}}}},
        [-900, 180], webhookId=nid("Upload-Formular/webhook")),
    node("Freigabe-Link", "n8n-nodes-base.webhook", 2, {
        "httpMethod": "GET", "path": "YOUR_WEBHOOK_PATH-approval", "responseMode": "lastNode", "responseData": "firstEntryJson",
        "options": {"responsePropertyName": "html", "responseContentType": "text/html; charset=utf-8"}},
        [-900, 480], webhookId=nid("Freigabe-Link/webhook")),
    node("Täglich 08:00", "n8n-nodes-base.scheduleTrigger", 1.2, {"rule": {"interval": [{"triggerAtHour": 8}]}}, [-900, 720]),
    node("Monatlicher Export", "n8n-nodes-base.scheduleTrigger", 1.2,
         {"rule": {"interval": [{"field": "months", "triggerAtDayOfMonth": 1, "triggerAtHour": 7}]}}, [-900, 900]),
    node("Export jetzt starten", "n8n-nodes-base.manualTrigger", 1, {}, [-900, 1060]),

    code("Settings", "settings.js", [-660, 520]),
    node("Route", "n8n-nodes-base.switch", 3.2, {
        "mode": "expression", "numberOutputs": 4,
        "output": "={{ { intake: 0, decision: 1, reminder: 2, export: 3 }[$json.source] }}"}, [-440, 520]),

    # 1 · intake
    code("Dateien aufteilen", "split_files.js", [-200, 80]),
    code("Rechnung lesen", "read_invoice.js", [20, 80], with_core=True),
    if_yes("KI nötig?", "={{ $json.needsAI }}", [240, 80]),
    node("KI liest PDF", "n8n-nodes-base.httpRequest", 4.2, {
        "method": "POST",
        "url": "={{ 'https://generativelanguage.googleapis.com/v1beta/models/' + " + S + ".geminiModel + ':generateContent' }}",
        "authentication": "predefinedCredentialType", "nodeCredentialType": "googlePalmApi",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.geminiBody) }}",
        "options": {"timeout": 120000}},
        [460, -20], credentials={"googlePalmApi": {"id": "", "name": "YOUR_GEMINI_CREDENTIAL"}},
        retryOnFail=True, maxTries=3, waitBetweenTries=5000),
    code("KI-Antwort lesen", "parse_ai.js", [680, -20], with_core=True),
    code("Rechnung prüfen", "check_invoice.js", [900, 80], with_core=True),
    node("Original archivieren", "n8n-nodes-base.googleDrive", 3, {
        "name": "={{ $json.archiveName }}",
        "driveId": {"__rl": True, "mode": "list", "value": "My Drive"},
        "folderId": {"__rl": True, "mode": "url", "value": "={{ " + S + ".driveFolderUrl }}"},
        "inputDataFieldName": "file", "options": {}},
        [1120, 80], credentials={"googleDriveOAuth2Api": {"id": "", "name": "YOUR_GOOGLE_DRIVE_CREDENTIAL"}}),
    code("Zeile vorbereiten", "register_row.js", [1340, 80]),
    sheet("Ins Rechnungsbuch", "append", [1560, 80]),
    tg_text("Telegram: Freigabe anfragen", "={{ $('Rechnung prüfen').item.json.telegram.text }}", [1780, 80],
            buttons=[("✅ Freigeben", "={{ $('Rechnung prüfen').item.json.telegram.okUrl }}"),
                     ("❌ Ablehnen", "={{ $('Rechnung prüfen').item.json.telegram.noUrl }}")]),

    # 2 · decision
    code("Freigabe prüfen", "decision.js", [-200, 480]),
    if_yes("Gültig?", "={{ $json.ID ? 'yes' : 'no' }}", [20, 480]),
    sheet("Status eintragen", "update", [240, 400], match="ID"),
    page("Seite: Erledigt",
         "const d = $('Freigabe prüfen').first().json;\n"
         "const inner = `<h1>${d.Status === 'Freigegeben' ? '✅ Freigegeben' : '❌ Abgelehnt'}</h1><p>${d.ID} · im Rechnungsbuch eingetragen</p>`;",
         [460, 400]),
    page("Seite: Ungültig",
         "const inner = `<h1>⚠️</h1><p>${$json.message}</p>`;", [240, 560]),

    # 3 · reminders
    sheet("Rechnungsbuch lesen", "read", [-200, 760]),
    code("Fällige finden", "due_soon.js", [20, 760]),
    tg_text("Telegram: Erinnerung", "={{ $json.text }}", [240, 760]),

    # 4 · export
    sheet("Rechnungsbuch lesen (Export)", "read", [-200, 980]),
    code("Export-CSV bauen", "build_export.js", [20, 980]),
    node("Telegram: CSV senden", "n8n-nodes-base.telegram", 1.2, {
        "operation": "sendDocument", "chatId": "={{ " + S + ".telegramChatId }}",
        "binaryData": True, "binaryPropertyName": "data",
        "additionalFields": {"caption": "={{ $json.caption }}"}}, [240, 980], credentials=TG_CRED),
    code("Als exportiert markieren", "mark_exported.js", [460, 980]),
    sheet("Exportiert eintragen", "update", [680, 980], match="ID"),
]

def c(to):
    return [{"node": to, "type": "main", "index": 0}]

def main(to):
    return {"main": [c(to)]}

connections = {
    "Gmail: Neue Rechnung": main("Settings"),
    "Upload-Formular": main("Settings"),
    "Freigabe-Link": main("Settings"),
    "Täglich 08:00": main("Settings"),
    "Monatlicher Export": main("Settings"),
    "Export jetzt starten": main("Settings"),
    "Settings": main("Route"),
    "Route": {"main": [c("Dateien aufteilen"), c("Freigabe prüfen"), c("Rechnungsbuch lesen"), c("Rechnungsbuch lesen (Export)")]},
    "Dateien aufteilen": main("Rechnung lesen"),
    "Rechnung lesen": main("KI nötig?"),
    "KI nötig?": {"main": [c("KI liest PDF"), c("Rechnung prüfen")]},
    "KI liest PDF": main("KI-Antwort lesen"),
    "KI-Antwort lesen": main("Rechnung prüfen"),
    "Rechnung prüfen": main("Original archivieren"),
    "Original archivieren": main("Zeile vorbereiten"),
    "Zeile vorbereiten": main("Ins Rechnungsbuch"),
    "Ins Rechnungsbuch": main("Telegram: Freigabe anfragen"),
    "Freigabe prüfen": main("Gültig?"),
    "Gültig?": {"main": [c("Status eintragen"), c("Seite: Ungültig")]},
    "Status eintragen": main("Seite: Erledigt"),
    "Rechnungsbuch lesen": main("Fällige finden"),
    "Fällige finden": main("Telegram: Erinnerung"),
    "Rechnungsbuch lesen (Export)": main("Export-CSV bauen"),
    "Export-CSV bauen": main("Telegram: CSV senden"),
    "Telegram: CSV senden": main("Als exportiert markieren"),
    "Als exportiert markieren": main("Exportiert eintragen"),
}

wf = {
    "name": "E-Rechnung Autopilot (XRechnung · ZUGFeRD · PDF)",
    "nodes": nodes,
    "connections": connections,
    "settings": {"executionOrder": "v1", "timezone": "Europe/Berlin"},
    "meta": {"templateCredsSetupCompleted": False},
}

names = [n["name"] for n in nodes]
assert len(names) == len(set(names)), "duplicate node names"
for src, cc in connections.items():
    assert src in names, src
    for kind in cc.values():
        for branch in kind:
            for t in branch:
                assert t["node"] in names, t["node"]

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(wf, f, ensure_ascii=False, indent=2)
print("ok", len(nodes), "nodes")
