"""Shared helpers for the running-grapple promotion packet: skinned character meshes (steve_austin.glb, aki_man.glb)
posed by each clip, per-part convex hulls, and the penetration / gap measures the promotion rule uses.

Reuses the running-grapple packet's rg_common.py unchanged (clip decoder, source tables, families, geometry and the
render Spec) and the skinned-renderer rig packet's rig_tools.py (Form L posing, the same transform the runtime
CombatCharacterRig applies; rig packet section 4.3). Pure Python + numpy; writes only into the packet's work dir.

Conventions (as rg_common): metres, +Y up, a clip faces +Z, engine yaw rot_y. A placement (t, yaw) puts the receiver's
clip frame at actor + rotate(t, actorYaw), facing actorYaw + yaw.

Character posing. Form L: pelvis at the clip's world pelvis P(0) and rotation Q(0) * B(0); every other joint takes the
clip's local channels through the model's bind rotations B (rig packet 4.3). The 19 joint positions equal the clip's
P to 0.2 micrometres (rig packet 4.5), so every contact measured here is on the same skeleton the engine simulates,
with the real character surface around it. Both models are rigid (one joint per vertex), so each body part is a rigid
piece of mesh.

Penetration. The character meshes are open (non-manifold) low-poly parts, so an inside test by ray parity is not
reliable. Each part is replaced by its convex hull (computed once by Blender's bmesh.ops.convex_hull in bind space,
blender_promo.py hulls) and moved rigidly with its joint. A surface sample of one body is inside a part of the other
when it is behind every hull face plane; its depth is the distance to the nearest face plane (exact for a convex
body). Samples are the mesh vertices plus a barycentric grid on every triangle with at most SAMPLE_M spacing, so a
limb crossing a torso is seen even when no vertex lies inside. depth(a, b) for an actor part a and a receiver part b
is the deeper of the two directions. The hull fills small concavities, so depths are slight over-estimates.
"""
from __future__ import annotations

import json
import math
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PKT = HERE.parent
REPO = HERE.parents[3]
OLD = REPO / "docs" / "animations" / "running-grapple-packet" / "scripts"
sys.path.insert(0, str(OLD))
import rg_common as c  # noqa: E402
import numpy as np  # noqa: E402

rt = c.rt
MODELS = ("steve_austin", "aki_man")
SAMPLE_M = 0.03

# ----------------------------------------------------------------------------- regions
REGION_OF = {0: "torso", 1: "torso", 2: "torso", 3: "head", 4: "head",
             5: "leg", 6: "leg", 12: "leg", 13: "leg", 7: "foot", 14: "foot",
             8: "hand", 9: "hand", 16: "hand", 17: "hand", 10: "arm", 11: "arm", 15: "arm", 18: "arm"}
REGIONS = ("head", "torso", "arm", "hand", "leg", "foot")
CORE = {"head", "torso"}
LIMB = {"arm", "hand", "leg", "foot"}


def pair_class(a: str, b: str) -> str:
    if a in CORE and b in CORE:
        return "core_core"
    if a in CORE or b in CORE:
        return "limb_core"
    return "limb_limb"


CLASSES = ("core_core", "limb_core", "limb_limb")
REGION_IDX = {r: i for i, r in enumerate(REGIONS)}
JOINT_REGION = np.array([REGION_IDX[REGION_OF[j]] for j in range(19)])
CLASS_OF = np.array([[CLASSES.index(pair_class(a, b)) for b in REGIONS] for a in REGIONS])


# ----------------------------------------------------------------------------- character posing (Form L)

class Character:
    def __init__(self, name: str):
        self.name = name
        m = rt.Model(rt.MODELS / f"{name}.glb")
        self.m = m
        self.B, self.S, self.W, self.parents = m.bind_rotations(), m.rest_scales(), m.wrapper(0.01), rt.parents()
        self.tris = m.tris.astype(np.int64)
        self.vbone = m.vbone.astype(np.int64)
        self.tri_joint = self.vbone[self.tris[:, 0]]
        self._samples()

    def pose(self, fid: int, f: int) -> np.ndarray:
        """Skinned vertices (metres, the clip's own frame: root at origin, yaw 0) at sample f of clip fid."""
        cl = c.clip(fid)
        f = max(0, min(f, cl["samples"] - 1))
        B, S = self.B, self.S
        local = {0: (cl["P"][f, 0] / 0.01, rt.qmul(cl["Q"][f, 0], B[0]))}
        for j in range(1, 19):
            p = self.parents[j]
            local[j] = (rt.qrot(rt.qconj(B[p]), cl["t"][f, j]) / 0.01 / S[p],
                        rt.qmul(rt.qmul(rt.qconj(B[p]), cl["q"][f, j]), B[j]))
        jw = self.m.pose_world(local, self.W)
        return self.m.skin(jw)

    def joint_check(self, fid: int, f: int) -> float:
        """max |Form L joint - clip joint| (cm) at one sample: the posing self-check reported in analysis.json."""
        cl = c.clip(fid)
        B, S = self.B, self.S
        local = {0: (cl["P"][f, 0] / 0.01, rt.qmul(cl["Q"][f, 0], B[0]))}
        for j in range(1, 19):
            p = self.parents[j]
            local[j] = (rt.qrot(rt.qconj(B[p]), cl["t"][f, j]) / 0.01 / S[p],
                        rt.qmul(rt.qmul(rt.qconj(B[p]), cl["q"][f, j]), B[j]))
        jw = self.m.pose_world(local, self.W)
        return float(np.abs(jw[:, :3, 3] - cl["P"][f]).max() * 100)

    def _samples(self) -> None:
        """Barycentric surface samples (vertex index triples and weights), spacing <= SAMPLE_M at the rest pose."""
        V = self.m.skin_rest() * (0.01 / self.m.root_scale())
        idx, wts, joint = [], [], []
        for t, (a, b, d) in enumerate(self.tris):
            e = max(np.linalg.norm(V[a] - V[b]), np.linalg.norm(V[b] - V[d]), np.linalg.norm(V[d] - V[a]))
            n = max(1, int(math.ceil(e / SAMPLE_M)))
            for i in range(n + 1):
                for k in range(n + 1 - i):
                    idx.append((a, b, d))
                    wts.append((i / n, k / n, 1 - i / n - k / n))
                    joint.append(self.tri_joint[t])
        idx, wts = np.array(idx), np.array(wts)
        key = np.round(np.einsum("nk,nkd->nd", wts, V[idx]), 5)
        _, keep = np.unique(np.concatenate([key, np.array(joint)[:, None]], 1), axis=0, return_index=True)
        keep = np.sort(keep)
        self.s_idx, self.s_w, self.s_joint = idx[keep], wts[keep], np.array(joint)[keep]
        self.s_region = JOINT_REGION[self.s_joint]

    def samples_of(self, verts: np.ndarray) -> np.ndarray:
        return np.einsum("nk,nkd->nd", self.s_w, verts[self.s_idx])


@lru_cache(maxsize=None)
def character(name: str) -> Character:
    return Character(name)


# ----------------------------------------------------------------------------- hulls

_HULLS: dict = {}


def load_hulls(path: Path) -> None:
    """blender_promo.py hulls output: per model and joint, the hull's vertex indices (into the model's vertices) and
    triangular faces (indices into that list), outward wound."""
    data = json.loads(Path(path).read_text())
    for name, parts in data["models"].items():
        _HULLS[name] = {int(j): (np.array(p["verts"], np.int64), np.array(p["faces"], np.int64)) for j, p in parts.items()}


def hull_input(name: str) -> dict:
    ch = character(name)
    pos = ch.m.skin_rest() * (0.01 / ch.m.root_scale())
    return {"verts": pos.tolist(), "joint": ch.vbone.tolist()}


class Posed:
    """One body at one sample: vertices, surface samples and per-part hull planes, all in the clip frame."""

    def __init__(self, ch: Character, verts: np.ndarray):
        self.ch, self.v = ch, verts
        self.s = ch.samples_of(verts)
        self.planes = []
        for j in range(19):
            vi, faces = _HULLS[ch.name][j]
            hv = verts[vi]
            a, b, d = hv[faces[:, 0]], hv[faces[:, 1]], hv[faces[:, 2]]
            n = np.cross(b - a, d - a)
            n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
            off = np.einsum("ij,ij->i", n, a)
            centre = hv.mean(0)
            rad = float(np.linalg.norm(hv - centre, axis=1).max())
            self.planes.append((n, off, centre, rad))


def depth_matrix(A: Posed, R: Posed, pts_a: np.ndarray, pts_r: np.ndarray) -> np.ndarray:
    """[19 actor parts, 19 receiver parts] max penetration (m). pts_a: actor samples in the receiver's clip frame;
    pts_r: receiver samples in the actor's clip frame."""
    out = np.zeros((19, 19))
    for (pts, owner_joint, body, transpose) in ((pts_a, A.ch.s_joint, R, False), (pts_r, R.ch.s_joint, A, True)):
        for j, (n, off, centre, rad) in enumerate(body.planes):
            near = np.einsum("ij,ij->i", pts - centre, pts - centre) <= rad * rad
            if not near.any():
                continue
            sub = pts[near]
            s = sub @ n.T - off
            m = s.max(1)
            inside = m < 0
            if not inside.any():
                continue
            dep = -m[inside]
            oj = owner_joint[near][inside]
            best = np.zeros(19)
            np.maximum.at(best, oj, dep)
            if transpose:
                out[j] = np.maximum(out[j], best)
            else:
                out[:, j] = np.maximum(out[:, j], best)
    return out


def region_depth(dm: np.ndarray) -> np.ndarray:
    """[6 actor regions, 6 receiver regions] from a joint depth matrix."""
    out = np.zeros((6, 6))
    for i in range(19):
        for j in range(19):
            a, b = JOINT_REGION[i], JOINT_REGION[j]
            if dm[i, j] > out[a, b]:
                out[a, b] = dm[i, j]
    return out


def min_gap(src: np.ndarray, dst: np.ndarray) -> float:
    """Smallest distance (m) between two point sets (chunked)."""
    best = np.inf
    for k in range(0, len(src), 256):
        d = np.linalg.norm(src[k:k + 256, None, :] - dst[None, :, :], axis=-1)
        best = min(best, float(d.min()))
    return best


def to_receiver_frame(p: np.ndarray, t, yaw: float) -> np.ndarray:
    return c.rot_y(np.asarray(p) - np.asarray(t, float), -yaw)


def to_actor_frame(p: np.ndarray, t, yaw: float) -> np.ndarray:
    return c.place(p, t, yaw)


# ----------------------------------------------------------------------------- families

PROMOTE = (  # the 13 hypothesis -1A families of the brief, in its order (master ids), then the gated likely one
    3660, 3590, 3540, 3580, 3550, 3570, 3560, 3600, 3610, 3620, 3630, 3650, 3690)
GATED_LIKELY = (3710,)          # Two-Handed Facebuster: likely, gated on actor end code 13
CALIBRATION = (3640, 3670, 3700, 3520, 3530, 3680)   # the approved likely -1A families (envelope)
ACTOR_LYING = (16690, 16715, 16720, 16740, 16750)

# Intended contact of each move (VPG design reading of the move names and the clips): which attacker parts must touch
# which receiver parts. A kind with two groups needs both (for example each leg of a head scissors on the head).
_HEAD, _NECK_SHOULDERS, _TORSO = [3, 4], [2, 3, 4], [0, 1, 2]
_ARMS = [8, 9, 10, 11, 15, 16, 17, 18]
CONTACT_PARTS = {
    "headlock": [(_ARMS, _HEAD)],                                  # arm or hand around / on the head and neck
    "leg_wrap": [([5, 6, 7], _NECK_SHOULDERS), ([12, 13, 14], _NECK_SHOULDERS)],   # both legs on the head / shoulders
    "feet_on_body": [([5, 6, 7, 12, 13, 14], _TORSO)],             # a foot or leg planted on the torso
    "body_wrap": [(_ARMS, _TORSO)],                                # arms around the torso
    "half_nelson": [(_ARMS, _TORSO + _HEAD)],                      # arm under the armpit, hand behind the neck
}
CONTACT = {3660: "headlock", 3590: "headlock", 3540: "leg_wrap", 3580: "feet_on_body", 3550: "leg_wrap",
           3570: "headlock", 3560: "leg_wrap", 3600: "headlock", 3610: "headlock", 3620: "headlock", 3630: "body_wrap",
           3650: "body_wrap", 3690: "half_nelson", 3710: "headlock", 3640: "headlock", 3670: "headlock",
           3700: "body_wrap", 3520: "headlock", 3530: "headlock", 3680: "headlock"}


@lru_cache(maxsize=None)
def family_rows() -> dict[int, dict]:
    out = {}
    for fam in c.families():
        mid = fam["master"]
        start = fam["start"]
        conn = fam["connect"]
        a, b = conn["actor"], conn["receiver_field"]
        ts = c.timing_of(start["record"], "attacker")
        ta, tb = c.timing_of(conn["record"], "attacker"), c.timing_of(conn["record"], "receiver")
        side = "front" if mid < 3660 else "back"   # categories 10 (3520-3650) / 11 (3660-3710), packet section 2
        cat = c.catalog_entry(b) or {}
        pl = cat.get("placement") or {}
        out[mid] = {"master": mid, "name": fam["name"], "side": side, "slot": 104 if side == "front" else 105,
                    "start": start["actor"], "start_record": start["record"], "record": conn["record"], "actor": a, "receiver": b,
                    "window": [ts["t3"], ts["t4"]], "attempt_length": ts["length"],
                    "actor_timing": ta, "receiver_timing": tb,
                    "catalog_placement": {k: pl.get(k) for k in ("translation_m", "yaw_degrees", "rotation_xyzw", "status")},
                    "receiver_path": c.glb_index()[b], "actor_path": c.glb_index()[a]}
    return out


def playable_owners() -> dict[int, list[str]]:
    out: dict[int, list[str]] = {}
    ms = c.movesets()
    for p in c.playable():
        for slot in (104, 105):
            m = ms.get(p["moveset"], {}).get(slot)
            if m:
                out.setdefault(m["master"], []).append(p["id"])
    return out


def write_json(path: Path, data) -> None:
    c.write_json(Path(path), data)


def read_json(path: Path):
    return c.read_json(Path(path))
