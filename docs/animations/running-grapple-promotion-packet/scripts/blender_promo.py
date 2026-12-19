"""Blender 5.0.1 headless harness for the running-grapple promotion packet (factory startup, nothing saved, no MCP
socket, no network).

    /opt/blender/blender -b --factory-startup --python blender_promo.py -- hulls  <in.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_promo.py -- bvh    <jobs.npz> <jobs.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_promo.py -- render <spec.npz> <spec.json> <raw_dir>

* hulls: bmesh.ops.convex_hull over each rigid body part (19 joints) of steve_austin.glb and aki_man.glb in bind
  space. Returns the hull's vertex indices into the model's vertex list and its triangles, wound outward (checked
  against the hull centroid). A part moves rigidly with its joint, so one hull per part serves every pose.
* bvh: Blender's own mesh queries on the posed character meshes as an independent check of the numpy measures
  (rgp_common.py): per frame the mathutils BVHTree.overlap triangle pairs grouped as core / limb-on-core / other, and
  the exact nearer-hand gap to the receiver's surface (BVHTree.find_nearest over every hand and finger vertex).
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group, a grey
  mat slab at y = 0 and optional boxes (contact markers). The running-grapple packet's blender_tool.py render, with
  the same engine -> Blender axis map (x, y, z) -> (x, -z, y).
"""
import json
import math
import os
import sys

import bmesh
import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Running Grapple Promotion Review"
CORE = np.zeros(19, bool)
CORE[[0, 1, 2, 3, 4]] = True
LEG = np.zeros(19, bool)
LEG[[5, 6, 7, 12, 13, 14]] = True
HAND_JOINTS = (8, 9, 16, 17)


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


# ------------------------------------------------------------------------------------------------ hulls

def hulls(in_path, out_path):
    data = json.load(open(in_path))
    out = {}
    for name, model in data["models"].items():
        verts = np.asarray(model["verts"], float)
        joint = np.asarray(model["joint"], int)
        parts = {}
        for j in range(19):
            idx = np.flatnonzero(joint == j)
            bm = bmesh.new()
            for i in idx:
                bm.verts.new(mathutils.Vector(verts[i].tolist()))
            bm.verts.ensure_lookup_table()
            bmesh.ops.convex_hull(bm, input=list(bm.verts), use_existing_faces=False)
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
            bm.verts.index_update()
            used = sorted({v.index for f in bm.faces for v in f.verts})
            local = {v: k for k, v in enumerate(used)}
            pts = verts[idx[used]]
            centre = pts.mean(0)
            faces, flipped = [], 0
            for f in bm.faces:
                tri = [v.index for v in f.verts]
                a, b, d = verts[idx[tri[0]]], verts[idx[tri[1]]], verts[idx[tri[2]]]
                n = np.cross(b - a, d - a)
                if np.dot(n, centre - a) > 0:
                    tri = [tri[0], tri[2], tri[1]]
                    flipped += 1
                faces.append([local[t] for t in tri])
            parts[str(j)] = {"verts": [int(i) for i in idx[used]], "faces": faces, "part_vertices": int(len(idx)),
                             "flipped": flipped}
            bm.free()
        out[name] = parts
    json.dump({"blender": bpy.app.version_string, "models": out}, open(out_path, "w"))
    counts = {k: sum(len(p["faces"]) for p in v.values()) for k, v in out.items()}
    print("hulls: " + ", ".join(f"{k} {n} faces" for k, n in counts.items()))


# ------------------------------------------------------------------------------------------------ bvh

def bvh_tree(verts, tris):
    return BVHTree.FromPolygons(np.asarray(verts, float).tolist(), np.asarray(tris).tolist(), all_triangles=True)


def classify(pairs, ja, jr):
    if not pairs:
        return [0, 0, 0]
    arr = np.asarray(pairs)
    a, r = ja[arr[:, 1]], jr[arr[:, 0]]
    core = CORE[a] & CORE[r]
    leg = LEG[a] & CORE[r]
    return [int(core.sum()), int(leg.sum()), int((~(core | leg)).sum())]


def bvh(npz_path, json_path, out_path):
    data, jobs, out = np.load(npz_path), json.load(open(json_path))["jobs"], []
    for job in jobs:
        A, R = job["actor"], job["receiver"]
        va, vr = data[A["verts"]], data[R["verts"]]
        ta, tr, ja, jr = data[A["tris"]], data[R["tris"]], data[A["tri_joint"]], data[R["tri_joint"]]
        vj = data[A["vert_joint"]]
        hand = np.isin(vj, HAND_JOINTS)
        frames = []
        for i in range(len(va)):
            ra, rr = bvh_tree(va[i], ta), bvh_tree(vr[i], tr)
            near = min(rr.find_nearest(mathutils.Vector(v))[3] for v in va[i][hand].tolist())
            frames.append([*classify(rr.overlap(ra), ja, jr), round(near * 100, 2)])
        out.append({"id": job["id"], "frames": frames})  # per frame: [core, leg_on_core, other, nearer hand gap cm]
    json.dump({"blender": bpy.app.version_string, "jobs": out}, open(out_path, "w"))
    print(f"bvh: {len(out)} jobs")


# ------------------------------------------------------------------------------------------------ render

def mesh_obj(sc, name, verts_eng, tris, color):
    me = bpy.data.meshes.new(name)
    me.from_pydata(eng2bl(verts_eng).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.color = color
    sc.collection.objects.link(obj)
    return obj


def box(sc, name, lo, hi, color):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]])
    f = [(4, 5, 6), (4, 6, 7), (0, 2, 1), (0, 3, 2), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6),
         (3, 0, 4), (3, 4, 7)]
    return mesh_obj(sc, name, v, f, color)


def render(npz_path, spec_path, raw_dir):
    data, spec = np.load(npz_path), json.load(open(spec_path))
    sc = bpy.data.scenes.new(SCENE)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_object_outline = True
    sc.display.shading.show_cavity = False
    sc.render.resolution_x, sc.render.resolution_y = spec["width"], spec["height"]
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.world = bpy.data.worlds.new("vpg_world")
    sc.world.color = (0.96, 0.96, 0.97)
    cam = bpy.data.objects.new("vpg_cam", bpy.data.cameras.new("vpg_cam"))
    sc.collection.objects.link(cam)
    cam.data.type, cam.data.clip_end = "ORTHO", 200
    sc.camera = cam
    os.makedirs(raw_dir, exist_ok=True)
    groups, aspect = {}, spec["width"] / spec["height"]
    for tile in spec["tiles"]:
        groups.setdefault(tile["group"], []).append(tile)
    manifest = []
    for tiles in groups.values():
        allv = np.concatenate([data[b["key"]] for t in tiles for b in t["bodies"]]
                              + [np.array([b["lo"], b["hi"]], float) for t in tiles for b in t["boxes"]])
        lo, hi = allv.min(0), allv.max(0)
        lo[1] = min(lo[1], 0.0)
        centre = (lo + hi) / 2
        d = np.asarray(tiles[0]["view_dir"], float)
        d /= np.linalg.norm(d)
        up = np.array([0, 1.0, 0]) if abs(d[1]) < 0.95 else np.array([0, 0, 1.0])
        right = np.cross(up, d)
        right /= np.linalg.norm(right)
        up2 = np.cross(d, right)
        corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
        cam.data.ortho_scale = max(np.ptp(corners @ right), np.ptp(corners @ up2) * aspect) * 1.05 + spec["pad"]
        cam.location = mathutils.Vector(eng2bl(centre + d * 30).tolist())
        basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
        cam.rotation_euler = basis.to_euler()
        for tile in tiles:
            m = spec["mat_margin"]
            objs = [box(sc, "mat", (lo[0] - m, -0.02, lo[2] - m), (hi[0] + m, 0.0, hi[2] + m), (0.82, 0.83, 0.86, 1.0))]
            objs += [mesh_obj(sc, f"b{k}", data[b["key"]], data[b["tris"]], b["color"]) for k, b in enumerate(tile["bodies"])]
            objs += [box(sc, f"x{k}", b["lo"], b["hi"], b["color"]) for k, b in enumerate(tile["boxes"])]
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


argv = sys.argv[sys.argv.index("--") + 1:]
{"hulls": lambda a, b: hulls(a, b), "bvh": bvh, "render": render}[argv[0]](*argv[1:])
