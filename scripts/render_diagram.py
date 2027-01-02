#!/usr/bin/env python3
"""Draws an n8n workflow.json as a dark SVG diagram (docs/workflow.svg), using the node positions from n8n.
Gold = triggers, purple = AI, blue = logic/code, green = integrations. Sticky notes are skipped.

Usage: python3 scripts/render_diagram.py <folder> [<folder> ...]
"""
import json, pathlib, sys
from html import escape

W, H, PAD, SX, SY = 200, 64, 60, 1.1, 0.8
GAP_X, GAP_Y = 24, 8
GOLD, PURPLE, BLUE, GREEN, GREY = "#D4A84B", "#B784F7", "#7FA7D9", "#6CC59A", "#8a8a8a"
LOGIC = ("code", "switch", "if", "set", "merge", "filter", "splitInBatches", "splitOut", "wait", "noOp", "aggregate", "sort", "limit")

def color(node):
    t = node["type"]
    short = t.split(".")[-1]
    if "trigger" in short.lower() or short == "webhook":
        return GOLD
    # also plain HTTP requests to Gemini
    if t.startswith("@n8n/n8n-nodes-langchain") or node["parameters"].get("nodeCredentialType") == "googlePalmApi":
        return PURPLE
    return BLUE if short in LOGIC else GREEN

def spread(pos):
    """n8n draws smaller boxes, so neighbours can overlap here: move the right one until there is a gap."""
    placed = []
    for name in sorted(pos, key=lambda n: pos[n]):
        x, y = pos[name]
        for px, py in sorted(placed):
            if abs(y - py) < H + GAP_Y and x < px + W + GAP_X and px < x + W + GAP_X:
                x = px + W + GAP_X
        pos[name] = (x, y)
        placed.append((x, y))

def render(wf):
    nodes = [n for n in wf["nodes"] if not n["type"].endswith("stickyNote")]
    minx = min(n["position"][0] for n in nodes)
    miny = min(n["position"][1] for n in nodes)
    pos = {n["name"]: (PAD + (n["position"][0] - minx) * SX, PAD + (n["position"][1] - miny) * SY) for n in nodes}
    spread(pos)
    width = int(max(x for x, _ in pos.values()) + W + PAD)
    height = int(max(y for _, y in pos.values()) + H + PAD)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" font-family="Inter,Helvetica,Arial,sans-serif">',
           f'<rect width="{width}" height="{height}" fill="#141414"/>',
           f'<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="{GREY}"/></marker></defs>']
    for src, kinds in wf.get("connections", {}).items():
        for kind, branches in kinds.items():
            for branch in branches:
                for link in branch or []:
                    if src not in pos or link["node"] not in pos:
                        continue
                    (sx, sy), (tx, ty) = pos[src], pos[link["node"]]
                    if kind == "main":
                        x1, y1, x2, y2 = sx + W, sy + H / 2, tx, ty + H / 2
                        d = f"M{x1:.0f},{y1:.0f} C{x1 + 50:.0f},{y1:.0f} {x2 - 50:.0f},{y2:.0f} {x2:.0f},{y2:.0f}"
                        out.append(f'<path d="{d}" fill="none" stroke="{GREY}" stroke-width="2" marker-end="url(#a)"/>')
                    else:  # AI sub-node (model, memory, tool) feeds the node above it
                        x1, y1, x2, y2 = sx + W / 2, sy, tx + W / 2, ty + H
                        out.append(f'<path d="M{x1:.0f},{y1:.0f} L{x2:.0f},{y2:.0f}" fill="none" stroke="{PURPLE}" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#a)"/>')
    for n in nodes:
        x, y = pos[n["name"]]
        c = color(n)
        name = n["name"] if len(n["name"]) <= 21 else n["name"][:19].rstrip() + "…"
        out += [f'<rect x="{x:.0f}" y="{y:.0f}" width="{W}" height="{H}" rx="10" fill="#1f1f1f" stroke="{c}" stroke-width="2"/>',
                f'<rect x="{x:.0f}" y="{y:.0f}" width="8" height="{H}" rx="4" fill="{c}"/>',
                f'<text x="{x + 18:.0f}" y="{y + 28:.0f}" fill="#F2EFE8" font-size="15" font-weight="600">{escape(name)}</text>',
                f'<text x="{x + 18:.0f}" y="{y + 48:.0f}" fill="#9a9a9a" font-size="12">{escape(n["type"].split(".")[-1])}</text>']
    used = {color(n) for n in nodes}
    x = PAD
    for c, label in ((GOLD, "Trigger"), (PURPLE, "AI"), (BLUE, "Logic / code"), (GREEN, "Integration")):
        if c in used:
            out.append(f'<rect x="{x}" y="18" width="14" height="14" rx="3" fill="{c}"/><text x="{x + 20}" y="30" fill="#cfcfcf" font-size="14">{label}</text>')
            x += 150
    out.append("</svg>")
    return "\n".join(out) + "\n"

def main(folders):
    if not folders:
        sys.exit(__doc__)
    for folder in map(pathlib.Path, folders):
        wf = json.loads((folder / "workflow.json").read_text(encoding="utf-8"))
        target = folder / "docs" / "workflow.svg"
        target.parent.mkdir(exist_ok=True)
        target.write_text(render(wf), encoding="utf-8")
        print(f"wrote {target}")

if __name__ == "__main__":
    main(sys.argv[1:])
