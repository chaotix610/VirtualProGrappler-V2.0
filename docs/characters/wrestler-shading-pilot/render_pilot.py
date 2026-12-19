"""Render helpers for the wrestler shading pilot (Blender 5.0.1, live MCP session).

Everything happens in the scene "VPG Wrestler Shading Pilot"; the default
"Scene" is never touched and nothing is saved. GLBs are loaded with Blender's
own glTF importer (merge_vertices off), so the renders show exactly the
NORMAL/TEXCOORD_0 data stored in each file.

    ns = {"__name__": "vpg_render_pilot"}
    exec(open(PATH).read(), ns)
    ns["setup_scene"]()
    ns["load"]("steve_austin_orig", "assets/characters/models/steve_austin.glb", x=0.0)
    ns["shot"]("/tmp/out.png", mode="clay", center=(0, 0, 0.95), ortho=2.1, view="front")

Each call stays well under the MCP reply limit (~20 s); keep renders small.
"""

import math
import os

import bpy
from mathutils import Euler, Vector

PILOT_SCENE = "VPG Wrestler Shading Pilot"
VIEWS = {  # camera direction from target, in Blender axes (imported model faces +Y)
    "front": Vector((0.0, 1.0, 0.0)),
    "three_quarter": Vector((-0.70, 0.70, 0.12)),
    "side": Vector((1.0, 0.0, 0.0)),
    "back": Vector((0.0, -1.0, 0.0)),
}


def scene():
    sc = bpy.data.scenes.get(PILOT_SCENE) or bpy.data.scenes.new(PILOT_SCENE)
    win = bpy.context.window
    if win is not None and win.scene != sc:
        win.scene = sc
    return sc


def _engine(sc, wanted):
    try:
        sc.render.engine = wanted
    except TypeError as err:  # message lists the valid engines
        raise RuntimeError(f"Cannot use {wanted}: {err}")


def setup_scene(resolution=(640, 960)):
    sc = scene()
    sc.render.resolution_x, sc.render.resolution_y = resolution
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.get("pilot_world") or bpy.data.worlds.new("pilot_world")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.32, 0.33, 0.35, 1.0)
    bg.inputs[1].default_value = 0.55
    sc.world = world
    rig = bpy.data.collections.get("pilot_rig") or bpy.data.collections.new("pilot_rig")
    if rig.name not in sc.collection.children:
        sc.collection.children.link(rig)
    cam = bpy.data.objects.get("pilot_cam")
    if cam is None:
        cam = bpy.data.objects.new("pilot_cam", bpy.data.cameras.new("pilot_cam"))
        rig.objects.link(cam)
    sc.camera = cam
    for name, energy, rot in (("pilot_key", 3.2, (52, 0, -35)), ("pilot_fill", 1.1, (65, 0, 60)),
                              ("pilot_rim", 2.0, (110, 0, 170))):
        light = bpy.data.objects.get(name)
        if light is None:
            light = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
            rig.objects.link(light)
        light.data.energy = energy
        light.data.angle = math.radians(8)
        light.rotation_euler = Euler([math.radians(a) for a in rot])
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "SINGLE"
    sc.display.shading.single_color = (0.72, 0.70, 0.68)
    sc.display.shading.show_specular_highlight = True
    sc.display.shading.show_cavity = False
    sc.display.shading.show_object_outline = False
    sc.display.shading.background_type = "WORLD"
    return sc


def load(label, path, x=0.0, rest=True, action=None, frame=None):
    """Import one GLB into its own collection, offset along X."""
    sc = scene()
    old = bpy.data.collections.get(label)
    if old is not None:
        clear(label)
    col = bpy.data.collections.new(label)
    sc.collection.children.link(col)
    layer = bpy.context.view_layer.layer_collection.children[col.name]
    bpy.context.view_layer.active_layer_collection = layer
    before = set(bpy.data.objects)
    actions_before = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    new = [o for o in bpy.data.objects if o not in before]
    col["vpg_actions"] = sorted(a.name for a in bpy.data.actions if a not in actions_before)
    arm = next(o for o in new if o.type == "ARMATURE")
    mesh = next(o for o in new if o.type == "MESH" and o.parent == arm)
    for o in new:
        if o.type != "MESH" or o.parent != arm:
            o.hide_render = o.hide_viewport = True
    arm.location.x = x
    arm.data.pose_position = "REST" if rest else "POSE"
    if action is not None:
        set_action(label, action, frame)
    for mat in mesh.data.materials:
        if mat is None or not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE":
                node.interpolation = "Closest"   # sampler is NEAREST in the GLB
    return arm.name, mesh.name


def _armature(label):
    return next(o for o in bpy.data.collections[label].objects if o.type == "ARMATURE")


def set_action(label, base, frame=None, rest=False):
    """Pose one import with its own copy of the named glTF animation."""
    names = bpy.data.collections[label].get("vpg_actions", [])
    name = next(n for n in names if n == base or n.startswith(base + "."))
    arm = _armature(label)
    arm.animation_data.use_nla = False   # the importer adds one NLA track per animation
    arm.animation_data.action = bpy.data.actions[name]
    arm.data.pose_position = "REST" if rest else "POSE"
    if frame is not None:
        scene().frame_set(frame)
    return name


def bbox(label):
    """World-space bounds of the evaluated (posed) wrestler mesh."""
    arm = _armature(label)
    mesh = next(o for o in bpy.data.collections[label].objects if o.type == "MESH" and o.parent == arm)
    bpy.context.view_layer.update()      # evaluate the current pose first
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = mesh.evaluated_get(depsgraph)
    data = evaluated.to_mesh()
    points = [evaluated.matrix_world @ v.co for v in data.vertices]
    evaluated.to_mesh_clear()
    lo = Vector([min(p[i] for p in points) for i in range(3)])
    hi = Vector([max(p[i] for p in points) for i in range(3)])
    return lo, hi


def clear(label):
    col = bpy.data.collections.get(label)
    if col is None:
        return
    meshes, arms = set(), set()
    actions = [bpy.data.actions.get(n) for n in col.get("vpg_actions", [])]
    for o in list(col.objects):
        if o.type == "MESH":
            meshes.add(o.data)
        if o.type == "ARMATURE":
            arms.add(o.data)
        bpy.data.objects.remove(o)
    for action in actions:
        if action is not None:
            bpy.data.actions.remove(action)
    bpy.data.collections.remove(col)
    for m in meshes:
        if m.users == 0:
            bpy.data.meshes.remove(m)
    for a in arms:
        if a.users == 0:
            bpy.data.armatures.remove(a)


def solo(labels):
    """Render only the named import collections (plus the light rig)."""
    sc = scene()
    for col in sc.collection.children:
        if col.name in ("pilot_rig",):
            continue
        col.hide_render = col.name not in labels
        # Keep every import evaluated in the viewport depsgraph: a collection
        # hidden there keeps a stale pose, which would break bbox() checks.
        col.hide_viewport = col.name == "glTF_not_exported"


def shot(path, mode="clay", center=(0.0, 0.0, 0.95), ortho=2.1, view="front", resolution=None,
         samples=16):
    """Render the pilot camera to path. mode: clay (Workbench) or textured (EEVEE)."""
    sc = scene()
    if resolution:
        sc.render.resolution_x, sc.render.resolution_y = resolution
    if mode == "clay":
        _engine(sc, "BLENDER_WORKBENCH")
        sc.display.shading.color_type = "SINGLE"
        sc.display.shading.light = "STUDIO"
    elif mode == "flat_texture":
        _engine(sc, "BLENDER_WORKBENCH")
        sc.display.shading.color_type = "TEXTURE"
    else:
        _engine(sc, "BLENDER_EEVEE")
        sc.eevee.taa_render_samples = samples
    cam = bpy.data.objects["pilot_cam"]
    direction = VIEWS[view] if isinstance(view, str) else Vector(view)
    direction = direction.normalized()
    target = Vector(center)
    cam.location = target + direction * 12.0
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = ortho
    cam.data.clip_end = 100.0
    sc.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True, scene=sc.name)
    return path


def pose_check(pairs, action="big_clothesline", frame=12, out=None):
    """Pose original and polished imports with the same embedded animation and
    compare every posed vertex, matched by (bind position, bone).

    pairs: {model: (original_label, polished_label)}. Returns metres.
    """
    import json
    labels = [lab for pair in pairs.values() for lab in pair]
    solo(labels)
    for lab in labels:
        set_action(lab, action, frame)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()

    def posed(lab):
        arm = _armature(lab)
        mesh = next(o for o in bpy.data.collections[lab].objects if o.type == "MESH" and o.parent == arm)
        evaluated = mesh.evaluated_get(depsgraph)
        data = evaluated.to_mesh()
        table = {}
        for v, ev in zip(mesh.data.vertices, data.vertices):
            bone = max(v.groups, key=lambda g: g.weight).group
            key = (round(v.co.x, 6), round(v.co.y, 6), round(v.co.z, 6), bone)
            table.setdefault(key, []).append(evaluated.matrix_world @ ev.co - arm.location)
        evaluated.to_mesh_clear()
        return table

    result = {}
    for model, (left, right) in pairs.items():
        a, b = posed(left), posed(right)
        common = set(a) & set(b)
        result[model] = {
            "action": action, "frame": frame,
            "bind_keys_original_polished_common": [len(a), len(b), len(common)],
            "max_posed_vertex_deviation_m": max((p - q).length for k in common for p in a[k] for q in b[k]),
        }
    if out:
        with open(out, "w") as handle:
            json.dump(result, handle, indent=1)
    return result
