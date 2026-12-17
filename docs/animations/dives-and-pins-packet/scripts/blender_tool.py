"""Blender 5.0.1 headless harness for the dives-and-pins packet (factory startup, nothing saved, no MCP socket, no GLB
read through Blender's importer: bodies arrive as numpy vertex arrays skinned by tiles.py from each animation GLB's
own reference mesh).

    /opt/blender/blender -b --factory-startup --python blender_tool.py -- overlap <spec.npz> <spec.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- render  <spec.npz> <spec.json> <raw_dir>

* overlap: for every tile, mathutils BVHTree.overlap between body 0 (the diver) and body 1 (the target). Triangle
  pairs are grouped by the skinned joints of the two triangles (rigid skinning: one joint per vertex) into
  "torso" (pelvis/abdomen/upper body/neck/head on both sides), "limb_on_torso" (a diver arm or leg against the
  target torso) and "other". Also the deepest diver vertex below the target's surface along -Y is approximated by
  the BVH nearest distance from every diver vertex that lies inside the target's bounding box (0 = touching), and
  each body's lowest vertex. Written to JSON.
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group, a grey
  mat slab at y = 0 and optional cube markers. Engine coordinates (metres, +Y up) map to Blender as
  (x, y, z) -> (x, -z, y).

Rules: uses only a new scene "VPG Dives Review" in a factory-startup session and never saves. Adapted from
docs/animations/kick-catch-packet/scripts/blender_tool.py.
"""
import json
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Dives Review"
TORSO = {0, 1, 2, 3, 4}


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in verts], [tuple(map(int, t)) for t in tris],
                                all_triangles=True)


def overlap(npz_path, spec_path, out_path):
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    rows = []
    for tile in spec["tiles"]:
        b0, b1 = tile["bodies"][0], tile["bodies"][1]
        a, t = data[b0["key"]], data[b1["key"]]
        ta, tt = data[b0["tris"]], data[b1["tris"]]
        ja, jt = data[b0["tris"] + "_joint"], data[b1["tris"] + "_joint"]
        tree_t = bvh(t, tt)
        pairs = tree_t.overlap(bvh(a, ta))
        cats = {"torso": 0, "limb_on_torso": 0, "other": 0}
        parts = {}
        for i, j in pairs:
            ct, ca = int(jt[i]), int(ja[j])
            if ca in TORSO and ct in TORSO:
                cats["torso"] += 1
            elif ct in TORSO:
                cats["limb_on_torso"] += 1
            else:
                cats["other"] += 1
            key = f"{ca}-{ct}"
            parts[key] = parts.get(key, 0) + 1
        lo, hi = t.min(0), t.max(0)
        inside = np.all((a >= lo) & (a <= hi), axis=1)
        near = []
        for v in a[inside]:
            hit = tree_t.find_nearest(mathutils.Vector(tuple(map(float, v))))
            if hit[0] is not None:
                near.append(hit[3])
        # Nearest gap when nothing overlaps: diver vertices to the target surface.
        gap = None
        if not pairs:
            ds = []
            for v in a[:: max(1, len(a) // 400)]:
                hit = tree_t.find_nearest(mathutils.Vector(tuple(map(float, v))))
                if hit[0] is not None:
                    ds.append(hit[3])
            gap = float(min(ds)) if ds else None
        rows.append({
            "tile": tile["id"], "title": tile["title"], "overlap_tri_pairs": len(pairs), "by_category": cats,
            "by_joint_pair_diver_target": dict(sorted(parts.items(), key=lambda kv: (-kv[1], kv[0]))[:6]),
            "diver_vertices_inside_target_box": int(inside.sum()),
            "max_inside_vertex_to_target_surface_cm": round(float(max(near)) * 100, 2) if near else 0.0,
            "gap_cm_when_clear": None if gap is None else round(gap * 100, 2),
            "lowest_cm": [round(float(a[:, 1].min() * 100), 2), round(float(t[:, 1].min() * 100), 2)],
        })
    json.dump({"blender": bpy.app.version_string, "tiles": rows}, open(out_path, "w"), indent=1)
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
        allv = np.concatenate([data[b["key"]] for t in tiles for b in t["bodies"]]
                              + [np.asarray([m["pos"]], float) for t in tiles for m in t.get("marks", [])])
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
            objs.append(box(sc, "mat", (lo[0] - m, -0.02, lo[2] - m), (hi[0] + m, 0.0, hi[2] + m), (0.82, 0.83, 0.86, 1.0)))
            for k, b in enumerate(tile["bodies"]):
                objs.append(mesh_obj(sc, f"b{k}", data[b["key"]], data[b["tris"]], b["color"], b.get("wire", False)))
            for k, mk in enumerate(tile.get("marks", [])):
                p, h = np.asarray(mk["pos"], float), float(mk.get("half", 0.035))
                objs.append(box(sc, f"m{k}", p - h, p + h, mk["color"]))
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
