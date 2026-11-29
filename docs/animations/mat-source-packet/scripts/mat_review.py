"""Blender 5.0.1 review harness for the Package G mat source packet.

Run inside Blender (Blender MCP `execute_blender_code` or the Text Editor). Each MCP call
gets a fresh Python namespace, so every call re-executes this file (it only defines
functions) and keeps heavy state in `bpy.app.driver_namespace["vpg_mat"]`:

    exec(open("<repo>/docs/animations/mat-source-packet/scripts/mat_review.py").read())
    import_files([12358, 12359])          # imports GLBs once into scene "VPG Mat Source Review"
    cache_files([12358, 12359])           # evaluates the skinned mesh at every baked sample
    save_cache()                          # writes the vertex cache to the scratch .npz (optional)
    r = overlap(12358, 12359, yaw=90, x=0.3, z=0.6)   # BVH face-pair overlap per frame
    render_pair("rollover_a1", 12358, 12359, (0.3, 0, 0.6), 90, [0, 16, 32], ["side", "top"])

Rules: creates and uses only the new scene "VPG Mat Source Review" and its collection
`VPG_MatSourceReview`; never edits other scenes, never saves the .blend, never writes a GLB.

Conventions (match src/game/combat/animation.ts and the Package B/E packets):
- Engine/glTF metres, +Y up, the actor faces +Z. Blender's importer maps engine (x, y, z) to
  Blender (x, -z, y), so engine forward (+Z) is Blender -Y.
- A placement is the target root relative to the actor root in actor-local metres
  `(x, y, z)` plus a yaw about +Y (engine `rotate(v, yaw)`: x' = x cos + z sin,
  z' = z cos - x sin). In Blender coordinates that is a rotation about +Z by the same angle.
- Both clips keep their raw baked root travel (the pelvis carries the absolute position),
  which equals extracted root motion plus `localJoints()` in the engine.
- Scene fps = 30, so Blender frame f == baked sample f.
"""
import json
import math
import os

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None
REPO = globals().get("VPG_REPO") or (os.path.abspath(os.path.join(_SCRIPT_DIR, "..", "..", "..", "..")) if _SCRIPT_DIR else "/home/chris/orca/workspaces/VirtualProGrappler-V2/coral")
PACKET = os.path.join(REPO, "docs/animations/mat-source-packet")
RAW = os.path.join(PACKET, "screenshots", "raw")
CACHE_NPZ = globals().get("VPG_CACHE_NPZ") or os.path.join(PACKET, "screenshots", "raw", "vertex_cache.npz")  # intermediate; not committed
SCENE = "VPG Mat Source Review"
ROOT = "VPG_MatSourceReview"
NS = bpy.app.driver_namespace.setdefault("vpg_mat", {"verts": {}, "polys": None, "polybone": None})

CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm"}
LEGS = {"left-lower-leg", "right-lower-leg", "left-foot", "right-foot"}

# Embedded GLB id -> repository path (verified by scripts/survey.py: asset.extras.animation_file
# == animations[0].extras.file for every file listed here).
FILES = {
    12168: "shared/referee/going-down-on-one-knee-12168.glb",
    12519: "shared/standing/stances/back-to-a-stance-after-an-action-stances.glb",
    12520: "shared/ground/lying/lying-on-the-mat-pose-27.glb",
    12521: "shared/ground/lying/lying-on-the-mat-pose-28.glb",
    12202: "shared/ground/lying/lying-on-the-mat-pose-25.glb",
    12227: "shared/ground/lying/lying-on-the-mat-pose-26.glb",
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
    "side": (1.0, 0.25, 0.0),       # from engine +X (actor's left): forward/back + height
    "front34": (0.55, 0.5, 0.85),   # front-left-above
    "top": (0.0, 1.0, 0.0001),      # from above; engine +Z (actor facing) points up in the image
    "back34": (-0.55, 0.5, -0.85),  # behind-right-above
}
COLORS = {"actor": (0.25, 0.45, 1.0, 1.0), "target": (1.0, 0.35, 0.25, 1.0), "solo": (0.85, 0.62, 0.42, 1.0),
          "grid": (0.55, 0.57, 0.6, 1.0), "x": (0.9, 0.15, 0.12, 1.0), "z": (0.15, 0.35, 0.95, 1.0)}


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


def _layer(coll_name):
    sc, root = scene()
    return sc.view_layers[0].layer_collection.children[root.name].children[coll_name]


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
    name = "vpgmat_reference"
    coll = bpy.data.collections.get(name)
    if not coll:
        coll = bpy.data.collections.new(name)
        root.children.link(coll)
    for i in range(-5, 6):  # 0.5 m grid, engine x and z in [-2.5, 2.5]
        a = i * 0.5
        _bar(f"vpgmat_grid_x{i}", coll, eng((a, -0.003, 0)), (0.006, 5.0, 0.002), COLORS["grid"])
        _bar(f"vpgmat_grid_z{i}", coll, eng((0, -0.003, a)), (5.0, 0.006, 0.002), COLORS["grid"])
    _bar("vpgmat_axis_x", coll, eng((0.25, 0.0, 0)), (0.5, 0.025, 0.012), COLORS["x"])
    _bar("vpgmat_axis_z", coll, eng((0, 0.0, 0.25)), (0.025, 0.5, 0.012), COLORS["z"])
    return coll


def reset_scene():
    """Remove all objects/collections inside VPG_MatSourceReview and clear the cached vertices."""
    sc = bpy.data.scenes.get(SCENE)
    root = bpy.data.collections.get(ROOT)
    if root:
        for c in list(root.children):
            for o in list(c.objects):
                bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.collections.remove(c)
        for o in list(root.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    for o in list(bpy.data.objects):
        if o.name.startswith("vpgmat_"):
            bpy.data.objects.remove(o, do_unlink=True)
    NS["verts"].clear()
    NS["polys"] = None
    NS["polybone"] = None
    return sc


def import_files(fids):
    """Import each GLB once into its own collection `vpgmat_<fid>` (excluded from the view layer)."""
    sc, root = scene()
    vl = sc.view_layers[0]
    done = []
    for fid in fids:
        name = f"vpgmat_{fid}"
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
    a = bpy.data.objects[f"vpgmat_{fid}_armature"].animation_data.action
    return int(round(a.frame_range[1])) + 1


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
        lc = _layer(f"vpgmat_{fid}")
        lc.exclude = False
        arm = bpy.data.objects[f"vpgmat_{fid}_armature"]
        arm.parent = None
        arm.matrix_world = mathutils.Matrix.Identity(4)
        mesh = bpy.data.objects[f"vpgmat_{fid}_mesh"]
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


def save_cache(path=CACHE_NPZ):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    np.savez_compressed(path, **{str(k): v for k, v in NS["verts"].items()},
                        __polys=np.array(NS["polys"], dtype=object), __polybone=np.array(NS["polybone"]))
    return path


def load_cache(path=CACHE_NPZ):
    if not os.path.exists(path):
        return 0
    z = np.load(path, allow_pickle=True)
    for k in z.files:
        if k == "__polys":
            NS["polys"] = [tuple(p) for p in z[k]]
        elif k == "__polybone":
            NS["polybone"] = list(z[k])
        else:
            NS["verts"].setdefault(int(k), z[k])
    return len(NS["verts"])


def place(v, yaw, x, z, y=0.0):
    """Apply an engine placement to Blender-space vertices."""
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    q = np.empty_like(v)
    q[..., 0] = v[..., 0] * c - v[..., 1] * s + x
    q[..., 1] = v[..., 0] * s + v[..., 1] * c - z
    q[..., 2] = v[..., 2] + y
    return q


def _masks():
    pb = NS["polybone"]
    return ([b in CORE for b in pb], [b in HANDS for b in pb], [b in LEGS for b in pb])


def overlap(actor, target, yaw, x, z, frames=None, actor_frames=None, target_frames=None, detail=False):
    """BVH face-pair overlap between the actor clip at identity and the target clip at the placement.

    `frames` pairs actor frame f with target frame f (clamped to the shorter clip's last sample,
    the engine's hold-final-sample rule). Returns per-frame counts: `core` (actor core x target
    core faces), `hand` (actor hand/forearm faces touching any target face), `total`.
    """
    va, vt = NS["verts"][actor], NS["verts"][target]
    polys = NS["polys"]
    core, hand, _legs = _masks()
    if frames is None:
        frames = list(range(max(len(va), len(vt))))
    rows = []
    for f in frames:
        fa = min(f if actor_frames is None else actor_frames[f], len(va) - 1)
        ft = min(f if target_frames is None else target_frames[f], len(vt) - 1)
        ta = BVHTree.FromPolygons(va[fa].tolist(), polys)
        tt = BVHTree.FromPolygons(place(vt[ft], yaw, x, z).tolist(), polys)
        pr = ta.overlap(tt)
        c = sum(1 for i, j in pr if core[i] and core[j])
        h = sum(1 for i, j in pr if hand[i])
        row = {"f": f, "core": c, "hand": h, "total": len(pr)}
        if detail and pr:
            parts = {}
            for i, j in pr:
                k = f"{NS['polybone'][i]}>{NS['polybone'][j]}"
                parts[k] = parts.get(k, 0) + 1
            row["top"] = sorted(parts.items(), key=lambda kv: -kv[1])[:4]
        rows.append(row)
    return rows


def summary(rows):
    return {
        "frames": len(rows),
        "max_core": max(r["core"] for r in rows),
        "core_frames": sum(r["core"] > 0 for r in rows),
        "hand_frames": sum(r["hand"] > 0 for r in rows),
        "contact_frames": sum(r["total"] > 0 for r in rows),
        "sum_core": sum(r["core"] for r in rows),
    }


def sweep(actor, target, yaws, xs, zs, frames=None):
    out = []
    for yaw in yaws:
        for x in xs:
            for z in zs:
                s = summary(overlap(actor, target, yaw, x, z, frames))
                s.update(yaw=yaw, x=round(x, 3), z=round(z, 3))
                out.append(s)
    return out


# ----------------------------------------------------------------------------- rendering

def _camera(sc):
    cam = bpy.data.objects.get("vpgmat_camera")
    if not cam:
        cam = bpy.data.objects.new("vpgmat_camera", bpy.data.cameras.new("vpgmat_camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


def _aim(cam, centre, eye_dir, size):
    d = eng(eye_dir).normalized()
    up = eng((0, 1, 0)) if abs(eye_dir[1]) < 0.9 else eng((0, 0, 1))
    zax = d
    xax = up.cross(zax).normalized()
    yax = zax.cross(xax)
    m = mathutils.Matrix((xax, yax, zax)).transposed()
    cam.matrix_world = mathutils.Matrix.Translation(centre + d * (size + 6)) @ m.to_4x4()
    cam.data.ortho_scale = size
    cam.data.clip_end = size * 4 + 30


def _setup_render(sc, res):
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_shadows = False
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    if sc.world is None or sc.world.name != "vpgmat_world":  # this scene's own world only
        w = bpy.data.worlds.get("vpgmat_world") or bpy.data.worlds.new("vpgmat_world")
        w.color = (0.13, 0.135, 0.15)
        sc.world = w


def _solo(fids):
    root = bpy.data.collections[ROOT]
    for c in root.children:
        on = c.name == "vpgmat_reference" or c.get("animation_file") in fids
        _layer(c.name).exclude = not on


def _placement_empty(name):
    e = bpy.data.objects.get(name)
    if not e:
        e = bpy.data.objects.new(name, None)
        bpy.data.collections[ROOT].objects.link(e)
    return e


def render_pair(prefix, actor, target, t, yaw, frames, views, res=300):
    """Render actor at identity and target at placement (t = engine metres, yaw degrees).

    If `target` is None the actor is rendered alone. A clip shorter than the listed frame holds
    its final sample (Blender's constant extrapolation, matching the engine's hold rule)."""
    sc, _ = scene()
    _setup_render(sc, res)
    reference_geometry()
    cam = _camera(sc)
    fids = [actor] + ([target] if target is not None else [])
    _solo(fids)
    arm_a = bpy.data.objects[f"vpgmat_{actor}_armature"]
    arm_a.parent = None
    arm_a.matrix_world = mathutils.Matrix.Identity(4)
    bpy.data.objects[f"vpgmat_{actor}_mesh"].color = COLORS["actor"] if target is not None else COLORS["solo"]
    pts = [np.zeros(3)]
    va = NS["verts"][actor]
    pts += [va[min(f, len(va) - 1)] for f in frames]
    if target is not None:
        arm_t = bpy.data.objects[f"vpgmat_{target}_armature"]
        e = _placement_empty("vpgmat_target_placement")
        e.location = (t[0], -t[2], t[1])
        e.rotation_euler = (0.0, 0.0, math.radians(yaw))
        arm_t.parent = e
        arm_t.matrix_parent_inverse.identity()
        bpy.data.objects[f"vpgmat_{target}_mesh"].color = COLORS["target"]
        vt = NS["verts"][target]
        pts += [place(vt[min(f, len(vt) - 1)], yaw, t[0], t[2], t[1]) for f in frames]
    allp = np.concatenate([p.reshape(-1, 3) for p in pts])
    lo, hi = allp.min(0), allp.max(0)
    centre = mathutils.Vector(((lo + hi) / 2).tolist())
    size = max(float(np.linalg.norm(hi - lo)) * 1.02, 1.6)
    os.makedirs(RAW, exist_ok=True)
    out = []
    for v in views:
        _aim(cam, centre, VIEWS[v], size)
        for f in frames:
            sc.frame_set(f)
            p = os.path.join(RAW, f"{prefix}_{v}_f{f:03d}.png")
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            out.append(p)
    if target is not None:
        arm_t.parent = None
        arm_t.matrix_world = mathutils.Matrix.Identity(4)
    return out
