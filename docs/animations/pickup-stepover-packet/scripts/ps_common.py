"""Shared helpers for the pick-up (56/57) and step-over (158/159) packet. Pure Python + numpy; never writes a GLB.

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` in
src/game/combat/geometry.ts (a right-handed turn about +Y: x' = x cos + z sin, z' = -x sin + z cos). A placement
(t, yaw) puts the receiver's clip frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw
(PairedMoves.prepare, MOVE-SYSTEM §6.2). The CSV `end_turn_degrees` column has the opposite sign to engine yaw
(src/data/combat/timing.ts).

Helpers shared with other packets come from docs/characters/skinned-renderer-rig-packet/scripts/rig_tools.py; the
Spec class and the fits are copied from the dives-and-pins packet's dv_common.py.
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
PKT = HERE.parent
REPO = HERE.parents[3]
NM = REPO / "data" / "reference" / "no-mercy"
ANIM = REPO / "assets" / "animations"
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

J = rt.J
PELVIS, HEAD, NECK = 0, J("head"), J("neck")
TORSO = (0, J("lower-abdomen"), J("upper-body"), NECK, HEAD)
HANDS = tuple(i for i, n in enumerate(rt.joints()) if "hand" in n or "finger" in n)
FEET = tuple(i for i, n in enumerate(rt.joints()) if "foot" in n)

# ---------------------------------------------------------------- free poses (first file of each family)
STANCE, DAZED, DOUBLED = 12519, 12556, 12562
BACK_HOLD = (11909, 11910)
LYING = {44: 12202, 45: 12227, 46: 12520, 47: 12521}          # end code -> canonical lying pose
POSTURE = {44: "sitting", 45: "on all fours", 46: "lying face up", 47: "lying face down"}
RUN_CYCLES = (11839, 11840, 11841, 11842)                     # styles 0-3, 4, 5, 6
STEP_OVER, HURDLE = 11979, 11980

# ---------------------------------------------------------------- the pick-up tree (actor files; receiver = +1)
# Approach = the opponent's posture x the side the head is on, seen by the attacker standing at the opponent's side.
CHAIN = {
    1: {"faceDown": False, "head": "left", "side": "+X", "lift": 12248, "pull": 12174, "stand": 12178, "counter": 12182, "half": 12198,
        "short": {"lift": 12206, "stand": 12210, "counter": 12214},
        "placement": ([0.06, 0.0, 0.76], 90.0), "shortPlacement": ([0.06, 0.0, 0.76], 90.0)},
    2: {"faceDown": False, "head": "right", "side": "-X", "lift": 12250, "pull": 12176, "stand": 12180, "counter": 12184, "half": 12200,
        "short": {"lift": 12208, "stand": 12212, "counter": 12216},
        "placement": ([-0.06, 0.0, 0.76], 270.0), "shortPlacement": ([-0.06, 0.0, 0.76], 270.0)},
    3: {"faceDown": True, "head": "right", "side": "+X", "lift": 12254, "pull": 12188, "stand": 12192, "counter": 12196, "half": 12225,
        "short": {"lift": 12233, "stand": 12237, "counter": 12241},
        "placement": ([-0.23, 0.0, 0.75], 90.0), "shortPlacement": ([-0.31, 0.0, 0.99], 90.0)},
    4: {"faceDown": True, "head": "left", "side": "-X", "lift": 12252, "pull": 12186, "stand": 12190, "counter": 12194, "half": 12223,
        "short": {"lift": 12231, "stand": 12235, "counter": 12239},
        "placement": ([0.22, 0.0, 0.76], 270.0), "shortPlacement": ([0.31, 0.0, 0.99], 270.0)},
}
LONG_STEPS = ("lift", "pull", "stand", "counter", "half")
SHORT_STEPS = ("lift", "stand", "counter")
PLAYS = {  # every play order the engine can produce, per form
    "long stand": ("lift", "pull", "stand"), "long counter": ("lift", "pull", "counter"), "long half": ("lift", "half"),
    "short stand": ("lift", "stand"), "short counter": ("lift", "counter"),
}


# Placements this packet proposes. 1/2 keep the recorded values. 3/4 replace them: each is a compromise between the
# nearest hand contact and the placement that makes step "counter" end in the back-hold loop (measure.py hold_fits).
PROPOSED = {
    (1, "long"): ([0.06, 0.0, 0.76], 90.0), (1, "short"): ([0.06, 0.0, 0.76], 90.0),
    (2, "long"): ([-0.06, 0.0, 0.76], 270.0), (2, "short"): ([-0.06, 0.0, 0.76], 270.0),
    (3, "long"): ([0.14, 0.0, 0.79], 90.0), (3, "short"): ([-0.02, 0.0, 0.81], 90.0),
    (4, "long"): ([-0.14, 0.0, 0.79], 270.0), (4, "short"): ([0.02, 0.0, 0.81], 270.0),
}


def step_file(ap: int, form: str, step: str) -> int:
    return CHAIN[ap][step] if form == "long" else CHAIN[ap]["short"][step]


def recorded(ap: int, form: str):
    """The placement recorded on 2026-11-25 (pick-up source packet)."""
    return CHAIN[ap]["placement" if form == "long" else "shortPlacement"]


def placement(ap: int, form: str):
    """The placement this packet proposes."""
    return PROPOSED[(ap, form)]


def pickup_files() -> list[int]:
    """The 32 actor files of the tree."""
    return sorted({step_file(a, "long", s) for a in CHAIN for s in LONG_STEPS}
                  | {step_file(a, "short", s) for a in CHAIN for s in SHORT_STEPS})


# ----------------------------------------------------------------------------- files and clips

def read_csv(name: str) -> list[dict]:
    with open(NM / name, newline="") as fh:
        return list(csv.DictReader(fh))


def glb_json_head(path: Path) -> dict:
    with open(path, "rb") as fh:
        head = fh.read(20)
        return json.loads(fh.read(struct.unpack("<I", head[12:16])[0]))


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
    return (np.asarray(outer_t, float) + rot_y(np.asarray(inner_t, float), outer_yaw)), outer_yaw + inner_yaw


def pose_gap(a, b) -> tuple[float, float]:
    """Pelvis-relative joint distance as drawn after a pelvis rebase with no turn: (mean cm, max cm)."""
    d = np.linalg.norm(rel(a) - rel(b), axis=-1) * 100
    return float(d.mean()), float(d.max())


def yaw_fit(end, target) -> tuple[float, float]:
    """Pelvis-relative pose distance (mean joint cm) after the best yaw about +Y; returns (cm, yaw) with
    rot_y(rel(target), yaw) ~ rel(end): the next clip needs body yaw += yaw to continue `end`."""
    E, T = rel(end), rel(target)
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def rigid_fit(src, dst) -> tuple[list[float], float, float]:
    """Best yaw + horizontal translation mapping world joints src onto dst: ([tx,0,tz], yaw, residual cm)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    cs, cd = S.mean(0), D.mean(0)
    s, d = S - cs, D - cd
    num = float((d[:, 0] * s[:, 2] - d[:, 2] * s[:, 0]).sum())
    den = float((d[:, 0] * s[:, 0] + d[:, 2] * s[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    t = cd - rot_y(cs, yaw)
    t[1] = 0.0
    return [float(t[0]), 0.0, float(t[2])], yaw, joint_dist(place(S, t, yaw), D)


def joint_dist(a, b) -> float:
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def horiz(v) -> float:
    return float(math.hypot(v[0], v[2]))


def relation(actor, receiver, yaw_a=0.0, yaw_r=0.0) -> dict:
    """The receiver's pelvis in the actor's clip frame (cm)."""
    d = np.asarray(receiver)[PELVIS] - np.asarray(actor)[PELVIS]
    return {"right_cm": round(float(d[0] * 100), 1), "ahead_cm": round(float(d[2] * 100), 1), "distance_cm": round(horiz(d) * 100, 1)}


def r(x, n=2):
    if isinstance(x, dict):
        return {k: r(v, n) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if x is None or isinstance(x, (bool, str)):
        return x
    if isinstance(x, (int, np.integer)):
        return int(x)
    v = round(float(x), n)
    return 0.0 if v == 0 else v


def catalog_placement(fid: int):
    p = catalog_by_path()[glb_index()[fid]]["placement"]
    return p["translation_m"], p["yaw_degrees"], p["status"]


def quat(yaw: float) -> list[float]:
    h = math.radians(yaw) / 2
    return [0, round(math.sin(h), 6), 0, round(math.cos(h), 6)]


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=False) + "\n")


def read_json(path: Path):
    return json.loads(Path(path).read_text())


# ----------------------------------------------------------------------------- source tables

@lru_cache(maxsize=None)
def engine() -> dict[int, dict]:
    return {int(e["anim_id"]): e for e in read_csv("nm-engine-animations.csv")}


@lru_cache(maxsize=None)
def states() -> dict[int, dict]:
    return {int(s["state_id"]): s for s in read_csv("nm-player-states.csv")}


@lru_cache(maxsize=None)
def catalog() -> list[dict]:
    return json.loads((REPO / "data/animations/animations.json").read_text())["animations"]


@lru_cache(maxsize=None)
def file_map() -> dict[int, str]:
    return {e["file"]: e["clipId"] for e in json.loads((REPO / "data/animations/animation-file-map.json").read_text())["animations"]}


@lru_cache(maxsize=None)
def catalog_by_path() -> dict[str, dict]:
    return {a["path"]: a for a in catalog()}


@lru_cache(maxsize=None)
def catalog_by_id() -> dict[str, dict]:
    return {a["id"]: a for a in catalog()}


# ----------------------------------------------------------------------------- Blender specs

ACTOR_C, TARGET_C = (1.0, 0.5, 0.25, 1.0), (0.3, 0.5, 1.0, 1.0)
GHOST_C, ALT_C = (0.55, 0.56, 0.6, 1.0), (0.35, 0.8, 0.45, 1.0)
VIEWS = {"front": [0.0, 0.25, -1.0], "side": [1.0, 0.2, 0.0], "three_quarter": [1.0, 0.55, 0.45],
         "top": [0.02, 1.0, 0.05], "back_three_quarter": [-1.0, 0.45, -0.6]}


def mesh_tris(fid: int) -> np.ndarray:
    return clip(fid)["mesh"]["tris"].astype(np.int32)


def tri_joint(fid: int) -> np.ndarray:
    m = clip(fid)["mesh"]
    return m["jnt"][m["tris"][:, 0], 0].astype(np.int32)


def mesh(fid: int, f: int) -> np.ndarray:
    return rt.clip_mesh(clip(fid), max(0, min(f, samples(fid) - 1)))


class Spec:
    """Render spec for blender_tool.py: one npz of float32 vertex arrays + int32 triangle arrays, and a JSON tile
    list. Bodies are metres, engine axes."""

    def __init__(self, sheet: str, title: str, legend: str, width=300, height=260):
        self.sheet, self.title, self.legend = sheet, title, legend
        self.arrays, self.tiles, self.rows, self.size, self.n = {}, [], [], (width, height), 0

    def tris(self, fid: int) -> str:
        k = f"tris{fid}"
        if k not in self.arrays:
            self.arrays[k] = mesh_tris(fid)
        return k

    def body(self, fid: int, f: int, t=(0, 0, 0), yaw=0.0, color=ACTOR_C) -> dict:
        self.n += 1
        key = f"v{self.n}"
        s = max(0, min(f, samples(fid) - 1))
        self.arrays[key] = np.asarray(place(mesh(fid, s), t, yaw), np.float32)
        return {"key": key, "tris": self.tris(fid), "color": list(color), "file": fid, "sample": int(s)}

    def tile(self, group: str, view: str, caption: str, bodies: list[dict], boxes=None) -> dict:
        tid = f"t{len(self.tiles):03d}"
        self.tiles.append({"id": tid, "group": group, "view_dir": VIEWS[view], "bodies": bodies, "boxes": boxes or []})
        return {"id": tid, "caption": caption}

    def row(self, note: str, cells: list[dict]) -> None:
        self.rows.append({"note": note, "cells": cells})

    def write(self, out: Path) -> None:
        np.savez_compressed(out / f"spec_{self.sheet}.npz", **self.arrays)
        (out / f"spec_{self.sheet}.json").write_text(json.dumps(
            {"sheet": self.sheet, "width": self.size[0], "height": self.size[1], "pad": 0.2, "mat_margin": 0.3, "tiles": self.tiles}))
        write_json(out / f"layout_{self.sheet}.json", {"title": self.title, "legend": self.legend, "rows": self.rows})
