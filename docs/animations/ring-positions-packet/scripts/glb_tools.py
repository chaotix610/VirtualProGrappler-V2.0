"""Headless GLB decoding helpers for the Package H ring-positions source packet (copied from the Package E/G packets; API extended below).

Pure Python + numpy (no Blender). Decodes this project's baked 30 Hz skeletal GLBs the same
way `src/data/combat/clips.ts` does: forward kinematics over glTF node translation/rotation
channels, joint order = `data/animations/animations.json` skeleton order, metres, +Y up,
wrestler faces +Z. Never writes to any GLB.
"""
from __future__ import annotations

import csv
import json
import math
import struct
from functools import lru_cache
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[4]
ASSETS = REPO / "assets" / "animations"
CATALOG = REPO / "data" / "animations" / "animations.json"
FILE_MAP = REPO / "data" / "animations" / "animation-file-map.json"
ENGINE_CSV = REPO / "data" / "reference" / "no-mercy" / "nm-engine-animations.csv"
MOVE_TIMING_CSV = REPO / "data" / "reference" / "no-mercy" / "nm-move-timing.csv"
STATES_CSV = REPO / "data" / "reference" / "no-mercy" / "nm-player-states.csv"


@lru_cache(maxsize=None)
def catalog() -> dict:
    return json.loads(CATALOG.read_text())


@lru_cache(maxsize=None)
def joint_names() -> tuple[str, ...]:
    return tuple(j["node"] for j in catalog()["skeleton"])


def J(name: str) -> int:
    return joint_names().index(name)


@lru_cache(maxsize=None)
def catalog_by_path() -> dict:
    return {a["path"]: a for a in catalog()["animations"]}


@lru_cache(maxsize=None)
def file_map() -> dict[int, str]:
    return {e["file"]: e["clipId"] for e in json.loads(FILE_MAP.read_text())["animations"]}


@lru_cache(maxsize=None)
def engine_rows() -> dict[int, dict]:
    with ENGINE_CSV.open(newline="") as fh:
        return {int(r["anim_id"]): r for r in csv.DictReader(fh)}


@lru_cache(maxsize=None)
def move_timing_rows() -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {}
    with MOVE_TIMING_CSV.open(newline="") as fh:
        for r in csv.DictReader(fh):
            try:
                out.setdefault(int(r["anim_file"]), []).append(r)
            except ValueError:
                pass
    return out


@lru_cache(maxsize=None)
def state_rows() -> dict[int, dict]:
    with STATES_CSV.open(newline="") as fh:
        return {int(r["state_id"]): r for r in csv.DictReader(fh)}


def read_glb(path: Path) -> tuple[dict, bytes]:
    b = path.read_bytes()
    magic, version, length = struct.unpack_from("<III", b, 0)
    if magic != 0x46546C67 or version != 2 or length != len(b):
        raise ValueError(f"bad GLB header: {path}")
    off, gltf, binary = 12, None, None
    while off < len(b):
        size, typ = struct.unpack_from("<II", b, off)
        off += 8
        if typ == 0x4E4F534A:
            gltf = json.loads(b[off:off + size])
        elif typ == 0x004E4942:
            binary = b[off:off + size]
        off += size
    return gltf, binary


def header(path: Path) -> dict:
    """Embedded identity fields only (cheap)."""
    b = path.read_bytes()
    size = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + size])
    anim = (g.get("animations") or [{}])[0]
    ex = anim.get("extras") or {}
    return {
        "asset_animation_file": (g.get("asset", {}).get("extras") or {}).get("animation_file"),
        "animation_extras_file": ex.get("file"),
        "animation_name": anim.get("name"),
        "keyframes": ex.get("keyframes"),
        "played_half_frames": ex.get("played_half_frames"),
        "extras_path": ex.get("path"),
    }


def _accessor(g: dict, binary: bytes, index: int) -> np.ndarray:
    a = g["accessors"][index]
    bv = g["bufferViews"][a["bufferView"]]
    comps = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
    if a["componentType"] != 5126:
        raise ValueError("only float accessors")
    stride = bv.get("byteStride", comps * 4)
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = np.empty((a["count"], comps), dtype=np.float64)
    for row in range(a["count"]):
        out[row] = struct.unpack_from(f"<{comps}f", binary, start + row * stride)
    return out


def _qmul(a, b):
    x, y, z, w = a
    X, Y, Z, W = b
    return (w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X,
            w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z)


def _qrot(v, q):
    x, y, z, w = q
    tx, ty, tz = 2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])
    return (v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx)


@lru_cache(maxsize=None)
def decode(rel_path: str) -> dict:
    """Return identity + world joint positions [samples, 19, 3] in metres."""
    path = ASSETS / rel_path
    g, binary = read_glb(path)
    anim = g["animations"][0]
    nodes = g["nodes"]
    parents = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parents[c] = i
    channels = []
    times = None
    for ch in anim["channels"]:
        s = anim["samplers"][ch["sampler"]]
        t = _accessor(g, binary, s["input"])[:, 0]
        times = t if times is None else times
        channels.append((ch["target"]["node"], ch["target"]["path"], _accessor(g, binary, s["output"])))
    n_samples = len(times)
    names = joint_names()
    node_of = {n.get("name"): i for i, n in enumerate(nodes)}
    joints = [node_of[name] for name in names]
    frames = np.zeros((n_samples, len(names), 3))
    for f in range(n_samples):
        local = [[tuple(n.get("translation", (0, 0, 0))), tuple(n.get("rotation", (0, 0, 0, 1)))] for n in nodes]
        for node, kind, vals in channels:
            if kind == "translation":
                local[node][0] = tuple(vals[f])
            elif kind == "rotation":
                local[node][1] = tuple(vals[f])
        world = {}

        def at(i):
            if i in world:
                return world[i]
            p, q = local[i]
            if i in parents:
                pp, pq = at(parents[i])
                r = _qrot(p, pq)
                p, q = (pp[0] + r[0], pp[1] + r[1], pp[2] + r[2]), _qmul(pq, q)
            world[i] = (p, q)
            return world[i]

        for k, i in enumerate(joints):
            frames[f, k] = at(i)[0]
    h = header(path)
    h.update({
        "path": rel_path,
        "samples": n_samples,
        "time_step_ok": bool(np.allclose(times, np.arange(n_samples) / 30.0, atol=1e-5)),
        "frames": frames,
    })
    return h


def roty(v: np.ndarray, yaw_deg: float) -> np.ndarray:
    """Engine `rotate(v, yaw)` (src/game/combat/geometry.ts): right-handed rotation about +Y."""
    c, s = math.cos(math.radians(yaw_deg)), math.sin(math.radians(yaw_deg))
    out = v.copy()
    out[..., 0] = v[..., 0] * c + v[..., 2] * s
    out[..., 2] = v[..., 2] * c - v[..., 0] * s
    return out


def local_pose(frames: np.ndarray, f: int, root_motion: bool) -> np.ndarray:
    """Engine `AnimationPlayer.localJoints()` at sample f (metres)."""
    p = frames[f].copy()
    if root_motion:
        d = frames[f, 0] - frames[0, 0]
        p[:, 0] -= d[0]
        p[:, 2] -= d[2]
    return p


def max_joint_cm(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.max(np.linalg.norm(a - b, axis=1)) * 100)


def pelvis_relative(p: np.ndarray) -> np.ndarray:
    """Pose with the pelvis' horizontal position removed (height kept)."""
    q = p.copy()
    q[:, 0] -= p[0, 0]
    q[:, 2] -= p[0, 2]
    return q


def body_frame(p: np.ndarray) -> dict:
    """Posture descriptors for one pose (metres, joint order of the catalog skeleton)."""
    pel, neck, head = p[J("pelvis")], p[J("neck")], p[J("head")]
    hips = p[J("left-upper-leg")] - p[J("right-upper-leg")]
    spine = neck - pel
    front = np.cross(hips, spine)  # calibrated: standing stance 11737 f0 -> +Z (see survey)
    front /= max(np.linalg.norm(front), 1e-9)
    s_hat = spine / max(np.linalg.norm(spine), 1e-9)
    head_dir = head - pel
    feet = (p[J("left-foot")] + p[J("right-foot")]) / 2
    return {
        "pelvis_y_m": round(float(pel[1]), 3),
        "head_y_m": round(float(head[1]), 3),
        "spine_up": round(float(s_hat[1]), 3),
        "front_up": round(float(front[1]), 3),
        "front_yaw_deg": round(math.degrees(math.atan2(front[0], front[2])), 1),
        "head_dir_yaw_deg": round(math.degrees(math.atan2(head_dir[0], head_dir[2])), 1),
        "feet_y_m": round(float(feet[1]), 3),
    }


def posture_label(bf: dict) -> str:
    """Coarse visual class; Blender renders are the authority for the final label."""
    if bf["pelvis_y_m"] > 0.80 and bf["spine_up"] > 0.8:
        return "standing"
    if bf["pelvis_y_m"] > 0.55 and bf["spine_up"] > 0.5:
        return "kneeling/crouched upright"
    if bf["spine_up"] > 0.55:
        return "sitting"
    if bf["front_up"] > 0.55:
        return "face up"
    if bf["front_up"] < -0.55:
        return "face down" if bf["pelvis_y_m"] < 0.35 else "all fours (face down, raised)"
    return "on side / transitional"
