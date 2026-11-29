"""Merges the stage outputs into the packet's analysis.json and proposed-catalog-manifest.json.

    python3 -I docs/animations/continuity-and-mat-gaps-packet/scripts/build_outputs.py <out_dir> <sim_recordings.json>

Reads <out_dir>/{continuity,mat_gaps,drag_bvh,mat_final}.json and writes, in the packet directory only,
analysis.json and proposed-catalog-manifest.json.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PACKET = HERE.parent
REPO = HERE.parents[3]

DESCRIPTIVE = {
    "entry": ("Dragging a downed opponent", "Being dragged on the mat"),
    "loop": ("Dragging a downed opponent", "Being dragged on the mat"),
    "letgo": ("Letting go of a dragged opponent", "Let go after being dragged"),
}
STEP_NO = {"entry": 1, "loop": 2, "letgo": 3}


def git_head():
    try:
        return subprocess.run(["git", "-C", str(REPO), "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    except OSError:
        return None


def counter_root_drift(rec):
    """T5: horizontal drift of each counter member's pelvis from its authored root path during 15021/15020 (wall push)."""
    sys.path.insert(0, str(HERE))
    import packet_tools as pt  # noqa: E402
    rt = pt.rt
    out = {}
    frames = rec["recordings"]["T5_counter_15021_15023"]["frames"]
    for member in ("P1", "P2"):
        seg = [f for f in frames[member] if f["file"] in (15020, 15021)]
        first = seg[0]
        clip = rt.decode_clip(rt.path_of(first["file"]))
        p0 = clip["P"][min(first["frame"], clip["samples"] - 1), 0]
        rows = []
        for f in seg:
            fi = min(f["frame"], clip["samples"] - 1)
            exp = [first["pose"][0][i] + v for i, v in enumerate(rt.qrot(rt.qyaw(first["yaw"]), (clip["P"][fi, 0] - p0) * 100))]
            rows.append(round(((f["pose"][0][0] - exp[0]) ** 2 + (f["pose"][0][2] - exp[2]) ** 2) ** 0.5, 2))
        out[member] = {"file": first["file"], "ticks": [seg[0]["tick"], seg[-1]["tick"]], "max_drift_cm": max(rows),
                       "final_drift_cm": rows[-1], "per_tick_drift_cm": rows}
    return out


def headline(cont, gaps, bvh, final):
    s = cont["sweep_summary"]
    rec = cont["recommended"]
    by = {(r["recording"], r["member"], r["tick"]): r for r in cont["transitions"]}
    stance = [r for r in cont["transitions"] if r["kind"] == "stance 48 -> 1"]
    return {
        "fk_vs_sim_pose_max_um": cont["fk_vs_sim_pose_max_um"],
        "form_l_models": cont["form_l_models"],
        "recommended_policy": rec, "sweep_choice": cont["sweep_choice"],
        "visible_seams": s[rec]["visible_events"],
        "median_peak_local_step_cm": {"today": s["N1_today"]["peak_local_step_cm"]["median"], rec: s[rec]["peak_local_step_cm"]["median"]},
        "median_reduction": s[rec]["median_reduction_vs_today"],
        "median_dev_from_sim_cm": s[rec]["max_dev_from_sim_cm"]["median_visible"],
        "pelvis_position_error_um": s[rec]["pelvis_position_error_um"], "pelvis_yaw_error_deg": s[rec]["pelvis_yaw_error_deg_max"],
        "fixed_bone_length_error_um": s[rec]["fixed_bone_length_error_um"],
        "stance_48_to_1_seam": {"events": len(stance), "joint_step_cm": stance[0]["joint_step_cm"], "bone_angle_deg": stance[0]["bone_angle_deg"]},
        "counter_actor_15020_15022_step_cm": by[("T5_counter_15021_15023", "P2", 79)]["joint_step_cm"]["max"],
        "counter_receiver_15021_15023_pop_cm": by[("T5_counter_15021_15023", "P1", 79)]["snap_pop_cm"]["max"],
        "drag_placements": {g["group"]: g["placement"] for g in final["drag"]},
        "drag_speed_cm_per_update": [g["speed_cm_per_update"] for g in final["drag"]],
        "roll_153_nearest_lying_cm": [c["end_nearest_lying_poses"][0]["best_yaw_dist_cm"] for c in gaps["roll_153"]["clips"]],
        "crawl_lying_travelling_loops": [r["file"] for r in gaps["pool_scan"]["lying_travelling_loops"]],
    }


def manifest(gaps, bvh, final, head):
    index = {g["group"]: g for g in gaps["drag"]["groups"]}
    entries, file_map, ids, timing, plan = [], [], [], {}, []
    for f in final["drag"]:
        g = index[f["group"]]
        approach = "head" if f["atHead"] else "feet"
        posture = "face down" if f["faceDown"] else "face up"
        group_ids = {}
        for row in g["identity"]:
            if row["step"] == "short":
                continue
            rel = row["path"].removeprefix("assets/animations/")
            stem = Path(rel).stem
            group_ids[(row["step"], row["role"])] = (stem, rel)
        for row in g["identity"]:
            if row["step"] == "short":
                continue
            step, role = row["step"], row["role"]
            stem, rel = group_ids[(step, role)]
            other = group_ids[(step, "receiver" if role == "actor" else "actor")]
            name = DESCRIPTIVE[step][0 if role == "actor" else 1]
            e = {
                "id": stem, "path": rel, "filename": Path(rel).name,
                "name": f"{name}, {posture}, at the {approach}, step {STEP_NO[step]} ({step})",
                "group": "shared", "directory": str(Path(rel).parent), "role": "actor" if role == "actor" else "target",
                "keyframes": (row["samples"] + 1) // 2, "played_half_frames": row["played_half_frames"], "samples": row["samples"],
                "duration_seconds": round(row["played_half_frames"] / 30, 4), "shared_by_all_wrestlers": True,
                "pair": {"target_id": other[0], "target_path": other[1]} if role == "actor" else {"actor_id": other[0], "actor_path": other[1]},
                "notes": [f"UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D1. Identified by motion (lying receiver travels "
                          f"{abs(f['clearance']['cycle_travel_m'])} m per loop cycle with the actor's grip); no source name or timing row."],
            }
            if role == "receiver":
                p = f["placement"]
                e["placement"] = {"translation_m": p["translation_m"], "yaw_degrees": p["yaw_degrees"],
                                  "rotation_xyzw": p["rotation_xyzw"], "status": "hypothesis"}
            entries.append(e)
            file_map.append({"file": row["file"], "clipId": stem})
            ids.append(stem)
            end_code = 0
            if step == "letgo":
                end_code = 2 if role == "actor" else (21 if f["faceDown"] else 20)
            timing[str(row["file"])] = {"length": row["played_half_frames"], "endCode": end_code, "endTurn": 0,
                                        "loop": step == "loop", "rootMotion": True,
                                        "source": "UNVERIFIED baked half-frames (no nm-engine-animations.csv / nm-move-timing.csv row)"}
        plan.append({"faceDown": f["faceDown"], "atHead": f["atHead"], "group": f["group"], "files": f["files"],
                     "placement": f["placement"], "anchorReceiver": True,
                     "cycle_updates": f["cycle_updates"], "cycle_travel_m": f["clearance"]["cycle_travel_m"],
                     "letgo_authored_at": f["letgo_authored_at"],
                     "lookahead_clearance_behind_actor_m": f["clearance"]["clearance_behind_actor_for_next_cycle_and_letgo_m"],
                     "entry_clearance_behind_actor_m": f["clearance"]["clearance_behind_actor_entry_then_letgo_m"],
                     "lateral_half_width_m": f["clearance"]["lateral_half_width_m"]})
    return {
        "packet": "Continuity (DEV-06) & mat/recovery gaps packet",
        "status": "PROPOSED - do not apply until the user approves BLEND-D* and MATREC-D* in continuity-and-mat-gaps-packet.md",
        "base_commit": git_head(),
        "rules": ["zero raw fields on inferred placements", "no GLB is moved, renamed or edited (catalog entries use today's paths)",
                  "every timing value below is an UNVERIFIED stand-in; no nm-engine-animations.csv or nm-move-timing.csv row exists"],
        "animation_file_map_additions": file_map,
        "animations_json_additions": entries,
        "schema_exception": {
            "name": "shared_ground_drag_pair",
            "where": "data/schemas/animations.schema.json, shared-group chain, before the final else",
            "ids": ids,
            "rule": {"directories": sorted({e["directory"] for e in entries}),
                     "targets": "role 'target'; require pair and placement; placement.status const 'hypothesis'; placement must not contain raw",
                     "actors": "role 'actor'; require pair; no placement"},
            "interaction": "the unidentified/named-by-similarity rule (placement status hypothesis, no raw) already fits front-headlock-12342 (an actor without placement)",
        },
        "mat_fallback_timing_stand_ins": timing,
        "ground_drag_plan": plan,
        "unused_files": {"short_variants": sorted(x for f in final["drag"] for x in f["files"]["short_variant_unused"]),
                         "reason": "actor identical to the let-go actor (0.0 cm); receiver's role unknown"},
        "submission_crawl": {"status": "source gap confirmed", "proposed_stand_in": False,
                             "hook": "MatOptions.submissionCrawl returns false (presses still feed the escape timer; no translation)",
                             "marker": "UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D7"},
        "recovery_153": {"status": "keep explicit gap; selectGetUp stays 79", "catalog_changes": [],
                         "already_mapped_and_csv_timed": [12135, 12136, 12137, 12138, 12139, 12140]},
        "render_blend": {"changes_catalog": False, "policy": head["recommended_policy"],
                         "owner": "src/renderer/CombatCharacterRig.ts / CombatCharacterViews.ts (render-only)"},
    }


def main():
    out, sim = Path(sys.argv[1]), Path(sys.argv[2])
    cont = json.loads((out / "continuity.json").read_text())
    gaps = json.loads((out / "mat_gaps.json").read_text())
    bvh = json.loads((out / "drag_bvh.json").read_text())
    final = json.loads((out / "mat_final.json").read_text())
    rec = json.loads(sim.read_text())
    head = headline(cont, gaps, bvh, final)
    drift = counter_root_drift(rec)
    head["counter_root_drift_cm"] = {m: {"file": d["file"], "max": d["max_drift_cm"], "final": d["final_drift_cm"]} for m, d in drift.items()}
    cont["counter_root_drift"] = drift
    analysis = {
        "packet": "continuity-and-mat-gaps-packet",
        "base_commit": git_head(),
        "tools": {"blender": bvh.get("blender"), "python": sys.version.split()[0],
                  "simulation": "Match + StrikePreview via ui/combat/matchBootstrap.createMatch, 30 Hz, seed 42 (T4c seed 7)"},
        "units": {"lengths": "cm unless the key says m/um/mm", "angles": "degrees", "render_samples_per_tick": cont["render_samples_per_tick"]},
        "headline": head,
        "part_a_continuity": cont,
        "part_b": {"ring_geometry": rec["geometry"], "pool_scan": gaps["pool_scan"], "ground_drag": gaps["drag"],
                   "ground_drag_bvh": bvh, "ground_drag_final": final["drag"], "roll_153": gaps["roll_153"],
                   "roll_153_clearance": final["roll_clearance"], "submission_crawl": gaps["crawl"]},
    }
    (PACKET / "analysis.json").write_text(json.dumps(analysis, indent=1) + "\n")
    (PACKET / "proposed-catalog-manifest.json").write_text(json.dumps(manifest(gaps, bvh, final, head), indent=1) + "\n")
    print(json.dumps(head, indent=1))


if __name__ == "__main__":
    main()
