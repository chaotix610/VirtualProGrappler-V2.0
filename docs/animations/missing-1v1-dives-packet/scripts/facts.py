"""Source and code facts for the missing 1v1 dives packet (no geometry; measure.py does that).

    python3 -I -B facts.py <work_dir>       (reads engine.json from the probe; writes facts.json)

1. Stored slots 265-269, 272-275, 278: the 64 reference wrestlers (nm-wrestler exports) and the 23 playable singles
   (VPG's resolver, from the read-only engine probe), per slot the records and counts.
2. The 31 records of the ten slots (move-data, both timing rows, VPG's parsed record and clip definitions).
3. The source state handlers of 113-120 and their static setters (nm-player-states.csv).
4. VPG code facts with line numbers (read as text): the reversed-slot list, the dive states Turnbuckle defines, the
   apron refusal in startRun, the running A path, the DIVE_OUTCOMES keys.
5. The 268 fallback engine files 12103 / 12104 (identity, engine timing row).
6. The catalog audit: every catalog entry of an in-scope file, its placement and whether it carries `raw`.
"""
from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import md_common as md  # noqa: E402

dv = md.dv
SRC = md.REPO / "src"


def line_of(path: str, pattern: str, nth: int = 0) -> dict:
    lines = (md.REPO / path).read_text().splitlines()
    hits = [i for i, s in enumerate(lines) if re.search(pattern, s)]
    if len(hits) <= nth:
        raise SystemExit(f"facts: {pattern!r} not found in {path}")
    i = hits[nth]
    return {"file": path, "line": i + 1, "text": lines[i].strip()[:220]}


def main() -> None:
    work = Path(sys.argv[1])
    eng = md.read_json(work / "engine.json")
    recs = dv.records()
    rec_rows = {r["id"]: r for r in eng["records"]}
    file_rows = {f["file"]: f for f in eng["files"]}

    # 1. slots
    def ref_slots(wid: str) -> dict[int, int]:
        got = {}
        for s in dv.moveset_slots(wid):
            if s["slot"] in md.SLOTS and s.get("animationFile"):
                got[s["slot"]] = int(dv.stored_master(int(s["animationFile"]))["damage_record"])
        return got

    reference = {w["id"]: ref_slots(w["id"]) for w in dv.wrestlers()}
    playable = {wid: {int(s): (v["record"] if v else None) for s, v in row.items()} for wid, row in eng["fills"].items()}
    slots = {}
    for s in md.SLOTS:
        rc = Counter(v.get(s) for v in reference.values())
        pc = Counter(v.get(s) for v in playable.values())
        slots[str(s)] = {
            "state": md.SLOT_STATE[s], "slot_map": {k: dv.slot_map()[s][k] for k in ("category", "states", "input", "conditions", "notes")},
            "reference_filled": sum(n for k, n in rc.items() if k), "reference_of": len(reference),
            "reference_records": {str(k): n for k, n in sorted(rc.items(), key=lambda kv: (-kv[1], kv[0] or 0)) if k},
            "playable_filled": sum(n for k, n in pc.items() if k), "playable_of": len(playable),
            "playable_records": {str(k): n for k, n in sorted(pc.items(), key=lambda kv: (-kv[1], kv[0] or 0)) if k},
            "playable_wrestlers": {str(k): sorted(w for w, v in playable.items() if v.get(s) == k)
                                   for k in sorted({v.get(s) for v in playable.values() if v.get(s)})},
        }

    # 2. records
    records = {}
    for rec in md.RECORDS:
        rr, er = recs[rec], rec_rows[rec]
        t = dv.timing()[rec]
        a, b = er["actorFile"], er["receiverFile"]
        records[str(rec)] = {
            "name": rr["name"], "family": md.RECORD_FAMILY[rec], "state": md.RECORD_STATE[rec],
            "aki_key": rr["aki_key"], "masters": er["masters"], "actor_file": a, "receiver_file": b,
            "flags_hex": rr["flags_hex"], "flag_names": rr["flags_set"].split(";") if rr["flags_set"] else [],
            "dive_reach": er["diveReach"], "dive_aim_joint": er["diveAimJoint"], "ends_in_pin": er["endsInPin"],
            "strike_points": er["strikePoints"], "dive_strike_points": er["diveStrikePoints"],
            "base_damage": er["baseDamage"], "own_spirit_gain": er["ownSpiritGain"],
            "their_spirit_change": er["theirSpiritChange"], "dive_miss_spirit": er["diveMissSpirit"],
            "reaction_class": er["reactionClass"], "link_slot": er["linkSlot"], "rope_break_applies": er["ropeBreakApplies"],
            "no_return_to_stance": er["noReturnToStance"], "dive_outcome_row": er["diveOutcomeRow"],
            "slots_reference": sorted({s for v in reference.values() for s, k in v.items() if k == rec}),
            "slots_playable": sorted({s for v in playable.values() for s, k in v.items() if k == rec}),
            "timing_csv": {role: {k: t[role][k] for k in ("anim_file", "anvil_anim_name", "length_half_frames", "end_code",
                                                         "end_state_if_record_lets_it_pick", "end_angle_deg",
                                                         "location_after_t0_low", "window_begin_t3", "window_end_t4",
                                                         "t11_motion_effect_frame", "t12_motion_effect_value",
                                                         "t16_location_switch_or_table_break_frame")}
                           for role in ("attacker", "receiver") if role in t},
            "vpg_actor_clip": file_rows.get(a), "vpg_receiver_clip": file_rows.get(b),
        }

    # 3. source handlers
    handlers = {}
    for s in (113, 114, 115, 116, 117, 118, 119, 120):
        row = dv.states()[s]
        handlers[str(s)] = {k: row[k] for k in row if k in ("state_id", "handler", "label", "role", "entered_from", "leaves_to",
                                                          "static_setter_targets", "slots_played_const", "notes")}

    # 4. code facts
    code = {
        "reversed_slots": line_of("src/game/combat/strikes.ts", r"const reversed=\[61,269,270,271,278\]"),
        "apron_dive_launch_117": line_of("src/game/combat/turnbuckle.ts", r"this\.launch\(w, request\.target, request\.move, match, 117"),
        "top_rope_launch_121_123": line_of("src/game/combat/turnbuckle.ts", r"outside \? 122 : move\.slot >= 261 \? 123 : 121"),
        "dive_travel_clamp": line_of("src/game/combat/turnbuckle.ts", r"const maxTravel = 2 \* move\.record\.diveReach"),
        "dive_landing_code": line_of("src/game/combat/turnbuckle.ts", r"const landingCode = timing\.locationCode === 2"),
        "dive_body_yaw": line_of("src/game/combat/turnbuckle.ts", r"const bodyYaw = yaw \+ \(move\.record\.flags & 8"),
        "dive_clip_drop": line_of("src/game/combat/turnbuckle.ts", r"clipDrop: state === 117"),
        "dive_root_motion_off": line_of("src/game/combat/turnbuckle.ts", r"this\.play\(w, clip\.file, false, false\)"),
        "dive_flight_height": line_of("src/game/combat/turnbuckle.ts", r"0\.08 \* age \* \(duration - age\)"),
        "dive_end_state": line_of("src/game/combat/turnbuckle.ts", r"match\.setState\(w, endState\(endCode\)\)"),
        "resource_gate_271": line_of("src/game/combat/turnbuckle.ts", r"if \(this\.resources\(w, request\.move\.master\.actorFile\)\)"),
        "start_run_refuses_apron": line_of("src/game/combat/locomotion.ts", r"if \(b\.loc\.bits === LOCATION\.APRON\) return false;"),
        "rebound_run_bits": line_of("src/game/combat/locomotion.ts", r"run\.bits = \(run\.bits & ~\(4 \| 0x20 \| 0x80\)\) \| 3"),
        "running_a_to_grab": line_of("src/game/combat/strikeInput.ts", r"return this\.runningGrab\(w, match, Boolean\(w\.pad\.down & w\.pad\.downLast & BUTTON\.A\)\)"),
        "running_grapple_same_location": line_of("src/game/combat/runningGrapples.ts", r"body\.loc\.bits !== other\.loc\.bits"),
        "lying_pose_file": line_of("src/game/combat/reactionRules.ts", r"12877 \+ code - 20"),
        "dive_outcomes_map": line_of("src/data/combat/diveOutcomes.ts", r"export const DIVE_OUTCOMES"),
    }
    text = (SRC / "data/combat/diveOutcomes.ts").read_text()
    outcome_keys = [int(k) for k in re.findall(r"^\s*\[(\d+),\{hit:", text, re.M)]
    turnbuckle = (SRC / "game/combat/turnbuckle.ts").read_text()
    states_in_src = {}
    for s in range(113, 124):
        hits = sorted({p.relative_to(md.REPO).as_posix() for p in (SRC / "game").rglob("*.ts")
                       if re.search(rf"setState\(w, {s}\b|match, {s}, ", p.read_text())
                       or (121 <= s <= 123 and "outside ? 122 : move.slot >= 261 ? 123 : 121" in p.read_text())})
        states_in_src[str(s)] = hits
    code["dive_states_in_src"] = states_in_src
    code["dive_outcome_keys"] = outcome_keys
    code["dive_outcome_keys_in_scope"] = sorted(set(outcome_keys) & {f for r in records.values() for f in (r["actor_file"], r["receiver_file"])})
    code["turnbuckle_slots"] = sorted({int(s) for s in re.findall(r"this\.move\(w, (\d+)", turnbuckle)})

    # 5. 268 fallback
    fallback = {}
    for fid in md.FALLBACK_268:
        e = dv.engine().get(fid, {})
        fallback[str(fid)] = {"engine_csv": {k: e.get(k) for k in ("anim_id", "anvil_name", "frames", "length_updates", "end_code",
                                                                  "end_code_next_state", "end_turn_deg", "pelvis_y_first",
                                                                  "pelvis_y_last", "travel_horizontal_m", "used_by") if k in e},
                              "glb": dv.glb_index().get(fid), "catalog": (dv.catalog_entry(fid) or {}).get("id"),
                              "file_map": dv.file_map().get(fid), "vpg": file_rows.get(fid)}

    # 6. catalog audit (every in-scope file)
    files = sorted({f for r in records.values() for f in (r["actor_file"], r["receiver_file"])} | set(md.FALLBACK_268) | set(md.REACTIONS))
    audit = []
    for fid in files:
        c = dv.catalog_entry(fid)
        pl = (c or {}).get("placement")
        audit.append({"file": fid, "id": (c or {}).get("id"), "path": (c or {}).get("path"),
                      "placement_status": (pl or {}).get("status"), "placement_raw": bool(pl and "raw" in pl),
                      "placement": {k: v for k, v in (pl or {}).items() if k != "raw"} or None})
    assumed = [a for a in audit if a["placement_status"] and a["placement_status"].startswith("assumed")]

    md.write_json(work / "facts.json", {
        "slots": slots, "reference_slots": {w: {str(s): k for s, k in sorted(v.items())} for w, v in reference.items() if v},
        "playable_slots": {w: {str(s): k for s, k in sorted(v.items()) if k} for w, v in playable.items()},
        "records": records, "handlers": handlers, "code": code, "fallback_268": fallback,
        "catalog_audit": audit, "assumed_placements": [a["file"] for a in assumed],
        "assumed_with_raw": [a["file"] for a in assumed if a["placement_raw"]],
        "preload": eng["preload"], "dive_reach_factor_index": eng["dive_reach_factor_index"],
        "ring_engine": eng["ring"], "movement_engine": eng["movement"],
    })
    print(f"facts: {len(records)} records, {len(audit)} files, {len(assumed)} assumed placements")


if __name__ == "__main__":
    main()
