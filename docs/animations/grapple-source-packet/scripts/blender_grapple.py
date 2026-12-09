"""Blender-side tooling for the package-B grapple source packet (lock-up placement and release check).

Run inside Blender (Blender MCP `execute_blender_code`, or Blender's text editor):

    exec(open(".../grapple-source-packet/scripts/blender_grapple.py").read())
    build()                         # import the review pairs into their own scene (once)
    cache("LU", range(30))          # evaluate both skinned meshes per frame at identity placement
    search("LU", cands, want)       # mesh-overlap search over (yaw, x, z) candidates
    per_frame("LU", yaw, x, z)      # per-frame overlap report for one placement

It never touches the user's other scenes or the repository's GLBs. Conventions match the
strike-counter review (docs/animations/strike-counter-placement-review/scripts/blender_review.py):
- glTF/engine metres, +Y up, actor faces +Z. Blender imports glTF as (x, -z, y).
- A target is parented to `T<key>_placement`; engine translation (x, y, z) -> empty location
  (x, -z, y) and engine yaw -> rotation about Blender +Z by the same angle (geometry.rotate).
- The actor armature stays at identity; animated root motion stays in the clips.
- Blender frame f == baked GLB sample f (30 Hz); past a clip's last sample Blender holds the final key.
"""
import json, math, os
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

REPO = "/home/Development/GitHub/chaotix610/VirtualProGrappler-V2/"
PACKET = REPO + "docs/animations/grapple-source-packet/"
SCENE = "VPG Grapple Source Packet Review"
ROOT = "VPG_GrappleSourcePacket"
CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
ARMS = {"left-upper-arm", "left-forearm", "left-hand", "left-fingers",
        "right-upper-arm", "right-forearm", "right-hand", "right-fingers"}
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers"}
UPPER = {"upper-body", "neck", "head", "left-upper-arm", "right-upper-arm", "left-forearm", "right-forearm"}

LOCKUP = "assets/animations/shared/grappling/lock-up/"
FG = "assets/animations/moves/grappling/front-grapple/"
# key: (actor file, actor path, target file, target path, purpose)
PAIRS = {
    "LU": (11905, LOCKUP + "lock-up-actor.glb", 11906, LOCKUP + "lock-up-target.glb", "base lock-up loop"),
    "RL": (11907, LOCKUP + "lock-up-actor-kind-2.glb", 11908, LOCKUP + "lock-up-target-kind-2.glb", "release candidate"),
    "GW": (11892, LOCKUP + "grapple-attempt-weak.glb", 11737,
           "assets/animations/shared/standing/stances/standing-movement-style-0.glb", "weak attempt vs standing target"),
    "GS": (11893, LOCKUP + "grapple-attempt-strong.glb", 11737,
           "assets/animations/shared/standing/stances/standing-movement-style-0.glb", "strong attempt vs standing target"),
    # Calibration: front-grapple moves whose halves start in the lock-up pose and carry raw 63 units / turn 512.
    "HB": (0, FG + "head-butt-02.glb", 0, FG + "head-butt-02-target.glb", "calibration: head-butt-02 (raw 63/512)"),
    "SL": (0, FG + "slap.glb", 0, FG + "slap-target.glb", "calibration: slap (raw 63/512)"),
}
# Gameplay-independent review lengths (GLB samples); the loop is 30 updates, the release 26.
FRAMES = {"LU": range(30), "RL": range(27), "HB": range(51), "SL": range(45), "GW": (13, 14), "GS": (20, 21)}
GRAB_TRAVEL_CM = {"GW": {13: 69.0, 14: 72.0}, "GS": {20: 39.0, 21: 39.5}}  # decoded 11892/11893 pelvis travel


def build(keys=None):
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    sc.render.fps, sc.render.fps_base = 30, 1.0
    bpy.context.window.scene = sc
    root = bpy.data.collections.get(ROOT) or bpy.data.collections.new(ROOT)
    if root.name not in sc.collection.children:
        sc.collection.children.link(root)
    vl = sc.view_layers[0]

    def imp(path, coll, prefix, color):
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=REPO + path)
        arm = None
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.type == "ARMATURE":
                o.name, arm = prefix + "_armature", o
            elif o.parent and o.parent.type == "ARMATURE":
                o.name, o.color = prefix + "_mesh", color
            else:
                bpy.data.objects.remove(o)  # importer's bone-shape helper
        arm.animation_data.action.name = prefix + "_action"
        arm.data.display_type = "WIRE"
        return arm

    for key in keys or PAIRS:
        af, ap, tf, tp, purpose = PAIRS[key]
        if any(c.get("pair_key") == key for c in root.children):
            continue
        coll = bpy.data.collections.new(f"Pair_{key}_{af}_{tf}")
        root.children.link(coll)
        coll["pair_key"], coll["actor_file"], coll["target_file"], coll["purpose"] = key, af, tf, purpose
        imp(ap, coll, f"A{key}", (0.25, 0.45, 1.0, 1))
        T = imp(tp, coll, f"T{key}", (1.0, 0.35, 0.25, 1))
        e = bpy.data.objects.new(f"T{key}_placement", None)
        e.empty_display_type, e.empty_display_size = "ARROWS", 0.3
        coll.objects.link(e)
        T.parent = e
        T.matrix_parent_inverse.identity()


def show(key, t=(0, 0, 0), yaw=0.0, frame=None):
    """Isolate one pair and place its target: t in engine metres (actor frame), yaw in degrees."""
    for c in bpy.data.collections[ROOT].children:
        on = c.get("pair_key") == key
        c.hide_viewport = c.hide_render = not on
    e = bpy.data.objects[f"T{key}_placement"]
    e.location = (t[0], -t[2], t[1])
    e.rotation_euler = (0, 0, math.radians(yaw))
    if frame is not None:
        bpy.context.scene.frame_set(frame)
    return e


_cache = {}


def _polybones(o):
    names = {g.index: g.name for g in o.vertex_groups}
    vb = [names[max(v.groups, key=lambda g: g.weight).group] for v in o.data.vertices]  # rigid skin
    return [vb[p.vertices[0]] for p in o.data.polygons]


def cache(key, frames):
    """Evaluate both skinned meshes once per frame at identity placement (restores the empty after)."""
    e = bpy.data.objects[f"T{key}_placement"]
    keep = (tuple(e.location), tuple(e.rotation_euler), bpy.context.scene.frame_current)
    show(key)
    A, T = bpy.data.objects[f"A{key}_mesh"], bpy.data.objects[f"T{key}_mesh"]
    polys = [tuple(p.vertices) for p in A.data.polygons]
    ab, tb = _polybones(A), _polybones(T)
    data = {}
    for f in frames:
        bpy.context.scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        vs = []
        for o in (A, T):
            ev = o.evaluated_get(dg); m = ev.to_mesh(); mw = ev.matrix_world
            vs.append(np.array([tuple(mw @ v.co) for v in m.vertices])); ev.to_mesh_clear()
        data[f] = (vs[0], vs[1], BVHTree.FromPolygons(vs[0].tolist(), polys))
    _cache[key] = dict(data=data, polys=polys, ab=ab, tb=tb,
                       acore=[b in CORE for b in ab], tcore=[b in CORE for b in tb])
    e.location, e.rotation_euler = keep[0], keep[1]
    bpy.context.scene.frame_set(keep[2])


def _pairs(key, f, yaw, x, z):
    C = _cache[key]
    va, vt, ta = C["data"][f]
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    q = np.empty_like(vt)
    q[:, 0] = vt[:, 0]*c - vt[:, 1]*s + x; q[:, 1] = vt[:, 0]*s + vt[:, 1]*c - z; q[:, 2] = vt[:, 2]
    return ta.overlap(BVHTree.FromPolygons(q.tolist(), C["polys"]))


def search(key, cands, want=()):
    """cands: [(yaw, x, z)]. want: [(frames, actor_bones, target_bones)].
    Returns rows (yaw, x, z, max core face pairs, frames with core contact, frames touching, [want hits])."""
    C, res = _cache[key], []
    for yaw, x, z in cands:
        maxcore = corefr = touched = 0; hits = [0] * len(want)
        for f in C["data"]:
            pr = _pairs(key, f, yaw, x, z)
            core = sum(1 for i, j in pr if C["acore"][i] and C["tcore"][j])
            maxcore = max(maxcore, core); corefr += core > 0; touched += len(pr) > 0
            for k, (fs, abn, tbn) in enumerate(want):
                if f in fs and any(C["ab"][i] in abn and C["tb"][j] in tbn for i, j in pr):
                    hits[k] += 1
        res.append((yaw, round(x, 3), round(z, 3), maxcore, corefr, touched, hits))
    return res


def per_frame(key, yaw, x, z, top=3):
    """[(frame, core face pairs, all face pairs, top bone pairs)] for one placement."""
    C, out = _cache[key], []
    for f in sorted(C["data"]):
        pr = _pairs(key, f, yaw, x, z)
        parts = {}
        for i, j in pr:
            k = f"{C['ab'][i]}>{C['tb'][j]}"; parts[k] = parts.get(k, 0) + 1
        core = sum(1 for i, j in pr if C["acore"][i] and C["tcore"][j])
        out.append((f, core, len(pr), sorted(parts.items(), key=lambda kv: -kv[1])[:top]))
    return out


def _camera(sc):
    cam = bpy.data.objects.get("VPG_grapple_camera")
    if not cam:
        cam = bpy.data.objects.new("VPG_grapple_camera", bpy.data.cameras.new("VPG_grapple_camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


def _frame_view(sc, cam, objs, frames, direction):
    import mathutils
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
    cam.data.ortho_scale = size * 1.05
    cam.data.clip_end = size * 4 + 20


def render(key, t, yaw, frames, tag, views=None):
    """Workbench PNGs per (view, frame) into ../screenshots/ for one placement."""
    views = views or {"side": (1, 0.3, 0.3), "front34": (0.6, 1, 0.45), "top": (0, 0.0001, 1)}
    sc = bpy.context.scene
    keep = (sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath)
    try:
        sc.render.engine = "BLENDER_WORKBENCH"
    except TypeError as err:
        raise RuntimeError(err)
    sc.display.shading.light, sc.display.shading.color_type = "STUDIO", "OBJECT"
    sc.render.resolution_x, sc.render.resolution_y = 480, 480
    cam = _camera(sc)
    out = os.path.join(PACKET, "screenshots")
    os.makedirs(out, exist_ok=True)
    objs = [bpy.data.objects[f"A{key}_mesh"], bpy.data.objects[f"T{key}_mesh"]]
    show(key, t, yaw)
    written = []
    for vname, vec in views.items():
        _frame_view(sc, cam, objs, frames, vec)
        for f in frames:
            sc.frame_set(f)
            path = os.path.join(out, f"{key}_{tag}_{vname}_f{f:03d}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True)
            written.append(path)
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = keep
    return written


TORSO = {"upper-body", "lower-abdomen", "pelvis"}


def _summary(key, yaw, x, z, frames=None):
    """Per-placement totals: max core face pairs, frames with core/head>head/torso>torso overlap, top bone pairs."""
    import collections
    C = _cache[key]
    tot = collections.Counter(); maxcore = core_f = hh_f = torso_f = touch_f = 0; rows = []
    for f in sorted(frames if frames is not None else C["data"]):
        pr = _pairs(key, f, yaw, x, z)
        core = [(C["ab"][i], C["tb"][j]) for i, j in pr if C["acore"][i] and C["tcore"][j]]
        hh = sum(1 for a, b in core if a == "head" and b == "head")
        torso = sum(1 for a, b in core if a in TORSO and b in TORSO)
        maxcore = max(maxcore, len(core)); core_f += bool(core); hh_f += bool(hh); torso_f += bool(torso)
        touch_f += bool(pr)
        rows.append({"frame": f, "core": len(core), "head_head": hh, "torso_torso": torso, "all": len(pr)})
        for i, j in pr:
            tot[f"{C['ab'][i]}>{C['tb'][j]}"] += 1
    return {"placement": {"translation_m": [x, 0, z], "yaw_degrees": yaw}, "max_core": maxcore,
            "frames": len(rows), "frames_core": core_f, "frames_head_head": hh_f, "frames_torso_torso": torso_f,
            "frames_touching": touch_f, "top_bone_pairs": tot.most_common(8), "per_frame": rows}


def mesh_report(part, path=None):
    """Recompute one part of the packet's mesh evidence and merge it into ../mesh_results.json.
    Parts: "lockup", "lockup_grid", "release", "calibration", "grab". Each finishes in seconds."""
    path = path or os.path.join(PACKET, "mesh_results.json")
    out = json.load(open(path)) if os.path.exists(path) else {}
    keys = {"lockup": ["LU"], "lockup_grid": ["LU"], "release": ["RL"], "calibration": ["HB", "SL"], "grab": ["GW", "GS"]}[part]
    for k in keys:
        if k not in _cache:
            cache(k, FRAMES[k])
    if part == "lockup":
        out["lockup"] = {z: _summary("LU", 180, 0, z) for z in (0.55, 0.63, 0.7, 0.75, 0.8, 0.85, 0.9)}
    elif part == "lockup_grid":
        # No-core band at each yaw (core = torso, head, neck, upper legs), coarse grid.
        band = {}
        for yaw in range(160, 201, 5):
            ok = [(x / 100, z / 1000) for x in range(-20, 21, 5) for z in range(550, 1001, 25)
                  if search("LU", [(yaw, x / 100, z / 1000)])[0][3] == 0]
            zs = sorted({z for x, z in ok if x == 0})
            band[yaw] = {"no_core_at_x0_z_min": zs[0] if zs else None, "no_core_at_x0_z_max": zs[-1] if zs else None,
                         "no_core_count": len(ok)}
        out["lockup_no_core_band"] = band
    elif part == "release":
        out["release"] = {z: _summary("RL", 180, 0, z) for z in (0.63, 0.85)}
    elif part == "calibration":
        out["calibration"] = {k: {z: _summary(k, 180, 0, z) for z in (0.55, 0.63, 0.7, 0.75, 0.8, 0.85, 0.9)}
                              for k in ("HB", "SL")}
    elif part == "grab":
        H, U = HANDS, UPPER | {"lower-abdomen"}
        res = {}
        for k in ("GW", "GS"):
            C = _cache[k]
            for f in FRAMES[k]:
                tr = GRAB_TRAVEL_CM[k][f] / 100
                ahead = []
                for z100 in range(30, 200, 2):
                    pr = _pairs(k, f, 180, 0, z100 / 100)
                    hand = any(C["ab"][i] in H and C["tb"][j] in U for i, j in pr)
                    core = any(C["acore"][i] and C["tcore"][j] for i, j in pr)
                    if hand and not core:
                        ahead.append(round(z100 / 100 - tr, 2))
                lateral = {}
                for a in (0.65, 0.75, 0.85):
                    xs = []
                    for x100 in range(-60, 61, 5):
                        pr = _pairs(k, f, 180, x100 / 100, a + tr)
                        if any(C["ab"][i] in H and C["tb"][j] in U for i, j in pr) and \
                                not any(C["acore"][i] and C["tcore"][j] for i, j in pr):
                            xs.append(x100 / 100)
                    lateral[a] = [min(xs), max(xs)] if xs else None
                res[f"{PAIRS[k][0]}@{f}"] = {"grabber_pelvis_travel_m": tr,
                                             "clean_hand_contact_ahead_m": [min(ahead), max(ahead)] if ahead else None,
                                             "clean_lateral_m_by_ahead": lateral}
        out["grab_contact"] = res
    json.dump(out, open(path, "w"), indent=1, default=str)
    return {p: (list(v.keys()) if isinstance(v, dict) else v) for p, v in out.items()}
