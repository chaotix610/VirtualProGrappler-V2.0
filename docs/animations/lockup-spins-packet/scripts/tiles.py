"""Builds Workbench render specs (npz vertices + json tiles) for the back-hold packet's `blender_tool.py`.

    python3 -I docs/animations/lockup-spins-packet/scripts/tiles.py <out_dir>

Needs <out_dir>/measure.json (measure.py). Bodies are each animation GLB's own reference skinned mesh
(rig_tools.clip_mesh) in the actor file's clip frame, metres, +Y up, floor at y = 0. The receiver file sits at the
packet's recommended placement: the end-fitted placement for kinds 5/6, the start/end compromise for kind 13 and
11935/11936. Blue = actor file, orange = receiver file; wireframes are the hold (or stance / dazed pose) the spin
starts from or hands over to, aligned by one rigid fit of the whole pair (measure.py `start_seams` /
`pair_fit_next_hold`).

Sheets (one camera per row and view):
* side   - 3/4 view, six evenly spaced samples per pair;
* top    - top view of the same samples;
* seams  - frame 0 over the starting hold and the final sample over the next hold, 3/4 and top views, plus the dazed
           stand-in (kind 5 from a dazed 12556 receiver, ending in stance 12519 / dazed 12556) for SP-D5;
* overlap - every sample of each pair (actor + receiver only) for the BVH interpenetration check, plus the front and
            back hold loops at their approved placements as the baseline.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import common as cm  # noqa: E402
import measure as ms  # noqa: E402

BLUE, ORANGE = (0.25, 0.45, 1.0, 1.0), (1.0, 0.45, 0.3, 1.0)
WIRE_A, WIRE_R = (0.05, 0.15, 0.55, 1.0), (0.6, 0.1, 0.05, 1.0)
GREEN = (0.1, 0.55, 0.2, 1.0)
VIEW_SIDE, VIEW_TOP = [1.0, 0.55, 0.45], [0.05, 1.0, 0.12]
ORDER = ["kind5", "kind6", "kind13", "turnout_11935"]


def recommended(m: dict, name: str):
    p = m["pairs"][name]
    src = p["placement_from_end"] if name.startswith("kind5") or name.startswith("kind6") else p["placement_compromise"]
    return src["t_m"], src["yaw_deg"], "end fit" if src is p["placement_from_end"] else f"compromise lambda {src['lambda']}"


class Spec:
    def __init__(self, sheet: str, width=240, height=240):
        self.sheet, self.arrays, self.tiles, self.size = sheet, {}, [], (width, height)

    def body(self, key, verts, tris_key, color, role, wire=False):
        self.arrays[key] = np.asarray(verts, np.float32)
        return {"key": key, "color": list(color), "tris": tris_key, "role": role, "wire": wire}

    def tris(self, fid):
        k = f"tris{fid}"
        if k not in self.arrays:
            self.arrays[k] = cm.clip(fid)["mesh"]["tris"].astype(np.int32)
        return k

    def tile(self, row, col, view, title, bodies, group=None):
        self.tiles.append({"id": f"{row}__{col}", "group": group or f"{row}-{'top' if view is VIEW_TOP else 'side'}",
                           "view": "custom", "view_dir": view, "floor": 0.0, "title": title, "bodies": bodies})

    def write(self, out: Path):
        self.arrays.setdefault("tris", self.arrays[next(k for k in self.arrays if k.startswith("tris"))])
        np.savez_compressed(out / f"render_{self.sheet}.npz", **self.arrays)
        (out / f"render_{self.sheet}.json").write_text(json.dumps(
            {"sheet": self.sheet, "width": self.size[0], "height": self.size[1], "pad": 0.2, "mat_margin": 0.3,
             "tiles": self.tiles}, indent=1))
        print(f"{self.sheet}: {len(self.tiles)} tiles")


def pair_meshes(a, b, t, yaw, f):
    return cm.rt.clip_mesh(cm.clip(a), f), cm.place(cm.rt.clip_mesh(cm.clip(b), f), t, yaw)


def hold_meshes(hold, f_actor, f_receiver, yaw, t):
    h = cm.HOLDS[hold]
    A = cm.rt.clip_mesh(cm.clip(h["actor"]), f_actor)
    R = cm.place(cm.rt.clip_mesh(cm.clip(h["receiver"]), f_receiver), h["t"], h["yaw"])
    return cm.place(A, t, yaw), cm.place(R, t, yaw)


def start_alignment(a, b, t, yaw, hold, swapped):
    """Rigid transform of the starting hold pair (frame 0) onto the spin's frame 0 at placement (t, yaw)."""
    HA, HR = ms.hold_world(hold, 0, 0)
    src = np.concatenate([HR, HA]) if swapped else np.concatenate([HA, HR])
    y, tt, _ = cm.rigid_fit(src, np.concatenate([cm.P(a, 0), cm.place(cm.P(b, 0), t, yaw)]))
    return y, tt


def end_alignment(a, b, t, yaw, hold, swapped):
    n = min(len(cm.P(a)), len(cm.P(b))) - 1
    HA, HR = ms.hold_world(hold, 0, 0)
    src = np.concatenate([HR, HA]) if swapped else np.concatenate([HA, HR])
    y, tt, _ = cm.rigid_fit(src, np.concatenate([cm.P(a, n), cm.place(cm.P(b, n), t, yaw)]))
    return y, tt


def main():
    out = Path(sys.argv[1])
    m = json.loads((out / "measure.json").read_text())
    side, top, seams, overlap = Spec("side"), Spec("top"), Spec("seams", 260, 260), Spec("overlap")
    for name in ORDER:
        a, b = cm.PAIRS[name]
        t, yaw, how = recommended(m, name)
        n = min(cm.clip(a)["samples"], cm.clip(b)["samples"])
        frames = sorted({int(round(x)) for x in np.linspace(0, n - 1, 6)})
        for spec, view in ((side, VIEW_SIDE), (top, VIEW_TOP)):
            ta, tb = spec.tris(a), spec.tris(b)
            for f in frames:
                va, vb = pair_meshes(a, b, t, yaw, f)
                spec.tile(name, f"f{f}", view, f"{a}/{b} f{f}/{n - 1}", [
                    spec.body(f"{name}_{f}_a", va, ta, BLUE, "actor"), spec.body(f"{name}_{f}_r", vb, tb, ORANGE, "receiver")])
        ta, tb = overlap.tris(a), overlap.tris(b)
        for f in range(n):
            va, vb = pair_meshes(a, b, t, yaw, f)
            overlap.tile(name, f"f{f}", VIEW_SIDE, f"{a}/{b} f{f}", [
                overlap.body(f"o{name}_{f}_a", va, ta, BLUE, "actor"), overlap.body(f"o{name}_{f}_r", vb, tb, ORANGE, "receiver")],
                group=name)
        # Seams: starting hold under frame 0, next hold under the final sample.
        p = m["pairs"][name]
        sh, ss = p["start_roles"]["hold"], p["start_roles"]["swapped"]
        eh, es = p["end_roles"]["hold"], p["end_roles"]["swapped"]
        h0, h1 = cm.HOLDS[sh], cm.HOLDS[eh]
        ys, tts = start_alignment(a, b, t, yaw, sh, ss)
        ye, tte = end_alignment(a, b, t, yaw, eh, es)
        ta, tb = seams.tris(a), seams.tris(b)
        tha, thr = seams.tris(h0["actor"]), seams.tris(h0["receiver"])
        tea, ter = seams.tris(h1["actor"]), seams.tris(h1["receiver"])
        va0, vb0 = pair_meshes(a, b, t, yaw, 0)
        vaN, vbN = pair_meshes(a, b, t, yaw, n - 1)
        HA, HR = hold_meshes(sh, 0, 0, ys, tts)
        EA, ER = hold_meshes(eh, 0, 0, ye, tte)
        st = p["start_seam_at_end_placement"]["best"] if how == "end fit" else None
        for view, tag in ((VIEW_SIDE, "side"), (VIEW_TOP, "top")):
            seams.tile(name, f"start_{tag}", view, f"{a}/{b} f0 over {sh} hold ({tag})", [
                seams.body(f"s{name}_{tag}_a", va0, ta, BLUE, "actor"), seams.body(f"s{name}_{tag}_r", vb0, tb, ORANGE, "receiver"),
                seams.body(f"s{name}_{tag}_ha", HA, tha, WIRE_A, "hold_actor", True),
                seams.body(f"s{name}_{tag}_hr", HR, thr, WIRE_R, "hold_receiver", True)], group=f"{name}-start-{tag}")
        for view, tag in ((VIEW_SIDE, "side"), (VIEW_TOP, "top")):
            seams.tile(name, f"end_{tag}", view, f"{a}/{b} f{n - 1} over {eh} hold ({tag})", [
                seams.body(f"e{name}_{tag}_a", vaN, ta, BLUE, "actor"), seams.body(f"e{name}_{tag}_r", vbN, tb, ORANGE, "receiver"),
                seams.body(f"e{name}_{tag}_ha", EA, tea, WIRE_A, "hold_actor", True),
                seams.body(f"e{name}_{tag}_hr", ER, ter, WIRE_R, "hold_receiver", True)], group=f"{name}-end-{tag}")
    # Overlap baselines: the approved hold loops themselves (clinched holds always intersect a little).
    for hold in ("front", "back"):
        h = cm.HOLDS[hold]
        ta, tb = overlap.tris(h["actor"]), overlap.tris(h["receiver"])
        n = min(cm.clip(h["actor"])["samples"], cm.clip(h["receiver"])["samples"])
        for f in range(n):
            va, vb = pair_meshes(h["actor"], h["receiver"], h["t"], h["yaw"], f)
            overlap.tile(f"hold_{hold}", f"f{f}", VIEW_SIDE, f"{hold} hold f{f}", [
                overlap.body(f"oh{hold}_{f}_a", va, ta, BLUE, "actor"), overlap.body(f"oh{hold}_{f}_r", vb, tb, ORANGE, "receiver")],
                group=f"hold_{hold}")
    # SP-D5 dazed stand-in: kind 5 started against a dazed receiver and ended in stance / dazed.
    a, b = cm.PAIRS["kind5"]
    t, yaw, _ = recommended(m, "kind5")
    n = cm.clip(a)["samples"]
    ta, tb, td, tsx = seams.tris(a), seams.tris(b), seams.tris(12556), seams.tris(12519)
    dz = cm.rt.clip_mesh(cm.clip(12556), 0)
    _, dyaw0 = cm.yaw_fit(cm.P(b, 0), cm.P(12556, 0))
    _, dyawN = cm.yaw_fit(cm.P(b, n - 1), cm.P(12556, 0))
    _, syawN = cm.yaw_fit(cm.P(a, n - 1), cm.P(12519, 0))

    def at_pelvis(verts, fid, f_ref, yaw_ref, clip_fid, f_clip):
        """Place pose fid frame f_ref so its pelvis sits on clip_fid frame f_clip's pelvis, turned by yaw_ref."""
        v = cm.rot_y(verts - cm.P(fid, f_ref)[0] * [1, 0, 1], yaw_ref)
        return v + cm.P(clip_fid, f_clip)[0] * [1, 0, 1]

    dz0 = cm.place(at_pelvis(dz, 12556, 0, dyaw0, b, 0), t, yaw)
    dzN = cm.place(at_pelvis(dz, 12556, 0, dyawN, b, n - 1), t, yaw)
    stN = at_pelvis(cm.rt.clip_mesh(cm.clip(12519), 0), 12519, 0, syawN, a, n - 1)
    va0, vb0 = pair_meshes(a, b, t, yaw, 0)
    vaN, vbN = pair_meshes(a, b, t, yaw, n - 1)
    for view, tag in ((VIEW_SIDE, "side"), (VIEW_TOP, "top")):
        seams.tile("dazed", f"start_{tag}", view, f"dazed 12556 vs {b} f0 ({tag})", [
            seams.body(f"d_s_{tag}_a", va0, ta, BLUE, "actor"), seams.body(f"d_s_{tag}_r", vb0, tb, ORANGE, "receiver"),
            seams.body(f"d_s_{tag}_dz", dz0, td, GREEN, "dazed", True)], group=f"dazed-start-{tag}")
    for view, tag in ((VIEW_SIDE, "side"), (VIEW_TOP, "top")):
        seams.tile("dazed", f"end_{tag}", view, f"stance 12519 + dazed 12556 vs f{n - 1} ({tag})", [
            seams.body(f"d_e_{tag}_a", vaN, ta, BLUE, "actor"), seams.body(f"d_e_{tag}_r", vbN, tb, ORANGE, "receiver"),
            seams.body(f"d_e_{tag}_st", stN, tsx, WIRE_A, "stance", True),
            seams.body(f"d_e_{tag}_dz", dzN, td, GREEN, "dazed", True)], group=f"dazed-end-{tag}")
    for spec in (side, top, seams, overlap):
        spec.write(out)


if __name__ == "__main__":
    main()
