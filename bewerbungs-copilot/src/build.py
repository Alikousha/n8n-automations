#!/usr/bin/env python3
"""Copies honesty_guard.js into the node "Entwurf prüfen" of ../workflow.json. The rest of the workflow stays as it is.
Run: python3 build.py"""
import json, pathlib

SRC = pathlib.Path(__file__).parent
OUT = SRC.parent / "workflow.json"
NODE = "Entwurf prüfen"
START = "// ---------- facts corpus + honesty guards ----------"  # first line of honesty_guard.js
END = "// ---------- bot language"                                # first line after it in the node

wf = json.loads(OUT.read_text(encoding="utf-8"))
guard = (SRC / "honesty_guard.js").read_text(encoding="utf-8").rstrip("\n")
params = next(n for n in wf["nodes"] if n["name"] == NODE)["parameters"]
code = params["jsCode"]
if code.count(START) != 1 or code.count(END) != 1 or not guard.startswith(START):
    raise SystemExit(f"markers not found exactly once in '{NODE}'")
params["jsCode"] = code[:code.index(START)] + guard + "\n\n" + code[code.index(END):]
OUT.write_text(json.dumps(wf, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"wrote {OUT} ({len(wf['nodes'])} nodes)")
