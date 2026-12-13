"""Render spec (npz vertices + json tiles) for `blender_tool.py render`: the throw-out and roll-in in ring context.

    python3 -I docs/animations/rope-throw-roll-in-packet/scripts/tiles.py <out_dir> [throw_s] [roll_s]

Bodies are each animation GLB's own reference skinned mesh (rig_tools.clip_mesh), placed in world ring coordinates
exactly as rope_geometry.world_pair places the joints (actor's back to the boundary, receiver at the approved front
lock-up placement). Scenery boxes: ring platform (solid to the skirt at z 2.80, mat y 0.90), apron ledge to z 2.95,
three rope strands at z 2.30 and 0.40 / 0.76 / 1.19 m above the mat, floor y 0. Side view from +X.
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
import rig_tools as rt  # noqa: E402

BLUE, RED = (0.25, 0.45, 1.0, 1.0), (1.0, 0.45, 0.3, 1.0)
PLATFORM, APRON, ROPE = (0.78, 0.79, 0.83, 1.0), (0.62, 0.63, 0.70, 1.0), (0.85, 0.15, 0.15, 1.0)
FRAMES = {"throw_out": [0, 20, 29, 36, 45, 60], "roll_in": [0, 18, 30, 38, 46, 54]}


def scenery():
    boxes = [((-1.3, 0.0, 0.6), (1.3, g.MAT_Y, g.SKIRT_Z), PLATFORM),
             ((-1.3, g.MAT_Y - 0.05, g.SKIRT_Z), (1.3, g.MAT_Y, g.APRON_Z), APRON)]
    for h in g.STRANDS:
        y = g.MAT_Y + h
        boxes.append(((-1.3, y - 0.015, g.ROPE_Z - 0.015), (1.3, y + 0.015, g.ROPE_Z + 0.015), ROPE))
    return boxes


def meshes(fid, f, mode, s, receiver):
    c = rt.decode_clip(rt.path_of(fid))
    v = rt.clip_mesh(c, min(f, c["samples"] - 1))
    if receiver:
        v = g.rot_y(v, g.PLACEMENT_YAW) + g.PLACEMENT_T
    if mode == "throw_out":
        yaw, origin, lift = 180.0, np.array([0.0, 0.0, g.ROPE_Z - s]), g.MAT_Y
    else:
        yaw, origin, lift = 0.0, np.array([0.0, 0.0, g.SKIRT_Z + s]), 0.0
    return g.rot_y(v, yaw) + origin + np.array([0.0, lift, 0.0]), c["mesh"]["tris"].astype(np.int32)


def main():
    out = Path(sys.argv[1])
    throw_s = float(sys.argv[2]) if len(sys.argv) > 2 else 0.50
    roll_s = float(sys.argv[3]) if len(sys.argv) > 3 else 0.65
    arrays, tiles = {}, []
    for mode, s in (("throw_out", throw_s), ("roll_in", roll_s)):
        a, r = g.PAIRS[mode]
        for f in FRAMES[mode]:
            va, ta = meshes(a, f, mode, s, False)
            vr, tr = meshes(r, f, mode, s, True)
            ka, kr = f"{mode}_f{f}_a", f"{mode}_f{f}_r"
            arrays[ka], arrays[kr] = va.astype(np.float32), vr.astype(np.float32)
            arrays[f"tris{a}"], arrays[f"tris{r}"] = ta, tr
            label = f"{a}/{r} f{f}"
            tiles.append({"id": f"{mode}_f{f}", "group": mode, "view": "custom", "view_dir": [1.0, 0.28, 0.0],
                          "floor": 0.0, "title": label, "boxes": scenery(),
                          "frame_boxes": [((-0.5, 0.0, 0.8), (0.5, 2.2, 4.4))],
                          "bodies": [{"key": ka, "color": list(BLUE), "tris": f"tris{a}", "role": "actor"},
                                     {"key": kr, "color": list(RED), "tris": f"tris{r}", "role": "receiver"}]})
    arrays["tris"] = arrays[f"tris{g.PAIRS['throw_out'][0]}"]
    np.savez_compressed(out / "render_rope.npz", **arrays)
    (out / "render_rope.json").write_text(json.dumps(
        {"sheet": "rope", "width": 300, "height": 230, "pad": 0.1, "mat_margin": 0.4, "tiles": tiles}, indent=1))
    print(f"rope: {len(tiles)} tiles")


if __name__ == "__main__":
    main()
