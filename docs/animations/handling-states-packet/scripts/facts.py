"""Reference-data inventory for the handling states 58/59, 60/61 and 89/90 (pure Python, read-only).

    python3 -I docs/animations/handling-states-packet/scripts/facts.py <out_dir>

* Every move record whose flags carry 0x0800 (to_the_ropes) or 0x1000 (to_a_corner), with its decoded flags, damage
  fields, both timing rows, its masters (nm-master-moves.csv) and the move family (master + 1 continuation,
  master + 2k reversal variants).
* Every slot assignment of those records in nm-resolved-movesets.csv, joined to the 64 reference wrestlers of
  _all-wrestlers.json (costume index -> wrestler) and to the 23 playable Production Singles wrestlers
  (src/data/combat/singlesRoster.ts SINGLES_INVENTORY, read as text; AKI Man borrows Steve Austin's moveset).
* The reversal variants each carry slot derives (slot + k, master + 2k) and the slot-287 outside substitute.
* The source rows of states 58-61, 85/86, 89/90, 23/24 and the slot-map rows of every carry slot.
Writes facts.json in out_dir.
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
NM = REPO / "data" / "reference" / "no-mercy"
CARRY_MASK = 0x0800 | 0x1000
STATES = ["1", "23", "24", "53", "54", "55", "58", "59", "60", "61", "62", "63", "81", "82", "85", "86", "89", "90",
          "127", "128", "129", "130", "151", "152"]


def rows(name):
    with open(NM / name, newline="") as fh:
        return list(csv.DictReader(fh))


def playable():
    text = (REPO / "src/data/combat/singlesRoster.ts").read_text()
    block = text[text.index("SINGLES_INVENTORY"):text.index("].map(entry")]
    out = []
    for m in re.finditer(r'\{ id: "([^"]+)"[^}]*?\}', block):
        donor = re.search(r'movesetDonor: "([^"]+)"', m.group(0))
        out.append({"id": m.group(1), "moveset_from": donor.group(1) if donor else m.group(1)})
    return out


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    records = {r["record_index"]: r for r in rows("nm-move-data.csv")}
    masters = rows("nm-master-moves.csv")
    by_master = {int(m["master_id"]): m for m in masters}
    timing = defaultdict(list)
    for t in rows("nm-move-timing.csv"):
        timing[t["record_index"]].append(t)
    wrestlers = json.loads((NM / "_all-wrestlers.json").read_text())["wrestlers"]
    costume = {c: w["id"] for w in wrestlers for c in w["costumeIndices"]}
    slot_map = {r["slot"]: r for r in rows("nm-slot-map.csv")}

    carry_records = sorted((r for r in records.values() if int(r["flags_hex"], 16) & CARRY_MASK),
                           key=lambda r: int(r["record_index"]))
    rec_out = []
    for r in carry_records:
        f = int(r["flags_hex"], 16)
        rec_out.append({
            "record": int(r["record_index"]), "aki_key": r["aki_key"], "name": r["name"],
            "files": [int(r["attacker_anim_file"]), int(r["receiver_anim_file"])],
            "flags_hex": r["flags_hex"], "flags": r["flags_set"].split(";"),
            "mask": {"to_the_ropes_0x0800": bool(f & 0x0800), "to_a_corner_0x1000": bool(f & 0x1000)},
            "masters": [int(m["master_id"]) for m in masters if m["damage_record"] == r["record_index"]],
            "damage": {k: r[k] for k in ("base_damage", "special_damage", "knockout_chance", "bleed_chance",
                                          "own_spirit_gain", "their_spirit_change", "missed_spirit_change",
                                          "pin_chance", "link_slot", "part_used", "part_hit", "head_damage",
                                          "body_damage", "arm_damage", "leg_damage", "flying_damage",
                                          "strike_reaction", "fly_target")},
            "timing": [{k: t[k] for k in ("role", "anim_file", "anvil_anim_name", "length_half_frames", "end_code",
                                          "end_state_if_record_lets_it_pick", "end_angle_deg", "repeat_flag",
                                          "location_after_t0_low", "t0_high", "t9_reversal_frame_effective",
                                          "t7_reversal_begin", "t8_first_vulnerable", "t10_breakaway_frame",
                                          "t11_motion_effect_frame", "t12_motion_effect_value",
                                          "t16_location_switch_or_table_break_frame", "toki1_hex")}
                       for t in timing[r["record_index"]]],
        })
    carry_ids = {str(r["record"]) for r in rec_out}

    # Families: base master, continuation (+1) and reversal variants (+2k) that exist in the master table.
    families = []
    for base in sorted({m for r in rec_out for m in r["masters"] if m % 10 == 0}):
        fam = []
        for m in range(base, base + 10):
            if m in by_master:
                rr = records[by_master[m]["damage_record"]]
                fam.append({"master": m, "offset": m - base, "record": int(rr["record_index"]), "name": rr["name"],
                            "files": [int(by_master[m]["attacker_anim_file"]), int(by_master[m]["receiver_anim_file"])],
                            "flags_hex": rr["flags_hex"], "base_damage": int(rr["base_damage"])})
        families.append({"base_master": base, "members": fam})

    resolved = rows("nm-resolved-movesets.csv")
    per_costume = defaultdict(dict)
    for r in resolved:
        per_costume[int(r["wrestler_id"])][int(r["slot"])] = r
    assignments = {}
    for r in resolved:
        if r["damage_record"] not in carry_ids:
            continue
        c = int(r["wrestler_id"])
        key = (costume[c], int(r["slot"]))
        a = assignments.setdefault(key, {"wrestler": costume[c], "slot": int(r["slot"]), "master": int(r["master_id"]),
                                         "record": int(r["damage_record"]), "filled_by": r["filled_by"],
                                         "costumes": []})
        a["costumes"].append(c)
    # Join each stored base slot with its continuation and derived reversal variants.
    for a in assignments.values():
        c = a["costumes"][0]
        slots = per_costume[c]
        if a["filled_by"] == "stored":
            # Continuations are allocated in ascending source-slot order (MOVE-SYSTEM §4.2), so the n-th stored slot of
            # a master owns the n-th continuation slot holding master + 1.
            same = sorted(s for s, r in slots.items() if s <= 291 and r["filled_by"] == "stored"
                          and int(r["master_id"]) == a["master"])
            cont = sorted(s for s, r in slots.items() if s >= 292 and int(r["master_id"]) == a["master"] + 1)
            a["continuation_slots"] = [cont[same.index(a["slot"])]] if len(cont) == len(same) else cont
            a["reversal_variants"] = [
                {"slot": s, "master": int(slots[s]["master_id"]), "record": int(slots[s]["damage_record"]),
                 "files": [int(by_master[int(slots[s]["master_id"])]["attacker_anim_file"]),
                           int(by_master[int(slots[s]["master_id"])]["receiver_anim_file"])]}
                for s in range(a["slot"] + 1, a["slot"] + 5)
                if s in slots and slots[s]["filled_by"] == "derived" and int(slots[s]["master_id"]) - a["master"] in (2, 4, 6, 8)]
            sub = slots.get(287)
            a["outside_substitute_287"] = None if sub is None else {"master": int(sub["master_id"]),
                                                                     "record": int(sub["damage_record"])}
            a["slot_category"] = slot_map.get(str(a["slot"]), {}).get("category")
    inv = sorted(assignments.values(), key=lambda a: (a["record"], a["wrestler"], a["slot"]))
    play = playable()
    play_ids = {p["moveset_from"] for p in play}
    playable_hits = []
    for p in play:
        for a in inv:
            if a["wrestler"] == p["moveset_from"]:
                playable_hits.append({"playable": p["id"], "moveset_from": p["moveset_from"], "slot": a["slot"],
                                      "master": a["master"], "record": a["record"], "filled_by": a["filled_by"]})
    base_rows = [a for a in inv if a["filled_by"] == "stored"]
    summary = {
        "carry_records": len(rec_out), "base_records": sum(1 for r in rec_out if r["masters"] and r["masters"][0] % 10 == 0),
        "slot_assignments": len(inv), "stored_assignments": len(base_rows),
        "continuation_assignments": sum(1 for a in inv if a["filled_by"] == "continuation"),
        "reference_wrestlers_with_a_carry": len({a["wrestler"] for a in inv}),
        "reference_wrestlers": len(wrestlers), "costumes": len(per_costume),
        "playable_wrestlers": len(play), "playable_with_a_carry": sorted({h["playable"] for h in playable_hits}),
        "records_with_0x1000": sorted(r["record"] for r in rec_out if r["mask"]["to_a_corner_0x1000"]),
        "records_with_0x0800": sorted(r["record"] for r in rec_out if r["mask"]["to_the_ropes_0x0800"]),
        "unassigned_records": sorted(r["record"] for r in rec_out if r["record"] not in {a["record"] for a in inv}),
        "base_assignments_by_record": {str(rec): sorted(f"{a['wrestler']}:{a['slot']}" for a in base_rows if a["record"] == rec)
                                       for rec in sorted({a["record"] for a in base_rows})},
    }
    states = {r["state_id"]: r for r in rows("nm-player-states.csv") if r["state_id"] in STATES}
    slots = {s: slot_map[s] for s in sorted({str(a["slot"]) for a in base_rows} | {"287", "118", "119", "123"}, key=int)
             if s in slot_map}
    result = {"summary": summary, "records": rec_out, "families": families, "assignments": inv,
              "playable_roster": play, "playable_hits": playable_hits, "states": states, "slot_map": slots,
              "playable_ids_checked": sorted(play_ids)}
    (out / "facts.json").write_text(json.dumps(result, indent=1))
    s = summary
    print(f"facts: {s['carry_records']} carry records, {s['slot_assignments']} slot assignments "
          f"({s['stored_assignments']} stored + {s['continuation_assignments']} continuation) on "
          f"{s['reference_wrestlers_with_a_carry']}/{s['reference_wrestlers']} reference wrestlers; playable with a "
          f"carry: {len(s['playable_with_a_carry'])}/{s['playable_wrestlers']} {s['playable_with_a_carry']}; "
          f"0x1000 records {s['records_with_0x1000']}; unassigned {s['unassigned_records']}")


if __name__ == "__main__":
    main()
