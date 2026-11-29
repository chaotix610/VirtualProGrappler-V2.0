"""Builds `proposed-catalog-manifest.json` for the Package I packet from `analysis.json` (called by survey.py).

Nothing here is applied: the manifest lists exact proposed entries for `data/animations/animation-file-map.json`,
`data/animations/animations.json` placements and timing stand-ins, each tied to a numbered decision in
`back-corner-counter-packet.md`. No placement carries `raw`.
"""
from __future__ import annotations

import pkgi_common as pc


def _placement(p, status, note):
    x, z, yaw = p
    return {"translation_m": [x, 0, z], "yaw_degrees": yaw, "rotation_xyzw": pc.quat_y(yaw), "status": status, "note": note}


def _inv(a):
    return {e["file"]: e for e in a["inventory"]}


def _timing(inv, fid, use_csv=True):
    e = inv[fid]
    if e["engine_csv"] and use_csv:
        r = e["engine_csv"]
        return {"source": "nm-engine-animations.csv (verified)", "length_updates": r["length_updates"], "end_code": r["end_code"],
                "end_code_next_state": r["end_code_next_state"], "end_turn_deg_engine": r["engine_end_turn_deg"],
                "csv_end_turn_units": r["end_turn_units"]}
    if e["move_timing"]:
        m = [x for x in e["move_timing"] if x["role"] == "attacker"] or e["move_timing"]
        m = m[0]
        return {"source": f"nm-move-timing.csv record {m['record']} ({m['role']}, verified)", "length_half_frames": m["length_half_frames"],
                "end_code": m["end_code"], "t9_effective": m["t9_effective"]}
    return {"source": "UNVERIFIED: no row in nm-engine-animations.csv or nm-move-timing.csv",
            "stand_in_length_updates": e["played_half_frames"], "stand_in_rule": "GLB played half-frames (UNVERIFIED)"}


def _clip(inv, fid, use, extra=None):
    e = inv[fid]
    d = {"file": fid, "clipId": e["catalog_id"], "path": e["path"], "use": use, "in_animation_file_map": e["in_animation_file_map"],
         "played_half_frames": e["played_half_frames"], "timing": _timing(inv, fid)}
    if extra:
        d.update(extra)
    return d


def build(a):
    inv = _inv(a)
    rec = a["recommended"]
    bl = a["back_lockup"]
    m = {
        "status": "proposed_pending_approval",
        "package": "I - back and corner lock-ups, turnbuckle move placements, 107 block and 108/109 grab counters",
        "review_date": "2026-11-27",
        "base_commit": "0804eb00",
        "evidence": "docs/animations/back-corner-counter-packet.md; analysis.json (sections noted per entry); screenshots/*.jpg",
        "rule_boundary": ("Nothing here is applied. data/, src/, tests/, dist/ and the catalog are unchanged. Identities, CSV timing "
                          "and GLB measurements are verified facts. Every placement, timing stand-in, end turn, anchor and selector "
                          "below is a proposal that needs user approval (packet decisions) and an UNVERIFIED marker in code. No "
                          "placement carries `raw`: none is a recovered source value."),
        "conventions": a["conventions"],
    }

    # ------------------------------------------------------------------ file map additions
    m["animation_file_map_additions"] = [
        {"file": 11909, "clipId": "lock-up-actor-kind-3", "use": "back lock-up loop, actor (behind)", "decision": 1},
        {"file": 11910, "clipId": "lock-up-target-kind-3", "use": "back lock-up loop, target (in front)", "decision": 1},
        {"file": 11911, "clipId": "lock-up-actor-kind-9", "use": "back lock-up release, actor", "decision": 1},
        {"file": 11912, "clipId": "lock-up-target-kind-9", "use": "back lock-up release, target (turns 180 to face the actor)", "decision": 1},
        {"file": 11913, "clipId": "PROPOSED: front-turnbuckle-lock-up-actor-11913",
         "use": "corner (turnbuckle) front lock-up loop, actor", "decision": 7,
         "note": "no catalog entry today (unidentified/named-by-similarity/front-special-grapple-11913.glb); needs a catalog entry first"},
        {"file": 11914, "clipId": "stuck-in-the-corner-11914", "use": "corner front lock-up loop, target (code-7 slumped pose)", "decision": 7},
        {"file": 11917, "clipId": "lock-up-actor-kind-7", "use": "corner (turnbuckle) back lock-up loop, actor", "decision": 8},
        {"file": 11918, "clipId": "lock-up-target-kind-7", "use": "corner back lock-up loop, target (code-8, bent over the turnbuckle)", "decision": 8},
        {"file": 11919, "clipId": "lock-up-actor-kind-10", "use": "corner back lock-up release, actor (backs off 1.49 m)", "decision": 8},
        {"file": 11920, "clipId": "lock-up-target-kind-10", "use": "corner back lock-up release, target (stays in the corner)", "decision": 8},
    ]
    m["catalog_entries_needed"] = [{
        "file": 11913, "path": "unidentified/named-by-similarity/front-special-grapple-11913.glb",
        "proposed_id": "front-turnbuckle-lock-up-actor-11913", "role": "actor",
        "pair": {"target_id": "stuck-in-the-corner-11914", "target_path": "shared/turnbuckle/corner/stuck-in-the-corner-11914.glb"},
        "evidence": "embedded id 11913; every front-turnbuckle move actor frame 0 is 1-8 cm from its frame 0 (analysis.json pose_identity)",
        "decision": 7}]

    # ------------------------------------------------------------------ shared lock-up placements (narrow schema exception)
    lock = []
    lock.append({"id": "lock-up-target-kind-3", "file": 11910, "pair_actor": "lock-up-actor-kind-3",
                 "placement": _placement(rec["back_lockup"], "likely",
                                         f"Blender BVH core-free 0/31 with waist-wrap contact 31/31; target pelvis {bl['target_pelvis_ahead_of_actor_pelvis_m']} m ahead"),
                 "decision": 1})
    lock.append({"id": "lock-up-target-kind-9", "file": 11912, "pair_actor": "lock-up-actor-kind-9",
                 "placement": _placement(rec["back_lockup"], "likely", "shares the back lock-up origin; core-free 0/39"),
                 "end_turn_deg_engine": 180.0, "end_turn_status": "UNVERIFIED (no CSV row); GLB end facing measured", "decision": 2})
    lock.append({"id": "stuck-in-the-corner-11914", "file": 11914, "pair_actor": "front-turnbuckle-lock-up-actor-11913",
                 "placement": _placement(rec["corner_front_lockup"], "likely",
                                         "smallest core-free separation on x=0/180, grip 31/31; every front flurry move aligns here (1.1-1.7 cm)"),
                 "decision": 7})
    lock.append({"id": "lock-up-target-kind-7", "file": 11918, "pair_actor": "lock-up-actor-kind-7",
                 "placement": _placement(rec["corner_back_lockup"], "likely",
                                         "core-free 0/25, grip 25/25; turnbuckle-back Forearm Smash frame 0 is identical (0.0 cm)"),
                 "decision": 8})
    lock.append({"id": "lock-up-target-kind-10", "file": 11920, "pair_actor": "lock-up-actor-kind-10",
                 "placement": _placement(rec["corner_back_lockup"], "likely", "shares the corner back lock-up origin; core-free 0/43"),
                 "end_turn_deg_engine": 180.0, "end_turn_status": "UNVERIFIED (no CSV row); target ends standing, facing the actor",
                 "decision": 9})
    lock.append({"id": "grapple-attempt-countered-11859", "file": 11859, "pair_actor": "countering-a-grapple-attempt-11858",
                 "placement": _placement(rec["counter_108_109"], "hypothesis",
                                         "smallest core-free separation on x=0/180 (contact on frames 0-4 and 15-16); see decision 13 for the snap"),
                 "decision": 13})
    lock.append({"id": "grapple-attempt-countered-11882", "file": 11882, "pair_actor": "countering-a-grapple-attempt-11881",
                 "placement": _placement(rec["counter_108_109"], "hypothesis", "byte-identical animation data to 11858/11859"),
                 "decision": 13})
    m["shared_pair_placements"] = {"schema_note": "needs a narrow schema exception like shared_front_lockup (pair + placement, raw forbidden)",
                                   "entries": lock}

    # ------------------------------------------------------------------ timing stand-ins
    t = []
    for fid, use, extra in ((11909, "back lock-up loop", {"loop": True, "rootMotion": False, "endCode": 0}),
                            (11910, "back lock-up loop", {"loop": True, "rootMotion": False, "endCode": 0}),
                            (11911, "back release", {"loop": False, "rootMotion": True, "endCode": "1 -> 48", "endTurnDeg": 0.0}),
                            (11912, "back release", {"loop": False, "rootMotion": True, "endCode": "1 -> 48", "endTurnDeg": 180.0}),
                            (11913, "corner front lock-up loop", {"loop": True, "rootMotion": False, "endCode": 0}),
                            (11914, "corner front lock-up loop", {"loop": True, "rootMotion": False, "endCode": 0}),
                            (11917, "corner back lock-up loop", {"loop": True, "rootMotion": False, "endCode": 0}),
                            (11918, "corner back lock-up loop", {"loop": True, "rootMotion": False, "endCode": 0}),
                            (11919, "corner back release", {"loop": False, "rootMotion": True, "endCode": "1 -> 48", "endTurnDeg": 0.0}),
                            (11920, "corner back release", {"loop": False, "rootMotion": True, "endCode": "1 -> 48", "endTurnDeg": 180.0})):
        t.append(_clip(inv, fid, use, {"proposed_playback": extra}))
    for fid, use in ((11858, "108 grab counter, blocker"), (11859, "109 countered grabber"), (11881, "108 copy"), (11882, "109 copy"),
                     (11877, "107 block kind 2"), (11878, "107 block kind 1 (provisional in strikePreview.ts)"),
                     (11879, "block #1"), (11880, "block #2")):
        t.append(_clip(inv, fid, use))
    m["timing"] = {"note": "UNVERIFIED stand-ins use GLB played half-frames, never presented as CSV timing", "clips": t}

    # ------------------------------------------------------------------ move placements
    bm = []
    for row in a["back_move_handoffs"]:
        e = inv[row["target"]]
        cur = e["catalog_placement"] or {}
        bm.append({"id": e["catalog_id"], "file": row["target"], "move": row["move"],
                   "current_catalog": {"translation_m": cur.get("translation_m"), "yaw_degrees": cur.get("yaw_degrees"),
                                       "status": cur.get("status"), "source_bytes": cur.get("raw")},
                   "proposed": _placement(rec["back_move_category"], "hypothesis",
                                          "frame-0 alignment to the back lock-up receiver (category); see decision 4"),
                   "per_move_alignment": row.get("per_move_alignment", {}).get("placement"),
                   "proposal_note": ("the inferred translation must not carry the source bytes; move "
                                     "{turn_units: 0, distance_units: 16} out of `placement` into a note (decision 4)")})
    m["back_grapple_move_placements"] = {
        "scope": "the 14 verified back moves of The Rock, Steve Austin, Undertaker and Kane (slots 73-81) and fixed slot 161",
        "category_proposal": _placement(rec["back_move_category"], "hypothesis",
                                        "replace [0, 0, 0.16] (inferred/hypothesis) on verified entries only; the other back-grapple targets stay unreviewed"),
        "entries": bm, "decision": 4}
    m["back_reversal_placements"] = {
        "entries": [{"id": inv[r["target"]]["catalog_id"], "file": r["target"], "move": r["move"],
                     "proposed": _placement(tuple(r["placement"]), "hypothesis", "attacker behind the defender; frame-0 alignment"),
                     "handoff_cm": {"defender": r["defender_cm"], "attacker": r["attacker_cm"]}} for r in a["back_counter_handoffs"]],
        "decision": 5}
    cf = []
    for side in ("front", "back"):
        for row in a["corner_move_handoffs"][side]:
            e = inv[row["target"]]
            p = rec["corner_move_placements"].get(row["move"])
            if p is None:
                continue
            elevated = row["move"] in ("Superplex", "Super RB", "Super DDT", "Super Back Drop")
            cf.append({"id": e["catalog_id"], "file": row["target"], "move": row["move"], "side": side,
                       "proposed": _placement(p, "hypothesis", "elevated start: corner anchor and snap need decision 11" if elevated
                                              else ("corner front category (lock-up alignment)" if side == "front" else "corner back lock-up alignment")),
                       "status_note": "defer unless decision 11 accepts the snap" if elevated else "verified at this placement",
                       "decision": 11 if elevated else 10})
    for r in a["t9_swaps"]:
        e = inv[pc_target(r["reversal"])]
        cf.append({"id": e["catalog_id"], "file": e["file"], "move": r["reversal"], "side": "reversal",
                   "proposed": _placement(tuple(r["reversal_placement"]), "hypothesis", f"continues the attacker at the t9 swap from {r['base_move']}"),
                   "swap_cm": {"defender": r["defender_cm"], "attacker": r["attacker_cm"]}, "decision": 12})
    m["turnbuckle_move_placements"] = {"scope": "Rock/Austin/Undertaker/Kane slots 108-139 and their derived reversals", "entries": cf}

    # ------------------------------------------------------------------ explicit gaps / not proposed
    m["explicit_gaps"] = {
        "front_corner_release": "no shared release clip for a front corner lock-up; 11915/11916 are byte copies of flurry reversal 4/4 (15465/15464)",
        "spins_11929_11930_11937_11938_11933_11934": "identities and end arrangements measured; no selector traced (decision 6)",
        "kind_8_11921_11924_and_kind_4_11925_11928": "pose-match the apron lock-ups (ringside-to-apron 145-147 and from-apron 149-151), not the corner (decision 7)",
        "12438": "no pose match (>= 36 cm) to any corner, apron, double-team or test-of-strength frame 0; identity unresolved",
        "slot_124_rock_kane": "filled with chop 13090/13091 (unidentified identical-to-known + strike); unreachable for reversal style 0 (n = 1 -> 125)",
        "corner_entry_rule": "hold.turnbuckle currently keys off LOCATION.TURNBUCKLE (perched); the corner grab needs target state 23/24 (decision 7)",
    }
    return m


_REV_TARGET = {"Flurry reversal 1/4 HH": 15469, "Flurry reversal 2/4": 15461, "Flurry reversal 3/4": 15463, "Flurry reversal 4/4": 15465,
               "Superplex reversal 1/3": 15603, "Superplex reversal 2/3": 15605, "Superplex reversal 3/3": 15607,
               "Turnbuckle back reversal 1/1 (131/133)": 15701, "Turnbuckle back reversal 1/1 (135/137)": 15705}


def pc_target(label):
    return _REV_TARGET[label]
