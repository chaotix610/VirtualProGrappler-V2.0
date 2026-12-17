"""Blender 5.0.1 headless harness for the continuation-seam / ground-reversal packet (factory startup, nothing saved, no
GLB read through Blender's importer, no MCP socket; bodies arrive as numpy vertex arrays skinned by the Python stages
from each animation GLB's own reference mesh).

    /opt/blender/blender -b --factory-startup --python blender_tool.py -- sweep  <spec.npz> <spec.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- render <spec.npz> <spec.json> <raw_dir>

* sweep: placement grid. For every candidate [yaw, tx, tz] and sample the receiver mesh is turned by yaw about +Y and
  moved by (tx, 0, tz) in the actor frame. Per sample it reports
    pairs   mathutils BVHTree.overlap triangle pairs,
    torso   pairs whose triangles are both skinned to pelvis/abdomen/upper body/neck/head,
    depth   deepest receiver torso vertex inside the actor's torso (cm, 0 when none; see inside()),
    gaps    per probe group (the actor's hands or feet) the distance from its nearest vertex to the receiver's
            surface (cm).
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group. Engine
  coordinates (metres, +Y up) map to Blender as (x, y, z) -> (x, -z, y).

Rules: uses only a new scene "VPG Continuation Seams" in a factory-startup session and never saves. Render path adapted
from docs/animations/giant159-kc-followup-packet/scripts/blender_tool.py.
"""
import json
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Continuation Seams"
TORSO = (0, 1, 2, 3, 4)


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def tree(verts, tris):
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in verts], [tuple(map(int, t)) for t in tris],
                                all_triangles=True)


def nearest(t, p):
    hit, _, _, dist = t.find_nearest(mathutils.Vector(p))
    return 9.0 if hit is None else dist


RAYS = [mathutils.Vector(v).normalized() for v in ((1, .03, .07), (-1, .05, -.02), (.04, 1, .06), (.05, -1, .03),
                                                  (.02, .06, 1), (-.07, .02, -1))]


def inside(t, p):
    """Point in a body made of overlapping, partly open shells: along each of six rays the exits minus the entries are
    positive inside; a majority decides."""
    votes = 0
    for d in RAYS:
        o, net = mathutils.Vector(p), 0
        for _ in range(24):
            hit, normal, _, dist = t.ray_cast(o, d)
            if hit is None:
                break
            net += 1 if normal.dot(d) > 0 else -1
            o = hit + d * 1e-5
        votes += net > 0
    return votes >= 4


def sweep(npz_path, spec_path, out_path):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    groups = spec["groups"]
    ta, tr, ja, jr = data["trisA"], data["trisR"], data["trisA_joint"], data["trisR_joint"]
    torso_a, torso_r = np.isin(ja, TORSO), np.isin(jr, TORSO)
    verts_r_torso = np.unique(tr[torso_r])[::2]
    probe = [np.unique(ta[np.isin(ja, g)]) for _, g in groups]
    samples = spec["samples"]
    full = {s: tree(data[f"A{s}"], ta) for s in samples}
    core = {s: tree(data[f"A{s}"], ta[torso_a]) for s in samples}
    rtree = {s: tree(data[f"R{s}"], tr) for s in samples}
    rows = []
    for yaw, tx, tz in spec["candidates"]:
        h = np.radians(yaw)
        co, si = np.cos(h), np.sin(h)
        per = []
        for s in samples:
            R = np.asarray(data[f"R{s}"], float)
            X = np.stack([R[:, 0] * co + R[:, 2] * si + tx, R[:, 1], -R[:, 0] * si + R[:, 2] * co + tz], -1)
            pairs = full[s].overlap(tree(X, tr))
            torso = sum(1 for i, j in pairs if torso_a[i] and torso_r[j])
            depth = 0.0
            if torso:
                depth = max((nearest(core[s], X[v]) for v in verts_r_torso if inside(core[s], X[v])), default=0.0)
            # Probe vertices go into the receiver's frame, so the receiver tree is built once per sample.
            gaps = []
            A = np.asarray(data[f"A{s}"], float)
            for idx in probe:
                Q = A[idx] - np.array([tx, 0.0, tz])
                Q = np.stack([Q[:, 0] * co - Q[:, 2] * si, Q[:, 1], Q[:, 0] * si + Q[:, 2] * co], -1)
                gaps.append(round(min(nearest(rtree[s], q) for q in Q) * 100, 2))
            per.append([len(pairs), torso, round(depth * 100, 2), gaps])
        rows.append([round(float(yaw), 3), round(float(tx), 4), round(float(tz), 4), per])
    json.dump({"blender": bpy.app.version_string, "samples": samples, "groups": [n for n, _ in groups],
               "columns": ["pairs", "torso", "depth_cm", "gaps_cm"], "rows": rows}, open(out_path, "w"))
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
    {"sweep": sweep, "render": render}[argv[0]](*argv[1:4])


main()
