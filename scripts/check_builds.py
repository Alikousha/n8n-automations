#!/usr/bin/env python3
"""Checks that every committed workflow.json is what its src/build.py makes, so tested code = imported code.
Builds in a temporary copy; the working tree is not changed. Node ids may differ (some builds make random ones).
Run: python3 scripts/check_builds.py"""
import json, pathlib, re, shutil, subprocess, sys, tempfile

UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

def clean(value, key=None):
    """Drops what is random in a build: uuids, and the short names of sticky notes."""
    if isinstance(value, dict):
        return {k: clean(v, k) for k, v in value.items()}
    if isinstance(value, list):
        return [clean(v, key) for v in value]
    if key in ("id", "webhookId") and isinstance(value, str) and UUID.fullmatch(value):
        return "<uuid>"
    if key == "name" and isinstance(value, str) and re.fullmatch(r"[0-9a-f]{8}", value):
        return "<random>"
    return value

def differences(a, b):
    """Names of the nodes (or top-level keys) that are not the same."""
    na, nb = ({n["name"]: n for n in w["nodes"]} for w in (a, b))
    names = [n for n in dict.fromkeys([*na, *nb]) if na.get(n) != nb.get(n)]
    return names + [k for k in dict.fromkeys([*a, *b]) if k != "nodes" and a.get(k) != b.get(k)]

def check(folder):
    with tempfile.TemporaryDirectory() as tmp:
        copy = pathlib.Path(tmp) / folder.name
        shutil.copytree(folder, copy)
        out = copy / "workflow.json"
        # The path is only used by builds that take an output file; the others write ../workflow.json.
        run = subprocess.run([sys.executable, str(copy / "src" / "build.py"), str(out)], capture_output=True, text=True)
        if run.returncode:
            return ["build failed: " + (run.stderr.strip().splitlines() or ["no error text"])[-1]]
        built, committed = (clean(json.loads(p.read_text(encoding="utf-8"))) for p in (out, folder / "workflow.json"))
    return [f"differs from src/: {name}" for name in differences(committed, built)]

def main():
    folders = sorted(p.parent.parent for p in pathlib.Path(".").glob("*/src/build.py"))
    failed = 0
    for folder in folders:
        errors = check(folder)
        print(("FAIL " if errors else "ok   ") + str(folder))
        for e in errors:
            print("     - " + e)
        failed += bool(errors)
    print(f"\n{len(folders) - failed}/{len(folders)} builds match")
    sys.exit(1 if failed or not folders else 0)

if __name__ == "__main__":
    main()
