"""Blender-side tooling for the package-G ground placement review (ground moves, rollover, pin cover, pick-up).

Run inside Blender (Blender MCP `execute_blender_code`, or Blender's text editor). Each call gets a fresh
namespace, so the module is kept in bpy.app.driver_namespace["vpg_ground"]:

    exec(open(".../ground-placement-review/scripts/blender_ground.py").read())
    G = bpy.app.driver_namespace["vpg_ground"]
    G.build(["R1492"])                       # import pairs into the review scene (once each)
    G.show("R1492", (0, 0, 0), 180, 10)      # place the target (engine metres, actor frame) and go to a frame
    G.cache("R1492")                         # evaluate both skinned meshes per frame at identity placement
    G.summary("R1492", 180, 0, 0)            # overlap and contact totals for one placement
    G.render("R1492", (0, 0, 0), 180, [0, 10, 20], "tag", out_dir)

Keys: "R<record>" for a ground move, "C<record>" for its continuation, "S<actor file>" for a shared pair
(actor file, actor file + 1 as the target). The script never touches the user's other scenes or the
repository's GLBs. Conventions match the grapple packet (blender_grapple.py):
- glTF/engine metres, +Y up, actor faces +Z. Blender imports glTF as (x, -z, y).
- A target is parented to `T<key>_placement`; engine translation (x, y, z) -> empty location (x, -z, y), and
  engine yaw -> rotation about Blender +Z by the same angle (geometry.rotate).
- The actor armature stays at identity; animated root motion stays in the clips, which reproduces the engine
  (world joint = base + rotate(clip sample, yaw) for the whole paired move).
- Blender frame f == baked GLB sample f (30 Hz); past a clip's last sample Blender holds the final key.
"""
import json, math, os, types
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

REPO = "/home/Development/GitHub/chaotix610/VirtualProGrappler-V2/"
REVIEW = REPO + "docs/animations/ground-placement-review/"
SCENE = "VPG Ground Placement Review"
ROOT = "VPG_GroundPlacementReview"
CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head"}
PARTS = {
    "head": {"head", "neck"},
    "body": {"pelvis", "lower-abdomen", "upper-body"},
    "arms": {"left-upper-arm", "left-forearm", "left-hand", "left-fingers",
             "right-upper-arm", "right-forearm", "right-hand", "right-fingers"},
    "legs": {"left-upper-leg", "left-lower-leg", "left-foot", "right-upper-leg", "right-lower-leg", "right-foot"},
}
PARTS["flying"] = set().union(*PARTS.values())
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers"}

M = types.SimpleNamespace() if "vpg_ground" not in bpy.app.driver_namespace else bpy.app.driver_namespace["vpg_ground"]
M.__dict__.setdefault("cache_data", {})
bpy.app.driver_namespace["vpg_ground"] = M


def _inventory():
    inv = json.load(open(REVIEW + "inventory.json"))
    records = list(inv["records"])
    roster = REVIEW + "roster/roster_inventory.json"  # roster spot check: every roster ground record
    if os.path.exists(roster):
        seen = {r["record"] for r in records}
        records += [r for r in json.load(open(roster))["records"] if r["record"] not in seen]
    pairs = {}
    for r in records:
        pairs[f"R{r['record']}"] = (r["actor"]["path"], r["receiver"]["path"], f"{r['slot']} {r['name']}")
        c = r.get("continuation")
        if c:
            pairs[f"C{c['record']}"] = (c["actor"]["path"], c["receiver"]["path"], f"{c['slot']} continuation of {r['record']}")
    return pairs


def _shared_path(file):
    for d, _, files in os.walk(REPO + "assets/animations/shared"):
        for f in files:
            if not f.endswith(".glb"):
                continue
            p = os.path.join(d, f)
            with open(p, "rb") as fh:
                head = fh.read(20)
                n = int.from_bytes(head[12:16], "little")
                try:
                    j = json.loads(fh.read(n))
                except ValueError:
                    continue
            if j.get("asset", {}).get("extras", {}).get("animation_file") == file:
                return os.path.relpath(p, REPO)
    raise KeyError(file)


def pair_paths(key):
    if key.startswith("S"):
        a = int(key[1:])
        t = int(key.split("_")[1]) if "_" in key else a + 1
        return _shared_path(a), _shared_path(t), f"shared {a}/{t}"
    return _inventory()[key]


def build(keys):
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

    done = []
    for key in keys:
        if any(c.get("pair_key") == key for c in root.children):
            continue
        ap, tp, purpose = pair_paths(key)
        coll = bpy.data.collections.new(f"Pair_{key}")
        root.children.link(coll)
        coll["pair_key"], coll["actor_path"], coll["target_path"], coll["purpose"] = key, ap, tp, purpose
        imp(ap, coll, f"A{key}", (0.25, 0.45, 1.0, 1))
        T = imp(tp, coll, f"T{key}", (1.0, 0.35, 0.25, 1))
        e = bpy.data.objects.new(f"T{key}_placement", None)
        e.empty_display_type, e.empty_display_size = "ARROWS", 0.3
        coll.objects.link(e)
        T.parent = e
        T.matrix_parent_inverse.identity()
        done.append(key)
    return done


def frames_of(key):
    acts = [bpy.data.objects[f"{r}{key}_armature"].animation_data.action for r in "AT"]
    return int(max(a.frame_range[1] for a in acts))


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


def _polybones(o):
    names = {g.index: g.name for g in o.vertex_groups}
    vb = [names[max(v.groups, key=lambda g: g.weight).group] for v in o.data.vertices]  # rigid skin
    return [vb[p.vertices[0]] for p in o.data.polygons]


def cache(key, frames=None, step=1):
    """Evaluate both skinned meshes once per frame at identity placement (restores the empty after)."""
    win = bpy.context.window
    user_scene = win.scene
    win.scene = bpy.data.scenes[SCENE]
    try:
        return _cache(key, frames, step)
    finally:
        win.scene = user_scene


def _cache(key, frames, step):
    frames = list(frames if frames is not None else range(0, frames_of(key) + 1, step))
    e = bpy.data.objects[f"T{key}_placement"]
    keep = (tuple(e.location), tuple(e.rotation_euler), bpy.context.scene.frame_current)
    show(key)
    A, T = bpy.data.objects[f"A{key}_mesh"], bpy.data.objects[f"T{key}_mesh"]
    polys_a = [tuple(p.vertices) for p in A.data.polygons]
    polys_t = [tuple(p.vertices) for p in T.data.polygons]
    ab, tb = _polybones(A), _polybones(T)
    data = {}
    for f in frames:
        bpy.context.scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        vs = []
        for o in (A, T):
            ev = o.evaluated_get(dg); m = ev.to_mesh(); mw = ev.matrix_world
            vs.append(np.array([tuple(mw @ v.co) for v in m.vertices])); ev.to_mesh_clear()
        data[f] = (vs[0], vs[1], BVHTree.FromPolygons(vs[0].tolist(), polys_a))
    M.cache_data[key] = dict(data=data, polys_t=polys_t, ab=ab, tb=tb)
    e.location, e.rotation_euler = keep[0], keep[1]
    bpy.context.scene.frame_set(keep[2])
    return len(frames)


def _target_verts(key, f, yaw, x, z):
    C = M.cache_data[key]
    vt = C["data"][f][1]
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    q = np.empty_like(vt)
    q[:, 0] = vt[:, 0] * c - vt[:, 1] * s + x
    q[:, 1] = vt[:, 0] * s + vt[:, 1] * c - z
    q[:, 2] = vt[:, 2]
    return q


def _pairs(key, f, yaw, x, z):
    C = M.cache_data[key]
    q = _target_verts(key, f, yaw, x, z)
    return C["data"][f][2].overlap(BVHTree.FromPolygons(q.tolist(), C["polys_t"]))


def summary(key, yaw, x, z, used="flying", hit="flying", frames=None):
    """Totals for one placement (engine metres): core>core overlap frames/max, frames where an actor `used`
    part touches a target `hit` part, and the top bone pairs. Contact is mesh face intersection."""
    import collections
    C = M.cache_data[key]
    fs = sorted(frames if frames is not None else C["data"])
    tot = collections.Counter(); maxcore = core_f = contact_f = 0; contact_frames = []; core_frames = []
    for f in fs:
        pr = _pairs(key, f, yaw, x, z)
        core = sum(1 for i, j in pr if C["ab"][i] in CORE and C["tb"][j] in CORE)
        hitn = sum(1 for i, j in pr if C["ab"][i] in PARTS[used] and C["tb"][j] in PARTS[hit])
        maxcore = max(maxcore, core); core_f += core > 0; contact_f += hitn > 0
        if hitn:
            contact_frames.append(f)
        if core:
            core_frames.append(f)
        for i, j in pr:
            tot[f"{C['ab'][i]}>{C['tb'][j]}"] += 1
    return {"placement": {"translation_m": [round(x, 3), 0, round(z, 3)], "yaw_degrees": yaw}, "frames": len(fs),
            "max_core": maxcore, "frames_core": core_f, "frames_contact": contact_f,
            "contact_frames": _ranges(contact_frames), "core_frames": _ranges(core_frames),
            "top_bone_pairs": tot.most_common(6)}


def depth(key, yaw, x, z, frames=None, step=3, deep=0.05):
    """Penetration: per frame, how many sampled actor vertices lie more than `deep` metres inside the target
    mesh, and vice versa (inside = behind the nearest face's outward normal). Returns (total, worst frame count,
    worst frame, frames with any deep vertex)."""
    C = M.cache_data[key]
    fs = sorted(frames if frames is not None else C["data"])
    total = worst = worst_f = bad_f = 0
    for f in fs:
        va, _, ta = C["data"][f]
        q = _target_verts(key, f, yaw, x, z)
        tt = BVHTree.FromPolygons(q.tolist(), C["polys_t"])
        n = 0
        for src, tree in ((va[::step], tt), (q[::step], ta)):
            for v in src:
                hit = tree.find_nearest(v, 0.3)
                if hit[0] is not None and hit[3] > deep and (v - np.array(hit[0])).dot(np.array(hit[1])) < 0:
                    n += 1
        total += n; bad_f += n > 0
        if n > worst:
            worst, worst_f = n, f
    return total, worst, worst_f, bad_f


def grid(key, yaws, xs, zs, used="flying", hit="flying", frames=None):
    """Rank placements by contact frames (actor `used` part touching target `hit` part) less overlap.
    Rows: (score, yaw, x, z, contact frames, core>core frames, frames touching at all). Keep calls small."""
    C = M.cache_data[key]
    fs = sorted(frames if frames is not None else C["data"])
    rows = []
    for yaw in yaws:
        for x in xs:
            for z in zs:
                contact = core = touch = 0
                for f in fs:
                    pr = _pairs(key, f, yaw, x, z)
                    touch += bool(pr)
                    core += any(C["ab"][i] in CORE and C["tb"][j] in CORE for i, j in pr)
                    contact += any(C["ab"][i] in PARTS[used] and C["tb"][j] in PARTS[hit] for i, j in pr)
                rows.append((contact - 2 * core, yaw, round(x, 2), round(z, 2), contact, core, touch))
    return sorted(rows, reverse=True)


def lifted(key, rise=0.2):
    """Per frame, the target bones whose lowest vertex is more than `rise` metres above its frame-0 height
    (independent of the placement, which is horizontal)."""
    C = M.cache_data[key]
    if "lifted" in C and C["lifted"][0] == rise:
        return C["lifted"][1]
    tb = np.array(C["tb"]); polys = C["polys_t"]
    vbone = {}
    for p, b in zip(polys, tb):
        for v in p:
            vbone[v] = b
    names = sorted(set(vbone.values()))
    idx = {b: np.array([v for v, bb in vbone.items() if bb == b]) for b in names}
    f0 = min(C["data"])
    base = {b: C["data"][f0][1][idx[b], 2].min() for b in names}
    out = {f: {b for b in names if C["data"][f][1][idx[b], 2].min() - base[b] > rise} for f in C["data"]}
    C["lifted"] = (rise, out)
    return out


def score(key, yaw, x, z, used="flying", hit="flying", frames=None):
    """Physical fit of one placement over the frames: contact (actor `used` part touches target `hit` part),
    support (every lifted target bone touches some actor part), unsupported lifted frames and core overlap.
    Returns (score, contact, supported, unsupported, core)."""
    C = M.cache_data[key]
    L = lifted(key)
    fs = sorted(frames if frames is not None else C["data"])
    contact = sup = unsup = core = 0
    for f in fs:
        pr = _pairs(key, f, yaw, x, z)
        touched = {C["tb"][j] for i, j in pr}
        core += any(C["ab"][i] in CORE and C["tb"][j] in CORE for i, j in pr)
        contact += any(C["ab"][i] in PARTS[used] and C["tb"][j] in PARTS[hit] for i, j in pr)
        if L[f]:
            if L[f] & touched:
                sup += 1
            else:
                unsup += 1
    return (contact + 2 * sup - 2 * unsup - 3 * core, contact, sup, unsup, core)


def lift_score(key, yaw, x, z, used="arms", frames=None, rise=0.15):
    """Stricter support for shared mat pairs: on every frame where target bones are lifted more than `rise`,
    an actor `used` face must touch one of those lifted bones (+1), else -1; core overlap frames cost 2.
    Returns (score, held, dropped, core)."""
    C = M.cache_data[key]
    L = lifted(key, rise)
    fs = sorted(frames if frames is not None else C["data"])
    held = dropped = core = 0
    for f in fs:
        pr = _pairs(key, f, yaw, x, z)
        core += any(C["ab"][i] in CORE and C["tb"][j] in CORE for i, j in pr)
        if L[f]:
            if any(C["ab"][i] in PARTS[used] and C["tb"][j] in L[f] for i, j in pr):
                held += 1
            else:
                dropped += 1
    return (held - dropped - 2 * core, held, dropped, core)


def lift_search(key, yaws, xs, zs, used="arms", frames=None, top=10, rise=0.15):
    rows = [(lift_score(key, yaw, x, z, used, frames, rise), yaw, round(x, 3), round(z, 3)) for yaw in yaws for x in xs for z in zs]
    rows.sort(key=lambda r: (-r[0][0], abs(r[2]) + abs(r[3])))
    return rows[:top]


def search(key, yaws, xs, zs, used="flying", hit="flying", frames=None, top=10):
    rows = [(score(key, yaw, x, z, used, hit, frames), yaw, round(x, 3), round(z, 3)) for yaw in yaws for x in xs for z in zs]
    rows.sort(key=lambda r: (-r[0][0], abs(r[2]) + abs(r[3])))
    return rows[:top]


def _ranges(fs):
    out, start, prev = [], None, None
    for f in fs:
        if start is None:
            start = prev = f
        elif f == prev + 1 or f == prev + 2:
            prev = f
        else:
            out.append([start, prev]); start = prev = f
    if start is not None:
        out.append([start, prev])
    return out


def _camera(sc):
    cam = bpy.data.objects.get("VPG_ground_camera")
    if not cam:
        cam = bpy.data.objects.new("VPG_ground_camera", bpy.data.cameras.new("VPG_ground_camera"))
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
    cam.data.ortho_scale = size * 1.0
    cam.data.clip_end = size * 4 + 20


VIEWS = {"side": (1, 0.15, 0.3), "top": (0, 0.0001, 1), "front34": (-0.6, -1, 0.5), "high": (0.55, -0.75, 0.9)}


def render(key, t, yaw, frames, tag, out_dir, views=("side", "top"), size=300):
    """Workbench PNGs per (view, frame) for one placement: <out_dir>/<key>_<tag>_<view>_f###.png.
    Renders the review scene and restores the window's scene afterwards."""
    win = bpy.context.window
    user_scene = win.scene
    win.scene = bpy.data.scenes[SCENE]
    try:
        return _render(key, t, yaw, frames, tag, out_dir, views, size)
    finally:
        win.scene = user_scene


def _render(key, t, yaw, frames, tag, out_dir, views, size):
    sc = bpy.context.scene
    keep = (sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath, sc.frame_current)
    try:
        sc.render.engine = "BLENDER_WORKBENCH"
    except TypeError as err:
        raise RuntimeError(err)
    sc.display.shading.light, sc.display.shading.color_type = "STUDIO", "OBJECT"
    sc.render.resolution_x = sc.render.resolution_y = size
    cam = _camera(sc)
    os.makedirs(out_dir, exist_ok=True)
    objs = [bpy.data.objects[f"A{key}_mesh"], bpy.data.objects[f"T{key}_mesh"]]
    show(key, t, yaw)
    written = []
    for vname in views:
        _frame_view(sc, cam, objs, frames, VIEWS[vname])
        for f in frames:
            sc.frame_set(f)
            path = os.path.join(out_dir, f"{key}_{tag}_{vname}_f{f:03d}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True)
            written.append(path)
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = keep[:4]
    sc.frame_set(keep[4])
    return written


for _name in ("pair_paths", "build", "frames_of", "show", "cache", "summary", "depth", "grid", "lifted", "score",
              "lift_score", "lift_search", "search", "render", "_render", "_cache", "_inventory",
              "_shared_path", "_polybones", "_target_verts", "_pairs", "_ranges", "_camera", "_frame_view"):
    setattr(M, _name, globals()[_name])
M.CORE, M.PARTS, M.VIEWS, M.REVIEW = CORE, PARTS, VIEWS, REVIEW
