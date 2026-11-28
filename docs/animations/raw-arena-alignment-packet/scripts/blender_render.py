"""Blender 5.0.1 Workbench tiles for the RAW is WAR arena alignment packet.

    /opt/blender/blender -b --factory-startup --python \\
        docs/animations/raw-arena-alignment-packet/scripts/blender_render.py -- \\
        <analysis.json> <sim_fixtures.json> <out-dir>

Read-only with respect to the repository: GLBs are imported with Blender's own glTF 2.0 importer and nothing is
written back; no .blend is saved (background + factory startup, so the user's add-on setup is untouched).

* Every GLB `loadArena(scene, raw)` loads is imported; ArenaLoader's runtime texture swaps (raw.json, the default
  ring textures and the steps art) are applied so the tiles match the app.
* The candidate wrappers from analysis.json become parent empties (Blender matrix = C · M · C^-1 with
  C = glTF -> Blender, (x, y, z) -> (x, -z, y)); the B steps are placed by their node TRS, exactly like the
  probe's `applyWrappers`.
* Wrestlers are steve_austin.glb / aki_man.glb skinned with the approved Form L pipeline (measure.form_l) from the
  recorded simulation poses; the simulation walls (src/data/combat/movement.ts) are drawn as coloured lines.
* Light cards (glow_/beam_/flare_/haze_) are additive effects in the app and are hidden here.
Writes <out-dir>/<tile>.png; build_sheets.py labels and stitches them.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np

sys.dont_write_bytecode = True  # keep __pycache__ out of the repository
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from arena_tools import REPO, STEPS_PLACEMENTS, trs  # noqa: E402
from measure import FLOOR, BARRICADE, OUTER, STAGE, RING, STEPS, CEILING, form_l, ring_group  # noqa: E402
from rig_tools import MODELS, Model  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
ANALYSIS, FIXTURES, OUT = json.load(open(argv[0])), json.load(open(argv[1])), argv[2]
os.makedirs(OUT, exist_ok=True)
C4 = mathutils.Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # glTF/sim -> Blender


def bl(p):
    return mathutils.Vector((p[0], -p[2], p[1]))


def to_bl(m):
    return C4 @ mathutils.Matrix(np.asarray(m, float).tolist()) @ C4.inverted()


# ----------------------------------------------------------------------------- scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
scene = bpy.context.scene
scene.name = "VPG RAW Arena Alignment Review"
try:
    scene.render.engine = "BLENDER_WORKBENCH"
except TypeError as exc:
    raise SystemExit(f"Workbench unavailable: {exc}")
sh = scene.display.shading
sh.light = "STUDIO"
sh.color_type = "TEXTURE"
sh.show_object_outline = True
sh.object_outline_color = (0.0, 0.0, 0.0)
sh.show_cavity = False
sh.show_backface_culling = False
sh.show_shadows = False
sh.shadow_intensity = 0.4
scene.display.light_direction = (0.25, -0.35, 0.90)
scene.render.film_transparent = False
scene.world = scene.world or bpy.data.worlds.new("World")
scene.render.image_settings.file_format = "PNG"
scene.render.resolution_x, scene.render.resolution_y = 640, 400
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Standard"


def imported(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(REPO / path))
    return [ob for ob in bpy.data.objects if ob not in before]


def base_name(ob):
    return ob.name.split(".")[0]


LIGHT_CARD = ("glow_", "beam_", "flare_", "haze_")
groups = {}
objects = {"ring": imported(RING), "steps": imported(STEPS) + imported(STEPS), "env": []}
for path in (FLOOR, BARRICADE, OUTER, STAGE, CEILING):
    objects["env"] += imported(path)
for ob in objects["env"]:
    if base_name(ob).startswith(LIGHT_CARD):
        ob.hide_render = True

# ArenaLoader runtime textures (raw.json + DEFAULT_RING_TEXTURES + DEFAULT_STEPS_TEXTURE).
raw = json.load(open(REPO / "data/environments/arenas/raw.json"))
textures = {**raw["ringTextures"], **raw["arenaTextures"],
            "mat_turnbuckle_bolt_1": "assets/environments/arenas/shared/ring/textures/shared/turnbuckle-bolt-1.png",
            "mat_turnbuckle_bolt_2": "assets/environments/arenas/shared/ring/textures/shared/turnbuckle-bolt-2.png",
            "mat_turnbuckle_bolt_cover": "assets/environments/arenas/shared/ring/textures/shared/turnbuckle-bolt-cover.png",
            "mat_ring_steps": "assets/environments/arenas/shared/textures/ring_steps.png"}
for mat in bpy.data.materials:
    path = textures.get(mat.name.split(".")[0])
    if not path or path.startswith("rgba") or not mat.node_tree:
        continue
    nodes = [n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE"]
    if not nodes:
        continue
    img = bpy.data.images.load(str(REPO / path), check_existing=True)
    for n in nodes:
        n.image = img
for mat in bpy.data.materials:
    if mat.node_tree:
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE":
                n.interpolation = "Closest"
                mat.node_tree.nodes.active = n

for name in ("ring_platform", "ring_turnbuckles", "ring_ropes_x", "ring_ropes_z", "environment"):
    e = bpy.data.objects.new(f"wrapper_{name}", None)
    scene.collection.objects.link(e)
    groups[name] = e
for ob in objects["ring"]:
    if ob.parent is None:
        ob.parent = groups[ring_group(base_name(ob))]
for ob in objects["env"]:
    if ob.parent is None:
        ob.parent = groups["environment"]
steps_objs = [ob for ob in objects["steps"] if base_name(ob) == "ring-steps"]


def use_candidate(key):
    cand = ANALYSIS["candidates"][key]
    for name, e in groups.items():
        e.matrix_world = to_bl(cand["groups"][name]["matrix"])
    if isinstance(cand["steps"], str):  # A: authored placements carried by the single wrapper
        for ob, placement in zip(steps_objs, STEPS_PLACEMENTS):
            ob.parent = groups["environment"]
            ob.matrix_parent_inverse = mathutils.Matrix.Identity(4)
            ob.matrix_basis = to_bl(trs(placement["position"], placement["quaternion"], (1, 1, 1)))
    else:
        for ob, node in zip(steps_objs, cand["steps"]):
            ob.parent = None
            ob.matrix_world = to_bl(trs(node["position"], node["quaternion"], node["scaling"]))
    bpy.context.view_layer.update()


# ----------------------------------------------------------------------------- wrestlers
MODELS_ = {"steve_austin": Model(MODELS / "steve_austin.glb"), "aki_man": Model(MODELS / "aki_man.glb")}
COLORS = {"steve_austin": (0.95, 0.65, 0.32, 1), "aki_man": (0.40, 0.80, 1.00, 1)}  # CombatDebugScene P1/P2 palette


def wrestler(tag, model, frame):
    m = MODELS_[model]
    v, _ = form_l(m, frame)
    mesh = bpy.data.meshes.new(tag)
    mesh.from_pydata([tuple(bl(p)) for p in v], [], [tuple(int(i) for i in t) for t in m.tris])
    mesh.update()
    mat = bpy.data.materials.new(f"mat_{tag}")
    mat.diffuse_color = COLORS[model]
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(tag, mesh)
    scene.collection.objects.link(ob)
    ob.hide_render = True
    return ob


fx = FIXTURES["fixtures"]
reach = max(fx["F5_crash"]["frames"], key=lambda f: max(p[0] for p in f["pose"]))
W = {
    "austin_faceoff": wrestler("austin_faceoff", "steve_austin", fx["F1_p1"]["frames"][0]),
    "aki_faceoff": wrestler("aki_faceoff", "aki_man", fx["F1_p2"]["frames"][0]),
    "austin_apron": wrestler("austin_apron", "steve_austin", fx["F2_apron"]["frames"][0]),
    "aki_apron": wrestler("aki_apron", "aki_man", fx["F2_apron"]["frames"][0]),
    "austin_perch": wrestler("austin_perch", "steve_austin", fx["F3_perch"]["frames"][0]),
    "aki_perch": wrestler("aki_perch", "aki_man", fx["F3_perch"]["frames"][0]),
    "austin_floor": wrestler("austin_floor", "steve_austin", fx["F4_floor"]["frames"][0]),
    "aki_crash": wrestler("aki_crash", "aki_man", reach),
}

# ----------------------------------------------------------------------------- simulation overlay


def line(name, pts, color, width=0.012):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = width
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*bl(q), 1)
    mat = bpy.data.materials.new(f"mat_{name}")
    mat.diffuse_color = color
    cu.materials.append(mat)
    ob = bpy.data.objects.new(name, cu)
    ob["width"] = width
    scene.collection.objects.link(ob)
    return ob


geo = FIXTURES["geometry"]
overlay = []
YELLOW, GREEN, CYAN, MAGENTA, RED, ORANGE, WHITE = ((1, .85, .1, 1), (.2, 1, .4, 1), (.2, .8, 1, 1), (1, .3, .9, 1),
                                                     (1, .15, .15, 1), (1, .55, .1, 1), (1, 1, 1, 1))
for i, w in enumerate(geo["ropeWalls"]):
    a, b = (w["a"]["x"] / 100, w["a"]["z"] / 100), (w["b"]["x"] / 100, w["b"]["z"] / 100)
    for y in (w["yMin"] / 100, w["yMax"] / 100):
        overlay.append(line(f"sim_rope_{i}_{y}", [(a[0], y, a[1]), (b[0], y, b[1])], YELLOW))
for i, w in enumerate(geo["floorWalls"]):
    a, b = (w["a"]["x"] / 100, w["a"]["z"] / 100), (w["b"]["x"] / 100, w["b"]["z"] / 100)
    color = GREEN if w["type"] == 0x10 else CYAN if w["type"] == 8 else MAGENTA
    top = 0.9 if w["type"] != 8 else 1.0
    for y in (0.005, top):
        overlay.append(line(f"sim_floor_{i}_{y}", [(a[0], y, a[1]), (b[0], y, b[1])], color))
    overlay.append(line(f"sim_floor_{i}_v", [(a[0], 0, a[1]), (a[0], top, a[1])], color, 0.008))
for i, p in enumerate(geo["posts"]):
    overlay.append(line(f"sim_post_{i}", [(p["x"] / 100, 0, p["z"] / 100), (p["x"] / 100, 2.4, p["z"] / 100)], WHITE, 0.01))
track = [(-1.78, .905, 2.65), (1.78, .905, 2.65), (2.65, .905, 2.65), (2.65, .905, 1.78)]
overlay.append(line("sim_apron_track", track, ORANGE, 0.01))
for c in geo["corners"]:
    overlay.append(line(f"sim_corner_{c['x']}_{c['z']}", [(c["x"] / 100, 0.9, c["z"] / 100), (c["x"] / 100, 2.3, c["z"] / 100)], ORANGE, 0.008))
# Reference heights used by the side views: canvas y = 0.90, floor y = 0, top-rope target y = 2.13.
refs = [line("ref_canvas", [(-6, .9, 0.35), (6, .9, 0.35)], RED, 0.004),
        line("ref_floor", [(-1.4, 0.0, 3.0), (1.4, 0.0, 3.0)], RED, 0.006),
        line("ref_floor_z", [(-0.6, 0.0, 2.4), (-0.6, 0.0, 6.2)], RED, 0.008)]


def disc(name, center, radius, color):
    """Flat ring lying on a surface (sim coords), used to show where a surface really is under a body."""
    n = 48
    verts = [tuple(bl((center[0] + radius * math.cos(2 * math.pi * i / n), center[1], center[2] + radius * math.sin(2 * math.pi * i / n)))) for i in range(n)]
    verts += [tuple(bl((center[0] + 0.8 * radius * math.cos(2 * math.pi * i / n), center[1], center[2] + 0.8 * radius * math.sin(2 * math.pi * i / n)))) for i in range(n)]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mat = bpy.data.materials.new(f"mat_{name}")
    mat.diffuse_color = color
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    return ob


feet_xz = np.asarray(fx["F4_floor"]["frames"][0]["pose"])[[7, 14]].mean(0) / 100
for key in ("B2", "A1"):
    refs.append(disc(f"floor_disc_{key}", (feet_xz[0], ANALYSIS["candidates"][key]["contacts"]["surfaces"]["floor_y"] + 0.002, feet_xz[2]), 0.32, RED))
CEILING_OBJS = [ob for ob in objects["env"] if base_name(ob).startswith(("ceiling_", "glow_", "beam_"))]


def show_overlay(on):
    for ob in overlay:
        ob.hide_render = not on


# ----------------------------------------------------------------------------- cameras and tiles
cam_data = bpy.data.cameras.new("tile_camera")
cam = bpy.data.objects.new("tile_camera", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
cam_data.clip_start, cam_data.clip_end = 0.05, 400


def look(loc, target, up=(0, 1, 0), ortho=None, fov_deg=None):
    L, T = bl(loc), bl(target)
    d = (T - L).normalized()
    upb = bl(up).normalized()
    right = d.cross(upb).normalized()
    true_up = right.cross(d).normalized()
    rot = mathutils.Matrix((right, true_up, -d)).transposed()
    cam.matrix_world = mathutils.Matrix.Translation(L) @ rot.to_4x4()
    if ortho:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho
    else:
        cam_data.type = "PERSP"
        cam_data.sensor_fit = "VERTICAL"
        cam_data.angle_y = math.radians(fov_deg or 45.84)  # Babylon fov 0.8 rad (vertical)


def arc(alpha, beta, radius, target, fov=0.8):
    t = np.asarray(target, float)
    loc = t + radius * np.array([math.cos(alpha) * math.sin(beta), math.cos(beta), math.sin(alpha) * math.sin(beta)])
    look(loc, t, fov_deg=math.degrees(fov))


def render(tile, people, overlay_on=False, refs_on=(), candidate="B2", width=640, height=400, xray=False, ceiling=True,
           shadows=False, line_scale=1.0):
    use_candidate(candidate)
    sh.show_shadows = shadows
    for ob in overlay:
        ob.data.bevel_depth = ob["width"] * line_scale
    sh.show_xray = xray
    sh.xray_alpha = 0.45
    for ob in CEILING_OBJS:
        ob.hide_render = (not ceiling) or base_name(ob).startswith(LIGHT_CARD)
    for k, ob in W.items():
        ob.hide_render = k not in people
    show_overlay(overlay_on)
    for ob in refs:
        ob.hide_render = ob.name not in refs_on
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = os.path.join(OUT, f"{tile}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", tile)


# Sheet 1: face-off and feet
arc(-math.pi / 2, 1.24, 11.0, (0, 1.8, 1.5))
render("s1_faceoff_hardcam", ["austin_faceoff", "aki_faceoff"])
arc(-math.pi / 2, 1.30, 4.2, (0, 1.6, 0))
render("s1_faceoff_close", ["austin_faceoff", "aki_faceoff"], overlay_on=True)
look((-1.10, 0.97, -0.9), (-1.10, 0.97, 0), ortho=0.75)
render("s1_austin_feet_front", ["austin_faceoff"], refs_on=("ref_canvas",))
look((1.10, 0.97, -0.9), (1.10, 0.97, 0), ortho=0.75)
render("s1_aki_feet_front", ["aki_faceoff"], refs_on=("ref_canvas",))
look((0, 1.75, -1.6), (0, 1.75, 0), ortho=3.6)
render("s1_faceoff_side_canvas", ["austin_faceoff", "aki_faceoff"], refs_on=("ref_canvas",))
look((0, 12, 0.001), (0, 0, 0), up=(0, 0, 1), ortho=6.4)
render("s1_faceoff_top", ["austin_faceoff", "aki_faceoff"], overlay_on=True, ceiling=False)
look((0.0, 1.35, -2.2), (0, 1.0, 0), fov_deg=42)
render("s1_feet_persp", ["austin_faceoff", "aki_faceoff"], shadows=True)

# Sheet 2: apron, turnbuckle perch, floor, wall crash, steps, arena
look((0.8, 1.6, 2.55), (-3.0, 1.6, 2.55), ortho=2.4)
render("s2_apron_side_austin", ["austin_apron"], overlay_on=True)
arc(0.45, 1.30, 3.0, (0, 1.55, 2.45))
render("s2_apron_persp_aki", ["aki_apron"], overlay_on=True)
arc(-2.356, 1.30, 2.6, (2.45, 1.95, 2.45))
render("s2_perch_inside", ["austin_perch"], overlay_on=True)
look((2.45 + 3, 2.2, 2.45 - 3), (2.45, 2.2, 2.45), ortho=1.6)
render("s2_perch_section", ["aki_perch"], overlay_on=True)
look((1.5, 1.3, 5.1), (0.0, 0.25, 3.5), fov_deg=40)
render("s2_floor_back", ["austin_floor"], overlay_on=True, refs_on=("ref_floor",), shadows=True)
look((1.1, 0.75, 5.0), (0.0, 0.25, 3.6), fov_deg=38)
render("s2_floor_side_B2", ["austin_floor"], refs_on=("floor_disc_B2",))
look((4.9, 9, 0.001), (4.9, 0, 0), up=(0, 0, 1), ortho=2.4)
render("s2_wall_crash_top", ["aki_crash"], overlay_on=True)
look((3.0, 9, 3.0001), (3.0, 0, 3.0), up=(0, 0, 1), ortho=2.6)
render("s2_steps_c0_top", [], overlay_on=True)
look((0, 40, 0.6001), (0, 0, 0.6), up=(0, 0, 1), ortho=16.5)
render("s2_arena_top", ["austin_faceoff", "aki_faceoff"], overlay_on=True, ceiling=False, line_scale=4.0)
look((1.1, 0.75, 5.0), (0.0, 0.25, 3.6), fov_deg=38)
render("s2_floor_side_A1", ["austin_floor"], refs_on=("floor_disc_A1",), candidate="A1")
look((2.45, 9, 2.4501), (2.45, 0, 2.45), up=(-1, 0, -1), ortho=1.25)
render("s2_perch_top_B2", ["austin_perch"], overlay_on=True, xray=True, ceiling=False)
render("s2_perch_top_B1", ["austin_perch"], overlay_on=True, xray=True, ceiling=False, candidate="B1")
arc(-math.pi / 2, 1.24, 11.0, (0, 1.8, 1.5))
render("s2_hardcam_A1", ["austin_faceoff", "aki_faceoff"], overlay_on=True, candidate="A1")
render("s2_hardcam_B2_overlay", ["austin_faceoff", "aki_faceoff"], overlay_on=True)
render("s2_hardcam_B1_overlay", ["austin_faceoff", "aki_faceoff"], overlay_on=True, candidate="B1")
arc(-2.356, 1.30, 2.6, (2.45, 1.95, 2.45))
render("s2_perch_inside_B1", ["austin_perch"], overlay_on=True, candidate="B1")
print("BLENDER", bpy.app.version_string)
