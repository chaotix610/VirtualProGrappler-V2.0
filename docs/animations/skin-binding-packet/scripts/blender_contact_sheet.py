# DEV-04 contact-sheet renders (Blender 5.0, EEVEE). Imports the posed GLBs written by pose_scene.mjs, checks that
# Blender's own import and posing puts every rig joint on the simulation joint, then renders each panel twice: the
# skinned meshes on a floor with the simulation's axes, and the simulation's joints and bones alone on a transparent
# film. sheet.py lays the overlay on top.
#
#   node docs/animations/skin-binding-packet/scripts/pose_scene.mjs <posed dir>
#   blender -b --python docs/animations/skin-binding-packet/scripts/blender_contact_sheet.py -- <posed dir> <render dir>
#   python3 docs/animations/skin-binding-packet/scripts/sheet.py <render dir> <posed dir>/panels.json <output dir>
#
# Over Blender MCP, run the same functions in short calls (the add-on drops replies on long calls): setup(), then
# check_joints(), then render_panels(start, stop) for about five panels per call. Everything lives in a new scene,
# "DEV04_contact"; remove_scene() deletes it and its data afterwards.
#
# glTF -> Blender axes: (x, y, z) -> (x, -z, y). The importer maps glTF time t to frame 24 t, so panel i is frame 24 i.
import json
import math
import os
import sys

import bmesh
import bpy
import mathutils

SCENE = "DEV04_contact"
MODELS = ["austin", "austin2", "akiman", "clip"]
ARMATURES = {"austin": "steveaustin", "austin2": "steveaustin.001", "akiman": "akiman"}
RIG = ["Pelvis", "LowerAbdomen", "UpperBody", "Neck", "Head", "LeftLowerLeg", "LeftUpperLeg", "LeftFoot", "LeftHand",
       "LeftFingers", "LeftForearm", "LeftUpperArm", "RightLowerLeg", "RightUpperLeg", "RightFoot", "RightForearm",
       "RightHand", "RightFingers", "RightUpperArm"]
PARENTS = [-1, 0, 1, 2, 3, 6, 0, 5, 10, 8, 11, 2, 13, 0, 12, 18, 15, 16, 2]
COLORS = {"austin": (1.0, 0.42, 0.08, 1), "austin2": (1.0, 0.42, 0.08, 1), "akiman": (0.05, 0.75, 1.0, 1), "clip": (0.95, 0.95, 0.2, 1)}
STATE = {}


def bl(v):
    return mathutils.Vector((v[0], -v[2], v[1]))


def coll(name):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(c)
    return c


def emission(name, color):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs[0].default_value = color
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(e.outputs[0], out.inputs[0])
    return m


def curve_object(name, collection, depth, material):
    cu = bpy.data.curves.get(name) or bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = depth
    cu.splines.clear()
    ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, cu)
    if ob.name not in collection.objects:
        collection.objects.link(ob)
    if not cu.materials:
        cu.materials.append(material)
    return ob


def segment(cu, a, b):
    sp = cu.splines.new("POLY")
    sp.points.add(1)
    sp.points[0].co = (*a, 1)
    sp.points[1].co = (*b, 1)


def aim(ob, target):
    ob.rotation_euler = (mathutils.Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def setup(posed_dir, render_dir):
    STATE.update(posed=posed_dir, renders=render_dir, panels=json.load(open(os.path.join(posed_dir, "panels.json"))))
    scene = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    if bpy.context.window:
        bpy.context.window.scene = scene
    for name in MODELS:
        c = coll("D4_" + name)
        bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[c.name]
        bpy.ops.import_scene.gltf(filepath=os.path.join(posed_dir, name + ".glb"))
    for lc in bpy.context.view_layer.layer_collection.children:
        if lc.name in ("glTF_not_exported", "Collection"):
            lc.exclude = True  # importer bone shapes; the default collection
    # Markers: 19 spheres and a bone curve per figure.
    mk = coll("D4_markers")
    sphere = bpy.data.meshes.get("m_sphere")
    if not sphere:
        sphere = bpy.data.meshes.new("m_sphere")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.022)
        bm.to_mesh(sphere)
        bm.free()
        sphere.materials.append(None)
    for key in MODELS:
        mat = emission("mk_" + key, COLORS[key])
        for j in range(19):
            ob = bpy.data.objects.get(f"m_{key}_{j}") or bpy.data.objects.new(f"m_{key}_{j}", sphere)
            if ob.name not in mk.objects:
                mk.objects.link(ob)
            ob.material_slots[0].link = "OBJECT"
            ob.material_slots[0].material = mat
        curve_object("sticks_" + key, mk, 0.008, mat)
    curve_object("d4_heading", mk, 0.01, emission("d4_heading", (1.0, 0.85, 0.0, 1)))
    curve_object("d4_heights", mk, 0.004, emission("d4_heights", (0.1, 0.1, 0.1, 1)))
    # Environment: the mat at 0.9 m, a 0.5 m grid, the simulation's +X (red) and +Z (blue, yaw 0) axes.
    env = coll("D4_env")

    def obj(name, data):
        ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, data)
        if ob.name not in env.objects:
            env.objects.link(ob)
        return ob
    fm = bpy.data.meshes.get("d4_floor") or bpy.data.meshes.new("d4_floor")
    if not fm.vertices:
        fm.from_pydata([(-4, -4, 0), (4, -4, 0), (4, 4, 0), (-4, 4, 0)], [], [(0, 1, 2, 3)])
        fmat = bpy.data.materials.new("d4_floor")
        fmat.use_nodes = True
        b = next(n for n in fmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (0.32, 0.36, 0.42, 1)
        b.inputs["Roughness"].default_value = 0.9
        fm.materials.append(fmat)
    obj("d4_floor", fm).location = (0, 0, 0.9)
    grid = curve_object("d4_grid", env, 0.003, emission("d4_grid", (0.12, 0.13, 0.15, 1)))
    for i in range(-8, 9):
        v = i * 0.5
        segment(grid.data, (v, -4, 0.902), (v, 4, 0.902))
        segment(grid.data, (-4, v, 0.902), (4, v, 0.902))
    for name, end, color in [("d4_axis_x", (1.2, 0, 0.905), (0.9, 0.1, 0.1, 1)), ("d4_axis_z", (0, -1.2, 0.905), (0.15, 0.35, 1.0, 1))]:
        segment(curve_object(name, env, 0.012, emission(name, color)).data, (0, 0, 0.905), end)
    for name, text, loc, color in [("d4_lbl_x", "+X", (1.3, 0, 0.91), (0.9, 0.1, 0.1, 1)), ("d4_lbl_z", "+Z (yaw 0)", (0.05, -1.35, 0.91), (0.15, 0.35, 1.0, 1))]:
        cu = bpy.data.curves.get(name) or bpy.data.curves.new(name, "FONT")
        cu.body, cu.size = text, 0.16
        if not cu.materials:
            cu.materials.append(emission(name + "m", color))
        ob = obj(name, cu)
        ob.location, ob.rotation_euler = loc, (math.radians(90), 0, math.radians(34))
    sun = bpy.data.lights.get("d4_sun") or bpy.data.lights.new("d4_sun", "SUN")
    sun.energy = 3.0
    obj("d4_sun", sun).rotation_euler = (math.radians(50), 0, math.radians(30))
    world = bpy.data.worlds.get("d4_world") or bpy.data.worlds.new("d4_world")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.62, 0.66, 0.72, 1), 0.9
    scene.world = world
    cam = bpy.data.cameras.get("d4_cam") or bpy.data.cameras.new("d4_cam")
    scene.camera = obj("d4_cam", cam)
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError as error:  # the message lists this build's engines
        print(error)
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 720, 540, 100
    scene.eevee.taa_render_samples = 16
    scene.render.image_settings.file_format = "PNG"


def check_joints():
    """Worst distance (m) between Blender's posed bone heads and the simulation joints, render-scale panels only."""
    scene, worst, count = bpy.context.scene, 0.0, 0
    for p in STATE["panels"]:
        if p["scale"] != 0.01:
            continue
        scene.frame_set(24 * p["index"])
        for key, name in ARMATURES.items():
            m = p["members"].get(key)
            if not m or not m["sim"]:
                continue
            ob = bpy.data.objects[name]
            for j, bone in enumerate(RIG):
                h = ob.matrix_world @ ob.pose.bones[bone].head
                x, y, z = m["sim"][j]
                worst = max(worst, (h - bl((x, y, z + m["offsetZ"]))).length)
                count += 1
    print(f"check_joints: {count} joints, worst {worst:.3e} m")
    return worst


def set_panel(p):
    bpy.context.scene.frame_set(24 * p["index"])
    for key in MODELS:
        m = p["members"].get(key)
        sim = m["sim"] if m and m["sim"] else None
        obs = [bpy.data.objects[f"m_{key}_{j}"] for j in range(19)]
        sticks = bpy.data.objects["sticks_" + key]
        sticks.data.splines.clear()
        for ob in obs + [sticks]:
            ob.hide_render = sim is None
        if sim is None:
            continue
        pts = [bl((s[0], s[1], s[2] + m["offsetZ"])) for s in sim]
        for j, ob in enumerate(obs):
            ob.location = pts[j]
        for j, parent in enumerate(PARENTS):
            if parent >= 0:
                segment(sticks.data, pts[parent], pts[j])
    arrow = bpy.data.objects["d4_heading"]
    arrow.data.splines.clear()
    who = None if p["sheet"] != "headings" else p["members"].get("akiman" if p["row"] == "getup" else "austin")
    arrow.hide_render = who is None
    if who:
        x, y, z = (v / 100 for v in who["position"])
        a = math.radians(who["yaw"])
        segment(arrow.data, bl((x, y + 0.01, z)), bl((x + 0.7 * math.sin(a), y + 0.01, z + 0.7 * math.cos(a))))
    heights = bpy.data.objects["d4_heights"]
    heights.data.splines.clear()
    heights.hide_render = p["row"] != "stance"
    if p["row"] == "stance":  # stance tops of head above the mat: 165.07 (0.01) and 181.03 (authored) game units
        for h in (0.9 + 1.6507, 0.9 + 1.8103):
            segment(heights.data, (0.6, -2.3, h), (0.6, 0.5, h))
    cam = bpy.data.objects["d4_cam"]
    STATE["axes_hidden"] = p["sheet"] == "scale" and p["row"] != "bind"
    if p["sheet"] == "headings":
        cam.data.type, cam.data.lens, cam.location = "PERSP", 36, (2.9, -4.3, 3.1)
        aim(cam, (0.1, -0.25, 1.85))
        return
    cam.data.type = "ORTHO"
    if p["row"] == "bind":
        cam.location, cam.data.ortho_scale = (6, 0, 1.3), 3.4
        aim(cam, (0, 0, 1.3))
    elif p["row"] == "stance":
        cam.location, cam.data.ortho_scale = (6, -0.7, 1.85), 3.0
        aim(cam, (0, -0.7, 1.85))
    else:
        cam.location, cam.data.ortho_scale = (0.32, -6, 1.80), 2.6
        aim(cam, (0.32, 0, 1.80))


AXES = ("d4_lbl_x", "d4_lbl_z", "d4_axis_x", "d4_axis_z")


def set_pass(markers_only):
    for name in MODELS:
        bpy.data.collections["D4_" + name].hide_render = markers_only
    for ob in bpy.data.collections["D4_env"].objects:
        if ob.type not in ("CAMERA", "LIGHT"):
            ob.hide_render = markers_only or (ob.name in AXES and STATE.get("axes_hidden", False))
    bpy.data.collections["D4_markers"].hide_render = not markers_only
    bpy.context.scene.render.film_transparent = markers_only


def render_panels(start=0, stop=None):
    os.makedirs(STATE["renders"], exist_ok=True)
    for p in STATE["panels"][start:stop]:
        set_panel(p)
        for markers_only in (False, True):
            set_pass(markers_only)
            bpy.context.scene.render.filepath = os.path.join(STATE["renders"], f"panel_{p['index']:02d}_{'mk' if markers_only else 'mesh'}.png")
            bpy.ops.render.render(write_still=True)
        set_pass(False)


def remove_scene():
    for name in MODELS + ["markers", "env"]:
        c = bpy.data.collections.get("D4_" + name)
        if c:
            for ob in list(c.objects):
                bpy.data.objects.remove(ob, do_unlink=True)
            bpy.data.collections.remove(c)
    for ob in [o for o in bpy.data.objects if o.name.startswith("root_motion") or (o.users_collection and o.users_collection[0].name == "glTF_not_exported")]:
        bpy.data.objects.remove(ob, do_unlink=True)
    scene = bpy.data.scenes.get(SCENE)
    if scene:
        bpy.data.scenes.remove(scene)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.curves, bpy.data.materials, bpy.data.images, bpy.data.actions,
                  bpy.data.cameras, bpy.data.lights, bpy.data.worlds):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


if __name__ == "__main__" and "--" in sys.argv:
    posed, renders = sys.argv[sys.argv.index("--") + 1:][:2]
    setup(posed, renders)
    if check_joints() > 1e-4:
        raise SystemExit("Blender's posed joints do not match the simulation joints")
    render_panels()
