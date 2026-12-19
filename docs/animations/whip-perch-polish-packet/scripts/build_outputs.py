"""Writes the packet's machine-readable result (analysis.json): what HEAD confirms, what the probes and Blender measured,
and the proposed data for Phase B (WHIP-PERCH-POLISH-SPEC WP-D1..WP-D10).

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Reads facts.json, measure.json, placements.json, engine_census.json, engine_proposed.json, perch.json and sheets.txt.
Placements use the data/schemas/animations.schema.json form only (translation_m, yaw_degrees, rotation_xyzw, status);
no raw fields.
"""
from __future__ import annotations

import collections
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import wp_common as wp  # noqa: E402

ct = wp.ct
HOLD_SEAM_BOUND_CM = 20.0   # CS-D4 preparePoseStepLimit(20): the per-update step the engine already eases releases at


def engine_rows(engine: dict) -> dict:
    out = {}
    by = collections.defaultdict(list)
    for r in engine["runs"]:
        if not r["id"].startswith("full:"):
            by[r["master"]].append(r)
    for m, rs in sorted(by.items()):
        out[m] = {"runs": len(rs), "runs_with_contact": sum(1 for r in rs if r["contacts"]),
                  "entered": sum(1 for r in rs if r["outcome"].get("entered") is not None),
                  "holds": sum(1 for r in rs if r["outcome"].get("hold")),
                  "finals": {f"{k[0]}/{k[1]}": v for k, v in sorted(collections.Counter(tuple(r["outcome"].get("final", [])) for r in rs).items()) if k},
                  "gaps": dict(sorted(collections.Counter(g for r in rs for g in r["gaps"]).items())),
                  "head_ready": dict(sorted((str(k), v) for k, v in collections.Counter(r["head_ready"] for r in rs if r["head_ready"] is not None).items())),
                  "head_ready_gaps": dict(sorted(collections.Counter(g for r in rs for g in r["head_gaps"]).items())),
                  "errors": sum(len(r["errors"]) for r in rs)}
    return out


def drawn_jump(a, b) -> float:
    return float(np.max(np.linalg.norm(np.asarray(b, float) - np.asarray(a, float), axis=1)))


def hold_seams(engine: dict, conts: list) -> dict:
    out = {}
    for c in conts:
        ca = c["files"]["continuation"][0]
        rows = []
        for r in engine["runs"]:
            if r["master"] != c["parent"]:
                continue
            fr = r["frames"]
            for i in range(1, len(fr)):
                if fr[i]["a"]["f"] == ca and fr[i - 1]["a"]["f"] != ca and fr[i]["a"].get("d") and fr[i - 1]["a"].get("d"):
                    rows.append((drawn_jump(fr[i - 1]["a"]["d"], fr[i]["a"]["d"]), drawn_jump(fr[i - 1]["b"]["d"], fr[i]["b"]["d"]),
                                 fr[i - 1]["a"]["fr"]))
        if rows:
            a = np.array([x[:2] for x in rows])
            out[c["parent"]] = {"handoffs": len(rows), "actor_max_joint_cm": [wp.r(float(np.median(a[:, 0])), 1), wp.r(float(a[:, 0].max()), 1)],
                                "receiver_max_joint_cm": [wp.r(float(np.median(a[:, 1])), 1), wp.r(float(a[:, 1].max()), 1)],
                                "opener_last_drawn_sample": sorted({x[2] for x in rows}),
                                "within_cs_d4_step": bool(a.max() <= HOLD_SEAM_BOUND_CM)}
    return out


def release_seams(engine: dict, meas: dict) -> dict:
    out = {}
    for w in meas["whip"]:
        if w["ending"]["kind"] != "release":
            continue
        run = next((r for r in engine["runs"] if r["master"] == w["master"] and r["id"].startswith("full:")), None)
        if not run or run["outcome"].get("entered") is None:
            continue
        fr = run["frames"]
        k = max(i for i, f in enumerate(fr) if f["a"]["f"] == w["actor"])
        if k + 1 >= len(fr):
            continue
        steps = [drawn_jump(fr[i]["a"]["d"], fr[i + 1]["a"]["d"]) for i in range(k + 1, min(k + 11, len(fr) - 1))]
        out[w["master"]] = {"actor_end_code": ct.timing(w["actor"])["end_code"], "receiver_end_code": ct.timing(w["receiver"])["end_code"],
                            "to": [[fr[k + 1]["a"]["s"], fr[k + 1]["a"]["f"]], [fr[k + 1]["b"]["s"], fr[k + 1]["b"]["f"]]],
                            "actor_jump_cm": wp.r(drawn_jump(fr[k]["a"]["d"], fr[k + 1]["a"]["d"]), 1),
                            "receiver_jump_cm": wp.r(drawn_jump(fr[k]["b"]["d"], fr[k + 1]["b"]["d"]), 1),
                            "actor_next_10_updates_max_step_cm": wp.r(max(steps), 1) if steps else None}
    return out


def row_for(fid: int, actor: int, master: int, record: int, name: str, slots: list, placement: dict, evidence: str) -> dict:
    e = ct.catalog_entry(fid)
    return {"file": fid, "path": f"assets/animations/{e['path']}", "catalog_id": e["id"], "actor_file": actor, "master": master,
            "record": record, "name": name, "slots": slots,
            "placement": {k: placement[k] for k in ("translation_m", "yaw_degrees", "rotation_xyzw", "status")},
            "catalog_at_head": e.get("placement"), "evidence": evidence}


def main():
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    facts = wp.read_json(work / "facts.json")
    meas = wp.read_json(work / "measure.json")
    placed = wp.read_json(work / "placements.json")
    census = wp.read_json(work / "engine_census.json")
    proposed = wp.read_json(work / "engine_proposed.json")
    perch = wp.read_json(work / "perch.json")
    sheets = (work / "sheets.txt").read_text().split()
    whips = {w["master"]: w for w in meas["whip"]}
    rows = {r["master"]: r for r in placed["throws"]}
    eng_census, eng_prop = engine_rows(census), engine_rows(proposed)
    holds = hold_seams(proposed, meas["continuations"])
    holds_head = hold_seams(census, meas["continuations"])
    releases = release_seams(proposed, meas)

    # ---------------------------------------------------------------- proposed data
    set_rows, allow = [], []
    for m in wp.GATED_THROWS:
        w, r = whips[m], rows[m]
        p = r["proposed"]
        ref = r["head"] if p["kept_ct_values"] else r["refined"]
        ev = (f"whip-perch-polish-packet: {'CT values kept (' + p['kept_because'] + ')' if p['kept_ct_values'] else 'J ' + str(r['head']['J']) + ' -> ' + str(ref['J'])} "
              f"(score {r['head']['mesh']['score']} -> {ref['mesh']['score']}, core {ref['mesh']['core']}, grip {ref['mesh']['grip_cm']} cm); "
              f"census connects {ref['entry']['connected']}/{ref['entry']['runs_with_contact']}; "
              f"proposed probe entered {eng_prop[m]['entered']}/{eng_prop[m]['runs']}; tests {'+'.join(k.split('_')[0] for k, v in r['tests'].items() if v and k != 'promote') or '-'}")
        set_rows.append(row_for(w["receiver"], w["actor"], m, w["record"], w["name"], [s + 1 for s in w["slots"]], p, ev))
        if r["tests"]["promote"]:
            allow.append({"master": m, "record": w["record"], "name": w["name"]})
    edges, deferred_edges = [], []
    for c in placed["continuations"]:
        ca, cb = c["files"]["continuation"]
        pa = c["files"]["opener"][0]
        parent_promoted = rows[c["parent"]]["tests"]["promote"]
        if c["placement"]:
            record = next(x["record"] for x in meas["continuations"] if x["parent"] == c["parent"])
            set_rows.append(row_for(cb, ca, c["child"], record, wp.master_name(c["child"]), [], c["placement"],
                                    f"whip-perch-polish-packet: CS-D1 rebase fit residual {c['fit']['residual_cm']} cm on the proposed opener placement; "
                                    f"CS-D2 status follows the opener ({c['placement']['status']})"))
        edge = {"continuation_actor_file": ca, "parent_actor_file": pa, "parent_master": c["parent"], "continuation_master": c["child"],
                "override": ({"translation": {"x": c["edge_override_cm_deg"]["x"], "y": 0, "z": c["edge_override_cm_deg"]["z"]},
                              "yaw": c["edge_override_cm_deg"]["yaw"]} if c["edge_override_cm_deg"] else None)}
        (edges if parent_promoted else deferred_edges).append(edge)
    sbd = next(p for p in perch["contact"] if p["master"] == 4250)
    sbd_row = row_for(15725, 15724, 4250, 716, "Super Back Drop", [142],
                      {**sbd["placement"], "status": "likely"},
                      f"whip-perch-polish-packet: values unchanged (CT); skinned contact score {sbd['score']} on the worse pairing; "
                      "receiver first sample 0.91 cm from the stable perch; torso-only perch arc passes 8/8 checks on both sides (WP-D8)")
    set_rows.append(sbd_row)
    set_rows.sort(key=lambda x: x["file"])
    proposed_data = {
        "data/animations/animations.json": {"set_placement": set_rows},
        "src/data/combat/whipCatches.ts approvedThrowRecords (WP-D2)": {"add": [[a["master"], a["record"]] for a in allow],
                                                                        "names": {a["master"]: a["name"] for a in allow}},
        "src/data/combat/whipCatches.ts isApprovedPerchGrab (WP-D8)": {
            "add": [{"slot": 142, "master": 4250, "record": 716, "actor_file": 15724, "receiver_file": 15725, "arc": "torso_only"}],
            "keep_excluded": [{"slot": 141, "master": 4230, "record": 714, "why": "attacker head 26.6 cm through the rope plane at the CT placement; no placement clears it while keeping the grip (WP-D7)"}]},
        "src/game/combat/standingCounters.ts clearPerchArc (WP-D8)": {
            "rule": "torso_only: the post clearance (30 cm) and the rope-plane rule (receiver tolerance 4 cm) apply to pelvis, lower-abdomen, "
                    "upper-body, neck and head only, and the post clearance only below the B2 post top (231.3 cm); the last pelvis must stay inside",
            "scope": "every approved perch grab (Throw passes it as it passes HEAD's all-joint rule)",
            "variant_pass": {f"{a['master']}/{a['file']}": a["variant_pass"] for a in perch["arcs"]}},
        "src/ui/combat/strikePreview.ts standingCounters ready (WP-D3)": {
            "rule": "accept a hold/pin ending when its continuation actor and receiver clips load, the continuation receiver has a finite "
                    "placement, and fittedContinuationParents maps the continuation actor file to the opener actor file",
            "needed_by": [m for m in allow_masters_with_holds(allow, whips)]},
        "src/data/combat/pairedHandoffs.ts fittedContinuationParents (WP-D4)": {"add": edges, "deferred_until_parent_is_enabled": deferred_edges},
        "src/game/combat/moveEndings.ts ACTOR_LYING_FILES": {
            "add": [], "why": "no promoted release throw's attacker ends lying except Mountain Bomb (14928, end code 20), already listed; "
                              "Super Back Drop's 15724 is already listed"},
    }

    analysis = {
        "packet": "docs/animations/whip-perch-polish-packet.md",
        "spec": "docs/combat/WHIP-PERCH-POLISH-SPEC.md",
        "base": facts["git"]["base"],
        "blender": next(iter({wp.read_json(f).get("blender") for f in sorted(work.glob("w3*.out.json"))})),
        "confirmed": {"head_code": facts["head_code"], "records": facts["records"], "files": facts["files"],
                      "form_l_max_joint_error_m": facts["form_l_max_joint_error_m"], "models": facts["models"],
                      "b2_groups": facts["b2_groups"], "post_axes_m": facts["post_axes_m"], "ring_parts": facts["ring_parts"],
                      "preload": proposed["preload"], "ring_sim": proposed["ring"]},
        "measured": {
            "placement_rule": {"objective": "J = score + max(0, snap_median - 20 cm) / 10 + |yaw - 180| / 20", "envelope": placed["envelope"],
                               "tests": {"W1": "interior optimum on the bounded lattice (x, d 4 cm, yaw 5 deg; yaw 160-200, d >= -0.10 m)",
                                         "W2": "fit inside the approved envelope (score <= 3, grip <= 3 cm, core <= worst approved control)",
                                         "W3": "every census run with a contact connects (CT-D2 snap <= 45 cm / 15 cm)",
                                         "W4": "release/link ending, or a continuation fit with residual <= 5 cm and actor step <= 5 cm",
                                         "W5": "catch window opens before the runner passes (t3 < 16)"}},
            "throws": [{**{k: v for k, v in rows[m].items() if k not in ("pairings",)}, "engine_census": eng_census.get(m), "engine_proposed": eng_prop.get(m),
                        "release_seam": releases.get(m), "catch_window": whips[m]["catch_window"], "ending": whips[m]["ending"],
                        "key": whips[m]["key"]} for m in sorted(rows)],
            "continuations": [{**c, "hold_seam_engine": holds.get(c["parent"]), "hold_seam_engine_census": holds_head.get(c["parent"]),
                               "measure": next(x for x in meas["continuations"] if x["parent"] == c["parent"])} for c in placed["continuations"]],
            "choke_lift_regular_edge": meas["choke_lift_regular_edge"],
            "perch": {"authored": meas["perch"], "arcs": perch["arcs"], "post_top_cm": perch["post_top_cm"], "ring": perch["ring"],
                      "contact": perch["contact"], "seams": perch["seams"],
                      "offset_sweep": perch["offset_sweep"]},
        },
        "proposed_data": proposed_data,
        "untraced_or_deferred": {
            "lou_thesz_presses": "3242 / 3252: t3 = 16 (24 / 16 updates after the press on held slot 92); the runner passes the catcher first, "
                                 "so no census run has an in-window contact; placements proposed as hypothesis, continuation edges deferred (WP-D5)",
            "approved_controls": {m: eng_prop.get(m) for m in (3212, 3312, 3512)},
            "release_48_to_1_pop": release_pop(releases, perch),
        },
        "sheets": [f"docs/animations/whip-perch-polish-packet/screenshots/{s}.png" for s in sheets],
    }
    wp.write_json(dest, analysis)
    print(f"analysis: {len(set_rows)} placements ({sum(r['placement']['status'] == 'likely' for r in set_rows)} likely), "
          f"{len(allow)} allow-list additions, {len(edges)} fitted edges (+{len(deferred_edges)} deferred), 1 perch grab")


def release_pop(releases: dict, perch: dict) -> dict:
    """WP-D10: the drawn step over the ten updates after a whip or perch release, split by the attacker's release state."""
    steps = {48: [], 49: []}
    for s in releases.values():
        if s:
            steps[s["to"][0][0]].append(s["actor_next_10_updates_max_step_cm"])
    for rows in perch["seams"].values():
        for r in rows:
            if r.get("entered") and "actor" in r["ending"]:
                steps[r["ending"]["actor"]["next"][0]].append(r["ending"]["actor"]["next_updates_max_step_cm"])
    return {"note": "releases that return the attacker to state 48 (approved ones included) show a large drawn step within ten updates, "
                    "at the 48 -> 1 switch (12519 / 12157 -> 11737); releases straight to 49 do not; outside this packet's scope (WP-D10)",
            "to_48_max_step_cm": [min(steps[48]), max(steps[48])], "to_49_max_step_cm": [min(steps[49]), max(steps[49])],
            "releases": {"to_48": len(steps[48]), "to_49": len(steps[49])}}


def allow_masters_with_holds(allow: list, whips: dict) -> list:
    return [a["master"] for a in allow if whips[a["master"]]["ending"]["kind"] in ("hold", "pin")]


if __name__ == "__main__":
    main()
