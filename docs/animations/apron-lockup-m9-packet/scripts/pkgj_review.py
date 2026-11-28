"""Blender 5.0.1 harness for the Package J source packet (apron lock-ups 145-152, whip wall crash 21, over the top
rope 112, apron corner continuation, handling-state inventory).

Read-only with respect to the repository: no GLB is written and no .blend is saved.

1. **Background study** (same Blender build, factory startup, nothing saved):

       /opt/blender/blender -b --factory-startup --python \\
           docs/animations/apron-lockup-m9-packet/scripts/pkgj_review.py -- run <out.json> [job ...]

   Jobs (default: all, in this order; later jobs read earlier results): apron_lockups, apron_grab, apron_moves,
   apron_world, wall_crash, over_the_top, apron_corner, handling, recommended_eval. `survey.py --blender <out.json>` embeds
   the condensed result in analysis.json.

2. **Contact sheets** (background or live): `... -- render <study.json> [sheet ...]` writes raw Workbench PNGs to
   `screenshots/raw/` (plan in `sheet_plan`); `build_sheets.py` stitches them into JPEGs.

3. **Live review through Blender MCP** (`execute_blender_code`; every call gets a fresh namespace, so re-exec this
   file, which only defines functions; heavy state lives in `bpy.app.driver_namespace["vpg_pkgj"]`):

       VPG_REPO = "<repo>"
       exec(open(VPG_REPO + "/docs/animations/apron-lockup-m9-packet/scripts/pkgj_review.py").read())
       names = show_members(apron_pair(11921, 11922, (0.0, 0.70, 180.0), 10), props="apron")

Rules: creates and uses only the scene "VPG Package J Review" (collection `VPG_PackageJReview`); refuses the
existing review scenes. Conventions match `pkgj_common.py` and the Package B/E/G/H/I packets: engine metres, +Y up,
clips face +Z; Blender's glTF importer maps engine (x, y, z) to Blender (x, -z, y); a placement is the receiver root
in actor-local metres (x, z) plus a yaw about +Y; scene fps 30 so Blender frame f == baked sample f; a shorter clip
holds its last sample. World props use ring side 0 (+Z): ropes z = 2.30, apron 2.35-2.95 (track 2.65), skirt 2.80,
post (2.80, 2.80), floor y = 0, ring/apron y = 0.90.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else None
REPO = globals().get("VPG_REPO") or os.path.abspath(os.path.join(_SCRIPT_DIR, "..", "..", "..", ".."))
PACKET = os.path.join(REPO, "docs/animations/apron-lockup-m9-packet")
sys.path.insert(0, os.path.join(PACKET, "scripts"))
import glb_tools as gt  # noqa: E402
import pkgj_common as pc  # noqa: E402

RAW = os.path.join(PACKET, "screenshots", "raw")
SCENE = "VPG Package J Review"
ROOT = "VPG_PackageJReview"
PFX = "vpgj_"
PROTECTED = {"Scene", "VPG Ordinary Grapple Review", "VPG Recovery Clip Review", "VPG Mat Source Review",
             "VPG Ring Positions Review", "VPG Ring Positions Inc2 Review", "VPG Package I Review"}
NS = bpy.app.driver_namespace.setdefault("vpg_pkgj", {"verts": {}, "trees": {}, "polys": None})

CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm"}
ARMS = HANDS | {"left-upper-arm", "right-upper-arm"}
TORSO = {"pelvis", "lower-abdomen", "upper-body", "neck", "head"}
FEET = {"left-foot", "right-foot"}
LEGS = {"left-lower-leg", "right-lower-leg", "left-upper-leg", "right-upper-leg"} | FEET
GROUPS = {"torso": TORSO, "arms": ARMS, "legs": LEGS}
COLORS = {"actor": (0.25, 0.45, 1.0, 1.0), "target": (1.0, 0.35, 0.25, 1.0), "ghost": (0.62, 0.64, 0.68, 1.0),
          "mat": (0.80, 0.82, 0.86, 1.0), "apron": (0.55, 0.70, 0.88, 1.0), "rope": (0.92, 0.18, 0.15, 1.0),
          "post": (0.85, 0.85, 0.3, 1.0), "grid": (0.55, 0.57, 0.6, 1.0), "x": (0.9, 0.15, 0.12, 1.0),
          "z": (0.15, 0.35, 0.95, 1.0), "solo": (0.85, 0.62, 0.42, 1.0), "floor": (0.70, 0.66, 0.60, 1.0),
          "skirt": (0.35, 0.36, 0.42, 1.0), "wall": (0.50, 0.45, 0.40, 1.0), "third": (0.30, 0.75, 0.40, 1.0)}


def eng(v):
    return mathutils.Vector((v[0], -v[2], v[1]))


# ----------------------------------------------------------------------------- scene and import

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
    """Import each GLB once into its own collection `vpgj_<fid>` (excluded from the view layer)."""
    sc, root = scene()
    vl = sc.view_layers[0]
    if getattr(bpy.context, "window", None) is not None:
        bpy.context.window.view_layer = vl
    for fid in fids:
        name = f"{PFX}{fid}"
        if bpy.data.collections.get(name):
            continue
        coll = bpy.data.collections.new(name)
        root.children.link(coll)
        coll["animation_file"] = int(fid)
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(REPO, "assets/animations", pc.FILES[fid]))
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
    """Skinned-mesh vertices of each clip at every baked sample (armature at identity), ENGINE coords."""
    sc, _ = scene()
    keep = sc.frame_current
    for fid in fids:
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


def V(fid, f):
    cache_files([fid])
    A = NS["verts"][fid]
    return A[min(f, len(A) - 1)]


def nverts(fid):
    cache_files([fid])
    return len(NS["verts"][fid])


# ----------------------------------------------------------------------------- BVH contact

def place(v, yaw, x, z, y=0.0):
    q = gt.roty(np.asarray(v, dtype=np.float64), yaw)
    q[..., 0] += x
    q[..., 1] += y
    q[..., 2] += z
    return q


def _mask(names):
    return np.array([b in names for b in NS["polybone"]])


def _vmask(names):
    return np.array([b in names for b in NS["vertbone"]])


def _tree(fid, f):
    key = (fid, f)
    if key not in NS["trees"]:
        NS["trees"][key] = BVHTree.FromPolygons(NS["verts"][fid][f].tolist(), NS["polys"])
    return NS["trees"][key]


def overlap(actor, target, yaw, x, z, frames=None, tmap=None, amap=None, y=0.0, parts=None):
    """Per-frame BVH face-pair counts. core: actor core x target core. hand: actor hand/forearm faces touching any
    target face. grip: actor arm faces x target torso, or target arm faces x actor torso. Frame f pairs actor amap(f)
    with target tmap(f) (default: same index, the shorter clip held)."""
    cache_files([actor, target])
    va, vt = NS["verts"][actor], NS["verts"][target]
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
        rows.append({"f": int(f), "core": int(sum(1 for i, j in pr if core[i] and core[j])),
                     "hand": int(sum(1 for i, j in pr if hand[i])),
                     "grip": int(sum(1 for i, j in pr if (arms[i] and torso[j]) or (arms[j] and torso[i]))),
                     "total": len(pr)})
    return rows


def summary(rows, keep_frames=False):
    s = {"frames": len(rows), "max_core": max(r["core"] for r in rows),
         "core_frames": sum(r["core"] > 0 for r in rows), "hand_frames": sum(r["hand"] > 0 for r in rows),
         "grip_frames": sum(r["grip"] > 0 for r in rows), "contact_frames": sum(r["total"] > 0 for r in rows),
         "core_frame_list": [r["f"] for r in rows if r["core"] > 0]}
    if keep_frames:
        s["per_frame"] = rows
    return s


def evaluate(actor, target, placement, label=None, keep_frames=False, parts=False, **kw):
    x, z, yaw = placement[:3]
    pd = {} if parts else None
    s = summary(overlap(actor, target, yaw, x, z, parts=pd, **kw), keep_frames)
    s.update({"placement": {"x": round(x, 3), "z": round(z, 3), "yaw": round(yaw, 1)}})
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


def frange(a, b, step):
    n = int(round((b - a) / step))
    return [round(a + i * step, 3) for i in range(n + 1)]


def nearest_clean(rows, ref, key="grip_frames"):
    """Core-free row nearest to a reference placement (x, z, yaw); ties prefer more contact frames."""
    clean = [r for r in rows if r["max_core"] == 0]
    if not clean:
        return None
    rx, rz, ry = ref
    return min(clean, key=lambda r: (round(math.hypot(r["x"] - rx, r["z"] - rz) + abs(pc.ang(r["yaw"] - ry)) / 100, 3),
                                     -r[key]))


def clean_band(rows, yaw=None, x=None):
    """z values of core-free placements along one (yaw, x) line (min, max, and whether contiguous)."""
    sel = sorted([r for r in rows if (yaw is None or r["yaw"] == yaw) and (x is None or r["x"] == x)], key=lambda r: r["z"])
    zs = [r["z"] for r in sel if r["max_core"] == 0]
    if not zs:
        return None
    first = next(i for i, r in enumerate(sel) if r["max_core"] == 0)
    contiguous = all(r["max_core"] == 0 for r in sel[first:])
    return [min(zs), max(zs)] + ([] if contiguous else ["not contiguous"])


# ----------------------------------------------------------------------------- world audits

def member_world(fid, f, root, yaw, base_y):
    return place(V(fid, f), yaw, root[0], root[1], base_y)


def joints_world(fid, f, root, yaw, base_y):
    """Decoded joints (glb_tools forward kinematics) in the same world frame; index 0 is the pelvis."""
    J = pc.F(fid)
    return place(J[min(f, len(J) - 1)], yaw, root[0], root[1], base_y)


def _group_max(vals, mask_by_group):
    out = {}
    for g, m in mask_by_group.items():
        v = vals[m]
        out[g] = round(float(v.max()) * 100, 1) if v.size else None
    return out


def world_audit(fid, root, yaw, base_y, frames=None, start="ring", axis=2, plane=pc.ROPE):
    """Per-clip world audit for one member on ring side 0 (rope plane z = 2.30, apron 2.35-2.95, skirt 2.80):

    - rope plane: for a ring member, how far each part group passes OUT past the rope plane (z > 2.30); for an apron
      member, how far it reaches IN (z < 2.30); split into inside the rope band (0-1.30 m above the mat) and above it;
    - support: foot vertices within 6 cm of the member's surface must stand on it (ring: z < 2.30; apron: 2.35-2.95);
    - platform: vertices below the ring/apron surface (y < 0.85) inside the platform (|x|, |z| < 2.80), and vertices
      below the floor (y < -0.05);
    - post: closest vertex to the post axis (2.80, 2.80);
    - per-frame pelvis world position and lowest vertex height.
    """
    cache_files([fid])
    n = nverts(fid)
    frames = range(n) if frames is None else frames
    vb = {g: _vmask(s) for g, s in GROUPS.items()}
    feet = _vmask(FEET)
    rows = []
    worst = {"band": {g: -99.0 for g in GROUPS}, "above_band": {g: -99.0 for g in GROUPS}}
    for f in frames:
        q = member_world(fid, f, root, yaw, base_y)
        z = q[:, axis]
        h = q[:, 1] - pc.MAT
        cross = (z - plane) if start == "ring" else (plane - z)
        band = (h >= 0.0) & (h <= pc.ROPE_TOP)
        above = h > pc.ROPE_TOP
        r = {"f": int(f), "pelvis": [round(float(v), 3) for v in q[0]] if False else None}
        for g, m in vb.items():
            for key, sel in (("band", band), ("above_band", above)):
                v = cross[m & sel]
                if v.size:
                    worst[key][g] = max(worst[key][g], float(v.max()))
        # support
        low = feet & (q[:, 1] < base_y + 0.06)
        fz = z[low]
        if start == "ring":
            unsupported = int(np.sum(fz > plane))
        elif start == "apron":
            unsupported = int(np.sum((fz < pc.APRON_IN) | (fz > pc.APRON_OUT)))
        else:
            unsupported = 0
        inside = (np.abs(q[:, 0]) < pc.SKIRT) & (np.abs(q[:, 2]) < pc.SKIRT)
        r.update({"unsupported_feet": unsupported,
                  "below_surface_in_platform": int(np.sum(inside & (q[:, 1] < pc.MAT - 0.05))),
                  "below_floor": int(np.sum(q[:, 1] < -0.05)),
                  "post_axis_cm": round(float(np.min(np.hypot(q[:, 0] - pc.POST, q[:, 2] - pc.POST))) * 100, 1),
                  "low_y": round(float(q[:, 1].min()), 3), "max_cross_cm": round(float(cross.max()) * 100, 1)})
        rows.append(r)
    return {
        "root_world_m": [round(float(root[0]), 3), round(float(root[1]), 3)], "yaw_world": round(pc.ang(yaw), 1),
        "base_y": base_y, "start": start,
        "rope_plane_cross_cm": {k: {g: (round(v * 100, 1) if v > -9 else None) for g, v in d.items()} for k, d in worst.items()},
        "frames_crossing_over_5cm": sum(r["max_cross_cm"] > 5 for r in rows),
        "max_unsupported_feet_vertices": max(r["unsupported_feet"] for r in rows),
        "frames_unsupported": sum(r["unsupported_feet"] > 0 for r in rows),
        "max_below_surface_in_platform": max(r["below_surface_in_platform"] for r in rows),
        "max_below_floor": max(r["below_floor"] for r in rows),
        "min_post_axis_cm": min(r["post_axis_cm"] for r in rows),
    }


def crossing_profile(fid, root, yaw, base_y, plane=pc.ROPE, axis=2, band=0.05):
    """Body crossing a vertical plane (rope plane by default): per frame the pelvis position and, for vertices within
    `band` of the plane, the lowest/highest height above the mat (or above the floor for base 0). Summary: the frame
    where the pelvis crosses, the lowest torso/leg vertex height while the pelvis is within 0.35 m of the plane."""
    n = nverts(fid)
    rows = []
    tmask, lmask = _vmask(TORSO), _vmask(LEGS)
    for f in range(n):
        q = member_world(fid, f, root, yaw, base_y)
        pel = joints_world(fid, f, root, yaw, base_y)[0]
        near = np.abs(q[:, axis] - plane) < band
        ref = pc.MAT if base_y >= pc.MAT - 1e-6 else 0.0
        rows.append({"f": f, "pelvis": [round(float(v), 3) for v in pel],
                     "near_min_h": round(float(q[near, 1].min() - ref), 3) if near.any() else None,
                     "near_torso_min_h": round(float(q[near & tmask, 1].min() - ref), 3) if (near & tmask).any() else None,
                     "near_legs_min_h": round(float(q[near & lmask, 1].min() - ref), 3) if (near & lmask).any() else None,
                     "max_axis": round(float(q[:, axis].max()), 3)})
    pel = [r["pelvis"][axis] for r in rows]
    cross = next((r["f"] for r in rows if r["pelvis"][axis] >= plane), None)
    close = [r for r in rows if abs(r["pelvis"][axis] - plane) < 0.35]
    tors = [r["near_torso_min_h"] for r in close if r["near_torso_min_h"] is not None]
    legs = [r["near_legs_min_h"] for r in close if r["near_legs_min_h"] is not None]
    return {"pelvis_cross_frame": cross,
            "pelvis_at_cross_m": rows[cross]["pelvis"] if cross is not None else None,
            "torso_min_height_at_plane_m": min(tors) if tors else None,
            "legs_min_height_at_plane_m": min(legs) if legs else None,
            "pelvis_axis_range_m": [round(min(pel), 3), round(max(pel), 3)],
            "end_pelvis_m": rows[-1]["pelvis"], "frames": len(rows), "per_frame": rows}


# ----------------------------------------------------------------------------- Package J jobs

FRONT_LOCKUP, KIND8, KIND8_REL, KIND4, KIND4_REL = pc.FRONT_LOCKUP, pc.KIND8, pc.KIND8_REL, pc.KIND4, pc.KIND4_REL
APRON_MOVES, SANDBOX_MOVES = pc.APRON_MOVES, pc.SANDBOX_MOVES


def _lockup_rows(lock, rel, yaws, xs, zs):
    a = sweep(*lock, yaws, xs, zs)
    b = sweep(*rel, yaws, xs, zs)
    rows = []
    for p, q in zip(a, b):
        rows.append({"yaw": p["yaw"], "x": p["x"], "z": p["z"], "lockup_max_core": p["max_core"], "lockup_core_frames": p["core_frames"],
                     "lockup_grip_frames": p["grip_frames"], "lockup_hand_frames": p["hand_frames"],
                     "release_max_core": q["max_core"], "release_core_frames": q["core_frames"],
                     "release_grip_frames": q["grip_frames"], "release_hand_frames": q["hand_frames"]})
    return a, b, rows


def job_apron_lockups(R):
    yaws, xs, zs = [170.0, 175.0, 180.0, 185.0, 190.0], frange(-0.10, 0.10, 0.05), frange(0.40, 1.20, 0.02)
    out = {"grid": {"yaw": yaws, "x": xs, "z": zs}}
    for name, lock, rel in (("kind8", KIND8, KIND8_REL), ("kind4", KIND4, KIND4_REL)):
        a, b, rows = _lockup_rows(lock, rel, yaws, xs, zs)
        out[name] = {"lockup": list(lock), "release": list(rel), "rows": rows,
                     "lockup_clean_band_x0_yaw180": clean_band(a, 180.0, 0.0),
                     "release_clean_band_x0_yaw180": clean_band(b, 180.0, 0.0),
                     "clean_band_by_line": {f"{y}/{x}": [clean_band(a, y, x), clean_band(b, y, x)] for y in yaws for x in xs},
                     "at_front_lockup_0.74": [evaluate(*lock, FRONT_LOCKUP), evaluate(*rel, FRONT_LOCKUP)]}
    R["apron_lockups"] = out


def _choose_lockup(R, name):
    import recommend
    return recommend.lockup(R, name)


def job_apron_grab(R):
    """Grab contact across the ropes. Ring grabber (11892 f13-14, 11893 f20-21) against an apron target in 11745 on
    the track facing the ring; apron grabber (11903 / 11902, frames of maximum hand reach; 11892/11893 for comparison)
    against a ring target in 11737 facing the ropes. The target is placed in front at yaw 180 (face to face), x = 0,
    and the pelvis separation is converted to the grabber's world root on side 0."""
    out = {}
    stance_n = {11745: 25, 11737: 31}
    cases = [("ring_grabber_11892", 11892, (13, 14), 11745), ("ring_grabber_11893", 11893, (20, 21), 11745),
             ("apron_grabber_11903", 11903, None, 11737), ("apron_grabber_11902", 11902, None, 11737),
             ("apron_grabber_11892", 11892, (13, 14), 11737), ("apron_grabber_11893", 11893, (20, 21), 11737)]
    for key, fid, win, target in cases:
        A = pc.F(fid)
        if win is None:
            reach = [max(A[f, gt.J("left-hand"), 2], A[f, gt.J("right-hand"), 2]) for f in range(len(A))]
            fmax = int(np.argmax(reach))
            win = (max(0, fmax - 1), min(len(A) - 1, fmax + 1))
        frames = list(range(win[0], win[1] + 1))
        nst = stance_n[target]
        prof = []
        for z in frange(0.30, 1.60, 0.02):
            rows = overlap(fid, target, 180.0, 0.0, z, frames=frames, tmap=lambda f, n=nst: f % n)
            prof.append({"z": z, "core": max(r["core"] for r in rows), "grip": max(r["grip"] for r in rows),
                         "hand": max(r["hand"] for r in rows), "total": max(r["total"] for r in rows)})
        ok = [p["z"] for p in prof if p["core"] == 0 and p["grip"] > 0]
        hand_ok = [p["z"] for p in prof if p["core"] == 0 and p["hand"] > 0]
        T = pc.F(target)
        pel_a = [float(A[f, 0, 2]) for f in frames]
        tz = [float(T[f % nst, 0, 2]) for f in frames]
        sep = None
        if ok:
            # target pelvis z (actor frame) - grabber pelvis z; target clip faces -z after yaw 180, so its pelvis z flips
            sep = [round((min(ok) - max(tz) - max(pel_a)) * 100, 1), round((max(ok) - min(tz) - min(pel_a)) * 100, 1)]
        e = {"grabber": fid, "window": list(win), "target_stance": target, "profile": prof,
             "clean_grip_z_band_m": [min(ok), max(ok)] if ok else None,
             "clean_hand_z_band_m": [min(hand_ok), max(hand_ok)] if hand_ok else None,
             "pelvis_separation_units": sep, "grabber_pelvis_window_z_m": [round(min(pel_a), 3), round(max(pel_a), 3)]}
        ring = key.startswith("ring")
        if ok:
            # side 0: the apron member stands on the track (z 2.65); its partner's root is 2.65 - z (both pelvis offsets
            # are folded into the clean placement band). For the apron grabber the target (ring member) root is 2.65 - z.
            if ring:
                e["grabber_root_world_z_band_m"] = [round(pc.APRON_TRACK - max(ok), 3), round(pc.APRON_TRACK - min(ok), 3)]
                e["grabber_pelvis_world_z_band_m"] = [round(pc.APRON_TRACK - max(ok) + max(pel_a), 3), round(pc.APRON_TRACK - min(ok) + max(pel_a), 3)]
            else:
                e["target_root_world_z_band_m"] = [round(pc.APRON_TRACK - max(ok), 3), round(pc.APRON_TRACK - min(ok), 3)]
        out[key] = e
    R["apron_grab"] = out


def job_apron_moves(R):
    """Every apron grapple move/counter: frame-0 alignment to the lock-up it continues (kind 8 for 145-148, kind 4
    for 149-152), BVH at the alignment, at the lock-up placement and the nearest clean placement of a local sweep."""
    p8, p4 = _choose_lockup(R, "kind8"), _choose_lockup(R, "kind4")
    out = []
    for label, a, t, slots, kind, role in APRON_MOVES:
        cache_files([a, t])
        lock, lp = (KIND8, p8) if kind == "kind8" else (KIND4, p4)
        LA, LT = pc.F(lock[0]), pc.F(lock[1])
        if role == "move":
            _, lt = pc.pair_world(LA, LT, 0, 0, lp)
            al = pc.align_placement(lt, pc.F(t)[0])
        else:
            al = pc.counter_alignment(LA, LT, lp, pc.F(t))
        ax, az, ay = al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"]
        res = {"move": label, "actor": a, "target": t, "slots": slots, "lockup": kind, "role": role,
               "lockup_placement": list(lp), "alignment": al, "at_alignment": evaluate(a, t, (ax, az, ay), parts=True)}
        if role == "move":
            res["at_lockup_placement"] = evaluate(a, t, lp, parts=True)
        n = max(nverts(a), nverts(t))
        rows = sweep(a, t, frange(round(ay) - 15, round(ay) + 15, 5.0), frange(round(ax, 2) - 0.15, round(ax, 2) + 0.15, 0.05),
                     frange(round(az, 2) - 0.30, round(az, 2) + 0.30, 0.05), list(range(0, n, 2)))
        best = nearest_clean(rows, (ax, az, ay))
        res["local_sweep"] = {"placements": len(rows), "frame_stride": 2, "clean_placements": sum(r["max_core"] == 0 for r in rows)}
        if best:
            res["nearest_clean"] = evaluate(a, t, (best["x"], best["z"], best["yaw"]), parts=True)
        out.append(res)
    R["apron_moves"] = out


def platform_metrics(fid, root, yaw, base_y):
    """Rope/platform metrics for one member: vertex-frames (and max depth) inside the apron/skirt block
    (2.30 <= z < 2.80, y < 0.86), sunk into the ring mat (z < 2.30, y < 0.85) or below the floor (y < -0.05), and the
    lowest torso vertex height above the mat within 5 cm of the rope plane (None when the torso never reaches it)."""
    tmask = _vmask(TORSO)
    block = sink = below = 0
    bd = sd = fd = 0.0
    tmin = None
    for f in range(nverts(fid)):
        q = member_world(fid, f, root, yaw, base_y)
        z, y = q[:, 2], q[:, 1]
        b = (z >= pc.ROPE) & (z < pc.SKIRT) & (y < pc.MAT - 0.04)
        sk = (z < pc.ROPE) & (y < pc.MAT - 0.05)
        fl = y < -0.05
        block, sink, below = block + int(b.sum()), sink + int(sk.sum()), below + int(fl.sum())
        if b.any():
            bd = max(bd, float(np.max(pc.MAT - y[b])))
        if sk.any():
            sd = max(sd, float(np.max(pc.MAT - y[sk])))
        if fl.any():
            fd = max(fd, float(np.max(-y[fl])))
        near = (np.abs(z - pc.ROPE) < 0.05) & tmask
        if near.any():
            h = float(y[near].min() - pc.MAT)
            tmin = h if tmin is None else min(tmin, h)
    return {"apron_block_vertex_frames": block, "apron_block_max_depth_cm": round(bd * 100, 1),
            "mat_sink_vertex_frames": sink, "mat_sink_max_depth_cm": round(sd * 100, 1),
            "below_floor_vertex_frames": below, "below_floor_max_depth_cm": round(fd * 100, 1),
            "torso_min_height_at_rope_plane_m": None if tmin is None else round(tmin, 3)}


def _move_world(label, a, t, kind, role, place_):
    """World audit of one move at the side-0 apron anchor (pkgj_common.move_anchor)."""
    lp = place_["kind8"] if kind == "kind8" else place_["kind4"]
    a_root, a_yaw, r_root, r_yaw, starts = pc.move_anchor(kind, role, lp, place_["move"])
    return {"actor": world_audit(a, a_root, a_yaw, pc.MAT, start=starts[0]),
            "receiver": world_audit(t, r_root, r_yaw, pc.MAT, start=starts[1]),
            "actor_platform": platform_metrics(a, a_root, a_yaw, pc.MAT),
            "receiver_platform": platform_metrics(t, r_root, r_yaw, pc.MAT),
            "actor_root": [round(float(v), 3) for v in a_root], "actor_yaw": round(pc.ang(a_yaw), 1),
            "receiver_root": [round(float(v), 3) for v in r_root], "receiver_yaw": round(pc.ang(r_yaw), 1)}


def job_apron_world(R):
    """World clearance at the side-0 anchor: lock-ups/releases at their recommended placement and every move at its
    recommended placement (recommend.py), plus the ring member's root against the 2.00 m wall-sphere limit."""
    import recommend
    rec = recommend.choose(R)
    out = {"anchor": "apron member on the 1D track (0, 2.65) facing the ring (yaw 180); ring member derived", "lockups": {}, "moves": {}}
    for name, lock, rel, apron in (("kind8", KIND8, KIND8_REL, "receiver"), ("kind4", KIND4, KIND4_REL, "actor")):
        p = rec[name]
        a_root, a_yaw, r_root, r_yaw = pc.apron_anchor(p, apron)
        sa, sr = ("ring", "apron") if apron == "receiver" else ("apron", "ring")
        ring_root = a_root if apron == "receiver" else r_root
        e = {"placement": list(p), "ring_member_root_z_m": round(float(ring_root[1]), 3),
             "ring_member_within_wall_sphere_limit": bool(ring_root[1] <= pc.RING_LIMIT + 1e-9)}
        for which, (A, T) in (("lockup", lock), ("release", rel)):
            e[which] = {"actor": world_audit(A, a_root, a_yaw, pc.MAT, start=sa), "receiver": world_audit(T, r_root, r_yaw, pc.MAT, start=sr),
                        "actor_platform": platform_metrics(A, a_root, a_yaw, pc.MAT), "receiver_platform": platform_metrics(T, r_root, r_yaw, pc.MAT)}
        out["lockups"][name] = e
    for label, a, t, slots, kind, role in APRON_MOVES:
        mp = rec["moves"].get(label)
        if not mp:
            continue
        out["moves"][label] = _move_world(label, a, t, kind, role, {"kind8": rec["kind8"], "kind4": rec["kind4"], "move": mp})
    R["apron_world"] = out


WALLS = {"skirt": {"band": (0.0, 0.90), "plane": 2.80}, "barricade": {"band": (0.0, 1.00), "plane": 5.30}}


def job_wall_crash(R):
    """State 21: a whipped runner (11839) meets a solid outside wall, plays 12005 (impact) then 12004 (success) or
    12003 (failure, -> 50). The runner faces the wall (+Z), its wall sphere touching (pelvis at plane - 0.30). Each
    clip of the chain is drawn as-is (AnimationPlayer: body root carried, next frame 0 drawn at the root) and
    re-based (next frame-0 pelvis on the previous final pelvis). Penetration = max vertex depth past the wall plane
    inside the wall's height band; above-band lean is reported separately."""
    out = {}
    chain = {"success": [12005, 12004], "failure": [12005, 12003], "variant_12006_12007": [12005, 12007]}
    for wall, w in WALLS.items():
        plane = w["plane"]
        lo, hi = w["band"]
        e = {"plane_z_m": plane, "band_m": [lo, hi]}
        run = pc.F(11839)
        # runner pelvis on the sphere limit: root z = plane - 0.30 - pelvis z offset of the run pose
        f_run = 0
        root0 = np.array([0.0, plane - pc.BODY_RADIUS - float(run[f_run, 0, 2])])
        for name, seq in chain.items():
            for mode in ("as_is", "rebased"):
                root = root0.copy()
                prev_last = member_world(11839, f_run, root, 0.0, 0.0)
                rows = []
                for fid in seq:
                    X = pc.F(fid)
                    if mode == "rebased":
                        root = np.array([prev_last[0, 0] - X[0, 0, 0], prev_last[0, 2] - X[0, 0, 2]])
                    pen = above = -9.0
                    deep = None
                    for f in range(nverts(fid)):
                        q = member_world(fid, f, root, 0.0, 0.0)
                        inb = (q[:, 1] >= lo) & (q[:, 1] <= hi)
                        d = q[inb, 2] - plane
                        if d.size and d.max() > pen:
                            pen, deep = float(d.max()), f
                        d2 = q[q[:, 1] > hi, 2] - plane
                        if d2.size:
                            above = max(above, float(d2.max()))
                    first = member_world(fid, 0, root, 0.0, 0.0)
                    rows.append({"clip": fid, "start_jump_cm": pc.max_cm(prev_last, first), "max_penetration_in_band_cm": round(pen * 100, 1),
                                 "deepest_frame": deep, "max_past_plane_above_band_cm": round(above * 100, 1) if above > -9 else None,
                                 "root_start_z_m": round(float(root[1]), 3)})
                    body = root + pc.rot_xz(pc.travel_xz(X, len(X) - 1), 0.0)
                    prev_last = member_world(fid, len(X) - 1, root, 0.0, 0.0)
                    root = body
                e[f"{name}_{mode}"] = rows
        out[wall] = e
    # Required wall clearance: how far ahead of the 12005 frame-0 pelvis the wall plane must be for zero in-band
    # penetration (as-is chain, root motion carried), and the residual penetration if wall push-out clamps the pelvis
    # at the 0.30 m sphere limit on every frame (pose drawn around the clamped pelvis).
    req = {}
    for wall, w in WALLS.items():
        lo, hi = w["band"]
        for name, seq in chain.items():
            root = np.zeros(2)
            p_start = None
            need = clamp = -9.0
            for fid in seq:
                X = pc.F(fid)
                for f in range(nverts(fid)):
                    q = member_world(fid, f, root, 0.0, 0.0)
                    pel = joints_world(fid, f, root, 0.0, 0.0)[0]
                    if p_start is None:
                        p_start = float(pel[2])
                    inb = (q[:, 1] >= lo) & (q[:, 1] <= hi)
                    if inb.any():
                        need = max(need, float(q[inb, 2].max()) - p_start)
                        clamp = max(clamp, float(q[inb, 2].max() - pel[2]) - pc.BODY_RADIUS)
                root = root + pc.rot_xz(pc.travel_xz(X, len(X) - 1), 0.0)
            req[f"{wall}_{name}"] = {"wall_distance_needed_from_12005_f0_pelvis_m": round(need, 3),
                                     "penetration_at_sphere_contact_cm": round((need - pc.BODY_RADIUS) * 100, 1),
                                     "residual_penetration_with_pelvis_clamped_cm": round(clamp * 100, 1)}
        # 12005 alone
        need1 = -9.0
        for f in range(nverts(12005)):
            q = member_world(12005, f, (0.0, 0.0), 0.0, 0.0)
            inb = (q[:, 1] >= lo) & (q[:, 1] <= hi)
            need1 = max(need1, float(q[inb, 2].max()) - float(pc.F(12005)[0, 0, 2]))
        req[f"{wall}_12005_only"] = {"wall_distance_needed_from_12005_f0_pelvis_m": round(need1, 3),
                                     "penetration_at_sphere_contact_cm": round((need1 - pc.BODY_RADIUS) * 100, 1)}
    out["required_clearance"] = req
    # facing: which way the impact pose leans relative to the wall
    X = pc.F(12005)
    out["impact_facing"] = {"pelvis_f0": [round(float(v), 3) for v in X[0, 0]], "pelvis_last": [round(float(v), 3) for v in X[-1, 0]],
                            "head_last_rel_pelvis": [round(float(v), 3) for v in X[-1, gt.J("head")] - X[-1, 0]],
                            "hands_last_rel_pelvis": [[round(float(v), 3) for v in X[-1, gt.J(j)] - X[-1, 0]] for j in ("left-hand", "right-hand")]}
    R["wall_crash"] = out


OVER_TOP = [12143, 12144, 12151, 12908, 12909, 12911, 12145, 12146, 12152, 13054, 13055, 13058, 13059, 12162, 12163, 12910]


def _travel_yaw(fid):
    X = pc.F(fid)
    d = X[-1, 0] - X[0, 0]
    return math.degrees(math.atan2(d[0], d[2])) if math.hypot(d[0], d[2]) > 0.2 else 0.0


def job_over_the_top(R):
    """State 112 candidates oriented so the root travel points out of the ring (+Z on side 0), started inside the
    ropes with the wall sphere touching (pelvis z = 2.00), base y = 0.90 (ring). Also the barricade hypothesis for
    the same-level 1305x falls (floor base y = 0, pelvis 0.30 m before the barricade plane z = 5.30, band 0-1.00)."""
    out = {}
    for fid in OVER_TOP:
        X = pc.F(fid)
        ty = _travel_yaw(fid)
        yaw = -ty            # rotate the travel bearing onto +Z
        p0 = pc.rot_xz((X[0, 0, 0], X[0, 0, 2]), yaw)
        e = {"travel_bearing_clip_deg": round(ty, 1), "world_yaw": round(pc.ang(yaw), 1),
             "faces": "ropes (falls forward)" if abs(pc.ang(ty)) < 90 else "ring (falls backward)"}
        for label, start_z, base, plane, band_top, start in (("ring_rope", pc.RING_LIMIT, pc.MAT, pc.ROPE, pc.ROPE_TOP, "ring"),
                                                             ("floor_barricade", pc.BARRICADE - pc.BODY_RADIUS, 0.0, pc.BARRICADE, 1.00, "floor")):
            root = np.array([-p0[0], start_z - p0[1]])
            prof = crossing_profile(fid, root, yaw, base, plane=plane)
            prof.pop("per_frame")
            aud = world_audit(fid, root, yaw, base, start=start if start == "ring" else "floor", plane=plane)
            last = member_world(fid, nverts(fid) - 1, root, yaw, base)
            feet = _vmask(FEET)
            e[label] = {"root_world_m": [round(float(v), 3) for v in root], "crossing": prof,
                        "end_pelvis_world_m": [round(float(v), 3) for v in joints_world(fid, nverts(fid) - 1, root, yaw, base)[0]],
                        "end_low_y_m": round(float(last[:, 1].min()), 3),
                        "end_feet_z_m": [round(float(last[feet, 2].min()), 3), round(float(last[feet, 2].max()), 3)],
                        "below_surface_in_platform": aud["max_below_surface_in_platform"], "below_floor": aud["max_below_floor"]}
        e["start_sweep_ring"] = fall_start_sweep(fid, yaw, p0)
        if fid in (13054, 13055, 13058, 13059):
            e["start_sweep_barricade"] = barricade_start_sweep(fid, yaw, p0)
        out[str(fid)] = e
    R["over_the_top"] = out


def fall_start_sweep(fid, yaw, p0, z0s=None):
    """Start pelvis z0 (world, side 0) from 1.40 to 2.60 for a clip played from the ring (base 0.90) with its travel
    pointing out. Per start: vertex-frames inside the apron/skirt block (2.30 <= z < 2.80, y < 0.86), vertex-frames
    sunk into the ring mat (z < 2.30, y < 0.85), the lowest torso vertex height above the mat within 5 cm of the
    rope plane, and the final pelvis / feet. Summary: the start band free of block and mat penetration."""
    z0s = frange(1.40, 3.00, 0.02) if z0s is None else z0s
    tmask, feet = _vmask(TORSO), _vmask(FEET)
    n = nverts(fid)
    rows = []
    for z0 in z0s:
        root = np.array([-p0[0], z0 - p0[1]])
        block = sink = 0
        bdepth = sdepth = 0.0
        tmin = None
        for f in range(n):
            q = member_world(fid, f, root, yaw, pc.MAT)
            z, y = q[:, 2], q[:, 1]
            bsel = (z >= pc.ROPE) & (z < pc.SKIRT) & (y < pc.MAT - 0.04)
            ssel = (z < pc.ROPE) & (y < pc.MAT - 0.05)
            block += int(np.sum(bsel))
            sink += int(np.sum(ssel))
            if bsel.any():
                bdepth = max(bdepth, float(np.max(pc.MAT - y[bsel])))
            if ssel.any():
                sdepth = max(sdepth, float(np.max(pc.MAT - y[ssel])))
            near = (np.abs(z - pc.ROPE) < 0.05) & tmask
            if near.any():
                h = float(y[near].min() - pc.MAT)
                tmin = h if tmin is None else min(tmin, h)
        last = member_world(fid, n - 1, root, yaw, pc.MAT)
        pel = joints_world(fid, n - 1, root, yaw, pc.MAT)[0]
        rows.append({"z0": z0, "apron_block_vertex_frames": block, "mat_sink_vertex_frames": sink,
                     "apron_block_max_depth_cm": round(bdepth * 100, 1), "mat_sink_max_depth_cm": round(sdepth * 100, 1),
                     "torso_min_height_at_rope_plane_m": None if tmin is None else round(tmin, 3),
                     "end_pelvis_m": [round(float(v), 3) for v in pel],
                     "end_feet_z_m": [round(float(last[feet, 2].min()), 3), round(float(last[feet, 2].max()), 3)]})
    clean = [r["z0"] for r in rows if r["apron_block_vertex_frames"] == 0 and r["mat_sink_vertex_frames"] == 0]
    tol = [r["z0"] for r in rows if r["apron_block_max_depth_cm"] <= 5.0 and r["mat_sink_max_depth_cm"] <= 5.0]
    nom = min(rows, key=lambda r: abs(r["z0"] - pc.RING_LIMIT))
    best = min((r for r in rows if r["z0"] in clean), key=lambda r: abs(r["z0"] - pc.RING_LIMIT)) if clean else None
    best_tol = min((r for r in rows if r["z0"] in tol), key=lambda r: abs(r["z0"] - pc.RING_LIMIT)) if tol else None
    return {"z0_range": [z0s[0], z0s[-1]], "clean_z0": [min(clean), max(clean)] if clean else None,
            "clean_contiguous": bool(clean) and len(clean) == int(round((max(clean) - min(clean)) / 0.02)) + 1,
            "clean_z0_within_5cm_depth": [min(tol), max(tol)] if tol else None,
            "at_2.00": nom, "clean_nearest_2.00": best, "within_5cm_nearest_2.00": best_tol, "rows": rows}


def barricade_start_sweep(fid, yaw, p0):
    """Floor-level reading: start pelvis 4.20-5.20 before a barricade plane z = 5.30 (band 0-1.00, slab 0.12 thick),
    base y 0. Per start: barricade vertex-frames, torso height at the plane, end pelvis."""
    tmask = _vmask(TORSO)
    n = nverts(fid)
    rows = []
    for z0 in frange(4.20, 5.20, 0.02):
        root = np.array([-p0[0], z0 - p0[1]])
        slab = 0
        tmin = None
        for f in range(n):
            q = member_world(fid, f, root, yaw, 0.0)
            z, y = q[:, 2], q[:, 1]
            slab += int(np.sum((z >= pc.BARRICADE) & (z <= pc.BARRICADE + 0.12) & (y <= 1.00)))
            near = (np.abs(z - pc.BARRICADE) < 0.05) & tmask
            if near.any():
                h = float(y[near].min())
                tmin = h if tmin is None else min(tmin, h)
        pel = joints_world(fid, n - 1, root, yaw, 0.0)[0]
        rows.append({"z0": z0, "barricade_vertex_frames": slab, "torso_min_height_at_plane_m": None if tmin is None else round(tmin, 3),
                     "end_pelvis_m": [round(float(v), 3) for v in pel]})
    clean = [r["z0"] for r in rows if r["barricade_vertex_frames"] == 0]
    return {"clean_z0": [min(clean), max(clean)] if clean else None, "rows": rows,
            "best": min(rows, key=lambda r: (r["barricade_vertex_frames"], -(r["torso_min_height_at_plane_m"] or -9)))}


def job_apron_corner(R):
    """Apron corner c0 geometry. 11745 (apron stance) and the side-step walk clips 11754/11757 at the tangential
    limit (1.78, 2.65) facing the ring; three candidate continuations to side 1 sampled with 11745: (a) the L path
    along both 1D tracks through (2.65, 2.65), (b) the straight chord (1.78, 2.65) -> (2.65, 1.78), (c) an arc about
    the post that keeps the post clearance of the side-0 limit. For every sample: closest vertex to the post axis,
    deepest vertex inside the ring square (x and z < 2.30, inside the ropes), farthest vertex beyond the apron edge
    (2.95), pelvis distance to the post axis and to the turnbuckle segment (2.30, 2.30)-(2.80, 2.80)."""
    out = {}
    lim, trk = pc.APRON_LIMIT, pc.APRON_TRACK

    def sample(fid, f, root, yaw):
        q = member_world(fid, f, root, yaw, pc.MAT)
        post = float(np.min(np.hypot(q[:, 0] - pc.POST, q[:, 2] - pc.POST)))
        inside = np.minimum(pc.ROPE - q[:, 0], pc.ROPE - q[:, 2])
        beyond = np.maximum(q[:, 0], q[:, 2]) - pc.APRON_OUT
        # turnbuckle: distance of vertices (in the rope band) from the segment (2.30,2.30)-(2.80,2.80)
        band = (q[:, 1] - pc.MAT >= 0.0) & (q[:, 1] - pc.MAT <= pc.ROPE_TOP)
        s = np.clip(((q[:, 0] - pc.ROPE) + (q[:, 2] - pc.ROPE)) / 2.0, 0.0, 0.5)
        tb = np.hypot(q[:, 0] - (pc.ROPE + s), q[:, 2] - (pc.ROPE + s))
        pel = joints_world(fid, f, root, yaw, pc.MAT)[0]
        return {"root": [round(float(root[0]), 3), round(float(root[1]), 3)], "yaw": round(pc.ang(yaw), 1),
                "post_axis_min_cm": round(post * 100, 1), "pelvis_post_axis_cm": round(float(math.hypot(pel[0] - pc.POST, pel[2] - pc.POST)) * 100, 1),
                "inside_ring_square_max_cm": round(float(inside.max()) * 100, 1),
                "beyond_apron_edge_max_cm": round(float(beyond.max()) * 100, 1),
                "turnbuckle_min_cm": round(float(tb[band].min()) * 100, 1) if band.any() else None}

    out["at_limit"] = {str(fid): [sample(fid, f, (lim, trk), 180.0) for f in range(0, nverts(fid), 4)] for fid in (11745, 11754, 11757)}
    paths = {}
    n = 13
    # (a) L path: along side 0 to x = 2.65, turn 90, along side 1 to z = 1.78
    a_pts = [((lim + (trk - lim) * i / (n // 2), trk), 180.0) for i in range(n // 2 + 1)] + \
            [((trk, trk - (trk - lim) * i / (n // 2)), 180.0 - 90.0 * i / (n // 2)) for i in range(1, n // 2 + 1)]
    b_pts = [((lim + (trk - lim) * i / (n - 1), trk - (trk - lim) * i / (n - 1)), 180.0 - 90.0 * i / (n - 1)) for i in range(n)]
    r_lim = math.hypot(pc.POST - lim, pc.POST - trk)
    a0, a1 = math.atan2(trk - pc.POST, lim - pc.POST), math.atan2(lim - pc.POST, trk - pc.POST)
    # arc about the post through both limit points, going the short way (inside, toward the ring)
    da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
    c_pts = [((pc.POST + r_lim * math.cos(a0 + da * i / (n - 1)), pc.POST + r_lim * math.sin(a0 + da * i / (n - 1))), 180.0 - 90.0 * i / (n - 1))
             for i in range(n)]
    for name, pts in (("L_through_265_265", a_pts), ("chord", b_pts), ("arc_about_post_r%.2f" % r_lim, c_pts)):
        rows = [sample(11745, 0, np.array(p), y) for p, y in pts]
        paths[name] = {"samples": rows, "min_post_axis_cm": min(r["post_axis_min_cm"] for r in rows),
                       "max_inside_ring_square_cm": max(r["inside_ring_square_max_cm"] for r in rows),
                       "max_beyond_apron_edge_cm": max(r["beyond_apron_edge_max_cm"] for r in rows),
                       "min_turnbuckle_cm": min(r["turnbuckle_min_cm"] for r in rows if r["turnbuckle_min_cm"] is not None)}
    out["paths"] = paths
    R["apron_corner"] = out


HANDLING_ACTORS = [12066, 12068, 12070, 12072]
HANDLING_RECEIVERS = [12065, 12067, 12069, 12071, 12073]
CORNER_FRONT, CORNER_BACK = (0.0, 0.70, 180.0), (0.0, 0.38, 0.0)   # approved Package I corner placements


def job_handling(R):
    """Handling-state candidates (uncatalogued 12061-12073 family). For every standing actor half (starts in 12519)
    against every receiver half (starts in a stuck-in-corner pose): a face-to-face (yaw 180) and a from-behind
    (yaw 0) sweep, x -0.10..0.10, z 0.30-1.20 (0.03), every third sample; the best core-free placement by hand and
    grip contact frames scores the pairing. Also BVH at the Package I corner placements for the corner climbs
    12099/12100, 12101/12102 and the corner whip starts 11991/11992, 11993/11994."""
    out = {"pairs": [], "corner_links": {}}
    for a in HANDLING_ACTORS:
        for t in HANDLING_RECEIVERS:
            cache_files([a, t])
            n = max(nverts(a), nverts(t))
            frames = list(range(0, n, 3))
            rows = sweep(a, t, [170.0, 180.0, 190.0, -10.0, 0.0, 10.0], [-0.10, 0.0, 0.10], frange(0.30, 1.20, 0.03), frames)
            clean = [r for r in rows if r["max_core"] == 0]
            best = max(clean, key=lambda r: (r["hand_frames"] + r["grip_frames"], -r["z"])) if clean else None
            out["pairs"].append({"actor": a, "receiver": t, "placements": len(rows), "clean": len(clean), "frames_sampled": len(frames),
                                 "best": best, "contact_frames_max": (best["hand_frames"] + best["grip_frames"]) if best else 0})
    for label, a, t, p in (("12099/12100 front corner climb", 12099, 12100, CORNER_FRONT), ("12101/12102 back corner climb", 12101, 12102, CORNER_BACK),
                           ("11991/11992 corner whip start kind 2", 11991, 11992, CORNER_FRONT), ("11993/11994 corner whip start kind 4", 11993, 11994, CORNER_FRONT)):
        out["corner_links"][label] = evaluate(a, t, p, parts=True)
    R["handling"] = out


def job_recommended_eval(R):
    import recommend
    rec = recommend.choose(R)
    out = {"recommended": {k: v for k, v in rec.items() if k != "rules"}, "lockups": {}, "moves": {}}
    for name, lock, rel in (("kind8", KIND8, KIND8_REL), ("kind4", KIND4, KIND4_REL)):
        out["lockups"][name] = {"lockup": evaluate(*lock, rec[name], parts=True, keep_frames=True),
                                "release": evaluate(*rel, rec[name], parts=True, keep_frames=True)}
    for label, a, t, *_ in APRON_MOVES:
        p = rec["moves"].get(label)
        if p:
            out["moves"][label] = evaluate(a, t, p, parts=True)
    R["recommended_eval"] = out


JOBS = {"apron_lockups": job_apron_lockups, "apron_grab": job_apron_grab, "apron_moves": job_apron_moves,
        "apron_world": job_apron_world, "wall_crash": job_wall_crash, "over_the_top": job_over_the_top,
        "apron_corner": job_apron_corner, "handling": job_handling, "recommended_eval": job_recommended_eval}


# ----------------------------------------------------------------------------- live display and renders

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
    me.from_pydata([tuple(eng(c)) for c in cs], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6),
                                                    (0, 2, 6, 4), (1, 5, 7, 3)])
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
    return c


def apron_props(x0=-1.3, x1=1.3, z0=1.0, z1=4.4, corner=False):
    """Ring side 0 in world coordinates: mat (y 0.90) to the ropes, three rope lines at z = 2.30, apron 2.35-2.95
    (y 0.90), skirt at 2.80 down to the floor, floor (y 0). With corner=True: corner c0 with both sides, turnbuckle
    segment and post (2.80, 2.80)."""
    c = clear_props()
    M = pc.MAT
    if not corner:
        _box(PFX + "mat", c, (x0, M - 0.04, z0), (x1, M, pc.ROPE), COLORS["mat"])
        _box(PFX + "apron", c, (x0, M - 0.04, pc.APRON_IN), (x1, M, pc.APRON_OUT), COLORS["apron"])
        _box(PFX + "skirt", c, (x0, 0.0, pc.SKIRT - 0.01), (x1, M - 0.04, pc.SKIRT + 0.01), COLORS["skirt"])
        _box(PFX + "floor", c, (x0, -0.03, pc.SKIRT), (x1, 0.0, z1), COLORS["floor"])
        for k, h in enumerate(pc.ROPE_LINES):
            _box(f"{PFX}rope{k}", c, (x0, M + h - 0.015, pc.ROPE - 0.015), (x1, M + h + 0.015, pc.ROPE + 0.015), COLORS["rope"])
        return c
    lo = 0.9
    _box(PFX + "mat", c, (lo, M - 0.04, lo), (pc.ROPE, M, pc.ROPE), COLORS["mat"])
    _box(PFX + "apron0", c, (lo, M - 0.04, pc.APRON_IN), (pc.APRON_BOX_HALF, M, pc.APRON_OUT), COLORS["apron"])
    _box(PFX + "apron1", c, (pc.APRON_IN, M - 0.04, lo), (pc.APRON_OUT, M, pc.APRON_BOX_HALF), COLORS["apron"])
    _box(PFX + "gap0", c, (pc.APRON_BOX_HALF, M - 0.04, pc.APRON_IN), (pc.SKIRT, M - 0.02, pc.SKIRT), COLORS["ghost"])
    _box(PFX + "gap1", c, (pc.APRON_IN, M - 0.04, pc.APRON_BOX_HALF), (pc.SKIRT, M - 0.02, pc.APRON_IN), COLORS["ghost"])
    _box(PFX + "floor", c, (lo, -0.03, lo), (3.6, 0.0, 3.6), COLORS["floor"])
    for k, h in enumerate(pc.ROPE_LINES):
        _box(f"{PFX}ropez{k}", c, (lo, M + h - 0.015, pc.ROPE - 0.015), (pc.ROPE, M + h + 0.015, pc.ROPE + 0.015), COLORS["rope"])
        _box(f"{PFX}ropex{k}", c, (pc.ROPE - 0.015, M + h - 0.015, lo), (pc.ROPE + 0.015, M + h + 0.015, pc.ROPE), COLORS["rope"])
        n = 6
        for i in range(n):
            a0 = pc.ROPE + 0.5 * i / n
            _box(f"{PFX}tb{k}_{i}", c, (a0, M + h - 0.02, a0), (a0 + 0.5 / n, M + h + 0.02, a0 + 0.5 / n), COLORS["post"])
    _box(PFX + "post", c, (pc.POST - 0.06, 0.0, pc.POST - 0.06), (pc.POST + 0.06, M + 1.45, pc.POST + 0.06), COLORS["post"])
    return c


def wall_props(plane, top, x0=-1.2, x1=1.2):
    c = clear_props()
    _box(PFX + "floor", c, (x0, -0.03, plane - 2.6), (x1, 0.0, plane + 0.6), COLORS["floor"])
    _box(PFX + "wall", c, (x0, 0.0, plane), (x1, top, plane + 0.12), COLORS["wall"])
    return c


def _static(name, coll, verts_engine, color):
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob, do_unlink=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata([(float(v[0]), float(-v[2]), float(v[1])) for v in verts_engine], [], NS["polys"])
    ob = bpy.data.objects.new(name, me)
    ob.color = color
    coll.objects.link(ob)
    return ob


def show_members(members, props="grid", prop_args=None):
    """Static posed meshes: members = [(fid, frame, (root_x, root_z), yaw, color_key[, base_y]), ...] in ENGINE metres
    (world ring coordinates for the apron/corner/wall props). Returns the object names."""
    sc, root = scene()
    cache_files(sorted({m[0] for m in members}))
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
    pa = prop_args or {}
    if props == "apron":
        apron_props(**pa)
    elif props == "corner":
        apron_props(corner=True)
    elif props == "wall":
        wall_props(**pa)
    else:
        grid_props()
    names = []
    for k, m in enumerate(members):
        fid, f, rxz, yaw, ck = m[:5]
        base = m[5] if len(m) > 5 else (pc.MAT if props in ("apron", "corner") else 0.0)
        q = place(V(fid, f), yaw, rxz[0], rxz[1], base)
        names.append(_static(f"{PFX}m{k}_{fid}_f{f}", coll, q, COLORS[ck]).name)
    return names


def apron_pair(actor, target, placement, fa, ft=None, apron_member="receiver", colors=("actor", "target"), tangential=0.0):
    a_root, a_yaw, r_root, r_yaw = pc.apron_anchor(placement, apron_member, tangential)
    return [(actor, fa, tuple(a_root), a_yaw, colors[0]), (target, fa if ft is None else ft, tuple(r_root), r_yaw, colors[1])]


def _camera(sc):
    cam = bpy.data.objects.get(PFX + "camera")
    if not cam:
        cam = bpy.data.objects.new(PFX + "camera", bpy.data.cameras.new(PFX + "camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


VIEWS = {"side": (1.0, 0.15, 0.0001), "front34": (0.6, 0.45, 0.85), "top": (0.0, 1.0, 0.0001)}


def _aim(cam, pts, eye_dir, margin=1.15, min_size=1.6):
    d = eng(eye_dir).normalized()
    up = eng((0, 1, 0)) if abs(eye_dir[1]) < 0.9 else eng((0, 0, 1))
    xax = up.cross(d).normalized()
    yax = d.cross(xax)
    P = [mathutils.Vector(q) for q in pts]
    px, py, pz = [v.dot(xax) for v in P], [v.dot(yax) for v in P], [v.dot(d) for v in P]
    cx, cy = (min(px) + max(px)) / 2, (min(py) + max(py)) / 2
    size = max(max(px) - min(px), max(py) - min(py), min_size) * margin
    cam.location = xax * cx + yax * cy + d * (max(pz) + 8.0)
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.ortho_scale = size
    cam.data.clip_end = 60.0


def render_panel(name, members, props="grid", views=("side", "front34", "top"), res=380, prop_args=None, frame_props=False):
    """Render one panel (a set of posed members) from each view into screenshots/raw/<name>_<view>.png."""
    sc, root = scene()
    os.makedirs(RAW, exist_ok=True)
    keep = (sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath)
    try:
        sc.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        pass
    sc.display.shading.light, sc.display.shading.color_type = "STUDIO", "OBJECT"
    sc.display.shading.show_shadows = False
    sc.render.resolution_x = sc.render.resolution_y = res
    names = show_members(members, props, prop_args)
    pts = []
    for n in names:
        ob = bpy.data.objects[n]
        vs = ob.data.vertices
        pts += [tuple(ob.matrix_world @ vs[i].co) for i in range(0, len(vs), 5)]
    if frame_props:
        for ob in bpy.data.collections[PFX + "props"].objects:
            if ob.name.endswith(("post", "wall", "rope2", "ropez2", "ropex2")):
                pts += [tuple(ob.matrix_world @ v.co) for v in ob.data.vertices]
    cam = _camera(sc)
    out = []
    for v in views:
        _aim(cam, pts, VIEWS[v])
        path = os.path.join(RAW, f"{name}_{v}.png")
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        out.append(path)
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = keep
    return out


# ----------------------------------------------------------------------------- contact sheets

def sheet_plan(R):
    """Panels per sheet: (panel name, label, members, props, prop_args). Placements come from recommend.choose(R)."""
    import recommend
    rec = recommend.choose(R)
    p8, p4, mv = rec["kind8"], rec["kind4"], rec["moves"]

    def A8(a, t, pl, fa, ft=None, cols=("actor", "target")):
        a_root, a_yaw, r_root, r_yaw, _ = pc.move_anchor("kind8", "move", p8, pl)
        return [(a, fa, tuple(a_root), a_yaw, cols[0]), (t, fa if ft is None else ft, tuple(r_root), r_yaw, cols[1])]

    def A4(a, t, pl, fa, ft=None, cols=("actor", "target")):
        a_root, a_yaw, r_root, r_yaw, _ = pc.move_anchor("kind4", "move", p4, pl)
        return [(a, fa, tuple(a_root), a_yaw, cols[0]), (t, fa if ft is None else ft, tuple(r_root), r_yaw, cols[1])]

    def C(kind, a, t, pl, fa):    # own-slot counter: defender (red, actor half) keeps its lock-up root
        a_root, a_yaw, r_root, r_yaw, _ = pc.move_anchor(kind, "counter", p8 if kind == "kind8" else p4, pl)
        return [(a, fa, tuple(a_root), a_yaw, "target"), (t, fa, tuple(r_root), r_yaw, "actor")]

    def L8(a, t, fa, ft=None):
        a_root, a_yaw, r_root, r_yaw = pc.apron_anchor(p8, "receiver")
        return [(a, fa, tuple(a_root), a_yaw, "actor"), (t, fa if ft is None else ft, tuple(r_root), r_yaw, "target")]

    def L4(a, t, fa, ft=None):
        a_root, a_yaw, r_root, r_yaw = pc.apron_anchor(p4, "actor")
        return [(a, fa, tuple(a_root), a_yaw, "actor"), (t, fa if ft is None else ft, tuple(r_root), r_yaw, "target")]

    n = lambda fid: nverts(fid) - 1  # noqa: E731
    G = R.get("apron_grab", {})
    gz = (G.get("ring_grabber_11893", {}).get("clean_grip_z_band_m") or [0.9, 0.9])
    gzm = round((gz[0] + gz[1]) / 2, 2)
    az = (G.get("apron_grabber_11903", {}).get("clean_grip_z_band_m") or [0.9, 0.9])
    azm = round(az[0], 2)
    AP = {"x0": -1.3, "x1": 1.3, "z0": 1.0, "z1": 4.6}
    sheets = {
        "apron_lockups_kind8_kind4": [
            ("a1", f"kind 8 11921/11922 f0 at {list(p8)}: ring actor (blue) / apron receiver (red) across the ropes", L8(11921, 11922, 0), "apron", AP),
            ("a2", "kind 8 lock-up f15", L8(11921, 11922, 15), "apron", AP),
            ("a3", "kind 11 release end: 11923 f16 in 12519, 11924 f33 in the apron stance", L8(11923, 11924, 16, 33), "apron", AP),
            ("a4", f"kind 4 11925/11926 f0 at {list(p4)}: apron actor (blue) / ring receiver (red)", L4(11925, 11926, 0), "apron", AP),
            ("a5", "kind 12 release end: 11927 f40 (= 12559 f0), 11928 f34 in 12519", L4(11927, 11928, 40, 34), "apron", AP),
            ("a6", f"grab from the ring: 11893 f20 vs 11745 on the track (placement z {gzm})",
             [(11893, 20, (0.0, pc.APRON_TRACK - gzm), 0.0, "actor"), (11745, 20 % 25, (0.0, pc.APRON_TRACK), 180.0, "target")], "apron", AP),
            ("a7", f"grab from the apron: 11903 f18 on the track vs 11737 in the ring (placement z {azm})",
             [(11903, 18, (0.0, pc.APRON_TRACK), 180.0, "actor"), (11737, 18 % 31, (0.0, pc.APRON_TRACK - azm), 0.0, "target")], "apron", AP),
        ],
        "apron_moves_and_reversals": [
            ("m01", "145 Club to Chest f40", A8(16827, 16828, mv["Club to Chest"], 40), "apron", AP),
            ("m02", "145 Club to Chest end: receiver face down on the floor (code 2, end 21)", A8(16827, 16828, mv["Club to Chest"], n(16827), n(16828)), "apron", AP),
            ("m03", "146 Suplex to Inside f34: receiver over the top rope into the ring", A8(16825, 16826, mv["Suplex to Inside"], 34), "apron", AP),
            ("m04", "148 Suplex Reverse f34 (apron defender = red actor half, vaults in)", C("kind8", 16831, 16832, mv["Suplex Reverse"], 34), "apron", AP),
            ("m05", "148 Suplex Reverse to Outside f70 (Undertaker/Kane)", C("kind8", 16833, 16834, mv["Suplex Reverse to Outside"], 70), "apron", AP),
            ("m06", "149 Arm Breaker f40", A4(16841, 16842, mv["Arm Breaker"], 40), "apron", AP),
            ("m07", "149/150 Guillotine f30 (apron actor drops to the floor)", A4(16839, 16840, mv["Guillotine"], 30), "apron", AP),
            ("m08", "150 Guillotine Drop end", A4(16837, 16838, mv["Guillotine Drop"], n(16837), n(16838)), "apron", AP),
            ("m09", "151 Chokeslam to Outside f24 (receiver crosses the ropes)", A4(16853, 16854, mv["Chokeslam to Outside"], 24), "apron", AP),
            ("m10", "152 Suplex Reversal to Inside f84 (ring defender = red actor half)", C("kind4", 16859, 16860, mv["Suplex Reversal to Inside"], 84), "apron", AP),
        ],
    }
    I = pc.F(12005)
    W = {"plane": 2.80, "top": 0.90}
    root_c = (0.0, 2.80 - pc.BODY_RADIUS - float(I[0, 0, 2]))
    root_t = (0.0, 2.80 - 1.00 - float(I[0, 0, 2]))
    nxt = lambda r: (0.0, r[1] + float(I[-1, 0, 2] - I[0, 0, 2]))  # noqa: E731
    run = pc.F(11839)
    sheets["whip_wall_crash_21"] = [
        ("w1", "sphere contact (pelvis 0.30 m from the skirt): run 11839 f6 (grey), 12005 impact f10 (red)",
         [(11839, 6, (0.0, 2.80 - pc.BODY_RADIUS - float(run[6, 0, 2])), 0.0, "ghost", 0.0), (12005, 10, root_c, 0.0, "target", 0.0)], "wall", W),
        ("w2", "sphere contact: 12004 f24 (blue) / 12003 f20 (red) pass through the wall", [(12004, 24, nxt(root_c), 0.0, "actor", 0.0), (12003, 20, nxt(root_c), 0.0, "target", 0.0)], "wall", W),
        ("w3", "recommended trigger (12005 pelvis 1.00 m from the wall): 12005 f10 (grey), 12004 f24 (blue)",
         [(12005, 10, root_t, 0.0, "ghost", 0.0), (12004, 24, nxt(root_t), 0.0, "actor", 0.0)], "wall", W),
        ("w4", "recommended trigger: 12003 f20 seated (grey), f48 up -> 50 (red)", [(12003, 20, nxt(root_t), 0.0, "ghost", 0.0), (12003, 48, nxt(root_t), 0.0, "target", 0.0)], "wall", W),
    ]
    ot = R.get("over_the_top", {})
    if ot:
        def fall(fid, f, col="target", z0=2.00):
            yaw = ot[str(fid)]["world_yaw"]
            X = pc.F(fid)
            p0 = pc.rot_xz((X[0, 0, 0], X[0, 0, 2]), yaw)
            return (fid, f, (float(-p0[0]), float(z0 - p0[1])), yaw, col, pc.MAT)

        def cross_f(fid):
            c = ot[str(fid)]["ring_rope"]["crossing"]["pelvis_cross_frame"]
            return c if c is not None else nverts(fid) // 2
        AP2 = {"x0": -1.6, "x1": 1.6, "z0": 1.0, "z1": 5.0}
        sheets["over_the_top_112"] = [
            ("t1", "12143 kind 1 from pelvis z 2.00: rope crossing (grey) and floor landing (red)", [fall(12143, cross_f(12143), "ghost"), fall(12143, n(12143))], "apron", AP2),
            ("t2", "12144 kind 2 (backward) from 2.00: crossing (grey) and landing (red)", [fall(12144, cross_f(12144), "ghost"), fall(12144, n(12144))], "apron", AP2),
            ("t3", "12151 kind 5 from 2.00 f16 (red, clips the apron 84 cm) vs end from 2.50 (grey, clean)", [fall(12151, n(12151), "ghost", 2.50), fall(12151, 16)], "apron", AP2),
            ("t4", "12908 kind 7 from 2.00 f20 (red, through the apron) vs end from 2.90 (grey, clean)", [fall(12908, n(12908), "ghost", 2.90), fall(12908, 20)], "apron", AP2),
            ("t5", "apron landings: 12145 end (blue, forward) and 12146 end (red, backward)", [fall(12145, n(12145), "actor"), fall(12146, n(12146))], "apron", AP2),
            ("t6", "12152 kind 6 mid (grey) and end: lying across the apron, legs under the bottom rope", [fall(12152, 14, "ghost"), fall(12152, n(12152))], "apron", AP2),
            ("t7", "13055 (= 13057) from the ring: ends lying 0.90 m above the floor (no drop)", [fall(13055, 10, "ghost"), fall(13055, n(13055))], "apron", AP2),
        ]
    lim, trk = pc.APRON_LIMIT, pc.APRON_TRACK
    X = pc.F(12093)
    sheets["apron_corner_c0"] = [
        ("c1", "11745 at the side-0 limit (1.78, 2.65) facing the ring; side-step 11754 f12 (grey) 0.6 m back",
         [(11745, 0, (lim, trk), 180.0, "actor"), (11754, 12, (lim - 0.6, trk), 180.0, "ghost")], "corner", None),
        ("c2", "L path: 11745 at the corner point (2.65, 2.65) overlaps the post / turnbuckle; side limits in grey",
         [(11745, 0, (trk, trk), 135.0, "target"), (11745, 0, (lim, trk), 180.0, "ghost"), (11745, 0, (trk, lim), 90.0, "ghost")], "corner", None),
        ("c3", "chord midpoint (2.215, 2.215): 35 cm inside the rope corner",
         [(11745, 0, ((lim + trk) / 2, (lim + trk) / 2), 135.0, "target")], "corner", None),
        ("c4", "authored route: apron climb 12093 f0 (grey) -> perch (green, f51) -> 12097 landing on side 1 (red: 11745 at (2.62, 1.89))",
         [(12093, 0, (1.774, 2.652), 180.0, "ghost"), (12093, len(X) - 1, (1.774, 2.652), 180.0, "third"), (11745, 0, (2.62, 1.89), 270.0, "target")], "corner", None),
    ]
    H = R.get("handling", {})
    if H:
        best = {(p["actor"], p["receiver"]): p["best"] for p in H["pairs"]}

        def hp(a, t, f, ft=None):
            b = best[(a, t)]
            r_root, r_yaw = pc.receiver_root((0.0, 0.0), 0.0, (b["x"], b["z"], b["yaw"]))
            return [(a, f, (0.0, 0.0), 0.0, "actor", 0.0), (t, f if ft is None else ft, tuple(r_root), r_yaw, "target", 0.0)]
        fr = tuple(pc.receiver_root((0.0, 0.0), 0.0, (0.0, 0.70, 180.0))[0])
        sheets["handling_candidates"] = [
            ("h1", "58/59 candidate: 12068 (blue) pulls 12067 (red, starts slumped code 7) f15, best clean placement", hp(12068, 12067, 15), "grid", None),
            ("h2", "58/59 candidate: 12066 (blue) and 12065 (red, from code 8) end: thrown face up", hp(12066, 12065, n(12066), n(12065)), "grid", None),
            ("h3", "60/61 candidate: 12072 (blue) turns 12071 (red) round, end = code-8 corner pose", hp(12072, 12071, n(12072)), "grid", None),
            ("h4", "carry 89/90 evidence: 13477 / 13478 continuation loop f15 (Rope Drop Clothesline, record 189)",
             [(13477, 15, (0.0, 0.0), 0.0, "actor", 0.0), (13478, 15, (0.0, 0.0), 0.0, "target", 0.0)], "grid", None),
            ("h5", "carried forward: corner climb 12099/12100 end at [0, 0, 0.70] / 180 (superplex start pose)",
             [(12099, n(12099), (0.0, 0.0), 0.0, "actor", 0.0), (12100, n(12100), fr, 180.0, "target", 0.0)], "grid", None),
        ]
    return sheets


def render_sheets(R, names=None):
    plan = sheet_plan(R)
    labels = {}
    for sheet, panels in plan.items():
        if names and sheet not in names:
            continue
        for pname, label, members, props, pargs in panels:
            render_panel(f"{sheet}__{pname}", members, props, prop_args=pargs, frame_props=props in ("wall", "corner"))
            labels[f"{sheet}__{pname}"] = {"sheet": sheet, "label": label}
    os.makedirs(RAW, exist_ok=True)
    path = os.path.join(RAW, "panels.json")
    old = json.load(open(path)) if os.path.exists(path) else {}
    old.update(labels)
    json.dump(old, open(path, "w"), indent=1)
    return labels


# ----------------------------------------------------------------------------- background entry point

def main(argv):
    if not argv:
        return
    mode = argv[0]
    if mode == "run":
        out = argv[1]
        jobs = argv[2:] or list(JOBS)
        R = json.load(open(out)) if os.path.exists(out) else {}
        R.setdefault("meta", {})["blender"] = bpy.app.version_string
        for j in jobs:
            print(f"[pkgj] job {j}", flush=True)
            JOBS[j](R)
            R["meta"].setdefault("jobs_run", [])
            if j not in R["meta"]["jobs_run"]:
                R["meta"]["jobs_run"].append(j)
            json.dump(R, open(out, "w"), indent=1)
        print(f"[pkgj] wrote {out}", flush=True)
    elif mode == "render":
        R = json.load(open(argv[1]))
        print(f"[pkgj] rendered {len(render_sheets(R, argv[2:] or None))} panels", flush=True)


if __name__ == "__main__" and "--" in sys.argv:
    main(sys.argv[sys.argv.index("--") + 1:])
