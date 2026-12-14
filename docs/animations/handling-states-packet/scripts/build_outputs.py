"""Merge the work-dir results into the packet's analysis.json and write proposed-catalog-manifest.json beside it.

    python3 -I build_outputs.py <work_dir> <analysis.json>

Large per-GLB arrays (the GLB index rows, the scan's per-file matches) are summarised here; the work dir keeps the
full files. Every number the packet and HANDLING-STATES-SPEC.md quote is in the output.

The manifest lists the catalog changes HANDLING-STATES-SPEC.md asks the TypeScript worker to make (HS-D5, HS-D9,
HS-D10): catalog entries and file-map rows for the three uncatalogued arrival finishes, and the fitted receiver
placement for the three carry loops and finishes. It is applied by nobody here ("applied": false).
"""
from __future__ import annotations

import json
import math
import sys
from collections import defaultdict
from pathlib import Path

CORNER_REFS = [12050, 12051, 12056, 12057, 12058, 12059, 12063, 12147, 12148, 12149, 12150]
CARRY_LOOP_OWNER = {13477: "rope_drop_clothesline", 13478: "rope_drop_clothesline",
                    13467: "running_knee_strike", 13468: "running_knee_strike",
                    13487: "somersault_kick", 13488: "somersault_kick",
                    13831: "oklahoma_slam", 13832: "oklahoma_slam",
                    14123: "sumo_attack_02", 14124: "sumo_attack_02",
                    16849: "praying_rope_walk", 16850: "praying_rope_walk"}
# Files 13465-13492, 13829-13834, 14121-14126 and 16847-16852 are the six carry families' own clips.
FAMILY_FILES = {**{f: "rope_drop_clothesline" for f in range(13475, 13485)},
                **{f: "running_knee_strike" for f in range(13465, 13475)},
                **{f: "somersault_kick" for f in range(13485, 13491)},
                **{f: "oklahoma_slam" for f in list(range(13829, 13835)) + [13491, 13492]},
                **{f: "sumo_attack_02" for f in range(14121, 14127)},
                **{f: "praying_rope_walk" for f in range(16847, 16853)}}


INTEGRATED = {"rope_drop_clothesline": ("rope-drop-clothesline", "Rope Drop Clothesline"),
              "running_knee_strike": ("running-knee-strike", "Running Knee Strike"),
              "somersault_kick": ("somersault-kick-front-strong", "Somersault Kick")}


def placement(fit: dict, basis: str) -> dict:
    yaw = fit["yaw_deg"]
    half = math.radians(yaw) / 2
    return {"translation_m": fit["t_m"], "yaw_degrees": yaw,
            "rotation_xyzw": [0, round(math.sin(half), 6), 0, round(math.cos(half), 6)],
            "status": "likely", "basis": basis}


def manifest(carry: dict, index: dict) -> dict:
    rows = {r["file"]: r for r in index["rows"]}
    entries, file_map, placements, timings = [], [], [], []
    for fam in carry["families"]:
        if fam["key"] not in INTEGRATED:
            continue
        stem, name = INTEGRATED[fam["key"]]
        loop_a, loop_r = fam["files"]["loop"]
        fin_a, fin_r = fam["files"]["finish"]
        fit = fam["placements"]["loop_fit_from_part1_end"]
        basis = (f"Fitted from the lift's last sample ({fit['residual_cm']} cm residual); "
                 f"handling-states-packet §3.2")
        placements.append({"file": loop_r, "clipId": rows[loop_r]["catalog_id"], "role": "carry_loop_receiver",
                           "replaces": "[0, 0, 0.63] / 180 inferred from category (front grapple)",
                           "placement": placement(fit, basis), "decision": "HS-D5"})
        codes = fam["finish"]["end_codes"]
        for f, role, code in ((fin_a, "actor", codes["actor"]), (fin_r, "target", codes["receiver"])):
            cid = f"{stem}-part-3" + ("-target" if role == "target" else "")
            samples = rows[f]["samples"]
            entries.append({"file": f, "id": cid, "path": rows[f]["path"], "role": role, "samples": samples,
                            "played_half_frames": samples - 1,
                            "name": f"{name}, part 3 (arrival)" + (" (target)" if role == "target" else ""),
                            "pair": {"actor_file": fin_a, "target_file": fin_r},
                            "description": f"{name} carry arrival finish (loop files + 2 / + 3; no record or timing row)",
                            "decision": "HS-D9"})
            file_map.append({"file": f, "clipId": cid, "already_in_file_map": rows[f]["file_map"] is not None,
                             "decision": "HS-D9"})
            timings.append({"file": f, "length": samples - 1, "endCode": code["code"], "endTurn": 0,
                            "status": "UNVERIFIED", "decision": "HS-D10",
                            "note": f"no CSV row; end pose nearest {code['clip']} ({code['cm']} cm) -> state {code['state']}"})
        placements.append({"file": fin_r, "clipId": f"{stem}-part-3-target", "role": "carry_finish_receiver",
                           "placement": placement(fit, basis + "; the family's finish shares the loop frame "
                                                  "(five families: 0.9-4.6 cm, <= 6.7 deg)"), "decision": "HS-D5"})
    out = {"packet": "handling-states-packet", "applied": False, "contains_raw_fields": False,
           "new_catalog_entries": entries, "file_map_additions": file_map, "proposed_placements": placements,
           "unverified_timing_standins": timings,
           "note": "Lift and loop clips stay loaded through the move record-role joins (records 188/189, 190/191, "
                   "206/207); only the arrival finishes need catalog identities."}
    assert '"raw"' not in json.dumps(out)
    return out


def main() -> None:
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    load = lambda name: json.loads((work / name).read_text())  # noqa: E731
    index, facts, carry, scan, corner = (load(n) for n in
                                         ("glb_index.json", "facts.json", "carry.json", "scan.json", "corner.json"))
    in_map = {r["file"]: r["file_map"] for r in index["rows"]}

    corner_start = []
    for r in scan["matches"]:
        ref, cm = r["start_best"]
        if ref in CORNER_REFS and cm <= scan["start_threshold_cm"]:
            corner_start.append({"file": r["file"], "path": r["path"], "catalog_name": r["catalog_name"],
                                 "runtime_file_map": in_map.get(r["file"]), "start_ref": ref, "start_cm": cm,
                                 "end_cm": r["end_cm"], "root_travel_cm": r["root_travel_cm"],
                                 "samples": r["samples"]})
    corner_start.sort(key=lambda r: r["file"])
    uncatalogued = [r["file"] for r in corner_start if not r["catalog_name"]]

    carry_hits: dict[str, list] = defaultdict(list)
    foreign = []
    for r in scan["matches"]:
        for ref, cm in r["carry_any_frame_cm"].items():
            owner = CARRY_LOOP_OWNER[int(ref)]
            if cm > scan["any_frame_threshold_cm"]:
                continue
            hit = {"file": r["file"], "ref": int(ref), "cm": cm, "catalog_name": r["catalog_name"]}
            carry_hits[owner].append(hit)
            if FAMILY_FILES.get(r["file"]) != owner:
                foreign.append({**hit, "owner": owner, "path": r["path"]})
    carry_hits_summary = {k: {"files": sorted({h["file"] for h in v}), "matches": len(v)}
                          for k, v in sorted(carry_hits.items())}

    out = {
        "packet": "handling-states-packet",
        "states": {"58/59": "pull out of corner (R, opponent stuck in corner, distance < 120)",
                   "60/61": "Blueprint: C-Left on a stuck corner target within 120 (untraced)",
                   "89/90": "lock-up carry (0x0800 to_the_ropes / 0x1000 to_a_corner)"},
        "glb_index": {k: v for k, v in index.items() if k != "rows"},
        "inventory": facts,
        "carry": carry,
        "glb_scan": {
            **{k: v for k, v in scan.items() if k not in ("matches", "seconds")},  # wall time: not reproducible
            "kept_rows": len(scan["matches"]),
            "corner_start": {"count": len(corner_start), "uncatalogued": uncatalogued, "clips": corner_start},
            "carry_loop_pose": {"by_family": carry_hits_summary, "outside_own_family": foreign},
        },
        "corner": corner,
    }
    dest.write_text(json.dumps(out, indent=1) + "\n")
    man = manifest(carry, index)
    (dest.parent / "proposed-catalog-manifest.json").write_text(json.dumps(man, indent=2) + "\n")
    print(f"analysis.json: {len(facts['assignments'])} carry slot assignments, {len(carry['families'])} carry "
          f"families, {len(corner_start)} corner-start clips ({len(uncatalogued)} uncatalogued), "
          f"{len(foreign)} carry-loop poses outside their own family, {len(corner['pairs'])} corner pair tests; "
          f"manifest: {len(man['new_catalog_entries'])} catalog entries, {len(man['proposed_placements'])} placements")


if __name__ == "__main__":
    main()
