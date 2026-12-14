"""Reference-table facts for shared apron grapples (134/135, 156/157) and the post crash (state 22).

    python3 -I docs/animations/apron-grapple-and-post-crash-packet/scripts/facts.py <out_dir>

Pure Python. Joins every clip of interest against all reference CSVs (engine animations, move data/timing, slot map,
master moves, resolved movesets, reversal variants, strike hits) and the animation catalog / file map, quotes the
state rows and the ring-geometry trigger rows, and greps every CSV for anything else that names state 22 or a post.
Writes facts.json.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as c  # noqa: E402

CLIPS = sorted({f for pair in c.APRON.values() for f in pair} | {11902, 11903, 12625, 12603, 12147, 12148, 12149,
                                                                   12005, 12003, 12004, 12520})
CSVS = ["nm-engine-animations.csv", "nm-move-data.csv", "nm-move-timing.csv", "nm-slot-map.csv",
        "nm-master-moves.csv", "nm-resolved-movesets.csv", "nm-reversal-variants.csv", "nm-strike-hits.csv",
        "nm-player-states.csv", "nm-movement.csv", "nm-ring-geometry.csv", "nm-ai.csv"]
ANIM_COLUMNS = {"nm-engine-animations.csv": ["anim_id"], "nm-move-data.csv": ["attacker_anim_file", "receiver_anim_file"],
                "nm-move-timing.csv": ["anim_file"], "nm-master-moves.csv": ["attacker_anim_file", "receiver_anim_file"]}


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    tables = {name: c.read_csv(name) for name in CSVS if (c.REF / name).exists()}
    res = {"tables_read": {k: len(v) for k, v in tables.items()}}

    states = {r["state_id"]: r for r in tables["nm-player-states.csv"]}
    res["states"] = {s: {k: states[s][k] for k in ("handler", "anvil_family_label", "label", "role", "entered_from",
                                                     "leaves_to", "tag", "sample_animations", "notes")}
                     for s in ("21", "22", "23", "46", "49", "134", "135", "156", "157")}

    # Animation-id joins: only columns that hold animation files (master_id / slot numbers can collide with ids).
    joins = {}
    for fid in CLIPS:
        hits = {}
        for name, cols in ANIM_COLUMNS.items():
            rows = [r for r in tables[name] if any(r.get(col) == str(fid) for col in cols)]
            if rows:
                keep = ("record_index", "name", "role", "anvil_name", "anvil_anim_name", "length_updates",
                        "length_half_frames", "end_code", "end_code_next_state", "end_state_if_record_lets_it_pick",
                        "end_angle_deg", "travel_horizontal_m", "travel_y_m", "used_by", "location_after_t0_low",
                        "master_id", "damage_record")
                hits[name] = [{k: r[k] for k in keep if k in r} for r in rows]
        catalog = c.rt.catalog()
        fmap = {e["file"]: e["clipId"] for e in json.loads(c.rt.FILE_MAP.read_text())["animations"]}
        entry = next((a for a in catalog["animations"] if a["id"] == fmap.get(fid)), None)
        joins[str(fid)] = {"glb": c.glb_index().get(fid), "file_map_clip": fmap.get(fid),
                           "catalog": None if entry is None else {k: entry.get(k) for k in ("id", "path", "name",
                                                                                            "played_half_frames",
                                                                                            "samples", "placement")},
                           "csv": hits}
    res["clip_joins"] = joins

    # master_id collisions that look like animation ids (documented so nobody mistakes them for joins).
    masters = {r["master_id"]: r for r in tables["nm-master-moves.csv"]}
    res["master_id_collisions"] = {str(f): {k: masters[str(f)][k] for k in ("damage_record", "attacker_anim_file",
                                                                            "receiver_anim_file")}
                                   for f in CLIPS if str(f) in masters}

    records = {r["record_index"]: r for r in tables["nm-move-data.csv"]}
    res["records"] = {i: {k: records[i][k] for k in ("aki_key", "name", "attacker_anim_file", "receiver_anim_file",
                                                     "base_damage", "flags_hex", "flags_set")}
                      for i in ("717", "718", "744", "746")}
    res["record_timing"] = [{k: r[k] for k in ("record_index", "role", "anim_file", "anvil_anim_name",
                                               "length_half_frames", "end_code", "end_state_if_record_lets_it_pick",
                                               "end_angle_deg", "location_after_t0_low")}
                            for r in tables["nm-move-timing.csv"] if r["record_index"] in ("717", "718", "744", "746")]

    slots = {r["slot"]: r for r in tables["nm-slot-map.csv"]}
    res["slots"] = {s: {k: slots[s][k] for k in ("category", "states", "input", "conditions", "tag", "notes")}
                    for s in ("73", "145", "146", "147", "148", "149", "150", "151", "152", "154", "218", "219",
                              "220", "221", "287") if s in slots}

    geom = c.geometry_rows()
    res["ring_geometry_rows"] = {k: {kk: v[kk] for kk in ("x_min", "x_max", "z_min", "z_max", "y_min", "y_max",
                                                           "what_touching_it_allows", "tag", "notes")}
                                 for k, v in geom.items() if re.search(r"post|skirt|steps|apron box", k)}
    res["movement_rows"] = [r for r in tables["nm-movement.csv"] if re.search(r"post", json.dumps(r), re.I)]

    # Anything else that names state 22, a ring post, or the shared apron grapple family.
    pat_state22 = re.compile(r"(^|[^0-9.])22 (whipped|hits|into)|state 22|-> ?22\b|→ ?22\b", re.I)
    pat_post = re.compile(r"ring post|\bposts?\b", re.I)
    pat_apron = re.compile(r"grappl(ing|ed) from the apron|ringside grapple|from ringside|pull out of ring", re.I)
    mentions = {"state_22": [], "post": [], "apron_grapple": []}
    for name, rows in tables.items():
        for i, r in enumerate(rows):
            text = " | ".join(f"{k}={v}" for k, v in r.items() if v)
            for key, pat in (("state_22", pat_state22), ("post", pat_post), ("apron_grapple", pat_apron)):
                if pat.search(text):
                    mentions[key].append({"table": name, "row": i + 2, "text": text[:400]})
    res["mentions"] = mentions
    res["summary"] = {
        "state_22_clip": "12625 (engine row 'Animation 12625', used_by '22 whipped into a ring post'); no move record, "
                         "timing row, slot or catalog entry",
        "state_22_trigger": "ring posts row: whipped runner within 55 units of (+-280, +-280) -> 22; "
                            "nm-movement 'ring post radius' 55 -> state 22",
        "shared_apron_rows": "no engine-animation, timing or move-data row for 11890/11891, 13070-13075, 12912-12915; "
                             "12912/12913 are sample-identical to records 717/718 files 16041-16044",
    }
    c.dump(res, out / "facts.json")
    print(f"facts: {len(joins)} clips joined; mentions state22 {len(mentions['state_22'])}, post {len(mentions['post'])}, "
          f"apron {len(mentions['apron_grapple'])}")


if __name__ == "__main__":
    main()
