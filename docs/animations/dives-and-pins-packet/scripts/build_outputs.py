"""Assembles docs/animations/dives-and-pins-packet/analysis.json from the work directory and checks the packet's
headline claims. Exits non-zero if a check fails.

    python3 -I build_outputs.py <work_dir> <analysis.json>

Inputs: facts.json (facts.py), scan.json (scan.py), measure.json (measure.py), overlap.json (blender_tool.py overlap),
replays.json (replay_scan.py) and the raw render manifests. Flight root tracks are summarised, not copied.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import dv_common as dv  # noqa: E402

SHEETS = ["standing_dive_hits", "lying_dive_hits", "auto_pin_entry", "auto_pin_outcomes", "pin_alignment_sweep",
          "apron_dive_271"]


def strip_tracks(flight: dict) -> dict:
    out = {}
    for rid, x in flight.items():
        y = {k: v for k, v in x.items() if not k.startswith("runs")}
        for k, v in x.items():
            if k.startswith("runs"):
                y[k] = [{kk: vv for kk, vv in run.items() if kk != "track_update_frame_root_cm"} for run in v]
        out[rid] = y
    return out


def summary(facts, meas, overlap, replays) -> dict:
    fl, ap = meas["flight"], meas["auto_pin"]["records"]
    lying = {}
    for rid, x in fl.items():
        if x["state_modelled"] != 123:
            continue
        run = next(r for r in x["runs"] if r["distance_cm"] == 150)
        root = run["open_flight_root_reaches_surface"]
        lying[rid] = {"name": x["name"], "slots": x["slots"], "open_flight": x["open_flight"],
                      "vpg_hit_update": (run["hit"] or {}).get("update"),
                      "vpg_hit_pelvis_above_mat_cm": (run["hit"] or {}).get("diver_pelvis_above_mat_cm"),
                      "contact_update": (run["contact"] or {}).get("update"),
                      "root_back_on_mat_update": (root or {}).get("update"),
                      "vpg_landing_update": run["landing"]["update"],
                      "vpg_landing_root_above_mat_cm": run["landing"]["root_above_surface_cm"],
                      "hit_to_contact_updates_100_150_200": [
                          (q["contact"]["update"] - q["hit"]["update"]) if q["hit"] and q["contact"] else None
                          for q in x["runs"]]}
    standing = {}
    for rid, x in fl.items():
        if x["state_modelled"] not in (121, 122):
            continue
        hits = [r["hit"] for r in x["runs"]]
        standing[rid] = {"name": x["name"], "slots": x["slots"],
                         "hit_updates_100_150_200": [(h or {}).get("update") for h in hits],
                         "hit_pelvis_above_mat_cm": [(h or {}).get("diver_pelvis_above_mat_cm") for h in hits],
                         "contact_updates": [(r["contact"] or {}).get("update") for r in x["runs"]]}
    pins = {rid: {"name": a["name"], "cover": a["cover_file"], "cover_samples": a["cover_samples"],
                  "best_hold": a["best_hold"], "cover_end_to_hold_cm": a["cover_end_vs_holds"][str(a["best_hold"])][0],
                  "target_in_diver_frame": a["target_in_diver_frame"],
                  "vpg_overshoot_cm": a["target_aim_joint_offset_from_diver_root_cm"],
                  "pelvis_rebase_m": a["pelvis_rebase_m"],
                  "cover_to_hold_after_rebase_cm": a["cover_end_to_hold_after_pelvis_rebase_cm"],
                  "sweep_summary": a["sweep_summary"]} for rid, a in ap.items()}
    ov = {t["tile"]: t for t in overlap["tiles"]}
    contact_quality = {
        "reference_hold_12268_12269": {k: ov["hold_12268"][k] for k in ("overlap_tri_pairs", "max_inside_vertex_to_target_surface_cm")},
        "cover_A1_vs_target": {rid: {k: ov[f"{rid}_A1"][k] for k in ("overlap_tri_pairs", "max_inside_vertex_to_target_surface_cm")} for rid in ap},
        "miss_A3_drawn_with_target": {rid: {k: ov[f"{rid}_A3"][k] for k in ("overlap_tri_pairs", "max_inside_vertex_to_target_surface_cm")} for rid in ap},
    }
    dive_states = [117, 121, 122, 123, 124, 125, 113, 114, 115, 116, 118, 119, 120, 10, 99, 68, 69]
    union = replays["state_union_run_counts"]
    return {"lying_target_flights_150cm": lying, "standing_target_flights": standing, "auto_pin": pins,
            "contact_quality": contact_quality,
            "apron_271": {rid: {"name": fl[rid]["name"],
                                "vpg_hits": [r["hit"] is not None for r in fl[rid]["runs"]],
                                "reversed_hits": [r["hit"] is not None for r in fl[rid]["runs_reversed"]],
                                "clip_end_pelvis_above_floor_cm": fl[rid]["clip_end_pelvis_above_floor_cm"]}
                          for rid in fl if fl[rid]["state_modelled"] == 117},
            "m10_08_replays": {"runs": replays["runs"], "updates": replays["updates_total"],
                               "dive_related_states_visited": {str(s): union.get(str(s)) for s in dive_states if str(s) in union}}}


def bin_chunk_sha1(path: Path) -> str:
    import hashlib
    import struct
    b = path.read_bytes()
    off = 20 + struct.unpack("<I", b[12:16])[0]
    n = struct.unpack("<I", b[off:off + 4])[0]
    return hashlib.sha1(b[off + 8:off + 8 + n]).hexdigest()


def outcome_end_code(s: dict) -> int:
    """End code for a landing outcome without a timing row: hands and knees -> 2 (as the A+1 hit-and-rise rows),
    upright -> 0, anything ending on the mat -> 20 face up / 21 face down (sign of the back vector)."""
    if s["end_posture"] == "on hands and knees":
        return 2
    if s["end_posture"] == "upright":
        return 0
    return 21 if s["end_back_y"] > 0 else 20


def proposed(meas) -> dict:
    """Exact data rows for DIVES-AND-PINS-SPEC DV-D1/D2/D4/D6-D9/D12, read from the GLBs and measure.json."""
    fam, pins = meas["families"], meas["auto_pin"]["records"]
    mapped = dv.file_map()
    roles = {1: "hit", 3: "miss", 4: "no_pin"}
    outcomes, catalog_rows, file_rows, fallbacks = {}, [], [], []
    for rid in sorted(fam, key=int):
        x = fam[rid]
        succ = {s["k"]: s for s in x["successors"]}
        row = {"name": x["name"], "ends_in_pin": x["ends_in_pin"], "actor": x["actor"],
               ("cover" if x["ends_in_pin"] else "hit"): succ[1]["file"], "miss": succ[3]["file"]}
        if x["ends_in_pin"]:
            p = pins[rid]
            row["no_pin"] = succ[4]["file"]
            row["cover_target_placement"] = {
                "translation_cm": [dv.r(v * 100, 1) for v in p["target_in_diver_frame"]["translation_m"]],
                "yaw_deg": p["target_in_diver_frame"]["yaw_deg"]}
            row["cover_aim_offset_cm"] = [dv.r(v * 100, 1) for v in p["target_aim_joint_offset_from_diver_root_m"]]
            row["hold"] = p["best_hold"]
        outcomes[rid] = row
        for k in (3, 4):
            if k not in succ or (k == 4 and not x["ends_in_pin"]):
                continue
            s = succ[k]
            path = dv.glb_index()[s["file"]]
            ex = dv.glb_json_head(dv.ANIM / path)["animations"][0]["extras"]
            cid = f"unnamed-{s['file']}"
            catalog_rows.append({
                "id": cid, "path": path, "filename": path.rsplit("/", 1)[1],
                "name": f"{x['name']}: {roles[k].replace('_', ' ')} landing (diver)", "group": "shared",
                "directory": path.rsplit("/", 1)[0], "role": None, "keyframes": ex["keyframes"],
                "played_half_frames": ex["played_half_frames"], "samples": s["samples"],
                "duration_seconds": dv.r(ex["played_half_frames"] / 30, 4), "shared_by_all_wrestlers": True,
                "notes": [f"UNVERIFIED: DIVES-AND-PINS-SPEC DV-D12. Record {rid} {x['name']} landing outcome A+{k} "
                          f"({s['role']}), continuing actor file {x['actor']}; no timing row."]})
            file_rows.append({"file": s["file"], "clipId": cid})
            fallbacks.append({"file": s["file"], "length": ex["played_half_frames"], "endCode": outcome_end_code(s),
                              "endTurn": 0, "end_posture": s["end_posture"]})
    # 12105 crouch dodge: byte-identical BIN chunk and decoded samples to catalogued clips (the 12544 precedent).
    dodge_path = dv.ANIM / dv.glb_index()[12105]
    dodge_hash, dodge_p = bin_chunk_sha1(dodge_path), dv.rt.decode_clip(dv.glb_index()[12105])["P"]
    twins = []
    for entry in sorted(dv.catalog(), key=lambda e: e["id"]):
        if bin_chunk_sha1(dv.ANIM / entry["path"]) == dodge_hash:
            p = dv.rt.decode_clip(entry["path"])["P"]
            twins.append({"id": entry["id"], "path": entry["path"], "samples": len(p),
                          "max_joint_difference_cm": dv.r(float(abs(p - dodge_p).max()) * 100, 4)
                          if p.shape == dodge_p.shape else None})
    file_rows += [{"file": 12105, "clipId": twins[0]["id"]},
                  {"file": 12627, "clipId": next(e["id"] for e in dv.catalog() if e["path"] == dv.glb_index()[12627])}]
    file_rows.sort(key=lambda e: e["file"])
    return {
        "note": "Rows for the recommended DV choices; the spec's Integration Contract cites these keys.",
        "reaction_files": {"standing_front": 12626, "standing_behind": 12627, "guard_crouch_dodge": 12105,
                           "lying_splash_face_up": 12106, "lying_face_up": 12107, "lying_face_down": 12108},
        "outcomes": outcomes,
        "catalog_additions": catalog_rows,
        "file_map_additions": file_rows,
        "already_mapped": sorted(r["file"] for r in file_rows if r["file"] in mapped),
        "fallback_timings": sorted(fallbacks, key=lambda e: e["file"]),
        "crouch_dodge_12105_identical_catalog_clips": twins,
        "pin_receiver_entry": 12267,
    }


def checks(facts, scan, meas, overlap, replays, summ, prop) -> list[dict]:
    out = []

    def check(name, ok, detail):
        out.append({"check": name, "ok": bool(ok), "detail": detail})

    check("glb census", scan["glb_count"] == 5789, scan["glb_count"])
    check("64 reference + 23 playable movesets", facts["counts"]["reference_wrestlers"] == 64 and facts["counts"]["playable"] == 23,
          [facts["counts"]["reference_wrestlers"], facts["counts"]["playable"]])
    check("costume movesets agree with base movesets", not facts["counts"]["costume_mismatches"],
          len(facts["counts"]["costume_mismatches"]))
    check("21 dive strike lists parsed from strikeGeometry.ts", len(facts["code"]["strikeGeometry.ts"]["dive_lists"]) == 21,
          len(facts["code"]["strikeGeometry.ts"]["dive_lists"]))
    check("8 endsInPin records", facts["counts"]["ends_in_pin_records"] == [1617, 1627, 1629, 1632, 1633, 1634, 1637, 1638],
          facts["counts"]["ends_in_pin_records"])
    pins = summ["auto_pin"]
    check("every cover end matches hold 12268 within 2 cm", all(p["best_hold"] == 12268 and p["cover_end_to_hold_cm"] < 2.0
                                                              for p in pins.values()),
          {k: [p["best_hold"], p["cover_end_to_hold_cm"]] for k, p in pins.items()})
    empty = [s for s in ("258", "259", "260", "276", "277") if facts["slots"][s]["reference_filled"] != 0]
    check("slots 258-260 / 276 / 277 never filled", not empty, empty)
    check("110 M10-08 replays", replays["runs"] == 110, replays["runs"])
    check("no replay visits a dive state, 10 or 99", not any(summ["m10_08_replays"]["dive_related_states_visited"].get(str(s))
                                                              for s in (10, 99, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125)),
          summ["m10_08_replays"]["dive_related_states_visited"])
    early = [rid for rid, x in summ["lying_target_flights_150cm"].items()
             if x["vpg_hit_update"] is not None and x["root_back_on_mat_update"] is not None
             and x["vpg_hit_update"] >= x["root_back_on_mat_update"]]
    check("VPG connects lying dives before the diver is back on the mat", not early, early)
    check("VPG apron 271 never connects; reversed launch does",
          all(not any(a["vpg_hits"]) and all(a["reversed_hits"]) for a in summ["apron_271"].values()),
          summ["apron_271"])
    check("Blender 5.0.1 overlap", str(overlap["blender"]).startswith("5.0.1"), overlap["blender"])
    twins = prop["crouch_dodge_12105_identical_catalog_clips"]
    check("proposed data: 27 new outcome files unmapped, 12105 sample-identical to a catalogued clip",
          len(prop["catalog_additions"]) == 27 and not prop["already_mapped"] and twins
          and all(t["max_joint_difference_cm"] == 0 for t in twins),
          [len(prop["catalog_additions"]), prop["already_mapped"], [t["id"] for t in twins]])
    return out


def main():
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    facts, scan, meas = (dv.read_json(work / f) for f in ("facts.json", "scan.json", "measure.json"))
    overlap, replays = dv.read_json(work / "overlap.json"), dv.read_json(work / "replays.json")
    renders = {s: json.loads((work / "raw" / f"{s}_manifest.json").read_text()) for s in SHEETS}
    summ = summary(facts, meas, overlap, replays)
    prop = proposed(meas)
    chk = checks(facts, scan, meas, overlap, replays, summ, prop)
    data = {
        "packet": "docs/animations/dives-and-pins-packet.md",
        "generator": "docs/animations/dives-and-pins-packet/scripts/run_all.sh",
        "blender": overlap["blender"],
        "conventions": {"units": "metres unless a key ends in _cm / _deg", "axes": "+Y up, clips face +Z",
                        "rotate": "x' = x cos + z sin, z' = -x sin + z cos (engine rotate)",
                        "placement": "receiver = actor + rotate(t, actor yaw), facing actor yaw + yaw"},
        "checks": chk,
        "summary": summ,
        "proposed_data": prop,
        "facts": facts,
        "scan": scan,
        "measure": {**{k: v for k, v in meas.items() if k != "flight"}, "flight": strip_tracks(meas["flight"])},
        "overlap": overlap,
        "replays": {k: v for k, v in replays.items() if k != "runs_detail"},
        "screenshots": {s: {"file": f"screenshots/{s}.jpg", "tiles": [m["title"] for m in renders[s]]} for s in SHEETS},
    }
    dest.write_text(json.dumps(data, indent=1, sort_keys=False) + "\n")
    bad = [c for c in chk if not c["ok"]]
    print(f"analysis: {dest} ({dest.stat().st_size // 1024} KiB), checks {len(chk) - len(bad)}/{len(chk)} ok")
    for c in bad:
        print(f"  FAILED: {c['check']}: {c['detail']}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
