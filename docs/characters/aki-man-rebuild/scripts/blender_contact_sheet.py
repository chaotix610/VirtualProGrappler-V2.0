# CHAR-01 contact-sheet renders (Blender 5.0, EEVEE). Imports the three posed copies written by pose_models.mjs and
# renders rest / strike / grapple / get-up with Austin, the rebuilt AKI Man and the legacy 2x export side by side,
# plus one rest panel with the legacy file at its stored transform. Then run sheet.py on the output directory.
#
#   node docs/characters/aki-man-rebuild/scripts/pose_models.mjs <posed dir>
#   blender -b --python docs/characters/aki-man-rebuild/scripts/blender_contact_sheet.py -- <posed dir> <render dir>
#
# Over Blender MCP, run the same functions in short calls (one or two renders per call): setup(), then render_pose().
# Work happens in a new scene, "CHAR01_contact", so the user's open scene is untouched.
#
# Workbench is not used: it ignores the glTF importer's mirrored-repeat UV nodes and draws the legacy textures wrongly.
# The posed animations carry a 180 degree Pelvis turn relative to the bind pose (as all of Austin's animations do), so
# the animated rows are viewed from -Y and the rest row from +Y; model positions swap so Austin stays on the left.
import math
import os
import sys

import bpy
import mathutils

MODELS = [("austin", "steveaustin"), ("akiman", "akiman"), ("legacy", "aki-man")]
POSES = [(0, "1_rest", 1), (24, "2_strike", -1), (48, "3_grapple", -1), (72, "4_getup", -1)]  # STEP keys at 0/1/2/3 s, 24 fps
SPACING = 1.3
YAW = 25


def setup(posed_dir):
    scene = bpy.data.scenes.get("CHAR01_contact") or bpy.data.scenes.new("CHAR01_contact")
    bpy.context.window.scene = scene
    for model, _ in MODELS:
        coll = bpy.data.collections.get("C_" + model) or bpy.data.collections.new("C_" + model)
        if coll.name not in scene.collection.children:
            scene.collection.children.link(coll)
        bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[coll.name]
        bpy.ops.import_scene.gltf(filepath=os.path.join(posed_dir, model + "_posed.glb"))
    for lc in bpy.context.view_layer.layer_collection.children:
        if lc.name in ("glTF_not_exported", "Collection"):
            lc.exclude = True  # importer bone shapes; the default collection
    for o in bpy.data.objects:
        if o.name.startswith("root_motion"):
            o.hide_render = o.hide_viewport = True
    austin, legacy = bpy.data.objects["steveaustin"], bpy.data.objects["aki-man"]
    # Display the legacy export at Austin's root scale and turn so shapes compare one-to-one.
    legacy.rotation_quaternion = austin.rotation_quaternion[:]
    legacy.scale = austin.scale[:]
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError as error:  # the message lists this build's engines
        raise SystemExit(f"EEVEE unavailable: {error}")
    scene.eevee.taa_render_samples = 32
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = 1500, 820
    scene.render.image_settings.file_format = "PNG"
    scene.world = scene.world or bpy.data.worlds.new("CHAR01_world")
    scene.world.use_nodes = True
    background = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs[0].default_value = (0.16, 0.16, 0.17, 1)
    camera = bpy.data.objects.get("CHAR01_cam") or bpy.data.objects.new("CHAR01_cam", bpy.data.cameras.new("CHAR01_cam"))
    sun = bpy.data.objects.get("CHAR01_sun") or bpy.data.objects.new("CHAR01_sun", bpy.data.lights.new("CHAR01_sun", "SUN"))
    for o in (camera, sun):
        if o.name not in scene.collection.objects:
            scene.collection.objects.link(o)
    camera.data.type = "ORTHO"
    camera.data.clip_end = 50
    sun.data.energy = 3.0
    scene.camera = camera


def frame(meshes, side, margin=1.08):
    """Aims the ortho camera at the evaluated meshes from +Y (side 1) or -Y (side -1), swung YAW degrees."""
    scene, camera, sun = bpy.context.scene, bpy.data.objects["CHAR01_cam"], bpy.data.objects["CHAR01_sun"]
    depsgraph = bpy.context.evaluated_depsgraph_get()
    base = math.radians(180) if side > 0 else 0.0
    rotation = mathutils.Euler((math.radians(85), 0, base + math.radians(YAW) * side), "XYZ")
    basis = rotation.to_matrix()
    right, up, back = basis.col[0], basis.col[1], basis.col[2]
    points = []
    for name in meshes:
        o = bpy.data.objects[name].evaluated_get(depsgraph)
        mesh = o.to_mesh()
        points += [o.matrix_world @ v.co for v in mesh.vertices]
        o.to_mesh_clear()
    xs, ys = [p.dot(right) for p in points], [p.dot(up) for p in points]
    aspect = scene.render.resolution_x / scene.render.resolution_y
    camera.data.ortho_scale = max(max(xs) - min(xs), (max(ys) - min(ys)) * aspect) * margin
    camera.rotation_euler = rotation
    camera.location = right * (min(xs) + max(xs)) / 2 + up * (min(ys) + max(ys)) / 2 + back * 10
    sun.rotation_euler = mathutils.Euler((math.radians(50), 0, base + math.radians(YAW + 30) * side), "XYZ")


def render_pose(frame_number, name, side, render_dir):
    for (_, root), x in zip(MODELS, (SPACING, 0.0, -SPACING)):
        bpy.data.objects[root].location.x = x * side
    bpy.context.scene.frame_set(frame_number)
    frame([root + "_mesh" for _, root in MODELS], side)
    bpy.context.scene.render.filepath = os.path.join(render_dir, name + ".png")
    bpy.ops.render.render(write_still=True)


def render_as_stored(render_dir):
    """Rest pose: rebuilt AKI Man beside the legacy export at its stored root (scale 0.022, no turn)."""
    scene = bpy.context.scene
    austin, rebuilt, legacy = (bpy.data.objects[n] for n in ("steveaustin", "akiman", "aki-man"))
    saved = (tuple(legacy.scale), tuple(legacy.rotation_quaternion), scene.render.resolution_y)
    legacy.scale, legacy.rotation_quaternion = (0.022,) * 3, (1, 0, 0, 0)
    austin.hide_render = bpy.data.objects["steveaustin_mesh"].hide_render = True
    rebuilt.location.x, legacy.location.x = 0.6, -0.9
    scene.render.resolution_y = 1100
    scene.frame_set(0)
    frame(["akiman_mesh", "aki-man_mesh"], 1, margin=1.1)
    scene.render.filepath = os.path.join(render_dir, "5_as_stored.png")
    bpy.ops.render.render(write_still=True)
    legacy.scale, legacy.rotation_quaternion, scene.render.resolution_y = saved
    austin.hide_render = bpy.data.objects["steveaustin_mesh"].hide_render = False


if __name__ == "__main__" and "--" in sys.argv:
    posed, renders = sys.argv[sys.argv.index("--") + 1:][:2]
    os.makedirs(renders, exist_ok=True)
    setup(posed)
    for frame_number, name, side in POSES:
        render_pose(frame_number, name, side, renders)
    render_as_stored(renders)
