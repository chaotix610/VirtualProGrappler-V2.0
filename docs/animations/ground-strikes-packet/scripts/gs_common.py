"""Shared helpers for the ground-strikes packet (pure Python + numpy; reads the repository, never writes a GLB).

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` in
src/game/combat/geometry.ts (a right-handed turn about +Y: x' = x cos + z sin, z' = -x sin + z cos). `back(pose)` is
the unit vector out of the wrestler's back (cross(spine, hips)); its y component is -1 lying face up and +1 lying
face down, matching end-code parity (even = face up, odd = face down; reactionRules.endPosture).

Roles: the *attacker* is the wrestler in state 97 (standing ground strike) or 98 (running ground strike); the
*target* lies or sits in state 49 and is hit into state 99.

Adapted from docs/animations/dives-and-pins-packet/scripts/dv_common.py (each packet stays self-contained).
"""
from __future__ import annotations

import csv
import json
import math
import re
import struct
import sys
from collections import defaultdict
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

J = rt.J
PELVIS, ABDOMEN, HEAD, NECK = 0, J("lower-abdomen"), J("head"), J("neck")

STANDING_SLOTS = (209, 210, 213, 214)        # state 97
RUNNING_SLOTS = (211, 212, 215, 216)         # state 98
SLOTS = tuple(range(209, 217))
SLOT_TARGET = {209: "face up", 210: "face down", 211: "face up", 212: "face down", 213: "sitting, face up",
               214: "sitting, face down", 215: "sitting, face up", 216: "sitting, face down"}
RANGE_CM = {97: 120.0, 98: 130.0}            # nm-slot-map.csv conditions
FACING_DEG = {97: 341 * 360 / 4096, 98: 512 * 360 / 4096}

STANCE, RUN_STANCE = 12519, 12519
LYING_UP, LYING_DOWN, SIT_UP, SIT_DOWN = 12520, 12521, 12202, 12227   # canonical 49 poses (recovery.ts)
CANONICAL = {"face up": LYING_UP, "face down": LYING_DOWN, "sitting, face up": SIT_UP, "sitting, face down": SIT_DOWN}
REACTIONS = (12901, 12902, 12903, 12904, 12905, 12906)
DIVE_LYING = (12106, 12107, 12108)           # Batch 3 dive hits on a lying target (reactions.ts)
GET_UPS = (12153, 12157, 12158, 12171)
FLAG_NAMES = {0x8: "reverse-facing (flag 8)", 0x10: "splash", 0x20: "unknown_flag_5", 0x40: "rolls_the_one_hit",
              0x100: "0x100", 0x200: "ends_in_a_pin", 0x400: "submission", 0x800: "0x800", 0x1000: "0x1000",
              0x2000: "works_on_a_giant", 0x100000: "unblockable (0x100000)"}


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
def glb_index() -> dict[int, str]:
    """Embedded file id (asset.extras.animation_file) -> GLB path for every animation GLB (first by sorted path)."""
    out: dict[int, str] = {}
    for p in sorted(ANIM.rglob("*.glb")):
        fid = (glb_json_head(p).get("asset", {}).get("extras") or {}).get("animation_file")
        if fid is not None and int(fid) not in out:
            out[int(fid)] = str(p.relative_to(ANIM))
    return out


_CLIPS: dict = {}


def clip(fid: int) -> dict:
    if fid not in _CLIPS:
        _CLIPS[fid] = rt.decode_clip(glb_index()[fid])
    return _CLIPS[fid]


def P(fid: int, f: int | None = None) -> np.ndarray:
    """World joints [samples, 19, 3] (metres), or one sample (negative counts from the end; clamps)."""
    c = clip(fid)["P"]
    if f is None:
        return c
    if f < 0:
        f += len(c)
    return c[max(0, min(f, len(c) - 1))]


def samples(fid: int) -> int:
    return clip(fid)["samples"]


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


def compose(outer_t, outer_yaw, inner_t, inner_yaw):
    """Placement of a frame placed by (inner) inside a frame placed by (outer)."""
    return (np.asarray(outer_t, float) + rot_y(np.asarray(inner_t, float), outer_yaw)), outer_yaw + inner_yaw


def yaw_fit(end, target) -> tuple[float, float]:
    """Pelvis-relative pose distance (mean joint cm) after the best yaw about +Y; returns (cm, yaw) with
    rot_y(rel(target), yaw) ~ rel(end): the next clip needs body yaw += yaw to continue `end`."""
    E, T = rel(end), rel(target)
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def world_dist(a, b) -> float:
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def rigid_fit(src, dst) -> tuple[float, list[float], float]:
    """Best yaw + horizontal translation mapping world joints src onto dst: (yaw, [tx,0,tz], residual cm)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    cs, cd = S.mean(0), D.mean(0)
    s, d = S - cs, D - cd
    num = float((d[:, 0] * s[:, 2] - d[:, 2] * s[:, 0]).sum())
    den = float((d[:, 0] * s[:, 0] + d[:, 2] * s[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    t = cd - rot_y(cs, yaw)
    t[1] = 0.0
    return yaw, [float(t[0]), 0.0, float(t[2])], world_dist(place(S, t, yaw), D)


def back(p) -> np.ndarray:
    hips = p[J("left-upper-leg")] - p[J("right-upper-leg")]
    spine = p[NECK] - p[PELVIS]
    n = np.cross(spine, hips)
    return n / np.linalg.norm(n)


def posture(p) -> str:
    """Coarse pose class from pelvis height and the back vector."""
    y, by = float(p[PELVIS][1]), float(back(p)[1])
    if y < 0.3 and by < -0.8:
        return "lying face up"
    if y < 0.3 and by > 0.8:
        return "lying face down"
    if 0.3 <= y < 0.5 and by > 0.8:
        return "face down on top of a lying body (cover height)"
    if 0.5 <= y < 0.8 and 0.5 < by < 0.85:
        return "on hands and knees"
    if y >= 0.8 and abs(by) < 0.35:
        return "upright"
    return "airborne or transitional"


def heading_deg(v) -> float:
    """Engine bearing of a horizontal vector (atan2(x, z))."""
    return math.degrees(math.atan2(float(v[0]), float(v[2])))


def r(x, n=2):
    if isinstance(x, dict):
        return {k: r(v, n) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if x is None or isinstance(x, (bool, str)):
        return x
    if isinstance(x, (int, np.integer)) and not isinstance(x, bool):
        return int(x)
    v = round(float(x), n)
    return 0.0 if v == 0 else v


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=False) + "\n")


def read_json(path: Path):
    return json.loads(Path(path).read_text())


# ----------------------------------------------------------------------------- source tables

@lru_cache(maxsize=None)
def records() -> dict[int, dict]:
    return {int(r_["record_index"]): r_ for r_ in read_csv("nm-move-data.csv")}


@lru_cache(maxsize=None)
def masters() -> dict[int, dict]:
    return {int(m["master_id"]): m for m in read_csv("nm-master-moves.csv")}


@lru_cache(maxsize=None)
def base_master_by_file() -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = defaultdict(list)
    for m in masters().values():
        if m["master_id"] == m["family_base"]:
            out[int(m["attacker_anim_file"])].append(m)
    return out


@lru_cache(maxsize=None)
def timing() -> dict[int, dict[str, dict]]:
    out: dict[int, dict[str, dict]] = defaultdict(dict)
    for t in read_csv("nm-move-timing.csv"):
        out[int(t["record_index"])][t["role"]] = t
    return out


@lru_cache(maxsize=None)
def timing_by_file() -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = defaultdict(list)
    for t in read_csv("nm-move-timing.csv"):
        out[int(t["anim_file"])].append(t)
    return out


@lru_cache(maxsize=None)
def engine() -> dict[int, dict]:
    return {int(e["anim_id"]): e for e in read_csv("nm-engine-animations.csv")}


@lru_cache(maxsize=None)
def states() -> dict[int, dict]:
    return {int(s["state_id"]): s for s in read_csv("nm-player-states.csv")}


@lru_cache(maxsize=None)
def slot_map() -> dict[int, dict]:
    return {int(s["slot"]): s for s in read_csv("nm-slot-map.csv")}


@lru_cache(maxsize=None)
def wrestlers() -> list[dict]:
    return json.loads((NM / "_all-wrestlers.json").read_text())["wrestlers"]


@lru_cache(maxsize=None)
def catalog() -> list[dict]:
    return json.loads((REPO / "data/animations/animations.json").read_text())["animations"]


@lru_cache(maxsize=None)
def file_map() -> dict[int, str]:
    return {e["file"]: e["clipId"] for e in json.loads((REPO / "data/animations/animation-file-map.json").read_text())["animations"]}


@lru_cache(maxsize=None)
def catalog_entry(fid: int) -> dict | None:
    by_id = {a["id"]: a for a in catalog()}
    by_path = {a["path"]: a for a in catalog()}
    if fid in file_map() and file_map()[fid] in by_id:
        return by_id[file_map()[fid]]
    return by_path.get(glb_index().get(fid, ""))


def csv_end_turn(deg: float) -> float:
    """src/data/combat/timing.ts: engine endTurn from the CSV end angle."""
    return 360 - deg if deg >= 180 else -deg


def flag_names(flags: int) -> list[str]:
    return [name for bit, name in FLAG_NAMES.items() if flags & bit]


def playable() -> list[dict]:
    """SINGLES_INVENTORY (src/data/combat/singlesRoster.ts, read as text): id, model, moveset donor."""
    text = (REPO / "src/data/combat/singlesRoster.ts").read_text()
    block = text[text.index("SINGLES_INVENTORY"):text.index("].map(entry")]
    out = []
    for m in re.finditer(r'\{ id: "([^"]+)", model: "([^"]+)"[^}]*?\}', block):
        donor = re.search(r'movesetDonor: "([^"]+)"', m.group(0))
        authored = re.search(r'authoredProfile: "([^"]+)"', m.group(0))
        out.append({"id": m.group(1), "model": m.group(2), "moveset_from": donor.group(1) if donor else m.group(1),
                    "authored": authored.group(1) if authored else None})
    return out


def moveset_slots(wrestler_id: str) -> list[dict]:
    """Stored slots VPG resolves for a wrestler: the authored document's moveset when it has one, else the
    reference export (src/data/combat/movesets.ts resolveReferenceMoveset)."""
    for p in playable():
        if p["id"] == wrestler_id and p["authored"]:
            doc = json.loads((REPO / p["authored"]).read_text())
            if (doc.get("moveset") or {}).get("slots"):
                return doc["moveset"]["slots"]
    return next(w for w in wrestlers() if w["id"] == wrestler_id)["moveset"]["slots"]


def stored_master(animation_file: int) -> dict:
    found = base_master_by_file()[animation_file]
    if len(found) != 1:
        raise ValueError(f"stored file {animation_file} resolves to {len(found)} base masters")
    return found[0]


# ----------------------------------------------------------------------------- hit model (MOVE-SYSTEM §10.1)

@lru_cache(maxsize=None)
def normalized_radii() -> dict[str, list[float]]:
    """Per-model normalized hit radii (cm, catalog joint order), CHAR-02 audit "Normalized to 0.01 m/unit" tables."""
    text = (REPO / "docs" / "combat" / "CHAR02-HIT-RADII-AUDIT.md").read_text()
    block = text[text.index("### Normalized to 0.01 m/unit"):text.index("## Radius API and ownership")]
    rows: dict[str, list[float]] = {}
    for line in block.splitlines():
        m = re.match(r"\|\s*([a-z0-9_]+)\.glb\s*\|(.*)\|\s*$", line)
        if m:
            rows.setdefault(m.group(1), []).extend(float(v) for v in m.group(2).split("|"))
    return {k: v for k, v in rows.items() if len(v) == 19}


def joint_strike_connects(points_1based, attacker, a_radii_cm, target, t_radii_cm) -> bool:
    """jointStrikeConnects (src/game/combat/strikeGeometry.ts) on metre joints with centimetre radii."""
    A, T = np.asarray(attacker) * 100.0, np.asarray(target) * 100.0
    floor = T[:, 1].min()
    for j in points_1based:
        pt = A[j - 1]
        if pt[1] < floor or pt[1] > floor + 180:
            continue
        for t in (1, 5):
            if np.hypot(pt[0] - T[t - 1][0], pt[2] - T[t - 1][2]) <= a_radii_cm[j - 1] + t_radii_cm[t - 1]:
                return True
    return False


# ----------------------------------------------------------------------------- Blender specs

ATTACKER_C, TARGET_C = (1.0, 0.5, 0.25, 1.0), (0.3, 0.5, 1.0, 1.0)
GHOST_C, ALT_C = (0.55, 0.56, 0.6, 1.0), (0.35, 0.8, 0.45, 1.0)
VIEWS = {"front": [0.0, 0.25, -1.0], "side": [1.0, 0.2, 0.0], "three_quarter": [1.0, 0.55, 0.45],
         "top": [0.02, 1.0, 0.05], "back_three_quarter": [-1.0, 0.45, -0.6]}


def mesh_tris(fid: int) -> np.ndarray:
    return clip(fid)["mesh"]["tris"].astype(np.int32)


def tri_joint(fid: int) -> np.ndarray:
    m = clip(fid)["mesh"]
    return m["jnt"][m["tris"][:, 0], 0].astype(np.int32)


class Spec:
    """Render/overlap spec for blender_tool.py: one npz of float32 vertex arrays + int32 triangle arrays (with a
    per-triangle joint label array `<tris>_joint`), and a JSON tile list. Bodies are metres, engine axes."""

    def __init__(self, sheet: str, width=300, height=300):
        self.sheet, self.arrays, self.tiles, self.size = sheet, {}, [], (width, height)

    def tris(self, fid: int) -> str:
        k = f"tris{fid}"
        if k not in self.arrays:
            self.arrays[k] = mesh_tris(fid)
            self.arrays[k + "_joint"] = tri_joint(fid)
        return k

    def body(self, key: str, fid: int, f: int, t=(0, 0, 0), yaw=0.0, color=ATTACKER_C, wire=False, lift=0.0) -> dict:
        s = max(0, min(f, samples(fid) - 1))
        verts = place(rt.clip_mesh(clip(fid), s), t, yaw)
        verts[:, 1] += lift
        self.arrays[key] = np.asarray(verts, np.float32)
        return {"key": key, "tris": self.tris(fid), "color": list(color), "wire": wire, "file": fid, "sample": int(s)}

    def tile(self, group: str, tid: str, view: str, title: str, bodies: list[dict], marks=None) -> None:
        self.tiles.append({"id": tid, "group": group, "view": view, "view_dir": VIEWS[view], "title": title,
                           "bodies": bodies, "marks": marks or []})

    def write(self, out: Path) -> None:
        np.savez_compressed(out / f"spec_{self.sheet}.npz", **self.arrays)
        (out / f"spec_{self.sheet}.json").write_text(json.dumps(
            {"sheet": self.sheet, "width": self.size[0], "height": self.size[1], "pad": 0.2, "mat_margin": 0.3,
             "tiles": self.tiles}, indent=1))


# ----------------------------------------------------------------------------- the GS-D4 contact stage

LIST_JOINTS = {20: (9, 11, 12, 17, 16, 19), 21: (8, 6, 7, 15, 13, 14)}     # MOVE-SYSTEM §10.1 list bytes
STEER_CAP_CM = 6.0                                                          # GS-D4, per update before the window


def strike_joints(rec: dict) -> list[int]:
    """Joint bytes 1-19 as they are; 20 / 21 are list markers (jointStrikeConnects throws on them)."""
    pts: list[int] = []
    for j in rec["strike_points"]:
        pts += [k for k in LIST_JOINTS.get(j, (j,)) if 1 <= k <= 19 and k not in pts]
    return pts


class Stage:
    """One ground strike in the target's frame: the target's pelvis is over the origin, its clip yaw is 0, and the
    attacker starts `distance` cm away on bearing `approach` (degrees, engine bearing from the target's pelvis),
    already facing the aim point. Units are metres."""

    def __init__(self, rec: dict, label: str, approach: float, distance: float, steer: bool = True):
        self.rec, self.label = rec, label
        self.pose = CANONICAL[label]
        base = P(self.pose, 0)
        self.target_t = np.array([-base[0, 0], 0.0, -base[0, 2]])
        pel, chest = (base[j] + self.target_t for j in (0, 2))
        h = math.radians(approach)
        self.start = np.array([math.sin(h), 0.0, math.cos(h)]) * distance / 100
        seg = (chest - pel) * [1, 0, 1]
        k = float(np.clip(np.dot((self.start - pel) * [1, 0, 1], seg) / max(1e-9, float(seg @ seg)), 0, 1))
        self.aim = (pel + seg * k) * [1, 0, 1]
        v = self.aim - self.start
        self.yaw = math.degrees(math.atan2(v[0], v[2]))
        clip0 = P(rec["actor_file"], 0)[0]
        self.clip_offset = np.array([clip0[0], 0.0, clip0[2]])
        self.begin, self.end = rec["timing"]["hit_window"]
        n = samples(rec["actor_file"]) - 1
        strike = P(rec["actor_file"], min(self.begin, n))[[j - 1 for j in strike_joints(rec)]].mean(0) - self.clip_offset
        landing = self.start + rot_y(strike, self.yaw) * [1, 0, 1]
        shift = self.aim - landing
        size, cap = float(np.linalg.norm(shift)), STEER_CAP_CM / 100 * self.begin
        self.shift = (shift if size <= cap else shift * cap / size) if steer else np.zeros(3)

    def attacker(self, update: int) -> tuple[np.ndarray, float]:
        """(translation, yaw) that places the actor clip's own frame at `update`."""
        t = self.start + self.shift * min(1.0, update / self.begin) - rot_y(self.clip_offset, self.yaw)
        return t, self.yaw

    def target(self, update: int, reaction: int | None) -> tuple[int, int]:
        """(file, sample) of the target: its 49 pose before the hit, the reaction from the hit update on."""
        if reaction is None or update < self.begin:
            return self.pose, 0
        return reaction, min(update - self.begin, samples(reaction) - 1)
