"""Blender 5.0.1 headless harness for the rope throw / roll-in packet (factory startup, nothing saved, no GLB
read through Blender's importer; bodies arrive as numpy vertex arrays built by `tiles.py`).

    /opt/blender/blender -b --factory-startup --python blender_tool.py -- overlap <render_tiles.npz> <render_tiles.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- render <render_tiles.npz> <render_tiles.json> <raw_dir>

* overlap: for every tile, BVH triangle-pair overlap between the actor and receiver meshes (BVHTree.overlap), the
  actor mesh's lowest point relative to the ring mat (0.90 m), and the horizontal distance between the two pelvis
  centroids. Written to JSON.
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per row. Engine
  coordinates (metres, +Y up) map to Blender as (x, y, z) -> (x, -z, y).

Rules: uses only a new scene "VPG Rope Throw Review" in a factory-startup session and never saves.
Adapted from docs/animations/continuity-and-mat-gaps-packet/scripts/blender_tool.py (render path unchanged).
"""
import json
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Rope Throw Review"
MAT_Y = 0.90


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in verts], [tuple(map(int, t)) for t in tris],
                                all_triangles=True)


def overlap(npz_path, spec_path, out_path):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    tris = data["tris"]
    rows = []
    for tile in spec["tiles"]:
        bodies = {b["role"]: data[b["key"]] for b in tile["bodies"]}
        a, r = bodies["actor"], bodies["receiver"]
        pairs = bvh(a, tris).overlap(bvh(r, tris))
        rows.append({
            "tile": tile["id"], "title": tile["title"],
            "actor_receiver_overlap_tri_pairs": len(pairs),
            "actor_lowest_above_mat_cm": round(float((a[:, 1].min() - MAT_Y) * 100), 2),
            "actor_receiver_centroid_xz_cm": round(float(np.linalg.norm((a.mean(0) - r.mean(0))[[0, 2]]) * 100), 2),
        })
    json.dump({"blender": bpy.app.version_string, "triangles_per_body": int(len(tris)), "tiles": rows},
              open(out_path, "w"), indent=1)
    print(f"overlap: {len(rows)} tiles")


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
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]])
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
    groups = {}
    for tile in spec["tiles"]:
        groups.setdefault(tile["group"], []).append(tile)
    manifest = []
    for gname, tiles in groups.items():
        allv = np.concatenate([data[b["key"]] for t in tiles for b in t["bodies"]] +
                              [np.asarray(bx[:2], float) for t in tiles for bx in t.get("frame_boxes", [])])
        lo, hi = allv.min(0), allv.max(0)
        lo[1] = min(lo[1], tiles[0].get("floor", 0.0))
        pad = spec.get("pad", 0.25)
        centre = (lo + hi) / 2
        d = np.asarray(tiles[0]["view_dir"], float)
        d /= np.linalg.norm(d)
        up = np.array([0, 1.0, 0])
        right = np.cross(up, d)
        right /= np.linalg.norm(right)
        up2 = np.cross(d, right)
        corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
        cam.data.ortho_scale = max(np.ptp(corners @ right), np.ptp(corners @ up2)) * 1.08 + pad
        cam.location = mathutils.Vector(eng2bl(centre + d * 30).tolist())
        basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
        cam.rotation_euler = basis.to_euler()
        for tile in tiles:
            objs = []
            m = spec.get("mat_margin", 0.45)
            objs.append(box(sc, "mat", (lo[0] - m, tile.get("floor", 0.0) - 0.02, lo[2] - m),
                            (hi[0] + m, tile.get("floor", 0.0), hi[2] + m), (0.82, 0.83, 0.86, 1.0)))
            for k, (lo_b, hi_b, col) in enumerate(tile.get("boxes", [])):
                objs.append(box(sc, f"box{k}", lo_b, hi_b, col))
            for k, b in enumerate(tile["bodies"]):
                objs.append(mesh_obj(sc, f"b{k}", data[b["key"]], data[b.get("tris", "tris")], b["color"],
                                     b.get("wire", False)))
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
    if argv[0] == "overlap":
        overlap(*argv[1:4])
    elif argv[0] == "render":
        render(*argv[1:4])


main()
