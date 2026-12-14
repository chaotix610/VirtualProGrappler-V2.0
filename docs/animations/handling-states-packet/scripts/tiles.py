"""Workbench render specs (npz vertices + json tiles) for the rope throw packet's `blender_tool.py render`.

    python3 -I docs/animations/handling-states-packet/scripts/tiles.py <work_dir> carry|corner

Bodies are each animation GLB's own reference skinned mesh (rig_tools.clip_mesh) in the actor clip's frame, metres,
+Y up, clip surface at y = 0. Receivers use the placements measured by carry.py / corner.py: the catalog front-grapple
placement for each lift, the fitted continuation placement for loops, finishes and the escape, and the UNVERIFIED
facing-sweep placement for the corner candidates (no source placement exists). Scenery is drawn only where it is
measured: the three rope strands at the Rope Drop finish's neck-contact distance, and the corner post 0.566 m behind
or in front of a stuck receiver (locomotion.ts corner anchor). One camera per row.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hs_common as h  # noqa: E402

BLUE, RED = (0.25, 0.45, 1.0, 1.0), (1.0, 0.45, 0.3, 1.0)
ROPE, POST = (0.85, 0.15, 0.15, 1.0), (0.55, 0.55, 0.6, 1.0)
STRANDS = (0.40, 0.76, 1.19)


def ropes(z, x0=-1.0, x1=1.0):
    return [((x0, y - 0.015, z - 0.015), (x1, y + 0.015, z + 0.015), ROPE) for y in STRANDS]


def post(x, z):
    return [((x - 0.06, 0.0, z - 0.06), (x + 0.06, 1.35, z + 0.06), POST)]


class Builder:
    def __init__(self):
        self.arrays, self.tiles = {}, []

    def tile(self, group, label, a, ra, f, t, yaw, boxes=(), view=(1.0, 0.45, 0.35)):
        ca, cr = h.clip(a), h.clip(ra)
        fa, fr = min(f, ca["samples"] - 1), min(f, cr["samples"] - 1)
        va = h.rt.clip_mesh(ca, fa)
        vr = h.place(h.rt.clip_mesh(cr, fr), t, yaw)
        tid = f"{group}_{len(self.tiles)}"
        ka, kr = f"{tid}_a", f"{tid}_r"
        self.arrays[ka], self.arrays[kr] = va.astype(np.float32), vr.astype(np.float32)
        self.arrays[f"tris{a}"] = ca["mesh"]["tris"].astype(np.int32)
        self.arrays[f"tris{ra}"] = cr["mesh"]["tris"].astype(np.int32)
        self.tiles.append({"id": tid, "group": group, "view": "custom", "view_dir": list(view), "floor": 0.0,
                           "title": f"{label} f{f}", "boxes": [list(map(list, b[:2])) + [list(b[2])] for b in boxes],
                           "bodies": [{"key": ka, "color": list(BLUE), "tris": f"tris{a}", "role": "actor"},
                                      {"key": kr, "color": list(RED), "tris": f"tris{ra}", "role": "receiver"}]})

    def save(self, work, sheet, size=220):
        self.arrays["tris"] = next(v for k, v in self.arrays.items() if k.startswith("tris"))
        np.savez_compressed(work / f"render_{sheet}.npz", **self.arrays)
        (work / f"render_{sheet}.json").write_text(json.dumps(
            {"sheet": sheet, "width": size, "height": size, "pad": 0.15, "mat_margin": 0.3, "tiles": self.tiles}, indent=1))
        print(f"{sheet}: {len(self.tiles)} tiles")


def carry_sheet(work, b):
    fams = {f["key"]: f for f in json.loads((work / "carry.json").read_text())["families"]}
    cat_t, cat_yaw = h.MOVE_PLACEMENT
    rows = [("rd", "rope_drop_clothesline", [0, 14, 30, 48], [0, 15], [0, 8, 17, 28, 40, 60]),
            ("kn", "running_knee_strike", [0, 21, 35, 48], [0, 9], [0, 6, 11, 20, 30, 42]),
            ("ss", "somersault_kick", [0, 21, 36, 52], [0, 9], [0, 10, 20, 30, 40, 54])]
    for code, key, lift, loop, finish in rows:
        f = fams[key]
        a1, a2, a3 = f["files"]["part1"][0], f["files"]["loop"][0], f["files"]["finish"][0]
        fit = f["placements"]["loop_fit_from_part1_end"]
        for fr in lift:
            b.tile(f"{code}1", f"{a1}/{a1 + 1}", a1, a1 + 1, fr, cat_t, cat_yaw)
        for fr in loop:
            b.tile(f"{code}1", f"loop {a2}/{a2 + 1}", a2, a2 + 1, fr, fit["t_m"], fit["yaw_deg"])
        boxes = []
        if key == "rope_drop_clothesline":
            contact = f["finish"]["neck_contact"]["neck_in_actor_start_frame_cm"]
            boxes = ropes(contact[2] / 100.0)
        if key == "somersault_kick":
            # The receiver hits the corner (12050 at f0) and turns its back to the post (carry.py destination()).
            x, z = f["finish"]["destination"]["corner"]["post_m"]
            boxes = post(x, z)
        for fr in finish:
            b.tile(f"{code}2", f"finish {a3}/{a3 + 1}", a3, a3 + 1, fr, fit["t_m"], fit["yaw_deg"], boxes)
    ok = fams["oklahoma_slam"]
    fit = ok["placements"]["loop_fit_from_part1_end"]
    for fr in (0, 6, 12, 18, 26):
        b.tile("ok", "escape 13491/13492", 13491, 13492, fr, fit["t_m"], fit["yaw_deg"])


def corner_sheet(work, b):
    data = json.loads((work / "corner.json").read_text())
    seq = {p["pair"][0]: p for p in data["pairs"] if p["sequential"] and p["yaw_rule"] == "code yaw"}
    for a in (12066, 12068, 12070, 12072):
        p = seq[a]
        r, yaw, d = a + 1, p["yaw_deg"], p["d_m"]
        r0 = h.place(h.P(r), [0.0, 0.0, d], yaw)[0]
        fwd = np.radians(h.facing(r0))
        sign = 1.0 if p["receiver_start_code"] == 8 else -1.0
        boxes = post(r0[0, 0] + sign * np.sin(fwd) * 0.566, r0[0, 2] + sign * np.cos(fwd) * 0.566)
        n = min(h.clip(a)["samples"], h.clip(r)["samples"]) - 1
        for fr in sorted({int(round(x)) for x in np.linspace(0, n, 5)}):
            b.tile(f"c{a}", f"{a}/{r} d={d:.2f}", a, r, fr, [0.0, 0.0, d], yaw, boxes)
    # Unpaired cornered receivers, drawn with the ready stance actor 12519 as a scale reference 0.6 m away.
    for r in (12065, 12061):
        code = 7 if data["clips"][str(r)]["start"][0] == "stuck_code7_12056" else 8
        yaw = 180.0 if code == 7 else 0.0
        r0 = h.place(h.P(r), [0.0, 0.0, 0.6], yaw)[0]
        fwd = np.radians(h.facing(r0))
        sign = 1.0 if code == 8 else -1.0
        boxes = post(r0[0, 0] + sign * np.sin(fwd) * 0.566, r0[0, 2] + sign * np.cos(fwd) * 0.566)
        n = h.clip(r)["samples"] - 1
        for fr in sorted({int(round(x)) for x in np.linspace(0, n, 3)}):
            b.tile("solo", f"{r} alone", 12519, r, fr, [0.0, 0.0, 0.6], yaw, boxes)


def main():
    work, sheet = Path(sys.argv[1]), sys.argv[2]
    h.load_index(work)
    b = Builder()
    (carry_sheet if sheet == "carry" else corner_sheet)(work, b)
    b.save(work, sheet)


if __name__ == "__main__":
    main()
