"""Render specs (spec_<sheet>.npz/.json) and sheet layouts (layout_<sheet>.json) for the missing 1v1 dives packet.

    python3 -I -B tiles.py <work_dir>     (reads engine.json, measure.json; writes the specs and sheets.txt)

Every body is steve_austin.glb (diver, orange) or aki_man.glb (target, blue) skinned by the Form L retarget
(wp_common.form_l via md_common.skin) on the side-0 replica the packet recommends (measure.recommended model: R for
113, A for 114 / 118 / 119, D for 115 / 120), with the target where that model's hit envelope is centred. Grey: the
end state's first clip at the body position after the landing, the end turn and a pelvis rebase (MD-D7 / MD-D8).
Scenery: the side-0 B2 ropes, canvas and apron skirt, the far corner (glTF ne, sim -x) post and pads, and a 5.30 m
barricade reference slab (side 0's own entrance aisle is open at x = 0; 5.30 is the side barricades' and the
announce table's distance). The near corner is left out so it does not hide the rope crossing.

Per row: entry (first update), rope (the update closest to a rope while crossing the rope plane), apex (highest
pelvis), impact (first connecting update, three-quarter view), landing (last update with the grey next clip) and the
landing from above. The side-view tiles of a row share one camera.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import importlib.util  # noqa: E402

import numpy as np  # noqa: E402
import md_common as md  # noqa: E402

# Loaded by path: md_common puts the dives and whip-perch script directories (each with its own measure.py) first.
_spec = importlib.util.spec_from_file_location("md_measure", Path(__file__).resolve().parent / "measure.py")
M = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(M)

dv, wp = md.dv, md.wp
A_C, T_C, G_C = (1.0, 0.5, 0.25, 1.0), (0.3, 0.5, 1.0, 1.0), (0.55, 0.56, 0.6, 1.0)
PART_C = {"post": (0.45, 0.36, 0.28, 1.0), "pad": (0.62, 0.16, 0.18, 1.0), "bolt": (0.5, 0.5, 0.52, 1.0),
          "rope": (0.85, 0.2, 0.25, 1.0), "canvas": (0.86, 0.87, 0.9, 1.0), "apron": (0.3, 0.32, 0.38, 1.0),
          "barricade": (0.62, 0.64, 0.52, 1.0)}
VIEWS = {"side": [1.0, 0.15, 0.0], "three_quarter": [1.0, 0.55, 0.45], "top": [0.02, 1.0, 0.05],
         "back_three_quarter": [1.0, 0.5, -0.6]}
SHEETS = [
    ("s1_113_running_a", "113 running dives (265 / 266), part 1", (1639, 1640, 1641, 1642, 1643, 1644)),
    ("s2_113_running_b", "113 running dives (265 / 266), part 2", (1645, 1646, 1647, 1648, 1649)),
    ("s3_267_taunt_268_fallback", "267 diving taunts and the 268 fallback engine clips", (1650, 1651, 12103, 12104)),
    ("s4_114_rope_dive", "114 dives from the ropes to the outside (268)", (1652, 1653, 1654, 1655, -1654)),
    ("s5_115_120_springboard", "115 springboard onto a lying opponent (269) and 120 rebound springboard (278)",
     (1656, 1677, 1678)),
    ("s6_118_apron_running", "118 running dives off the apron (272)", (1665, 1666, 1667, 1668)),
    ("s7_119_apron_standing", "119 apron to ring at a standing opponent / Special! (273 / 275)",
     (1669, 1670, 1671, 1672, -1672)),
    ("s8_119_apron_lying", "119 apron to ring at a lying opponent (274)", (1674, 1675, 1676)),
]
LEGEND = ("orange: steve_austin.glb diver; blue: aki_man.glb target; grey: the end state's first clip after the landing, "
          "end turn and pelvis rebase. Ring side 0 seen from +x (ring centre to the left): B2 ropes at z 2.30, canvas "
          "and apron skirt edge 2.80, far corner post and pads, 5.30 barricade reference slab.")


class Spec:
    def __init__(self, sheet: str, title: str, legend: str, width=230, height=190):
        self.sheet, self.title, self.legend = sheet, title, legend
        self.arrays, self.tiles, self.rows, self.size, self.n = {}, [], [], (width, height), 0
        self.scenery = []
        for p in md.side_parts(corners=("ne",)):
            if p["kind"] == "bolt":
                continue
            key = f"part_{p['name']}"
            self.arrays[key] = p["verts"].astype(np.float32)
            self.arrays[f"tris_{key}"] = p["tris"]
            self.scenery.append({"key": key, "tris": f"tris_{key}", "color": list(PART_C[p["kind"]])})
        v, t = box((-0.9, 0.0, md.BARRICADE), (0.9, 1.10, md.BARRICADE + 0.06))
        self.arrays["part_barricade"], self.arrays["tris_part_barricade"] = v, t
        self.scenery.append({"key": "part_barricade", "tris": "tris_part_barricade", "color": list(PART_C["barricade"])})

    def body(self, model: str, fid: int, f: int, origin, yaw: float, color) -> dict:
        k = f"tris_{model}"
        if k not in self.arrays:
            self.arrays[k] = wp.tris(model)
        self.n += 1
        key = f"v{self.n}"
        self.arrays[key] = md.skin(model, fid, f, origin, yaw).astype(np.float32)
        return {"key": key, "tris": k, "color": list(color), "file": int(fid), "sample": int(f)}

    def tile(self, group: str, view: str, caption: str, bodies: list, mat_y=None, extra=None) -> dict:
        tid = f"t{len(self.tiles):03d}"
        self.tiles.append({"id": tid, "group": group, "view_dir": VIEWS[view], "bodies": bodies, "scenery": self.scenery,
                           "mat_y": mat_y, "frame_extra": extra})
        return {"id": tid, "caption": caption}

    def row(self, note: str, cells: list) -> None:
        self.rows.append({"note": note, "cells": cells})

    def write(self, out: Path) -> None:
        np.savez_compressed(out / f"spec_{self.sheet}.npz", **self.arrays)
        (out / f"spec_{self.sheet}.json").write_text(json.dumps(
            {"sheet": self.sheet, "width": self.size[0], "height": self.size[1], "pad": 0.15, "mat_margin": 0.3,
             "tiles": self.tiles}))
        md.write_json(out / f"layout_{self.sheet}.json", {"title": self.title, "legend": self.legend, "rows": self.rows})


def box(lo, hi):
    x0, y0, z0 = lo
    x1, y1, z1 = hi
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
                  [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], np.float32)
    t = np.array([[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1],
                  [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]], np.int32)
    return v, t


def plan(rec: int, row: dict, rule: bool = False) -> dict:
    """The recommended replica, its target and the key updates."""
    model = M.RECOMMENDED_MODEL[md.RECORD_STATE[rec]] if M.has_flight(rec) else "R"
    k0 = M.hit_kinds(rec)[0]
    env = row["hits"][k0]
    cen = (env.get(model) or {}).get("centre") or env["R"]["centre"]
    d = cen["distance_m"] if cen else 1.5
    T = M.target_for(rec, k0, d)
    lc = M.launch(rec, rule=rule)
    if model == "R" or rule:
        frames = M.replica_r(rec, lc)
        model = "R" if not rule else "R (rule start)"
    elif model == "A":
        lo, hi = row["A"]["correction_range_m"]
        c = max(lo, min(hi, M.aim_along(rec, T) - env["A_natural_aim_m"]))
        frames = M.replica_a(rec, c)
        model = f"A (c {c:+.2f} m)"
    else:
        aim = T[(M.R_(rec)["diveAimJoint"] or 3) - 1]
        frames = M.replica_d(rec, (aim[0], aim[2]))[0]
    idx = [i for i, fr in enumerate(frames) if fr["flight"]] if model == "D" else M.r_hit_updates(rec, frames)
    pts = M.R_(rec)["diveStrikePoints"]
    impact = next((i for i in idx if md.connects(pts, frames[i]["joints"], M.DIVER_M, T, M.TARGET_M)), None)
    return {"model": model, "frames": frames, "target": T, "target_kind": k0, "distance": d, "impact": impact}


def key_updates(frames: list[dict], model: str = M.DIVER_M) -> dict:
    best, rope_i = 99.0, None
    for i, fr in enumerate(frames):
        v = md.skin(model, fr["file"], fr["f"], fr["origin"], fr["yaw"])
        if md.rope_gap(v):
            c = min((x for x in md.rope_clearance(v).values() if x is not None), default=99.0)
            if c < best:
                best, rope_i = c, i
    apex = int(np.argmax([fr["joints"][0, 1] for fr in frames]))
    return {"rope": rope_i, "rope_cm": best, "apex": apex}


def target_body(sh: Spec, T: np.ndarray, kind: str) -> dict:
    """AKI Man posed as the replica's target (stance 12519 standing, lying 12520), recovered from its joints."""
    fid = md.STANCE if kind.startswith("standing") else md.LYING_UP
    P = dv.P(fid, 0)
    yaw, t, _ = dv.rigid_fit(P, T)
    t[1] = 0.0 if kind == "standing-floor" else md.MAT_Y
    return sh.body(M.TARGET_M, fid, 0, t, yaw, T_C)


def record_row(sh: Spec, rec: int, row: dict, rule: bool = False) -> None:
    p = plan(rec, row, rule)
    frames, T = p["frames"], p["target"]
    ku = key_updates(frames)
    floor = md.RECORD_STATE[rec] in (113, 114, 118) and M.location_code(rec) == 2
    mat_y = 0.0 if floor else None
    zs = [fr["joints"][:, 2] for fr in frames]
    zlo, zhi = float(min(z.min() for z in zs)) - 0.3, float(max(z.max() for z in zs)) + 0.3
    extra = [[0.0, 0.0 if floor else md.MAT_Y - 0.1, min(zlo, md.ROPE_Z - 0.6)],
             [0.0, 2.6, max(zhi, md.ROPE_Z + 0.6, float(T[:, 2].max()) + 0.2)]]
    g = f"g{abs(rec)}{'r' if rule else ''}"
    tgt = lambda: target_body(sh, T, p["target_kind"])
    dive = lambda i: sh.body(M.DIVER_M, frames[i]["file"], frames[i]["f"], frames[i]["origin"], frames[i]["yaw"], A_C)
    cells = [sh.tile(g, "side", f"entry {frames[0]['file']} f{frames[0]['f']}", [dive(0), tgt()], mat_y, extra)]
    if ku["rope"] is not None:
        i = ku["rope"]
        cells.append(sh.tile(g, "side", f"rope u{i} {frames[i]['file']} f{frames[i]['f']} ({ku['rope_cm']:+.1f} cm)",
                             [dive(i), tgt()], mat_y, extra))
    i = ku["apex"]
    cells.append(sh.tile(g, "side", f"apex u{i} {frames[i]['file']} f{frames[i]['f']}", [dive(i), tgt()], mat_y, extra))
    if p["impact"] is not None:
        i = p["impact"]
        cells.append(sh.tile(g + "i", "three_quarter", f"impact u{i} {frames[i]['file']} f{frames[i]['f']}",
                             [dive(i), tgt()], mat_y))
    last = frames[-1]
    code, turn = M.end_code(rec)
    nxt = M.next_clips(code)[-1]
    body = np.asarray(last["position"], float).copy()
    lcode = M.location_code(rec)
    body[1] = 0.0 if lcode == 2 else (md.MAT_Y if lcode in (1, 3) else body[1])
    drawn = md.world_joints(nxt, 0, body, last["yaw"] + turn)
    body[[0, 2]] += last["joints"][0, [0, 2]] - drawn[0, [0, 2]]
    ghost = sh.body(M.DIVER_M, nxt, 0, body, last["yaw"] + turn, G_C)
    n = len(frames) - 1
    cells.append(sh.tile(g, "side", f"landing u{n} {last['file']} f{last['f']} -> {nxt}",
                         [dive(n), ghost, tgt()], mat_y, extra))
    ghost2 = sh.body(M.DIVER_M, nxt, 0, body, last["yaw"] + turn, G_C)
    cells.append(sh.tile(g + "t", "top", "landing from above", [dive(n), ghost2, tgt()], mat_y,
                         [[-1.2, 0.0, min(zlo, md.ROPE_Z - 0.5)], [1.2, 1.0, max(zhi, md.SKIRT_Z + 0.4)]]))
    name = row["name"]
    note = (f"{rec} {name} ({p['model']}; target {p['target_kind']} {p['distance']:.2f} m"
            f"{' from the rope line' if p['target_kind'] == 'standing-floor' else ' from the launch'})")
    if rule:
        note = f"{rec} {name} from the rule start (rope-wall / apron-track), for comparison"
    sh.row(note, cells)


def fallback_row(sh: Spec, fid: int) -> None:
    z = M.rope_root()
    o = [0.0, md.MAT_Y, z]
    n = dv.samples(fid)
    T = M.target_standing(md.ROPE_Z + 1.5, 0.0, 180.0)
    frames = [M.frame(fid, f, o, 0.0, o) for f in range(n)]
    ku = key_updates(frames)
    extra = [[0.0, 0.0, 1.0], [0.0, 2.6, 4.0]]
    g = f"g{fid}"
    tgt = lambda: target_body(sh, T, "standing-floor")
    dive = lambda i: sh.body(M.DIVER_M, fid, i, o, 0.0, A_C)
    cells = [sh.tile(g, "side", f"entry {fid} f0", [dive(0), tgt()], 0.0, extra)]
    for label, i in (("rope", ku["rope"]), ("mid", n // 2)):
        if i is not None:
            cells.append(sh.tile(g, "side", f"{label} f{i}", [dive(i), tgt()], 0.0, extra))
    cells.append(sh.tile(g + "i", "three_quarter", f"lean f{ku['rope'] or n // 2}", [dive(ku["rope"] or n // 2), tgt()], 0.0))
    cells.append(sh.tile(g, "side", f"end f{n - 1} -> 12519", [dive(n - 1), sh.body(M.DIVER_M, md.STANCE, 0, o, 0.0, G_C), tgt()],
                         0.0, extra))
    label = {12103: "engine 12103 (catalog 'walk-forward'; moves 0.51 m back, ends crouched)",
             12104: "engine 12104 (unnamed, clipGap identity; steps onto the ropes and looks out)"}[fid]
    sh.row(f"268 fallback {label}, from the 12519 rope-wall contact", cells)


def main() -> None:
    work = Path(sys.argv[1])
    M.load(work)
    meas = md.read_json(work / "measure.json")
    names = []
    for sheet, title, recs in SHEETS:
        sh = Spec(sheet, title, LEGEND)
        for rec in recs:
            if rec in md.FALLBACK_268:
                fallback_row(sh, rec)
            else:
                record_row(sh, abs(rec), meas["records"][str(abs(rec))], rule=rec < 0)
        sh.write(work)
        names.append(sheet)
        print(f"tiles: {sheet} {len(sh.tiles)} tiles", flush=True)
    (work / "sheets.txt").write_text("\n".join(names) + "\n")


if __name__ == "__main__":
    main()
