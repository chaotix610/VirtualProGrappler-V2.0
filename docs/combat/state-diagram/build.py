"""Builds docs/combat/state-diagram.html: an interactive, self-contained map of the combat engine's states.

    python3 -I docs/combat/state-diagram/build.py <registry.json> <out.html>

Inputs: the live registry dump (registry.probe.ts) and data/reference/no-mercy/nm-player-states.csv, plus the
engagement-pair list in docs/combat/HFSM-BLUEPRINT.md section 5 and the transition set of
docs/combat/TRANSITION-PROTECTION-AUDIT.md. The page embeds its data and script (no network, no libraries).

Edge kinds:
* setter   - the state's handler can set the target state (static setter targets from the disassembly; Confirmed);
* enters   - "entered from" text of the target state (parsed numbers; documentation);
* leaves   - "leaves to" text of the source state (parsed numbers; documentation);
* pair     - engagement pair (both wrestlers' states set together), undirected.
"""
from __future__ import annotations

import csv
import html
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GROUP_ORDER = [
    "Match", "Match.Taunting", "Control", "Control.Defending", "Control.Approach",
    "Moving", "Moving.Running", "Moving.Whipped", "Moving.RingTransit", "Moving.Turnbuckle",
    "Attacking", "Attacking.Strikes", "Attacking.GroundStrikes", "Attacking.Dives",
    "Reacting", "Stunned", "Down", "Engaged", "Engaged.Grab", "Engaged.LockUp",
    "Engaged.LockUpOptions", "Engaged.Move", "Engaged.Catches", "Engaged.Counters",
    "Engaged.Ground", "Engaged.Holds", "Engaged.Handling", "Engaged.Apron",
    "Engaged.Turnbuckle", "Engaged.Chained", "OutOfScope",
]
TRANSITION_FULL = {48, 52, 79, 110, 111, 112, 153, 155}
TRANSITION_PARTIAL = {10: "except the perch phase", 23: "entry and exit clips", 24: "entry and exit clips",
                      50: "recovery step", 51: "recovery step"}
EMPTY = {83, 84, 87, 88, 162}


def numbers(text: str) -> set[int]:
    """State ids mentioned in free text: plain integers, a/b pairs and a–b ranges; hex, slots and decimals skipped."""
    if not text:
        return set()
    out: set[int] = set()
    clean = re.sub(r"0x[0-9a-fA-F]+|\+0x[0-9a-fA-F]+|slots? [0-9–\-/ ,]+|type \d+|kind \d+|\d+\.\d+|\d+ updates?|"
                   r"\d+%|record \d+|\d+ \(0\.\d+ m\)", " ", text)
    for a, b in re.findall(r"(\d+)\s*[–-]\s*(\d+)", clean):
        if int(a) < int(b) <= 210 and int(b) - int(a) <= 4:
            out.update(range(int(a), int(b) + 1))
    for token in re.findall(r"\d+", clean):
        n = int(token)
        if n <= 210:
            out.add(n)
    return out


def pairs_from_blueprint() -> list[list[int]]:
    text = (REPO / "docs/combat/HFSM-BLUEPRINT.md").read_text()
    m = re.search(r"All of these are pairs: ([^*]+)\*\*", text)
    groups = []
    for chunk in m.group(1).split(","):
        chunk = chunk.strip().rstrip(".")
        if "–" in chunk:
            a, b = chunk.split("–")
            groups.append(list(range(int(a), int(b) + 1)))
        elif "/" in chunk:
            groups.append([int(x) for x in chunk.split("/")])
    return groups


def main():
    registry = json.loads(Path(sys.argv[1]).read_text())
    out = Path(sys.argv[2])
    live = {s["id"]: s for s in registry["leaves"]}
    rows = {int(r["state_id"]): r for r in csv.DictReader(open(REPO / "data/reference/no-mercy/nm-player-states.csv"))}
    states = []
    for sid in sorted(rows):
        r = rows[sid]
        if sid in EMPTY:
            continue
        reg = live.get(sid)
        states.append({
            "id": sid, "label": r["label"] or "(unlabelled)", "engine": reg["name"] if reg else None,
            "group": reg["parent"] if reg else "Reference only",
            "implemented": bool(reg), "paired": bool(reg and reg["paired"]),
            "role": r["role"], "multiStep": r["multi_step"], "input": r["accepts_input"],
            "enteredFrom": r["entered_from"], "leavesTo": r["leaves_to"], "timing": r["timing_rule"],
            "tag": r["tag"], "slots": r["slots_played_const"], "chances": r["chance_types_rolled"],
            "setters": r["static_setter_targets"], "anims": r["sample_animations"], "notes": r["notes"],
            "handler": r["handler"],
            "transition": "full" if sid in TRANSITION_FULL else TRANSITION_PARTIAL.get(sid),
        })
    ids = {s["id"] for s in states}
    edges = set()
    for s in states:
        for t in (int(x) for x in s["setters"].split() if x.isdigit()):
            if t in ids and t != s["id"]:
                edges.add((s["id"], t, "setter"))
        for t in numbers(s["leavesTo"]):
            if t in ids and t != s["id"]:
                edges.add((s["id"], t, "leaves"))
        for f in numbers(s["enteredFrom"]):
            if f in ids and f != s["id"]:
                edges.add((f, s["id"], "enters"))
    pairs = [g for g in pairs_from_blueprint() if all(x in ids for x in g)]
    data = {"states": states, "edges": sorted(edges), "pairs": pairs, "groupOrder": GROUP_ORDER + ["Reference only"],
            "liveCount": len(live), "generatedFrom": {"registry": registry["note"],
                                                       "csv": "data/reference/no-mercy/nm-player-states.csv"}}
    template = (HERE / "template.html").read_text()
    page = template.replace("/*__DATA__*/null", json.dumps(data, separators=(",", ":")))
    out.write_text(page)
    print(f"wrote {out}: {len(states)} states ({len(live)} implemented), {len(edges)} edges, {len(pairs)} pairs")


if __name__ == "__main__":
    main()
