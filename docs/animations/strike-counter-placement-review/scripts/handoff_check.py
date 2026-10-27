"""Blender check of the approved 15021 -> 15023 clothesline-counter handoff (2026-10-27).

Run inside Blender (Blender MCP `execute_blender_code`, or Blender's text editor) with:

    exec(open(".../scripts/handoff_check.py").read())
    build()     # own scene; imports the four clips once and places them as the engine does
    check()     # mesh overlap on every gameplay update, the seam jump and a P2 offset search
                # -> handoff_check.json; 15021/15023 rows added to verification.json
    render()    # PNGs for contact_sheets.py (15021/15023 `final`) and handoff_sheet.py
                # (seam ticks; the hold at approved P2 versus the end-hold P2')

Reuses blender_review.py's helpers and conventions; other scenes are left untouched and render
settings are restored. World frame = the engine's actor frame at counter start (actor at the
origin, yaw 0):
- Part 1: actor 15020 at identity with its raw root motion (extracted travel + localJoints == raw
  joints); target 15021 at catalog P1.
- Part 2: the actor body has moved by part 1's horizontal pelvis travel up to its completion frame,
  with its end turn. Holds play with rootMotion:false, so a base empty sits there, carrying actor
  15022 at identity and target 15023 at catalog P2.
Part 1 completes on frame length - 1 (fewer than two half-frames remain) inside the same tick that
starts the hold; poses are sampled after the player pass, so that frame is processed but never shown.
"""
import csv, json, math
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

REVIEW_DIR = "/home/Development/GitHub/chaotix610/VirtualProGrappler-V2/docs/animations/strike-counter-placement-review/"
exec(open(REVIEW_DIR + "scripts/blender_review.py").read())  # REPO, CORE, decisions, _polybones, _frame_view
REVIEW = REVIEW_DIR  # decisions() reads placements.json from here, whatever __file__ holds

HC_SCENE = "VPG Counter Handoff Check"
HC_ROOT = "VPG_CounterHandoffCheck"
PARTS = (("part1", 15020, 15021), ("part2", 15022, 15023))
ACTOR, TARGET = (0.25, 0.45, 1.0, 1), (1.0, 0.35, 0.25, 1)
VIEWS = {"side": (1, 0.3, 0.3), "front34": (0.6, 1, 0.45), "top": (0, 0.0001, 1)}


def _timing():
    rows = csv.DictReader(open(REPO + "data/reference/no-mercy/nm-move-timing.csv"))
    return {int(r["anim_file"]): r for r in rows if r["anim_file"] in {"15020", "15021", "15022", "15023"}}


def _targets():
    cat = {a["id"]: a for a in json.load(open(REPO + "data/animations/animations.json"))["animations"]}
    out = {}
    for _, afile, tfile in PARTS:
        d = next(d for d in decisions() if d["file"] == tfile)
        t = cat[d["id"]]
        a = cat[t["pair"]["actor_id"]]
        assert a["pair"]["target_id"] == t["id"] and a["path"] == t["pair"]["actor_path"]
        p = t["placement"]
        assert p["translation_m"] == d["translation_m"] and p["yaw_degrees"] == d["yaw_degrees"], tfile
        out[tfile] = dict(actor=a, target=t, placement=p)
    return out


def _parent(child, parent):
    child.parent = parent
    child.matrix_parent_inverse.identity()


def _import(path, name, color):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=REPO + "assets/animations/" + path)
    arm = None
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type == "ARMATURE":
            o.name, arm = name + "_armature", o
        elif o.parent and o.parent.type == "ARMATURE":
            o.name, o.color = name + "_mesh", color
        else:
            bpy.data.objects.remove(o)  # importer's bone-shape helper
    arm.animation_data.action.name = name + "_action"
    arm.data.display_type = "WIRE"
    return arm


def _pelvis(arm):
    return arm.matrix_world @ arm.pose.bones["pelvis"].head


def build():
    """Create the check scene and place both parts in the engine's world frame (idempotent)."""
    targets, timing = _targets(), _timing()
    sc = bpy.data.scenes.get(HC_SCENE) or bpy.data.scenes.new(HC_SCENE)
    sc.render.fps, sc.render.fps_base = 30, 1.0
    bpy.context.window.scene = sc
    root = bpy.data.collections.get(HC_ROOT) or bpy.data.collections.new(HC_ROOT)
    if root.name not in sc.collection.children:
        sc.collection.children.link(root)
    vl = bpy.context.view_layer
    for part, afile, tfile in PARTS:
        if bpy.data.objects.get(f"HC{tfile}_placement"):
            continue
        coll = bpy.data.collections.new(f"HC_{part}")
        root.children.link(coll)
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        info = targets[tfile]
        A = _import(info["actor"]["path"], f"HC{afile}", ACTOR)
        T = _import(info["target"]["path"], f"HC{tfile}", TARGET)
        e = bpy.data.objects.new(f"HC{tfile}_placement", None)
        e.empty_display_type, e.empty_display_size = "ARROWS", 0.3
        coll.objects.link(e)
        _parent(T, e)
        t, yaw = info["placement"]["translation_m"], info["placement"]["yaw_degrees"]
        e.location, e.rotation_euler = (t[0], -t[2], t[1]), (0, 0, math.radians(yaw))
        if part == "part2":
            base = bpy.data.objects.new("HC_part2_base", None)
            base.empty_display_type, base.empty_display_size = "PLAIN_AXES", 0.5
            coll.objects.link(base)
            _parent(A, base)
            _parent(e, base)
    end = int(timing[15020]["length_half_frames"]) - 1
    A1, base = bpy.data.objects["HC15020_armature"], bpy.data.objects["HC_part2_base"]
    sc.frame_set(0)
    p0 = _pelvis(A1).copy()
    sc.frame_set(end)
    p1 = _pelvis(A1).copy()
    base.location = (p1.x - p0.x, p1.y - p0.y, 0)
    base.rotation_euler = (0, 0, math.radians(float(timing[15020]["end_angle_deg"])))
    sc.frame_set(0)
    return dict(seam_frame=end, part2_base_blender=[round(v, 4) for v in base.location],
                part2_turn_deg=float(timing[15020]["end_angle_deg"]))


def _world(o, dg):
    ev = o.evaluated_get(dg)
    m = ev.to_mesh()
    co = np.empty(len(m.vertices) * 3)
    m.vertices.foreach_get("co", co)
    mw = np.array(ev.matrix_world)
    ev.to_mesh_clear()
    co = co.reshape(-1, 3)
    return co @ mw[:3, :3].T + mw[:3, 3]


def _part(afile, tfile, frames):
    """Per-frame overlap rows (frame, core face pairs, all face pairs, top bone pairs) and world vertices."""
    A, T = bpy.data.objects[f"HC{afile}_mesh"], bpy.data.objects[f"HC{tfile}_mesh"]
    polys = [tuple(p.vertices) for p in A.data.polygons]
    assert polys == [tuple(p.vertices) for p in T.data.polygons], "actor/target meshes differ"
    ab, tb = _polybones(A), _polybones(T)
    acore, tcore = [b in CORE for b in ab], [b in CORE for b in tb]
    sc, rows, verts = bpy.context.scene, [], {}
    for f in frames:
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        va, vt = _world(A, dg), _world(T, dg)
        verts[f] = (va, vt)
        pr = BVHTree.FromPolygons(va.tolist(), polys).overlap(BVHTree.FromPolygons(vt.tolist(), polys))
        parts = {}
        for i, j in pr:
            k = f"{ab[i]}>{tb[j]}"
            parts[k] = parts.get(k, 0) + 1
        core = sum(1 for i, j in pr if acore[i] and tcore[j])
        rows.append((f, core, len(pr), sorted(parts.items(), key=lambda kv: -kv[1])[:2]))
    return rows, verts, (ab, tb)


def _summary(rows):
    """verification.json's per-file format (blender_review.verify)."""
    return dict(updates=len(rows), max_core=max(r[1] for r in rows),
                core_frames=[r[0] for r in rows if r[1]],
                contact_frames=[r[0] for r in rows if r[2]],
                max_pairs=max(r[2] for r in rows),
                top=[(r[0], r[3]) for r in rows if r[2]][:60])


HANDS = {"left-hand", "left-fingers", "left-forearm", "right-hand", "right-fingers", "right-forearm"}
ARMS = HANDS | {"left-upper-arm", "right-upper-arm"}
# Second pass: part 2 was clean at the end-hold fit's derived value, P1' [0.05, 0, 0.97] -> P2' below.
END_HOLD_P2 = (0.43, 0.0, -0.38)


def _p2_search(verts, bones, span=0.30, step=0.05):
    """Shift 15023 from P2 by engine (dx, dz) at the same yaw; overlap and actor-hand-on-target-arm grip.
    An offset moves the receiver root by that much at the seam, where P2 itself is continuous."""
    ab, tb = bones
    polys = [tuple(p.vertices) for p in bpy.data.objects["HC15022_mesh"].data.polygons]
    acore, tcore = [b in CORE for b in ab], [b in CORE for b in tb]
    abvh = {f: BVHTree.FromPolygons(va.tolist(), polys) for f, (va, vt) in verts.items()}
    pairs, core_tally = {}, {}

    def score(dx, dz, tally=None):
        off, maxcore, corefr, grip = np.array([dx, -dz, 0.0]), 0, 0, 0
        for f, (va, vt) in verts.items():
            pr = abvh[f].overlap(BVHTree.FromPolygons((vt + off).tolist(), polys))
            core = [(i, j) for i, j in pr if acore[i] and tcore[j]]
            maxcore, corefr = max(maxcore, len(core)), corefr + bool(core)
            grip += any(ab[i] in HANDS and tb[j] in ARMS for i, j in pr)
            if tally is not None:
                for i, j in core:
                    k = f"actor {ab[i]} > target {tb[j]}"
                    tally[k] = tally.get(k, 0) + 1
        return dict(offset_m=[round(dx, 2), 0, round(dz, 2)], seam_root_pop_cm=round(math.hypot(dx, dz) * 100, 1),
                    max_core=maxcore, core_frames=corefr, grip_frames=grip)

    p2 = next(d for d in decisions() if d["file"] == 15023)["translation_m"]
    approved = score(0, 0, core_tally)
    alt = score(END_HOLD_P2[0] - p2[0], END_HOLD_P2[2] - p2[2])
    n = int(round(span / step))
    grid = [score(round(i * step, 2), round(k * step, 2)) for i in range(-n, n + 1) for k in range(-n, n + 1)]
    clean = sorted((g for g in grid if g["max_core"] == 0), key=lambda g: (g["seam_root_pop_cm"], -g["grip_frames"]))
    gripping = [g for g in clean if g["grip_frames"] == len(verts)]
    return dict(updates=len(verts), approved_p2=dict(approved, core_pairs=sorted(core_tally.items(), key=lambda kv: -kv[1])),
                end_hold_p2=dict(alt, translation_m=list(END_HOLD_P2)),
                grid=dict(span_m=span, step_m=step, tested=len(grid), core_free=len(clean),
                          nearest_core_free=clean[:5], nearest_core_free_full_grip=gripping[:5]))


def _jump(a, b, bones):
    d = np.linalg.norm(b - a, axis=1) * 100
    i = int(d.argmax())
    return dict(max_cm=round(float(d.max()), 2), at_bone=bones[i])


def check():
    """Overlap over both gameplay clocks plus the seam's mesh jump; writes the JSON evidence."""
    timing = _timing()
    n1, n2 = int(timing[15021]["length_half_frames"]), int(timing[15023]["length_half_frames"])
    seam = n1 - 1
    rows1, v1, (ab1, tb1) = _part(15020, 15021, range(n1))
    rows2, v2, bones2 = _part(15022, 15023, range(n2))  # looping hold: frames 0..n2-1 repeat
    # Vertex jumps in the world frame. Both parts carry the same Austin mesh, vertex for vertex.
    m1, m2 = bpy.data.objects["HC15020_mesh"], bpy.data.objects["HC15022_mesh"]
    assert [tuple(p.vertices) for p in m1.data.polygons] == [tuple(p.vertices) for p in m2.data.polygons]
    names = {g.index: g.name for g in m1.vertex_groups}
    vb = [names[max(v.groups, key=lambda g: g.weight).group] for v in m1.data.vertices]
    seam_jump = {}
    for k, who in enumerate(("actor", "target")):
        seam_jump[who] = dict(
            seam_frame_to_hold0=_jump(v1[seam][k], v2[0][k], vb),
            shown_step_to_hold0=_jump(v1[seam - 1][k], v2[0][k], vb),
            previous_shown_step=_jump(v1[seam - 2][k], v1[seam - 1][k], vb),
            hold_step_0_to_1=_jump(v2[0][k], v2[1][k], vb),
            hold_loop_wrap=_jump(v2[n2 - 1][k], v2[0][k], vb),
        )
    s1, s2 = _summary(rows1), _summary(rows2)
    result = dict(
        date="2026-10-27", blender=bpy.app.version_string,
        placements={str(f): next(d for d in decisions() if d["file"] == f)["translation_m"] for f in (15021, 15023)},
        part2_base_blender=[round(v, 4) for v in bpy.data.objects["HC_part2_base"].location],
        clocks=dict(part1=n1, part2_loop=n2, seam_frame=seam, last_shown_part1_frame=seam - 1),
        overlap={"15021": dict(s1, rows=rows1), "15023": dict(s2, rows=rows2)},
        seam_mesh_jump=seam_jump,
        p2_search=_p2_search(v2, bones2),
    )
    json.dump(result, open(REVIEW_DIR + "handoff_check.json", "w"), indent=1)
    path = REVIEW_DIR + "verification.json"
    text = open(path).read()
    report = json.loads(text)
    assert json.dumps(report, indent=1) == text, "verification.json no longer round-trips; edit by hand"
    report["15021"], report["15023"] = s1, s2
    open(path, "w").write(json.dumps(report, indent=1))
    return result


def render():
    """Workbench PNGs: per-part contact-sheet moments and the seam ticks (same camera per view)."""
    sc = bpy.context.scene
    r = sc.render
    keep = (r.engine, r.resolution_x, r.resolution_y, r.filepath, r.film_transparent, sc.frame_current)
    try:
        r.engine = "BLENDER_WORKBENCH"
    except TypeError as err:
        raise RuntimeError(err)
    sc.display.shading.light, sc.display.shading.color_type = "STUDIO", "OBJECT"
    r.resolution_x = r.resolution_y = 480
    r.film_transparent = True
    cam = bpy.data.objects.get("HC_camera")
    if not cam:
        cam = bpy.data.objects.new("HC_camera", bpy.data.cameras.new("HC_camera"))
        bpy.data.collections[HC_ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    colls = {p: bpy.data.collections[f"HC_{p}"] for p, _, _ in PARTS}
    meshes = {p: [bpy.data.objects[f"HC{a}_mesh"], bpy.data.objects[f"HC{t}_mesh"]] for p, a, t in PARTS}
    shots, written = REVIEW_DIR + "screenshots/", []

    def shot(part, frame, path):
        for p, c in colls.items():
            c.hide_render = p != part
        sc.frame_set(frame)
        r.filepath = path
        bpy.ops.render.render(write_still=True)
        written.append(path)

    try:
        moments = {"part1": (15021, [0, 5, 10, 14, 18, 22, 27, 33]), "part2": (15023, [0, 5, 10, 15, 20, 25, 29])}
        for part, (fid, frames) in moments.items():
            for view, vec in VIEWS.items():
                _frame_view(sc, cam, meshes[part], frames, vec)
                for f in frames:
                    shot(part, f, f"{shots}{fid}_final_{view}_f{f:03d}.png")
        seam = [("p1f32", "part1", 32), ("p1f33", "part1", 33), ("p1f34", "part1", 34),
                ("p2f00", "part2", 0), ("p2f01", "part2", 1), ("p2f02", "part2", 2)]
        for view, vec in VIEWS.items():
            _frame_view(sc, cam, meshes["part1"], [32, 33, 34], vec)
            for tag, part, f in seam:
                shot(part, f, f"{shots}handoff_{view}_{tag}.png")
        # The hold at the approved P2 and at the second pass's end-hold P2', same camera per view.
        e = bpy.data.objects["HC15023_placement"]
        approved, hold = tuple(e.location), [0, 10, 20, 29]
        for view, vec in VIEWS.items():
            e.location = approved
            _frame_view(sc, cam, meshes["part2"], hold, vec)
            for tag, t in (("P2", None), ("P2alt", END_HOLD_P2)):
                e.location = approved if t is None else (t[0], -t[2], t[1])
                for f in hold:
                    shot("part2", f, f"{shots}compare_{tag}_{view}_f{f:03d}.png")
        e.location = approved
    finally:
        for c in colls.values():
            c.hide_render = False
        r.engine, r.resolution_x, r.resolution_y, r.filepath, r.film_transparent = keep[:5]
        sc.frame_set(keep[5])
    return written
