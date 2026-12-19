"""Render specs (spec_<sheet>.npz/.json) and sheet layouts (layout_<sheet>.json) for the whip-throw / perch-grab polish
packet. Every body is steve_austin.glb (attacker, orange) or aki_man.glb (receiver, blue) skinned by the Form L
retarget (wp_common.form_l), either in the attacker's clip frame at a placement or on an engine probe snapshot
(wp_common.engine_body, root recovered from the gameplay pelvis); nothing is hand-tuned here.

    python3 -I -B tiles.py <work_dir>     (reads measure.json, placements.json, engine_proposed.json)

Whip sheets (the 14 gated throws, seven rows a sheet), per row:
  1 entry (engine, proposed placement): the catch -> throw handoff at the entry update, with the runner's last
    pre-entry pose in grey (the CT-D2 snap);
  2 peak lift at the CT placement (receiver in grey) and 3 at the proposed placement, one camera;
  4 peak, side view; 5 impact (first sample after the peak within 10 cm of the final receiver pelvis height; holds: the
    last sample);
  6 hold throws: the continuation's first engine update (hold frame 0), the opener's last drawn poses in grey;
    release throws: the last sample.
Perch sheet (Throw 4240 control, Rack Em Up 4230, Super Back Drop 4250, engine runs at corner 0 on the first perch
endpoint; the gated grabs with the CT-D6 arc check bypassed), two rows per grab (a view from the ring into the corner
and a side view across it, each tile with its own camera): the stable perch and approach before entry (clearance),
the first pair update (grip), the attacker's and the receiver's worst CT-D6 rope-plane crossing, the deepest closed
ring-part (post / pad) contact, the receiver's highest pelvis (peak elevation) and the release update (landing), with
the corner's B2 post, pads, bolts, ropes and canvas; columns without a failure or contact are left out.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import wp_common as wp  # noqa: E402

ct = wp.ct
A, T, G, ALT = ct.ACTOR_C, ct.TARGET_C, ct.GHOST_C, ct.ALT_C
PART_C = {"post": (0.45, 0.36, 0.28, 1.0), "pad": (0.62, 0.16, 0.18, 1.0), "bolt": (0.5, 0.5, 0.52, 1.0),
          "rope": (0.85, 0.2, 0.25, 1.0), "canvas": (0.86, 0.87, 0.9, 1.0), "apron": (0.3, 0.32, 0.38, 1.0)}
VIEWS = dict(ct.VIEWS) | {"corner_side": [0.75, 0.35, -0.75], "corner_in": [-0.7, 0.45, -0.7]}
ACTOR_M, RECEIVER_M = wp.PAIRINGS[0]


class Spec:
    def __init__(self, sheet: str, title: str, legend: str, width=240, height=210):
        self.sheet, self.title, self.legend = sheet, title, legend
        self.arrays, self.tiles, self.rows, self.size, self.n = {}, [], [], (width, height), 0

    def _tris(self, model: str) -> str:
        k = f"tris_{model}"
        if k not in self.arrays:
            self.arrays[k] = wp.tris(model)
        return k

    def verts(self, model: str, v: np.ndarray, color) -> dict:
        self.n += 1
        key = f"v{self.n}"
        self.arrays[key] = np.asarray(v, np.float32)
        return {"key": key, "tris": self._tris(model), "color": list(color)}

    def clip(self, model: str, fid: int, f: int, t=(0, 0, 0), yaw=0.0, color=A) -> dict:
        v, _ = wp.form_l(model, fid, f, (0.0, 0.0, 0.0), 0.0)
        return self.verts(model, wp.rot_y(v, yaw) + np.asarray(t, float), color) | {"file": fid, "sample": int(f)}

    def engine(self, model: str, snap: dict, color, origin=None) -> dict:
        v, _ = wp.engine_body(model, snap)
        if origin is not None:
            v = v - origin
        return self.verts(model, v, color) | {"file": int(snap["f"]), "sample": int(snap["fr"])}

    def part(self, p: dict) -> dict:
        key = f"part_{p['name']}"
        if key not in self.arrays:
            self.arrays[key] = p["verts"].astype(np.float32)
            self.arrays[f"tris_{key}"] = p["tris"]
        return {"key": key, "tris": f"tris_{key}", "color": list(PART_C[p["kind"]])}

    def tile(self, group: str, view: str, caption: str, bodies: list, scenery=None, mat_y=None, extra=None) -> dict:
        tid = f"t{len(self.tiles):03d}"
        self.tiles.append({"id": tid, "group": group, "view_dir": VIEWS[view], "bodies": bodies, "scenery": scenery or [],
                           "mat_y": mat_y, "frame_extra": extra})
        return {"id": tid, "caption": caption}

    def row(self, note: str, cells: list) -> None:
        self.rows.append({"note": note, "cells": cells})

    def write(self, out: Path) -> None:
        np.savez_compressed(out / f"spec_{self.sheet}.npz", **self.arrays)
        (out / f"spec_{self.sheet}.json").write_text(json.dumps(
            {"sheet": self.sheet, "width": self.size[0], "height": self.size[1], "pad": 0.15, "mat_margin": 0.3, "tiles": self.tiles}))
        wp.write_json(out / f"layout_{self.sheet}.json", {"title": self.title, "legend": self.legend, "rows": self.rows})


def full_run(engine: dict, master: int) -> dict | None:
    return next((r for r in engine["runs"] if r["master"] == master and r["id"].startswith("full:")), None)


def entry_tiles(sh: Spec, run: dict | None, w: dict, g: str) -> dict:
    if not run or run["outcome"].get("entered") is None:
        return {"blank": "no catch contact\nin the engine probe"}
    fr = run["frames"]
    i = next(k for k, f in enumerate(fr) if f["a"]["f"] == w["actor"] and f["b"]["f"] == w["receiver"])
    cur, pre = fr[i], fr[i - 1]
    origin = np.array([cur["a"]["pel"][0], 0.0, cur["a"]["pel"][2]]) / 100.0
    bodies = [sh.engine(ACTOR_M, cur["a"], A, origin), sh.engine(RECEIVER_M, pre["b"], G, origin),
              sh.engine(RECEIVER_M, cur["b"], T, origin)]
    snap = np.linalg.norm(np.asarray(cur["b"]["pel"], float) - np.asarray(pre["b"]["pel"], float))
    return sh.tile(f"{g}e", "three_quarter", f"entry t{cur['t']}: runner snap {snap:.0f} cm", bodies, mat_y=wp.MAT_Y)


def hold_tile(sh: Spec, run: dict | None, w: dict, cont: dict | None, g: str) -> dict:
    if not cont:
        return None
    if not run or not run["outcome"].get("hold"):
        return {"blank": "continuation not reached\nin the engine probe"}
    ca, cb = cont["files"]["continuation"]
    fr = run["frames"]
    i = next(k for k, f in enumerate(fr) if f["a"]["f"] == ca and "j" in f["a"] and f["a"]["j"])
    cur, pre = fr[i], fr[i - 1]
    origin = np.array([cur["a"]["pel"][0], 0.0, cur["a"]["pel"][2]]) / 100.0
    bodies = [sh.engine(ACTOR_M, pre["a"], G, origin), sh.engine(RECEIVER_M, pre["b"], G, origin),
              sh.engine(ACTOR_M, cur["a"], A, origin), sh.engine(RECEIVER_M, cur["b"], T, origin)]
    ja = np.max(np.linalg.norm(np.asarray(cur["a"]["d"], float) - np.asarray(pre["a"]["d"], float), axis=1))
    jb = np.max(np.linalg.norm(np.asarray(cur["b"]["d"], float) - np.asarray(pre["b"]["d"], float), axis=1))
    return sh.tile(f"{g}h", "three_quarter", f"hold f0 {ca}/{cb}: jump {ja:.0f}/{jb:.0f} cm", bodies, mat_y=wp.MAT_Y)


def whip_sheets(work: Path, meas: dict, placed: dict, engine: dict) -> list[str]:
    rows = {r["master"]: r for r in placed["throws"]}
    conts = {c["parent"]: c for c in placed["continuations"]}
    gated = [w for w in meas["whip"] if w["gated"]]
    names = []
    for part, chunk in (("a", gated[:7]), ("b", gated[7:])):
        name = f"whip_{part}"
        sh = Spec(name, f"Gated whip throws at the proposed placements ({part.upper()})",
                  "Orange = attacker (steve_austin.glb), blue = receiver (aki_man.glb), both skinned by Form L; grey = the pose "
                  "being replaced or the CT placement. Columns: entry update (engine, proposed placement) | peak at the CT placement "
                  "| peak at the proposed placement | peak, side | impact | hold frame 0 (engine) or last sample.")
        for w in chunk:
            m, a, b = w["master"], w["actor"], w["receiver"]
            row = rows[m]
            prop = row["proposed"]
            t, yaw = prop["translation_m"], prop["yaw_degrees"]
            hp = w["head_placement"]
            th, yh = hp["translation_m"], hp["yaw_degrees"]
            k = w["key"]
            g = f"w{m}"
            run = full_run(engine, m)
            cells = [entry_tiles(sh, run, w, g)]
            cells.append(sh.tile(g, "three_quarter", f"peak s{k['peak']} CT [{th[0]:.2f},{th[2]:.2f}] {yh:.0f}",
                                 [sh.clip(ACTOR_M, a, k["peak"], color=A), sh.clip(RECEIVER_M, b, k["peak"], th, yh, G)], mat_y=0.0))
            cells.append(sh.tile(g, "three_quarter", f"peak s{k['peak']} proposed [{t[0]:.2f},{t[2]:.2f}] {yaw:.0f}",
                                 [sh.clip(ACTOR_M, a, k["peak"], color=A), sh.clip(RECEIVER_M, b, k["peak"], t, yaw, T)], mat_y=0.0))
            cells.append(sh.tile(f"{g}s", "side", f"peak s{k['peak']}, side",
                                 [sh.clip(ACTOR_M, a, k["peak"], color=A), sh.clip(RECEIVER_M, b, k["peak"], t, yaw, T)], mat_y=0.0))
            cells.append(sh.tile(f"{g}i", "three_quarter", f"impact s{k['impact']}",
                                 [sh.clip(ACTOR_M, a, k["impact"], color=A), sh.clip(RECEIVER_M, b, k["impact"], t, yaw, T)], mat_y=0.0))
            h = hold_tile(sh, run, w, conts.get(m), g)
            if h is None:
                cells.append(sh.tile(f"{g}l", "three_quarter", f"last s{k['last']}",
                                     [sh.clip(ACTOR_M, a, k["last"], color=A), sh.clip(RECEIVER_M, b, k["last"], t, yaw, T)], mat_y=0.0))
            else:
                cells.append(h)
            src = row["head"] if prop["kept_ct_values"] else row["refined"]
            mesh, e = src["mesh"], src["entry"]
            snap = f"snap median {e['snap_cm'][1]:.0f} cm" if e.get("snap_cm") else "no census contact"
            sh.row(f"{wp.label(w['name'])} (master {m}, files {a}/{b}): {prop['status']}; core {mesh['core']:.1f}, grip {mesh['grip_cm']:.2f} cm, "
                   f"score {mesh['score']:.2f} (CT {row['head']['mesh']['score']:.2f}){'; CT values kept' if prop['kept_ct_values'] else ''}; {snap}; "
                   f"tests {' '.join(k.split('_')[0] + ('+' if v else '-') for k, v in row['tests'].items() if k != 'promote')}", cells)
        sh.write(work)
        names.append(name)
    return names


def perch_sheet(work: Path, engine: dict, perch: dict) -> str:
    sh = Spec("perch", "Perch grabs on the B2 ring, corner 0 (engine runs)",
              "Orange = attacker (steve_austin.glb), blue = receiver (aki_man.glb) on the engine's gameplay joints; brown post, dark-red "
              "pads, grey bolts, red ropes, canvas. Throw (4240, enabled by CT-D6) is the control; Rack Em Up and Super Back Drop "
              "run with the CT-D6 arc check bypassed. Columns: before entry (stable perch, approach: clearance) | first pair update "
              "(grip) | the attacker's and the receiver's worst CT-D6 rope-plane crossing | deepest closed ring-part contact | "
              "receiver peak (elevation) | release (landing). Each tile has its own camera; top row of each pair looks from the "
              "ring into the corner, bottom row across the corner.", 230, 230)
    parts = [sh.part(p) for p in wp.corner_parts(0) if p["kind"] in ("post", "pad", "bolt", "rope", "canvas")]
    ring_rows = {(r["master"], r["role"], r["model"]): r for r in perch["ring"]["rows"]}
    for m in (4240, 4230, 4250):
        diag = 233.1 if m == 4250 else 239.9
        mode = "head" if m == 4240 else "bypass"
        run = next(p for p in engine["perch"] if p["master"] == m and p["cfg"]["corner"] == 0 and p["cfg"]["diag"] == diag
                   and p["cfg"]["mode"] == mode)
        fr = run["frames"]
        pair = [i for i, f in enumerate(fr) if f["a"]["s"] == 136]
        i0, i1 = pair[0], pair[-1]
        peak = max(range(i0, i1 + 1), key=lambda i: fr[i]["b"]["pel"][1])
        rr = ring_rows[(m, "receiver", RECEIVER_M)]["per_corner"]["c0"]
        ra = ring_rows[(m, "actor", ACTOR_M)]["per_corner"]["c0"]
        worst = None
        for side, cells in (("receiver", rr), ("attacker", ra)):
            for kind in ("post", "pad"):
                wk = cells.get(kind, {}).get("worst")
                if wk and cells[kind]["max_depth_cm"] > 0 and (worst is None or cells[kind]["max_depth_cm"] > worst[1]):
                    worst = (wk["tick"], cells[kind]["max_depth_cm"], kind, side)
        iw = next((i for i, f in enumerate(fr) if worst and f["t"] == worst[0]), None)
        arcs = {a["file"]: a for a in perch["arc_detail"] if a["master"] == m and a["corner"] == 0 and a["diag"] == diag}

        def arc_pick(fid: int, side: str):
            a = arcs[fid]
            if not a["failures"]:
                return None
            f0 = a["failures"][0]
            k = "a" if side == "attacker" else "b"
            i = next((i for i, f in enumerate(fr) if f[k]["f"] == fid and f[k]["fr"] == f0["worst_frame"]), None)
            return (f"{side} {f0['rule']} {f0['joint']} {f0['worst_excess_cm']:.0f} cm", i) if i is not None else None

        a_file, b_file = fr[i0]["a"]["f"], fr[i0]["b"]["f"]
        picks = [("before entry", i0 - 1), ("grip", i0), arc_pick(a_file, "attacker"), arc_pick(b_file, "receiver"),
                 (f"{worst[3]} {worst[2]} {worst[1]:.0f} cm deep", iw) if iw is not None else None,
                 ("receiver peak", peak), ("release", i1 + 1)]
        picks = [p for p in picks if p is not None]
        for view in ("corner_in", "corner_side"):
            cells = []
            for n, (label, i) in enumerate(picks):
                f = fr[i]
                bodies = [sh.engine(ACTOR_M, f["a"], A, np.zeros(3)), sh.engine(RECEIVER_M, f["b"], T, np.zeros(3))]
                cells.append(sh.tile(f"p{m}{view}{n}", view, f"{label}: t{f['t']} s{f['a']['fr']}/{f['b']['fr']}",
                                     bodies, scenery=parts, extra=[[2.30, 0.9, 2.30], [2.74, 2.31, 2.74]]))
            arc_rows = [a for a in perch["arcs"] if a["master"] == m]
            note = (f"{wp.master_name(m)} (master {m}, slot {wp.PERCH_SLOT[m]}, files {a_file}/{b_file}), "
                    f"{'view from the ring' if view == 'corner_in' else 'side view'}; "
                    + "; ".join(f"{'receiver' if a['receiver'] else 'attacker'} arc {a['engine_pass']}/{a['checks']} pass"
                                + (f" (worst {a['worst_failures'][0]['rule']} {a['worst_failures'][0]['joint']} {a['worst_failures'][0]['worst_excess_cm']:.0f} cm)"
                                   if a["worst_failures"] else "") for a in arc_rows))
            sh.row(note, cells)
    sh.write(work)
    return sh.sheet


def main():
    work = Path(sys.argv[1])
    meas = wp.read_json(work / "measure.json")
    placed = wp.read_json(work / "placements.json")
    engine = wp.read_json(work / "engine_proposed.json")
    perch = wp.read_json(work / "perch.json")
    names = whip_sheets(work, meas, placed, engine) + [perch_sheet(work, engine, perch)]
    (work / "sheets.txt").write_text("".join(n + "\n" for n in names))
    print(f"tiles: {len(names)} sheets ({', '.join(names)})")


if __name__ == "__main__":
    main()
