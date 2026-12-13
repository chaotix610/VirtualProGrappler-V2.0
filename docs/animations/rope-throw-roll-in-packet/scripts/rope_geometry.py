"""Ring-geometry study for the front C-Up throw out of the ring (11995/11996) and roll back in (11997/11998).

    python3 -I docs/animations/rope-throw-roll-in-packet/scripts/rope_geometry.py <out_dir>

Pure Python + numpy (joints-only decoder from the back-hold packet's scan.py). World frame: game metres, +Y up,
ring centre at the origin, rope side 0 on +Z (rope line z = 2.30), skirt z = 2.80, apron outer edge z = 2.95,
mat y = 0.90, floor y = 0 (nm-ring-geometry.csv). Rope strand centres above the mat 0.40 / 0.76 / 1.19 m (RAW B2:
raw 0.479 / 0.918 / 1.440 x 0.828694, raw-arena-alignment-packet section 2).

Both pairs start at the approved front lock-up placement (receiver [0, 0, 0.74] m / 180 deg in the actor frame) and
throw the receiver behind the actor. The study therefore puts the actor's back to the boundary it throws across:
* throw-out: actor in the ring at z = 2.30 - s facing the centre (engine yaw 180), clip y + 0.90;
* roll-in: actor on the floor at z = 2.80 + s facing away from the ring (engine yaw 0), clip y + 0.
For s in a sweep it reports, per sample, where every joint of each body is relative to the ropes, apron, skirt and
surfaces, and summarizes: receiver landing (all joints past the apron edge / inside the rope line, height), the
receiver's joint heights while its pelvis crosses the rope line, the actor's clearance from the boundary, and any
sample where a joint is inside the apron/skirt volume (z 2.30..2.95 below the mat, or z < 2.80 below the mat from the
floor side). Writes rope_geometry.json.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "animations" / "back-hold-run-option-packet" / "scripts"))
import scan  # noqa: E402
import rig_tools as rt  # noqa: E402  (path set up by scan)

ROPE_Z, SKIRT_Z, APRON_Z, MAT_Y = 2.30, 2.80, 2.95, 0.90
STRANDS = (0.40, 0.76, 1.19)
PLACEMENT_T, PLACEMENT_YAW = np.array([0.0, 0.0, 0.74]), 180.0
PAIRS = {"throw_out": (11995, 11996), "roll_in": (11997, 11998), "doubled_over": (11999, 12000),
         "all_fours": (12823, 12824)}


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def joints(fid):
    return scan.joints_only(scan.ANIM / rt.path_of(fid))["P"]


def world_pair(a, r, mode, s):
    """Actor and receiver world joints [f, 19, 3] for a pair placed against the boundary."""
    A, R = joints(a), joints(r)
    # The runtime holds a finished clip on its final sample while the longer half plays on.
    n = max(len(A), len(R))
    A = np.concatenate([A, np.repeat(A[-1:], n - len(A), 0)])
    R = np.concatenate([R, np.repeat(R[-1:], n - len(R), 0)])
    R = rot_y(R, PLACEMENT_YAW) + PLACEMENT_T            # receiver in the actor frame
    if mode == "throw_out":
        yaw, origin, lift = 180.0, np.array([0.0, 0.0, ROPE_Z - s]), MAT_Y
    else:
        yaw, origin, lift = 0.0, np.array([0.0, 0.0, SKIRT_Z + s]), 0.0
    Aw = rot_y(A, yaw) + origin + np.array([0.0, lift, 0.0])
    Rw = rot_y(R, yaw) + origin + np.array([0.0, lift, 0.0])
    return Aw, Rw


def crossing(Rw):
    """Sample where the receiver pelvis crosses the rope line, and its joint heights above the mat there."""
    z = Rw[:, 0, 2]
    for f in range(1, len(z)):
        if (z[f - 1] - ROPE_Z) * (z[f] - ROPE_Z) <= 0 and z[f - 1] != z[f]:
            ys = Rw[f, :, 1] - MAT_Y
            return {"frame": f, "joint_height_above_mat_m": [round(float(ys.min()), 3), round(float(ys.max()), 3)],
                    "pelvis_height_above_mat_m": round(float(Rw[f, 0, 1] - MAT_Y), 3)}
    return None


def apron_intrusion(W, mode):
    """Samples where any joint is inside the ring platform volume from outside (below the mat, inside the skirt)."""
    bad = []
    for f in range(len(W)):
        for j in range(19):
            x, y, z = W[f, j]
            if mode == "throw_out":
                # Outside the rope line but not yet past the apron edge: must stay above the apron (y >= 0.90).
                if ROPE_Z < z < APRON_Z and y < MAT_Y - 0.03:
                    bad.append(f)
                    break
            else:
                # From the floor: below the mat any joint inside the skirt line is inside the platform.
                if z < SKIRT_Z and y < MAT_Y - 0.03:
                    bad.append(f)
                    break
    return sorted(set(bad))


def study(mode, s):
    a, r = PAIRS[mode]
    Aw, Rw = world_pair(a, r, mode, s)
    end = Rw[-1]
    out = {"s_m": s, "samples": len(Aw)}
    if mode == "throw_out":
        out["receiver_end"] = {"pelvis_z_m": round(float(end[0, 2]), 3), "min_joint_z_m": round(float(end[:, 2].min()), 3),
                               "pelvis_y_m": round(float(end[0, 1]), 3),
                               "all_joints_past_apron_edge": bool(end[:, 2].min() > APRON_Z)}
        out["actor_max_joint_z_m"] = round(float(Aw[:, :, 2].max()), 3)
        out["actor_clear_of_ropes"] = bool(Aw[:, :, 2].max() < ROPE_Z + 0.05)
    else:
        out["receiver_end"] = {"pelvis_z_m": round(float(end[0, 2]), 3), "max_joint_z_m": round(float(end[:, 2].max()), 3),
                               "pelvis_y_m": round(float(end[0, 1]), 3),
                               "all_joints_inside_ropes": bool(end[:, 2].max() < ROPE_Z),
                               "on_mat": bool(abs(end[:, 1].min() - MAT_Y) < 0.25)}
        out["actor_min_joint_z_m"] = round(float(Aw[:, :, 2].min()), 3)
        out["actor_clear_of_skirt"] = bool(Aw[:, :, 2].min() > SKIRT_Z - 0.05)
    out["rope_crossing"] = crossing(Rw)
    out["receiver_platform_intrusion_frames"] = apron_intrusion(Rw, mode)
    return out


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    sweep = [round(x, 2) for x in np.arange(0.10, 1.31, 0.10)]
    result = {"conventions": __doc__.split("\n\n")[1].strip(), "strand_heights_above_mat_m": STRANDS, "modes": {}}
    for mode in ("throw_out", "roll_in"):
        rows = [study(mode, s) for s in sweep]
        result["modes"][mode] = {"files": PAIRS[mode], "sweep": rows}
        for r in rows:
            print(mode, json.dumps(r))
    (out_dir / "rope_geometry.json").write_text(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
