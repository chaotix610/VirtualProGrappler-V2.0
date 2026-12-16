"""Shared helpers for the dazed-counter and state-104 roll-away packet (pure Python + numpy; never writes a GLB).

Conventions (as the earlier animation packets and src/game/combat/geometry.ts):
- Engine metres, +Y up; a clip faces +Z. `rotate(v, yaw)` maps (x, z) to (x cos + z sin, z cos - x sin), so a body at
  yaw Y faces bearing Y (bearing = atan2(x, z)). A clip's +X is the wrestler's left.
- A pose fit is the pelvis-relative mean distance of the 19 catalog joints after the best yaw about +Y
  (`yaw_fit`, closed form). `yaw` maps the reference onto the pose: rot_y(rel(ref), yaw) ~ rel(pose).
- An end turn is the engine yaw that, added to the body yaw at the end of a clip, makes the next state's pose
  reproduce the clip's last pose. The engine-CSV rule is `endTurn = -end_turn_units * 360 / 4096`
  (src/data/combat/animations.ts `clipDefinition`); move-CSV turns use `360 - deg` / `-deg` (timing.ts).
- Root motion is the pelvis xz delta (AnimationPlayer.advance), so with no wall push a root-motion clip started at
  position p and yaw Y puts frame f's joints at p + rotate(P_f, Y) (y unchanged).
- Ring props come from ring-standard.glb through the approved B2 wrapper (apron-grapple-and-post-crash packet),
  the visual barricade from barricade.glb through the RAW B2 environment wrapper and the visual steps from
  ring-steps.glb through MATCH_STEPS (src/renderer/matchArenaPresets.ts). Combat walls are rebuilt from
  nm-ring-geometry.csv exactly as src/data/combat/movement.ts builds them (game units = cm).
"""
from __future__ import annotations

import csv
import importlib.util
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
RIG_SCRIPTS = REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"
BH_SCRIPTS = REPO / "docs" / "animations" / "back-hold-run-option-packet" / "scripts"
sys.path.insert(0, str(RIG_SCRIPTS))
import rig_tools as rt  # noqa: E402


def _load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# Joints-only decoder of the back-hold packet (verified there against rig_tools.decode_clip).
bh = _load("vpg_bh_scan_decoder", BH_SCRIPTS / "scan.py")

ANIM = REPO / "assets" / "animations"
REF = REPO / "data" / "reference" / "no-mercy"
CATALOG = REPO / "data" / "animations" / "animations.json"
FILE_MAP = REPO / "data" / "animations" / "animation-file-map.json"
RING_GLB = REPO / "assets" / "environments" / "arenas" / "shared" / "ring" / "models" / "ring-standard.glb"
BARRICADE_GLB = REPO / "assets" / "environments" / "arenas" / "shared" / "models" / "barricade" / "barricade.glb"
STEPS_GLB = REPO / "assets" / "environments" / "arenas" / "shared" / "models" / "ring-steps.glb"

JOINTS = rt.joints()
J = rt.J
LH, RH, NECK, PELVIS = J("left-upper-leg"), J("right-upper-leg"), J("neck"), 0
CORE = [J(n) for n in ("pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg")]
MIRROR = [JOINTS.index(n.replace("left-", "#").replace("right-", "left-").replace("#", "right-")) for n in JOINTS]

MAT_Y = 0.90          # ring and apron surface (nm-ring-geometry.csv "surfaces")
ROPE = 2.30           # combat rope walls (ring side walls)
SKIRT = 2.80          # floor-side skirt walls and the visual platform edge
POST = 2.80           # combat ring posts at (+-2.80, +-2.80)
POST_TRIGGER = 0.55   # whipped-runner post trigger (state 22); used here only as a proximity yardstick

# ---------------------------------------------------------------------------------------------- reference poses
# Source (dazed-family) poses: every frame a strike or grab can meet in VPG today, plus the source samples.
SOURCES = {
    "50 dazed loop 12556 (runtime)": [12556],
    "50 dazed kind 3 12558 (source sample)": [12558],
    "51 doubled over 12562 (runtime)": [12562],
    "53 stagger 12543/12544 (runtime front/behind)": [12543, 12544],
    "53 stagger kinds 1/4/5 12541/12545/12867 (result-flag variants)": [12541, 12545, 12867],
}
STAGGER_FAMILY = [12541, 12542, 12543, 12544, 12545, 12546, 12547, 12548, 12550, 12551, 12552, 12553, 12867]
RECOVERY_STARTS = [12557, 12559, 12563]   # 50 and 51 recovery clips (dazed kind 2/4, straightening up)
DESTINATIONS = {"48 back to stance 12519": 12519, "1 standing 11737 (movement style 0)": 11737}
# Candidate playback clips audited in detail.
CANDIDATES = {
    11887: "Roll #1 (engine CSV: state 104 roll-away dodge)",
    15320: "Roll (slot 208 master 7770, state 6 running evasion)",
    15321: "Cartwheel (slot 208 master 7760, state 6 running evasion)",
    12105: "Crouch dodge #1 (engine CSV: 76 steps 3/4 crouch dodge)",
}
# Dazed grab-escape playback (HFSM 5.2: L + won roll -> 108/109; fresh A -> role-swapped 81/82).
GRAB_ESCAPE = {
    "108 grab counter actor 11858": 11858,
    "109 grab counter receiver 11859": 11859,
    "107 grapple block 11878 (runtime)": 11878,
    "81 front lock-up actor 11905": 11905,
    "82 front lock-up receiver 11906": 11906,
}


# ---------------------------------------------------------------------------------------------- identity
@lru_cache(maxsize=None)
def glb_headers() -> dict:
    """Every animation GLB: relative path -> {asset_file, anim_file, name, played_half_frames} (header read)."""
    out = {}
    for p in sorted(ANIM.rglob("*.glb")):
        with open(p, "rb") as fh:
            head = fh.read(20)
            n = struct.unpack("<I", head[12:16])[0]
            g = json.loads(fh.read(n))
        a = g["animations"][0]
        ex = (g.get("asset", {}).get("extras") or {})
        aex = a.get("extras") or {}
        out[str(p.relative_to(ANIM))] = {"asset_file": ex.get("animation_file"), "anim_file": aex.get("file"),
                                         "name": a.get("name"), "played_half_frames": aex.get("played_half_frames")}
    return out


@lru_cache(maxsize=None)
def glb_index() -> dict:
    out = {}
    for path, h in glb_headers().items():
        out.setdefault(h["asset_file"], []).append(path)
    return out


def path_of(fid: int) -> str:
    return glb_index()[fid][0]


@lru_cache(maxsize=None)
def catalog() -> dict:
    return json.loads(CATALOG.read_text())


@lru_cache(maxsize=None)
def file_map() -> dict:
    return {e["file"]: e["clipId"] for e in json.loads(FILE_MAP.read_text())["animations"]}


@lru_cache(maxsize=None)
def catalog_by_path() -> dict:
    return {a["path"]: a for a in catalog()["animations"]}


@lru_cache(maxsize=None)
def joints(fid: int) -> np.ndarray:
    return bh.joints_only(ANIM / path_of(fid))["P"]


@lru_cache(maxsize=None)
def decode(fid: int) -> dict:
    return rt.decode_clip(path_of(fid))


def P(fid: int, f: int | None = None) -> np.ndarray:
    c = joints(fid)
    return c if f is None else c[min(f, len(c) - 1) if f >= 0 else f]


def clip_vertices(fid: int) -> np.ndarray:
    """The animation GLB's reference skinned mesh (Austin) at every baked sample, clip frame, metres [F, V, 3]."""
    c = decode(fid)
    return np.stack([rt.clip_mesh(c, f) for f in range(c["samples"])]).astype(np.float32)


def vertex_joint(fid: int) -> np.ndarray:
    m = decode(fid)["mesh"]
    return m["jnt"][np.arange(len(m["jnt"])), np.argmax(m["wts"], axis=1)].astype(np.int32)


# ---------------------------------------------------------------------------------------------- pose maths
def rel(p):
    return p - p[..., :1, :]


def rot_y(v, deg):
    h = np.radians(deg)
    c, s = np.cos(h), np.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def wrap(d: float) -> float:
    return (d + 180.0) % 360.0 - 180.0


def bearing(x: float, z: float) -> float:
    return math.degrees(math.atan2(x, z))


def yaw_fit(pose, ref) -> tuple[float, float]:
    """(cm, yaw): pelvis-relative mean joint distance after the best yaw with rot_y(rel(ref), yaw) ~ rel(pose)."""
    E, T = rel(np.asarray(pose, float)), rel(np.asarray(ref, float))
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def batch_fit(E, T, chunk=128):
    """E [N, J, 3], T [M, J, 3] (pelvis-relative) -> distance cm [N, M] and yaw deg [N, M] (rot_y(T, yaw) ~ E)."""
    E = np.asarray(E, np.float64)
    T = np.asarray(T, np.float64)
    D = np.empty((len(E), len(T)), np.float32)
    Y = np.empty((len(E), len(T)), np.float32)
    for i in range(0, len(E), chunk):
        e = E[i:i + chunk]
        num = np.einsum("nj,mj->nm", e[..., 0], T[..., 2]) - np.einsum("nj,mj->nm", e[..., 2], T[..., 0])
        den = np.einsum("nj,mj->nm", e[..., 0], T[..., 0]) + np.einsum("nj,mj->nm", e[..., 2], T[..., 2])
        th = np.arctan2(num, den)
        c, s = np.cos(th)[..., None], np.sin(th)[..., None]
        rx = T[None, :, :, 0] * c + T[None, :, :, 2] * s
        rz = -T[None, :, :, 0] * s + T[None, :, :, 2] * c
        d = np.sqrt((rx - e[:, None, :, 0]) ** 2 + (T[None, :, :, 1] - e[:, None, :, 1]) ** 2 + (rz - e[:, None, :, 2]) ** 2)
        D[i:i + chunk] = d.mean(-1) * 100
        Y[i:i + chunk] = np.degrees(th)
    return D, Y


def raw_dist(a, b) -> float:
    """Pelvis-relative mean joint distance in cm with no yaw (posture + facing, same body yaw)."""
    return float(np.linalg.norm(rel(np.asarray(a)) - rel(np.asarray(b)), axis=-1).mean() * 100)


def world_dist(a, b) -> float:
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def mirror(Pc):
    """Left/right mirror of a pose sequence about the clip's YZ plane (x negated, left/right joints swapped)."""
    M = np.asarray(Pc, float)[..., MIRROR, :].copy()
    M[..., 0] *= -1
    return M


def facing(p) -> float:
    """Hips x spine bearing (engine sign) of one pose; a posture-dependent heading, not the body yaw."""
    hips, spine = p[LH] - p[RH], p[NECK] - p[PELVIS]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], 0.0, hips[0] * spine[1] - hips[1] * spine[0]])
    return math.degrees(math.atan2(n[0], n[2]))


def unwrapped_facing(C) -> np.ndarray:
    return np.degrees(np.unwrap(np.radians([facing(p) for p in C])))


def r(x, n=2):
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if isinstance(x, (np.integer,)):
        return int(x)
    return round(float(x), n)


def write_json(path, data) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, default=lambda o: o.tolist() if hasattr(o, "tolist") else str(o)) + "\n")


def read_json(path):
    return json.loads(Path(path).read_text())


# ---------------------------------------------------------------------------------------------- reference CSVs
def read_csv(name: str) -> list[dict]:
    with open(REF / name, newline="") as fh:
        return list(csv.DictReader(fh))


@lru_cache(maxsize=None)
def engine_rows() -> dict:
    return {int(r["anim_id"]): r for r in read_csv("nm-engine-animations.csv")}


def engine_end_turn(fid: int) -> float | None:
    row = engine_rows().get(fid)
    return None if row is None else -float(row["end_turn_units"]) * 360.0 / 4096.0


def geometry_rows() -> dict:
    return {r["feature"]: r for r in read_csv("nm-ring-geometry.csv")}


# ---------------------------------------------------------------------------------------------- combat walls
def sim_walls() -> dict:
    """Ring rope walls, floor walls, posts and step outlines as src/data/combat/movement.ts builds them (cm)."""
    g = geometry_rows()

    def row(prefix):
        return next(r_ for k, r_ in g.items() if k.startswith(prefix))

    def num(r_, k):
        return float(r_[k])
    ring = []
    for side, normal in enumerate([(0, -1), (-1, 0), (0, 1), (1, 0)]):
        r_ = row(f"ropes, side {side} ")
        ring.append({"piece": "ropes", "side": side, "a": (num(r_, "x_min"), num(r_, "z_min")),
                     "b": (num(r_, "x_max"), num(r_, "z_max")), "normal": normal,
                     "band": (num(r_, "y_min"), num(r_, "y_max"))})
    floor = []

    def wall(piece, a, b, normal, band):
        floor.append({"piece": piece, "a": tuple(map(float, a)), "b": tuple(map(float, b)),
                      "normal": tuple(map(float, normal)), "band": band})
    sk = row("ring skirt, middle")
    radius, span = num(sk, "z_max"), num(sk, "x_max")
    for inward in [(0, -1), (-1, 0), (0, 1), (1, 0)]:
        out = (-inward[0], -inward[1])

        def end(along, out=out):
            return (out[0] * radius + out[1] * along, out[1] * radius - out[0] * along)
        wall("skirt", end(-span), end(span), out, (0.0, 90.0))
    post = row("ring posts")
    posts = [(x * num(post, "x_max"), z * num(post, "z_max")) for x in (1, -1) for z in (1, -1)]
    outline = [(219, 280), (315, 378), (378, 315), (280, 219)]
    steps = []
    for m in (1, -1):
        pts = [(x * m, z * m) for x, z in outline]
        steps.append(pts)
        for i in range(3):
            a, b = pts[i], pts[i + 1]
            n = np.array([a[1] - b[1], b[0] - a[0]], float)
            wall("steps", a, b, tuple(n / np.linalg.norm(n)), (-1e9, 1e9))

    def bounds(prefix):
        r_ = row(prefix)
        return {k: num(r_, k) for k in ("x_min", "x_max", "z_min", "z_max", "y_min", "y_max")}
    bar, ent, aisle = bounds("barricade, sides"), bounds("barricade, entrance side"), bounds("entrance aisle")
    far, table = bounds("barricade, far side"), bounds("announce-table box")
    h = math.sqrt(0.5)
    for s in (-1, 1):
        def p(x, z, s=s):
            return (s * x, z)
        wall("barricade", p(bar["x_max"], bar["z_min"]), p(bar["x_max"], bar["z_max"]), p(-1, 0), (0.0, 100.0))
        wall("barricade", p(bar["x_max"], bar["z_max"]), p(ent["x_max"], ent["z_max"]), p(-h, -h), (0.0, 100.0))
        wall("barricade", p(ent["x_max"], ent["z_max"]), p(aisle["x_max"], aisle["z_min"]), p(0, -1), (0.0, 100.0))
        wall("barricade", p(aisle["x_max"], aisle["z_min"]), p(aisle["x_max"], aisle["z_max"]), p(-1, 0), (0.0, 100.0))
        wall("barricade", p(bar["x_max"], bar["z_min"]), p(far["x_max"], far["z_min"]), p(-h, h), (0.0, 100.0))
        wall("barricade", p(far["x_max"], far["z_min"]), p(table["x_max"], table["z_min"]), p(0, 1), (0.0, 100.0))
        wall("announceTable", p(table["x_max"], table["z_min"]), p(table["x_max"], table["z_max"]), p(1, 0), (0.0, 100.0))
    wall("barricade", (aisle["x_min"], aisle["z_max"]), (aisle["x_max"], aisle["z_max"]), (0, -1), (0.0, 100.0))
    wall("announceTable", (table["x_min"], table["z_max"]), (table["x_max"], table["z_max"]), (0, 1), (0.0, 100.0))
    return {"ring": ring, "floor": floor, "posts": posts, "steps": steps}


def segment_distance(pt, a, b) -> float:
    a, b, pt = np.asarray(a, float), np.asarray(b, float), np.asarray(pt, float)
    d = b - a
    t = float(np.clip(np.dot(pt - a, d) / max(np.dot(d, d), 1e-12), 0.0, 1.0))
    return float(np.linalg.norm(pt - (a + t * d)))


def inside_polygon(pt, poly) -> bool:
    x, z = pt
    inside = False
    for i in range(len(poly)):
        (x1, z1), (x2, z2) = poly[i], poly[(i + 1) % len(poly)]
        if (z1 > z) != (z2 > z) and x < x1 + (z - z1) * (x2 - x1) / (z2 - z1):
            inside = not inside
    return inside


def wall_sphere(position_cm, joints_cm, minimum=0.0):
    """src/game/combat/collision.ts `wallSphere` (xz box of the world joints; centre y = base y + 10)."""
    xs, zs = joints_cm[:, 0], joints_cm[:, 2]
    c = ((xs.min() + xs.max()) / 2, position_cm[1] + 10.0, (zs.min() + zs.max()) / 2)
    return c, max(minimum, (xs.max() - xs.min()) / 2, (zs.max() - zs.min()) / 2)


def wall_push(c, radius, wall):
    """collision.ts `wallPush` for one vertical wall (cm); None when clear."""
    y0, y1 = wall["band"]
    if c[1] + radius < y0 or c[1] - radius > y1:
        return None
    a, b, n = wall["a"], wall["b"], wall["normal"]
    sx, sz = b[0] - a[0], b[1] - a[1]
    size2 = sx * sx + sz * sz
    t = ((c[0] - a[0]) * sx + (c[2] - a[1]) * sz) / size2
    signed = (c[0] - a[0]) * n[0] + (c[2] - a[1]) * n[1]
    if 0 <= t <= 1:
        if signed > radius:
            return None
        k = max(0.0, radius - signed)
        return (n[0] * k, n[1] * k)
    end = a if t < 0 else b
    dx, dz = c[0] - end[0], c[2] - end[1]
    d = math.hypot(dx, dz)
    if d > radius:
        return None
    nn = (dx / d, dz / d) if d else n
    return (nn[0] * (radius - d), nn[1] * (radius - d))


# ---------------------------------------------------------------------------------------------- visual props
B2 = {  # apron-grapple-and-post-crash-packet common.py (raw-arena-alignment-packet D4)
    "ring_platform": ((-0.087929, -0.546499, 0.231599), (0.825314, 0.825314, 0.825314)),
    "ring_turnbuckles": ((-0.052373, -0.552425, 0.150632), (0.828694, 0.828694, 0.828694)),
    "ring_ropes_x": ((-0.052373, -0.552425, 0.138181), (0.828694, 0.828694, 0.760197)),
    "ring_ropes_z": ((-0.048044, -0.552425, 0.150632), (0.760197, 0.828694, 0.828694)),
}
RAW_ENVIRONMENT = ((0.0, -0.187502, 0.0), 0.833333)   # matchArenaPresets.ts RAW_ENVIRONMENT (identity rotation)
MATCH_STEPS = [  # matchArenaPresets.ts MATCH_STEPS
    ("c0", (2.895939, 0.472763, 3.004894), 0.700389, (0.65328158, 0.270598, -0.27059809, 0.65328136)),
    ("c2", (-2.895939, 0.472763, -3.004894), 0.700389, (-0.27059809, 0.65328136, -0.65328158, -0.270598)),
]


def ring_group(name: str) -> str:
    if name == "canvas" or name.startswith("apron-"):
        return "ring_platform"
    if name.startswith("turnbuckle-") or name.startswith("ring-post-"):
        return "ring_turnbuckles"
    if name.startswith("rope-north-") or name.startswith("rope-south-"):
        return "ring_ropes_x"
    return "ring_ropes_z"


def _flat_meshes(path: Path):
    """Every mesh node of a GLB with its scene-graph world matrix: [(name, verts [n, 3], tris [m, 3])]."""
    g, binary = rt.read_glb(path)
    nodes = g["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i

    def world(i):
        m = rt.node_matrix(nodes[i])
        return world(parent[i]) @ m if i in parent else m
    out = []
    for i, node in enumerate(nodes):
        if "mesh" not in node:
            continue
        M = world(i)
        vs, ts, base = [], [], 0
        for prim in g["meshes"][node["mesh"]]["primitives"]:
            v = rt.accessor(g, binary, prim["attributes"]["POSITION"]).astype(float)
            ts.append(rt.triangles(g, binary, prim, len(v)) + base)
            vs.append(v)
            base += len(v)
        v = np.concatenate(vs) @ M[:3, :3].T + M[:3, 3]
        out.append((node.get("name", f"node{i}"), v, np.concatenate(ts).astype(np.int32)))
    return out


@lru_cache(maxsize=None)
def props() -> dict:
    """name -> {group, verts [n, 3] sim metres, tris [m, 3]}: ring meshes (B2), barricade (RAW env), steps (B)."""
    out = {}
    for name, v, t in _flat_meshes(RING_GLB):
        grp = ring_group(name)
        pos, scl = B2[grp]
        out[name] = {"group": grp, "verts": v * np.asarray(scl) + np.asarray(pos), "tris": t}
    pos, scl = RAW_ENVIRONMENT
    for name, v, t in _flat_meshes(BARRICADE_GLB):
        out[f"barricade:{name}"] = {"group": "barricade", "verts": v * scl + np.asarray(pos), "tris": t}
    for corner, pos, scl, q in MATCH_STEPS:
        R = rt.q2m(np.asarray(q, float))
        for name, v, t in _flat_meshes(STEPS_GLB):
            out[f"steps-{corner}:{name}"] = {"group": "steps", "verts": (v * scl) @ R.T + np.asarray(pos), "tris": t}
    return out


def prop_group(name: str) -> str:
    """Coarse BVH groups for the study."""
    if name == "canvas" or name.startswith("apron-"):
        return "platform"
    if name.startswith("rope-"):
        return "ropes"
    if name.startswith("ring-post-"):
        return "posts"
    if name.startswith("turnbuckle-"):
        return "turnbuckles"
    if name.startswith("barricade:"):
        return "barricade"
    if name.startswith("steps-"):
        return "steps"
    return "other_ring"
