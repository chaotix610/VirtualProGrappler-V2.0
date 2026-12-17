"""Scans every animation GLB and nm-engine-animations.csv for dive-hit, lying-hit, dodge and dive-landing clips.

    python3 -I -B docs/animations/dives-and-pins-packet/scripts/scan.py <work_dir>

* Reads the JSON chunk of all GLBs under assets/animations (embedded asset.extras.animation_file, animation name,
  sample count from the first sampler input), never the binary.
* nm-engine-animations.csv rows whose Anvil name or `used_by` mentions a lying hit, a dive-hit reaction, a dodge
  or a splash, and the GLB/catalog identity of each.
* For every dive record in facts.json (slots 256-281): the files after its actor file up to the next file a move
  record names (the record's receiver file and any unnamed / identical-to-known GLBs), with GLB path, catalog id,
  sample count and any timing-row names.
* GLB name keyword hits (lying, mat, splash, dodge, crouch, dive) outside moves/ for the record.
Writes scan.json in work_dir.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import dv_common as dv  # noqa: E402

KEYWORDS = re.compile(r"lying|laying|mat|splash|dodge|crouch|dive|flying|hit-while|other-reaction")
ENGINE_RX = re.compile(r"lying|dive|dodge|splash|99 |crouch|flat", re.I)


def glb_rows() -> list[dict]:
    rows = []
    for p in sorted(dv.ANIM.rglob("*.glb")):
        g = dv.glb_json_head(p)
        a = (g.get("animations") or [{}])[0]
        n = None
        if a.get("samplers"):
            n = g["accessors"][a["samplers"][0]["input"]]["count"]
        rows.append({"path": str(p.relative_to(dv.ANIM)), "file": (g.get("asset", {}).get("extras") or {}).get("animation_file"),
                     "name": a.get("name"), "samples": n})
    return rows


def main() -> None:
    out = Path(sys.argv[1])
    facts = dv.read_json(out / "facts.json")
    rows = glb_rows()
    by_file = {}
    for r_ in rows:
        if r_["file"] is not None:
            by_file.setdefault(int(r_["file"]), r_)
    named_files = set()
    for t in dv.read_csv("nm-move-timing.csv"):
        named_files.add(int(t["anim_file"]))
    for rec in dv.records().values():
        for k in ("attacker_anim_file", "receiver_anim_file"):
            if rec[k]:
                named_files.add(int(rec[k]))

    engine_rows = []
    for fid, e in sorted(dv.engine().items()):
        text = e["anvil_name"] + " " + e["used_by"]
        if ENGINE_RX.search(text):
            cat = dv.catalog_entry(fid)
            engine_rows.append({"file": fid, "anvil_name": e["anvil_name"], "length": int(e["length_updates"]),
                                "end_code": int(e["end_code"]), "end_state": e["end_code_next_state"],
                                "end_turn_deg": float(e["end_turn_deg"]), "travel_m": float(e["travel_horizontal_m"]),
                                "used_by": e["used_by"], "glb": (by_file.get(fid) or {}).get("path"),
                                "catalog_id": cat["id"] if cat else None, "file_map": dv.file_map().get(fid)})

    families = {}
    for rid, rec in facts["records"].items():
        a = rec["actor_file"]
        chain = []
        f = a + 1
        while f in by_file and len(chain) < 6:
            g = by_file[f]
            is_named_move = f in named_files and f != rec["receiver_file"]
            if is_named_move and g["path"].startswith("moves/"):
                break
            cat = dv.catalog_entry(f)
            chain.append({"file": f, "glb": g["path"], "samples": g["samples"], "catalog_id": cat["id"] if cat else None,
                          "timing_names": sorted({t["record_index"] + ":" + t["role"] + ":" + t["anvil_anim_name"]
                                                  for t in dv.timing_by_file().get(f, [])}),
                          "is_record_receiver": f == rec["receiver_file"]})
            f += 1
        families[rid] = {"actor": a, "actor_glb": by_file.get(a, {}).get("path"), "successors": chain}

    keyword_hits = [r_ for r_ in rows if not r_["path"].startswith("moves/") and KEYWORDS.search(r_["path"])]
    key_files = {str(f): {"glb": (by_file.get(f) or {}).get("path"), "samples": (by_file.get(f) or {}).get("samples"),
                          "catalog_id": (dv.catalog_entry(f) or {}).get("id"), "file_map": dv.file_map().get(f),
                          "engine_csv": dv.engine()[f]["anvil_name"] if f in dv.engine() else None}
                 for f in (dv.CROUCH_DODGE, *dv.LYING_HIT, *dv.STANDING_HIT, *dv.GROUND_HIT, *dv.GET_UP_KNEEL,
                           dv.LYING_UP, dv.LYING_DOWN, dv.PERCH, dv.STANCE, *[e + k for e in dv.PIN_ENTRIES for k in range(8)])}
    data = {"glb_count": len(rows), "distinct_embedded_ids": len(by_file),
            "unidentified_glbs": sum(1 for r_ in rows if r_["path"].startswith("unidentified/")),
            "engine_rows": engine_rows, "key_files": key_files, "families": families,
            "keyword_hits_outside_moves": len(keyword_hits),
            "keyword_hits_shared_hit_reactions": [r_ for r_ in keyword_hits if "hit-reactions" in r_["path"] or "dodge" in r_["path"]]}
    dv.write_json(out / "scan.json", data)
    lying = [e["file"] for e in engine_rows if "99" in e["used_by"]]
    print(f"scan: {len(rows)} GLBs ({len(by_file)} ids), {len(engine_rows)} engine rows matched, 99 clips {lying}, "
          f"{sum(len(v['successors']) for v in families.values())} dive successor files")


if __name__ == "__main__":
    main()
