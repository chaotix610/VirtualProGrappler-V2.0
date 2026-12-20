"""Shared helpers for the missing 1v1 moves packet, part 1: the recovering attack (slot 217, state 37), the apron attack
into the ring (slot 218, state 31), the walking style (slot 225) and the turnbuckle inside attack from the second rope
(slot 270, state 116). Pure Python + numpy; never writes a GLB or anything outside the packet's work dir and outputs.

Bodies are the canonical skinned roster meshes assets/characters/models/steve_austin.glb and aki_man.glb posed by the
renderer's Form L retarget, and the ring is the shipped ring-standard.glb under the approved RAW is WAR B2 group
wrappers. Both come from the whip-throw / perch-grab packet's wp_common.py (imported, not copied), which itself extends
the chained-counters packet's ct_common.py (source tables, catalog, clip decoder).

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, engine yaw is `rotate()` in
src/game/combat/geometry.ts (x' = x cos + z sin, z' = -x sin + z cos; bearing +Z = 0, +X = 90). A clip played with
root motion puts its joints at start position + rotate(P[f], yaw) (AnimationPlayer.localJoints plus the accumulated
root travel), so clip-frame joint positions are directly "relative to where the move started". In engine (world)
coordinates the mat is y 0.90 m; clip frames have the mat at y 0.
"""
from __future__ import annotations

import math
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
PKT = HERE.parent
REPO = HERE.parents[3]
WP_SCRIPTS = REPO / "docs" / "animations" / "whip-perch-polish-packet" / "scripts"
if str(WP_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(WP_SCRIPTS))
import wp_common as wp  # noqa: E402

ct, rt = wp.ct, wp.rt
r, rot_y, wrap, rel, joint_dist = ct.r, ct.rot_y, ct.wrap, ct.rel, ct.joint_dist
MAT_Y = 0.90
MODELS = wp.MODELS
ACTOR_M, RECEIVER_M = "steve_austin", "aki_man"
FOOT_L, FOOT_R = rt.J("left-foot"), rt.J("right-foot")
SOLE = 0.135          # foot joint height above the sole in the canonical stance (12519 feet at 0.139-0.142 m)

# ------------------------------------------------------------------------------------------------ scope

SLOT_FILES = {
    217: tuple(range(15726, 15737)),              # moves/standing/recovering-attacks, catalog category 69
    218: (16861, 16862, 16863),                   # moves/apron/strikes, category 31
    225: tuple(range(17512, 17524)),              # moves/standing/walking-styles, category 122
    270: (16813, 16814, 16815, 16816, 16817),     # moves/turnbuckle/flying-attacks/second-rope, category 103
}
CONTROLS = {
    219: (16864, 16865),                          # apron attack to outside (live, state 32)
    220: (17302,), 221: (17303,),                 # fixed apron-to-apron strikes (category 112, state 33)
}
STATE_OF_SLOT = {217: 37, 218: 31, 219: 32, 220: 33, 221: 33, 270: 116}
GETUP_FIRST = {"face up (12153)": 12153, "face down (12158)": 12158, "sitting (12220)": 12220,
               "sitting face down (12245)": 12245}
KNEEL_RISE, STANCE, CYCLE_STANCE, APRON_STANCE, PERCH = 12157, 12519, 11737, 11745, 12092
LYING_FACE_UP, LYING_FACE_DOWN = 12520, 12521
# In-match forward walk cycles, one per movement style (nm-engine-animations.csv "Walk forward; movement style n").
MATCH_WALKS = {0: 11752, 1: 11758, 2: 11764, 3: 11770, 4: 11776, 5: 11782, 6: 11788}
MATCH_RUN = 11839

# Ring (nm-ring-geometry.csv / src/data/combat/movement.ts): rope planes +-2.30 m, apron box 2.35-2.95 m -> the apron
# track radial (235 + 295) / 2 = 2.65 m and limit 2.08 - 0.30 = 1.78 m; corners (+-2.30, +-2.30); the in-corner
# standing radius used by Turnbuckle.climb is 56.6 cm (nm-ring-geometry "in-corner radius 43.8 / 56.6 / 73.5 / 127.3").
ROPE = 2.30
APRON_RADIAL, APRON_LIMIT = 2.65, 1.78
CORNER_STAND = 0.566
CORNER_RADII = (0.438, 0.566, 0.735, 1.273)

# Engine hit test (src/game/combat/strikeGeometry.ts jointStrikeConnects): strike joints (1-based) against target joints
# 1 (pelvis) and 5 (head) with per-model radii, using geometry.ts distance() -- horizontal (XZ) only, so each test is a
# vertical cylinder; a strike joint below the target's lowest joint or more than 1.80 m above it is skipped.
TARGET_JOINTS = (1, 5)


def corner_point(c: int = 0) -> np.ndarray:
    return wp.corner_point(c)


def corner_outward(c: int = 0) -> float:
    """Engine bearing (degrees) of the corner's outward diagonal."""
    p = corner_point(c)
    return math.degrees(math.atan2(p[0], p[1]))


# ------------------------------------------------------------------------------------------------ source rows

@lru_cache(maxsize=None)
def attacker_rows() -> dict[int, dict]:
    """nm-move-timing.csv attacker rows by animation file. Solo strikes and dives have no receiver clip: the master
    and timing tables list the next file in the receiver column, so only the attacker row is meaningful."""
    out = {}
    for row in ct.read_csv("nm-move-timing.csv"):
        if row["role"] == "attacker" and row["anim_file"]:
            out[int(row["anim_file"])] = row
    return out


def timing(fid: int) -> dict:
    row = attacker_rows()[fid]
    raw = bytes.fromhex(row["toki1_hex"])
    n = lambda k: int(row[k]) if row[k] not in ("", None) else None  # noqa: E731
    return {"record": int(row["record_index"]), "length": n("length_half_frames"), "end_code": n("end_code"),
            "end_state_note": row["end_state_if_record_lets_it_pick"], "csv_end_angle": float(row["end_angle_deg"] or 0),
            "end_turn": ct.engine_turn(float(row["end_angle_deg"] or 0)), "repeat": n("repeat_flag"),
            "location": n("location_after_t0_low"), "t3": n("window_begin_t3"), "t4": n("window_end_t4"),
            "window": [n("window_begin_effective"), n("window_end_effective")], "t11": raw[11], "t12": raw[12],
            "t17": n("t17_ground_hold_interrupt_frame")}


def record(rid: int) -> dict:
    return ct.records()[rid]


def strike_points(rid: int) -> list[int]:
    """The record's strike joints (1-based: attack_with_joint, connect_point_1, connect_point_2)."""
    rec = record(rid)
    return [int(rec[k]) for k in ("attack_with_joint", "connect_point_1", "connect_point_2")]


@lru_cache(maxsize=None)
def masters_by_record() -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    for mid, m in ct.masters().items():
        out.setdefault(int(m["damage_record"]), []).append(mid)
    return out


def catalog_id(fid: int) -> str | None:
    e = ct.catalog_entry(fid)
    return e["id"] if e else None


def name(fid: int) -> str:
    e = ct.catalog_entry(fid)
    return e["name"] if e else f"file {fid}"


@lru_cache(maxsize=None)
def roster_use(slot: int) -> dict[int, list[str]]:
    """Master -> reference wrestler ids (first costume) holding it in `slot` (nm-resolved-movesets.csv)."""
    out: dict[int, list[str]] = {}
    for ref, slots in ct.movesets().items():
        hit = slots.get(slot)
        if hit:
            out.setdefault(hit["master"], []).append(ref)
    return out


@lru_cache(maxsize=None)
def singles_use(slot: int) -> dict[int, list[str]]:
    """Master -> Production Singles ids (moveset donors resolved) holding it in `slot`."""
    out: dict[int, list[str]] = {}
    sets = ct.movesets()
    for w in ct.playable():
        hit = sets.get(w["moveset"], {}).get(slot)
        if hit:
            out.setdefault(hit["master"], []).append(w["id"])
    return out


# ------------------------------------------------------------------------------------------------ poses

def P(fid: int, f: int | None = None) -> np.ndarray:
    return ct.P(fid, f)


def samples(fid: int) -> int:
    return ct.samples(fid)


def played(fid: int, f: int, root_motion: bool = True) -> np.ndarray:
    """Joints relative to the body position (m), as AnimationPlayer.localJoints draws them: with root motion the
    pelvis keeps the first sample's horizontal offset; without it the authored pose is drawn as is."""
    p = P(fid, f).copy()
    if root_motion:
        d = p[0] - P(fid, 0)[0]
        p[:, 0] -= d[0]
        p[:, 2] -= d[2]
    return p


def seam(a: np.ndarray, b: np.ndarray) -> dict:
    """Pose step between two body-frame poses: rigid (as played, same body yaw) and pose-only (pelvis-aligned, best
    yaw). Mean / max joint cm."""
    rigid = float(np.linalg.norm(a - b, axis=1).mean() * 100)
    rmax = float(np.linalg.norm(a - b, axis=1).max() * 100)
    pose, yaw = ct.yaw_fit(a, b)
    dy = float((b[0, 1] - a[0, 1]) * 100)
    return {"rigid_cm": round(rigid, 1), "rigid_max_cm": round(rmax, 1), "pose_cm": round(pose, 1),
            "pose_yaw": round(yaw, 1), "pelvis_dy_cm": round(dy, 1)}


def facing(p: np.ndarray) -> float:
    return ct.facing(p)


def plain(o):
    """numpy scalars/arrays -> JSON types."""
    if isinstance(o, dict):
        return {str(k): plain(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [plain(v) for v in o]
    if isinstance(o, np.ndarray):
        return plain(o.tolist())
    if isinstance(o, np.bool_):
        return bool(o)
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.floating):
        return float(o)
    return o


def write_json(path, data) -> None:
    wp.write_json(Path(path), plain(data))


def read_json(path):
    return wp.read_json(Path(path))
