"""Blender 5.0.1 headless harness for the missing 1v1 moves packet, part 1 (factory startup, nothing saved, no MCP
socket, no GLB read through Blender's importer). Bodies arrive as numpy vertex arrays of steve_austin.glb and
aki_man.glb skinned by the renderer's Form L retarget (wp_common.form_l, via m1_common); ring parts arrive as numpy
arrays of ring-standard.glb under the RAW is WAR B2 wrappers (wp_common.ring_parts).

    blender -b --factory-startup --python blender_tool.py -- ring    <jobs.npz> <jobs.json> <out.json>
    blender -b --factory-startup --python blender_tool.py -- contact <jobs.npz> <jobs.json> <out.json>
    blender -b --factory-startup --python blender_tool.py -- render  <spec.npz> <spec.json> <raw_dir>

* ring: per pose, the body's BVH against every listed ring part, grouped by kind (rope tiers are kinds rope_top /
  rope_middle / rope_bottom): [overlapping triangle pairs, nearest vertex distance cm, deepest body vertex inside a
  closed part (post / pad) cm, nearest vertex's joint, overlapping pairs on core triangles (pelvis, abdomen, chest,
  neck, head), nearest foot-vertex distance cm]. The first four are the whip-throw / perch-grab packet's ring mode.
* contact: one engine probe snapshot pair per row (attacker at its first connecting update, target at the same update):
  overlapping triangle pairs between the two meshes, the nearest distance from the attacker's strike-joint vertices
  to the target surface, and the nearest distance from any attacker vertex.
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group framing the
  group's bodies; ring parts are drawn but do not drive the framing. Unchanged from the whip-throw / perch-grab packet.
  Engine coordinates (metres, +Y up) map to Blender as (x, y, z) -> (x, -z, y).
"""
import json
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Missing 1v1 Part 1 Review"


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons(np.asarray(verts, float).tolist(), np.asarray(tris).tolist(), all_triangles=True)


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
            TJ = data[body["tj"]] if body.get("tj") else None
            feet = np.isin(VJ, body.get("feet", []))
            per = []
            for f in range(len(V)):
                v = V[f]
                tree = bvh(v, T)
                lo, hi = v.min(0), v.max(0)
                cell = {}
                for name in job["parts"]:
                    meta, ptree, plo, phi = parts[name]
                    kind = meta["kind"]
                    c = cell.setdefault(kind, [0, 999.0, 0.0, None, 0, 999.0])
                    if np.any(lo - 0.6 > phi) or np.any(hi + 0.6 < plo):
                        continue
                    pairs = ptree.overlap(tree)
                    c[0] += len(pairs)
                    if pairs and TJ is not None:   # body triangles on the pelvis, abdomen, chest, neck or head
                        c[4] += int(np.isin(TJ[np.asarray(pairs)[:, 1]], [0, 1, 2, 3, 4]).sum())
                    dists = np.array([ptree.find_nearest(mathutils.Vector(x))[3] for x in v.tolist()])
                    idx = int(np.argmin(dists))
                    if dists[idx] * 100 < c[1]:
                        c[1] = round(float(dists[idx]) * 100, 1)
                        c[3] = int(VJ[idx])
                    if feet.any():
                        c[5] = min(c[5], round(float(dists[feet].min()) * 100, 1))
                    if pairs and meta.get("closed"):
                        c[2] = max(c[2], signed_inside(ptree, v, plo, phi))
                per.append(cell)
            rows.append({"role": body["role"], "model": body["model"], "frames": per})
        out.append({"id": job["id"], "bodies": rows})
    json.dump({"blender": bpy.app.version_string, "jobs": out}, open(out_path, "w"))
    print(f"ring: {len(out)} jobs from {os.path.basename(json_path)}")


def contact(npz_path, json_path, out_path):
    data, spec, out = np.load(npz_path), json.load(open(json_path)), []
    vj = data["vj_a"]
    for pair in spec["pairs"]:
        A, T = data[pair["a"]], data[pair["t"]]
        ta, tt = bvh(A, data["tris_a"]), bvh(T, data["tris_r"])
        pairs = tt.overlap(ta)
        strike = A[np.isin(vj, [j - 1 for j in pair["points"]])]
        near = lambda pts: min(tt.find_nearest(mathutils.Vector(v))[3] for v in pts.tolist())  # noqa: E731
        out.append({"id": pair["id"], "overlap_pairs": len(pairs),
                    "strike_gap_cm": round(near(strike) * 100, 1) if len(strike) else None,
                    "body_gap_cm": round(near(A) * 100, 1), "resid_cm": pair["resid_cm"]})
    json.dump({"blender": bpy.app.version_string, "pairs": out}, open(out_path, "w"))
    print(f"contact: {len(out)} pairs from {os.path.basename(json_path)}")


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
{"ring": ring, "contact": contact, "render": render}[argv[0]](*argv[1:4])
