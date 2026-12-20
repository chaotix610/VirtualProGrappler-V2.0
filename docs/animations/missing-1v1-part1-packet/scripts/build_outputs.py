"""Assembles analysis.json for the missing 1v1 moves packet, part 1 (MISSING-1V1-PART1-SPEC M1-D1..M1-D15).

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Reads facts.json, measure.json, engine.json, the Blender ring/contact outputs and sheets.txt from the work dir. Fails if
proposed_data carries a `raw` field anywhere or a catalog placement (none is proposed: every in-scope clip is a solo
actor clip without pair or placement in data/animations/animations.json).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import m1_common as m  # noqa: E402

r = m.r
KINDS_270 = ("pad", "post", "rope_bottom", "rope_middle", "rope_top")


def ring_270(work: Path, clips: list[dict]) -> dict:
    """Climb and perch (samples < t11) against corner 0's B2 parts for each stand distance / yaw offset."""
    out = {}
    for c in clips:
        fid, t11 = c["file"], c["t11_t12"][0]
        spec = json.loads((work / f"ring_{fid}.json").read_text())
        res = json.loads((work / f"ring_{fid}.out.json").read_text())
        idx = [i for i, f in enumerate(spec["frames"]) if f < t11]
        rows = {}
        for job in res["jobs"]:
            fr = [job["bodies"][0]["frames"][i] for i in idx]
            cell = {}
            for k in KINDS_270:
                cs = [f[k] for f in fr if k in f]
                cell[k] = {"core_pairs": sum(x[4] for x in cs), "deepest_inside_cm": max(x[2] for x in cs),
                           "nearest_cm": min(x[1] for x in cs), "frames_touching": sum(1 for x in cs if x[0])}
            cell["foot_to_middle_rope_min_cm"] = min(f["rope_middle"][5] for f in fr if "rope_middle" in f)
            rows[job["id"].split(":", 1)[1]] = cell
        out[str(fid)] = {"name": c["name"], "samples_checked": [spec["frames"][idx[0]], spec["frames"][idx[-1]]],
                         "step": 2, "variants": rows}
    return out


def ring_apron(work: Path) -> dict:
    res = json.loads((work / "ring_apron.out.json").read_text())
    out = {}
    for job in res["jobs"]:
        fr = job["bodies"][0]["frames"]
        cell = {}
        for k in ("rope_bottom", "rope_middle", "rope_top"):
            cs = [f[k] for f in fr if k in f]
            near = min(x[1] for x in cs)
            cell[k] = {"frames_touching": sum(1 for x in cs if x[0]), "core_pairs": sum(x[4] for x in cs),
                       "nearest_cm": near, "nearest_joint": next(x[3] for x in cs if x[1] == near)}
        out[job["id"]] = cell
    return out


def no_raw(obj, path="proposed_data") -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == "raw":
                raise SystemExit(f"build_outputs: raw field at {path}")
            no_raw(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            no_raw(v, f"{path}[{i}]")


def main() -> None:
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    facts = m.read_json(work / "facts.json")
    meas = m.read_json(work / "measure.json")
    engine = json.loads((work / "engine.json").read_text())
    contact = json.loads((work / "contact.out.json").read_text())
    blender = contact["blender"]
    sheets = (work / "sheets.txt").read_text().split()

    # ---------------------------------------------------------------- 217
    s217 = meas["217"]
    entry_sample, late = {}, {}
    rows217 = []
    for c in s217["clips"]:
        e = c["entry"]
        k = e["kneel_rise_best"]["frame"]
        curve = e["kneel_rise_curve_cm"]
        entry_sample[str(c["file"])] = k
        late[str(c["file"])] = max(curve[k:])
        mid = c["masters"][0]
        best = "standing" if e["stance_12519"]["rigid_cm"] < e["kneel_rise_f0"]["rigid_cm"] else "kneel"
        band = s217["engine_bands"].get(f"{mid}:{best}:toward", {})
        band_away = s217["engine_bands"].get(f"{mid}:kneel:away", {})
        rows217.append({
            "file": c["file"], "name": c["name"], "master": mid, "record": c["record"], "samples": c["samples"],
            "window": c["window"], "end_code": c["end_code"], "end_turn": c["end_turn"], "travel_m": c["travel_m"][1],
            "pelvis_y_m": c["pelvis_y_m"], "entry_seam_cm": {
                "after_first_getup_clip": {k2.replace("after_", ""): v["rigid_cm"] for k2, v in e.items() if k2.startswith("after_")},
                "kneel_rise_f0": e["kneel_rise_f0"]["rigid_cm"], "kneel_rise_last": e["kneel_rise_last"]["rigid_cm"],
                "proposed_sample": k, "proposed": e["kneel_rise_best"]["rigid_cm"], "stance_12519": e["stance_12519"]["rigid_cm"],
                "worst_if_started_at_press_after_sample": r(late[str(c["file"])], 1)},
            "exit_seam_cm": {k2: v["rigid_cm"] for k2, v in c["exit"].items()},
            "engine": {"entry_used": best, "hits": f"{band.get('hits')}/{band.get('runs')}",
                       "effective_hit_cm": band.get("effective_hit_cm"), "reactions": band.get("reactions"),
                       "entry_step_cm": band.get("entry_step_cm"), "exit_step_cm": band.get("exit_step_cm"),
                       "back_turned_target_hits": f"{band_away.get('hits')}/{band_away.get('runs')}"},
            "mesh_gap_cm": {p["id"].split(":")[3]: p["strike_gap_cm"] for p in contact["pairs"]
                            if p["id"].startswith(f"217:{mid}:")},
        })

    # ---------------------------------------------------------------- 218
    s218 = meas["218"]
    rapron = ring_apron(work)
    rows218 = []
    for c in s218["clips"]:
        mid = c["masters"][0]
        band = s218["engine_bands"].get(f"{c['slot']}:{mid}:toward:open:0", {})
        guard = s218["engine_bands"].get(f"{c['slot']}:{mid}:toward:guard:0", {})
        lat = {k.split(":")[-1]: v["hit_count"] for k, v in s218["engine_bands"].items()
               if k.startswith(f"{c['slot']}:{mid}:toward:open:") and not k.endswith(":0")}
        st = c["strikes_at_window"]
        rows218.append({
            "slot": c["slot"], "file": c["file"], "name": c["name"], "master": mid, "record": c["record"],
            "samples": c["samples"], "window": c["window"], "end_code": c["end_code"], "facing_f0_deg": c["facing_f0_deg"],
            "travel_m": c["travel_m"], "strike_radial_m": [min(x["radial_m"] for x in st), max(x["radial_m"] for x in st)],
            "strike_height_m": [min(x["height_m"] for x in st), max(x["height_m"] for x in st)],
            "rope_gaps": sorted({x["rope_gap"] for x in st}), "deepest_joint_radial_m": c["deepest_joint_radial_m"],
            "entry_seam_11745_cm": c["entry_from_11745"]["rigid_cm"], "exit_seam_11745_cm": c["exit_to_11745"]["rigid_cm"],
            "ring_b2": rapron.get(f"{c['slot']}:{c['file']}"),
            "engine": {"hits": f"{band.get('hit_count')}/{band.get('runs')}", "hit_target_radial_cm": band.get("hit_target_radial_cm"),
                       "miss_target_radial_cm": band.get("miss_target_radial_cm"), "reactions": band.get("reactions"),
                       "guard_reactions": guard.get("reactions"), "lateral_hits": lat} if band else None,
            "mesh_gap_cm": {p["id"].split(":")[2]: p["strike_gap_cm"] for p in contact["pairs"] if p["id"].startswith(f"218:{mid}:")},
        })

    # ---------------------------------------------------------------- 225
    s225 = meas["225"]
    rows225 = [{k: c[k] for k in ("file", "name", "masters", "samples", "end_code", "repeat", "loop_seam_cm", "root_travel_m",
                                  "pelvis_y_m", "planted_slip_cm_per_update", "nearest_match_walk", "match_run_11839_pose_cm")}
               | {"entry_seam_11737_cm": c["entry_from_11737"]["rigid_cm"], "exit_seam_11737_cm": c["exit_to_11737"]["rigid_cm"],
                  "reference_roster": len(m.roster_use(225).get(c["masters"][0], [])) if c["masters"] else 0}
               for c in s225["clips"]]

    # ---------------------------------------------------------------- 270
    s270 = meas["270"]
    ring270 = ring_270(work, s270["clips"])
    rows270 = []
    for c in s270["clips"]:
        mid = c["masters"][0]
        summ = s270["engine"]["summary"][str(mid)]
        rows270.append({k: c[k] for k in ("file", "name", "masters", "record", "samples", "t11_t12", "window", "end_code",
                                          "end_turn", "flags", "dive_reach", "dive_aim_joint", "strike_points",
                                          "dive_strike_points", "base_damage", "dive_miss_spirit", "ends_in_pin",
                                          "climb_onset_frame", "on_rope_frames", "sole_above_mat_m", "corner_distance_fit_m",
                                          "perch_facing_deg", "pelvis_m", "strike_centroid_m")}
                       | {"end_seams_cm": {k: v["rigid_cm"] for k, v in c["end_seams"].items()},
                          "engine_head": summ["head"], "proposed_min0": summ["proposed_min0"],
                          "proposed_min100": summ["proposed_min100"],
                          "mesh_gap_at_head_hit_cm": {p["id"].split(":")[2]: p["strike_gap_cm"] for p in contact["pairs"]
                                                      if p["id"].startswith(f"270:{mid}:")},
                          "ring_b2_climb": ring270[str(c["file"])]["variants"]})
    pushes = [x["target_push_before_hit_cm"] for x in s270["engine"]["head_rows"]]

    startup = engine["startup"]
    proposed = {
        "data/animations/animations.json": {
            "set_placement": [],
            "note": "No catalog change: all 31 in-scope clips (217: 11, 218: 3, 225: 12, 270: 5) and the 219/220/221 "
                    "controls are solo actor clips with no pair or placement. Zero raw fields.",
        },
        "phase_b_constants": {
            "M1-D2 recovering attack entry sample (12157 sample index by actor file)": entry_sample,
            "M1-D10 second-rope stand distance cm": 66.0,
            "M1-D11 second-rope aim offset cm (clip frame, dive strike-point centroid at the window's first sample)":
                {k: {"x": v["x"], "z": v["z"]} for k, v in s270["engine"]["aim_offsets_cm"].items()},
            "M1-D11 second-rope minimum travel cm": 0,
            "M1-D10 second-rope reference / clamp / body turn": {"reference": "corner inward", "clamp_deg": 20,
                                                                 "body_yaw_offset_deg": 180},
        },
    }
    no_raw(proposed)

    analysis = {
        "packet": "docs/animations/missing-1v1-part1-packet.md",
        "spec": "docs/combat/MISSING-1V1-PART1-SPEC.md",
        "base": facts["base"],
        "blender": blender,
        "confirmed": {
            "form_l_max_joint_error_m": facts["form_l_max_error_m"],
            "code": facts["code"],
            "ring_b2": {k: facts["ring"][k] for k in ("rope_tiers_above_mat", "rope_planes_abs", "post_c0", "pads_c0", "canvas")},
            "states_registered_at_head": engine["states_registered"],
            "startup_preload": {"singles_files": startup["singles"], "match_dev_files": startup["dev"],
                                "eager_delta_by_slot": startup["delta"]},
            "roster": {slot: {"reference_64": {mm: len(v) for mm, v in facts["roster"][slot]["reference"].items()},
                              "singles": {mm: len(v) for mm, v in facts["roster"][slot]["singles"].items()}}
                       for slot in facts["roster"]},
            "hit_test": "jointStrikeConnects uses geometry.ts distance() (XZ only): each strike joint is a vertical cylinder "
                        "gated to [target lowest joint, +180 cm] (src/game/combat/strikeGeometry.ts:55-56, geometry.ts:49)",
            "dive_replica_matches_probe": s270["engine"]["replica"],
        },
        "measured": {
            "217": {"clips": rows217, "kneel_rise_samples": s217["kneel_rise_samples"]},
            "218": {"clips": rows218, "rope_plane_m": s218["rope_plane_m"], "rope_tiers_above_mat_m": s218["rope_tiers_above_mat_m"]},
            "225": {"clips": rows225, "match_walks": s225["match_walks"]},
            "270": {"clips": rows270, "aim_offsets_cm": s270["engine"]["aim_offsets_cm"],
                    "lying_target_push_before_hit_cm": [min(pushes), max(pushes)],
                    "probe_stand_in": "state 123 launch with flag 8, corner inward 225 deg, clamp 20 (116 is unregistered at HEAD)"},
        },
        "proposed_data": proposed,
        "untraced_or_deferred": [
            "217: the source's get-up window (+0xB2) length and whether a phase-1 press is latched are untraced (M1-D1).",
            "217: 78 (quick recovery) does not lead to 37 in nm-player-states; kept out (M1-D1).",
            "218: the D-pad edge tables 0x8014D220 / 0x8014D218 are read as toward / away from the ring (inferred from the slot names).",
            "218: no source counter for 218 (219's apron counter is the only one); kind-2 apron counter 13070/13071 stays unwired (AG-D4).",
            "225: the entrance code that decodes slot 225 is untraced; no entrance director exists (MATCH-DIRECTOR-SPEC).",
            "270: the source minimum travel for state 116 is untraced (VPG uses 100 for every state but 117/122).",
            "270: the probe launches through the private Turnbuckle.launch with state 123 as a stand-in; Phase B must re-probe 116.",
            "270: the lying target is shoved up to %.0f cm by body separation while the diver is airborne (all dives; deferred)." % max(pushes),
            "220/221: both wrestlers on the apron (state 33, category 112 fixed fills) - out of scope, deferred.",
        ],
        "sheets": [f"docs/animations/missing-1v1-part1-packet/screenshots/{s}.png" for s in sheets],
    }
    m.write_json(dest, analysis)
    print(f"wrote {dest}")


if __name__ == "__main__":
    main()
