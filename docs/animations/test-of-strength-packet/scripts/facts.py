"""Collects every reference to the Test of Strength content into analysis.json.

    python3 -I docs/animations/test-of-strength-packet/scripts/facts.py <analysis.json>

Sources: data/combat/move-slots.json (slot 153), data/reference/no-mercy/*.csv (records 735/736, their master ids,
timings, reversal variants, movesets, and any mention of the 11945-11950 engine clips), data/animations/animations.json
(catalog paths) and the back-hold packet's chain fits (docs/animations/back-hold-run-option-packet/analysis.json).
"""
import csv, json, sys
from pathlib import Path
sys.dont_write_bytecode = True
REPO = Path(__file__).resolve().parents[4]
REF = REPO / "data/reference/no-mercy"
CHAIN = [11945, 11946, 11947, 11948, 11949, 11950]
MOVES = [15456, 15457, 15458, 15459]

def rows(name): return list(csv.DictReader(open(REF / name)))
slots = json.loads((REPO / "data/combat/move-slots.json").read_text())
slots = slots["slots"] if isinstance(slots, dict) else slots
slot153 = next(s for s in slots if s.get("slot") == 153)
data = {r["record_index"]: r for r in rows("nm-move-data.csv")}
masters = [r for r in rows("nm-master-moves.csv") if r["attacker_anim_file"] in ("15456", "15458")]
master_ids = {r["master_id"] for r in masters}
movesets = rows("nm-resolved-movesets.csv")
variants = {r["record"]: r for r in rows("nm-reversal-variants.csv")}
timing = [r for r in rows("nm-move-timing.csv") if r["anim_file"] in map(str, MOVES)]
catalog = {x["path"]: x for x in json.loads((REPO / "data/animations/animations.json").read_text())["animations"]}
sys.path.insert(0, str(REPO / "docs/characters/skinned-renderer-rig-packet/scripts"))
import rig_tools as rt  # noqa: E402

mentions = {}
for f in sorted(REF.glob("*.csv")):
    for i, line in enumerate(f.read_text().splitlines()[1:], 2):
        cells = line.split(",")
        for c in CHAIN[:-1]:  # 11950 is also an unrelated move master id; checked separately below
            if str(c) in cells: mentions.setdefault(str(c), []).append(f"{f.name}:{i}")
engine = [r for r in rows("nm-engine-animations.csv") if r["anim_id"] in map(str, CHAIN)]
chains = json.loads((REPO / "docs/animations/back-hold-run-option-packet/analysis.json").read_text())["chains"]
out = {
    "slot_153": {k: slot153.get(k) for k in ("slot_id", "slot_display_name", "trigger", "input", "conditions", "nm_categories")},
    "records": {rec: {k: data[rec][k] for k in ("aki_key", "attacker_anim_file", "receiver_anim_file", "base_damage",
                                                "pin_chance", "own_spirit_gain", "their_spirit_change")}
                | {"flags_hex": data[rec].get("flags_hex"), "reversible": variants[rec]["reversible"],
                   "reversal_styles": [variants[rec][f"style{i}"] for i in range(6)]}
                for rec in ("735", "736")},
    "master_ids": sorted(master_ids),
    "movesets_with_master": sum(1 for r in movesets if r["master_id"] in master_ids),
    "moveset_rows_checked": len(movesets),
    "timing": [{k: r[k] for k in ("record_index", "role", "anim_file", "length_half_frames", "end_code", "location_after_t0_low")} for r in timing],
    "catalog": {f: {"path": rt.path_of(f), "name": (catalog.get(rt.path_of(f), {}).get("moves") or [{}])[0].get("name")} for f in CHAIN + MOVES},
    "chain_clip_mentions_in_reference_tables": mentions,
    "chain_clips_in_engine_animation_table": [r["anim_id"] for r in engine],
    "chain_fits_cm": {str(f): {"from": [[p["file"], p["cm"]] for p in chains[str(f)]["predecessors"][:3]],
                               "to": [[s["file"], s["cm"]] for s in chains[str(f)]["successors"][:3]]}
                      for f in CHAIN if str(f) in chains},
}
Path(sys.argv[1]).write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps({k: out[k] for k in ("master_ids", "movesets_with_master", "moveset_rows_checked",
                                       "chain_clip_mentions_in_reference_tables", "chain_clips_in_engine_animation_table")}))
print(json.dumps(out["chain_fits_cm"]))
