"""Reproducible headless survey for the Package H (Increment 2) source packet.

Run from the repository root (about 10 s):

    python3 -I docs/animations/ring-positions-inc2-packet/scripts/survey.py

Writes `docs/animations/ring-positions-inc2-packet/analysis.json`:

- identity: `asset.extras.animation_file == animations[0].extras.file`, catalog id, file map,
  `identical_to`, sample-for-sample duplicates, for every GLB in scope (whips, rope rebounds,
  apron grapples, turnbuckle climbs, tree of woe / whip-corner clips, Austin/Rock dives and taunts);
- timing: `nm-engine-animations.csv` and `nm-move-timing.csv` joins (never filled from samples;
  missing rows are reported as `UNVERIFIED`);
- end turns: yaw search of the final pose against the next-state reference pose, compared with
  the engine convention `endTurn = -end_turn_units * 360 / 4096` and with the raw CSV sign;
- Irish whip chains, release kinematics and the 12 -> 3 run handoff;
- rope-rebound chains and run handoffs;
- turnbuckle anchors solved from the perched feet against `nm-ring-geometry.csv` (rope corner
  (230, 230), post (280, 280), apron centre line 265, tangential limit 178), climb-down landings;
- Austin/Rock dive and taunt slots resolved through `nm-resolved-movesets.csv`, with start-pose
  continuity from the perch 12092 and flight timing;
- apron-grapple pair kinematics (surface drops, shared endings, identical move records), plus the
  recorded Blender 5.0.1 placement study (`BLENDER_APRON_STUDY`, produced by `inc2_review.py`).

Never modifies any GLB, catalog, CSV or source file.
"""
from __future__ import annotations

import csv
import json
import math
import sys
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
import glb_tools as gt  # noqa: E402

PACKET = SCRIPT_DIR.parent
OUT = PACKET / "analysis.json"
MANIFEST = PACKET / "proposed-catalog-manifest.json"
DATA = gt.REPO / "data" / "reference" / "no-mercy"
J = gt.J

# Ring geometry, game units (nm-ring-geometry.csv; MOVEMENT §2.6)
ROPE, APRON_IN, APRON_OUT, APRON_CENTRE, SKIRT, APRON_HALF = 230.0, 235.0, 295.0, 265.0, 280.0, 208.0
CORNER, POST = (230.0, 230.0), (280.0, 280.0)
ROPE_BAND_TOP_M = 1.30          # 220 - 90
IN_CORNER_RADII = {"run end": 43.84, "standing": 56.57, "refuse diagonal run": 73.54}
MIN_RADIUS = 30.0

DIRS = {
    "shared/irish-whip": "irish whip",
    "shared/running/rope-rebounds": "rope rebounds",
    "shared/apron/grapples": "apron grapples",
    "shared/turnbuckle/climbing": "turnbuckle climbing",
    "shared/turnbuckle/corner": "corner",
    "moves/irish-whip/corner-counters": "whip corner counters (slot 207)",
    "moves/ringside/pull-out-of-ring": "pull out of ring (identical to apron kind 5)",
}
# Explicit candidates outside those directories, each chosen by a CSV row, a slot-map note,
# a state sample animation, an id adjacency to a whip pair, or an Austin/Rock moveset slot.
EXTRA = {
    11902: "apron grapple attempt (no CSV)", 11903: "apron grapple attempt (no CSV)",
    16870: "slot 154 actor (record 746)", 16871: "slot 154 receiver (record 746)",
    11995: "whip candidate (id adjacency, unidentified)", 11997: "whip candidate (id adjacency, unidentified)",
    12835: "whip candidate (id adjacency, unidentified)", 13036: "whip candidate (id adjacency, unidentified)",
    13038: "whip candidate (id adjacency, unidentified)", 13040: "whip candidate (id adjacency, unidentified)",
    15258: "whip candidate (named by similarity)",
    12055: "25 stop and turn (engine CSV)", 12079: "hit -> end code 10 (52 tree of woe)",
    11839: "run cycle (styles 0-3)", 11842: "run cycle (style 6)", 11843: "run during a move, kind 1",
    11844: "run during a move, kind 2", 11835: "run start",
    16566: "dive slot 256/263 (Austin, Rock)", 16572: "dive slot 257 (Austin)",
    16635: "dive slot 261 (Austin)", 16636: "dive slot 261 receiver (Austin)",
    16643: "dive slot 261/264 (Rock)", 16644: "dive slot 261/264 receiver (Rock)",
    16602: "dive slot 264 (Austin)", 16603: "dive slot 264 receiver (Austin)",
    17144: "top-rope taunt slot 233 (Rock)", 17147: "top-rope taunt slot 233 (Austin)",
    17153: "apron taunt slot 234 (Austin, Rock)", 16817: "corner attack slot 270 (Austin)",
    16820: "apron dive slot 271 (Austin, Rock)", 16822: "running apron dive slot 272 (Austin)",
}
REFERENCE = {12519: "48 back to stance", 12092: "10 perched", 11745: "apron stance", 12520: "lying face up",
             12521: "lying face down", 12562: "51 doubled over", 12556: "50 dazed A", 12056: "24 stuck (7)",
             12057: "24 stuck (8)", 12076: "52 tree of woe loop"}
WRESTLERS = {0: "The Rock", 4: "Steve Austin"}
AUSTIN_ROCK_SLOTS = [86, 87, 88, 89, 90, 91, 92, 93, 154, 200, 202, 204, 207, 233, 234, 256, 257, 261, 262,
                     263, 264, 270, 271, 272]


# ----------------------------------------------------------------------------- helpers

def r3(v, n=3):
    return [round(float(x), n) for x in v]


def ang(a: float) -> float:
    return (a + 180.0) % 360.0 - 180.0


def index_glbs() -> dict[int, list[str]]:
    out: dict[int, list[str]] = {}
    for p in sorted(gt.ASSETS.rglob("*.glb")):
        h = gt.header(p)
        out.setdefault(h["asset_animation_file"], []).append(str(p.relative_to(gt.ASSETS)))
    return out


def F(paths, fid):
    return gt.decode(paths[fid][0])["frames"]


def shape(p, dy=0.0):
    q = gt.pelvis_relative(p)
    q[:, 1] -= dy
    return q


def best_yaw(pose, ref, dy=0.0):
    a, b = shape(pose, dy), shape(ref)
    best = (0.0, 1e9)
    for t in np.arange(-180.0, 180.0, 1.0):
        d = gt.max_joint_cm(a, gt.roty(b, t))
        if d < best[1]:
            best = (float(t), d)
    t0 = best[0]
    for t in np.arange(t0 - 1.0, t0 + 1.0, 0.1):
        d = gt.max_joint_cm(a, gt.roty(b, t))
        if d < best[1]:
            best = (float(t), d)
    return round(ang(best[0]), 1), round(best[1], 1)


def csv_row(fid):
    r = gt.engine_rows().get(fid)
    if not r:
        return None
    return {
        "length_updates": int(r["length_updates"]), "frames": int(r["frames"]),
        "end_code": int(r["end_code"]), "end_code_next_state": r["end_code_next_state"],
        "end_turn_units": int(r["end_turn_units"]), "end_turn_deg": float(r["end_turn_deg"]),
        "engine_end_turn_deg": round(-int(r["end_turn_units"]) * 360 / 4096, 1),
        "travel_units": [int(r["travel_x"]), int(r["travel_y"]), int(r["travel_z_forward"])],
        "used_by": r["used_by"], "anvil_name": r["anvil_name"],
    }


def timing_rows(fid):
    out = []
    for r in gt.move_timing_rows().get(fid, []):
        out.append({
            "record": int(r["record_index"]), "record_name": r["name"], "role": r["role"],
            "anvil_anim_name": r["anvil_anim_name"], "length_half_frames": int(r["length_half_frames"]),
            "end_code": int(r["end_code"]) if r["end_code"] else None, "end_state": r["end_state_if_record_lets_it_pick"],
            "end_angle_deg": float(r["end_angle_deg"]) if r["end_angle_deg"] else None,
            "location_code_t0_low": int(r["location_after_t0_low"] or 0), "t0_high": int(r["t0_high"] or 0),
            "t11_flight_start": int(r["t11_motion_effect_frame"] or 0),
            "t12_flight_end": int(r["t12_motion_effect_value"] or 0),
            "t16_location_switch": r["t16_location_switch_or_table_break_frame"] or None,
        })
    return out


def end_ref(code, last_y, family):
    if family == "turnbuckle climbing":
        return (12092, 0.0) if last_y > 1.5 else (12519, round(last_y - 0.9, 1) if abs(last_y - 0.9) > 0.2 else 0.0)
    if code is None:
        return None, None
    if code in (20, 22, 46):
        return 12520, None
    if code in (21, 23, 47):
        return 12521, None
    if code == 3:
        return 12562, None
    if code == 4:
        return 12556, None
    if code == 7:
        return 12056, None
    if code == 8:
        return 12057, None
    if code in (0, 1, 9, 12, 13):
        return 12519, None
    return None, None


# ----------------------------------------------------------------------------- inventory

def survey_file(fid, rel, family, paths, refs):
    c = gt.decode(rel)
    Fr = c["frames"]
    pel = Fr[:, 0]
    trav = pel[-1] - pel[0]
    cat = gt.catalog_by_path().get(rel) or {}
    row = csv_row(fid)
    mt = timing_rows(fid)
    e = {
        "file": fid, "path": rel, "family": family, "anim_name": c["animation_name"],
        "catalog_id": cat.get("id"), "in_animation_file_map": fid in gt.file_map(),
        "identical_to": [d["id"] for d in cat.get("identical_to", [])],
        "embedded_id_ok": c["asset_animation_file"] == c["animation_extras_file"] == fid,
        "samples": c["samples"], "played_half_frames": c["played_half_frames"], "time_step_ok": bool(c["time_step_ok"]),
        "engine_csv": row, "move_timing": mt,
        "timing_status": "engine CSV" if row else ("move timing (record)" if mt else "UNVERIFIED: no CSV row"),
        "pelvis_y_m": {"first": round(float(pel[0, 1]), 3), "last": round(float(pel[-1, 1]), 3),
                       "min": round(float(pel[:, 1].min()), 3), "max": round(float(pel[:, 1].max()), 3)},
        "root_travel_m": r3(trav), "horizontal_travel_m": round(float(math.hypot(trav[0], trav[2])), 3),
        "loop_wrap_cm": round(gt.max_joint_cm(Fr[0], Fr[-1]), 1),
        "start_posture": gt.posture_label(gt.body_frame(Fr[0])),
    }
    if row:
        e["csv_length_minus_played_half_frames"] = row["length_updates"] - c["played_half_frames"]
    elif mt:
        e["csv_length_minus_played_half_frames"] = mt[0]["length_half_frames"] - c["played_half_frames"]
    code = row["end_code"] if row else None
    rid, dy = end_ref(code, float(pel[-1, 1]), family)
    if rid is not None and rid in refs:
        dy = 0.0 if dy is None else dy
        yaw, dist = best_yaw(Fr[-1], refs[rid], dy)
        if rid == 12519 and family == "turnbuckle climbing":     # outside climb-downs end on the apron
            y2, d2 = best_yaw(Fr[-1], refs[11745], dy)
            if d2 < dist:
                rid, yaw, dist = 11745, y2, d2
        ef = {"reference": rid, "glb_end_facing_deg": yaw, "match_cm": dist}
        if row:
            ef["csv_end_turn_deg"] = row["end_turn_deg"]
            ef["engine_end_turn_deg"] = row["engine_end_turn_deg"]
            ef["error_engine_deg"] = round(abs(ang(yaw - row["engine_end_turn_deg"])), 1)
            ef["error_raw_csv_deg"] = round(abs(ang(yaw - row["end_turn_deg"])), 1)
        e["end_facing"] = ef
    return e


def duplicates(entries):
    out, by_n = [], {}
    for e in entries:
        by_n.setdefault(e["samples"], []).append(e)
    for group in by_n.values():
        for i, a in enumerate(group):
            for b in group[i + 1:]:
                d = gt.max_joint_cm(gt.decode(a["path"])["frames"].reshape(-1, 3),
                                    gt.decode(b["path"])["frames"].reshape(-1, 3))
                if d < 0.5:
                    out.append({"files": [a["file"], b["file"]], "max_joint_cm_all_samples": round(d, 2)})
    return sorted(out, key=lambda x: x["files"])


def end_turn_sign_check(entries):
    rows = []
    for e in entries:
        ef, row = e.get("end_facing"), e.get("engine_csv")
        if not ef or not row or "error_engine_deg" not in ef:
            continue
        if abs(row["end_turn_deg"]) < 5:
            continue
        rows.append({"file": e["file"], "csv_end_turn_deg": row["end_turn_deg"],
                     "engine_end_turn_deg": row["engine_end_turn_deg"], "glb_end_facing_deg": ef["glb_end_facing_deg"],
                     "match_cm": ef["match_cm"], "error_engine_deg": ef["error_engine_deg"],
                     "error_raw_csv_deg": ef["error_raw_csv_deg"],
                     "engine_sign_better": ef["error_engine_deg"] < ef["error_raw_csv_deg"]})
    return {"checked": len(rows), "engine_sign_better": sum(r["engine_sign_better"] for r in rows), "rows": rows}


# ----------------------------------------------------------------------------- Irish whip

WHIP_PAIRS = [  # (label, actor, target), paired by equal sample count and adjacent ids, checked below
    ("start", 11981, 11982), ("release", 11983, 11984), ("release kind 3 / target kind 6", 11986, 11985),
    ("release kind 2 / target kind 7", 11987, 11988), ("start kind 3", 11989, 11990),
    ("start kind 2", 11991, 11992), ("start kind 4", 11993, 11994), ("11995 / 11996", 11995, 11996),
    ("11997 / 11998", 11997, 11998), ("actor kind 4 / 12000", 11999, 12000), ("kind 5", 12823, 12824),
    ("13036 / 13037", 13036, 13037), ("13038 / 13039", 13038, 13039),
]
WHIP_SINGLES = [12001, 12002, 12825, 12826, 12834, 12835, 13040, 15258]
RUN_CYCLES = [11839, 11842, 11843, 11844]


def pose_dist(a, b):
    return round(gt.max_joint_cm(a, b), 1)


def irish_whip(paths, refs):
    out = {"pairs": [], "chains": [], "end_poses": {}, "run_handoff": {}, "state_sample_animations": {}}
    for label, a, t in WHIP_PAIRS:
        A, T = F(paths, a), F(paths, t)
        out["pairs"].append({
            "label": label, "actor": a, "target": t, "samples": [len(A), len(T)],
            "equal_length": len(A) == len(T),
            "actor_pelvis_first_last": [r3(A[0, 0], 2), r3(A[-1, 0], 2)],
            "target_pelvis_first_last": [r3(T[0, 0], 2), r3(T[-1, 0], 2)],
            "actor_end_vs_12519": best_yaw(A[-1], refs[12519]),
        })
    # shared-origin chains: a release clip is authored in its start clip's origin
    for s_lab, sa, st in (("start", 11981, 11982), ("start kind 2", 11991, 11992)):
        for r_lab, ra, rt in (("release", 11983, 11984), ("release kind 3 / target kind 6", 11986, 11985),
                              ("release kind 2 / target kind 7", 11987, 11988)):
            SA, ST, RA, RT = F(paths, sa), F(paths, st), F(paths, ra), F(paths, rt)
            out["chains"].append({
                "start": [sa, st], "release": [ra, rt], "start_label": s_lab, "release_label": r_lab,
                "actor_handoff_cm": pose_dist(SA[-1], RA[0]), "target_handoff_cm": pose_dist(ST[-1], RT[0]),
                "actor_shape_cm": pose_dist(shape(SA[-1]), shape(RA[0])),
                "target_shape_cm": pose_dist(shape(ST[-1]), shape(RT[0])),
            })
    # every whip-family clip's end pose against stance / lying / doubled-over references
    for fid in sorted({x for _, a, t in WHIP_PAIRS for x in (a, t)} | set(WHIP_SINGLES)):
        Fr = F(paths, fid)
        last_y = float(Fr[-1, 0, 1])
        dy = min((-0.9, 0.0, 0.9), key=lambda s: min(abs(last_y - s - float(refs[r][0, 1])) for r in (12519, 12520, 12521)))
        best = None
        for r in (12519, 12520, 12521, 12562, 12556):
            yaw, d = best_yaw(Fr[-1], refs[r], dy)
            if best is None or d < best[2]:
                best = (r, yaw, d)
        out["end_poses"][str(fid)] = {"reference": best[0], "yaw_deg": best[1], "match_cm": best[2],
                                      "inferred_surface_change_m": dy, "start_vs_11981_cm": pose_dist(shape(Fr[0]), shape(F(paths, 11981)[0])),
                                      "start_vs_11982_cm": pose_dist(shape(Fr[0]), shape(F(paths, 11982)[0]))}
    # 12 -> 3: the whipped release end against the run cycles (best frame and yaw)
    for rel in (11984, 11985, 11988):
        R = F(paths, rel)
        vel = (R[-1, 0] - R[-4, 0]) / 3.0     # metres per update over the last 3 updates
        rows = []
        for rc in RUN_CYCLES:
            C = F(paths, rc)
            best = None
            for f in range(len(C)):
                yaw, d = best_yaw(R[-1], C[f])
                if best is None or d < best[2]:
                    best = (f, yaw, d)
            rows.append({"run_clip": rc, "best_frame": best[0], "yaw_deg": best[1], "match_cm": best[2]})
        out["run_handoff"][str(rel)] = {
            "end_pelvis_velocity_units_per_update": r3(vel * 100, 1),
            "forward_speed_units_per_update": round(float(vel[2] * 100), 1),
            "run_speeds_units_per_update": {"level 0": 9.0, "level 1": 10.5, "level 2": 12.0, "level 3": 13.5},
            "best_run_matches": sorted(rows, key=lambda r: r["match_cm"]),
        }
    for sid in (11, 12):
        r = gt.state_rows()[sid]
        out["state_sample_animations"][str(sid)] = r["sample_animations"]
    out["timing"] = "UNVERIFIED: none of the whip-family GLBs has a row in nm-engine-animations.csv or nm-move-timing.csv"
    return out


# ----------------------------------------------------------------------------- rope rebounds

def rope_rebounds(paths, refs):
    out = {}
    C = F(paths, 11839)
    pairs = [("run -> in", 11839, 11953), ("in -> out", 11953, 11954), ("out -> run", 11954, 11839),
             ("counter hold in -> out", 11955, 11956), ("in -> turn round", 11953, 11958), ("run -> 11957", 11839, 11957)]
    rows = []
    for lab, a, b in pairs:
        A, B = F(paths, a), F(paths, b)
        best = None
        if a == 11839:
            for f in range(len(A)):
                yaw, d = best_yaw(A[f], B[0])
                if best is None or d < best[2]:
                    best = (f, yaw, d)
            rows.append({"step": lab, "from": a, "to": b, "best_run_frame": best[0], "yaw_deg": best[1], "shape_cm": best[2]})
        elif b == 11839:
            for f in range(len(B)):
                yaw, d = best_yaw(A[-1], B[f])
                if best is None or d < best[2]:
                    best = (f, yaw, d)
            rows.append({"step": lab, "from": a, "to": b, "best_run_frame": best[0], "yaw_deg": best[1], "shape_cm": best[2]})
        else:
            yaw, d = best_yaw(A[-1], B[0])
            rows.append({"step": lab, "from": a, "to": b, "yaw_deg": yaw, "shape_cm": d,
                         "render_cm_same_origin": pose_dist(A[-1], B[0])})
    out["continuity"] = rows
    out["phase_rule"] = "MOVEMENT §4.3: in 5 updates (hold), out 13 updates (code-driven full speed); clips carry only 0.01-0.03 m"
    return out


# ----------------------------------------------------------------------------- turnbuckle

def climbs(paths, refs):
    out = {"ring_climbs": [], "apron_climbs": [], "climb_downs": [], "perch": {}}
    P = F(paths, 12092)[0]
    feet = (P[J("left-foot")] + P[J("right-foot")]) / 2
    out["perch"] = {"pelvis_y_m": round(float(P[0, 1]), 3), "feet_y_m": round(float(feet[1]), 3),
                    "feet_above_rope_band_top_m": round(float(feet[1]) - ROPE_BAND_TOP_M, 3),
                    "feet_offset_from_pelvis_m": r3(feet - P[0], 3)}
    for fid, kind in ((12084, 1), (12085, 2), (12086, 3), (12087, 4)):
        C = F(paths, fid)
        fe = (C[-1, J("left-foot")] + C[-1, J("right-foot")]) / 2
        row = csv_row(fid)
        d0_feet_on_corner = float(fe[2]) * 100        # start radial distance (units) putting the feet on the rope corner
        yaw, d = best_yaw(C[-1], P)
        rows = {}
        for name, rad in IN_CORNER_RADII.items():
            feet_beyond = d0_feet_on_corner - rad        # feet past the rope corner toward the post (units)
            rows[name] = {"start_radius_units": rad, "feet_past_rope_corner_units": round(feet_beyond, 1),
                          "feet_on_corner_post_segment": 0.0 <= feet_beyond <= 70.71}
        out["ring_climbs"].append({
            "file": fid, "kind": kind, "updates": row["length_updates"], "rise_m": round(float(C[-1, 0, 1] - C[0, 0, 1]), 3),
            "perch_pelvis_y_m": round(float(C[-1, 0, 1]), 3), "end_feet_m": r3(fe), "end_vs_12092": {"yaw_deg": yaw, "cm": d},
            "engine_end_turn_deg": row["engine_end_turn_deg"], "perch_facing": "out (toward the post)" if abs(yaw) < 90 else "in (toward the ring)",
            "start_radius_for_feet_on_rope_corner_units": round(d0_feet_on_corner, 1),
            "max_forward_joint_m": round(float(C[:, :, 2].max()), 3), "by_in_corner_radius": rows,
        })
    # apron climbs: solve the start (side 0, facing the ring = world -z) that puts the perched feet on the rope corner
    for fid in (12093, 12094, 12095, 12096):
        C = F(paths, fid)
        fe = (C[-1, J("left-foot")] + C[-1, J("right-foot")]) / 2
        row = csv_row(fid)
        yaw, d = best_yaw(C[-1], P)
        w = gt.roty(np.array([fe[0], 0.0, fe[2]]), 180.0) * 100     # facing world -z (yaw 180)
        corner_x = CORNER[0] if w[0] > 0 else -CORNER[0]
        start = (corner_x - w[0], CORNER[1] - w[2])
        out["apron_climbs"].append({
            "file": fid, "updates": row["length_updates"], "in_file_map": fid in gt.file_map(),
            "end_feet_local_m": r3(fe), "end_vs_12092": {"yaw_deg": yaw, "cm": d},
            "csv_end_turn_deg": row["end_turn_deg"], "engine_end_turn_deg": row["engine_end_turn_deg"],
            "corner_reached_from_side_0": "c0 (+x)" if corner_x > 0 else "c3 (-x)",
            "solved_start_units": {"tangential": round(abs(start[0]), 1), "radial": round(start[1], 1)},
            "apron_centre_line_error_units": round(start[1] - APRON_CENTRE, 1),
            "tangential_vs_limit_178_units": round(abs(start[0]) - (APRON_HALF - MIN_RADIUS), 1),
            "perch_facing_world_deg": round(ang(180.0 + row["engine_end_turn_deg"]), 1),
        })
    # climb-downs from a perch whose feet sit on the rope corner c0, facing out (yaw 45) or in (yaw -135)
    for fid, facing in ((12090, "out"), (12089, "in"), (12097, "in"), (12098, "in"), (12097, "out"), (12098, "out")):
        C = F(paths, fid)
        row = csv_row(fid)
        yaw0 = 45.0 if facing == "out" else -135.0
        fe0 = (C[0, J("left-foot")] + C[0, J("right-foot")]) / 2
        base = np.array(CORNER) / 100 - np.array([gt.roty(fe0 - C[0, 0], yaw0)[0], gt.roty(fe0 - C[0, 0], yaw0)[2]])
        endp = gt.roty(C[-1, 0] - C[0, 0], yaw0)
        land = (base + np.array([endp[0], endp[2]])) * 100
        x, z = land
        area = "ring" if max(abs(x), abs(z)) <= ROPE - MIN_RADIUS else (
            "apron" if (APRON_IN <= z <= APRON_OUT and abs(x) <= APRON_HALF) or (APRON_IN <= x <= APRON_OUT and abs(z) <= APRON_HALF)
            else ("apron corner square (no box)" if APRON_IN <= x <= APRON_OUT and APRON_IN <= z <= APRON_OUT else "other"))
        end_world = ang(yaw0 + (row["engine_end_turn_deg"] if row else 0.0))
        out["climb_downs"].append({
            "file": fid, "perch_facing": facing, "updates": row["length_updates"], "drop_m": round(float(C[-1, 0, 1] - C[0, 0, 1]), 3),
            "start_vs_12092_cm": best_yaw(C[0], P)[1], "landing_pelvis_units": [round(float(x), 1), round(float(z), 1)],
            "landing_area": area, "engine_end_turn_deg": row["engine_end_turn_deg"], "end_facing_world_deg": round(end_world, 1),
            "end_vs_12519": best_yaw(C[-1], refs[12519]),
        })
    return out


# ----------------------------------------------------------------------------- dives and taunts

def austin_rock_slots(paths, refs):
    mm = {r["master_id"]: r for r in csv.DictReader((DATA / "nm-master-moves.csv").open(newline=""))}
    out = []
    for r in csv.DictReader((DATA / "nm-resolved-movesets.csv").open(newline="")):
        w, slot = int(r["wrestler_id"]), int(r["slot"])
        if w not in WRESTLERS or slot not in AUSTIN_ROCK_SLOTS:
            continue
        m = mm.get(r["master_id"], {})
        att = int(m["attacker_anim_file"]) if m.get("attacker_anim_file") else None
        rec = [x for x in gt.move_timing_rows().get(att, []) if x["record_index"] == r["damage_record"] and x["role"] == "attacker"]
        e = {"wrestler": WRESTLERS[w], "slot": slot, "master": int(r["master_id"]), "record": int(r["damage_record"]),
             "attacker_file": att, "receiver_file": int(m["receiver_anim_file"]) if m.get("receiver_anim_file") else None,
             "attacker_glb": (paths.get(att) or [None])[0], "timing_row": bool(rec)}
        if rec:
            x = rec[0]
            e.update({"record_name": x["name"], "length_half_frames": int(x["length_half_frames"]),
                      "end_code": int(x["end_code"]) if x["end_code"] else None, "location_code": int(x["location_after_t0_low"] or 0),
                      "t11": int(x["t11_motion_effect_frame"] or 0), "t12": int(x["t12_motion_effect_value"] or 0)})
            rx = [y for y in gt.move_timing_rows().get(e["receiver_file"], []) if y["record_index"] == r["damage_record"] and y["role"] == "receiver"]
            if rx:   # single-actor records (dives, taunts, slot 86/88/90 attempts) name a neighbouring clip here
                e["receiver_row_anvil_name"] = rx[0]["anvil_anim_name"]
        out.append(e)
    return sorted(out, key=lambda e: (e["slot"], e["wrestler"]))


def dives(paths, refs):
    P = F(paths, 12092)[0]
    out = []
    for fid in (16566, 16572, 16635, 16643, 16602, 17144, 17147, 17153, 16817, 16820, 16822):
        C = F(paths, fid)
        rec = timing_rows(fid)
        att = [r for r in rec if r["role"] == "attacker"]
        x = att[0] if att else None
        e = {"file": fid, "samples": len(C), "start_vs_12092": best_yaw(C[0], P), "start_vs_11745": best_yaw(C[0], refs[11745]),
             "start_vs_12519": best_yaw(C[0], refs[12519]),
             "pelvis_y_first_last_min_max": [round(float(C[0, 0, 1]), 2), round(float(C[-1, 0, 1]), 2),
                                             round(float(C[:, 0, 1].min()), 2), round(float(C[:, 0, 1].max()), 2)],
             "root_travel_m": r3(C[-1, 0] - C[0, 0], 2), "record": x}
        if x and x["t12_flight_end"] and x["t12_flight_end"] != 255:
            t11, t12 = x["t11_flight_start"], x["t12_flight_end"]
            e["flight_updates"] = t12 - t11 + 1
            e["pelvis_at_t11_t12"] = [r3(C[min(t11, len(C) - 1), 0], 2), r3(C[min(t12, len(C) - 1), 0], 2)]
        elif x and x["t12_flight_end"] == 255:
            e["flight_updates"] = "t12 = 255 (open-ended; landing by height, MOVEMENT §5.5)"
        out.append(e)
    return out


# ----------------------------------------------------------------------------- corner, tree of woe, whip corner counter

def corner_audit(paths, refs):
    out = {}
    A, T = F(paths, 12074), F(paths, 12075)
    L = F(paths, 12076)
    D = F(paths, 12081)
    out["62_63_tree_of_woe_pair"] = {
        "actor": 12074, "target": 12075, "samples": [len(A), len(T)], "csv": [csv_row(12074), csv_row(12075)],
        "target_end_to_52_loop_cm": pose_dist(T[-1], L[0]), "target_end_shape_to_52_cm": pose_dist(shape(T[-1]), shape(L[0])),
        "52_loop_wrap_cm": pose_dist(L[0], L[-1]), "52_to_12081_drop_cm": pose_dist(L[-1], D[0]),
        "12081_end_vs_lying": {str(r): best_yaw(D[-1], refs[r]) for r in (12520, 12521)},
        "target_pelvis_first_last": [r3(T[0, 0], 2), r3(T[-1, 0], 2)], "actor_end_vs_12519": best_yaw(A[-1], refs[12519]),
        "timing": "UNVERIFIED: 12074/12075/12076/12081 have no CSV row (Package E proposed 12076/12081 stand-ins)",
    }
    S = F(paths, 12055)
    out["25_stop_and_turn_12055"] = {"csv": csv_row(12055), "start_vs_run_11839": min(
        (best_yaw(F(paths, 11839)[f], S[0]) for f in range(18)), key=lambda t: t[1]), "end_vs_12519": best_yaw(S[-1], refs[12519]),
        "catalog_id": (gt.catalog_by_path().get(paths[12055][0]) or {}).get("id"), "in_file_map": 12055 in gt.file_map()}
    out["26_slot_207"] = {"note": "state 26 plays the runner's own slot 207 as a strike with a hit test (no receiver clip)",
                          "clips": {str(f): {"timing": timing_rows(f)} for f in (15341, 15342, 15343)}}
    out["gaps"] = {
        "58/59 pull out of the corner": "no clip identified (Increment 1 search repeated)",
        "60/61": "untraced states (nm-player-states); no clip identified",
        "89/90 carry to a corner / the ropes": "no shared clip identified; state 89 is entered from a lock-up record flag 0x800/0x1000",
    }
    return out


# ----------------------------------------------------------------------------- apron grapples

APRON_PAIRS = [(1, 11890, 11891), (2, 13070, 13071), (3, 13072, 13073), (4, 13074, 13075),
               (5, 12912, 12913), (6, 12914, 12915), (154, 16870, 16871)]


def apron_grapples(paths, refs):
    out = {"pairs": [], "shared_endings": [], "identical_records": [], "selectors": {}}
    for kind, a, t in APRON_PAIRS:
        A, T = F(paths, a), F(paths, t)
        y = T[:, 0, 1]
        onset = next((f for f in range(len(y)) if abs(y[f] - y[0]) > 0.25), None)
        drop_f = next((f for f in range(len(y)) if y[f] < y[0] - 0.75), None)
        out["pairs"].append({
            "kind": kind, "actor": a, "receiver": t, "samples": [len(A), len(T)],
            "actor_pelvis_y_first_last": [round(float(A[0, 0, 1]), 2), round(float(A[-1, 0, 1]), 2)],
            "receiver_pelvis_y_first_last": [round(float(y[0]), 2), round(float(y[-1]), 2)],
            "receiver_ends": "0.90 m below its start surface" if y[-1] < 0.2 and y[-1] < y[0] - 0.75 and y[-1] < 0.0 else "on its start surface",
            "receiver_height_onset_frame": onset, "receiver_below_start_surface_from_frame": drop_f,
            "actor_root_travel_m": r3(A[-1, 0] - A[0, 0], 2), "receiver_root_travel_m": r3(T[-1, 0] - T[0, 0], 2),
            "actor_start_posture": gt.posture_label(gt.body_frame(A[0])),
            "receiver_start_posture": gt.posture_label(gt.body_frame(T[0])),
            "timing": "UNVERIFIED: no row in nm-engine-animations.csv or nm-move-timing.csv" if not (csv_row(a) or timing_rows(a)) else "record",
        })
    for x, y_, role in ((13072, 12912, "actor"), (13073, 12913, "receiver"), (13074, 12914, "actor"),
                        (13075, 12915, "receiver"), (11891, 16871, "receiver"), (11890, 16870, "actor")):
        X, Y = F(paths, x), F(paths, y_)
        n = min(len(X), len(Y))
        tail = [pose_dist(X[len(X) - 1 - k], Y[len(Y) - 1 - k]) for k in range(n)]
        shared = next((k for k, d in enumerate(tail) if d > 3.0), n)
        out["shared_endings"].append({"files": [x, y_], "role": role, "last_pose_cm": tail[0],
                                      "trailing_samples_within_3cm": shared})
    for kind_file, rec_files in ((12912, (16041, 16043)), (12913, (16042, 16044))):
        for rf in rec_files:
            d = gt.max_joint_cm(F(paths, kind_file).reshape(-1, 3), F(paths, rf).reshape(-1, 3))
            out["identical_records"].append({"file": kind_file, "identical_to": rf, "max_joint_cm_all_samples": round(d, 2),
                                             "timing": timing_rows(rf)})
    out["selectors"] = {
        "slot 154 (pair 156/157)": "grab from the ringside floor at an opponent standing on the apron; record 746 plays 16870/16871, location code 2 for both (nm-slot-map / nm-move-timing)",
        "11890 (pair 134/135)": "the strike counter of slot 219 (apron attack to outside) puts the pair in 134/135 and plays engine anim 11890 (nm-slot-map slot 154 note; REVERSALS counter table)",
        "13070-13075, 12912-12915": "no traced selector",
        "record 717/718": "identical to kind 5 (12912/12913) sample-for-sample: 'Pull out of ring, table', categories 22/23, no slot-map category or slot",
    }
    return out


# Recorded Blender 5.0.1 results (inc2_review.py in background mode,
# `/opt/blender/blender -b --factory-startup --python scripts/inc2_review.py -- <mode> <out.json>`;
# nothing saved). Modes: `sweep` (coarse apron-grapple study), `refine` (5 deg / 0.05 m around the
# dominant band), `reps` (full BVH rows and surface sets of each representative), `whip` (whip and
# tree-of-woe pair sweeps), `check` (one placement), `climb` (post clearance). The JSON below is the
# summary of those outputs (clustering: 15 deg / 0.1 m grid adjacency; "window" = 12 samples before
# the receiver's height onset to 4 after).
APRON_METHOD = {
    "grid_coarse": "yaw 0-345 step 15; x -1.0..1.0 and z -0.8..1.6 step 0.1 m; receiver y 0 or +0.90 (25200 placements per pair)",
    "grid_refined": "+-30 deg step 5, +-0.25 m step 0.05 around the dominant coarse band",
    "bvh": "Blender BVHTree overlap of the skinned meshes per baked sample (actor frame f with receiver frame f, shorter clip held): core = pelvis/abdomen/chest/neck/head/upper legs of both; hand = actor hand/fingers/forearm faces touching any receiver face",
    "accept": "no core-core face pair on any frame; actor-hand contact on >= 2 sampled window frames (coarse) - ranked by window hand frames",
    "surface_roles": "per placement and per outward ring normal phi (5 deg steps): every vertex more than 0.15 m below the ring/apron surface outside the skirt (radial >= 280); one supporting element (a foot upright, the torso lying) on the platform (radial <= 295) in every frame the receiver is on the ring/apron level; same-level case also keeps the actor's support on the platform; 'apron' puts the receiver's frame-0 pelvis at radial 235-295, 'ring' at <= 230",
    "phi_and_radial": "rendered with the feasible phi nearest 180 deg (actor facing the ring) and the middle of the feasible actor radial interval at that phi",
}
BLENDER_APRON_STUDY = json.loads(r'''{"coarse":{"1":{"placements_tested":25200,"core_free_with_window_contact":1590,"contact_window":[2,18],"receiver_height_onset":14,"cases":{"y=+0.90 (actor floor, receiver ring/apron level)":{"clean":708,"surface_feasible":385,"apron_feasible":203,"max_window_hand_frames":17,"good_contact":28,"clusters":1,"top_clusters":[{"size":28,"yaw_deg":[300,60],"x_m":[-0.8,0.4],"z_m":[0.6,1.0],"best":[330,-0.4,0.9,0.8],"best_window_hand_frames":17}]},"y=0 (same level)":{"clean":882,"surface_feasible":759,"apron_feasible":630,"max_window_hand_frames":17,"good_contact":44,"clusters":5,"top_clusters":[{"size":34,"yaw_deg":[0,90],"x_m":[-0.5,0.2],"z_m":[0.3,0.8],"best":[90,0.1,0.0,0.7],"best_window_hand_frames":16},{"size":6,"yaw_deg":[180,225],"x_m":[-0.6,-0.6],"z_m":[0.1,0.3],"best":[210,-0.6,0.0,0.2],"best_window_hand_frames":17},{"size":2,"yaw_deg":[195,210],"x_m":[-0.3,-0.3],"z_m":[0.5,0.5],"best":[210,-0.3,0.0,0.5],"best_window_hand_frames":16}]}}},"2":{"placements_tested":25200,"core_free_with_window_contact":1470,"contact_window":[3,19],"receiver_height_onset":15,"cases":{"y=+0.90 (actor floor, receiver ring/apron level)":{"clean":831,"surface_feasible":402,"apron_feasible":402,"max_window_hand_frames":14,"good_contact":53,"clusters":4,"top_clusters":[{"size":36,"yaw_deg":[165,225],"x_m":[-0.4,0.6],"z_m":[0.6,1.1],"best":[180,0.1,0.9,1.1],"best_window_hand_frames":14},{"size":14,"yaw_deg":[45,105],"x_m":[-0.6,0.0],"z_m":[-0.1,0.5],"best":[90,-0.2,0.9,0.4],"best_window_hand_frames":14},{"size":2,"yaw_deg":[150,150],"x_m":[-0.6,-0.6],"z_m":[0.5,0.6],"best":[150,-0.6,0.9,0.6],"best_window_hand_frames":12}]},"y=0 (same level)":{"clean":639,"surface_feasible":608,"apron_feasible":608,"max_window_hand_frames":14,"good_contact":2,"clusters":1,"top_clusters":[{"size":2,"yaw_deg":[210,225],"x_m":[0.1,0.2],"z_m":[0.6,0.6],"best":[225,0.2,0.0,0.6],"best_window_hand_frames":14}]}}},"3":{"placements_tested":25200,"core_free_with_window_contact":2284,"contact_window":[3,19],"receiver_height_onset":15,"cases":{"y=+0.90 (actor floor, receiver ring/apron level)":{"clean":1037,"surface_feasible":260,"apron_feasible":0,"max_window_hand_frames":17,"good_contact":30,"clusters":2,"top_clusters":[{"size":29,"yaw_deg":[105,195],"x_m":[-0.7,0.3],"z_m":[0.9,1.3],"best":[180,0.0,0.9,1.2],"best_window_hand_frames":17},{"size":1,"yaw_deg":[210,210],"x_m":[-0.6,-0.6],"z_m":[0.9,0.9],"best":[210,-0.6,0.9,0.9],"best_window_hand_frames":17}]},"y=0 (same level)":{"clean":1247,"surface_feasible":986,"apron_feasible":0,"max_window_hand_frames":15,"good_contact":251,"clusters":3,"top_clusters":[{"size":249,"yaw_deg":[255,165],"x_m":[-0.8,0.5],"z_m":[0.5,1.2],"best":[120,-0.3,0.0,0.9],"best_window_hand_frames":15},{"size":1,"yaw_deg":[150,150],"x_m":[-0.6,-0.6],"z_m":[0.5,0.5],"best":[150,-0.6,0.0,0.5],"best_window_hand_frames":15},{"size":1,"yaw_deg":[165,165],"x_m":[0.4,0.4],"z_m":[0.8,0.8],"best":[165,0.4,0.0,0.8],"best_window_hand_frames":13}]}}},"4":{"placements_tested":25200,"core_free_with_window_contact":2025,"contact_window":[0,15],"receiver_height_onset":11,"cases":{"y=+0.90 (actor floor, receiver ring/apron level)":{"clean":1252,"surface_feasible":1107,"apron_feasible":1094,"max_window_hand_frames":11,"good_contact":79,"clusters":10,"top_clusters":[{"size":35,"yaw_deg":[315,90],"x_m":[-0.6,0.0],"z_m":[0.5,1.0],"best":[0,-0.2,0.9,0.7],"best_window_hand_frames":11},{"size":13,"yaw_deg":[210,285],"x_m":[-0.1,0.3],"z_m":[0.8,1.2],"best":[210,-0.1,0.9,1.1],"best_window_hand_frames":10},{"size":9,"yaw_deg":[0,90],"x_m":[0.3,0.5],"z_m":[0.7,1.2],"best":[0,0.3,0.9,1.2],"best_window_hand_frames":9}]},"y=0 (same level)":{"clean":773,"surface_feasible":773,"apron_feasible":773,"max_window_hand_frames":9,"good_contact":87,"clusters":5,"top_clusters":[{"size":47,"yaw_deg":[300,105],"x_m":[-0.7,-0.4],"z_m":[0.5,1.2],"best":[0,-0.6,0.0,0.5],"best_window_hand_frames":9},{"size":35,"yaw_deg":[195,30],"x_m":[-0.4,0.4],"z_m":[0.8,1.3],"best":[300,0.3,0.0,1.0],"best_window_hand_frames":9},{"size":2,"yaw_deg":[135,135],"x_m":[-0.1,0.0],"z_m":[1.2,1.3],"best":[135,0.0,0.0,1.2],"best_window_hand_frames":8}]}}},"5":{"placements_tested":25200,"core_free_with_window_contact":2328,"contact_window":[0,12],"receiver_height_onset":8,"cases":{"y=+0.90 (actor floor, receiver ring/apron level)":{"clean":1231,"surface_feasible":375,"apron_feasible":0,"max_window_hand_frames":13,"good_contact":39,"clusters":2,"top_clusters":[{"size":34,"yaw_deg":[135,195],"x_m":[-0.6,0.1],"z_m":[1.3,1.6],"best":[180,-0.2,0.9,1.4],"best_window_hand_frames":13},{"size":5,"yaw_deg":[195,225],"x_m":[0.4,0.7],"z_m":[1.1,1.3],"best":[195,0.4,0.9,1.3],"best_window_hand_frames":12}]},"y=0 (same level)":{"clean":1097,"surface_feasible":849,"apron_feasible":0,"max_window_hand_frames":10,"good_contact":169,"clusters":3,"top_clusters":[{"size":154,"yaw_deg":[255,105],"x_m":[-0.8,-0.1],"z_m":[0.8,1.4],"best":[60,-0.4,0.0,1.1],"best_window_hand_frames":10},{"size":9,"yaw_deg":[345,45],"x_m":[0.3,0.4],"z_m":[0.9,1.1],"best":[15,0.4,0.0,0.9],"best_window_hand_frames":9},{"size":6,"yaw_deg":[90,135],"x_m":[0.3,0.4],"z_m":[1.0,1.1],"best":[135,0.3,0.0,1.1],"best_window_hand_frames":9}]}}},"6":{"placements_tested":25200,"core_free_with_window_contact":1133,"contact_window":[0,10],"receiver_height_onset":6,"cases":{"y=+0.90 (actor floor, receiver ring/apron level)":{"clean":794,"surface_feasible":761,"apron_feasible":749,"max_window_hand_frames":8,"good_contact":65,"clusters":7,"top_clusters":[{"size":27,"yaw_deg":[285,30],"x_m":[-0.4,-0.1],"z_m":[0.8,1.0],"best":[285,-0.2,0.9,1.0],"best_window_hand_frames":6},{"size":25,"yaw_deg":[195,255],"x_m":[-0.3,0.3],"z_m":[1.0,1.6],"best":[240,0.2,0.9,1.1],"best_window_hand_frames":8},{"size":4,"yaw_deg":[135,165],"x_m":[-0.3,-0.1],"z_m":[1.6,1.6],"best":[135,-0.2,0.9,1.6],"best_window_hand_frames":6}]},"y=0 (same level)":{"clean":339,"surface_feasible":339,"apron_feasible":339,"max_window_hand_frames":5,"good_contact":339,"clusters":4,"top_clusters":[{"size":190,"yaw_deg":[315,165],"x_m":[-1.0,0.1],"z_m":[0.5,1.6],"best":[120,-0.3,0.0,1.5],"best_window_hand_frames":5},{"size":146,"yaw_deg":[165,330],"x_m":[-1.0,0.6],"z_m":[0.8,1.6],"best":[180,-0.9,0.0,1.5],"best_window_hand_frames":5},{"size":2,"yaw_deg":[330,330],"x_m":[0.4,0.5],"z_m":[1.3,1.3],"best":[330,0.4,0.0,1.3],"best_window_hand_frames":3}]}}},"154":{"placements_tested":25200,"core_free_with_window_contact":777,"contact_window":[2,18],"receiver_height_onset":14,"cases":{"y=+0.90 (actor floor, receiver ring/apron level)":{"clean":498,"surface_feasible":137,"apron_feasible":137,"max_window_hand_frames":17,"good_contact":18,"clusters":1,"top_clusters":[{"size":18,"yaw_deg":[315,30],"x_m":[-0.5,0.2],"z_m":[0.3,0.7],"best":[315,-0.5,0.9,0.3],"best_window_hand_frames":17}]},"y=0 (same level)":{"clean":279,"surface_feasible":179,"apron_feasible":179,"max_window_hand_frames":8,"good_contact":19,"clusters":2,"top_clusters":[{"size":16,"yaw_deg":[0,105],"x_m":[-0.6,-0.2],"z_m":[0.6,0.7],"best":[30,-0.5,0.0,0.6],"best_window_hand_frames":8},{"size":3,"yaw_deg":[135,165],"x_m":[-0.4,-0.4],"z_m":[0.6,0.6],"best":[135,-0.4,0.0,0.6],"best_window_hand_frames":6}]}}}},"refined":{"k1":{"kind":1,"y":0.9,"tested":795,"surface_feasible":795,"max_window_hand_frames":17,"top_band_n":34,"band":{"yaw_deg":[325.0,355.0],"x_m":[-0.6,-0.15],"z_m":[0.75,0.95]},"representative":{"yaw_deg":340.0,"x_m":-0.35,"y_m":0.9,"z_m":0.85},"bvh_all_frames":{"frames":45,"max_core":0,"core_frames":0,"hand_frames":19,"contact_frames":21},"hand_contact_frames":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],"contact_window":[2,18],"receiver_height_onset":14,"surface_any":{"feasible_phi_deg":[130,225],"n_phi":20,"best_margin_units":13.8,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[367.1,377.2]},"surface_apron":{"feasible_phi_deg":[130,145],"n_phi":4,"best_margin_units":8.4,"phi_nearest_180":145,"actor_radial_interval_at_phi_units":[354.1,356.0]},"surface_ring":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-56.6,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null}},"k154":{"kind":154,"y":0.9,"tested":335,"surface_feasible":335,"max_window_hand_frames":17,"top_band_n":90,"band":{"yaw_deg":[320.0,15.0],"x_m":[-0.45,0.05],"z_m":[0.35,0.7]},"representative":{"yaw_deg":345.0,"x_m":-0.2,"y_m":0.9,"z_m":0.65},"bvh_all_frames":{"frames":45,"max_core":0,"core_frames":0,"hand_frames":23,"contact_frames":23},"hand_contact_frames":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23],"contact_window":[2,18],"receiver_height_onset":14,"surface_any":{"feasible_phi_deg":[130,170],"n_phi":9,"best_margin_units":17.1,"phi_nearest_180":170,"actor_radial_interval_at_phi_units":[336.9,339.9]},"surface_apron":{"feasible_phi_deg":[130,170],"n_phi":9,"best_margin_units":17.1,"phi_nearest_180":170,"actor_radial_interval_at_phi_units":[336.9,339.9]},"surface_ring":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-31.7,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null}},"k2a":{"kind":2,"y":0.9,"tested":755,"surface_feasible":755,"max_window_hand_frames":14,"top_band_n":81,"band":{"yaw_deg":[170.0,210.0],"x_m":[-0.15,0.35],"z_m":[0.75,1.1]},"representative":{"yaw_deg":190.0,"x_m":0.1,"y_m":0.9,"z_m":1.0},"bvh_all_frames":{"frames":33,"max_core":0,"core_frames":0,"hand_frames":17,"contact_frames":17},"hand_contact_frames":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16],"contact_window":[3,19],"receiver_height_onset":15,"surface_any":{"feasible_phi_deg":[160,230],"n_phi":15,"best_margin_units":23.0,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[361.5,369.7]},"surface_apron":{"feasible_phi_deg":[160,230],"n_phi":15,"best_margin_units":23.0,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[361.5,369.7]},"surface_ring":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-18.3,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null}},"k2b":{"kind":2,"y":0.9,"tested":517,"surface_feasible":516,"max_window_hand_frames":16,"top_band_n":1,"band":{"yaw_deg":[75.0,75.0],"x_m":[-0.3,-0.3],"z_m":[0.25,0.25]},"representative":{"yaw_deg":75.0,"x_m":-0.3,"y_m":0.9,"z_m":0.25},"bvh_all_frames":{"frames":33,"max_core":0,"core_frames":0,"hand_frames":18,"contact_frames":22},"hand_contact_frames":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,17,18,19],"contact_window":[3,19],"receiver_height_onset":15,"surface_any":{"feasible_phi_deg":[125,150],"n_phi":6,"best_margin_units":5.8,"phi_nearest_180":150,"actor_radial_interval_at_phi_units":[307.4,312.0]},"surface_apron":{"feasible_phi_deg":[125,150],"n_phi":6,"best_margin_units":5.8,"phi_nearest_180":150,"actor_radial_interval_at_phi_units":[307.4,312.0]},"surface_ring":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-38.0,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null}},"k3":{"kind":3,"y":0.9,"tested":1023,"surface_feasible":1017,"max_window_hand_frames":17,"top_band_n":124,"band":{"yaw_deg":[150.0,205.0],"x_m":[-0.25,0.25],"z_m":[0.95,1.25]},"representative":{"yaw_deg":175.0,"x_m":0.0,"y_m":0.9,"z_m":1.15},"bvh_all_frames":{"frames":55,"max_core":0,"core_frames":0,"hand_frames":39,"contact_frames":39},"hand_contact_frames":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38],"contact_window":[3,19],"receiver_height_onset":15,"surface_any":{"feasible_phi_deg":[165,200],"n_phi":8,"best_margin_units":15.3,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[319.5,333.4]},"surface_apron":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-4.8,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null},"surface_ring":{"feasible_phi_deg":[165,200],"n_phi":8,"best_margin_units":15.3,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[319.5,333.4]}},"k4a":{"kind":4,"y":0.9,"tested":998,"surface_feasible":909,"max_window_hand_frames":12,"top_band_n":3,"band":{"yaw_deg":[0.0,10.0],"x_m":[-0.25,-0.2],"z_m":[0.65,0.7]},"representative":{"yaw_deg":5.0,"x_m":-0.25,"y_m":0.9,"z_m":0.65},"bvh_all_frames":{"frames":27,"max_core":0,"core_frames":0,"hand_frames":12,"contact_frames":15},"hand_contact_frames":[0,1,2,3,4,5,6,7,8,9,10,12],"contact_window":[0,15],"receiver_height_onset":11,"surface_any":{"feasible_phi_deg":[165,190],"n_phi":6,"best_margin_units":5.4,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[346.5,350.9]},"surface_apron":{"feasible_phi_deg":[165,190],"n_phi":6,"best_margin_units":5.4,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[346.5,350.9]},"surface_ring":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-47.4,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null}},"k4b":{"kind":4,"y":0.0,"tested":1205,"surface_feasible":1205,"max_window_hand_frames":9,"top_band_n":33,"band":{"yaw_deg":[355.0,30.0],"x_m":[-0.65,-0.5],"z_m":[0.5,0.65]},"representative":{"yaw_deg":15.0,"x_m":-0.6,"y_m":0.0,"z_m":0.55},"bvh_all_frames":{"frames":27,"max_core":0,"core_frames":0,"hand_frames":9,"contact_frames":11},"hand_contact_frames":[0,1,2,3,4,5,6,7,8],"contact_window":[0,15],"receiver_height_onset":11,"surface_any":{"feasible_phi_deg":[0,355],"n_phi":72,"best_margin_units":999.0,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[-1000000000.0,293.3]},"surface_apron":{"feasible_phi_deg":[85,305],"n_phi":30,"best_margin_units":60.0,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[290.0,293.3]},"surface_ring":{"feasible_phi_deg":[0,355],"n_phi":72,"best_margin_units":999.0,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[-1000000000.0,285.0]}},"k5":{"kind":5,"y":0.9,"tested":1084,"surface_feasible":1023,"max_window_hand_frames":13,"top_band_n":204,"band":{"yaw_deg":[150.0,200.0],"x_m":[-0.45,0.05],"z_m":[1.3,1.65]},"representative":{"yaw_deg":175.0,"x_m":-0.2,"y_m":0.9,"z_m":1.5},"bvh_all_frames":{"frames":48,"max_core":0,"core_frames":0,"hand_frames":33,"contact_frames":34},"hand_contact_frames":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32],"contact_window":[0,12],"receiver_height_onset":8,"surface_any":{"feasible_phi_deg":[140,200],"n_phi":13,"best_margin_units":20.3,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[347.5,367.8]},"surface_apron":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-4.0,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null},"surface_ring":{"feasible_phi_deg":[140,200],"n_phi":13,"best_margin_units":20.3,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[347.5,367.8]}},"k6a":{"kind":6,"y":0.9,"tested":467,"surface_feasible":466,"max_window_hand_frames":8,"top_band_n":18,"band":{"yaw_deg":[210.0,255.0],"x_m":[-0.05,0.25],"z_m":[1.1,1.35]},"representative":{"yaw_deg":220.0,"x_m":0.15,"y_m":0.9,"z_m":1.25},"bvh_all_frames":{"frames":22,"max_core":0,"core_frames":0,"hand_frames":8,"contact_frames":12},"hand_contact_frames":[0,1,2,3,4,5,6,7],"contact_window":[0,10],"receiver_height_onset":6,"surface_any":{"feasible_phi_deg":[110,140],"n_phi":7,"best_margin_units":7.4,"phi_nearest_180":140,"actor_radial_interval_at_phi_units":[351.1,351.5]},"surface_apron":{"feasible_phi_deg":[120,140],"n_phi":5,"best_margin_units":6.1,"phi_nearest_180":140,"actor_radial_interval_at_phi_units":[351.1,351.5]},"surface_ring":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-9.0,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null}},"k6b":{"kind":6,"y":0.9,"tested":1057,"surface_feasible":1057,"max_window_hand_frames":6,"top_band_n":163,"band":{"yaw_deg":[270.0,330.0],"x_m":[-0.45,-0.1],"z_m":[0.75,1.0]},"representative":{"yaw_deg":305.0,"x_m":-0.25,"y_m":0.9,"z_m":0.85},"bvh_all_frames":{"frames":22,"max_core":0,"core_frames":0,"hand_frames":6,"contact_frames":6},"hand_contact_frames":[0,1,2,3,4,5],"contact_window":[0,10],"receiver_height_onset":6,"surface_any":{"feasible_phi_deg":[120,210],"n_phi":19,"best_margin_units":43.2,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[346.2,389.4]},"surface_apron":{"feasible_phi_deg":[120,210],"n_phi":19,"best_margin_units":41.0,"phi_nearest_180":180,"actor_radial_interval_at_phi_units":[346.2,386.3]},"surface_ring":{"feasible_phi_deg":null,"n_phi":0,"best_margin_units":-24.0,"phi_nearest_180":null,"actor_radial_interval_at_phi_units":null}}}}''')
APRON_VERDICTS = {
    "1": {"surface_role": "actor on the floor, receiver on the apron (y +0.90); a receiver start inside the ropes is infeasible",
          "placement": {"translation_m": [-0.35, 0.90, 0.85], "yaw_degrees": 340.0, "status": "hypothesis"},
          "band": "refined maximum: one connected band yaw 325-355, x -0.60..-0.15, z 0.75-0.95; hands on 19 of 45 frames (0-18), core 0",
          "unique": "single band at y +0.90; consistent with the slot-219 counter selector (receiver = apron attacker)"},
    "154": {"surface_role": "actor on the floor, receiver standing on the apron (y +0.90); matches record 746 location codes 2/2 and the 156/157 selector",
            "placement": {"translation_m": [-0.20, 0.90, 0.65], "yaw_degrees": 345.0, "status": "hypothesis"},
            "band": "yaw 320-15, x -0.45..0.05, z 0.35-0.70; hands on 23 of 45 frames (1-23), core 0; the same-level alternative reaches only 8 window frames",
            "unique": "single band"},
    "2": {"surface_role": "actor on the floor, receiver on the apron (both bands)", "placement": None,
          "band": "two disjoint clean bands: A yaw 170-210 (rep 190, (0.10, 0.90, 1.00), 14 window frames) and B yaw 75 (rep (-0.30, 0.90, 0.25), 16 window frames)",
          "unique": "NOT uniquely placeable without the selector / receiver posture context"},
    "3": {"surface_role": "actor on the floor, receiver INSIDE the ropes (no apron start fits; margin -4.8 units)",
          "placement": {"translation_m": [0.00, 0.90, 1.15], "yaw_degrees": 175.0, "status": "hypothesis"},
          "band": "yaw 150-205, x -0.25..0.25, z 0.95-1.25; hands on 39 of 55 frames (0-38, the drag), core 0", "unique": "single band"},
    "5": {"surface_role": "actor on the floor, receiver kneeling INSIDE the ropes (no apron start fits; margin -4.0 units); clip = records 717/718 'Pull out of ring'",
          "placement": {"translation_m": [-0.20, 0.90, 1.50], "yaw_degrees": 175.0, "status": "hypothesis"},
          "band": "yaw 150-200, x -0.45..0.05, z 1.30-1.65; hands on 33 of 48 frames (0-32), core 0", "unique": "single band"},
    "4": {"surface_role": "undetermined: receiver ends lying on its start level, so 'receiver on the apron' (y +0.90) and 'both on the floor' (y 0, no edge constraint) both fit",
          "placement": None, "band": "10 coarse clusters at y +0.90 and 5 at y 0; refined reps (5, (-0.25, 0.90, 0.65), 12 window frames) and (15, (-0.60, 0, 0.55), 9)",
          "unique": "NOT uniquely placeable"},
    "6": {"surface_role": "undetermined as kind 4", "placement": None,
          "band": "7 coarse clusters at y +0.90; A yaw 220 (0.15, 0.90, 1.25) 8 window frames, B yaw 305 (-0.25, 0.90, 0.85) 6",
          "unique": "NOT uniquely placeable"},
}
BLENDER_WHIP_STUDY = json.loads(r'''{"sweep":{"11981/11982":{"core_free_with_3plus_hand_frames":1029,"frames":29,"max_hand_frames":29,"near_max_n":2,"near_max_clusters":1,"clusters":[{"size":2,"yaw_deg":[180,195],"x_m":[0.0,0.1],"z_m":[0.7,0.8],"best":[195,0.1,0.7,29]}]},"11983/11984":{"core_free_with_3plus_hand_frames":559,"frames":26,"max_hand_frames":19,"near_max_n":6,"near_max_clusters":4,"clusters":[{"size":2,"yaw_deg":[165,165],"x_m":[0.0,0.0],"z_m":[0.9,1.0],"best":[165,0.0,1.0,18]},{"size":2,"yaw_deg":[195,195],"x_m":[0.4,0.5],"z_m":[0.9,1.0],"best":[195,0.4,0.9,19]},{"size":1,"yaw_deg":[135,135],"x_m":[-0.5,-0.5],"z_m":[1.0,1.0],"best":[135,-0.5,1.0,17]}]},"11986/11985":{"core_free_with_3plus_hand_frames":494,"frames":20,"max_hand_frames":19,"near_max_n":1,"near_max_clusters":1,"clusters":[{"size":1,"yaw_deg":[195,195],"x_m":[0.2,0.2],"z_m":[0.6,0.6],"best":[195,0.2,0.6,19]}]},"11987/11988":{"core_free_with_3plus_hand_frames":472,"frames":28,"max_hand_frames":17,"near_max_n":5,"near_max_clusters":3,"clusters":[{"size":3,"yaw_deg":[195,210],"x_m":[0.1,0.2],"z_m":[0.4,0.6],"best":[210,0.2,0.4,17]},{"size":1,"yaw_deg":[75,75],"x_m":[-0.5,-0.5],"z_m":[-0.5,-0.5],"best":[75,-0.5,-0.5,15]},{"size":1,"yaw_deg":[225,225],"x_m":[0.3,0.3],"z_m":[0.2,0.2],"best":[225,0.3,0.2,15]}]},"12074/12075":{"core_free_with_3plus_hand_frames":2205,"frames":65,"max_hand_frames":56,"near_max_n":1,"near_max_clusters":1,"clusters":[{"size":1,"yaw_deg":[180,180],"x_m":[-0.2,-0.2],"z_m":[0.8,0.8],"best":[180,-0.2,0.8,56]}]}},"checks":{"11981_180":{"summary":{"frames":29,"max_core":0,"core_frames":0,"hand_frames":29,"contact_frames":29},"core_frames":[]},"11981_195":{"summary":{"frames":29,"max_core":0,"core_frames":0,"hand_frames":29,"contact_frames":29},"core_frames":[]},"11983_180":{"summary":{"frames":26,"max_core":2,"core_frames":1,"hand_frames":16,"contact_frames":16},"core_frames":[0]},"11986_180":{"summary":{"frames":20,"max_core":10,"core_frames":3,"hand_frames":20,"contact_frames":20},"core_frames":[0,9,13]},"11987_180":{"summary":{"frames":28,"max_core":11,"core_frames":8,"hand_frames":10,"contact_frames":18},"core_frames":[0,3,4,5,6,7,8,9]},"11989_180":{"summary":{"frames":93,"max_core":0,"core_frames":0,"hand_frames":70,"contact_frames":70},"core_frames":[]},"11991_180":{"summary":{"frames":35,"max_core":0,"core_frames":0,"hand_frames":23,"contact_frames":23},"core_frames":[]},"11993_180":{"summary":{"frames":99,"max_core":0,"core_frames":0,"hand_frames":24,"contact_frames":24},"core_frames":[]},"11995_180":{"summary":{"frames":61,"max_core":21,"core_frames":7,"hand_frames":26,"contact_frames":28},"core_frames":[17,18,19,20,22,23,24]},"11997_180":{"summary":{"frames":55,"max_core":36,"core_frames":13,"hand_frames":31,"contact_frames":36},"core_frames":[13,14,15,16,17,18,19,21,22,23,24,25,26]},"11999_180":{"summary":{"frames":51,"max_core":25,"core_frames":8,"hand_frames":40,"contact_frames":40},"core_frames":[13,14,15,16,17,23,24,25]},"12074_180_-0.2":{"summary":{"frames":65,"max_core":0,"core_frames":0,"hand_frames":56,"contact_frames":60},"core_frames":[]},"12074_180_0":{"summary":{"frames":65,"max_core":76,"core_frames":23,"hand_frames":58,"contact_frames":58},"core_frames":[8,9,10,11,12,13,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33]},"12823_180":{"summary":{"frames":51,"max_core":26,"core_frames":13,"hand_frames":25,"contact_frames":25},"core_frames":[2,3,4,5,13,14,15,16,17,18,19,20,21]}}}''')
BLENDER_CLIMB_POST = json.loads(r'''[{"case":"ring climb d0=43.8","file":12084,"yaw":45.0,"t":[1.99,0.0,1.99],"post":[2.8,2.8],"min_post_axis_distance_m":0.002,"frame":18,"bone":"right-hand","height_m":1.22},{"case":"ring climb d0=43.8","file":12085,"yaw":45.0,"t":[1.99,0.0,1.99],"post":[2.8,2.8],"min_post_axis_distance_m":0.236,"frame":34,"bone":"right-hand","height_m":1.36},{"case":"ring climb d0=43.8","file":12086,"yaw":45.0,"t":[1.99,0.0,1.99],"post":[2.8,2.8],"min_post_axis_distance_m":0.007,"frame":33,"bone":"right-fingers","height_m":1.32},{"case":"ring climb d0=43.8","file":12087,"yaw":45.0,"t":[1.99,0.0,1.99],"post":[2.8,2.8],"min_post_axis_distance_m":0.008,"frame":46,"bone":"right-hand","height_m":1.32},{"case":"ring climb d0=56.6","file":12084,"yaw":45.0,"t":[1.9,0.0,1.9],"post":[2.8,2.8],"min_post_axis_distance_m":0.079,"frame":20,"bone":"right-hand","height_m":1.2},{"case":"ring climb d0=56.6","file":12085,"yaw":45.0,"t":[1.9,0.0,1.9],"post":[2.8,2.8],"min_post_axis_distance_m":0.299,"frame":34,"bone":"right-hand","height_m":1.36},{"case":"ring climb d0=56.6","file":12086,"yaw":45.0,"t":[1.9,0.0,1.9],"post":[2.8,2.8],"min_post_axis_distance_m":0.009,"frame":71,"bone":"right-lower-leg","height_m":1.22},{"case":"ring climb d0=56.6","file":12087,"yaw":45.0,"t":[1.9,0.0,1.9],"post":[2.8,2.8],"min_post_axis_distance_m":0.004,"frame":35,"bone":"right-fingers","height_m":1.38},{"case":"ring climb d0=73.5","file":12084,"yaw":45.0,"t":[1.78,0.0,1.78],"post":[2.8,2.8],"min_post_axis_distance_m":0.249,"frame":20,"bone":"right-hand","height_m":1.2},{"case":"ring climb d0=73.5","file":12085,"yaw":45.0,"t":[1.78,0.0,1.78],"post":[2.8,2.8],"min_post_axis_distance_m":0.421,"frame":34,"bone":"right-hand","height_m":1.39},{"case":"ring climb d0=73.5","file":12086,"yaw":45.0,"t":[1.78,0.0,1.78],"post":[2.8,2.8],"min_post_axis_distance_m":0.019,"frame":71,"bone":"right-foot","height_m":1.04},{"case":"ring climb d0=73.5","file":12087,"yaw":45.0,"t":[1.78,0.0,1.78],"post":[2.8,2.8],"min_post_axis_distance_m":0.147,"frame":34,"bone":"right-hand","height_m":1.37},{"case":"ring climb, feet end on rope corner","file":12084,"yaw":45.0,"t":[1.853,0.0,1.854],"post":[2.8,2.8],"min_post_axis_distance_m":0.145,"frame":20,"bone":"right-hand","height_m":1.2},{"case":"ring climb, feet end on rope corner","file":12085,"yaw":45.0,"t":[1.819,0.0,1.818],"post":[2.8,2.8],"min_post_axis_distance_m":0.378,"frame":34,"bone":"right-fingers","height_m":1.34},{"case":"ring climb, feet end on rope corner","file":12086,"yaw":45.0,"t":[1.807,0.0,1.799],"post":[2.8,2.8],"min_post_axis_distance_m":0.012,"frame":72,"bone":"right-lower-leg","height_m":1.39},{"case":"ring climb, feet end on rope corner","file":12087,"yaw":45.0,"t":[1.825,0.0,1.824],"post":[2.8,2.8],"min_post_axis_distance_m":0.085,"frame":34,"bone":"right-hand","height_m":1.37},{"case":"apron climb from (178, 265)","file":12093,"yaw":180.0,"t":[1.78,0.0,2.65],"post":[2.8,2.8],"min_post_axis_distance_m":0.013,"frame":44,"bone":"right-foot","height_m":1.2},{"case":"apron climb from (178, 265)","file":12094,"yaw":180.0,"t":[-1.78,0.0,2.65],"post":[-2.8,2.8],"min_post_axis_distance_m":0.025,"frame":42,"bone":"left-foot","height_m":1.43},{"case":"apron climb from (178, 265)","file":12095,"yaw":180.0,"t":[-1.78,0.0,2.65],"post":[-2.8,2.8],"min_post_axis_distance_m":0.275,"frame":3,"bone":"left-fingers","height_m":1.17},{"case":"apron climb from (178, 265)","file":12096,"yaw":180.0,"t":[1.78,0.0,2.65],"post":[2.8,2.8],"min_post_axis_distance_m":0.473,"frame":40,"bone":"right-hand","height_m":1.41},{"case":"perch feet on rope corner","file":12092,"yaw":45.0,"t":[2.281,0.0,2.286],"post":[2.8,2.8],"min_post_axis_distance_m":0.299,"frame":14,"bone":"right-fingers","height_m":1.36},{"case":"perch feet on rope corner","file":12092,"yaw":-135.0,"t":[2.319,0.0,2.314],"post":[2.8,2.8],"min_post_axis_distance_m":0.608,"frame":14,"bone":"left-foot","height_m":1.25},{"case":"perch feet on rope corner","file":12090,"yaw":45.0,"t":[2.283,0.0,2.288],"post":[2.8,2.8],"min_post_axis_distance_m":0.362,"frame":0,"bone":"right-fingers","height_m":1.37},{"case":"perch feet on rope corner","file":12089,"yaw":-135.0,"t":[2.32,0.0,2.317],"post":[2.8,2.8],"min_post_axis_distance_m":0.57,"frame":19,"bone":"right-foot","height_m":1.19},{"case":"perch feet on rope corner","file":12097,"yaw":-135.0,"t":[2.321,0.0,2.325],"post":[2.8,2.8],"min_post_axis_distance_m":0.053,"frame":16,"bone":"left-foot","height_m":1.45},{"case":"perch feet on rope corner","file":12098,"yaw":-135.0,"t":[2.33,0.0,2.313],"post":[2.8,2.8],"min_post_axis_distance_m":0.064,"frame":13,"bone":"right-foot","height_m":1.44},{"case":"perch feet on rope corner","file":16566,"yaw":-135.0,"t":[2.325,0.0,2.322],"post":[2.8,2.8],"min_post_axis_distance_m":0.619,"frame":2,"bone":"right-foot","height_m":1.24},{"case":"perch feet on rope corner","file":16572,"yaw":-135.0,"t":[2.322,0.0,2.323],"post":[2.8,2.8],"min_post_axis_distance_m":0.625,"frame":2,"bone":"right-foot","height_m":1.24},{"case":"perch feet on rope corner","file":16635,"yaw":-135.0,"t":[2.318,0.0,2.307],"post":[2.8,2.8],"min_post_axis_distance_m":0.059,"frame":27,"bone":"left-upper-arm","height_m":1.38},{"case":"perch feet on rope corner","file":16643,"yaw":-135.0,"t":[2.34,0.0,2.336],"post":[2.8,2.8],"min_post_axis_distance_m":0.455,"frame":10,"bone":"left-foot","height_m":1.42},{"case":"perch feet on rope corner","file":16602,"yaw":-135.0,"t":[2.333,0.0,2.33],"post":[2.8,2.8],"min_post_axis_distance_m":0.309,"frame":22,"bone":"right-foot","height_m":1.42},{"case":"perch feet on rope corner","file":17144,"yaw":-135.0,"t":[2.319,0.0,2.323],"post":[2.8,2.8],"min_post_axis_distance_m":0.519,"frame":6,"bone":"right-foot","height_m":1.01},{"case":"perch feet on rope corner","file":17147,"yaw":-135.0,"t":[2.319,0.0,2.323],"post":[2.8,2.8],"min_post_axis_distance_m":0.519,"frame":6,"bone":"right-foot","height_m":1.01}]''')
BLENDER_VISUAL = {
    "apron_grapple_placements.jpg": {
        "k1": "actor on the floor grips the receiver's waist from behind; the receiver, on the apron facing the ring, steps back over the edge and lands doubled over on the floor in front of the actor",
        "k154": "same reading as kind 1 with the receiver standing upright on the apron at frame 0; identical receiver ending (16871 = 11891 over the last 16 samples)",
        "k3": "actor reaches through the ropes; the receiver, standing inside the rope line, is slammed onto the ring edge, dragged over the apron and dropped face up on the floor",
        "k5": "receiver kneels inside the ropes and is dragged out exactly as kind 3 (shared ending within 5.8 cm)",
        "k2": "both bands look like a pull-down from the apron with no penetration; nothing in the clips chooses between them",
        "k4": "A slams the receiver face down on the apron; B (both on the floor) reads equally well",
        "k6": "two orientations read equally well; the ending matches kind 4 within 5.1-6.2 cm",
    },
    "irish_whip_and_rebounds.jpg": {
        "w1": "lock-up grip continues into the whip swing with continuous hand contact and no body overlap",
        "w2": "the whipper turns 180 deg while releasing; the whipped runner leaves past the whipper's start position",
        "w3": "11984's last pose is the 11839 run cycle at frame 0",
        "w4-w5": "rope rebound in/out and the B/L/R rope-hold counter read as the MOVEMENT 4.3 / REVERSALS 7.3 rules describe",
        "w6": "11989/11990 and 11993/11994 stay clean at the lock-up placement; 11995/11996 and 11997/11998 throw the target through the whipper's body at that placement",
    },
    "turnbuckle_climb_perch_dive.jpg": {
        "t1-t2": "from d0 = 56.6 every ring climb perches with the feet just past the rope corner on the turnbuckle segment; kinds 1/2 face the post, 3/4 face the ring",
        "t3": "12093 from (178, 265) puts the feet on the rope corner facing in; 12096 perches 12 units inside the corner facing out",
        "t4": "12090/12089 climb down into the ring; 12097/12098 from an in-facing perch land on the side-1 / side-0 aprons facing the ring",
        "t5": "dive starts equal the perch; raw GLB travel is short (0.35-1.55 m) because the flight reach is code-driven",
        "t6": "top-rope taunts stand up on the turnbuckle and return to the perch; the apron taunt starts in the apron stance",
    },
    "corner_tree_of_woe_audit.jpg": {
        "c1": "the actor lifts and hangs the target upside down beside him; frame 64 reaches the 52 loop pose",
        "c2-c4": "12076 loops cleanly into 12081; 12055 turns 180 deg; slot-207 counters and the unpaired whip clips are recorded for identity only",
    },
}


# ----------------------------------------------------------------------------- geometry audit

def geometry_audit():
    rows = list(csv.DictReader((DATA / "nm-ring-geometry.csv").open(newline="")))
    pick = {}
    for r in rows:
        f = r["feature"]
        if f.startswith("corner c0") or f.startswith("ring posts") or f.startswith("apron box") or f.startswith("ring skirt, middle") \
                or f.startswith("ropes, side 0") or f.startswith("corner yaw tables") or f.startswith("surfaces"):
            pick[f] = {k: r[k] for k in ("x_min", "x_max", "z_min", "z_max", "y_min", "y_max", "metres_note", "what_touching_it_allows")}
    mv = {}
    for r in csv.DictReader((DATA / "nm-movement.csv").open(newline="")):
        if r.get(list(r.keys())[0]) in ("turnbuckle", "dive"):
            mv.setdefault(r[list(r.keys())[0]], []).append({k: v for k, v in r.items() if v})
    return {"ring_geometry_rows": pick, "movement_rows": mv,
            "post_to_rope_corner_units": round(math.hypot(POST[0] - CORNER[0], POST[1] - CORNER[1]), 2),
            "rope_band_top_above_mat_m": ROPE_BAND_TOP_M, "in_corner_radii_units": IN_CORNER_RADII}


# ----------------------------------------------------------------------------- transitions

HEADINGS = (0.0, 90.0, 180.0, 275.0)
TRANSITIONS = [  # (label, from, to, turn applied at the end of `from` (engine deg), from rootMotion, to rootMotion)
    ("lock-up actor end -> whip start 11981", 11905, 11981, 0.0, False, True),
    ("lock-up target end -> whip start 11982", 11906, 11982, 0.0, False, True),
    ("whip start -> release, actor", 11981, 11983, 0.0, True, True),
    ("whip start -> release, whipped", 11982, 11984, 0.0, True, True),
    ("whip release (whipped) -> run cycle 11839 (12 -> 3)", 11984, 11839, 0.0, True, False),
    ("whip release (whipper) -> 12519 with a 180 stand-in turn", 11983, 12519, 180.0, True, False),
    ("rebound in -> out (MOVEMENT 4.3 snap, 180)", 11953, 11954, 180.0, True, True),
    ("rebound out -> run cycle 11839", 11954, 11839, 0.0, True, False),
    ("counter in -> holding the ropes (snap 180)", 11955, 11956, 180.0, True, True),
    ("holding the ropes -> 12519", 11956, 12519, 0.0, True, False),
    ("12055 stop and turn -> 12519 (engine 180)", 12055, 12519, 180.0, True, False),
    ("climb kind 1 -> perch", 12084, 12092, -0.7, True, False), ("climb kind 2 -> perch", 12085, 12092, -0.7, True, False),
    ("climb kind 3 -> perch", 12086, 12092, 179.3, True, False), ("climb kind 4 -> perch", 12087, 12092, 179.3, True, False),
    ("apron climb 12093 -> perch", 12093, 12092, 44.3, True, False), ("apron climb 12094 -> perch", 12094, 12092, -49.2, True, False),
    ("apron climb 12095 -> perch", 12095, 12092, 134.3, True, False), ("apron climb 12096 -> perch", 12096, 12092, -135.7, True, False),
    ("perch -> climb-down 12090", 12092, 12090, 0.0, False, True), ("perch -> climb-down 12089", 12092, 12089, 0.0, False, True),
    ("perch -> climb-down 12097", 12092, 12097, 0.0, False, True), ("perch -> climb-down 12098", 12092, 12098, 0.0, False, True),
    ("climb-down 12090 -> 12519", 12090, 12519, 0.0, True, False), ("climb-down 12089 -> 12519", 12089, 12519, 0.0, True, False),
    ("climb-down 12097 -> 11745 (engine 45.0)", 12097, 11745, 45.0, True, False),
    ("climb-down 12098 -> 11745 (engine -45.7)", 12098, 11745, -45.7, True, False),
    ("perch -> 16566 Double Axe Handle", 12092, 16566, 0.0, False, True), ("perch -> 16572 Flying Clothesline", 12092, 16572, 0.0, False, True),
    ("perch -> 16635 Back Elbow Drop", 12092, 16635, 0.0, False, True), ("perch -> 16643 Knee Drop", 12092, 16643, 0.0, False, True),
    ("perch -> 16602 Body Splash", 12092, 16602, 0.0, False, True),
    ("perch -> 17144 taunt (Rock)", 12092, 17144, 0.0, False, False), ("perch -> 17147 taunt (Austin)", 12092, 17147, 0.0, False, False),
    ("17144 taunt -> perch", 17144, 12092, 0.0, False, False), ("17147 taunt -> perch", 17147, 12092, 0.0, False, False),
    ("apron stance 11745 -> 17153 apron taunt", 11745, 17153, 0.0, False, False),
    ("apron stance 11745 -> 16820 (271)", 11745, 16820, 0.0, False, True),
    ("12519 -> 16817 (270, corner)", 12519, 16817, 0.0, False, True),
    ("tree of woe 12075 -> 52 loop 12076", 12075, 12076, 0.0, True, False),
    ("52 loop 12076 -> drop 12081", 12076, 12081, 0.0, False, True),
    ("apron stance 11745 -> grapple attempt 11903", 11745, 11903, 0.0, False, True),
    ("apron stance 11745 -> grapple attempt 11902", 11745, 11902, 0.0, False, True),
]


def handoff_cm(A, B, turn, a_rm, h):
    """(engine as-is cm, re-based cm) at heading h: A played to its end with root motion `a_rm`,
    its end turn applied, then B's frame 0 drawn (AnimationPlayer.localJoints keeps B's frame-0 pelvis
    offset). Re-based: B's frame-0 pelvis placed horizontally on A's final drawn pelvis."""
    a_last = gt.roty(A[-1], h)
    dA = (A[-1, 0] - A[0, 0]) if a_rm else np.zeros(3)
    dA = np.array([dA[0], 0.0, dA[2]])
    base = gt.roty(dA, h)
    asis = base + gt.roty(B[0], h + turn)
    off = np.array([B[0, 0, 0], 0.0, B[0, 0, 2]])
    a_pel = a_last[0] * np.array([1.0, 0.0, 1.0])
    reb = a_pel + gt.roty(B[0] - off, h + turn)
    return round(gt.max_joint_cm(a_last, asis), 1), round(gt.max_joint_cm(a_last, reb), 1)


def transitions(paths):
    out = []
    for label, a, b, turn, a_rm, b_rm in TRANSITIONS:
        A, B = F(paths, a), F(paths, b)
        rows = {str(int(h)): handoff_cm(A, B, turn, a_rm, h) for h in HEADINGS}
        vals = set(rows.values())
        out.append({"step": label, "from": a, "to": b, "turn_deg": turn, "from_root_motion": a_rm,
                    "engine_as_is_cm": rows["0"][0], "rebased_cm": rows["0"][1],
                    "identical_at_headings_0_90_180_275": len(vals) == 1, "by_heading": rows})
    return out


# ----------------------------------------------------------------------------- proposed manifest

def _placement(t, yaw, status, note):
    h = math.radians(yaw) / 2
    return {"translation_m": t, "yaw_degrees": yaw, "rotation_xyzw": [0, round(math.sin(h), 10), 0, round(math.cos(h), 10)],
            "status": status, "note": note}


def _clip(inv, fid, use, extra=None):
    e = inv[fid]
    d = {"file": fid, "clipId": e["catalog_id"], "path": e["path"], "use": use,
         "in_animation_file_map": e["in_animation_file_map"], "played_half_frames": e["played_half_frames"]}
    if e["engine_csv"]:
        r = e["engine_csv"]
        d["timing"] = {"source": "nm-engine-animations.csv", "length_updates": r["length_updates"], "end_code": r["end_code"],
                       "end_turn_deg_engine": r["engine_end_turn_deg"], "csv_end_turn_deg": r["end_turn_deg"]}
    elif e["move_timing"]:
        m = [x for x in e["move_timing"] if x["role"] == "attacker"] or e["move_timing"]
        m = m[0]
        d["timing"] = {"source": f"nm-move-timing.csv record {m['record']} ({m['role']})", "length_half_frames": m["length_half_frames"],
                       "end_code": m["end_code"], "end_angle_deg": m["end_angle_deg"], "location_code": m["location_code_t0_low"]}
    else:
        d["timing"] = {"source": "UNVERIFIED: no row in nm-engine-animations.csv or nm-move-timing.csv",
                       "stand_in_length_updates": e["played_half_frames"], "stand_in_rule": "GLB played half-frames, UNVERIFIED"}
    if extra:
        d.update(extra)
    return d


def build_manifest(a):
    inv = {e["file"]: e for e in a["inventory"]}
    v = APRON_VERDICTS
    apron = []
    for kind, act, rec in APRON_PAIRS:
        k = str(kind)
        pl = v[k]["placement"]
        apron.append({
            "kind": kind, "verdict": v[k]["unique"], "surface_role": v[k]["surface_role"], "band": v[k]["band"],
            "actor": _clip(inv, act, "actor (134 / 156)"),
            "receiver": _clip(inv, rec, "receiver (135 / 157)", {
                "proposed_placement": _placement(pl["translation_m"], pl["yaw_degrees"], pl["status"],
                                                 "visually inferred (BVH + surface roles), no raw; y = surface height difference (actor floor, receiver ring/apron level): a loader should take x/z/yaw from the placement and y from each wrestler's location") if pl else None}),
            "receiver_location_stand_in": ("2 (floor), UNVERIFIED" if kind not in (4, 6) else "unchanged, UNVERIFIED (surface role open)"),
        })
    whip_pl = _placement([0.0, 0.0, 0.74], 180.0, "likely",
                         "visually inferred, no raw: equals the approved lock-up placement; 11981/11982 frame 0 continues the lock-up end (6.9 / 3.0 cm) and the BVH optimum band (180-195 deg, x 0-0.1, z 0.7-0.8) contains it; core 0 on 29/29 frames, hands on 29/29")
    t = a["turnbuckle"]
    return {
        "status": "proposed_pending_approval",
        "package": "H (Increment 2) - climbs/dives, Irish whips/carries, shared apron-grapple placement study",
        "review_date": "2026-11-27", "base_commit": "def2572d",
        "evidence": "docs/animations/ring-positions-inc2-packet.md; analysis.json (sections noted per entry); screenshots/*.jpg",
        "rule_boundary": ("Nothing here is applied. data/, src/, tests/, docs/combat/ and the catalog are unchanged. Identities, CSV timing and GLB "
                          "measurements are verified facts. Every placement, anchor, location code, timing stand-in and selector below is a proposal "
                          "that needs user approval (packet decisions) and an UNVERIFIED marker in code. No placement carries `raw`: none is a "
                          "recovered source value. Timing marked UNVERIFIED has no CSV row anywhere."),
        "conventions": {
            "end_turn_deg_engine": "-end_turn_units*360/4096 (cc155344); re-confirmed on 8/8 sign-distinguishable turned clips here (analysis.json end_turn_sign_check)",
            "placement": "receiver root relative to the actor root, actor-local metres + yaw about +Y (catalog `placement` field)",
            "ring": a["conventions"]["ring"],
        },
        "shared_apron_grapples_134_135_156_157": {
            "pairs": apron,
            "kind_5_identical_records": {"files": "12912 = 16041 = 16043, 12913 = 16042 = 16044 (0.00 cm, every sample)",
                                         "records": "717 / 718 'Pull out of ring, table': 47 half-frames; actor end code 1 (48), end angle 299.9; receiver end code 22 (lying face up), 359.3; location code 0",
                                         "use": "timing stand-in candidate for kind 5 only (decision 3)"},
            "slot_154_record_746": {"actor": 16870, "receiver": 16871, "length_half_frames": [38, 45], "end_codes": [1, 3],
                                    "end_angle_deg": [109.7, 12.7], "location_code": [2, 2],
                                    "catalog": "16870 = moves/special/unused-special.glb (catalog entry); 16871 lives in unidentified/ (no catalog entry)"},
        },
        "irish_whip_11_12": {
            "timing": "UNVERIFIED: none of the 27 shared/irish-whip GLBs (nor the 7 unidentified candidates) has a CSV row; stand-in = GLB played half-frames",
            "start": [_clip(inv, 11981, "11 whipper, start (from the lock-up)"),
                      _clip(inv, 11982, "12 whipped, start", {"proposed_placement": whip_pl})],
            "release": [_clip(inv, 11983, "11 whipper, release; ends in 12519 turned -178.4 (stand-in engine end turn 180, UNVERIFIED)"),
                        _clip(inv, 11984, "12 whipped, release; hands off to state 3", {"proposed_placement": dict(whip_pl, status="likely",
                              note="inherits the start placement: 11983/11984 are authored in the 11981/11982 origin (5.8 / 11.5 cm); 2 core face pairs on frame 0 only, hands on frames 0-15")})],
            "release_variants_held_back": [
                _clip(inv, 11986, "release kind 3 (pairs with target kind 6 11985)"), _clip(inv, 11985, "target kind 6 (state-12 sample animation)",
                      {"proposed_placement": dict(whip_pl, status="hypothesis", note="inherited start placement; 10 core faces on 3 frames")}),
                _clip(inv, 11987, "release kind 2 (pairs with target kind 7 11988)"), _clip(inv, 11988, "target kind 7: ends lying face down",
                      {"proposed_placement": dict(whip_pl, status="hypothesis", note="inherited start placement; 11 core faces on 8 frames")})],
            "run_handoff_12_to_3": a["irish_whip"]["run_handoff"]["11984"],
            "start_variants_held_back": {"clean_at_lockup_placement": [11989, 11990, 11991, 11992, 11993, 11994],
                                         "overlapping_at_lockup_placement": {"11995/11996": 21, "11997/11998": 36, "11999/12000": 25, "12823/12824": 26},
                                         "duplicates": "13036 = 11995, 13037 = 11996, 13038 = 11997, 13039 = 11998 (0.00 cm)",
                                         "selector": "untraced (state 11 names start kinds 2/4; state 12 names target kinds 6/8/10/11)"},
            "unpaired_whip_family": [12001, 12002, 12825, 12826, 12834, 12835, 15258],
        },
        "rope_rebounds_4": {"in": _clip(inv, 11953, "in, 5 updates"), "out": _clip(inv, 11954, "out, 13 updates; snaps to face inward (171 deg from the in pose)"),
                            "counter_hold": [_clip(inv, 11955, "whip counter in"), _clip(inv, 11956, "holding the ropes, 34 updates, ends in 12519")],
                            "turn_round": _clip(inv, 11958, "state 4 step 5"), "unassigned": _clip(inv, 11957, "'ropes' (end code 52, 0.75 m travel)"),
                            "continuity": a["rope_rebounds"]["continuity"]},
        "whip_corner_counter_25_26": {"25": _clip(inv, 12055, "stop and turn: GLB end facing 179.1 at 4.4 cm vs engine 180 (needs a catalog and map entry)"),
                                      "26": "plays the runner's own slot 207 (Austin and Rock: master 7730 Boot to Face, file 15341, record 1113, 33 half-frames)"},
        "turnbuckle_10": {
            "anchor_stand_in": {"ring_climbs": "frame-0 pelvis on the inward diagonal at the in-corner standing radius 56.6 units, facing the corner",
                                "apron_climbs": "frame-0 pelvis on the apron centre line (radial 265) at the 178 tangential limit, facing the ring",
                                "perch_and_climb_downs": "perched feet on the rope corner (230, 230), 1.38 m above the mat (0.08 m above the 1.30 m rope-band top)"},
            "ring_climbs": t["ring_climbs"], "apron_climbs": t["apron_climbs"], "climb_downs": t["climb_downs"], "perch": t["perch"],
            "post_clearance": BLENDER_CLIMB_POST,
        },
        "dives_taunts_spot_check": {"slots": [x for x in a["austin_rock_slots"] if x["slot"] >= 233], "clips": a["dives_and_taunts"]},
        "tree_of_woe_62_63": {"actor": _clip(inv, 12074, "62 actor"),
                              "target": _clip(inv, 12075, "63 receiver -> 52", {"proposed_placement": _placement([-0.20, 0.0, 0.80], 180.0, "hypothesis",
                                       "visually inferred, no raw: whip-mode BVH optimum, core 0 on 65/65 frames, hands on 56; the lock-up placement overlaps (76 faces on 23 frames); corner anchor untraced")}),
                              "loop_52": _clip(inv, 12076, "52 loop (12075 end -> 12076 1.5 cm)"), "drop": _clip(inv, 12081, "52 exit, ends face down")},
        "explicit_source_gaps": [
            {"item": "apron-grapple kind selector (13070-13075, 12912-12915)", "detail": "only 11890 (slot-219 counter) and 16870/16871 (slot 154) have traced selectors"},
            {"item": "apron-grapple timing", "detail": "no CSV row for any of the 12 shared clips; kind 5 has identical timed records 717/718"},
            {"item": "kinds 2, 4, 6 placement", "detail": "not uniquely placeable (analysis.json blender.apron_grapple_verdicts)"},
            {"item": "Irish whip timing and selectors", "detail": "27 GLBs, no CSV rows; start/release kinds and the whipped-runner variants untraced"},
            {"item": "58/59, 60/61, 89/90", "detail": "no source clip identified; 60/61 are untraced states"},
            {"item": "ring post radius", "detail": "nm-ring-geometry.csv gives the post point (280, 280) only; kind 3 (12086) passes 0.9-1.9 cm and apron kind 1 (12093/12094) 1.3-2.5 cm from the post axis"},
            {"item": "outside climb-down from an out-facing perch", "detail": "12097/12098 land correctly only from an in-facing perch; apron kind 2 (12095/12096) perches facing out"},
            {"item": "taunt location code 4", "detail": "records 1474/1475 (top-rope taunts) carry location code 4, not in MOVEMENT's code list"},
            {"item": "open-ended dives", "detail": "16643 / 16602 have t12 = 255 and the attacker clip ends airborne (16643 at 1.76 m); the landing clip/rule is untraced"},
        ],
    }


# ----------------------------------------------------------------------------- main

def main():
    paths = index_glbs()
    refs = {fid: F(paths, fid)[0] for fid in REFERENCE}   # frame-0 reference poses
    files = {}
    for d, fam in DIRS.items():
        for p in sorted((gt.ASSETS / d).glob("*.glb")):
            h = gt.header(p)
            files[h["asset_animation_file"]] = (str(p.relative_to(gt.ASSETS)), fam)
    for fid, fam in EXTRA.items():
        files.setdefault(fid, (paths[fid][0], fam))
    inventory = [survey_file(fid, rel, fam, paths, refs) for fid, (rel, fam) in sorted(files.items())]
    counts = {}
    for e in inventory:
        c = counts.setdefault(e["family"], {"glbs": 0, "embedded_id_ok": 0, "engine_csv": 0, "move_timing": 0,
                                            "file_map": 0, "catalog": 0})
        c["glbs"] += 1
        c["embedded_id_ok"] += e["embedded_id_ok"]
        c["engine_csv"] += e["engine_csv"] is not None
        c["move_timing"] += bool(e["move_timing"])
        c["file_map"] += e["in_animation_file_map"]
        c["catalog"] += e["catalog_id"] is not None
    analysis = {
        "packet": "Package H increment 2: climbs/dives, Irish whips/carries, shared apron-grapple placement study",
        "date": "2026-11-27", "base_commit": "def2572d",
        "conventions": {
            "units": "metres in GLB fields, game units (1 unit = 1 cm) in geometry",
            "axes": "+Y up; a clip starts facing +Z; rotate(v, yaw) right-handed about +Y",
            "engine_end_turn": "-end_turn_units * 360 / 4096 (Package E fix cc155344)",
            "placement": "receiver root relative to actor root, actor-local metres + yaw (catalog `placement`)",
            "ring": "ropes 230, apron 235-295 (centre 265), skirt 280, rope corner (230, 230), post (280, 280), floor 0.90 m below the ring surface",
        },
        "counts": counts, "inventory": inventory,
        "duplicates": duplicates(inventory),
        "end_turn_sign_check": end_turn_sign_check(inventory),
        "geometry_audit": geometry_audit(),
        "irish_whip": irish_whip(paths, refs),
        "rope_rebounds": rope_rebounds(paths, refs),
        "turnbuckle": climbs(paths, refs),
        "austin_rock_slots": austin_rock_slots(paths, refs),
        "dives_and_taunts": dives(paths, refs),
        "corner_and_whip_counters": corner_audit(paths, refs),
        "apron_grapples": apron_grapples(paths, refs),
        "transitions": transitions(paths),
        "blender": {"version": "5.0.1 (MCP addon 1.8 for the live review; the same build in background mode for sweeps)",
                    "scene": "VPG Ring Positions Inc2 Review", "collection": "VPG_RingPositionsInc2Review",
                    "apron_grapple_method": APRON_METHOD, "apron_grapple_study": BLENDER_APRON_STUDY,
                    "apron_grapple_verdicts": APRON_VERDICTS, "whip_study": BLENDER_WHIP_STUDY,
                    "climb_post_clearance": BLENDER_CLIMB_POST, "visual": BLENDER_VISUAL,
                    "sheets": ["screenshots/apron_grapple_placements.jpg", "screenshots/irish_whip_and_rebounds.jpg",
                               "screenshots/turnbuckle_climb_perch_dive.jpg", "screenshots/corner_tree_of_woe_audit.jpg"]},
    }
    OUT.write_text(json.dumps(analysis, indent=1) + "\n")
    MANIFEST.write_text(json.dumps(build_manifest(analysis), indent=1) + "\n")
    print(f"wrote {OUT.relative_to(gt.REPO)}: {len(inventory)} GLBs; wrote {MANIFEST.relative_to(gt.REPO)}")


if __name__ == "__main__":
    main()
