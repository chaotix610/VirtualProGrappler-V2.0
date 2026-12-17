"""Ground-grapple slot enumeration, identity/timing audit and CPU certificate replica (pure Python, read-only).

    python3 -I -B docs/animations/ground-grapples-packet/scripts/enumerate.py <work_dir>

* Resolves all 64 reference movesets (_all-wrestlers.json) exactly like src/data/combat/movesets.ts and joins the
  23 playable Production Singles wrestlers (singlesRoster.ts SINGLES_INVENTORY; AKI Man borrows Steve Austin's).
* For the ground specials 155-158, the regular ground slots 236/238/240/242/244/246/248/250 and the eight fixed
  ground reversals 237-251, lists every master with its record, flags, ending (moveEndings.attackEnding), actor/
  receiver files, hold or pin continuation (the slot >= 292 the moveset allocates), identity and timing gaps
  (animations.ts clipGap), catalog placement status on every receiver file, and who uses it.
* Reference-roster coverage of the playable set, unused ground clips, and the HANDOFF identity-gap cross-check.
* CPU certificate replica (matchBootstrap.ts buildHostCapabilityCertificate certifyGroundAttack + the base/special
  rule) per playable wrestler, now and under a "receiver placement likely" rule.
Writes enum.json in work_dir.
"""
from __future__ import annotations

import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gg_common as g  # noqa: E402

PIN_COVER_FILES = (12258, 12259, 12260, 12261, 12262, 12263)


def file_audit(fid: int) -> dict:
    e = g.catalog_entry(fid)
    t = g.timing_summary(fid)
    return {"file": fid, "identity_gap": g.clip_gap(fid) == "identity", "timing_gap": g.clip_gap(fid) == "timing",
            "catalog_id": e["id"] if e else None, "path": e["path"] if e else (g.embedded_paths().get(fid) or [None])[0],
            "embedded_paths": g.embedded_paths().get(fid, []), "placement_status": g.placement_status(fid),
            "placement": (e or {}).get("placement"), "played_half_frames": (e or {}).get("played_half_frames"),
            "timing": t, "identical_to": [x["id"] for x in (e or {}).get("identical_to") or []]}


def certify(slots: dict, atk: dict, reviewed_rule) -> tuple[bool, str]:
    """certifyGroundAttack + groundGrappleClips; reviewed_rule(actor, receiver) decides a reviewed pair."""
    rec = atk["record"]
    flags = int(rec["flags_hex"], 16)
    if flags & 0x1800:
        return False, "carry flag"
    a, r = atk["master"]["actorFile"], atk["master"]["receiverFile"]
    if not reviewed_rule(a, r):
        return False, "opener not reviewed"
    for f in (a, r):
        t = g.timing_summary(f) or {}
        if t.get("location_code") not in (None, 0, 1, 2, 3, 4):
            return False, "unsafe location"
    end = g.ending(slots, atk)
    if end["kind"] == "release":
        ok = all(s in (1, 24, 48, 49, 50, 51) for s in end["states"])
        return ok, "release" if ok else f"unsupported end {end['states']}"
    if end["kind"] == "pin":
        if not end.get("continuation"):
            return True, "pin cover (preloaded 12258-12263)"
        c = end["continuation"]["master"]
        return (reviewed_rule(c["actorFile"], c["receiverFile"]),
                "pin continuation" if reviewed_rule(c["actorFile"], c["receiverFile"]) else "pin continuation unreviewed")
    if end["kind"] == "hold":
        c = end["continuation"]["master"]
        if not reviewed_rule(c["actorFile"], c["receiverFile"]):
            return False, "hold continuation unreviewed"
        if end["pin_type"]:
            return True, "pin-type hold"
        return True, "submission"
    return False, end["kind"]


def certificate(slots: dict, reviewed_rule) -> dict:
    out = {}
    for sitting in (False, True):
        for at_head in (False, True):
            for face_down in (False, True):
                base = 236 + (8 if sitting else 0) + (0 if at_head else 4) + (2 if face_down else 0)
                atk = g.attack(slots, base)
                if not atk:
                    out[str(base)] = {"certified": False, "why": "empty"}
                    continue
                ok, why = certify(slots, atk, reviewed_rule)
                if ok and not sitting:
                    sp = 155 + (0 if at_head else 2) + (1 if face_down else 0)
                    satk = g.attack(slots, sp)
                    if slots.get(sp) and satk:
                        sok, swhy = certify(slots, satk, reviewed_rule)
                        if not sok:
                            ok, why = False, f"special {sp} not certified ({swhy})"
                out[str(base)] = {"certified": ok, "why": why}
    return out


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    W = {w["id"]: w for w in g.wrestlers()}
    res = {wid: g.resolve_moveset(wid, w["moveset"]["slots"]) for wid, w in W.items()}
    play = g.playable()

    # Cross-check against nm-resolved-movesets.csv (first costume of each wrestler).
    csv_rows = defaultdict(dict)
    for row in g.read_csv("nm-resolved-movesets.csv"):
        csv_rows[int(row["wrestler_id"])][int(row["slot"])] = int(row["master_id"])
    mismatches = []
    for wid, w in W.items():
        first = csv_rows.get(w["costumeIndices"][0], {})
        for s in g.ALL_SLOTS:
            mine = (res[wid].get(s) or {}).get("master")
            if mine != first.get(s):
                mismatches.append({"wrestler": wid, "slot": s, "engine_replica": mine, "csv": first.get(s)})

    # Every master used in the 20 ground slots, with continuation.
    moves: dict[int, dict] = {}
    per_wrestler = {}
    for wid, slots in res.items():
        row = {}
        for s in g.ALL_SLOTS:
            atk = g.attack(slots, s)
            if not atk:
                row[str(s)] = None
                continue
            mid = atk["master"]["id"]
            row[str(s)] = mid
            m = moves.setdefault(mid, {"master": mid, "slots": set(), "ref_wrestlers": set(), "playable": set(),
                                       "special_slots": set(), "regular_slots": set()})
            m["slots"].add(s)
            m["ref_wrestlers"].add(wid)
            (m["special_slots"] if s in (155, 156, 157, 158) else m["regular_slots"]).add(s)
            if "end" not in m:
                end = g.ending(slots, atk)
                m["end"] = end
                m["atk"] = atk
        per_wrestler[wid] = row
    for p in play:
        for s, mid in per_wrestler[p["moveset_from"]].items():
            if mid is not None:
                moves[mid]["playable"].add(p["id"])

    rows = []
    for mid, m in sorted(moves.items(), key=lambda kv: (min(kv[1]["slots"]), kv[0])):
        atk, end = m["atk"], m["end"]
        rec = atk["record"]
        a, r = atk["master"]["actorFile"], atk["master"]["receiverFile"]
        cont = end.get("continuation")
        slot = min(m["slots"])
        end_out = {k: v for k, v in end.items() if k != "continuation"}
        row = {
            "master": mid, "record": int(rec["record_index"]), "name": g.catalog_entry(a)["name"] if g.catalog_entry(a)
            else rec["name"], "record_name": rec["name"], "flags_hex": rec["flags_hex"], "flags": rec["flags_set"],
            "link_slot": int(rec["link_slot"]), "slots": sorted(m["slots"]),
            "approach": {"end": g.SLOT_POSTURE[slot][0], "posture": g.SLOT_POSTURE[slot][1]},
            "family": "reversal" if slot in g.REVERSAL_SLOTS else "special" if slot in g.SPECIAL_BASE else "regular",
            "special_only": bool(m["special_slots"]) and not m["regular_slots"],
            "ending": end_out, "actor": file_audit(a), "receiver": file_audit(r),
            "reviewed_opener": g.REVIEWED.get(r) == a,
            "continuation": None,
            "playable_wrestlers": sorted(m["playable"]), "reference_wrestlers": sorted(m["ref_wrestlers"]),
        }
        if cont:
            ca, cr = cont["master"]["actorFile"], cont["master"]["receiverFile"]
            row["continuation"] = {"master": cont["master"]["id"], "record": cont["master"]["record"],
                                   "slot": end["continuation_slot"], "actor": file_audit(ca), "receiver": file_audit(cr),
                                   "reviewed": g.REVIEWED.get(cr) == ca}
        rows.append(row)

    playable_rows = [x for x in rows if x["playable_wrestlers"]]
    reference_only = [x for x in rows if not x["playable_wrestlers"]]

    # Coverage of the reference roster's (wrestler, slot) assignments by the playable masters.
    playable_masters = {x["master"] for x in playable_rows}
    assigned = covered = 0
    full = []
    for wid, row in per_wrestler.items():
        ok = True
        for s, mid in row.items():
            if mid is None:
                continue
            assigned += 1
            if mid in playable_masters:
                covered += 1
            else:
                ok = False
        if ok:
            full.append(wid)
    stored_assigned = sum(1 for row in per_wrestler.values() for s, mid in row.items()
                          if mid is not None and int(s) not in g.REVERSAL_SLOTS)
    stored_covered = sum(1 for row in per_wrestler.values() for s, mid in row.items()
                         if mid is not None and int(s) not in g.REVERSAL_SLOTS and mid in playable_masters)

    # Unused ground clips: catalog moves/ground actor clips whose record no wrestler's ground slot reaches.
    used_records = set()
    for x in rows:
        used_records.add(x["record"])
        if x["continuation"]:
            used_records.add(x["continuation"]["record"])
    ground_actor = [e for e in g.catalog()["animations"] if e["path"].startswith("moves/ground/") and e["role"] == "actor"]
    unused = []
    for e in ground_actor:
        recs = [u["record"] for u in e.get("moves") or []]
        if not any(rr in used_records for rr in recs):
            unused.append({"id": e["id"], "records": recs, "path": e["path"]})
    used_outside = [e["id"] for e in ground_actor if any(rr in used_records for rr in (u["record"] for u in e.get("moves") or []))]

    # Files of the playable set and the HANDOFF identity gaps.
    files = set()
    for x in playable_rows:
        files |= {x["actor"]["file"], x["receiver"]["file"]}
        if x["continuation"]:
            files |= {x["continuation"]["actor"]["file"], x["continuation"]["receiver"]["file"]}
    all_files = set()
    for x in rows:
        all_files |= {x["actor"]["file"], x["receiver"]["file"]}
        if x["continuation"]:
            all_files |= {x["continuation"]["actor"]["file"], x["continuation"]["receiver"]["file"]}
    gaps = {"handoff_identity_gaps": list(g.HANDOFF_IDENTITY_GAPS),
            "in_playable_ground_set": sorted(set(g.HANDOFF_IDENTITY_GAPS) & files),
            "in_reference_ground_set": sorted(set(g.HANDOFF_IDENTITY_GAPS) & all_files),
            "playable_identity_gaps": sorted(f for f in files if g.clip_gap(f) == "identity"),
            "playable_timing_gaps": sorted(f for f in files if g.clip_gap(f) == "timing"),
            "reference_identity_gaps": sorted(f for f in all_files if g.clip_gap(f) == "identity"),
            "reference_timing_gaps": sorted(f for f in all_files if g.clip_gap(f) == "timing")}

    # Placement status census over the playable receiver files.
    census = defaultdict(list)
    for x in playable_rows:
        census[x["receiver"]["placement_status"]].append(x["receiver"]["file"])
        if x["continuation"]:
            census["continuation:" + x["continuation"]["receiver"]["placement_status"]].append(
                x["continuation"]["receiver"]["file"])

    # CPU certificates now (hard-coded reviewed pairs) and with every likely receiver accepted.
    now_rule = lambda a, r: g.REVIEWED.get(r) == a and not g.clip_gap(a) and not g.clip_gap(r)  # noqa: E731
    cert = {}
    for p in play:
        slots = res[p["moveset_from"]]
        cert[p["id"]] = certificate(slots, now_rule)

    playable_out = []
    for p in play:
        playable_out.append({**p, "slots": per_wrestler[p["moveset_from"]]})

    g.write_json(out / "enum.json", {
        "slots": list(g.ALL_SLOTS), "playable": playable_out, "reference_wrestlers": len(W),
        "moveset_replica_mismatches_vs_resolved_csv": mismatches,
        "moves": rows,
        "counts": {
            "reference_masters": len(rows), "playable_masters": len(playable_rows),
            "playable_openers_reviewed": sum(1 for x in playable_rows if x["reviewed_opener"]),
            "playable_with_continuation": sum(1 for x in playable_rows if x["continuation"]),
            "playable_continuations_reviewed": sum(1 for x in playable_rows if x["continuation"] and x["continuation"]["reviewed"]),
            "playable_special_only": sum(1 for x in playable_rows if x["special_only"]),
            "reference_only_masters": len(reference_only),
            "reference_assignments": assigned, "reference_assignments_covered": covered,
            "reference_stored_assignments": stored_assigned, "reference_stored_assignments_covered": stored_covered,
            "reference_wrestlers_fully_covered": len(full),
            "ground_actor_clips_in_catalog": len(ground_actor), "ground_actor_clips_reached": len(used_outside),
            "ground_actor_clips_unused": len(unused),
        },
        "reference_wrestlers_fully_covered": sorted(full),
        "reference_only": [{"master": x["master"], "name": x["name"], "slots": x["slots"],
                            "reference_wrestlers": x["reference_wrestlers"]} for x in reference_only],
        "unused_ground_actor_clips": unused,
        "gaps": gaps,
        "placement_census_playable": {k: sorted(v) for k, v in sorted(census.items())},
        "cpu_certificate_now": cert,
        "per_wrestler_slots": per_wrestler,
    })
    c = len(playable_rows)
    print(f"enumerate: {len(rows)} masters in slots 155-158/236-251 across 64 ({c} reached by the 23 playable), "
          f"{len(mismatches)} replica mismatches, coverage {covered}/{assigned}, {len(unused)} unused ground actor clips")


if __name__ == "__main__":
    main()
