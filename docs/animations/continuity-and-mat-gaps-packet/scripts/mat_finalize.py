"""Part B finalization: drag wall look-ahead clearance, 153 wall clearance, proposed catalog/manifest entries.

    python3 -I docs/animations/continuity-and-mat-gaps-packet/scripts/mat_finalize.py <out_dir> <sim_recordings.json>

Reads `<out_dir>/mat_gaps.json`, `<out_dir>/drag_bvh.json` (blender_tool.py study) and the ring geometry the recorder
dumped from `ringGeometry`; writes `<out_dir>/mat_final.json`. Pure numpy; never writes a repository file.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True   # keep __pycache__ out of the repository (also for rig_tools.py)
import numpy as np  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mat_gaps as mg  # noqa: E402
import packet_tools as pt  # noqa: E402

rt = pt.rt
STEP_NAMES = {0: "entry", 2: "loop", 4: "letgo"}
APPROACH = {"face up, head": (False, True), "face up, feet": (False, False), "face down, head": (True, True),
            "face down, feet": (True, False)}


def spheres(P):
    """wallSphere (src/game/combat/collision.ts) per sample, minimum radius 0 (states 70/71 and 49/153): centre x/z and
    radius in metres from the joint x/z extents."""
    xs, zs = P[:, :, 0], P[:, :, 2]
    cx, cz = (xs.max(1) + xs.min(1)) / 2, (zs.max(1) + zs.min(1)) / 2
    r = np.maximum((xs.max(1) - xs.min(1)) / 2, (zs.max(1) - zs.min(1)) / 2)
    return np.stack([cx, cz], 1), r


def placed(P, yaw_deg, t):
    return rt.qrot(rt.qyaw(yaw_deg), P) + np.array([t[0], 0.0, t[1]])


def drag_clearance(index, group, placement, letgo_at_end):
    """Look-ahead geometry for one drag group with the actor root at the origin facing +Z (travel is along -Z).
    Returns the clearance (metres, from the actor root at the start of a cycle to a rope plane behind him) that one
    more loop cycle plus the let-go needs without any wall push-out of either member, and the lateral half-width."""
    base = group
    yaw, (tx, tz) = placement["yaw"], placement["xz"]
    A = {s: mg.decode(mg.rel_of(index, base + off))["P"] for off, s in STEP_NAMES.items()}
    R = {s: placed(mg.decode(mg.rel_of(index, base + off + 1))["P"], yaw, (tx, tz)) for off, s in STEP_NAMES.items()}
    travel = A["loop"][-1, 0] - A["loop"][0, 0]
    T = np.array([travel[0], 0, travel[2]])

    def need(frames_a, frames_r, offset):
        ca, ra = spheres(frames_a + offset)
        cr, rr = spheres(frames_r + offset)
        behind = max(float((ra - ca[:, 1]).max()), float((rr - cr[:, 1]).max()))   # sphere back edge along -Z
        lateral = max(float((ra + np.abs(ca[:, 0])).max()), float((rr + np.abs(cr[:, 0])).max()))
        return behind, lateral

    letgo_off = 0 * T if letgo_at_end else T
    cyc_b, cyc_l = need(A["loop"], R["loop"], 0 * T)
    let_b, let_l = need(A["letgo"], R["letgo"], letgo_off)
    ent_b, ent_l = need(A["entry"], R["entry"], 0 * T)
    ent_let_b, _ = need(A["letgo"], R["letgo"], 0 * T if not letgo_at_end else -T)  # let-go right after the entry
    ahead = max(float((spheres(R["loop"])[1] + spheres(R["loop"])[0][:, 1]).max()),
                float((spheres(A["loop"])[1] + spheres(A["loop"])[0][:, 1]).max()))
    r_a = spheres(np.concatenate([A["entry"], A["loop"], A["letgo"]]))[1]
    r_r = spheres(np.concatenate([R["entry"], R["loop"], R["letgo"]]))[1]
    return {
        "cycle_travel_m": round(float(np.linalg.norm(T)), 3),
        "clearance_behind_actor_for_next_cycle_and_letgo_m": round(max(cyc_b, let_b), 3),
        "clearance_behind_actor_entry_then_letgo_m": round(max(ent_b, ent_let_b), 3),
        "lateral_half_width_m": round(max(cyc_l, let_l, ent_l), 3),
        "front_extent_m (receiver side, along +Z)": round(ahead, 3),
        "wall_sphere_radius_m": {"actor": [round(float(r_a.min()), 3), round(float(r_a.max()), 3)],
                                 "receiver": [round(float(r_r.min()), 3), round(float(r_r.max()), 3)]},
    }


def cycles_from_centre(clear, tz, ring_half):
    """Receiver lying at the ring centre, actor root tz behind it, travel perpendicular to a rope (the actor walks
    backward toward it). Whole cycles the look-ahead rule allows, and the actor root's distance to the rope at the
    let-go."""
    d = ring_half - tz
    if d < clear["clearance_behind_actor_entry_then_letgo_m"]:
        return {"cycles": 0, "entry_allowed": False, "actor_root_to_rope_at_letgo_m": round(d, 3)}
    n = 0
    while d >= clear["clearance_behind_actor_for_next_cycle_and_letgo_m"] and n < 50:
        n += 1
        d -= clear["cycle_travel_m"]
    return {"cycles": n, "entry_allowed": True, "actor_root_to_rope_at_letgo_m": round(d, 3),
            "distance_dragged_m": round(n * clear["cycle_travel_m"], 3)}


def roll_clearance(index):
    """Minimum distance (body pelvis to the rope plane on the rolling side, metres) for a complete 12135 / 12137
    entry without wall push-out, and the radius of the lying/rolling wall sphere."""
    rows = {}
    for fid, side in ((12135, -1.0), (12137, 1.0), (12136, 0.0), (12139, 0.0), (12140, 0.0)):
        P = mg.decode(mg.rel_of(index, fid))["P"]
        c, r = spheres(P)
        x0 = P[0, 0, 0]
        if side:
            need = float((r + side * (c[:, 0] - x0)).max())
        else:
            need = float((r + np.abs(c[:, 0] - x0)).max())
        rows[str(fid)] = {"roll_direction_clip_x": side, "pelvis_to_rope_needed_m": round(need, 3),
                          "wall_sphere_radius_m": [round(float(r.min()), 3), round(float(r.max()), 3)],
                          "pelvis_travel_x_m": round(float(P[-1, 0, 0] - x0), 3)}
    return rows


def main():
    out_dir, sim = Path(sys.argv[1]), Path(sys.argv[2])
    gaps = json.loads((out_dir / "mat_gaps.json").read_text())
    bvh = json.loads((out_dir / "drag_bvh.json").read_text())
    geometry = json.loads(sim.read_text())["geometry"]
    index = mg.index_files()
    ring_half = abs(geometry["ropeWalls"][0]["a"]["z"]) / 100.0
    groups = []
    for g, b in zip(gaps["drag"]["groups"], bvh["groups"]):
        base = int(g["identity"][0]["file"])
        placement = {"yaw": b["aligned_yaw_deg"], "xz": (b["chosen"]["x"], b["chosen"]["z"])}
        at_end = g["chain"]["letgo_authored_at"] != "loop start"
        clear = drag_clearance(index, base, placement, at_end)
        from_centre = cycles_from_centre(clear, placement["xz"][1], ring_half)
        faced, head = APPROACH[g["group"]]
        groups.append({
            "group": g["group"], "faceDown": faced, "atHead": head,
            "files": {"entry": [base, base + 1], "loop": [base + 2, base + 3], "letgo": [base + 4, base + 5],
                      "short_variant_unused": [base + 6, base + 7]},
            "placement": {"translation_m": [b["chosen"]["x"], 0.0, b["chosen"]["z"]], "yaw_degrees": b["aligned_yaw_deg"],
                          "rotation_xyzw": [round(float(v), 6) for v in rt.qyaw(b["aligned_yaw_deg"])],
                          "status": "hypothesis",
                          "evidence": f"rigid grip {b['grip_hand']} -> receiver {b['gripped_limb']} (residual {g['grip_single_hand']['residual_cm']} cm) "
                                      f"+ Blender 5.0.1 BVH: grip on every loop sample, zero core overlap; valid region x "
                                      f"{b['valid_x_range']}, z {b['valid_z_range']} ({b['valid_count']}/{b['grid_count']} grid points)"},
            "bvh_at_placement": {s: {k: v[k] for k in ("frames", "grip_frames", "core_overlap_frames", "max_core_pairs")}
                                 for s, v in b["steps_at_chosen"].items()},
            "grip_frames_entry": [r["frame"] for r in b["steps_at_chosen"]["entry"]["per_frame"] if r["grip"]],
            "grip_frames_letgo": [r["frame"] for r in b["steps_at_chosen"]["letgo"]["per_frame"] if r["grip"]],
            "clearance": clear,
            "from_ring_centre_toward_a_rope": from_centre,
            "speed_cm_per_update": g["speed_cm_per_update"], "cycle_updates": g["cycle_updates"],
            "letgo_authored_at": g["chain"]["letgo_authored_at"],
        })
    result = {"ring_half_width_m": ring_half, "drag": groups, "roll_clearance": roll_clearance(index)}
    (out_dir / "mat_final.json").write_text(json.dumps(result, indent=1))
    print(json.dumps(result, indent=1)[:4000])


if __name__ == "__main__":
    main()
