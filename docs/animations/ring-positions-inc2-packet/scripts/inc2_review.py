"""Blender 5.0.1 harness for the Package H (Increment 2) source packet.

Two ways to run it, both read-only with respect to the repository (no GLB is written, no .blend
is saved):

1. **Live review through Blender MCP** (`execute_blender_code`). Each MCP call gets a fresh
   namespace, so every call re-executes this file (it only defines functions) and keeps heavy
   state in `bpy.app.driver_namespace["vpg_inc2"]`:

       VPG_REPO = "<repo>"
       exec(open(VPG_REPO + "/docs/animations/ring-positions-inc2-packet/scripts/inc2_review.py").read())
       import_files([11890, 11891])
       render_sheet("apron_grapple_placements", rows=["k1"])

2. **Background sweeps** (same Blender build, factory startup, nothing saved):

       /opt/blender/blender -b --factory-startup --python \
           docs/animations/ring-positions-inc2-packet/scripts/inc2_review.py -- sweep <out.json> [pair ...]

   `sweep` runs the apron-grapple placement study (BVH contact + surface-role feasibility) and
   `whip` the Irish-whip pair study; each writes a JSON summary that `survey.py` embeds as the
   recorded Blender result.

Rules: creates and uses only the new scene "VPG Ring Positions Inc2 Review" and its collection
`VPG_RingPositionsInc2Review`; never edits another scene (`Scene`, `VPG Ordinary Grapple Review`,
`VPG Recovery Clip Review`, `VPG Mat Source Review`, `VPG Ring Positions Review`). Raw PNGs go to
`screenshots/raw/` and are deleted by `build_sheets.py --delete-raw`.

Conventions (match src/game/combat/animation.ts and the Package B/E/G/H1 packets):
- Engine/glTF metres, +Y up, a clip starts facing +Z. Blender's importer maps engine (x, y, z)
  to Blender (x, -z, y). Cached vertices are stored in ENGINE coordinates.
- A placement is the receiver root relative to the actor root in actor-local metres
  (x, y, z) plus a yaw about +Y (engine `rotate(v, yaw)`), i.e. Blender +Z by the same angle.
- Scene fps = 30, so Blender frame f == baked sample f. A shorter clip holds its final sample.
- Surface roles (apron grapples): in the actor frame the actor stands on its own surface (y = 0).
  `y = +0.90` puts the receiver on the ring/apron level with the actor on the floor; `y = 0` puts
  both on one level. The ring edge is a straight side with outward normal angle `phi` (degrees
  from actor +Z toward +X) and the actor at radial `r_a` (game units). Radial of an actor-frame
  point q is `r_a + 100 * (q.x sin(phi) + q.z cos(phi))`. Ropes 230, apron 235-295, skirt 280,
  floor 0.90 m below the ring surface (nm-ring-geometry.csv, MOVEMENT §2.6).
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
PACKET = os.path.join(REPO, "docs/animations/ring-positions-inc2-packet")
RAW = os.path.join(PACKET, "screenshots", "raw")
SCENE = "VPG Ring Positions Inc2 Review"
ROOT = "VPG_RingPositionsInc2Review"
PFX = "vpginc2_"
PROTECTED = {"Scene", "VPG Ordinary Grapple Review", "VPG Recovery Clip Review", "VPG Mat Source Review",
             "VPG Ring Positions Review"}
NS = bpy.app.driver_namespace.setdefault("vpg_inc2", {"verts": {}, "polys": None, "polybone": None})

CORE = {"pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg"}
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm"}

# Ring geometry (game units; nm-ring-geometry.csv / MOVEMENT §2.6)
ROPE, APRON_IN, APRON_OUT, SKIRT = 230.0, 235.0, 295.0, 280.0
CORNER, POST = 230.0, 280.0
TOL = 0.15          # vertices may sit this far below a surface before they count as below it
SUPPORT = 0.06      # vertices within this height of a surface count as its support contacts

# Embedded GLB id -> repository path (verified by scripts/survey.py: asset.extras.animation_file ==
# animations[0].extras.file for every entry).
FILES = {
    11890: "shared/apron/grapples/grappling-from-the-apron-kind-1.glb",
    11891: "shared/apron/grapples/grappled-from-the-apron-kind-1.glb",
    13070: "shared/apron/grapples/grappling-from-the-apron-kind-2.glb",
    13071: "shared/apron/grapples/grappled-from-the-apron-kind-2.glb",
    13072: "shared/apron/grapples/grappling-from-the-apron-kind-3.glb",
    13073: "shared/apron/grapples/grappled-from-the-apron-kind-3.glb",
    13074: "shared/apron/grapples/grappling-from-the-apron-kind-4.glb",
    13075: "shared/apron/grapples/grappled-from-the-apron-kind-4.glb",
    12912: "shared/apron/grapples/grappling-from-the-apron-kind-5.glb",
    12913: "shared/apron/grapples/grappled-from-the-apron-kind-5.glb",
    12914: "shared/apron/grapples/grappling-from-the-apron-kind-6.glb",
    12915: "shared/apron/grapples/grappled-from-the-apron-kind-6.glb",
    16870: "moves/special/unused-special.glb",
    16871: "unidentified/named-by-similarity/grappled-across-the-ropes.glb",
    11902: "shared/apron/standing-on-apron/grapple-attempt-kind-5.glb",
    11903: "shared/apron/standing-on-apron/grapple-attempt.glb",
    11745: "unidentified/unnamed/unnamed-11745.glb",
    12519: "shared/standing/stances/back-to-a-stance-after-an-action-stances.glb",
    11981: "shared/irish-whip/irish-whip-actor-start.glb",
    11982: "shared/irish-whip/irish-whip-target-start.glb",
    11983: "shared/irish-whip/irish-whip-actor-release.glb",
    11984: "shared/irish-whip/irish-whip-target-release.glb",
    11985: "shared/irish-whip/irish-whip-target-kind-6.glb",
    11986: "shared/irish-whip/irish-whip-actor-release-kind-3.glb",
    11987: "shared/irish-whip/irish-whip-actor-release-kind-2.glb",
    11988: "shared/irish-whip/irish-whip-target-kind-7.glb",
    11989: "shared/irish-whip/irish-whip-actor-start-kind-3.glb",
    11990: "shared/irish-whip/irish-whip-target-11990.glb",
    11991: "shared/irish-whip/irish-whip-actor-start-kind-2.glb",
    11992: "shared/irish-whip/irish-whip-target-11992.glb",
    11993: "shared/irish-whip/irish-whip-actor-start-kind-4.glb",
    11994: "shared/irish-whip/irish-whip-target-11994.glb",
    11995: "unidentified/unnamed/unnamed-11995.glb",
    11996: "shared/irish-whip/irish-whip-target-11996.glb",
    11997: "unidentified/named-by-similarity/reversal-11997.glb",
    11998: "shared/irish-whip/irish-whip-target-11998.glb",
    11999: "shared/irish-whip/irish-whip-actor-kind-4.glb",
    12000: "shared/irish-whip/irish-whip-target-12000.glb",
    12001: "shared/irish-whip/irish-whip-target-kind-8.glb",
    12002: "shared/irish-whip/irish-whip-target-kind-9.glb",
    12823: "shared/irish-whip/irish-whip-actor-kind-5.glb",
    12824: "shared/irish-whip/irish-whip-target-kind-5.glb",
    12825: "shared/irish-whip/irish-whip-target-kind-10.glb",
    12826: "shared/irish-whip/irish-whip-target-kind-11.glb",
    12834: "shared/irish-whip/irish-whip-target-12834.glb",
    13040: "unidentified/unnamed/unnamed-13040.glb",
    15258: "unidentified/named-by-similarity/irish-whip-target-15258.glb",
    11953: "shared/running/rope-rebounds/bouncing-off-the-ropes-into-them.glb",
    11954: "shared/running/rope-rebounds/bouncing-off-the-ropes-out-of-them.glb",
    11955: "shared/running/rope-rebounds/bouncing-off-the-ropes-11955.glb",
    11956: "shared/running/rope-rebounds/bouncing-off-the-ropes-out-of-them-kind-2.glb",
    11957: "shared/running/rope-rebounds/bouncing-off-the-ropes-11957.glb",
    11958: "shared/running/rope-rebounds/bouncing-off-the-ropes-kind-3.glb",
    11839: "shared/running/running/run-movement-styles-0-to-3.glb",
    11843: "shared/running/running/run-during-a-move-kind-1.glb",
    12084: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-kind-1.glb",
    12085: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-kind-2.glb",
    12086: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-kind-3.glb",
    12087: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-kind-4.glb",
    12089: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-getting-down-kinds-3-and-4.glb",
    12090: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-getting-down-kinds-1-and-2.glb",
    12092: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-crouching-on-top.glb",
    12093: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-12093.glb",
    12094: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-from-outside-the-ring-kind-1.glb",
    12095: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-12095.glb",
    12096: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-from-outside-the-ring-kind-2.glb",
    12097: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-getting-down-from-outside-the-ring-kind-2.glb",
    12098: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-getting-down-from-outside-the-ring-kind-1.glb",
    16566: "moves/turnbuckle/flying-attacks/standing-target/double-axe-handle-flying-to-standing.glb",
    16572: "moves/turnbuckle/flying-attacks/standing-target/flying-clothesline.glb",
    16635: "moves/turnbuckle/flying-attacks/laying-target/back-elbow-drop.glb",
    16643: "moves/turnbuckle/flying-attacks/laying-target/knee-drop-flying-strong-to-downed.glb",
    16602: "moves/turnbuckle/flying-attacks/laying-target/body-splash.glb",
    17144: "moves/taunts/top-rope/taunt-004-turnbuckle-taunt.glb",
    17147: "moves/taunts/top-rope/taunt-005-turnbuckle-taunt.glb",
    17153: "moves/taunts/apron/taunt-001-apron-taunt.glb",
    16817: "moves/turnbuckle/flying-attacks/second-rope/diving-elbow-turnbuckle-inside-attack.glb",
    16820: "moves/apron/flying-attacks/dropping-elbow.glb",
    16822: "moves/apron/flying-attacks/diving-elbow-running-flying-attack-from-apron.glb",
    12074: "shared/turnbuckle/corner/hanging-the-target-upside-down-in-the-corner.glb",
    12075: "shared/turnbuckle/corner/hung-upside-down-in-the-corner.glb",
    12076: "shared/turnbuckle/corner/hanging-upside-down-in-the-corner.glb",
    12081: "shared/turnbuckle/corner/hanging-upside-down-in-the-corner-dropping-down.glb",
    12055: "unidentified/unnamed/unnamed-12055.glb",
    15341: "moves/irish-whip/corner-counters/boot-to-face.glb",
    15342: "moves/irish-whip/corner-counters/sling-over-target.glb",
    15343: "moves/irish-whip/corner-counters/headstand.glb",
    12056: "shared/turnbuckle/corner/stuck-in-the-corner-kind-2.glb",
    12057: "shared/turnbuckle/corner/stuck-in-the-corner-kind-2-other-side.glb",
}

VIEWS = {
    "side": (1.0, 0.12, 0.0),        # from engine +X (wrestler's left): forward = image left
    "front34": (0.55, 0.5, 0.85),    # front-left-above
    "back34": (0.6, 0.45, -0.85),
    "top": (0.0, 1.0, 0.0001),       # from above; engine +Z (start facing) points up in the image
}
COLORS = {
    "solo": (0.85, 0.62, 0.42, 1.0), "step2": (0.95, 0.80, 0.35, 1.0), "actor": (0.25, 0.45, 1.0, 1.0),
    "target": (1.0, 0.35, 0.25, 1.0), "ghost": (0.6, 0.62, 0.66, 1.0), "green": (0.35, 0.8, 0.4, 1.0),
    "mat": (0.78, 0.80, 0.84, 1.0), "apron": (0.55, 0.70, 0.88, 1.0), "floor": (0.36, 0.38, 0.42, 1.0),
    "skirt": (0.30, 0.30, 0.55, 1.0), "rope": (0.92, 0.18, 0.15, 1.0), "grid": (0.55, 0.57, 0.6, 1.0),
    "post": (0.85, 0.85, 0.3, 1.0), "x": (0.9, 0.15, 0.12, 1.0), "z": (0.15, 0.35, 0.95, 1.0),
    "level": (0.15, 0.75, 0.35, 1.0),
}


def eng(v):
    """Engine (x, y, z) -> Blender (x, -z, y)."""
    return mathutils.Vector((v[0], -v[2], v[1]))


def rot_e(v, yaw_deg):
    """Engine `rotate(v, yaw)` for (..., 3) arrays."""
    c, s = math.cos(math.radians(yaw_deg)), math.sin(math.radians(yaw_deg))
    out = np.array(v, dtype=np.float64, copy=True)
    out[..., 0] = v[..., 0] * c + v[..., 2] * s
    out[..., 2] = v[..., 2] * c - v[..., 0] * s
    return out


# ----------------------------------------------------------------------------- scene and import

def scene():
    if SCENE in PROTECTED:
        raise RuntimeError("refusing to use a protected scene")
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    sc.render.fps, sc.render.fps_base = 30, 1.0
    win = getattr(bpy.context, "window", None)
    if win is not None and win.scene != sc:
        win.scene = sc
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


def import_files(fids):
    """Import each GLB once into its own collection `vpginc2_<fid>` (excluded from the view layer)."""
    sc, root = scene()
    vl = sc.view_layers[0]
    if bpy.context.window_manager is not None and getattr(bpy.context, "window", None) is not None:
        bpy.context.window.view_layer = vl
    done = []
    for fid in fids:
        name = f"{PFX}{fid}"
        if bpy.data.collections.get(name):
            continue
        path = os.path.join(REPO, "assets/animations", FILES[fid])
        coll = bpy.data.collections.new(name)
        root.children.link(coll)
        coll["animation_file"] = int(fid)
        vl.active_layer_collection = vl.layer_collection.children[root.name].children[coll.name]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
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
    a = bpy.data.objects[f"{PFX}{fid}_armature"].animation_data.action
    return int(round(a.frame_range[1])) + 1


def _vertbones(o):
    names = {g.index: g.name for g in o.vertex_groups}
    return [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else "" for v in o.data.vertices]


def _polybones(o):
    vb = _vertbones(o)
    return [vb[p.vertices[0]] for p in o.data.polygons]


def cache_files(fids):
    """Evaluate each clip's skinned mesh at every baked sample (armature at identity), ENGINE coords."""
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
            NS["polybone"] = _polybones(mesh)
            NS["vertbone"] = _vertbones(mesh)
        out, jts = [], []
        for f in range(n_frames(fid)):
            sc.frame_set(f)
            ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            m = ev.to_mesh()
            mw = ev.matrix_world
            b = np.array([tuple(mw @ v.co) for v in m.vertices], dtype=np.float64)
            out.append(np.stack([b[:, 0], b[:, 2], -b[:, 1]], 1))  # Blender -> engine
            ev.to_mesh_clear()
            hb = [arm.matrix_world @ pb.head for pb in arm.pose.bones]
            jts.append([(h.x, h.z, -h.y) for h in hb])
        NS["verts"][fid] = np.stack(out)
        NS.setdefault("joints", {})[fid] = np.array(jts)
        NS["bone_names"] = [pb.name for pb in arm.pose.bones]
        lc.exclude = True
    sc.frame_set(keep)
    return sorted(NS["verts"])


# ----------------------------------------------------------------------------- BVH contact

def place(v, yaw, x, z, y=0.0):
    """Engine placement of actor-local metres: rotate about +Y by yaw, then translate."""
    q = rot_e(v, yaw)
    q[..., 0] += x
    q[..., 1] += y
    q[..., 2] += z
    return q


def _masks():
    pb = NS["polybone"]
    return [b in CORE for b in pb], [b in HANDS for b in pb]


def _trees(fid):
    key = ("trees", fid)
    if key not in NS:
        NS[key] = [BVHTree.FromPolygons(v.tolist(), NS["polys"]) for v in NS["verts"][fid]]
    return NS[key]


def overlap(actor, target, yaw, x, z, y=0.0, frames=None, stop_on_core=False):
    """Per-frame BVH face-pair counts: `core` (actor core x target core), `hand` (actor hand/forearm
    faces touching any target face), `total`. Frame f pairs actor f with target f (held at the end)."""
    va, vt = NS["verts"][actor], NS["verts"][target]
    ta_all = _trees(actor)
    core, hand = _masks()
    if frames is None:
        frames = list(range(max(len(va), len(vt))))
    rows = []
    for f in frames:
        fa, ft = min(f, len(va) - 1), min(f, len(vt) - 1)
        tt = BVHTree.FromPolygons(place(vt[ft], yaw, x, z, y).tolist(), NS["polys"])
        pr = ta_all[fa].overlap(tt)
        r = {"f": f, "core": sum(1 for i, j in pr if core[i] and core[j]),
             "hand": sum(1 for i, j in pr if hand[i]), "total": len(pr)}
        rows.append(r)
        if stop_on_core and r["core"]:
            break
    return rows


def summary(rows):
    return {"frames": len(rows), "max_core": max(r["core"] for r in rows),
            "core_frames": sum(r["core"] > 0 for r in rows), "hand_frames": sum(r["hand"] > 0 for r in rows),
            "contact_frames": sum(r["total"] > 0 for r in rows),
            "hand_frame_list": [r["f"] for r in rows if r["hand"] > 0]}


# ----------------------------------------------------------------------------- surface roles

PHI_STEP = 5
_PHIS = np.radians(np.arange(0, 360, PHI_STEP))
_N = np.stack([np.sin(_PHIS), np.cos(_PHIS)], 1)


def _proj(pts):
    if len(pts) == 0:
        return None
    d = 100.0 * (pts[:, [0, 2]] @ _N.T)
    return d.min(0), d.max(0)


def onset_frame(fid, thresh=0.25):
    """First sample whose pelvis-height proxy (mean of the 5 lowest-y core vertices is not robust,
    so use the vertex-cloud minimum of the pelvis band) leaves the frame-0 level by `thresh` m."""
    v = NS["verts"][fid]
    pb = NS["polybone"]
    pel = [i for i, p in enumerate(NS["polys"]) if pb[i] == "pelvis"]
    vid = sorted({k for i in pel for k in NS["polys"][i]})
    h = v[:, vid, 1].mean(1)
    for f in range(len(h)):
        if abs(h[f] - h[0]) > thresh:
            return f
    return len(h) - 1


def pelvis_y(fid):
    """Pelvis joint height per baked sample (engine metres, clip frame)."""
    return NS["joints"][fid][:, NS["bone_names"].index("pelvis"), 1]


SUPPORT_GROUPS = {
    "left foot": ("left-foot", "left-lower-leg"), "right foot": ("right-foot", "right-lower-leg"),
    "torso": ("pelvis", "lower-abdomen", "upper-body"),
}


def _support_bound(v, pel, level):
    """Binding support projection of a placed vertex cloud [frames, n, 3] on a surface at `level`.

    A frame is *on* the surface while the pelvis is at least 0.45 m above it (upright: standing,
    kneeling, lunging with one leg over an edge) or 0.05-0.45 m above it with no vertex more than
    TOL below it (lying on it). Upright frames are supported by either foot (its foot/lower-leg
    vertices within -TOL..+SUPPORT of the surface); lying frames by the torso (pelvis, abdomen,
    chest vertices in that band). Per phi the frame needs only its least-outward supporting element
    on the platform, so the bound is max over frames of min over elements of the element's maximum
    outward projection. Returns (bound[P] or None, support frame count)."""
    vb = NS["vertbone"]
    groups = {k: np.array([b in names for b in vb]) for k, names in SUPPORT_GROUPS.items()}
    bound, count = None, 0
    for fr, py in zip(v, pel):
        h = py - level
        if h >= 0.45:
            keys = ("left foot", "right foot")
        elif 0.05 <= h < 0.45 and fr[:, 1].min() >= level - TOL:
            keys = ("torso",)
        else:
            continue
        band = (fr[:, 1] >= level - TOL) & (fr[:, 1] <= level + SUPPORT)
        best = None
        for k in keys:
            sel = fr[band & groups[k]]
            if len(sel):
                e = _proj(sel)[1]
                best = e if best is None else np.minimum(best, e)
        if best is None:
            continue
        count += 1
        bound = best if bound is None else np.maximum(bound, best)
    return bound, count


def surface_feasibility(actor, target, yaw, x, z, y, receiver_area="any", _arrays=False):
    """Feasible ring-edge orientations for one placement (surface-role constraints).

    Returns, per phi (5 deg steps), the actor radial interval [lo, hi] (units) satisfying:
      * every actor vertex more than TOL below the ring/apron surface (floor case: y < 0.90 - TOL;
        same-level case: y < -TOL) is outside the skirt (radial >= 280);
      * every receiver vertex more than TOL below the ring/apron surface is outside the skirt
        (>= 280), so the receiver reaches the floor only by passing over the apron edge;
      * in every frame in which the receiver is on the ring/apron level, one supporting element
        (a foot upright, the torso lying) is on the platform (radial <= 295); `receiver_area`
        'apron' also puts the receiver's frame-0 pelvis on the apron (235-295), 'ring' inside the
        ropes (<= 230);
      * same-level case: in every frame one actor supporting element is on the platform (<= 295).
    """
    va = NS["verts"][actor]
    vt = place(NS["verts"][target], yaw, x, z, y)
    ring_y = y if y > 0.45 else 0.0          # ring/apron surface height in the actor frame
    A = va.reshape(-1, 3)
    T = vt.reshape(-1, 3)
    lo = np.full(len(_PHIS), -1e9)
    hi = np.full(len(_PHIS), 1e9)
    p = _proj(A[A[:, 1] < ring_y - TOL])
    if p is not None:
        lo = np.maximum(lo, SKIRT - p[0])
    if ring_y == 0.0:    # actor on the ring/apron level: his support must be on the platform
        bnd, _ = _support_bound(va, pelvis_y(actor), 0.0)
        if bnd is not None:
            hi = np.minimum(hi, APRON_OUT - bnd)
    p = _proj(T[T[:, 1] < ring_y - TOL])
    if p is not None:
        lo = np.maximum(lo, SKIRT - p[0])
    bnd, nsup = _support_bound(vt, pelvis_y(target) + y, ring_y)
    if bnd is not None:
        hi = np.minimum(hi, APRON_OUT - bnd)
    pel0 = place(NS["joints"][target][0:1, NS["bone_names"].index("pelvis")], yaw, x, z, y)
    pp = _proj(pel0)[0]
    if receiver_area == "apron":
        lo = np.maximum(lo, APRON_IN - pp)
        hi = np.minimum(hi, APRON_OUT - pp)
    elif receiver_area == "ring":
        hi = np.minimum(hi, ROPE - pp)
    if _arrays:
        return lo, hi
    margin = hi - lo
    ok = margin >= 0
    best = int(np.argmax(margin))
    return {"feasible_phis": [int(k * PHI_STEP) for k in np.nonzero(ok)[0]],
            "best_phi": int(best * PHI_STEP), "best_margin_units": round(float(min(margin[best], 999.0)), 1),
            "best_r_a_units": [round(float(lo[best]), 1), round(float(min(hi[best], 9999.0)), 1)],
            "receiver_support_frames": int(nsup)}


# ----------------------------------------------------------------------------- sweeps (background)

APRON_PAIRS = [(1, 11890, 11891, True), (2, 13070, 13071, True), (3, 13072, 13073, True),
               (4, 13074, 13075, False), (5, 12912, 12913, True), (6, 12914, 12915, False),
               (154, 16870, 16871, True)]


def contact_window(target, drop):
    on = onset_frame(target)
    return max(0, on - 12), on + 4, on


def sweep_pair(actor, target, drop, yaws=range(0, 360, 15), xs=None, zs=None, ys=(0.0, 0.9), stride=2):
    """Coarse placement sweep. A placement survives when it has no core-core face overlap on any
    sampled frame (stride) and actor-hand contact on >= 2 sampled frames inside the contact window
    (12 samples before the receiver's height onset to 4 after). Survivors are re-checked on every
    frame and scored for surface-role feasibility."""
    xs = xs if xs is not None else [round(-1.0 + 0.1 * i, 2) for i in range(21)]
    zs = zs if zs is not None else [round(-0.8 + 0.1 * i, 2) for i in range(25)]
    cache_files([actor, target])
    n = max(len(NS["verts"][actor]), len(NS["verts"][target]))
    w0, w1, on = contact_window(target, drop)
    win = [f for f in range(w0, min(w1, n - 1) + 1)]
    others = [f for f in range(0, n, stride) if f not in win]
    survivors = []
    tested = 0
    for yaw in yaws:
        for y in ys:
            for x in xs:
                for z in zs:
                    tested += 1
                    rw = overlap(actor, target, yaw, x, z, y, frames=win[::stride] or win, stop_on_core=True)
                    if any(r["core"] for r in rw) or sum(r["hand"] > 0 for r in rw) < 2:
                        continue
                    ro = overlap(actor, target, yaw, x, z, y, frames=others, stop_on_core=True)
                    if any(r["core"] for r in ro):
                        continue
                    survivors.append((yaw, x, z, y))
    out = []
    for yaw, x, z, y in survivors:
        s = summary(overlap(actor, target, yaw, x, z, y))
        if s["max_core"]:
            continue
        s["window_hand_frames"] = sum(1 for f in s["hand_frame_list"] if w0 <= f <= w1)
        s.update(yaw=yaw, x=x, z=z, y=y)
        s["surface_any"] = surface_feasibility(actor, target, yaw, x, z, y, "any")
        s["surface_apron"] = surface_feasibility(actor, target, yaw, x, z, y, "apron")
        out.append(s)
    return {"actor": actor, "target": target, "drop": drop, "tested": tested, "contact_window": [w0, w1],
            "onset_frame": on, "grid": {"yaw_step": 15, "x": [xs[0], xs[-1], 0.1], "z": [zs[0], zs[-1], 0.1],
                                         "y": list(ys), "stride": stride}, "clean": out}


def _interval_at(actor, target, yaw, x, z, y, area, k):
    lo, hi = surface_feasibility(actor, target, yaw, x, z, y, area, _arrays=True)
    return [round(float(lo[k]), 1), round(float(min(hi[k], 9999.0)), 1)]


def NS_feet_end(fid):
    """Clip-frame feet midpoint at the last sample (cached joints)."""
    cache_files([fid])
    jt = NS["joints"][fid][-1]
    names = NS["bone_names"]
    return (jt[names.index("left-foot")] + jt[names.index("right-foot")]) / 2


def _bg_main(argv):
    mode, outp = argv[0], argv[1]
    scene()
    res = {}
    if mode == "sweep":
        sel = [int(a) for a in argv[2:]]
        for kind, a, t, drop in APRON_PAIRS:
            if sel and kind not in sel:
                continue
            r = sweep_pair(a, t, drop)
            r["kind"] = kind
            res[str(kind)] = r
            print(f"kind {kind}: tested {r['tested']} clean {len(r['clean'])}", flush=True)
            json.dump(res, open(outp, "w"))
    elif mode == "whip":
        pairs = [(11981, 11982), (11983, 11984), (11986, 11985), (11987, 11988), (12074, 12075)]
        for a, t in pairs:
            cache_files([a, t])
            out = []
            for yaw in range(0, 360, 15):
                for x in [round(-1.0 + 0.1 * i, 2) for i in range(21)]:
                    for z in [round(-0.6 + 0.1 * i, 2) for i in range(23)]:
                        ro = overlap(a, t, yaw, x, z, 0.0, frames=list(range(0, n_frames(t), 2)), stop_on_core=True)
                        if any(r["core"] for r in ro):
                            continue
                        s = summary(overlap(a, t, yaw, x, z, 0.0))
                        if s["max_core"] == 0 and s["hand_frames"] >= 3:
                            s.update(yaw=yaw, x=x, z=z)
                            out.append(s)
            res[f"{a}/{t}"] = out
            print(f"{a}/{t}: clean {len(out)}", flush=True)
            json.dump(res, open(outp, "w"))
    elif mode == "climb":
        # climb <out> : post clearance of every climb / perch / climb-down / dive, placed in the world
        # ring frame (corner c0); minimum horizontal distance of any vertex from the post axis (2.80, 2.80)
        # for vertices between the floor (-0.90) and 1.45 m above the ring, per anchor choice.
        cases = []
        for d0 in (0.4384, 0.5657, 0.7354):
            for fid in (12084, 12085, 12086, 12087):
                cases.append((f"ring climb d0={d0 * 100:.1f}", fid, (RC[0] - d0 * R2, 0.0, RC[1] - d0 * R2), 45.0))
        for fid in (12084, 12085, 12086, 12087):
            q = rot_e(np.array([NS_feet_end(fid)]), 45.0)[0]
            cases.append(("ring climb, feet end on rope corner", fid, (RC[0] - q[0], 0.0, RC[1] - q[2]), 45.0))
        for fid in (12093, 12094, 12095, 12096):
            sx = -1.0 if fid in (12094, 12095) else 1.0
            cases.append(("apron climb from (178, 265)", fid, (sx * 1.78, 0.0, 2.65), 180.0))
        for fid, yaw in ((12092, 45.0), (12092, -135.0), (12090, 45.0), (12089, -135.0), (12097, -135.0), (12098, -135.0),
                         (16566, -135.0), (16572, -135.0), (16635, -135.0), (16643, -135.0), (16602, -135.0),
                         (17144, -135.0), (17147, -135.0)):
            cases.append(("perch feet on rope corner", fid, None, yaw))
        for label, fid, t, yaw in cases:
            cache_files([fid])
            if t is None:
                jt = NS["joints"][fid][0]
                names = NS["bone_names"]
                fe = (jt[names.index("left-foot")] + jt[names.index("right-foot")]) / 2
                q = rot_e(np.array([fe]), yaw)[0]
                t = (RC[0] - q[0], 0.0, RC[1] - q[2])
            v = place(NS["verts"][fid], yaw, t[0], t[2], 0.0)
            m = (v[..., 1] >= -0.9) & (v[..., 1] <= 1.45)
            px = -2.80 if t[0] < 0 else 2.80      # 12094 / 12095 climb to corner c3 from side 0
            d = np.hypot(v[..., 0] - px, v[..., 2] - 2.80)
            d = np.where(m, d, 9.9)
            f, k = np.unravel_index(int(np.argmin(d)), d.shape)
            pb = NS["vertbone"][k]
            res.setdefault("rows", []).append({"case": label, "file": fid, "yaw": yaw, "t": [round(float(x), 3) for x in t],
                                               "post": [px, 2.80],
                                               "min_post_axis_distance_m": round(float(d[f, k]), 3), "frame": int(f),
                                               "bone": pb, "height_m": round(float(v[f, k, 1]), 2)})
        json.dump(res, open(outp, "w"), indent=1)
    elif mode == "reps":
        # reps <out> <reps.json> : per representative placement, full BVH rows, the phi set and, for the
        # phi closest to 180 (actor facing the ring), the actor radial interval.
        reps = json.load(open(argv[2]))
        for tag, r in reps.items():
            _, a, t, drop = next(p for p in APRON_PAIRS if p[0] == r["kind"])
            cache_files([a, t])
            rows = overlap(a, t, r["yaw"], r["x"], r["z"], r["y"])
            out = {"kind": r["kind"], "actor": a, "receiver": t, "placement": [r["yaw"], r["x"], r["y"], r["z"]],
                   "bvh_rows": rows, "bvh_summary": summary(rows), "contact_window": list(contact_window(t, drop)[:2]),
                   "onset_frame": onset_frame(t)}
            for area in ("any", "apron", "ring"):
                sf = surface_feasibility(a, t, r["yaw"], r["x"], r["z"], r["y"], area)
                if sf["feasible_phis"]:
                    phi = min(sf["feasible_phis"], key=lambda q: abs(((q - 180) + 180) % 360 - 180))
                    va = NS["verts"][a]
                    vt = place(NS["verts"][t], r["yaw"], r["x"], r["z"], r["y"])
                    # interval at that phi: re-run with a single phi by masking the result arrays
                    k = phi // PHI_STEP
                    sf["phi_nearest_180"] = phi
                    sf["r_a_interval_at_phi"] = _interval_at(a, t, r["yaw"], r["x"], r["z"], r["y"], area, k)
                out["surface_" + area] = sf
            res[tag] = out
        json.dump(res, open(outp, "w"), indent=1)
    elif mode == "refine":
        # refine <out> kind y yaw0 x0 z0 : 5 deg / 0.05 m grid, +-30 deg / +-0.25 m around a cluster best
        kind, y = int(argv[2]), float(argv[3])
        yaw0, x0, z0 = (float(v) for v in argv[4:7])
        _, a, t, drop = next(p for p in APRON_PAIRS if p[0] == kind)
        cache_files([a, t])
        w0, w1, on = contact_window(t, drop)
        out = []
        for dyaw in range(-30, 31, 5):
            for i in range(-5, 6):
                for j in range(-5, 6):
                    yaw, x, z = (yaw0 + dyaw) % 360, round(x0 + 0.05 * i, 3), round(z0 + 0.05 * j, 3)
                    ro = overlap(a, t, yaw, x, z, y, stop_on_core=True)
                    if any(r["core"] for r in ro):
                        continue
                    s_ = summary(ro)
                    s_["window_hand_frames"] = sum(1 for f in s_["hand_frame_list"] if w0 <= f <= w1)
                    s_.update(yaw=yaw, x=x, z=z, y=y)
                    s_["surface_any"] = surface_feasibility(a, t, yaw, x, z, y, "any")
                    s_["surface_apron"] = surface_feasibility(a, t, yaw, x, z, y, "apron")
                    s_["surface_ring"] = surface_feasibility(a, t, yaw, x, z, y, "ring")
                    out.append(s_)
        res = {"kind": kind, "y": y, "centre": [yaw0, x0, z0], "contact_window": [w0, w1], "onset": on, "rows": out}
        json.dump(res, open(outp, "w"))
    elif mode == "check":
        # check <out> actor target yaw x z y : full per-frame rows for one placement
        a, t = int(argv[2]), int(argv[3])
        yaw, x, z, y = (float(v) for v in argv[4:8])
        cache_files([a, t])
        rows = overlap(a, t, yaw, x, z, y)
        res = {"rows": rows, "summary": summary(rows)}
        json.dump(res, open(outp, "w"))
    return res


# ----------------------------------------------------------------------------- props

def clear_props():
    c = bpy.data.collections.get(PFX + "props")
    if c:
        for o in list(c.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    return _coll(PFX + "props")


def _mesh_box(name, coll, corners, color):
    """Box from eight ENGINE-space corners ordered (u0v0y0, u0v0y1, u0v1y0, u0v1y1, u1v0y0, ...)."""
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob, do_unlink=True)
    me = bpy.data.meshes.new(name)
    vs = [tuple(eng(c)) for c in corners]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(vs, [], fs)
    ob = bpy.data.objects.new(name, me)
    ob.color = color
    coll.objects.link(ob)
    return ob


def _abox(name, coll, lo, hi, color):
    xs, ys, zs = (lo[0], hi[0]), (lo[1], hi[1]), (lo[2], hi[2])
    return _mesh_box(name, coll, [(x, y, z) for x in xs for z in zs for y in ys], color)


def _obox(name, coll, u, v, y, frame, color):
    """Oriented box: u along `frame[1]` (unit 2-vector, actor x/z), v along frame[2], from origin frame[0]."""
    o, nu, nv = frame
    cs = []
    for uu in u:
        for vv in v:
            for yy in y:
                cs.append((o[0] + uu * nu[0] + vv * nv[0], yy, o[1] + uu * nu[1] + vv * nv[1]))
    return _mesh_box(name, coll, cs, color)


def grid_props(levels=(), half=3.0):
    c = clear_props()
    k = int(half / 0.5)
    for i in range(-k, k + 1):
        a = i * 0.5
        _abox(f"{PFX}gx{i}", c, (a - 0.003, -0.004, -half), (a + 0.003, -0.002, half), COLORS["grid"])
        _abox(f"{PFX}gz{i}", c, (-half, -0.004, a - 0.003), (half, -0.002, a + 0.003), COLORS["grid"])
    _abox(PFX + "ax", c, (0.0, 0.0, -0.012), (0.5, 0.012, 0.012), COLORS["x"])
    _abox(PFX + "az", c, (-0.012, 0.0, 0.0), (0.012, 0.012, 0.5), COLORS["z"])
    for j, y in enumerate(levels):
        _abox(f"{PFX}lvl{j}", c, (-0.02, y - 0.006, -1.6), (0.02, y + 0.006, 1.6), COLORS["level"])
    return c


def edge_props(phi, r_a, ring_y, lateral=2.2):
    """Straight ring side in the actor frame: outward normal angle phi (deg), actor radial r_a (units),
    ring/apron surface at ring_y (m), floor 0.90 m lower."""
    c = clear_props()
    n = (math.sin(math.radians(phi)), math.cos(math.radians(phi)))
    t = (n[1], -n[0])
    fr = ((0.0, 0.0), n, t)

    def u(radial):
        return (radial - r_a) / 100.0

    L = (-lateral, lateral)
    floor_y = ring_y - 0.9
    _obox(PFX + "mat", c, (u(r_a - 260), u(ROPE)), L, (ring_y - 0.04, ring_y), fr, COLORS["mat"])
    _obox(PFX + "apron", c, (u(ROPE), u(APRON_OUT)), L, (ring_y - 0.04, ring_y), fr, COLORS["apron"])
    _obox(PFX + "skirt", c, (u(SKIRT) - 0.01, u(SKIRT) + 0.01), L, (floor_y, ring_y - 0.04), fr, COLORS["skirt"])
    _obox(PFX + "floor", c, (u(SKIRT), u(SKIRT + 330)), L, (floor_y - 0.03, floor_y), fr, COLORS["floor"])
    for k, h in enumerate((0.45, 0.85, 1.25)):
        _obox(f"{PFX}rope{k}", c, (u(ROPE) - 0.015, u(ROPE) + 0.015), L, (ring_y + h - 0.015, ring_y + h + 0.015),
              fr, COLORS["rope"])
    _abox(PFX + "ax", c, (0.0, 0.0, -0.01), (0.35, 0.012, 0.01), COLORS["x"])
    return c


def world_corner_props(lo=0.4, hi=4.0):
    """Corner c0 region in WORLD ring coordinates (metres, ring surface y = 0, floor y = -0.90):
    rope lines x = 2.30 and z = 2.30 meeting at the rope corner (2.30, 2.30), the apron boxes
    (235-295 out, +-208 along; the apron corner square has no box and is drawn grey), the skirt at
    2.80, the post at (2.80, 2.80) and the floor. A green marker sits on the rope corner at the
    1.30 m top of the rope band; a yellow bar runs from it to the post (the turnbuckle segment)."""
    c = clear_props()
    _abox(PFX + "mat", c, (lo, -0.04, lo), (ROPE / 100, 0.0, ROPE / 100), COLORS["mat"])
    _abox(PFX + "apron0", c, (lo, -0.04, APRON_IN / 100), (2.08, 0.0, APRON_OUT / 100), COLORS["apron"])
    _abox(PFX + "apron1", c, (APRON_IN / 100, -0.04, lo), (APRON_OUT / 100, 0.0, 2.08), COLORS["apron"])
    _abox(PFX + "apronsq", c, (2.08, -0.05, APRON_IN / 100), (APRON_OUT / 100, -0.01, APRON_OUT / 100), COLORS["ghost"])
    _abox(PFX + "apronsq2", c, (APRON_IN / 100, -0.05, 2.08), (APRON_OUT / 100, -0.01, APRON_IN / 100), COLORS["ghost"])
    _abox(PFX + "skirt0", c, (lo, -0.9, SKIRT / 100 - 0.01), (SKIRT / 100, -0.05, SKIRT / 100 + 0.01), COLORS["skirt"])
    _abox(PFX + "skirt1", c, (SKIRT / 100 - 0.01, -0.9, lo), (SKIRT / 100 + 0.01, -0.05, SKIRT / 100), COLORS["skirt"])
    _abox(PFX + "floor0", c, (lo, -0.93, SKIRT / 100), (hi, -0.9, hi), COLORS["floor"])
    _abox(PFX + "floor1", c, (SKIRT / 100, -0.93, lo), (hi, -0.9, SKIRT / 100), COLORS["floor"])
    for k, h in enumerate((0.45, 0.85, 1.25)):
        _abox(f"{PFX}ropez{k}", c, (lo, h - 0.015, ROPE / 100 - 0.015), (ROPE / 100, h + 0.015, ROPE / 100 + 0.015), COLORS["rope"])
        _abox(f"{PFX}ropex{k}", c, (ROPE / 100 - 0.015, h - 0.015, lo), (ROPE / 100 + 0.015, h + 0.015, ROPE / 100), COLORS["rope"])
    _abox(PFX + "post", c, (2.74, -0.9, 2.74), (2.86, 1.45, 2.86), COLORS["post"])
    _abox(PFX + "cornerpt", c, (2.27, 1.28, 2.27), (2.33, 1.34, 2.33), COLORS["level"])
    _abox(PFX + "cornerpole", c, (2.29, 0.0, 2.29), (2.31, 1.30, 2.31), COLORS["level"])
    n = 8
    for i in range(n):                              # turnbuckle segment rope corner -> post at 1.30 m
        a0 = 2.30 + 0.5 * i / n
        _abox(f"{PFX}tb{i}", c, (a0, 1.29, a0), (a0 + 0.5 / n, 1.31, a0 + 0.5 / n), COLORS["post"])
    return c


def _quad(name, coll, pts, y0, y1, color):
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob, do_unlink=True)
    me = bpy.data.meshes.new(name)
    vs = [tuple(eng((p[0], y0, p[1]))) for p in pts] + [tuple(eng((p[0], y1, p[1]))) for p in pts]
    k = len(pts)
    fs = [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]
    me.from_pydata(vs, [], fs)
    ob = bpy.data.objects.new(name, me)
    ob.color = color
    coll.objects.link(ob)
    return ob


# ----------------------------------------------------------------------------- rendering

def _camera(sc):
    cam = bpy.data.objects.get(PFX + "camera")
    if not cam:
        cam = bpy.data.objects.new(PFX + "camera", bpy.data.cameras.new(PFX + "camera"))
        bpy.data.collections[ROOT].objects.link(cam)
    cam.data.type = "ORTHO"
    sc.camera = cam
    return cam


def _aim(cam, pts, eye_dir, w, h, margin=1.08):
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
    try:
        sc.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        pass
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_shadows = False
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    if sc.world is None or sc.world.name != PFX + "world":   # this scene's own world only
        wd = bpy.data.worlds.get(PFX + "world") or bpy.data.worlds.new(PFX + "world")
        wd.color = (0.05, 0.055, 0.065)
        sc.world = wd


def _solo(fids):
    root = bpy.data.collections[ROOT]
    for c in root.children:
        on = c.name == PFX + "props" or c.get("animation_file") in fids
        _layer(c.name).exclude = not on


def _placement_empty(name):
    e = bpy.data.objects.get(name)
    if not e:
        e = bpy.data.objects.new(name, None)
        bpy.data.collections[ROOT].objects.link(e)
    return e


def _eval(fid, f):
    """Evaluate a clip at frame f: its collection must be in the view layer, and the depsgraph is
    refreshed before and after the frame change so pose bones are never stale."""
    sc, _ = scene()
    lc = _layer(f"{PFX}{fid}")
    lc.exclude = False
    vl = sc.view_layers[0]
    vl.update()
    sc.frame_set(min(f, n_frames(fid) - 1))
    vl.update()
    bpy.context.evaluated_depsgraph_get().update()


def _pose_points(fid, f):
    """Joint heads (engine metres) of a clip at frame f, through its current world transform."""
    _eval(fid, f)
    arm = bpy.data.objects[f"{PFX}{fid}_armature"]
    out = []
    for b in arm.pose.bones:
        p = arm.matrix_world @ b.head
        out.append((p.x, p.z, -p.y))
    return out


def _put(fid, t=(0.0, 0.0, 0.0), yaw=0.0, color="solo", slot=0):
    """Place a clip's armature at engine translation t / yaw through its own placement empty."""
    arm = bpy.data.objects[f"{PFX}{fid}_armature"]
    e = _placement_empty(f"{PFX}place_{fid}")
    e.location = eng(t)
    e.rotation_euler = (0.0, 0.0, math.radians(yaw))
    arm.parent = e
    arm.matrix_parent_inverse.identity()
    arm.matrix_basis = mathutils.Matrix.Identity(4)     # the clip frame sits exactly on the empty
    bpy.data.objects[f"{PFX}{fid}_mesh"].color = COLORS[color]


def corners_of(box):
    if not box:
        return []
    (x0, y0, z0), (x1, y1, z1) = box
    return [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]


def render_tile(path, members, frame, view, res, frame_pts):
    """members: [(fid, t, yaw, color)]; frame_pts: engine points framing the tile."""
    sc, _ = scene()
    _setup_render(sc, res)
    cam = _camera(sc)
    import_files([m[0] for m in members])
    _solo([m[0] for m in members])
    for fid, t, yaw, color in members:
        _put(fid, t, yaw, color)
    w, h = (res, res) if isinstance(res, int) else res
    eye = VIEWS[view] if isinstance(view, str) else view
    _aim(cam, frame_pts, eye, w, h)
    sc.frame_set(frame)        # every member of a tile plays the same scene frame (held at its end)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return os.path.basename(path)


# ----------------------------------------------------------------------------- sheet plan

R2 = math.sqrt(0.5)
RC = (ROPE / 100.0, ROPE / 100.0)          # rope corner c0 (m)
D_STAND = 0.5657                           # in-corner standing radius 56.57 units (MOVEMENT sec. 2.4)


def local_joint(fid, f, names=("left-foot", "right-foot")):
    """Mean engine position of the named joints at frame f in the clip's own frame (armature space)."""
    import_files([fid])
    arm = bpy.data.objects[f"{PFX}{fid}_armature"]
    _eval(fid, f)
    pts = []
    for nm in names:
        h = arm.pose.bones[nm].head          # armature space == the clip frame (Blender axes)
        pts.append((h.x, h.z, -h.y))
    return tuple(sum(p[i] for p in pts) / len(pts) for i in range(3))


def anchor(fid, f, world_xz, yaw, names=("left-foot", "right-foot")):
    """Translation putting the clip's joints `names` at frame f on world (x, z) under yaw."""
    q = local_joint(fid, f, names)
    r = rot_e(np.array([q]), yaw)[0]
    return (world_xz[0] - r[0], 0.0, world_xz[1] - r[2])


def ring_start(d0=D_STAND):
    """Clip translation for a ring climb whose frame-0 pelvis is d0 m from the rope corner on the inward diagonal."""
    return (RC[0] - d0 * R2, 0.0, RC[1] - d0 * R2)


def _tile(members, f, caption, props=("corner",), view="diag", box=None):
    return {"members": members, "f": f, "caption": caption, "props": props, "view": view, "box": box}


EYES = {"diag": (0.7, 0.18, -0.7), "ringside": (-0.62, 0.42, -0.78), "ringside2": (-0.78, 0.42, -0.62), "diaglow": (0.707, 0.04, -0.707), "top": (0.0, 1.0, 0.0001),
        "front34": (0.55, 0.5, 0.85), "side": (1.0, 0.12, 0.0), "back34": (0.6, 0.45, -0.85)}
CORNER_BOX = [(1.45, -0.35, 1.45), (2.9, 2.45, 2.9)]
PROFILE_BOX = [(1.55, 0.6, 1.55), (2.95, 2.45, 2.95)]
WIDE_TOP = [(0.9, -0.35, 0.9), (3.1, 2.4, 3.1)]


def climb_rows():
    st = ring_start()
    rows = [
        ("t1", "ring climbs from the in-corner standing radius 56.6 (pelvis on the inward diagonal, facing c0): 12084 kind 1 | 12085 kind 2 | 12086 kind 3 | 12087 kind 4", [
            _tile([(12084, st, 45.0, "solo")], 0, "12084 f0 (d0 = 56.6)", view="ringside", box=CORNER_BOX),
            _tile([(12084, st, 45.0, "solo")], 22, "12084 f22", view="ringside", box=CORNER_BOX),
            _tile([(12084, st, 45.0, "solo")], 40, "12084 f40 perched, faces out", view="ringside", box=CORNER_BOX),
            _tile([(12085, st, 45.0, "solo")], 34, "12085 f34 perched, faces out", view="ringside", box=CORNER_BOX),
            _tile([(12086, st, 45.0, "solo")], 80, "12086 f80 turned, faces in", view="ringside", box=CORNER_BOX),
            _tile([(12087, st, 45.0, "solo")], 64, "12087 f64 turned, faces in", view="ringside", box=CORNER_BOX)]),
        ("t2", "profile across the diagonal (green pole = rope corner, yellow = turnbuckle segment and post): climb ends from d0 = 56.6; perch 12092 out / in", [
            _tile([(12084, st, 45.0, "solo")], 40, "12084 end: feet 6.6 past corner", view="diaglow", box=PROFILE_BOX),
            _tile([(12085, st, 45.0, "solo")], 34, "12085 end: 11.5 past", view="diaglow", box=PROFILE_BOX),
            _tile([(12086, st, 45.0, "solo")], 80, "12086 end: 13.7 past", view="diaglow", box=PROFILE_BOX),
            _tile([(12087, st, 45.0, "solo")], 64, "12087 end: 10.7 past", view="diaglow", box=PROFILE_BOX),
            _tile([(12092, anchor(12092, 0, RC, 45.0), 45.0, "step2")], 0, "12092 perch out, feet on corner", view="ringside", box=CORNER_BOX),
            _tile([(12092, anchor(12092, 0, RC, -135.0), -135.0, "step2")], 0, "12092 perch in, feet on corner", view="ringside", box=CORNER_BOX)]),
        ("t3", "apron climbs from the apron centre line 265 at the 178 tangential limit (side 0, facing the ring = world -z): 12093 / 12094 kind 1, 12096 kind 2", [
            _tile([(12093, (1.78, 0.0, 2.65), 180.0, "solo")], 0, "12093 f0 (178, 265)", view="ringside", box=CORNER_BOX),
            _tile([(12093, (1.78, 0.0, 2.65), 180.0, "solo")], 26, "12093 f26", view="ringside", box=CORNER_BOX),
            _tile([(12093, (1.78, 0.0, 2.65), 180.0, "solo")], 52, "12093 f52 feet on corner, in", view="ringside", box=CORNER_BOX),
            _tile([(12093, (1.78, 0.0, 2.65), 180.0, "solo")], 52, "12093 end, profile: feet on corner", view="diaglow", box=PROFILE_BOX),
            _tile([(12096, (1.78, 0.0, 2.65), 180.0, "solo")], 40, "12096 f40 faces out (feet 12 in)", view="ringside", box=CORNER_BOX),
            _tile([(12096, (1.78, 0.0, 2.65), 180.0, "solo")], 40, "12096 end, profile", view="diaglow", box=PROFILE_BOX)]),
        ("t4", "climb-downs from a perch with the feet on the rope corner: 12090 (perch out, backward) | 12089 (perch in, forward) | 12097 / 12098 (perch in, to the two aprons)", [
            _tile([(12090, anchor(12090, 0, RC, 45.0), 45.0, "solo")], 14, "12090 f14", view="ringside", box=CORNER_BOX),
            _tile([(12090, anchor(12090, 0, RC, 45.0), 45.0, "solo")], 28, "12090 f28 ring (181, 174)", view="ringside", box=CORNER_BOX),
            _tile([(12089, anchor(12089, 0, RC, -135.0), -135.0, "solo")], 40, "12089 f40 ring (169, 184)", view="ringside", box=CORNER_BOX),
            _tile([(12097, anchor(12097, 0, RC, -135.0), -135.0, "solo")], 21, "12097 f21", view="ringside", box=CORNER_BOX),
            _tile([(12097, anchor(12097, 0, RC, -135.0), -135.0, "solo")], 42, "12097 f42 side-1 apron, faces ring", view="top", box=WIDE_TOP),
            _tile([(12098, anchor(12098, 0, RC, -135.0), -135.0, "solo")], 42, "12098 f42 side-0 apron, faces ring", view="top", box=WIDE_TOP)]),
        ("t5", "Austin/Rock dives from the perch (feet on the rope corner, facing in); raw GLB motion only, the code adds the flight reach (MOVEMENT 7.3)", [
            _tile([(16566, anchor(16566, 0, RC, -135.0), -135.0, "solo")], 0, "16566 Double Axe f0 = perch", view="diag", box=[(0.6, -0.35, 0.6), (2.9, 2.6, 2.9)]),
            _tile([(16566, anchor(16566, 0, RC, -135.0), -135.0, "solo")], 12, "16566 f12 = t11 launch", view="diag", box=[(0.6, -0.35, 0.6), (2.9, 2.6, 2.9)]),
            _tile([(16566, anchor(16566, 0, RC, -135.0), -135.0, "solo")], 26, "16566 f26 = t12 landing", view="diag", box=[(0.6, -0.35, 0.6), (2.9, 2.6, 2.9)]),
            _tile([(16572, anchor(16572, 0, RC, -135.0), -135.0, "solo")], 25, "16572 Flying Clothesline f25", view="diag", box=[(0.6, -0.35, 0.6), (2.9, 2.6, 2.9)]),
            _tile([(16635, anchor(16635, 0, RC, -135.0), -135.0, "solo")], 20, "16635 Back Elbow Drop f20", view="diag", box=[(0.6, -0.35, 0.6), (2.9, 2.6, 2.9)]),
            _tile([(16643, anchor(16643, 0, RC, -135.0), -135.0, "solo")], 26, "16643 Knee Drop f26 (ends airborne)", view="diag", box=[(0.6, -0.35, 0.6), (2.9, 2.6, 2.9)])]),
        ("t6", "taunts: top-rope 233 from the perch (17144 Rock, 17147 Austin) and apron 234 (17153, both) from the apron stance", [
            _tile([(17144, anchor(17144, 0, RC, -135.0), -135.0, "solo")], 0, "17144 f0 = perch", view="ringside", box=CORNER_BOX),
            _tile([(17144, anchor(17144, 0, RC, -135.0), -135.0, "solo")], 60, "17144 f60", view="ringside", box=CORNER_BOX),
            _tile([(17147, anchor(17147, 0, RC, -135.0), -135.0, "solo")], 40, "17147 f40", view="ringside", box=CORNER_BOX),
            _tile([(17153, (1.2, 0.0, 2.65), 180.0, "solo")], 0, "17153 f0 = apron stance", view="ringside", box=[(0.6, -0.95, 1.9), (2.6, 2.3, 3.2)]),
            _tile([(17153, (1.2, 0.0, 2.65), 180.0, "solo")], 24, "17153 f24", view="ringside", box=[(0.6, -0.95, 1.9), (2.6, 2.3, 3.2)]),
            _tile([(16820, (1.2, 0.0, 2.65), 0.0, "solo")], 38, "16820 (271) f38 floor", view="diag", box=[(0.6, -0.95, 1.9), (2.6, 2.3, 4.2)])]),
    ]
    return rows


def edge_eye(phi, elev=0.22, side=1.0):
    """View along the ring side (tangent), slightly above: the edge profile reads floor/skirt/apron."""
    n = (math.sin(math.radians(phi)), math.cos(math.radians(phi)))
    t = (n[1] * side, -n[0] * side)
    return (t[0] + 0.25 * n[0], elev, t[1] + 0.25 * n[1])


# Representative placements from the recorded background study (survey.py BLENDER_APRON_STUDY):
# (kind, actor, receiver, yaw, x, y, z, phi, r_a); phi = feasible outward normal nearest 180 deg
# (actor facing the ring), r_a = middle of the feasible actor radial interval at that phi.
APRON_REPS = {
    "k1": (1, 11890, 11891, 340.0, -0.35, 0.9, 0.85, 180, 372.0),
    "k154": (154, 16870, 16871, 345.0, -0.20, 0.9, 0.65, 170, 338.4),
    "k2a": (2, 13070, 13071, 190.0, 0.10, 0.9, 1.00, 180, 365.6),
    "k2b": (2, 13070, 13071, 75.0, -0.30, 0.9, 0.25, 150, 309.7),
    "k3": (3, 13072, 13073, 175.0, 0.00, 0.9, 1.15, 180, 326.5),
    "k5": (5, 12912, 12913, 175.0, -0.20, 0.9, 1.50, 180, 357.7),
    "k4a": (4, 13074, 13075, 5.0, -0.25, 0.9, 0.65, 180, 348.7),
    "k4b": (4, 13074, 13075, 15.0, -0.60, 0.0, 0.55, None, None),
    "k6a": (6, 12914, 12915, 220.0, 0.15, 0.9, 1.25, 140, 351.3),
    "k6b": (6, 12914, 12915, 305.0, -0.25, 0.9, 0.85, 180, 367.8),
}


def _ptile(rep, f, caption, view=None):
    kind, a, t, yaw, x, y, z, phi, r_a = APRON_REPS[rep]
    props = ("edge", phi, r_a, y) if phi is not None else ("grid", (0.0,))
    eye = view or (edge_eye(phi) if phi is not None else "front34")
    return _tile([(a, (0.0, 0.0, 0.0), 0.0, "actor"), (t, (x, y, z), yaw, "target")], f, caption, props=props, view=eye, box="row")


def apron_rows():
    return [
        ("k1", "kind 1 11890/11891 (slot-219 counter path): actor on the floor, receiver on the apron; hypothesis yaw 340, (x -0.35, y +0.90, z 0.85); band 325-355 deg, x -0.60..-0.15, z 0.75-0.95", [
            _ptile("k1", f, c) for f, c in ((0, "f0 grab (hands on)"), (10, "f10"), (16, "f16 drop onset"), (22, "f22 over the edge"), (44, "f44 floor, doubled over"))]),
        ("k154", "slot 154 16870/16871 (156/157, record 746 location 2/2): receiver standing on the apron; hypothesis yaw 345, (-0.20, +0.90, 0.65); band 320-15 deg, x -0.45..0.05, z 0.35-0.70", [
            _ptile("k154", f, c) for f, c in ((0, "f0"), (10, "f10"), (16, "f16 drop"), (22, "f22"), (44, "f44 floor, doubled over"))]),
        ("k3", "kind 3 13072/13073: receiver starts INSIDE the ropes (no apron start fits), slammed then dragged out; hypothesis yaw 175, (0.00, +0.90, 1.15); band 150-205, x -0.25..0.25, z 0.95-1.25", [
            _ptile("k3", f, c) for f, c in ((0, "f0"), (12, "f12"), (24, "f24 down, dragged"), (38, "f38 off the edge"), (54, "f54 floor, face up"))]),
        ("k5", "kind 5 12912/12913 (= records 717/718 'pull out of ring'): receiver kneeling inside the ropes; hypothesis yaw 175, (-0.20, +0.90, 1.50); band 150-200, x -0.45..0.05, z 1.30-1.65", [
            _ptile("k5", f, c) for f, c in ((0, "f0 kneeling in ring"), (8, "f8"), (20, "f20 dragged"), (32, "f32 off the edge"), (47, "f47 floor, face up"))]),
        ("k2", "kind 2 13070/13071 NOT unique: two disjoint clean placements 115 deg apart (A yaw 190 (0.10, 0.90, 1.00), 14 window contact frames | B yaw 75 (-0.30, 0.90, 0.25), 16 frames)", [
            _ptile("k2a", 0, "A f0"), _ptile("k2a", 14, "A f14"), _ptile("k2a", 32, "A f32 floor"),
            _ptile("k2b", 0, "B f0"), _ptile("k2b", 14, "B f14"), _ptile("k2b", 32, "B f32 floor")]),
        ("k4", "kind 4 13074/13075 NOT unique, surface role open: A receiver on the apron (yaw 5, y +0.90) | B both on the floor (yaw 15, y 0; no edge constraint)", [
            _ptile("k4a", 0, "A f0"), _ptile("k4a", 12, "A f12 slam"), _ptile("k4a", 26, "A f26 lying on apron"),
            _ptile("k4b", 0, "B f0 (floor)"), _ptile("k4b", 12, "B f12"), _ptile("k4b", 26, "B f26")]),
        ("k6", "kind 6 12914/12915 NOT unique: A yaw 220 (0.15, 0.90, 1.25) 8 contact frames | B yaw 305 (-0.25, 0.90, 0.85) 6 frames; same ending as kind 4", [
            _ptile("k6a", 0, "A f0"), _ptile("k6a", 8, "A f8"), _ptile("k6a", 21, "A f21"),
            _ptile("k6b", 0, "B f0"), _ptile("k6b", 8, "B f8"), _ptile("k6b", 21, "B f21")]),
    ]


LOCKUP = ((0.0, 0.0, 0.74), 180.0)          # approved front lock-up placement (catalog lock-up-target, Package B)
GRID = ("grid", (0.0,))


def _wpair(a, t, f, caption, view="front34", place=LOCKUP, box="row"):
    return _tile([(a, (0.0, 0.0, 0.0), 0.0, "actor"), (t, place[0], place[1], "target")], f, caption, props=GRID, view=view, box=box)


def _solo_tile(fid, f, caption, view="front34", color="solo", box="row", props=GRID, t=(0.0, 0.0, 0.0), yaw=0.0):
    return _tile([(fid, t, yaw, color)], f, caption, props=props, view=view, box=box)


def whip_rows():
    return [
        ("w1", "11 / 12 Irish whip start 11981 / 11982 at the approved lock-up placement [0, 0, 0.74] / 180 (frame 0 continues the lock-up end: 6.9 / 3.0 cm); BVH core 0 on 29/29 frames, hands on 29/29", [
            _wpair(11981, 11982, f, c, view="side") for f, c in ((0, "f0 = lock-up end"), (8, "f8"), (16, "f16 swing"), (22, "f22"), (28, "f28 handoff"))]),
        ("w2", "release 11983 / 11984 (authored in the start origin: 5.8 / 11.5 cm) at the same placement: hands on frames 0-15, then the target runs; 11983 ends in 12519 turned -178 deg", [
            _wpair(11983, 11984, f, c, view="side") for f, c in ((0, "f0"), (5, "f5"), (10, "f10 let go"), (17, "f17 target runs"), (25, "f25 actor 12519 @180"))]),
        ("w3", "12 -> 3 handoff: 11984 ends running at 9.7 u/upd (run level 0-1) and matches run cycle 11839 frame 0 at 2.8 deg / 5.4 cm (top view, start facing up)", [
            _solo_tile(11984, 0, "11984 f0", view="top", color="target"),
            _solo_tile(11984, 9, "11984 f9", view="top", color="target"),
            _solo_tile(11984, 17, "11984 f17 end", view="side", color="target"),
            _solo_tile(11839, 0, "11839 run f0 (same scale)", view="side", color="step2"),
            _solo_tile(11843, 0, "11843 run during a move f0 (47 cm)", view="side", color="ghost")]),
        ("w4", "4 rope rebound: 11839 run -> 11953 in (5 upd, faces the ropes) -> 11954 out (13 upd, snaps 171 deg inward) -> 11839 run (6.5 cm @ 0 deg)", [
            _solo_tile(11953, 0, "11953 f0 in", view="side"), _solo_tile(11953, 4, "11953 f4", view="side"),
            _solo_tile(11954, 0, "11954 f0 out", view="side", color="step2"), _solo_tile(11954, 7, "11954 f7", view="side", color="step2"),
            _solo_tile(11954, 13, "11954 f13 -> run", view="side", color="step2")]),
        ("w5", "whip counter at the first rope: 11955 (in) -> 11956 holding the ropes (34 upd, ends 12519); 11958 turning round at the ropes (state 4 step 5)", [
            _solo_tile(11955, 4, "11955 f4", view="side"), _solo_tile(11956, 10, "11956 f10 holds ropes", view="side", color="step2"),
            _solo_tile(11956, 34, "11956 f34 = 12519", view="side", color="step2"), _solo_tile(11958, 7, "11958 f7", view="side"),
            _solo_tile(11958, 14, "11958 f14", view="side")]),
        ("w6", "whip-start variants at the lock-up placement: 11989/11990 (93) and 11993/11994 (99) both end standing; 11995/11996 and 11997/11998 overlap mid-clip (21/36 core faces)", [
            _wpair(11989, 11990, 46, "11989/11990 f46"), _wpair(11989, 11990, 92, "f92 both 12519"),
            _wpair(11993, 11994, 60, "11993/11994 f60"), _wpair(11995, 11996, 30, "11995/11996 f30"),
            _wpair(11997, 11998, 40, "11997/11998 f40")]),
    ]


TREE = ((-0.20, 0.0, 0.80), 180.0)          # recorded tree-of-woe BVH optimum (inc2_review.py whip mode)


def corner_rows():
    return [
        ("c1", "62 / 63 tree of woe 12074 / 12075 (no CSV) at the recorded BVH optimum; 12075 ends on 52 loop 12076 (1.5 cm)", [
            _wpair(12074, 12075, f, c, place=TREE) for f, c in ((0, "f0"), (16, "f16"), (32, "f32"), (48, "f48"), (64, "f64"))]),
        ("c2", "52 hanging loop 12076 (44 hf, wrap 0.8 cm) -> 12081 dropping down (28 hf, starts 0.0 cm from 12076, ends face down)", [
            _solo_tile(12076, 0, "12076 f0"), _solo_tile(12076, 22, "12076 f22"),
            _solo_tile(12081, 0, "12081 f0", color="step2"), _solo_tile(12081, 14, "12081 f14", color="step2"),
            _solo_tile(12081, 28, "12081 f28 face down", color="step2")]),
        ("c3", "25 stop and turn 12055 (17 upd, engine turn 180, unmapped) | 26 slot 207: 15341 Boot to Face, 15343 Headstand (timed by move records)", [
            _solo_tile(12055, 0, "12055 f0"), _solo_tile(12055, 8, "12055 f8"), _solo_tile(12055, 16, "12055 f16 12519 @180"),
            _solo_tile(15341, 12, "15341 f12", color="step2"), _solo_tile(15343, 50, "15343 f50", color="step2")]),
        ("c4", "unpaired whip-family clips (start poses 22-144 cm from any whip, run or stance pose; roles untraced): 12001 k8 | 12002 k9 | 12825 k10 | 12826 k11 | 12834", [
            _solo_tile(12001, 25, "12001 f25"), _solo_tile(12002, 25, "12002 f25"), _solo_tile(12825, 40, "12825 f40"),
            _solo_tile(12826, 30, "12826 f30"), _solo_tile(12834, 30, "12834 f30")]),
    ]


SHEETS = {"turnbuckle_climb_perch_dive": climb_rows, "apron_grapple_placements": apron_rows,
          "irish_whip_and_rebounds": whip_rows, "corner_tree_of_woe_audit": corner_rows}
SHEET_RES = {"turnbuckle_climb_perch_dive": (250, 240), "apron_grapple_placements": (250, 220),
             "irish_whip_and_rebounds": (250, 220), "corner_tree_of_woe_audit": (250, 220)}


def _props(p):
    if p[0] == "corner":
        world_corner_props()
    elif p[0] == "edge":
        edge_props(*p[1:])
    elif p[0] == "grid":
        grid_props(levels=p[1])
    else:
        clear_props()


def _box_pts(box):
    return corners_of(box) if box else []


def render_sheet(name, rows=None):
    """Render one sheet's raw tiles (optionally only some row ids) and update raw/manifest.json."""
    res = SHEET_RES[name]
    plan = SHEETS[name]() if callable(SHEETS[name]) else SHEETS[name]
    manifest_path = os.path.join(RAW, "manifest.json")
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {}
    sheet = manifest.setdefault(name, {})
    done = {}
    for row_id, label, tiles in plan:
        if rows and row_id not in rows:
            continue
        files = []
        row_box = None
        if any(t["box"] == "row" for t in tiles):
            P = []
            for t in tiles:
                for fid, tr, yaw, color in t["members"]:
                    import_files([fid])
                    _put(fid, tr, yaw, color)
                    P += _pose_points(fid, t["f"])
            P = np.array(P)
            lo, hi = P.min(0) - 0.25, P.max(0) + 0.25
            lo[1] = min(lo[1], -0.05)
            row_box = [tuple(lo), tuple(hi)]
        for k, t in enumerate(tiles):
            _props(t["props"])
            for fid, tr, yaw, color in t["members"]:
                import_files([fid])
                _put(fid, tr, yaw, color)
            pts = list(_box_pts(row_box if t["box"] == "row" else t["box"]))
            for fid, tr, yaw, color in t["members"]:
                pts += _pose_points(fid, t["f"])
            view = EYES[t["view"]] if isinstance(t["view"], str) else t["view"]
            path = os.path.join(RAW, f"{name}_{row_id}_{k}.png")
            render_tile(path, t["members"], t["f"], view, res, pts)
            files.append({"file": os.path.basename(path), "caption": t["caption"]})
        sheet[row_id] = {"label": label, "tiles": files}
        done[row_id] = len(files)
    os.makedirs(RAW, exist_ok=True)
    json.dump(manifest, open(manifest_path, "w"), indent=1)
    return done


if __name__ == "__main__" and bpy.app.background and "--" in sys.argv and "VPG_REPO" not in globals():
    _bg_main(sys.argv[sys.argv.index("--") + 1:])
