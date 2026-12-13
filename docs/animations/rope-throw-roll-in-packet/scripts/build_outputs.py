"""Merges the rope throw / roll-in packet results into analysis.json.

    python3 -I docs/animations/rope-throw-roll-in-packet/scripts/build_outputs.py <work_dir> <analysis.json>

Inputs: rope_geometry.json (rope_geometry.py) and identity_endings.json (identity_endings.py). It also recomputes the
recommended-window checks with the refined platform model (solid below the mat inside the skirt at z 2.80, apron
ledge 2.80..2.95 at y 0.80..0.90; actor joints only count inside the platform when below the mat).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import rope_geometry as g  # noqa: E402

NAMES = g.rt.joints()


def refined(mode, s):
    a, r = g.PAIRS[mode]
    Aw, Rw = g.world_pair(a, r, mode, s)
    out = {"s_m": s}
    if mode == "throw_out":
        over = Aw[:, :, 2] - g.ROPE_Z
        k = np.unravel_index(over.argmax(), over.shape)
        out["actor_deepest_past_rope_line_cm"] = round(float(over.max() * 100), 1)
        out["actor_deepest_joint"] = [NAMES[k[1]], int(k[0])]
        z, y = Rw[:, :, 2], Rw[:, :, 1]
        body = (z > g.ROPE_Z) & (z < g.SKIRT_Z) & (y < g.MAT_Y - 0.02)
        ledge = (z >= g.SKIRT_Z) & (z < g.APRON_Z) & (y > 0.80) & (y < g.MAT_Y - 0.02)
        m = body | ledge
        depth = np.where(m, np.minimum(g.MAT_Y - y, g.SKIRT_Z - z), -1.0)
        k = np.unravel_index(depth.argmax(), depth.shape)
        out["receiver_platform_frames"] = sorted(set(np.nonzero(m)[0].tolist()))
        out["receiver_platform_worst_cm"] = round(float(max(depth.max(), 0) * 100), 1)
        out["receiver_platform_worst_joint"] = [NAMES[k[1]], int(k[0])] if depth.max() > 0 else None
        out["receiver_end_min_joint_z_m"] = round(float(Rw[-1, :, 2].min()), 3)
    else:
        inside = (Aw[:, :, 2] < g.SKIRT_Z) & (Aw[:, :, 1] < g.MAT_Y)
        out["actor_joint_samples_inside_platform"] = int(inside.sum())
        out["actor_joint_samples_over_apron"] = int(((Aw[:, :, 2] < g.SKIRT_Z) & (Aw[:, :, 1] >= g.MAT_Y)).sum())
        near = np.abs(Rw[:, :, 2] - g.ROPE_Z) < 0.10
        out["receiver_max_height_near_rope_line_cm"] = round(float(np.where(near, Rw[:, :, 1] - g.MAT_Y, -9).max() * 100), 1)
        out["receiver_platform_intrusion_frames"] = g.apron_intrusion(Rw, mode)
        out["receiver_end_max_joint_z_m"] = round(float(Rw[-1, :, 2].max()), 3)
    return out


def main():
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    geo = json.loads((work / "rope_geometry.json").read_text())
    ident = json.loads((work / "identity_endings.json").read_text())
    result = {
        "packet": "Front C-Up throw out of the ring / roll into the ring (11995/11996, 11997/11998)",
        "identity_and_endings": ident,
        "geometry_sweep": geo,
        "refined_window": {
            "throw_out": [refined("throw_out", s) for s in (0.30, 0.40, 0.45, 0.50, 0.55, 0.60, 0.70)],
            "roll_in": [refined("roll_in", s) for s in (0.40, 0.50, 0.60, 0.65, 0.70, 0.80, 0.90)],
        },
    }
    dest.write_text(json.dumps(result, indent=1) + "\n")
    for mode, rows in result["refined_window"].items():
        for r in rows:
            print(mode, json.dumps(r))


if __name__ == "__main__":
    main()
