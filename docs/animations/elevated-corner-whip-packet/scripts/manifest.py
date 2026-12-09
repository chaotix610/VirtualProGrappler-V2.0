"""Build `proposed-catalog-manifest.json` from `analysis.json` for Package K.

Strictly conforms to IMPLEMENTATION-PLAN § Evidence contract between agents:
- ZERO `raw` fields on any proposed/inferred placement.
- Every unverified timing/end-turn stand-in is explicitly marked `UNVERIFIED`.
- Nothing in `data/` or `src/` is edited; this manifest is a proposal awaiting user approval (`PK-D*`).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
PACKET = HERE.parent
sys.path.insert(0, str(HERE))
import glb_tools as gt  # noqa: E402
import pkgk_common as pk  # noqa: E402


def _placement_obj(x: float, z: float, yaw: float, status: str) -> dict:
    # NEVER includes `raw`
    return {
        "translation_m": [round(float(x), 3), 0.0, round(float(z), 3)],
        "yaw_degrees": round(float(yaw), 1),
        "rotation_xyzw": pk.quat_y(yaw),
        "status": status,
    }


def build_manifest(analysis: dict) -> Path:
    cat_by_path = gt.catalog_by_path()
    fmap = gt.file_map()
    bl = analysis.get("blender") or {}
    ef = bl.get("elevated_front", {})
    eb = bl.get("elevated_back", {})
    er = bl.get("elevated_reversals", {})

    # 1. New catalog entries needed (clips currently in unidentified/ without a catalog entry)
    new_catalog_entries = []
    for fid, cid, desc, dec in (
        (12100, "elevated-corner-climb-front-target-12100", "Front elevated corner climb receiver (paired with 12099)", "PK-D1"),
        (12102, "elevated-corner-climb-back-target-12102", "Back elevated corner climb receiver (paired with 12101)", "PK-D2"),
    ):
        rel = pk.rel_path(fid)
        if rel not in cat_by_path:
            d = gt.decode(rel)
            new_catalog_entries.append({
                "file": fid,
                "id": cid,
                "path": rel,
                "samples": d["samples"],
                "played_half_frames": d["played_half_frames"],
                "description": desc,
                "decision": dec,
            })

    # 2. animation-file-map.json additions (shared climbs + corner whips)
    map_candidates = [
        (12099, cat_by_path.get(pk.rel_path(12099), {}).get("id", "leaping-onto-the-target-from-the-lock-up-kind-1"), "PK-D1"),
        (12100, cat_by_path.get(pk.rel_path(12100), {}).get("id", "elevated-corner-climb-front-target-12100"), "PK-D1"),
        (12101, cat_by_path.get(pk.rel_path(12101), {}).get("id", "leaping-onto-the-target-from-the-lock-up-kind-2"), "PK-D2"),
        (12102, cat_by_path.get(pk.rel_path(12102), {}).get("id", "elevated-corner-climb-back-target-12102"), "PK-D2"),
        (11991, cat_by_path.get(pk.rel_path(11991), {}).get("id", "irish-whip-actor-start-kind-2"), "PK-D8"),
        (11992, cat_by_path.get(pk.rel_path(11992), {}).get("id", "irish-whip-target-11992"), "PK-D8"),
        (11993, cat_by_path.get(pk.rel_path(11993), {}).get("id", "irish-whip-actor-start-kind-4"), "PK-D9"),
        (11994, cat_by_path.get(pk.rel_path(11994), {}).get("id", "irish-whip-target-11994"), "PK-D9"),
    ]
    file_map_additions = [
        {"file": fid, "clipId": cid, "already_in_file_map": fid in fmap, "decision": dec}
        for fid, cid, dec in map_candidates
    ]

    # 3. Narrow schema exception for shared Package K paired clips (forbidding `raw`)
    schema_exception = {
        "name": "shared_package_k_pair",
        "forbids_raw": True,
        "files": [12100, 12102, 11992, 11994],
        "note": "Narrow schema exception covering the 4 Package K shared paired receiver clips (front/back elevated corner climbs and corner whip starts); zero `raw` fields allowed.",
    }

    # 4. Proposed placements in animations.json (zero `raw` fields!)
    placements = []
    # Shared climbs & whips
    placements.append({
        "file": 12100, "clipId": "elevated-corner-climb-front-target-12100", "role": "front_elevated_climb_receiver",
        "placement": _placement_obj(0.0, 0.70, 180.0, "likely"), "decision": "PK-D1",
        "basis": "Inherits approved front corner lock-up [0, 0, 0.70] / 180 (f0 continuity 5.2/1.8 cm, Blender BVH verified)",
    })
    placements.append({
        "file": 12102, "clipId": "elevated-corner-climb-back-target-12102", "role": "back_elevated_climb_receiver",
        "placement": _placement_obj(0.0, 0.38, 0.0, "likely"), "decision": "PK-D2",
        "basis": "Inherits approved back corner lock-up [0, 0, 0.38] / 0 (exact 0.0/0.0 cm f0 match, Blender BVH verified)",
    })
    placements.append({
        "file": 11992, "clipId": cat_by_path.get(pk.rel_path(11992), {}).get("id", "irish-whip-target-11992"),
        "role": "corner_whip_start_receiver",
        "placement": _placement_obj(0.0, 0.70, 180.0, "likely"), "decision": "PK-D8",
        "basis": "Inherits approved front corner lock-up [0, 0, 0.70] / 180 (f0 continuity 3.0/3.4 cm, chains via continueWith into 11983/11984)",
    })
    placements.append({
        "file": 11994, "clipId": cat_by_path.get(pk.rel_path(11994), {}).get("id", "irish-whip-target-11994"),
        "role": "corner_whip_struggle_receiver",
        "placement": _placement_obj(0.0, 0.70, 180.0, "hypothesis"), "decision": "PK-D9",
        "basis": "Same f0 origin as 11991/11992 (0.0/0.0 cm); diverges at f25 into resistance/break-off to 12519",
    })

    # All 9 elevated front moves (unified pose-aligned category placement [0, 0, 0.64] / 180)
    re_f = bl.get("recommended_eval", {}).get("front_elevated", {})
    re_b = bl.get("recommended_eval", {}).get("back_elevated", {})
    re_r = bl.get("recommended_eval", {}).get("reversals", {})
    for label, a, t in pk.ELEVATED_FRONT_MOVES:
        rec = re_f.get(label, {}).get("placement", [0.0, 0.64, 180.0])
        cid = cat_by_path.get(pk.rel_path(t), {}).get("id")
        placements.append({
            "file": t, "actor_file": a, "clipId": cid, "move": label, "role": "elevated_front_move_receiver",
            "placement": _placement_obj(rec[0], rec[1], rec[2], "hypothesis"),
            "decision": "PK-D3",
        })

    # All 3 elevated back moves (shared-origin category placement [0, 0, 0.38] / 0)
    for label, a, t in pk.ELEVATED_BACK_MOVES:
        rec = re_b.get(label, {}).get("placement", [0.0, 0.38, 0.0])
        cid = cat_by_path.get(pk.rel_path(t), {}).get("id")
        placements.append({
            "file": t, "actor_file": a, "clipId": cid, "move": label, "role": "elevated_back_move_receiver",
            "placement": _placement_obj(rec[0], rec[1], rec[2], "hypothesis"),
            "decision": "PK-D4",
        })

    # All 5 elevated reversals (4 front + 1 back)
    default_revs = {
        "Superplex rev 1/3": [0.0, 1.15, 180.0],
        "Superplex rev 2/3": [0.0, 0.74, 180.0],
        "Superplex rev 3/3": [0.0, 0.64, 180.0],
        "Frankensteiner rev 1/1": [0.0, 1.15, 180.0],
        "Turnbuckle back rev 1/1 (135/137)": [0.0, -0.32, 0.0],
    }
    for label, a, t, base in pk.ELEVATED_FRONT_REVERSALS + pk.ELEVATED_BACK_REVERSALS:
        rec = re_r.get(label, {}).get("placement", default_revs[label])
        cid = cat_by_path.get(pk.rel_path(t), {}).get("id")
        placements.append({
            "file": t, "actor_file": a, "clipId": cid, "move": label, "base_move": base,
            "role": "elevated_reversal_receiver",
            "placement": _placement_obj(rec[0], rec[1], rec[2], "hypothesis"),
            "decision": "PK-D5",
        })

    # 5. UNVERIFIED timing & end-turn stand-ins for clips absent from CSVs
    unverified_timings = [
        {"file": 12099, "length": 80, "endCode": 0, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D1",
         "note": "GLB played_half_frames=80 (81 samples); absent from CSVs; chains into elevated front move"},
        {"file": 12100, "length": 80, "endCode": 0, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D1",
         "note": "GLB played_half_frames=80 (81 samples); absent from CSVs; chains into elevated front move"},
        {"file": 12101, "length": 112, "endCode": 0, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D2",
         "note": "GLB played_half_frames=112 (113 samples); absent from CSVs; shared-origin climb into elevated back move"},
        {"file": 12102, "length": 112, "endCode": 0, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D2",
         "note": "GLB played_half_frames=112 (113 samples); absent from CSVs; shared-origin climb into elevated back move"},
        {"file": 11991, "length": 34, "endCode": 0, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D8",
         "note": "GLB played_half_frames=34 (35 samples); absent from CSVs; chains via continueWith into 11983"},
        {"file": 11992, "length": 34, "endCode": 0, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D8",
         "note": "GLB played_half_frames=34 (35 samples); absent from CSVs; chains via continueWith into 11984"},
        {"file": 11993, "length": 98, "endCode": 1, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D9",
         "note": "GLB played_half_frames=98 (99 samples); absent from CSVs; blocked/resisted corner whip ending in 12519"},
        {"file": 11994, "length": 98, "endCode": 1, "endTurn": 0, "status": "UNVERIFIED", "decision": "PK-D9",
         "note": "GLB played_half_frames=98 (99 samples); absent from CSVs; blocked/resisted corner whip ending in 12519"},
    ]

    # Verify invariant: ZERO `raw` keys anywhere in manifest!
    manifest = {
        "packet": "Package K",
        "applied": False,
        "contains_raw_fields": False,
        "schema_exception": schema_exception,
        "new_catalog_entries": new_catalog_entries,
        "file_map_additions": file_map_additions,
        "proposed_placements": placements,
        "unverified_timing_standins": unverified_timings,
    }
    raw_text = json.dumps(manifest, indent=2)
    assert '"raw"' not in raw_text, "Manifest must contain ZERO `raw` fields!"
    out_path = PACKET / "proposed-catalog-manifest.json"
    out_path.write_text(raw_text + "\n")
    print(f"Wrote {out_path} ({out_path.stat().st_size:,} bytes, {len(placements)} placements, 0 raw fields)")
    return out_path


if __name__ == "__main__":
    a = json.loads((PACKET / "analysis.json").read_text())
    build_manifest(a)
