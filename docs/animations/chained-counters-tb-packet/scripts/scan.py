"""GLB census and family inventories for the 91/92, 93/94, 95/96, 102/103, 136/137 and 208/209 packet.

    python3 -I -B scan.py <work_dir>        -> <work_dir>/scan.json

* census: every animation GLB's embedded `asset.extras.animation_file` (missing / duplicate ids);
* whip (91/92): slots 86-95 of the 64 reference wrestlers (first costume) and the 23 Production Singles wrestlers,
  every master's record, files, GLB paths (embedded id re-read per file), catalog entry, file-map row, placement and
  timing; the catch records' receiver fields; the unused whip-reversal masters;
* turnbuckle (136/137): slots 141/142, same fields;
* chained (93-96): the link records with playable owners and the 73-80 / 159-162 slots they chain into;
* strike counter (102/103): slot 107 fill, slots 108/109 masters, and a name search for any other candidate clip;
* cage (208/209): every cage clip and any cage arena or match type in VPG data.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ct_common as ct  # noqa: E402

WHIP_CATCH = (86, 88, 90, 92, 94)
WHIP_SLOTS = tuple(range(86, 96))


def file_info(fid: int | None) -> dict | None:
    if fid is None:
        return None
    rel = ct.glb_index().get(fid)
    entry = ct.catalog_entry(fid)
    tm = ct.timing(fid)
    return {
        "file": fid, "glb": rel, "embedded_id_ok": rel is not None and ct.embedded_id(rel) == fid,
        "catalog_id": entry["id"] if entry else None, "role": entry.get("role") if entry else None,
        "pair": (entry.get("pair") or {}).get("target_id") or (entry.get("pair") or {}).get("actor_id") if entry else None,
        "samples": entry["samples"] if entry else None,
        "file_map": ct.file_map().get(fid), "placement": ct.catalog_placement(fid),
        "timing": tm,
    }


def master_info(mid: int) -> dict:
    a, b = ct.master_files(mid)
    rec = int(ct.masters()[mid]["damage_record"])
    row = ct.records()[rec]
    return {"master": mid, "record": rec, "name": row["name"], "link": int(row["link_slot"] or 0),
            "flags": row["flags_set"], "actor": file_info(a), "receiver": file_info(b)}


def owners(slots, wrestlers) -> dict[int, dict[int, list[str]]]:
    """slot -> master -> wrestler ids."""
    out: dict[int, dict[int, list[str]]] = {}
    for wid in wrestlers:
        ms = ct.movesets()[wid]
        for s in slots:
            v = ms.get(s)
            if v:
                out.setdefault(s, {}).setdefault(v["master"], []).append(wid)
    return out


def family(slots) -> dict:
    ref = sorted(ct.movesets())
    play = [p["moveset"] for p in ct.playable()]
    play_ids = {p["moveset"]: [q["id"] for q in ct.playable() if q["moveset"] == p["moveset"]] for p in ct.playable()}
    o64, o23 = owners(slots, ref), owners(slots, sorted(set(play)))
    out = {}
    for s in slots:
        rows = []
        for mid, ws in sorted(o64.get(s, {}).items(), key=lambda kv: (-len(kv[1]), kv[0])):
            info = master_info(mid)
            info["owners_64"] = len(ws)
            info["reference_wrestler_ids"] = ws
            info["owners_playable"] = sorted({i for w in o23.get(s, {}).get(mid, []) for i in play_ids[w]})
            rows.append(info)
        out[str(s)] = {"filled_64": sum(len(v) for v in o64.get(s, {}).values()), "masters": rows,
                       "filled_playable_movesets": sum(len(v) for v in o23.get(s, {}).values())}
    return out


def catch_receiver_fields(whip: dict) -> list[dict]:
    """A catch record's receiver file belongs to another record (neighbour file), so the catch is actor-only."""
    refs: dict[int, list] = {}
    for mid, row in ct.masters().items():
        for role, key in (("actor", "attacker_anim_file"), ("receiver", "receiver_anim_file")):
            if row[key]:
                refs.setdefault(int(row[key]), []).append((role, mid, int(row["damage_record"])))
    out = []
    for s in WHIP_CATCH:
        for m in whip[str(s)]["masters"]:
            rf = m["receiver"]["file"] if m["receiver"] else None
            others = sorted({(role, rec) for role, mid, rec in refs.get(rf, []) if rec != m["record"]})
            entry = ct.catalog_entry(rf) if rf else None
            out.append({"slot": s, "master": m["master"], "record": m["record"], "actor": m["actor"]["file"], "receiver_field": rf,
                        "receiver_field_glb": m["receiver"]["glb"] if m["receiver"] else None,
                        "receiver_field_catalog_role": entry.get("role") if entry else None,
                        "receiver_field_used_by_other_records": [{"role": role, "record": rec} for role, rec in others],
                        "actor_only": bool(others) or (entry or {}).get("role") == "actor"})
    return out


def unused_whip_masters() -> list[dict]:
    """Masters base+4 / base+6 of every whip catch master (the loader derives only +2: 0x8014DD34 {86..94, -1, 2})."""
    used = {m for ms in ct.movesets().values() for m in (v["master"] for v in ms.values())}
    bases = sorted({ct.movesets()[w][s]["master"] for w in ct.movesets() for s in WHIP_CATCH if s in ct.movesets()[w]})
    out = []
    for b in bases:
        for k in (4, 6):
            mid = b + k
            if mid in ct.masters() and mid not in used:
                out.append(master_info(mid) | {"base_master": b})
    return out


def chained(facts: dict) -> dict:
    """Link records with playable owners, and the 73-80 / 81 / 85 / 70 / 159-162 slots of every playable moveset."""
    play = sorted({p["moveset"] for p in ct.playable()})
    rows = [l for l in facts["links"] if l["owners_playable"]]
    targets = {}
    for wid in play:
        ms = ct.movesets()[wid]
        t = {}
        for s in (70, 73, 74, 75, 76, 77, 78, 79, 80, 81, 84, 85, 159, 160, 161, 162):
            v = ms.get(s)
            if v:
                info = master_info(v["master"])
                t[str(s)] = {"master": v["master"], "record": v["record"], "name": info["name"],
                             "actor": info["actor"]["file"], "receiver": info["receiver"]["file"],
                             "works_on_giant": "works_on_a_giant" in info["flags"], "reversible": "reversible" in info["flags"],
                             "placement": info["receiver"]["placement"], "file_map": bool(info["actor"]["file_map"] and info["receiver"]["file_map"])}
        targets[wid] = t
    return {"link_records": rows, "playable_targets": targets,
            "giants_playable": [p["id"] for p in ct.playable() if ct.weight_class(p["moveset"]).startswith("giant")]}


def strike_counter() -> dict:
    s107 = sum(1 for ms in ct.movesets().values() if 107 in ms)
    fam = family((108, 109))
    rx = re.compile(r"(strike.*counter.*(turnbuckle|corner))|((turnbuckle|corner).*strike.*counter)|counter.*turnbuckle|turnbuckle.*counter")
    hits = sorted({rel for rel in ct.glb_index().values() if rx.search(rel)})
    return {"slot_107_filled_64": s107, "slot_108_109": fam, "name_search_hits": hits,
            "strike_states_from_reversals_md": [7, 8, 32, 34, 35, 38, 39, 191]}


def cage() -> dict:
    clips = []
    for fid, rel in sorted(ct.glb_index().items()):
        if rel.startswith("shared/cage/") or "cage" in rel:
            e = ct.catalog_entry(fid)
            clips.append({"file": fid, "glb": rel, "embedded_id_ok": ct.embedded_id(rel) == fid,
                          "name": e["name"] if e else None, "samples": e["samples"] if e else None,
                          "placement": ct.catalog_placement(fid),
                          "file_map": ct.file_map().get(fid), "engine_csv": fid in ct.engine_rows(),
                          "timing_csv": fid in ct.timing_rows()})
    arenas = sorted(p.name for p in (ct.REPO / "data/environments/arenas").glob("*.json"))
    cage_arenas = [a for a in arenas if "cage" in (ct.REPO / "data/environments/arenas" / a).read_text().lower()]
    src_hits = sorted({str(p.relative_to(ct.REPO)) for p in (ct.REPO / "src").rglob("*.ts")
                       if re.search(r"(?i)\bcage\b", p.read_text())})
    return {"clips": clips, "arenas": arenas, "arenas_mentioning_cage": cage_arenas, "src_files_mentioning_cage": src_hits}


def main() -> None:
    work = Path(sys.argv[1])
    facts = ct.read_json(work / "facts.json")
    census = ct.glb_census()
    whip = family(WHIP_SLOTS)
    tb = family((141, 142))
    data = {
        "census": {"glbs": len(census["index"]) + len(census["missing"]), "with_id": len(census["index"]),
                   "missing_id": census["missing"], "duplicate_ids": {str(k): v for k, v in census["duplicates"].items()}},
        "playable": ct.playable(),
        "whip": whip,
        "whip_catch_receiver_fields": catch_receiver_fields(whip),
        "whip_unused_reversal_masters": unused_whip_masters(),
        "whip_folder_files": len([1 for rel in ct.glb_index().values() if rel.startswith("moves/irish-whip/grapples/")]),
        "turnbuckle_counter": tb,
        "chained": chained(facts),
        "strike_counter": strike_counter(),
        "cage": cage(),
    }
    ct.write_json(work / "scan.json", data)
    distinct = {m["master"] for s in WHIP_SLOTS for m in whip[str(s)]["masters"] if m["owners_playable"]}
    print(f"scan: {data['census']['with_id']} GLBs with id ({len(census['missing'])} missing); whip masters used by playable "
          f"{len(distinct)}; turnbuckle masters {[m['master'] for s in ('141', '142') for m in tb[s]['masters']]}; "
          f"cage clips {len(data['cage']['clips'])}")


if __name__ == "__main__":
    main()
