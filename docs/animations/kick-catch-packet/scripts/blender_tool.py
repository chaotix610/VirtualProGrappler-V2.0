"""Blender 5.0.1 headless harness for the kick-catch packet (factory startup, nothing saved, no GLB read through
Blender's importer; bodies arrive as numpy vertex arrays skinned by tiles.py / measure.py from each animation GLB's
own reference mesh).

    /opt/blender/blender -b --factory-startup --python blender_tool.py -- overlap <spec.npz> <spec.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- render  <spec.npz> <spec.json> <raw_dir>

* overlap: for every tile, mathutils BVHTree.overlap between the first two bodies (catcher, kicker). Each
  overlapping triangle pair is classified by the joints its triangles are skinned to (rigid skinning: one joint per
  vertex): "grip" = catcher hand/fingers/forearm/upper-arm against kicker right lower leg/foot (the intended
  contact), "torso" = catcher pelvis/abdomen/upper body/neck/head against kicker pelvis/abdomen/upper body/neck/
  head, "other" = everything else; grip pairs on the catcher's left hand/fingers and right hand/fingers are also
  counted separately. Also the BVH nearest distance from the kicker's right-foot/shin vertices to the
  catcher's grip surface (0 = touching), and each body's lowest vertex. Written to JSON.
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group.
  Engine coordinates (metres, +Y up) map to Blender as (x, y, z) -> (x, -z, y).

Rules: uses only a new scene "VPG Kick Catch Review" in a factory-startup session and never saves. Render path
adapted from docs/animations/back-hold-run-option-packet/scripts/blender_tool.py.
"""
import json
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Kick Catch Review"
GRIP_CATCHER = {8, 9, 10, 11, 15, 16, 17, 18}      # hands, fingers, forearms, upper arms
GRIP_KICKER = {12, 14}                              # right lower leg, right foot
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
        a, k = data[b0["key"]], data[b1["key"]]
        ta, tk = data[b0["tris"]], data[b1["tris"]]
        ja, jk = data[b0["tris"] + "_joint"], data[b1["tris"] + "_joint"]
        pairs = bvh(a, ta).overlap(bvh(k, tk))
        cats = {"grip": 0, "torso": 0, "other": 0}
        hands = {"left": 0, "right": 0}
        parts = {}
        for i, j in pairs:
            ca, ck = int(ja[i]), int(jk[j])
            if ca in GRIP_CATCHER and ck in GRIP_KICKER:
                cats["grip"] += 1
                if ca in (8, 9):
                    hands["left"] += 1
                elif ca in (16, 17):
                    hands["right"] += 1
            elif ca in TORSO and ck in TORSO:
                cats["torso"] += 1
            else:
                cats["other"] += 1
            key = f"{ca}-{ck}"
            parts[key] = parts.get(key, 0) + 1
        # Nearest distance from the kicker's right shin/foot vertices to the catcher's grip triangles.
        grip_tris = ta[np.isin(ja, list(GRIP_CATCHER))]
        near = None
        if len(grip_tris):
            tree = bvh(a, grip_tris)
            leg_vids = np.unique(tk[np.isin(jk, list(GRIP_KICKER))].ravel())
            ds = []
            for v in k[leg_vids]:
                hit = tree.find_nearest(mathutils.Vector(tuple(map(float, v))))
                if hit[0] is not None:
                    ds.append(hit[3])
            near = float(min(ds)) if ds else None
        rows.append({
            "tile": tile["id"], "title": tile["title"], "overlap_tri_pairs": len(pairs), "by_category": cats,
            "grip_hand_tri_pairs": hands,
            "by_joint_pair": dict(sorted(parts.items(), key=lambda kv: (-kv[1], kv[0]))[:8]),
            "kicker_leg_to_catcher_grip_cm": None if near is None else round(near * 100, 2),
            "lowest_cm": [round(float(a[:, 1].min() * 100), 2), round(float(k[:, 1].min() * 100), 2)],
        })
    json.dump({"blender": bpy.app.version_string, "tiles": rows}, open(out_path, "w"), indent=1)
    print(f"overlap: {len(rows)} tiles")


def fit(npz_path, spec_path, out_path):
    """Placement grid for the catch pair. The spec names catcher meshes C<s> and unplaced kicker meshes K<s> for a
    few samples s, and a grid of (yaw, tx, tz). For every candidate and sample the kicker mesh is turned by yaw about
    +Y and moved by (tx, 0, tz) in the catcher's frame (PairedMoves placement), then BVHTree.overlap counts triangle
    pairs by category: left grip (catcher left hand/fingers vs kicker right shin/foot), right grip (right hand/
    fingers), arm (forearms/upper arms vs shin/foot), leg-into-body (kicker shin/foot vs any other catcher part),
    and body (any other kicker part vs any catcher part)."""
    data = np.load(npz_path)
    spec = json.load(open(spec_path))
    tris_c, tris_k = data["trisC"], data["trisK"]
    jc, jk = data["trisC_joint"], data["trisK_joint"]
    samples = spec["samples"]
    trees = {s: bvh(data[f"C{s}"], tris_c) for s in samples}
    tl = [tuple(map(int, t)) for t in tris_k]
    leg = np.isin(jk, list(GRIP_KICKER))
    left, right = np.isin(jc, [8, 9]), np.isin(jc, [16, 17])
    arm = np.isin(jc, [10, 11, 15, 18])
    rows = []
    for yaw in spec["yaws"]:
        h = np.radians(yaw)
        c, s_ = np.cos(h), np.sin(h)
        for tx in spec["txs"]:
            for tz in spec["tzs"]:
                per = []
                for s in samples:
                    K = data[f"K{s}"]
                    X = np.stack([K[:, 0] * c + K[:, 2] * s_ + tx, K[:, 1], -K[:, 0] * s_ + K[:, 2] * c + tz], -1)
                    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], tl, all_triangles=True)
                    counts = [0, 0, 0, 0, 0]
                    for i, j in trees[s].overlap(tree):
                        if leg[j]:
                            k = 0 if left[i] else 1 if right[i] else 2 if arm[i] else 3
                        else:
                            k = 4
                        counts[k] += 1
                    per.append(counts)
                rows.append([round(float(yaw), 3), round(float(tx), 4), round(float(tz), 4), per])
    json.dump({"blender": bpy.app.version_string, "samples": samples,
               "columns": ["left_grip", "right_grip", "arm", "leg_into_body", "body"], "rows": rows},
              open(out_path, "w"))
    print(f"fit: {len(rows)} candidates x {len(samples)} samples")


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
            objs.append(box(sc, "mat", (lo[0] - m, -0.02, lo[2] - m), (hi[0] + m, 0.0, hi[2] + m), (0.82, 0.83, 0.86, 1.0)))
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
    if argv[0] == "overlap":
        overlap(*argv[1:4])
    elif argv[0] == "render":
        render(*argv[1:4])
    elif argv[0] == "fit":
        fit(*argv[1:4])


main()
