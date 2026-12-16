"""Source facts for the dazed-counter packet: reference CSV rows, catalog/file-map/GLB identity, spec lines and
read-only runtime lines (no file is changed).

    python3 -I -B docs/animations/dazed-counter-packet/scripts/facts.py <work_dir>

Writes <work_dir>/facts.json. Spec and source lines are located by pattern, so the recorded line numbers belong to
the checked-out tree; every quote is the full line as it stands. `inputs_last_commit` is the last commit that
touched any file this packet reads.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import dc_common as c  # noqa: E402

STATES = ["1", "6", "45", "48", "50", "51", "53", "76", "104", "107", "108", "109", "153"]
ENGINE_FILES = ([11887, 12105, 12519, 12556, 12557, 12558, 12559, 12562, 12563, 12060] + c.STAGGER_FAMILY
                + [11858, 11859, 11877, 11878, 11879, 11880, 11881, 11882, 11905, 11906])
TIMING_FILES = {15320, 15321, 11887, 12105}
IDENTITY_FILES = sorted(set([11887, 15320, 15321, 12105, 12519, 11737, 12556, 12557, 12558, 12559, 12562, 12563, 12060]
                            + c.STAGGER_FAMILY + list(c.GRAB_ESCAPE.values())))

# (document, label, regex) — the first line matching each regex is quoted.
SPEC_LINES = [
    ("docs/combat/REVERSALS.md", "6 from behind / roll away", r"^- \*\*From behind\*\*, a guarder gets nothing"),
    ("docs/combat/REVERSALS.md", "6 companion never counters", r"^- A ringside companion \(§2\.7\) never counters"),
    ("docs/combat/REVERSALS.md", "2.7 companion: no dazed counters", r"has no ground grapple reversal, no strike counters and no dazed counters"),
    ("docs/combat/REVERSALS.md", "7.2 input rule", r"^While dazed \(50\), doubled over \(51\) or staggering \(53\)"),
    ("docs/combat/REVERSALS.md", "7.2 type 12", r"^\|12\|by a per-wrestler counter"),
    ("docs/combat/REVERSALS.md", "7.2 type 13", r"^\|13\|700\|"),
    ("docs/combat/REVERSALS.md", "7.2 type 14", r"^\|14\|500\|"),
    ("docs/combat/REVERSALS.md", "7.2 type 15", r"^\|15\|600\|"),
    ("docs/combat/REVERSALS.md", "7.2 untraced effects", r"^- What each success plays was not traced"),
    ("docs/combat/REVERSALS.md", "8 types 12-15", r"^\|12–15\|"),
    ("docs/combat/REVERSALS.md", "9 open item", r"^- what each \*\*dazed counter\*\* plays"),
    ("docs/combat/HFSM-BLUEPRINT.md", "4 tree: 104", r"104 roll-away dodge"),
    ("docs/combat/HFSM-BLUEPRINT.md", "4.3 dazedFamily", r"^\|`dazedFamily`\|"),
    ("docs/combat/HFSM-BLUEPRINT.md", "5.2 dazed L grab counter", r"^\|Target is dazed-family, pressed L under 3 updates ago"),
    ("docs/combat/HFSM-BLUEPRINT.md", "5.2 dazed A role swap", r"or pressed A under 3 updates ago while dazed"),
    ("docs/combat/HFSM-BLUEPRINT.md", "7.1 stun type 2", r"^\|2\|the receiver at the end of every move"),
    ("docs/combat/MOVE-SYSTEM.md", "10.2 dazed-counter check first", r"^\|dazed, doubled over or staggering \(50 / 51 / 53\)\|"),
    ("docs/combat/MOVE-SYSTEM.md", "10.2 from behind", r"^2\. \*\*From behind\.\*\*"),
    ("docs/combat/COMBAT.md", "player text: dazed counter", r"^A dazed, doubled-over or staggering wrestler who presses R, L or A"),
    ("docs/combat/CPU-SPEC.md", "CPU defense rule", r"use a delayed `L` in a supported dazed/lock-up/ground receiver window"),
    ("docs/combat/PACKAGE-I-CONTRACT-AUDIT.md", "Package I: dazed branch", r"^For `50/51/53`, the current branch checks L"),
    ("docs/combat/PACKAGE-I-CONTRACT-AUDIT.md", "Package I: disambiguate", r"dazed A swap directly\. Disambiguate that contract"),
    ("docs/combat/IMPLEMENTATION-DECISIONS.md", "recovery remaining hooks (153)", r"^\|Recovery remaining hooks\|"),
]

# (file, label, regex, count) — up to `count` matching lines.
CODE_LINES = [
    ("src/game/combat/reversals.ts", "ReversalGap 'dazed counter'", r'\| "dazed counter"', 1),
    ("src/game/combat/reversals.ts", "dazedCounter option", r"readonly dazedCounter\?:", 1),
    ("src/game/combat/reversals.ts", "grabResponse", r"grabResponse\(grabber: Wrestler", 1),
    ("src/game/combat/reversals.ts", "dazed-family test", r"\[STATE\.DAZED, STATE\.DOUBLED_OVER, STATE\.STAGGERING\]", 1),
    ("src/game/combat/reversals.ts", "L or A press age (no held test, no R)", r"pressAge\(BUTTON\.L\) < 3 \|\| target\.pad\.pressAge\(BUTTON\.A\) < 3", 1),
    ("src/game/combat/reversals.ts", "companion exclusion", r"if \(this\.options\.companion\(target\)\) return false;", 1),
    ("src/game/combat/reversals.ts", "hook call / gap", r"this\.options\.dazedCounter\?\.\(grabber, contact, match\)", 1),
    ("src/game/combat/reversals.ts", "simultaneous grab swap", r"target\.state === STATE\.GRAPPLE_ATTEMPT", 1),
    ("src/game/combat/reversals.ts", "state 6 evade end", r"private updateEvade", 1),
    ("src/game/combat/strikes.ts", "strike contact", r"private contact\(w:Wrestler,target:Wrestler", 1),
    ("src/game/combat/strikes.ts", "guard branch (76/77 only)", r"if\(target\.state===76 \|\| target\.state===77\)", 1),
    ("src/game/combat/strikes.ts", "ordinary reaction", r"this\.options\.reactions\.receive\(w,target,instance\.flags,record,behind,match,0,slot\);", 2),
    ("src/game/combat/strikeGeometry.ts", "hitFromBehind", r"export function hitFromBehind", 1),
    ("src/game/combat/reactionRules.ts", "stagger file 12543+behind", r"if \(size === \"stagger\"\) return 12543", 1),
    ("src/game/combat/reactionRules.ts", "end codes 3/4 -> 51/50", r"if \(code === 3\) return 51;", 1),
    ("src/game/combat/types.ts", "STATE table (no 104)", r"GUARD: 76, BLOCK: 77", 1),
    ("src/game/combat/stateRegistry.ts", "leaf range 0..210", r"definition\.id > 210", 1),
    ("src/game/combat/transitions.ts", "dazed/doubled step-1 protection", r"case STATE\.DOUBLED_OVER:", 1),
    ("src/game/combat/recovery.ts", "stun leaves 50/51/52", r"\[\[50, \"dazed\"\], \[51, \"doubled over\"\]", 1),
    ("src/game/combat/locomotion.ts", "state 48 stance", r"id: 48, name: \"back to stance\"", 1),
    ("src/game/combat/cpu/actions.ts", "STUN_LEAVES", r"const STUN_LEAVES", 1),
    ("src/game/combat/cpu/actions.ts", "counter:dazed action (tap L)", r"counter:dazed", 1),
    ("src/game/combat/cpu/actions.ts", "certificate dazedRoll", r"dazedRoll: Boolean\(input\.defense\?\.dazedRoll\)", 1),
    ("src/game/combat/cpu/policy.ts", "policy dazed threat", r"Dazed receiver timed counter", 1),
    ("src/game/combat/cpu/policy.ts", "mash/dazed interplay", r"Check if a dazed timed counter is also applicable", 1),
    ("src/ui/combat/matchBootstrap.ts", "dazedCounterSupported option", r"readonly dazedCounterSupported\?: boolean;", 1),
    ("src/ui/combat/matchBootstrap.ts", "certificate dazedRoll from option", r"dazedRoll: Boolean\(options\.dazedCounterSupported\)", 1),
    ("src/ui/combat/strikePreview.ts", "Reversals construction (no dazedCounter)", r"this\.reversals=new Reversals\(\{", 1),
    ("src/ui/combat/strikePreview.ts", "stun playback 50/51", r"if\(w\.state===50\)return \{", 1),
    ("src/ui/combat/strikePreview.ts", "153 recovery unresolved", r"if\(state===153\)return null;", 1),
    ("src/data/combat/animations.ts", "engine-CSV end turn sign", r"endTurn:moveTiming\?\.endTurn \?\? \(engine \? 0-csvNumber", 1),
    ("tests/combat/cpuIntegration.test.ts", "scripted human: B mash in 49/50/51", r"w\.state === 49 \|\| w\.state === 50 \|\| w\.state === 51", 1),
    ("tests/combat/cpuIntegration.test.ts", "scripted human: R press in 1", r"if \(mod === 9\) return padWord\(BUTTON\.R, BUTTON\.R\);", 1),
    ("tests/combat/cpuIntegration.test.ts", "directed certificate dazedRoll false", r"expect\(directedCert\.defense\.dazedRoll\)\.toBe\(false\);", 1),
]


def quote(path: str, pattern: str, count: int = 1) -> list[dict]:
    rx = re.compile(pattern)
    out = []
    for i, line in enumerate((c.REPO / path).read_text().splitlines(), 1):
        if rx.search(line):
            out.append({"line": i, "text": line.strip()})
            if len(out) >= count:
                break
    return out


def identity(fid: int) -> dict:
    paths = c.glb_index().get(fid, [])
    heads = c.glb_headers()
    cat_by_path = c.catalog_by_path()
    clip_id = c.file_map().get(fid)
    rows = []
    for p in paths:
        h = heads[p]
        entry = cat_by_path.get(p)
        rows.append({"path": p, "embedded_asset_file": h["asset_file"], "embedded_animation_file": h["anim_file"],
                     "embedded_name": h["name"], "played_half_frames": h["played_half_frames"],
                     "catalog_id": entry["id"] if entry else None,
                     "catalog_name": entry["name"] if entry else None,
                     "catalog_group": entry["group"] if entry else None,
                     "catalog_move_records": [m["record"] for m in (entry or {}).get("moves", [])],
                     "catalog_identical_to": [x["id"] for x in (entry or {}).get("identical_to", [])]})
    eng = c.engine_rows().get(fid)
    via_records = any(r_["catalog_move_records"] for r_ in rows)
    return {"glbs": rows, "file_map_clip_id": clip_id,
            "file_map_clip_is_embedded_glb": bool(clip_id) and any(r_["catalog_id"] == clip_id for r_ in rows),
            "runtime_identity": ("file map" if clip_id else "catalog move records" if via_records else "none"),
            "engine_csv": None if eng is None else {
                "name": eng["anvil_name"], "length_updates": int(eng["length_updates"]), "end_code": int(eng["end_code"]),
                "end_code_next_state": eng["end_code_next_state"], "end_turn_units": int(eng["end_turn_units"]),
                "end_turn_deg": float(eng["end_turn_deg"]), "engine_end_turn_deg": round(c.engine_end_turn(fid), 3),
                "used_by": eng["used_by"]}}


def main():
    out_dir = Path(sys.argv[1])
    ps = {r_["state_id"]: r_ for r_ in c.read_csv("nm-player-states.csv")}
    eng = c.engine_rows()
    timing = [r_ for r_ in c.read_csv("nm-move-timing.csv") if int(r_["anim_file"]) in TIMING_FILES]
    masters = [r_ for r_ in c.read_csv("nm-master-moves.csv") if r_["master_id"] in ("7760", "7770")]
    slot_map = [r_ for r_ in c.read_csv("nm-slot-map.csv") if r_["slot"] in ("104", "105", "208")]
    movesets = [r_ for r_ in c.read_csv("nm-resolved-movesets.csv") if r_["slot"] == "208"]
    by_master = {}
    for r_ in movesets:
        by_master[r_["master_id"]] = by_master.get(r_["master_id"], 0) + 1
    # The last commit that touched anything this packet reads (stable across commits that only add the packet).
    inputs = sorted({d for d, _, _ in SPEC_LINES} | {f for f, _, _, _ in CODE_LINES}
                    | {"data/reference/no-mercy", "data/animations", "assets/animations", "assets/environments"})
    try:
        head = subprocess.run(["git", "-C", str(c.REPO), "log", "-1", "--format=%H", "--", *inputs],
                              capture_output=True, text=True, check=True).stdout.strip() or None
    except (OSError, subprocess.CalledProcessError):
        head = None
    facts = {
        "inputs_last_commit": head,
        "inputs": inputs,
        "player_states": {s: ps[s] for s in STATES},
        "engine_rows": {str(f): eng[f] for f in ENGINE_FILES if f in eng},
        "engine_rows_missing": [f for f in ENGINE_FILES if f not in eng],
        "move_timing_rows": [{k: r_[k] for k in ("record_index", "name", "role", "anim_file", "anvil_anim_name",
                                                 "length_half_frames", "end_code", "end_state_if_record_lets_it_pick",
                                                 "end_angle_deg")} for r_ in timing],
        "master_moves_slot_208": masters,
        "slot_map": slot_map,
        "slot_208_roster_masters": by_master,
        "identity": {str(f): identity(f) for f in IDENTITY_FILES},
        "spec_lines": [{"doc": d, "label": lab, "quotes": quote(d, rx)} for d, lab, rx in SPEC_LINES],
        "code_lines": [{"file": f, "label": lab, "quotes": quote(f, rx, n)} for f, lab, rx, n in CODE_LINES],
    }
    missing = [x["label"] for x in facts["spec_lines"] + facts["code_lines"] if not x["quotes"]]
    facts["unmatched_patterns"] = missing
    c.write_json(out_dir / "facts.json", facts)
    print(f"facts: {len(facts['engine_rows'])} engine rows, {len(facts['identity'])} identities, "
          f"{len(facts['spec_lines'])} spec and {len(facts['code_lines'])} code quotes, unmatched {missing}")


if __name__ == "__main__":
    main()
