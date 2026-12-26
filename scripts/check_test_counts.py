#!/usr/bin/env python3
"""Checks that the "Tests" column in the root README shows the real number of unit tests per folder.
Runs the tests with Node, so failing tests are reported too. The AI Receptionist tests need luxon (npm install --no-save luxon@3).
Run: python3 scripts/check_test_counts.py"""
import pathlib, re, subprocess, sys

def readme_counts(text):
    """{folder: number in the last table column} for the table with a "Tests" column; 0 when it shows no tests."""
    counts = {}
    table = re.search(r"^\|.*\| Tests \|\n(?:\|.*\n)+", text, re.M)
    for line in (table[0] if table else "").splitlines():
        row = re.match(r"\| \[[^\]]+\]\(([\w-]+)/\).*\|([^|]*)\|\s*$", line)
        if row:
            number = re.search(r"(\d+) unit tests?", row[2])
            counts[row[1]] = int(number[1]) if number else 0
    return counts

def real_count(folder):
    """(number of tests, all passed) for the *.test.js files in folder/src."""
    files = sorted(map(str, pathlib.Path(folder, "src").glob("*.test.js")))
    if not files:
        return 0, True
    run = subprocess.run(["node", "--test", "--test-reporter=tap", *files], capture_output=True, text=True)
    total = re.search(r"^# tests (\d+)", run.stdout, re.M)
    return int(total[1]) if total else 0, run.returncode == 0

def main():
    counts = readme_counts(pathlib.Path("README.md").read_text(encoding="utf-8"))
    tested = {p.parent.parent.name for p in pathlib.Path(".").glob("*/src/*.test.js")}
    failed = 0
    for folder in sorted(set(counts) | tested):
        real, passed = real_count(folder)
        errors = []
        if folder not in counts:
            errors.append("has tests but no row in the README table")
        elif counts[folder] != real:
            errors.append(f"README says {counts[folder]}, there are {real}")
        if not passed:
            errors.append("tests fail")
        print(("FAIL " if errors else "ok   ") + f"{folder}: {real} tests" + "".join("\n     - " + e for e in errors))
        failed += bool(errors)
    sys.exit(1 if failed or not tested else 0)

if __name__ == "__main__":
    main()
