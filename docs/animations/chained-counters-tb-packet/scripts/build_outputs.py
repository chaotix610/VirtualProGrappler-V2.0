"""Assembles analysis.json for the chained-counters / turnbuckle packet (91/92, 93-96, 102/103, 136/137, 208/209).

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Tags: `confirmed` = source tables and HEAD code (facts.py, scan.py); `measured` = joint measurements (measure.py,
place.py), Blender 5.0.1 BVH sweeps (blender_tool.py), the read-only engine probe (engine.probe.ts) and the M10-08
replays (replay_scan.py); `proposed_data` = VPG design rows the spec asks the implementation to copy (status
"hypothesis", never `raw`); `untraced_or_deferred` = what no source here settles. Every number is rounded; the file is
byte-identical across runs.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ct_common as ct  # noqa: E402
import numpy as np  # noqa: E402
from place import GRIP_SHARE, anchor, perches  # noqa: E402

ROPE_TOP_CM, POST_CM = 220.0, 280.0


def track_summary(jobs: list[dict], kind_of: dict) -> list[dict]:
    out = []
    for j in jobs:
        if not j["id"].startswith("track "):
            continue
        key = j["id"][6:]
        F = np.array(j["frames"], float)
        near = np.minimum(F[:, 3], F[:, 4])
        k = max(2, int(round(len(F) * GRIP_SHARE)))
        core = F[:, 0] + F[:, 1]
        out.append({"pair": key, "kind": kind_of[key], "frames": len(F), "frames_with_core_contact": int((core > 0).sum()),
                    "core_max_tri_pairs": int(core.max()), "core_mean_tri_pairs": round(float(core.mean()), 1),
                    "nearer_hand_gap_cm_first_40pct": round(float(near[:k].mean()), 1),
                    "nearer_hand_gap_cm_q25_all": round(float(np.quantile(near, 0.25)), 1),
                    "frames_both_hands_over_10cm": int((F[:, 3:5].min(1) > 10).sum())})
    return out


def neighbour_summary(jobs: list[dict], kind_of: dict) -> list[dict]:
    out = []
    for j in jobs:
        if not j["id"].startswith("neighbours "):
            continue
        key = j["id"][11:]
        rows = []
        for x, y, z, yaw, frames in j["grid"]:
            F = np.array(frames, float)
            near = np.minimum(F[:, 3], F[:, 4])
            k = max(2, int(round(len(F) * GRIP_SHARE)))
            core = float(F[:, 0].mean() + F[:, 1].mean())
            grip = float(near[:k].mean()) if kind_of[key] == "whip" else float(np.quantile(near, 0.25))
            rows.append([ct.r(x, 3), ct.r(z, 3), ct.r(yaw, 1), round(core, 1), round(grip, 1), round(core / 10 + grip, 2)])
        labels = ["chosen", "x -4 cm", "x +4 cm", "yaw -5", "yaw +5", "d -6 cm", "d +6 cm", "free proxy fit"]
        chosen = rows[0][5]
        out.append({"pair": key, "columns": ["x m", "d m", "yaw deg", "core", "grip cm", "score"],
                    "rows": {labels[i]: r for i, r in enumerate(rows)},
                    "better_than_chosen": [labels[i] for i, r in enumerate(rows) if i and r[5] < chosen - 1e-9]})
    return out


def corner_checks(measure: dict, placed: dict, engine: dict) -> list[dict]:
    """Joint-level ring checks of each turnbuckle counter anchored on each matching VPG perch (corner 0)."""
    out = []
    rows = {(e["actor"], e["receiver"]): e for e in placed["pairs"] if e["kind"] == "turnbuckle"}
    for p in measure["turnbuckle"]:
        e = rows[(p["actor"], p["receiver"])]
        t, yaw = e["chosen"]["translation_m"], e["chosen"]["yaw_degrees"]
        for perch in perches(engine, faces_in=p["slot"] == 141):
            an = anchor(p, t, yaw, perch)
            n = max(ct.samples(p["actor"]), ct.samples(p["receiver"]))
            A = np.array([an["actor_origin"] + ct.rot_y(ct.P(p["actor"], i) * 100, an["actor_yaw"]) for i in range(n)])
            R = np.array([an["receiver_origin"] + ct.rot_y(ct.P(p["receiver"], i) * 100, an["receiver_yaw"]) for i in range(n)])

            def outside(J):
                low = J[..., 1] < ROPE_TOP_CM
                beyond = np.maximum(np.abs(J[..., 0]), np.abs(J[..., 2])) - ct.ROPE * 100
                return {"frames_with_a_joint_beyond_the_rope_planes_below_the_top_rope": int(((beyond > 0) & low).any(1).sum()),
                        "deepest_cm": round(float(np.where(low, beyond, -1e9).max()), 1)}

            post = lambda J: round(float(np.hypot(J[..., 0] - POST_CM, J[..., 2] - POST_CM).min()), 1)
            out.append({"slot": p["slot"], "master": p["master"], "name": p["name"], "perch_clip": perch["start"]["file"],
                        "placement": {"translation_m": t, "yaw_degrees": yaw},
                        "actor_start_pelvis_cm": ct.r(an["actor_pelvis"], 1), "actor_start_from_corner_cm": round(an["actor_from_corner_cm"], 1),
                        "actor_start_inside_ropes_cm": round(an["actor_inside_ropes_cm"], 1),
                        "actor_start_from_perched_pelvis_cm": round(float(np.hypot(*(an["actor_pelvis"][[0, 2]] - np.array(perch["perch"]["pelvis"])[[0, 2]]))), 1),
                        "actor_ring": outside(A), "receiver_ring": outside(R),
                        "nearest_joint_to_post_axis_cm": {"actor": post(A), "receiver": post(R)},
                        "end_pelvis_cm": {"actor": ct.r(A[-1, 0], 1), "receiver": ct.r(R[-1, 0], 1)},
                        "end_inside_ropes_cm": {"actor": round(float(ct.ROPE * 100 - np.abs(A[-1, 0, [0, 2]]).max()), 1),
                                                "receiver": round(float(ct.ROPE * 100 - np.abs(R[-1, 0, [0, 2]]).max()), 1)}})
    return out


def proposed(measure: dict, placed: dict) -> dict:
    rows = []
    by = {(e["actor"], e["receiver"]): e for e in placed["pairs"]}
    for p in measure["whip"] + measure["turnbuckle"]:
        e = by[(p["actor"], p["receiver"])]
        c = e["chosen"]
        entry = ct.catalog_entry(p["receiver"])
        rows.append({"file": p["receiver"], "path": "assets/animations/" + ct.glb_index()[p["receiver"]], "catalog_id": entry["id"],
                     "actor_file": p["actor"], "master": e["master"], "record": p["record"], "name": p["name"],
                     "slots": [s + 1 for s in p["slots"]] if e["kind"] == "whip" else [p["slot"]],
                     "placement": {"translation_m": c["translation_m"], "yaw_degrees": c["yaw_degrees"], "rotation_xyzw": ct.quat(c["yaw_degrees"]),
                                   "status": "hypothesis"},
                     "confidence": c["confidence"],
                     "evidence": f"chained-counters-tb-packet: BVH line score {c['score']} (core {c['core']}, grip {c['grip_cm']} cm)"
                                 + ("; line end" if c["edge"] else "")})
    links = []
    for l in placed["chained"]:
        ov = l["fitted_override"]
        if not ov or l["link"] not in (77, 85):
            continue
        links.append({"record": l["record"], "link": l["link"], "source_files": l["source_files"], "translation_m": ov["translation_m"],
                      "yaw_degrees": ov["yaw_degrees"], "rotation_xyzw": ct.quat(ov["yaw_degrees"]), "status": "hypothesis",
                      "confidence": "medium" if ov["receiver_mean_cm_min_median_max"][2] <= 15 else "low",
                      "receiver_mean_cm_at_head": l["summary_min_median_max"]["receiver_mean_cm"],
                      "receiver_mean_cm_with_override": ov["receiver_mean_cm_min_median_max"]})
    return {
        "data/animations/animations.json": {"set_placement": rows, "note": "receiver files only; no `raw` (no source placement exists); "
                                            "catch-start actor files need no placement"},
        "src link placement overrides (CT-D5, the GP-D7 counterLinkPlacements pattern, keyed by source record)": links,
        "src/game/combat/moveEndings.ts ACTOR_LYING_FILES": {
            "add": sorted(p["actor"] for p in measure["whip"] + measure["turnbuckle"] if 20 <= (p["ends"]["actor"]["end_code"] or 0) <= 47),
            "why": "these attacker clips end lying (end code 20-47) and their records lack no_return_to_stance, so attackEnding "
                   "would return the attacker to 48 from a lying pose (the PK-D7 pattern)"},
    }


def main() -> None:
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    rd = lambda n: ct.read_json(work / n)
    facts, scan, measure, placed, engine, replays = (rd(n) for n in ("facts.json", "scan.json", "measure.json", "placements.json",
                                                                      "engine.json", "replays.json"))
    kind_of = {f"{e['actor']}/{e['receiver']}": e["kind"] for e in placed["pairs"]}
    track = rd("sweep_track_out.json")
    sheets = rd("sheets.json")
    whip_scan = {s: {"filled_64": v["filled_64"], "filled_playable_movesets": v["filled_playable_movesets"],
                     "masters": [{k: m[k] for k in ("master", "record", "name", "link", "flags", "owners_64",
                                                   "reference_wrestler_ids", "owners_playable")}
                                 | {"actor": (m["actor"] or {}).get("file"), "receiver": (m["receiver"] or {}).get("file"),
                                    "embedded_ids_ok": all((x or {"embedded_id_ok": True})["embedded_id_ok"] for x in (m["actor"], m["receiver"]))}
                                 for m in v["masters"]]} for s, v in scan["whip"].items()}
    relevant_records = {
        m["record"]
        for family in (scan["whip"], scan["turnbuckle_counter"], scan["strike_counter"]["slot_108_109"])
        for slot in family.values()
        for m in slot["masters"]
    }
    reversal_variants = [
        row for row in ct.read_csv("nm-reversal-variants.csv") if int(row["record"]) in relevant_records
    ]
    analysis = {
        "packet": "docs/animations/chained-counters-tb-packet.md",
        "spec": "docs/combat/CHAINED-COUNTERS-TB-SPEC.md",
        "base": facts["git"]["base"],
        "blender": track["blender"],
        "tags": {"confirmed": "source tables and HEAD code", "measured": "joints, Blender BVH, engine probe, M10-08 replays",
                 "proposed_data": "VPG design (hypothesis)", "untraced_or_deferred": "not settled by any source here"},
        "confirmed": {
            "states": facts["states"], "slots": facts["slots"], "head_code": facts["head_code"], "doc_refs": facts["docs"],
            "git": facts["git"], "link_records": facts["links"], "link_target_counts": facts["link_target_counts"],
            "glb_census": scan["census"],
            "whip_slots": whip_scan,
            "whip_catch_receiver_fields": scan["whip_catch_receiver_fields"],
            "whip_unused_reversal_masters": [{k: m[k] for k in ("master", "record", "name", "link", "base_master")} for m in scan["whip_unused_reversal_masters"]],
            "reversal_variants": reversal_variants,
            "turnbuckle_counter_slots": scan["turnbuckle_counter"],
            "strike_counter_102_103": scan["strike_counter"],
            "cage_208_209": scan["cage"],
        },
        "measured": {
            "whip": measure["whip"],
            "turnbuckle": measure["turnbuckle"],
            "placements": placed["pairs"],
            "placement_rule": placed["rule"],
            "chained_links": placed["chained"],
            "bvh_track": track_summary(track["jobs"], kind_of),
            "bvh_neighbours": neighbour_summary(track["jobs"], kind_of),
            "turnbuckle_corner_checks": corner_checks(measure, placed, engine),
            "engine": engine,
            "m10_08_replays": replays,
        },
        "proposed_data": proposed(measure, placed),
        "untraced_or_deferred": [
            "91/92 handlers 0x800e93d8/0x800e9480 are tagged Inferred in nm-player-states.csv; their exits, damage timing and "
            "how the catch window ends are not traced (the move-timing clocks and end codes are the stand-in).",
            "No source placement for any whip throw or turnbuckle counter receiver; the proposed rows are fits (hypothesis).",
            "93/94 (giant chained grapple) and 95/96 (chained back grapple) handlers differ from 85/86 in untraced ways; VPG plays "
            "both through 85/86 'chained'.",
            "102/103: slot 107 is never filled (0/64) and slots 108/109 only play as 85/86 moves; no clip names a turnbuckle "
            "strike counter. Closed as unreachable for Production Singles.",
            "208/209: cage association inferred from the receiver sample label and exit to state 190. The join between "
            "0x8011C5AC == 2 and cage option 0x10000 is untraced; no exact take, gameplay clock or placement is known. "
            "Deferred to Item 2 (match types).",
            "The 48 unused whip-reversal masters (base +4/+6) are never derived by the loader (0x8014DD34 derives +2 only).",
            "A defender's L block (107) playing their own slot 90 -> 91/92 needs the running attempt at state 80 "
            "step 8. Its ordinary branches use move slots 104/105 and paired states 85/86.",
            "The source's dive states 121-125 and 149 step 3 need a state-by-state mapping to VPG's dive windows.",
        ],
        "sheets": [f"docs/animations/chained-counters-tb-packet/screenshots/{s}.jpg" for s in sheets],
    }
    rounded = ct.r(analysis, 3)
    rounded["proposed_data"] = analysis["proposed_data"]  # retain the six-decimal quaternions
    ct.write_json(dest, rounded)
    print(f"analysis: {dest.name}, {len(analysis['proposed_data']['data/animations/animations.json']['set_placement'])} placement rows, "
          f"{len(analysis['sheets'])} sheets")


if __name__ == "__main__":
    main()
