"""Shared helpers for the handling-states packet scripts (pure Python + numpy, read-only).

Conventions (as rig_tools / geometry.ts): metres, +Y up, a clip faces +Z, yaw = right-handed rotation about +Y in
degrees (engine sign). Clip y = 0 is the surface the clip stands on (the ring mat is 0.90 m above the floor).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

PELVIS, NECK, HEAD = 0, rt.J("neck"), rt.J("head")
LH, RH = rt.J("left-upper-leg"), rt.J("right-upper-leg")
LF, RF = rt.J("left-foot"), rt.J("right-foot")
FRONT_LOCKUP = (11905, 11906, [0.0, 0.0, 0.74], 180.0)   # approved front lock-up placement
MOVE_PLACEMENT = ([0.0, 0.0, 0.63], 180.0)                # catalog front-grapple receiver placement (512 / 63)
STANCE = 11737
TOP_ROPE_M = 1.19                                         # strand heights above the mat: 0.40 / 0.76 / 1.19 m

_INDEX: dict | None = None
_CLIPS: dict = {}


def load_index(work: Path) -> dict:
    global _INDEX
    if _INDEX is None:
        rows = json.loads((Path(work) / "glb_index.json").read_text())["rows"]
        _INDEX = {r["file"]: r["path"] for r in rows}
    return _INDEX


def clip(fid: int) -> dict:
    if fid not in _CLIPS:
        path = _INDEX[fid] if _INDEX and fid in _INDEX else rt.path_of(fid)
        _CLIPS[fid] = rt.decode_clip(path)
    return _CLIPS[fid]


def P(fid: int) -> np.ndarray:
    return clip(fid)["P"]


def rel(p):
    return p - p[..., :1, :]


def pose_cm(a, b) -> float:
    """Mean joint distance (cm) after removing each pelvis position: posture + yaw, not location."""
    return float(np.linalg.norm(rel(a) - rel(b), axis=-1).mean() * 100)


def pose_cm_yawfree(a, b) -> float:
    """pose_cm after turning each pose to face +Z (posture only: no location, no heading)."""
    return pose_cm(rot_y(rel(a), -facing(a)), rot_y(rel(b), -facing(b)))


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def place(p, t, yaw):
    return rot_y(p, yaw) + np.asarray(t, float)


def body_normal(p) -> np.ndarray:
    """Unit hips x spine normal (points the way the chest faces; +Y = lying face up)."""
    hips = p[LH] - p[RH]
    spine = p[NECK] - p[PELVIS]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], hips[2] * spine[0] - hips[0] * spine[2],
                  hips[0] * spine[1] - hips[1] * spine[0]])
    return n / (np.linalg.norm(n) + 1e-12)


def facing(p) -> float:
    n = body_normal(p)
    return math.degrees(math.atan2(n[0], n[2]))


def wrap(d: float) -> float:
    return (d + 180.0) % 360.0 - 180.0


def posture(p) -> str:
    """Coarse end posture from pelvis height and chest normal."""
    y = float(p[PELVIS, 1])
    ny = float(body_normal(p)[1])
    if y < 0.40:
        return "lying face up" if ny > 0.5 else "lying face down" if ny < -0.5 else "lying on side"
    if y < 0.65:
        return "kneeling / sitting"
    return "standing"


def in_frame(p, origin, yaw_deg):
    """Express world points p in the frame of a body at `origin` (xz) facing `yaw_deg`."""
    q = np.asarray(p, float) - np.array([origin[0], 0.0, origin[2]])
    return rot_y(q, -yaw_deg)


def r1(x, n=1):
    return round(float(x), n)


def vec(v, n=1, scale=100.0):
    return [round(float(x) * scale, n) for x in v]
