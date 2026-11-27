"""Blender-side mesh-contact, placement, and handoff analysis for Package B (ordinary grapple source packet).

Run inside Blender 5.0.1 (via Blender MCP `execute_blender_code` or Blender's text editor):

    exec(open("<repo>/docs/animations/ordinary-grapple-source-packet/scripts/grapple_review.py").read())
    build()
    res = analyze_all()
    render_sheets(res)

Never modifies the user's existing scenes or repository GLBs.
Conventions (matching src/game/combat/animation.ts and docs/animations/strike-counter-placement-review.md):
- glTF / engine metres, +Y up, actor faces +Z. Blender imports glTF (x, y, z) as (x, -z, y).
- Target armature is parented to `<tag>_placement` empty: engine translation (x, y, z) -> Blender (x, -z, y);
  engine yaw about +Y -> Blender rotation about +Z by the same angle.
- Actor armature stays at identity; animated root motion stays in the GLB, matching
  extracted root travel + localJoints == raw joints.
- Blender runs at 30 fps so Blender frame f == baked GLB sample f.
"""
import json
import math
import os
import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None
PACKET_DIR = os.path.dirname(SCRIPT_DIR) if SCRIPT_DIR else "/home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/ordinary-grapple-source-packet"
REPO = os.path.abspath(os.path.join(PACKET_DIR, "..", "..", ".."))
SCENE = "VPG Ordinary Grapple Review"
ROOT = "VPG_OrdinaryGrappleReview"
CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
UPPER_CONTACT = {"left-hand", "left-fingers", "right-hand", "right-fingers", "left-lower-arm", "right-lower-arm"}
TORSO_TARGET = {"neck", "head", "upper-body", "left-upper-arm", "right-upper-arm", "left-lower-arm", "right-lower-arm"}

PAIRS = [
    ("front_lockup", 11905, 11906,
     "shared/grappling/lock-up/lock-up-actor.glb",
     "shared/grappling/lock-up/lock-up-target.glb", 31),
    ("front_release", 11907, 11908,
     "shared/grappling/lock-up/lock-up-actor-kind-2.glb",
     "shared/grappling/lock-up/lock-up-target-kind-2.glb", 27),
    ("back_lockup", 11909, 11910,
     "shared/grappling/lock-up/lock-up-actor-kind-3.glb",
     "shared/grappling/lock-up/lock-up-target-kind-3.glb", 31),
    ("back_release", 11911, 11912,
     "shared/grappling/lock-up/lock-up-actor-kind-9.glb",
     "shared/grappling/lock-up/lock-up-target-kind-9.glb", 39),
    ("kind7_lockup", 11917, 11918,
     "shared/grappling/lock-up/lock-up-actor-kind-7.glb",
     "shared/grappling/lock-up/lock-up-target-kind-7.glb", 25),
    ("kind8_lockup", 11921, 11922,
     "shared/grappling/lock-up/lock-up-actor-kind-8.glb",
     "shared/grappling/lock-up/lock-up-target-kind-8.glb", 31),
    ("kind4_lockup", 11925, 11926,
     "shared/grappling/lock-up/lock-up-actor-kind-4.glb",
     "shared/grappling/lock-up/lock-up-target-kind-4.glb", 31),
    ("kind5_trans", 11929, 11930,
     "shared/grappling/lock-up/lock-up-actor-kind-5.glb",
     "shared/grappling/lock-up/lock-up-target-kind-5.glb", 21),
    ("kind6_trans", 11937, 11938,
     "shared/grappling/lock-up/lock-up-actor-kind-6.glb",
     "shared/grappling/lock-up/lock-up-target-kind-6.glb", 21),
    ("kind13_trans", 11933, 11934,
     "shared/grappling/lock-up/lock-up-actor-kind-13.glb",
     "shared/grappling/lock-up/lock-up-target-kind-13.glb", 31),
    ("weak_grab_vs_stance", 11892, 11737,
     "shared/grappling/lock-up/grapple-attempt-weak.glb",
     "shared/standing/stances/standing-movement-style-0.glb", 23),
    ("strong_grab_vs_stance", 11893, 11737,
     "shared/grappling/lock-up/grapple-attempt-strong.glb",
     "shared/standing/stances/standing-movement-style-0.glb", 35),
    ("slap_ref", 13201, 13202,
     "moves/grappling/front-grapple/headlock-and-punch.glb",
     "moves/grappling/front-grapple/headlock-and-punch-target.glb", 10),
]

_cache = {}


def _get_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    sc.render.fps, sc.render.fps_base = 30, 1.0
    bpy.context.window.scene = sc
    return sc


def build():
    sc = _get_scene()
    root = bpy.data.collections.get(ROOT) or bpy.data.collections.new(ROOT)
    if root.name not in sc.collection.children:
        sc.collection.children.link(root)
    vl = sc.view_layers[0]

    def imp(rel_path, coll, prefix, color):
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(REPO, "assets/animations", rel_path))
        arm = None
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.type == "ARMATURE":
                o.name, arm = prefix + "_armature", o
            elif o.parent and o.parent.type == "ARMATURE":
                o.name, o.color = prefix + "_mesh", color
            else:
                bpy.data.objects.remove(o)
        if arm.animation_data and arm.animation_data.action:
            arm.animation_data.action.name = prefix + "_action"
        arm.data.display_type = "WIRE"
        return arm

    for tag, af, tf, apath, tpath, _n in PAIRS:
        if any(c.get("pair_tag") == tag for c in root.children):
            continue
        coll = bpy.data.collections.new(f"Pair_{tag}")
        root.children.link(coll)
        coll["pair_tag"], coll["actor_file"], coll["target_file"] = tag, af, tf
        imp(apath, coll, f"{tag}_A", (0.25, 0.45, 1.0, 1))
        T = imp(tpath, coll, f"{tag}_T", (1.0, 0.35, 0.25, 1))
        e = bpy.data.objects.new(f"{tag}_placement", None)
        e.empty_display_type, e.empty_display_size = "ARROWS", 0.3
        coll.objects.link(e)
        T.parent = e
        T.matrix_parent_inverse.identity()
    print(f"Built {len(PAIRS)} pairs in scene '{SCENE}'.")


def show(tag, t=(0.0, 0.0, 0.0), yaw=0.0, frame=None):
    _get_scene()
    for c in bpy.data.collections[ROOT].children:
        on = c.get("pair_tag") == tag
        c.hide_viewport = c.hide_render = not on
    e = bpy.data.objects[f"{tag}_placement"]
    e.location = (t[0], -t[2], t[1])
    e.rotation_euler = (0.0, 0.0, math.radians(yaw))
    if frame is not None:
        bpy.context.scene.frame_set(frame)
    return e


def _polybones(o):
    names = {g.index: g.name for g in o.vertex_groups}
    vb = [names[max(v.groups, key=lambda g: g.weight).group] for v in o.data.vertices]
    return [vb[p.vertices[0]] for p in o.data.polygons]


def cache(tag, frames):
    sc = _get_scene()
    e = bpy.data.objects[f"{tag}_placement"]
    keep = (tuple(e.location), tuple(e.rotation_euler), sc.frame_current)
    show(tag)
    A, T = bpy.data.objects[f"{tag}_A_mesh"], bpy.data.objects[f"{tag}_T_mesh"]
    polys = [tuple(p.vertices) for p in A.data.polygons]
    ab, tb = _polybones(A), _polybones(T)
    data = {}
    for f in frames:
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        vs = []
        for o in (A, T):
            ev = o.evaluated_get(dg)
            m = ev.to_mesh()
            mw = ev.matrix_world
            vs.append(np.array([tuple(mw @ v.co) for v in m.vertices]))
            ev.to_mesh_clear()
        data[f] = (vs[0], vs[1], BVHTree.FromPolygons(vs[0].tolist(), polys))
    _cache[tag] = dict(
        data=data, polys=polys, ab=ab, tb=tb,
        acore=[b in CORE for b in ab], tcore=[b in CORE for b in tb],
        aupper=[b in UPPER_CONTACT for b in ab], tupper=[b in UPPER_CONTACT for b in tb],
        atorso=[b in TORSO_TARGET for b in ab], ttorso=[b in TORSO_TARGET for b in tb],
    )
    e.location, e.rotation_euler = keep[0], keep[1]
    sc.frame_set(keep[2])


def eval_placement(tag, yaw, x, z, frames=None):
    C = _cache[tag]
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    f_list = sorted(C["data"].keys()) if frames is None else frames
    per_f = []
    max_core = core_frames = contact_frames = grip_frames = 0
    for f in f_list:
        va, vt, ta = C["data"][f]
        q = np.empty_like(vt)
        q[:, 0] = vt[:, 0] * c - vt[:, 1] * s + x
        q[:, 1] = vt[:, 0] * s + vt[:, 1] * c - z
        q[:, 2] = vt[:, 2]
        pr = ta.overlap(BVHTree.FromPolygons(q.tolist(), C["polys"]))
        core = sum(1 for i, j in pr if C["acore"][i] and C["tcore"][j])
        grip = sum(1 for i, j in pr if (C["aupper"][i] and C["ttorso"][j]) or (C["tupper"][j] and C["atorso"][i]))
        parts = {}
        for i, j in pr:
            k = f"{C['ab'][i]}>{C['tb'][j]}"
            parts[k] = parts.get(k, 0) + 1
        max_core = max(max_core, core)
        core_frames += core > 0
        contact_frames += len(pr) > 0
        grip_frames += grip > 0
        per_f.append(dict(
            frame=f, core=core, total=len(pr), grip=grip,
            top=sorted(parts.items(), key=lambda kv: -kv[1])[:3],
        ))
    return dict(
        yaw=yaw, x=round(x, 3), z=round(z, 3),
        max_core=max_core, core_frames=core_frames,
        contact_frames=contact_frames, grip_frames=grip_frames,
        frames=per_f,
    )


def sweep(tag, yaws, xs, zs, frames=None):
    rows = []
    for yaw in yaws:
        for x in xs:
            for z in zs:
                r = eval_placement(tag, yaw, x, z, frames)
                rows.append({k: v for k, v in r.items() if k != "frames"})
    return rows


def _camera(sc):
    cam = bpy.data.objects.get("VPG_grapple_camera")
    if not cam:
        cam = bpy.data.objects.new("VPG_grapple_camera", bpy.data.cameras.new("VPG_grapple_camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


def _frame_view(sc, cam, objs, frames, direction):
    pts = []
    for f in frames:
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        for o in objs:
            ev = o.evaluated_get(dg)
            pts += [ev.matrix_world @ mathutils.Vector(b) for b in ev.bound_box]
    lo = mathutils.Vector([min(p[i] for p in pts) for i in range(3)])
    hi = mathutils.Vector([max(p[i] for p in pts) for i in range(3)])
    centre, size = (lo + hi) / 2, (hi - lo).length
    d = mathutils.Vector(direction).normalized()
    cam.location = centre + d * (size + 4)
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.ortho_scale = size * 1.08
    cam.data.clip_end = size * 4 + 20


def render_pair_views(tag, t, yaw, frames, out_prefix, views=None):
    views = views or {"side": (1, 0.25, 0.2), "front34": (0.65, 0.95, 0.4), "top": (0, 0.0001, 1)}
    sc = _get_scene()
    keep = (sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light, sc.display.shading.color_type = "STUDIO", "OBJECT"
    sc.render.resolution_x, sc.render.resolution_y = 420, 420
    cam = _camera(sc)
    out = os.path.join(PACKET_DIR, "screenshots", "raw")
    os.makedirs(out, exist_ok=True)
    show(tag, t, yaw)
    objs = [bpy.data.objects[f"{tag}_A_mesh"], bpy.data.objects[f"{tag}_T_mesh"]]
    written = []
    for vname, vec in views.items():
        _frame_view(sc, cam, objs, frames, vec)
        for f in frames:
            sc.frame_set(f)
            path = os.path.join(out, f"{out_prefix}_{vname}_f{f:03d}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True)
            written.append(path)
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = keep
    return written
