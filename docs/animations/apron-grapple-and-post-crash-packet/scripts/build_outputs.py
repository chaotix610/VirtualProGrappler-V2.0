"""Merge the stage outputs into the packet's analysis.json.

    python3 -I build_outputs.py <work_dir> <analysis.json>

Inputs (all in <work_dir>): facts.json (facts.py), scan.json (scan.py), prepare.json (prepare.py),
study.json (blender_study.py) and sheets.json (build_sheet.py). The prepare-stage "top" lists are dropped
because the Blender study re-measures the same candidates; everything else is kept.
"""
import json
import os
import sys

APRON = {"1": (11890, 11891), "2": (13070, 13071), "3": (13072, 13073), "4": (13074, 13075),
         "5": (12912, 12913), "6": (12914, 12915), "154": (16870, 16871)}


def best(fits):
    name, v = min(fits.items(), key=lambda kv: kv[1]["cm"])
    return {"reference": name, "cm": v["cm"], "yaw_deg": v["yaw_deg"]}


def identity(t):
    first = t["start_nearest_library_poses"][0]
    last = t["end_nearest_library_poses"][0]
    return {
        "path": t["path"], "samples": t["samples"],
        "sample_identical_files": [i["file"] for i in t["identical"]],
        "facing_deg_first_last": t["facing_deg"], "pelvis_y_m_first_min_last": t["pelvis_y_m"],
        "root_travel_m_lateral_forward": t["root_travel_m"],
        "start_best_reference": best(t["start_reference_fits"]),
        "end_best_reference": best(t["end_reference_fits"]),
        "start_nearest_library_pose": {k: first[k] for k in ("file", "frame", "cm", "path")},
        "end_nearest_library_pose": {k: last[k] for k in ("file", "frame", "cm", "path")},
    }


def main():
    work, out = sys.argv[1], sys.argv[2]
    load = lambda name: json.load(open(os.path.join(work, name)))
    facts, scan, prep, study, sheets = (load(n) for n in
                                        ("facts.json", "scan.json", "prepare.json", "study.json", "sheets.json"))
    part_a = {}
    for kind, k in prep["part_a"].items():
        contexts = {}
        for ctx, c in k["contexts"].items():
            contexts[ctx] = {key: v for key, v in c.items() if key != "by_facing"}
            contexts[ctx]["by_facing"] = {face: {key: v for key, v in f.items() if key != "top"}
                                          for face, f in c.get("by_facing", {}).items()}
        part_a[kind] = {key: v for key, v in k.items() if key != "contexts"}
        part_a[kind]["contexts"] = contexts
        part_a[kind]["blender"] = study["part_a"].get(kind, {})
    part_b = dict(prep["part_b"])
    part_b["setups"] = {key: dict(s, blender=study["part_b"][key]) for key, s in prep["part_b"]["setups"].items()}
    analysis = {
        "packet": "apron-grapple-and-post-crash-packet",
        "regenerate": "docs/animations/apron-grapple-and-post-crash-packet/scripts/run_all.sh",
        "blender": study["blender"],
        "conventions": {
            "units": "engine metres, +Y up, clips face +Z; combat units are centimetres (nm-ring-geometry.csv)",
            "pair_placement": "receiver root relative to the actor root in actor-local space, plus receiver yaw",
            "ring_props": "ring-standard.glb through the B2 match-scene wrapper; raw_is_war, royal_rumble and "
                          "monday_nitro share it, and no arena JSON carries a collision field",
            "contexts": {"F>A": "actor on the floor, receiver on the apron (+0.90 m)",
                         "F>R": "actor on the floor, receiver inside the ropes (+0.90 m)",
                         "A>R": "actor on the apron, receiver in the ring (same level)"},
            "facing": "receiver facing relative to the side-0 outward normal: out (towards the floor wrestler), "
                      "in (back turned) or side, split at +-60 degrees; 'catalog' rows are the approved placements",
        },
        "facts": facts,
        "scan": {key: v for key, v in scan.items() if key not in ("targets", "seconds", "decode_seconds")},
        "identities": {str(f): identity(scan["targets"][str(f)]) for pair in APRON.values() for f in pair}
        | {f: identity(scan["targets"][f]) for f in ("12625", "12603", "12005", "12003", "12147", "12148", "12149")},
        "scan_targets": scan["targets"],
        "part_a": part_a,
        "part_b": part_b,
        "props": prep["props"],
        "sheets": sheets,
    }
    with open(out, "w") as fh:
        json.dump(analysis, fh, indent=1)
        fh.write("\n")
    print(f"wrote {out} ({os.path.getsize(out) // 1024} KiB)")


main()
