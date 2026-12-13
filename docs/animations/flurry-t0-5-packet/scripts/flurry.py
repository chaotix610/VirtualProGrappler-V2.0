"""Evidence for the style-4 flurry reversal "rev 2/4" (record 639, 15460/15461) and its location code 5.

    python3 -I docs/animations/flurry-t0-5-packet/scripts/flurry.py <out_dir>

Pure Python + numpy (joints-only decoder from the back-hold packet's scan.py). Writes flurry.json with: every
move-timing row whose location code is 5; the record's timing; both end poses fitted (pelvis-relative mean joint
distance, 1-degree yaw scan, engine rotate() sign) against stance 12519, stuck-in-the-corner 11914, the four
corner-lean clips 12147-12150 and the perch 12092; pelvis heights; and both pelvis paths at the catalog placement of
15461, compared with the partner's start (the authored swap). Also writes render_flurry.npz/json for the rope packet's
blender_tool.py (side view, a corner post marker behind the reversing actor's start).
"""
from __future__ import annotations

import csv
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
import rig_tools as rt  # noqa: E402

ACTOR, RECEIVER = 15460, 15461
TARGETS = {"stance_12519": 12519, "stuck_in_corner_11914": 11914, "corner_lean_12147": 12147,
           "corner_lean_12148": 12148, "corner_lean_12149": 12149, "corner_lean_12150": 12150, "perch_12092": 12092}


def rel(P):
    return P - P[..., :1, :]


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def fit(end, target):
    best = None
    for yaw in np.arange(-180.0, 180.0, 1.0):
        d = float(np.linalg.norm(rot_y(rel(target), yaw) - rel(end), axis=-1).mean() * 100)
        if best is None or d < best[0]:
            best = (d, float(yaw))
    return {"cm": round(best[0], 2), "yaw_deg": best[1]}


def joints(fid):
    return scan.joints_only(scan.ANIM / rt.path_of(fid))["P"]


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    rows = [r for r in csv.DictReader(open(REPO / "data/reference/no-mercy/nm-move-timing.csv"))]
    code5 = [{k: r[k] for k in ("record_index", "name", "role", "anim_file", "length_half_frames", "end_code",
                                "end_angle_deg", "location_after_t0_low", "t0_high")}
             for r in rows if r["location_after_t0_low"] == "5"]
    catalog = {x["path"]: x for x in json.loads((REPO / "data/animations/animations.json").read_text())["animations"]}
    placement = catalog[rt.path_of(RECEIVER)]["placement"]
    A, R = joints(ACTOR), joints(RECEIVER)
    Rw = rot_y(R, placement["yaw_degrees"]) + np.asarray(placement["translation_m"])
    result = {
        "location_code_5_rows": code5,
        "placement_15461": placement,
        "end_fits": {name: {k: fit(X[-1], joints(t)[0]) for k, t in TARGETS.items()}
                     for name, X in (("actor_15460", A), ("receiver_15461", R))},
        "pelvis_y_cm": {name: [round(float(v * 100)) for v in (X[0, 0, 1], X[:, 0, 1].min(), X[:, 0, 1].max(), X[-1, 0, 1])]
                        for name, X in (("actor_15460", A), ("receiver_15461", R))},
        "pelvis_xz_cm": {"actor_start": np.round(A[0, 0, [0, 2]] * 100, 1).tolist(),
                         "actor_end": np.round(A[-1, 0, [0, 2]] * 100, 1).tolist(),
                         "receiver_start": np.round(Rw[0, 0, [0, 2]] * 100, 1).tolist(),
                         "receiver_end": np.round(Rw[-1, 0, [0, 2]] * 100, 1).tolist(),
                         "receiver_end_to_actor_start": round(float(np.linalg.norm((Rw[-1, 0] - A[0, 0])[[0, 2]]) * 100), 1),
                         "actor_end_to_receiver_start": round(float(np.linalg.norm((A[-1, 0] - Rw[0, 0])[[0, 2]]) * 100), 1)},
    }
    (out / "flurry.json").write_text(json.dumps(result, indent=1))
    print(json.dumps({k: result[k] for k in ("location_code_5_rows", "pelvis_y_cm", "pelvis_xz_cm")}, indent=1))
    for name, fits in result["end_fits"].items():
        best = min(fits.items(), key=lambda kv: kv[1]["cm"])
        print(name, "best", best)

    # Render spec: side view (from +X), mat at y 0 in the clip frame, a corner-post marker behind the actor's start.
    ca, cr = rt.decode_clip(rt.path_of(ACTOR)), rt.decode_clip(rt.path_of(RECEIVER))
    n = max(ca["samples"], cr["samples"])
    frames = sorted({int(round(x)) for x in np.linspace(0, n - 1, 6)})
    arrays, tiles = {"tris": ca["mesh"]["tris"].astype(np.int32), "trisR": cr["mesh"]["tris"].astype(np.int32)}, []
    post = ((-0.06, 0.0, -0.62), (0.06, 1.45, -0.50), (0.25, 0.25, 0.28, 1.0))
    for f in frames:
        va = rt.clip_mesh(ca, min(f, ca["samples"] - 1))
        vr = rot_y(rt.clip_mesh(cr, min(f, cr["samples"] - 1)), placement["yaw_degrees"]) + np.asarray(placement["translation_m"])
        arrays[f"a{f}"], arrays[f"r{f}"] = va.astype(np.float32), vr.astype(np.float32)
        tiles.append({"id": f"flurry_f{f}", "group": "flurry", "view": "custom", "view_dir": [1.0, 0.3, 0.0], "floor": 0.0,
                      "title": f"15460/15461 f{f}", "boxes": [post], "frame_boxes": [((-0.4, 0.0, -0.8), (0.4, 1.9, 1.6))],
                      "bodies": [{"key": f"a{f}", "color": [0.25, 0.45, 1.0, 1.0], "tris": "tris", "role": "actor"},
                                 {"key": f"r{f}", "color": [1.0, 0.45, 0.3, 1.0], "tris": "trisR", "role": "receiver"}]})
    np.savez_compressed(out / "render_flurry.npz", **arrays)
    (out / "render_flurry.json").write_text(json.dumps({"sheet": "flurry", "width": 260, "height": 260, "pad": 0.1,
                                                         "mat_margin": 0.4, "tiles": tiles}, indent=1))


if __name__ == "__main__":
    main()
