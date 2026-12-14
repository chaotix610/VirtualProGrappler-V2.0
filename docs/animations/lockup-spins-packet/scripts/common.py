"""Shared helpers for the lock-up spin packet (pure Python + numpy; never writes a GLB).

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` in
src/game/combat/geometry.ts (a right-handed turn about +Y: x' = x cos + z sin, z' = -x sin + z cos). A placement
(t, yaw) puts the receiver's clip frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw. An end turn
is the engine-yaw turn that, applied to the next state's pose, reproduces the clip's final pose (the value a
`lockupFallbacks` / `ringPositionFallbacks` `endTurn` holds).
"""
from __future__ import annotations

import json
import math
import struct
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

ANIM = REPO / "assets" / "animations"
LH, RH, NECK, PELVIS = rt.J("left-upper-leg"), rt.J("right-upper-leg"), rt.J("neck"), 0

# Approved hold placements (HANDOFF "Do not re-ask settled decisions", catalog placement of the receiver file).
HOLDS = {
    "front": {"actor": 11905, "receiver": 11906, "t": [0.0, 0.0, 0.74], "yaw": 180.0, "label": "front lock-up 81/82"},
    "back": {"actor": 11909, "receiver": 11910, "t": [0.0, 0.0, 0.70], "yaw": 0.0, "label": "back lock-up 81/82"},
    "front_corner": {"actor": 11913, "receiver": 11914, "t": [0.0, 0.0, 0.70], "yaw": 180.0,
                     "label": "front corner lock-up (receiver 23/24)"},
    "back_corner": {"actor": 11917, "receiver": 11918, "t": [0.0, 0.0, 0.38], "yaw": 0.0,
                    "label": "back corner lock-up (receiver 24)"},
}
# Single-wrestler reference poses: dazed 50 (runtime loop 12556 and the source sample "kind 3" 12558),
# back to stance 48 (12519), standing 1 (11737 movement style 0).
SINGLES = {"dazed_12556": 12556, "dazed_12558": 12558, "stance_12519": 12519, "standing_11737": 11737}
# Candidate pairs (actor file, receiver file = actor + 1).
PAIRS = {
    "kind5": (11929, 11930),
    "kind6": (11937, 11938),
    "kind6_dup": (11939, 11940),
    "kind13": (11933, 11934),
    "turnout_11935": (11935, 11936),
}

_CLIPS: dict = {}


def clip(fid: int) -> dict:
    if fid not in _CLIPS:
        _CLIPS[fid] = rt.decode_clip(rt.path_of(fid))
    return _CLIPS[fid]


def P(fid: int, f: int | None = None) -> np.ndarray:
    c = clip(fid)["P"]
    return c if f is None else c[min(f, len(c) - 1)]


def glb_extras(fid: int) -> dict:
    g, _ = rt.read_glb(ANIM / rt.path_of(fid), json_only=True)
    a = g["animations"][0]
    return {"embedded_file": (g.get("asset", {}).get("extras") or {}).get("animation_file"),
            "name": a.get("name"), **{k: v for k, v in (a.get("extras") or {}).items() if k != "path"}}


def rel(p):
    return p - p[..., :1, :]


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def wrap(d: float) -> float:
    return (d + 180.0) % 360.0 - 180.0


def place(p, t, yaw):
    return rot_y(p, yaw) + np.asarray(t, float)


def yaw_fit(end, target) -> tuple[float, float]:
    """Pelvis-relative pose distance (mean joint cm) after the best yaw; returns (cm, yaw) with
    rot_y(rel(target), yaw) ~ rel(end). Closed form (least squares about +Y)."""
    E, T = rel(np.asarray(end, float)), rel(np.asarray(target, float))
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def raw_dist(a, b) -> float:
    """Pelvis-relative mean joint distance in cm without any yaw (posture + facing)."""
    return float(np.linalg.norm(rel(a) - rel(b), axis=-1).mean() * 100)


def world_dist(a, b) -> float:
    """World mean joint distance in cm (location + posture + facing): a seam as the eye sees it."""
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def rigid_fit(src, dst) -> tuple[float, list[float], float]:
    """Best yaw + horizontal translation mapping world joints src onto dst (centroid least squares).
    Returns (yaw_deg, [tx, 0, tz], residual mean joint cm)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    cs, cd = S.mean(0), D.mean(0)
    s, d = S - cs, D - cd
    num = float((d[:, 0] * s[:, 2] - d[:, 2] * s[:, 0]).sum())
    den = float((d[:, 0] * s[:, 0] + d[:, 2] * s[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    t = cd - rot_y(cs, yaw)
    t[1] = 0.0
    return yaw, [float(t[0]), 0.0, float(t[2])], world_dist(place(S, t, yaw), D)


def compose_placement(ga, gr) -> tuple[list[float], float]:
    """Receiver placement relative to the actor frame from two clip->world transforms (yaw, t)."""
    ya, ta = ga
    yr, tr = gr
    t = rot_y(np.asarray(tr, float) - np.asarray(ta, float), -ya)
    return [float(t[0]), 0.0, float(t[2])], wrap(yr - ya)


def facing(p) -> float:
    """Bearing (deg, engine sign) of hips x spine, calibrated like tests/combat/animations.test.ts facing()."""
    hips = p[LH] - p[RH]
    spine = p[NECK] - p[PELVIS]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], 0.0, hips[0] * spine[1] - hips[1] * spine[0]])
    return math.degrees(math.atan2(n[0], n[2]))


def unwrapped_facing(C) -> np.ndarray:
    return np.degrees(np.unwrap(np.radians([facing(p) for p in C])))


def r(x, n=2):
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    return round(float(x), n)


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1) + "\n")


def glb_json_head(path: Path) -> dict:
    with open(path, "rb") as fh:
        head = fh.read(20)
        n = struct.unpack("<I", head[12:16])[0]
        return json.loads(fh.read(n))
