"""Builds Workbench render specs (npz vertices + json tiles) for `blender_tool.py render`.

    python3 -I docs/animations/back-hold-run-option-packet/scripts/tiles.py <out_dir> <sheet> [pairs...]

Bodies are each animation GLB's own reference skinned mesh (rig_tools.clip_mesh) in the clip frame, metres, +Y up.
The actor stays at the clip origin. The receiver is placed against the hold its actor actually starts from
(`ANCHOR`): the approved placement for the hold rows, the receiver fit against that hold from survey.json for the
candidates, the fit of the pair it continues from for a chained pair, or the raw clip frame when no hold matches.
Five evenly spaced samples per pair, one camera per row.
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
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

BLUE, RED = (0.25, 0.45, 1.0, 1.0), (1.0, 0.45, 0.3, 1.0)
HOLD_PLACEMENT = {11909: ([0.0, 0.0, 0.47], 0.0), 11917: ([0.0, 0.0, 0.38], 0.0), 11905: ([0.0, 0.0, 0.74], 180.0)}
# Pair -> (hold whose start the actor matches in survey.json, or ("chain", pair) / ("raw", None)).
ANCHOR = {11933: ("back", None), 11935: ("back", None), 11929: ("front", None), 11937: ("front", None),
          11945: ("front", None), 11947: ("chain", 11945), 11949: ("chain", 11945), 11941: ("raw", None),
          15456: ("chain", 11945), 15458: ("chain", 11945)}


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def main():
    out = Path(sys.argv[1])
    sheet = sys.argv[2]
    pairs = [int(x) for x in sys.argv[3:]]
    survey = json.loads((out / "survey.json").read_text())
    fits = {c["actor"]: c["start_fit"] for c in survey["candidates"]}
    arrays, tiles = {}, []
    for a in pairs:
        if a in HOLD_PLACEMENT:
            t, yaw = HOLD_PLACEMENT[a]
            label = "approved hold"
        else:
            hold, src = ANCHOR[a]
            if hold == "raw":
                t, yaw, label = [0.0, 0.0, 0.0], 0.0, "raw clip frame"
            else:
                fit = fits[src]["front"]["receiver_fit"] if hold == "chain" else fits[a][hold]["receiver_fit"]
                t, yaw = fit["t_m"], fit["yaw_deg"]
                label = f"via {src}" if hold == "chain" else f"{hold} fit"
        ca, cr = rt.decode_clip(rt.path_of(a)), rt.decode_clip(rt.path_of(a + 1))
        n = min(ca["samples"], cr["samples"])
        for k in (a, a + 1):
            arrays[f"tris{k}"] = (ca if k == a else cr)["mesh"]["tris"].astype(np.int32)
        frames = sorted({int(round(x)) for x in np.linspace(0, n - 1, 5)})
        for f in frames:
            va = rt.clip_mesh(ca, f)
            vr = rot_y(rt.clip_mesh(cr, f), yaw) + np.asarray(t, float)
            ka, kr = f"p{a}_f{f}_a", f"p{a}_f{f}_r"
            arrays[ka], arrays[kr] = va.astype(np.float32), vr.astype(np.float32)
            tiles.append({"id": f"p{a}_f{f}", "group": f"p{a}", "view": "custom", "view_dir": [1.0, 0.55, 0.45],
                          "floor": 0.0, "title": f"{a}/{a + 1} f{f}/{n - 1} ({label})",
                          "bodies": [{"key": ka, "color": list(BLUE), "tris": f"tris{a}", "role": "actor"},
                                     {"key": kr, "color": list(RED), "tris": f"tris{a + 1}", "role": "receiver"}]})
    arrays["tris"] = arrays[f"tris{pairs[0]}"]
    np.savez_compressed(out / f"render_{sheet}.npz", **arrays)
    (out / f"render_{sheet}.json").write_text(json.dumps(
        {"sheet": sheet, "width": 240, "height": 240, "pad": 0.2, "mat_margin": 0.3, "tiles": tiles}, indent=1))
    print(f"{sheet}: {len(tiles)} tiles")


if __name__ == "__main__":
    main()
