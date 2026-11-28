"""Builds `proposed-catalog-manifest.json` for the Package J packet from `analysis.json` (called by survey.py).

Nothing here is applied: the manifest lists exact proposed entries for `data/animations/animation-file-map.json`,
`data/animations/animations.json` (pairs and placements), the schema exception and the timing / end-turn /
location stand-ins for `src/data/combat/animations.ts`, each tied to a numbered decision in
`apron-lockup-m9-packet.md` section 8. No placement carries `raw`. The user approved every recommendation on
2026-11-27; integration (src/, data/, tests/) remains a separate step for the coding owner.
"""
from __future__ import annotations

import pkgj_common as pc


def _placement(p, status):
    x, z, yaw = p
    return {"translation_m": [x, 0, z], "yaw_degrees": yaw, "rotation_xyzw": pc.quat_y(yaw), "status": status}


def _inv(a):
    return {e["file"]: e for e in a["inventory"]}


def _timing(inv, fid):
    e = inv[fid]
    if e["engine_csv"]:
        r = e["engine_csv"]
        return {"source": "nm-engine-animations.csv (verified)", "length_updates": r["length_updates"], "end_code": r["end_code"],
                "engine_end_turn_deg": r["engine_end_turn_deg"], "csv_end_turn_units": r["end_turn_units"]}
    if e["move_timing"]:
        m = e["move_timing"][0]
        return {"source": f"nm-move-timing.csv record {m['record']} ({m['role']}, verified)", "length_half_frames": m["length_half_frames"],
                "end_code": m["end_code"], "location_code": m["location_code"], "engine_end_turn_deg": m["engine_end_turn_deg"],
                "t9_effective": m["t9_effective"]}
    return {"source": "UNVERIFIED: no row in nm-engine-animations.csv or nm-move-timing.csv", "glb_played_half_frames": e["played_half_frames"]}


def build(a):
    inv = _inv(a)
    rec = a["recommended"]
    p8, p4 = tuple(rec["kind8"]), tuple(rec["kind4"])
    moves = {m["move"]: m for m in a["moves"]}
    m = {
        "status": "approved_by_user_2026-11-27_not_applied",
        "package": "J - apron lock-ups 145-152, whip wall crash 21, over the top rope 112, apron corner, handling-state inventory",
        "review_date": "2026-11-27",
        "base_commit": "c4f69366",
        "evidence": "docs/animations/apron-lockup-m9-packet.md; analysis.json (sections noted per entry); screenshots/*.jpg",
        "rule_boundary": ("Nothing here is applied. data/, src/, tests/, dist/ and the catalog are unchanged. Identities, CSV timing and "
                          "GLB measurements are verified facts. Every placement, timing stand-in, end turn, anchor, contact rule and selector "
                          "below is a VPG proposal; the user approved all packet recommendations on 2026-11-27, and each still needs an "
                          "UNVERIFIED marker in code where no CSV row exists. No placement carries `raw`."),
        "conventions": a["conventions"],
    }

    # ------------------------------------------------------------------ file map
    m["animation_file_map_additions"] = [
        {"file": 11921, "clipId": "lock-up-actor-kind-8", "use": "apron lock-up loop, actor in the ring (slots 145-147)", "decision": 1},
        {"file": 11922, "clipId": "lock-up-target-kind-8", "use": "apron lock-up loop, receiver on the apron", "decision": 1},
        {"file": 11923, "clipId": "lock-up-actor-kind-11", "use": "kind-8 release, actor (ends in 12519)", "decision": 1},
        {"file": 11924, "clipId": "lock-up-target-kind-11", "use": "kind-8 release, apron receiver (ends in 11745)", "decision": 1},
        {"file": 11925, "clipId": "lock-up-actor-kind-4", "use": "apron lock-up loop, actor on the apron (slots 149-151)", "decision": 2},
        {"file": 11926, "clipId": "lock-up-target-kind-4", "use": "apron lock-up loop, receiver in the ring", "decision": 2},
        {"file": 11927, "clipId": "lock-up-actor-kind-12", "use": "kind-4 release, apron actor (ends on 12559 frame 0)", "decision": 2},
        {"file": 11928, "clipId": "lock-up-target-kind-12", "use": "kind-4 release, ring receiver (ends in 12519)", "decision": 2},
        {"file": 11902, "clipId": "grapple-attempt-kind-5", "use": "apron grapple attempt, weak (26 played half-frames)", "decision": 4},
        {"file": 11903, "clipId": "grapple-attempt", "use": "apron grapple attempt, strong (34 played half-frames; starts 4.1 cm from 11745)", "decision": 4},
    ]
    m["not_mapped"] = [
        {"files": [16829, 16830], "reason": "record 721, sample-identical (BIN chunk) to Suplex to Inside 16825/16826; not in the four movesets", "decision": 16},
        {"files": [16845, 16846], "reason": "unreferenced Arm Breaker variants (16846 = 16842; 16845 differs from 16841 by up to 11.0 cm); no record, no timing", "decision": 16},
        {"files": [16851, 16852], "reason": "unnamed, unreferenced, no timing", "decision": 16},
        {"files": [12006, 12007], "reason": "sample-identical to 12003/12004 (same CSV rows); never needed", "decision": 9},
        {"files": [12910], "reason": "= 12126 (apron -> ring leap); not a fall despite its CSV used_by '112'", "decision": 11},
    ]

    # ------------------------------------------------------------------ catalog pairs + placements + schema
    def lock_pair(actor_id, target_id, d, place=None):
        base = "shared/grappling/lock-up/"
        out = [{"id": actor_id, "set": {"role": "actor", "pair": {"target_id": target_id, "target_path": base + target_id + ".glb"}}, "decision": d},
               {"id": target_id, "set": {"role": "target", "pair": {"actor_id": actor_id, "actor_path": base + actor_id + ".glb"}}, "decision": d}]
        if place:
            out[1]["set"]["placement"] = _placement(place, "likely")
        return out
    m["catalog_shared_pairs"] = (lock_pair("lock-up-actor-kind-8", "lock-up-target-kind-8", 1, p8)
                                 + lock_pair("lock-up-actor-kind-11", "lock-up-target-kind-11", 1, p8)
                                 + lock_pair("lock-up-actor-kind-4", "lock-up-target-kind-4", 2, p4)
                                 + lock_pair("lock-up-actor-kind-12", "lock-up-target-kind-12", 2, p4))
    m["schema_exception"] = {
        "decision": 1,
        "proposed_def": "shared_package_j_pair",
        "ids": ["lock-up-actor-kind-8", "lock-up-target-kind-8", "lock-up-actor-kind-11", "lock-up-target-kind-11",
                "lock-up-actor-kind-4", "lock-up-target-kind-4", "lock-up-actor-kind-12", "lock-up-target-kind-12"],
        "rule": "as shared_package_i_pair: pair required; targets require placement without `raw`; actors carry none",
    }
    pm = []
    for label, a_, t_, slots, kind, role in pc.APRON_MOVES:
        r = moves[label]
        e = inv[t_]
        pm.append({"move": label, "target_file": t_, "target_clip": e["catalog_id"], "actor_file": a_, "slots": slots, "role": role,
                   "continues": "kind-8 lock-up [0, 0, %.2f] / 180" % p8[1] if kind == "kind8" else "kind-4 lock-up [0, 0, %.2f] / 180" % p4[1],
                   "placement": _placement(tuple(r["placement"]), "hypothesis"),
                   "apply": ("not applied: sample-identical copy of Suplex to Inside (decision 16)" if "record 721" in label
                             else "now (sandbox movesets)" if r["sandbox"] else "with the first roster that uses it"),
                   "decision": 6 if role == "counter" else 5})
    m["move_placements"] = pm

    # ------------------------------------------------------------------ timing / end turns / location stand-ins
    m["timing_stand_ins"] = [
        {"file": 11921, "length_updates": 30, "end_code": 0, "loop": True, "rootMotion": False, "decision": 1},
        {"file": 11922, "length_updates": 30, "end_code": 0, "loop": True, "rootMotion": False, "decision": 1},
        {"file": 11923, "length_updates": 16, "end_code": 1, "endTurn": 0, "rootMotion": True, "decision": 1},
        {"file": 11924, "length_updates": 33, "end_code": 1, "endTurn": 0, "rootMotion": True, "next_idle": 11745, "decision": 1},
        {"file": 11925, "length_updates": 30, "end_code": 0, "loop": True, "rootMotion": False, "decision": 2},
        {"file": 11926, "length_updates": 30, "end_code": 0, "loop": True, "rootMotion": False, "decision": 2},
        {"file": 11927, "length_updates": 40, "end_code": 1, "endTurn": 0, "rootMotion": True,
         "continuation": "12559 (CSV: 13 updates, end 1 -> 48), re-based, then 11745", "decision": 2},
        {"file": 11928, "length_updates": 34, "end_code": 1, "endTurn": 0, "rootMotion": True, "decision": 2},
        {"file": 11902, "length_updates": 26, "grab_window": [8, 10], "end_code": 1, "rootMotion": True, "decision": 4},
        {"file": 11903, "length_updates": 34, "grab_window": [17, 19], "end_code": 1, "rootMotion": True, "decision": 4},
    ]
    for e in m["timing_stand_ins"]:
        e["source"] = "UNVERIFIED: no CSV row; GLB played half-frames (" + str(inv[e["file"]]["played_half_frames"]) + ")"
    m["engine_location_codes"] = [
        {"file": 12143, "code": 2, "why": "falls 1.70 m to the floor beyond the apron (pelvis ends z 4.06 at a 2.00 start)", "decision": 10},
        {"file": 12144, "code": 2, "why": "falls 1.66 m to the floor (pelvis ends z 4.01)", "decision": 10},
        {"file": 12145, "code": 3, "why": "lands standing on the apron level (no drop)", "decision": 11, "selected": False},
        {"file": 12146, "code": 3, "why": "lands standing on the apron level (no drop)", "decision": 11, "selected": False},
        {"file": 12152, "code": 3, "why": "lies across the apron (pelvis z 2.74), legs under the bottom rope", "decision": 11, "selected": False},
    ]
    m["verified_timing_in_scope"] = {str(f): _timing(inv, f) for f in (12003, 12004, 12005, 12143, 12144, 12145, 12146, 12151, 12152,
                                                                         12908, 12909, 12911, 12162, 12163, 13054, 13055, 13058, 13059, 12559)}
    m["rules"] = {
        "apron_lockup_contact": {"decision": 4, "ring_grabber": "11892/11893 may target a wrestler on the apron (LOCATION.APRON) -> hold.defenderOnApron",
                                 "apron_grabber": "11902 weak / 11903 strong from the apron against a ring target -> hold.attackerOnApron",
                                 "pelvis_cap_units": 96, "positioning": "apron member keeps its 1D-track anchor (z 2.65, facing the ring); the ring member is moved to anchor - rotate(P) (ring member root 1.92 kind 8 / 1.80 kind 4, inside the 2.00 wall-sphere limit)"},
        "release_handoff": {"decision": 3, "mode": "re-based (continueWith)", "stances": {"ring": 12519, "apron": 11745}},
        "move_surfaces": {"decision": 7, "rule": "placement x/z/yaw only; base y from each member's location; CSV location codes and engine end turns (cc155344) at the clip end"},
        "empty_slots": {"decision": 8, "rule": "147 (all four) and 151 (Rock, Austin, Kane) have no move: the special pick falls back to nothing (explicit no-op)"},
        "state_21": {"decision": 9, "trigger": "whipped runner's pelvis within 1.00 m of a solid outside wall plane (UNVERIFIED stand-in; authored clearance 0.98 m)",
                     "chain": "11839 -> 12005 (11) -> 12004 (25, code 1 -> 48) or 12003 (49, code 4 -> 50, stun type 4), re-based"},
        "state_112": {"decision": 10, "clips": {"forward (facing the ropes)": 12143, "backward (facing the ring)": 12144},
                      "location_code": 2, "end_turns": "CSV (verified)", "start": "ring member at the wall-sphere limit"},
        "apron_corner": {"decision": 12, "path": "L path along both 1D tracks through (2.65, 2.65) at 3.0 u/update, yaw 180 -> 90 interpolated over the corner leg, side-step walk clips, no post collision for the apron member",
                         "run_at_limit": "existing apron climb (12093/12094) -> perch 12092 -> outside climb-down 12097/12098"},
    }
    m["deferred"] = [
        {"item": "states 58/59, 60/61", "decision": 13, "candidates": [12061, 12062, 12063, 12064, 12065, 12066, 12067, 12068, 12069, 12070, 12071, 12072, 12073],
         "why": "uncatalogued, no timing rows, pairing not unique, no selector"},
        {"item": "states 89/90 (carries)", "decision": 14, "evidence": "main record lifts from the front lock-up; continuation (master + 1, repeat) loops at zero travel",
         "why": "arrival / finish and travel speed untraced"},
        {"item": "112 kinds 5, 7, 8, 9 and 13054-13061", "decision": 11, "why": "need starts beyond the rope plane (2.50-2.94 m) or have no 0.90 m drop"},
        {"item": "corner climbs 12099/12100, 12101/12102 and corner whips 11991-11994", "decision": 15, "why": "out of Package J scope; carried forward"},
    ]
    return m
