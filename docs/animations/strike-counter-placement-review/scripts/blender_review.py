"""Blender-side tooling for the strike-counter placement review.

Run inside Blender (Blender MCP `execute_blender_code`, or Blender's text editor) with:

    exec(open(".../scripts/blender_review.py").read())
    build()                     # import the 20 pairs into their own scene/collection (once)
    verify(lengths)             # mesh overlap on every gameplay update for placements.json
    render_evidence(lengths)    # workbench screenshots into ../screenshots/

It never touches the user's scenes or the repository's GLBs. Conventions:
- glTF/engine metres, +Y up, actor faces +Z. Blender imports glTF as (x, -z, y).
- A target is parented to `T<file>_placement`; engine translation (x, y, z) -> empty location
  (x, -z, y) and engine yaw -> rotation about Blender +Z by the same angle (geometry.rotate).
- The actor armature stays at the identity transform; animated root motion is left in the clips,
  which matches src/game/combat/animation.ts (extracted root travel + localJoints == raw joints).
- Blender frame f == baked GLB sample f (30 Hz); past a clip's last sample Blender holds the final
  key, which matches the CSV-clock rule "hold the final GLB sample".
"""
import json, math, os
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

REVIEW = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) if "__file__" in globals() else None
REPO = "/home/Development/GitHub/chaotix610/VirtualProGrappler-V2/"
REVIEW = REVIEW or REPO + "docs/animations/strike-counter-placement-review/"
SCENE = "VPG Strike Counter Placement Review"
ROOT = "VPG_StrikeCounterPlacementReview"
CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}


def decisions():
    return json.load(open(os.path.join(REVIEW, "placements.json")))["entries"]


def build():
    """Import each catalog pair (resolved through `pair` metadata) into its own collection."""
    cat = json.load(open(REPO + "data/animations/animations.json"))
    by = {a["id"]: a for a in cat["animations"]}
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
        bpy.ops.import_scene.gltf(filepath=REPO + "assets/animations/" + path)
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

    for d in decisions():
        fid, t = d["file"], by[d["id"]]
        a = by[t["pair"]["actor_id"]]
        assert a["pair"]["target_id"] == t["id"] and a["path"] == t["pair"]["actor_path"]
        if any(c.get("target_file") == fid for c in root.children):
            continue
        coll = bpy.data.collections.new(f"Pair_{fid}_{t['id'][:-7][:40]}")
        root.children.link(coll)
        coll["target_file"], coll["actor_id"], coll["target_id"] = fid, a["id"], t["id"]
        coll["actor_path"], coll["target_path"] = a["path"], t["path"]
        imp(a["path"], coll, f"A{fid}", (0.25, 0.45, 1.0, 1))
        T = imp(t["path"], coll, f"T{fid}", (1.0, 0.35, 0.25, 1))
        e = bpy.data.objects.new(f"T{fid}_placement", None)
        e.empty_display_type, e.empty_display_size = "ARROWS", 0.3
        coll.objects.link(e)
        T.parent = e
        T.matrix_parent_inverse.identity()


def show(fid, t=(0, 0, 0), yaw=0.0, frame=None):
    """Isolate one pair and place its target: t in engine metres (actor frame), yaw in degrees."""
    for c in bpy.data.collections[ROOT].children:
        on = c.get("target_file") == fid
        c.hide_viewport = c.hide_render = not on
    e = bpy.data.objects[f"T{fid}_placement"]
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


def cache(fid, frames):
    """Evaluate both skinned meshes once per frame at identity placement (restores the empty after)."""
    e = bpy.data.objects[f"T{fid}_placement"]
    keep = (tuple(e.location), tuple(e.rotation_euler), bpy.context.scene.frame_current)
    show(fid)
    A, T = bpy.data.objects[f"A{fid}_mesh"], bpy.data.objects[f"T{fid}_mesh"]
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
    _cache[fid] = dict(data=data, polys=polys, ab=ab, tb=tb,
                       acore=[b in CORE for b in ab], tcore=[b in CORE for b in tb])
    e.location, e.rotation_euler = keep[0], keep[1]
    bpy.context.scene.frame_set(keep[2])


def search(fid, cands, want=()):
    """cands: [(yaw, x, z)]. want: [(frames, actor_bones, target_bones)].
    Returns (yaw, x, z, max core face pairs, frames with core contact, frames touching, [want hits])."""
    C, res = _cache[fid], []
    for yaw, x, z in cands:
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        maxcore = corefr = touched = 0; hits = [0] * len(want)
        for f, (va, vt, ta) in C["data"].items():
            q = np.empty_like(vt)
            q[:, 0] = vt[:, 0]*c - vt[:, 1]*s + x; q[:, 1] = vt[:, 0]*s + vt[:, 1]*c - z; q[:, 2] = vt[:, 2]
            pr = ta.overlap(BVHTree.FromPolygons(q.tolist(), C["polys"]))
            core = sum(1 for i, j in pr if C["acore"][i] and C["tcore"][j])
            maxcore = max(maxcore, core); corefr += core > 0; touched += len(pr) > 0
            for k, (fs, abn, tbn) in enumerate(want):
                if f in fs and any(C["ab"][i] in abn and C["tb"][j] in tbn for i, j in pr):
                    hits[k] += 1
        res.append((yaw, round(x, 3), round(z, 3), maxcore, corefr, touched, hits))
    return res


def per_frame(fid, yaw, x, z):
    """[(frame, core face pairs, all face pairs, top bone pairs)] for one placement."""
    C, out = _cache[fid], []
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    for f, (va, vt, ta) in sorted(C["data"].items()):
        q = np.empty_like(vt)
        q[:, 0] = vt[:, 0]*c - vt[:, 1]*s + x; q[:, 1] = vt[:, 0]*s + vt[:, 1]*c - z; q[:, 2] = vt[:, 2]
        pr = ta.overlap(BVHTree.FromPolygons(q.tolist(), C["polys"]))
        parts = {}
        for i, j in pr:
            k = f"{C['ab'][i]}>{C['tb'][j]}"; parts[k] = parts.get(k, 0) + 1
        core = sum(1 for i, j in pr if C["acore"][i] and C["tcore"][j])
        out.append((f, core, len(pr), sorted(parts.items(), key=lambda kv: -kv[1])[:2]))
    return out


def verify(lengths):
    """lengths: {target file: shared gameplay clock length in updates}. Writes verification.json."""
    report = {}
    for d in decisions():
        fid = d["file"]
        if d["decision"] != "repair":
            continue
        n = lengths[str(fid)]
        cache(fid, range(n))
        rows = per_frame(fid, d["yaw_degrees"], d["translation_m"][0], d["translation_m"][2])
        report[fid] = dict(updates=n, max_core=max(r[1] for r in rows),
                           core_frames=[r[0] for r in rows if r[1]],
                           contact_frames=[r[0] for r in rows if r[2]],
                           max_pairs=max(r[2] for r in rows),
                           top=[(r[0], r[3]) for r in rows if r[2]][:60])
        _cache.pop(fid, None)
    json.dump(report, open(os.path.join(REVIEW, "verification.json"), "w"), indent=1)
    return report


def _camera(sc):
    cam = bpy.data.objects.get("VPG_review_camera")
    if not cam:
        cam = bpy.data.objects.new("VPG_review_camera", bpy.data.cameras.new("VPG_review_camera"))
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


def render_evidence(lengths, views=None, only=None):
    """One PNG per (pair, viewpoint, moment) at each decision's placement (rejected candidates for unresolved).
    `only` limits the run to a set of target files."""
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
    out = os.path.join(REVIEW, "screenshots")
    os.makedirs(out, exist_ok=True)
    written = []
    for d in decisions():
        fid = d["file"]
        if only is not None and fid not in only:
            continue
        placements = ([(d["translation_m"], d["yaw_degrees"], "final")] if d["decision"] == "repair"
                      else [(c["translation_m"], c["yaw_degrees"], f"rejected{k}") for k, c in enumerate(d["candidates"])])
        objs = [bpy.data.objects[f"A{fid}_mesh"], bpy.data.objects[f"T{fid}_mesh"]]
        frames = [f for f in d["frames"] if f < lengths[str(fid)]]
        for t, yaw, tag in placements:
            show(fid, t, yaw)
            for vname, vec in views.items():
                _frame_view(sc, cam, objs, frames, vec)
                for f in frames:
                    sc.frame_set(f)
                    path = os.path.join(out, f"{fid}_{tag}_{vname}_f{f:03d}.png")
                    sc.render.filepath = path
                    bpy.ops.render.render(write_still=True)
                    written.append(path)
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = keep
    return written


def apply_final():
    """Leave every placement empty at its reviewed value (identity for unresolved) with the decision as properties."""
    for d in decisions():
        e = bpy.data.objects[f"T{d['file']}_placement"]
        if d["decision"] == "repair":
            t, yaw = d["translation_m"], d["yaw_degrees"]
            e.location, e.rotation_euler = (t[0], -t[2], t[1]), (0, 0, math.radians(yaw))
            e["status"] = d["status"]
        else:
            e.location, e.rotation_euler = (0, 0, 0), (0, 0, 0)
            e["status"] = "unresolved (identity shown; see placements.json)"
        e["decision"] = d["decision"]
