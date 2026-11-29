"""Blender 5.0.1 harness for the Package I source packet (back and corner lock-ups, 108/109 grab counters).

Read-only with respect to the repository: no GLB is written and no .blend is saved.

1. **Background sweeps** (same Blender build, factory startup, nothing saved):

       /opt/blender/blender -b --factory-startup --python \\
           docs/animations/back-corner-counter-packet/scripts/pkgi_review.py -- run <out.json> [job ...]

   Jobs: back_lockup, back_release, back_grab, spins, back_moves, corner_lockups, corner_moves,
   corner_geometry, counter_108_109, corner_elevated, recommended_eval (default: all, in that order;
   the last two read the results of the earlier ones). `survey.py --blender <out.json>` embeds the result
   in analysis.json.

2. **Contact sheets** (background or live): `... -- render <study.json> [sheet ...]` writes raw Workbench
   PNGs to `screenshots/raw/` (plan in `sheet_plan`); `build_sheets.py` stitches them into JPEGs.

3. **Live review through Blender MCP** (`execute_blender_code`; every call gets a fresh namespace, so
   re-exec this file, which only defines functions; heavy state lives in
   `bpy.app.driver_namespace["vpg_pkgi"]`):

       VPG_REPO = "<repo>"
       exec(open(VPG_REPO + "/docs/animations/back-corner-counter-packet/scripts/pkgi_review.py").read())
       names = show_members(pair_members(11909, 11910, (0.0, 0.70, 0.0), 10))   # then look at `names`

Rules: creates and uses only the scene "VPG Package I Review" (collection `VPG_PackageIReview`); refuses
the existing review scenes. Conventions match `pkgi_common.py` and the Package B/E/G/H packets: engine
metres, +Y up, clips face +Z; Blender's glTF importer maps engine (x, y, z) to Blender (x, -z, y); a
placement is the receiver root in actor-local metres (x, z) plus a yaw about +Y; scene fps 30 so Blender
frame f == baked sample f; a shorter clip holds its last sample.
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
PACKET = os.path.join(REPO, "docs/animations/back-corner-counter-packet")
sys.path.insert(0, os.path.join(PACKET, "scripts"))
import glb_tools as gt  # noqa: E402
import pkgi_common as pc  # noqa: E402

RAW = os.path.join(PACKET, "screenshots", "raw")
SCENE = "VPG Package I Review"
ROOT = "VPG_PackageIReview"
PFX = "vpgi_"
PROTECTED = {"Scene", "VPG Ordinary Grapple Review", "VPG Recovery Clip Review", "VPG Mat Source Review",
             "VPG Ring Positions Review", "VPG Ring Positions Inc2 Review"}
NS = bpy.app.driver_namespace.setdefault("vpg_pkgi", {"verts": {}, "trees": {}, "polys": None})

CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm"}
ARMS = HANDS | {"left-upper-arm", "right-upper-arm"}
TORSO = {"pelvis", "lower-abdomen", "upper-body", "neck", "head"}

# Ring geometry, metres (nm-ring-geometry.csv; MOVEMENT §2.6; src/data/combat/movement.ts cornerRadii)
ROPE, POST, CORNER_STANDING_RADIUS = 2.30, 2.80, 0.566
ROPE_BAND_TOP = 1.30
COLORS = {"actor": (0.25, 0.45, 1.0, 1.0), "target": (1.0, 0.35, 0.25, 1.0), "ghost": (0.62, 0.64, 0.68, 1.0),
          "mat": (0.80, 0.82, 0.86, 1.0), "apron": (0.55, 0.70, 0.88, 1.0), "rope": (0.92, 0.18, 0.15, 1.0),
          "post": (0.85, 0.85, 0.3, 1.0), "grid": (0.55, 0.57, 0.6, 1.0), "x": (0.9, 0.15, 0.12, 1.0),
          "z": (0.15, 0.35, 0.95, 1.0), "solo": (0.85, 0.62, 0.42, 1.0)}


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
    """Import each GLB once into its own collection `vpgi_<fid>` (excluded from the view layer)."""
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


# ----------------------------------------------------------------------------- BVH contact

def place(v, yaw, x, z, y=0.0):
    q = gt.roty(np.asarray(v, dtype=np.float64), yaw)
    q[..., 0] += x
    q[..., 1] += y
    q[..., 2] += z
    return q


def _mask(names):
    return np.array([b in names for b in NS["polybone"]])


def _tree(fid, f):
    key = (fid, f)
    if key not in NS["trees"]:
        NS["trees"][key] = BVHTree.FromPolygons(NS["verts"][fid][f].tolist(), NS["polys"])
    return NS["trees"][key]


def overlap(actor, target, yaw, x, z, frames=None, tmap=None, amap=None, y=0.0, parts=None):
    """Per-frame BVH face-pair counts. core: actor core x target core. hand: actor hand/forearm faces
    touching any target face. grip: actor arm faces x target torso, or target arm faces x actor torso.
    Frame f pairs actor amap(f) with target tmap(f) (default: same index, the shorter clip held)."""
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
    x, z, yaw = placement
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
    """Contiguous z band of core-free placements along one (yaw, x) line."""
    sel = sorted([r for r in rows if (yaw is None or r["yaw"] == yaw) and (x is None or r["x"] == x)], key=lambda r: r["z"])
    zs = [r["z"] for r in sel if r["max_core"] == 0]
    return [min(zs), max(zs)] if zs else None


# ----------------------------------------------------------------------------- study jobs

BACK_LOCKUP = (0.0, 0.70, 0.0)          # Package B reference, re-swept by job back_lockup
FRONT_LOCKUP = (0.0, 0.74, 180.0)       # approved Package B/D front lock-up placement
CATALOG_BACK = (0.0, 0.16, 0.0)         # moves/grappling/back-grapple/* catalog placement (hypothesis/inferred)

BACK_MOVES = [  # (label, actor, target, wrestler slots)
    ("Falling Back Drop", 14380, 14381, "Rock/Austin/Undertaker 73-74"),
    ("Shin Breaker 01", 14442, 14443, "Rock 75-76, Undertaker 79-80, Kane 75-76"),
    ("Surfboard Stretch", 14404, 14405, "Rock 77-78"),
    ("Atomic Drop", 14382, 14383, "Rock 79-80"),
    ("Reverse DDT 02", 14480, 14481, "Rock/Undertaker 81, 83"),
    ("Forearm Smash", 14440, 14441, "Austin/Undertaker 75-76"),
    ("School Boy", 14414, 14415, "Austin 77-78"),
    ("Big Clothesline", 14482, 14483, "Austin/Kane 79-80"),
    ("Rear Naked Choke", 14618, 14619, "Austin 81, 83"),
    ("Abdominal Stretch", 14394, 14395, "Undertaker 77-78"),
    ("Sideslam", 14434, 14435, "Kane 73-74"),
    ("Sleeper Hold", 14384, 14385, "Kane 77-78"),
    ("Reverse Suplex", 14432, 14433, "Kane 81, 83"),
    ("Historic Back Drop (161 giant)", 17162, 17163, "fixed slot 161, all four"),
]
BACK_COUNTERS = [  # defender plays his own slot as actor; the attacker (behind) is the receiver
    ("Counter Elbow Strike (84)", 14763, 14764, "84: Rock, Austin, Undertaker, Kane"),
    ("Counter Grapple (85)", 14767, 14768, "85: Rock"),
    ("Counter Groin Kick (85)", 14761, 14762, "85: Austin"),
    ("Counter Russian Leg Sweep (85)", 14769, 14770, "85: Undertaker, Kane"),
    ("Hip Push Escape (162 giant defender)", 17164, 17165, "fixed 162, all four"),
]
CORNER_FRONT_LOCKUP = (11913, 11914)
CORNER_BACK_LOCKUP = (11917, 11918)
CORNER_BACK_RELEASE = (11919, 11920)
CORNER_FRONT_MOVES = [  # (label, actor, target, slots, family)
    ("Shoulder Thrusts", 15572, 15573, "Rock/Austin/Kane 108", "flurry"),
    ("Eye Rake on Ropes", 15532, 15533, "Undertaker 108; Rock 129", "flurry"),
    ("Knee Strikes", 15562, 15563, "Rock/Undertaker/Kane 113; Austin 118", "flurry"),
    ("10 Punch", 15520, 15521, "Austin 113", "flurry"),
    ("Foot Choke", 15510, 15511, "Rock/Undertaker/Kane 118; Kane 129", "flurry"),
    ("Mudhole Stomping", 15558, 15559, "Austin 123, 128, 129", "flurry"),
    ("Walk on The Rope", 15560, 15561, "Undertaker 123, 128, 129", "flurry"),
    ("Superplex", 15600, 15601, "Rock/Kane 123", "superplex"),
    ("Super RB", 15630, 15631, "Rock 128 (special)", "superplex"),
    ("Super DDT", 15598, 15599, "Kane 128 (special)", "superplex"),
]
CORNER_FRONT_REVERSALS = [  # (label, actor, target, derived slots, reached by)
    ("Flurry reversal 1/4 HH", 15468, 15469, "109/114/119/124 (n=0)", "reversal styles 2, 3, 5"),
    ("Flurry reversal 2/4", 15460, 15461, "110/115/120/125 (n=1)", "reversal style 4"),
    ("Flurry reversal 3/4", 15462, 15463, "111/116/121/126 (n=2)", "reversal styles 0, 1 (all four sandbox wrestlers)"),
    ("Flurry reversal 4/4", 15464, 15465, "112/117/122/127 (n=3)", "no style"),
    ("Superplex reversal 1/3", 15602, 15603, "125 (n=1)", "reversal styles 0-4 (all four sandbox wrestlers)"),
    ("Superplex reversal 2/3", 15604, 15605, "126 (n=2)", "reversal style 5"),
    ("Superplex reversal 3/3", 15606, 15607, "127 (n=3)", "no style"),
]
CORNER_BACK_MOVES = [
    ("Forearm Smash (turnbuckle back)", 15706, 15707, "130, 132 (all four)", "back"),
    ("Super Back Drop", 15698, 15699, "134, 136, 138, 139 (all four)", "back-super"),
]
CORNER_BACK_REVERSALS = [
    ("Turnbuckle back reversal 1/1 (131/133)", 15700, 15701, "131, 133 (all four)", "Forearm Smash"),
    ("Turnbuckle back reversal 1/1 (135/137)", 15704, 15705, "135, 137 (all four)", "Super Back Drop"),
]
GRAB_COUNTERS = [(11858, 11859), (11881, 11882)]


def job_back_lockup(R):
    yaws, xs, zs = [-5.0, 0.0, 5.0], frange(-0.10, 0.10, 0.05), frange(0.55, 0.85, 0.02)
    lock = sweep(11909, 11910, yaws, xs, zs)
    rel = sweep(11911, 11912, yaws, xs, zs)
    both = []
    for a, b in zip(lock, rel):
        both.append({"yaw": a["yaw"], "x": a["x"], "z": a["z"], "lockup_max_core": a["max_core"],
                     "lockup_core_frames": a["core_frames"], "lockup_grip_frames": a["grip_frames"],
                     "release_max_core": b["max_core"], "release_core_frames": b["core_frames"],
                     "release_grip_frames": b["grip_frames"]})
    R["back_lockup"] = {
        "grid": {"yaw": yaws, "x": xs, "z": zs}, "rows": both,
        "lockup_clean_band_x0_yaw0": clean_band(lock, 0.0, 0.0), "release_clean_band_x0_yaw0": clean_band(rel, 0.0, 0.0),
        "reference_package_b": [evaluate(11909, 11910, BACK_LOCKUP, "11909/11910 at [0,0,0.70]/0"),
                                evaluate(11911, 11912, BACK_LOCKUP, "11911/11912 at [0,0,0.70]/0")],
        "catalog_back_move_placement": [evaluate(11909, 11910, CATALOG_BACK, "11909/11910 at [0,0,0.16]/0")],
    }


def job_back_release(R):
    R["back_release_detail"] = {
        "per_frame_at_0.70": evaluate(11911, 11912, BACK_LOCKUP, keep_frames=True),
        "per_frame_lockup_at_0.70": evaluate(11909, 11910, BACK_LOCKUP, keep_frames=True),
    }


def job_back_grab(R):
    """11892 (weak, grab window 13-14) and 11893 (strong, 20-21) against standing stance 11737, behind (yaw 0)
    and in front (yaw 180). Stance frame = attempt frame mod 31 (loop)."""
    cache_files([11892, 11893, 11737])
    out = {}
    nst = len(NS["verts"][11737])
    for fid, win in ((11892, (13, 14)), (11893, (20, 21))):
        A = pc.F(fid)
        for yaw, side in ((0.0, "behind"), (180.0, "front")):
            prof = []
            for z in frange(0.20, 2.20, 0.02):
                rows = overlap(fid, 11737, yaw, 0.0, z, frames=list(win), tmap=lambda f: f % nst)
                prof.append({"z": z, "core": max(r["core"] for r in rows), "grip": max(r["grip"] for r in rows),
                             "hand": max(r["hand"] for r in rows), "total": max(r["total"] for r in rows)})
            ok = [p["z"] for p in prof if p["core"] == 0 and p["grip"] > 0]
            hand_ok = [p["z"] for p in prof if p["core"] == 0 and p["hand"] > 0]
            stance = pc.F(11737)
            sep = None
            if ok:
                pel_a = [A[f, 0, 2] for f in win]
                tz = [stance[f % nst, 0, 2] for f in win]
                sep = [round((min(ok) + min(tz) - max(pel_a)) * 100, 1), round((max(ok) + max(tz) - min(pel_a)) * 100, 1)]
            lateral = []
            if ok:
                zc = round(sorted(ok)[len(ok) // 2], 2)
                for x in frange(-0.90, 0.90, 0.05):
                    rows = overlap(fid, 11737, yaw, x, zc, frames=list(win), tmap=lambda f: f % nst)
                    g = max(r["grip"] for r in rows)
                    c = max(r["core"] for r in rows)
                    a_pel = A[win[0], 0]
                    bearing = math.degrees(math.atan2(x - a_pel[0], zc - a_pel[2]))
                    lateral.append({"x": x, "core": c, "grip": g, "bearing_from_actor_pelvis_deg": round(bearing, 1)})
            out[f"{fid}_{side}"] = {
                "grab_window": list(win), "target_yaw": yaw, "profile": prof,
                "clean_grip_z_band_m": [min(ok), max(ok)] if ok else None,
                "clean_hand_z_band_m": [min(hand_ok), max(hand_ok)] if hand_ok else None,
                "pelvis_separation_units": sep, "lateral_at_mid_band": lateral,
            }
    R["back_grab"] = out


def job_spins(R):
    """Spin transitions evaluated at the lock-up they start from and at their frame-0 alignment to that
    lock-up's receiver, plus a local sweep for the nearest core-free start."""
    out = {}
    _, ft = pc.pair_world(pc.F(11905), pc.F(11906), 0, 0, FRONT_LOCKUP)
    _, bt = pc.pair_world(pc.F(11909), pc.F(11910), 0, 0, BACK_LOCKUP)
    for label, a, t, place_, prev in (("kind 5 front->back (actor behind)", 11929, 11930, FRONT_LOCKUP, ft),
                                      ("kind 6 front->back (target behind)", 11937, 11938, FRONT_LOCKUP, ft),
                                      ("kind 6 copy 11939/11940", 11939, 11940, FRONT_LOCKUP, ft),
                                      ("kind 13 back->front", 11933, 11934, BACK_LOCKUP, bt)):
        cache_files([a, t])
        r = _move_study(a, t, prev, extra={"at_start_lockup_placement": place_}, sweep_frames_stride=1)
        r["label"] = label
        out[f"{a}/{t}"] = r
    R["spins"] = out


def _move_study(actor, target, prev_target_world, catalog=None, extra=None, sweep_frames_stride=2, half=(0.15, 0.30, 10.0)):
    """BVH at the catalog placement, the frame-0 alignment placement and a local sweep around the alignment."""
    T = pc.F(target)
    al = pc.align_placement(prev_target_world, T[0])
    ax, az, ayaw = al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"]
    res = {"alignment": al, "at_alignment": evaluate(actor, target, (ax, az, ayaw))}
    if catalog:
        res["at_catalog"] = evaluate(actor, target, catalog)
    for k, v in (extra or {}).items():
        res[k] = evaluate(actor, target, v)
    n = max(len(NS["verts"][actor]), len(NS["verts"][target]))
    frames = list(range(0, n, sweep_frames_stride))
    hx, hz, hy = half
    rows = sweep(actor, target, frange(round(ayaw) - hy, round(ayaw) + hy, 5.0),
                 frange(round(ax, 2) - hx, round(ax, 2) + hx, 0.05), frange(round(az, 2) - hz, round(az, 2) + hz, 0.05), frames)
    best = nearest_clean(rows, (ax, az, ayaw))
    res["local_sweep"] = {"placements": len(rows), "frame_stride": sweep_frames_stride,
                          "clean_placements": sum(r["max_core"] == 0 for r in rows)}
    if best:
        res["nearest_clean"] = evaluate(actor, target, (best["x"], best["z"], best["yaw"]))
    return res


def job_back_moves(R):
    LA, LT = pc.F(11909), pc.F(11910)
    _, lt = pc.pair_world(LA, LT, 0, 0, BACK_LOCKUP)
    out = []
    for label, a, t, slots in BACK_MOVES:
        cache_files([a, t])
        r = _move_study(a, t, lt, catalog=CATALOG_BACK, extra={"at_back_lockup_0.70": BACK_LOCKUP})
        r.update({"move": label, "actor": a, "target": t, "slots": slots})
        out.append(r)
    counters = []
    la, _ = pc.pair_world(LA, LT, 0, 0, BACK_LOCKUP)
    for label, a, t, slots in BACK_COUNTERS:
        cache_files([a, t])
        # the defender (lock-up target, root at the lock-up placement, yaw 0) becomes the actor;
        # express the attacker's current world pose in the defender's frame
        d_root = np.array([BACK_LOCKUP[0], BACK_LOCKUP[1]])
        prev = la.copy()
        prev[:, 0] -= d_root[0]
        prev[:, 2] -= d_root[1]
        r = _move_study(a, t, prev, extra={"attacker_behind_[0,0,-0.70]/0": (0.0, -0.70, 0.0)},
                        half=(0.15, 0.30, 15.0))
        r.update({"move": label, "actor": a, "target": t, "slots": slots})
        counters.append(r)
    R["back_moves"] = out
    R["back_counters"] = counters


def job_corner_lockups(R):
    fa, ft = CORNER_FRONT_LOCKUP
    front = sweep(fa, ft, [170.0, 175.0, 180.0, 185.0, 190.0], frange(-0.10, 0.10, 0.05), frange(0.40, 1.00, 0.02))
    ba, bt = CORNER_BACK_LOCKUP
    ra, rt = CORNER_BACK_RELEASE
    yb, xb, zb = [-10.0, -5.0, 0.0, 5.0, 10.0], frange(-0.10, 0.10, 0.05), frange(0.20, 1.00, 0.02)
    back = sweep(ba, bt, yb, xb, zb)
    rel = sweep(ra, rt, yb, xb, zb)
    R["corner_lockups"] = {
        "front_11913_11914": {"rows": front, "clean_band_x0_yaw180": clean_band(front, 180.0, 0.0)},
        "back_11917_11918": {"rows": back, "clean_band_x0_yaw0": clean_band(back, 0.0, 0.0)},
        "back_release_11919_11920": {"rows": rel, "clean_band_x0_yaw0": clean_band(rel, 0.0, 0.0)},
    }


def _choose(rows, prefer_yaw, prefer_x=0.0, key="grip_frames", rows2=None):
    """Smallest-separation core-free placement on the preferred (yaw, x) line with maximum contact; with
    rows2 (a release sweep on the same grid) both must be core-free."""
    pairs = list(zip(rows, rows2)) if rows2 else [(r, None) for r in rows]
    line = [(a, b) for a, b in pairs if a["yaw"] == prefer_yaw and a["x"] == prefer_x and a["max_core"] == 0
            and (b is None or b["max_core"] == 0)]
    if not line:
        return None
    zmin = min(a["z"] for a, _ in line)
    best = max(line, key=lambda ab: (ab[0][key] - 100 * (ab[0]["z"] - zmin) > -1e9, -ab[0]["z"]))
    return best[0]


def job_corner_moves(R, front_place=None, back_place=None):
    CL = R.get("corner_lockups")
    if front_place is None:
        b = _choose(CL["front_11913_11914"]["rows"], 180.0) if CL else None
        front_place = (b["x"], b["z"], b["yaw"]) if b else (0.0, 0.70, 180.0)
    if back_place is None:
        b = _choose(CL["back_11917_11918"]["rows"], 0.0, rows2=CL["back_release_11919_11920"]["rows"]) if CL else None
        back_place = (b["x"], b["z"], b["yaw"]) if b else (0.0, 0.50, 0.0)
    out = {"front_lockup_placement": front_place, "back_lockup_placement": back_place,
           "front_lockup_eval": evaluate(*CORNER_FRONT_LOCKUP, front_place, keep_frames=False),
           "back_lockup_eval": evaluate(*CORNER_BACK_LOCKUP, back_place),
           "back_release_eval": evaluate(*CORNER_BACK_RELEASE, back_place),
           "moves": [], "reversals": []}
    _, flt = pc.pair_world(pc.F(11913), pc.F(11914), 0, 0, front_place)
    _, blt = pc.pair_world(pc.F(11917), pc.F(11918), 0, 0, back_place)
    chosen = {}
    for label, a, t, slots, fam in CORNER_FRONT_MOVES + CORNER_BACK_MOVES:
        cache_files([a, t])
        lockup = front_place if fam in ("flurry", "superplex") else back_place
        prev = flt if fam in ("flurry", "superplex") else blt
        r = _move_study(a, t, prev, extra={"at_corner_lockup": lockup})
        if fam in ("superplex", "back-super"):
            # elevated start (actor on the second rope, receiver seated on the top turnbuckle): own sweep
            n = max(len(NS["verts"][a]), len(NS["verts"][t]))
            yy = [150.0, 160.0, 170.0, 180.0, 190.0, 200.0, 210.0] if fam == "superplex" else [-30.0, -20.0, -10.0, 0.0, 10.0, 20.0, 30.0]
            rows = sweep(a, t, yy, frange(-0.30, 0.30, 0.10), frange(-0.40, 1.20, 0.10), list(range(0, n, 2)))
            r["elevated_sweep"] = {"placements": len(rows), "clean": sum(x["max_core"] == 0 for x in rows),
                                   "top_clean_by_grip": sorted([x for x in rows if x["max_core"] == 0],
                                                               key=lambda x: (-x["grip_frames"], -x["hand_frames"]))[:8]}
        r.update({"move": label, "actor": a, "target": t, "slots": slots, "family": fam})
        out["moves"].append(r)
        chosen[label] = r
    MOVE_OF = {"Flurry reversal 1/4 HH": "Shoulder Thrusts", "Flurry reversal 2/4": "Shoulder Thrusts",
               "Flurry reversal 3/4": "Shoulder Thrusts", "Flurry reversal 4/4": "Shoulder Thrusts",
               "Superplex reversal 1/3": "Superplex", "Superplex reversal 2/3": "Superplex",
               "Superplex reversal 3/3": "Superplex",
               "Turnbuckle back reversal 1/1 (131/133)": "Forearm Smash (turnbuckle back)",
               "Turnbuckle back reversal 1/1 (135/137)": "Super Back Drop"}
    for label, a, t, slots, reached in CORNER_FRONT_REVERSALS + CORNER_BACK_REVERSALS:
        cache_files([a, t])
        base = chosen[MOVE_OF[label]]
        bp = base.get("recommended") or (base["at_alignment"]["placement"]["x"], base["at_alignment"]["placement"]["z"],
                                          base["at_alignment"]["placement"]["yaw"])
        bm = [m for m in CORNER_FRONT_MOVES + CORNER_BACK_MOVES if m[0] == MOVE_OF[label]][0]
        MA, MT = pc.F(bm[1]), pc.F(bm[2])
        al = pc.swap_alignment(MA, MT, bp, pc.F(a), pc.F(t), 1)
        ax, az, ay = al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"]
        r = {"reversal": label, "actor": a, "target": t, "slots": slots, "reached_by": reached,
             "base_move": MOVE_OF[label], "base_placement": bp, "swap_alignment": al,
             "at_swap_alignment": evaluate(a, t, (ax, az, ay)),
             "at_base_placement": evaluate(a, t, bp)}
        n = max(len(NS["verts"][a]), len(NS["verts"][t]))
        rows = sweep(a, t, frange(round(ay) - 10, round(ay) + 10, 5.0), frange(round(ax, 2) - 0.15, round(ax, 2) + 0.15, 0.05),
                     frange(round(az, 2) - 0.30, round(az, 2) + 0.30, 0.05), list(range(0, n, 2)))
        best = nearest_clean(rows, (ax, az, ay))
        if best:
            r["nearest_clean"] = evaluate(a, t, (best["x"], best["z"], best["yaw"]))
        out["reversals"].append(r)
    R["corner_moves"] = out


def corner_world(actor, target, placement, receiver_yaw_world, radius=CORNER_STANDING_RADIUS, receiver_root=None):
    """World placement at corner c0 (rope corner (2.30, 2.30), post (2.80, 2.80)): the receiver root at the
    in-corner standing radius on the diagonal (src/game/combat/locomotion.ts enterPositionalStun) with the
    given world yaw; the actor root derived from the placement (actor = receiver - rotate(P, actor yaw))."""
    x, z, yaw = placement
    c = np.array([ROPE, ROPE])
    out_dir = c / np.linalg.norm(c)
    r_root = c - out_dir * radius if receiver_root is None else np.asarray(receiver_root, float)
    a_yaw = receiver_yaw_world - yaw
    off = pc.rot_xz((x, z), a_yaw)
    a_root = r_root - off
    return a_root, a_yaw, r_root, receiver_yaw_world


def clearance(actor, target, placement, receiver_yaw_world, radius=CORNER_STANDING_RADIUS, receiver_root=None):
    """Per-clip world clearance at corner c0 over every frame: vertices past the rope planes (x or z > 2.30)
    inside the rope band (0-1.30 m above the mat), the closest approach to the post axis (2.80, 2.80), and
    vertices more than 5 cm below the mat inside the ropes."""
    cache_files([actor, target])
    a_root, a_yaw, r_root, r_yaw = corner_world(actor, target, placement, receiver_yaw_world, radius, receiver_root)
    va, vt = NS["verts"][actor], NS["verts"][target]
    n = max(len(va), len(vt))
    res = {}
    for who, V, root, yaw in (("actor", va, a_root, a_yaw), ("receiver", vt, r_root, r_yaw)):
        past, post_d, below = 0.0, 9.0, 0
        past_frames = 0
        for f in range(n):
            q = place(V[min(f, len(V) - 1)], yaw, root[0], root[1])
            band = (q[:, 1] > 0.0) & (q[:, 1] < ROPE_BAND_TOP)
            over = np.maximum(q[:, 0], q[:, 2]) - ROPE
            p = float(over[band].max()) if band.any() else -9.0
            past = max(past, p)
            past_frames += p > 0.02
            post_d = min(post_d, float(np.min(np.hypot(q[:, 0] - POST, q[:, 2] - POST))))
            inside = (q[:, 0] < ROPE) & (q[:, 2] < ROPE)
            below = max(below, int(np.sum(inside & (q[:, 1] < -0.05))))
        res[who] = {"root_world_m": [round(float(root[0]), 3), round(float(root[1]), 3)], "yaw_world": round(pc.ang(yaw), 1),
                    "max_past_rope_plane_cm": round(past * 100, 1), "frames_past_rope_plane": past_frames,
                    "min_post_axis_distance_cm": round(post_d * 100, 1), "max_vertices_below_mat": below}
    return res


def job_corner_geometry(R):
    CM = R["corner_moves"]
    front_yaw, back_yaw = 225.0, 45.0     # stuck code 7 faces the ring centre, code 8 faces the corner
    out = {"anchor": "receiver root at corner c0 minus 0.566 m along the outward diagonal (locomotion.ts)",
           "front": {}, "back": {}}
    fp, bp = tuple(CM["front_lockup_placement"]), tuple(CM["back_lockup_placement"])
    out["front"]["lockup 11913/11914"] = clearance(11913, 11914, fp, front_yaw)
    out["back"]["lockup 11917/11918"] = clearance(11917, 11918, bp, back_yaw)
    out["back"]["release 11919/11920"] = clearance(11919, 11920, bp, back_yaw)
    for m in CM["moves"]:
        p = m.get("recommended") or (m["at_alignment"]["placement"]["x"], m["at_alignment"]["placement"]["z"],
                                     m["at_alignment"]["placement"]["yaw"])
        side = "front" if m["family"] in ("flurry", "superplex") else "back"
        out[side][m["move"]] = clearance(m["actor"], m["target"], p, front_yaw if side == "front" else back_yaw)
    R["corner_geometry"] = out


def job_counter_108_109(R):
    out = {}
    for a, t in GRAB_COUNTERS:
        rows = sweep(a, t, frange(160.0, 200.0, 5.0), frange(-0.15, 0.15, 0.05), frange(0.40, 1.40, 0.02))
        out[f"{a}/{t}"] = {"rows": rows, "clean_band_x0_yaw180": clean_band(rows, 180.0, 0.0)}
    R["counter_108_109"] = out


ELEVATED = [("Superplex", 15600, 15601, 180.0), ("Super RB", 15630, 15631, 180.0), ("Super DDT", 15598, 15599, 180.0),
            ("Super Back Drop", 15698, 15699, 0.0)]


def solve_elevated_anchor(actor, placement, facing_corner=True):
    """Corner anchor for an elevated corner move: put the actor's frame-0 feet on the two rope lines of corner c0
    (|lateral| = distance from the rope corner along the inward diagonal, MOVEMENT §2.6) with the actor facing
    the corner. Returns the actor root's distance from the rope corner along the inward diagonal (m)."""
    A = pc.F(actor)
    lf, rf = A[0, gt.J("left-foot")], A[0, gt.J("right-foot")]
    # actor faces the corner: its +z points toward the corner, so a point at clip (x, z) sits at diagonal
    # distance u = u_root - z and lateral offset x. On a rope line |x| = u.
    us = [abs(lf[0]) + lf[2], abs(rf[0]) + rf[2]]
    return float(sum(us) / 2), {"left_foot": [round(float(v), 3) for v in lf], "right_foot": [round(float(v), 3) for v in rf]}


def elevated_world(actor, target, placement, u_actor):
    """World roots at corner c0 for an actor facing the corner at diagonal distance u_actor from the rope corner."""
    c = np.array([ROPE, ROPE])
    d_in = -c / np.linalg.norm(c)
    a_root = c + d_in * u_actor
    a_yaw = 45.0
    r_root, r_yaw = pc.receiver_root(a_root, a_yaw, placement)
    return a_root, a_yaw, r_root, r_yaw


def job_corner_elevated(R):
    out = {"moves": {}}
    for label, a, t, yaw0 in ELEVATED:
        cache_files([a, t])
        n = max(len(NS["verts"][a]), len(NS["verts"][t]))
        yaws = frange(yaw0 - 20.0, yaw0 + 20.0, 5.0) if yaw0 == 180.0 else frange(-10.0, 40.0, 5.0)
        zs = frange(0.50, 1.10, 0.02) if yaw0 == 180.0 else frange(0.0, 1.0, 0.02)
        rows = sweep(a, t, yaws, frange(-0.10, 0.10, 0.05), zs, list(range(0, n, 2)))
        early = sweep(a, t, yaws, frange(-0.10, 0.10, 0.05), zs, list(range(0, min(16, n))))
        line = [r for r in rows if r["x"] == 0.0 and r["yaw"] == yaw0 and r["max_core"] == 0]
        clean = [r for r in rows if r["max_core"] == 0]
        pick = None
        if line:
            pick = min(line, key=lambda r: r["z"])
        elif clean:
            pick = min(clean, key=lambda r: (abs(pc.ang(r["yaw"] - yaw0)) / 5 + abs(r["x"]) * 20 + r["z"], -r["grip_frames"]))
        early_line = [r for r in early if r["x"] == 0.0 and r["yaw"] == yaw0 and r["max_core"] == 0]
        e = {"actor": a, "target": t, "facing_yaw": yaw0, "placements": len(rows), "clean": len(clean),
             "clean_on_x0_line": [[r["z"], r["grip_frames"]] for r in sorted(line, key=lambda r: r["z"])][:12],
             "early_16_frames_clean_band_x0": [min(r["z"] for r in early_line), max(r["z"] for r in early_line)] if early_line else None}
        if pick:
            p = (pick["x"], pick["z"], pick["yaw"])
            e["recommended"] = [round(p[0], 2), round(p[1], 2), p[2]]
            e["eval"] = evaluate(a, t, p, parts=True)
            u, feet = solve_elevated_anchor(a, p)
            a_root, a_yaw, r_root, r_yaw = elevated_world(a, t, p, u)
            T = pc.F(t)
            tw = pc.world(T[0], r_root, r_yaw)
            c = np.array([ROPE, ROPE])
            d_in = -c / np.linalg.norm(c)
            seat = tw[0][[0, 2]]
            e["anchor"] = {"actor_feet_on_rope_lines_u_m": round(u, 3), "actor_feet_f0": feet,
                           "actor_root_world_m": [round(float(v), 3) for v in a_root],
                           "receiver_root_world_m": [round(float(v), 3) for v in r_root],
                           "receiver_pelvis_world_f0_m": [round(float(v), 3) for v in tw[0]],
                           "receiver_pelvis_diag_from_rope_corner_m": round(float(np.dot(seat - c, d_in)), 3),
                           "receiver_root_diag_from_rope_corner_m": round(float(np.dot(r_root - c, d_in)), 3),
                           "stuck_anchor_diag_m": CORNER_STANDING_RADIUS,
                           "receiver_root_shift_from_stuck_anchor_m": round(float(np.linalg.norm(r_root - (c + d_in * CORNER_STANDING_RADIUS))), 3)}
            e["clearance_at_anchor"] = clearance(a, t, p, r_yaw, receiver_root=r_root)
        out["moves"][label] = e
    R["corner_elevated"] = out


def job_recommended_eval(R):
    """Re-evaluate every recommended placement with core part-pair breakdowns, redo the t9 reversal alignment
    from the recommended base placements, and the corner clearance at the VPG stuck anchor."""
    import recommend
    rec = recommend.choose(R)
    out = {"recommended": {k: v for k, v in rec.items() if k != "rules"}, "lockups": {}, "back_moves": {}, "back_counters": {},
           "corner_moves": {}, "reversals": [], "counter_108_109": {}, "clearance": {}}
    for lab, a, t, p in (("back 11909/11910", 11909, 11910, rec["back_lockup"]), ("back release 11911/11912", 11911, 11912, rec["back_lockup"]),
                         ("corner front 11913/11914", 11913, 11914, rec["corner_front_lockup"]),
                         ("corner back 11917/11918", 11917, 11918, rec["corner_back_lockup"]),
                         ("corner back release 11919/11920", 11919, 11920, rec["corner_back_lockup"])):
        out["lockups"][lab] = evaluate(a, t, p, parts=True)
    for label, a, t, _ in BACK_MOVES:
        out["back_moves"][label] = {"category": evaluate(a, t, rec["back_move_category"], parts=True),
                                    "catalog": evaluate(a, t, CATALOG_BACK, parts=True)}
    for label, a, t, _ in BACK_COUNTERS:
        out["back_counters"][label] = evaluate(a, t, rec["back_counter_placements"][label], parts=True)
    for label, a, t, _, fam in CORNER_FRONT_MOVES + CORNER_BACK_MOVES:
        p = rec["corner_move_placements"].get(label)
        if p:
            out["corner_moves"][label] = evaluate(a, t, p, parts=True)
            yaw_w = 225.0 if fam in ("flurry", "superplex") else 45.0
            if fam in ("flurry", "back"):
                out["clearance"][label] = clearance(a, t, p, yaw_w)
    MOVE_OF = {"Flurry reversal 1/4 HH": "Shoulder Thrusts", "Flurry reversal 2/4": "Shoulder Thrusts",
               "Flurry reversal 3/4": "Shoulder Thrusts", "Flurry reversal 4/4": "Shoulder Thrusts",
               "Superplex reversal 1/3": "Superplex", "Superplex reversal 2/3": "Superplex",
               "Superplex reversal 3/3": "Superplex",
               "Turnbuckle back reversal 1/1 (131/133)": "Forearm Smash (turnbuckle back)",
               "Turnbuckle back reversal 1/1 (135/137)": "Super Back Drop"}
    allm = CORNER_FRONT_MOVES + CORNER_BACK_MOVES
    for label, a, t, slots, reached in CORNER_FRONT_REVERSALS + CORNER_BACK_REVERSALS:
        base = MOVE_OF[label]
        bp = rec["corner_move_placements"].get(base)
        if not bp:
            continue
        bm = [m for m in allm if m[0] == base][0]
        al = pc.swap_alignment(pc.F(bm[1]), pc.F(bm[2]), bp, pc.F(a), pc.F(t), 1)
        p = (al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"])
        r = {"reversal": label, "actor": a, "target": t, "slots": slots, "reached_by": reached, "base_move": base,
             "base_placement": list(bp), "swap_alignment": al, "at_swap_alignment": evaluate(a, t, p, parts=True)}
        out["reversals"].append(r)
    out["counter_108_109"] = {f"{a}/{t}": evaluate(a, t, rec["counter_108_109"], parts=True, keep_frames=True) for a, t in GRAB_COUNTERS}
    R["recommended_eval"] = out


JOBS = {"back_lockup": job_back_lockup, "back_release": job_back_release, "back_grab": job_back_grab,
        "spins": job_spins, "back_moves": job_back_moves, "corner_lockups": job_corner_lockups,
        "corner_moves": job_corner_moves, "corner_geometry": job_corner_geometry,
        "counter_108_109": job_counter_108_109, "corner_elevated": job_corner_elevated,
        "recommended_eval": job_recommended_eval}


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
    _box(PFX + "ax", c, (0.0, 0.0, -0.012), (0.5, 0.012, 0.012), COLORS["x"])
    _box(PFX + "az", c, (-0.012, 0.0, 0.0), (0.012, 0.012, 0.5), COLORS["z"])
    return c


def corner_props(lo=0.6):
    """Corner c0 in world ring coordinates: mat, the two rope lines meeting at (2.30, 2.30), the
    turnbuckle segment to the post (2.80, 2.80) and the post."""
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


def show_members(members, props="grid"):
    """Static posed meshes for review: members = [(fid, frame, (root_x, root_z), yaw, color_key), ...] in ENGINE
    metres (world ring coordinates for props='corner'). Each member gets its own frame, so paired clips of
    different lengths, handoffs and before/after ghosts can be shown together. Returns the object names."""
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
    (corner_props if props == "corner" else grid_props)()
    names = []
    for k, (fid, f, rxz, yaw, ck) in enumerate(members):
        V = NS["verts"][fid]
        q = place(V[min(f, len(V) - 1)], yaw, rxz[0], rxz[1])
        names.append(_static(f"{PFX}m{k}_{fid}_f{f}", coll, q, COLORS[ck]).name)
    return names


def pair_members(actor, target, placement, fa, ft=None, actor_root=(0.0, 0.0), actor_yaw=0.0, colors=("actor", "target")):
    r_root, r_yaw = pc.receiver_root(np.array(actor_root, float), actor_yaw, placement)
    return [(actor, fa, tuple(actor_root), actor_yaw, colors[0]), (target, fa if ft is None else ft, tuple(r_root), r_yaw, colors[1])]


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


def render_panel(name, members, props="grid", views=("side", "front34", "top"), res=380, view_dirs=None):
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
    names = show_members(members, props)
    pts = []
    for n in names:
        ob = bpy.data.objects[n]
        vs = ob.data.vertices
        pts += [tuple(ob.matrix_world @ vs[i].co) for i in range(0, len(vs), 5)]
    cam = _camera(sc)
    out = []
    for v in views:
        _aim(cam, pts, (view_dirs or VIEWS)[v])
        path = os.path.join(RAW, f"{name}_{v}.png")
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        out.append(path)
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = keep
    return out


# ----------------------------------------------------------------------------- contact sheets

def sheet_plan(R):
    """Panels per sheet: (panel name, label, members, props). Placements come from recommend.choose(R)."""
    import recommend
    rec = recommend.choose(R)
    BL, CAT, BC = rec["back_lockup"], rec["back_move_category"], rec["back_counter_placements"]
    CF, CB, CTR = rec["corner_front_lockup"], rec["corner_back_lockup"], rec["counter_108_109"]
    revs = rec["corner_reversal_placements"]
    el = R.get("corner_elevated", {}).get("moves", {})

    def P(a, t, pl, fa, ft=None, **kw):
        return pair_members(a, t, pl, fa, ft, **kw)

    def corner(a, t, pl, yaw_w, fa, ft=None, ghost=False):
        a_root, a_yaw, r_root, r_yaw = corner_world(a, t, pl, yaw_w)
        cols = ("ghost", "ghost") if ghost else ("actor", "target")
        return [(a, fa, tuple(a_root), a_yaw, cols[0]), (t, fa if ft is None else ft, tuple(r_root), r_yaw, cols[1])]

    def elevated(name, f=0):
        e = el[name]
        pl = tuple(e["recommended"])
        u = e["anchor"]["actor_feet_on_rope_lines_u_m"]
        a_root, a_yaw, r_root, r_yaw = elevated_world(e["actor"], e["target"], pl, u)
        return [(e["actor"], f, tuple(a_root), a_yaw, "actor"), (e["target"], f, tuple(r_root), r_yaw, "target")]

    nst = 31
    grab_z = 1.0     # 11893 behind: middle of the clean grip band (back_grab job)
    if "back_grab" in R and R["back_grab"].get("11893_behind", {}).get("clean_grip_z_band_m"):
        b = R["back_grab"]["11893_behind"]["clean_grip_z_band_m"]
        grab_z = round((b[0] + b[1]) / 2, 2)
    sheets = {
        "back_lockup_and_release": [
            ("b1", f"11909/11910 back lock-up f0 at {list(BL)}", P(11909, 11910, BL, 0), "grid"),
            ("b2", "11909/11910 back lock-up f15", P(11909, 11910, BL, 15), "grid"),
            ("b3", "11911/11912 back release f19 (grip breaks)", P(11911, 11912, BL, 19), "grid"),
            ("b4", "11911/11912 back release f38 (target turned 178 deg, faces actor)", P(11911, 11912, BL, 38), "grid"),
            ("b5", f"11893 strong grab f20 vs 11737 stance from behind (z {grab_z})",
             [(11893, 20, (0.0, 0.0), 0.0, "actor"), (11737, 20 % nst, (0.0, grab_z), 0.0, "target")], "grid"),
        ],
        "back_moves_catalog_vs_category": [
            ("m1", "Atomic Drop f40 at catalog [0,0,0.16]/0", P(14382, 14383, (0.0, 0.16, 0.0), 40), "grid"),
            ("m2", f"Atomic Drop f40 at category {list(CAT)}", P(14382, 14383, CAT, 40), "grid"),
            ("m3", "Sideslam f30 at catalog [0,0,0.16]/0", P(14434, 14435, (0.0, 0.16, 0.0), 30), "grid"),
            ("m4", f"Sideslam f30 at category {list(CAT)}", P(14434, 14435, CAT, 30), "grid"),
            ("m5", f"Sleeper Hold f12 at category {list(CAT)}", P(14384, 14385, CAT, 12), "grid"),
            ("m6", f"84 Counter Elbow Strike f15 at {list(BC['Counter Elbow Strike (84)'])}",
             P(14763, 14764, BC["Counter Elbow Strike (84)"], 15), "grid"),
        ],
        "corner_lockups_and_moves": [
            ("c1", f"11913/11914 corner front lock-up f0 at {list(CF)}, corner c0", corner(11913, 11914, CF, 225.0, 0), "corner"),
            ("c2", "Shoulder Thrusts (108) f18 at the corner category", corner(15572, 15573, CF, 225.0, 18), "corner"),
            ("c3", "Knee Strikes (113) f20: authored knee contact", corner(15562, 15563, CF, 225.0, 20), "corner"),
            ("c4", "Flurry reversal 3/4 f0 after the t9 swap (style 0); grey = attacker at Shoulder Thrusts f1",
             _swap_members(15572, 15573, CF, 15462, 15463, revs["Flurry reversal 3/4"], 225.0), "corner"),
            ("c5", f"11917/11918 corner back lock-up f0 at {list(CB)}", corner(11917, 11918, CB, 45.0, 0), "corner"),
            ("c6", "11919/11920 corner back release f42 (target turned, faces actor)", corner(11919, 11920, CB, 45.0, 42), "corner"),
            ("c7", "Forearm Smash turnbuckle back (130) f20", corner(15706, 15707, CB, 45.0, 20), "corner"),
        ],
        "corner_elevated_moves": [
            ("e1", "Superplex (123) f0: elevated start, actor feet on the 2nd ropes", elevated("Superplex", 0)
             + [(m[0], m[1], m[2], m[3], "ghost") for m in corner(11913, 11914, CF, 225.0, 0)], "corner"),
            ("e2", "Superplex f40", elevated("Superplex", 40), "corner"),
            ("e3", "Super Back Drop (134) f0: elevated start", elevated("Super Back Drop", 0)
             + [(m[0], m[1], m[2], m[3], "ghost") for m in corner(11917, 11918, CB, 45.0, 0)], "corner"),
        ],
        "grab_block_counter_107_108_109": [
            ("g1", "107 block 11878 f0 (blue) and 11879 f0 (red, offset)", [(11878, 0, (0.0, 0.0), 0.0, "actor"), (11879, 0, (1.2, 0.0), 0.0, "target")], "grid"),
            ("g2", "107 block 11878 f10 (blue) and 11879 f8 (red, offset)", [(11878, 10, (0.0, 0.0), 0.0, "actor"), (11879, 8, (1.2, 0.0), 0.0, "target")], "grid"),
            ("g3", "contact: 11892 weak grab f13 meets 11878 block f1 (pelvis gap 0.70 m)",
             [(11878, 1, (0.0, 0.0), 0.0, "actor"), (11892, 13, (0.0, round(0.70 + float(pc.F(11878)[1, 0, 2]) + float(pc.F(11892)[13, 0, 2]), 3)), 180.0, "target")], "grid"),
            ("g4", f"108/109 11858/11859 f0 at {list(CTR)}", P(11858, 11859, CTR, 0), "grid"),
            ("g5", "108/109 f8", P(11858, 11859, CTR, 8), "grid"),
            ("g6", "108/109 f16 (11859 doubled over -> 51)", P(11858, 11859, CTR, 16), "grid"),
        ],
    }
    return sheets


def _swap_members(ma, mt, mplace, ra, rt, rplace, yaw_w):
    """World members right after a t9 swap at frame 1: the defender keeps its root and plays the reversal actor,
    the attacker is re-placed as the reversal receiver (ghost = the base move at frame 1)."""
    a_root, a_yaw, r_root, r_yaw = corner_world(ma, mt, mplace, yaw_w)
    MT = pc.F(mt)
    d_root = np.asarray(r_root) + pc.rot_xz(pc.travel_xz(MT, 1), r_yaw)
    n_root, n_yaw = pc.receiver_root(d_root, r_yaw, rplace)
    return [(ma, 1, tuple(a_root), a_yaw, "ghost"), (ra, 0, tuple(d_root), r_yaw, "target"), (rt, 0, tuple(n_root), n_yaw, "actor")]


def render_sheets(R, names=None):
    plan = sheet_plan(R)
    labels = {}
    for sheet, panels in plan.items():
        if names and sheet not in names:
            continue
        for pname, label, members, props in panels:
            render_panel(f"{sheet}__{pname}", members, props)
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
            print(f"[pkgi] job {j}", flush=True)
            JOBS[j](R)
            R["meta"].setdefault("jobs_run", [])
            if j not in R["meta"]["jobs_run"]:
                R["meta"]["jobs_run"].append(j)
            json.dump(R, open(out, "w"), indent=1)
        print(f"[pkgi] wrote {out}", flush=True)
    elif mode == "render":
        R = json.load(open(argv[1]))
        print(f"[pkgi] rendered {len(render_sheets(R, argv[2:] or None))} panels", flush=True)


if __name__ == "__main__" and "--" in sys.argv:
    main(sys.argv[sys.argv.index("--") + 1:])
