"""Blender 5.0.1 headless harness for the continuity & mat-gaps packet (factory startup, nothing saved, no GLB read
through Blender's importer; bodies arrive as numpy vertex arrays from the packet's own decoders).

    /opt/blender/blender -b --factory-startup --python blender_tool.py -- study <mat_meshes.npz> <mat_meshes.json> \\
        <mat_gaps.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- render <tiles.npz> <tiles.json> <raw_dir>

* study: BVH placement search for the four ground-drag groups (12326-12357). For each candidate receiver placement
  (receiver root relative to the actor root, actor-local metres, aligned yaw) it counts, over every loop sample, the
  core-to-core overlapping face pairs (pelvis, lower abdomen, upper body, neck, head, upper legs) and whether the
  actor's gripping hand is within 2 cm of the gripped receiver limb (BVH nearest point), then repeats the checks
  over the entry and let-go at the chosen placement. Everything is computed in the background build and written
  to JSON.
* render: Workbench tiles (object colours, studio light, outlines) for the three contact sheets; one orthographic
  camera per frame group. Engine coordinates (metres, +Y up) map to Blender as (x, y, z) -> (x, -z, y).

Rules: uses only a new scene "VPG Continuity Mat Gaps Review" in a factory-startup session and never saves.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Continuity Mat Gaps Review"


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def qyaw_rotate(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    # rotate(v, yaw) of src/game/combat/geometry.ts: right-handed about +Y
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


# ----------------------------------------------------------------------------- study

def bvh(verts, tris):
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in verts], [tuple(map(int, t)) for t in tris],
                                all_triangles=True)


def study(npz_path, meta_path, gaps_path, out_path):
    import time
    t0 = time.time()
    data = np.load(npz_path)
    meta = json.load(open(meta_path))
    gaps = json.load(open(gaps_path))
    tris = data["tris"]
    fj = data["face_joint"]
    joints = meta["joints"]
    core = set(meta["core"])
    hands = set(meta["hands"])
    core_t = tris[np.isin(fj, list(core))]
    hand_t = tris[np.isin(fj, list(hands))]
    out = {"blender": bpy.app.version_string, "groups": []}
    for g in gaps["drag"]["groups"]:
        base = int(g["identity"][0]["file"])
        fit = g["grip_single_hand"]
        limb = joints.index(fit["limb"])
        hand = joints.index(fit["hand"])
        hand_side = "left" if fit["hand"].startswith("left") else "right"
        grip_hand_joints = [joints.index(f"{hand_side}-hand"), joints.index(f"{hand_side}-fingers")]
        grip_hand_t = tris[np.isin(fj, grip_hand_joints)]
        limb_t = tris[fj == limb]
        yaw = 180.0 if abs(abs(fit["yaw_deg"]) - 180) < 45 else 0.0
        fx, _, fz = fit["t_m"]

        def check(step_a, step_r, x, z, frames=None, detail=False):
            A, R = data[f"v{step_a}"], data[f"v{step_r}"]
            n = min(len(A), len(R))
            frames = range(n) if frames is None else frames
            core_frames, grip_frames, max_pairs, rows = 0, 0, 0, []
            for f in frames:
                rv = qyaw_rotate(R[f], yaw) + np.array([x, 0.0, z])
                a_core, r_core = bvh(A[f], core_t), bvh(rv, core_t)
                pairs = len(a_core.overlap(r_core))
                r_limb = bvh(rv, limb_t)
                hv = np.unique(grip_hand_t.ravel())
                dmin = min(r_limb.find_nearest(mathutils.Vector(map(float, A[f][i])))[3] for i in hv)
                touching = len(bvh(A[f], grip_hand_t).overlap(r_limb)) > 0
                grip = touching or dmin < 0.02
                core_frames += pairs > 0
                grip_frames += grip
                max_pairs = max(max_pairs, pairs)
                if detail:
                    rows.append({"frame": f, "core_pairs": pairs, "grip": bool(grip), "hand_limb_min_cm": round(dmin * 100, 2)})
            return {"frames": len(list(frames)) if not isinstance(frames, range) else len(frames),
                    "core_overlap_frames": core_frames, "max_core_pairs": max_pairs, "grip_frames": grip_frames,
                    **({"per_frame": rows} if detail else {})}

        grid = []
        for ix in np.arange(-0.15, 0.1501, 0.025):
            for iz in np.arange(-0.25, 0.2501, 0.025):
                x, z = round(fx + ix, 4), round(fz + iz, 4)
                r = check(base + 2, base + 3, x, z)
                grid.append({"x": x, "z": z, **r})
        n_loop = grid[0]["frames"]
        valid = [c for c in grid if c["grip_frames"] == n_loop and c["core_overlap_frames"] == 0]
        if valid:
            cx = float(np.mean([c["x"] for c in valid]))
            cz = float(np.mean([c["z"] for c in valid]))
            # the valid placement nearest the rigid-grip fit keeps the authored hold geometry
            chosen = min(valid, key=lambda c: (c["x"] - fx) ** 2 + (c["z"] - fz) ** 2)
        else:
            chosen = max(grid, key=lambda c: (c["grip_frames"] - 5 * c["core_overlap_frames"]))
        x, z = chosen["x"], chosen["z"]
        steps = {name: check(base + off, base + off + 1, x, z, detail=True)
                 for name, off in (("entry", 0), ("loop", 2), ("letgo", 4))}
        fit_check = check(base + 2, base + 3, round(fx, 4), round(fz, 4))
        out["groups"].append({
            "group": g["group"], "aligned_yaw_deg": yaw, "grip_hand": fit["hand"], "gripped_limb": fit["limb"],
            "fit_t_m": fit["t_m"], "fit_at_aligned_yaw": fit_check,
            "grid_step_m": 0.025, "grid_x": [round(fx - 0.15, 3), round(fx + 0.15, 3)], "grid_z": [round(fz - 0.25, 3), round(fz + 0.25, 3)],
            "valid_count": len(valid), "grid_count": len(grid),
            "valid_x_range": [min(c["x"] for c in valid), max(c["x"] for c in valid)] if valid else None,
            "valid_z_range": [min(c["z"] for c in valid), max(c["z"] for c in valid)] if valid else None,
            "valid_centroid": [round(cx, 3), round(cz, 3)] if valid else None,
            "chosen_rule": "valid placement (grip on every loop sample, no core overlap) nearest the rigid-grip fit",
            "chosen": {"x": x, "z": z}, "steps_at_chosen": steps,
            "grid": [[c["x"], c["z"], c["grip_frames"], c["core_overlap_frames"], c["max_core_pairs"]] for c in grid],
        })
        print(f"{g['group']}: valid {len(valid)}/{len(grid)} chosen ({x}, {z}) {time.time() - t0:.1f}s", flush=True)
    json.dump(out, open(out_path, "w"), indent=1)


# ----------------------------------------------------------------------------- render

def mesh_obj(sc, name, verts_eng, tris, color, wire=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(eng2bl(verts_eng).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.color = color
    sc.collection.objects.link(obj)
    if wire:
        mod = obj.modifiers.new("wire", "WIREFRAME")
        mod.thickness, mod.use_replace = 0.004, True
    return obj


def box(sc, name, lo, hi, color):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]])
    f = [(4, 5, 6), (4, 6, 7), (0, 2, 1), (0, 3, 2), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6),
         (3, 0, 4), (3, 4, 7)]
    return mesh_obj(sc, name, v, f, color)


VIEW_DIRS = {"side": (1.0, 0.0, 0.0), "front": (0.0, 0.0, 1.0), "front34": (0.75, 0.5, 1.0), "back34": (-0.75, 0.5, -1.0),
             "top": (0.0, 1.0, 0.0001), "left34": (-1.0, 0.55, 0.6)}


def render(npz_path, spec_path, raw_dir):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    sc = bpy.data.scenes.new(SCENE)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_object_outline = True
    sc.display.shading.show_cavity = False
    sc.render.resolution_x = spec.get("width", 360)
    sc.render.resolution_y = spec.get("height", 360)
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.world = bpy.data.worlds.new("vpg_world")
    sc.world.color = (0.96, 0.96, 0.97)
    cam = bpy.data.objects.new("vpg_cam", bpy.data.cameras.new("vpg_cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.clip_end = 200
    sc.camera = cam
    os.makedirs(raw_dir, exist_ok=True)
    tris_cache = {k: data[k] for k in data.files if k.startswith("tris")}
    groups = {}
    for tile in spec["tiles"]:
        groups.setdefault(tile["group"], []).append(tile)
    manifest = []
    for gname, tiles in groups.items():
        allv = np.concatenate([data[b["key"]] for t in tiles for b in t["bodies"]])
        lo, hi = allv.min(0), allv.max(0)
        lo[1] = min(lo[1], tiles[0].get("floor", 0.0))
        pad = spec.get("pad", 0.25)
        centre = (lo + hi) / 2
        view = tiles[0]["view"]
        d = np.asarray(tiles[0]["view_dir"] if view == "custom" else VIEW_DIRS[view], float)
        d /= np.linalg.norm(d)
        up = np.array([0, 1.0, 0]) if view != "top" else np.array([0, 0, -1.0])
        if view == "top" and tiles[0].get("top_up"):
            up = np.asarray(tiles[0]["top_up"], float)
        right = np.cross(up, d)
        right /= np.linalg.norm(right)
        up2 = np.cross(d, right)
        corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
        cam.data.ortho_scale = max(np.ptp(corners @ right), np.ptp(corners @ up2)) * 1.08 + pad
        cam.location = mathutils.Vector(eng2bl(centre + d * 30).tolist())
        # camera local X = screen right, Y = screen up, Z = towards the camera (all mapped into Blender space)
        basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
        cam.rotation_euler = basis.to_euler()
        for tile in tiles:
            objs = []
            m = spec.get("mat_margin", 0.45)
            objs.append(box(sc, "mat", (lo[0] - m, tile.get("floor", 0.0) - 0.02, lo[2] - m),
                            (hi[0] + m, tile.get("floor", 0.0), hi[2] + m), (0.82, 0.83, 0.86, 1.0)))
            for k, (a, b, col) in enumerate(tile.get("boxes", [])):
                objs.append(box(sc, f"box{k}", a, b, col))
            for k, b in enumerate(tile["bodies"]):
                objs.append(mesh_obj(sc, f"b{k}", data[b["key"]], tris_cache[b.get("tris", "tris")], b["color"], b.get("wire", False)))
            path = os.path.join(raw_dir, f"{spec['sheet']}_{tile['id']}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True, scene=sc.name)
            manifest.append({"id": tile["id"], "file": os.path.basename(path)})
            for o in objs:
                me = o.data
                bpy.data.objects.remove(o, do_unlink=True)
                bpy.data.meshes.remove(me)
    json.dump(manifest, open(os.path.join(raw_dir, f"{spec['sheet']}_manifest.json"), "w"), indent=1)
    print(f"rendered {len(manifest)} tiles for {spec['sheet']}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not argv:
        return
    if argv[0] == "study":
        study(*argv[1:5])
    elif argv[0] == "render":
        render(*argv[1:4])


main()
