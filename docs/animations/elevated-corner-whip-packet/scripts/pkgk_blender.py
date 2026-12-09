"""Blender 5.0.1 harness for the Package K source packet (elevated corner climbs 12099-12102,
23-wrestler elevated corner moves & reversals, corner whips 11991-11994, and BLEND-D9a lying flips).

Read-only with respect to the repository: no GLB is written and no .blend is saved.

1. Background BVH sweeps (Blender 5.0.1 factory startup, nothing saved):

       PYTHONDONTWRITEBYTECODE=1 /opt/blender/blender -b --factory-startup --python \
           docs/animations/elevated-corner-whip-packet/scripts/pkgk_blender.py -- run <out.json> [job ...]

   Jobs: climbs, elevated_front, elevated_back, elevated_reversals, corner_whips (default: all).

2. Contact sheets (background Workbench renders -> screenshots/raw/*.png):

       PYTHONDONTWRITEBYTECODE=1 /opt/blender/blender -b --factory-startup --python \
           docs/animations/elevated-corner-whip-packet/scripts/pkgk_blender.py -- render <study.json> [sheet ...]

3. Live review through Blender MCP: creates and uses ONLY scene "VPG Package K Review"
   (collection `VPG_PackageKReview`), refusing protected scenes and saving nothing.
"""
import json
import math
import os
import sys
import time

sys.dont_write_bytecode = True

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None
REPO = globals().get("VPG_REPO") or os.path.abspath(os.path.join(_SCRIPT_DIR, "..", "..", "..", ".."))
PACKET = os.path.join(REPO, "docs", "animations", "elevated-corner-whip-packet")
sys.path.insert(0, os.path.join(PACKET, "scripts"))
import glb_tools as gt  # noqa: E402
import pkgk_common as pk  # noqa: E402

RAW = os.path.join(PACKET, "screenshots", "raw")
SCENE = "VPG Package K Review"
ROOT = "VPG_PackageKReview"
PFX = "vpgk_"
PROTECTED = {
    "Scene", "VPG Ordinary Grapple Review", "VPG Recovery Clip Review", "VPG Mat Source Review",
    "VPG Ring Positions Review", "VPG Ring Positions Inc2 Review", "VPG Package I Review",
    "VPG Package J Review", "VPG Continuity Mat Gaps Review",
}
NS = bpy.app.driver_namespace.setdefault("vpg_pkgk", {"verts": {}, "trees": {}, "polys": None})

CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm"}
ARMS = HANDS | {"left-upper-arm", "right-upper-arm"}
TORSO = {"pelvis", "lower-abdomen", "upper-body", "neck", "head"}

ROPE, POST, CORNER_STANDING_RADIUS, ROPE_BAND_TOP = pk.ROPE, pk.POST, pk.CORNER_STANDING_RADIUS, pk.ROPE_BAND_TOP

COLORS = {
    "actor": (0.20, 0.44, 0.96, 1.0),
    "target": (0.95, 0.30, 0.22, 1.0),
    "ghost": (0.64, 0.66, 0.70, 1.0),
    "alt": (0.20, 0.76, 0.42, 1.0),
    "warn": (0.96, 0.65, 0.12, 1.0),
    "mat": (0.82, 0.84, 0.88, 1.0),
    "apron": (0.58, 0.72, 0.88, 1.0),
    "rope": (0.92, 0.18, 0.15, 1.0),
    "post": (0.85, 0.85, 0.30, 1.0),
    "grid": (0.62, 0.64, 0.68, 1.0),
    "x": (0.90, 0.15, 0.12, 1.0),
    "z": (0.15, 0.35, 0.95, 1.0),
    "solo": (0.85, 0.62, 0.42, 1.0),
}


def eng(v):
    return mathutils.Vector((float(v[0]), float(-v[2]), float(v[1])))


def frange(a, b, step):
    n = int(round((b - a) / step))
    return [round(a + i * step, 4) for i in range(n + 1)]


# ----------------------------------------------------------------------------- scene & GLB cache

def scene():
    if SCENE in PROTECTED:
        raise RuntimeError("refusing to use a protected scene")
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    sc.render.fps, sc.render.fps_base = 30, 1.0
    win = getattr(bpy.context, "window", None)
    if win is not None and win.scene != sc:
        win.scene = sc
    root = bpy.data.collections.get(ROOT) or bpy.data.collections.new(ROOT)
    if root.name not in sc.collection.children:
        sc.collection.children.link(root)
    return sc, root


def _layer(name):
    sc, root = scene()
    return sc.view_layers[0].layer_collection.children[root.name].children[name]


def import_files(fids):
    sc, root = scene()
    vl = sc.view_layers[0]
    if getattr(bpy.context, "window", None) is not None:
        bpy.context.window.view_layer = vl
    for fid in fids:
        fid = int(fid)
        name = f"{PFX}{fid}"
        if bpy.data.collections.get(name):
            continue
        coll = bpy.data.collections.new(name)
        root.children.link(coll)
        coll["animation_file"] = fid
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(REPO, "assets", "animations", pk.rel_path(fid)))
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


def n_frames(fid):
    return int(round(bpy.data.objects[f"{PFX}{fid}_armature"].animation_data.action.frame_range[1])) + 1


def _vertbones(o):
    names = {g.index: g.name for g in o.vertex_groups}
    return [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else "" for v in o.data.vertices]


def cache_files(fids):
    sc, _ = scene()
    keep = sc.frame_current
    for fid in fids:
        fid = int(fid)
        if fid in NS["verts"]:
            continue
        import_files([fid])
        lc = _layer(f"{PFX}{fid}")
        lc.exclude = False
        arm = bpy.data.objects[f"{PFX}{fid}_armature"]
        arm.parent = None
        arm.matrix_world = mathutils.Matrix.Identity(4)
        mesh = bpy.data.objects[f"{PFX}{fid}_mesh"]
        if NS["polys"] is None:
            NS["polys"] = [tuple(p.vertices) for p in mesh.data.polygons]
            vb = _vertbones(mesh)
            NS["vertbone"] = vb
            NS["polybone"] = [vb[p[0]] for p in NS["polys"]]
        out = []
        for f in range(n_frames(fid)):
            sc.frame_set(f)
            ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            m = ev.to_mesh()
            mw = ev.matrix_world
            b = np.array([tuple(mw @ v.co) for v in m.vertices], dtype=np.float64)
            out.append(np.stack([b[:, 0], b[:, 2], -b[:, 1]], 1))
            ev.to_mesh_clear()
        NS["verts"][fid] = np.stack(out)
        lc.exclude = True
    sc.frame_set(keep)


# ----------------------------------------------------------------------------- BVH contact & clearance

def place(v, yaw, x, z, y=0.0):
    q = gt.roty(np.asarray(v, dtype=np.float64), yaw)
    q[..., 0] += x
    q[..., 1] += y
    q[..., 2] += z
    return q


def _mask(names):
    return np.array([b in names for b in NS["polybone"]])


def _tree(fid, f):
    key = (int(fid), int(f))
    if key not in NS["trees"]:
        NS["trees"][key] = BVHTree.FromPolygons(NS["verts"][int(fid)][int(f)].tolist(), NS["polys"])
    return NS["trees"][key]


def overlap(actor, target, yaw, x, z, frames=None, tmap=None, amap=None, y=0.0, parts=None):
    cache_files([actor, target])
    va, vt = NS["verts"][int(actor)], NS["verts"][int(target)]
    core, hand, arms, torso = _mask(CORE), _mask(HANDS), _mask(ARMS), _mask(TORSO)
    if frames is None:
        frames = range(max(len(va), len(vt)))
    rows = []
    for f in frames:
        fa = amap(f) if amap else min(f, len(va) - 1)
        ft = tmap(f) if tmap else min(f, len(vt) - 1)
        tt = BVHTree.FromPolygons(place(vt[ft], yaw, x, z, y).tolist(), NS["polys"])
        pr = _tree(actor, fa).overlap(tt)
        if parts is not None:
            pb = NS["polybone"]
            for i, j in pr:
                if core[i] and core[j]:
                    k = f"{pb[i]}>{pb[j]}"
                    parts[k] = parts.get(k, 0) + 1
        rows.append({
            "f": int(f),
            "core": int(sum(1 for i, j in pr if core[i] and core[j])),
            "hand": int(sum(1 for i, j in pr if hand[i])),
            "grip": int(sum(1 for i, j in pr if (arms[i] and torso[j]) or (arms[j] and torso[i]))),
            "total": len(pr),
        })
    return rows


def summary(rows, keep_frames=False):
    s = {
        "frames": len(rows),
        "max_core": max(r["core"] for r in rows),
        "core_frames": sum(r["core"] > 0 for r in rows),
        "hand_frames": sum(r["hand"] > 0 for r in rows),
        "grip_frames": sum(r["grip"] > 0 for r in rows),
        "contact_frames": sum(r["total"] > 0 for r in rows),
        "core_frame_list": [r["f"] for r in rows if r["core"] > 0],
    }
    if keep_frames:
        s["per_frame"] = rows
    return s


def evaluate(actor, target, placement, label=None, keep_frames=False, parts=False, **kw):
    x, z, yaw = placement
    pd = {} if parts else None
    s = summary(overlap(actor, target, yaw, x, z, parts=pd, **kw), keep_frames)
    s["placement"] = {"x": round(float(x), 3), "z": round(float(z), 3), "yaw": round(float(yaw), 1)}
    if parts:
        s["core_part_pairs_top"] = sorted(pd.items(), key=lambda kv: -kv[1])[:6]
    if label:
        s["label"] = label
    return s


def sweep(actor, target, yaws, xs, zs, frames=None):
    rows = []
    for yaw in yaws:
        for x in xs:
            for z in zs:
                s = summary(overlap(actor, target, yaw, x, z, frames=frames))
                s.pop("core_frame_list")
                s.update({"yaw": round(float(yaw), 1), "x": round(float(x), 3), "z": round(float(z), 3)})
                rows.append(s)
    return rows


def clean_band(rows, yaw, x=0.0):
    line = [r for r in rows if abs(r["yaw"] - yaw) < 1e-4 and abs(r["x"] - x) < 1e-4 and r["max_core"] == 0]
    if not line:
        return None
    line.sort(key=lambda r: r["z"])
    return {
        "min_z": line[0]["z"], "max_z": line[-1]["z"], "count": len(line),
        "best_grip": max(line, key=lambda r: (r["grip_frames"], r["hand_frames"], -r["z"])),
        "samples": [[r["z"], r["grip_frames"], r["hand_frames"]] for r in line],
    }


def c0_stuck_roots(placement, receiver_yaw):
    """World roots at corner c0 when receiver is anchored at VPG stuck-in-corner (0.566 m inside rope corner)."""
    c = np.array([ROPE, ROPE], dtype=np.float64)
    d_in = -c / np.linalg.norm(c)
    r_root = c + d_in * CORNER_STANDING_RADIUS
    a_yaw = receiver_yaw - placement[2]
    off = pk.rot_xz((placement[0], placement[1]), a_yaw)
    a_root = r_root - off
    return a_root, a_yaw, r_root, receiver_yaw


def clearance(actor, target, placement, receiver_yaw, actor_root=None, receiver_root=None):
    """Check corner c0 clearance: rope plane overshoot (0 < y < 1.30 m), post axis distance, vertices below mat."""
    cache_files([actor, target])
    va, vt = NS["verts"][int(actor)], NS["verts"][int(target)]
    if actor_root is not None:
        a_root = np.asarray(actor_root, dtype=np.float64)
        a_yaw = receiver_yaw - placement[2]
        r_root, r_yaw = pk.receiver_root(a_root, a_yaw, placement)
    elif receiver_root is not None:
        r_root = np.asarray(receiver_root, dtype=np.float64)
        r_yaw = receiver_yaw
        a_yaw = r_yaw - placement[2]
        a_root = r_root - pk.rot_xz((placement[0], placement[1]), a_yaw)
    else:
        a_root, a_yaw, r_root, r_yaw = c0_stuck_roots(placement, receiver_yaw)
    n = max(len(va), len(vt))
    res = {}
    for who, V, root, yaw in (("actor", va, a_root, a_yaw), ("receiver", vt, r_root, r_yaw)):
        past, post_d, below = -9.0, 9.0, 0
        past_frames = 0
        min_y_end = 9.0
        for f in range(n):
            q = place(V[min(f, len(V) - 1)], yaw, root[0], root[1])
            band = (q[:, 1] > 0.0) & (q[:, 1] < ROPE_BAND_TOP)
            over = np.maximum(q[:, 0], q[:, 2]) - ROPE
            p = float(over[band].max()) if band.any() else -9.0
            past = max(past, p)
            past_frames += int(p > 0.02)
            post_d = min(post_d, float(np.min(np.hypot(q[:, 0] - POST, q[:, 2] - POST))))
            inside = (q[:, 0] < ROPE) & (q[:, 2] < ROPE)
            below = max(below, int(np.sum(inside & (q[:, 1] < -0.05))))
            if f == n - 1:
                min_y_end = float(q[:, 1].min())
        res[who] = {
            "root_world_m": [round(float(root[0]), 3), round(float(root[1]), 3)],
            "yaw_world": round(pk.ang(yaw), 1),
            "max_past_rope_plane_cm": round(past * 100.0, 1),
            "frames_past_rope_plane": past_frames,
            "min_post_axis_distance_cm": round(post_d * 100.0, 1),
            "max_vertices_below_mat": below,
            "end_min_y_cm": round(min_y_end * 100.0, 1),
        }
    return res


def solve_elevated_anchor(actor):
    """Put actor frame-0 feet on the two rope lines of corner c0 (facing corner, yaw=45°)."""
    A = pk.F(actor)
    lf, rf = A[0, gt.J("left-foot")], A[0, gt.J("right-foot")]
    us = [abs(lf[0]) + lf[2], abs(rf[0]) + rf[2]]
    return float(sum(us) / 2.0), {"left_foot": [round(float(v), 3) for v in lf], "right_foot": [round(float(v), 3) for v in rf]}


def elevated_world_from_u(placement, u_actor):
    c = np.array([ROPE, ROPE], dtype=np.float64)
    d_in = -c / np.linalg.norm(c)
    a_root = c + d_in * u_actor
    a_yaw = 45.0
    r_root, r_yaw = pk.receiver_root(a_root, a_yaw, placement)
    return a_root, a_yaw, r_root, r_yaw


def post_front_climb_roots(climb_place=pk.FRONT_LOCKUP_PLACEMENT):
    """World roots at corner c0 after `12099/12100` finishes with root motion from the VPG stuck anchor."""
    a0, a_yaw, r0, r_yaw = c0_stuck_roots(climb_place, 225.0)
    A, T = pk.F(12099), pk.F(12100)
    a_end = a0 + pk.rot_xz(pk.travel_xz(A, len(A) - 1), a_yaw)
    r_end = r0 + pk.rot_xz(pk.travel_xz(T, len(T) - 1), r_yaw)
    # Receiver root expressed in actor-end local frame
    off = pk.rot_xz(r_end - a_end, -a_yaw)
    return a_end, a_yaw, r_end, r_yaw, (round(float(off[0]), 3), round(float(off[1]), 3), 180.0)


# ----------------------------------------------------------------------------- BVH study jobs

def job_climbs(R):
    t0 = time.time()
    out = {}
    # Front climb 12099/12100
    a, t = pk.CLIMB_FRONT
    cache_files([a, t])
    n = max(len(NS["verts"][a]), len(NS["verts"][t]))
    rows_f = sweep(a, t, frange(165.0, 195.0, 5.0), frange(-0.10, 0.10, 0.05), frange(0.56, 0.90, 0.02), list(range(0, n, 2)))
    band_f = clean_band(rows_f, 180.0, 0.0)
    a_end, a_yaw, r_end, r_yaw, derived_p = post_front_climb_roots(pk.FRONT_LOCKUP_PLACEMENT)
    c = np.array([ROPE, ROPE], dtype=np.float64)
    d_in = -c / np.linalg.norm(c)
    A, T = pk.F(a), pk.F(t)
    a0, _, r0, _ = c0_stuck_roots(pk.FRONT_LOCKUP_PLACEMENT, 225.0)
    af_w = pk.world(A[-1], a0, 45.0)
    tf_w = pk.world(T[-1], r0, 225.0)
    out["front_12099_12100"] = {
        "actor": a, "target": t, "samples": n,
        "sweep_count": len(rows_f),
        "clean_band_x0_yaw180": band_f,
        "eval_at_front_lockup_070": evaluate(a, t, pk.FRONT_LOCKUP_PLACEMENT, parts=True),
        "eval_at_ring_lockup_074": evaluate(a, t, pk.RING_LOCKUP_PLACEMENT, parts=True),
        "clearance_at_070_stuck": clearance(a, t, pk.FRONT_LOCKUP_PLACEMENT, 225.0),
        "post_climb_world_c0": {
            "actor_end_root_m": [round(float(v), 3) for v in a_end],
            "receiver_end_root_m": [round(float(v), 3) for v in r_end],
            "derived_receiver_rel_actor_m": list(derived_p),
            "actor_end_feet_diag_from_corner_m": [
                round(float(np.dot(af_w[gt.J("left-foot")][[0, 2]] - c, d_in)), 3),
                round(float(np.dot(af_w[gt.J("right-foot")][[0, 2]] - c, d_in)), 3),
            ],
            "actor_end_feet_y_m": [
                round(float(af_w[gt.J("left-foot"), 1]), 3),
                round(float(af_w[gt.J("right-foot"), 1]), 3),
            ],
            "receiver_end_pelvis_diag_from_corner_m": round(float(np.dot(tf_w[0][[0, 2]] - c, d_in)), 3),
            "receiver_end_pelvis_y_m": round(float(tf_w[0, 1]), 3),
        },
    }

    # Back climb 12101/12102
    a, t = pk.CLIMB_BACK
    cache_files([a, t])
    n = max(len(NS["verts"][a]), len(NS["verts"][t]))
    rows_b = sweep(a, t, frange(-15.0, 15.0, 5.0), frange(-0.10, 0.10, 0.05), frange(0.24, 0.60, 0.02), list(range(0, n, 2)))
    band_b = clean_band(rows_b, 0.0, 0.0)
    Ab, Tb = pk.F(a), pk.F(t)
    ab0, _, rb0, _ = c0_stuck_roots(pk.BACK_LOCKUP_PLACEMENT, 45.0)
    abf_w = pk.world(Ab[-1], ab0, 45.0)
    tbf_w = pk.world(Tb[-1], rb0, 45.0)
    out["back_12101_12102"] = {
        "actor": a, "target": t, "samples": n,
        "sweep_count": len(rows_b),
        "clean_band_x0_yaw0": band_b,
        "eval_at_back_lockup_038": evaluate(a, t, pk.BACK_LOCKUP_PLACEMENT, parts=True),
        "eval_at_042": evaluate(a, t, (0.0, 0.42, 0.0), parts=True),
        "clearance_at_038_stuck": clearance(a, t, pk.BACK_LOCKUP_PLACEMENT, 45.0),
        "post_climb_world_c0": {
            "actor_end_pelvis_diag_from_corner_m": round(float(np.dot(abf_w[0][[0, 2]] - c, d_in)), 3),
            "actor_end_feet_diag_from_corner_m": [
                round(float(np.dot(abf_w[gt.J("left-foot")][[0, 2]] - c, d_in)), 3),
                round(float(np.dot(abf_w[gt.J("right-foot")][[0, 2]] - c, d_in)), 3),
            ],
            "actor_end_feet_y_m": [
                round(float(abf_w[gt.J("left-foot"), 1]), 3),
                round(float(abf_w[gt.J("right-foot"), 1]), 3),
            ],
            "receiver_end_pelvis_diag_from_corner_m": round(float(np.dot(tbf_w[0][[0, 2]] - c, d_in)), 3),
            "receiver_end_pelvis_y_m": round(float(tbf_w[0, 1]), 3),
        },
    }
    R["climbs"] = out
    print(f"[climbs] done in {time.time() - t0:.1f}s", flush=True)


def job_elevated_front(R):
    t0 = time.time()
    out = {}
    a_end, a_yaw, r_end, r_yaw, derived_p = post_front_climb_roots(pk.FRONT_LOCKUP_PLACEMENT)
    C_A, C_T = pk.F(12099), pk.F(12100)
    _, prev_t_w = pk.pair_world(C_A, C_T, len(C_A) - 1, len(C_T) - 1, pk.FRONT_LOCKUP_PLACEMENT, (0.0, 0.0), 0.0)
    a_root_post = pk.travel_xz(C_A, len(C_A) - 1)

    for label, a, t in pk.ELEVATED_FRONT_MOVES:
        cache_files([a, t])
        n = max(len(NS["verts"][a]), len(NS["verts"][t]))
        rows = sweep(a, t, frange(170.0, 190.0, 5.0), frange(-0.10, 0.10, 0.05), frange(0.50, 0.96, 0.02), list(range(0, n, 2)))
        band = clean_band(rows, 180.0, 0.0)
        al = pk.align_placement(prev_t_w, pk.F(t)[0], actor_root=a_root_post, actor_yaw=0.0, yaw_range=(160.0, 200.1, 1.0))
        al_p = (al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"])

        # Choose candidate: cleanest x=0 yaw=180 nearest derived_p (0.61) or global clean nearest
        line_clean = [r for r in rows if r["x"] == 0.0 and r["yaw"] == 180.0 and r["max_core"] == 0]
        any_clean = [r for r in rows if r["max_core"] == 0]
        if line_clean:
            pick_r = min(line_clean, key=lambda r: (abs(r["z"] - derived_p[1]), r["z"]))
        elif any_clean:
            pick_r = min(any_clean, key=lambda r: (abs(pk.ang(r["yaw"] - 180.0)) / 5.0 + abs(r["x"]) * 20.0 + abs(r["z"] - derived_p[1]), -r["grip_frames"]))
        else:
            pick_r = min(rows, key=lambda r: (r["core_frames"], r["max_core"], abs(pk.ang(r["yaw"] - 180.0)), abs(r["x"])))
        pick_p = (pick_r["x"], pick_r["z"], pick_r["yaw"])

        u_feet, feet = solve_elevated_anchor(a)
        a_froot, _, r_froot, _ = elevated_world_from_u(pick_p, u_feet)
        out[label] = {
            "actor": a, "target": t, "samples": n,
            "climb_end_alignment": al,
            "derived_post_climb_placement": list(derived_p),
            "clean_band_x0_yaw180": band,
            "sweep_clean_count": len(any_clean),
            "sweep_total": len(rows),
            "eval_at_derived_061": evaluate(a, t, derived_p, parts=True),
            "eval_at_066": evaluate(a, t, (0.0, 0.66, 180.0), parts=True),
            "eval_at_070": evaluate(a, t, (0.0, 0.70, 180.0), parts=True),
            "eval_at_074": evaluate(a, t, (0.0, 0.74, 180.0), parts=True),
            "eval_at_alignment": evaluate(a, t, al_p, parts=True),
            "recommended_individual": [round(pick_p[0], 3), round(pick_p[1], 3), round(pick_p[2], 1)],
            "eval_at_recommended": evaluate(a, t, pick_p, parts=True),
            "clearance_post_climb_at_derived": clearance(a, t, derived_p, 225.0, actor_root=a_end),
            "clearance_post_climb_at_recommended": clearance(a, t, pick_p, 225.0, actor_root=a_end),
            "clearance_feet_anchor_at_recommended": clearance(a, t, pick_p, 225.0, actor_root=a_froot),
            "feet_anchor_u_m": round(u_feet, 3),
            "actor_feet_f0": feet,
        }
        print(f"  front {label} ({a}/{t}): align_z={al['translation_m'][2]} band={None if not band else (band['min_z'], band['max_z'])} pick={pick_p}", flush=True)
    R["elevated_front"] = out
    print(f"[elevated_front] done in {time.time() - t0:.1f}s", flush=True)


def job_elevated_back(R):
    t0 = time.time()
    out = {}
    C_A, C_T = pk.F(12101), pk.F(12102)
    # 12101/12102 share origin with 15698/15702/15718! Check alignment without root motion on 12101/12102.
    _, prev_t_w = pk.pair_world(C_A, C_T, len(C_A) - 1, len(C_T) - 1, pk.BACK_LOCKUP_PLACEMENT, (0.0, 0.0), 0.0)
    a0, _, _, _ = c0_stuck_roots(pk.BACK_LOCKUP_PLACEMENT, 45.0)

    for label, a, t in pk.ELEVATED_BACK_MOVES:
        cache_files([a, t])
        n = max(len(NS["verts"][a]), len(NS["verts"][t]))
        rows = sweep(a, t, frange(-15.0, 15.0, 5.0), frange(-0.10, 0.10, 0.05), frange(0.14, 0.72, 0.02), list(range(0, n, 2)))
        band = clean_band(rows, 0.0, 0.0)
        al = pk.align_placement(prev_t_w, pk.F(t)[0], actor_root=(0.0, 0.0), actor_yaw=0.0, yaw_range=(-20.0, 20.1, 1.0))
        al_p = (al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"])

        line_clean = [r for r in rows if r["x"] == 0.0 and r["yaw"] == 0.0 and r["max_core"] == 0]
        any_clean = [r for r in rows if r["max_core"] == 0]
        if line_clean:
            pick_r = min(line_clean, key=lambda r: (abs(r["z"] - 0.38), r["z"]))
        elif any_clean:
            pick_r = min(any_clean, key=lambda r: (abs(pk.ang(r["yaw"])) / 5.0 + abs(r["x"]) * 20.0 + abs(r["z"] - 0.38), -r["grip_frames"]))
        else:
            pick_r = min(rows, key=lambda r: (r["core_frames"], r["max_core"], abs(pk.ang(r["yaw"])), abs(r["x"])))
        pick_p = (pick_r["x"], pick_r["z"], pick_r["yaw"])

        u_feet, feet = solve_elevated_anchor(a)
        a_froot, _, _, _ = elevated_world_from_u(pick_p, u_feet)
        out[label] = {
            "actor": a, "target": t, "samples": n,
            "climb_end_alignment_shared_origin": al,
            "clean_band_x0_yaw0": band,
            "sweep_clean_count": len(any_clean),
            "sweep_total": len(rows),
            "eval_at_back_lockup_038": evaluate(a, t, pk.BACK_LOCKUP_PLACEMENT, parts=True),
            "eval_at_042": evaluate(a, t, (0.0, 0.42, 0.0), parts=True),
            "eval_at_alignment": evaluate(a, t, al_p, parts=True),
            "recommended_individual": [round(pick_p[0], 3), round(pick_p[1], 3), round(pick_p[2], 1)],
            "eval_at_recommended": evaluate(a, t, pick_p, parts=True),
            "clearance_stuck_at_038": clearance(a, t, pk.BACK_LOCKUP_PLACEMENT, 45.0),
            "clearance_stuck_at_recommended": clearance(a, t, pick_p, 45.0, actor_root=a0),
            "clearance_feet_anchor_at_recommended": clearance(a, t, pick_p, 45.0, actor_root=a_froot),
            "feet_anchor_u_m": round(u_feet, 3),
            "actor_feet_f0": feet,
        }
        print(f"  back {label} ({a}/{t}): align_z={al['translation_m'][2]} band={None if not band else (band['min_z'], band['max_z'])} pick={pick_p}", flush=True)
    R["elevated_back"] = out
    print(f"[elevated_back] done in {time.time() - t0:.1f}s", flush=True)


def job_elevated_reversals(R):
    t0 = time.time()
    out = {}
    front_by_name = {m[0]: m for m in pk.ELEVATED_FRONT_MOVES}
    back_by_name = {m[0]: m for m in pk.ELEVATED_BACK_MOVES}
    a_end, _, r_end, _, derived_p = post_front_climb_roots(pk.FRONT_LOCKUP_PLACEMENT)

    # Front reversals
    for label, a, t, base_name in pk.ELEVATED_FRONT_REVERSALS:
        _, ba, bt = front_by_name[base_name]
        base_rec = R.get("elevated_front", {}).get(base_name, {}).get("recommended_individual", list(derived_p))
        base_p = tuple(base_rec)
        al_rec = pk.swap_alignment(pk.F(ba), pk.F(bt), base_p, pk.F(a), pk.F(t), swap_frame=1)
        al_der = pk.swap_alignment(pk.F(ba), pk.F(bt), derived_p, pk.F(a), pk.F(t), swap_frame=1)
        p_al = (al_rec["translation_m"][0], al_rec["translation_m"][2], al_rec["yaw_degrees"])
        cache_files([a, t])
        n = max(len(NS["verts"][a]), len(NS["verts"][t]))
        z0 = round(p_al[1], 2)
        rows = sweep(a, t, frange(165.0, 195.0, 5.0), frange(-0.10, 0.10, 0.05), frange(max(0.30, z0 - 0.24), z0 + 0.30, 0.02), list(range(0, n, 2)))
        band = clean_band(rows, 180.0, 0.0)
        line_clean = [r for r in rows if r["x"] == 0.0 and r["yaw"] == 180.0 and r["max_core"] == 0]
        any_clean = [r for r in rows if r["max_core"] == 0]
        if line_clean:
            pick_r = min(line_clean, key=lambda r: abs(r["z"] - p_al[1]))
        elif any_clean:
            pick_r = min(any_clean, key=lambda r: (abs(pk.ang(r["yaw"] - 180.0)) / 5.0 + abs(r["x"]) * 20.0 + abs(r["z"] - p_al[1])))
        else:
            pick_r = min(rows, key=lambda r: (r["core_frames"], r["max_core"], abs(r["z"] - p_al[1])))
        pick_p = (pick_r["x"], pick_r["z"], pick_r["yaw"])
        # In swap: reversal actor is former receiver at r_end (yaw 225°), reversal receiver is former attacker at 45°
        out[label] = {
            "side": "front", "actor": a, "target": t, "base_move": base_name,
            "base_placement_used": list(base_p),
            "swap_alignment_from_recommended": al_rec,
            "swap_alignment_from_derived_061": al_der,
            "clean_band_x0_yaw180": band,
            "eval_at_swap_alignment": evaluate(a, t, p_al, parts=True),
            "recommended": [round(pick_p[0], 3), round(pick_p[1], 3), round(pick_p[2], 1)],
            "eval_at_recommended": evaluate(a, t, pick_p, parts=True),
            "clearance_at_c0_swap": clearance(a, t, pick_p, 45.0, actor_root=r_end),
        }
        print(f"  rev {label} ({a}/{t}): swap_al={p_al} band={None if not band else (band['min_z'], band['max_z'])} pick={pick_p}", flush=True)

    # Back reversal 15704/15705
    _, _, r_stuck, _ = c0_stuck_roots(pk.BACK_LOCKUP_PLACEMENT, 45.0)
    for label, a, t, base_name in pk.ELEVATED_BACK_REVERSALS:
        _, ba, bt = back_by_name[base_name]
        base_rec = R.get("elevated_back", {}).get(base_name, {}).get("recommended_individual", list(pk.BACK_LOCKUP_PLACEMENT))
        base_p = tuple(base_rec)
        al_rec = pk.swap_alignment(pk.F(ba), pk.F(bt), base_p, pk.F(a), pk.F(t), swap_frame=1)
        al_038 = pk.swap_alignment(pk.F(ba), pk.F(bt), pk.BACK_LOCKUP_PLACEMENT, pk.F(a), pk.F(t), swap_frame=1)
        p_al = (al_rec["translation_m"][0], al_rec["translation_m"][2], al_rec["yaw_degrees"])
        cache_files([a, t])
        n = max(len(NS["verts"][a]), len(NS["verts"][t]))
        rows = sweep(a, t, frange(-15.0, 15.0, 5.0), frange(-0.10, 0.10, 0.05), frange(-0.60, 0.20, 0.02), list(range(0, n, 2)))
        band = clean_band(rows, 0.0, 0.0)
        line_clean = [r for r in rows if r["x"] == 0.0 and r["yaw"] == 0.0 and r["max_core"] == 0]
        any_clean = [r for r in rows if r["max_core"] == 0]
        if line_clean:
            pick_r = min(line_clean, key=lambda r: abs(r["z"] - p_al[1]))
        elif any_clean:
            pick_r = min(any_clean, key=lambda r: (abs(pk.ang(r["yaw"])) / 5.0 + abs(r["x"]) * 20.0 + abs(r["z"] - p_al[1])))
        else:
            pick_r = min(rows, key=lambda r: (r["core_frames"], r["max_core"], abs(r["z"] - p_al[1])))
        pick_p = (pick_r["x"], pick_r["z"], pick_r["yaw"])
        # Reversal actor is former receiver at r_stuck + travel(15699,1) (yaw 45°), receiver at yaw 45°
        out[label] = {
            "side": "back", "actor": a, "target": t, "base_move": base_name,
            "base_placement_used": list(base_p),
            "swap_alignment_from_recommended": al_rec,
            "swap_alignment_from_038": al_038,
            "clean_band_x0_yaw0": band,
            "eval_at_swap_alignment": evaluate(a, t, p_al, parts=True),
            "recommended": [round(pick_p[0], 3), round(pick_p[1], 3), round(pick_p[2], 1)],
            "eval_at_recommended": evaluate(a, t, pick_p, parts=True),
            "clearance_at_c0_swap": clearance(a, t, pick_p, 45.0, actor_root=r_stuck),
        }
        print(f"  rev {label} ({a}/{t}): swap_al={p_al} band={None if not band else (band['min_z'], band['max_z'])} pick={pick_p}", flush=True)

    R["elevated_reversals"] = out
    print(f"[elevated_reversals] done in {time.time() - t0:.1f}s", flush=True)


def job_corner_whips(R):
    t0 = time.time()
    out = {}
    for key, (a, t) in (("whip_start_11991_11992", pk.CORNER_WHIP_START),
                        ("whip_struggle_11993_11994", pk.CORNER_WHIP_STRUGGLE)):
        cache_files([a, t])
        n = max(len(NS["verts"][a]), len(NS["verts"][t]))
        rows = sweep(a, t, frange(165.0, 195.0, 5.0), frange(-0.10, 0.10, 0.05), frange(0.54, 0.92, 0.02), list(range(0, n, 2)))
        band = clean_band(rows, 180.0, 0.0)
        out[key] = {
            "actor": a, "target": t, "samples": n,
            "sweep_total": len(rows),
            "clean_band_x0_yaw180": band,
            "eval_at_front_corner_070": evaluate(a, t, pk.FRONT_LOCKUP_PLACEMENT, parts=True),
            "eval_at_ring_lockup_074": evaluate(a, t, pk.RING_LOCKUP_PLACEMENT, parts=True),
            "clearance_at_c0_070": clearance(a, t, pk.FRONT_LOCKUP_PLACEMENT, 225.0),
            "clearance_at_c0_074": clearance(a, t, pk.RING_LOCKUP_PLACEMENT, 225.0),
        }
        print(f"  {key}: band={None if not band else (band['min_z'], band['max_z'])} @0.70 core={out[key]['eval_at_front_corner_070']['core_frames']}/{n} grip={out[key]['eval_at_front_corner_070']['grip_frames']}/{n}", flush=True)

    # Also check chained release 11983/11984 re-based from 11991/11992 at [0, 0, 0.70] / 180°!
    cache_files([11983, 11984])
    A1, T1 = pk.F(11991), pk.F(11992)
    A2, T2 = pk.F(11983), pk.F(11984)
    # After 11991/11992 at [0, 0, 0.70] / 180°, re-base 11983/11984 so frame-0 pelvises sit on 11991/11992 final pelvises
    a_end_pel = A1[-1, 0][[0, 2]]
    t_end_pel_in_a = np.array([0.0, 0.70]) + pk.rot_xz(T1[-1, 0][[0, 2]], 180.0)
    # In 11983 local frame (actor root = a_end_pel - A2[0,0]_xz), where is 11984 root?
    a2_root = a_end_pel - A2[0, 0][[0, 2]]
    t2_root = t_end_pel_in_a - pk.rot_xz(T2[0, 0][[0, 2]], 180.0)
    rel_11983_11984 = (float(t2_root[0] - a2_root[0]), float(t2_root[1] - a2_root[1]), 180.0)
    a0, a_yaw, _, _ = c0_stuck_roots(pk.FRONT_LOCKUP_PLACEMENT, 225.0)
    a2_world = a0 + pk.rot_xz(a2_root, a_yaw)
    out["chained_release_11983_11984_rebased"] = {
        "effective_placement_rebased_from_070": [round(rel_11983_11984[0], 3), round(rel_11983_11984[1], 3), 180.0],
        "eval_rebased": evaluate(11983, 11984, rel_11983_11984, parts=True),
        "clearance_at_c0_rebased": clearance(11983, 11984, rel_11983_11984, 225.0, actor_root=a2_world),
    }
    R["corner_whips"] = out
    print(f"[corner_whips] done in {time.time() - t0:.1f}s", flush=True)


# Final recommended Package K placements (pose-aligned category placements for elevated moves,
# zero-core/exact-separation placements for reversals, inherited lock-up placements for climbs & whips)
RECOMMENDED_PLACEMENTS = {
    "front_climb": (0.0, 0.70, 180.0),
    "back_climb": (0.0, 0.38, 0.0),
    "front_elevated_category": (0.0, 0.64, 180.0),
    "back_elevated_category": (0.0, 0.38, 0.0),
    "reversals": {
        "Superplex rev 1/3": (0.0, 1.15, 180.0),
        "Superplex rev 2/3": (0.0, 0.74, 180.0),
        "Superplex rev 3/3": (0.0, 0.64, 180.0),
        "Frankensteiner rev 1/1": (0.0, 1.15, 180.0),
        "Turnbuckle back rev 1/1 (135/137)": (0.0, -0.32, 0.0),
    },
    "corner_whip_start": (0.0, 0.70, 180.0),
    "corner_whip_struggle": (0.0, 0.70, 180.0),
}


def job_recommended_eval(R):
    """Evaluate every final recommended Package K placement with full-frame BVH core-part breakdowns
    and world corner c0 clearance."""
    t0 = time.time()
    a_end_f, _, r_end_f, _, _ = post_front_climb_roots(pk.FRONT_LOCKUP_PLACEMENT)
    a0_b, _, r0_b, _ = c0_stuck_roots(pk.BACK_LOCKUP_PLACEMENT, 45.0)
    out = {"placements": {k: (list(v) if isinstance(v, tuple) else {kk: list(vv) for kk, vv in v.items()})
                          for k, v in RECOMMENDED_PLACEMENTS.items()},
           "front_elevated": {}, "back_elevated": {}, "reversals": {}}

    pf = RECOMMENDED_PLACEMENTS["front_elevated_category"]
    for label, a, t in pk.ELEVATED_FRONT_MOVES:
        out["front_elevated"][label] = {
            "actor": a, "target": t, "placement": list(pf),
            "eval": evaluate(a, t, pf, parts=True),
            "clearance_post_climb_c0": clearance(a, t, pf, 225.0, actor_root=a_end_f),
        }
    pb = RECOMMENDED_PLACEMENTS["back_elevated_category"]
    for label, a, t in pk.ELEVATED_BACK_MOVES:
        out["back_elevated"][label] = {
            "actor": a, "target": t, "placement": list(pb),
            "eval": evaluate(a, t, pb, parts=True),
            "clearance_stuck_c0": clearance(a, t, pb, 45.0, actor_root=a0_b),
        }
    for label, a, t, base_name in pk.ELEVATED_FRONT_REVERSALS:
        pr = RECOMMENDED_PLACEMENTS["reversals"][label]
        # Also evaluate 15602/15616 at 1.07 (exact 0.64+0.43) and 0.64 (if defender re-based)
        extra = {}
        if a in (15602, 15616):
            extra["eval_at_107_exact_offset"] = evaluate(a, t, (0.0, 1.07, 180.0), parts=True)
            extra["eval_at_064_no_offset"] = evaluate(a, t, (0.0, 0.64, 180.0), parts=True)
        elif a == 15604:
            extra["eval_at_064_swap_aligned"] = evaluate(a, t, (0.0, 0.64, 180.0), parts=True)
        out["reversals"][label] = {
            "side": "front", "actor": a, "target": t, "base_move": base_name, "placement": list(pr),
            "eval": evaluate(a, t, pr, parts=True),
            "clearance_c0": clearance(a, t, pr, 45.0, actor_root=r_end_f),
            **extra,
        }
    for label, a, t, base_name in pk.ELEVATED_BACK_REVERSALS:
        pr = RECOMMENDED_PLACEMENTS["reversals"][label]
        out["reversals"][label] = {
            "side": "back", "actor": a, "target": t, "base_move": base_name, "placement": list(pr),
            "eval": evaluate(a, t, pr, parts=True),
            "eval_at_neg003_unrebased": evaluate(a, t, (0.0, -0.03, 0.0), parts=True),
            "clearance_c0": clearance(a, t, pr, 45.0, actor_root=r0_b),
        }
    R["recommended_eval"] = out
    print(f"[recommended_eval] done in {time.time() - t0:.1f}s", flush=True)


JOBS = {
    "climbs": job_climbs,
    "elevated_front": job_elevated_front,
    "elevated_back": job_elevated_back,
    "elevated_reversals": job_elevated_reversals,
    "corner_whips": job_corner_whips,
    "recommended_eval": job_recommended_eval,
}


# ----------------------------------------------------------------------------- Workbench rendering & live scene

def clear_props():
    sc, root = scene()
    c = bpy.data.collections.get(PFX + "props")
    if c:
        for o in list(c.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    else:
        c = bpy.data.collections.new(PFX + "props")
        root.children.link(c)
    return c


def _box(name, coll, lo, hi, color):
    me = bpy.data.meshes.new(name)
    cs = [(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
    me.from_pydata([tuple(eng(c)) for c in cs], [], [
        (0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)
    ])
    ob = bpy.data.objects.new(name, me)
    ob.color = color
    coll.objects.link(ob)
    return ob


def grid_props(half=2.0):
    c = clear_props()
    k = int(half / 0.5)
    for i in range(-k, k + 1):
        a = i * 0.5
        _box(f"{PFX}gx{i}", c, (a - 0.003, -0.004, -half), (a + 0.003, -0.002, half), COLORS["grid"])
        _box(f"{PFX}gz{i}", c, (-half, -0.004, a - 0.003), (half, -0.002, a + 0.003), COLORS["grid"])
    _box(PFX + "ax", c, (0.0, 0.0, -0.012), (0.5, 0.012, 0.012), COLORS["x"])
    _box(PFX + "az", c, (-0.012, 0.0, 0.0), (0.012, 0.012, 0.5), COLORS["z"])
    return c


def corner_props(lo=0.2):
    c = clear_props()
    _box(PFX + "mat", c, (lo, -0.04, lo), (ROPE, 0.0, ROPE), COLORS["mat"])
    _box(PFX + "apron0", c, (lo, -0.04, 2.35), (2.95, 0.0, 2.95), COLORS["apron"])
    _box(PFX + "apron1", c, (2.35, -0.04, lo), (2.95, 0.0, 2.35), COLORS["apron"])
    for k, h in enumerate((0.45, 0.85, 1.25)):
        _box(f"{PFX}ropez{k}", c, (lo, h - 0.015, ROPE - 0.015), (ROPE, h + 0.015, ROPE + 0.015), COLORS["rope"])
        _box(f"{PFX}ropex{k}", c, (ROPE - 0.015, h - 0.015, lo), (ROPE + 0.015, h + 0.015, ROPE), COLORS["rope"])
        n = 6
        for i in range(n):
            a0 = ROPE + 0.5 * i / n
            _box(f"{PFX}tb{k}_{i}", c, (a0, h - 0.02, a0), (a0 + 0.5 / n, h + 0.02, a0 + 0.5 / n), COLORS["post"])
    _box(PFX + "post", c, (2.74, -0.9, 2.74), (2.86, 1.45, 2.86), COLORS["post"])
    return c


def _static_mesh(name, coll, verts_engine, polys, color):
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob, do_unlink=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata([(float(v[0]), float(-v[2]), float(v[1])) for v in verts_engine], [], polys)
    ob = bpy.data.objects.new(name, me)
    ob.color = color
    coll.objects.link(ob)
    return ob


def show_members(members, props="grid", custom_meshes=None):
    """Display static posed clip meshes (and optional Form L character meshes) in `VPG Package K Review`."""
    sc, root = scene()
    if members:
        cache_files(sorted({int(m[0]) for m in members}))
    for c in root.children:
        if c.name.startswith(PFX) and c.name[len(PFX):].isdigit():
            _layer(c.name).exclude = True
    coll = bpy.data.collections.get(PFX + "posed")
    if coll:
        for o in list(coll.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    else:
        coll = bpy.data.collections.new(PFX + "posed")
        root.children.link(coll)
    (corner_props if props == "corner" else grid_props)()
    names = []
    for k, (fid, f, rxz, yaw, ck) in enumerate(members):
        V = NS["verts"][int(fid)]
        q = place(V[min(f, len(V) - 1)], yaw, rxz[0], rxz[1])
        names.append(_static_mesh(f"{PFX}m{k}_{fid}_f{f}", coll, q, NS["polys"], COLORS[ck]).name)
    for k, (label, verts, tris, ck) in enumerate(custom_meshes or []):
        names.append(_static_mesh(f"{PFX}c{k}_{label}", coll, verts, [tuple(map(int, t)) for t in tris], COLORS[ck]).name)
    return names


def _camera(sc):
    cam = bpy.data.objects.get(PFX + "camera")
    if not cam:
        cam = bpy.data.objects.new(PFX + "camera", bpy.data.cameras.new(PFX + "camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


VIEWS = {
    "side": (1.0, 0.15, 0.0001),
    "front34": (0.65, 0.45, 0.85),
    "top": (0.0, 1.0, 0.0001),
    "corner_side": (-0.707, 0.20, 0.707),
    "corner_34": (-0.85, 0.42, -0.35),
    "corner_top": (0.0, 1.0, -0.0001),
}


def _aim(cam, pts, eye_dir, margin=1.22, min_size=1.8):
    d = eng(eye_dir).normalized()
    up = eng((0, 1, 0)) if abs(eye_dir[1]) < 0.9 else eng((0, 0, -1))
    xax = up.cross(d).normalized()
    yax = d.cross(xax)
    P = [mathutils.Vector(q) for q in pts]
    px, py, pz = [v.dot(xax) for v in P], [v.dot(yax) for v in P], [v.dot(d) for v in P]
    cx, cy = (min(px) + max(px)) / 2.0, (min(py) + max(py)) / 2.0
    size = max(max(px) - min(px), max(py) - min(py), min_size) * margin
    cam.location = xax * cx + yax * cy + d * (max(pz) + 10.0)
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.ortho_scale = size
    cam.data.clip_end = 80.0


def render_panel(name, members, props="grid", views=("side", "front34", "top"), res=380,
                 custom_meshes=None, view_dirs=None, min_size=1.8):
    sc, _ = scene()
    os.makedirs(RAW, exist_ok=True)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_shadows = False
    sc.display.shading.show_object_outline = True
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.image_settings.file_format = "PNG"
    if not sc.world:
        sc.world = bpy.data.worlds.new(PFX + "world")
    sc.world.color = (0.95, 0.95, 0.97)
    names = show_members(members, props=props, custom_meshes=custom_meshes)
    pts = []
    for n in names:
        ob = bpy.data.objects[n]
        vs = ob.data.vertices
        step = max(1, len(vs) // 160)
        pts += [tuple(ob.matrix_world @ vs[i].co) for i in range(0, len(vs), step)]
    cam = _camera(sc)
    vd = view_dirs or VIEWS
    for v in views:
        _aim(cam, pts, vd[v], min_size=min_size)
        sc.render.filepath = os.path.join(RAW, f"{name}_{v}.png")
        bpy.ops.render.render(write_still=True)


def pair_at_c0(a, t, placement, fa, ft, receiver_yaw, actor_root=None, colors=("actor", "target")):
    if actor_root is not None:
        a_root = np.asarray(actor_root, dtype=np.float64)
        a_yaw = receiver_yaw - placement[2]
        r_root, r_yaw = pk.receiver_root(a_root, a_yaw, placement)
    else:
        a_root, a_yaw, r_root, r_yaw = c0_stuck_roots(placement, receiver_yaw)
    return [(a, fa, tuple(a_root), a_yaw, colors[0]), (t, ft, tuple(r_root), r_yaw, colors[1])]


def render_all_sheets(study, only_sheets=None):
    panels = {}
    corner_views = ("corner_side", "corner_34", "corner_top")
    std_views = ("side", "front34", "top")

    def want(sheet):
        return (not only_sheets) or (sheet in only_sheets)

    def add(sheet, pid, label, members, props="corner", views=corner_views, custom_meshes=None, min_size=1.8):
        if not want(sheet):
            return
        print(f"  rendering {sheet}/{pid}: {label}", flush=True)
        render_panel(pid, members, props=props, views=views, custom_meshes=custom_meshes, min_size=min_size)
        panels[pid] = {"sheet": sheet, "label": label, "views": list(views)}

    a_end_f, _, r_end_f, _, derived_f = post_front_climb_roots(pk.FRONT_LOCKUP_PLACEMENT)
    a0_b, _, r0_b, _ = c0_stuck_roots(pk.BACK_LOCKUP_PLACEMENT, 45.0)

    # Sheet 1: Elevated climbs 12099/12100 & 12101/12102 + handoffs into Superplex & Super Back Drop
    s1 = "elevated_climbs_and_handoffs"
    add(s1, "s1_01_front_climb_start",
        "Front climb 12099/12100 f0 @ [0,0,0.70]/180 (grey=11913/11914 lock-up: 5.2/1.8 cm)",
        pair_at_c0(12099, 12100, pk.FRONT_LOCKUP_PLACEMENT, 0, 0, 225.0) +
        pair_at_c0(11913, 11914, pk.FRONT_LOCKUP_PLACEMENT, 0, 0, 225.0, colors=("ghost", "ghost")))
    c_fr = study.get("climbs", {}).get("front_12099_12100", {}).get("eval_at_front_lockup_070", {})
    add(s1, "s1_02_front_climb_mid",
        f"Front climb 12099/12100 f40 mid-lift @ [0,0,0.70]/180 (c0, core={c_fr.get('core_frames','?')}/{c_fr.get('frames','?')} grip={c_fr.get('grip_frames','?')} hand={c_fr.get('hand_frames','?')})",
        pair_at_c0(12099, 12100, pk.FRONT_LOCKUP_PLACEMENT, 40, 40, 225.0))
    add(s1, "s1_03_front_climb_to_superplex",
        "Front climb 12099/12100 f80 (grey) -> Superplex 15600/15601 f0 @ category [0,0,0.64]/180 (2.2 cm align)",
        pair_at_c0(15600, 15601, (0.0, 0.64, 180.0), 0, 0, 225.0, actor_root=a_end_f) +
        pair_at_c0(12099, 12100, pk.FRONT_LOCKUP_PLACEMENT, 80, 80, 225.0, colors=("ghost", "ghost")))
    add(s1, "s1_04_back_climb_start",
        "Back climb 12101/12102 f0 @ [0,0,0.38]/0 (grey=11917/11918 lock-up: 0.0/0.0 cm)",
        pair_at_c0(12101, 12102, pk.BACK_LOCKUP_PLACEMENT, 0, 0, 45.0) +
        pair_at_c0(11917, 11918, pk.BACK_LOCKUP_PLACEMENT, 0, 0, 45.0, colors=("ghost", "ghost")))
    add(s1, "s1_05_back_climb_mid",
        "Back climb 12101/12102 f60 mid-lift @ [0,0,0.38]/0 (corner c0)",
        pair_at_c0(12101, 12102, pk.BACK_LOCKUP_PLACEMENT, 60, 60, 45.0))
    add(s1, "s1_06_back_climb_to_sbd",
        "Back climb 12101/12102 f112 (grey) -> Super Back Drop 15698/15699 f0 @ shared-origin [0,0,0.38]/0",
        pair_at_c0(15698, 15699, pk.BACK_LOCKUP_PLACEMENT, 0, 0, 45.0) +
        pair_at_c0(12101, 12102, pk.BACK_LOCKUP_PLACEMENT, 112, 112, 45.0, colors=("ghost", "ghost")))

    # Sheet 2: All 9 elevated front moves (23-wrestler union) + 4 front reversals at recommended placements
    s2 = "elevated_front_moves_23roster"
    re_f = study.get("recommended_eval", {}).get("front_elevated", {})
    re_r = study.get("recommended_eval", {}).get("reversals", {})
    pf_cat = RECOMMENDED_PLACEMENTS["front_elevated_category"]
    for idx, (label, a, t) in enumerate(pk.ELEVATED_FRONT_MOVES, 1):
        ev = re_f.get(label, {}).get("eval", {})
        add(s2, f"s2_{idx:02d}_{a}_{t}",
            f"{label} {a}/{t} f0 @ [0,0,0.64]/180 (core={ev.get('core_frames','?')}/{ev.get('frames','?')} grip={ev.get('grip_frames','?')} hand={ev.get('hand_frames','?')})",
            pair_at_c0(a, t, pf_cat, 0, 0, 225.0, actor_root=a_end_f))
    for idx, (label, a, t, base_name) in enumerate(pk.ELEVATED_FRONT_REVERSALS, 10):
        pr = RECOMMENDED_PLACEMENTS["reversals"][label]
        ev = re_r.get(label, {}).get("eval", {})
        add(s2, f"s2_{idx:02d}_{a}_{t}",
            f"{label} {a}/{t} f0 @ {list(pr)} (core={ev.get('core_frames','?')}/{ev.get('frames','?')} grip={ev.get('grip_frames','?')} hand={ev.get('hand_frames','?')})",
            pair_at_c0(a, t, pr, 0, 0, 45.0, actor_root=r_end_f))

    # Sheet 3: Elevated back moves (3) + back reversal + perch endings (15718 & 15704)
    s3 = "elevated_back_moves_and_reversals"
    re_b = study.get("recommended_eval", {}).get("back_elevated", {})
    pb_cat = RECOMMENDED_PLACEMENTS["back_elevated_category"]
    for idx, (label, a, t) in enumerate(pk.ELEVATED_BACK_MOVES, 1):
        ev = re_b.get(label, {}).get("eval", {})
        add(s3, f"s3_{idx:02d}_{a}_{t}_f0",
            f"{label} {a}/{t} f0 @ [0,0,0.38]/0 (core={ev.get('core_frames','?')}/{ev.get('frames','?')} grip={ev.get('grip_frames','?')} hand={ev.get('hand_frames','?')})",
            pair_at_c0(a, t, pb_cat, 0, 0, 45.0, actor_root=a0_b))
    # 15718 Super German Suplex actor perch end vs 12092
    add(s3, "s3_04_15718_perch_end",
        "Super German Suplex 15718/15719 final frame: actor perches on top turnbuckle (endCode=9, y=1.77 m)",
        pair_at_c0(15718, 15719, pb_cat, 149, 116, 45.0, actor_root=a0_b), min_size=2.6)
    # Back reversal 15704/15705 f0 and perch end
    rec_br = RECOMMENDED_PLACEMENTS["reversals"]["Turnbuckle back rev 1/1 (135/137)"]
    ev_br = re_r.get("Turnbuckle back rev 1/1 (135/137)", {}).get("eval", {})
    add(s3, "s3_05_15704_rev_f0",
        f"Back rev 15704/15705 f0 @ {list(rec_br)} (core={ev_br.get('core_frames','?')}/{ev_br.get('frames','?')} grip={ev_br.get('grip_frames','?')})",
        pair_at_c0(15704, 15705, rec_br, 0, 0, 45.0, actor_root=r0_b))
    add(s3, "s3_06_15704_rev_end",
        "Back rev 15704/15705 final frame: reversing defender ends perched on top turnbuckle (endCode=9, y=1.77 m)",
        pair_at_c0(15704, 15705, rec_br, 52, 52, 45.0, actor_root=r0_b), min_size=2.4)

    # Sheet 4: Corner whips 11991/11992 (front corner whip -> 11983/11984 -> 11839) & 11993/11994 (blocked/struggle)
    s4 = "corner_whips_11991_11994"
    add(s4, "s4_01_11991_f0",
        "Corner whip start 11991/11992 f0 @ [0,0,0.70]/180 (grey=11913/11914 lock-up: 3.0/3.4 cm)",
        pair_at_c0(11991, 11992, pk.FRONT_LOCKUP_PLACEMENT, 0, 0, 225.0) +
        pair_at_c0(11913, 11914, pk.FRONT_LOCKUP_PLACEMENT, 0, 0, 225.0, colors=("ghost", "ghost")))
    add(s4, "s4_02_11991_f34_pullout",
        "Corner whip 11991/11992 f34 pull-out @ c0 (actor pulls -0.73 m, target pulled +0.62 m into ring)",
        pair_at_c0(11991, 11992, pk.FRONT_LOCKUP_PLACEMENT, 34, 34, 225.0), min_size=2.2)
    # Chained 11983/11984 re-based from 11991/11992
    cw_reb = study.get("corner_whips", {}).get("chained_release_11983_11984_rebased", {})
    p_reb = tuple(cw_reb.get("effective_placement_rebased_from_070", [0.58, 0.70, 180.0]))
    a0_f, a_yaw_f, _, _ = c0_stuck_roots(pk.FRONT_LOCKUP_PLACEMENT, 225.0)
    a2_off = pk.F(11991)[-1, 0][[0, 2]] - pk.F(11983)[0, 0][[0, 2]]
    a2_w = a0_f + pk.rot_xz(a2_off, a_yaw_f)
    add(s4, "s4_03_chain_11983_f0",
        "Chained release 11983/11984 f0 re-based from 11991/11992 f34 (grey=11991/11992 f34: 7.0/4.4 cm)",
        pair_at_c0(11983, 11984, p_reb, 0, 0, 225.0, actor_root=a2_w) +
        pair_at_c0(11991, 11992, pk.FRONT_LOCKUP_PLACEMENT, 34, 34, 225.0, colors=("ghost", "ghost")), min_size=2.2)
    add(s4, "s4_04_chain_11983_end",
        "Chained release 11983/11984 end (f17 target -> 11839 run along inward diagonal; f25 actor -> 12519)",
        pair_at_c0(11983, 11984, p_reb, 25, 17, 225.0, actor_root=a2_w), min_size=2.8)
    add(s4, "s4_05_11993_f45_struggle",
        "Corner whip 11993/11994 f45 @ [0,0,0.70]/180: target plants/resists pull-out (diverges from 11991 at f25)",
        pair_at_c0(11993, 11994, pk.FRONT_LOCKUP_PLACEMENT, 45, 45, 225.0), min_size=2.2)
    add(s4, "s4_06_11993_f98_end",
        "Corner whip 11993/11994 f98 end: both break off standing (12519), neither runs",
        pair_at_c0(11993, 11994, pk.FRONT_LOCKUP_PLACEMENT, 98, 98, 225.0), min_size=2.2)

    # Sheet 5: Part C BLEND-D9a lying posture flips on Form L steve_austin.glb & aki_man.glb!
    s5 = "blend_d9a_lying_flips"
    if want(s5):
        # Row 1: 13540 f72 (blue, steve_austin) vs 12877 f0 at -164.9° (green=match 1.8 cm), +164.9° (red), 0° (warn)
        v_13540, t_sa = pk.form_l_pose_verts("steve_austin", 13540, 72, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        v_12877_neg, _ = pk.form_l_pose_verts("steve_austin", 12877, 0, yaw_deg=-164.9, pelvis_xz_override=(0.0, 0.0))
        v_12877_pos, _ = pk.form_l_pose_verts("steve_austin", 12877, 0, yaw_deg=+164.9, pelvis_xz_override=(0.0, 0.0))
        v_12877_z, _ = pk.form_l_pose_verts("steve_austin", 12877, 0, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        v_13540_bug, _ = pk.form_l_pose_verts("steve_austin", 13540, 72, yaw_deg=-164.9, pelvis_xz_override=(0.0, 0.0))

        add(s5, "s5_01_13540_vs_12877_neg",
            "BLEND-D9a (steve_austin Form L): 13540 f72 (blue) vs 12877 f0 @ -164.9 deg (green) = 1.6 cm joint / 1.8 cm mesh",
            [], props="grid", views=std_views,
            custom_meshes=[("13540", v_13540, t_sa, "actor"), ("12877_neg", v_12877_neg, t_sa, "alt")], min_size=2.0)
        add(s5, "s5_02_13540_vs_12877_pos_zero_bug",
            "13540 f72 (blue) vs +164.9 deg (warn, 44 cm) vs 0 deg (red, 171 cm) & premature applyEnding bug (grey, -164.9 on 13540!)",
            [], props="grid", views=std_views,
            custom_meshes=[("13540", v_13540, t_sa, "actor"), ("12877_pos", v_12877_pos, t_sa, "warn"),
                           ("12877_0", v_12877_z, t_sa, "target"), ("13540_bug", v_13540_bug, t_sa, "ghost")], min_size=2.2)

        # Row 3 & 4: 15023 f30 (aki_man Form L, face-down!) vs 12520@0° (today's 178° flip!), 12521@0°, 12521@180°, 12886@-176°
        v_15023, t_ak = pk.form_l_pose_verts("aki_man", 15023, 30, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        v_12520_0, _ = pk.form_l_pose_verts("aki_man", 12520, 0, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        v_12521_0, _ = pk.form_l_pose_verts("aki_man", 12521, 0, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        v_12521_180, _ = pk.form_l_pose_verts("aki_man", 12521, 0, yaw_deg=180.0, pelvis_xz_override=(0.0, 0.0))
        v_12886_opt, _ = pk.form_l_pose_verts("aki_man", 12886, 0, yaw_deg=-176.0, pelvis_xz_override=(0.0, 0.0))

        add(s5, "s5_03_15023_vs_12520_today",
            "BLEND-D9a (aki_man Form L): 15023 f30 (blue, FACE DOWN) vs today's 12520 @ 0 deg (red, FACE UP = 178 deg roll flip!)",
            [], props="grid", views=std_views,
            custom_meshes=[("15023", v_15023, t_ak, "actor"), ("12520_0", v_12520_0, t_ak, "target")], min_size=2.0)
        add(s5, "s5_04_15023_vs_12521_180_12886",
            "15023 f30 (blue, head -161 deg) vs 12521 @ 180 deg (green, face-down aligned) vs 12521 @ 0 deg (red, 161 deg yaw flip) & 12886 @ -176 (grey)",
            [], props="grid", views=std_views,
            custom_meshes=[("15023", v_15023, t_ak, "actor"), ("12521_180", v_12521_180, t_ak, "alt"),
                           ("12521_0", v_12521_0, t_ak, "target"), ("12886", v_12886_opt, t_ak, "ghost")], min_size=2.2)

        # Row 5 & 6: Spot-check 2 more large-|end_turn| lying moves (13520 -> 12877 @ 269.6°, 13204 -> 12878 @ 103.7°)
        v_13520, _ = pk.form_l_pose_verts("steve_austin", 13520, 999, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        v_77_n, _ = pk.form_l_pose_verts("steve_austin", 12877, 0, yaw_deg=pk.engine_end_turn(269.6), pelvis_xz_override=(0.0, 0.0))
        v_77_p, _ = pk.form_l_pose_verts("steve_austin", 12877, 0, yaw_deg=-pk.engine_end_turn(269.6), pelvis_xz_override=(0.0, 0.0))
        add(s5, "s5_05_spotcheck_13520",
            "Spot-check Fallaway Slam 13520 (csv=269.6 -> engine +90.4): blue=13520 fN, green=12877@+90.4 (1.7 cm), red=12877@-90.4 (172 cm)",
            [], props="grid", views=std_views,
            custom_meshes=[("13520", v_13520, t_sa, "actor"), ("77_eng", v_77_n, t_sa, "alt"), ("77_opp", v_77_p, t_sa, "target")], min_size=2.1)

        v_13204, _ = pk.form_l_pose_verts("steve_austin", 13204, 999, yaw_deg=0.0, pelvis_xz_override=(0.0, 0.0))
        v_78_n, _ = pk.form_l_pose_verts("steve_austin", 12878, 0, yaw_deg=pk.engine_end_turn(103.7), pelvis_xz_override=(0.0, 0.0))
        v_78_p, _ = pk.form_l_pose_verts("steve_austin", 12878, 0, yaw_deg=-pk.engine_end_turn(103.7), pelvis_xz_override=(0.0, 0.0))
        add(s5, "s5_06_spotcheck_13204",
            "Spot-check Throat Thrust 13204 (csv=103.7 -> engine -103.7): blue=13204 fN, green=12878@-103.7 (10.8 cm), red=12878@+103.7 (166 cm)",
            [], props="grid", views=std_views,
            custom_meshes=[("13204", v_13204, t_sa, "actor"), ("78_eng", v_78_n, t_sa, "alt"), ("78_opp", v_78_p, t_sa, "target")], min_size=2.1)

    os.makedirs(RAW, exist_ok=True)
    pfile = os.path.join(RAW, "panels.json")
    existing = json.loads(open(pfile).read()) if os.path.exists(pfile) else {}
    existing.update(panels)
    with open(pfile, "w") as fh:
        json.dump(existing, fh, indent=2)
    print(f"[render] wrote {len(panels)} panels to {RAW}", flush=True)


def main():
    if "--" not in sys.argv:
        return
    args = sys.argv[sys.argv.index("--") + 1:]
    if not args:
        return
    cmd = args[0]
    if cmd == "run":
        out_path = args[1]
        wanted = args[2:] or list(JOBS.keys())
        R = json.loads(open(out_path).read()) if os.path.exists(out_path) else {"blender": bpy.app.version_string}
        R["blender"] = bpy.app.version_string
        for j in wanted:
            JOBS[j](R)
            with open(out_path, "w") as fh:
                json.dump(R, fh, indent=2)
        print(f"Wrote {out_path}", flush=True)
    elif cmd == "render":
        study = json.loads(open(args[1]).read())
        only = set(args[2:]) if len(args) > 2 else None
        render_all_sheets(study, only)


if __name__ == "__main__":
    main()
