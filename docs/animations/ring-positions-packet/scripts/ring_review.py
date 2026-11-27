"""Blender 5.0.1 review harness for the Package H (Increment 1) ring-positions source packet.

Run inside Blender (Blender MCP `execute_blender_code` or the Text Editor). Each MCP call gets
a fresh Python namespace, so every call re-executes this file (it only defines functions) and
keeps heavy state in `bpy.app.driver_namespace["vpg_ring"]`:

    VPG_REPO = "<repo>"
    exec(open(VPG_REPO + "/docs/animations/ring-positions-packet/scripts/ring_review.py").read())
    import_files([12109, 12110])                       # imports GLBs once (excluded collections)
    transit_props("ring", "out", 179.1, 0.0)           # ring geometry in the clip frame
    render_clips("t1", [12109, 12110], [(12109, 0), (12109, 24), (12110, 16), (12110, 33)], ["side"])
    cache_files([11890, 11891]); overlap(11890, 11891, yaw=180, x=0, z=0.45, y=0.9)
    render_pair("ag1", 11890, 11891, (0, 0.9, 0.45), 180, [0, 20, 38], ["front34"])

Rules: creates and uses only the new scene "VPG Ring Positions Review" and its collection
`VPG_RingPositionsReview`; never edits another scene (`Scene`, `VPG Ordinary Grapple Review`,
`VPG Recovery Clip Review`, `VPG Mat Source Review`), never saves the .blend, never writes a GLB.
Raw PNGs go to `screenshots/raw/` and are deleted by `build_sheets.py --delete-raw`.

Conventions (match src/game/combat/animation.ts and the Package B/E/G packets):
- Engine/glTF metres, +Y up, the wrestler faces +Z at frame 0. Blender's importer maps engine
  (x, y, z) to Blender (x, -z, y).
- Every clip keeps its raw baked root travel. Step-2 transit clips are authored in the step-1
  clip's origin, so both steps are drawn at identity (the survey's `chain_cm`).
- Ring props are drawn in the clip frame from the wall-contact start distance `r0` (game units
  from the ring centre, `analysis.json` `start_contact.pelvis_radial`): ropes at 230, apron
  235-295 at the ring surface, skirt at 280, floor 0.90 m below the ring surface.
- A placement is the target root relative to the actor root in actor-local metres plus a yaw
  about +Y (engine `rotate(v, yaw)`), i.e. a rotation about Blender +Z by the same angle.
- Scene fps = 30, so Blender frame f == baked sample f. A clip shorter than the requested frame
  holds its final sample (constant extrapolation, the engine's hold rule).
"""
import json
import math
import os

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None
REPO = globals().get("VPG_REPO") or os.path.abspath(os.path.join(_SCRIPT_DIR, "..", "..", "..", ".."))
PACKET = os.path.join(REPO, "docs/animations/ring-positions-packet")
RAW = os.path.join(PACKET, "screenshots", "raw")
SCENE = "VPG Ring Positions Review"
ROOT = "VPG_RingPositionsReview"
PROTECTED = {"Scene", "VPG Ordinary Grapple Review", "VPG Recovery Clip Review", "VPG Mat Source Review"}
NS = bpy.app.driver_namespace.setdefault("vpg_ring", {"verts": {}, "polys": None, "polybone": None})

CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm"}

# Embedded GLB id -> repository path, from analysis.json (verified by scripts/survey.py).
FILES = {
    12519: "shared/standing/stances/back-to-a-stance-after-an-action-stances.glb",
    11745: "unidentified/unnamed/unnamed-11745.glb",
    11743: "shared/standing/stances/standing-movement-style-6.glb",
    12092: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-crouching-on-top.glb",
}
_index = os.path.join(PACKET, "analysis.json")
if os.path.exists(_index):
    try:
        with open(_index) as fh:
            for row in json.load(fh).get("inventory", []):
                FILES.setdefault(int(row["file"]), row["path"])
    except (ValueError, KeyError):
        pass

VIEWS = {
    "side": (1.0, 0.12, 0.0),        # from engine +X (wrestler's left): forward = image left
    "front34": (0.55, 0.5, 0.85),    # front-left-above
    "back34": (0.6, 0.45, -0.85),    # behind-left-above
    "top": (0.0, 1.0, 0.0001),       # from above; engine +Z (start facing) points up in the image
}
COLORS = {
    "solo": (0.85, 0.62, 0.42, 1.0), "step2": (0.95, 0.80, 0.35, 1.0), "actor": (0.25, 0.45, 1.0, 1.0),
    "target": (1.0, 0.35, 0.25, 1.0), "ghost": (0.6, 0.62, 0.66, 1.0),
    "mat": (0.78, 0.80, 0.84, 1.0), "apron": (0.55, 0.70, 0.88, 1.0), "floor": (0.36, 0.38, 0.42, 1.0),
    "skirt": (0.30, 0.30, 0.55, 1.0), "rope": (0.92, 0.18, 0.15, 1.0), "grid": (0.55, 0.57, 0.6, 1.0),
    "x": (0.9, 0.15, 0.12, 1.0), "z": (0.15, 0.35, 0.95, 1.0), "level": (0.15, 0.75, 0.35, 1.0),
}


def eng(v):
    """Engine (x, y, z) -> Blender (x, -z, y)."""
    return mathutils.Vector((v[0], -v[2], v[1]))


def scene():
    if SCENE in PROTECTED:
        raise RuntimeError("refusing to use a protected scene")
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


def _layer(coll_name):
    sc, root = scene()
    return sc.view_layers[0].layer_collection.children[root.name].children[coll_name]


def _coll(name):
    sc, root = scene()
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        root.children.link(c)
    return c


def _box(name, coll, lo, hi, color):
    """Axis-aligned box from engine-space corners lo/hi (metres)."""
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob, do_unlink=True)
    a, b = eng(lo), eng(hi)
    mn = mathutils.Vector((min(a.x, b.x), min(a.y, b.y), min(a.z, b.z)))
    mx = mathutils.Vector((max(a.x, b.x), max(a.y, b.y), max(a.z, b.z)))
    me = bpy.data.meshes.new(name)
    vs = [(x, y, z) for x in (mn.x, mx.x) for y in (mn.y, mx.y) for z in (mn.z, mx.z)]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(vs, [], fs)
    ob = bpy.data.objects.new(name, me)
    ob.color = color
    coll.objects.link(ob)
    return ob


def clear_props():
    c = bpy.data.collections.get("vpgring_props")
    if c:
        for o in list(c.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    return _coll("vpgring_props")


def grid_props(levels=()):
    """0.5 m grid on the clip's origin plane plus optional horizontal height lines (metres)."""
    c = clear_props()
    for i in range(-6, 7):
        a = i * 0.5
        _box(f"vpgring_gx{i}", c, (a - 0.003, -0.004, -3.0), (a + 0.003, -0.002, 3.0), COLORS["grid"])
        _box(f"vpgring_gz{i}", c, (-3.0, -0.004, a - 0.003), (3.0, -0.002, a + 0.003), COLORS["grid"])
    _box("vpgring_ax", c, (0.0, 0.0, -0.012), (0.5, 0.012, 0.012), COLORS["x"])
    _box("vpgring_az", c, (-0.012, 0.0, 0.0), (0.012, 0.012, 0.5), COLORS["z"])
    for k, y in enumerate(levels):
        _box(f"vpgring_lvl{k}", c, (-0.02, y - 0.006, -1.6), (0.02, y + 0.006, 1.6), COLORS["level"])
    return c


def transit_props(start_area, facing, r0, lateral_half=1.4):
    """Ring geometry drawn in the clip frame. r0 = start pelvis radial distance (units).

    `facing` 'out' means the clip's +Z points away from the ring centre. Ring surface y is 0 for
    ring/apron starts and +0.90 for floor starts; the floor is 0.90 m below the ring surface.
    """
    c = clear_props()
    s = 1.0 if facing == "out" else -1.0
    ring_y = 0.9 if start_area == "floor" else 0.0
    floor_y = ring_y - 0.9

    def z(radial):  # radial (units) -> clip-frame z (m)
        return s * (radial - r0) / 100.0

    L = lateral_half
    zr0, zr1 = sorted((z(r0 - 300), z(230)))
    _box("vpgring_mat", c, (-L, ring_y - 0.04, zr0), (L, ring_y, zr1), COLORS["mat"])
    za0, za1 = sorted((z(230), z(295)))
    _box("vpgring_apron", c, (-L, ring_y - 0.04, za0), (L, ring_y, za1), COLORS["apron"])
    zs = z(280)
    _box("vpgring_skirt", c, (-L, floor_y, zs - 0.01), (L, ring_y - 0.04, zs + 0.01), COLORS["skirt"])
    zf0, zf1 = sorted((z(295), z(600)))
    _box("vpgring_floor", c, (-L, floor_y - 0.03, zf0), (L, floor_y, zf1), COLORS["floor"])
    zp = z(230)
    for k, h in enumerate((0.45, 0.85, 1.25)):  # three ropes inside the 0-1.30 m rope band
        _box(f"vpgring_rope{k}", c, (-L, ring_y + h - 0.015, zp - 0.015), (L, ring_y + h + 0.015, zp + 0.015), COLORS["rope"])
    _box("vpgring_ax", c, (0.0, ring_y if start_area != "floor" else 0.0, -0.01), (0.4, (ring_y if start_area != "floor" else 0.0) + 0.01, 0.01), COLORS["x"])
    return c


def reset_scene():
    """Remove every object/collection inside VPG_RingPositionsReview and clear cached vertices."""
    sc = bpy.data.scenes.get(SCENE)
    root = bpy.data.collections.get(ROOT)
    if root:
        for c in list(root.children):
            for o in list(c.objects):
                bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.collections.remove(c)
        for o in list(root.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    NS["verts"].clear()
    NS["polys"] = None
    NS["polybone"] = None
    return sc


def import_files(fids):
    """Import each GLB once into its own collection `vpgring_<fid>` (excluded from the view layer)."""
    sc, root = scene()
    vl = sc.view_layers[0]
    done = []
    for fid in fids:
        name = f"vpgring_{fid}"
        if bpy.data.collections.get(name):
            continue
        coll = bpy.data.collections.new(name)
        root.children.link(coll)
        coll["animation_file"] = int(fid)
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(REPO, "assets/animations", FILES[fid]))
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.type == "ARMATURE":
                o.name = name + "_armature"
                o.data.display_type = "WIRE"
                if o.animation_data and o.animation_data.action:
                    o.animation_data.action.name = name + "_action"
            elif o.type == "MESH" and o.parent and o.parent.type == "ARMATURE":
                o.name, o.color = name + "_mesh", COLORS["solo"]
            else:
                bpy.data.objects.remove(o, do_unlink=True)
        _layer(coll.name).exclude = True
        done.append(fid)
    return done


def n_frames(fid):
    a = bpy.data.objects[f"vpgring_{fid}_armature"].animation_data.action
    return int(round(a.frame_range[1])) + 1


# ----------------------------------------------------------------------------- BVH contact (apron grapples)

def _polybones(o):
    names = {g.index: g.name for g in o.vertex_groups}
    vb = [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else "" for v in o.data.vertices]
    return [vb[p.vertices[0]] for p in o.data.polygons]


def cache_files(fids):
    """Evaluate each clip's skinned mesh at every baked sample with the armature at identity."""
    sc, _ = scene()
    keep = sc.frame_current
    for fid in fids:
        if fid in NS["verts"]:
            continue
        lc = _layer(f"vpgring_{fid}")
        lc.exclude = False
        arm = bpy.data.objects[f"vpgring_{fid}_armature"]
        arm.parent = None
        arm.matrix_world = mathutils.Matrix.Identity(4)
        mesh = bpy.data.objects[f"vpgring_{fid}_mesh"]
        if NS["polys"] is None:
            NS["polys"] = [tuple(p.vertices) for p in mesh.data.polygons]
            NS["polybone"] = _polybones(mesh)
        out = []
        for f in range(n_frames(fid)):
            sc.frame_set(f)
            ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            m = ev.to_mesh()
            mw = ev.matrix_world
            out.append(np.array([tuple(mw @ v.co) for v in m.vertices], dtype=np.float32))
            ev.to_mesh_clear()
        NS["verts"][fid] = np.stack(out)
        lc.exclude = True
    sc.frame_set(keep)
    return sorted(NS["verts"])


def place(v, yaw, x, z, y=0.0):
    """Apply an engine placement (actor-local metres, yaw deg) to Blender-space vertices."""
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    q = np.empty_like(v)
    q[..., 0] = v[..., 0] * c - v[..., 1] * s + x
    q[..., 1] = v[..., 0] * s + v[..., 1] * c - z
    q[..., 2] = v[..., 2] + y
    return q


def overlap(actor, target, yaw, x, z, y=0.0, frames=None):
    """Per-frame BVH face-pair counts: `core` (actor core x target core), `hand` (actor hand/forearm
    faces touching any target face), `total`. Frame f pairs actor f with target f (held at the end)."""
    va, vt = NS["verts"][actor], NS["verts"][target]
    polys = NS["polys"]
    pb = NS["polybone"]
    core = [b in CORE for b in pb]
    hand = [b in HANDS for b in pb]
    if frames is None:
        frames = list(range(max(len(va), len(vt))))
    rows = []
    for f in frames:
        fa, ft = min(f, len(va) - 1), min(f, len(vt) - 1)
        ta = BVHTree.FromPolygons(va[fa].tolist(), polys)
        tt = BVHTree.FromPolygons(place(vt[ft], yaw, x, z, y).tolist(), polys)
        pr = ta.overlap(tt)
        rows.append({"f": f, "core": sum(1 for i, j in pr if core[i] and core[j]),
                     "hand": sum(1 for i, j in pr if hand[i]), "total": len(pr)})
    return rows


def summary(rows):
    return {"frames": len(rows), "max_core": max(r["core"] for r in rows),
            "core_frames": sum(r["core"] > 0 for r in rows), "hand_frames": sum(r["hand"] > 0 for r in rows),
            "contact_frames": sum(r["total"] > 0 for r in rows)}


def sweep(actor, target, yaws, xs, zs, ys=(0.0,), frames=None):
    out = []
    for yaw in yaws:
        for y in ys:
            for x in xs:
                for z in zs:
                    s = summary(overlap(actor, target, yaw, x, z, y, frames))
                    s.update(yaw=yaw, x=round(x, 3), y=round(y, 3), z=round(z, 3))
                    out.append(s)
    return out


# ----------------------------------------------------------------------------- rendering

def _camera(sc):
    cam = bpy.data.objects.get("vpgring_camera")
    if not cam:
        cam = bpy.data.objects.new("vpgring_camera", bpy.data.cameras.new("vpgring_camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


def _aim(cam, pts, eye_dir, w, h, margin=1.08):
    """Orthographic camera looking along -eye_dir, framing engine points `pts` tightly."""
    d = eng(eye_dir).normalized()
    up = eng((0, 1, 0)) if abs(eye_dir[1]) < 0.9 else eng((0, 0, 1))
    xax = up.cross(d).normalized()
    yax = d.cross(xax)
    P = [eng(q) for q in pts]
    px = [v.dot(xax) for v in P]
    py = [v.dot(yax) for v in P]
    pz = [v.dot(d) for v in P]
    cx, cy = (min(px) + max(px)) / 2, (min(py) + max(py)) / 2
    size = max(max(px) - min(px), (max(py) - min(py)) * w / h, 1.2) * margin
    centre = xax * cx + yax * cy + d * max(pz)
    m = mathutils.Matrix((xax, yax, d)).transposed()
    cam.matrix_world = mathutils.Matrix.Translation(centre + d * 8) @ m.to_4x4()
    cam.data.ortho_scale = size
    cam.data.clip_end = 40 + (max(pz) - min(pz))


def _setup_render(sc, res):
    w, h = (res, res) if isinstance(res, int) else res
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_shadows = False
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    if sc.world is None or sc.world.name != "vpgring_world":  # this scene's own world only
        w = bpy.data.worlds.get("vpgring_world") or bpy.data.worlds.new("vpgring_world")
        w.color = (0.05, 0.055, 0.065)
        sc.world = w


def _solo(fids):
    root = bpy.data.collections[ROOT]
    for c in root.children:
        on = c.name == "vpgring_props" or c.get("animation_file") in fids
        _layer(c.name).exclude = not on


def _frame_points(fid, f, t=(0, 0, 0), yaw=0.0):
    """Joint positions (engine metres) of a clip at frame f, from the armature pose bones."""
    sc, _ = scene()
    sc.frame_set(min(f, n_frames(fid) - 1))
    arm = bpy.data.objects[f"vpgring_{fid}_armature"]
    pts = [arm.matrix_world @ b.head for b in arm.pose.bones]
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    out = []
    for p in pts:  # Blender (x, y, z) -> engine (x, z=-y, y); then the placement
        ex, ey, ez = p.x, p.z, -p.y
        out.append((ex * c + ez * s + t[0], ey + t[1], ez * c - ex * s + t[2]))
    return out


def _corners(box):
    """A two-point engine box -> its eight corners (needed to bound oblique projections)."""
    if not box:
        return []
    if len(box) != 2:
        return list(box)
    (x0, y0, z0), (x1, y1, z1) = box
    return [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]


def render_clips(prefix, fids, shots, views, res=300, frame_box=None, colors=None):
    """Render clips at identity. `shots` = [(fid, frame), ...]; only that clip is visible per shot.

    The camera frames the union of every shot's joints (plus `frame_box` engine points), so a row
    of tiles shares one scale and position. `colors` maps fid -> COLORS key."""
    sc, _ = scene()
    _setup_render(sc, res)
    cam = _camera(sc)
    for fid in fids:
        arm = bpy.data.objects[f"vpgring_{fid}_armature"]
        arm.parent = None
        arm.matrix_world = mathutils.Matrix.Identity(4)
        bpy.data.objects[f"vpgring_{fid}_mesh"].color = COLORS[(colors or {}).get(fid, "solo")]
    _solo(fids)
    pts = []
    for fid, f in shots:
        pts += _frame_points(fid, f)
    pts += _corners(frame_box)
    w, h = (res, res) if isinstance(res, int) else res
    os.makedirs(RAW, exist_ok=True)
    out = []
    for v in views:
        _aim(cam, pts, VIEWS[v], w, h)
        for fid, f in shots:
            _solo([fid])
            sc.frame_set(f)
            p = os.path.join(RAW, f"{prefix}_{v}_{fid}_f{f:03d}.png")
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            out.append(os.path.basename(p))
    _solo(fids)
    return out


def _placement_empty(name):
    e = bpy.data.objects.get(name)
    if not e:
        e = bpy.data.objects.new(name, None)
        bpy.data.collections[ROOT].objects.link(e)
    return e


def render_pair(prefix, actor, target, t, yaw, frames, views, res=300, frame_box=None):
    """Render the actor at identity and the target at placement t (engine metres) / yaw (deg)."""
    sc, _ = scene()
    _setup_render(sc, res)
    cam = _camera(sc)
    _solo([actor, target])
    arm_a = bpy.data.objects[f"vpgring_{actor}_armature"]
    arm_a.parent = None
    arm_a.matrix_world = mathutils.Matrix.Identity(4)
    bpy.data.objects[f"vpgring_{actor}_mesh"].color = COLORS["actor"]
    arm_t = bpy.data.objects[f"vpgring_{target}_armature"]
    e = _placement_empty("vpgring_target_placement")
    e.location = eng(t)
    e.rotation_euler = (0.0, 0.0, math.radians(yaw))
    arm_t.parent = e
    arm_t.matrix_parent_inverse.identity()
    bpy.data.objects[f"vpgring_{target}_mesh"].color = COLORS["target"]
    pts = []
    for f in frames:
        pts += _frame_points(actor, f)
    # target extent from its own bones under the placement (Blender -> engine axes)
    for f in frames:
        sc.frame_set(f)
        for b in arm_t.pose.bones:
            p = arm_t.matrix_world @ b.head
            pts.append((p.x, p.z, -p.y))
    pts += _corners(frame_box)
    w, h = (res, res) if isinstance(res, int) else res
    os.makedirs(RAW, exist_ok=True)
    out = []
    for v in views:
        _aim(cam, pts, VIEWS[v], w, h)
        for f in frames:
            sc.frame_set(f)
            p = os.path.join(RAW, f"{prefix}_{v}_f{f:03d}.png")
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            out.append(os.path.basename(p))
    arm_t.parent = None
    arm_t.matrix_world = mathutils.Matrix.Identity(4)
    return out


# ----------------------------------------------------------------------------- sheet plan

def r0_for(first_fid, area):
    """Start contact radial (units) for a chain beginning with `first_fid` from analysis.json."""
    with open(_index) as fh:
        a = json.load(fh)
    for route in a["transit_routes"]:
        for c in route["candidates"]:
            if c["chain"][0] == first_fid and c["start_area"] == area:
                return c["start_contact"]["pelvis_radial"]
    raise KeyError((first_fid, area))


RING_BOX = [(0, -0.95, -0.6), (0, 2.05, 0.6)]
FLOOR_BOX = [(0, -0.05, -0.5), (0, 2.95, 0.5)]
LEVELS = (0.0, 0.9, 1.30, 1.77)

# Each sheet: list of rows (row_id, label, tiles). A tile is a dict:
#   {"fid", "f", "props": ("transit", area, facing, first_fid) | ("grid", levels), "view", "box", "color", "caption"}
#   or a pair tile {"pair": (actor, target, t, yaw), "f", "view", "box", "caption"}.
def _t(fid, f, props, caption, view="side", box=None, color="solo"):
    return {"fid": fid, "f": f, "props": props, "view": view, "box": box, "color": color, "caption": caption}


def _pair(a, tg, f, caption, t=(0, 0, 0), yaw=0.0, view="side"):
    return {"pair": (a, tg, t, yaw), "f": f, "view": view, "caption": caption}


def _zb(z0, z1, floor=False):
    return [(0, -0.05 if floor else -0.95, z0), (0, 2.95 if floor else 2.05, z1)]


RO = ("transit", "ring", "out")
AI = ("transit", "apron", "in")
AO = ("transit", "apron", "out")
FI = ("transit", "floor", "in")

SHEETS = {
    "transit_121xx_family": [
        ("r1", "ring -> apron, tap C-Up (110): 12109 step 1 -> 12110 step 2", [
            _t(12109, 0, RO + (12109,), "12109 f0 at rope contact", box=_zb(-0.5, 1.7)),
            _t(12109, 12, RO + (12109,), "12109 f12", box=_zb(-0.5, 1.7)),
            _t(12109, 24, RO + (12109,), "12109 f24 straddling ropes", box=_zb(-0.5, 1.7)),
            _t(12110, 16, RO + (12109,), "12110 f16", box=_zb(-0.5, 1.7), color="step2"),
            _t(12110, 33, RO + (12109,), "12110 f33 apron, faces ring", box=_zb(-0.5, 1.7), color="step2")]),
        ("r2", "ring -> floor, hold C-Up (110): 12109 -> 12111", [
            _t(12109, 0, RO + (12109,), "12109 f0", box=_zb(-0.5, 2.1)),
            _t(12109, 24, RO + (12109,), "12109 f24", box=_zb(-0.5, 2.1)),
            _t(12111, 10, RO + (12109,), "12111 f10", box=_zb(-0.5, 2.1), color="step2"),
            _t(12111, 20, RO + (12109,), "12111 f20", box=_zb(-0.5, 2.1), color="step2"),
            _t(12111, 33, RO + (12109,), "12111 f33 floor, faces ring", box=_zb(-0.5, 2.1), color="step2")]),
        ("r3", "apron -> floor, outward C-Up (110): 12128 hops backward (starts in apron stance facing the ring)", [
            _t(12128, f, AI + (12128,), cap, box=_zb(-1.2, 0.8)) for f, cap in
            ((0, "12128 f0 apron stance"), (6, "f6"), (13, "f13 airborne"), (20, "f20 landing"), (26, "f26 floor, faces ring"))]),
        ("r4", "apron -> ring, C-Up toward ring (111): 12122 steps between the ropes", [
            _t(12122, f, AI + (12122,), cap, box=_zb(-0.6, 1.3)) for f, cap in
            ((0, "12122 f0 apron stance"), (10, "f10"), (19, "f19 through ropes"), (29, "f29"), (38, "f38 ring, 12519"))]),
        ("r5", "floor -> apron, tap C-Up (111): 12119 step 1 -> 12120 step 2", [
            _t(12119, 0, FI + (12119,), "12119 f0 at skirt", box=_zb(-0.4, 1.3, True)),
            _t(12119, 12, FI + (12119,), "12119 f12", box=_zb(-0.4, 1.3, True)),
            _t(12119, 24, FI + (12119,), "12119 f24 kneeling on edge", box=_zb(-0.4, 1.3, True)),
            _t(12120, 5, FI + (12119,), "12120 f5", box=_zb(-0.4, 1.3, True), color="step2"),
            _t(12120, 10, FI + (12119,), "12120 f10 apron, faces ring", box=_zb(-0.4, 1.3, True), color="step2")]),
        ("r6", "floor -> ring, hold C-Up (111): 12119 -> 12121 (one uninterrupted transit)", [
            _t(12119, 0, FI + (12119,), "12119 f0", box=_zb(-0.4, 1.8, True)),
            _t(12119, 24, FI + (12119,), "12119 f24", box=_zb(-0.4, 1.8, True)),
            _t(12121, 15, FI + (12119,), "12121 f15", box=_zb(-0.4, 1.8, True), color="step2"),
            _t(12121, 30, FI + (12119,), "12121 f30 through ropes", box=_zb(-0.4, 1.8, True), color="step2"),
            _t(12121, 46, FI + (12119,), "12121 f46 ring", box=_zb(-0.4, 1.8, True), color="step2")]),
    ],
    "transit_variants_rolls_130xx": [
        ("v1", "ring exit K2 (vault onto ropes): 12112 -> 12113 apron | 12114 floor", [
            _t(12112, 9, RO + (12112,), "12112 f9", box=_zb(-0.4, 2.2)),
            _t(12112, 18, RO + (12112,), "12112 f18 on the ropes", box=_zb(-0.4, 2.2)),
            _t(12113, 18, RO + (12112,), "12113 f18 apron", box=_zb(-0.4, 2.2), color="step2"),
            _t(12114, 25, RO + (12112,), "12114 f25 floor", box=_zb(-0.4, 2.2), color="step2")]),
        ("v2", "ring exit K3 (sideways step-over): 12115 -> 12116 apron | 12117 floor", [
            _t(12115, 14, RO + (12115,), "12115 f14", box=_zb(-0.4, 2.0)),
            _t(12115, 28, RO + (12115,), "12115 f28 astride", box=_zb(-0.4, 2.0)),
            _t(12116, 34, RO + (12115,), "12116 f34 apron", box=_zb(-0.4, 2.0), color="step2"),
            _t(12117, 43, RO + (12115,), "12117 f43 floor, faces out", box=_zb(-0.4, 2.0), color="step2")]),
        ("v3", "ring exit K5 (style-6?): 12129 -> 12130 apron | 12131 floor (end code 49)", [
            _t(12129, 11, RO + (12129,), "12129 f11", box=_zb(-0.4, 2.0)),
            _t(12129, 22, RO + (12129,), "12129 f22 crouched in ropes", box=_zb(-0.4, 2.0)),
            _t(12130, 32, RO + (12129,), "12130 f32 apron", box=_zb(-0.4, 2.0), color="step2"),
            _t(12131, 40, RO + (12129,), "12131 f40 floor (style 6)", box=_zb(-0.4, 2.0), color="step2")]),
        ("v4", "floor entry F2 (style-6?): 12132 -> 12133 apron | 12134 ring", [
            _t(12132, 11, FI + (12132,), "12132 f11", box=_zb(-0.4, 1.8, True)),
            _t(12132, 22, FI + (12132,), "12132 f22 across the edge", box=_zb(-0.4, 1.8, True)),
            _t(12133, 36, FI + (12132,), "12133 f36 apron", box=_zb(-0.4, 1.8, True), color="step2"),
            _t(12134, 72, FI + (12132,), "12134 f72 ring (style 6)", box=_zb(-0.4, 1.8, True), color="step2")]),
        ("v5", "running exits from a run pose: 11856 roll to apron | 11852 roll to floor (154)", [
            _t(11856, 0, RO + (11856,), "11856 f0 run pose", box=_zb(-0.4, 2.6)),
            _t(11856, 9, RO + (11856,), "11856 f9 under ropes", box=_zb(-0.4, 2.6)),
            _t(11856, 38, RO + (11856,), "11856 f38 apron, faces ring", box=_zb(-0.4, 2.6)),
            _t(11852, 30, RO + (11852,), "11852 f30 floor, faces ring", box=_zb(-0.4, 2.6))]),
        ("v6", "leap-out 13019 (ring -> floor) | slide-in 11853 (floor -> ring, 155)", [
            _t(13019, 7, RO + (13019,), "13019 f7 leap", box=_zb(-0.4, 2.2)),
            _t(13019, 28, RO + (13019,), "13019 f28 floor, faces out", box=_zb(-0.4, 2.2)),
            _t(11853, 8, FI + (11853,), "11853 f8 slide", box=_zb(-0.4, 2.2, True)),
            _t(11853, 34, FI + (11853,), "11853 f34 ring", box=_zb(-0.4, 2.2, True))]),
        ("v7", "apron -> ring variants: 12124 step-over | 12127 duck (style 6) | 12123 leap | 12126 flip", [
            _t(12124, 14, AI + (12124,), "12124 f14 knee over", box=_zb(-0.6, 2.0)),
            _t(12127, 27, AI + (12127,), "12127 f27 ducking", box=_zb(-0.6, 2.0)),
            _t(12123, 20, AI + (12123,), "12123 f20 tucked leap", box=_zb(-0.6, 2.0)),
            _t(12126, 18, AI + (12126,), "12126 f18 flip (=12910)", box=_zb(-0.6, 2.0))]),
        ("v8", "130xx family (12519 stance both ends): 13016 | 13017 | 13024 | and 11857", [
            _t(13016, 30, FI + (13016,), "13016 f30 inside rope line", box=_zb(-0.4, 1.6, True)),
            _t(13017, 15, AO + (13017,), "13017 f15 hop forward", box=_zb(-0.4, 1.6)),
            _t(13024, 14, AI + (13024,), "13024 f14 step-over", box=_zb(-0.4, 1.6)),
            _t(11857, 24, FI + (11857,), "11857 f24 apron", box=_zb(-0.4, 1.6, True))]),
    ],
    "apron_stance_and_grapples": [
        ("s1", "apron stance: 11745 (unmapped static loop) vs 12519; 12110 end and 12122 start sit on 11745", [
            _t(11745, 0, ("grid", (0.0, 0.9)), "11745 f0 apron stance", view="front34", box="pose"),
            _t(12519, 0, ("grid", (0.0, 0.9)), "12519 stance (24 cm off)", view="front34", box="pose"),
            _t(12110, 33, ("grid", (0.0, 0.9)), "12110 end = 11745 @180", view="front34", box="pose"),
            _t(12122, 0, ("grid", (0.0, 0.9)), "12122 f0 = 11745", view="front34", box="pose")]),
        ("s2", "apron grapple attempt (no CSV): 11902 kind 5 | 11903", [
            _t(11902, 0, ("grid", (0.0, 0.9)), "11902 f0", view="front34", box="pose"),
            _t(11902, 13, ("grid", (0.0, 0.9)), "11902 f13 reach", view="front34", box="pose"),
            _t(11903, 17, ("grid", (0.0, 0.9)), "11903 f17 reach", view="front34", box="pose"),
            _t(11903, 34, ("grid", (0.0, 0.9)), "11903 f34", view="front34", box="pose")]),
    ] + [
        (f"g{k}", f"apron grapple kind {k} {a}/{tg} at ZERO placement (blue actor, red receiver): core overlap {mc} face pairs", [
            _pair(a, tg, 0, f"f0"), _pair(a, tg, n // 2, f"f{n // 2}"), _pair(a, tg, n - 1, f"f{n - 1}")])
        for k, a, tg, n, mc in ((1, 11890, 11891, 45, 183), (2, 13070, 13071, 33, 152), (3, 13072, 13073, 55, 202),
                                (4, 13074, 13075, 27, 315), (5, 12912, 12913, 48, 44), (6, 12914, 12915, 22, 329))
    ],
    "corner_23_24_climb_10": [
        ("c1", "23 leaning on the ropes: 12147 enter | 12148 loop | 12150 hit | 12149 exit", [
            _t(12147, 0, ("grid", LEVELS), "12147 f0", box=_zb(-0.8, 0.8)),
            _t(12147, 18, ("grid", LEVELS), "12147 f18 leaning", box=_zb(-0.8, 0.8)),
            _t(12148, 17, ("grid", LEVELS), "12148 loop", box=_zb(-0.8, 0.8)),
            _t(12150, 10, ("grid", LEVELS), "12150 f10 hit", box=_zb(-0.8, 0.8)),
            _t(12149, 20, ("grid", LEVELS), "12149 f20 exit", box=_zb(-0.8, 0.8))]),
        ("c2", "24 stuck in the corner: 12052 enter (end 7) | 12056 loop (7) | 12057 loop (8) | 12058 / 12059 exits", [
            _t(12052, 3, ("grid", LEVELS), "12052 f3", box=_zb(-0.8, 0.8)),
            _t(12056, 15, ("grid", LEVELS), "12056 slumped (7)", box=_zb(-0.8, 0.8)),
            _t(12057, 16, ("grid", LEVELS), "12057 other side (8)", box=_zb(-0.8, 0.8)),
            _t(12058, 10, ("grid", LEVELS), "12058 f10 exit", box=_zb(-0.8, 0.8)),
            _t(12059, 18, ("grid", LEVELS), "12059 f18 exit", box=_zb(-0.8, 0.8))]),
        ("c3", "climb from the ring (10): 12084 kind 1 (faces out) | 12086 kind 3 (turns in) | 12092 perch", [
            _t(12084, 0, ("grid", LEVELS), "12084 f0", box=[(0, -0.05, -0.4), (0, 2.4, 1.2)]),
            _t(12084, 20, ("grid", LEVELS), "12084 f20", box=[(0, -0.05, -0.4), (0, 2.4, 1.2)]),
            _t(12084, 40, ("grid", LEVELS), "12084 f40 perched", box=[(0, -0.05, -0.4), (0, 2.4, 1.2)]),
            _t(12086, 80, ("grid", LEVELS), "12086 f80 turned in", box=[(0, -0.05, -0.4), (0, 2.4, 1.2)]),
            _t(12092, 0, ("grid", LEVELS), "12092 perch 1.77 m", box=[(0, -0.05, -0.4), (0, 2.4, 1.2)])]),
        ("c4", "apron climb 12094 and climb-downs 12090 (kinds 1-2) | 12089 (kinds 3-4) | 12097 (outside, to the apron)", [
            _t(12094, 26, ("grid", LEVELS), "12094 f26"),
            _t(12094, 52, ("grid", LEVELS), "12094 f52 perched"),
            _t(12090, 14, ("grid", LEVELS), "12090 f14 backward"),
            _t(12089, 20, ("grid", LEVELS), "12089 f20 forward"),
            _t(12097, 21, ("grid", LEVELS), "12097 f21 outside")]),
    ],
    "running_l_candidates": [
        ("l1", "11850 (engine CSV 'state 3 step 4'): ducks to the wrestler's left from a run pose and rejoins the run", [
            _t(11850, f, ("grid", (0.0, 0.9)), cap, view="front34", box=[(-0.25, 0, -0.3), (1.0, 1.9, 1.55)]) for f, cap in
            ((0, "11850 f0 run pose"), (4, "f4"), (10, "f10 deepest (branch)"), (17, "f17"), (24, "f24 run pose"))]),
        ("l2", "11851 (unnamed, no used_by) branches from 11850 f10 (7.9 cm) and swings around, ending turned 180 deg", [
            _t(11851, f, ("grid", (0.0, 0.9)), cap, view="front34", box=[(-0.25, 0, -0.3), (1.0, 1.9, 1.55)], color="step2") for f, cap in
            ((0, "11851 f0 = 11850 f10"), (4, "f4"), (8, "f8"), (12, "f12"), (15, "f15 12519 @180"))]),
        ("l3", "top view (start facing up): 11850 path vs 11851 swing-around", [
            _t(11850, 0, ("grid", (0.0,)), "11850 f0", view="top", box=[(-0.6, 0, -0.5), (1.3, 0, 1.9)]),
            _t(11850, 10, ("grid", (0.0,)), "11850 f10", view="top", box=[(-0.6, 0, -0.5), (1.3, 0, 1.9)]),
            _t(11851, 8, ("grid", (0.0,)), "11851 f8", view="top", box=[(-0.6, 0, -0.5), (1.3, 0, 1.9)], color="step2"),
            _t(11851, 15, ("grid", (0.0,)), "11851 f15", view="top", box=[(-0.6, 0, -0.5), (1.3, 0, 1.9)], color="step2")]),
        ("l4", "not the L evade: 12105 crouch dodge (76) | 11887 roll (104) | 15320 Roll / 15321 Cartwheel (R, 6/208)", [
            _t(12105, 11, ("grid", (0.0,)), "12105 f11", view="front34", box="pose"),
            _t(11887, 14, ("grid", (0.0,)), "11887 f14", view="front34", box="pose"),
            _t(15320, 14, ("grid", (0.0,)), "15320 f14", view="front34", box="pose"),
            _t(15321, 10, ("grid", (0.0,)), "15321 f10", view="front34", box="pose")]),
        ("l5", "shared/running/running has no evade: run 11839 | stop 11846 | stop-turn 11848 | step-over 11979 | run-up 11980", [
            _t(11839, 9, ("grid", (0.0,)), "11839 run", view="front34", box="pose"),
            _t(11846, 6, ("grid", (0.0,)), "11846 stop", view="front34", box="pose"),
            _t(11848, 12, ("grid", (0.0,)), "11848 stop+turn", view="front34", box="pose"),
            _t(11979, 12, ("grid", (0.0,)), "11979 step-over", view="front34", box="pose"),
            _t(11980, 8, ("grid", (0.0,)), "11980 run-up", view="front34", box="pose")]),
    ],
}
SHEET_RES = {"transit_121xx_family": (300, 230), "transit_variants_rolls_130xx": (250, 210),
             "apron_stance_and_grapples": (240, 210), "corner_23_24_climb_10": (210, 230), "running_l_candidates": (230, 210)}


def plan_files():
    return sorted({t["pair"][0] for rows in SHEETS.values() for _, _, tiles in rows for t in tiles if "pair" in t}
                  | {t["pair"][1] for rows in SHEETS.values() for _, _, tiles in rows for t in tiles if "pair" in t}
                  | {t["fid"] for rows in SHEETS.values() for _, _, tiles in rows for t in tiles if "fid" in t})


def render_sheet(name, rows=None):
    """Render one sheet's raw tiles (optionally only some row ids); update raw/manifest.json."""
    res = SHEET_RES[name]
    manifest_path = os.path.join(RAW, "manifest.json")
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {}
    sheet = manifest.setdefault(name, {})
    for row_id, label, tiles in SHEETS[name]:
        if rows and row_id not in rows:
            continue
        # Tiles without an explicit box share one padded frame over every pose in the row, so a
        # row keeps one scale and nothing is cropped.
        pts = []
        for t in tiles:
            if "pair" in t:
                a, tg, tr, yaw = t["pair"]
                pts += _frame_points(a, t["f"]) + _frame_points(tg, t["f"], tr, yaw)
            elif t.get("box") is None:
                pts += _frame_points(t["fid"], t["f"])
            # box == "pose" tiles frame themselves below
        row_box = None
        if pts:
            P = np.array(pts)
            lo, hi = P.min(0) - 0.3, P.max(0) + 0.3
            lo[1] = min(lo[1], -0.05)
            row_box = [tuple(lo), tuple(hi)]
        files = []
        for k, t in enumerate(tiles):
            prefix = f"{name}_{row_id}_{k}"
            if "pair" in t:
                a, tg, tr, yaw = t["pair"]
                grid_props(levels=(0.0, 0.9, -0.9))
                out = render_pair(prefix, a, tg, tr, yaw, [t["f"]], [t["view"]], res=res, frame_box=row_box)
            else:
                props = t["props"]
                if props[0] == "transit":
                    _, area, facing, first = props
                    transit_props(area, facing, r0_for(first, area))
                else:
                    grid_props(levels=props[1])
                box = t.get("box") or row_box
                if box == "pose":  # independent comparison tile: its own padded frame
                    P = np.array(_frame_points(t["fid"], t["f"]))
                    lo, hi = P.min(0) - 0.15, P.max(0) + 0.15
                    lo[1] = min(lo[1], -0.02)
                    box = [tuple(lo), tuple(hi)]
                out = render_clips(prefix, [t["fid"]], [(t["fid"], t["f"])], [t["view"]], res=res,
                                   frame_box=box, colors={t["fid"]: t.get("color", "solo")})
            files.append({"file": out[0], "caption": t["caption"]})
        sheet[row_id] = {"label": label, "tiles": files}
    os.makedirs(RAW, exist_ok=True)
    json.dump(manifest, open(manifest_path, "w"), indent=1)
    return {r: len(v["tiles"]) for r, v in sheet.items()}
