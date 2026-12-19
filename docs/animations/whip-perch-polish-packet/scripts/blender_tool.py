"""Blender 5.0.1 headless harness for the whip-throw / perch-grab polish packet (factory startup, nothing saved, no MCP
socket, no GLB read through Blender's importer). Bodies arrive as numpy vertex arrays of steve_austin.glb and
aki_man.glb skinned by the renderer's Form L retarget (wp_common.form_l); ring parts arrive as numpy arrays of
ring-standard.glb under the RAW is WAR B2 wrappers (wp_common.ring_parts).

    blender -b --factory-startup --python blender_tool.py -- sweep  <jobs.npz> <jobs.json> <out.json>
    blender -b --factory-startup --python blender_tool.py -- ring   <jobs.npz> <jobs.json> <out.json>
    blender -b --factory-startup --python blender_tool.py -- render <spec.npz> <spec.json> <raw_dir>

* sweep: mathutils BVHTree.overlap between the two posed meshes for every (pairing, placement, frame). Triangle pairs
  are grouped by each triangle's rigid joint: "core" = pelvis, abdomen, chest, neck or head on both sides;
  "leg_on_core" = an attacker leg or foot on the receiver's core; "other" = the rest. Grip = each attacker hand's
  nearest distance to the receiver surface (and each foot's, for leg-grip throws). Method unchanged from the
  chained-counters packet's blender_tool.py (adapted from the pick-up packet), on the roster meshes.
* ring: per engine update, each body's BVH against every ring part of the active corner and the four sides: overlapping
  triangle pairs, nearest vertex distance, and the deepest body vertex inside a closed part (signed distance along the
  nearest surface normal, for vertices inside the part's bounding box).
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group framing the
  group's bodies; ring parts are drawn but do not drive the framing. Engine coordinates (metres, +Y up) map to Blender
  as (x, y, z) -> (x, -z, y).
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Whip Perch Polish Review"
CORE = np.zeros(19, bool)
CORE[[0, 1, 2, 3, 4]] = True
LEG = np.zeros(19, bool)
LEG[[5, 6, 7, 12, 13, 14]] = True
HAND_SIDES = ((8, 9), (16, 17))
FOOT_SIDES = ((5, 7), (12, 14))


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons(np.asarray(verts, float).tolist(), np.asarray(tris).tolist(), all_triangles=True)


def place(v, p):
    x, d, deg = p
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    return np.stack([v[:, 0] * c + v[:, 2] * s + x, v[:, 1], -v[:, 0] * s + v[:, 2] * c + d], -1)


def classify(pairs, ja, jr):
    """pairs are (receiver triangle, actor triangle)."""
    if not pairs:
        return [0, 0, 0]
    arr = np.asarray(pairs)
    a, r = ja[arr[:, 1]], jr[arr[:, 0]]
    core = CORE[a] & CORE[r]
    leg = LEG[a] & CORE[r]
    return [int(core.sum()), int(leg.sum()), int((~(core | leg)).sum())]


def gaps(verts, vjoint, tree, sides):
    out = []
    for side in sides:
        pts = verts[np.isin(vjoint, side)]
        out.append(round(min(tree.find_nearest(mathutils.Vector(v))[3] for v in pts.tolist()) * 100, 1))
    return out


def sweep(npz_path, json_path, out_path):
    data, spec, out = np.load(npz_path), json.load(open(json_path)), []
    for job in spec["jobs"]:
        row = {"id": job["id"], "kind": job["kind"], "pairings": []}
        frames = job["frames"]
        for actor_m, recv_m in spec["pairings"]:
            A, R = data[f"A_{actor_m}"], data[f"R_{recv_m}"]
            ta, tr = data[f"tris_{actor_m}"], data[f"tris_{recv_m}"]
            ja, jr, va = data[f"tj_{actor_m}"], data[f"tj_{recv_m}"], data[f"vj_{actor_m}"]
            trees = {f: bvh(A[f], ta) for f in frames}
            grid = []
            for p in job["placements"]:
                per = []
                for f in frames:
                    tree = bvh(place(R[f], p), tr)
                    hand = gaps(A[f], va, tree, HAND_SIDES)
                    foot = gaps(A[f], va, tree, FOOT_SIDES) if job.get("leg_grip") else [None, None]
                    per.append([*classify(tree.overlap(trees[f]), ja, jr), *hand, *foot])
                grid.append([*[round(v, 4) for v in p], per])
            row["pairings"].append({"actor": actor_m, "receiver": recv_m, "grid": grid})
        out.append(row)
    json.dump({"blender": bpy.app.version_string, "frames": {j["id"]: j["frames"] for j in spec["jobs"]}, "jobs": out},
              open(out_path, "w"))
    print(f"sweep: {len(out)} jobs from {os.path.basename(json_path)}")


def signed_inside(tree, verts, lo, hi):
    """Deepest body vertex inside a closed part (cm, >= 0): vertices in the part's AABB with a negative signed distance
    along the nearest surface normal."""
    m = np.all((verts >= lo) & (verts <= hi), axis=1)
    deepest = 0.0
    for v in verts[m].tolist():
        loc, nrm, _, dist = tree.find_nearest(mathutils.Vector(v))
        if loc is None:
            continue
        s = (mathutils.Vector(v) - loc).dot(nrm)
        if s < 0:
            deepest = max(deepest, -s)
    return round(deepest * 100, 1)


def ring(npz_path, json_path, out_path):
    data, spec, out = np.load(npz_path), json.load(open(json_path)), []
    parts = {}
    for p in spec["parts"]:
        v = data[p["verts"]]
        parts[p["name"]] = (p, bvh(v, data[p["tris"]]), v.min(0), v.max(0))
    for job in spec["jobs"]:
        rows = []
        for body in job["bodies"]:
            V, T, VJ = data[body["verts"]], data[body["tris"]], data[body["vj"]]
            per = []
            for f in range(len(V)):
                v = V[f]
                tree = bvh(v, T)
                lo, hi = v.min(0), v.max(0)
                cell = {}
                for name in job["parts"]:
                    meta, ptree, plo, phi = parts[name]
                    kind = meta["kind"]
                    c = cell.setdefault(kind, [0, 999.0, 0.0, None])
                    if np.any(lo - 0.6 > phi) or np.any(hi + 0.6 < plo):
                        continue
                    pairs = ptree.overlap(tree)
                    c[0] += len(pairs)
                    dists = [ptree.find_nearest(mathutils.Vector(x))[3] for x in v.tolist()]
                    idx = int(np.argmin(dists))
                    if dists[idx] * 100 < c[1]:
                        c[1] = round(dists[idx] * 100, 1)
                        c[3] = int(VJ[idx])
                    if pairs and meta.get("closed"):
                        c[2] = max(c[2], signed_inside(ptree, v, plo, phi))
                per.append(cell)
            rows.append({"role": body["role"], "model": body["model"], "frames": per})
        out.append({"id": job["id"], "bodies": rows})
    json.dump({"blender": bpy.app.version_string, "jobs": out}, open(out_path, "w"))
    print(f"ring: {len(out)} jobs from {os.path.basename(json_path)}")


def mesh_obj(sc, name, verts_eng, tris, color):
    me = bpy.data.meshes.new(name)
    me.from_pydata(eng2bl(verts_eng).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.color = color
    sc.collection.objects.link(obj)
    return obj


def slab(sc, name, lo, hi, y, color):
    (x0, z0), (x1, z1) = lo, hi
    v = np.array([[x0, y - 0.02, z0], [x1, y - 0.02, z0], [x1, y - 0.02, z1], [x0, y - 0.02, z1],
                  [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]])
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
        allv = np.concatenate([data[b["key"]] for t in tiles for b in t["bodies"]] +
                              [np.asarray(t["frame_extra"], float) for t in tiles if t.get("frame_extra")])
        lo, hi = allv.min(0), allv.max(0)
        if tiles[0].get("mat_y") is not None:
            lo[1] = min(lo[1], tiles[0]["mat_y"])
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
            objs = []
            if tile.get("mat_y") is not None:
                m = spec["mat_margin"]
                objs.append(slab(sc, "mat", (lo[0] - m, lo[2] - m), (hi[0] + m, hi[2] + m), tile["mat_y"], (0.82, 0.83, 0.86, 1.0)))
            objs += [mesh_obj(sc, f"b{k}", data[b["key"]], data[b["tris"]], b["color"]) for k, b in enumerate(tile["bodies"])]
            objs += [mesh_obj(sc, f"s{k}", data[s["key"]], data[s["tris"]], s["color"]) for k, s in enumerate(tile.get("scenery", []))]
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
{"sweep": sweep, "ring": ring, "render": render}[argv[0]](*argv[1:4])
