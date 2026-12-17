"""Writes analysis.json for the giant-159 / kick-catch follow-up packet (pure Python).

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Collects scan.json, facts.json and measure.json into one deterministic file: the reachability scan summary, Part A
(giant fallbacks 159-162 and every other reachable receiver without a placement), Part B (KC-D4 five-move review),
Part C (records linking to slot 183), the continuation actor-jump audit, and `proposed_data` -- catalog-ready
placements (0.01 m / 0.5 deg, rotation_xyzw, status, never `raw`) and runtime data keyed to the GP-D decisions of
docs/combat/GIANT159-AND-KC-FOLLOWUP-SPEC.md. Numbers are rounded to 0.01 (cm, m) and 0.1 deg where reported.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import common as c  # noqa: E402

STATUS = {"exact duplicate": "hypothesis", "same take": "hypothesis", "same take (reverse)": "hypothesis",
          "chain continuity": "likely", "facing contact sweep": "hypothesis", "continuity": "likely",
          "continuity + BVH local grid": "likely", "chain continuity + BVH local grid": "likely"}


def status_of(row: dict, final: dict) -> str:
    """`likely` only when every start reference is firm (a lock-up loop, a swap or chain out of a `likely` catalog
    placement); anything resting on a hypothesis, a category-inferred value or a contact sweep stays `hypothesis`."""
    if final["method"] == "same take":  # the parent's own status
        ref = next(r_ for r_ in row["references"] if r_.get("same_take", {}).get("is"))
        return "likely" if "likely" in ref.get("parent_source", "") else "hypothesis"
    st = STATUS.get(final["method"], "hypothesis")
    if st != "likely" or not row["references"]:
        return st
    for ref in row["references"]:
        if ref["kind"] == "lockup":
            continue
        if ref["kind"] == "swap":
            if c.placement(ref["base_files"][1])[2] != "likely":
                return "hypothesis"
        elif "likely" not in ref.get("parent_source", ""):
            return "hypothesis"
    return st


def placement(t, yaw, status: str) -> dict:
    tr, yr = c.rounded(t, yaw)
    return {"translation_m": tr, "yaw_degrees": yr, "rotation_xyzw": c.quat_xyzw(yr), "status": status}


def catalog_row(fid: int, t, yaw, status: str, decision: str, evidence: str) -> dict:
    e = c.entry(fid)
    cur = e.get("placement")
    return {"receiver_file": fid, "id": e["id"], "path": e["path"], "decision": decision,
            "current": None if cur is None else {k: v for k, v in cur.items() if k != "raw"} | {"has_raw": "raw" in cur},
            "placement": placement(t, yaw, status), "evidence": evidence}


def compact_missing(row: dict) -> dict:
    keep = ("receiver_file", "actor_file", "record", "name", "slots", "owners", "reachable", "kind", "catalog_id",
            "skipped_parents", "proposed", "final")
    out = {k: row.get(k) for k in keep}
    out["references"] = [{k: ref.get(k) for k in ("from", "kind", "mode", "actor_seam_cm", "same_take", "parent_source",
                                                    "continuity", "seam_cm_at_proposal", "owners", "rebase_alternative")
                          if k in ref} for ref in row["references"]]
    for k in ("sibling", "sweep", "unconstrained_contact_pick", "same_take_children", "local"):
        if k in row:
            v = row[k]
            if k == "sweep":
                v = {kk: vv for kk, vv in v.items() if kk != "line"} | {"line_tz_torso_contact_s0": v["line"]}
            if k == "local":
                v = {kk: ({x: y for x, y in vv.items() if x != "torso_sample_list"} if isinstance(vv, dict) else vv)
                     for kk, vv in v.items()}
            out[k] = v
    return out


def proposed(m: dict) -> dict:
    g = m["giant"]
    p159 = m["giant159_pick"]
    rows = [catalog_row(17159, p159["t"], p159["yaw"], "likely", "GP-D1",
                        f"continuity over the front lock-up loop, moved inside its BVH local grid "
                        f"(mean seam {p159['seam_cm']:.2f} cm, torso samples {p159['torso_samples']}/{p159['samples']})")]
    rb = g["160"]["rebase"]["continuity_rounded"]
    rows.append(catalog_row(17161, rb["t"], rb["yaw"], "likely", "GP-D2",
                            "same take as 17158/17159 at t9 52 (0.0 cm); valid with 17160 in the actor-root rebase set"))
    rows.append(catalog_row(17163, g["161"]["catalog"]["t"], g["161"]["catalog"]["yaw"], "likely", "GP-D3",
                            "unchanged values; continuity over the back lock-up loop agrees within "
                            f"{abs(g['161']['continuity']['t'][2] - g['161']['catalog']['t'][2]) * 100:.1f} cm / "
                            f"{abs(g['161']['continuity']['yaw'] - g['161']['catalog']['yaw']):.1f} deg"))
    loc = g["162"]["rebase"]["local"]
    p162 = loc["adjusted"] or loc["centre"]
    rows.append(catalog_row(17165, p162["t"], p162["yaw"], "likely", "GP-D3",
                            "continuity over the back lock-up loop with 17164 in the actor-root rebase set, BVH local "
                            f"grid (mean seam {p162['seam_cm']:.2f} cm, torso samples {p162['torso_samples']})"))
    for mid, ov in sorted(m["kc_overrides_at_5cm"].items()):
        rcv = m["kc"][mid]["files"][1]
        b5 = m["kc"][mid]["by_seam_limit"]["5.0"]
        fam = m["kc"][mid]["family"]
        rows.append(catalog_row(rcv, ov["t"], ov["yaw"], "hypothesis", "GP-D4",
                                f"KC-D4 override: torso samples {fam['torso_samples']} -> {b5['torso_samples']} "
                                f"(pairs {fam['torso_pairs']} -> {b5['torso_pairs']}) at catch seam "
                                f"{b5['seam_cm']:.2f} cm (family {fam['seams']['s14']:.2f} cm)"))
    for rf, row in m["missing"].items():
        f = row["final"]
        st = status_of(row, f)
        rows.append(catalog_row(int(rf), f["t"], f["yaw"], st, "GP-D5",
                                f"{f['method']}: {row['proposed']['from']}"))
    for rec in ("2061", "2064"):
        lk = m["links"][rec]
        ev = lk["start_evidence"]
        if ev and all(e["rebase"]["same_take_cm"]["actor"] < 0.5 and e["rebase"]["same_take_cm"]["receiver"] < 0.5
                      for e in ev):
            p = lk["receiver_placement"]
            rows.append(catalog_row(lk["files"][1], p["t"], p["yaw"], "likely", "GP-D7",
                                    "same take as the base knee strikes at t9 (0.0 cm): the category value is "
                                    "confirmed; drop `raw`"))
    links = {}
    for rec, lk in m["links"].items():
        lp = lk["link_placement"]
        if lp:
            links[rec] = {"source_files": lk["files"], "placement": placement(lp["t"], lp["yaw"], "hypothesis"),
                          "worst_seam_cm": round(max(lp["seams_cm"].values()), 2),
                          "targets": sorted(lp["seams_cm"])}
    for fix in m["same_take_receiver_corrections"]:
        pp, st_edge = fix["placement"], next(e for e in fix["edges"] if e["same_take"])
        status = pp["status"] if pp["status"] in ("likely", "hypothesis") else "hypothesis"
        rs = st_edge["receiver_seam_cm"]
        rows.append(catalog_row(fix["receiver_file"], pp["t"], pp["yaw"], status, "GP-D6",
                                f"same take as {fix['parent_name']} {fix['same_take_parent_files']}: the parent's "
                                f"placement; receiver seam {rs['gp_d6']:.1f} -> {rs['gp_d6_corrected']:.1f} cm with "
                                f"the GP-D6 rebase ({rs['runtime']:.1f} -> {rs['runtime_corrected']:.1f} cm without)"))
    audit = [e for e in m["continuation_actor_jump_audit"] if e["actor_jump_cm"] > 10.0]
    same_take = sorted((e for e in m["continuation_actor_jump_audit"] if e["same_take"]["is"]),
                       key=lambda e: (e["files"][0], e["parent_files"][0]))
    return {
        "catalog_placements": sorted(rows, key=lambda x: (x["decision"], x["receiver_file"])),
        "actor_root_rebase_files_add": {"files": [17160, 17164], "decision": "GP-D2 / GP-D3",
                                        "mechanism": "PairedMoveOptions.rebaseActorRoot (PK-D5)"},
        "kc_d4_family_kept": sorted(set(m["kc"]) - set(m["kc_overrides_at_5cm"])),
        "continuation_pelvis_rebase": {
            "decision": "GP-D6", "edges_over_10cm": len(audit),
            "same_take_edges_over_10cm": sum(1 for e in audit if e["same_take"]["is"]),
            "rule": "Mat.prepareHold, continuation from a finished paired move: if (parent actor file, continuation "
                    "actor file) is listed, set the actor's x/z so the continuation's first pelvis is the parent's last "
                    "drawn pelvis (yaw as applyEnding left it), then align the receiver as today",
            "edges": [{"parent_actor_file": e["parent_files"][0], "actor_file": e["files"][0], "kind": e["kind"],
                       "parent_name": e["parent_name"], "parent_end_turn_deg": round(e["parent_end_turn_deg"], 1),
                       "actor_jump_cm": round(e["actor_jump_cm"], 2),
                       "rebased_actor_cm": round(e["gp_d6_rebased_actor_cm"], 2), "owners": len(e["owners"])}
                      for e in same_take]},
        "link_183_receiver_placements": {"decision": "GP-D7", "by_source_record": links},
    }


def main() -> None:
    w, dest = Path(sys.argv[1]), Path(sys.argv[2])
    scan, facts, m = c.read_json(w / "scan.json"), c.read_json(w / "facts.json"), c.read_json(w / "measure.json")
    blender = c.read_json(w / "sweep_giant159_out.json")["blender"]
    sm = scan["summary"]
    out = {
        "packet": "giant159-kc-followup-packet",
        "blender": blender,
        "conventions": {"units": "metres, +Y up, clips face +Z; seams in cm (mean joint distance)",
                        "placement": "receiver at actor + rotate(t, actorYaw), facing actorYaw + yaw (MOVE-SYSTEM §6.2)",
                        "rounding": "catalog values 0.01 m / 0.5 deg, yaw in (-180, 180]",
                        "bvh": "mathutils BVHTree.overlap of the clips' own Austin reference meshes; torso class = "
                               "joints 0-4 (pelvis, lower abdomen, upper body, neck, head) on both bodies",
                        "rules": m["rules"]},
        "scan": {"summary": sm, "families": scan["families"],
                 "missing": [{k: x[k] for k in ("receiver_file", "actor_file", "record", "name", "slots", "owners",
                                                "reachable", "routes", "parents")} for x in scan["missing"]]},
        "part_a": {"giant": m["giant"], "giant159_sweep": m["giant159_sweep"], "giant159_pick": m["giant159_pick"],
                   "giant_records": facts["giant_records"], "giant_variant_styles": facts["giant_variant_styles"],
                   "missing": {k: compact_missing(v) for k, v in m["missing"].items()}},
        "part_b": {"kc": m["kc"], "overrides": m["kc_overrides_at_5cm"], "facts": facts["kc_moves"]},
        "part_c": {"links": m["links"], "records": {k: {kk: v[kk] for kk in ("record", "name", "files", "link_slot",
                                                                            "flags", "timing", "owners",
                                                                            "playable_owners")}
                                                    for k, v in facts["link_records"].items()}},
        "continuation_actor_jump_audit": m["continuation_actor_jump_audit"],
        "same_take_receiver_corrections": m["same_take_receiver_corrections"],
        "screenshots": [f"screenshots/{name}.jpg" for name in ("giant159", "giant160_162", "kc_review", "link183",
                                                          "missing_lockup", "missing_strike_counters",
                                                          "missing_continuations")],
    }
    out = c.r(out, 2)
    out["proposed_data"] = proposed(m)  # exact catalog values (0.01 m, 0.5 deg, 6-decimal quaternions), not re-rounded
    text = json.dumps(out, indent=1, sort_keys=False) + "\n"
    assert '"raw":' not in json.dumps(out["proposed_data"]), "proposed_data must not carry raw"
    dest.write_text(text)
    print(f"wrote {dest} ({len(text) // 1024} KiB), {len(out['proposed_data']['catalog_placements'])} catalog placements")


if __name__ == "__main__":
    main()
