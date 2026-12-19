"""Blender 5.0.1 headless harness for the running-grapple packet (state 80 step 8 attempt, slots 104/105) (factory
startup, nothing saved, no MCP socket).

    /opt/blender/blender -b --factory-startup --python blender_tool.py -- verify <files.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- sweep  <jobs.npz> <jobs.json> <out.json>
    /opt/blender/blender -b --factory-startup --python blender_tool.py -- render <spec.npz> <spec.json> <raw_dir>

* verify: imports each animation GLB with Blender's own glTF importer (scene at 30 fps) and reports the action's frame
  range, the armature's bone count and the world head of the 19 catalog joints at the requested samples, in engine
  axes (metres, +Y up). facts.py / place.py compare these with rig_tools.py (the decoder the packet measures with),
  so every pose this packet measures is cross-checked against an independent importer. The importer is the only
  place this packet reads a GLB through Blender.
* sweep: mathutils BVHTree.overlap between two posed meshes. Triangle pairs are grouped by the rigid joint of each
  triangle: "core" = pelvis, abdomen, chest, neck or head on both sides; "leg_on_core" = an attacker leg or foot
  against the receiver's core; "other" = the rest (hands on arms, which a hold needs).
  - track: every listed frame of a paired move at one placement, plus each attacker hand's distance to the receiver's
    surface;
  - grid: the job's frames at many placements, per frame the same five numbers as track.
  Bodies arrive as numpy vertex arrays skinned from each animation GLB's own reference mesh by rig_tools.py.
* render: Workbench tiles (object colours, studio light, outlines), one orthographic camera per tile group framing the
  bodies and boxes, a grey mat slab at y = 0 and optional boxes (ring posts, ropes, a contact marker). Engine
  coordinates (metres, +Y up) map to Blender as (x, y, z) -> (x, -z, y).

Uses only new scenes in a factory-startup session. sweep and render are the chained-counters packet's blender_tool.py
unchanged in method; verify is new to this packet.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Running Grapple Review"
CORE = np.zeros(19, bool)
CORE[[0, 1, 2, 3, 4]] = True
LEG = np.zeros(19, bool)
LEG[[5, 6, 7, 12, 13, 14]] = True
HAND = np.zeros(19, bool)
HAND[[8, 9, 16, 17]] = True


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons(np.asarray(verts, float).tolist(), np.asarray(tris).tolist(), all_triangles=True)


def place(v, p):
    x, y, z, deg = p
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    return np.stack([v[:, 0] * c + v[:, 2] * s + x, v[:, 1] + y, -v[:, 0] * s + v[:, 2] * c + z], -1)


def classify(pairs, ja, jr):
    """pairs are (target triangle, actor triangle)."""
    if not pairs:
        return [0, 0, 0]
    arr = np.asarray(pairs)
    a, r = ja[arr[:, 1]], jr[arr[:, 0]]
    core = CORE[a] & CORE[r]
    leg = LEG[a] & CORE[r]
    return [int(core.sum()), int(leg.sum()), int((~(core | leg)).sum())]


def hand_gap(verts, vjoint, tree):
    out = []
    for side in ((8, 9), (16, 17)):
        near = [tree.find_nearest(mathutils.Vector(v))[3] for v in verts[np.isin(vjoint, side)].tolist()]
        out.append(min(near) * 100)
    return out


# ------------------------------------------------------------------------------------------------ verify

def _action_of(obj):
    ad = obj.animation_data
    if ad is None:
        return None
    if ad.action is not None:
        return ad.action
    for track in ad.nla_tracks:
        for strip in track.strips:
            if strip.action is not None:
                return strip.action
    return None


def verify(list_path, out_path):
    spec = json.load(open(list_path))
    joints, out = spec["joints"], []
    for item in spec["files"]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.fps, sc.render.fps_base = 30, 1.0
        bpy.ops.import_scene.gltf(filepath=item["path"])
        arm = next(o for o in sc.objects if o.type == "ARMATURE")
        act = _action_of(arm)
        if act is not None and arm.animation_data.action is None:
            arm.animation_data.action = act
            for track in list(arm.animation_data.nla_tracks):
                arm.animation_data.nla_tracks.remove(track)
        lo, hi = (act.frame_range if act is not None else (0, 0))
        names = [b.name for b in arm.pose.bones]
        rows = []
        for f in item["samples"]:
            sc.frame_set(int(f))
            bpy.context.view_layer.update()
            pts = []
            for j in joints:
                pb = arm.pose.bones.get(j)
                if pb is None:
                    pts.append(None)
                    continue
                w = arm.matrix_world @ pb.head
                pts.append([round(w.x, 5), round(w.z, 5), round(-w.y, 5)])  # Blender (x, y, z) -> engine (x, z, -y)
            rows.append([int(f), pts])
        out.append({"file": item["file"], "frame_range": [round(lo, 3), round(hi, 3)], "bones": len(names),
                    "missing_joints": [j for j in joints if j not in names], "fps": sc.render.fps,
                    "actions": len(bpy.data.actions), "poses": rows})
    json.dump({"blender": bpy.app.version_string, "files": out}, open(out_path, "w"))
    print(f"verify: {len(out)} GLBs through the glTF importer")


# ------------------------------------------------------------------------------------------------ sweep

def sweep(npz_path, json_path, out_path):
    data, jobs, out = np.load(npz_path), json.load(open(json_path))["jobs"], []
    for job in jobs:
        A, R = job["actor"], job["receiver"]
        va, vr = data[A["verts"]], data[R["verts"]]
        ta, tr, ja, jr = data[A["tris"]], data[R["tris"]], data[A["joint"]], data[R["joint"]]
        trees_a = [bvh(v, ta) for v in va]
        row = {"id": job["id"]}
        if job["kind"] == "track":
            frames = []
            for i in range(len(va)):
                tree = bvh(place(vr[i], job["placements"][0]), tr)
                frames.append([*classify(tree.overlap(trees_a[i]), ja, jr), *[round(g, 1) for g in hand_gap(va[i], data[A["vjoint"]], tree)]])
            row["frames"] = frames  # [core, leg_on_core, other, left hand gap cm, right hand gap cm]
        else:
            row["grid"] = []
            for p in job["placements"]:
                frames = []
                for i in range(len(va)):
                    tree = bvh(place(vr[i], p), tr)
                    frames.append([*classify(tree.overlap(trees_a[i]), ja, jr), *[round(g, 1) for g in hand_gap(va[i], data[A["vjoint"]], tree)]])
                row["grid"].append([*[round(v, 4) for v in p], frames])  # per frame: [core, leg_on_core, other, left gap, right gap]
        out.append(row)
    json.dump({"blender": bpy.app.version_string, "jobs": out}, open(out_path, "w"))
    print(f"sweep: {len(out)} jobs from {os.path.basename(json_path)}")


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
{"verify": verify, "sweep": sweep, "render": render}[argv[0]](*argv[1:4])
