"""Shared helpers for the chained-grapple / turnbuckle-counter / lock-up-option packet (91/92, 93/94, 95/96,
102/103, 136/137, 208/209). Pure Python + numpy; never writes a GLB or anything outside the packet's work dir.

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` in
src/game/combat/geometry.ts (a right-handed turn about +Y: x' = x cos + z sin, z' = -x sin + z cos). A placement
(t, yaw) puts the receiver's clip frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw
(PairedMoves.prepare). The CSV `end_angle_deg` column has the opposite sign to engine yaw
(src/data/combat/timing.ts: endTurn = csv >= 180 ? 360 - csv : -csv).

The GLB decoder is docs/characters/skinned-renderer-rig-packet/scripts/rig_tools.py; the Spec class and the fits are
adapted from the pick-up / step-over packet's ps_common.py.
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

J = rt.J
PELVIS, HEAD, NECK = 0, J("head"), J("neck")
TORSO = (0, J("lower-abdomen"), J("upper-body"), NECK, HEAD)
HANDS = tuple(i for i, n in enumerate(rt.joints()) if "hand" in n or "finger" in n)
ARMS = tuple(i for i, n in enumerate(rt.joints()) if "arm" in n)
FEET = tuple(i for i, n in enumerate(rt.joints()) if "foot" in n)

# ---------------------------------------------------------------- free poses and engine clips
STANCE, PERCH = 12519, 12092
RUN_CYCLES = {"styles 0-3": 11839, "style 4": 11840, "style 5": 11841, "style 6": 11842}
CLIMBS = {12084: "kind 1 (faces out)", 12085: "kind 2 (faces out)", 12086: "kind 3 (faces in)", 12087: "kind 4 (faces in)"}
GRAB_ATTEMPT = {"weak": 11892, "strong": 11893}


def lying_pose_file(code: int) -> int | None:
    """src/data/combat/strikeClips.ts: damage lying poses 20-43 are 12877-12900; 44-47 the canonical 49 loops."""
    if 20 <= code <= 43:
        return 12857 + code
    return {44: 12202, 45: 12227, 46: 12520, 47: 12521}.get(code)


# ---------------------------------------------------------------- ring (nm-ring-geometry.csv, metres)
ROPE = 2.30            # rope planes x, z = +-2.30 between y 0.90 and 2.20
ROPE_Y = (0.90, 2.20)
MAT_Y = 0.90
POST = 2.80            # ring posts at (+-2.80, +-2.80)
CORNER_RADII = (0.438, 0.566, 0.735, 1.273)


def corner_point(c: int) -> np.ndarray:
    return np.array([[1, 1], [1, -1], [-1, -1], [-1, 1]][c], float) * ROPE


# ----------------------------------------------------------------------------- files and clips

def read_csv(name: str) -> list[dict]:
    with open(NM / name, newline="") as fh:
        return list(csv.DictReader(fh))


def glb_json_head(path: Path) -> dict:
    with open(path, "rb") as fh:
        head = fh.read(20)
        return json.loads(fh.read(struct.unpack("<I", head[12:16])[0]))


@lru_cache(maxsize=None)
def glb_census() -> dict:
    """Every animation GLB: embedded file id (asset.extras.animation_file) -> path, plus missing / duplicate ids."""
    index, missing, dups = {}, [], {}
    for p in sorted(ANIM.rglob("*.glb")):
        rel = str(p.relative_to(ANIM))
        fid = (glb_json_head(p).get("asset", {}).get("extras") or {}).get("animation_file")
        if fid is None:
            missing.append(rel)
        elif int(fid) in index:
            dups.setdefault(int(fid), [index[int(fid)]]).append(rel)
        else:
            index[int(fid)] = rel
    return {"index": index, "missing": missing, "duplicates": dups}


def glb_index() -> dict[int, str]:
    return glb_census()["index"]


def embedded_id(rel: str) -> int | None:
    fid = (glb_json_head(ANIM / rel).get("asset", {}).get("extras") or {}).get("animation_file")
    return None if fid is None else int(fid)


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


def inverse(t, yaw):
    """The inverse of the rigid placement (t, yaw)."""
    return -rot_y(np.asarray(t, float), -yaw), -yaw


def yaw_fit(end, target) -> tuple[float, float]:
    """Pelvis-relative pose distance (mean joint cm) after the best yaw about +Y; returns (cm, yaw) with
    rot_y(rel(target), yaw) ~ rel(end)."""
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


def joint_max(a, b) -> float:
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).max() * 100)


def horiz(v) -> float:
    return float(math.hypot(v[0], v[2]))


def facing(pose) -> float:
    """Engine-style bearing (degrees) of a pose's forward direction from the hips/shoulders: +Z = 0, +X = +90."""
    p = np.asarray(pose, float)
    left = (p[J("left-upper-leg")] + p[J("left-upper-arm")]) / 2
    right = (p[J("right-upper-leg")] + p[J("right-upper-arm")]) / 2
    d = left - right                       # points to the body's left (+X for a clip facing +Z)
    fwd = np.array([-d[2], 0.0, d[0]])     # left x up -> forward
    return math.degrees(math.atan2(fwd[0], fwd[2]))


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


def quat(yaw: float) -> list[float]:
    h = math.radians(yaw) / 2
    return [0.0, r(math.sin(h), 6), 0.0, r(math.cos(h), 6)]


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=False) + "\n")


def read_json(path: Path):
    return json.loads(Path(path).read_text())


# ----------------------------------------------------------------------------- source tables

@lru_cache(maxsize=None)
def engine_rows() -> dict[int, dict]:
    return {int(e["anim_id"]): e for e in read_csv("nm-engine-animations.csv")}


@lru_cache(maxsize=None)
def states() -> dict[int, dict]:
    return {int(s["state_id"]): s for s in read_csv("nm-player-states.csv")}


@lru_cache(maxsize=None)
def slot_rows() -> dict[int, dict]:
    return {int(s["slot"]): s for s in read_csv("nm-slot-map.csv")}


@lru_cache(maxsize=None)
def masters() -> dict[int, dict]:
    return {int(m["master_id"]): m for m in read_csv("nm-master-moves.csv")}


@lru_cache(maxsize=None)
def records() -> dict[int, dict]:
    return {int(m["record_index"]): m for m in read_csv("nm-move-data.csv")}


@lru_cache(maxsize=None)
def variants() -> dict[int, dict]:
    return {int(m["record"]): m for m in read_csv("nm-reversal-variants.csv")}


@lru_cache(maxsize=None)
def timing_rows() -> dict[int, dict]:
    """nm-move-timing.csv by anim_file (first row wins)."""
    out: dict[int, dict] = {}
    for row in read_csv("nm-move-timing.csv"):
        if row["anim_file"]:
            out.setdefault(int(row["anim_file"]), row)
    return out


def engine_turn(csv_deg: float) -> float:
    return 360.0 - csv_deg if csv_deg >= 180 else -csv_deg


def timing(fid: int) -> dict | None:
    """Clock, end code and engine end turn the runtime would use (move timing CSV, else engine animations CSV)."""
    row = timing_rows().get(fid)
    if row:
        return {"source": "nm-move-timing.csv", "record": int(row["record_index"]), "role": row["role"],
                "length": int(row["length_half_frames"]), "end_code": int(row["end_code"]),
                "end_turn": engine_turn(float(row["end_angle_deg"] or 0)), "csv_end_angle": float(row["end_angle_deg"] or 0),
                "t3": int(row["window_begin_t3"] or 0), "t4": int(row["window_end_t4"] or 0),
                "t10": int(row["t10_breakaway_frame"]) if row["t10_breakaway_frame"] else None,
                "location": int(row["location_after_t0_low"] or 0)}
    row = engine_rows().get(fid)
    if row:
        return {"source": "nm-engine-animations.csv", "length": int(row["length_updates"]), "end_code": int(row["end_code"]),
                "end_turn": -float(row["end_turn_deg"] or 0), "csv_end_angle": float(row["end_turn_deg"] or 0)}
    return None


@lru_cache(maxsize=None)
def catalog() -> list[dict]:
    return json.loads((REPO / "data/animations/animations.json").read_text())["animations"]


@lru_cache(maxsize=None)
def catalog_by_path() -> dict[str, dict]:
    return {a["path"]: a for a in catalog()}


@lru_cache(maxsize=None)
def file_map() -> dict[int, str]:
    return {e["file"]: e["clipId"] for e in json.loads((REPO / "data/animations/animation-file-map.json").read_text())["animations"]}


def catalog_entry(fid: int) -> dict | None:
    return catalog_by_path().get(glb_index().get(fid, ""))


def catalog_placement(fid: int):
    e = catalog_entry(fid)
    p = (e or {}).get("placement")
    if not p or "translation_m" not in p:
        return None
    return {"translation_m": p["translation_m"], "yaw_degrees": p["yaw_degrees"], "status": p.get("status")}


# ----------------------------------------------------------------------------- rosters

@lru_cache(maxsize=None)
def reference64() -> dict[int, str]:
    """rosterIndex -> id of the 64 reference wrestlers (first costume)."""
    data = json.loads((NM / "_all-wrestlers.json").read_text())["wrestlers"]
    return {w["rosterIndex"]: w["id"] for w in data}


@lru_cache(maxsize=None)
def playable() -> list[dict]:
    """The 23 Production Singles wrestlers (src/data/combat/singlesRoster.ts SINGLES_INVENTORY) and moveset donors."""
    text = (REPO / "src/data/combat/singlesRoster.ts").read_text()
    block = text[text.index("export const SINGLES_INVENTORY"):]
    block = block[:block.index("]);")]
    out = []
    for m in re.finditer(r'\{\s*id:\s*"([^"]+)"[^}]*?\}', block):
        donor = re.search(r'movesetDonor:\s*"([^"]+)"', m.group(0))
        out.append({"id": m.group(1), "moveset": donor.group(1) if donor else m.group(1)})
    return out


@lru_cache(maxsize=None)
def movesets() -> dict[str, dict[int, dict]]:
    """Reference id -> slot -> {master, record} from nm-resolved-movesets.csv (first-costume rows only)."""
    names = reference64()
    out: dict[str, dict[int, dict]] = {}
    for row in read_csv("nm-resolved-movesets.csv"):
        w = int(row["wrestler_id"])
        if w not in names or row["master_id"] in ("", "0"):
            continue
        out.setdefault(names[w], {})[int(row["slot"])] = {"master": int(row["master_id"]),
                                                          "record": int(masters()[int(row["master_id"])]["damage_record"])}
    return out


def master_files(mid: int) -> tuple[int | None, int | None]:
    m = masters()[mid]
    a = int(m["attacker_anim_file"]) if m["attacker_anim_file"] else None
    b = int(m["receiver_anim_file"]) if m["receiver_anim_file"] else None
    return a, b


def weight_class(ref_id: str) -> str:
    for row in read_csv("nm-wrestler-params.csv"):
        if row["name"] and reference64().get(int(row["roster_index"])) == ref_id:
            return row["runtime_weight_class"]
    return "?"


# ----------------------------------------------------------------------------- meshes / Blender specs

ACTOR_C, TARGET_C = (1.0, 0.5, 0.25, 1.0), (0.3, 0.5, 1.0, 1.0)
GHOST_C, ALT_C, RING_C = (0.55, 0.56, 0.6, 1.0), (0.35, 0.8, 0.45, 1.0), (0.85, 0.2, 0.25, 1.0)
VIEWS = {"front": [0.0, 0.25, -1.0], "side": [1.0, 0.2, 0.0], "three_quarter": [1.0, 0.55, 0.45],
         "top": [0.02, 1.0, 0.05], "back_three_quarter": [-1.0, 0.45, -0.6], "corner": [-0.7, 0.5, -0.7]}


def mesh_tris(fid: int) -> np.ndarray:
    return clip(fid)["mesh"]["tris"].astype(np.int32)


def tri_joint(fid: int) -> np.ndarray:
    m = clip(fid)["mesh"]
    return m["jnt"][m["tris"][:, 0], 0].astype(np.int32)


def vert_joint(fid: int) -> np.ndarray:
    return clip(fid)["mesh"]["jnt"][:, 0].astype(np.int32)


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
