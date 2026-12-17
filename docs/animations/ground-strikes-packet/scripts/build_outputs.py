"""Assembles docs/animations/ground-strikes-packet/analysis.json from the work directory and checks the packet's
headline claims. Exits non-zero if a check fails.

    python3 -I -B docs/animations/ground-strikes-packet/scripts/build_outputs.py <work_dir> <analysis.json>

Inputs: facts.json (facts.py), scan.json (scan.py), measure.json (measure.py), overlap.json (blender_tool.py overlap),
probe.json (engine_probe.test.ts), replays.json (replay_scan.py), sheets.json (tiles.py) and the render manifests.
The 3,456 overlap rows and the per-update replay hashes are summarised, not copied.
"""
from __future__ import annotations

import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gs_common as gs  # noqa: E402

LYING_KIND = {"face up": (12901, 12902, 12903), "face down": (12904, 12905, 12906)}
SITTING = {  # GS-D6 (VPG design): (front, behind) per posture and outcome
    "sitting, face up": {"flat": (12204, 12205), "flinch": (12218, 12219)},
    "sitting, face down": {"flat": (12229, 12230), "flinch": (12243, 12244)},
}
UNNAMED = (12205, 12219, 12230, 12244)
END_KIND = {20: "lying face up", 21: "lying face down", 44: "sitting", 45: "on all fours"}   # HFSM end codes


def r(x, n=1):
    return None if x is None else round(float(x), n)


def stats(values) -> dict:
    v = sorted(values)
    return {"n": len(v), "min": r(v[0]), "p50": r(statistics.median(v)), "p90": r(v[int(0.9 * (len(v) - 1))]), "max": r(v[-1])}


def direction(info: dict) -> str:
    """Direction the target is pushed in its first four updates (clips face +Z): head z -10 cm or more back -> a hit
    from the front; +10 cm or more forward -> a hit from behind; otherwise not directional."""
    z = info["first_4_updates_head_move_xyz"][2]
    return "pushed back (front hit)" if z <= -10 else "pushed forward (hit from behind)" if z >= 10 else "not directional"


def summary(facts, scan, meas, overlap, probe, replays) -> dict:
    recs = facts["records"]
    used = {k: v for k, v in recs.items() if v["reference_uses"]}
    # ---- contact over legal placements (measure.py grid), used records
    contact = {}
    for cat in ("65", "66", "67", "68"):
        rows = [(rid, label, c) for rid, x in meas["contact"].items() if rid in used and str(used[rid]["category"]) == cat
                for label, c in x.items()]
        contact[cat] = {
            "records": len({rid for rid, _, _ in rows}),
            "joint_test_share_mean": r(statistics.mean(c["joint_test_share"] for *_, c in rows), 3),
            "joint_test_share_min": [r(min(c["joint_test_share"] for *_, c in rows), 3),
                                     min(rows, key=lambda t: t[2]["joint_test_share"])[0]],
            "within_25cm_no_steer_share_mean": r(statistics.mean(c["within_25cm_no_steer_share"] for *_, c in rows), 3),
            "steer_shift_to_torso_p50_cm": stats([c["steer_shift_to_torso_cm"]["p50"] for *_, c in rows]),
            "steer_shift_to_torso_max_cm": [r(max(c["steer_shift_to_torso_cm"]["max"] for *_, c in rows)),
                                            max(rows, key=lambda t: t[2]["steer_shift_to_torso_cm"]["max"])[0]],
            "left_over_after_6cm_cap_max_cm": [r(max(c["left_over_after_cap_cm_max"] for *_, c in rows)),
                                               max(rows, key=lambda t: t[2]["left_over_after_cap_cm_max"])[0]]}
    above = sorted(([rid, label, c["strike_skin_above_torso_top_cm"], bool(recs[rid]["reference_uses"])]
                    for rid, x in meas["contact"].items() for label, c in x.items() if c["strike_skin_above_torso_top_cm"] > 0),
                   key=lambda t: -t[2])
    # ---- engine probe
    S = probe["strikes"]
    ends = {}
    for state in (97, 98):
        for nxt in (48, 79):
            v = [x for x in S if x["state"] == state and x["next"] == nxt]
            if v:
                ends[f"{state}->{nxt}"] = {
                    "rows": len(v), "joint_jump_proposal_cm": stats([x["handoff_joint_jump_cm"] for x in v]),
                    "joint_jump_through_48_cm": stats([x["ending_through_48"]["handoff_joint_jump_cm"] for x in v]),
                    "target_slide_during_strike_cm": stats([x["target_moved_cm"] for x in v]),
                    "target_slide_next_30_updates_cm": stats([x["next_30_updates"]["target_moved_cm"] for x in v]),
                    "attacker_slide_next_30_updates_cm": stats([x["next_30_updates"]["attacker_moved_cm"] for x in v])}
    reactions_seen = defaultdict(int)
    for x in S:
        reactions_seen[str(x["reaction"])] += 1
    engine = {
        "rows": len(S), "records": len({x["record"] for x in S}),
        "all_hit": all(x["hit"] for x in S), "all_damage": all(x["damage"] > 0 for x in S),
        "never_halted": all(x["halted"] is None for x in S),
        "strike_from_torso_at_hit_cm": {s: stats([x["hit"]["strike_from_torso_cm"] for x in S if x["state"] == s]) for s in (97, 98)},
        "strike_from_torso_without_steering_cm": {s: stats([x["without_steer"]["strike_from_torso_cm"] for x in S if x["state"] == s])
                                                  for s in (97, 98)},
        "steer_shift_cm": {s: stats([x["shift_cm"] for x in S if x["state"] == s]) for s in (97, 98)},
        "reactions_played": dict(sorted(reactions_seen.items())),
        "endings": ends,
        "push_left_on": {"target_slide_cm": stats([x["target_moved_cm"] for x in probe["push"]]),
                         "strike_from_torso_cm": stats([x["strike_from_torso_cm"] for x in probe["push"] if x["strike_from_torso_cm"] is not None])},
        "today": probe["today"], "timers": probe["timers"], "miss": probe["miss"], "joint_byte_20": probe["joint_byte_20"],
        "preload": probe["preload"]}
    # ---- Blender overlap: deepest attacker vertex inside the target, worst over the six sampled updates
    worst = defaultdict(float)
    for t in overlap["tiles"]:
        rid, pose, reaction, _ = t["tile"].split("|")
        worst[(rid, pose, reaction)] = max(worst[(rid, pose, reaction)], t["deepest_cm"])
    groups = defaultdict(list)
    for (rid, pose, reaction), d in worst.items():
        kind = "drop (attacker ends down)" if recs[rid]["timing"]["end_code"] in (2, 20, 46) else "stays on feet (1 / 13)"
        groups[(pose, kind, reaction)].append(d)
    deep = [{"target_pose": int(p), "attacker": k, "target": "no reaction (control)" if rx == "pose" else int(rx),
             "records": len(v), "deepest_cm_mean": r(statistics.mean(v)), "deepest_cm_max": r(max(v))}
            for (p, k, rx), v in sorted(groups.items(), key=lambda kv: (kv[0][0], kv[0][1], kv[0][2] != "pose", kv[0][2]))]
    # ---- reactions
    react = {f: meas["reactions"][str(f)] for f in (*gs.REACTIONS, *gs.DIVE_LYING)}
    sitting = {}
    for label, outcomes in SITTING.items():
        for outcome, pair in outcomes.items():
            for side, f in zip(("front", "behind"), pair):
                m = meas["reactions"][str(f)]
                sitting[str(f)] = {"target": label, "outcome": outcome, "gs_d6_side": side, "length": m["length"],
                                   "end_code": m["end_code"], "end_code_inferred_from_pose": m["end_code_inferred_from_pose"],
                                   "start_seam_canonical_cm": m["start_seam_canonical_cm"], "end_loop": m["end_loop"],
                                   "end_seam_cm": m["end_seam_cm"], "root_travel_cm": m["root_travel_cm"],
                                   "head_move_first_4_updates_cm": m["first_4_updates_head_move_xyz"],
                                   "pelvis_dy_first_4_updates_cm": m["first_4_updates_pelvis_dy"],
                                   "measured_direction": direction(m),
                                   "supports_gs_d6_side": None if direction(m) == "not directional"
                                   else (side == "front") == direction(m).startswith("pushed back"),
                                   "engine_row": str(f) in facts["sitting_reactions_named"]}
    return {
        "inventory": {**facts["counts"], "miss_spirit_by_category": facts["miss_spirit"]["ground_by_category"],
                      "slot_conditions": {s: facts["slots"][s]["conditions"] for s in sorted(facts["slots"])}},
        "states_that_set_99": scan["states_that_set_99"],
        "glb_census": {k: scan[k] for k in ("glb_count", "distinct_embedded_ids", "directories", "low_pelvis_clips")},
        "lying_reactions": react, "sitting_reactions": sitting,
        "contact_by_category": contact, "strike_skin_above_torso_top": above,
        "engine_probe": engine,
        "overlap_deepest_attacker_vertex": deep,
        "m10_08_replays": {k: v for k, v in replays.items() if k not in ("matchup_rows", "ground_script")},
        "ground_script_replays": replays["ground_script"],
        "m10_08_matchups": replays["matchup_rows"],
    }


def proposed(facts, meas) -> dict:
    """Exact data rows for GROUND-STRIKES-SPEC GS-D5/D6/D11, read from the GLBs, facts.json and measure.json."""
    mapped = gs.file_map()
    catalog_rows, file_rows, fallbacks = [], [], []
    for f in UNNAMED:
        u, m = facts["unnamed_sitting_reactions"][str(f)], meas["reactions"][str(f)]
        cid = u["catalog_id"] or f"unnamed-{f}"
        if not u["catalog_id"]:
            path = u["path"]
            catalog_rows.append({
                "id": cid, "path": path, "filename": path.rsplit("/", 1)[1],
                "name": f"Hit while {'sitting' if f < 12225 else 'on all fours'}, ends {END_KIND[m['end_code']]} (unnamed {f})",
                "group": "shared",
                "directory": path.rsplit("/", 1)[0], "role": None, "keyframes": u["keyframes"],
                "played_half_frames": u["played_half_frames"], "samples": u["played_half_frames"] + 1,
                "duration_seconds": round(u["played_half_frames"] / 30, 4), "shared_by_all_wrestlers": True,
                "notes": [f"UNVERIFIED: GROUND-STRIKES-SPEC GS-D6. Candidate state-99 reaction for a sitting / all-fours "
                          f"target (no engine or move timing row); end code {m['end_code']} from the end pose."]})
        if f not in mapped:
            file_rows.append({"file": f, "clipId": cid})
        fallbacks.append({"file": f, "length": u["played_half_frames"], "endCode": m["end_code"], "endTurn": 0,
                          "ends": END_KIND[m["end_code"]]})
    recs = facts["records"]
    lists = {rid: {"strike_points": x["strike_points"], "joints": gs.strike_joints(x)} for rid, x in recs.items()
             if any(p > 19 for p in x["strike_points"])}
    playable_files = sorted({x["actor_file"] for x in recs.values() if x["playable_uses"]})
    return {
        "note": "Rows for the recommended GS choices; GROUND-STRIKES-SPEC's integration contract cites these keys.",
        "slots": {str(s): {"state": 97 if s in gs.STANDING_SLOTS else 98, "target": gs.SLOT_TARGET[s],
                           "range_cm": gs.RANGE_CM[97 if s in gs.STANDING_SLOTS else 98],
                           "facing_units_below": 341 if s in gs.STANDING_SLOTS else 512} for s in gs.SLOTS},
        "lying_reactions": {"face up": list(LYING_KIND["face up"]), "face down": list(LYING_KIND["face down"]),
                            "kind_rule": "kind 1 unless the attacker's clip ends on its feet (end code 1 / 13); then "
                                         "kind 2 below 64 health and kind 3 below 32 (health when the hit lands)"},
        "sitting_reactions": {label: {k: {"front": a, "behind": b} for k, (a, b) in v.items()} for label, v in SITTING.items()},
        "sitting_flat_base_damage": 4,
        "catalog_additions": catalog_rows,
        "file_map_additions": file_rows,
        "already_mapped": [f for f in (*gs.REACTIONS, 12204, 12218, 12229, 12243) if f in mapped],
        "fallback_timings": fallbacks,
        "strike_point_lists": lists,
        "attacker_next_state": {"1": 48, "13": 48, "2": "79 (12157 only)", "20": "79 (lying get-up)", "46": "79 (lying get-up)"},
        "preload": {"attack_files_all_playable": playable_files, "attack_kib_all_playable": facts["preload"]["all_playable"]["kib"],
                    "reaction_files": [*gs.REACTIONS, 12205, 12218, 12219, 12230, 12243, 12244],
                    "already_preloaded": [12204, 12229]},
    }


def checks(facts, scan, meas, overlap, probe, replays, summ, prop) -> list[dict]:
    out = []

    def check(name, ok, detail):
        out.append({"check": name, "ok": bool(ok), "detail": detail})

    c, recs = facts["counts"], facts["records"]
    check("glb census", scan["glb_count"] == 5789 == scan["distinct_embedded_ids"], scan["glb_count"])
    check("64 reference + 23 playable movesets", c["reference_wrestlers"] == 64 and c["playable"] == 23,
          [c["reference_wrestlers"], c["playable"]])
    check("costume movesets agree with base movesets", not c["costume_mismatches"], len(c["costume_mismatches"]))
    check("138 family records 1118-1255", sorted(map(int, recs)) == list(range(1118, 1256)), c["family_records"])
    check("every reference moveset fills slots 209-216", set(c["slots_filled_reference"].values()) == {64},
          c["slots_filled_reference"])
    check("no actor / receiver identity gaps, no opponent rows",
          not c["actor_gaps"] and not c["receiver_identity_gaps"] and not c["receiver_rows_marked_opponent"],
          [len(c["actor_gaps"]), len(c["receiver_identity_gaps"]), len(c["receiver_rows_marked_opponent"])])
    check("every receiver file is actor + 1 (the next record's actor, not a reaction)", c["receiver_is_actor_plus_one"], True)
    check("all 138 records: flags 0x2000 only, link 0, reaction 0/0, location code 0",
          c["flags"] == {"0x00002000": 138} and c["link_slots"] == {"0": 138} and c["reaction_fields"] == {"0/0": 138}
          and c["location_codes"] == {"0": 138}, [c["flags"], c["link_slots"], c["reaction_fields"], c["location_codes"]])
    check("no ground-strike record ends face down", not [k for k in c["end_codes"] if int(k) >= 20 and int(k) % 2],
          c["end_codes"])
    check("12901-12906: file map, engine row, zero root travel, <= 3 cm start and <= 1 cm end seams",
          all(facts["reactions"][str(f)]["gap"] is None and meas["reactions"][str(f)]["root_travel_cm"] == 0
              and meas["reactions"][str(f)]["start_seam_canonical_cm"] <= 3.0 and meas["reactions"][str(f)]["end_seam_cm"] <= 1.0
              for f in gs.REACTIONS),
          {f: [meas["reactions"][str(f)]["start_seam_canonical_cm"], meas["reactions"][str(f)]["end_seam_cm"]] for f in gs.REACTIONS})
    check("97 and 98 are among the states that set 99", {"97", "98"} <= set(map(str, scan["states_that_set_99"])),
          sorted(scan["states_that_set_99"], key=int))
    check("proposed data: 3 catalog rows, 4 file-map rows, 4 fallback timings",
          len(prop["catalog_additions"]) == 3 and len(prop["file_map_additions"]) == 4 and len(prop["fallback_timings"]) == 4,
          [len(prop["catalog_additions"]), len(prop["file_map_additions"]), len(prop["fallback_timings"])])
    e = summ["engine_probe"]
    check("engine probe: every used record hits, deals damage, never halts",
          e["all_hit"] and e["all_damage"] and e["never_halted"] and e["records"] == c["reference_records_used"],
          [e["rows"], e["records"]])
    check("engine probe: steered strike within 3 cm of the torso line at the hit",
          max(v["max"] for v in e["strike_from_torso_at_hit_cm"].values()) <= 3.0,
          {k: v["max"] for k, v in e["strike_from_torso_at_hit_cm"].items()})
    check("jointStrikeConnects rejects list byte 20 (record 1172)", "Invalid strike joint" in probe["joint_byte_20"]["error"],
          probe["joint_byte_20"]["error"])
    m = probe["miss"]
    check("a target that rises before the window is missed; Spirit drops by missed_spirit_change",
          not m["hit"] and m["spirit_after_60"] - m["spirit_before"] == m["miss_spirit"] and m["target_health_change"] == 0,
          [m["spirit_before"], m["spirit_after_60"], m["miss_spirit"]])
    jumps = [(k, v) for k, v in e["endings"].items() if k.endswith("79")]
    check("79 hand-off: every proposal joint jump below every jump through today's 48",
          all(v["joint_jump_proposal_cm"]["max"] < v["joint_jump_through_48_cm"]["min"] for _, v in jumps),
          {k: [v["joint_jump_proposal_cm"]["max"], v["joint_jump_through_48_cm"]["min"]] for k, v in jumps})
    modes = replays["modes"]
    check("M10-08: 55 matchups x 2 runs, human and all modes identical to the baseline, no strike started",
          replays["matchups"] == 55 and all(g["identical_to_baseline"] == g["matchups"] and g["strikes_started"] == 0
                                            for mode in modes.values() for g in mode.values()),
          {mode: {k: [g["identical_to_baseline"], g["matchups"], g["strikes_started"]] for k, g in v.items()} for mode, v in modes.items()})
    g = replays["ground_script"]
    check("ground-script replays: the gate's checks pass, replays identical, only humans start",
          g["replays_identical"] == g["matchups"] == 30 and set(g["started_by"]) <= {"human"}, {k: v for k, v in g.items() if k != "rows"})
    d = replays["directed_cases"]
    human = [x for x in d if x["case"].startswith("human")]
    cpu = [x for x in d if not x["case"].startswith("human")]
    check("directed cases: human strikes connect in all 4 postures; the CPU never reaches the chooser",
          len(human) == 4 and all(len(x["proposal"]["outcomes"]) == 1 and x["proposal"]["outcomes"][0]["hit"] for x in human)
          and len(cpu) == 4 and all(not x["today"]["would_start"] and not x["proposal"]["started"] for x in cpu)
          and all(x[k]["replay_identical"] for x in d for k in ("today", "proposal")),
          [[x["target"], x["proposal"]["outcomes"]] for x in human])
    check("Blender 5.0.1 overlap over 3,456 tiles", str(overlap["blender"]).startswith("5.0.1") and len(overlap["tiles"]) == 3456,
          [overlap["blender"], len(overlap["tiles"])])
    return out


def main():
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    facts, scan, meas, overlap, probe, replays = (gs.read_json(work / f) for f in (
        "facts.json", "scan.json", "measure.json", "overlap.json", "probe.json", "replays.json"))
    sheets = gs.read_json(work / "sheets.json")
    renders = {s: json.loads((work / "raw" / f"{s}_manifest.json").read_text()) for s in sheets}
    layouts = {s: gs.read_json(work / f"layout_{s}.json") for s in sheets}
    summ = summary(facts, scan, meas, overlap, probe, replays)
    prop = proposed(facts, meas)
    chk = checks(facts, scan, meas, overlap, probe, replays, summ, prop)
    data = {
        "packet": "docs/animations/ground-strikes-packet.md",
        "spec": "docs/combat/GROUND-STRIKES-SPEC.md",
        "generator": "docs/animations/ground-strikes-packet/scripts/run_all.sh",
        "blender": overlap["blender"],
        "conventions": {"units": "metres in clip space; keys ending in _cm are centimetres, _deg degrees",
                        "axes": "+Y up, clips face +Z", "rotate": "x' = x cos + z sin, z' = -x sin + z cos (engine rotate)",
                        "angle_units": "4096 = 360 degrees", "update": "1/30 s"},
        "checks": chk,
        "summary": summ,
        "proposed_data": prop,
        "facts": facts,
        "scan": scan,
        "measure": meas,
        "probe_strikes": probe["strikes"],
        "screenshots": {s: {"file": f"screenshots/{s}.jpg", "title": layouts[s]["title"], "tiles": len(renders[s])}
                        for s in sheets},
    }
    dest.write_text(json.dumps(data, indent=1) + "\n")
    bad = [c for c in chk if not c["ok"]]
    print(f"analysis: {dest} ({dest.stat().st_size // 1024} KiB), checks {len(chk) - len(bad)}/{len(chk)} ok")
    for c in bad:
        print(f"  FAILED: {c['check']}: {json.dumps(c['detail'])[:600]}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
