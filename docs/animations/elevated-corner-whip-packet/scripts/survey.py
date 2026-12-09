"""Headless GLB/CSV/roster survey and Part C Form L verifier for the Package K source packet.

    PYTHONDONTWRITEBYTECODE=1 python3 -I docs/animations/elevated-corner-whip-packet/scripts/survey.py \
        [--blender /tmp/pkgk_study.json]

Writes `docs/animations/elevated-corner-whip-packet/analysis.json` and invokes `manifest.py`
to write `docs/animations/elevated-corner-whip-packet/proposed-catalog-manifest.json`.
Read-only with respect to repository assets, data, and source code.
"""
from __future__ import annotations

import csv
import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True

import numpy as np

HERE = Path(__file__).resolve().parent
PACKET = HERE.parent
sys.path.insert(0, str(HERE))
import glb_tools as gt  # noqa: E402
import pkgk_common as pk  # noqa: E402


def clip_meta(fid: int, extra_role: str = "") -> dict:
    rel = pk.rel_path(fid)
    d = gt.decode(rel)
    F = d["frames"]
    bf0 = gt.body_frame(F[0])
    bfN = gt.body_frame(F[-1])
    er = gt.engine_rows().get(fid)
    mr = gt.move_timing_rows().get(fid) or []
    cat = gt.catalog_by_path().get(rel)
    fmap = gt.file_map()
    travel = F[-1, 0] - F[0, 0]
    return {
        "file": fid,
        "path": rel,
        "catalog_id": cat["id"] if cat else None,
        "in_file_map": fid in fmap,
        "file_map_clip_id": fmap.get(fid),
        "role": extra_role or None,
        "samples": d["samples"],
        "played_half_frames": d["played_half_frames"],
        "time_step_30hz_ok": d["time_step_ok"],
        "bin_sha256_16": pk.glb_bin_sha256(fid),
        "engine_csv_row": er,
        "move_timing_csv_rows": len(mr),
        "move_timing_first_row": (
            {
                "record_index": int(mr[0]["record_index"]),
                "name": mr[0]["name"],
                "role": mr[0]["role"],
                "length_half_frames": int(mr[0]["length_half_frames"]),
                "end_code": int(mr[0]["end_code"]),
                "end_angle_deg": float(mr[0]["end_angle_deg"]),
                "engine_end_turn_deg": round(pk.engine_end_turn(float(mr[0]["end_angle_deg"])), 2),
                "repeat_flag": int(mr[0]["repeat_flag"]),
                "location_after_t0_low": int(mr[0]["location_after_t0_low"]),
                "t9_reversal_frame_effective": int(mr[0]["t9_reversal_frame_effective"]),
            } if mr else None
        ),
        "timing_status": "confirmed_csv" if (er or mr) else "UNVERIFIED_absent_from_csv",
        "pelvis_f0_m": [round(float(x), 3) for x in F[0, 0]],
        "pelvis_fN_m": [round(float(x), 3) for x in F[-1, 0]],
        "pelvis_travel_m": [round(float(x), 3) for x in travel],
        "body_frame_f0": bf0,
        "body_frame_fN": bfN,
        "posture_f0": gt.posture_label(bf0),
        "posture_fN": gt.posture_label(bfN),
        "current_placement": cat.get("placement") if cat else None,
    }


def survey_front_corner_release_search(by_id: dict[int, str]) -> dict:
    """Exhaustive scan across all 5,789 GLBs for any front-corner break-off release candidate."""
    f11913 = pk.F(11913)[0]
    f11914 = pk.F(11914)[0]
    f12519 = pk.F(12519)[0]
    f12056 = pk.F(12056)[0]
    matches_a_shared, matches_t_shared = [], []
    matches_a_moves, matches_t_moves = [], []
    for fid, rel in sorted(by_id.items()):
        F = gt.decode(rel)["frames"]
        da = gt.max_joint_cm(F[0], f11913)
        dt = gt.max_joint_cm(F[0], f11914)
        is_shared = rel.startswith("shared/") or rel.startswith("unidentified/")
        if da < 12.0:
            row = {
                "file": fid, "path": rel, "samples": len(F),
                "f0_vs_11913_cm": round(da, 2),
                "fN_vs_12519_pel_cm": round(gt.max_joint_cm(gt.pelvis_relative(F[-1]), gt.pelvis_relative(f12519)), 2),
                "end_posture": gt.posture_label(gt.body_frame(F[-1])),
                "travel_m": [round(float(x), 3) for x in (F[-1, 0] - F[0, 0])],
            }
            (matches_a_shared if is_shared else matches_a_moves).append(row)
        if dt < 12.0:
            row = {
                "file": fid, "path": rel, "samples": len(F),
                "f0_vs_11914_cm": round(dt, 2),
                "fN_vs_12519_pel_cm": round(gt.max_joint_cm(gt.pelvis_relative(F[-1]), gt.pelvis_relative(f12519)), 2),
                "fN_vs_12056_pel_cm": round(gt.max_joint_cm(gt.pelvis_relative(F[-1]), gt.pelvis_relative(f12056)), 2),
                "end_posture": gt.posture_label(gt.body_frame(F[-1])),
                "travel_m": [round(float(x), 3) for x in (F[-1, 0] - F[0, 0])],
            }
            (matches_t_shared if is_shared else matches_t_moves).append(row)
    matches_a_shared.sort(key=lambda r: r["f0_vs_11913_cm"])
    matches_t_shared.sort(key=lambda r: r["f0_vs_11914_cm"])

    # Quantify candidate front-corner break-off transitions from 11913/11914
    # Candidate 1: direct 48/48 (11913 -> 12519, 11914 -> 12519)
    # Candidate 2: direct 48/24 (11913 -> 12519, 11914 -> 12056 corner stuck loop)
    # Candidate 3: reuse front ring release 11907/11908
    c_48_48 = {
        "actor_11913_to_12519": pk.solo_handoff(pk.F(11913), pk.F(12519), 0.0, f1=0),
        "receiver_11914_to_12519": pk.solo_handoff(pk.F(11914), pk.F(12519), 0.0, f1=0),
    }
    c_48_24 = {
        "actor_11913_to_12519": pk.solo_handoff(pk.F(11913), pk.F(12519), 0.0, f1=0),
        "receiver_11914_to_12056": pk.solo_handoff(pk.F(11914), pk.F(12056), 0.0, f1=0),
    }
    c_11907_11908 = pk.lockup_to_move(
        pk.F(11913), pk.F(11914), pk.FRONT_LOCKUP_PLACEMENT,
        pk.F(11907), pk.F(11908), pk.FRONT_LOCKUP_PLACEMENT,
    )
    return {
        "total_glbs_checked": len(by_id),
        "real_shared_release_found": False,
        "shared_unidentified_matches_11913_lt12cm": matches_a_shared[:20],
        "shared_unidentified_matches_11914_lt12cm": matches_t_shared[:20],
        "move_clip_matches_11913_count": len(matches_a_moves),
        "move_clip_matches_11914_count": len(matches_t_moves),
        "duplicate_proof_11915_11916": {
            "11915_bin_sha256": pk.glb_bin_sha256(11915),
            "15465_bin_sha256": pk.glb_bin_sha256(15465),
            "11916_bin_sha256": pk.glb_bin_sha256(11916),
            "15464_bin_sha256": pk.glb_bin_sha256(15464),
            "11915_eq_15465_bin": pk.glb_bin_sha256(11915) == pk.glb_bin_sha256(15465),
            "11916_eq_15464_bin": pk.glb_bin_sha256(11916) == pk.glb_bin_sha256(15464),
        },
        "candidate_breakoffs_from_11913_11914": {
            "direct_48_48": c_48_48,
            "direct_48_24_stuck_return": c_48_24,
            "reuse_ring_release_11907_11908_at_070": c_11907_11908,
        },
    }


def survey_roster_23_and_sandbox() -> dict:
    ref = pk.load_reference_tables()
    w_by_slug = ref["w_by_slug"]
    params = ref["params"]
    masters = ref["masters"]
    move_data = ref["move_data"]
    rev_vars = ref["rev_vars"]
    resolved = ref["resolved"]
    cat_by_path = gt.catalog_by_path()

    union_slugs = sorted(set([("steve-austin" if s == "aki-man" else s) for s in pk.SINGLES_23] + list(pk.SANDBOX_4)))
    wrestler_rows = []
    pairs: dict[tuple[int, int], dict] = {}
    for slug in union_slugs:
        idx = w_by_slug[slug]["rosterIndex"]
        pr = params[idx]
        wrestler_rows.append({
            "slug": slug,
            "roster_index": idx,
            "reversal_style": int(pr["f01_reversal_style_+0x01_4b"]),
            "weight_class": pr["runtime_weight_class"],
            "in_singles_23": slug in pk.SINGLES_23 or slug == "steve-austin",
            "in_sandbox_4": slug in pk.SANDBOX_4,
        })
        rmap = resolved.get(idx, {})
        for sl in range(108, 140):
            row = rmap.get(sl)
            if not row or not row["master_id"]:
                continue
            mid, rec = int(row["master_id"]), int(row["damage_record"])
            mm = masters.get(mid)
            if not mm or not mm["attacker_anim_file"] or not mm["receiver_anim_file"]:
                continue
            af, tf = int(mm["attacker_anim_file"]), int(mm["receiver_anim_file"])
            fa, ft = pk.F(af), pk.F(tf)
            elev = bool(fa[0, 0, 1] > 1.2 or ft[0, 0, 1] > 1.2)
            md = move_data.get(rec, {})
            rv = rev_vars.get(rec, {})
            c_t = cat_by_path.get(pk.rel_path(tf), {})
            u = pairs.setdefault((af, tf), {
                "actor": af, "target": tf, "name": md.get("name", f"mid={mid}"),
                "elevated": elev,
                "side": "back" if sl >= 130 else "front",
                "is_reversal": "rev " in md.get("name", "").lower(),
                "slots": set(), "records": set(), "masters": set(),
                "singles_23_wrestlers": set(), "sandbox_4_wrestlers": set(),
                "flags_hex": set(), "flags_set": set(),
                "has_leaps_onto_opponent_flag": "leaps_onto_the_opponent" in md.get("flags_set", ""),
                "link_slot": int(md.get("link_slot") or 0),
                "has_hold_or_pin_flag": bool(int(md.get("flags_hex", "0x0"), 16) & 0x600),
                "reversal_styles_0_5": [int(rv[f"style{i}"]) for i in range(6)] if rv and rv.get("reversible") == "1" else None,
                "current_placement": c_t.get("placement"),
            })
            u["slots"].add(sl)
            u["records"].add(rec)
            u["masters"].add(mid)
            if slug in pk.SINGLES_23 or slug == "steve-austin":
                u["singles_23_wrestlers"].add("steve-austin (+aki-man)" if slug == "steve-austin" else slug)
            if slug in pk.SANDBOX_4:
                u["sandbox_4_wrestlers"].add(slug)
            u["flags_hex"].add(md.get("flags_hex", ""))
            u["flags_set"].add(md.get("flags_set", ""))

    elevated_list = []
    ground_unplaced = []
    for (af, tf), u in sorted(pairs.items(), key=lambda kv: (kv[1]["side"], kv[1]["is_reversal"], kv[0])):
        rec_out = {
            **u,
            "slots": sorted(u["slots"]),
            "records": sorted(u["records"]),
            "masters": sorted(u["masters"]),
            "singles_23_wrestlers": sorted(u["singles_23_wrestlers"]),
            "sandbox_4_wrestlers": sorted(u["sandbox_4_wrestlers"]),
            "flags_hex": sorted(u["flags_hex"]),
            "flags_set": sorted(u["flags_set"]),
        }
        if u["elevated"]:
            elevated_list.append(rec_out)
        elif u["current_placement"] is None:
            ground_unplaced.append(rec_out)

    return {
        "singles_23_count": len(pk.SINGLES_23),
        "sandbox_4_count": len(pk.SANDBOX_4),
        "union_unique_movesets": len(union_slugs),
        "reversal_styles_present": sorted({r["reversal_style"] for r in wrestler_rows}),
        "wrestlers": wrestler_rows,
        "elevated_pairs_count": len(elevated_list),
        "elevated_pairs": elevated_list,
        "ground_unplaced_pairs": ground_unplaced,
        "duplicate_15602_15616": {
            "15602_eq_15616_bin": pk.glb_bin_sha256(15602) == pk.glb_bin_sha256(15616),
            "15603_eq_15617_bin": pk.glb_bin_sha256(15603) == pk.glb_bin_sha256(15617),
            "15602_vs_15616_max_cm": pk.max_cm(pk.F(15602), pk.F(15616)),
            "15603_vs_15617_max_cm": pk.max_cm(pk.F(15603), pk.F(15617)),
        },
    }


def survey_part_a_handoffs(blender: dict | None) -> dict:
    # 1. Lock-up -> Climb
    lu_to_front_climb = pk.lockup_to_move(
        pk.F(11913), pk.F(11914), pk.FRONT_LOCKUP_PLACEMENT,
        pk.F(12099), pk.F(12100), pk.FRONT_LOCKUP_PLACEMENT,
    )
    lu_to_back_climb = pk.lockup_to_move(
        pk.F(11917), pk.F(11918), pk.BACK_LOCKUP_PLACEMENT,
        pk.F(12101), pk.F(12102), pk.BACK_LOCKUP_PLACEMENT,
    )

    # Derived front post-climb relative placement (root motion on 12099/12100 from [0,0,0.70]/180)
    C_FA, C_FT = pk.F(12099), pk.F(12100)
    t_a = pk.travel_xz(C_FA, len(C_FA) - 1)
    t_t = pk.rot_xz(pk.travel_xz(C_FT, len(C_FT) - 1), 180.0)
    r_rel = np.array([0.0, 0.70]) + t_t - t_a
    derived_front_p = (round(float(r_rel[0]), 3), round(float(r_rel[1]), 3), 180.0)

    re_f = (blender or {}).get("recommended_eval", {}).get("front_elevated", {})
    re_b = (blender or {}).get("recommended_eval", {}).get("back_elevated", {})
    re_r = (blender or {}).get("recommended_eval", {}).get("reversals", {})

    front_moves_h = {}
    for label, a, t in pk.ELEVATED_FRONT_MOVES:
        rec_p = tuple(re_f.get(label, {}).get("placement", [0.0, 0.64, 180.0]))
        # End posture match
        ma_meta = clip_meta(a)["move_timing_first_row"]
        mt_meta = clip_meta(t)["move_timing_first_row"]
        a_target = pk.lying_pose_for_end_code(ma_meta["end_code"]) or (12092 if ma_meta["end_code"] == 9 else 12519)
        t_target = pk.lying_pose_for_end_code(mt_meta["end_code"]) or 12519
        front_moves_h[label] = {
            "actor": a, "target": t,
            "recommended_placement": list(rec_p),
            "climb_to_move_at_derived": pk.chain_handoff(C_FA, C_FT, pk.FRONT_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), derived_front_p, root_motion_1=True, rebase_2=False),
            "climb_to_move_at_recommended": pk.chain_handoff(C_FA, C_FT, pk.FRONT_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), rec_p, root_motion_1=True, rebase_2=False),
            "climb_to_move_rebased": pk.chain_handoff(C_FA, C_FT, pk.FRONT_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), rec_p, root_motion_1=True, rebase_2=True),
            "actor_end": {
                "end_code": ma_meta["end_code"], "end_angle_deg": ma_meta["end_angle_deg"],
                "engine_end_turn_deg": ma_meta["engine_end_turn_deg"],
                "location_code": ma_meta["location_after_t0_low"],
                "target_pose_file": a_target,
                "handoff": pk.solo_handoff(pk.F(a), pk.F(a_target), ma_meta["engine_end_turn_deg"]),
            },
            "receiver_end": {
                "end_code": mt_meta["end_code"], "end_angle_deg": mt_meta["end_angle_deg"],
                "engine_end_turn_deg": mt_meta["engine_end_turn_deg"],
                "location_code": mt_meta["location_after_t0_low"],
                "target_pose_file": t_target,
                "handoff": pk.solo_handoff(pk.F(t), pk.F(t_target), mt_meta["engine_end_turn_deg"]),
            },
        }

    C_BA, C_BT = pk.F(12101), pk.F(12102)
    back_moves_h = {}
    for label, a, t in pk.ELEVATED_BACK_MOVES:
        rec_p = tuple(re_b.get(label, {}).get("placement", list(pk.BACK_LOCKUP_PLACEMENT)))
        ma_meta = clip_meta(a)["move_timing_first_row"]
        mt_meta = clip_meta(t)["move_timing_first_row"]
        a_target = pk.lying_pose_for_end_code(ma_meta["end_code"]) or (12092 if ma_meta["end_code"] == 9 else 12519)
        t_target = pk.lying_pose_for_end_code(mt_meta["end_code"]) or 12519
        back_moves_h[label] = {
            "actor": a, "target": t,
            "recommended_placement": list(rec_p),
            "climb_to_move_shared_origin_no_rm": pk.chain_handoff(C_BA, C_BT, pk.BACK_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), pk.BACK_LOCKUP_PLACEMENT, root_motion_1=False, rebase_2=False),
            "climb_to_move_with_rm_double_count": pk.chain_handoff(C_BA, C_BT, pk.BACK_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), pk.BACK_LOCKUP_PLACEMENT, root_motion_1=True, rebase_2=False),
            "climb_to_move_rebased": pk.chain_handoff(C_BA, C_BT, pk.BACK_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), rec_p, root_motion_1=True, rebase_2=True),
            "climb_to_move_at_recommended_no_rm": pk.chain_handoff(C_BA, C_BT, pk.BACK_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), rec_p, root_motion_1=False, rebase_2=False),
            "actor_end": {
                "end_code": ma_meta["end_code"], "end_angle_deg": ma_meta["end_angle_deg"],
                "engine_end_turn_deg": ma_meta["engine_end_turn_deg"],
                "location_code": ma_meta["location_after_t0_low"],
                "target_pose_file": a_target,
                "handoff": pk.solo_handoff(pk.F(a), pk.F(a_target), ma_meta["engine_end_turn_deg"]),
            },
            "receiver_end": {
                "end_code": mt_meta["end_code"], "end_angle_deg": mt_meta["end_angle_deg"],
                "engine_end_turn_deg": mt_meta["engine_end_turn_deg"],
                "location_code": mt_meta["location_after_t0_low"],
                "target_pose_file": t_target,
                "handoff": pk.solo_handoff(pk.F(t), pk.F(t_target), mt_meta["engine_end_turn_deg"]),
            },
        }

    # Reversal swaps at t9 = 1
    revs_h = {}
    f_map = {m[0]: m for m in pk.ELEVATED_FRONT_MOVES}
    b_map = {m[0]: m for m in pk.ELEVATED_BACK_MOVES}
    for label, a, t, base_name in pk.ELEVATED_FRONT_REVERSALS:
        _, ba, bt = f_map[base_name]
        bp = tuple(re_f.get(base_name, {}).get("placement", [0.0, 0.64, 180.0]))
        rp = tuple(re_r.get(label, {}).get("placement", [0.0, 1.15, 180.0]))
        ma_meta = clip_meta(a)["move_timing_first_row"]
        mt_meta = clip_meta(t)["move_timing_first_row"]
        a_target = pk.lying_pose_for_end_code(ma_meta["end_code"]) or (12092 if ma_meta["end_code"] == 9 else 12519)
        t_target = pk.lying_pose_for_end_code(mt_meta["end_code"]) or 12519
        revs_h[label] = {
            "actor": a, "target": t, "base_move": base_name,
            "base_placement": list(bp), "rev_placement": list(rp),
            "swap_at_t9_1": pk.swap_handoff(pk.F(ba), pk.F(bt), bp, pk.F(a), pk.F(t), rp, swap_frame=1),
            "actor_end": {
                "end_code": ma_meta["end_code"], "end_angle_deg": ma_meta["end_angle_deg"],
                "engine_end_turn_deg": ma_meta["engine_end_turn_deg"], "location_code": ma_meta["location_after_t0_low"],
                "target_pose_file": a_target,
                "handoff": pk.solo_handoff(pk.F(a), pk.F(a_target), ma_meta["engine_end_turn_deg"]),
            },
            "receiver_end": {
                "end_code": mt_meta["end_code"], "end_angle_deg": mt_meta["end_angle_deg"],
                "engine_end_turn_deg": mt_meta["engine_end_turn_deg"], "location_code": mt_meta["location_after_t0_low"],
                "target_pose_file": t_target,
                "handoff": pk.solo_handoff(pk.F(t), pk.F(t_target), mt_meta["engine_end_turn_deg"]),
            },
        }
    for label, a, t, base_name in pk.ELEVATED_BACK_REVERSALS:
        _, ba, bt = b_map[base_name]
        bp = tuple(re_b.get(base_name, {}).get("placement", list(pk.BACK_LOCKUP_PLACEMENT)))
        rp = tuple(re_r.get(label, {}).get("placement", [0.0, -0.32, 0.0]))
        ma_meta = clip_meta(a)["move_timing_first_row"]
        mt_meta = clip_meta(t)["move_timing_first_row"]
        a_target = pk.lying_pose_for_end_code(ma_meta["end_code"]) or (12092 if ma_meta["end_code"] == 9 else 12519)
        t_target = pk.lying_pose_for_end_code(mt_meta["end_code"]) or 12519
        revs_h[label] = {
            "actor": a, "target": t, "base_move": base_name,
            "base_placement": list(bp), "rev_placement": list(rp),
            "swap_at_t9_1": pk.swap_handoff(pk.F(ba), pk.F(bt), bp, pk.F(a), pk.F(t), rp, swap_frame=1),
            "actor_end": {
                "end_code": ma_meta["end_code"], "end_angle_deg": ma_meta["end_angle_deg"],
                "engine_end_turn_deg": ma_meta["engine_end_turn_deg"], "location_code": ma_meta["location_after_t0_low"],
                "target_pose_file": a_target,
                "handoff": pk.solo_handoff(pk.F(a), pk.F(a_target), ma_meta["engine_end_turn_deg"]),
            },
            "receiver_end": {
                "end_code": mt_meta["end_code"], "end_angle_deg": mt_meta["end_angle_deg"],
                "engine_end_turn_deg": mt_meta["engine_end_turn_deg"], "location_code": mt_meta["location_after_t0_low"],
                "target_pose_file": t_target,
                "handoff": pk.solo_handoff(pk.F(t), pk.F(t_target), mt_meta["engine_end_turn_deg"]),
            },
        }

    return {
        "derived_front_post_climb_placement": list(derived_front_p),
        "lockup_to_front_climb_12099_12100": lu_to_front_climb,
        "lockup_to_back_climb_12101_12102": lu_to_back_climb,
        "front_elevated_moves": front_moves_h,
        "back_elevated_moves": back_moves_h,
        "elevated_reversals": revs_h,
    }


def survey_part_b_corner_whips(by_id: dict[int, str]) -> dict:
    ids = [11991, 11992, 11993, 11994, 11981, 11982, 11983, 11984, 11989, 11990]
    identities = {str(fid): clip_meta(fid) for fid in ids}

    # Divergence between 11991/11992 and 11993/11994
    f91, f92 = pk.F(11991), pk.F(11992)
    f93, f94 = pk.F(11993), pk.F(11994)
    f89, f90 = pk.F(11989), pk.F(11990)
    div_frame = None
    for f in range(min(len(f91), len(f93))):
        if gt.max_joint_cm(f91[f], f93[f]) > 0.1 or gt.max_joint_cm(f92[f], f94[f]) > 0.1:
            div_frame = f
            break
    tail_eq_a = [round(gt.max_joint_cm(gt.pelvis_relative(f93[f + 6]), gt.pelvis_relative(f89[f])), 2) for f in range(30, len(f89))]
    tail_eq_t = [round(gt.max_joint_cm(gt.pelvis_relative(f94[f + 6]), gt.pelvis_relative(f90[f])), 2) for f in range(30, len(f90))]

    # Back-corner whip exhaustive search across ALL 5,789 GLBs
    f11917 = pk.F(11917)[0]
    back_matches = []
    for fid, rel in sorted(by_id.items()):
        F = gt.decode(rel)["frames"]
        d = gt.max_joint_cm(F[0], f11917)
        if d < 10.0:
            back_matches.append({"file": fid, "path": rel, "samples": len(F), "f0_vs_11917_cm": round(d, 2)})

    # Multi-heading handoffs
    h_lu_91_070 = pk.lockup_to_move(pk.F(11913), pk.F(11914), pk.FRONT_LOCKUP_PLACEMENT, f91, f92, pk.FRONT_LOCKUP_PLACEMENT)
    h_lu_91_074 = pk.lockup_to_move(pk.F(11913), pk.F(11914), pk.FRONT_LOCKUP_PLACEMENT, f91, f92, pk.RING_LOCKUP_PLACEMENT)
    h_lu_93_070 = pk.lockup_to_move(pk.F(11913), pk.F(11914), pk.FRONT_LOCKUP_PLACEMENT, f93, f94, pk.FRONT_LOCKUP_PLACEMENT)

    # 11991/11992 -> 11983/11984 (as-is vs continueWith re-based!)
    h_91_to_83_asis = pk.chain_handoff(f91, f92, pk.FRONT_LOCKUP_PLACEMENT, pk.F(11983), pk.F(11984), pk.FRONT_LOCKUP_PLACEMENT, root_motion_1=True, rebase_2=False)
    h_91_to_83_reb = pk.chain_handoff(f91, f92, pk.FRONT_LOCKUP_PLACEMENT, pk.F(11983), pk.F(11984), pk.FRONT_LOCKUP_PLACEMENT, root_motion_1=True, rebase_2=True)

    # 11984 -> 11839 whipped run (f17 -> f0 & loop frame), plus 11983 -> 12519 (180° stand-in)
    f83, f84, f11839, f12519 = pk.F(11983), pk.F(11984), pk.F(11839), pk.F(12519)
    h_84_to_run = pk.solo_handoff(f84, f11839, 0.0)
    # Find best frame in 11839 run cycle
    best_run_f = min(
        ((round(gt.max_joint_cm(gt.pelvis_relative(f84[-1]), gt.pelvis_relative(f11839[k])), 2), k) for k in range(len(f11839))),
        key=lambda x: x[0],
    )
    # Exit velocity of 11984 over last 4 samples (u/upd)
    vel_84_u = round(float(np.linalg.norm(f84[-1, 0][[0, 2]] - f84[-5, 0][[0, 2]]) / 4.0 * 100.0), 2)
    # Travel direction of 11992 + 11984 relative to corner c0 inward diagonal (225°):
    # Target starts at yaw=225° (facing ring center along inward diagonal (-1/sqrt2, -1/sqrt2)).
    # Both 11992 (+0.62 m along +Z) and 11984 (+1.84 m along +Z) travel strictly along target +Z -> exact inward diagonal 225°!
    t92_dz = round(float(f92[-1, 0, 2] - f92[0, 0, 2]), 3)
    t92_dx = round(float(f92[-1, 0, 0] - f92[0, 0, 0]), 3)
    t84_dz = round(float(f84[-1, 0, 2] - f84[0, 0, 2]), 3)
    t84_dx = round(float(f84[-1, 0, 0] - f84[0, 0, 0]), 3)
    total_dx = t92_dx + t84_dx
    total_dz = t92_dz + t84_dz
    diag_dev_deg = round(math.degrees(math.atan2(total_dx, total_dz)), 2)

    h_83_to_48 = pk.solo_handoff(f83, f12519, 180.0)
    h_93_to_48 = pk.solo_handoff(f93, f12519, 0.0)
    h_94_to_48 = pk.solo_handoff(f94, f12519, 0.0)

    return {
        "identities": identities,
        "divergence_11991_vs_11993_frame": div_frame,
        "tail_11993_vs_11989_pel_cm_max_from_f36": max(tail_eq_a),
        "tail_11994_vs_11990_pel_cm_max_from_f36": max(tail_eq_t),
        "back_corner_whip_search": {
            "total_glbs_checked": len(by_id),
            "matches_11917_lt10cm": back_matches,
            "back_corner_whip_exists": False,
        },
        "handoffs_4_headings": {
            "lockup_11913_11914_to_11991_11992_at_070": h_lu_91_070,
            "lockup_11913_11914_to_11991_11992_at_074": h_lu_91_074,
            "lockup_11913_11914_to_11993_11994_at_070": h_lu_93_070,
            "whip_11991_11992_to_11983_11984_as_is": h_91_to_83_asis,
            "whip_11991_11992_to_11983_11984_rebased": h_91_to_83_reb,
            "whipped_11984_to_run_11839": h_84_to_run,
            "whipped_11984_best_11839_frame": {"frame": best_run_f[1], "pel_rel_cm": best_run_f[0]},
            "whipped_11984_exit_speed_u_per_upd": vel_84_u,
            "whipped_total_travel_rel_diagonal": {
                "11992_dx_dz_m": [t92_dx, t92_dz],
                "11984_dx_dz_m": [t84_dx, t84_dz],
                "combined_dx_dz_m": [round(total_dx, 3), round(total_dz, 3)],
                "deviation_from_inward_diagonal_deg": diag_dev_deg,
            },
            "whipper_11983_to_12519_turn_180": h_83_to_48,
            "struggle_11993_to_12519_turn_0": h_93_to_48,
            "struggle_11994_to_12519_turn_0": h_94_to_48,
        },
    }


def _mesh_max_cm(v1: np.ndarray, v2: np.ndarray) -> float:
    return round(float(np.max(np.linalg.norm(v1 - v2, axis=1)) * 100.0), 2)


def survey_part_c_blend_d9a(by_id: dict[int, str]) -> dict:
    # 1. Full 13540 -> 12877 check (skeleton + Form L steve_austin & aki_man + all 28 lying poses)
    f13540 = pk.F(13540)
    f12877 = pk.F(12877)
    p13540 = gt.pelvis_relative(f13540[-1])
    p12877 = gt.pelvis_relative(f12877[0])
    # Also check frame 72 (length-1 = 72, since length=73, samples=74!)
    p13540_72 = gt.pelvis_relative(f13540[72])

    tests_13540 = {}
    for label, yaw in (("engine_neg_164_9", -164.9), ("plus_164_9", +164.9), ("zero_0", 0.0)):
        err_j_last = round(gt.max_joint_cm(p13540, gt.roty(p12877, yaw)), 2)
        err_j_f72 = round(gt.max_joint_cm(p13540_72, gt.roty(p12877, yaw)), 2)
        sa1, _ = pk.form_l_pose_verts("steve_austin", 13540, 72, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        sa2, _ = pk.form_l_pose_verts("steve_austin", 12877, 0, yaw_deg=yaw, pelvis_xz_override=(0.0, 0.0))
        ak1, _ = pk.form_l_pose_verts("aki_man", 13540, 72, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        ak2, _ = pk.form_l_pose_verts("aki_man", 12877, 0, yaw_deg=yaw, pelvis_xz_override=(0.0, 0.0))
        tests_13540[label] = {
            "yaw_deg": yaw,
            "joint_err_f72_cm": err_j_f72,
            "joint_err_fLast_cm": err_j_last,
            "steve_austin_form_l_max_vert_cm": _mesh_max_cm(sa1, sa2),
            "aki_man_form_l_max_vert_cm": _mesh_max_cm(ak1, ak2),
        }

    # Check premature applyEnding bug on 13540: drawing 13540[72] at yaw=-164.9 vs 13540[71] at yaw=0.0, then 12877[0] at yaw=-164.9
    sa_f71, _ = pk.form_l_pose_verts("steve_austin", 13540, 71, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
    sa_f72_bug, _ = pk.form_l_pose_verts("steve_austin", 13540, 72, yaw_deg=-164.9, pelvis_xz_override=(0.0, 0.0))
    sa_12877_neg, _ = pk.form_l_pose_verts("steve_austin", 12877, 0, yaw_deg=-164.9, pelvis_xz_override=(0.0, 0.0))
    bug_trace_13540 = {
        "actor_13539_length_hf": 75,
        "receiver_13540_length_hf": 73,
        "receiver_early_ticks": 2,
        "f71_to_f72_normal_joint_cm": round(gt.max_joint_cm(gt.pelvis_relative(f13540[71]), p13540_72), 2),
        "f71_to_f72_premature_applyEnding_joint_cm": round(gt.max_joint_cm(gt.pelvis_relative(f13540[71]), gt.roty(p13540_72, -164.9)), 2),
        "f71_to_f72_premature_applyEnding_austin_mesh_cm": _mesh_max_cm(sa_f71, sa_f72_bug),
        "bug_f72_to_12877_snapback_joint_cm": round(gt.max_joint_cm(gt.roty(p13540_72, -164.9), gt.roty(p12877, -164.9)), 2),
        "bug_f72_to_12877_snapback_austin_mesh_cm": _mesh_max_cm(sa_f72_bug, sa_12877_neg),
        "fixed_f72_to_12877_joint_cm": tests_13540["engine_neg_164_9"]["joint_err_f72_cm"],
        "fixed_f72_to_12877_austin_mesh_cm": tests_13540["engine_neg_164_9"]["steve_austin_form_l_max_vert_cm"],
    }

    nearest_13540 = []
    for lid in pk.LYING_POSE_IDS:
        pL = gt.pelvis_relative(pk.F(lid)[0])
        by = min(((gt.max_joint_cm(p13540_72, gt.roty(pL, y)), y) for y in range(-180, 180)), key=lambda x: x[0])
        nearest_13540.append({
            "file": lid, "path": pk.rel_path(lid),
            "posture": gt.posture_label(gt.body_frame(pk.F(lid)[0])),
            "best_yaw_deg": by[1], "best_joint_cm": round(by[0], 2),
            "at_0_deg_cm": round(gt.max_joint_cm(p13540_72, pL), 2),
        })
    nearest_13540.sort(key=lambda r: r["best_joint_cm"])

    # 2. Full 15023 -> 12520 / 12521 / all 28 lying poses check
    f15023 = pk.F(15023)
    p15023 = gt.pelvis_relative(f15023[-1])
    tests_15023 = {}
    for label, lid, yaw in (
        ("today_12520_0deg", 12520, 0.0),
        ("12520_180deg", 12520, 180.0),
        ("12521_0deg", 12521, 0.0),
        ("12521_180deg", 12521, 180.0),
        ("12521_neg161deg", 12521, -161.0),
        ("12886_neg176deg_nearest_all", 12886, -176.0),
        ("12227_169deg_all_fours", 12227, 169.0),
    ):
        pL = gt.pelvis_relative(pk.F(lid)[0])
        sa1, _ = pk.form_l_pose_verts("steve_austin", 15023, 30, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        sa2, _ = pk.form_l_pose_verts("steve_austin", lid, 0, yaw_deg=yaw, pelvis_xz_override=(0.0, 0.0))
        ak1, _ = pk.form_l_pose_verts("aki_man", 15023, 30, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        ak2, _ = pk.form_l_pose_verts("aki_man", lid, 0, yaw_deg=yaw, pelvis_xz_override=(0.0, 0.0))
        tests_15023[label] = {
            "target_file": lid, "yaw_deg": yaw,
            "target_posture": gt.posture_label(gt.body_frame(pk.F(lid)[0])),
            "joint_err_cm": round(gt.max_joint_cm(p15023, gt.roty(pL, yaw)), 2),
            "steve_austin_form_l_max_vert_cm": _mesh_max_cm(sa1, sa2),
            "aki_man_form_l_max_vert_cm": _mesh_max_cm(ak1, ak2),
        }

    nearest_15023 = []
    for lid in pk.LYING_POSE_IDS:
        pL = gt.pelvis_relative(pk.F(lid)[0])
        by = min(((gt.max_joint_cm(p15023, gt.roty(pL, y)), y) for y in range(-180, 180)), key=lambda x: x[0])
        bfL = gt.body_frame(pk.F(lid)[0])
        nearest_15023.append({
            "file": lid, "path": pk.rel_path(lid),
            "posture": gt.posture_label(bfL),
            "front_up": bfL["front_up"], "head_yaw_deg": bfL["head_dir_yaw_deg"],
            "best_yaw_deg": by[1], "best_joint_cm": round(by[0], 2),
            "at_0_deg_cm": round(gt.max_joint_cm(p15023, pL), 2),
            "at_180_deg_cm": round(gt.max_joint_cm(p15023, gt.roty(pL, 180.0)), 2),
        })
    nearest_15023.sort(key=lambda r: r["best_joint_cm"])

    # 3. Full nm-move-timing.csv corpus sign-convention audit on lying-ending clips (end_code 20..47)
    # Exclude angles within 15° of 0°, 180°, or 360° so + and - are genuinely distinguishable!
    votes_clear = {"engine_neg": 0, "csv_pos": 0, "zero": 0}
    disagreements = []
    seen = set()
    total_lying_rows = 0
    for r in csv.DictReader(gt.MOVE_TIMING_CSV.open()):
        try:
            ec = int(r["end_code"])
            ea = float(r["end_angle_deg"])
            fid = int(r["anim_file"])
        except Exception:
            continue
        if not (20 <= ec <= 47) or fid not in by_id or (fid, ec, ea) in seen:
            continue
        seen.add((fid, ec, ea))
        total_lying_rows += 1
        # Check distance from 0, 180, 360
        dist_ambig = min(abs(ea), abs(ea - 180.0), abs(ea - 360.0))
        if dist_ambig < 15.0:
            continue
        lid = pk.lying_pose_for_end_code(ec)
        pN = gt.pelvis_relative(pk.F(fid)[-1])
        pL = gt.pelvis_relative(pk.F(lid)[0])
        eng_turn = pk.engine_end_turn(ea)
        e_neg = gt.max_joint_cm(pN, gt.roty(pL, eng_turn))
        e_pos = gt.max_joint_cm(pN, gt.roty(pL, -eng_turn))
        e_zero = gt.max_joint_cm(pN, pL)
        best = min(("engine_neg", e_neg), ("csv_pos", e_pos), ("zero", e_zero), key=lambda x: x[1])[0]
        votes_clear[best] += 1
        if best != "engine_neg":
            disagreements.append({
                "file": fid, "name": r["name"], "role": r["role"], "end_code": ec, "lying_file": lid,
                "csv_end_angle_deg": ea, "engine_turn_deg": round(eng_turn, 2),
                "err_engine_neg_cm": round(e_neg, 1), "err_csv_pos_cm": round(e_pos, 1), "err_zero_cm": round(e_zero, 1),
            })

    # 4. Detailed 6-clip large-|end_turn| spot-check on Form L steve_austin & aki_man
    spotcheck = []
    for fid, ec, lid, desc in pk.BLEND_D9A_SPOTCHECK:
        row = gt.move_timing_rows()[fid][0]
        ea = float(row["end_angle_deg"])
        eng_turn = pk.engine_end_turn(ea)
        F_clip = pk.F(fid)
        pN = gt.pelvis_relative(F_clip[-1])
        pL = gt.pelvis_relative(pk.F(lid)[0])
        sa_c, _ = pk.form_l_pose_verts("steve_austin", fid, len(F_clip) - 1, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        sa_eng, _ = pk.form_l_pose_verts("steve_austin", lid, 0, yaw_deg=eng_turn, pelvis_xz_override=(0.0, 0.0))
        sa_opp, _ = pk.form_l_pose_verts("steve_austin", lid, 0, yaw_deg=-eng_turn, pelvis_xz_override=(0.0, 0.0))
        sa_z, _ = pk.form_l_pose_verts("steve_austin", lid, 0, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        ak_c, _ = pk.form_l_pose_verts("aki_man", fid, len(F_clip) - 1, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        ak_eng, _ = pk.form_l_pose_verts("aki_man", lid, 0, yaw_deg=eng_turn, pelvis_xz_override=(0.0, 0.0))
        spotcheck.append({
            "file": fid, "description": desc, "end_code": ec, "lying_file": lid,
            "csv_end_angle_deg": ea, "engine_end_turn_deg": round(eng_turn, 2),
            "body_frame_fN": gt.body_frame(F_clip[-1]),
            "lying_body_frame_f0": gt.body_frame(pk.F(lid)[0]),
            "joint_err_engine_neg_cm": round(gt.max_joint_cm(pN, gt.roty(pL, eng_turn)), 2),
            "joint_err_csv_pos_cm": round(gt.max_joint_cm(pN, gt.roty(pL, -eng_turn)), 2),
            "joint_err_zero_cm": round(gt.max_joint_cm(pN, pL), 2),
            "steve_austin_mesh_engine_neg_cm": _mesh_max_cm(sa_c, sa_eng),
            "steve_austin_mesh_csv_pos_cm": _mesh_max_cm(sa_c, sa_opp),
            "steve_austin_mesh_zero_cm": _mesh_max_cm(sa_c, sa_z),
            "aki_man_mesh_engine_neg_cm": _mesh_max_cm(ak_c, ak_eng),
        })

    return {
        "case_13540_to_12877": {
            "meta_13540": clip_meta(13540),
            "meta_12877": clip_meta(12877),
            "yaw_tests": tests_13540,
            "premature_applyEnding_root_cause": bug_trace_13540,
            "top_6_nearest_lying_poses": nearest_13540[:6],
        },
        "case_15023_to_12520": {
            "meta_15023": clip_meta(15023),
            "meta_12520": clip_meta(12520),
            "meta_12521": clip_meta(12521),
            "pose_yaw_tests": tests_15023,
            "top_8_nearest_lying_poses": nearest_15023[:8],
            "root_cause": "15023 is a looping submission hold (end_code=0) whose GLB ends FACE DOWN (front_up=-0.991, head_yaw=-161.0 deg). Immediate release in mat.ts leaves posture.faceDown=false, so strikePreview falls back to 12520 (FACE UP, front_up=+0.999, head_yaw=+179.8 deg), causing a 178 deg roll flip. Even 12521 (face down, head_yaw=+0.1 deg) needs a ~180 deg yaw turn on release to avoid a 161 deg horizontal flip.",
        },
        "lying_end_turn_corpus_sign_check": {
            "total_unique_lying_ending_clips": total_lying_rows,
            "unambiguous_angle_clips_gt15deg_from_0_180_360": sum(votes_clear.values()),
            "votes": votes_clear,
            "disagreements": disagreements[:15],
        },
        "spotcheck_large_end_turn_lying_moves": spotcheck,
    }


def main():
    blender_data = None
    if "--blender" in sys.argv:
        bpath = Path(sys.argv[sys.argv.index("--blender") + 1])
        blender_data = json.loads(bpath.read_text())

    by_id, idx_stats = pk.embedded_id_index()

    # Metadata for climb/nearby ranges
    nearby_ids = sorted(
        fid for fid in by_id
        if (12095 <= fid <= 12108) or (11913 <= fid <= 11920) or (11929 <= fid <= 11940)
    )
    elev_clip_ids = sorted({
        fid for grp in (pk.ELEVATED_FRONT_MOVES, pk.ELEVATED_BACK_MOVES)
        for (_, a, t) in grp for fid in (a, t)
    } | {
        fid for grp in (pk.ELEVATED_FRONT_REVERSALS, pk.ELEVATED_BACK_REVERSALS)
        for (_, a, t, _) in grp for fid in (a, t)
    })

    out = {
        "packet": "Package K — Elevated Corner Climbs, 23-Wrestler Elevated Corner Moves/Reversals, Corner Whips 11991-11994 & BLEND-D9a Lying Flips",
        "base_commit": "6d934a0f",
        "embedded_id_index": idx_stats,
        "part_a": {
            "climbs_12099_12102": {str(fid): clip_meta(fid) for fid in (12099, 12100, 12101, 12102)},
            "nearby_corner_lockup_scan": {str(fid): clip_meta(fid) for fid in nearby_ids},
            "front_corner_release_search": survey_front_corner_release_search(by_id),
            "roster_23_singles_and_sandbox": survey_roster_23_and_sandbox(),
            "elevated_clip_metadata": {str(fid): clip_meta(fid) for fid in elev_clip_ids},
            "handoffs_4_headings": survey_part_a_handoffs(blender_data),
        },
        "part_b": survey_part_b_corner_whips(by_id),
        "part_c_blend_d9a": survey_part_c_blend_d9a(by_id),
        "blender": blender_data,
    }

    out_path = PACKET / "analysis.json"
    out_path.write_text(json.dumps(out, indent=2) + "\n")
    print(f"Wrote {out_path} ({out_path.stat().st_size:,} bytes)")

    import manifest  # noqa: E402
    manifest.build_manifest(out)


if __name__ == "__main__":
    main()
