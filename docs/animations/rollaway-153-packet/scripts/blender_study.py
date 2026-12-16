"""Blender 5.0.1 headless BVH study and Workbench tiles for the state-153 roll-away packet.

    /opt/blender/blender -b --factory-startup --python-exit-code 1 --python blender_study.py -- <work_dir>

Reads <work_dir>/prepare.json and inputs.npz (measure.py). Creates only the new scene "VPG Rollaway 153 Review",
saves no .blend, imports no repository Python module (so no __pycache__ is written), and writes <work_dir>/study.json
plus PNG tiles and manifests in <work_dir>/raw/.

Engine metres (+Y up) map to Blender as (x, y, z) -> (x, -z, y). Bodies are each animation GLB's own reference skinned
mesh (698 vertices) at the baked sample the engine draws, placed by the instance (yaw about +Y, then offset). Ring
props are ring-standard.glb meshes after the B2 match wrapper; floor obstacles are 4 cm slabs on the combat floor walls
(skirt 0.90 m, steps 0.60 m, barricade and announce table 1.00 m high).

Per scenario update: BVHTree.overlap of the body against each prop group, the nearest body-vertex distance to each
group (BVHTree.find_nearest), the deepest vertex inside the visual platform box (|x|, |z| < 2.80 m, y < 0.90 m) and
the deepest vertex below the arena floor (y < 0). Per clip (clip frame, mat at y = 0): the deepest vertex below the
mat and the samples where it happens.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Rollaway 153 Review"
EDGE, MAT = 2.80, 0.90


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons(np.asarray(verts, float).tolist(), np.asarray(tris).tolist(), all_triangles=True)


def world(data, b):
    return rot_y(data[f"v{b['fid']}"][b["s"]], b["yaw"]) + np.asarray(b["off"], float)


class Props:
    def __init__(self, data, groups):
        def merge(keys, prefix="prop"):
            vs, ts, base = [], [], 0
            for nm in keys:
                v, t = data[f"{prefix}_{nm}"], data[f"{prefix}tris_{nm}"]
                vs.append(v)
                ts.append(t + base)
                base += len(v)
            return np.concatenate(vs), np.concatenate(ts)
        names = sorted(groups)
        self.meshes = {
            "platform": merge([n for n in names if groups[n] == "ring_platform"]),
            "ropes": merge([n for n in names if n.startswith("rope-")]),
            "bottom_ropes": merge([n for n in names if n.startswith("rope-") and n.endswith("-bottom")]),
            "posts": merge([n for n in names if n.startswith("ring-post-")]),
            "turnbuckles": merge([n for n in names if n.startswith("turnbuckle-")]),
            "skirt": merge(["skirt"], "floor"),
            "steps": merge(["steps"], "floor"),
            "barricade": merge(["barricade", "announceTable"], "floor"),
        }
        self.trees = {k: bvh(*m) for k, m in self.meshes.items()}


def depths(W):
    inside = (np.abs(W[:, 0]) < EDGE) & (np.abs(W[:, 2]) < EDGE) & (W[:, 1] < MAT)
    plat = 0.0
    if inside.any():
        V = W[inside]
        plat = float(np.minimum(np.minimum(EDGE - np.abs(V[:, 0]), EDGE - np.abs(V[:, 2])), MAT - V[:, 1]).max())
    return plat, float(max(0.0, -W[:, 1].min()))


def study(prep, data, props):
    out = {}
    for key, frames in prep["scenarios"].items():
        tris = data[f"tris{frames[0]['fid']}"]
        hits = {g: [] for g in props.trees}
        near = {g: math.inf for g in props.trees}
        plat, floor = [], []
        for u, b in enumerate(frames):
            W = world(data, b)
            T = bvh(W, data[f"tris{b['fid']}"])
            for g, PT in props.trees.items():
                if T.overlap(PT):
                    hits[g].append(u)
                for v in W[::3]:
                    loc, _n, _i, dist = PT.find_nearest(mathutils.Vector(v.tolist()), 1.5)
                    if loc is not None and dist < near[g]:
                        near[g] = dist
            p_, f_ = depths(W)
            plat.append(p_)
            floor.append(f_)
        out[key] = {"updates": len(frames) - 1,
                    "overlap_updates": {g: v for g, v in hits.items() if v},
                    "min_vertex_distance_cm": {g: (round(d * 100, 1) if d != math.inf else None) for g, d in near.items()},
                    "max_platform_penetration_cm": round(max(plat) * 100, 1),
                    "platform_penetration_updates": [u for u, d in enumerate(plat) if d > 0.005],
                    "max_floor_penetration_cm": round(max(floor) * 100, 1)}
        print(f"  {key}: overlaps {{{', '.join(f'{g}: {len(v)}' for g, v in hits.items() if v)}}} "
              f"platform {out[key]['max_platform_penetration_cm']} cm floor {out[key]['max_floor_penetration_cm']} cm",
              flush=True)
        del tris
    return out


def clip_floor(prep, data):
    out = {}
    for fid in prep["inputs"]["clips"]:
        V = data[f"v{fid}"]
        lows = V[:, :, 1].min(1)
        out[str(fid)] = {"deepest_below_mat_cm": round(float(max(0.0, -lows.min())) * 100, 1),
                         "samples_below_mat_0_5cm": [int(s) for s in np.nonzero(lows < -0.005)[0]],
                         "lowest_vertex_by_sample_cm": [round(float(x) * 100, 1) for x in lows]}
    return out


# ----------------------------------------------------------------------------- rendering
def mesh_obj(sc, name, verts, tris, color):
    me = bpy.data.meshes.new(name)
    me.from_pydata(eng2bl(verts).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.color = color
    sc.collection.objects.link(obj)
    return obj


def remove(objs):
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.meshes.remove(me)


PROP_COLORS = {"platform": (0.70, 0.76, 0.86, 1.0), "ropes": (0.85, 0.15, 0.15, 1.0), "posts": (0.25, 0.25, 0.28, 1.0),
               "turnbuckles": (0.20, 0.30, 0.65, 1.0), "skirt": (0.35, 0.35, 0.40, 1.0),
               "steps": (0.55, 0.40, 0.25, 1.0), "barricade": (0.25, 0.55, 0.30, 1.0)}
VIEWS = {"axis": [0.0, 0.18, 1.0], "top": [0.0, 1.0, 0.0001], "three_quarter": [1.0, 0.8, 1.0],
         "side": [1.0, 0.15, 0.0]}


def frame_camera(cam, pts, view):
    d = np.asarray(VIEWS[view], float)
    d /= np.linalg.norm(d)
    right = np.cross([0, 1.0, 0], d)
    right /= np.linalg.norm(right)
    up2 = np.cross(d, right)
    lo, hi = pts.min(0), pts.max(0)
    corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
    cam.data.ortho_scale = max(np.ptp(corners @ right), np.ptp(corners @ up2), 0.8) * 1.08
    centre = (lo + hi) / 2
    cam.location = mathutils.Vector(eng2bl(centre + d * 40).tolist())
    basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
    cam.rotation_euler = basis.to_euler()


def render_rows(sc, cam, data, props, rows, raw, sheet, prop_keys=(), floor_y=None):
    manifest = []
    for row in rows:
        allv = []
        for t in row["tiles"]:
            for b in t["bodies"]:
                allv.append(world(data, b))
        allv = np.concatenate(allv)
        statics = [mesh_obj(sc, f"prop_{k}", *props.meshes[k], PROP_COLORS[k]) for k in row.get("props", prop_keys)]
        fy = row.get("floor_y", floor_y)
        if fy is not None:
            v = np.array([[-9, fy - 0.01, -9], [9, fy - 0.01, -9], [9, fy - 0.01, 9], [-9, fy - 0.01, 9]])
            statics.append(mesh_obj(sc, "floor", v, [(0, 2, 1), (0, 3, 2)], (0.88, 0.88, 0.90, 1.0)))
        for ti, tile in enumerate(row["tiles"]):
            pts = allv if row.get("shared_frame", True) else np.concatenate([world(data, b) for b in tile["bodies"]])
            if row.get("pad"):
                pts = np.concatenate([pts, (pts.min(0) - row["pad"])[None], (pts.max(0) + row["pad"])[None]])
            frame_camera(cam, pts, tile["view"])
            objs = [mesh_obj(sc, f"b{k}", world(data, b), data[f"tris{b['fid']}"], tuple(b["color"]))
                    for k, b in enumerate(tile["bodies"])]
            path = os.path.join(raw, f"{sheet}_{row['id']}_{ti}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True, scene=sc.name)
            manifest.append({"row": row["id"], "file": os.path.basename(path), "title": tile["title"]})
            remove(objs)
        remove(statics)
    json.dump(manifest, open(os.path.join(raw, f"{sheet}_manifest.json"), "w"), indent=1)
    print(f"rendered {len(manifest)} tiles for {sheet}", flush=True)


def arena_rows(prep):
    rows = []
    for i, (key, frames) in enumerate(prep["scenarios"].items()):
        n = len(frames)
        ghosts = [dict(b, color=[0.80, 0.80, 0.82, 1.0]) for b in frames[::4]]
        keys = sorted({0, n // 4, n // 2, (3 * n) // 4, n - 1})
        tiles = [{"title": "top: path every 4 updates", "view": "top",
                  "bodies": ghosts + [dict(frames[0], color=[1.0, 0.45, 0.30, 1.0]),
                                      dict(frames[-1], color=[0.30, 0.55, 1.0, 1.0])]}]
        for k in keys[:4]:
            tiles.append({"title": f"u{k} {frames[k]['fid']} s{frames[k]['s']}", "view": "three_quarter",
                          "bodies": [frames[k]]})
        meta = prep["scenario_meta"][key]
        floor = meta["surface_m"] == 0.0 and not meta["transit"]
        props = ["skirt", "steps", "barricade", "posts", "platform"] if floor else \
            ["platform", "ropes", "posts", "turnbuckles", "skirt", "steps"]
        rows.append({"id": f"sc{i:02d}", "tiles": tiles, "props": props, "floor_y": 0.0, "pad": 0.6})
    return rows


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    work = argv[0]
    prep = json.load(open(os.path.join(work, "prepare.json")))
    data = np.load(os.path.join(work, "inputs.npz"))
    props = Props(data, prep["inputs"]["prop_groups"])
    res = {"blender": bpy.app.version_string, "scene": SCENE, "clip_floor": clip_floor(prep, data)}
    res["scenarios"] = study(prep, data, props)
    json.dump(res, open(os.path.join(work, "study.json"), "w"), indent=1)

    sc = bpy.data.scenes.new(SCENE)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_object_outline = True
    sc.render.resolution_x = sc.render.resolution_y = 240
    sc.render.image_settings.file_format = "PNG"
    sc.world = bpy.data.worlds.new("vpg_world")
    sc.world.color = (0.96, 0.96, 0.97)
    cam = bpy.data.objects.new("vpg_cam", bpy.data.cameras.new("vpg_cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.clip_end = 200
    sc.camera = cam
    raw = os.path.join(work, "raw")
    os.makedirs(raw, exist_ok=True)
    fam = [dict(r, floor_y=0.0) for r in prep["rows"]["family"]]
    render_rows(sc, cam, data, props, fam, raw, "family")
    chains = []
    for r in prep["rows"]["chains"]:
        tiles = r["tiles"] + [{"title": "top: every 3rd update", "view": "top", "bodies": r["trail"]}]
        chains.append(dict(r, tiles=tiles, floor_y=0.0))
    render_rows(sc, cam, data, props, chains, raw, "chains")
    seams = [dict(r, floor_y=0.0 if r["group"] != "rollout_exits" else -0.9) for r in prep["rows"]["seams"]]
    render_rows(sc, cam, data, props, seams, raw, "seams")
    render_rows(sc, cam, data, props, arena_rows(prep), raw, "arena")


main()
