"""Blender 5.0.1 visual review for Package E (recovery, stun, lying, get-up, roll-away clips).

Run inside Blender (Blender MCP `execute_blender_code` or the Text Editor). The script is
idempotent: re-executing it only redefines functions; imported clips are reused by name.

    exec(open("<repo>/docs/animations/recovery-source-packet/scripts/recovery_review.py").read())
    build(FILES)                      # imports every GLB once into scene "VPG Recovery Clip Review"
    render_job("stun")                # writes screenshots/raw/*.png (see JOBS)
    ...                               # then run scripts/build_sheets.py outside Blender

Rules: creates and uses only the new scene "VPG Recovery Clip Review" and its collection
`VPG_RecoveryReview`; never edits other scenes, never saves the .blend, never writes a GLB.
Conventions: glTF/engine metres, +Y up, wrestler faces +Z. Blender's importer maps engine
(x, y, z) -> Blender (x, -z, y), so engine forward (+Z) is Blender -Y. Scene fps = 30, so
Blender frame f == baked sample f. Each clip is shown with its raw baked root travel (the
pelvis carries the absolute position), over a 0.5 m floor grid with engine +X (red) and
engine +Z / facing (blue) axis bars at the origin.
"""
import math
import os

import bpy
import mathutils

REPO = globals().get("VPG_REPO") or "/home/chris/orca/workspaces/VirtualProGrappler-V2/pkg-e-recovery-packet"
PACKET = os.path.join(REPO, "docs/animations/recovery-source-packet")
RAW = os.path.join(PACKET, "screenshots", "raw")
SCENE = "VPG Recovery Clip Review"
ROOT = "VPG_RecoveryReview"

FILES = {
    # stun (50 / 51 / 52)
    12556: "shared/standing/stances/dazed-on-the-feet-kind-1.glb",
    12557: "shared/standing/stances/dazed-on-the-feet-kind-2.glb",
    12558: "shared/standing/stances/dazed-on-the-feet-kind-3.glb",
    12559: "shared/standing/stances/dazed-on-the-feet-kind-4.glb",
    12562: "shared/standing/stances/doubled-over-after-a-move.glb",
    12563: "shared/standing/stances/doubled-over-after-a-move-straightening-up.glb",
    12075: "shared/turnbuckle/corner/hung-upside-down-in-the-corner.glb",
    12076: "shared/turnbuckle/corner/hanging-upside-down-in-the-corner.glb",
    12081: "shared/turnbuckle/corner/hanging-upside-down-in-the-corner-dropping-down.glb",
    # lying (49)
    **{12877 + i: f"shared/ground/lying/lying-on-the-mat-pose-{i + 1}.glb" for i in range(24)},
    12202: "shared/ground/lying/lying-on-the-mat-pose-25.glb",
    12227: "shared/ground/lying/lying-on-the-mat-pose-26.glb",
    12520: "shared/ground/lying/lying-on-the-mat-pose-27.glb",
    12521: "shared/ground/lying/lying-on-the-mat-pose-28.glb",
    12603: "shared/hit-reactions/knocked-flat-kind-2.glb",
    # get-up (79 / 78)
    12153: "shared/ground/getting-up/getting-up-kind-1.glb",
    12154: "shared/ground/getting-up/getting-up-kind-1-step-2.glb",
    12155: "shared/ground/getting-up/getting-up-kind-1-step-3.glb",
    12156: "shared/ground/getting-up/getting-up-kind-1-step-4.glb",
    12158: "shared/ground/getting-up/getting-up-kind-3.glb",
    12161: "shared/ground/getting-up/getting-up-kind-3-step-4.glb",
    12166: "shared/ground/getting-up/getting-up-kind-8.glb",
    12220: "shared/ground/getting-up/getting-up-kind-6.glb",
    12245: "shared/ground/getting-up/getting-up-kind-7.glb",
    12171: "shared/ground/getting-up/getting-up-kind-4.glb",
    12157: "shared/ground/getting-up/getting-up-kind-2.glb",
    12172: "shared/ground/getting-up/getting-up-kind-5.glb",
    12162: "shared/ropes/falling-over-the-top-rope-12162.glb",
    12163: "shared/ropes/falling-over-the-top-rope-12163.glb",
    12519: "shared/standing/stances/back-to-a-stance-after-an-action-stances.glb",
    # roll (153) and posture rolls
    12135: "shared/ground/rolling/rolling-sideways-on-the-mat-one-way.glb",
    12136: "shared/ground/rolling/rolling-sideways-on-the-mat-one-way-other-side.glb",
    12137: "shared/ground/rolling/rolling-sideways-on-the-mat-other-way.glb",
    12138: "shared/ground/rolling/rolling-sideways-on-the-mat-other-way-other-side.glb",
    12139: "shared/ground/rolling/rolling-sideways-on-the-mat-rolling-on-one-way.glb",
    12140: "shared/ground/rolling/rolling-sideways-on-the-mat-rolling-on-other-way.glb",
    12204: "shared/ground/rolling/rolling-on-the-mat-kind-1.glb",
    12218: "shared/ground/rolling/rolling-on-the-mat-kind-2.glb",
    12229: "shared/ground/rolling/rolling-on-the-mat-kind-3.glb",
    12243: "shared/ground/rolling/rolling-on-the-mat-kind-4.glb",
}

# Engine-space camera directions (from the subject toward the eye), converted below.
VIEWS = {
    "side": (1.0, 0.25, 0.0),      # from the wrestler's left (engine +X): forward/back + height
    "front34": (0.55, 0.45, 0.85),  # front-left-above
    "top": (0.0, 1.0, 0.0001),     # from above; engine +Z (facing) points up in the image
    "feet": (0.0, 0.45, 1.0),      # from engine +Z (in front / at the feet of a face-up body)
}

COLORS = {"subject": (0.85, 0.62, 0.42, 1.0), "grid": (0.55, 0.57, 0.6, 1.0),
          "x": (0.9, 0.15, 0.12, 1.0), "z": (0.15, 0.35, 0.95, 1.0)}


def eng(v):
    """Engine (x, y, z) -> Blender (x, -z, y)."""
    return mathutils.Vector((v[0], -v[2], v[1]))


def scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    sc.render.fps, sc.render.fps_base = 30, 1.0
    if bpy.context.window.scene != sc:
        bpy.context.window.scene = sc
    root = bpy.data.collections.get(ROOT)
    if not root:
        root = bpy.data.collections.new(ROOT)
    if root.name not in sc.collection.children:
        sc.collection.children.link(root)
    return sc, root


def _bar(name, coll, center, size, color):
    ob = bpy.data.objects.get(name)
    if ob:
        return ob
    me = bpy.data.meshes.new(name)
    hx, hy, hz = (s / 2 for s in size)
    vs = [(x, y, z) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(vs, [], fs)
    ob = bpy.data.objects.new(name, me)
    ob.location = center
    ob.color = color
    coll.objects.link(ob)
    return ob


def reference_geometry():
    sc, root = scene()
    coll = bpy.data.collections.get("VPG_RecoveryReview_reference")
    if not coll:
        coll = bpy.data.collections.new("VPG_RecoveryReview_reference")
        root.children.link(coll)
    for i in range(-4, 5):  # 0.5 m grid, engine x and z in [-2, 2]
        a = i * 0.5
        _bar(f"vpgrec_grid_x{i}", coll, eng((a, -0.003, 0)), (0.006, 4.0, 0.002), COLORS["grid"])
        _bar(f"vpgrec_grid_z{i}", coll, eng((0, -0.003, a)), (4.0, 0.006, 0.002), COLORS["grid"])
    _bar("vpgrec_axis_x", coll, eng((0.25, 0.0, 0)), (0.5, 0.025, 0.012), COLORS["x"])
    _bar("vpgrec_axis_z", coll, eng((0, 0.0, 0.25)), (0.025, 0.5, 0.012), COLORS["z"])
    return coll


def build(files=None):
    sc, root = scene()
    reference_geometry()
    vl = sc.view_layers[0]
    done = []
    for fid, rel in (files or FILES).items():
        name = f"vpgrec_{fid}"
        if bpy.data.collections.get(name):
            continue
        coll = bpy.data.collections.new(name)
        root.children.link(coll)
        coll["animation_file"] = fid
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(REPO, "assets/animations", rel))
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.type == "ARMATURE":
                o.name = name + "_armature"
                o.data.display_type = "WIRE"
                if o.animation_data and o.animation_data.action:
                    o.animation_data.action.name = name + "_action"
            elif o.type == "MESH":
                o.name, o.color = name + "_mesh", COLORS["subject"]
            else:
                bpy.data.objects.remove(o)
        coll.hide_render = coll.hide_viewport = True
        done.append(fid)
    return done


def solo(fid):
    root = bpy.data.collections[ROOT]
    for c in root.children:
        if c.name == "VPG_RecoveryReview_reference":
            c.hide_render = c.hide_viewport = False
            continue
        on = c.get("animation_file") == fid
        c.hide_render = c.hide_viewport = not on


def _camera(sc):
    cam = bpy.data.objects.get("vpgrec_camera")
    if not cam:
        cam = bpy.data.objects.new("vpgrec_camera", bpy.data.cameras.new("vpgrec_camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


def _aim(cam, centre, eye_dir, size, up_engine=(0, 1, 0)):
    d = eng(eye_dir).normalized()
    up = eng(up_engine) if abs(eye_dir[1]) < 0.9 else eng((0, 0, 1))
    z = d
    x = up.cross(z).normalized()
    y = z.cross(x)
    m = mathutils.Matrix((x, y, z)).transposed()
    cam.matrix_world = mathutils.Matrix.Translation(centre + d * (size + 5)) @ m.to_4x4()
    cam.data.ortho_scale = size
    cam.data.clip_end = size * 4 + 30


def _bounds(sc, fid, frames):
    mesh = bpy.data.objects[f"vpgrec_{fid}_mesh"]
    pts = []
    for f in frames:
        sc.frame_set(f)
        ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        pts += [ev.matrix_world @ mathutils.Vector(b) for b in ev.bound_box]
    pts.append(mathutils.Vector((0, 0, 0)))
    lo = mathutils.Vector([min(p[i] for p in pts) for i in range(3)])
    hi = mathutils.Vector([max(p[i] for p in pts) for i in range(3)])
    return (lo + hi) / 2, max((hi - lo).length * 1.08, 1.4)


def render_clip(fid, frames, views, prefix=None, res=300):
    sc, _ = scene()
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_shadows = False
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    if sc.world is None or sc.world.name != "vpgrec_world":  # this scene's own world only
        w = bpy.data.worlds.get("vpgrec_world") or bpy.data.worlds.new("vpgrec_world")
        w.color = (0.13, 0.135, 0.15)
        sc.world = w
    cam = _camera(sc)
    solo(fid)
    os.makedirs(RAW, exist_ok=True)
    centre, size = _bounds(sc, fid, frames)
    out = []
    for v in views:
        _aim(cam, centre, VIEWS[v], size)
        for f in frames:
            sc.frame_set(f)
            p = os.path.join(RAW, f"{prefix or fid}_{v}_f{f:03d}.png")
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            out.append(p)
    return out


def last(fid):
    a = bpy.data.objects[f"vpgrec_{fid}_armature"].animation_data.action
    return int(round(a.frame_range[1]))


def even(fid, n=5):
    e = last(fid)
    return sorted({round(i * e / (n - 1)) for i in range(n)})


JOBS = {
    "stun": [(f, ("side", "front34")) for f in (12556, 12557, 12558, 12559, 12562, 12563, 12075, 12076, 12081)],
    "lying": [(f, ("front34",)) for f in list(range(12877, 12901)) + [12202, 12227, 12520, 12521]],
    "getup_a": [(f, ("side",)) for f in (12603, 12153, 12158, 12166, 12220, 12245, 12171, 12157, 12172)],
    "getup_b": [(f, ("side",)) for f in (12154, 12155, 12156, 12161, 12162, 12163)],
    "roll": [(f, ("top", "feet")) for f in (12135, 12137, 12136, 12138, 12139, 12140, 12204, 12218, 12229, 12243)],
}


def render_job(job, start=0, count=None):
    items = JOBS[job][start:start + count if count else None]
    written = []
    for fid, views in items:
        frames = [0] if job == "lying" else even(fid, 6 if job.startswith("getup") else 5)
        written += render_clip(fid, frames, views)
    return written
