"""Shared helpers for the state-153 roll-away packet (pure Python + numpy; never writes a GLB or a repo file).

Reuses, unchanged:
- `docs/characters/skinned-renderer-rig-packet/scripts/rig_tools.py` (GLB decoder, reference skinned mesh);
- `docs/animations/apron-grapple-and-post-crash-packet/scripts/common.py` (embedded-id GLB index, joints-only decode,
  ring-standard.glb props after the B2 wrapper, combat floor walls rebuilt as `src/data/combat/movement.ts` does).

Conventions (as `src/game/combat/geometry.ts`, `animation.ts` and earlier packets):
- Engine metres, +Y up; game units are centimetres. `rot_y(v, yaw)` maps (x, z) to (x cos + z sin, z cos - x sin).
- A clip is authored in its own frame. `AnimationPlayer(rootMotion=true)` moves `Body.position` by the pelvis XZ delta
  and draws `localJoints()`, so the drawn pose is the authored clip pose placed at the phase's start position. A new
  phase starts a new player at the current `Body.position`: the next clip's frame 0 is drawn at the previous phase's
  start position plus that phase's extracted pelvis travel (Recovery.finish -> play).
- `wallSphere(base, joints, 0)` (collision.ts): centre = XZ bounds centre of the 19 joints, radius = max(x, z) half
  extent. Lying and rolling states (49, 153) use minimum radius 0 (locomotion.ts physics).
"""
from __future__ import annotations

import json
import math
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
PACKET = HERE.parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "animations" / "apron-grapple-and-post-crash-packet" / "scripts"))
import common as ac  # noqa: E402  (also puts rig_tools and the back-hold joints-only decoder on sys.path)

rt = ac.rt
J = rt.J
JOINTS = rt.joints()
ANIM = ac.ANIM
REF = ac.REF

ROLL_SIDEWAYS = (12135, 12136, 12137, 12138, 12139, 12140)
ROLL_KINDS = (12204, 12218, 12229, 12243)
ROLL_FAMILY = ROLL_SIDEWAYS + ROLL_KINDS
LYING_NUMBERED = tuple(range(12877, 12901))           # end codes 20..43
LYING_EXTRA = {12202: 44, 12227: 45, 12520: 46, 12521: 47}
LYING_CODE = {**{12877 + i: 20 + i for i in range(24)}, **LYING_EXTRA}
GETUP_PHASE1 = {"face up": 12153, "face down": 12158, "sitting": 12220, "all fours": 12245}
KNEEL_TO_STAND = 12157
STANCE = 12519

# Ring and floor (nm-ring-geometry.csv, metres)
ROPE = 2.30
MAT_Y = 0.90
APRON_IN, APRON_OUT, SKIRT = 2.35, 2.95, 2.80

HIP_L, HIP_R = J("left-upper-leg"), J("right-upper-leg")
SH_L, SH_R = J("left-upper-arm"), J("right-upper-arm")
NECK, HEAD = J("neck"), J("head")


# ----------------------------------------------------------------------------- decoding
def path_of(fid: int) -> str:
    return ac.path_of(fid)


def joints(fid: int) -> np.ndarray:
    """[samples, 19, 3] clip-frame joint positions (metres)."""
    return ac.joints(fid)


def mesh_frames(fid: int) -> np.ndarray:
    """The animation GLB's reference skinned mesh at every baked sample [F, V, 3], clip frame (metres)."""
    return ac.clip_vertices(fid)


def mesh_tris(fid: int) -> np.ndarray:
    return ac.decode(fid)["mesh"]["tris"].astype(np.int32)


def vertex_joint(fid: int) -> np.ndarray:
    return ac.vertex_joint(fid)


# ----------------------------------------------------------------------------- pose maths
rot_y = ac.rot_y


def wrap(deg: float) -> float:
    return (deg + 180.0) % 360.0 - 180.0


def rel(P):
    return P - P[..., :1, :]


def bearing(v) -> float:
    return math.degrees(math.atan2(float(v[0]), float(v[2])))


def body_axis(p) -> np.ndarray:
    """Unit pelvis -> neck direction (3D)."""
    d = p[NECK] - p[0]
    return d / (np.linalg.norm(d) + 1e-12)


def torso_normal(p) -> np.ndarray:
    """Front of the chest: (left shoulder - right shoulder) x (neck - pelvis); +Z for the rest pose."""
    n = np.cross(p[SH_L] - p[SH_R], p[NECK] - p[0])
    return n / (np.linalg.norm(n) + 1e-12)


def posture(p) -> str:
    """Coarse posture label from pelvis height and chest normal."""
    py = float(p[0, 1])
    n = torso_normal(p)
    if py > 0.85:
        return "upright"
    if py > 0.38:
        return "all fours" if py < 0.60 and n[1] < -0.5 else "kneel/crouch"
    axis = body_axis(p)
    if axis[1] > 0.55:
        return "sitting"
    if n[1] > 0.5:
        return "face up"
    if n[1] < -0.5:
        return "face down"
    return "on side"


def axis_yaw(p) -> float:
    """Bearing of the pelvis -> head axis projected on the mat."""
    d = p[HEAD] - p[0]
    return bearing(d)


def body_right(p) -> np.ndarray:
    """Horizontal unit vector toward the wrestler's own right side (left hip -> right hip, flattened)."""
    d = p[HIP_R] - p[HIP_L]
    d = np.array([d[0], 0.0, d[2]])
    return d / (np.linalg.norm(d) + 1e-12)


def roll_angles(P) -> np.ndarray:
    """Cumulative roll (degrees) of the chest normal about the body axis, per sample. Positive = right-hand rule
    about pelvis -> neck."""
    out = [0.0]
    for f in range(1, len(P)):
        a = body_axis(P[f - 1]) + body_axis(P[f])
        a /= np.linalg.norm(a)
        n0, n1 = torso_normal(P[f - 1]), torso_normal(P[f])
        n0 = n0 - a * (n0 @ a)
        n1 = n1 - a * (n1 @ a)
        if np.linalg.norm(n0) < 1e-6 or np.linalg.norm(n1) < 1e-6:
            out.append(out[-1])
            continue
        n0 /= np.linalg.norm(n0)
        n1 /= np.linalg.norm(n1)
        ang = math.degrees(math.atan2(float(np.cross(n0, n1) @ a), float(n0 @ n1)))
        out.append(out[-1] + ang)
    return np.asarray(out)


def pose_metrics(a, b) -> dict:
    """Same-frame joint distances between two [19, 3] poses (cm): mean, max, pelvis XZ / Y offsets."""
    d = np.linalg.norm(a - b, axis=-1)
    return {"mean_cm": round(float(d.mean() * 100), 1), "max_cm": round(float(d.max() * 100), 1),
            "pelvis_xz_cm": round(float(np.linalg.norm((a[0] - b[0])[[0, 2]]) * 100), 1),
            "pelvis_dy_cm": round(float((b[0, 1] - a[0, 1]) * 100), 1)}


def best_turn(a, b, step=1.0) -> dict:
    """Best yaw turn of b about its pelvis plus a pelvis XZ rebase onto a (what a `turn` + `rebasePelvis` handoff
    can hide). Returns the residual (shape) distances and the turn."""
    A = a - np.array([a[0, 0], 0.0, a[0, 2]])
    B = b - np.array([b[0, 0], 0.0, b[0, 2]])
    best = None
    for yaw in np.arange(-180.0, 180.0, step):
        d = np.linalg.norm(rot_y(B, yaw) - A, axis=-1)
        key = float(d.mean())
        if best is None or key < best[0]:
            best = (key, float(yaw), float(d.max()))
    return {"mean_cm": round(best[0] * 100, 1), "max_cm": round(best[2] * 100, 1), "turn_deg": best[1]}


# ----------------------------------------------------------------------------- engine placement
def phase_world(P, rootmotion: bool, travel_per_update=None, start=(0.0, 0.0), yaw=0.0):
    """World joints of one Recovery phase, as drawn (clip frame placed at `start`, yawed), plus the Body.position
    at its end. `travel_per_update` is an optional [n, 2] body-local code-driven travel added per update."""
    n = len(P)
    W = rot_y(P, yaw).copy()
    W[..., 0] += start[0]
    W[..., 2] += start[1]
    extra = np.zeros((n, 2))
    if travel_per_update is not None:
        t = np.asarray(travel_per_update, float)
        acc = np.concatenate([np.zeros((1, 2)), np.cumsum(t, 0)])[:n]
        loc = rot_y(np.stack([acc[:, 0], np.zeros(n), acc[:, 1]], -1), yaw)
        extra = loc[:, [0, 2]]
        W[..., 0] += extra[:, None, 0]
        W[..., 2] += extra[:, None, 1]
    end = np.array(start, float) + extra[-1]
    if rootmotion:
        d = rot_y(np.array([P[-1, 0, 0] - P[0, 0, 0], 0.0, P[-1, 0, 2] - P[0, 0, 2]]), yaw)
        end = end + d[[0, 2]]
    return W, end


def chain_world(phases, yaw=0.0, start=(0.0, 0.0)):
    """phases: [(fid, rootMotion, travel_per_update | None)]. Returns per-phase world joints and handoff seams
    (as the engine draws them today: no turn, no rebase)."""
    pos = np.array(start, float)
    out, seams = [], []
    for i, (fid, rm, tr) in enumerate(phases):
        P = joints(fid)
        W, end = phase_world(P, rm, tr, pos, yaw)
        if out:
            seams.append({"from": phases[i - 1][0], "to": fid, **pose_metrics(out[-1][-1], W[0])})
        out.append(W)
        pos = end
    return out, seams


def wall_sphere(Pw):
    """collision.ts wallSphere(base, joints, 0) on world joints [19, 3] (metres): centre XZ and radius."""
    xs, zs = Pw[:, 0], Pw[:, 2]
    c = np.array([(xs.min() + xs.max()) / 2, (zs.min() + zs.max()) / 2])
    r = max((xs.max() - xs.min()) / 2, (zs.max() - zs.min()) / 2)
    return c, float(r)


def rope_walls():
    """The four ring rope walls (ring location): (a, b, inward normal) in metres."""
    s = ROPE
    return [((-s, s), (s, s), (0.0, -1.0)), ((s, -s), (s, s), (-1.0, 0.0)),
            ((-s, -s), (s, -s), (0.0, 1.0)), ((-s, -s), (-s, s), (1.0, 0.0))]


def wall_push(c, r, wall):
    """collision.ts wallPush for one wall (vertical walls; the sphere is always inside their height range here)."""
    (ax, az), (bx, bz), (nx, nz) = wall
    sx, sz = bx - ax, bz - az
    t = ((c[0] - ax) * sx + (c[1] - az) * sz) / (sx * sx + sz * sz)
    signed = (c[0] - ax) * nx + (c[1] - az) * nz
    if 0 <= t <= 1:
        if signed > r:
            return None
        return np.array([nx, nz]) * max(0.0, r - signed)
    ex, ez = (ax, az) if t < 0 else (bx, bz)
    dx, dz = c[0] - ex, c[1] - ez
    d = math.hypot(dx, dz)
    if d > r:
        return None
    n = np.array([dx / d, dz / d]) if d else np.array([nx, nz])
    return n * (r - d)


def dump(obj, path):
    Path(path).write_text(json.dumps(obj, indent=1, sort_keys=False,
                                     default=lambda o: o.tolist() if hasattr(o, "tolist") else str(o)) + "\n")


@lru_cache(maxsize=None)
def csv_rows(name: str, key: str) -> dict:
    return {r[key]: r for r in ac.read_csv(name) if r.get(key)}
