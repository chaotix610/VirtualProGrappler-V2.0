"""Evidence for whip-impact reactions by surface collision type.

    python3 -I docs/animations/surface-collision-packet/scripts/surface.py <out_dir>

Pure Python + numpy (joints-only decoder of the back-hold packet). For each candidate chain it reports per clip:
sample count, facing change, pelvis height and travel, and the seam between consecutive clips (pelvis-relative mean
joint distance), the end-pose fit (1-degree yaw scan) against stance 12519, lying face up 12520 and face down 12521, and how far the
chain reaches toward the wall compared with the impact clip's own reach (a follow-up that reaches past the impact's
contact would pass through the wall). Writes surface.json plus render_surface.npz/json for the rope packet's blender_tool.py: one row per chain, six
samples spread over the whole chain, each clip's own reference mesh, and a wall marker behind/in front of the body.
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
import rig_tools as rt  # noqa: E402

LH, RH, NECK = rt.J("left-upper-leg"), rt.J("right-upper-leg"), rt.J("neck")
# chain name -> (clips in order, wall side relative to the body at impact: +1 in front (face-first), -1 behind)
CHAINS = {
    "turnbuckle: 12052 -> 12056 loop -> 12058 exit (existing corner, front defender)": ([12052, 12056, 12058], -1),
    "fixture: 12147 -> 12148 loop -> 12149 exit (rope-lean set, back to a rail)": ([12147, 12148, 12149], -1),
    "brick, stays up: 12005 -> 12004 (existing state 21)": ([12005, 12004], +1),
    "brick, stumbles: 12005 -> 12003 (existing state 21, type-4 stun)": ([12005, 12003], +1),
    "brick, falls back face up: 12005 -> 12603 (knocked flat, kind 2)": ([12005, 12603], +1),
    "turnbuckle arrival: 12055 (state 25 turn) -> 12056 loop (proposed front 24)": ([12055, 12056], -1),
    "rejected: 12005 -> 12662 (backward somersault, 2.2 m)": ([12005, 12662], +1),
    "rejected: 12005 -> 12929 (falls forward, would pass through the wall)": ([12005, 12929], +1),
}


def rel(P):
    return P - P[..., :1, :]


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def facing(p):
    hips, spine = p[LH] - p[RH], p[NECK] - p[0]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], 0.0, hips[0] * spine[1] - hips[1] * spine[0]])
    return math.degrees(math.atan2(n[0], n[2]))


def fit(end, target):
    best = None
    for yaw in np.arange(-180.0, 180.0, 1.0):
        d = float(np.linalg.norm(rot_y(rel(target), yaw) - rel(end), axis=-1).mean() * 100)
        if best is None or d < best[0]:
            best = (d, float(yaw))
    return {"cm": round(best[0], 2), "yaw_deg": best[1]}


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    J = lambda f: scan.joints_only(scan.ANIM / rt.path_of(f))  # noqa: E731
    targets = {"stance_12519": J(12519)["P"][0], "lying_up_12520": J(12520)["P"][0], "lying_down_12521": J(12521)["P"][0]}
    result, arrays, tiles = {}, {}, []
    for ci, (name, (files, side)) in enumerate(CHAINS.items()):
        rows, prev = [], None
        for f in files:
            c = J(f)
            P = c["P"]
            rows.append({"file": f, "name": c["name"], "path": rt.path_of(f), "samples": int(len(P)),
                         "facing_change_deg": round(((facing(P[-1]) - facing(P[0]) + 180) % 360) - 180, 1),
                         "pelvis_y_cm": [round(float(P[0, 0, 1] * 100)), round(float(P[:, 0, 1].min() * 100)), round(float(P[-1, 0, 1] * 100))],
                         "travel_cm": [round(float((P[-1, 0, 0] - P[0, 0, 0]) * 100)), round(float((P[-1, 0, 2] - P[0, 0, 2]) * 100))],
                         "seam_from_previous_cm": None if prev is None else round(float(np.linalg.norm(rel(P[0]) - rel(prev), axis=-1).mean() * 100), 2),
                         "end_fits": {k: fit(P[-1], t) for k, t in targets.items()}})
            prev = P[-1]
        chain = [J(f)["P"] for f in files]
        reach = None
        if side > 0:
            base = chain[0][0, 0, 2]
            impact = float((chain[0][:, :, 2].max() - base) * 100)
            follow = [float(((Q + (chain[0][-1, 0] - Q[0, 0]) * np.array([1, 0, 1]))[:, :, 2].max() - base) * 100) for Q in chain[1:]]
            reach = {"impact_cm": round(impact, 1), "followups_cm": [round(x, 1) for x in follow]}
        result[name] = {"clips": rows, "wall": "in front (face-first)" if side > 0 else "behind (back-first)", "wall_reach": reach}
        # Render: concatenate decoded meshes over the chain (pelvis-continuous by re-basing each clip to the previous end).
        decoded = [rt.decode_clip(rt.path_of(f)) for f in files]
        seq = []
        offset = np.zeros(3)
        for k, dc in enumerate(decoded):
            n = dc["samples"]
            if k:
                offset = offset + (decoded[k - 1]["P"][-1, 0] - dc["P"][0, 0]) * np.array([1, 0, 1])
            for f in range(n):
                seq.append((dc, f, offset.copy(), files[k]))
        picks = sorted({int(round(x)) for x in np.linspace(0, len(seq) - 1, 6)})
        z0 = decoded[0]["P"][0, 0, 2]
        # Brick walls: Package J's 0.98 m trigger (pelvis to wall at the impact start); back-first walls touch the back.
        wall_z = z0 + (0.98 if side > 0 else -0.40)
        for t, i in enumerate(picks):
            dc, f, off, fid = seq[i]
            key = f"c{ci}_t{t}"
            arrays[key] = (rt.clip_mesh(dc, f) + off).astype(np.float32)
            arrays[f"tris{fid}"] = dc["mesh"]["tris"].astype(np.int32)
            tiles.append({"id": f"c{ci}_t{t}", "group": f"c{ci}", "view": "custom", "view_dir": [1.0, 0.3, 0.0], "floor": 0.0,
                          "title": f"{fid} f{f}", "boxes": [((-0.6, 0.0, wall_z - 0.05), (0.6, 1.0, wall_z + 0.05), (0.45, 0.47, 0.52, 1.0))],
                          "frame_boxes": [((-0.6, 0.0, z0 - 2.4), (0.6, 2.0, z0 + 1.7))],
                          "bodies": [{"key": key, "color": [1.0, 0.45, 0.3, 1.0], "tris": f"tris{fid}", "role": "actor"}]})
    arrays["tris"] = next(v for k, v in arrays.items() if k.startswith("tris"))
    (out / "surface.json").write_text(json.dumps(result, indent=1))
    np.savez_compressed(out / "render_surface.npz", **arrays)
    (out / "render_surface.json").write_text(json.dumps({"sheet": "surface", "width": 250, "height": 250, "pad": 0.1,
                                                          "mat_margin": 0.4, "tiles": tiles}, indent=1))
    for name, r in result.items():
        print(name)
        for c in r["clips"]:
            best = min(c["end_fits"].items(), key=lambda kv: kv[1]["cm"])
            print(f"   {c['file']} n{c['samples']} turn {c['facing_change_deg']:+.0f} pelvis {c['pelvis_y_cm']} travel {c['travel_cm']} "
                  f"seam {c['seam_from_previous_cm']} end best {best[0]} {best[1]['cm']} cm")


if __name__ == "__main__":
    main()
