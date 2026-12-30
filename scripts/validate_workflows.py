#!/usr/bin/env python3
"""Checks every workflow.json: valid JSON, n8n structure, connections point to real nodes,
Google Sheets nodes write plain text (no formulas), and no credentials, API keys or phone numbers leaked into the export."""
import json, re, sys, pathlib

SECRET_PATTERNS = {
    "Google API key": r"AIza[0-9A-Za-z_\-]{35}",
    "OpenAI key": r"sk-[A-Za-z0-9]{32,}",
    "GitHub token": r"gh[pousr]_[A-Za-z0-9]{36}",
    "Telegram bot token": r"\b\d{8,10}:[A-Za-z0-9_\-]{35}\b",
    "Meta access token": r"\bEAA[A-Za-z0-9]{40,}",
    "Bearer token": r"Bearer\s+[A-Za-z0-9\-._~+/]{30,}",
    "Phone number": r"(?<![\w.])\+\d{2}[\s\d]{9,14}\d(?![\w.])",
}

def check(path):
    errors = []
    text = path.read_text(encoding="utf-8")
    try:
        wf = json.loads(text)
    except json.JSONDecodeError as e:
        return [f"invalid JSON: {e}"]
    nodes = wf.get("nodes")
    if not isinstance(nodes, list) or not nodes:
        errors.append("no 'nodes' list")
        nodes = []
    names = {n.get("name") for n in nodes}
    for src, outputs in (wf.get("connections") or {}).items():
        if src not in names:
            errors.append(f"connection from unknown node '{src}'")
        for branch in (outputs.get("main") or []) + (outputs.get("ai_tool") or []) + (outputs.get("ai_languageModel") or []) + (outputs.get("ai_memory") or []):
            for link in branch or []:
                if link.get("node") not in names:
                    errors.append(f"'{src}' connects to unknown node '{link.get('node')}'")
    for n in nodes:
        params = n.get("parameters", {})
        writes = str(params.get("operation", "")).lower() in ("append", "update", "appendorupdate")
        if n.get("type") == "n8n-nodes-base.googleSheets" and writes and params.get("options", {}).get("cellFormat") != "RAW":
            # The default lets Google Sheets run a value such as =IMPORTXML(...) from a form or an invoice as a formula.
            errors.append(f"'{n.get('name')}' writes to Google Sheets without cellFormat RAW")
    for label, pat in SECRET_PATTERNS.items():
        for m in re.finditer(pat, text):
            if label == "Phone number" and set(m.group(0)[3:]) <= set("0 "):
                continue  # placeholder like +49 000 0000000
            errors.append(f"possible {label}: {m.group(0)[:12]}…")
    return errors

def main():
    files = sorted(pathlib.Path(".").glob("*/workflow.json"))
    failed = 0
    for f in files:
        errs = check(f)
        if not (f.parent / "docs" / "workflow.svg").exists():
            errs.append("missing docs/workflow.svg (run: python3 scripts/render_diagram.py " + str(f.parent) + ")")
        print(("FAIL " if errs else "ok   ") + str(f))
        for e in errs:
            print("     - " + e)
        failed += bool(errs)
    print(f"\n{len(files) - failed}/{len(files)} workflows passed")
    sys.exit(1 if failed or not files else 0)

if __name__ == "__main__":
    main()
