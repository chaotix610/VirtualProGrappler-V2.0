"""Source and catalog facts for the kick catch, states 105/106 (pure Python, read-only).

    python3 -I docs/animations/kick-catch-packet/scripts/facts.py <work_dir>

* The two shared catch GLBs: embedded asset.extras.animation_file / animation extras.file, names, sample counts, and
  their catalog entries; whether files 11888/11889 appear in the runtime file map, nm-engine-animations.csv or
  nm-move-timing.csv (their gameplay-timing sources), and the neighbouring engine files 11877-11895.
* nm-player-states.csv rows of states 100, 101, 105, 106 (sample animation names, window, follow-up slots).
* Every timing row whose Anvil animation name mentions a catch, and the record-170 join of 13577/13578
  (masters, family bases, slot assignments, continuation parents in data/combat/reference-setup.json).
* Records whose link slot is 183 (source entries into the catcher's A follow-up).
* Slots 174/175/182-185 for all 256 costume movesets (nm-resolved-movesets.csv) joined to the 64 reference
  wrestlers (_all-wrestlers.json costume indices) and the 23 playable Production Singles wrestlers
  (src/data/combat/singlesRoster.ts; AKI Man borrows Steve Austin's moveset), with every used master's record,
  actor/receiver files, both timing rows, link slot, flags, receiver catalog placement and GLB identity.
Writes facts.json in work_dir.
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kc_common as kc  # noqa: E402

SLOTS = (174, 175, 182, 183, 184, 185)


def timing_row(t: dict) -> dict:
    keys = ["role", "anim_file", "anvil_anim_name", "length_half_frames", "end_code", "end_angle_deg", "repeat_flag",
            "location_after_t0_low", "window_begin_effective", "window_end_effective", "t9_reversal_frame_effective"]
    return {k: t[k] for k in keys}


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    records = {r["record_index"]: r for r in kc.read_csv("nm-move-data.csv")}
    masters = {r["master_id"]: r for r in kc.read_csv("nm-master-moves.csv")}
    timing = defaultdict(list)
    timing_by_file = defaultdict(list)
    for t in kc.read_csv("nm-move-timing.csv"):
        timing[t["record_index"]].append(t)
        timing_by_file[int(t["anim_file"])].append(t)
    engine = {int(r["anim_id"]): r for r in kc.read_csv("nm-engine-animations.csv")}
    states = {r["state_id"]: r for r in kc.read_csv("nm-player-states.csv")}
    slot_map = {r["slot"]: r for r in kc.read_csv("nm-slot-map.csv")}
    file_map = {e["file"]: e["clipId"] for e in json.loads((kc.REPO / "data/animations/animation-file-map.json").read_text())["animations"]}
    setup = json.loads((kc.REPO / "data/combat/reference-setup.json").read_text())
    cat_by_file = kc.catalog_by_file()

    # 1. Catch GLB identities.
    glbs = {}
    for fid, path in kc.CATCH_PATHS.items():
        g = kc.glb_json_head(kc.ANIM / path)
        a = g["animations"][0]
        entry = cat_by_file[fid]
        glbs[str(fid)] = {
            "path": path, "asset_extras": g["asset"].get("extras"), "generator": g["asset"].get("generator"),
            "animation_name": a.get("name"), "animation_extras": a.get("extras"),
            "catalog": {k: entry.get(k) for k in ("id", "name", "role", "keyframes", "played_half_frames", "samples",
                                                  "duration_seconds", "shared_by_all_wrestlers", "pair", "placement",
                                                  "moves", "identical_to", "notes")},
            "in_runtime_file_map": fid in file_map, "file_map_clip": file_map.get(fid),
            "in_engine_animations_csv": fid in engine, "in_move_timing_csv": fid in timing_by_file,
        }
    neighbours = []
    for fid in range(11877, 11896):
        p = kc.file_paths().get(fid)
        e = cat_by_file.get(fid)
        neighbours.append({"file": fid, "path": p, "catalog_name": e["name"] if e else None,
                           "engine_csv": engine[fid]["anvil_name"] if fid in engine else None,
                           "engine_used_by": engine[fid]["used_by"] if fid in engine else None,
                           "file_map": file_map.get(fid)})

    # 2. States.
    state_rows = {s: states[s] for s in ("76", "77", "100", "101", "104", "105", "106")}

    # 3. Catch-named timing rows and the record-170 join.
    catch_named = [dict(record=t["record_index"], name=t["name"], **timing_row(t)) for rows in timing.values() for t in rows
                   if "catch" in t["anvil_anim_name"].lower() or "caught" in t["anvil_anim_name"].lower()]
    r170_masters = [m for m in masters.values() if m["damage_record"] == "170"]
    families = []
    resolved = kc.read_csv("nm-resolved-movesets.csv")
    for m in r170_masters:
        base = m["family_base"]
        parent = masters.get(base)
        uses = Counter((r["slot"], r["master_id"], r["filled_by"]) for r in resolved if r["master_id"] in (base, m["master_id"]))
        families.append({
            "continuation_master": int(m["master_id"]), "family_base": int(base),
            "parent_record": parent["damage_record"] if parent else None,
            "parent_name": records[parent["damage_record"]]["name"] if parent else None,
            "parent_files": [parent["attacker_anim_file"], parent["receiver_anim_file"]] if parent else None,
            "base_in_continuation_parents": int(base) in setup["continuationParents"],
            "slot_uses_by_costume": [{"slot": k[0], "master": k[1], "filled_by": k[2], "costumes": v} for k, v in sorted(uses.items())],
        })
    record170 = {"record": {k: records["170"][k] for k in ("record_index", "aki_key", "name", "attacker_anim_file",
                                                          "receiver_anim_file", "link_slot", "flags_hex", "flags_set")},
                 "timing": [timing_row(t) for t in timing["170"]],
                 "catalog": {str(f): {"id": cat_by_file[f]["id"], "path": cat_by_file[f]["path"],
                                      "moves": cat_by_file[f].get("moves"), "placement": cat_by_file[f].get("placement")}
                             for f in (13577, 13578)},
                 "families": families}

    # 4. Records linking to 183.
    link183 = []
    for rec, d in sorted(records.items(), key=lambda kv: int(kv[0])):
        if d["link_slot"] == "183":
            ms = sorted(int(m["master_id"]) for m in masters.values() if m["damage_record"] == rec)
            link183.append({"record": int(rec), "name": d["name"], "files": [d["attacker_anim_file"], d["receiver_anim_file"]],
                            "timing": [timing_row(t) for t in timing[rec]], "masters": ms[:6], "master_count": len(ms),
                            "receiver_placement": (cat_by_file.get(int(d["receiver_anim_file"])) or {}).get("placement")})

    # 5. Slot assignments.
    wrestlers = kc.wrestlers()
    costume = {c: w["id"] for w in wrestlers for c in w["costumeIndices"]}
    by_costume: dict[int, dict[int, int]] = defaultdict(dict)
    filled: dict[tuple, str] = {}
    for r in resolved:
        s = int(r["slot"])
        if s in SLOTS:
            by_costume[int(r["wrestler_id"])][s] = int(r["master_id"])
            filled[(int(r["wrestler_id"]), s)] = r["filled_by"]
    per_wrestler = {}
    costume_conflicts = []
    for w in wrestlers:
        sets = {c: by_costume.get(c, {}) for c in w["costumeIndices"]}
        distinct = {json.dumps(v, sort_keys=True) for v in sets.values()}
        if len(distinct) > 1:
            costume_conflicts.append(w["id"])
        first = sets[w["costumeIndices"][0]]
        named = {s["slot"]: s for s in w["moveset"]["slots"] if s["slot"] in SLOTS}
        per_wrestler[w["id"]] = {"rosterIndex": w["rosterIndex"], "costumes": w["costumeIndices"],
                                 "slots": {str(s): first.get(s) for s in SLOTS},
                                 "filled_by": {str(s): filled.get((w["costumeIndices"][0], s)) for s in SLOTS},
                                 "moveset_names": {str(s): (named.get(s) or {}).get("move") for s in SLOTS}}
    used_masters = sorted({m for v in per_wrestler.values() for m in v["slots"].values() if m is not None})
    master_rows = {}
    for mid in used_masters:
        m = masters[str(mid)]
        rec = records[m["damage_record"]]
        a, rcv = int(m["attacker_anim_file"]), int(m["receiver_anim_file"])
        rc = cat_by_file.get(rcv)
        ac = cat_by_file.get(a)
        master_rows[str(mid)] = {
            "master": mid, "record": int(m["damage_record"]), "family_base": int(m["family_base"]), "name": rec["name"],
            "actor_file": a, "receiver_file": rcv, "link_slot": int(rec["link_slot"]), "flags_hex": rec["flags_hex"],
            "flags": rec["flags_set"], "strike_points": [int(rec["attack_with_joint"]), int(rec["connect_point_1"]), int(rec["connect_point_2"])],
            "timing": [timing_row(t) for t in timing[m["damage_record"]]],
            "actor_timing_present": a in timing_by_file, "receiver_timing_present": rcv in timing_by_file,
            "actor_glb": kc.file_paths().get(a), "receiver_glb": kc.file_paths().get(rcv),
            "actor_catalog_id": ac["id"] if ac else None, "receiver_catalog_id": rc["id"] if rc else None,
            "receiver_placement": rc.get("placement") if rc else None,
            "continuation_parent": mid in setup["continuationParents"],
            "slots": sorted({int(s) for v in per_wrestler.values() for s, x in v["slots"].items() if x == mid}),
        }
    play = kc.playable()
    for p in play:
        p["slots"] = per_wrestler[p["moveset_from"]]["slots"]
    slot_counts = {str(s): Counter(v["slots"][str(s)] for v in per_wrestler.values()) for s in SLOTS}
    slot_counts_playable = {str(s): Counter(p["slots"][str(s)] for p in play) for s in SLOTS}
    facts = {
        "glbs": glbs, "neighbour_files": neighbours, "states": state_rows,
        "slot_map": {str(s): slot_map[str(s)] for s in SLOTS},
        "catch_named_timing_rows": catch_named, "record170": record170, "records_linking_183": link183,
        "wrestlers": per_wrestler, "costume_moveset_conflicts": costume_conflicts, "playable": play,
        "masters": master_rows,
        "slot_master_counts_64": {s: {str(k): v for k, v in sorted(c.items(), key=lambda kv: (-kv[1], str(kv[0])))} for s, c in slot_counts.items()},
        "slot_master_counts_23": {s: {str(k): v for k, v in sorted(c.items(), key=lambda kv: (-kv[1], str(kv[0])))} for s, c in slot_counts_playable.items()},
        "costume_movesets": len(by_costume),
    }
    kc.write_json(out / "facts.json", facts)
    print(f"facts: {len(wrestlers)} wrestlers ({len(by_costume)} costume movesets, {len(costume_conflicts)} with "
          f"costume differences), {len(play)} playable, {len(used_masters)} masters in slots {SLOTS}, "
          f"{len(link183)} records link 183, record 170 families {[f['family_base'] for f in families]}")


if __name__ == "__main__":
    main()
