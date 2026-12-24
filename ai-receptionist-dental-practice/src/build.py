#!/usr/bin/env python3
"""Copies the Code node sources in this folder into ../workflow.json (node ids and layout stay).
Run: python3 build.py"""
import json, pathlib

SRC = pathlib.Path(__file__).parent
OUT = SRC.parent / "workflow.json"
CODE = {"Settings": "settings.js", "Check Tool Request": "check_tool_request.js", "Booking Rules": "booking_rules.js",
        "Chat Limits": "chat_limits.js",
        "Cleanup Window": "cleanup_window.js", "Older Than 48 h": "older_than_limit.js"}

wf = json.loads(OUT.read_text(encoding="utf-8"))
for n in wf["nodes"]:
    if n["name"] in CODE:
        n["parameters"]["jsCode"] = (SRC / CODE[n["name"]]).read_text(encoding="utf-8")
OUT.write_text(json.dumps(wf, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"wrote {OUT} ({len(wf['nodes'])} nodes)")
