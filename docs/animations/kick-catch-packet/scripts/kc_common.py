"""Shared helpers for the kick-catch packet (pure Python + numpy; reads the repository, never writes a GLB).

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` in
src/game/combat/geometry.ts (a right-handed turn about +Y: x' = x cos + z sin, z' = -x sin + z cos). A placement
(t, yaw) puts the receiver's clip frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw
(PairedMoves.prepare, MOVE-SYSTEM §6.2).

Roles in this packet: the *catcher* is the guarding defender (state 105, actor of the catch pair, file 11888
`catching-a-kick`); the *kicker* is the striker (state 106, receiver of the catch pair, file 11889
`kick-caught-by-the-actor`). Follow-ups 183/184/185 keep the catcher as actor; the timeout escape 182 makes the
kicker the actor (his own slot) and the catcher the receiver.
"""
from __future__ import annotations

import csv
import json
import math
import re
import struct
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
PKT = HERE.parent
REPO = HERE.parents[3]
NM = REPO / "data" / "reference" / "no-mercy"
ANIM = REPO / "assets" / "animations"
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

CATCHER_FILE, KICKER_FILE = 11888, 11889
CATCH_PATHS = {CATCHER_FILE: "shared/guarding/catching-a-kick.glb", KICKER_FILE: "shared/guarding/kick-caught-by-the-actor.glb"}
GUARD_FILES = {11863: "guard, styles 0/4/5/6", 11864: "guard, styles 1-3", 11865: "guard, hurt head",
               11866: "guard, hurt body", 11867: "guard, hurt arms", 11868: "guard, hurt legs"}
STANDING_FILE = 11737
STANCE_FILE = 12519
KICK_SLOTS = (174, 175)
FOLLOW_SLOTS = (182, 183, 184, 185)
SLOT_ROLE = {182: "kicker timeout escape (kicker's own slot; kicker = actor)", 183: "catcher A", 184: "catcher B",
             185: "catcher Special! (immediate)"}
BODY_RADIUS_CM = 33.0
J = rt.J
PELVIS, HEAD, NECK = 0, J("head"), J("neck")
LF, RF = J("left-foot"), J("right-foot")
LLL, RLL, LUL, RUL = J("left-lower-leg"), J("right-lower-leg"), J("left-upper-leg"), J("right-upper-leg")
LH, RH, LFI, RFI = J("left-hand"), J("right-hand"), J("left-fingers"), J("right-fingers")
LFA, RFA = J("left-forearm"), J("right-forearm")
HANDS = [LH, RH, LFI, RFI]


# ----------------------------------------------------------------------------- files and clips

def read_csv(name: str) -> list[dict]:
    with open(NM / name, newline="") as fh:
        return list(csv.DictReader(fh))


def glb_json_head(path: Path) -> dict:
    with open(path, "rb") as fh:
        head = fh.read(20)
        n = struct.unpack("<I", head[12:16])[0]
        return json.loads(fh.read(n))


@lru_cache(maxsize=None)
def file_paths() -> dict[int, str]:
    """Embedded file id -> GLB path for every animation GLB with an asset.extras.animation_file (first by path)."""
    out: dict[int, str] = {}
    for p in sorted(ANIM.rglob("*.glb")):
        g = glb_json_head(p)
        fid = (g.get("asset", {}).get("extras") or {}).get("animation_file")
        if fid is not None and fid not in out:
            out[int(fid)] = str(p.relative_to(ANIM))
    return out


def path_of(fid: int) -> str:
    if fid in CATCH_PATHS:
        return CATCH_PATHS[fid]
    return file_paths()[fid]


_CLIPS: dict = {}


def clip(fid: int) -> dict:
    if fid not in _CLIPS:
        _CLIPS[fid] = rt.decode_clip(path_of(fid))
    return _CLIPS[fid]


def P(fid: int, f: int | None = None) -> np.ndarray:
    """World joints [samples, 19, 3] (metres), or one sample: negative f counts from the end, larger f clamps to the
    final sample (the GLB endpoint is held, MOVE-SYSTEM §13.2)."""
    c = clip(fid)["P"]
    if f is None:
        return c
    if f < 0:
        f += len(c)
    return c[max(0, min(f, len(c) - 1))]


# ----------------------------------------------------------------------------- geometry

def rel(p):
    p = np.asarray(p, float)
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


def raw_dist(a, b) -> float:
    """Pelvis-relative mean joint distance (cm), no yaw: posture + facing."""
    return float(np.linalg.norm(rel(a) - rel(b), axis=-1).mean() * 100)


def yaw_fit(end, target) -> tuple[float, float]:
    """Pelvis-relative pose distance (mean joint cm) after the best yaw about +Y; returns (cm, yaw) with
    rot_y(rel(target), yaw) ~ rel(end)."""
    E, T = rel(end), rel(target)
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def world_dist(a, b) -> float:
    """World mean joint distance (cm): location + posture + facing, the seam as the eye sees it."""
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def rigid_fit(src, dst) -> tuple[float, list[float], float]:
    """Best yaw + horizontal translation mapping world joints src onto dst. Returns (yaw, [tx,0,tz], residual cm)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    cs, cd = S.mean(0), D.mean(0)
    s, d = S - cs, D - cd
    num = float((d[:, 0] * s[:, 2] - d[:, 2] * s[:, 0]).sum())
    den = float((d[:, 0] * s[:, 0] + d[:, 2] * s[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    t = cd - rot_y(cs, yaw)
    t[1] = 0.0
    return yaw, [float(t[0]), 0.0, float(t[2])], world_dist(place(S, t, yaw), D)


def seg_point_dist(p, a, b) -> float:
    """Distance from point p to segment ab (metres)."""
    p, a, b = (np.asarray(x, float) for x in (p, a, b))
    ab = b - a
    u = float(np.clip(np.dot(p - a, ab) / max(np.dot(ab, ab), 1e-12), 0.0, 1.0))
    return float(np.linalg.norm(p - (a + u * ab)))


def facing(p) -> float:
    """Bearing (deg, engine sign) of hips x spine, calibrated like tests/combat/animations.test.ts facing()."""
    hips = p[J("left-upper-leg")] - p[J("right-upper-leg")]
    spine = p[NECK] - p[PELVIS]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], 0.0, hips[0] * spine[1] - hips[1] * spine[0]])
    return math.degrees(math.atan2(n[0], n[2]))


def r(x, n=2):
    if isinstance(x, dict):
        return {k: r(v, n) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if x is None or isinstance(x, (bool, str)):
        return x
    return round(float(x), n)


def display_name(name: str, glb: str) -> str:
    """Move-list name, or the actor GLB's title when the master record is unnamed ('(( no name OK ))')."""
    if name and not name.startswith("(("):
        return name
    return Path(glb).stem.replace("-", " ").capitalize() + " (unnamed master)"


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=False) + "\n")


def read_json(path: Path):
    return json.loads(Path(path).read_text())


# ----------------------------------------------------------------------------- hit model (MOVE-SYSTEM §10.1)

@lru_cache(maxsize=None)
def normalized_radii() -> dict[str, list[float]]:
    """Per-model normalized hit radii (cm, 19 joints in catalog order) parsed from the CHAR-02 audit's
    "Normalized to 0.01 m/unit" tables (docs/combat/CHAR02-HIT-RADII-AUDIT.md)."""
    text = (REPO / "docs" / "combat" / "CHAR02-HIT-RADII-AUDIT.md").read_text()
    block = text[text.index("### Normalized to 0.01 m/unit"):text.index("## Radius API and ownership")]
    rows: dict[str, list[float]] = {}
    for line in block.splitlines():
        m = re.match(r"\|\s*([a-z0-9_]+)\.glb\s*\|(.*)\|\s*$", line)
        if m:
            rows.setdefault(m.group(1), []).extend(float(v) for v in m.group(2).split("|"))
    return {k: v for k, v in rows.items() if len(v) == 19}


def strike_connects(points_1based, attacker, a_radii_cm, target, t_radii_cm) -> bool:
    """jointStrikeConnects (src/game/combat/strikeGeometry.ts) on metre joints with centimetre radii."""
    A, T = np.asarray(attacker) * 100.0, np.asarray(target) * 100.0
    floor = T[:, 1].min()
    for j in points_1based:
        pt = A[j - 1]
        if pt[1] < floor or pt[1] > floor + 180:
            continue
        for t in (1, 5):
            if np.linalg.norm(pt - T[t - 1]) <= a_radii_cm[j - 1] + t_radii_cm[t - 1]:
                return True
    return False


def max_reach_cm(points, kick_pose, target_pose, a_radii, t_radii, lo=40, hi=260) -> int | None:
    """Largest integer separation d (cm, roots on a line, kicker facing +Z, target at (0,0,d) facing back) at which
    the strike pose connects; None if it never connects in [lo, hi]."""
    best = None
    for d in range(lo, hi + 1):
        if strike_connects(points, kick_pose, a_radii, place(target_pose, [0, 0, d / 100.0], 180.0), t_radii):
            best = d
    return best


# ----------------------------------------------------------------------------- roster joins

def playable() -> list[dict]:
    """SINGLES_INVENTORY (src/data/combat/singlesRoster.ts, read as text): id, model, moveset source."""
    text = (REPO / "src/data/combat/singlesRoster.ts").read_text()
    block = text[text.index("SINGLES_INVENTORY"):text.index("].map(entry")]
    out = []
    for m in re.finditer(r'\{ id: "([^"]+)", model: "([^"]+)"[^}]*?\}', block):
        donor = re.search(r'movesetDonor: "([^"]+)"', m.group(0))
        out.append({"id": m.group(1), "model": m.group(2), "moveset_from": donor.group(1) if donor else m.group(1)})
    return out


@lru_cache(maxsize=None)
def wrestlers() -> list[dict]:
    return json.loads((NM / "_all-wrestlers.json").read_text())["wrestlers"]


@lru_cache(maxsize=None)
def catalog() -> list[dict]:
    return json.loads((REPO / "data/animations/animations.json").read_text())["animations"]


@lru_cache(maxsize=None)
def catalog_by_file() -> dict[int, dict]:
    """Embedded file id -> catalog entry (by path)."""
    by_path = {a["path"]: a for a in catalog()}
    out = {}
    for fid, p in file_paths().items():
        if p in by_path:
            out[fid] = by_path[p]
    for fid, p in CATCH_PATHS.items():
        out[fid] = by_path[p]
    return out


def bvh_tris(fid: int) -> np.ndarray:
    return clip(fid)["mesh"]["tris"].astype(np.int32)


def tri_joint(fid: int) -> np.ndarray:
    """Joint index (catalog order) of each triangle's first vertex (rigid skinning: one joint per vertex)."""
    m = clip(fid)["mesh"]
    return m["jnt"][m["tris"][:, 0], 0].astype(np.int32)


# ----------------------------------------------------------------------------- Blender specs

CATCHER_C, KICKER_C = (0.25, 0.45, 1.0, 1.0), (1.0, 0.45, 0.3, 1.0)
WIRE_C, WIRE_K = (0.05, 0.15, 0.55, 1.0), (0.6, 0.1, 0.05, 1.0)
GREY = (0.55, 0.56, 0.6, 1.0)
VIEWS = {"front": [0.0, 0.25, -1.0], "side": [1.0, 0.2, 0.0], "three_quarter": [1.0, 0.55, 0.45],
         "top": [0.02, 1.0, 0.05], "back_three_quarter": [-1.0, 0.45, -0.6]}


class Spec:
    """Render/overlap spec for blender_tool.py: one npz of float32 vertex arrays + int32 triangle arrays (with a
    per-triangle joint label array `<tris>_joint`), and a JSON tile list. Bodies are metres, engine axes."""

    def __init__(self, sheet: str, width=300, height=300):
        self.sheet, self.arrays, self.tiles, self.size = sheet, {}, [], (width, height)

    def tris(self, fid: int) -> str:
        k = f"tris{fid}"
        if k not in self.arrays:
            self.arrays[k] = bvh_tris(fid)
            self.arrays[k + "_joint"] = tri_joint(fid)
        return k

    def body(self, key: str, fid: int, f: int, t=(0, 0, 0), yaw=0.0, color=CATCHER_C, wire=False) -> dict:
        verts = place(rt.clip_mesh(clip(fid), max(0, min(f, clip(fid)["samples"] - 1))), t, yaw)
        self.arrays[key] = np.asarray(verts, np.float32)
        return {"key": key, "tris": self.tris(fid), "color": list(color), "wire": wire, "file": fid, "sample": int(f)}

    def tile(self, group: str, tid: str, view: str, title: str, bodies: list[dict]) -> None:
        self.tiles.append({"id": tid, "group": group, "view": view, "view_dir": VIEWS[view], "title": title,
                           "bodies": bodies})

    def write(self, out: Path) -> None:
        np.savez_compressed(out / f"spec_{self.sheet}.npz", **self.arrays)
        (out / f"spec_{self.sheet}.json").write_text(json.dumps(
            {"sheet": self.sheet, "width": self.size[0], "height": self.size[1], "pad": 0.2, "mat_margin": 0.3,
             "tiles": self.tiles}, indent=1))
