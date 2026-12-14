"""Shared helpers for the apron-grapple and post-crash packet (pure Python + numpy, no Blender).

Conventions (as earlier packets and src/game/combat/geometry.ts):
- Engine metres, +Y up; a clip starts facing +Z. `rotate(v, yaw)` maps (x, z) to (x cos + z sin, z cos - x sin),
  so a body at yaw Y faces bearing Y (bearing = atan2(x, z)).
- A pair placement is the receiver root relative to the actor root in actor-local metres plus a yaw. Both clips are
  baked in their own clip frame: receiver frame f is `actor_pos + rotate(t + rotate(v_f, yaw_p), actor_yaw)`.
- Ring props come from `ring-standard.glb` through the approved B2 match-scene wrapper (raw-arena-alignment-packet
  D4, `src/renderer/matchArenaPresets.ts`). All three match stages (`raw_is_war`, `royal_rumble`, `monday_nitro`)
  share this ring and these ring groups; only the outer environment differs.
- Combat geometry (posts, skirt, steps, barricades) is rebuilt as `src/data/combat/movement.ts` builds it from
  `nm-ring-geometry.csv` (game units = cm).
"""
from __future__ import annotations

import csv
import json
import math
import struct
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
PACKET = HERE.parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
sys.path.insert(0, str(REPO / "docs" / "animations" / "back-hold-run-option-packet" / "scripts"))
import rig_tools as rt  # noqa: E402
import scan as bh_scan  # noqa: E402  (joints-only decoder, verified against rig_tools in that packet)

ANIM = REPO / "assets" / "animations"
REF = REPO / "data" / "reference" / "no-mercy"
RING_GLB = REPO / "assets" / "environments" / "arenas" / "shared" / "ring" / "models" / "ring-standard.glb"

APRON = {1: (11890, 11891), 2: (13070, 13071), 3: (13072, 13073), 4: (13074, 13075), 5: (12912, 12913),
         6: (12914, 12915), 154: (16870, 16871)}
REFERENCE_POSES = {"stance 12519": (12519, 0), "apron stance 11745": (11745, 0), "dazed 12556": (12556, 0),
                   "doubled over 12562": (12562, 0), "lying face up 12520": (12520, 0),
                   "lying face down 12521": (12521, 0), "rope lean loop 12148": (12148, 0), "kneel 12168": (12168, -1)}

JOINTS = rt.joints()
J = rt.J
CORE = [J(n) for n in ("pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg")]
HANDS = [J(n) for n in ("left-hand", "left-fingers", "left-forearm", "right-hand", "right-fingers", "right-forearm")]
FEET = {"left foot": [J("left-foot"), J("left-lower-leg")], "right foot": [J("right-foot"), J("right-lower-leg")]}
TORSO = [J("pelvis"), J("lower-abdomen"), J("upper-body")]
LH, RH, NECK = J("left-upper-leg"), J("right-upper-leg"), J("neck")

MAT_Y = 0.90
ROPE, APRON_IN, APRON_OUT, SKIRT = 2.30, 2.35, 2.95, 2.80
POST_TRIGGER = 0.55
WALL_RADIUS = 0.30


# ----------------------------------------------------------------------------- identities and decoding
@lru_cache(maxsize=None)
def glb_index() -> dict:
    """Embedded `asset.extras.animation_file` -> [{path, name}] for every animation GLB (header-only read)."""
    out = {}
    for p in sorted(ANIM.rglob("*.glb")):
        with open(p, "rb") as fh:
            head = fh.read(20)
            n = struct.unpack("<I", head[12:16])[0]
            g = json.loads(fh.read(n))
        fid = (g.get("asset", {}).get("extras") or {}).get("animation_file")
        out.setdefault(fid, []).append({"path": str(p.relative_to(ANIM)), "name": g["animations"][0].get("name")})
    return out


def path_of(fid: int) -> str:
    return glb_index()[fid][0]["path"]


@lru_cache(maxsize=None)
def joints(fid: int) -> np.ndarray:
    return bh_scan.joints_only(ANIM / path_of(fid))["P"]


@lru_cache(maxsize=None)
def decode(fid: int) -> dict:
    return rt.decode_clip(path_of(fid))


def clip_vertices(fid: int) -> np.ndarray:
    """The animation GLB's reference skinned mesh at every baked sample, clip frame, metres [F, V, 3]."""
    c = decode(fid)
    return np.stack([rt.clip_mesh(c, f) for f in range(c["samples"])]).astype(np.float32)


def vertex_joint(fid: int) -> np.ndarray:
    """Dominant joint index per vertex (largest skin weight)."""
    m = decode(fid)["mesh"]
    return m["jnt"][np.arange(len(m["jnt"])), np.argmax(m["wts"], axis=1)].astype(np.int32)


# ----------------------------------------------------------------------------- pose maths
def rel(P):
    return P - P[..., :1, :]


def rot_y(v, deg):
    h = np.radians(deg)
    c, s = np.cos(h), np.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def facing(p) -> float:
    """Bearing of the body's front (hips x spine), degrees, in the frame of `p` [19, 3]."""
    hips, spine = p[LH] - p[RH], p[NECK] - p[0]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], 0.0, hips[0] * spine[1] - hips[1] * spine[0]])
    return math.degrees(math.atan2(n[0], n[2]))


def wrap(deg: float) -> float:
    return (deg + 180.0) % 360.0 - 180.0


def fit(pose, target, step=1.0) -> dict:
    """Pelvis-relative mean joint distance (cm) after the best yaw of `target` onto `pose`."""
    best = None
    for yaw in np.arange(-180.0, 180.0, step):
        d = float(np.linalg.norm(rot_y(rel(target), yaw) - rel(pose), axis=-1).mean() * 100)
        if best is None or d < best[0]:
            best = (d, float(yaw))
    return {"cm": round(best[0], 2), "yaw_deg": best[1]}


def normalized(P):
    """Pelvis-relative poses rotated so each body faces bearing 0 (yaw-invariant posture comparison)."""
    P = np.asarray(P, float)
    single = P.ndim == 2
    P = P[None] if single else P
    out = np.empty_like(P)
    for i, p in enumerate(P):
        out[i] = rot_y(rel(p), -facing(p))
    return out[0] if single else out


def reference_pose(label: str) -> np.ndarray:
    fid, frame = REFERENCE_POSES[label]
    return joints(fid)[frame]


# ----------------------------------------------------------------------------- reference CSVs
def read_csv(name: str) -> list[dict]:
    with open(REF / name, newline="") as fh:
        return list(csv.DictReader(fh))


def geometry_rows() -> dict:
    return {r["feature"]: r for r in read_csv("nm-ring-geometry.csv")}


# ----------------------------------------------------------------------------- combat geometry (movement.ts)
def sim_walls() -> dict:
    """Floor walls, posts and step outlines as src/data/combat/movement.ts builds them (game units)."""
    g = geometry_rows()
    walls = []

    def wall(piece, a, b, normal):
        walls.append({"piece": piece, "a": tuple(map(float, a)), "b": tuple(map(float, b)),
                      "normal": tuple(map(float, normal))})

    def row(prefix):
        return next(r for k, r in g.items() if k.startswith(prefix))

    sk = row("ring skirt, middle")
    radius, span = float(sk["z_max"]), float(sk["x_max"])
    for inward in [(0, -1), (-1, 0), (0, 1), (1, 0)]:
        out = (-inward[0], -inward[1])

        def end(along, out=out):
            return (out[0] * radius + out[1] * along, out[1] * radius - out[0] * along)
        wall("skirt", end(-span), end(span), out)
    post = row("ring posts")
    posts = [(x * float(post["x_max"]), z * float(post["z_max"])) for x in (1, -1) for z in (1, -1)]
    outline = [(219, 280), (315, 378), (378, 315), (280, 219)]
    steps = []
    for mirror in (1, -1):
        pts = [(x * mirror, z * mirror) for x, z in outline]
        steps.append(pts)
        for i in range(3):
            a, b = pts[i], pts[i + 1]
            n = np.array([a[1] - b[1], b[0] - a[0]], float)
            wall("steps", a, b, n / np.linalg.norm(n))

    def bounds(prefix):
        r = row(prefix)
        return {k: float(r[k]) for k in ("x_min", "x_max", "z_min", "z_max")}
    bar, ent, aisle = bounds("barricade, sides"), bounds("barricade, entrance side"), bounds("entrance aisle")
    far, table = bounds("barricade, far side"), bounds("announce-table box")
    h = math.sqrt(0.5)
    for s in (-1, 1):
        def p(x, z, s=s):
            return (s * x, z)
        wall("barricade", p(bar["x_max"], bar["z_min"]), p(bar["x_max"], bar["z_max"]), p(-1, 0))
        wall("barricade", p(bar["x_max"], bar["z_max"]), p(ent["x_max"], ent["z_max"]), p(-h, -h))
        wall("barricade", p(ent["x_max"], ent["z_max"]), p(aisle["x_max"], aisle["z_min"]), p(0, -1))
        wall("barricade", p(aisle["x_max"], aisle["z_min"]), p(aisle["x_max"], aisle["z_max"]), p(-1, 0))
        wall("barricade", p(bar["x_max"], bar["z_min"]), p(far["x_max"], far["z_min"]), p(-h, h))
        wall("barricade", p(far["x_max"], far["z_min"]), p(table["x_max"], table["z_min"]), p(0, 1))
        wall("announceTable", p(table["x_max"], table["z_min"]), p(table["x_max"], table["z_max"]), p(1, 0))
    wall("barricade", (aisle["x_min"], aisle["z_max"]), (aisle["x_max"], aisle["z_max"]), (0, -1))
    wall("announceTable", (table["x_min"], table["z_max"]), (table["x_max"], table["z_max"]), (0, 1))
    return {"walls": walls, "posts": posts, "steps": steps}


def inside_polygon(pt, poly) -> bool:
    x, z = pt
    inside = False
    for i in range(len(poly)):
        (x1, z1), (x2, z2) = poly[i], poly[(i + 1) % len(poly)]
        if (z1 > z) != (z2 > z) and x < x1 + (z - z1) * (x2 - x1) / (z2 - z1):
            inside = not inside
    return inside


# ----------------------------------------------------------------------------- ring props (ring-standard.glb + B2)
B2 = {
    "ring_platform": ((-0.087929, -0.546499, 0.231599), (0.825314, 0.825314, 0.825314)),
    "ring_turnbuckles": ((-0.052373, -0.552425, 0.150632), (0.828694, 0.828694, 0.828694)),
    "ring_ropes_x": ((-0.052373, -0.552425, 0.138181), (0.828694, 0.828694, 0.760197)),
    "ring_ropes_z": ((-0.048044, -0.552425, 0.150632), (0.760197, 0.828694, 0.828694)),
}


def ring_group(name: str) -> str:
    if name == "canvas" or name.startswith("apron-"):
        return "ring_platform"
    if name.startswith("turnbuckle-") or name.startswith("ring-post-"):
        return "ring_turnbuckles"
    if name.startswith("rope-north-") or name.startswith("rope-south-"):
        return "ring_ropes_x"
    return "ring_ropes_z"


@lru_cache(maxsize=None)
def ring_props() -> dict:
    """name -> {group, verts [n, 3] sim metres, tris [m, 3]} for every ring-standard.glb mesh node (flat scene)."""
    g, binary = rt.read_glb(RING_GLB)
    out = {}
    for node in g["nodes"]:
        if "mesh" not in node:
            continue
        M = rt.node_matrix(node)
        vs, ts, base = [], [], 0
        for prim in g["meshes"][node["mesh"]]["primitives"]:
            v = rt.accessor(g, binary, prim["attributes"]["POSITION"]).astype(float)
            ts.append(rt.triangles(g, binary, prim, len(v)) + base)
            vs.append(v)
            base += len(v)
        v = np.concatenate(vs) @ M[:3, :3].T + M[:3, 3]
        grp = ring_group(node["name"])
        pos, scl = B2[grp]
        out[node["name"]] = {"group": grp, "verts": v * np.asarray(scl) + np.asarray(pos),
                             "tris": np.concatenate(ts).astype(np.int32)}
    return out


def post_cylinders() -> dict:
    """Visual ring posts in sim metres: axis, radius, height range, offset from the combat post."""
    sim = sim_walls()["posts"]
    out = {}
    for name, m in ring_props().items():
        if not name.startswith("ring-post-"):
            continue
        v = m["verts"]
        c = (v[:, [0, 2]].min(0) + v[:, [0, 2]].max(0)) / 2
        r = np.linalg.norm(v[:, [0, 2]] - c, axis=1)
        cp = min(sim, key=lambda p: math.hypot(p[0] / 100 - c[0], p[1] / 100 - c[1]))
        out[name] = {"axis_xz_m": [round(float(c[0]), 4), round(float(c[1]), 4)],
                     "radius_m": round(float(np.median(r)), 4), "radius_max_m": round(float(r.max()), 4),
                     "y_m": [round(float(v[:, 1].min()), 4), round(float(v[:, 1].max()), 4)],
                     "combat_post_units": [cp[0], cp[1]],
                     "axis_offset_from_combat_post_cm": round(math.hypot(c[0] * 100 - cp[0], c[1] * 100 - cp[1]), 1),
                     "axis_offset_along_diagonal_cm": round((abs(cp[0]) - abs(c[0] * 100) + abs(cp[1]) - abs(c[1] * 100)) / math.sqrt(2), 1)}
    return out


def platform_extent() -> dict:
    v = np.concatenate([m["verts"] for m in ring_props().values() if m["group"] == "ring_platform"])
    top = float(v[:, 1].max())
    low = v[v[:, 1] < top - 0.3]
    return {"x_m": [round(float(v[:, 0].min()), 4), round(float(v[:, 0].max()), 4)],
            "z_m": [round(float(v[:, 2].min()), 4), round(float(v[:, 2].max()), 4)],
            "y_m": [round(float(v[:, 1].min()), 4), round(top, 4)],
            "below_top_0.3m_x_m": [round(float(low[:, 0].min()), 4), round(float(low[:, 0].max()), 4)],
            "below_top_0.3m_z_m": [round(float(low[:, 2].min()), 4), round(float(low[:, 2].max()), 4)]}


def rope_lines() -> dict:
    """Rope heights (sim metres) and the radial of the side-0 (north, +z) ropes."""
    out = {}
    for name, m in ring_props().items():
        if name.startswith("rope-north-"):
            v = m["verts"]
            out[name] = {"y_m": round(float(v[:, 1].mean()), 4), "z_m": round(float(v[:, 2].mean()), 4),
                         "thickness_m": round(float(np.ptp(v[:, 1])), 4)}
    return out


def dump(obj, path):
    Path(path).write_text(json.dumps(obj, indent=1, default=lambda o: o.tolist() if hasattr(o, "tolist") else str(o)))
