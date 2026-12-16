"""Boundary sweeps for the state-104 roll-away (11887) and the Blender study inputs (pure Python + numpy).

    python3 -I -B docs/animations/dazed-counter-packet/scripts/prepare.py <work_dir>

The roll is simulated the way the runtime would play a root-motion clip in a new state 104 (no runtime code is
run): each update AnimationPlayer.advance moves the body position by the rotated pelvis xz delta, Body.joints puts
the local joints (pelvis xz held at its first-frame offset) around the position at the body yaw, and the
LocomotionSystem wall pass pushes the position out of every wall of the body's surface in wall order, the
wall sphere (collision.ts `wallSphere`, minimum radius 0 outside states 1-5 and 48) being recomputed from the
moved joints before each wall. Floor walls use `floorWallPush` (approach test on this update's motion) and the
floor pass ends with `pushOffPosts` (minimum radius 30). After the last frame the body enters 48 (12519 frame 0,
no root motion, minimum radius 30) at yaw Y + endTurn, and one more wall pass runs. Body-to-body push and
whipped/over-the-top rules are left out (a lone roller).

Outputs in <work_dir>:
* prepare.json: the ring and floor sweeps (all start cells x 24 yaws), the rope clearance table and the
  representative set-ups with their per-update positions and pushes;
* inputs.npz: the reference (Austin) mesh of every clip the Blender study renders, local to the body origin,
  and the ring-standard / barricade / steps prop meshes grouped for BVH checks.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402

import dc_common as c  # noqa: E402
import measure as ms  # noqa: E402

FID = 11887
STAND = 12519           # state 48 back to stance (one update, no root motion)
STAND_MIN_RADIUS = 30.0  # locomotion.ts minimumWallRadius (states 1-5 and 48)
YAWS = np.arange(0, 360, 15, dtype=float)
RING_BASE, FLOOR_BASE = 90.0, 0.0


# ---------------------------------------------------------------------------------------------- clip tracks (cm)
def tracks(fid: int):
    Pc = c.P(fid).astype(float) * 100.0
    root = Pc[:, 0, [0, 2]] - Pc[0, 0, [0, 2]]
    local = Pc.copy()
    local[:, :, 0] -= root[:, None, 0]
    local[:, :, 2] -= root[:, None, 1]
    return Pc, root, local


def rot_xz(x, z, yaw_deg):
    h = np.radians(yaw_deg)
    cs, sn = np.cos(h), np.sin(h)
    return x * cs + z * sn, -x * sn + z * cs


def sphere_offsets(local_frame, yaws, minimum):
    """Wall-sphere centre offset from the body position (xz) and radius for one local pose at many yaws."""
    x, z = rot_xz(local_frame[None, :, 0], local_frame[None, :, 2], yaws[:, None])
    off = np.stack([(x.min(1) + x.max(1)) / 2, (z.min(1) + z.max(1)) / 2], -1)
    rad = np.maximum(minimum, np.maximum((x.max(1) - x.min(1)) / 2, (z.max(1) - z.min(1)) / 2))
    return off, rad


def push_vec(cx, cz, cy, r, wall):
    """Vectorised collision.ts wallPush for one wall: correction arrays (zero when clear)."""
    y0, y1 = wall["band"]
    live = ~((cy + r < y0) | (cy - r > y1))
    (ax, az), (bx, bz), (nx, nz) = wall["a"], wall["b"], wall["normal"]
    sx, sz = bx - ax, bz - az
    t = ((cx - ax) * sx + (cz - az) * sz) / (sx * sx + sz * sz)
    signed = (cx - ax) * nx + (cz - az) * nz
    inside = (t >= 0) & (t <= 1)
    k = np.where(inside & (signed <= r), np.maximum(0.0, r - signed), 0.0)
    px, pz = nx * k, nz * k
    ex, ez = np.where(t < 0, ax, bx), np.where(t < 0, az, bz)
    dx, dz = cx - ex, cz - ez
    d = np.hypot(dx, dz)
    hit = ~inside & (d <= r)
    safe = np.where(d > 0, d, 1.0)
    ux, uz = np.where(d > 0, dx / safe, nx), np.where(d > 0, dz / safe, nz)
    px = np.where(hit, ux * (r - d), px)
    pz = np.where(hit, uz * (r - d), pz)
    return np.where(live, px, 0.0), np.where(live, pz, 0.0)


def approaches(cx, cz, wall, mx, mz):
    (ax, az), (nx, nz) = wall["a"], wall["normal"]
    signed = (cx - ax) * nx + (cz - az) * nz
    return (signed >= 0) | (signed >= mx * nx + mz * nz)


def wall_pass(pos, prev, off, rad, walls, floor, posts, base_y, touched):
    """One LocomotionSystem wall pass for N bodies (pos [N, 2] modified in place). Returns |correction| per body."""
    start = pos.copy()
    cy = base_y + 10.0
    for wi, wall in enumerate(walls):
        cx, cz = pos[:, 0] + off[:, 0], pos[:, 1] + off[:, 1]
        px, pz = push_vec(cx, cz, cy, rad, wall)
        if floor:
            ok = approaches(cx, cz, wall, pos[:, 0] - prev[:, 0], pos[:, 1] - prev[:, 1])
            px, pz = np.where(ok, px, 0.0), np.where(ok, pz, 0.0)
        hit = (px != 0) | (pz != 0)
        touched[hit, wi] = True
        pos[:, 0] += px
        pos[:, 1] += pz
    if floor:
        prad = np.maximum(rad, STAND_MIN_RADIUS)
        for pi_, (qx, qz) in enumerate(posts):
            cx, cz = pos[:, 0] + off[:, 0], pos[:, 1] + off[:, 1]
            gx, gz = cx - qx, cz - qz
            gap = np.hypot(gx, gz)
            hit = gap < prad
            safe = np.where(gap > 0, gap, 1.0)
            ux = np.where(gap > 0, gx / safe, qx / math.hypot(qx, qz))
            uz = np.where(gap > 0, gz / safe, qz / math.hypot(qx, qz))
            pos[:, 0] += np.where(hit, ux * (prad - gap), 0.0)
            pos[:, 1] += np.where(hit, uz * (prad - gap), 0.0)
            touched[hit, len(walls) + pi_] = True
    return np.hypot(*(pos - start).T)


class Roll:
    def __init__(self, fid: int = FID):
        self.fid = fid
        self.P, self.root, self.local = tracks(fid)
        self.turn = c.engine_end_turn(fid)
        self.stand = c.P(STAND, 0).astype(float) * 100.0

    def simulate(self, starts, yaws, surface: str, push: bool = True):
        """starts [N, 2] cm, yaws [N] deg. Returns per-update positions [F, N, 2], pushes [F, N], touched [N, W]."""
        w = c.sim_walls()
        floor = surface == "floor"
        walls = w["floor"] if floor else w["ring"]
        posts = w["posts"] if floor else []
        base = FLOOR_BASE if floor else RING_BASE
        n, F = len(starts), len(self.P)
        pos = np.asarray(starts, float).copy()
        yaws = np.asarray(yaws, float)
        touched = np.zeros((n, len(walls) + len(posts)), bool)
        start_touch = np.zeros_like(touched)
        off, rad = sphere_offsets(self.local[0], yaws, 0.0)
        start_push = wall_pass(pos.copy(), pos.copy(), off, rad, walls, floor, posts, base, start_touch)
        path, pushes = [pos.copy()], [np.zeros(n)]
        for k in range(1, F):
            prev = pos.copy()
            dx, dz = rot_xz(self.root[k, 0] - self.root[k - 1, 0], self.root[k, 1] - self.root[k - 1, 1], yaws)
            pos[:, 0] += dx
            pos[:, 1] += dz
            off, rad = sphere_offsets(self.local[k], yaws, 0.0)
            pushes.append(wall_pass(pos, prev, off, rad, walls, floor, posts, base, touched) if push else np.zeros(n))
            path.append(pos.copy())
        # State 48: 12519 frame 0 at yaw + endTurn, no root motion, minimum radius 30.
        end_yaw = yaws + self.turn
        off, rad = sphere_offsets(self.stand, end_yaw, STAND_MIN_RADIUS)
        stand_touch = np.zeros_like(touched)
        prev = pos.copy()
        stand_push = wall_pass(pos, prev, off, rad, walls, floor, posts, base, stand_touch) if push else np.zeros(n)
        names = [f"{x['piece']}:{i}" for i, x in enumerate(walls)] + [f"post:{i}" for i in range(len(posts))]
        return {"path": np.stack(path), "push": np.stack(pushes), "touched": touched, "names": names,
                "start_push": start_push, "start_touched": start_touch, "stand_push": stand_push,
                "stand_touched": stand_touch, "end": pos, "pieces": [x["piece"] for x in walls] + ["post"] * len(posts)}


def pctl(v) -> dict:
    v = np.asarray(v, float)
    if not len(v):
        return {"n": 0}
    return {"n": int(len(v)), "median": round(float(np.median(v)), 1), "p90": round(float(np.percentile(v, 90)), 1),
            "max": round(float(v.max()), 1)}


def intended(roll: Roll) -> float:
    return float(np.hypot(*roll.root[-1]))


# ---------------------------------------------------------------------------------------------- sweeps
def ring_sweep(roll: Roll) -> dict:
    grid = np.arange(-200, 201, 20, dtype=float)
    cells = np.array([(x, z) for x in grid for z in grid])
    starts = np.repeat(cells, len(YAWS), 0)
    yaws = np.tile(YAWS, len(cells))
    s = roll.simulate(starts, yaws, "ring")
    total = s["push"].sum(0)
    travel = np.hypot(*(s["path"][-1] - starts).T)
    pushed = total > 0.01
    rope_dist = 230.0 - np.abs(starts).max(1)
    bands = [(0, 50), (50, 100), (100, 150), (150, 200), (200, 231)]
    by_band = {}
    for lo, hi in bands:
        m = (rope_dist >= lo) & (rope_dist < hi)
        by_band[f"{lo}-{min(hi, 230)} cm from the nearest rope"] = {
            "runs": int(m.sum()), "pushed_fraction": round(float(pushed[m].mean()), 3),
            "push_cm": pctl(total[m & pushed]), "travel_cm": pctl(travel[m])}
    sides = np.zeros(len(starts), int)
    for i, nm in enumerate(s["names"]):
        sides += s["touched"][:, i]
    return {
        "grid_cm": [-200, 200, 20], "yaws_deg": [0, 345, 15], "runs": int(len(starts)),
        "intended_travel_cm": round(intended(roll), 1),
        "pushed_fraction": round(float(pushed.mean()), 3),
        "two_ropes_fraction": round(float((sides >= 2).mean()), 3),
        "push_cm_when_pushed": pctl(total[pushed]),
        "travel_cm": pctl(travel),
        "shortfall_cm_when_pushed": pctl(intended(roll) - travel[pushed]),
        "stand_48_push_cm": pctl(s["stand_push"][s["stand_push"] > 0.01]),
        "stand_48_pushed_fraction": round(float((s["stand_push"] > 0.01).mean()), 3),
        "max_single_update_push_cm": round(float(s["push"].max()), 1),
        "by_rope_distance": by_band,
    }


def clearance(roll: Roll) -> dict:
    """Minimum start distance from the side-0 rope line (mid-side, x = 0) with no push, per travel heading."""
    t_bearing = c.bearing(*roll.root[-1])
    out = {}
    d = np.arange(0, 231, 1, dtype=float)
    for rel in (0, 30, 45, 60, 90, 120, 135, 150, 180):
        # rel = angle between the travel direction and the outward normal of side 0 (+Z).
        yaw = rel - t_bearing
        starts = np.stack([np.zeros_like(d), 230.0 - d], -1)
        s = roll.simulate(starts, np.full(len(d), yaw), "ring")
        side0 = s["names"].index("ropes:0")
        clear = ~(s["touched"][:, side0] | s["stand_touched"][:, side0])
        need = next((float(d[i]) for i in range(len(d)) if clear[i:].all()), None)
        out[f"{rel}"] = {"start_yaw_deg": round(c.wrap(yaw), 1), "clear_from_cm": need}
    return {"note": "heading = angle between the roll's travel and the outward normal of the side-0 ropes (0 = "
                    "straight at them, 90 = parallel, 180 = straight away), start at mid-side (x = 0); "
                    "clear_from_cm = smallest start distance from the side-0 rope line from which on no update "
                    "(roll or the 48 stance) touches that wall; other ropes are ignored", "by_heading_deg": out}


def sphere_radius(roll: Roll) -> dict:
    """Wall-sphere radius (cm, minimum 0) per frame over all yaws, and the 48 stance radius (minimum 30)."""
    rows = [sphere_offsets(roll.local[k], YAWS, 0.0)[1] for k in range(len(roll.local))]
    return {"roll_min_cm": c.r([r_.min() for r_ in rows], 1), "roll_max_cm": c.r([r_.max() for r_ in rows], 1),
            "stand_48_cm": pctl(sphere_offsets(roll.stand, YAWS, STAND_MIN_RADIUS)[1])}


def floor_sweep(roll: Roll) -> dict:
    grid = np.arange(-520, 521, 20, dtype=float)
    cells = np.array([(x, z) for x in grid for z in grid if max(abs(x), abs(z)) >= 300 and abs(x) <= 520
                      and -680 <= z <= 520])
    starts = np.repeat(cells, len(YAWS), 0)
    yaws = np.tile(YAWS, len(cells))
    s = roll.simulate(starts, yaws, "floor")
    valid = s["start_push"] <= 0.01
    steps_poly = c.sim_walls()["steps"]
    on_steps = np.array([any(c.inside_polygon(p, poly) for poly in steps_poly) for p in starts])
    valid &= ~on_steps
    total = s["push"].sum(0)
    pushed = (total > 0.01) & valid
    pieces = sorted(set(s["pieces"]))
    by_piece = {}
    for pc in pieces:
        cols = [i for i, p in enumerate(s["pieces"]) if p == pc]
        hit = s["touched"][:, cols].any(1) & valid
        by_piece[pc] = {"fraction_of_valid_runs": round(float(hit.sum() / valid.sum()), 3),
                        "push_cm": pctl(total[hit])}
    travel = np.hypot(*(s["path"][-1] - starts).T)
    return {"grid_cm": [-520, 520, 20], "region": "floor cells with max(|x|, |z|) >= 300 cm, |x| <= 520, "
            "-680 <= z <= 520, not on the steps and not already pushed at frame 0", "runs": int(len(starts)),
            "valid_runs": int(valid.sum()), "pushed_fraction": round(float(pushed.sum() / valid.sum()), 3),
            "push_cm_when_pushed": pctl(total[pushed]), "travel_cm": pctl(travel[valid]),
            "by_piece": by_piece}


# ---------------------------------------------------------------------------------------------- set-ups
def setups(roll: Roll) -> dict:
    tb = c.bearing(*roll.root[-1])
    rows = {
        "R1": ("ring", (0.0, 0.0), 0.0, "ring centre, yaw kept (struck from behind, rolls away)"),
        "R2": ("ring", (0.0, 130.0), 0.0, "1.0 m inside the side-0 ropes, facing them, yaw kept"),
        "R3": ("ring", (110.0, 110.0), 45.0 - tb, "1.2 m from both ropes of the +X+Z corner, roll aimed at the post"),
        "R4": ("ring", (-100.0, 170.0), 90.0 - tb, "0.6 m inside the side-0 ropes, roll parallel to them"),
        "F1": ("floor", (-405.0, 0.0), -90.0 - tb, "floor midway between the -X skirt and barricade, roll at the barricade"),
        "F2": ("floor", (-430.0, 0.0), 90.0 - tb, "floor 1.5 m outside the -X skirt, roll back at the skirt"),
        "F3": ("floor", (430.0, 180.0), c.bearing(330 - 430, 330 - 180) - tb, "floor beside the +X+Z steps, roll at them"),
    }
    # Render direction (engine xz, camera side): R2/R4 from inside the ring looking out at the ropes, R3 from
    # the +X-Z side (side-0 ropes behind the body), F1/F2 from the +Z side, F3 from outside the steps.
    views = {"R1": (-0.85, 0.53), "R2": (0.85, -0.53), "R3": (0.71, -0.71), "R4": (0.0, -1.0), "F1": (0.0, 1.0),
             "F2": (0.0, 1.0), "F3": (0.83, 0.55)}
    walls = c.sim_walls()
    out = {}
    for key, (surface, p0, yaw, label) in rows.items():
        s = roll.simulate(np.array([p0]), np.array([yaw]), surface)
        raw = roll.simulate(np.array([p0]), np.array([yaw]), surface, push=False)
        idx = np.flatnonzero(s["touched"][0] | s["stand_touched"][0])
        hit = [s["names"][i] for i in idx]
        pool = walls["floor"] if surface == "floor" else walls["ring"]
        lines = [{"name": s["names"][i], "a": pool[i]["a"], "b": pool[i]["b"], "normal": pool[i]["normal"],
                  "band_cm": [max(-1000.0, pool[i]["band"][0]), min(1000.0, pool[i]["band"][1])]}
                 for i in idx if i < len(pool)]
        out[key] = {"view_xz": views[key], "touched_wall_lines_cm": lines,
            "label": label, "surface": surface, "start_cm": [round(v, 1) for v in p0], "yaw_deg": round(c.wrap(yaw), 2),
            "end_yaw_deg": round(c.wrap(yaw + roll.turn), 2), "base_y_m": (FLOOR_BASE if surface == "floor" else RING_BASE) / 100,
            "positions_cm": c.r(s["path"][:, 0], 1),
            "push_cm_per_update": c.r(s["push"][:, 0], 1),
            "total_push_cm": round(float(s["push"][:, 0].sum()), 1),
            "stand_48_push_cm": round(float(s["stand_push"][0]), 1),
            "stand_48_position_cm": c.r(s["end"][0], 1),
            "walls_touched": hit,
            "end_cm": c.r(s["path"][-1, 0], 1), "unpushed_end_cm": c.r(raw["path"][-1, 0], 1),
            "travel_cm": round(float(np.hypot(*(s["path"][-1, 0] - np.array(p0)))), 1),
        }
    return out


# ---------------------------------------------------------------------------------------------- Blender inputs
def local_mesh(fid: int, root_motion: bool) -> np.ndarray:
    V = c.clip_vertices(fid).astype(float)
    if root_motion:
        Pc = c.P(fid).astype(float)
        d = Pc[:, 0, [0, 2]] - Pc[0, 0, [0, 2]]
        V[:, :, 0] -= d[:, None, 0]
        V[:, :, 2] -= d[:, None, 1]
    return V


def seam_frames() -> dict:
    """Per source label the frame whose keep-yaw world distance to 11887 frame 0 is the median of that source."""
    C0 = c.P(FID, 0).astype(float)
    out = {}
    for label, files in c.SOURCES.items():
        rows = []
        for sf in files:
            Ps = c.P(sf).astype(float)
            rm = ms.ROOT_MOTION.get(sf, False)
            for k in range(len(Ps)):
                rows.append((c.world_dist(C0, ms.local_pose(Ps, k, rm)), sf, k))
        rows.sort()
        d, sf, k = rows[len(rows) // 2]
        out[label] = {"file": sf, "frame": k, "keep_yaw_cm": round(d, 2), "root_motion": ms.ROOT_MOTION.get(sf, False)}
    return out


def main():
    work = Path(sys.argv[1])
    roll = Roll()
    prep = {"clip": FID, "engine_end_turn_deg": round(roll.turn, 2), "intended_travel_cm": round(intended(roll), 1),
            "travel_bearing_deg": round(c.bearing(*roll.root[-1]), 1)}
    prep["ring_sweep"] = ring_sweep(roll)
    prep["rope_clearance"] = clearance(roll)
    prep["wall_sphere_radius"] = sphere_radius(roll)
    prep["floor_sweep"] = floor_sweep(roll)
    prep["setups"] = setups(roll)
    prep["seam_frames"] = seam_frames()

    arrays = {}
    tris = c.decode(FID)["mesh"]["tris"].astype(np.int32)
    vj = c.vertex_joint(FID)
    arrays["tris"], arrays["vj"] = tris, vj
    arrays["roll_local"] = local_mesh(FID, True).astype(np.float32)
    arrays["roll_clip"] = c.clip_vertices(FID)
    arrays["cmp_15320_clip"] = c.clip_vertices(15320)
    arrays["cmp_15320_local_last"] = local_mesh(15320, True)[-1].astype(np.float32)
    arrays["dodge_12105_clip"] = c.clip_vertices(12105)
    for label, sf in prep["seam_frames"].items():
        key = f"src_{sf['file']}_{sf['frame']}"
        arrays[key] = local_mesh(sf["file"], sf["root_motion"])[sf["frame"]].astype(np.float32)
        sf["array"] = key
    for label, ref in c.DESTINATIONS.items():
        arrays[f"dst_{ref}"] = c.clip_vertices(ref)[0]
    for fid in (11887, 15320, 15321, 12105, 12556, 12562, 12543, 12544, 12519, 11737):
        if not np.array_equal(c.decode(fid)["mesh"]["tris"], tris):
            raise SystemExit(f"{fid}: reference mesh topology differs from 11887")
    groups = {}
    prep["prop_meshes"] = []
    for i, (name, p) in enumerate(sorted(c.props().items())):
        groups.setdefault(c.prop_group(name), []).append(p)
        arrays[f"pm{i}_v"], arrays[f"pm{i}_t"] = p["verts"].astype(np.float32), p["tris"].astype(np.int32)
        prep["prop_meshes"].append({"name": name, "group": c.prop_group(name), "centroid_m": c.r(p["verts"].mean(0), 3)})
    prep["prop_groups"] = {}
    for g, items in sorted(groups.items()):
        vs, ts, base = [], [], 0
        for p in items:
            vs.append(p["verts"])
            ts.append(p["tris"] + base)
            base += len(p["verts"])
        V = np.concatenate(vs).astype(np.float32)
        prep["prop_groups"][g] = {"meshes": len(items), "verts": int(len(V)),
                                  "min_m": c.r(V.min(0), 3), "max_m": c.r(V.max(0), 3)}
    np.savez_compressed(work / "inputs.npz", **arrays)
    c.write_json(work / "prepare.json", prep)
    rs, fs = prep["ring_sweep"], prep["floor_sweep"]
    print(f"prepare: ring runs {rs['runs']} pushed {rs['pushed_fraction']}, push {rs['push_cm_when_pushed']}; "
          f"floor valid {fs['valid_runs']} pushed {fs['pushed_fraction']}; clearance "
          f"{ {k: v['clear_from_cm'] for k, v in prep['rope_clearance']['by_heading_deg'].items()} }")
    for k, v in prep["setups"].items():
        print(f"  {k}: push {v['total_push_cm']} cm (+48 {v['stand_48_push_cm']}), travel {v['travel_cm']} cm, "
              f"walls {v['walls_touched']}")


if __name__ == "__main__":
    main()
