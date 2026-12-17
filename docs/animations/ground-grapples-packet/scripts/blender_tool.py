"""Blender 5.0.1 headless harness for the ground-grapple packet (factory startup, nothing saved, no MCP socket, no
GLB read through Blender's importer; bodies arrive as numpy vertex arrays skinned by gg_common from each animation
GLB's own reference mesh).

    /opt/blender/blender -b --factory-startup --python-exit-code 1 --python blender_tool.py -- scan   <spec.npz> <spec.json> <out.json>
    /opt/blender/blender -b --factory-startup --python-exit-code 1 --python blender_tool.py -- render <spec.npz> <spec.json> <raw_dir>

* scan: for every pair in the spec and every candidate placement (yaw about +Y, then tx/tz, the PairedMoves
  placement of the receiver in the actor frame), mathutils BVHTree.overlap between the actor mesh and the placed
  receiver mesh at each listed sample. Triangle pairs are classified by the joints their triangles are skinned to
  (rigid skinning): "core" = actor pelvis/abdomen/upper body/neck/head against receiver pelvis/abdomen/upper body/
  neck/head (bodies passing through each other), "limb" = everything else (grips, knees, legs on the body). Per
  candidate the tool writes, per sample, [core, limb] pair counts.
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group, a grey
  mat plane at y = 0 and optional rope lines. Engine coordinates (metres, +Y up) map to Blender as (x, -z, y).

Rules: only a new scene "VPG Ground Grapple Review" in a factory-startup session; never saves. Render path adapted
from docs/animations/kick-catch-packet/scripts/blender_tool.py.
"""
import json
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Ground Grapple Review"
CORE = {0, 1, 2, 3, 4}


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def tree(verts, tris):
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in verts], tris, all_triangles=True)


def scan(npz_path, spec_path, out_path):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    out = []
    for pair in spec["pairs"]:
        k = pair["key"]
        ta = [tuple(map(int, t)) for t in data[f"{k}_ta"]]
        tb = [tuple(map(int, t)) for t in data[f"{k}_tb"]]
        ja, jb = data[f"{k}_ja"], data[f"{k}_jb"]
        ca, cb = np.isin(ja, list(CORE)), np.isin(jb, list(CORE))
        A = data[f"{k}_A"]                      # [S, Va, 3]
        B = data[f"{k}_B"]                      # [S, Vb, 3]
        trees = [tree(A[s], ta) for s in range(len(A))]
        rows = []
        for yaw, tx, tz in pair["candidates"]:
            h = np.radians(yaw)
            c, s_ = np.cos(h), np.sin(h)
            per = []
            for s in range(len(B)):
                X = B[s]
                P = np.stack([X[:, 0] * c + X[:, 2] * s_ + tx, X[:, 1], -X[:, 0] * s_ + X[:, 2] * c + tz], -1)
                core = limb = 0
                for i, j in trees[s].overlap(tree(P, tb)):
                    if ca[i] and cb[j]:
                        core += 1
                    else:
                        limb += 1
                per.append([core, limb])
            rows.append([round(float(yaw), 3), round(float(tx), 4), round(float(tz), 4), per])
        out.append({"key": k, "samples": pair["samples"], "rows": rows})
        print(f"scan: {k} {len(rows)} candidates x {len(B)} samples")
    json.dump({"blender": bpy.app.version_string, "pairs": out}, open(out_path, "w"))


def mesh_obj(sc, name, verts_eng, tris, color):
    me = bpy.data.meshes.new(name)
    me.from_pydata(eng2bl(verts_eng).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.color = color
    sc.collection.objects.link(obj)
    return obj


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
    manifest = []
    for tile in spec["tiles"]:
        bodies = tile["bodies"]
        allv = np.concatenate([data[b["key"]] for b in bodies])
        lo, hi = allv.min(0), allv.max(0)
        lo[1] = min(lo[1], 0.0)
        centre = (lo + hi) / 2
        d = np.asarray(tile["view_dir"], float)
        d /= np.linalg.norm(d)
        up = np.array([0, 1.0, 0]) if abs(d[1]) < 0.95 else np.array([0, 0, 1.0])
        right = np.cross(up, d)
        right /= np.linalg.norm(right)
        up2 = np.cross(d, right)
        span = float(spec.get("span", 0.0))
        corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
        cam.data.ortho_scale = max(span, max(np.ptp(corners @ right), np.ptp(corners @ up2)) * 1.08 + 0.15)
        cam.location = mathutils.Vector(eng2bl(centre + d * 30).tolist())
        basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
        cam.rotation_euler = basis.to_euler()
        objs = []
        for i, b in enumerate(bodies):
            objs.append(mesh_obj(sc, f"body{i}", data[b["key"]], data[b["tris"]], tuple(b["color"])))
        m = 2.6
        mat = mesh_obj(sc, "mat", np.array([[centre[0] - m, 0, centre[2] - m], [centre[0] + m, 0, centre[2] - m],
                                             [centre[0] + m, 0, centre[2] + m], [centre[0] - m, 0, centre[2] + m]]),
                       [(0, 2, 1), (0, 3, 2)], (0.82, 0.83, 0.86, 1.0))
        objs.append(mat)
        fn = f"{spec['sheet']}_{tile['id']}.png"
        sc.render.filepath = os.path.join(raw_dir, fn)
        bpy.ops.render.render(write_still=True, scene=sc.name)
        manifest.append({"id": tile["id"], "file": fn})
        for o in objs:
            me = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.meshes.remove(me)
    json.dump(manifest, open(os.path.join(raw_dir, f"{spec['sheet']}_manifest.json"), "w"), indent=1)
    print(f"rendered: {spec['sheet']} {len(manifest)} tiles")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    mode = argv[0]
    if mode == "scan":
        scan(*argv[1:4])
    elif mode == "render":
        render(*argv[1:4])
    else:
        raise SystemExit(f"unknown mode {mode}")


main()
