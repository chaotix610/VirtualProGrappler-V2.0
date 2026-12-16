"""Merge the stage outputs into the packet's analysis.json.

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Inputs (all in <work_dir>): facts.json (facts.py), scan.json (glb_scan.py), measure.json (measure.py),
prepare.json (prepare.py), study.json (blender_study.py) and sheets.json (build_sheet.py). Dropped: the scan's
wall-clock time, the per-mesh prop list (the per-group summary stays) and, inside the scan classes, the per-group
start/end fits other than the best one. Everything else is kept.
"""
import json
import os
import sys

sys.dont_write_bytecode = True


def best(fits):
    g, v = min(fits.items(), key=lambda kv: (kv[1]["cm"], kv[0]))
    return {"group": g, "cm": v["cm"], "yaw": v["yaw"], "ref": v["ref"], "frame": v["frame"]}


def member(m):
    keep = ("path", "file", "name", "samples", "pelvis_y_m", "travel_m", "travel_horizontal_m", "hips_turn_deg",
            "min_joint_y_m", "dazed_specific_start")
    out = {k: m[k] for k in keep if k in m}
    out["start_best"] = best(m["start"])
    out["end_best"] = best(m["end"])
    return out


def main():
    work, out = sys.argv[1], sys.argv[2]

    def load(name):
        with open(os.path.join(work, name)) as fh:
            return json.load(fh)
    facts, scan, measure, prep, study, sheets = (load(n) for n in ("facts.json", "scan.json", "measure.json",
                                                                    "prepare.json", "study.json", "sheets.json"))
    roll = measure["motion"]["11887"]
    seams = measure["start_seams"]["11887"]
    analysis = {
        "packet": "dazed-counter-packet",
        "regenerate": "docs/animations/dazed-counter-packet/scripts/run_all.sh",
        "blender": study["blender"],
        "conventions": {
            "units": "engine metres, +Y up, clips face +Z, clip +X is the wrestler's left; combat walls and sweeps "
                     "in centimetres (nm-ring-geometry.csv)",
            "rotate": "rotate(v, yaw) = (x cos + z sin, z cos - x sin); a body at yaw Y faces bearing Y",
            "pose_fit": "pelvis-relative mean distance of the 19 catalog joints after the best yaw about +Y (cm)",
            "seam": "world mean joint distance (cm) between the outgoing pose and the incoming pose drawn the way "
                    "the runtime would draw them (same body position, root motion extracted)",
            "end_turn": "engine-CSV rule endTurn = -end_turn_units * 360 / 4096 (animations.ts clipDefinition); "
                        "move-CSV turns 360 - deg / -deg (timing.ts)",
            "props": "ring-standard.glb through the B2 match-scene wrapper; barricade.glb through RAW_ENVIRONMENT; "
                     "ring-steps.glb through MATCH_STEPS (matchArenaPresets.ts)",
        },
        "key_numbers": {
            "11887_samples": roll["samples"],
            "11887_root_travel_m": roll["root_travel_m"],
            "11887_engine_end_turn_deg": roll["engine_end_turn_deg"],
            "11887_lowest_vertex_y_m": roll["lowest_vertex_y_m"],
            "11887_end_pose_fits": roll["end_pose_fits"],
            "11887_vs_15320": scan["pairs"]["11887_vs_15320"]["posture_cm_mean"],
            "rotation_15320_to_11887": measure["rotation_15320_to_11887"],
            "start_seam_keep_yaw_cm": {k: v["keep_yaw_cm"] for k, v in seams.items()},
            "end_seams_cm": {k: v["engine_end_turn_cm"] for k, v in measure["end_seams"]["11887"].items()},
            "ring_pushed_fraction": prep["ring_sweep"]["pushed_fraction"],
            "floor_pushed_fraction": prep["floor_sweep"]["pushed_fraction"],
            "rope_clearance_cm": {k: v["clear_from_cm"] for k, v in prep["rope_clearance"]["by_heading_deg"].items()},
            "roll_direction": measure["roll_direction"],
        },
        "facts": facts,
        "scan": {
            **{k: v for k, v in scan.items() if k not in ("classes", "decode_seconds")},
            "classes": {k: [member(m) for m in v] for k, v in scan["classes"].items()},
        },
        "measure": measure,
        "boundary": {k: v for k, v in prep.items() if k != "prop_meshes"},
        "blender_part_a": study["part_a"],
        "sheets": sheets,
    }
    with open(out, "w") as fh:
        json.dump(analysis, fh, indent=1)
        fh.write("\n")
    print(f"wrote {out} ({os.path.getsize(out) // 1024} KiB)")


main()
