"""Shared helpers for the giant-159 / kick-catch follow-up packet (pure Python + numpy; reads the repository, never
writes a GLB).

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` of
src/game/combat/geometry.ts (x' = x cos + z sin, z' = -x sin + z cos). A placement (t, yaw) puts the receiver's clip
frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw (PairedMoves.prepare, MOVE-SYSTEM §6.2).

Runtime hand-off model (src/game/combat/animation.ts, pairedMoves.ts, mat.ts, reversals.ts): while a clip plays with
root motion, the drawn joints are origin + rotate(joints[f], yaw), where the origin is the body position when the clip
started; the body position itself advances by the root's horizontal travel. When the next clip starts on the same
member (link, counter link, hold/pin continuation, t9 swap) that member keeps its body position (origin +
rotate(root[f] - root[0], yaw), xz only) and turns by the finished clip's endTurn (not at a swap), and the other
member is re-placed against it by the next receiver placement. Each sample index is min(frame, played half-frames).
"""
from __future__ import annotations

import csv
import json
import math
import re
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
TORSO = (0, 1, 2, 3, 4)
GIANT = 0x1000

# Shared pre-move pairs (catalog placements, all `likely`).
FRONT_LOCKUP = {"actor": 11905, "receiver": 11906, "t": [0.0, 0.0, 0.74], "yaw": 180.0}
BACK_LOCKUP = {"actor": 11909, "receiver": 11910, "t": [0.0, 0.0, 0.70], "yaw": 0.0}
APRON_TO_RING_LOCKUP = {"actor": 11925, "receiver": 11926, "t": [0.0, 0.0, 0.85], "yaw": 180.0}
CATCH = {"actor": 11888, "receiver": 11889, "t": [-0.03, 0.0, 1.08], "yaw": 191.0}
CATCH_PATHS = {11888: "shared/guarding/catching-a-kick.glb", 11889: "shared/guarding/kick-caught-by-the-actor.glb"}
FAMILY_A = ([-0.03, 0.0, 1.08], 191.0)


# ----------------------------------------------------------------------------- files, clips, timing

def read_csv(name: str) -> list[dict]:
    with open(NM / name, newline="") as fh:
        return list(csv.DictReader(fh))


@lru_cache(maxsize=None)
def catalog() -> list[dict]:
    return json.loads((REPO / "data/animations/animations.json").read_text())["animations"]


@lru_cache(maxsize=None)
def records() -> dict[int, dict]:
    return {int(r["record_index"]): r for r in read_csv("nm-move-data.csv")}


@lru_cache(maxsize=None)
def file_entries() -> dict[int, dict]:
    """Engine file id -> catalog entry, exactly as src/data/combat/animations.ts identifies them: the explicit
    animation-file-map.json rows, then every catalog `moves` use (actor -> record attacker file, target -> receiver)."""
    by_id = {a["id"]: a for a in catalog()}
    out = {int(e["file"]): by_id[e["clipId"]]
           for e in json.loads((REPO / "data/animations/animation-file-map.json").read_text())["animations"]}
    for a in catalog():
        for use in a.get("moves") or []:
            rec = records()[int(use["record"])]
            f = int(rec["attacker_anim_file"] if use["role"] == "actor" else rec["receiver_anim_file"])
            out.setdefault(f, a)
    for f, p in CATCH_PATHS.items():
        out.setdefault(f, next(a for a in catalog() if a["path"] == p))
    return out


def entry(fid: int) -> dict:
    return file_entries()[fid]


def placement(fid: int):
    """Catalog receiver placement as (t, yaw, status, has_raw) or None."""
    p = entry(fid).get("placement")
    if not p:
        return None
    return [float(v) for v in p["translation_m"]], float(p["yaw_degrees"]), p["status"], "raw" in p


_CLIPS: dict = {}


def clip(fid: int) -> dict:
    if fid not in _CLIPS:
        _CLIPS[fid] = rt.decode_clip(entry(fid)["path"])
    return _CLIPS[fid]


def P(fid: int, f: int | None = None) -> np.ndarray:
    """World joints [samples, 19, 3] in the clip frame, or one sample (clamped; negative counts from the end)."""
    c = clip(fid)["P"]
    if f is None:
        return c
    if f < 0:
        f += len(c)
    return c[max(0, min(f, len(c) - 1))]


def mesh(fid: int, f: int) -> np.ndarray:
    c = clip(fid)
    return rt.clip_mesh(c, max(0, min(f, c["samples"] - 1)))


@lru_cache(maxsize=None)
def timing_rows() -> dict[int, dict]:
    return {int(t["anim_file"]): t for t in read_csv("nm-move-timing.csv")}


# UNVERIFIED fallbacks of src/data/combat/animations.ts for the clips used here (length, endCode, endTurn).
FALLBACK_TIMING = {11905: (30, 0, 0.0), 11906: (30, 0, 0.0), 11909: (30, 0, 0.0), 11910: (30, 0, 0.0),
                   11925: (30, 0, 0.0), 11926: (30, 0, 0.0), 11888: (14, 0, 0.0), 11889: (14, 0, 0.0)}


def timing(fid: int) -> dict:
    """length (CSV half-frames), endCode, endTurn (engine yaw: -angle, or 360-angle when angle >= 180, timing.ts),
    t9 (effective reversal frame) and the played half-frames of the GLB."""
    played = clip(fid)["samples"] - 1
    t = timing_rows().get(fid)
    if t is None:
        length, code, turn = FALLBACK_TIMING[fid]
        return {"length": length, "endCode": code, "endTurn": turn, "t9": None, "played": played, "source": "fallback"}
    a = float(t["end_angle_deg"])
    return {"length": int(t["length_half_frames"]), "endCode": int(t["end_code"]),
            "endTurn": 360.0 - a if a >= 180 else -a, "t9": int(t["t9_reversal_frame_effective"]), "played": played,
            "source": "move-csv"}


def last_frame(fid: int) -> int:
    """The last drawn sample of a paired move: PairedMoves completes once fewer than two updates remain, i.e. at
    frame length - 1, sampled at min(frame, played half-frames)."""
    t = timing(fid)
    return min(t["length"] - 1, t["played"])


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


def world_dist(a, b) -> float:
    """World mean joint distance (cm): location + posture + facing, the seam as drawn."""
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def yaw_fit(a, b) -> tuple[float, float]:
    """Pelvis-relative posture distance (mean joint cm) after the best yaw; returns (cm, yaw)."""
    E, T = rel(a), rel(b)
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def rigid_fit(src, dst) -> tuple[float, list[float], float]:
    """Best yaw + horizontal translation mapping joints src onto dst: (yaw, [tx, 0, tz], residual cm)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    cs, cd = S.mean(0), D.mean(0)
    s, d = S - cs, D - cd
    num = float((d[:, 0] * s[:, 2] - d[:, 2] * s[:, 0]).sum())
    den = float((d[:, 0] * s[:, 0] + d[:, 2] * s[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    t = cd - rot_y(cs, yaw)
    t[1] = 0.0
    return yaw, [float(t[0]), 0.0, float(t[2])], world_dist(place(S, t, yaw), D)


def handoff(prev_file: int, frame: int, origin, yaw: float, turn: float):
    """Body (position, yaw) a member keeps when its next clip starts: origin + rotate(root[f] - root[0]) (xz) and the
    finished clip's turn. `origin`/`yaw` are the previous clip's frame in the world."""
    Pp = P(prev_file)
    d = Pp[min(frame, len(Pp) - 1), 0] - Pp[0, 0]
    d = np.array([d[0], 0.0, d[2]])
    return np.asarray(origin, float) + rot_y(d, yaw), yaw + turn


def to_frame(world, origin, yaw):
    """World points into the frame (origin, yaw)."""
    return rot_y(np.asarray(world, float) - np.asarray(origin, float), -yaw)


def continuity_placement(receiver_file: int, receiver_world, actor_origin, actor_yaw):
    """Receiver placement that starts receiver_file sample 0 where the previous pose left the member (rigid fit in
    the actor's start frame). Returns (t, yaw, residual cm)."""
    yaw, t, res = rigid_fit(P(receiver_file, 0), to_frame(receiver_world, actor_origin, actor_yaw))
    return t, wrap(yaw), res


def norm_yaw(yaw: float) -> float:
    """Yaw in (-180, 180] (the catalog writes a facing pair as 180, never -180)."""
    w = wrap(float(yaw))
    return 180.0 if w <= -180.0 else w


def rounded(t, yaw):
    """Catalog rounding: 0.01 m and 0.5 deg, yaw in (-180, 180]."""
    return [round(float(t[0]), 2), 0.0, round(float(t[2]), 2)], norm_yaw(round(float(yaw) * 2) / 2)


def quat_xyzw(yaw: float) -> list[float]:
    h = math.radians(yaw) / 2
    return [0, round(math.sin(h), 6), 0, round(math.cos(h), 6)]


def r(x, n=2):
    if isinstance(x, dict):
        return {k: r(v, n) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if x is None or isinstance(x, (bool, str)):
        return x
    if isinstance(x, (int, np.integer)):
        return int(x)
    return round(float(x), n)


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=False) + "\n")


def read_json(path: Path):
    return json.loads(Path(path).read_text())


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
def resolved_slots() -> dict[str, dict[int, tuple[int, int, str]]]:
    """Reference wrestler id -> slot -> (master, record, filled_by), from its first costume (the kick-catch packet
    found no costume differences in these slots)."""
    costume = {w["costumeIndices"][0]: w["id"] for w in wrestlers()}
    out: dict[str, dict[int, tuple[int, int, str]]] = {w["id"]: {} for w in wrestlers()}
    for row in read_csv("nm-resolved-movesets.csv"):
        wid = costume.get(int(row["wrestler_id"]))
        if wid is not None:
            out[wid][int(row["slot"])] = (int(row["master_id"]), int(row["damage_record"]), row["filled_by"])
    return out


@lru_cache(maxsize=None)
def masters() -> dict[int, dict]:
    return {int(m["master_id"]): m for m in read_csv("nm-master-moves.csv")}


# ----------------------------------------------------------------------------- Blender specs

ACTOR_C, RECEIVER_C = (0.25, 0.45, 1.0, 1.0), (1.0, 0.45, 0.3, 1.0)
GHOST_A, GHOST_R = (0.05, 0.15, 0.55, 1.0), (0.6, 0.1, 0.05, 1.0)
GREEN = (0.2, 0.75, 0.35, 1.0)
VIEWS = {"front": [0.0, 0.25, -1.0], "side": [1.0, 0.2, 0.0], "three_quarter": [1.0, 0.55, 0.45],
         "top": [0.02, 1.0, 0.05], "back_three_quarter": [-1.0, 0.45, -0.6]}


def tri_arrays(fid: int):
    m = clip(fid)["mesh"]
    return m["tris"].astype(np.int32), m["jnt"][m["tris"][:, 0], 0].astype(np.int32)


class Spec:
    """Render/overlap spec for blender_tool.py: one npz of float32 vertex arrays + int32 triangle arrays (with a
    per-triangle joint label array `<tris>_joint`), and a JSON tile list. Bodies are metres, engine axes.
    Every body is the clip GLB's own reference mesh (Steve Austin)."""

    def __init__(self, sheet: str, width=300, height=300):
        self.sheet, self.arrays, self.tiles, self.size = sheet, {}, [], (width, height)

    def tris(self, fid: int) -> str:
        k = f"tris{fid}"
        if k not in self.arrays:
            self.arrays[k], self.arrays[k + "_joint"] = tri_arrays(fid)
        return k

    def body(self, key: str, fid: int, f: int, t=(0, 0, 0), yaw=0.0, color=ACTOR_C, wire=False) -> dict:
        self.arrays[key] = np.asarray(place(mesh(fid, f), t, yaw), np.float32)
        return {"key": key, "tris": self.tris(fid), "color": list(color), "wire": wire, "file": fid, "sample": int(f)}

    def tile(self, group: str, tid: str, view: str, title: str, bodies: list[dict]) -> None:
        self.tiles.append({"id": tid, "group": group, "view": view, "view_dir": VIEWS[view], "title": title,
                           "bodies": bodies})

    def write(self, out: Path) -> None:
        np.savez_compressed(out / f"spec_{self.sheet}.npz", **self.arrays)
        (out / f"spec_{self.sheet}.json").write_text(json.dumps(
            {"sheet": self.sheet, "width": self.size[0], "height": self.size[1], "pad": 0.2, "mat_margin": 0.3,
             "tiles": self.tiles}, indent=1))


def write_sweep_spec(out: Path, name: str, actor_file: int, receiver_file: int, samples: list[int],
                     candidates: list[list[float]], actor_t=(0, 0, 0), actor_yaw=0.0) -> None:
    """Grid spec for blender_tool.py sweep: actor meshes A<s> (placed at actor_t/actor_yaw), unplaced receiver
    meshes R<s>, and candidates [yaw, tx, tz] of the receiver placement relative to the actor frame."""
    ta, ja = tri_arrays(actor_file)
    tr_, jr = tri_arrays(receiver_file)
    arr = {"trisA": ta, "trisA_joint": ja, "trisR": tr_, "trisR_joint": jr}
    for s in samples:
        arr[f"A{s}"] = np.asarray(place(mesh(actor_file, s), actor_t, actor_yaw), np.float32)
        arr[f"R{s}"] = np.asarray(mesh(receiver_file, s), np.float32)
    np.savez_compressed(out / f"{name}.npz", **arr)
    (out / f"{name}.json").write_text(json.dumps({"samples": samples, "candidates": candidates,
                                                  "actor_t": list(actor_t), "actor_yaw": actor_yaw}))
