"""Source, catalog and runtime facts for the lock-up spins and the dazed spin (151/152).

    python3 -I docs/animations/lockup-spins-packet/scripts/facts.py <out_dir>

Read-only. Sources: data/reference/no-mercy/*.csv (every cell equal to a candidate file number, the engine animation
table, the player-state rows that matter, every state whose static setter targets are exactly "81 82" or "50", C-Left
rows of the slot map, dazed rows of the movement table), data/animations/animations.json + animation-file-map.json (catalog / file-map status),
the GLBs' embedded identity, docs/combat/HFSM-BLUEPRINT.md and REVERSALS.md (the lines that define C-Left, 151/152
and dazed counters), and the runtime's lock-up option and standing C-Left code (src/, text only). Writes facts.json.
"""
from __future__ import annotations

import csv
import hashlib
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import common as cm  # noqa: E402

REPO = cm.REPO
REF = REPO / "data" / "reference" / "no-mercy"
FILES = list(range(11929, 11945)) + [12437, 12438, 12439]
STATES = ["1", "48", "50", "51", "53", "80", "81", "82", "85", "86", "107", "108", "109", "127", "128", "129", "130",
          "151", "152", "208", "209"]


def rows(name):
    with open(REF / name, newline="") as fh:
        return list(csv.DictReader(fh))


def embedded_index():
    out = {}
    for p in sorted(cm.ANIM.rglob("*.glb")):
        g = cm.glb_json_head(p)
        f = (g.get("asset", {}).get("extras") or {}).get("animation_file")
        if f in FILES:
            a = g["animations"][0]
            data = p.read_bytes()
            out.setdefault(f, []).append({"path": str(p.relative_to(cm.ANIM)), "name": a.get("name"),
                                          "played_half_frames": (a.get("extras") or {}).get("played_half_frames"),
                                          "bytes": len(data), "sha1": hashlib.sha1(data).hexdigest()})
    return out


def lines_matching(path: Path, pattern: str):
    rx = re.compile(pattern)
    return [f"{path.relative_to(REPO)}:{i}: {line.strip()[:240]}" for i, line in enumerate(path.read_text().splitlines(), 1)
            if rx.search(line)]


def main():
    out_dir = Path(sys.argv[1])
    catalog = json.loads((REPO / "data/animations/animations.json").read_text())["animations"]
    by_path = {a["path"]: a for a in catalog}
    file_map = {e["file"]: e["clipId"] for e in json.loads((REPO / "data/animations/animation-file-map.json").read_text())["animations"]}
    emb = embedded_index()
    identity = {}
    for f in FILES:
        for g in emb.get(f, []):
            entry = by_path.get(g["path"])
            identity[str(f)] = {**g, "catalog_id": entry and entry["id"], "catalog_name": entry and entry.get("name"),
                                "catalog_placement": entry and entry.get("placement"), "in_file_map": f in file_map,
                                "file_map_clip": file_map.get(f)}
    # Every reference-table cell equal to a candidate number, counted by table and column (an animation-file column
# would name a selector; master_id / family_base columns are unrelated move ids that share the number).
    mentions = {}
    for path in sorted(REF.glob("*.csv")):
        with open(path, newline="") as fh:
            reader = csv.reader(fh)
            header = next(reader)
            for i, cells in enumerate(reader, 2):
                for col, cell in zip(header, cells):
                    if cell.strip().isdigit() and int(cell) in FILES:
                        key = f"{path.name} column {col}"
                        bucket = mentions.setdefault(cell.strip(), {})
                        bucket[key] = bucket.get(key, 0) + 1
    engine = [r["anim_id"] for r in rows("nm-engine-animations.csv") if int(r["anim_id"]) in FILES]
    states = {r["state_id"]: {k: r[k] for k in ("handler", "label", "role", "accepts_input", "entered_from", "leaves_to",
                                                "timing_rule", "tag", "static_setter_targets", "sample_animations", "notes")}
              for r in rows("nm-player-states.csv") if r["state_id"] in STATES}
    setter_8182 = [r["state_id"] for r in rows("nm-player-states.csv") if r["static_setter_targets"].strip() == "81 82"]
    setter_50 = [r["state_id"] for r in rows("nm-player-states.csv") if r["static_setter_targets"].strip() == "50"]
    slot_cleft = [f"slot {r['slot']}: {r['input'][:120]}" for r in rows("nm-slot-map.csv")
                  if re.search(r"C-?Left|C‑Left", r["input"] + r["conditions"], re.I)]
    movement = [f"{r.get('kind', '')}: {json.dumps(r)[:200]}" for r in rows("nm-movement.csv") if re.search(r"daz", json.dumps(r), re.I)]
    specs = {
        "HFSM-BLUEPRINT": lines_matching(REPO / "docs/combat/HFSM-BLUEPRINT.md", r"C‑Left|C-Left|151 / 152|151/152"),
        "REVERSALS": lines_matching(REPO / "docs/combat/REVERSALS.md", r"Dazed Counters|dazed \(50\), doubled|What each success"),
        "MOVEMENT": lines_matching(REPO / "docs/combat/MOVEMENT.md", r"dazed"),
        "PACKAGE-I-CONTRACT-AUDIT": lines_matching(REPO / "docs/combat/PACKAGE-I-CONTRACT-AUDIT.md", r"spin|kind 5|kinds 5|11929|11933|11937"),
        "back-corner-counter-packet": lines_matching(REPO / "docs/animations/back-corner-counter-packet.md", r"^\| `119(29|33|37)|Spin transitions stay deferred"),
        "back-hold-run-option-packet": lines_matching(REPO / "docs/animations/back-hold-run-option-packet.md", r"^\| `119(29|33|35|37)"),
    }
    runtime = {
        "grappleRules.lockupOptionAvailable": lines_matching(REPO / "src/game/combat/grappleRules.ts", r"BUTTON\.(C_UP|C_DOWN|C_RIGHT|C_LEFT|L)\b.*(return|&&)"),
        "grappleRules.projectLockupPick_options": lines_matching(REPO / "src/game/combat/grappleRules.ts", r"recent & BUTTON\."),
        "strikeInput.standing_C_LEFT": lines_matching(REPO / "src/game/combat/strikeInput.ts", r"C_LEFT"),
        "strikePreview.option_dispatch": lines_matching(REPO / "src/ui/combat/strikePreview.ts", r"option:\(pair,pick,match\)|BUTTON\.C_RIGHT\n?"),
        "frontLockup.TARGET_STATES": lines_matching(REPO / "src/game/combat/frontLockup.ts", r"TARGET_STATES"),
        "default_keyboard_cLeft": lines_matching(REPO / "data/settings/control-mappings.json", r"cLeft"),
        "types.VPG_states": lines_matching(REPO / "src/game/combat/types.ts", r"STRENGTH_"),
    }
    out = {"identity": identity, "reference_table_mentions": mentions, "engine_animation_rows": engine,
           "player_states": states, "states_with_setter_targets_81_82": setter_8182, "states_with_setter_target_50": setter_50,
           "slot_map_c_left_rows": slot_cleft, "movement_rows": movement,
           "spec_lines": specs, "runtime_lines": runtime}
    cm.write_json(out_dir / "facts.json", out)
    print(json.dumps({k: (v.get("catalog_id"), v.get("in_file_map"), v["path"]) for k, v in identity.items()}, indent=0))
    print("mentions", json.dumps(mentions))
    print("engine rows", engine)
    print("setter 81 82:", setter_8182, "| setter 50:", setter_50)
    print("slot map C-Left:", slot_cleft)


if __name__ == "__main__":
    main()
