"""Shared helpers for the continuation-seam / ground-reversal packet (pure Python + numpy; reads the repository, never
writes a GLB). Decoding, file identities, timing, placements and the hand-off model come read-only from
docs/animations/giant159-kc-followup-packet/scripts/common.py; this module adds the seam evaluation, the ground class
table and the Blender specs.

Conventions: metres, +Y up, a clip faces +Z, engine yaw is `rotate()` of src/game/combat/geometry.ts
(x' = x cos + z sin, z' = -x sin + z cos). A placement (t, yaw) puts the receiver's clip frame at actor position +
rotate(t, actorYaw), facing actorYaw + yaw (PairedMoves.prepare, MOVE-SYSTEM 6.2).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
PKT = HERE.parent
REPO = HERE.parents[3]
GP = REPO / "docs" / "animations" / "giant159-kc-followup-packet"
GG = REPO / "docs" / "animations" / "ground-grapples-packet"
sys.path.insert(0, str(GP / "scripts"))
import common as c  # noqa: E402

J, P, TORSO = c.J, c.P, c.TORSO
# Actor limb groups measured against the receiver's surface in every sweep.
LIMBS = [("hand_L", (J("left-hand"), J("left-fingers"))), ("hand_R", (J("right-hand"), J("right-fingers"))),
         ("forearm_L", (J("left-forearm"),)), ("forearm_R", (J("right-forearm"),)),
         ("foot_L", (J("left-foot"),)), ("foot_R", (J("right-foot"),)),
         ("shin_L", (J("left-lower-leg"),)), ("shin_R", (J("right-lower-leg"),))]
KNEEL, STANCE = 12168, 12519
POSTURE = {"face_up": 12520, "face_down": 12521, "sitting": 12202, "all_fours": 12227}
# matRules.ts groundGrappleBaseSlot / groundGrappleSpecialSlot: slot -> (end, posture).
SLOT_CLASS = {236: ("head", "face_up"), 238: ("head", "face_down"), 240: ("feet", "face_up"), 242: ("feet", "face_down"),
              244: ("head", "sitting"), 246: ("head", "all_fours"), 248: ("feet", "sitting"), 250: ("feet", "all_fours"),
              155: ("head", "face_up"), 156: ("head", "face_down"), 157: ("feet", "face_up"), 158: ("feet", "face_down")}
# matRules.ts groundClassPlacement at 8776e8ae: class -> (z m, yaw deg) of the receiver in the kneeling actor's frame.
CLASS_NOW = {("head", "face_up"): (1.00, 0.0), ("head", "face_down"): (1.10, 180.0), ("feet", "face_up"): (1.40, 180.0),
             ("feet", "face_down"): (1.15, 0.0), ("head", "sitting"): (0.55, 0.0), ("head", "all_fours"): (1.10, 180.0),
             ("feet", "sitting"): (1.00, 180.0), ("feet", "all_fours"): (1.00, 0.0)}
HALF_RING = 2.30


def lerp_samples(lo: int, hi: int, n: int) -> list[int]:
    return sorted({int(round(v)) for v in np.linspace(lo, hi, n)})


def placement(fid: int) -> dict | None:
    p = c.placement(fid)
    return None if p is None else {"t": [round(v, 4) for v in p[0]], "yaw": p[1], "status": p[2], "raw": p[3]}


def base(sample_world, first_local, yaw):
    """Body position that puts the next clip's first pelvis on the drawn pelvis (xz), as Mat.continueSameTake does."""
    o = np.asarray(sample_world[0]) - c.rot_y(np.asarray(first_local)[0], yaw)
    o[1] = 0.0
    return o


def catalog_placement(t, yaw, status) -> dict:
    t, yaw = c.rounded(t, yaw)
    t = [float(v) + 0.0 for v in t]  # never -0.0
    return {"translation_m": t, "yaw_degrees": float(yaw) + 0.0, "rotation_xyzw": [float(v) + 0.0 for v in c.quat_xyzw(yaw)],
            "status": status}


def sweep_spec(out: Path, name: str, actor: int, receiver: int, samples: list[int], cands: list[list[float]]) -> None:
    """Grid spec for blender_tool.py sweep. The actor sits at its clip origin; a candidate is the receiver placement
    [yaw, tx, tz]."""
    ta, ja = c.tri_arrays(actor)
    tr, jr = c.tri_arrays(receiver)
    arr = {"trisA": ta, "trisA_joint": ja, "trisR": tr, "trisR_joint": jr}
    for s in samples:
        arr[f"A{s}"] = np.asarray(c.mesh(actor, s), np.float32)
        arr[f"R{s}"] = np.asarray(c.mesh(receiver, s), np.float32)
    np.savez_compressed(out / f"{name}.npz", **arr)
    (out / f"{name}.json").write_text(json.dumps({"samples": samples, "candidates": cands, "groups": LIMBS}))


class Sheet:
    """One contact sheet: render spec (blender_tool.py render) plus row layout (build_sheet.py)."""

    def __init__(self, name: str, title: str, legend: str, size: int = 230):
        self.spec = c.Spec(name, size, size)
        self.name, self.title, self.legend, self.rows, self.n = name, title, legend, [], 0

    def row(self, note: str) -> list:
        cells: list = []
        self.rows.append({"note": note, "cells": cells})
        return cells

    def tile(self, cells: list, caption: str, view: str, bodies: list[tuple], group: str = "") -> None:
        """bodies: (file, sample, origin, yaw, colour, wire) in world coordinates; one camera per row, view and group."""
        self.n += 1
        tid = f"t{self.n:03d}"
        out = [self.spec.body(f"{tid}b{k}", f, s, o, y, col, wire) for k, (f, s, o, y, col, wire) in enumerate(bodies)]
        self.spec.tile(f"r{len(self.rows)}_{view}{group}", tid, view, caption, out)
        cells.append({"id": tid, "caption": caption})

    def write(self, w: Path) -> None:
        self.spec.write(w)
        c.write_json(w / f"layout_{self.name}.json", {"title": self.title, "legend": self.legend, "rows": self.rows})
