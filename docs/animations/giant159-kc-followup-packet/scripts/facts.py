"""Source and catalog facts for the giant-159 / kick-catch follow-up packet (pure Python, read-only).

    python3 -I -B facts.py <work_dir>

* Records 747-750 (giant fallbacks 159-162): files, flags, timing rows, catalog entries and placements; which
  defender reversal styles turn 159 into 160 (from the runtime probe's `variantsByStyle`).
* The five records that link to slot 183 (861, 1688, 2061, 2064, 2095): files, timing, receiver placement, every
  owning reference wrestler (64, nm-resolved-movesets.csv first costume) and playable Singles wrestler (23,
  singlesRoster.ts, AKI Man borrows Austin's moveset) with the slot that holds it, and each owner's slot-183 master.
* The strike-counter records (slots 180-185 and odd 187-203 across all 64 wrestlers), the sibling pool of measure.py.
* The five KC-D4 follow-ups: catalog placement and slot uses.
Writes facts.json in work_dir.
"""
from __future__ import annotations

import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import common as c  # noqa: E402

LINK_RECORDS = (861, 1688, 2061, 2064, 2095)
COUNTER_SLOTS = (180, 181, 182, 183, 184, 185, 187, 189, 191, 193, 195, 197, 199, 201, 203)
KC_MASTERS = (5460, 5470, 5480, 5550, 5560)


def record_row(rec: int) -> dict:
    d = c.records()[rec]
    a, r_ = int(d["attacker_anim_file"]), int(d["receiver_anim_file"])
    out = {"record": rec, "name": d["name"], "files": [a, r_], "link_slot": int(d["link_slot"]), "flags": d["flags_set"],
           "timing": {}}
    for role, f in (("actor", a), ("receiver", r_)):
        t = c.timing_rows().get(f)
        out["timing"][role] = None if t is None else {k: t[k] for k in (
            "anvil_anim_name", "length_half_frames", "end_code", "end_state_if_record_lets_it_pick", "end_angle_deg",
            "t9_reversal_frame_effective", "location_after_t0_low")}
        try:
            e = c.entry(f)
            out[f"{role}_catalog"] = {"id": e["id"], "path": e["path"], "played_half_frames": e.get("played_half_frames"),
                                      "placement": e.get("placement")}
        except KeyError:
            out[f"{role}_catalog"] = None
    return out


def main() -> None:
    w = Path(sys.argv[1])
    probe = c.read_json(w / "placement_scan.json")
    play = c.playable()
    slots = c.resolved_slots()
    donors = defaultdict(list)
    for p in play:
        donors[p["moveset_from"]].append(p["id"])

    giants = {r: record_row(r) for r in (747, 748, 749, 750)}
    styles = {}
    for wr in probe["wrestlers"]:
        row = next((r for r in wr["rows"] if r["slot"] == 159 and r.get("variantsByStyle")), None)
        if row:
            styles[wr["id"]] = row["variantsByStyle"]
    giant_variant_styles = {
        "variant_by_style_159": sorted({tuple(v) for v in styles.values()}),
        "giant_defenders": [{"id": x["id"], "reversalStyle": x["reversalStyle"]} for x in probe["wrestlers"]
                            if x["weightClass"] == c.GIANT],
    }

    link = {}
    for rec in LINK_RECORDS:
        row = record_row(rec)
        owners, targets = [], defaultdict(lambda: {"owners": []})
        for wid, sl in sorted(slots.items()):
            for slot, (master, r_, filled) in sorted(sl.items()):
                if r_ != rec:
                    continue
                t183 = sl.get(183)
                owners.append({"wrestler": wid, "slot": slot, "master": master, "filled_by": filled,
                               "playable_as": donors.get(wid, []), "slot183_master": t183[0] if t183 else None})
                if t183:
                    m = c.masters()[t183[0]]
                    tg = targets[str(t183[0])]
                    tg["name"] = c.records()[t183[1]]["name"]
                    tg["record"] = t183[1]
                    tg["files"] = [int(m["attacker_anim_file"]), int(m["receiver_anim_file"])]
                    tg["owners"].append(wid)
        row["owners"] = owners
        row["playable_owners"] = sorted({p for o in owners for p in o["playable_as"]})
        row["targets_183"] = {k: dict(v) for k, v in targets.items()}
        link[str(rec)] = row

    sc_records = {}
    for wid, sl in slots.items():
        for slot in COUNTER_SLOTS:
            if slot in sl:
                master, rec, _ = sl[slot]
                m = c.masters()[master]
                sc_records.setdefault(rec, {"record": rec, "name": c.records()[rec]["name"],
                                            "files": [int(m["attacker_anim_file"]), int(m["receiver_anim_file"])],
                                            "slots": set()})["slots"].add(slot)
    sc = [{**v, "slots": sorted(v["slots"])} for _, v in sorted(sc_records.items())]

    kc = {}
    for master in KC_MASTERS:
        m = c.masters()[master]
        rec = int(m["damage_record"])
        uses = sorted({(wid, s) for wid, sl in slots.items() for s, (mm, _, _) in sl.items() if mm == master})
        kc[str(master)] = {**record_row(rec), "master": master,
                           "slots": sorted({s for _, s in uses}),
                           "reference_owners": sorted({wid for wid, _ in uses}),
                           "playable_owners": sorted({p for wid, _ in uses for p in donors.get(wid, [])})}

    c.write_json(w / "facts.json", {"giant_records": giants, "giant_variant_styles": giant_variant_styles,
                                    "link_records": link, "strike_counter_records": sc, "kc_moves": kc,
                                    "playable": play})
    print(f"facts: link-183 owners {[len(link[str(r)]['owners']) for r in LINK_RECORDS]} (playable "
          f"{[len(link[str(r)]['playable_owners']) for r in LINK_RECORDS]}), {len(sc)} strike-counter records")


if __name__ == "__main__":
    main()
