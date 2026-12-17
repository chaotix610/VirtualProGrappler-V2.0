"""Source and runtime facts for ground strikes (states 97/98, slots 209-216) and their reactions (pure Python, read-only).

    python3 -I -B docs/animations/ground-strikes-packet/scripts/facts.py <work_dir>

* The whole ground-strike move family: records 1118-1255 (categories 65-68), one base master each, whether or not a
  roster wrestler uses them (a created moveset may).
* Every stored slot 209-216 for the 64 reference wrestlers (_all-wrestlers.json, resolved to the base master by its
  animation file exactly like src/data/combat/masters.ts storedMaster) and the 23 playable Production Singles
  wrestlers (src/data/combat/singlesRoster.ts; an authored document's own moveset wins; AKI Man borrows Steve
  Austin's). Cross-checked against nm-resolved-movesets.csv (every costume).
* For every record: flags, damage, KO / bleed chance, Spirit terms, strike joints, link slot, reaction fields, both
  timing rows, end code, end turn, location byte, hit window, and whether the receiver file is a real '(opponent)'
  clip.
* Identity and timing gaps for every actor, receiver and reaction file, with the rules of
  src/data/combat/animations.ts (file map + catalog moves[] links; move CSV, then engine CSV).
* nm-player-states.csv / nm-slot-map.csv rows for the states and slots, nm-strike-hits.csv miss-Spirit census.
* VPG code facts read from source text with line numbers.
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
import gs_common as gs  # noqa: E402

FAMILY = range(1118, 1256)
CATEGORY = {65: range(1118, 1150), 66: range(1150, 1165), 67: range(1165, 1209), 68: range(1209, 1256)}
STATE_IDS = (1, 3, 34, 35, 40, 41, 42, 45, 46, 47, 48, 49, 50, 51, 53, 68, 69, 78, 79, 97, 98, 99, 153, 158)


def end_state(code: int) -> int:
    """endState (src/game/combat/reactionRules.ts)."""
    if 20 <= code <= 47:
        return 49
    if code in (0, 1, 2, 13, 49):
        return 48
    return {3: 51, 4: 50, 7: 24, 8: 24, 10: 52}.get(code, 1)


def end_kind(code: int) -> str:
    if 20 <= code <= 47:
        return "lying face down" if code % 2 else "lying face up"
    return {0: "standing", 1: "standing", 2: "hands and knees / kneeling", 13: "special standing (13)"}.get(code, f"code {code}")


def timing_row(t: dict | None) -> dict | None:
    if not t:
        return None
    angle = float(t["end_angle_deg"])
    return {"file": int(t["anim_file"]), "anvil_name": t["anvil_anim_name"], "length": int(t["length_half_frames"]),
            "end_code": int(t["end_code"]), "end_state": end_state(int(t["end_code"])), "end_kind": end_kind(int(t["end_code"])),
            "engine_end_turn_deg": gs.r(gs.wrap(gs.csv_end_turn(angle)), 2),
            "location_code": int(t["location_after_t0_low"]),
            "hit_window": [int(t["window_begin_effective"]), int(t["window_end_effective"])],
            "t11": int(t["t11_motion_effect_frame"] or 0), "t12": int(t["t12_motion_effect_value"] or 0),
            "opponent_clip": "(opponent)" in t["anvil_anim_name"]}


def line_of(text: str, needle: str) -> int:
    i = text.index(needle)
    return text.count("\n", 0, i) + 1


def identities() -> dict[int, dict]:
    """animations.ts: explicit file map first, then catalog moves[] links."""
    by_id = {a["id"]: a for a in gs.catalog()}
    out = {f: {"id": cid, "via": "file-map"} for f, cid in gs.file_map().items()}
    for c in gs.catalog():
        for use in c.get("moves") or []:
            rec = gs.records()[use["record"]]
            raw = rec["attacker_anim_file" if use["role"] == "actor" else "receiver_anim_file"]
            if raw:
                out.setdefault(int(raw), {"id": c["id"], "via": f"moves[] record {use['record']} {use['role']}"})
    for v in out.values():
        v["path"] = by_id[v["id"]]["path"]
    return out


def code_facts() -> dict:
    def text(p):
        return (gs.REPO / p).read_text()
    inp, geo, strikes = text("src/game/combat/strikeInput.ts"), text("src/game/combat/strikeGeometry.ts"), text("src/game/combat/strikes.ts")
    clips, reg, rea = text("src/data/combat/strikeClips.ts"), text("src/game/combat/stateRegistry.ts"), text("src/game/combat/reactions.ts")
    loco, act = text("src/game/combat/locomotion.ts"), text("src/game/combat/cpu/actions.ts")
    solo = [int(v) for v in re.search(r"soloStrikeSlots[^\[]*\[\]=Object\.freeze\(\[([0-9,]+)\]", clips).group(1).split(",")]
    return {
        "strikeInput.ts": {"running_B_rejects_lying_line": line_of(inp, "target.posture.lying)return false"),
                           "running_B_rejects_lying": inp.splitlines()[line_of(inp, "target.posture.lying)return false") - 1].strip()},
        "strikeGeometry.ts": {"INITIAL_STRIKE_TARGET_STATES": [int(v) for v in re.search(
            r"INITIAL_STRIKE_TARGET_STATES[^\[]*\[([0-9,]+)\]", geo).group(1).split(",")],
            "jointStrikeConnects_line": line_of(geo, "export function jointStrikeConnects")},
        "strikes.ts": {"has_97_98": bool(re.search(r"\b9[78]\b", strikes))},
        "strikeClips.ts": {"soloStrikeSlots": solo, "ground_slots_preloaded": sorted(set(solo) & set(gs.SLOTS)),
                           "reaction_files_preloaded": [f for f in gs.REACTIONS if str(f) in clips]},
        "stateRegistry.ts": {"group_GroundStrikes_exists": "GroundStrikes" in reg},
        "reactions.ts": {"receiveLying_line": line_of(rea, "receiveLying"), "registers_99": bool(re.search(r"\b99\b", rea))},
        "locomotion.ts": {"push_divisor_2_states": re.search(r"\[7,34,35,36,37\]", loco) is not None},
        "cpu/actions.ts": {"strike_requires_not_lying": "!focus.posture.lying" in act},
    }


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    recs, tim = gs.records(), gs.timing()
    ids = identities()

    # 1. Stored slots.
    def slots_of(wid: str) -> dict[int, int]:
        return {s["slot"]: int(gs.stored_master(int(s["animationFile"]))["master_id"])
                for s in gs.moveset_slots(wid) if s["slot"] in gs.SLOTS and s.get("animationFile")}

    reference = {w["id"]: slots_of(w["id"]) for w in gs.wrestlers()}
    play = gs.playable()
    playable_slots = {p["id"]: slots_of(p["moveset_from"]) for p in play}
    costume_owner = {c: w["id"] for w in gs.wrestlers() for c in w["costumeIndices"]}
    by_costume: dict[int, dict[int, int]] = defaultdict(dict)
    for row in gs.read_csv("nm-resolved-movesets.csv"):
        if int(row["slot"]) in gs.SLOTS:
            by_costume[int(row["wrestler_id"])][int(row["slot"])] = int(row["master_id"])
    mismatches = [{"costume": c, "wrestler": costume_owner[c]} for c, got in sorted(by_costume.items())
                  if c in costume_owner and {k: v for k, v in got.items() if v} != reference[costume_owner[c]]]
    rec_of = lambda mid: int(gs.masters()[mid]["damage_record"])  # noqa: E731
    used_ref = Counter(rec_of(m) for v in reference.values() for m in v.values())
    used_play = Counter(rec_of(m) for v in playable_slots.values() for m in v.values())
    slots_by_record: dict[int, set[int]] = defaultdict(set)
    for v in [*reference.values(), *playable_slots.values()]:
        for s, m in v.items():
            slots_by_record[rec_of(m)].add(s)

    # 2. The whole family.
    masters_of = defaultdict(list)
    for m in gs.masters().values():
        masters_of[int(m["damage_record"])].append(m)
    every_record = {}
    for rid in FAMILY:
        ms, rec = masters_of[rid], recs[rid]
        if len(ms) != 1 or ms[0]["master_id"] != ms[0]["family_base"]:
            raise ValueError(f"record {rid} does not have exactly one base master")
        m = ms[0]
        actor, receiver = int(m["attacker_anim_file"]), int(m["receiver_anim_file"])
        ta, tr = timing_row(tim[rid].get("attacker")), timing_row(tim[rid].get("receiver"))
        flags = int(rec["flags_hex"], 16)
        owner = [int(t["record_index"]) for t in gs.timing_by_file().get(receiver, []) if t["role"] == "attacker"]
        every_record[rid] = {
            "record": rid, "name": rec["name"], "aki_key": rec["aki_key"], "master": int(m["master_id"]),
            "category": next(c for c, rg in CATEGORY.items() if rid in rg),
            "slots_used": sorted(slots_by_record.get(rid, ())), "reference_uses": used_ref[rid], "playable_uses": used_play[rid],
            "actor_file": actor, "receiver_file": receiver, "receiver_is_next_records_actor": owner,
            "receiver_opponent_clip": bool(tr and tr["opponent_clip"]), "has_receiver_timing_row": tr is not None,
            "actor_identity": ids.get(actor), "receiver_identity": ids.get(receiver),
            "actor_gap": None if actor in ids and ta else ("identity" if actor not in ids else "timing"),
            "flags_hex": rec["flags_hex"], "flags_set": [f for f in rec["flags_set"].split(";") if f],
            "base_damage": int(rec["base_damage"]), "special_damage": int(rec["special_damage"]),
            "ko_chance": int(rec["knockout_chance"]), "bleed_chance": int(rec["bleed_chance"]),
            "own_spirit_gain": int(rec["own_spirit_gain"]), "their_spirit_change": int(rec["their_spirit_change"]),
            "missed_spirit_change": int(rec["missed_spirit_change"]), "pin_chance": int(rec["pin_chance"]),
            "link_slot": int(rec["link_slot"]), "part_used": rec["part_used"], "part_hit": rec["part_hit"],
            "part_damage": {k: int(rec[f"{k}_damage"]) for k in ("head", "body", "arm", "leg", "flying")},
            "strike_points": [int(rec["attack_with_joint"]), int(rec["connect_point_1"]), int(rec["connect_point_2"])],
            "dive_aim_joint": int(rec["attack_to_joint"]), "reaction_class": int(rec["strike_reaction_1"]),
            "special_reaction_index": int(rec["strike_reaction"]), "fly_target": int(rec["fly_target"]),
            "timing": ta,
        }
        if ta and ta["file"] != actor:
            raise ValueError(f"record {rid} timing file {ta['file']} != actor {actor}")

    # 3. Slot table.
    slots = {}
    for s in gs.SLOTS:
        sm = gs.slot_map()[s]
        ref_c = Counter(rec_of(v[s]) for v in reference.values() if s in v)
        play_c = Counter(rec_of(v[s]) for v in playable_slots.values() if s in v)
        named = lambda c: {f"{recs[k]['name']} (r{k})": n for k, n in sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))}  # noqa: E731
        slots[str(s)] = {"state": 97 if s in gs.STANDING_SLOTS else 98, "target": gs.SLOT_TARGET[s],
                         "category": sm["category"], "input": sm["input"], "conditions": sm["conditions"],
                         "stored_or_filled": sm["stored_or_filled"],
                         "reference_filled": sum(ref_c.values()), "playable_filled": sum(play_c.values()),
                         "reference_moves": named(ref_c), "playable_moves": named(play_c)}

    # 4. Reaction files.
    reactions = {}
    for f in (*gs.REACTIONS, *gs.DIVE_LYING):
        e, i = gs.engine()[f], ids.get(f)
        reactions[str(f)] = {"anvil_name": e["anvil_name"], "used_by": e["used_by"], "length": int(e["length_updates"]),
                             "end_code": int(e["end_code"]), "end_state": end_state(int(e["end_code"])),
                             "end_kind": end_kind(int(e["end_code"])),
                             "end_turn_deg": gs.r(-float(e["end_turn_units"]) * 360 / 4096 if e["end_turn_units"] else 0, 2),
                             "identity": i, "gap": None if i else "identity"}

    unnamed = {}
    for f in (12205, 12219, 12230, 12244):
        path = gs.glb_index()[f]
        extras = gs.glb_json_head(gs.ANIM / path)["animations"][0]["extras"]
        unnamed[str(f)] = {"path": path, "keyframes": extras["keyframes"], "played_half_frames": extras["played_half_frames"],
                           "catalog_id": (gs.catalog_entry(f) or {}).get("id"), "identity": ids.get(f),
                           "engine_row": f in gs.engine(), "move_timing_row": f in gs.timing_by_file()}

    # 5. Roster and the files a match would preload.
    playable_rows = [{"id": p["id"], "moveset_from": p["moveset_from"],
                      "slots": {str(s): rec_of(m) for s, m in sorted(playable_slots[p["id"]].items())}} for p in play]
    size = lambda f: (gs.ANIM / ids[f]["path"]).stat().st_size  # noqa: E731
    actor_of = {rid: r_["actor_file"] for rid, r_ in every_record.items()}
    per_wrestler = {}
    for p in play:
        files = {actor_of[rec_of(m)] for m in playable_slots[p["id"]].values()}
        per_wrestler[p["id"]] = {"files": len(files), "kib": gs.r(sum(size(f) for f in files) / 1024, 1)}
    all_play = {actor_of[rec_of(m)] for v in playable_slots.values() for m in v.values()}
    worst = sorted(per_wrestler.items(), key=lambda kv: (-kv[1]["kib"], kv[0]))[:2]
    preload = {"per_wrestler": per_wrestler, "reaction_files": {"files": 6, "kib": gs.r(sum(size(f) for f in gs.REACTIONS) / 1024, 1)},
               "all_playable": {"files": len(all_play), "kib": gs.r(sum(size(f) for f in all_play) / 1024, 1)},
               "worst_pair_kib": gs.r(sum(v["kib"] for _, v in worst), 1), "worst_pair": [k for k, _ in worst]}

    # 6. Miss Spirit census: strikes that the hit rules of nm-strike-hits.csv cover vs the ground family.
    miss = Counter((row["family_inferred"], int(row["missed_spirit_change_+0x18 (dive miss)"])) for row in gs.read_csv("nm-strike-hits.csv"))
    ground_miss = {str(c): dict(Counter(str(every_record[r_]["missed_spirit_change"]) for r_ in rg)) for c, rg in CATEGORY.items()}

    fam = every_record.values()
    facts = {
        "counts": {"reference_wrestlers": len(reference), "playable": len(play), "family_records": len(every_record),
                   "reference_records_used": len(used_ref), "playable_records_used": len(used_play),
                   "costume_movesets_checked": len(by_costume), "costume_mismatches": mismatches,
                   "slots_filled_reference": {str(s): slots[str(s)]["reference_filled"] for s in gs.SLOTS},
                   "actor_gaps": [r_["record"] for r_ in fam if r_["actor_gap"]],
                   "receiver_rows_marked_opponent": [r_["record"] for r_ in fam if r_["receiver_opponent_clip"]],
                   "receiver_identity_gaps": [r_["receiver_file"] for r_ in fam if not r_["receiver_identity"]],
                   "receiver_is_actor_plus_one": all(r_["receiver_file"] == r_["actor_file"] + 1 for r_ in fam),
                   "flags": dict(Counter(r_["flags_hex"] for r_ in fam)),
                   "link_slots": dict(Counter(str(r_["link_slot"]) for r_ in fam)),
                   "reaction_fields": dict(Counter(f"{r_['reaction_class']}/{r_['special_reaction_index']}" for r_ in fam)),
                   "location_codes": dict(Counter(str(r_["timing"]["location_code"]) for r_ in fam)),
                   "end_codes": dict(sorted(Counter(str(r_["timing"]["end_code"]) for r_ in fam).items())),
                   "end_codes_by_category": {str(c): dict(sorted(Counter(str(every_record[r_]["timing"]["end_code"]) for r_ in rg).items()))
                                             for c, rg in CATEGORY.items()}},
        "slots": slots, "records": {str(k): v for k, v in every_record.items()}, "reactions": reactions,
        "unnamed_sitting_reactions": unnamed,
        "sitting_reactions_named": {str(f): {"engine": gs.engine()[f]["anvil_name"], "used_by": gs.engine()[f]["used_by"],
                                             "length": int(gs.engine()[f]["length_updates"]), "end_code": int(gs.engine()[f]["end_code"]),
                                             "identity": ids.get(f)} for f in (12204, 12218, 12229, 12243)},
        "playable": playable_rows,
        "reference_slots": {wid: {str(s): rec_of(m) for s, m in sorted(v.items())} for wid, v in reference.items()},
        "preload": preload,
        "miss_spirit": {"ordinary_strike_families": {f"{k[0]} | {k[1]}": n for k, n in sorted(miss.items())},
                        "ground_by_category": ground_miss},
        "states": {str(s): {k: gs.states()[s][k] for k in ("handler", "label", "role", "multi_step", "accepts_input", "entered_from",
                                                         "leaves_to", "timing_rule", "tag", "static_setter_targets",
                                                         "sample_animations", "notes")}
                   for s in STATE_IDS if s in gs.states()},
        "code": code_facts(),
    }
    gs.write_json(out / "facts.json", facts)
    c = facts["counts"]
    print(f"facts: {c['reference_wrestlers']} reference + {c['playable']} playable, {c['family_records']} family records "
          f"({c['reference_records_used']} used), actor gaps {c['actor_gaps']}, receiver identity gaps {c['receiver_identity_gaps']}, "
          f"costume mismatches {len(mismatches)}")


if __name__ == "__main__":
    main()
