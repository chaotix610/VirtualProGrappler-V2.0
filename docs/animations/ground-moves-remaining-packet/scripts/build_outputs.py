"""Writes analysis.json for the remaining-ground-moves packet (pure Python).

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Collects enum.json (population), measure.json (seams, fits, BVH contact, rule verdicts), proposed.json (the contract),
the two engine probes (today.json: the engine at BASE_COMMIT; proposed_probe.json: the same engine with the contract
applied in memory) and the two CPU probes (cpu_today.json / cpu_proposed.json: docs/combat/cpu-batch34-probe in
baseline mode) into one deterministic file. `proposed_data` is what docs/combat/GROUND-MOVES-REMAINING-SPEC.md asks
Phase B to write: catalog rows keyed by `id` and `file` (0.01 m / 0.5 deg, rotation_xyzw, status, never `raw`), the
GM-D3 `fittedContinuationParents` rows, the GM-D4 `continuationParents` masters and the exact GM-D6 source edit.
"""
from __future__ import annotations

import hashlib
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from gm_common import *  # noqa: E402,F403

BASE_COMMIT = "edded9b82fa8d33af4566ae2b0bc9d8c66a01d15"
SOURCES = ("data/animations/animations.json", "data/combat/reference-setup.json", "data/combat/move-slots.json",
           "src/data/combat/pairedHandoffs.ts", "src/data/combat/groundGrappleClips.ts", "src/data/combat/movesets.ts",
           "src/data/characters/movesetEditor.ts", "src/game/combat/mat.ts", "src/game/combat/matRules.ts",
           "src/game/combat/moveEndings.ts", "src/ui/combat/strikePreview.ts", "src/ui/combat/matchBootstrap.ts")
DECISION = {"opener": "GM-D1", "continuation": "GM-D1", "singles": "GM-D2", "not_played": "GM-D5"}
SINGLES = {15740, 15902, 16501}


def sha(path: str) -> str:
    return hashlib.sha256((REPO / path).read_bytes()).hexdigest()


def plays(probe: dict) -> dict:
    out = {}
    for p in probe["plays"]:
        changes = [e for e in p["log"] if e["event"] == "change"]
        out[p["key"]] = {"unit": p["unit"], "slot": p["slot"], "reason": p["reason"], "end": p["end"],
                         "states": [e["to"][0] for e in changes], "files": [e["to"][1] for e in changes],
                         "step_max_cm": [[s["max"] for s in e["step"]] for e in changes],
                         "turn_deg": [e["turn"] for e in changes], "loader": p["loader"],
                         "min_rope_clearance_cm": p["min_rope_clearance_cm"], "far_cm": p["far_cm"],
                         "max_inplay_joint_step_cm": p["max_inplay_joint_step_cm"]}
    return out


def cpu(b: dict) -> dict:
    c5, m10, pre = b["certificates529"], b["m10_08"], b["preload"]
    return {"certificates": {"pairs": c5["totalPairs"], "sha256": c5["sha256"], "ground_openers_total": c5["groundOpenersTotal"],
                             "per_wrestler_ground_openers": {k: v["groundOpenersCount"] for k, v in sorted(c5["perWrestler"].items())}},
            "m10_08": {"runs": m10["totalRuns"], "ordered_trace_sha256": m10["orderedTraceAggregateSha256"],
                       "ground_grapple70": m10["totals"]["groundGrapple70Total"], "submission_entries": m10["totals"]["submissionEntries"]},
            "preload": {"ground_openers_on_demand": pre["groundOpenersOnDemand"], "baseline_austin": pre["baselineAustin"],
                        "baseline_worst_pair": pre["baselineWorstPair"],
                        "ground_openers_if_preloaded": pre["groundOpenersIfPreloaded"]}}


def evidence(r: dict, u: dict | None, role: str) -> str:
    if u is None:
        return ""
    if role == "opener":
        oc, ct = u["opener_choice"], u["opener_contact"]
        return (f"opener sweep at {oc['z']:.2f} m ({oc['why']}): limb {ct['limb_pct']:.1f} %, one hand "
                f"{ct['one_hand_pct']:.1f} %, depth {ct['max_depth_cm']:.2f} cm")
    co = u["continuation"]
    g = co["fits"][str(u["opener_choice"]["z"])]
    return (f"continuity fit from {u['files'][0]} at opener {u['opener_choice']['z']:.2f} m: residual {g['fit']['residual_cm']:.2f} cm, "
            f"seams {g['actor_seam_cm']:.2f}/{g['receiver_seam_cm']:.2f} cm, loop limb {co['contact']['limb_pct']:.1f} %, "
            f"depth {co['contact']['max_depth_cm']:.2f} cm ({co['mode']} end turn)")


def proposed_data(enum, m, prop) -> dict:
    by_opener = {u["files"][1]: u for u in m["units"]}
    by_cont = {}
    for u in m["units"]:
        if u.get("continuation") and u["continuation"].get("catalog_row") == "defines":
            by_cont[u["continuation"]["files"][1]] = u
    rows = []
    for r in prop["rows"]:
        e = c.entry(r["file"])
        cur = e.get("placement") or {}
        role = "opener" if r["file"] in by_opener else "continuation"
        u = by_opener.get(r["file"]) or by_cont.get(r["file"])
        slot = (u or {}).get("slot")
        decision = "GM-D2" if r["file"] in SINGLES else "GM-D5" if slot in NOT_PLAYED else "GM-D1"
        rows.append({"id": r["id"], "file": r["file"], "path": r["path"], "name": r["name"], "folder": r["folder"],
                     "role": role, "unit_master": (u or {}).get("master"), "decision": decision,
                     "current": {k: cur.get(k) for k in ("translation_m", "yaw_degrees", "rotation_xyzw", "status")} | {"has_raw": "raw" in cur},
                     "placement": r["placement"], "rules_failed": r["rules_failed"], "evidence": evidence(r, u, role)})
    fitted = [{"continuation_actor_file": f["continuation"], "parent_actor_file": f["parent"], "decision": "GM-D3",
               "receiver_placement_cm_deg": None if f["placement"] is None else
               {"translation": {"x": f["placement"][0], "z": f["placement"][1]}, "yaw": f["placement"][2]},
               "reason": "CS-D3 end-turn undo (opener actor end turn %.1f deg)" % c.timing(f["parent"])["endTurn"]
               if f["turn_undo"] else "per-edge continuity fit"} for f in prop["fitted"]]
    return {"base_commit": BASE_COMMIT, "catalog_placements": rows, "fitted_continuation_parents": fitted,
            "continuation_parents": prop["continuation_parents"], "source_edits": prop["source_edits"]}


def main() -> None:
    w, dest = Path(sys.argv[1]), Path(sys.argv[2])
    enum, m, prop = read_json(w / "enum.json"), read_json(w / "measure.json"), read_json(w / "proposed.json")
    today, after = read_json(w / "today.json"), read_json(w / "proposed_probe.json")
    cpu_today, cpu_after = read_json(w / "cpu_today.json"), read_json(w / "cpu_proposed.json")
    blender = read_json(w / "op11500_out.json")["blender"]
    pd = proposed_data(enum, m, prop)
    status = {}
    for r in pd["catalog_placements"]:
        status.setdefault(r["placement"]["status"], 0)
        status[r["placement"]["status"]] += 1
    t_plays, a_plays = plays(today), plays(after)
    played = {k: v["reason"] is None for k, v in a_plays.items()}
    analysis = {
        "packet": "docs/animations/ground-moves-remaining-packet.md", "spec": "docs/combat/GROUND-MOVES-REMAINING-SPEC.md",
        "base_commit": BASE_COMMIT,
        "tools": {"blender": blender, "blender_mode": "headless CLI, factory startup, nothing saved, no MCP socket",
                  "bvh": "continuation-seams-packet/scripts/blender_tool.py sweep/render",
                  "engine_probe": "vitest (scripts/probe.test.ts), contract.mts in memory",
                  "cpu_probe": "docs/combat/cpu-batch34-probe/probe.test.ts CPU_B34_MODE=baseline",
                  "conventions": "metres and degrees unless a key says cm; +Y up; clips face +Z; a placement puts the "
                                 "receiver's clip frame in the actor's frame; seams are mean joint distances"},
        "inputs_sha256": {p: sha(p) for p in SOURCES},
        "rules": m["rules"], "thresholds": m["thresholds"],
        "population": {"counts_today": enum["counts"], "receivers": len(enum["receivers"]), "opener_units": len(enum["units"]),
                       "proposed_status": status, "hold_parents_missing_today": enum["hold_parents_missing"],
                       "shared_continuation_parents": enum["shared_continuation_parents"]},
        "units": m["units"],
        "engine": {"today": {"plays": t_plays, "certificates": {k: today["certificates"][k] for k in ("pairs", "sha256", "ground_openers_total", "startup_files", "population_files_at_startup")},
                             "custom": today["certificates"]["custom"], "gaps": today["gaps"]},
                   "proposed": {"plays": a_plays, "certificates": {k: after["certificates"][k] for k in ("pairs", "sha256", "ground_openers_total", "startup_files", "population_files_at_startup")},
                                "custom": after["certificates"]["custom"], "gaps": after["gaps"]},
                   "editor": after["editor"], "editor_family_slots": after["editor_family_slots"], "reach": after["reach"],
                   "variant_plays": after["variant_plays"],
                   "summary": {"plays": len(a_plays), "reach_end_proposed": sum(played.values()),
                               "reach_end_today": sum(v["reason"] is None for v in t_plays.values()),
                               "still_stopped": sorted({(v["unit"], v["reason"]) for v in a_plays.values() if v["reason"]})}},
        "cpu": {"today": cpu(cpu_today), "proposed": cpu(cpu_after)},
    }
    # Measurements are rounded to 4 decimals; proposed_data keeps the catalog precision (rotation_xyzw 6 dp).
    write_json(dest, {**c.r(analysis, 4), "proposed_data": pd})
    print(f"wrote {dest}: {len(pd['catalog_placements'])} rows {status}, {len(pd['fitted_continuation_parents'])} fitted, "
          f"{len(pd['continuation_parents'])} parents, {len(pd['source_edits'])} source edits")


if __name__ == "__main__":
    main()
