"""Blender 5.0.1 Workbench tiles for the multi-stage arena alignment packet.

    /opt/blender/blender -b --factory-startup --python \\
        docs/animations/multi-stage-alignment-packet/scripts/blender_render.py -- <analysis.json> <sim_fixtures.json> <out-dir>

Read-only with respect to the repository: every GLB is imported with Blender's own glTF 2.0 importer and nothing is
written back; no .blend is saved (background + factory startup, so the user's Blender and add-ons are untouched).

* The shared ring (B2 ring groups) and both steps (MATCH_STEPS, c0 / c2) are imported once; each stage's floor,
  barricade, outer(s) and stage GLB are imported into their own set, under that stage's proposed `environment` empty;
  the shared ceiling sits under the stage-invariant `ceiling` empty. Matrices come from analysis.json (Blender matrix =
  C · M · C^-1 with C = glTF -> Blender, (x, y, z) -> (x, -z, y)).
* ArenaLoader's runtime texture swaps for the stage's representative bundled arena (raw / royalrumble / mondaynitro) are
  applied, so the tiles match the app; colour overlays (rope / post tints) are not shown by Workbench.
* Wrestlers: steve_austin.glb / aki_man.glb skinned with the approved Form L pipeline (the RAW packet's measure.form_l)
  from the recorded simulation poses. Simulation walls (src/data/combat/movement.ts) are coloured lines.
* Light cards (glow_ / beam_ / flare_ / haze_) are additive effects in the app: hidden here, or drawn as wireframes on
  the light-card tiles.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from stage_tools import CEILING, REPO, RING, STEPS, arenas, light_kind, raw_measure, stage_by_id, trs  # noqa: E402
from rig_tools import MODELS, Model  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
A, FIX, OUT = json.load(open(argv[0])), json.load(open(argv[1])), argv[2]
os.makedirs(OUT, exist_ok=True)
C4 = mathutils.Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # glTF/sim -> Blender
STAGE_ARENA = {"raw_is_war": "raw", "royal_rumble": "royalrumble", "monday_nitro": "mondaynitro"}
ARENAS = arenas()


def bl(p):
    return mathutils.Vector((p[0], -p[2], p[1]))


def to_bl(m):
    return C4 @ mathutils.Matrix(np.asarray(m, float).tolist()) @ C4.inverted()


def node_matrix(t):
    return trs(t["position"], t.get("rotationQuaternion", t.get("quaternion", (0, 0, 0, 1))), t["scaling"])


# ----------------------------------------------------------------------------- scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
scene = bpy.context.scene
scene.name = "VPG Multi-Stage Arena Alignment Review"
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
scene.display.light_direction = (0.25, -0.35, 0.90)
scene.render.film_transparent = False
scene.world = scene.world or bpy.data.worlds.new("World")
scene.render.image_settings.file_format = "PNG"
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Standard"


def imported(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(REPO / path))
    return [ob for ob in bpy.data.objects if ob not in before]


def base_name(ob):
    return ob.name.split(".")[0]


def empty(name, m):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    e.matrix_world = to_bl(m)
    return e


def set_images(materials, textures):
    """ArenaLoader texture swaps: point every TEX_IMAGE node of the named materials at the bundled image."""
    for mat in materials:
        path = textures.get(mat.name.split(".")[0])
        if not path or path.startswith(("rgb", "#")) or not mat.node_tree:
            continue
        img = bpy.data.images.load(str(REPO / path), check_existing=True)
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE":
                n.image = img


def materials_of(objs):
    return {s.material for ob in objs if ob.type == "MESH" for s in ob.material_slots if s.material}


DEFAULT_RING = {"mat_turnbuckle_bolt_1": "assets/environments/arenas/shared/ring/textures/shared/turnbuckle-bolt-1.png",
                "mat_turnbuckle_bolt_2": "assets/environments/arenas/shared/ring/textures/shared/turnbuckle-bolt-2.png",
                "mat_turnbuckle_bolt_cover": "assets/environments/arenas/shared/ring/textures/shared/turnbuckle-bolt-cover.png",
                "mat_ring_steps": "assets/environments/arenas/shared/textures/ring_steps.png"}

# Shared ring, steps and ceiling.
ring_objs = imported(RING)
steps_objs = imported(STEPS) + imported(STEPS)
ceiling_objs = imported(CEILING)
ring_mats, ceiling_mats = materials_of(ring_objs + steps_objs), materials_of(ceiling_objs)
ceiling_original = {}
for mat in ceiling_mats:
    if mat.node_tree:
        ceiling_original[mat.name] = [n.image for n in mat.node_tree.nodes if n.type == "TEX_IMAGE"]
groups = {}
ring_groups = A["proposed_matchArenaPresets"]["ring_groups_stage_invariant"]
for name, t in ring_groups.items():
    groups[name] = empty(f"wrapper_{name}", node_matrix(t))
groups["ceiling"] = empty("wrapper_ceiling", node_matrix(A["presets"]["raw_is_war"]["ceiling_option_invariant"]))
for ob in ring_objs:
    if ob.parent is None:
        ob.parent = groups[raw_measure.ring_group(base_name(ob))]
for ob in ceiling_objs:
    if ob.parent is None:
        ob.parent = groups["ceiling"]
raw_b2 = json.load(open(REPO / "docs/animations/raw-arena-alignment-packet/analysis.json"))["candidates"]["B2"]
for ob, node in zip([o for o in steps_objs if base_name(o) == "ring-steps"], raw_b2["steps"]):
    ob.parent = None
    ob.matrix_world = to_bl(trs(node["position"], node["quaternion"], node["scaling"]))

# Per-stage environment sets (+ the arena_outer alternative for monday_nitro).
env_sets = {}
for sid, arena_id in STAGE_ARENA.items():
    st = stage_by_id(sid)
    arena = ARENAS[arena_id]
    parts = {"floor": st["floors"][0], "barricade": st["barricades"][0], "outer": arena.get("outer") or st["outers"][0], "stage": st["glb"]}
    e = empty(f"wrapper_environment_{sid}", node_matrix(A["presets"][sid]["environment"]))
    objs = {}
    for kind, path in parts.items():
        objs[kind] = imported(path)
        set_images(materials_of(objs[kind]), arena.get("arenaTextures", {}))
        for ob in objs[kind]:
            if ob.parent is None:
                ob.parent = e
    env_sets[sid] = {"empty": e, "objs": objs, "arena": arena}
nitro_alt = imported(stage_by_id("monday_nitro")["outers"][0])
set_images(materials_of(nitro_alt), ARENAS["mondaynitro"].get("arenaTextures", {}))
for ob in nitro_alt:
    if ob.parent is None:
        ob.parent = env_sets["monday_nitro"]["empty"]
for mat in bpy.data.materials:
    if mat.node_tree:
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE":
                n.interpolation = "Closest"
                mat.node_tree.nodes.active = n


def all_env_objs():
    out = list(nitro_alt)
    for s in env_sets.values():
        for objs in s["objs"].values():
            out += objs
    return out


CARD_OBJS = [ob for ob in all_env_objs() + ceiling_objs if light_kind(base_name(ob))]


def dress(sid):
    arena = env_sets[sid]["arena"]
    set_images(ring_mats, {**arena.get("ringTextures", {}), **DEFAULT_RING})
    for mat in ceiling_mats:  # restore packed art, then apply the arena's banners if it names them
        if mat.name in ceiling_original and mat.node_tree:
            for n, img in zip([n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE"], ceiling_original[mat.name]):
                n.image = img
    set_images(ceiling_mats, arena.get("arenaTextures", {}))


# ----------------------------------------------------------------------------- wrestlers
MODELS_ = {"steve_austin": Model(MODELS / "steve_austin.glb"), "aki_man": Model(MODELS / "aki_man.glb")}
COLORS = {"steve_austin": (0.95, 0.65, 0.32, 1), "aki_man": (0.40, 0.80, 1.00, 1)}


def wrestler(tag, model, frame):
    m = MODELS_[model]
    v, _ = raw_measure.form_l(m, frame)
    mesh = bpy.data.meshes.new(tag)
    mesh.from_pydata([tuple(bl(p)) for p in v], [], [tuple(int(i) for i in t) for t in m.tris])
    mesh.update()
    mat = bpy.data.materials.new(f"mat_{tag}")
    mat.diffuse_color = COLORS[model]
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(tag, mesh)
    scene.collection.objects.link(ob)
    return ob


fx = FIX["fixtures"]
reach = max(fx["F5_crash"]["frames"], key=lambda f: max(p[0] for p in f["pose"]))
W = {"austin_faceoff": wrestler("austin_faceoff", "steve_austin", fx["F1_p1"]["frames"][0]),
     "aki_faceoff": wrestler("aki_faceoff", "aki_man", fx["F1_p2"]["frames"][0]),
     "austin_floor": wrestler("austin_floor", "steve_austin", fx["F4_floor"]["frames"][0]),
     "aki_crash": wrestler("aki_crash", "aki_man", reach)}
FACEOFF = ["austin_faceoff", "aki_faceoff"]


# ----------------------------------------------------------------------------- overlays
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


def mesh_object(name, tris, color):
    verts, faces = [], []
    for t in tris:
        base = len(verts)
        verts += [tuple(bl(p)) for p in t]
        faces.append((base, base + 1, base + 2))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    mat = bpy.data.materials.new(f"mat_{name}")
    mat.diffuse_color = color
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


geo = FIX["geometry"]
YELLOW, GREEN, CYAN, MAGENTA, RED, ORANGE, WHITE = ((1, .85, .1, 1), (.2, 1, .4, 1), (.2, .8, 1, 1), (1, .3, .9, 1),
                                                     (1, .15, .15, 1), (1, .55, .1, 1), (1, 1, 1, 1))
overlay = []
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
overlay.append(line("sim_apron_track", [(-1.78, .905, 2.65), (1.78, .905, 2.65), (2.65, .905, 2.65), (2.65, .905, 1.78)], ORANGE, 0.01))
refs = {
    "floor0_entrance": line("ref_floor0_entrance", [(0, 0.0, 2.9), (0, 0.0, 9.5)], RED, 0.01),
    "floor0_long": line("ref_floor0_long", [(0, 0.0, 2.9), (0, 0.0, 19.0)], RED, 0.02),
    "band1_side": line("ref_band1_side", [(5.30, 1.0, -6.15), (5.30, 1.0, 4.55)], RED, 0.008),
    "plus_z": line("ref_plus_z", [(0, 0.06, 3.0), (0, 0.06, 9.0), (-0.6, 0.06, 8.0), (0, 0.06, 9.0), (0.6, 0.06, 8.0)], ORANGE, 0.09),
}


def disc(name, center, radius, color):
    n = 48
    verts = [tuple(bl((center[0] + radius * math.cos(2 * math.pi * i / n), center[1], center[2] + radius * math.sin(2 * math.pi * i / n)))) for i in range(n)]
    verts += [tuple(bl((center[0] + 0.8 * radius * math.cos(2 * math.pi * i / n), center[1], center[2] + 0.8 * radius * math.sin(2 * math.pi * i / n)))) for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])
    mat = bpy.data.materials.new(f"mat_{name}")
    mat.diffuse_color = color
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


feet_xz = np.asarray(fx["F4_floor"]["frames"][0]["pose"])[[7, 14]].mean(0) / 100
refs["floor_disc"] = disc("floor_disc", (feet_xz[0], 0.002, feet_xz[2]), 0.32, RED)
refs["steps_disc_c0"] = disc("steps_disc_c0", (2.92, 0.002, 2.92), 0.75, RED)

# Crowd triangles nitro_outer removes, drawn in red over arena_outer (wrapped by the Nitro environment).
removed = []
a_o = raw_measure.load(stage_by_id("monday_nitro")["outers"][0])
n_o = raw_measure.load(stage_by_id("monday_nitro")["outers"][1])
for pa, pb in zip(a_o.parts, n_o.parts):
    cb = pb.vertices[pb.triangles].mean(1)
    for t in pa.triangles:
        c = pa.vertices[t].mean(0)
        if np.min(np.linalg.norm(cb - c, axis=1)) > 1e-4:
            removed.append(pa.vertices[t])
Mn = node_matrix(A["presets"]["monday_nitro"]["environment"])
removed_w = [(Mn @ np.c_[t, np.ones(3)].T).T[:, :3] for t in removed]
removed_ob = mesh_object("removed_crowd", removed_w, (1, 0.1, 0.1, 1))

# Light-card outlines (Workbench draws additive cards as opaque quads, so their placement is shown as coloured outlines)
# and the ceiling glow_ cards as they land under the invariant ceiling group (green) vs the Royal Rumble environment (red).
CARD_COLORS = {"flare_": YELLOW, "glow_": CYAN, "haze_": MAGENTA, "beam_": WHITE}
bpy.context.view_layer.update()


def card_outline(ob, color, matrix=None):
    me = ob.data
    W_ = matrix if matrix is not None else ob.matrix_world
    pts = [W_ @ v.co for v in me.vertices]
    c = sum(pts, mathutils.Vector()) / len(pts)
    n = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
    u = (pts[0] - c).normalized()
    v = n.cross(u)
    pts.sort(key=lambda q: math.atan2((q - c).dot(v), (q - c).dot(u)))
    sim = [(q.x, q.z, -q.y) for q in pts]  # Blender -> glTF/sim
    return line(f"outline_{ob.name}", sim + [sim[0]], color, 0.02)


outlines = {"monday_nitro": [], "ceiling": []}
for ob in env_sets["monday_nitro"]["objs"]["stage"]:
    k = light_kind(base_name(ob))
    if k and ob.type == "MESH":
        outlines["monday_nitro"].append(card_outline(ob, CARD_COLORS[k]))
for ob in ceiling_objs:
    k = light_kind(base_name(ob))
    if k and ob.type == "MESH":
        outlines["ceiling"].append(card_outline(ob, CARD_COLORS[k]))
env_rr, ceil_inv = node_matrix(A["presets"]["royal_rumble"]["environment"]), node_matrix(A["presets"]["raw_is_war"]["ceiling_option_invariant"])
glow_markers = []
for ob in ceiling_objs:
    if base_name(ob).startswith("glow_") and ob.type == "MESH":
        local = np.linalg.inv(ceil_inv) @ np.r_[np.array([ob.matrix_world.translation.x, ob.matrix_world.translation.z, -ob.matrix_world.translation.y]), 1.0]
        for M_, col, tag in ((ceil_inv, GREEN, "ceil"), (env_rr, RED, "rrenv")):
            q = (M_ @ local)[:3]
            glow_markers.append(disc(f"glow_{tag}_{ob.name}", (q[0], q[1] - 0.02, q[2]), 0.09, col))

# ----------------------------------------------------------------------------- cameras and tiles
cam_data = bpy.data.cameras.new("tile_camera")
cam = bpy.data.objects.new("tile_camera", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam


def look(loc, target, up=(0, 1, 0), ortho=None, fov_deg=None, clip=(0.05, 400)):
    L, T = bl(loc), bl(target)
    d = (T - L).normalized()
    upb = bl(up).normalized()
    right = d.cross(upb).normalized()
    true_up = right.cross(d).normalized()
    cam.matrix_world = mathutils.Matrix.Translation(L) @ mathutils.Matrix((right, true_up, -d)).transposed().to_4x4()
    cam_data.clip_start, cam_data.clip_end = clip
    if ortho:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho
    else:
        cam_data.type = "PERSP"
        cam_data.sensor_fit = "VERTICAL"
        cam_data.angle_y = math.radians(fov_deg or 45.84)  # Babylon fov 0.8 rad (vertical)


def arc(preset_or_alpha, beta=None, radius=None, target=None, fov=0.8):
    if isinstance(preset_or_alpha, dict):
        p = preset_or_alpha
        alpha, beta, radius, target = p["alpha"], p["beta"], p["radius"], p["target"]
    else:
        alpha = preset_or_alpha
    t = np.asarray(target, float)
    loc = t + radius * np.array([math.cos(alpha) * math.sin(beta), math.cos(beta), math.sin(alpha) * math.sin(beta)])
    look(loc, t, fov_deg=math.degrees(fov))


def render(tile, sid, people=(), overlay_on=False, refs_on=(), outer="default", ceiling=True, removed_on=False,
           outlines_on=(), glow_on=False, width=640, height=400, line_scale=1.0, hide=()):
    dress(sid)
    for s, data in env_sets.items():
        for kind, objs in data["objs"].items():
            for ob in objs:
                show = s == sid and not (s == "monday_nitro" and kind == "outer" and outer == "arena_outer")
                ob.hide_render = not show or base_name(ob) in hide
    for ob in nitro_alt:
        ob.hide_render = not (sid == "monday_nitro" and outer == "arena_outer") or base_name(ob) in hide
    for ob in ceiling_objs:
        ob.hide_render = not ceiling
    for ob in CARD_OBJS:
        ob.hide_render = True
    for k, ob in W.items():
        ob.hide_render = k not in people
    for ob in overlay:
        ob.hide_render = not overlay_on
        ob.data.bevel_depth = ob["width"] * line_scale
    for k, ob in refs.items():
        ob.hide_render = k not in refs_on
    removed_ob.hide_render = not removed_on
    for k, obs in outlines.items():
        for ob in obs:
            ob.hide_render = k not in outlines_on
    for ob in glow_markers:
        ob.hide_render = not glow_on
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = os.path.join(OUT, f"{tile}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", tile)


CAMS = A["camera_presets"]
STAGES = ("raw_is_war", "royal_rumble", "monday_nitro")

# Sheet 1: stages overview (default + stageWide hard cams, whole-arena oblique), face-off + sim overlay
for sid in STAGES:
    arc(CAMS["default"])
    render(f"s1_{sid}_default", sid, FACEOFF, overlay_on=True)
    arc(CAMS["stageWide"])
    render(f"s1_{sid}_stagewide", sid, FACEOFF, overlay_on=True)
    arc(-2.25, 0.92, 40.0, (0, 2.0, 10.0))
    render(f"s1_{sid}_oblique", sid, FACEOFF, overlay_on=True, refs_on=("plus_z",), line_scale=3.0)

# Sheet 2: floor / barricade fit
for sid in ("royal_rumble", "monday_nitro"):
    look((0, 40, 0.6001), (0, 0, 0.6), up=(0, 0, 1), ortho=17.5)
    render(f"s2_{sid}_top", sid, FACEOFF + ["austin_floor"], overlay_on=True, ceiling=False, line_scale=4.0)
    look((4.4, 1.25, 5.3), (1.3, 0.35, 3.2), fov_deg=42)
    render(f"s2_{sid}_ringside", sid, ["austin_floor"], overlay_on=True, refs_on=("floor_disc", "steps_disc_c0"))
    look((4.55, 1.0, -3.9), (5.3, 0.95, 3.2), fov_deg=42)
    render(f"s2_{sid}_barricade_height", sid, [], overlay_on=True, refs_on=("band1_side",))
look((4.4, 2.3, -3.4), (0.8, 0.2, -6.6), fov_deg=60)
render("s2_royal_rumble_far_side", "royal_rumble", [], overlay_on=True, ceiling=False)
look((-1.0, 1.5, 2.2), (0.0, 0.5, 7.5), fov_deg=50)
render("s2_royal_rumble_entrance", "royal_rumble", [], overlay_on=True, refs_on=("floor0_entrance",), ceiling=False)
look((0.9, 0.3, 3.4), (0.0, -0.08, 7.5), fov_deg=45)
render("s2_royal_rumble_entrance_step", "royal_rumble", [], overlay_on=True, refs_on=("floor0_entrance",), ceiling=False)
look((3.4, 1.6, 5.4), (-0.4, -0.1, 12.0), fov_deg=50)
render("s2_monday_nitro_aisle_end", "monday_nitro", [], overlay_on=True, refs_on=("floor0_long",), ceiling=False)
look((-2.9 - 3.2, 2.6, -2.9 - 0.6), (-2.9, 0.3, -2.9), fov_deg=40)
render("s2_royal_rumble_steps_c2", "royal_rumble", [], overlay_on=True)

# Sheet 3: monday_nitro outers, removed crowd, light cards, ceiling group
arc(-math.pi / 2, 1.38, 23.0, (0, 4.8, 22.0))
render("s3_nitro_nitro_outer", "monday_nitro")
render("s3_nitro_arena_outer", "monday_nitro", outer="arena_outer")
arc(-2.6, 0.75, 46.0, (0, 4.0, 22.0))
render("s3_nitro_removed_crowd", "monday_nitro", removed_on=True, ceiling=False)
arc(-math.pi / 2, 1.42, 15.0, (0, 5.2, 28.5))
render("s3_nitro_cards_outline", "monday_nitro", outlines_on=("monday_nitro",))
arc(-math.pi / 2 + 0.35, 1.12, 17.0, (0, 5.0, 0))
render("s3_ceiling_cards_outline", "royal_rumble", FACEOFF, outlines_on=("ceiling",))
look((6.43, 30, 1.0001), (6.43, 0, 1.0), up=(0, 0, 1), ortho=2.2)
render("s3_ceiling_glow_offset_zoom", "royal_rumble", glow_on=True, hide=("crowd", "outer_walls", "floor_ringside", "ringside_barricade"))
print("BLENDER", bpy.app.version_string)
