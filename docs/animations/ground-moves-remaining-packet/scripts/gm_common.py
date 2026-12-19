"""Shared helpers for the remaining-ground-moves packet (pure Python + numpy; reads the repository, never writes a GLB).

Decoding, file identities, timing, placements, rigid fits and the hand-off model come read-only from
docs/animations/giant159-kc-followup-packet/scripts/common.py (through the continuation-seams packet's cs_common.py,
which adds the BVH sweep spec writer and the contact-sheet builder). This module adds the population of the 71
remaining receivers, the current ground class table and the posture tests.

Conventions (as in every animation packet): metres, +Y up, a clip faces +Z, engine yaw is `rotate()` of
src/game/combat/geometry.ts (x' = x cos + z sin, z' = -x sin + z cos). A placement (t, yaw) puts the receiver's clip
frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw (PairedMoves.prepare, MOVE-SYSTEM 6.2).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PKT = HERE.parent
REPO = HERE.parents[3]
CS = REPO / "docs" / "animations" / "continuation-seams-packet"
GG = REPO / "docs" / "animations" / "ground-grapples-packet"
sys.path.insert(0, str(CS / "scripts"))
import cs_common as cs  # noqa: E402
import numpy as np  # noqa: E402

c = cs.c
J, P, TORSO, LIMBS = c.J, c.P, c.TORSO, cs.LIMBS
KNEEL, STANCE, KNEEL_RISE = 12168, 12519, 12157
POSTURE = {"face_up": 12520, "face_down": 12521, "sitting": 12202, "all_fours": 12227}
HALF_RING = 2.30  # nm-ring-geometry.csv rope planes at +-2.30 m

# move-slots.json nm_categories -> ground class (end, posture) and the ground slot it fills (matRules.ts).
CATEGORY_CLASS = {80: ("head", "face_up"), 134: ("head", "face_up"), 81: ("head", "face_down"),
                  135: ("head", "face_down"), 84: ("feet", "face_up"), 136: ("feet", "face_up"),
                  85: ("feet", "face_down"), 137: ("feet", "face_down"), 88: ("head", "sitting"),
                  89: ("head", "all_fours"), 125: ("feet", "sitting"), 127: ("feet", "all_fours")}
CATEGORY_SLOT = {80: 236, 81: 238, 84: 240, 85: 242, 88: 244, 89: 246, 125: 248, 127: 250,
                 134: 155, 135: 156, 136: 157, 137: 158, 92: 252, 93: 253, 94: 254, 95: 255}
SLOT_CLASS = {236: ("head", "face_up"), 238: ("head", "face_down"), 240: ("feet", "face_up"),
              242: ("feet", "face_down"), 244: ("head", "sitting"), 246: ("head", "all_fours"),
              248: ("feet", "sitting"), 250: ("feet", "all_fours"), 155: ("head", "face_up"),
              156: ("head", "face_down"), 157: ("feet", "face_up"), 158: ("feet", "face_down")}
# matRules.ts groundClassPlacement as integrated (CS-D7, 2026-12-17): class -> (z m, yaw deg) of the receiver in the
# kneeling actor's frame. yaw = 180 when atHead === faceDown.
CLASS = {("head", "face_up"): (1.00, 0.0), ("head", "face_down"): (1.10, 180.0), ("feet", "face_up"): (1.40, 180.0),
         ("feet", "face_down"): (1.40, 0.0), ("head", "sitting"): (0.80, 0.0), ("head", "all_fours"): (1.10, 180.0),
         ("feet", "sitting"): (1.30, 180.0), ("feet", "all_fours"): (1.00, 0.0)}
# Slots 252-255 (nm-slot-map: "No selector found in the match code", move-slots.json "(Not Played)").
NOT_PLAYED = {252: "armbar_reversal", 253: "armbar_double_reversal", 254: "rear_naked_choke",
              255: "rear_naked_choke_reversal"}

GRID = [round(0.05 * k, 2) for k in range(4, 39)]  # 0.20 .. 1.90 m, the CS-packet opener sweep grid
JOINTS3 = 3.0  # a limb within 3 cm of the other body's surface counts as contact (CS packet)


def I(v):  # noqa: E743
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def cls_name(cls) -> str:
    return f"{cls[0]}/{cls[1]}"


def catalog_placement(t, yaw, status) -> dict:
    """Catalog placement object (schema: translation_m, yaw_degrees, rotation_xyzw, status). Never `raw`."""
    return cs.catalog_placement(t, yaw, status)


def placed(fid, f, origin, oyaw, t, yaw):
    """Joints of clip `fid` sample `f` placed at (t, yaw) against an actor frame (origin, oyaw)."""
    return c.place(P(fid, f), np.asarray(origin, float) + c.rot_y(np.asarray(t, float), oyaw), oyaw + yaw)


def last_of(*files) -> int:
    """Last drawn sample of a paired move (PairedMoves completes at length - 1 of the shorter clip)."""
    return min(min(c.timing(f)["length"] - 1, c.timing(f)["played"]) for f in files)


def posture_match(fid: int, f: int = 0) -> dict:
    """Pelvis-relative pose distance (mean joint cm, best yaw) of a sample to every lying loop and the kneel."""
    out = {k: c.yaw_fit(P(v, 0), P(fid, f))[0] for k, v in POSTURE.items()}
    out["kneel"] = c.yaw_fit(P(KNEEL, -1), P(fid, f))[0]
    out["stance"] = c.yaw_fit(P(STANCE, 0), P(fid, f))[0]
    return out


def footprint(files_placed: list, last: int, anchor) -> float:
    """Largest horizontal reach (m) of any joint of the placed bodies from the anchor through sample `last`."""
    a = np.asarray(anchor, float) * [1, 0, 1]
    return float(max(np.linalg.norm((X[:last + 1] - a) * [1, 0, 1], axis=-1).max() for X in files_placed))


def read_json(p):
    return json.loads(Path(p).read_text())


def write_json(p, data):
    c.write_json(Path(p), data)


__all__ = ["c", "cs", "np", "math", "json", "sys", "Path", "J", "P", "TORSO", "LIMBS", "KNEEL", "STANCE",
           "KNEEL_RISE", "POSTURE", "HALF_RING", "CATEGORY_CLASS", "CATEGORY_SLOT", "SLOT_CLASS", "CLASS",
           "NOT_PLAYED", "GRID", "JOINTS3", "I", "cls_name", "catalog_placement", "placed", "last_of",
           "posture_match", "footprint", "read_json", "write_json", "REPO", "PKT", "HERE", "GG", "CS"]
