"""Builds docs/combat/state-diagram.html: an interactive, self-contained map of the combat engine's states.

    python3 -I docs/combat/state-diagram/build.py <registry.json> <out.html>

Inputs: the live registry dump (registry.probe.ts) and data/reference/no-mercy/nm-player-states.csv, plus the
engagement-pair list in docs/combat/HFSM-BLUEPRINT.md section 5 and the live transition-protected set (`inTransition`,
evaluated by the probe; see docs/combat/TRANSITION-PROTECTION-AUDIT.md). Registered states that have no row in the
reference table (ids >= 1000) are VPG-only features; their links come from their spec (VPG_STATES below). The page
embeds its data and script (no network, no libraries).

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
# Labels for partially protected states. 23/24 depend on the playing clip, which the probe's stub cannot show.
PARTIAL_LABELS = {10: "except the perch phase", 50: "recovery step", 51: "recovery step"}
CLIP_PARTIAL = {23: "entry and exit clips", 24: "entry and exit clips"}
# VPG-only states (no No Mercy row): spec, documented links (source, target) and engagement pairs.
TOS = "VPG design: docs/combat/TEST-OF-STRENGTH-SPEC.md (TS-D6). A VPG feature; No Mercy stores but never plays it."
SPIN = "VPG design: docs/combat/LOCKUP-SPINS-SPEC.md (SP-D2/SP-D3/SP-D7). Front and back C-Left lock-up spins."
VPG_STATES = {
    1000: TOS, 1001: TOS, 1002: TOS, 1003: TOS, 1004: TOS, 1005: TOS,
    1006: SPIN, 1007: SPIN,
}
VPG_LINKS = [
    (81, 1000), (82, 1001), (1000, 1002), (1001, 1003),           # front lock-up C-Right -> entry -> struggle
    (1002, 1004), (1003, 1005), (1002, 1005), (1003, 1004),       # stalemate: the leader plays the exchange actor
    (1002, 85), (1003, 86), (1002, 86), (1003, 85),               # a struggle win: the winner plays the finish actor
    (1004, 85), (1005, 86),                                       # the exchange leader wins
    (81, 1006), (82, 1007), (1006, 81), (1007, 82), (1006, 82), (1007, 81),  # front/back C-Left spins -> re-enter lock-up
    (1, 151), (50, 152), (151, 48), (152, 50),                    # dazed spin (SP-D5 stand-in): actor 48->1, target stays 50
    (50, 104), (51, 104), (53, 104), (104, 48),                   # dazed behind-strike roll-away dodge (DC-D5/DC-D7)
    (153, 48),                                                    # mat roll-away Stage A exit via 12158 -> 12157 (RA-D7)
    (105, 100), (106, 101),                                       # kick-catch follow-up handoff (KC-D1..D10)
    (117, 45), (117, 99), (121, 45), (122, 45), (123, 68), (123, 69), (76, 48),  # dive reactions 45/76/99 and auto-pin 68/69 (DV-D1..D7, D11)
    (1, 97), (3, 98), (97, 99), (98, 99), (97, 48), (97, 79), (98, 48), (98, 79),  # ground strikes 97/98 -> 99 and 48/79 exits (GS-D1..D8)
    (1, 56), (49, 57), (56, 48), (56, 51), (56, 81), (57, 50), (57, 48), (57, 82), (57, 49),  # pick-up 56/57 branches and endings (PS-D1..D8)
    (1, 158), (158, 48), (3, 159), (159, 3), (159, 48),           # step-over 158 -> 48 and running hurdle 159 -> 3/48 (PS-D10..D13)
    (80, 91), (3, 92), (91, 48), (91, 49), (91, 72), (91, 85), (92, 49), (92, 73), (92, 86),  # standing whip catches 91/92 -> 48/49, holds 72/73 or link-70 85/86 (CT-D1..D3, WP-D3/D4)
    (80, 136), (10, 137), (136, 48), (136, 49), (137, 49),        # stable-perch turnbuckle grab 136/137 (CT-D4/CT-D6, WP-D8 Super Back Drop 49/49)
    (3, 80), (80, 85), (80, 86),                                  # running grapple attempt 3->80 -> paired 85/86 (RG-D1/RG-D4)
    (79, 37), (37, 48), (37, 49),                                 # recovering attack 217: 79 R+B -> 37 -> 48/49 (M1-D1..D4)
    (1, 31), (31, 48),                                            # apron attack to inside 218: apron 1 B -> 31 -> 48 (M1-D5..D7)
    (1, 116), (116, 48), (116, 49), (116, 99),                    # 2nd-turnbuckle dive 270: corner 1 A -> 116 -> 48/49 & lying 99 (M1-D9..D13)
    (3, 113), (113, 48), (113, 49), (113, 45), (113, 99),         # running rope dive / taunt 265–267: 3 -> 113 -> 48/49, hits 45/99 (MD-D1..D6)
    (1, 114), (114, 48), (114, 49), (114, 45), (114, 99),         # ring-to-floor rope dive 268: 1 -> 114 -> 48/49, hits 45/99 (MD-D1..D6)
    (1, 115), (115, 48), (115, 49), (115, 45),                    # ring springboard 269: 1 -> 115 -> 48/49, hits 45 (MD-D1..D3)
    (3, 118), (118, 48), (118, 49), (118, 45), (118, 99),         # apron running dive 272: apron 3 -> 118 -> 48/49, hits 45/99 (MD-D1..D5)
    (1, 119), (119, 48), (119, 49), (119, 45), (119, 99),         # apron/ringside springboard 273–275: 1 -> 119 -> 48/49, hits 45/99 (MD-D1..D4)
    (3, 120), (120, 48), (120, 49), (120, 45), (120, 99),         # running-at-rope springboard 278: 3 -> 120 -> 48/49, hits 45/99 (MD-D1..D3)
]
VPG_PAIRS = [[1000, 1001], [1002, 1003], [1004, 1005], [1006, 1007], [151, 152]]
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
    protected = {int(k): v for k, v in registry["transitions"].items()}

    def transition(sid):
        kind = protected.get(sid)
        if kind == "full":
            return "full"
        if kind == "partial":
            return PARTIAL_LABELS.get(sid, "some steps")
        return CLIP_PARTIAL.get(sid)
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
            "transition": transition(sid),
        })
    for sid in sorted(set(live) - set(rows)):
        reg = live[sid]
        if sid not in VPG_STATES:
            raise SystemExit(f"registered state {sid} has no reference row and no VPG_STATES entry")
        states.append({
            "id": sid, "label": reg["name"], "engine": reg["name"], "group": reg["parent"], "implemented": True,
            "paired": bool(reg["paired"]), "role": "actor" if reg["name"].endswith("actor") else "receiver",
            "multiStep": "", "input": "", "enteredFrom": "", "leavesTo": "", "timing": "", "tag": "VPG design",
            "slots": "", "chances": "", "setters": "", "anims": "", "notes": VPG_STATES[sid], "handler": "",
            "transition": transition(sid),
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
    for a, b in VPG_LINKS:
        if a in ids and b in ids:
            edges.add((a, b, "leaves"))
    pairs = [g for g in pairs_from_blueprint() + VPG_PAIRS if all(x in ids for x in g)]
    data = {"states": states, "edges": sorted(edges), "pairs": pairs, "groupOrder": GROUP_ORDER + ["Reference only"],
            "liveCount": len(live), "generatedFrom": {"registry": registry["note"],
                                                       "csv": "data/reference/no-mercy/nm-player-states.csv"}}
    template = (HERE / "template.html").read_text()
    page = template.replace("/*__DATA__*/null", json.dumps(data, separators=(",", ":")))
    out.write_text(page)
    print(f"wrote {out}: {len(states)} states ({len(live)} implemented), {len(edges)} edges, {len(pairs)} pairs")


if __name__ == "__main__":
    main()
