"""Blender 5.0.1 headless harness for the giant-159 / kick-catch follow-up packet (factory startup, nothing saved, no
GLB read through Blender's importer, no MCP socket; bodies arrive as numpy vertex arrays skinned by the Python stages
from each animation GLB's own reference mesh).

    /opt/blender/blender -b --factory-startup --python blender_tool.py -- overlap <spec.npz> <spec.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- sweep   <spec.npz> <spec.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- render  <spec.npz> <spec.json> <raw_dir>

* overlap: for every tile, mathutils BVHTree.overlap between the first two bodies (actor first). Each intersecting
  triangle pair is classified by the joints its triangles are skinned to (rigid skinning, one joint per vertex):
  "torso" = pelvis/lower abdomen/upper body/neck/head on both bodies (the kick-catch packet's torso class), "other"
  = everything else (limbs, grips, legs). Also each body's lowest vertex.
* sweep: whole-move placement grid. For every candidate [yaw, tx, tz] and every listed sample the receiver mesh is
  turned by yaw about +Y and moved by (tx, 0, tz) in the actor frame (PairedMoves placement); BVHTree.overlap counts
  [all pairs, torso pairs] per sample.
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group. Engine
  coordinates (metres, +Y up) map to Blender as (x, y, z) -> (x, -z, y).

Rules: uses only a new scene "VPG Giant159 KC Review" in a factory-startup session and never saves. Render path
adapted from docs/animations/kick-catch-packet/scripts/blender_tool.py.
"""
import json
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Giant159 KC Review"
TORSO = {0, 1, 2, 3, 4}


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in verts], [tuple(map(int, t)) for t in tris],
                                all_triangles=True)


def classify(pairs, ja, jr):
    torso = 0
    parts = {}
    for i, j in pairs:
        a, b = int(ja[i]), int(jr[j])
        if a in TORSO and b in TORSO:
            torso += 1
        key = f"{a}-{b}"
        parts[key] = parts.get(key, 0) + 1
    return torso, parts


def overlap(npz_path, spec_path, out_path):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    rows = []
    for tile in spec["tiles"]:
        b0, b1 = tile["bodies"][0], tile["bodies"][1]
        a, k = data[b0["key"]], data[b1["key"]]
        pairs = bvh(a, data[b0["tris"]]).overlap(bvh(k, data[b1["tris"]]))
        torso, parts = classify(pairs, data[b0["tris"] + "_joint"], data[b1["tris"] + "_joint"])
        rows.append({"tile": tile["id"], "title": tile["title"], "pairs": len(pairs), "torso": torso,
                     "by_joint_pair": dict(sorted(parts.items(), key=lambda kv: (-kv[1], kv[0]))[:6]),
                     "lowest_cm": [round(float(a[:, 1].min() * 100), 2), round(float(k[:, 1].min() * 100), 2)]})
    json.dump({"blender": bpy.app.version_string, "tiles": rows}, open(out_path, "w"), indent=1)
    print(f"overlap: {len(rows)} tiles")


def sweep(npz_path, spec_path, out_path):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    ta, tr = data["trisA"], data["trisR"]
    ja, jr = data["trisA_joint"], data["trisR_joint"]
    samples = spec["samples"]
    trees = {s: bvh(data[f"A{s}"], ta) for s in samples}
    tl = [tuple(map(int, t)) for t in tr]
    torso_a, torso_r = np.isin(ja, list(TORSO)), np.isin(jr, list(TORSO))
    ay = np.radians(spec.get("actor_yaw", 0.0))
    at = np.asarray(spec.get("actor_t", [0, 0, 0]), float)
    ca, sa = np.cos(ay), np.sin(ay)
    rows = []
    for yaw, tx, tz in spec["candidates"]:
        h = np.radians(yaw)
        c, s_ = np.cos(h), np.sin(h)
        per = []
        for s in samples:
            R = data[f"R{s}"]
            X = np.stack([R[:, 0] * c + R[:, 2] * s_ + tx, R[:, 1], -R[:, 0] * s_ + R[:, 2] * c + tz], -1)
            X = np.stack([X[:, 0] * ca + X[:, 2] * sa + at[0], X[:, 1] + at[1], -X[:, 0] * sa + X[:, 2] * ca + at[2]], -1)
            tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], tl, all_triangles=True)
            pairs = trees[s].overlap(tree)
            torso = sum(1 for i, j in pairs if torso_a[i] and torso_r[j])
            per.append([len(pairs), torso])
        rows.append([round(float(yaw), 3), round(float(tx), 4), round(float(tz), 4), per])
    json.dump({"blender": bpy.app.version_string, "samples": samples, "columns": ["pairs", "torso"], "rows": rows},
              open(out_path, "w"))
    print(f"sweep: {len(rows)} candidates x {len(samples)} samples")


def mesh_obj(sc, name, verts_eng, tris, color, wire=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(eng2bl(verts_eng).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.color = color
    sc.collection.objects.link(obj)
    if wire:
        mod = obj.modifiers.new("wire", "WIREFRAME")
        mod.thickness, mod.use_replace = 0.006, True
    return obj


def box(sc, name, lo, hi, color):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1],
                  [x0, y1, z1]])
    f = [(4, 5, 6), (4, 6, 7), (0, 2, 1), (0, 3, 2), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6),
         (3, 0, 4), (3, 4, 7)]
    return mesh_obj(sc, name, v, f, color)


def render(npz_path, spec_path, raw_dir):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    sc = bpy.data.scenes.new(SCENE)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_object_outline = True
    sc.display.shading.show_cavity = False
    sc.render.resolution_x = spec.get("width", 300)
    sc.render.resolution_y = spec.get("height", 300)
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
    groups = {}
    for tile in spec["tiles"]:
        groups.setdefault(tile["group"], []).append(tile)
    manifest = []
    for gname, tiles in groups.items():
        allv = np.concatenate([data[b["key"]] for t in tiles for b in t["bodies"]])
        lo, hi = allv.min(0), allv.max(0)
        lo[1] = min(lo[1], 0.0)
        pad = spec.get("pad", 0.2)
        centre = (lo + hi) / 2
        d = np.asarray(tiles[0]["view_dir"], float)
        d /= np.linalg.norm(d)
        up = np.array([0, 1.0, 0]) if abs(d[1]) < 0.95 else np.array([0, 0, 1.0])
        right = np.cross(up, d)
        right /= np.linalg.norm(right)
        up2 = np.cross(d, right)
        corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
        cam.data.ortho_scale = max(np.ptp(corners @ right), np.ptp(corners @ up2)) * 1.06 + pad
        cam.location = mathutils.Vector(eng2bl(centre + d * 30).tolist())
        basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
        cam.rotation_euler = basis.to_euler()
        for tile in tiles:
            objs = []
            m = spec.get("mat_margin", 0.3)
            objs.append(box(sc, "mat", (lo[0] - m, -0.02, lo[2] - m), (hi[0] + m, 0.0, hi[2] + m),
                            (0.82, 0.83, 0.86, 1.0)))
            for k, b in enumerate(tile["bodies"]):
                objs.append(mesh_obj(sc, f"b{k}", data[b["key"]], data[b["tris"]], b["color"], b.get("wire", False)))
            path = os.path.join(raw_dir, f"{spec['sheet']}_{tile['id']}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True, scene=sc.name)
            manifest.append({"id": tile["id"], "file": os.path.basename(path), "title": tile["title"]})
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
    {"overlap": overlap, "sweep": sweep, "render": render}[argv[0]](*argv[1:4])


main()
