"""Shared helpers for the running-grapple packet (state 80 step 8 attempt, slots 104/105, the 20 running-grapple
families in moves/running/running-grapple/ and the shared attempt 11904). Pure Python + numpy; never writes a GLB or
anything outside the packet's work dir and its outputs.

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` in
src/game/combat/geometry.ts (a right-handed turn about +Y: x' = x cos + z sin, z' = -x sin + z cos). A placement
(t, yaw) puts the receiver's clip frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw
(PairedMoves.prepare / pairedReceiverTransform). The CSV `end_angle_deg` column has the opposite sign to engine yaw
(src/data/combat/timing.ts: endTurn = csv >= 180 ? 360 - csv : -csv).

The GLB decoder is docs/characters/skinned-renderer-rig-packet/scripts/rig_tools.py (the same forward kinematics as
src/data/combat/clips.ts). The geometry helpers, Spec class and roster readers are adapted from the chained-counters
packet's ct_common.py, which adapted them from the pick-up / step-over packet.
"""
from __future__ import annotations

import csv
import hashlib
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
JOINTS = rt.joints()
PELVIS, UPPER, NECK, HEAD = 0, J("upper-body"), J("neck"), J("head")
L_HAND, R_HAND = J("left-hand"), J("right-hand")
TORSO = (0, J("lower-abdomen"), UPPER, NECK, HEAD)
HANDS = tuple(i for i, n in enumerate(JOINTS) if "hand" in n or "finger" in n)
GRAB_HANDS = (L_HAND, R_HAND)          # src/game/combat/frontLockup.ts GRAB_HANDS [8, 16]
GRAB_BODY = (PELVIS, UPPER, HEAD)      # GRAB_BODY_JOINTS [0, 2, 4]
GRAB_PELVIS_CAP_M = 0.96               # GRAB_PELVIS_CAP 96 cm
BODY_RADIUS_M = 0.33                   # src/game/combat/collision.ts BODY_RADIUS 33 (checked by facts.py)

RG_DIR = "moves/running/running-grapple/"
ATTEMPT_FILE = 11904                   # shared/running/running-grapple/grapple-attempt-kind-4.glb
STANCE = 12519
RUN_CYCLES = {"styles 0-3": 11839, "style 4": 11840, "style 5": 11841, "style 6": 11842}
KNEEL_RISE = 12157
BLOCK_FILES = (11877, 11878)           # state 107 block kinds 2 / 1
COUNTER_PAIR = (11858, 11859)          # 108/109 shared counter playback at HEAD


def lying_pose_file(code: int) -> int | None:
    """src/data/combat/strikeClips.ts: damage lying poses 20-43 are 12877-12900; 44-47 the canonical 49 loops."""
    if 20 <= code <= 43:
        return 12857 + code
    return {44: 12202, 45: 12227, 46: 12520, 47: 12521}.get(code)


def end_pose_file(code: int) -> int | None:
    """Lying codes compare with their state-49 pose; standing codes with stance 12519; code 2 with the kneel rise."""
    if 20 <= code <= 47:
        return lying_pose_file(code)
    if code == 2:
        return KNEEL_RISE
    if code in (0, 1, 13, 49):
        return STANCE
    return None


# ---------------------------------------------------------------- ring (nm-ring-geometry.csv, metres)
ROPE = 2.30
ROPE_Y = (0.90, 2.20)
MAT_Y = 0.90
POST = 2.80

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
    return {"index": index, "missing": missing, "duplicates": dups, "count": len(index) + len(missing)}


def glb_index() -> dict[int, str]:
    return glb_census()["index"]


@lru_cache(maxsize=None)
def path_index() -> dict[str, int]:
    return {v: k for k, v in glb_index().items()}


def embedded_ids(rel: str) -> dict:
    """Both embedded identities: asset.extras.animation_file and animations[0].extras.file (+ its path field)."""
    g = glb_json_head(ANIM / rel)
    anims = g.get("animations", [])
    ex = (anims[0].get("extras") or {}) if anims else {}
    return {"asset": (g.get("asset", {}).get("extras") or {}).get("animation_file"), "animation": ex.get("file"),
            "animation_path": ex.get("path"), "played_half_frames": ex.get("played_half_frames"),
            "keyframes": ex.get("keyframes"), "samples_per_second": ex.get("samples_per_second"),
            "mesh": (g.get("asset", {}).get("extras") or {}).get("mesh")}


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


def content_hash(fid: int) -> str:
    """Identity of the decoded joint samples (0.1 mm), used to group byte-different but identical clips."""
    return hashlib.sha1(np.round(P(fid), 4).tobytes()).hexdigest()[:12]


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


def yaw_fit(end, target) -> tuple[float, float]:
    """Pelvis-relative pose distance (mean joint cm) after the best yaw about +Y; returns (cm, yaw) with
    rot_y(rel(target), yaw) ~ rel(end)."""
    E, T = rel(end), rel(target)
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def joint_dist(a, b) -> float:
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def pose_cm(a, b) -> float:
    return joint_dist(rel(a), rel(b))


def horiz(v) -> float:
    return float(math.hypot(v[0], v[2]))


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
def timing_rows_by_record() -> dict[int, dict[str, dict]]:
    out: dict[int, dict[str, dict]] = {}
    for row in read_csv("nm-move-timing.csv"):
        out.setdefault(int(row["record_index"]), {})[row["role"]] = row
    return out


def engine_turn(csv_deg: float) -> float:
    return 360.0 - csv_deg if csv_deg >= 180 else -csv_deg


def timing_of(record: int, role: str) -> dict | None:
    row = timing_rows_by_record().get(record, {}).get(role)
    if not row:
        return None
    num = lambda k: int(row[k]) if row.get(k) not in (None, "") else None  # noqa: E731
    return {"record": record, "role": role, "file": int(row["anim_file"]), "length": int(row["length_half_frames"]),
            "end_code": int(row["end_code"]), "end_state": row["end_state_if_record_lets_it_pick"],
            "csv_end_angle": float(row["end_angle_deg"] or 0), "end_turn": engine_turn(float(row["end_angle_deg"] or 0)),
            "location": num("location_after_t0_low"), "t3": num("window_begin_t3"), "t4": num("window_end_t4"),
            "window_effective": [num("window_begin_effective"), num("window_end_effective")],
            "t7": num("t7_reversal_begin"), "t8": num("t8_first_vulnerable"), "t9": num("t9_reversal_frame"),
            "t9_effective": num("t9_reversal_frame_effective"), "t10": num("t10_breakaway_frame"),
            "t16": num("t16_location_switch_or_table_break_frame")}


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


# ----------------------------------------------------------------------------- rosters

@lru_cache(maxsize=None)
def reference64() -> dict[int, str]:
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


@lru_cache(maxsize=None)
def wrestler_params() -> dict[str, dict]:
    out = {}
    for row in read_csv("nm-wrestler-params.csv"):
        rid = reference64().get(int(row["roster_index"]))
        if rid:
            out[rid] = row
    return out


# ----------------------------------------------------------------------------- the 20 families

@lru_cache(maxsize=None)
def families() -> list[dict]:
    """Every running-grapple family: master M (`--K`, the attempt), M+2 (`-1A`, the connect pair) and M+4 (`-2A`)."""
    out = []
    for mid, m in sorted(masters().items()):
        rec = int(m["damage_record"])
        key = records()[rec]["aki_key"]
        if not key.endswith("--K") or not key.startswith("N40"):
            continue
        rows = {}
        for role, off in (("start", 0), ("connect", 2), ("alternate", 4)):
            mm = masters()[mid + off]
            rr = int(mm["damage_record"])
            a, b = master_files(mid + off)
            rows[role] = {"master": mid + off, "record": rr, "key": records()[rr]["aki_key"], "actor": a, "receiver_field": b}
        out.append({"master": mid, "name": records()[rec]["name"], "family_base": int(m["family_base"]), **rows})
    return out


def file_role(fid: int) -> str:
    return (catalog_entry(fid) or {}).get("role") or "shared"


# ----------------------------------------------------------------------------- meshes / Blender specs

ACTOR_C, TARGET_C = (1.0, 0.5, 0.25, 1.0), (0.3, 0.5, 1.0, 1.0)
GHOST_C, ALT_C, RING_C = (0.55, 0.56, 0.6, 1.0), (0.35, 0.8, 0.45, 1.0), (0.85, 0.2, 0.25, 1.0)
VIEWS = {"front": [0.0, 0.25, -1.0], "side": [1.0, 0.2, 0.0], "three_quarter": [1.0, 0.55, 0.45],
         "top": [0.02, 1.0, 0.05], "back_three_quarter": [-1.0, 0.45, -0.6], "left_side": [-1.0, 0.25, 0.1]}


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
