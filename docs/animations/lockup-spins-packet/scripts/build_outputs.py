"""Assembles the packet's analysis.json from the work directory's intermediate files.

    python3 -I docs/animations/lockup-spins-packet/scripts/build_outputs.py <work_dir> <analysis.json>

Reads facts.json (facts.py), measure.json (measure.py), scan.json (scan.py) and overlap.json (the back-hold packet's
blender_tool.py `overlap` over render_overlap.*). The BVH tool reports the actor's lowest point relative to a ring mat
at y = 0.90 m; these meshes stand on y = 0, so 90 cm is added back (`actor_lowest_above_floor_cm`).
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import common as cm  # noqa: E402

MAT_Y_CM = 90.0
SPIN_PAIRS = ["kind5", "kind6", "kind6_dup", "kind13", "turnout_11935"]


def overlap_summary(ov: dict) -> dict:
    rows = defaultdict(list)
    for t in ov["tiles"]:
        rows[t["tile"].split("__")[0]].append(t)
    out = {}
    for name, ts in rows.items():
        counts = [t["actor_receiver_overlap_tri_pairs"] for t in ts]
        out[name] = {
            "frames": len(ts),
            "frames_with_overlap": sum(c > 0 for c in counts),
            "max_tri_pairs": max(counts),
            "mean_tri_pairs": round(sum(counts) / len(counts), 1),
            "per_frame_tri_pairs": counts,
            "actor_lowest_above_floor_cm_min": round(min(t["actor_lowest_above_mat_cm"] for t in ts) + MAT_Y_CM, 2),
            "actor_receiver_centroid_xz_cm": [t["actor_receiver_centroid_xz_cm"] for t in ts],
        }
    return out


def recommended(m: dict) -> dict:
    """The packet's recommended placement, roles and fallback timing rows per spin pair (SP-D1)."""
    out = {}
    for name in ["kind5", "kind6", "kind13", "turnout_11935"]:
        p = m["pairs"][name]
        end_fit = name in ("kind5", "kind6")
        src = p["placement_from_end"] if end_fit else p["placement_compromise"]
        a, b = p["actor_file"], p["receiver_file"]
        et = p["end_turns_deg"]
        out[name] = {
            "files": [a, b],
            "placement": {"translation_m": src["t_m"], "yaw_deg": src["yaw_deg"],
                          "basis": "end fit (pair lands on the next hold)" if end_fit else
                          f"start/end compromise, lambda {src['lambda']}",
                          "status": "likely" if end_fit else "hypothesis"},
            "starts_from": p["start_roles"], "ends_in": p["end_roles"],
            "start_seam_cm": p["start_seam_at_end_placement"]["best"] if end_fit else
            {"actor_file_cm": src["start_cm"][0], "receiver_file_cm": src["start_cm"][1]},
            "start_seam_alt_roles_cm": p["start_seam_alt_roles"]["best"],
            "end_seam_cm": p["end_seam"]["pair_fit"] if end_fit else
            {"actor_file_seam_cm": src["end_cm"][0], "receiver_file_seam_cm": src["end_cm"][1]},
            "lockup_fallbacks": {
                str(a): {"length": p["played_half_frames"][0], "endCode": 0, "endTurn": round(et["actor_file"]["end_turn"], 1)},
                str(b): {"length": p["played_half_frames"][1], "endCode": 0, "endTurn": round(et["receiver_file"]["end_turn"], 1)},
            },
        }
    return out


def main():
    work, out = Path(sys.argv[1]), Path(sys.argv[2])
    facts = json.loads((work / "facts.json").read_text())
    m = json.loads((work / "measure.json").read_text())
    scan = json.loads((work / "scan.json").read_text())
    ov = json.loads((work / "overlap.json").read_text())
    ovs = overlap_summary(ov)
    rec = recommended(m)
    p5, p6, p13, p35 = (m["pairs"][k] for k in ("kind5", "kind6", "kind13", "turnout_11935"))
    summary = {
        "identity": "Kinds 5/6/13 and 11939/11940 are cataloged (shared/grappling/lock-up) with no placement and no "
                    "file-map entry; 11935/11936 are uncataloged (unidentified/unnamed). No reference-table animation "
                    "column and no engine-animation row names any of them.",
        "duplicates": "11937/11938 are joint-identical to 11939/11940; kind 5 equals kind 6 with the file roles swapped "
                      "(11930 ~ 11937 and 11929 ~ 11938, under 1 cm).",
        "kind5": f"Front -> back: the actor file starts in stance 12519 ({p5['halves']['actor_file']['start_top'][0]['cm']} cm), "
                 f"the receiver file in the front lock-up attacker's reach; the actor file ends as the back-hold actor "
                 f"(turn {p5['end_turns_deg']['actor_file']['end_turn']:+.1f} deg). End seams "
                 f"{p5['end_seam']['pair_fit']['actor_file_seam_cm']}/{p5['end_seam']['pair_fit']['receiver_file_seam_cm']} cm.",
        "kind6": f"Same motion, roles swapped: the receiver file goes behind and ends as the back-hold actor "
                 f"(turn {p6['end_turns_deg']['receiver_file']['end_turn']:+.1f} deg). End seams "
                 f"{p6['end_seam']['pair_fit']['actor_file_seam_cm']}/{p6['end_seam']['pair_fit']['receiver_file_seam_cm']} cm.",
        "kind13": f"Back -> front, the attacker keeps control and turns the receiver round "
                  f"({p13['halves']['receiver_file']['facing_deg']['net_rotation']:+.1f} deg); worst seam at the compromise "
                  f"placement {p13['placement_compromise']['worst_cm']} cm.",
        "turnout_11935": f"Back -> front with roles swapped (the back-hold receiver turns out and becomes the front attacker); "
                         f"worst seam {p35['placement_compromise']['worst_cm']} cm.",
        "start_mismatch": "Kinds 5/6 do not start from a settled front lock-up: the goer starts unclinched, about 10.5 cm "
                          "from the hold receiver, so entering from the 81/82 loop costs a 6-13 cm start seam.",
        "dazed_151_152": "No clip in the 5,789-GLB scan starts and ends dazed with a turn (class C is empty), so the "
                         "151/152 animation is not identified. Source facts: C-Left, opponent dazed (50) within 85 -> "
                         "151/152 (HFSM-BLUEPRINT 6.1, Confirmed section); 151/152 handlers untraced; 152's only "
                         "static setter target is 50; 151's (81/82) is shared by 64 states.",
        "overlap": {k: {"frames_with_overlap": f"{v['frames_with_overlap']}/{v['frames']}", "max_tri_pairs": v["max_tri_pairs"]}
                    for k, v in ovs.items()},
    }
    analysis = {
        "packet": "docs/animations/lockup-spins-packet.md",
        "generated_by": "docs/animations/lockup-spins-packet/scripts/run_all.sh",
        "blender": ov["blender"],
        "conventions": {
            "units": "metres, +Y up, clip faces +Z; engine yaw = geometry.ts rotate()",
            "placement": "receiver clip frame at actor + rotate(t, actorYaw), facing actorYaw + yaw",
            "end_turn": "engine-yaw turn applied to the next state's pose that reproduces the clip's final pose "
                        "(lockupFallbacks endTurn, degrees)",
            "fit_cm": "mean joint distance over 19 joints after pelvis alignment and best yaw (pose) or rigid pair fit (seam)",
        },
        "summary": summary,
        "recommended": rec,
        "identity": facts["identity"],
        "duplicates": scan["duplicates"],
        "reference_tables": {"mentions": facts["reference_table_mentions"],
                             "engine_animation_rows": facts["engine_animation_rows"]},
        "holds": m["holds"],
        "floor_baseline_cm": m["floor_baseline"],
        "pairs": {k: m["pairs"][k] for k in SPIN_PAIRS},
        "overlap": {"triangles_per_body": ov["triangles_per_body"], "by_pair": ovs},
        "scan": {k: scan[k] for k in ("glbs_scanned", "decoded", "failures", "reference_poses", "counts", "classes")},
        "source": {k: facts[k] for k in ("player_states", "states_with_setter_targets_81_82", "states_with_setter_target_50",
                                         "slot_map_c_left_rows", "movement_rows", "spec_lines", "runtime_lines")},
    }
    cm.write_json(out, analysis)
    print(f"analysis: {out} ({out.stat().st_size // 1024} KiB)")


if __name__ == "__main__":
    main()
