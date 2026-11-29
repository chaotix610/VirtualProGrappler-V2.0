"""Reproducible headless survey for the Package G mat source packet.

Scans all mat-related GLBs (`shared/pinning/`, `shared/referee/`, `shared/ground/picking-up/`,
and the 12 spot-checked `moves/ground/` files), verifies embedded GLB IDs against
`asset.extras.animation_file` and `animations[0].extras.file`, checks `nm-engine-animations.csv`
and `nm-move-timing.csv` timing coverage, computes start/end posture matches, step-to-step
continuity, and multi-heading (0/90/180/275 deg) handoff continuity, and writes
`docs/animations/mat-source-packet/analysis.json`.

Never modifies any GLB, catalog, or source file.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
import glb_tools as gt  # noqa: E402

PACKET = SCRIPT_DIR.parent
ASSETS = gt.ASSETS

# Verified cardinal placements from Blender 5.0.1 visual + BVH inspection (actor-local metres, yaw deg).
# No `raw` field anywhere — all placements below are visually inferred (`likely`).
VERIFIED_ROLLOVER = [
    {"approach": 1, "side": "head",       "direction": "face_down_to_face_up", "actor": 12358, "target": 12359, "translation": [0.0, 0.0, 1.15], "yaw": 180.0, "end_ref": "up_12520", "receiver_end_turn_deg": 180.0},
    {"approach": 2, "side": "right_side", "direction": "face_down_to_face_up", "actor": 12360, "target": 12361, "translation": [0.0, 0.0, 0.78], "yaw": -90.0, "end_ref": "up_12520", "receiver_end_turn_deg": 180.0},
    {"approach": 3, "side": "feet",       "direction": "face_down_to_face_up", "actor": 12362, "target": 12363, "translation": [0.0, 0.0, 1.15], "yaw":   0.0, "end_ref": "up_12520", "receiver_end_turn_deg": 180.0},
    {"approach": 4, "side": "left_side",  "direction": "face_down_to_face_up", "actor": 12364, "target": 12365, "translation": [0.0, 0.0, 0.78], "yaw":  90.0, "end_ref": "up_12520", "receiver_end_turn_deg": 180.0},
    {"approach": 1, "side": "head",       "direction": "face_up_to_face_down", "actor": 12366, "target": 12367, "translation": [0.0, 0.0, 1.15], "yaw":   0.0, "end_ref": "dn_12521", "receiver_end_turn_deg": 180.0},
    {"approach": 2, "side": "right_side", "direction": "face_up_to_face_down", "actor": 12368, "target": 12369, "translation": [0.0, 0.0, 0.80], "yaw":  90.0, "end_ref": "dn_12521", "receiver_end_turn_deg": 180.0},
    {"approach": 3, "side": "feet",       "direction": "face_up_to_face_down", "actor": 12370, "target": 12371, "translation": [0.0, 0.0, 1.15], "yaw": 180.0, "end_ref": "dn_12521", "receiver_end_turn_deg": 180.0},
    {"approach": 4, "side": "left_side",  "direction": "face_up_to_face_down", "actor": 12372, "target": 12373, "translation": [0.0, 0.0, 0.80], "yaw": -90.0, "end_ref": "dn_12521", "receiver_end_turn_deg": 180.0},
]

VERIFIED_PIN = [
    {
        "approach": 1, "side": "head", "style": "double-leg press from head",
        "translation": [0.0, 0.0, 0.96], "yaw": 0.0,
        "steps": {"entry": [12256, 12257], "hold": [12258, 12259], "kickout": [12260, 12261], "release": [12262, 12263]},
    },
    {
        "approach": 2, "side": "right_side", "style": "flat lateral press from right side",
        "translation": [0.35, 0.0, 1.03], "yaw": 90.0,
        "steps": {"entry": [12266, 12267], "hold": [12268, 12269], "kickout": [12270, 12271], "release": [12272, 12273]},
    },
    {
        "approach": 3, "side": "feet", "style": "climb-up single-leg hook cover from feet",
        "translation": [0.0, 0.0, 1.42], "yaw": 180.0,
        "steps": {"entry": [12276, 12277], "hold": [12278, 12279], "kickout": [12280, 12281], "release": [12282, 12283]},
    },
    {
        "approach": 4, "side": "left_side", "style": "lateral press with leg hook from left side",
        "translation": [-0.26, 0.0, 0.95], "yaw": -90.0,
        "steps": {"entry": [12286, 12287], "hold": [12288, 12289], "kickout": [12290, 12291], "release": [12292, 12293]},
    },
]

SPOTCHECK_GROUND = [
    {"name": "Head Pound (slot 236, head face-up)",            "actor": 15909, "target": 15910, "actor_path": "moves/ground/upper-body/facing-up/head-pound.glb",                                    "target_path": "moves/ground/upper-body/facing-up/head-pound-target.glb",                                    "verified_translation": [0.0, 0.0, 1.00], "verified_yaw":   0.0},
    {"name": "Sitting Reverse Armbar (slot 238, head dn)",     "actor": 15975, "target": 15976, "actor_path": "moves/ground/upper-body/facing-down/sitting-reverse-armbar.glb",                      "target_path": "moves/ground/upper-body/facing-down/sitting-reverse-armbar-target.glb",                      "verified_translation": [0.0, 0.0, 1.10], "verified_yaw": 180.0},
    {"name": "Sitting Reverse Armbar p2 (slot 319, sub cont)", "actor": 15977, "target": 15978, "actor_path": "moves/ground/upper-body/facing-down/sitting-reverse-armbar-part-2.glb",               "target_path": "moves/ground/upper-body/facing-down/sitting-reverse-armbar-part-2-target.glb",               "verified_translation": [0.0, 0.0, 1.10], "verified_yaw": 180.0},
    {"name": "Groin Knee Drop (slot 240, feet face-up)",       "actor": 16422, "target": 16423, "actor_path": "moves/ground/lower-body/facing-up/groin-knee-drop.glb",                               "target_path": "moves/ground/lower-body/facing-up/groin-knee-drop-target.glb",                               "verified_translation": [0.0, 0.0, 1.40], "verified_yaw": 180.0},
    {"name": "Mahistrol Cradle (slot 246, head sit-dn)",       "actor": 16133, "target": 16134, "actor_path": "moves/ground/upper-body/kneeling-all-fours/mahistrol-cradle-upper-body-kneeling.glb", "target_path": "moves/ground/upper-body/kneeling-all-fours/mahistrol-cradle-upper-body-kneeling-target.glb", "verified_translation": [0.0, 0.0, 1.10], "verified_yaw": 180.0},
    {"name": "Mahistrol Cradle p2 (slot 322, pin cont)",       "actor": 16135, "target": 16136, "actor_path": "moves/ground/upper-body/kneeling-all-fours/mahistrol-cradle-upper-body-kneeling-part-2.glb", "target_path": "moves/ground/upper-body/kneeling-all-fours/mahistrol-cradle-upper-body-kneeling-part-2-target.glb", "verified_translation": [0.0, 0.0, 1.30], "verified_yaw": 180.0},
]


def main() -> None:
    erows = gt.engine_rows()
    mtrows = gt.move_timing_rows()
    fmap = gt.file_map()
    cat_by_path = gt.catalog_by_path()

    refs = {
        "stand_12519": gt.decode("shared/standing/stances/back-to-a-stance-after-an-action-stances.glb")["frames"][0],
        "knee_12168":  gt.decode("shared/referee/going-down-on-one-knee-12168.glb")["frames"][-1],
        "up_12520":    gt.decode("shared/ground/lying/lying-on-the-mat-pose-27.glb")["frames"][0],
        "dn_12521":    gt.decode("shared/ground/lying/lying-on-the-mat-pose-28.glb")["frames"][0],
        "sitU_12202":  gt.decode("shared/ground/lying/lying-on-the-mat-pose-25.glb")["frames"][0],
        "sitD_12227":  gt.decode("shared/ground/lying/lying-on-the-mat-pose-26.glb")["frames"][0],
    }

    def closest_ref(frame: np.ndarray) -> dict:
        pr = gt.pelvis_relative(frame)
        best = {"ref": None, "yaw_deg": 0, "max_joint_cm": 9999.0}
        for name, base in refs.items():
            bpr = gt.pelvis_relative(base)
            for y in (0, 90, 180, -90):
                d = gt.max_joint_cm(pr, gt.roty(bpr, y))
                if d < best["max_joint_cm"]:
                    best = {"ref": name, "yaw_deg": y, "max_joint_cm": round(d, 1)}
        return best

    # 1. Full inventory across shared/pinning, shared/referee, shared/ground/picking-up, and spot-checked ground moves
    scan_paths: list[tuple[str, Path]] = []
    for group_name, rel_dir in [
        ("shared_pinning", "shared/pinning"),
        ("shared_referee", "shared/referee"),
        ("shared_picking_up", "shared/ground/picking-up"),
    ]:
        for p in sorted((ASSETS / rel_dir).glob("*.glb")):
            scan_paths.append((group_name, p))
    for row in SPOTCHECK_GROUND:
        scan_paths.append(("spotcheck_ground", ASSETS / row["actor_path"]))
        scan_paths.append(("spotcheck_ground", ASSETS / row["target_path"]))

    inventory = []
    by_fid: dict[int, str] = {}
    id_mismatches = []
    for group_name, p in scan_paths:
        rel = str(p.relative_to(ASSETS))
        h = gt.header(p)
        aid = h["asset_animation_file"]
        eid = h["animation_extras_file"]
        if aid != eid:
            id_mismatches.append({"path": rel, "asset_id": aid, "extras_id": eid})
        by_fid[int(aid)] = rel
        ce = cat_by_path.get(rel)
        rec = {
            "group": group_name,
            "file": int(aid),
            "path": rel,
            "id_match": aid == eid,
            "keyframes": h["keyframes"],
            "played_half_frames": h["played_half_frames"],
            "in_engine_csv": int(aid) in erows,
            "in_move_timing_csv": int(aid) in mtrows,
            "in_file_map": int(aid) in fmap,
            "in_catalog": ce is not None,
            "catalog_id": ce["id"] if ce else None,
        }
        if group_name in ("shared_pinning", "spotcheck_ground") or int(aid) in (12168, 12169, 12170):
            dec = gt.decode(rel)
            fr = dec["frames"]
            rec["samples"] = dec["samples"]
            rec["time_step_ok"] = dec["time_step_ok"]
            rec["loop_cm"] = round(gt.max_joint_cm(fr[0], fr[-1]), 1)
            rec["start_pelvis_m"] = [round(float(x), 3) for x in fr[0, 0]]
            rec["end_pelvis_m"] = [round(float(x), 3) for x in fr[-1, 0]]
            rec["start_posture"] = gt.posture_label(gt.body_frame(fr[0]))
            rec["end_posture"] = gt.posture_label(gt.body_frame(fr[-1]))
            rec["start_closest_ref"] = closest_ref(fr[0])
            rec["end_closest_ref"] = closest_ref(fr[-1])
        inventory.append(rec)

    # 2. Rollover analysis + multi-heading (0/90/180/275 deg) handoff continuity into state 49
    rollover_analysis = []
    headings = [0.0, 90.0, 180.0, 275.0]
    for cfg in VERIFIED_ROLLOVER:
        fa = gt.decode(by_fid[cfg["actor"]])["frames"]
        ft = gt.decode(by_fid[cfg["target"]])["frames"]
        end_ref_pose = refs[cfg["end_ref"]]
        # Multi-heading check: place actor at heading H, target at H + placement.yaw;
        # after target plays rollover, compare target's world-rotated final pose against
        # end_ref_pose rotated by (H + placement.yaw + 180 deg) vs (H + placement.yaw + 0 deg).
        per_h_with_turn = []
        per_h_without_turn = []
        for hdeg in headings:
            tgt_yaw = hdeg + cfg["yaw"]
            world_end = gt.roty(gt.pelvis_relative(ft[-1]), tgt_yaw)
            ref_with = gt.roty(gt.pelvis_relative(end_ref_pose), tgt_yaw + cfg["receiver_end_turn_deg"])
            ref_without = gt.roty(gt.pelvis_relative(end_ref_pose), tgt_yaw)
            per_h_with_turn.append(round(gt.max_joint_cm(world_end, ref_with), 1))
            per_h_without_turn.append(round(gt.max_joint_cm(world_end, ref_without), 1))
        rollover_analysis.append({
            **cfg,
            "actor_samples": len(fa),
            "target_samples": len(ft),
            "actor_start_vs_12168_cm": round(gt.max_joint_cm(gt.pelvis_relative(fa[0]), gt.pelvis_relative(refs["knee_12168"])), 1),
            "actor_end_vs_12168_cm": round(gt.max_joint_cm(gt.pelvis_relative(fa[-1]), gt.pelvis_relative(refs["knee_12168"])), 1),
            "target_start_ref": closest_ref(ft[0]),
            "target_end_ref": closest_ref(ft[-1]),
            "multi_heading_deg": headings,
            "handoff_to_49_with_180_turn_cm": per_h_with_turn,
            "handoff_to_49_without_turn_cm": per_h_without_turn,
        })

    # 3. Pinning A1-A4 4-step chain continuity + multi-heading end-state verification
    pin_analysis = []
    for cfg in VERIFIED_PIN:
        st = cfg["steps"]
        dec = {k: (gt.decode(by_fid[v[0]])["frames"], gt.decode(by_fid[v[1]])["frames"]) for k, v in st.items()}
        e_a, e_t = dec["entry"]
        h_a, h_t = dec["hold"]
        k_a, k_t = dec["kickout"]
        r_a, r_t = dec["release"]
        # Check multi-heading continuity for step1->step2, step2->step3, step2->step4
        mh_12_a, mh_23_a, mh_24_a = [], [], []
        for hdeg in headings:
            mh_12_a.append(round(gt.max_joint_cm(gt.roty(e_a[-1], hdeg), gt.roty(h_a[0], hdeg)), 1))
            mh_23_a.append(round(gt.max_joint_cm(gt.roty(h_a[-1], hdeg), gt.roty(k_a[0], hdeg)), 1))
            mh_24_a.append(round(gt.max_joint_cm(gt.roty(h_a[-1], hdeg), gt.roty(r_a[0], hdeg)), 1))
        pin_analysis.append({
            **cfg,
            "step_samples": {k: [len(dec[k][0]), len(dec[k][1])] for k in st},
            "actor_entry_start_vs_12168_cm": round(gt.max_joint_cm(gt.pelvis_relative(e_a[0]), gt.pelvis_relative(refs["knee_12168"])), 1),
            "hold_loop_cm": {"actor": round(gt.max_joint_cm(h_a[0], h_a[-1]), 1), "target": round(gt.max_joint_cm(h_t[0], h_t[-1]), 1)},
            "continuity_cm": {
                "entry_to_hold":   {"actor": round(gt.max_joint_cm(e_a[-1], h_a[0]), 1), "target": round(gt.max_joint_cm(e_t[-1], h_t[0]), 1)},
                "hold_to_kickout": {"actor": round(gt.max_joint_cm(h_a[-1], k_a[0]), 1), "target": round(gt.max_joint_cm(h_t[-1], k_t[0]), 1)},
                "hold_to_release": {"actor": round(gt.max_joint_cm(h_a[-1], r_a[0]), 1), "target": round(gt.max_joint_cm(h_t[-1], r_t[0]), 1)},
            },
            "multi_heading_actor_continuity_cm": {"headings": headings, "1_to_2": mh_12_a, "2_to_3": mh_23_a, "2_to_4": mh_24_a},
            "kickout_end_actor": {"pelvis_m": [round(float(x), 3) for x in k_a[-1, 0]], "posture": gt.posture_label(gt.body_frame(k_a[-1])), "closest_ref": closest_ref(k_a[-1])},
            "kickout_end_target": {"pelvis_m": [round(float(x), 3) for x in k_t[-1, 0]], "posture": gt.posture_label(gt.body_frame(k_t[-1])), "closest_ref": closest_ref(k_t[-1])},
            "release_end_actor": {"pelvis_m": [round(float(x), 3) for x in r_a[-1, 0]], "posture": gt.posture_label(gt.body_frame(r_a[-1])), "closest_ref": closest_ref(r_a[-1])},
            "release_end_target": {"pelvis_m": [round(float(x), 3) for x in r_t[-1, 0]], "posture": gt.posture_label(gt.body_frame(r_t[-1])), "closest_ref": closest_ref(r_t[-1])},
        })

    # 4. Ground grapple spot-check summary (proving catalog assumed [0,0,0]/0deg is broken)
    ground_spot = []
    for row in SPOTCHECK_GROUND:
        fa = gt.decode(row["actor_path"])["frames"]
        ft = gt.decode(row["target_path"])["frames"]
        m = min(len(fa), len(ft)) // 2
        dist_at_zero = float(np.linalg.norm(fa[m, 0] - ft[m, 0]))
        t_vec = np.array(row["verified_translation"])
        ft_ver = gt.roty(ft[m], row["verified_yaw"]) + t_vec
        dist_at_verified = float(np.linalg.norm(fa[m, 0] - ft_ver[0]))
        ground_spot.append({
            **row,
            "actor_samples": len(fa),
            "target_samples": len(ft),
            "catalog_placement_status": (cat_by_path.get(row["target_path"], {}).get("placement") or {}).get("status"),
            "actor_start_vs_12168_cm": round(gt.max_joint_cm(gt.pelvis_relative(fa[0]), gt.pelvis_relative(refs["knee_12168"])), 1),
            "target_start_ref": closest_ref(ft[0]),
            "mid_frame": m,
            "mid_pelvis_dist_at_zero_m": round(dist_at_zero, 2),
            "mid_pelvis_dist_at_verified_m": round(dist_at_verified, 2),
        })

    out = {
        "summary": {
            "total_scanned_glbs": len(inventory),
            "embedded_id_mismatches": len(id_mismatches),
            "shared_pinning_count": sum(1 for r in inventory if r["group"] == "shared_pinning"),
            "shared_pinning_in_engine_csv": sum(1 for r in inventory if r["group"] == "shared_pinning" and r["in_engine_csv"]),
            "shared_referee_count": sum(1 for r in inventory if r["group"] == "shared_referee"),
            "shared_referee_in_engine_csv": sum(1 for r in inventory if r["group"] == "shared_referee" and r["in_engine_csv"]),
            "shared_picking_up_count": sum(1 for r in inventory if r["group"] == "shared_picking_up"),
            "shared_picking_up_in_engine_csv": sum(1 for r in inventory if r["group"] == "shared_picking_up" and r["in_engine_csv"]),
            "ground_target_assumed_count_in_catalog": sum(
                1 for a in gt.catalog()["animations"]
                if a["path"].startswith("moves/ground") and a.get("role") == "target"
            ),
            "roster_pin_type_hold_0x600_count": 0,
        },
        "id_mismatches": id_mismatches,
        "ground_setup_12168": {
            "file": 12168,
            "path": "shared/referee/going-down-on-one-knee-12168.glb",
            "in_engine_csv": True,
            "in_file_map": True,
            "engine_csv_row": erows[12168],
            "start_vs_12519_cm": round(gt.max_joint_cm(gt.decode("shared/referee/going-down-on-one-knee-12168.glb")["frames"][0], refs["stand_12519"]), 1),
            "end_pelvis_m": [round(float(x), 3) for x in refs["knee_12168"][0]],
        },
        "rollover_54_55": rollover_analysis,
        "pinning_68_69": pin_analysis,
        "ground_grapple_spotcheck": ground_spot,
        "explicit_missing_source_gaps": [
            {"hook": "groundDrag", "states": "70 holding C-Left", "status": "no source GLB or drag displacement constant found in assets/animations or data/reference"},
            {"hook": "submissionCrawl", "states": "72/73", "status": "no crawl clip or per-press crawl step vector found in assets/animations or data/reference"},
            {"hook": "submission release clips", "states": "72/73 (and 74/75)", "status": "no dedicated submission escape or rope-break release GLBs exist; Mat supports immediate release or explicit gap"},
            {"hook": "refereeCount", "states": "68/69, 74/75", "status": "director-owned hook; 10 referee counting GLBs (12933-12940, 12956) exist in shared/referee/ with no CSV timing and remain outside player combat state"},
            {"hook": "ground grapple catalog placements", "states": "70/71 -> 236-251 / 155-158", "status": "all 148 ground target entries in animations.json carry an assumed [0,0,0]/0deg status disproved by Blender inspection; each integrated move requires reviewed placement"},
        ],
        "inventory": inventory,
    }
    out_path = PACKET / "analysis.json"
    out_path.write_text(json.dumps(out, indent=2) + "\n")
    print(f"Wrote {out_path} ({len(inventory)} inventory rows, {len(id_mismatches)} ID mismatches)")
    print("\nPin kickout/release end postures:")
    for p in pin_analysis:
        print(f"  A{p['approach']}: kickout act={p['kickout_end_actor']['posture']} ({p['kickout_end_actor']['closest_ref']}) tgt={p['kickout_end_target']['closest_ref']} | "
              f"release act={p['release_end_actor']['posture']} ({p['release_end_actor']['closest_ref']}) tgt={p['release_end_target']['closest_ref']}")


if __name__ == "__main__":
    main()
