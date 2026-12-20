"""Assembles docs/animations/missing-1v1-dives-packet/analysis.json from the work directory and checks the packet's
headline claims. Exits non-zero if a check fails.

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Reads facts.json, measure.json, ring_*.out.json (Blender 5.0.1 BVH), sheets.txt and raw/*_manifest.json.
Every value in proposed_data obeys data/schemas/animations.schema.json with zero `raw` fields.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import md_common as md  # noqa: E402

dv = md.dv
JOINT_NAMES = [dv.catalog_skeleton_name(i) for i in range(19)] if hasattr(dv, "catalog_skeleton_name") else None


def joint_names() -> list[str]:
    cat = json.loads((md.REPO / "data/animations/animations.json").read_text())
    return [j["node"] for j in cat["skeleton"]]


def has_raw_key(obj) -> bool:
    if isinstance(obj, dict):
        if "raw" in obj:
            return True
        return any(has_raw_key(v) for v in obj.values())
    if isinstance(obj, list):
        return any(has_raw_key(v) for v in obj)
    return False


def summarize_bvh(work: Path) -> tuple[str, dict]:
    jnames = joint_names()
    ext_set = set(md.EXTREMITIES)
    ring_keys = (work / "rings.txt").read_text().split()
    blender_versions = set()
    by_rec: dict[str, dict] = {}
    for key in ring_keys:
        data = md.read_json(work / f"ring_{key}.out.json")
        blender_versions.add(str(data["blender"]))
        for job in data["jobs"]:
            rec_id = str(job["id"])
            models_out = {}
            for body in job["bodies"]:
                agg = {}
                for fr in body["frames"]:
                    for kind, vals in fr.items():
                        pairs, near, deep, nj, ojs = vals
                        a = agg.setdefault(kind, {
                            "overlap_updates": 0, "trunk_overlap_updates": 0, "total_overlap_pairs": 0,
                            "min_nearest_cm": 999.0, "max_deepest_cm": 0.0,
                            "overlap_joints": set(), "trunk_overlap_joints": set(),
                        })
                        if pairs > 0:
                            a["overlap_updates"] += 1
                            a["total_overlap_pairs"] += int(pairs)
                            a["overlap_joints"].update(ojs)
                            trunk_j = [j for j in ojs if j not in ext_set]
                            if trunk_j:
                                a["trunk_overlap_updates"] += 1
                                a["trunk_overlap_joints"].update(trunk_j)
                        if near < a["min_nearest_cm"]:
                            a["min_nearest_cm"] = float(near)
                        if deep > a["max_deepest_cm"]:
                            a["max_deepest_cm"] = float(deep)
                cleaned = {}
                for kind, a in sorted(agg.items()):
                    if a["overlap_updates"] == 0 and a["min_nearest_cm"] >= 999.0:
                        continue
                    cleaned[kind] = {
                        "overlap_updates": a["overlap_updates"],
                        "trunk_overlap_updates": a["trunk_overlap_updates"],
                        "total_overlap_pairs": a["total_overlap_pairs"],
                        "min_nearest_cm": md.r(a["min_nearest_cm"], 1),
                        "max_deepest_cm": md.r(a["max_deepest_cm"], 1),
                        "overlap_joints": [jnames[j] for j in sorted(a["overlap_joints"])],
                        "trunk_overlap_joints": [jnames[j] for j in sorted(a["trunk_overlap_joints"])],
                    }
                models_out[body["model"]] = {"frames": len(body["frames"]), "parts": cleaned}
            by_rec[rec_id] = {"ring_job": key, "models": models_out}
    version = sorted(blender_versions)[0] if len(blender_versions) == 1 else ", ".join(sorted(blender_versions))
    return version, by_rec


def build_proposed(facts: dict, meas: dict) -> dict:
    recs = meas["records"]
    frecs = facts["records"]

    chains_113 = []
    for rec in md.RUNNING_113:
        rs = str(rec)
        r, fr = recs[rs], frecs[rs]
        a, b = r["files"]
        t_last = r["timing"][str(b)]
        flags = int(r["flags_hex"], 16)
        chains_113.append({
            "record": rec, "name": r["name"], "slots": r["slots"],
            "actor_file": a, "step2_file": b,
            "chain_mode": r["receiver_file_role"]["chain_mode"],
            "pose_continuity_cm": r["receiver_file_role"]["pose_continuity_cm"],
            "switch_world_cm": r["receiver_file_role"]["switch_world_cm"],
            "range_cm": 390 if flags & 0x20 else 180,
            "clip_drop": r["clip_drop"],
            "location_code": t_last["locationCode"],
            "end_code": t_last["endCode"],
            "end_turn_deg": t_last["endTurn"],
            "step2_hit_window": t_last["window"],
            "kneel_rise": t_last["endCode"] == 2,
        })

    taunts_267 = []
    for rec in md.TAUNT_267:
        rs = str(rec)
        r = recs[rs]
        a = r["files"][0]
        t0 = r["timing"][str(a)]
        taunts_267.append({
            "record": rec, "name": r["name"], "slot": 267,
            "actor_file": a, "range_cm": 180,
            "location_code": t0["locationCode"],
            "end_code": t0["endCode"], "end_turn_deg": t0["endTurn"],
            "kneel_rise": t0["endCode"] == 2,
        })

    model_a = []
    for rec in sorted(rec for rec in md.RECORDS if md.RECORD_STATE[rec] in (114, 118, 119)):
        rs = str(rec)
        r = recs[rs]
        a = r["files"][0]
        t0 = r["timing"][str(a)]
        lo_m, hi_m = r["A"]["correction_range_m"]
        nat_c_m = r["A"]["natural"]["correction_m"]
        w = t0["window"] or [0, 0]
        t11, t12 = int(t0["t11"] or 0), int(t0["t12"] or 0)
        hit_win = [min(w[0], t11), max(w[1], t12)] if t12 else list(w)
        plant_m = r["launch"].get("plant_m")
        model_a.append({
            "record": rec, "name": r["name"], "state": r["state"], "slots": r["slots"],
            "actor_file": a,
            "plant_root_to_rope_cm": md.r(plant_m * 100, 1) if plant_m is not None else None,
            "natural_aim_cm": md.r(r["A"]["natural_aim_m"] * 100, 1),
            "correction_band_cm": [md.r(lo_m * 100, 1), md.r(hi_m * 100, 1)],
            "default_correction_cm": md.r(nat_c_m * 100, 1),
            "flight_window": [t11, t12],
            "hit_window": hit_win,
            "clip_drop": r["clip_drop"],
            "location_code": t0["locationCode"],
            "end_code": t0["endCode"],
            "end_turn_deg": t0["endTurn"],
            "kneel_rise": t0["endCode"] == 2,
        })

    model_d = []
    for rec in sorted(rec for rec in md.RECORDS if md.RECORD_STATE[rec] in (115, 120)):
        rs = str(rec)
        r = recs[rs]
        a = r["files"][0]
        t0 = r["timing"][str(a)]
        model_d.append({
            "record": rec, "name": r["name"], "state": r["state"], "slots": r["slots"],
            "actor_file": a, "reversed": True, "clamp_deg": 20, "min_travel_cm": 100,
            "dive_reach_cm": r["dive_reach"],
            "flight_window": [int(t0["t11"] or 0), int(t0["t12"] or 0)],
            "location_code": t0["locationCode"],
            "end_code": t0["endCode"],
            "end_turn_deg": t0["endTurn"],
            "kneel_rise": t0["endCode"] == 2,
        })

    kneel_rise_records = sorted(
        rec for rec in md.RECORDS
        if recs[str(rec)]["timing"][str(recs[str(rec)]["files"][-1])]["endCode"] == 2
    )

    # Alternative-only 12104 data (MD-D6 alternative (b)); unused under recommended MD-D6(a).
    p12104 = dv.glb_index()[12104]
    ex12104 = dv.glb_json_head(dv.ANIM / p12104)["animations"][0]["extras"]
    s12104 = dv.samples(12104)
    alt_12104 = {
        "status": "alternative_only_MD-D6b",
        "catalog_addition": {
            "id": "unnamed-12104",
            "path": p12104,
            "filename": p12104.rsplit("/", 1)[1],
            "name": "Rope lookout fallback (slot 268 empty)",
            "group": "shared",
            "directory": p12104.rsplit("/", 1)[0],
            "role": None,
            "keyframes": int(ex12104["keyframes"]),
            "played_half_frames": int(ex12104["played_half_frames"]),
            "samples": int(s12104),
            "duration_seconds": md.r(ex12104["played_half_frames"] / 30.0, 4),
            "shared_by_all_wrestlers": True,
            "notes": [
                "UNVERIFIED: MISSING-1V1-DIVES-SPEC MD-D6(b). Engine clip 12104 (steps onto ropes and looks out "
                "when slot 268 is empty); no engine-CSV timing row."
            ],
        },
        "file_map_addition": {"file": 12104, "clipId": "unnamed-12104"},
        "fallback_timing": {"file": 12104, "length": int(ex12104["played_half_frames"]), "endCode": 1, "endTurn": 0},
    }

    return {
        "note": "Exact data rows for MISSING-1V1-DIVES-SPEC MD-D1..MD-D11 (recommended choices). Zero `raw` fields.",
        "data/animations/animations.json": {
            "set_placement": [],
            "catalog_additions": [],
            "note": "All 31 records are solo (0 paired receivers). The 11 `*-target` entries in "
                    "moves/ringside/flying-attacks/ are diver step-2 clips for state 113 and are never read as paired "
                    "placements; animations.json needs 0 edits under recommended MD-D6(a) and MD-D9.",
        },
        "data/animations/animation-file-map.json": {
            "add": [],
            "note": "All 42 played move clips resolve via move records with clipGap === null; 0 additions under MD-D6(a).",
        },
        "src/data/combat/diveOutcomes.ts": {
            "add": [],
            "note": "0 records in scope have endsInPin or open-flight t12=255; DIVE_OUTCOMES stays at 19 rows (MD-D8).",
        },
        "src/data/combat/strikeClips.ts": {
            "startup_preload_add": [],
            "strategy": "Strategy A on-demand staging via Turnbuckle.resource() (+0 startup files; 914 Singles / 537 Match Dev).",
        },
        "running_dive_chains_113": chains_113,
        "diving_taunts_267": taunts_267,
        "model_a_parameters": model_a,
        "model_d_parameters": model_d,
        "kneel_rise_records": kneel_rise_records,
        "optional_268_fallback_12104": alt_12104,
    }


def run_checks(facts: dict, meas: dict, bvh: dict, blender_ver: str, sheets: list[str], prop: dict) -> list[dict]:
    out = []

    def check(name: str, ok: bool, detail) -> None:
        out.append({"check": name, "ok": bool(ok), "detail": detail})

    recs = meas["records"]
    frecs = facts["records"]

    check("10 slots and 31 records covered",
          len(facts["slots"]) == 10 and len(recs) == 31 and sorted(int(s) for s in facts["slots"]) == list(md.SLOTS),
          {"slots": len(facts["slots"]), "records": len(recs)})

    played_files = sorted({f for r in recs.values() for f in r["files"]})
    gaps = [f for r in recs.values() for f, t in r["timing"].items() if t["gap"] is not None]
    check("all 42 played move clips resolve with clipGap === null via move-csv",
          len(played_files) == 42 and not gaps and all(
              t["timingSource"] == "move-csv" for r in recs.values() for t in r["timing"].values()),
          {"played_files": len(played_files), "gaps": gaps})

    pins = [int(k) for k, v in frecs.items() if v["ends_in_pin"]]
    opens = [int(k) for k, r in recs.items() if any(t["t12"] == 255 for t in r["timing"].values())]
    check("0 endsInPin and 0 open-flight (t12=255) records -> +0 DIVE_OUTCOMES rows",
          not pins and not opens and len(prop["src/data/combat/diveOutcomes.ts"]["add"]) == 0,
          {"ends_in_pin": pins, "open_flights": opens})

    assumed = facts["assumed_placements"]
    step2_113 = sorted(frecs[str(rec)]["receiver_file"] for rec in md.RUNNING_113)
    max_cont = max(recs[str(rec)]["receiver_file_role"]["pose_continuity_cm"] for rec in md.RUNNING_113)
    check("all 11 assumed ringside/flying-attacks entries are 113 diver step-2 clips (0 paired)",
          assumed == step2_113 and max_cont <= 14.0,
          {"count": len(assumed), "max_pose_continuity_cm": max_cont})

    check("zero `raw` fields in proposed_data", not has_raw_key(prop), {"has_raw": has_raw_key(prop)})

    check("Blender 5.0.1 BVH ring checks for all 31 records x 2 models",
          blender_ver.startswith("5.0.1") and len(bvh) == 31
          and all(set(v["models"]) == {"steve_austin", "aki_man"} for v in bvh.values()),
          {"blender": blender_ver, "records": len(bvh)})

    check("all 8 contact sheets built", len(sheets) == 8, {"sheets": sheets})

    # Every attack record (29/29; 1650/1651 are taunts) connects under its recommended model.
    rec_model = {113: "R", 114: "A", 115: "D", 118: "A", 119: "A", 120: "D"}
    misses = []
    for rec in md.RECORDS:
        if rec in md.TAUNT_267:
            continue
        r = recs[str(rec)]
        m = rec_model[r["state"]]
        k0 = next(iter(r["hits"]))
        if not r["hits"][k0][m]["connect_ranges_m"]:
            misses.append(rec)
    check("all 29 attack records connect under recommended model (R / A / D)",
          not misses, {"non_connecting": misses})

    # Rebased end seam (with kneel-rise 12157 for endCode 2) <= 10.5 cm for all 31 records.
    seams = {}
    for rec in md.RECORDS:
        r = recs[str(rec)]
        st = r["state"]
        m = rec_model[st]
        if m == "R":
            es = r["R"]["end_seams"]
        elif m == "A":
            es = r["A"]["natural"]["end_seams"]
        else:
            dk = "D-drop" if "D-drop" in r["D"] else "D"
            es = r["D"][dk]["end_seams"]
        best = es[-1]["rebased_pose_distance_cm"]  # last entry is 12157 when endCode==2
        seams[str(rec)] = best
    worst_seam = max(seams.values())
    check("rebased landing seam (with 12157 kneel-rise) <= 10.5 cm across all 31 records",
          worst_seam <= 10.5, {"worst_cm": worst_seam, "over_6cm": {k: v for k, v in seams.items() if v > 6.0}})

    check("Strategy A +0 startup preload; all 6 dive reactions already preloaded",
          facts["preload"]["in_scope_already_in_startup"] == list(md.REACTIONS)
          and len(prop["src/data/combat/strikeClips.ts"]["startup_preload_add"]) == 0,
          {"startup_files": facts["preload"]["distinct_startup_files"],
           "reactions_preloaded": facts["preload"]["in_scope_already_in_startup"]})

    return out


def main() -> None:
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    facts = md.read_json(work / "facts.json")
    meas = md.read_json(work / "measure.json")
    sheets = (work / "sheets.txt").read_text().split()
    blender_ver, bvh = summarize_bvh(work)
    prop = build_proposed(facts, meas)
    chk = run_checks(facts, meas, bvh, blender_ver, sheets, prop)

    manifests = {
        s: {
            "file": f"docs/animations/missing-1v1-dives-packet/screenshots/{s}.png",
            "tiles": len(json.loads((work / "raw" / f"{s}_manifest.json").read_text())),
            "rows": len(md.read_json(work / f"layout_{s}.json")["rows"]),
        }
        for s in sheets
    }
    git_base = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=md.REPO, text=True).strip()

    analysis = {
        "packet": "docs/animations/missing-1v1-dives-packet.md",
        "spec": "docs/combat/MISSING-1V1-DIVES-SPEC.md",
        "generator": "docs/animations/missing-1v1-dives-packet/scripts/run_all.sh",
        "base": git_base,
        "blender": blender_ver,
        "conventions": meas["conventions"],
        "checks": chk,
        "summary": {
            "slots": list(md.SLOTS),
            "records_total": len(md.RECORDS),
            "attack_records": len(md.RECORDS) - len(md.TAUNT_267),
            "taunt_records": len(md.TAUNT_267),
            "paired_records": 0,
            "solo_records": len(md.RECORDS),
            "played_move_clips": len({f for r in meas["records"].values() for f in r["files"]}),
            "assumed_ringside_entries_audited": len(facts["assumed_placements"]),
            "dive_outcomes_additions": 0,
            "startup_preload_additions": 0,
            "recommended_models": {"113": "R", "114": "A", "115": "D", "118": "A", "119": "A", "120": "D"},
        },
        "proposed_data": prop,
        "facts": facts,
        "measure": meas,
        "bvh_ring": bvh,
        "screenshots": manifests,
    }
    md.write_json(dest, analysis)
    bad = [c for c in chk if not c["ok"]]
    print(f"analysis: {dest} ({dest.stat().st_size // 1024} KiB), checks {len(chk) - len(bad)}/{len(chk)} ok")
    for c in bad:
        print(f"  FAILED: {c['check']}: {c['detail']}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
