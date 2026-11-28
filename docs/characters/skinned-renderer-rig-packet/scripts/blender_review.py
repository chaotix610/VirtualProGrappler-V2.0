"""Blender 5.0.1 harness for the skinned combat renderer rig & alignment packet.

Read-only with respect to the repository: no GLB is written and no .blend is saved.

1. Background study (same Blender build, factory startup, nothing saved):

       /opt/blender/blender -b --factory-startup --python \\
           docs/characters/skinned-renderer-rig-packet/scripts/blender_review.py -- study <out.json>

   Jobs: `crosscheck` (Blender's own glTF importer + Armature deform driven by the §4 retarget from Blender's own
   evaluation of the animation GLB) and `pairs` (BVH face-pair overlap of the review pairs for the native
   animation-GLB mesh, steve_austin, aki_man and two rejected scale policies). `audit.py --blender <out.json>`
   embeds the result in analysis.json.

2. Contact sheets: `... -- render [sheet ...]` writes raw Workbench PNGs to `screenshots/raw/`; then
   `python3 -I .../build_sheets.py --delete-raw` stitches the JPEG sheets.

3. Live review through Blender MCP (`execute_blender_code`; each call gets a fresh namespace, so re-exec this file,
   which only defines functions; heavy state lives in `bpy.app.driver_namespace["vpg_skinned"]`):

       VPG_SCRIPTS = "<repo>/docs/characters/skinned-renderer-rig-packet/scripts"
       exec(open(VPG_SCRIPTS + "/blender_review.py").read())
       show_panel("strike_counter", 3)      # builds one panel's bodies in the review scene

Rules: creates and uses only the scene "VPG Skinned Renderer Review" (collection `VPG_SkinnedRendererReview`), never
writes into another scene. Engine coordinates (metres, +Y up, clips face +Z) map to Blender as (x, y, z) -> (x, -z, y).
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCRIPTS = globals().get("VPG_SCRIPTS") or (os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None)
sys.path.insert(0, SCRIPTS)
import rig_tools as rt  # noqa: E402

PACKET = os.path.dirname(SCRIPTS)
RAW = os.path.join(PACKET, "screenshots", "raw")
SCENE = "VPG Skinned Renderer Review"
ROOT = "VPG_SkinnedRendererReview"
PFX = "vpgs_"
NS = bpy.app.driver_namespace.setdefault("vpg_skinned", {"models": {}, "clips": {}})
UNIT = 0.01
C4 = mathutils.Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # engine/glTF -> Blender
CORE = {rt.J(n) for n in ("pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg")}
HANDS = {rt.J(n) for n in ("left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm")}
COLORS = {"actor": (0.25, 0.45, 1.0, 1.0), "target": (1.0, 0.35, 0.25, 1.0), "ghost": (0.55, 0.57, 0.62, 1.0),
          "anim": (0.62, 0.64, 0.68, 1.0), "austin": (0.25, 0.45, 1.0, 1.0), "aki": (0.95, 0.6, 0.2, 1.0),
          "roster": (0.35, 0.72, 0.42, 1.0), "mat": (0.88, 0.90, 0.93, 1.0), "ruler": (0.15, 0.15, 0.15, 1.0),
          "bad": (0.85, 0.15, 0.6, 1.0), "z": (0.15, 0.35, 0.95, 1.0)}
# Approved catalog placements (receiver root in actor-local metres x, z, yaw); hold uses the part-1 base.
PAIRS = {
    "15021": ("strike counter part 1 (P1)", 15020, 15021, (-0.10, 0.80, 180.0), 35),
    "15023": ("strike counter hold (P2)", 15022, 15023, (0.28, -0.55, 180.0), 30),
    "11906": ("front lock-up", 11905, 11906, (0.0, 0.74, 180.0), 31),
    "11910": ("back lock-up", 11909, 11910, (0.0, 0.70, 0.0), 31),
    "11914": ("corner front lock-up", 11913, 11914, (0.0, 0.70, 180.0), 31),
    "11922": ("apron lock-up kind 8", 11921, 11922, (0.0, 0.73, 180.0), 31),
    "12257": ("pin approach 1", 12256, 12257, (0.0, 0.96, 0.0), 17),
    "11859": ("grab counter 108/109", 11858, 11859, (0.0, 0.62, 180.0), 17),
}
VARIANTS = ("anim", "steve_austin", "aki_man", "steve_austin@authored_uniform", "aki_man@authored_uniform")


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def bl2eng(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def M(a):
    return mathutils.Matrix([list(r) for r in np.asarray(a, float)])


def N(m):
    return np.array([list(r) for r in m], float)


# ----------------------------------------------------------------------------- scene

def scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    sc.render.fps, sc.render.fps_base = 30, 1.0
    win = getattr(bpy.context, "window", None)
    if win is not None and win.scene != sc:
        win.scene = sc
    root = bpy.data.collections.get(ROOT) or bpy.data.collections.new(ROOT)
    if root.name not in sc.collection.children:
        sc.collection.children.link(root)
    return sc, root


def sub(name):
    sc, root = scene()
    c = bpy.data.collections.get(PFX + name)
    if c is None:
        c = bpy.data.collections.new(PFX + name)
        root.children.link(c)
    return c


def clear(coll_name):
    c = bpy.data.collections.get(PFX + coll_name)
    if c:
        for o in list(c.objects):
            data = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if isinstance(data, bpy.types.Mesh) and data.users == 0:
                bpy.data.meshes.remove(data)


# ----------------------------------------------------------------------------- numpy bodies

def model(name):
    if name not in NS["models"]:
        NS["models"][name] = rt.Model(rt.MODELS / f"{name}.glb")
    return NS["models"][name]


def clip(fid):
    return rt.decode_clip(rt.path_of(fid))


def body(variant, fid, f, root=(0.0, 0.0), yaw=0.0, base_y=0.0):
    """Engine-space vertices, triangles and per-triangle joint of one body.
    variant: 'anim' | '<model>' (skeleton-exact §4) | '<model>@<policy>' where policy is authored_uniform,
    authored_sim_pelvis, naive_rename, naive_channels, rotation_only or authored (bind pose, as imported)."""
    c = clip(fid)
    f = min(f, c["samples"] - 1)
    pos = (root[0], base_y, root[1])
    if variant == "anim":
        v = rt.qrot(rt.qyaw(yaw), rt.clip_mesh(c, f)) + np.asarray(pos)
        tris, vb = c["mesh"]["tris"], c["mesh"]["jnt"][:, 0]
        return v, tris, vb[tris[:, 0]]
    name, _, policy = variant.partition("@")
    m = model(name)
    if policy in ("", "exact"):
        jw = m.pose_world(rt.retarget_local(m, c, f, UNIT, pos, yaw), m.wrapper(UNIT))
    elif policy in ("authored_uniform", "authored_sim_pelvis"):
        s = m.root_scale()
        loc = rt.retarget_local(m, c, f, UNIT, pos, yaw)
        Pw, _ = rt.sim_pose(c, f, pos, yaw)
        p0 = np.asarray(pos, float)
        loc[0] = ((Pw[0] / s) if policy == "authored_sim_pelvis" else (p0 / s + (Pw[0] - p0) / UNIT), loc[0][1])
        jw = m.pose_world(loc, m.wrapper(s))
    elif policy == "authored":
        v = m.pos.copy()
        return v, m.tris, m.vbone[m.tris[:, 0]]
    else:
        fn = {"naive_rename": rt.retarget_naive_rename, "naive_channels": rt.retarget_naive,
              "rotation_only": rt.retarget_rotation_only}[policy]
        jw = m.pose_world(fn(m, c, f, UNIT, pos, yaw), m.wrapper(UNIT))
    return m.skin(jw), m.tris, m.vbone[m.tris[:, 0]]


def rest_body(variant):
    """Bind/rest pose: 'anim' (feet on y=0), '<model>@authored' (as authored), '<model>' (normalized, feet on 0)."""
    if variant == "anim":
        c = clip(11737)
        mesh = c["mesh"]
        return mesh["pos"].copy(), mesh["tris"], mesh["jnt"][mesh["tris"][:, 0], 0]
    name, _, policy = variant.partition("@")
    m = model(name)
    if policy == "authored":
        v = m.pos.copy()
    else:
        W = m.wrapper(UNIT)
        v = (W @ np.c_[m.pos, np.ones(len(m.pos))].T).T[:, :3]
    v[:, 1] -= v[:, 1].min()
    return v, m.tris, m.vbone[m.tris[:, 0]]


def pair_bodies(key, variant, f, actor_variant=None):
    """Actor + receiver at the approved placement in the actor frame (actor root at the origin, yaw 0).
    The hold (15023) sits on the base left by part 1: actor travel of 15020 at its completion frame 34, turn 0."""
    label, a, t, (px, pz, pyaw), _ = PAIRS[key]
    base = np.zeros(2)
    if key == "15023":
        c = clip(15020)
        d = c["P"][34, 0] - c["P"][0, 0]
        base = np.array([d[0], d[2]])
    o = rt.qrot(rt.qyaw(0.0), np.array([px, 0.0, pz]))
    A = body(actor_variant or variant, a, f, tuple(base), 0.0)
    T = body(variant, t, f, (base[0] + o[0], base[1] + o[2]), pyaw)
    return A, T


# ----------------------------------------------------------------------------- BVH study

def overlap(A, T):
    va, ta, ba = A
    vt, tt, bt = T
    pairs = BVHTree.FromPolygons(va.tolist(), ta.tolist()).overlap(BVHTree.FromPolygons(vt.tolist(), tt.tolist()))
    core = sum(1 for i, j in pairs if ba[i] in CORE and bt[j] in CORE)
    hand = sum(1 for i, j in pairs if ba[i] in HANDS)
    return core, len(pairs), hand


def pairs_job():
    out = {}
    for key, (label, a, t, place, frames) in PAIRS.items():
        row = {"label": label, "actor": a, "receiver": t, "placement": list(place), "frames": frames}
        for var in VARIANTS:
            series = [overlap(*pair_bodies(key, var, f)) for f in range(frames)]
            core = [s[0] for s in series]
            row[var] = {"max_core": max(core), "core_frames": [f for f, c in enumerate(core) if c],
                        "contact_frames": sum(1 for s in series if s[1]), "max_pairs": max(s[1] for s in series),
                        "hand_contact_frames": sum(1 for s in series if s[2]), "core_series": core}
        ref = row["anim"]["core_series"]
        for var in VARIANTS[1:]:
            ser = row[var]["core_series"]
            row[var]["core_series_equal_to_anim"] = ser == ref
            row[var]["core_series_max_abs_diff"] = max(abs(x - y) for x, y in zip(ser, ref))
        # mixed pair: Austin attacker, AKI receiver (sandbox-style assignment)
        mixed = [overlap(*pair_bodies(key, "aki_man", f, actor_variant="steve_austin")) for f in range(frames)]
        row["steve_austin->aki_man"] = {"max_core": max(s[0] for s in mixed), "core_frames": [f for f, s in enumerate(mixed) if s[0]],
                                        "contact_frames": sum(1 for s in mixed if s[1]), "hand_contact_frames": sum(1 for s in mixed if s[2])}
        out[key] = row
        print("pairs", key, {v: row[v]["max_core"] for v in VARIANTS}, flush=True)
    return out


# ----------------------------------------------------------------------------- importer cross-check

def import_glb(path, tag):
    """Import one GLB with Blender's glTF importer into this packet's collection; returns (armature, mesh)."""
    sc, root = scene()
    coll = sub(tag)
    vl = sc.view_layers[0]
    lc = vl.layer_collection.children[root.name].children[coll.name]
    before = set(bpy.data.objects)
    ctx = {"scene": sc, "view_layer": vl, "collection": coll}
    if getattr(bpy.context, "window", None) is not None:
        bpy.context.window.view_layer = vl
        vl.active_layer_collection = lc
        bpy.ops.import_scene.gltf(filepath=str(path), import_scene_as_collection=False)
    else:
        with bpy.context.temp_override(**ctx):
            vl.active_layer_collection = lc
            bpy.ops.import_scene.gltf(filepath=str(path), import_scene_as_collection=False)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    mesh = next(o for o in new if o.type == "MESH" and o.find_armature() == arm)
    for o in new:
        if o.name not in coll.objects:
            for c in list(o.users_collection):
                c.objects.unlink(o)
            coll.objects.link(o)
        if o not in (arm, mesh) and o.type in ("EMPTY", "MESH") and o.parent is None and not o.children:
            bpy.data.objects.remove(o, do_unlink=True)
    arm.name, mesh.name = f"{PFX}{tag}_armature", f"{PFX}{tag}_mesh"
    return arm, mesh


def rest_correction(arm, rest_world_gltf, bone_names):
    """corr(j) = (C4 @ W_rest_gltf(j))^-1 @ (arm.matrix_world @ bone.matrix_local): importer bone-axis correction."""
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    return {n: (C4 @ M(rest_world_gltf[k])).inverted() @ (arm.matrix_world @ arm.data.bones[n].matrix_local)
            for k, n in enumerate(bone_names)}


def drive_imported(arm, corr, bone_names, joint_world_gltf):
    """Pose the imported armature so each bone's glTF frame lands on joint_world_gltf[j] (world, incl. wrapper)."""
    inv_arm = arm.matrix_world.inverted()
    target = {n: inv_arm @ C4 @ M(joint_world_gltf[k]) @ corr[n] for k, n in enumerate(bone_names)}
    for n in bone_names:
        b = arm.data.bones[n]
        if b.parent is None:
            basis = b.matrix_local.inverted() @ target[n]
        else:
            rel = b.parent.matrix_local.inverted() @ b.matrix_local
            basis = rel.inverted() @ target[b.parent.name].inverted() @ target[n]
        arm.pose.bones[n].matrix_basis = basis
    bpy.context.view_layer.update()


def evaluated(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    m = ev.to_mesh()
    co = np.empty(len(m.vertices) * 3)
    m.vertices.foreach_get("co", co)
    mw = N(ev.matrix_world)
    ev.to_mesh_clear()
    co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    return bl2eng(co)


def vertex_bones(obj):
    names = {g.index: g.name for g in obj.vertex_groups}
    out = []
    for v in obj.data.vertices:
        g = max(v.groups, key=lambda g: g.weight)
        n = names[g.group]
        out.append(rt.MODEL_BONES.index(n) if n in rt.MODEL_BONES else rt.joints().index(n))
    return np.array(out)


def per_bone_nn(a, ab, b, bb):
    worst = 0.0
    for j in range(19):
        A, B = a[ab == j], b[bb == j]
        if len(A) and len(B):
            d = np.linalg.norm(A[:, None] - B[None], axis=2)
            worst = max(worst, float(d.min(1).max()), float(d.min(0).max()))
    return worst


def crosscheck_job(fids=(11752, 15021, 11906, 12877), yaw=37.0, pos=(0.3, 0.0, -0.2)):
    sc, _ = scene()
    out = {"yaw": yaw, "position": list(pos), "clips": {}}
    imported = {}
    for name in ("steve_austin", "aki_man"):
        m = model(name)
        arm, mesh = import_glb(m.path, f"import_{name}")
        arm.animation_data_clear()
        names = [m.nodes[n]["name"] for n in m.jnode]
        corr = rest_correction(arm, [m.rest_world[n] for n in m.jnode], names)
        imported[name] = (m, arm, mesh, names, corr, vertex_bones(mesh))
        out[f"{name}_correction_is_rotation"] = max(abs(c.to_scale()[i] - 1) for c in corr.values() for i in range(3)) < 1e-4
    for fid in fids:
        c = clip(fid)
        arm_a, mesh_a = import_glb(rt.ANIM / c["path"], f"anim_{fid}")
        bones_a = list(rt.joints())
        rest_a = [rt.trs(c["rest_t"][j]) for j in range(19)]
        # animation rig rest: identity rotations, translations accumulated from the pelvis down
        par = rt.parents()
        Wr = [None] * 19

        def wr(j):
            if Wr[j] is None:
                Wr[j] = rest_a[j] if par[j] < 0 else wr(par[j]) @ rest_a[j]
            return Wr[j]

        corr_a = rest_correction(arm_a, [wr(j) for j in range(19)], bones_a)
        vb_a = vertex_bones(mesh_a)
        rows = []
        for f in range(0, c["samples"], max(1, c["samples"] // 6)):
            sc.frame_set(f)
            bpy.context.view_layer.update()
            # Blender's own evaluation of the animation GLB, back in glTF space
            W = [N(C4.inverted() @ arm_a.matrix_world @ arm_a.pose.bones[n].matrix @ corr_a[n].inverted()) for n in bones_a]
            P = np.array([w[:3, 3] for w in W])
            Q = np.array([rt.m2q(w[:3, :3] / np.linalg.norm(w[:3, 0])) for w in W])
            qy = rt.qyaw(yaw)
            Ps, Qs = rt.qrot(qy, P) + np.asarray(pos), rt.qmul(np.broadcast_to(qy, (19, 4)), Q)
            va = rt.qrot(qy, evaluated(mesh_a)) + np.asarray(pos)
            row = {"frame": f, "blender_anim_vs_decoder_joint_m": float(np.abs(P - c["P"][f]).max())}
            for name, (m, arm, mesh, names, corr, vb) in imported.items():
                jw = m.pose_world(rt.retarget_world(m, Ps, Qs, UNIT), m.wrapper(UNIT))
                drive_imported(arm, corr, names, jw)
                vc = evaluated(mesh)
                vn = m.skin(jw)
                row[name] = {"blender_vs_numpy_per_bone_nn_m": per_bone_nn(vc, vb, vn, m.vbone),
                             "blender_joint_vs_sim_m": float(max(np.linalg.norm(
                                 bl2eng(np.array((arm.matrix_world @ arm.pose.bones[n].head)[:])) - Ps[k])
                                 for k, n in enumerate(names))),
                             "vs_blender_anim_mesh_per_bone_nn_m": per_bone_nn(vc, vb, va, vb_a),
                             "foot_min_y_delta_m": float(vc[np.isin(vb, (5, 7, 12, 14)), 1].min() - va[np.isin(vb_a, (5, 7, 12, 14)), 1].min())}
            rows.append(row)
        out["clips"][str(fid)] = rows
        print("crosscheck", fid, rows[-1], flush=True)
    return out


# ----------------------------------------------------------------------------- live display

def mesh_obj(name, verts_eng, tris, color, coll, wire=False):
    me = bpy.data.meshes.get(PFX + name)
    if me is not None:
        obj = bpy.data.objects.get(PFX + name)
        if obj is not None:
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(PFX + name)
    me.from_pydata(eng2bl(verts_eng).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(PFX + name, me)
    obj.color = color
    coll.objects.link(obj)
    if wire:
        mod = obj.modifiers.new("wire", "WIREFRAME")
        mod.thickness, mod.use_replace = 0.0035, True
    return obj


def slab(name, lo, hi, y, color, coll, thick=0.02):
    """Thin box (engine coords) with its top face at height y, spanning x lo[0]..hi[0], z lo[1]..hi[1]."""
    x0, z0, x1, z1 = lo[0], lo[1], hi[0], hi[1]
    v = np.array([[x0, y - thick, z0], [x1, y - thick, z0], [x1, y - thick, z1], [x0, y - thick, z1],
                  [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]])
    f = [(4, 5, 6), (4, 6, 7), (0, 2, 1), (0, 3, 2), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6),
         (3, 0, 4), (3, 4, 7)]
    return mesh_obj(name, v, f, color, coll)


def props(coll, lo, hi, ruler_x=None, surfaces=()):
    """Mat slab with its top at y = 0 under the bodies' footprint, optional surfaces (e.g. the turnbuckle top under a
    perched pose) and an optional ruler pole with 0.5 m ticks (engine coords)."""
    m = 0.45
    slab("mat", (lo[0] - m, lo[2] - m), (hi[0] + m, hi[2] + m), 0.0, COLORS["mat"], coll)
    for k, (y, (x, z)) in enumerate(surfaces):
        slab(f"surface{k}", (x - 0.35, z - 0.35), (x + 0.35, z + 0.35), y, COLORS["ruler"], coll, thick=0.015)
    if ruler_x is not None:
        for k, h in enumerate((0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0)):
            slab(f"tick{k}", (ruler_x - 0.12, -0.02), (ruler_x + 0.12, 0.02), h + 0.006, COLORS["ruler"], coll, thick=0.012)
        slab("pole", (ruler_x - 0.012, -0.012), (ruler_x + 0.012, 0.012), 4.0, COLORS["ruler"], coll, thick=4.0)


def show(objs_spec, coll_name="live", ruler_x=None, surfaces=(), bounds=None):
    """objs_spec: list of (name, (verts, tris, tribone), color, wire)."""
    clear(coll_name)
    coll = sub(coll_name)
    allv = np.concatenate([b[0] for _, b, _, _ in objs_spec])
    lo, hi = (allv.min(0), allv.max(0)) if bounds is None else bounds
    props(coll, lo, hi, ruler_x, surfaces)
    return [mesh_obj(n, b[0], b[1], col, coll, wire).name for n, b, col, wire in objs_spec]


def show_panel(sheet, index, column=None):
    plan = sheet_plan()[sheet][index]
    specs = []
    for k, (title, bodies) in enumerate(plan["tiles"]):
        if column is not None and k != column:
            continue
        shift = np.array([k * plan.get("spacing", 2.4), 0, 0]) if column is None else 0
        for n, (b, col, wire) in enumerate(bodies):
            specs.append((f"t{k}_{n}", (b[0] + shift, b[1], b[2]), col, wire))
    return show(specs)


# ----------------------------------------------------------------------------- contact-sheet plan

def tiles_for_pair(key, f):
    out = []
    A, T = pair_bodies(key, "anim", f)
    out.append(("native animation GLB", [(A, COLORS["actor"], False), (T, COLORS["target"], False)]))
    for name in ("steve_austin", "aki_man"):
        A2, T2 = pair_bodies(key, name, f)
        out.append((name, [(A2, COLORS["actor"], False), (T2, COLORS["target"], False),
                           (A, COLORS["ghost"], True), (T, COLORS["ghost"], True)]))
    return out


def tiles_for_solo(fid, f):
    a = body("anim", fid, f)
    return [("native animation GLB", [(a, COLORS["anim"], False)]),
            ("steve_austin", [(body("steve_austin", fid, f), COLORS["austin"], False), (a, COLORS["ghost"], True)]),
            ("aki_man", [(body("aki_man", fid, f), COLORS["aki"], False), (a, COLORS["ghost"], True)])]


def sheet_plan():
    plan = {}
    lineup_auth = [("anim", "native animation GLB (1.77 m, +Z)", COLORS["anim"]),
                   ("steve_austin@authored", "steve_austin as authored (1.94 m, faces -Z)", COLORS["austin"]),
                   ("aki_man@authored", "aki_man as authored (3.92 m, +Z)", COLORS["aki"])]
    lineup_norm = [("anim", "native animation GLB", COLORS["anim"]), ("steve_austin", "steve_austin", COLORS["austin"]),
                   ("aki_man", "aki_man", COLORS["aki"]), ("andre_the_giant", "andre_the_giant", COLORS["roster"]),
                   ("chris_jericho", "chris_jericho", COLORS["roster"]), ("chyna", "chyna", COLORS["roster"])]
    plan["rest_scale_audit"] = [
        {"label": "Authored GLB transforms: root at the hips, so authored models stand with their feet below y = 0",
         "views": ("front", "side"), "ruler": True,
         "tiles": [(t, [(rest_body(v) if v == "anim" else (lambda b: b)(model_authored(v)), c, False)]) for v, t, c in lineup_auth]},
        {"label": "Skeleton-exact normalization (wrapper yaw -root yaw, scale 0.01 / root scale, feet on y = 0)",
         "views": ("front", "side"), "ruler": True,
         "tiles": [(t, [(rest_body(v), c, False)]) for v, t, c in lineup_norm]},
    ]
    ce = []
    for name, fid, f in (("steve_austin", 11752, 6), ("aki_man", 11906, 15)):
        g = body("anim", fid, f)
        tiles = [("native animation GLB", [(g, COLORS["anim"], False)]),
                 ("§4 retarget (form W / L)", [(body(name, fid, f), COLORS[name.split("_")[0] if name != "steve_austin" else "austin"], False), (g, COLORS["ghost"], True)]),
                 ("rename-only copy", [(body(name + "@naive_rename", fid, f), COLORS["bad"], False), (g, COLORS["ghost"], True)]),
                 ("channels copied, no bind conjugation", [(body(name + "@naive_channels", fid, f), COLORS["bad"], False), (g, COLORS["ghost"], True)]),
                 ("rotations only (rest offsets)", [(body(name + "@rotation_only", fid, f), COLORS["bad"], False), (g, COLORS["ghost"], True)]),
                 ("authored scale, sim pelvis", [(body(name + "@authored_sim_pelvis", fid, f), COLORS["bad"], False), (g, COLORS["ghost"], True)])]
        ce.append({"label": f"{name} on {fid} f{f}: correct retarget vs four rejected mappings (grey wire = native mesh)",
                   "views": ("front34", "side"), "tiles": tiles})
    plan["retarget_counterexamples"] = ce
    plan["locomotion_grounding"] = [
        {"label": f"{fid} {lbl} f{f}", "views": ("side", "front34"), "tiles": tiles_for_solo(fid, f),
         "surfaces": perch_surface(fid, f)}
        for fid, lbl, f in ((11737, "standing", 0), (11752, "walk", 6), (11752, "walk", 18), (11839, "run", 9),
                            (12877, "lying", 15), (12092, "perched", 30))]
    plan["strike_counter_15020_15023"] = [
        {"label": f"{'15020/15021 at P1' if key == '15021' else '15022/15023 hold at P2'} update {f}", "views": ("side", "front34", "top"),
         "tiles": tiles_for_pair(key, f)}
        for key, f in (("15021", 0), ("15021", 8), ("15021", 20), ("15021", 28), ("15021", 33), ("15023", 0), ("15023", 15), ("15023", 29))]
    plan["lockups_counters"] = [
        {"label": f"{PAIRS[key][0]} {PAIRS[key][1]}/{PAIRS[key][2]} f{f}", "views": ("side", "front34", "top"), "tiles": tiles_for_pair(key, f)}
        for key, f in (("11906", 15), ("11910", 15), ("11914", 15), ("11922", 15), ("12257", 16), ("11859", 8))]
    return plan


def perch_surface(fid, f):
    """Elevated support under a perched pose: a slab at the native mesh's lowest foot vertex (turnbuckle top)."""
    v, tris, tb = body("anim", fid, f)
    vb = clip(fid)["mesh"]["jnt"][:, 0]
    feet = v[np.isin(vb, (rt.J("left-foot"), rt.J("right-foot")))]
    y = float(feet[:, 1].min())
    return ((y, (float(feet[:, 0].mean()), float(feet[:, 2].mean()))),) if y > 0.2 else ()


def model_authored(variant):
    """Authored GLB world space, unchanged (root transform applied as authored)."""
    name = variant.partition("@")[0]
    m = model(name)
    return m.pos.copy(), m.tris, m.vbone[m.tris[:, 0]]


VIEW_DIRS = {"side": (1.0, 0.0, 0.0), "front": (0.0, 0.0, 1.0), "front34": (0.6, 0.45, 1.0), "top": (0.0, 1.0, 0.0001)}


def render_sheet(sheet, size=300):
    import time
    sc, _ = scene()
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_object_outline = True
    sc.display.shading.show_cavity = False
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    if sc.world is None:
        sc.world = bpy.data.worlds.new(PFX + "world")
    sc.world.color = (0.96, 0.96, 0.97)
    cam = bpy.data.objects.get(PFX + "camera") or bpy.data.objects.new(PFX + "camera", bpy.data.cameras.new(PFX + "camera"))
    if cam.name not in sub("camera").objects:
        sub("camera").objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    os.makedirs(RAW, exist_ok=True)
    manifest = []
    for pi, panel in enumerate(sheet_plan()[sheet]):
        # one camera framing per panel and view, shared by every tile in the row
        allv = np.concatenate([b[0] for _, bodies in panel["tiles"] for b, _, _ in bodies])
        lo, hi = allv.min(0), allv.max(0)
        lo[1] = min(lo[1], 0.0)
        centre = (lo + hi) / 2
        for vi, view in enumerate(panel["views"]):
            d = np.asarray(VIEW_DIRS[view], float)
            d /= np.linalg.norm(d)
            # ortho extent from the bounding box corners projected on the view plane
            corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
            up = np.array([0, 1.0, 0]) if view != "top" else np.array([0, 0, -1.0])
            right = np.cross(up, d)
            right /= np.linalg.norm(right)
            up2 = np.cross(d, right)
            ext = max(np.ptp(corners @ right), np.ptp(corners @ up2)) * 1.12 + 0.2
            cam.data.ortho_scale = ext
            cam.location = mathutils.Vector(eng2bl(centre + d * 12).tolist())
            look = mathutils.Vector(eng2bl(-d).tolist())
            cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
            cam.data.clip_end = 100
            for ti, (title, bodies) in enumerate(panel["tiles"]):
                specs = [(f"r{n}", b, col, wire) for n, (b, col, wire) in enumerate(bodies)]
                show(specs, "render", ruler_x=(lo[0] - 0.35) if panel.get("ruler") else None,
                     surfaces=panel.get("surfaces", ()), bounds=(lo, hi))
                path = os.path.join(RAW, f"{sheet}_p{pi}_t{ti}_{view}.png")
                sc.render.filepath = path
                t0 = time.time()
                bpy.ops.render.render(write_still=True, scene=sc.name)
                manifest.append({"sheet": sheet, "panel": pi, "tile": ti, "view": view, "file": os.path.basename(path),
                                 "label": panel["label"], "title": title})
    clear("render")
    with open(os.path.join(RAW, f"{sheet}_manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=1)
    return len(manifest)


def textured_job(poses=(("steve_austin", 11737, 0), ("aki_man", 11737, 0), ("steve_austin", 11839, 9),
                        ("aki_man", 11839, 9), ("steve_austin", 15021, 28), ("aki_man", 15021, 28),
                        ("steve_austin", 12877, 15), ("aki_man", 12092, 30)), size=360):
    """Blender's glTF importer (textured materials), driven by the §4 retarget: Workbench TEXTURE renders."""
    sc, _ = scene()
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.display.shading.show_object_outline = False
    sc.render.resolution_x = sc.render.resolution_y = size
    if sc.world is None:
        sc.world = bpy.data.worlds.new(PFX + "world")
    sc.world.color = (0.96, 0.96, 0.97)
    cam = bpy.data.objects.get(PFX + "camera") or bpy.data.objects.new(PFX + "camera", bpy.data.cameras.new(PFX + "camera"))
    if cam.name not in sub("camera").objects:
        sub("camera").objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    rigs = {}
    for name in {p[0] for p in poses}:
        m = model(name)
        arm, mesh = import_glb(m.path, f"tex_{name}")
        arm.animation_data_clear()
        names = [m.nodes[n]["name"] for n in m.jnode]
        rigs[name] = (m, arm, mesh, names, rest_correction(arm, [m.rest_world[n] for n in m.jnode], names))
    manifest = []
    os.makedirs(RAW, exist_ok=True)
    for pi, (name, fid, f) in enumerate(poses):
        m, arm, mesh, names, corr = rigs[name]
        for other in rigs.values():
            other[2].hide_render = other[0] is not m
        c = clip(fid)
        P, Q = rt.sim_pose(c, f)
        jw = m.pose_world(rt.retarget_world(m, P, Q, UNIT), m.wrapper(UNIT))
        drive_imported(arm, corr, names, jw)
        v = evaluated(mesh)
        lo, hi = v.min(0), v.max(0)
        centre = (lo + hi) / 2
        for view in ("front", "front34", "side"):
            d = np.asarray(VIEW_DIRS[view], float)
            d /= np.linalg.norm(d)
            cam.data.ortho_scale = float(np.ptp(v, 0).max()) * 1.25 + 0.2
            cam.location = mathutils.Vector(eng2bl(centre + d * 12).tolist())
            cam.rotation_euler = mathutils.Vector(eng2bl(-d).tolist()).to_track_quat("-Z", "Y").to_euler()
            path = os.path.join(RAW, f"textured_importer_check_p{pi}_t0_{view}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True, scene=sc.name)
            manifest.append({"sheet": "textured_importer_check", "panel": pi, "tile": 0, "view": view,
                             "file": os.path.basename(path), "label": f"{name} {fid} f{f} (Blender importer + §4 drive, textured)",
                             "title": name})
    with open(os.path.join(RAW, "textured_importer_check_manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=1)
    return len(manifest)


def _main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not argv:
        return
    if argv[0] == "study":
        out = {"blender": bpy.app.version_string, "pairs": pairs_job(), "crosscheck": crosscheck_job()}
        with open(argv[1], "w") as fh:
            json.dump(out, fh, indent=1)
        print("wrote", argv[1])
    elif argv[0] == "render":
        sheets = argv[1:] or list(sheet_plan()) + ["textured_importer_check"]
        for s in sheets:
            n = textured_job() if s == "textured_importer_check" else render_sheet(s)
            print("rendered", s, n, flush=True)


if __name__ == "__main__":
    _main()
