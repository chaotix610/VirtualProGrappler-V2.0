"""Reproducible headless survey for the Package H (Increment 1) ring-positions source packet.

Run from the repository root (about 6 s):

    python3 -I docs/animations/ring-positions-packet/scripts/survey.py

Scans every GLB in the eight Package H directories plus the explicitly listed unidentified
candidates and reference poses, and writes `docs/animations/ring-positions-packet/analysis.json`:

- identity: `asset.extras.animation_file == animations[0].extras.file`, catalog id, file map,
  `identical_to`, sample-for-sample duplicates;
- timing: `nm-engine-animations.csv` / `nm-move-timing.csv` joins (never filled from samples);
- motion: pelvis height first/last/min/max, raw root travel, inferred surface change;
- end facing: yaw search of the final pose against the next-state reference pose, compared
  with the engine convention `endTurn = -end_turn_units * 360 / 4096` (Package E fix,
  `src/data/combat/animations.ts`) and with the raw CSV sign;
- ring-geometry landing: each transit chain started from the wall contact implied by
  `nm-ring-geometry.csv` and MOVEMENT §2.6 (ropes 230, apron 235-295, skirt 280), with the
  engine's wall sphere (joint-bounds centre, radius >= 30) and the landing area/push-out;
- chain continuity (render distance, MOVEMENT §5.3 / §5.4 conventions) at 0/90/180/275 deg;
- apron-grapple pair geometry, corner/climb heights and the running-L evidence.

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
DATA = gt.REPO / "data" / "reference" / "no-mercy"

DIRS = {
    "shared/ringside/leaving-the-ring": "leaving the ring",
    "shared/apron/standing-on-apron": "standing on apron",
    "shared/ropes": "ropes",
    "shared/running/rope-rebounds": "rope rebounds",
    "shared/turnbuckle/corner": "corner",
    "shared/turnbuckle/climbing": "turnbuckle climbing",
    "shared/apron/grapples": "apron grapples",
    "shared/running/running": "running",
}
# Candidates outside the eight directories, chosen only by an explicit CSV `used_by` row,
# a slot-map note or a running-evade search (see `running_l_audit`).
EXTRA = {
    11854: "transit candidate (engine CSV 154/155)", 11856: "transit candidate (engine CSV 154/155)",
    12130: "transit candidate (engine CSV 110/111)", 12131: "transit candidate (engine CSV 110/111)",
    12133: "transit candidate (engine CSV 110/111)", 12134: "transit candidate (engine CSV 110/111)",
    12055: "corner/whip candidate (engine CSV 24 / 25)", 12063: "corner candidate (end code 8 -> 24)",
    11850: "running-L candidate (engine CSV 'state 3 step 4')", 11851: "running-L candidate (unnamed, no used_by)",
    12105: "running-L comparison (76 crouch dodge)", 11887: "running-L comparison (104 roll-away dodge)",
    11876: "running-L comparison (state 9)",
    15320: "running-L comparison (slot 208 Roll, R)", 15321: "running-L comparison (slot 208 Cartwheel, R)",
}
REFERENCE = {
    12519: "48 back to stance", 12092: "10 perched", 12520: "lying face up", 12521: "lying face down",
    12556: "50 dazed A", 12558: "50 dazed B", 12562: "51 doubled over", 12056: "24 stuck (end 7)",
    12057: "24 stuck (end 8)", 12148: "23 leaning loop",
}
HEADINGS = (0.0, 90.0, 180.0, 275.0)

# Wall-contact geometry, game units (nm-ring-geometry.csv; MOVEMENT §2.6).
ROPE, APRON_IN, APRON_OUT, SKIRT, APRON_HALF = 230.0, 235.0, 295.0, 280.0, 208.0
MIN_RADIUS = 30.0


# ----------------------------------------------------------------------------- helpers

def r3(v, n=3):
    return [round(float(x), n) for x in v]


def index_glbs() -> dict[int, list[str]]:
    out: dict[int, list[str]] = {}
    for p in sorted(gt.ASSETS.rglob("*.glb")):
        h = gt.header(p)
        out.setdefault(h["asset_animation_file"], []).append(str(p.relative_to(gt.ASSETS)))
    return out


def ang(a: float) -> float:
    return (a + 180.0) % 360.0 - 180.0


def shape(p: np.ndarray, dy: float = 0.0) -> np.ndarray:
    q = gt.pelvis_relative(p)
    q[:, 1] -= dy
    return q


def best_yaw(pose: np.ndarray, ref: np.ndarray, dy: float = 0.0) -> tuple[float, float]:
    """Yaw t (deg) minimising max|pose - rotate(ref, t)| (pelvis-relative, pose shifted by -dy)."""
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


def sphere(p: np.ndarray) -> tuple[float, float, float]:
    """Engine wall sphere (collision.ts): (centre x - pelvis x, centre z - pelvis z, radius) in units."""
    xs, zs = p[:, 0] * 100, p[:, 2] * 100
    cx, cz = (xs.min() + xs.max()) / 2, (zs.min() + zs.max()) / 2
    radius = max(MIN_RADIUS, (xs.max() - xs.min()) / 2, (zs.max() - zs.min()) / 2)
    return cx - p[0, 0] * 100, cz - p[0, 2] * 100, radius


def surface_change(y0: float, y1: float) -> float:
    """Inferred surface change (m) from the raw pelvis heights: 0, -0.90 or +0.90."""
    d = y1 - y0
    return min((-0.9, 0.0, 0.9), key=lambda s: abs(d - s))


def csv_row(fid: int):
    r = gt.engine_rows().get(fid)
    if not r:
        return None
    return {
        "length_updates": int(r["length_updates"]), "frames": int(r["frames"]),
        "end_code": int(r["end_code"]), "end_code_next_state": r["end_code_next_state"],
        "end_turn_units": int(r["end_turn_units"]), "end_turn_deg": float(r["end_turn_deg"]),
        "engine_end_turn_deg": round(-int(r["end_turn_units"]) * 360 / 4096, 1),
        "pelvis_y_first": int(r["pelvis_y_first"]), "pelvis_y_last": int(r["pelvis_y_last"]),
        "travel_units": [int(r["travel_x"]), int(r["travel_y"]), int(r["travel_z_forward"])],
        "used_by": r["used_by"], "anvil_name": r["anvil_name"],
    }


def ref_for(end_code: int | None, end_y: float, dy: float) -> int:
    """Reference pose for the yaw search, from the next state named by the end code."""
    rel_y = end_y - dy
    if end_code in (7,):
        return 12056
    if end_code in (8,):
        return 12057
    if end_code == 3:
        return 12562
    if end_code == 4:
        return 12556
    if end_code is not None and 20 <= end_code <= 47:
        return {44: 12202, 45: 12227, 46: 12520, 47: 12521}.get(end_code, 12877 + end_code - 20)
    if rel_y > 1.5:
        return 12092
    if rel_y < 0.45:
        return 12520
    return 12519


LYING_REF = {44: 12202, 45: 12227, 46: 12520, 47: 12521}


def end_reference(family: str, path: str, code: int | None, last_y: float, refs: dict):
    """(reference file, surface change m) for the final pose, or (None, None) mid-transit.

    The reference is the frame-0 pose of the state the end code leads to (lying pose by code,
    stuck 12056/12057, doubled-over 12562, dazed 12556, otherwise stance 12519). Climbs keep the
    base on the mat (a perch is not a surface change, MOVEMENT §2.2) and end in 12092. A step clip
    that ends between surfaces (for example on the ropes) gets no reference.
    """
    if family == "turnbuckle climbing":
        return (12092, 0.0) if last_y > 1.5 else (12519, 0.0)
    if code is not None and 20 <= code <= 47:
        rid = LYING_REF.get(code, 12877 + code - 20)
    elif code == 7:
        rid = 12056
    elif code == 8:
        rid = 12057
    elif code == 3:
        rid = 12562
    elif code == 4:
        rid = 12556
    elif "leaning-in-the-corner" in path and last_y < 0.85:
        rid = 12148
    else:
        rid = None
        for cand in (12519, 12520):
            ry = float(refs[cand][0, 1])
            s = min((-0.9, 0.0, 0.9), key=lambda v: abs(last_y - v - ry))
            if abs(last_y - s - ry) <= 0.2:
                rid = cand
                break
        if rid is None:
            return None, None
    ry = float(refs[rid][0, 1])
    s = min((-0.9, 0.0, 0.9), key=lambda v: abs(last_y - v - ry))
    if abs(last_y - s - ry) > 0.25:
        return None, None
    return rid, s


# ----------------------------------------------------------------------------- inventory

def survey_file(fid: int, rel: str, family: str, paths: dict[int, list[str]], refs: dict) -> dict:
    c = gt.decode(rel)
    F = c["frames"]
    pel = F[:, 0]
    trav = pel[-1] - pel[0]
    cat = gt.catalog_by_path().get(rel) or {}
    row = csv_row(fid)
    mt = gt.move_timing_rows().get(fid)
    code = row["end_code"] if row else None
    rid, dy = end_reference(family, rel, code, float(pel[-1, 1]), refs) if family != "apron grapples" else (None, None)
    entry = {
        "file": fid, "path": rel, "family": family,
        "catalog_id": cat.get("id"), "in_animation_file_map": fid in gt.file_map(),
        "identical_to": [d["id"] for d in cat.get("identical_to", [])],
        "embedded_id_ok": c["asset_animation_file"] == c["animation_extras_file"] == fid,
        "samples": c["samples"], "played_half_frames": c["played_half_frames"], "time_step_ok": bool(c["time_step_ok"]),
        "engine_csv": row, "move_timing_rows": len(mt or []),
        "pelvis_y_m": {"first": round(float(pel[0, 1]), 3), "last": round(float(pel[-1, 1]), 3),
                       "min": round(float(pel[:, 1].min()), 3), "max": round(float(pel[:, 1].max()), 3)},
        "root_travel_m": r3(trav), "horizontal_travel_m": round(float(math.hypot(trav[0], trav[2])), 3),
        "loop_wrap_cm": round(gt.max_joint_cm(F[0], F[-1]), 1),
        "start_posture": gt.posture_label(gt.body_frame(F[0])),
    }
    if row:
        entry["csv_vs_glb"] = {
            "length_minus_played_half_frames": row["length_updates"] - c["played_half_frames"],
            "pelvis_first_delta_cm": round(row["pelvis_y_first"] - pel[0, 1] * 100, 1),
            "pelvis_last_delta_cm": round(row["pelvis_y_last"] - pel[-1, 1] * 100, 1),
            "travel_delta_cm": r3(np.array(row["travel_units"]) - np.array([trav[0], trav[1], trav[2]]) * 100, 1),
        }
    if dy is not None:
        entry["inferred_surface_change_m"] = dy
        endp = F[-1].copy()
        endp[:, 1] -= dy
        entry["end_posture"] = gt.posture_label(gt.body_frame(endp))
        yaw, dist = best_yaw(F[-1], refs[rid], dy)
        e = {"reference": rid, "glb_end_facing_deg": yaw, "match_cm": dist}
        if row:
            e["csv_end_turn_deg"] = row["end_turn_deg"]
            e["engine_end_turn_deg"] = row["engine_end_turn_deg"]
            e["error_engine_deg"] = round(abs(ang(yaw - row["engine_end_turn_deg"])), 1)
            e["error_raw_csv_deg"] = round(abs(ang(yaw - row["end_turn_deg"])), 1)
        entry["end_facing"] = e
    else:
        entry["inferred_surface_change_m"] = None
        entry["end_posture"] = "between surfaces (step clip) or paired clip" if family != "apron grapples" else gt.posture_label(gt.body_frame(F[-1]))
    if family != "apron grapples" and F[0, 0, 1] > 0.75 and F[0, 0, 1] < 1.05:
        s_yaw, s_dist = best_yaw(F[0], refs[12519])
        entry["start_facing_vs_12519"] = {"yaw_deg": s_yaw, "match_cm": s_dist}
    return entry


def duplicates(entries: list[dict]) -> list[dict]:
    out, seen = [], set()
    by_n: dict[int, list[dict]] = {}
    for e in entries:
        by_n.setdefault(e["samples"], []).append(e)
    for group in by_n.values():
        for i, a in enumerate(group):
            for b in group[i + 1:]:
                if (a["file"], b["file"]) in seen:
                    continue
                d = gt.max_joint_cm(gt.decode(a["path"])["frames"].reshape(-1, 3), gt.decode(b["path"])["frames"].reshape(-1, 3))
                if d < 0.5:
                    out.append({"files": [a["file"], b["file"]], "max_joint_cm_all_samples": round(d, 2)})
                    seen.add((a["file"], b["file"]))
    return sorted(out, key=lambda x: x["files"])


# ----------------------------------------------------------------------------- transit geometry

def contact_start(F0: np.ndarray, start_area: str, facing: str) -> dict:
    """Pelvis radial distance (units, from the ring centre along the side normal) at the wall contact
    that triggers the transit, using the clip's frame-0 wall sphere. `facing` is 'out' or 'in'."""
    ox, oz, radius = sphere(F0)
    s = 1.0 if facing == "out" else -1.0
    if start_area == "ring":
        wall_c = ROPE - radius                 # sphere touching the ropes from inside
    elif start_area == "apron":
        wall_c = (APRON_IN + APRON_OUT) / 2    # only a radius-30 sphere fits: centre 265
    else:
        wall_c = SKIRT + radius                # sphere touching the skirt from the floor
    return {"pelvis_radial": round(wall_c - s * oz, 1), "sphere_radius": round(radius, 1),
            "sphere_forward_offset": round(oz, 1), "fits_apron": bool(radius <= (APRON_OUT - APRON_IN) / 2)}


def land(F_end: np.ndarray, r_pelvis: float, facing_out: bool, area_surface: float) -> dict:
    ox, oz, radius = sphere(F_end)
    s = 1.0 if facing_out else -1.0
    c = r_pelvis + s * oz
    if area_surface >= 0.85:
        if c + radius <= ROPE:
            area, push = "ring", 0.0
        elif APRON_IN <= c <= APRON_OUT:
            area = "apron"
            push = max(0.0, APRON_IN + radius - c) + max(0.0, c + radius - APRON_OUT)
        elif c < APRON_IN:
            area, push = "ring (needs push-out)", round(c + radius - ROPE, 1)
        else:
            area, push = "beyond apron edge (needs push-out)", round(c + radius - APRON_OUT, 1)
    else:
        area = "floor" if c - radius >= SKIRT else "floor (needs push-out from skirt)"
        push = max(0.0, SKIRT + radius - c)
    return {"pelvis_radial": round(r_pelvis, 1), "sphere_centre_radial": round(c, 1),
            "sphere_radius": round(radius, 1), "area": area, "push_out_units": round(push, 1)}


def rebase(pose: np.ndarray, origin: np.ndarray) -> np.ndarray:
    """Move a pose horizontally so its pelvis sits at `origin` (x, z)."""
    q = pose.copy()
    q[:, 0] += origin[0] - pose[0, 0]
    q[:, 2] += origin[2] - pose[0, 2]
    return q


def chain_eval(chain: list[int], start_area: str, facing: str, paths, refs) -> dict:
    """Play a chain with rootMotion true and engine end turns; report landing and handoffs.

    Step clips of one transit share the chain's starting clip origin: a step-2 clip's frame-0
    pelvis equals the step-1 final pelvis (12109 ends at (-0.19, 0.99, 0.58), 12110/12111
    start at (-0.23, 0.99, 0.60)). Two handoff numbers are reported:
    - `chain_cm`: the step-2 clip re-based so its frame-0 pelvis continues the extracted root
      (equivalent to playing the steps as one clip) - the authored continuity;
    - `engine_as_is_cm`: today's AnimationPlayer (rootMotion true on both; the second clip's
      localJoints keep its frame-0 pelvis offset), which double-counts step 1's travel.
    The surface change is measured from the first clip's frame 0 to the last clip's last sample.
    """
    clips = [gt.decode(paths[f][0])["frames"] for f in chain]
    rows = [csv_row(f) for f in chain]
    start = contact_start(clips[0][0], start_area, facing)
    origin = clips[0][0, 0]
    yaw = 0.0                 # chain heading relative to the starting facing (deg)
    pos = np.zeros(3)         # base travel (m) in the starting clip frame: x lateral, z forward
    handoffs = []
    for k, (f, F, row) in enumerate(zip(chain, clips, rows)):
        trav = F[-1, 0] - F[0, 0]
        pos[[0, 2]] += gt.roty(trav[None, :], yaw)[0][[0, 2]]
        turn = row["engine_end_turn_deg"] if row else 0.0
        if k + 1 < len(chain):
            nxt = clips[k + 1][0]
            a_chain, b_chain = rebase(F[-1], origin), rebase(nxt, origin)
            a_now, b_now = gt.local_pose(F, len(F) - 1, True), nxt
            per_chain = [round(gt.max_joint_cm(gt.roty(a_chain[None], h)[0], gt.roty(b_chain[None], h + turn)[0]), 1) for h in HEADINGS]
            per_now = [round(gt.max_joint_cm(gt.roty(a_now[None], h)[0], gt.roty(b_now[None], h + turn)[0]), 1) for h in HEADINGS]
            handoffs.append({"from": f, "to": chain[k + 1], "engine_end_turn_deg": turn,
                             "step2_frame0_pelvis_minus_step1_end_pelvis_cm": r3((nxt[0] - F[-1, 0]) * 100, 1),
                             "chain_cm_by_heading": dict(zip([str(int(h)) for h in HEADINGS], per_chain)),
                             "engine_as_is_cm_by_heading": dict(zip([str(int(h)) for h in HEADINGS], per_now))})
        yaw += turn
    F, row = clips[-1], rows[-1]
    dy = surface_change(clips[0][0, 0, 1], F[-1, 0, 1])
    code = row["end_code"] if row else None
    rid = ref_for(code, float(F[-1, 0, 1]), dy)
    turn = row["engine_end_turn_deg"] if row else 0.0
    end_chain = rebase(F[-1], origin)                  # authored chain end over the moved base
    end_now = gt.local_pose(F, len(F) - 1, True)       # today's player on the last clip

    def final_cm(end_pose):
        out = []
        for h in HEADINGS:
            a = gt.roty(end_pose[None], h)[0]
            b = gt.roty(refs[rid][None], h + turn)[0]
            b[:, 1] += dy      # the location reset re-bases y; no horizontal snap (MOVEMENT §5.4)
            out.append(round(gt.max_joint_cm(a, b), 1))
        return dict(zip([str(int(h)) for h in HEADINGS], out))

    best = best_yaw(F[-1], refs[rid], dy)
    facing_out = facing == "out"
    rel = ang((0.0 if facing_out else 180.0) + yaw)   # final facing; 0 = outward (toward the floor)
    r_end = start["pelvis_radial"] + (pos[2] * 100 if facing_out else -pos[2] * 100)
    end_pose = F[-1].copy()
    end_pose[:, 1] -= dy
    frame_flipped = abs(ang(yaw - turn)) > 90   # orientation of the last clip's frame (turns before it)
    landing = land(end_pose, r_end, facing_out ^ frame_flipped, 0.9 + dy if start_area != "floor" else dy)
    label = "out (toward the floor)" if abs(rel) < 45 else ("in (toward the ring)" if abs(rel) > 135 else "along the side")
    out = {
        "chain": chain, "start_area": start_area, "start_facing": facing, "start_contact": start,
        "forward_travel_m": round(float(pos[2]), 3), "lateral_travel_m": round(float(pos[0]), 3),
        "surface_change_m": dy, "landing": landing, "handoffs": handoffs,
        "final_reference": rid, "final_engine_end_turn_deg": turn,
        "final_chain_cm_by_heading": final_cm(end_chain),
        "final_best_yaw_deg": best[0], "final_best_yaw_cm": best[1],
        "final_facing_deg_0_is_outward": rel, "final_facing": label,
        "total_csv_updates": sum(r["length_updates"] for r in rows if r) if all(rows) else None,
    }
    if len(chain) > 1:
        out["final_engine_as_is_cm_by_heading"] = final_cm(end_now)
    return out


# Candidate chains per C-Up route (MOVEMENT §6.1 / §4.7). Membership is by GLB evidence
# (shared-origin step continuity, height, travel, landing) plus the Blender visual classification
# below; no kind selector is traced (MOVEMENT §6.2).
ROUTES = [
    ("ring -> apron (tap C-Up at ropes, 110)", "ring", "out",
     [[12109, 12110], [12112, 12113], [12115, 12116], [12129, 12130], [11855]]),
    ("ring -> floor (hold C-Up at ropes, 110)", "ring", "out",
     [[12109, 12111], [12112, 12114], [12115, 12117], [12129, 12131]]),
    ("running ring -> apron (C-Up at rope contact while running, 110)", "ring", "out",
     [[11856]]),
    ("running ring -> floor (source 154 roll-out / leap-out; superseded C-Up trigger)", "ring", "out",
     [[11852], [13019]]),
    ("apron -> floor (outer edge, outward D-pad + C-Up, 110)", "apron", "in",
     [[12128]]),
    ("apron -> floor (130xx variant, starts facing out)", "apron", "out",
     [[13017]]),
    ("apron -> ring (inner face, D-pad toward ring + C-Up, 111)", "apron", "in",
     [[12122], [12124], [12127], [13024], [12123], [12125], [12126]]),
    ("floor -> apron (tap C-Up at skirt, 111)", "floor", "in",
     [[12119, 12120], [12132, 12133], [11857], [13016]]),
    ("floor -> ring (hold C-Up at skirt, 111; one uninterrupted transit)", "floor", "in",
     [[12119, 12121], [12119, 12118], [12132, 12134], [13018]]),
    ("running floor -> ring (Run held into the skirt, 155 slide-in)", "floor", "in",
     [[11853], [11854]]),
]

# Blender 5.0.1 visual classification (scene "VPG Ring Positions Review", Workbench side views
# over the ring props; see screenshots/). Recorded observations, not source rules.
VISUAL = {
    12109: "step 1: bends and steps out between the ropes, ends straddling them on all fours",
    12110: "step 2 (tap): straightens up on the apron and turns to face the ring (apron stance)",
    12111: "step 2 (hold): drops from the apron to the floor, lands and turns to face the ring",
    12112: "step 1: crouches and vaults onto the ropes, crouching on them (pelvis 1.54 m)",
    12113: "step 2 (tap): hops down onto the apron, turns to face the ring",
    12114: "step 2 (hold): jumps from the ropes to the floor, lands facing the ring",
    12115: "step 1: steps sideways over the ropes, ends side-on astride them",
    12116: "step 2 (tap): brings the trailing leg over, stands on the apron facing the ring",
    12117: "step 2 (hold): jumps to the floor and stands facing away from the ring",
    12129: "step 1 (style-6 family): crouches low through the ropes (pelvis 0.59 m)",
    12130: "step 2 (tap): stands up on the apron facing the ring",
    12131: "step 2 (hold): steps down to the floor; ends in the movement-style-6 stance (end code 49)",
    11855: "single clip: ducks through the ropes onto the apron and turns to face the ring (no roll)",
    11856: "single clip from a run pose: dives and rolls under the bottom rope onto the apron, sits up, stands facing the ring",
    11852: "single clip from a run pose: dives and rolls out under the ropes to the floor, stands facing the ring",
    13019: "single clip from a run pose: leaps out through the ropes to the floor, lands facing away",
    12128: "apron stance facing the ring: hops backward off the apron to the floor, lands facing the ring",
    13017: "12519 stance facing out: hops forward off the apron to the floor",
    12122: "apron stance: steps forward between the ropes into the ring (low step, foot max 0.99 m)",
    12124: "apron stance: steps over the middle rope with a high knee into the ring",
    12127: "apron stance: ducks through the ropes into the ring; ends in the style-6 stance (end code 49)",
    13024: "12519 stance: high-knee step over the ropes (same-level, 0.81 m); no CSV row; same motion as 12118 frames 14-21",
    12123: "apron stance: tucked leap over the top rope into the ring",
    12125: "apron stance: tucked leap over the top rope into the ring (longer)",
    12126: "apron stance: forward flip over the top rope into the ring (= 12910, CSV '112 over the top rope')",
    12119: "step 1: climbs from the floor onto the apron edge, kneeling (pelvis 1.42 m)",
    12120: "step 2 (tap): stands up on the apron facing the ring",
    12121: "step 2 (hold): stands and steps through the ropes into the ring",
    12118: "step 2 (hold, alternative): stands and steps over the ropes with a high knee into the ring; no map entry",
    12132: "step 1 (style-6 family): jumps onto the apron edge, lying across it (pelvis 1.15 m)",
    12133: "step 2 (tap): pulls up and stands on the apron",
    12134: "step 2 (hold): crawls up, ducks through the ropes and stands in the ring; style-6 stance (end code 49)",
    11857: "single clip: climbs onto the apron from the floor (no roll despite the file name)",
    13016: "single clip (130xx family): climbs up from the floor; travel 1.13 m carries the pelvis inside the rope line",
    13018: "single clip: from a walk/run pose, ducks in under the ropes and stands in the ring",
    11853: "single clip: dives and slides under the bottom rope into the ring, gets up (mapped)",
    11854: "single clip from a run pose: the same slide-in as 11853 (unmapped)",
}


# Blender 5.0.1 BVH results for the shared apron grapple pairs (ring_review.py `overlap` / `sweep`,
# skinned mesh evaluated at every baked sample; scene "VPG Ring Positions Review"). The sweep tested
# yaw {0, 180} x receiver y {0, +0.90 m} x x [-0.4, 0.4] x z [-1.0, 1.0] (0.1 m steps), every third
# frame; `top_coarse_all_frames` re-checks the best coarse placement on every frame. Recorded results.
BLENDER_APRON_SWEEP = {
 "11890": {
  "receiver": 11891,
  "zero_placement_all_frames": {
   "frames": 45,
   "max_core": 183,
   "core_frames": 21,
   "hand_frames": 5,
   "contact_frames": 24
  },
  "placements_tested": 756,
  "core_free_with_hand_contact": 87,
  "core_free_by_receiver_y": {
   "0.0": 31,
   "0.9": 56
  },
  "core_free_by_yaw": {
   "0": 39,
   "180": 48
  },
  "top_coarse": {
   "yaw": 0,
   "x": 0.2,
   "y": 0.9,
   "z": 0.9,
   "hand_frames": 6,
   "contact_frames": 8
  },
  "top_coarse_all_frames": {
   "frames": 45,
   "max_core": 0,
   "core_frames": 0,
   "hand_frames": 16,
   "contact_frames": 23
  },
  "top_on_sweep_boundary": True
 },
 "13070": {
  "receiver": 13071,
  "zero_placement_all_frames": {
   "frames": 33,
   "max_core": 152,
   "core_frames": 15,
   "hand_frames": 8,
   "contact_frames": 18
  },
  "placements_tested": 756,
  "core_free_with_hand_contact": 141,
  "core_free_by_receiver_y": {
   "0.0": 56,
   "0.9": 85
  },
  "core_free_by_yaw": {
   "0": 79,
   "180": 62
  },
  "top_coarse": {
   "yaw": 180,
   "x": -0.2,
   "y": 0.9,
   "z": 0.9,
   "hand_frames": 6,
   "contact_frames": 6
  },
  "top_coarse_all_frames": {
   "frames": 33,
   "max_core": 0,
   "core_frames": 0,
   "hand_frames": 16,
   "contact_frames": 16
  },
  "top_on_sweep_boundary": True
 },
 "13072": {
  "receiver": 13073,
  "zero_placement_all_frames": {
   "frames": 55,
   "max_core": 202,
   "core_frames": 23,
   "hand_frames": 0,
   "contact_frames": 29
  },
  "placements_tested": 756,
  "core_free_with_hand_contact": 119,
  "core_free_by_receiver_y": {
   "0.0": 39,
   "0.9": 80
  },
  "core_free_by_yaw": {
   "0": 71,
   "180": 48
  },
  "top_coarse": {
   "yaw": 180,
   "x": 0.2,
   "y": 0.9,
   "z": 0.9,
   "hand_frames": 13,
   "contact_frames": 13
  },
  "top_coarse_all_frames": {
   "frames": 55,
   "max_core": 0,
   "core_frames": 0,
   "hand_frames": 38,
   "contact_frames": 38
  },
  "top_on_sweep_boundary": True
 },
 "13074": {
  "receiver": 13075,
  "zero_placement_all_frames": {
   "frames": 27,
   "max_core": 315,
   "core_frames": 12,
   "hand_frames": 1,
   "contact_frames": 27
  },
  "placements_tested": 756,
  "core_free_with_hand_contact": 54,
  "core_free_by_receiver_y": {
   "0.0": 13,
   "0.9": 41
  },
  "core_free_by_yaw": {
   "0": 49,
   "180": 5
  },
  "top_coarse": {
   "yaw": 0,
   "x": -0.3,
   "y": 0.9,
   "z": 0.6,
   "hand_frames": 4,
   "contact_frames": 5
  },
  "top_coarse_all_frames": {
   "frames": 27,
   "max_core": 0,
   "core_frames": 0,
   "hand_frames": 6,
   "contact_frames": 15
  },
  "top_on_sweep_boundary": False
 },
 "12912": {
  "receiver": 12913,
  "zero_placement_all_frames": {
   "frames": 48,
   "max_core": 44,
   "core_frames": 13,
   "hand_frames": 0,
   "contact_frames": 21
  },
  "placements_tested": 756,
  "core_free_with_hand_contact": 48,
  "core_free_by_receiver_y": {
   "0.0": 3,
   "0.9": 45
  },
  "core_free_by_yaw": {
   "0": 28,
   "180": 20
  },
  "top_coarse": {
   "yaw": 180,
   "x": 0.2,
   "y": 0.9,
   "z": 0.0,
   "hand_frames": 8,
   "contact_frames": 8
  },
  "top_coarse_all_frames": {
   "frames": 48,
   "max_core": 17,
   "core_frames": 2,
   "hand_frames": 22,
   "contact_frames": 25
  },
  "top_on_sweep_boundary": False
 },
 "12914": {
  "receiver": 12915,
  "zero_placement_all_frames": {
   "frames": 22,
   "max_core": 329,
   "core_frames": 8,
   "hand_frames": 0,
   "contact_frames": 22
  },
  "placements_tested": 756,
  "core_free_with_hand_contact": 32,
  "core_free_by_receiver_y": {
   "0.0": 6,
   "0.9": 26
  },
  "core_free_by_yaw": {
   "0": 26,
   "180": 6
  },
  "top_coarse": {
   "yaw": 180,
   "x": 0.4,
   "y": 0.9,
   "z": 0.8,
   "hand_frames": 3,
   "contact_frames": 7
  },
  "top_coarse_all_frames": {
   "frames": 22,
   "max_core": 3,
   "core_frames": 1,
   "hand_frames": 5,
   "contact_frames": 19
  },
  "top_on_sweep_boundary": True
 }
}

# Blender visual classification for corner, climb and running-L clips (side / front-3/4 renders).
VISUAL_OTHER = {
    12147: "23 entry: staggers back and drapes both arms back over the rope; pelvis drops to 0.80 m",
    12148: "23 loop: leaning back, arms hooked behind at 1.05-1.20 m, hands 0.04-0.21 m behind the pelvis and 0.83 m apart (a straight top rope fits better than a corner)",
    12149: "23 exit: pushes off and steps forward to standing (end code 13 -> 48)",
    12150: "23 hit while leaning: rocks back and returns to the lean pose",
    12052: "24 entry: knocked back and slumps (end code 7 -> 24)",
    12056: "24 loop (end 7): slumped, head down, hands raised to 1.25 m and 0.34 m in front",
    12057: "24 loop 'other side' (end 8): bent forward over the turnbuckle, upright pelvis 0.94 m",
    12058: "24 exit from 12056: straightens up (end 1 -> 48)",
    12059: "24 exit from 12057: steps back 0.31 m and straightens (end 1 -> 48)",
    12060: "53 stagger out of a corner: doubled-over shuffle 2.82 m forward (end 3 -> 51)",
    12050: "24 hit while stuck (6 updates); 12051 is sample-identical",
    11914: "unmapped stuck-pose loop (no CSV), close to 12056",
    12063: "unidentified stuck loop with end code 8, close to 12057",
    12084: "10 kind 1: climbs rope by rope, crouches on top facing the clip's +Z (end turn ~0)",
    12085: "10 kind 2: springs up in one hop, crouches facing +Z",
    12086: "10 kind 3: climbs, turns round and crouches facing back (end turn ~180)",
    12087: "10 kind 4: hops up, turns round, crouches facing back",
    12092: "10 perched loop (= 12091): pelvis 1.77 m, feet 1.38 m, hands on the top rope at 1.48 m",
    12088: "turnbuckle: crouch, spring up (pelvis 1.84 m), land, stance; 90 updates, no state in the CSV",
    12089: "10 climb-down kinds 3-4: from facing in, jumps forward into the ring (0.78 m)",
    12090: "10 climb-down kinds 1-2: from facing out, drops backward into the ring (-0.71 m)",
    12093: "10 apron climb (unmapped mirror of 12094)",
    12094: "10 apron climb kind 1: steps onto the ropes and crouches on top (turn -49.2 engine)",
    12095: "10 apron climb (unmapped mirror of 12096)",
    12096: "10 apron climb kind 2: faster climb, turn -135.7 engine",
    12097: "10 climb-down outside to the apron (lateral -0.51 m)",
    12098: "10 climb-down outside to the apron (lateral +0.63 m)",
    11850: "state 3 step 4: from a run pose ducks low (pelvis 0.74 m) while side-stepping 0.67 m to the wrestler's left, then rejoins the run line in a run pose",
    11851: "branches from 11850 frame 10: rises and swings 1.38 m forward and back across the run line, turning 180 deg; ends in 12519",
    12105: "76 crouch dodge: squats and sways 0.42 m sideways from the stance (end turn -45 engine)",
    11887: "104 roll-away dodge: forward roll (same profile as 15320, more lateral travel)",
    15320: "slot 208 Roll (R running evasion): forward roll",
    15321: "slot 208 Cartwheel (R running evasion)",
}

# ----------------------------------------------------------------------------- apron grapples

APRON_PAIRS = [(11890, 11891, 1), (13070, 13071, 2), (13072, 13073, 3), (13074, 13075, 4), (12912, 12913, 5), (12914, 12915, 6)]


def apron_pairs(paths) -> list[dict]:
    out = []
    for a, t, kind in APRON_PAIRS:
        A = gt.decode(paths[a][0])["frames"]
        T = gt.decode(paths[t][0])["frames"]
        d0 = A[0, 0] - T[0, 0]
        out.append({
            "kind": kind, "actor": a, "receiver": t, "samples": [len(A), len(T)],
            "actor_pelvis_y_m": [round(float(A[0, 0, 1]), 3), round(float(A[-1, 0, 1]), 3)],
            "receiver_pelvis_y_m": [round(float(T[0, 0, 1]), 3), round(float(T[-1, 0, 1]), 3)],
            "receiver_surface_change_m": surface_change(T[0, 0, 1], T[-1, 0, 1]) if abs(T[-1, 0, 1] - T[0, 0, 1]) > 0.45 else 0.0,
            "actor_root_travel_m": r3(A[-1, 0] - A[0, 0]), "receiver_root_travel_m": r3(T[-1, 0] - T[0, 0]),
            "frame0_pelvis_separation_at_zero_placement_m": round(float(np.linalg.norm(d0)), 3),
            "engine_csv": [csv_row(a) is not None, csv_row(t) is not None],
        })
    return out


# ----------------------------------------------------------------------------- stances and step families

STEP_FAMILIES = {
    "ring exit K1": (12109, [12110, 12111]), "ring exit K2": (12112, [12113, 12114]),
    "ring exit K3": (12115, [12116, 12117]), "ring exit K5 (style 6?)": (12129, [12130, 12131]),
    "floor entry F1": (12119, [12120, 12121, 12118]), "floor entry F2 (style 6?)": (12132, [12133, 12134]),
}


def step_families(paths) -> dict:
    """Shared-origin continuity of every step-1 end against every step-2 frame 0 (cross-family
    pairs included), and the effect of applying the step-1 CSV end turn (12129: -81.2 deg)."""
    firsts = {k: v[0] for k, v in STEP_FAMILIES.items()}
    seconds = sorted({f for v in STEP_FAMILIES.values() for f in v[1]})
    table = {}
    for fam, a in firsts.items():
        A = gt.decode(paths[a][0])["frames"]
        row = csv_row(a)
        turn = row["engine_end_turn_deg"] if row else 0.0
        table[str(a)] = {
            "family": fam, "step1_engine_end_turn_deg": turn,
            "same_origin_cm": {str(b): round(gt.max_joint_cm(A[-1], gt.decode(paths[b][0])["frames"][0]), 1) for b in seconds},
        }
        if abs(turn) > 1:
            # Apply the step-1 end turn about the base before drawing step 2 (MOVEMENT §5.4).
            table[str(a)]["with_step1_end_turn_cm"] = {
                str(b): round(gt.max_joint_cm(A[-1], gt.roty(gt.decode(paths[b][0])["frames"][0][None], turn)[0]), 1)
                for b in STEP_FAMILIES[fam][1]}
    return table


def stance_matches(paths, refs) -> dict:
    """Apron stance: the shared end pose of the 121xx apron arrivals versus 11745 / 11794 / 12519."""
    st = {f: gt.decode(paths[f][0])["frames"][0] for f in (11745, 11794, 11743, 12519)}
    out = {"apron_arrival_ends": {}, "apron_departure_starts": {}, "end_code_49_ends": {}}
    for f, dy in ((12110, 0.0), (12113, 0.0), (12116, 0.0), (12130, 0.0), (11855, 0.0), (11856, 0.0),
                  (12120, 0.9), (12133, 0.9), (11857, 0.9)):
        end = gt.decode(paths[f][0])["frames"][-1]
        out["apron_arrival_ends"][str(f)] = {str(r): dict(zip(("yaw_deg", "cm"), best_yaw(end, st[r], dy))) for r in (11745, 12519)}
    for f in (12122, 12124, 12127, 12123, 12125, 12126, 12128, 13024, 13017, 11902, 11903):
        F0 = gt.decode(paths[f][0])["frames"][0]
        out["apron_departure_starts"][str(f)] = {str(r): dict(zip(("yaw_deg", "cm"), best_yaw(F0, st[r]))) for r in (11745, 12519)}
    for f, dy in ((12127, 0.0), (12131, -0.9), (12134, 0.9), (11847, 0.0)):
        end = gt.decode(paths[f][0])["frames"][-1]
        out["end_code_49_ends"][str(f)] = {str(r): dict(zip(("yaw_deg", "cm"), best_yaw(end, st[r], dy))) for r in (11743, 12519)}
    out["static_loops"] = {str(f): {"samples": gt.decode(paths[f][0])["samples"], "engine_csv": csv_row(f),
                                    "loop_wrap_cm": round(gt.max_joint_cm(gt.decode(paths[f][0])["frames"][0], gt.decode(paths[f][0])["frames"][-1]), 1),
                                    "in_animation_file_map": f in gt.file_map(), "path": paths[f][0]} for f in (11745, 11794)}
    out["same_pose_elsewhere"] = {"note": "the apron stance also ends 11795/11796 (state 2 turns, 2.4-2.5 cm) and 12559 (50 recovering, 2.2 cm), the 'upright square stance' of the Package E packet"}
    return out




def duck_around(paths, refs) -> dict:
    """11850 (state 3 step 4) -> 11851 branch: frame-by-frame same-origin match, path, timing."""
    A = gt.decode(paths[11850][0])["frames"]
    B = gt.decode(paths[11851][0])["frames"]
    R = gt.decode(paths[11839][0])["frames"]
    raw = [round(gt.max_joint_cm(A[f], B[0]), 1) for f in range(len(A))]
    k = int(np.argmin(raw))
    run_match = lambda P: min((round(gt.max_joint_cm(gt.pelvis_relative(P), gt.pelvis_relative(R[i])), 1), i) for i in range(len(R)))
    yaw, cm = best_yaw(B[-1], refs[12519])
    r50, r51 = csv_row(11850), csv_row(11851)
    total = (A[k, 0] - A[0, 0]) + (B[-1, 0] - B[0, 0])
    return {
        "11850_pelvis_path_m": [r3(A[f, 0], 2) for f in range(0, len(A), 2)],
        "11851_pelvis_path_m": [r3(B[f, 0], 2) for f in range(0, len(B), 3)],
        "11851_f0_vs_11850_frame_cm": raw, "branch_frame": k, "branch_cm": raw[k],
        "11850_f0_and_last_vs_run_cycle_11839_cm_frame": [run_match(A[0]), run_match(A[-1])],
        "11851_end_vs_12519": {"glb_end_facing_deg": yaw, "match_cm": cm, "engine_end_turn_deg": r51["engine_end_turn_deg"]},
        "timing": {"11850": {k2: r50[k2] for k2 in ("length_updates", "end_code", "engine_end_turn_deg", "used_by")},
                   "11851": {k2: r51[k2] for k2 in ("length_updates", "end_code", "engine_end_turn_deg", "used_by")},
                   "combined_updates_if_branching_at_branch_frame": k + r51["length_updates"]},
        "combined_travel_m": r3(total),
        "in_animation_file_map": [11850 in gt.file_map(), 11851 in gt.file_map()],
    }


def corner_extras(paths) -> dict:
    D = lambda f: gt.decode(paths[f][0])["frames"]
    return {
        "11914_vs_12056_max_joint_cm_frame0": round(gt.max_joint_cm(D(11914)[0], D(12056)[0]), 1),
        "12063_vs_12057_max_joint_cm_frame0": round(gt.max_joint_cm(D(12063)[0], D(12057)[0]), 1),
        "12052_end_vs_12056_f0_cm": round(gt.max_joint_cm(D(12052)[-1], D(12056)[0]), 1),
        "12056_end_vs_12058_f0_cm": round(gt.max_joint_cm(D(12056)[-1], D(12058)[0]), 1),
        "12057_end_vs_12059_f0_cm": round(gt.max_joint_cm(D(12057)[-1], D(12059)[0]), 1),
        "12147_end_vs_12148_f0_cm": round(gt.max_joint_cm(D(12147)[-1], D(12148)[0]), 1),
        "12148_end_vs_12149_f0_cm": round(gt.max_joint_cm(D(12148)[-1], D(12149)[0]), 1),
        "12148_end_vs_12150_f0_cm": round(gt.max_joint_cm(D(12148)[-1], D(12150)[0]), 1),
        "12150_end_vs_12148_f0_cm": round(gt.max_joint_cm(D(12150)[-1], D(12148)[0]), 1),
        "12148_loop_wrap_cm": round(gt.max_joint_cm(D(12148)[0], D(12148)[-1]), 1),
        "12056_loop_wrap_cm": round(gt.max_joint_cm(D(12056)[0], D(12056)[-1]), 1),
        "12057_loop_wrap_cm": round(gt.max_joint_cm(D(12057)[0], D(12057)[-1]), 1),
        "12092_loop_wrap_cm": round(gt.max_joint_cm(D(12092)[0], D(12092)[-1]), 1),
        "climb_end_vs_12092_f0_cm": {str(f): round(gt.max_joint_cm(gt.pelvis_relative(D(f)[-1]), gt.pelvis_relative(D(12092)[0])), 1) for f in (12084, 12085)},
        "12092_end_vs_climb_down_f0_cm": {str(f): round(gt.max_joint_cm(D(12092)[-1], D(f)[0]), 1) for f in (12089, 12090, 12097, 12098)},
    }

def start_poses(paths) -> dict:
    """Frame-0 pose of each transit candidate against 12519, the apron stance 11745 and the
    nearest frame of the run cycle 11839 (shape distance with yaw search, cm)."""
    st = gt.decode(paths[12519][0])["frames"][0]
    ap = gt.decode(paths[11745][0])["frames"][0]
    run = gt.decode(paths[11839][0])["frames"]
    out = {}
    for f in (11852, 11853, 11854, 11855, 11856, 11857, 13016, 13017, 13018, 13019, 13024, 12109, 12112,
              12115, 12119, 12122, 12124, 12127, 12128, 12129, 12132, 11850, 11851):
        F0 = gt.decode(paths[f][0])["frames"][0]
        runs = [best_yaw(F0, run[i])[1] for i in range(len(run))]
        k = int(np.argmin(runs))
        out[str(f)] = {"12519_cm": best_yaw(F0, st)[1], "11745_cm": best_yaw(F0, ap)[1],
                       "run_cycle_11839_cm": runs[k], "run_cycle_frame": k}
    return out


# ----------------------------------------------------------------------------- geometry audit

def geometry_audit() -> dict:
    with (DATA / "nm-ring-geometry.csv").open(newline="") as fh:
        rows = list(csv.DictReader(fh))
    feats = {r["feature"]: r for r in rows}
    def box(name):
        r = feats[name]
        return {k: r[k] for k in ("x_min", "x_max", "z_min", "z_max", "y_min", "y_max", "wall_type_+38", "flags_+40")}
    return {
        "csv_rows": len(rows),
        "ropes": {f"side {s}": box(n) for s, n in enumerate([n for n in feats if n.startswith("ropes, side")])},
        "corners": {n: box(n) for n in feats if n.startswith("corner c")},
        "apron_box_side0": box("apron box, side 0 (mirrored per side)"),
        "skirt_middle": box("ring skirt, middle sections"),
        "skirt_corner_pieces": box("ring skirt, corner pieces"),
        "posts": box("ring posts"),
        "steps_c0": box("steps at c0"), "steps_c2": box("steps at c2"),
        "surfaces": box("surfaces"),
        "runtime_src_data_combat_movement_ts": {
            "matHeight": 90, "corners_from_csv": "corner c0..c3 x_min/y_min/z_min",
            "walls": "ropes side 0..3 only (location 1, normals inward); no apron, skirt, post, steps, barricade or floor walls",
            "location_codes_src_game_combat_location_ts": {"1": "ring y=90", "2": "floor y=0", "3": "apron y=90", "6": "cage/ladder", "7": "area 0x20 y=90", "0": "unchanged"},
        },
        "derived": {
            "rope_to_apron_inner_gap_units": APRON_IN - ROPE,
            "apron_depth_units": APRON_OUT - APRON_IN,
            "apron_overhang_past_skirt_units": APRON_OUT - SKIRT,
            "apron_half_length_units": APRON_HALF,
            "apron_sphere_centre_if_radius_30": (APRON_IN + APRON_OUT) / 2,
            "apron_end_to_corner_gap_units": ROPE - APRON_HALF,
            "apron_end_to_post_gap_units": SKIRT - APRON_HALF,
        },
    }


# ----------------------------------------------------------------------------- corners / climbs

def climb_heights(paths, refs) -> dict:
    perch = refs[12092]
    feet = (perch[gt.J("left-foot")] + perch[gt.J("right-foot")]) / 2
    hands = (perch[gt.J("left-hand")] + perch[gt.J("right-hand")]) / 2
    return {
        "perched_12092": {"pelvis_y_m": round(float(perch[0, 1]), 3), "feet_mean_y_m": round(float(feet[1]), 3),
                          "feet_forward_of_pelvis_m": round(float(feet[2] - perch[0, 2]), 3),
                          "hands_mean_y_m": round(float(hands[1]), 3), "hands_forward_of_pelvis_m": round(float(hands[2] - perch[0, 2]), 3),
                          "pelvis_above_standing_12519_m": round(float(perch[0, 1] - refs[12519][0, 1]), 3)},
    }


def running_l_audit(paths) -> dict:
    with (DATA / "nm-player-states.csv").open(newline="") as fh:
        states = {int(r["state_id"]): r for r in csv.DictReader(fh)}
    with (DATA / "nm-slot-map.csv").open(newline="") as fh:
        slots = list(csv.DictReader(fh))
    running_slots = [r["slot"] for r in slots if r["states"].startswith("3 ")]
    l_running = [r["slot"] for r in slots if r["states"].startswith("3 ") and " L " in f" {r['input']} "]
    evasion = [r for r in slots if r["slot"] == "208"][0]
    engine = gt.engine_rows()
    kw = ("evad", "evas", "dodge", "duck", "behind", "around")
    csv_hits = sorted(int(k) for k, r in engine.items() if any(w in (r["anvil_name"] + r["used_by"]).lower() for w in kw))
    state_hits = sorted(k for k, r in states.items() if any(w in " ".join(r.values()).lower() for w in kw))
    run_clips = sorted(int(gt.header(p)["asset_animation_file"]) for p in (gt.ASSETS / "shared/running/running").glob("*.glb"))
    return {
        "state_3_accepts_input": states[3]["accepts_input"],
        "state_3_static_setter_targets": states[3]["static_setter_targets"],
        "state_6": {k: states[6][k] for k in ("label", "slots_played_const", "entered_from", "tag")},
        "slot_208": {k: evasion[k] for k in ("category", "states", "input", "conditions")},
        "slot_208_roster_masters": {"7770 Roll": {"attacker_anim": 15320, "count": 236}, "7760 Cartwheel": {"attacker_anim": 15321, "count": 20}},
        "running_slots": running_slots, "running_slots_with_L_input": l_running,
        "engine_csv_rows_matching_evade_words": csv_hits,
        "player_state_rows_matching_evade_words": state_hits,
        "shared_running_running_files": run_clips,
        "unidentified_engine_csv_rows_near_running": {"11850": "state 3 step 4", "11851": "(no used_by)"},
    }


def main() -> None:
    paths = index_glbs()
    refs = {fid: gt.decode(paths[fid][0])["frames"][0] for fid in list(REFERENCE) + [12877 + i for i in range(24)] + [12202, 12227]}
    entries = []
    for d, family in DIRS.items():
        for p in sorted((gt.ASSETS / d).glob("*.glb")):
            fid = gt.header(p)["asset_animation_file"]
            entries.append(survey_file(fid, str(p.relative_to(gt.ASSETS)), family, paths, refs))
    for fid, why in EXTRA.items():
        entries.append(survey_file(fid, paths[fid][0], why, paths, refs))
    entries.sort(key=lambda e: (list(DIRS.values()).index(e["family"]) if e["family"] in DIRS.values() else 99, e["file"]))

    in_dirs = [e for e in entries if e["family"] in DIRS.values()]
    sign = [e for e in entries if e.get("end_facing", {}).get("csv_end_turn_deg") not in (None,)
            and abs(e["end_facing"]["csv_end_turn_deg"]) >= 5 and abs(abs(e["end_facing"]["csv_end_turn_deg"]) - 180) >= 5
            and e["end_facing"]["match_cm"] < 40]
    routes = []
    for label, area, facing, chains in ROUTES:
        cands = []
        for c in chains:
            ev = chain_eval(c, area, facing, paths, refs)
            ev["visual"] = [VISUAL.get(f) for f in c]
            cands.append(ev)
        routes.append({"route": label, "candidates": cands})

    analysis = {
        "packet": "Package H (Increment 1) ring positions, apron, corner and running-L source packet",
        "date": "2026-11-27",
        "base_commit": "6761b1f5",
        "conventions": {
            "units": "metres in GLB fields (suffix _m); game units (1 unit = 1 cm) in geometry fields",
            "axes": "+Y up, wrestler faces +Z at frame 0; yaw = engine rotate(v, yaw) about +Y",
            "end_turn": "engine endTurn = -end_turn_units*360/4096 (src/data/combat/animations.ts, Package E fix cc155344)",
            "glb_end_facing_deg": "yaw t minimising max joint distance between the final pose and rotate(reference frame 0, t), pelvis horizontal removed, final pose shifted down by the inferred surface change",
            "render_cm": "max joint distance between A's last-update localJoints (rootMotion true) and B's frame 0 rotated by A's engine end turn; the last clip of a chain is compared with the next-state reference re-based by the location reset (MOVEMENT §5.4)",
            "contact_start": "pelvis radial distance at the triggering wall contact: ring sphere touches the ropes (230), apron sphere centred at 265, floor sphere touches the skirt (280); sphere = joint-bounds centre, radius max(30, half-extent) (collision.ts)",
        },
        "counts": {
            "glbs_in_package_dirs": len(in_dirs),
            "by_directory": {d: sum(1 for e in in_dirs if e["family"] == f) for d, f in DIRS.items()},
            "embedded_id_mismatches": sum(1 for e in entries if not e["embedded_id_ok"]),
            "with_engine_csv_row": sum(1 for e in in_dirs if e["engine_csv"]),
            "without_engine_csv_row": [e["file"] for e in in_dirs if not e["engine_csv"]],
            "in_animation_file_map": sum(1 for e in in_dirs if e["in_animation_file_map"]),
            "with_move_timing_row": sum(1 for e in in_dirs if e["move_timing_rows"]),
            "location_code_available": 0,
        },
        "inventory": entries,
        "duplicates": duplicates(entries),
        "end_turn_sign_check": [{
            "file": e["file"], "reference": e["end_facing"]["reference"], "csv_end_turn_deg": e["end_facing"]["csv_end_turn_deg"],
            "engine_end_turn_deg": e["end_facing"]["engine_end_turn_deg"], "glb_end_facing_deg": e["end_facing"]["glb_end_facing_deg"],
            "match_cm": e["end_facing"]["match_cm"], "error_engine_deg": e["end_facing"]["error_engine_deg"],
            "error_raw_csv_deg": e["end_facing"]["error_raw_csv_deg"],
            "engine_sign_better": e["end_facing"]["error_engine_deg"] < e["end_facing"]["error_raw_csv_deg"],
        } for e in sign],
        "geometry_audit": geometry_audit(),
        "transit_routes": routes,
        "step_families": step_families(paths),
        "stances": stance_matches(paths, refs),
        "transit_start_poses": start_poses(paths),
        "apron_grapple_pairs": apron_pairs(paths),
        "climb_heights": climb_heights(paths, refs),
        "running_l_audit": dict(running_l_audit(paths), duck_around=duck_around(paths, refs)),
        "corner_extras": corner_extras(paths),
        "blender": {
            "scene": "VPG Ring Positions Review", "collection": "VPG_RingPositionsReview", "blender": "5.0.1 (MCP addon 1.8)",
            "apron_grapple_sweep": {str(k): v for k, v in BLENDER_APRON_SWEEP.items()},
            "visual_other": {str(k): v for k, v in VISUAL_OTHER.items()},
            "sheets": ["screenshots/transit_121xx_family.jpg", "screenshots/transit_variants_rolls_130xx.jpg",
                       "screenshots/apron_stance_and_grapples.jpg", "screenshots/corner_23_24_climb_10.jpg",
                       "screenshots/running_l_candidates.jpg"],
        },
    }
    OUT.write_text(json.dumps(analysis, indent=1) + "\n")
    print(f"wrote {OUT.relative_to(gt.REPO)}: {len(entries)} files, {analysis['counts']['embedded_id_mismatches']} id mismatches")


if __name__ == "__main__":
    main()
