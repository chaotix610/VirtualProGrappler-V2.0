"""Source and runtime facts for dives, dive reactions and automatic dive pins (pure Python, read-only).

    python3 -I -B docs/animations/dives-and-pins-packet/scripts/facts.py <work_dir>

* Every stored dive slot 256-281 for the 64 reference wrestlers (_all-wrestlers.json moveset, resolved to the base
  master by its animation file exactly like src/data/combat/masters.ts storedMaster) and for the 23 playable
  Production Singles wrestlers (src/data/combat/singlesRoster.ts; authored movesets where the document has one,
  AKI Man borrows Steve Austin's). Cross-checked against nm-resolved-movesets.csv (every costume).
* For every record used: endsInPin and every flag bit (0x8 reverse-facing, 0x10 splash, 0x40, 0x100, 0x200
  ends-in-pin, 0x100000), strike points and their dive joint list, dive aim joint, dive reach, missed Spirit, link
  slot, reaction class / special index, damage, and both timing rows (length, end code, engine end turn, location,
  t11/t12 flight window, hit window), the actor GLB and whether the receiver row is a '(opponent)' clip.
* nm-player-states.csv rows for the dive, reaction, pin and guard states; nm-slot-map.csv rows for 256-281.
* VPG code facts read from source text: FLYING_SLOTS, the states Turnbuckle registers, flyingMove's down test,
  the hit test's exclusions, and the diveHit/diveMiss placeholder in src/ui/combat/strikePreview.ts with line
  numbers.
Writes facts.json in work_dir.
"""
from __future__ import annotations

import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import dv_common as dv  # noqa: E402

STATE_IDS = (10, 45, 46, 47, 48, 49, 53, 68, 69, 74, 75, 76, 77, 79, 99, 104, 113, 114, 115, 116, 117, 118, 119,
             120, 121, 122, 123, 124, 125, 153, 178, 192)


def timing_row(t: dict | None) -> dict | None:
    if not t:
        return None
    angle = float(t["end_angle_deg"])
    return {"file": int(t["anim_file"]), "anvil_name": t["anvil_anim_name"], "length": int(t["length_half_frames"]),
            "end_code": int(t["end_code"]), "end_state": end_state(int(t["end_code"])),
            "csv_end_angle_deg": angle, "engine_end_turn_deg": dv.r(dv.csv_end_turn(angle), 2),
            "location_code": int(t["location_after_t0_low"]), "t11_flight_start": int(t["t11_motion_effect_frame"] or 0),
            "t12_flight_end": int(t["t12_motion_effect_value"] or 0),
            "hit_window": [int(t["window_begin_effective"]), int(t["window_end_effective"])],
            "opponent_clip": "(opponent)" in t["anvil_anim_name"]}


def end_state(code: int) -> int:
    lying = 20 <= code <= 47
    if lying:
        return 49
    if code in (0, 1, 2, 13, 49):
        return 48
    return {3: 51, 4: 50, 7: 24, 8: 24, 10: 52}.get(code, 1)


def line_of(text: str, needle: str) -> int:
    i = text.index(needle)
    return text.count("\n", 0, i) + 1


def code_facts() -> dict:
    tb = (dv.REPO / "src/game/combat/turnbuckle.ts").read_text()
    sp = (dv.REPO / "src/ui/combat/strikePreview.ts").read_text()
    sg = (dv.REPO / "src/game/combat/strikeGeometry.ts").read_text()
    flying = [int(v) for v in re.search(r"FLYING_SLOTS = \[([0-9, ]+)\]", tb).group(1).split(",")]
    registered = [int(v) for v in re.search(r"for \(const id of \[([0-9, ]+)\]\)", tb).group(1).split(",")]
    down = re.search(r"const down = ([^;]+);", tb).group(1)
    hit_cond = re.search(r"if \(!dive\.hit && ([^\n]+)\n", tb).group(1)
    dive_hit_start = sp.index("diveHit:(w,target,move,m)=>{")
    dive_hit = sp[dive_hit_start:sp.index("},\n", sp.index("diveMiss:", dive_hit_start)) + 2]
    return {
        "turnbuckle.ts": {
            "FLYING_SLOTS": flying, "FLYING_SLOTS_line": line_of(tb, "const FLYING_SLOTS"),
            "registered_dive_states": registered, "registered_line": line_of(tb, "for (const id of [117"),
            "flyingMove_down_test": down, "flyingMove_line": line_of(tb, "private flyingMove"),
            "launch_target_null_if_in_transition": "target: inTransition(target) ? null : target" in tb,
            "launch_line": line_of(tb, "private launch"),
            "launch_rootMotion_false": "this.play(w, clip.file, false, false);" in tb,
            "hit_test_condition": hit_cond.strip(), "hit_test_line": line_of(tb, "if (!dive.hit &&"),
            "open_flight_end_code_20": "const endCode = open ? 20 : player.clip.endCode;" in tb,
            "diving_line": line_of(tb, "private diving"),
            "apron_line": line_of(tb, "  apron(w: Wrestler, match: Match)"),
        },
        "strikePreview.ts": {"diveHit_line": line_of(sp, "diveHit:(w,target,move,m)=>{"),
                             "diveMiss_line": line_of(sp, "diveMiss:(w,move,lying)=>{"),
                             "source": dive_hit.strip()},
        "strikeGeometry.ts": {"strikeCandidates_line": line_of(sg, "export function strikeCandidates"),
                              "INITIAL_STRIKE_TARGET_STATES": [int(v) for v in re.search(
                                  r"INITIAL_STRIKE_TARGET_STATES[^\[]*\[([0-9,]+)\]", sg).group(1).split(",")],
                              "dive_lists": {str(k): list(v) for k, v in sorted(dv.dive_lists().items())}},
    }


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    recs, tim, slot_map, st = dv.records(), dv.timing(), dv.slot_map(), dv.states()

    # 1. Stored dive slots, 64 reference wrestlers and the 23 playable ones.
    def slots_of(wid: str) -> dict[int, int]:
        got = {}
        for s in dv.moveset_slots(wid):
            if s["slot"] in dv.DIVE_SLOTS and s.get("animationFile"):
                got[s["slot"]] = int(dv.stored_master(int(s["animationFile"]))["master_id"])
        return got

    reference = {w["id"]: slots_of(w["id"]) for w in dv.wrestlers()}
    play = dv.playable()
    # AKI Man borrows Austin's moveset; an authored document's own moveset wins over the export (Austin).
    playable_slots = {p["id"]: slots_of(p["moveset_from"]) for p in play}

    # Cross-check against every costume moveset in nm-resolved-movesets.csv.
    costume_owner = {c: w["id"] for w in dv.wrestlers() for c in w["costumeIndices"]}
    by_costume: dict[int, dict[int, int]] = defaultdict(dict)
    for row in dv.read_csv("nm-resolved-movesets.csv"):
        s = int(row["slot"])
        if s in dv.DIVE_SLOTS:
            by_costume[int(row["wrestler_id"])][s] = int(row["master_id"])
    mismatches = []
    for c, got in sorted(by_costume.items()):
        wid = costume_owner.get(c)
        if wid is None:
            continue
        ref = reference[wid]
        if {k: v for k, v in got.items() if v} != ref:
            mismatches.append({"costume": c, "wrestler": wid,
                               "slots": sorted(set(got) ^ set(ref) | {k for k in ref if got.get(k) != ref[k]})})

    # 2. Records used.
    used = sorted({m for v in list(reference.values()) + list(playable_slots.values()) for m in v.values()})
    by_record: dict[int, dict] = {}
    for mid in used:
        m = dv.masters()[mid]
        rid = int(m["damage_record"])
        if rid in by_record:
            by_record[rid]["masters"].append(mid)
            continue
        rec = recs[rid]
        flags = int(rec["flags_hex"], 16)
        a = tim[rid].get("attacker")
        rc = tim[rid].get("receiver")
        pts = [int(rec["attack_with_joint"]), int(rec["connect_point_1"]), int(rec["connect_point_2"])]
        aim = int(rec["attack_to_joint"])
        ta, tr = timing_row(a), timing_row(rc)
        actor = int(m["attacker_anim_file"])
        by_record[rid] = {
            "record": rid, "name": rec["name"], "aki_key": rec["aki_key"], "masters": [mid],
            "actor_file": actor, "receiver_file": int(m["receiver_anim_file"]),
            "actor_glb": dv.glb_index().get(actor), "actor_catalog": (dv.catalog_entry(actor) or {}).get("id"),
            "flags_hex": rec["flags_hex"], "flags_set": [f for f in rec["flags_set"].split(";") if f],
            "flag_bits": dv.flag_names(flags), "ends_in_pin": "ends_in_a_pin" in rec["flags_set"],
            "unblockable_0x100000": bool(flags & 0x100000), "reverse_facing_0x8": bool(flags & 0x8),
            "splash_0x10": bool(flags & 0x10),
            "strike_points": pts, "dive_joint_list": list(dv.dive_strike_points(pts[0])),
            "dive_aim_joint": aim, "dive_aim_joint_name": dv.rt.joints()[aim - 1] if 1 <= aim <= 19 else None,
            "dive_reach": int(rec["fly_target"]), "dive_max_travel_cm_T1": 2 * int(rec["fly_target"]),
            "dive_miss_spirit": int(rec["missed_spirit_change"]), "link_slot": int(rec["link_slot"]),
            "reaction_class": int(rec["strike_reaction_1"]), "special_reaction_index": int(rec["strike_reaction"]),
            "base_damage": int(rec["base_damage"]), "flying_damage": int(rec["flying_damage"]),
            "part_used": rec["part_used"], "part_hit": rec["part_hit"],
            "actor_timing": ta, "receiver_timing": tr,
            "receiver_is_opponent_clip": bool(tr and tr["opponent_clip"]),
            "open_flight_t12_255": bool(ta and ta["t12_flight_end"] == 255),
        }

    # 3. Slot table.
    slots = {}
    for s in dv.DIVE_SLOTS:
        ref_c = Counter(v.get(s) for v in reference.values())
        play_c = Counter(v.get(s) for v in playable_slots.values())
        def named(c):
            return {(by_record[int(dv.masters()[k]["damage_record"])]["name"] + f" (r{dv.masters()[k]['damage_record']})"
                     if k else "empty"): n for k, n in sorted(c.items(), key=lambda kv: (-kv[1], str(kv[0])))}
        sm = slot_map[s]
        slots[str(s)] = {
            "state": dv.SLOT_STATE.get(s), "category": sm["category"], "filled_from": sm["filled_from"],
            "conditions": sm["conditions"], "reference_filled": sum(n for k, n in ref_c.items() if k),
            "playable_filled": sum(n for k, n in play_c.items() if k), "reference_moves": named(ref_c),
            "playable_moves": named(play_c),
            "vpg": ("Turnbuckle.flyingMove" if s in dv.VPG_FLYING_SLOTS else "Turnbuckle.apron (117)"
                    if s == dv.VPG_APRON_SLOT else "never written by the loader" if "never written" in sm["conditions"]
                    else "not reachable in VPG"),
        }

    # 4. Per playable wrestler: the dive moves and whether an in-ring/outside dive ends in a pin.
    pin_records = {rid for rid, d in by_record.items() if d["ends_in_pin"]}
    playable_rows = []
    for p in play:
        sl = playable_slots[p["id"]]
        rows = {str(s): int(dv.masters()[m]["damage_record"]) for s, m in sorted(sl.items())}
        playable_rows.append({"id": p["id"], "moveset_from": p["moveset_from"], "slots": rows,
                              "in_ring_auto_pin_slots": [int(s) for s, rid in rows.items() if int(s) in (261, 262) and rid in pin_records],
                              "outside_auto_pin_slots": [int(s) for s, rid in rows.items() if int(s) == 264 and rid in pin_records]})
    reference_pin = {wid: [s for s, m in sorted(v.items()) if s in (261, 262, 264)
                           and int(dv.masters()[m]["damage_record"]) in pin_records] for wid, v in reference.items()}

    facts = {
        "counts": {"reference_wrestlers": len(reference), "playable": len(play), "records_used": len(by_record),
                   "ends_in_pin_records": sorted(pin_records),
                   "unblockable_records": sorted(r for r, d in by_record.items() if d["unblockable_0x100000"]),
                   "costume_movesets_checked": len(by_costume), "costume_mismatches": mismatches},
        "slots": slots,
        "records": {str(k): v for k, v in sorted(by_record.items())},
        "playable": playable_rows,
        "reference_auto_pin_slots": {k: v for k, v in sorted(reference_pin.items()) if v},
        "reference_slots": {wid: {str(s): int(dv.masters()[m]["damage_record"]) for s, m in sorted(v.items())}
                            for wid, v in reference.items()},
        "states": {str(s): {k: st[s][k] for k in ("handler", "label", "role", "multi_step", "accepts_input",
                                                  "entered_from", "leaves_to", "timing_rule", "tag",
                                                  "static_setter_targets", "sample_animations", "notes")}
                   for s in STATE_IDS if s in st},
        "slot_map_256_281": {str(s): {k: slot_map[s][k] for k in ("category", "states", "input", "conditions", "notes")}
                             for s in dv.DIVE_SLOTS},
        "code": code_facts(),
    }
    dv.write_json(out / "facts.json", facts)
    print(f"facts: {len(reference)} reference + {len(play)} playable movesets, {len(by_record)} dive records, "
          f"ends-in-pin {sorted(pin_records)}, costume mismatches {len(mismatches)}")


if __name__ == "__main__":
    main()
