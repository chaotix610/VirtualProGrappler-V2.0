"""Builds the three render specs (npz vertices + json tiles) consumed by `blender_tool.py render`.

    python3 -I docs/animations/continuity-and-mat-gaps-packet/scripts/tiles.py <out_dir>

Inputs from <out_dir>: blend_tiles.npz/json (continuity.py), mat_meshes.npz/json, mat_gaps.json, mat_final.json.
Outputs: render_blending_comparison.*, render_ground_drag_approaches.*, render_roll_153_variants.*.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

BLUE, RED, GREEN = (0.25, 0.45, 1.0, 1.0), (1.0, 0.35, 0.25, 1.0), (0.2, 0.72, 0.45, 1.0)
TODAY, BLEND, GHOST = (0.55, 0.62, 0.78, 1.0), (1.0, 0.62, 0.2, 1.0), (0.35, 0.36, 0.4, 1.0)
RULER = (0.2, 0.2, 0.22, 1.0)


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def blending(out):
    src = np.load(out / "blend_tiles.npz")
    meta = json.loads((out / "blend_tiles.json").read_text())
    arrays = {"tris": src["tris"]}
    tiles = []
    for t in meta["tiles"]:
        key = f"s{t['sheet']}_t{t['tile']}_{t['row']}"
        arrays[key] = src[key]
        bodies = [{"key": key, "color": TODAY if t["row"] == "today" else BLEND}]
        if t["row"] == "recommended" and t["dev_cm"] > 0.05:
            arrays[key + "_ref"] = src[key + "_ref"]
            bodies.append({"key": key + "_ref", "color": GHOST, "wire": True})
        d = rot_y([0.65, 0.42, 1.0], t["yaw"])
        tiles.append({"id": f"s{t['sheet']}_t{t['tile']}_{t['row']}", "group": f"s{t['sheet']}", "view": "custom",
                      "view_dir": d.tolist(), "bodies": bodies, "floor": 0.90})   # ring mat surface (MAT_HEIGHT 90)
    spec = {"sheet": "blending_comparison", "width": 300, "height": 300, "tiles": tiles, "meta": meta}
    return spec, arrays


def drag(out):
    m = np.load(out / "mat_meshes.npz")
    gaps = json.loads((out / "mat_gaps.json").read_text())
    final = json.loads((out / "mat_final.json").read_text())
    arrays = {"tris": m["tris"]}
    tiles, rows = [], []
    for gi, (g, f) in enumerate(zip(gaps["drag"]["groups"], final["drag"])):
        base = f["files"]["entry"][0]
        t = np.array(f["placement"]["translation_m"])
        yaw = f["placement"]["yaw_degrees"]
        travel = m[f"j{base + 2}"][-1, 0] - m[f"j{base + 2}"][0, 0]
        T = np.array([travel[0], 0, travel[2]])
        let_off = T if f["letgo_authored_at"] == "loop start" else 0 * T
        shots = [("entry", 0, 0, 0 * T), ("entry", 0, 22, 0 * T), ("loop", 2, 13, 0 * T), ("loop", 2, 26, 0 * T),
                 ("let-go", 4, 10, let_off)]
        for ti, (step, off, frame, offset) in enumerate(shots):
            a = m[f"v{base + off}"][frame] + offset
            r = rot_y(m[f"v{base + off + 1}"][frame], yaw) + t + offset
            ka, kr = f"g{gi}_t{ti}_a", f"g{gi}_t{ti}_r"
            arrays[ka], arrays[kr] = a.astype(np.float32), r.astype(np.float32)
            tiles.append({"id": f"g{gi}_t{ti}", "group": f"g{gi}", "view": "custom", "view_dir": [1.0, 0.55, 0.12],
                          "bodies": [{"key": ka, "color": BLUE}, {"key": kr, "color": RED}],
                          "title": f"{step} {base + off}/{base + off + 1} f{frame}"})
        rows.append({"group": g["group"], "placement": f["placement"], "grip": g["grip_single_hand"],
                     "bvh": f["bvh_at_placement"], "speed": f["speed_cm_per_update"]})
    return {"sheet": "ground_drag_approaches", "width": 300, "height": 260, "tiles": tiles, "rows": rows}, arrays


def roll(out):
    m = np.load(out / "mat_meshes.npz")
    gaps = json.loads((out / "mat_gaps.json").read_text())
    arrays = {"tris": m["tris"]}
    tiles = []
    clips = {c["file"]: c for c in gaps["roll_153"]["clips"]}
    for ri, fid in enumerate((12135, 12137, 12136, 12139, 12140)):
        V = m[f"v{fid}"]
        n = len(V)
        frames = [0, n // 3, (2 * n) // 3, n - 1]
        x0 = float(m[f"j{fid}"][0, 0, 0])
        boxes = [[[x0 - 0.01, 0.0, 1.05], [x0 + 0.01, 0.012, 1.35], RULER],          # start pelvis marker
                 [[x0, 0.0, 1.30], [x0 + 0.5, 0.012, 1.33], RULER],                   # 0.5 m ruler along +X
                 [[x0 - 0.5, 0.0, 1.30], [x0, 0.006, 1.33], (0.6, 0.6, 0.64, 1.0)]]   # -0.5 m
        for ti, f in enumerate(frames):
            k = f"r{ri}_t{ti}"
            arrays[k] = V[f].astype(np.float32)
            bodies = [{"key": k, "color": GREEN}]
            if ti:
                arrays[k + "_g"] = V[0].astype(np.float32)
                bodies.append({"key": k + "_g", "color": GHOST, "wire": True})
            tiles.append({"id": k, "group": f"r{ri}", "view": "custom", "view_dir": [0.35, 0.6, 1.0], "bodies": bodies,
                          "boxes": boxes, "title": f"{fid} f{f}"})
        # top view: start (wire), middle and end
        k = f"r{ri}_top"
        arrays[k + "_0"], arrays[k + "_1"] = V[0].astype(np.float32), V[n - 1].astype(np.float32)
        tiles.append({"id": k, "group": f"r{ri}top", "view": "top", "top_up": [0.0, 0.0, -1.0],
                      "bodies": [{"key": k + "_0", "color": GHOST, "wire": True}, {"key": k + "_1", "color": GREEN}],
                      "boxes": boxes, "title": f"{fid} top: f0 wire, f{n - 1} solid"})
    rows = [{"file": fid, **{k: clips[fid][k] for k in ("posture_first_last", "pelvis_travel_m", "samples", "csv")}}
            for fid in (12135, 12137, 12136, 12139, 12140)]
    return {"sheet": "roll_153_variants", "width": 300, "height": 260, "tiles": tiles, "rows": rows}, arrays


def main():
    out = Path(sys.argv[1])
    for fn in (blending, drag, roll):
        spec, arrays = fn(out)
        np.savez_compressed(out / f"render_{spec['sheet']}.npz", **arrays)
        (out / f"render_{spec['sheet']}.json").write_text(json.dumps(spec, indent=1))
        print(spec["sheet"], len(spec["tiles"]))


if __name__ == "__main__":
    main()
