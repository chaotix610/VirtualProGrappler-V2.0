"""Shared helpers for the missing 1v1 dives packet: rope, apron, ringside and springboard flying attacks and the diving
taunt (slots 265-269, 272-275, 278; states 113-115 and 118-120). Pure Python + numpy; reads the repository, never
writes a GLB or anything outside the packet's work directory and its outputs.

Sources are reused, not copied:
  * dives-and-pins-packet/scripts/dv_common.py: CSV joins, clip decoding, posture, yaw fits, the CHAR-02 normalized hit
    radii and `jointStrikeConnects` (MOVE-SYSTEM §10.1) as `strike_connects`;
  * whip-perch-polish-packet/scripts/wp_common.py: the Form L retarget of steve_austin.glb / aki_man.glb (joint error
    < 1e-6 m) and the shipped ring-standard.glb under the RAW is WAR B2 group wrappers (sim metres, mat y 0.90).

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, engine yaw is `rotate()` in
src/game/combat/geometry.ts (x' = x cos + z sin, z' = -x sin + z cos). World (sim) coordinates: mat y 0.90, floor y 0,
ring side 0 is +z with its rope wall at z = 2.30 (nm-ring-geometry.csv). Every replica below is run on side 0; the
ring is symmetric, so the numbers hold for every side.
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
for p in (REPO / "docs" / "animations" / "dives-and-pins-packet" / "scripts",
          REPO / "docs" / "animations" / "whip-perch-polish-packet" / "scripts"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))
import dv_common as dv  # noqa: E402
import wp_common as wp  # noqa: E402

J = dv.J
r, rot_y, wrap, rel, place = dv.r, dv.rot_y, dv.wrap, dv.rel, dv.place
read_json, write_json = dv.read_json, dv.write_json
PELVIS, HEAD = 0, J("head")
FEET = (J("left-foot"), J("right-foot"))
HANDS = (J("left-hand"), J("right-hand"))
EXTREMITIES = tuple(J(n) for n in dv.rt.LIMB_CHAIN)   # forearms, hands, fingers, lower legs, feet: may plant on a rope

# ------------------------------------------------------------------------------------------------ scope

SLOTS = (265, 266, 267, 268, 269, 272, 273, 274, 275, 278)
SLOT_STATE = {265: 113, 266: 113, 267: 113, 268: 114, 269: 115, 272: 118, 273: 119, 274: 119, 275: 119, 278: 120}
# Records by slot category (nm-master-moves / move-data style-list categories 99-109; every master is a family base).
FAMILY_RECORDS = {
    "113 running dive (265/266)": tuple(range(1639, 1650)),
    "113 diving taunt (267)": (1650, 1651),
    "114 rope dive to the outside (268)": (1652, 1653, 1654, 1655),
    "115 springboard onto a lying opponent (269)": (1656,),
    "118 running dive off the apron (272)": (1665, 1666, 1667, 1668),
    "119 apron to ring, standing / Special! (273/275)": (1669, 1670, 1671, 1672),
    "119 apron to ring, lying (274)": (1674, 1675, 1676),
    "120 rebound springboard attack (278)": (1677, 1678),
}
RECORD_FAMILY = {rec: fam for fam, recs in FAMILY_RECORDS.items() for rec in recs}
RECORDS = tuple(sorted(RECORD_FAMILY))
RECORD_STATE = {rec: int(fam.split()[0]) for rec, fam in RECORD_FAMILY.items()}
RUNNING_113 = FAMILY_RECORDS["113 running dive (265/266)"]
TAUNT_267 = FAMILY_RECORDS["113 diving taunt (267)"]
FALLBACK_268 = (12103, 12104)          # nm-slot-map: 114 plays these engine files when slot 268 is empty
REACTIONS = (12105, 12106, 12107, 12108, 12626, 12627)
STANCE, LYING_UP, LYING_DOWN, APRON_STANCE = 12519, 12520, 12521, 11745

# ------------------------------------------------------------------------------------------------ ring (engine + B2)

MAT_Y = 0.90
ROPE_Z = 2.30                  # rope wall, nm-ring-geometry.csv ropes side 0 (z 230, y 90-220)
APRON_RADIAL = 2.65            # apron track: (235 + 295) / 2 (movement.ts ringside.apron.radial)
APRON_LIMIT = 1.78             # apron track limit: 208 - 30
APRON_BOX = (2.35, 2.95)       # engine apron box (radial), nm-ring-geometry.csv
SKIRT_Z = 2.80                 # floor skirt wall, nm-ring-geometry.csv; the B2 canvas / apron edge is also 2.80
BARRICADE = 5.30               # side barricade x = +-5.30 / entrance z = +5.30 (nm-ring-geometry.csv)
POSTS = ((2.80, 2.80), (2.80, -2.80), (-2.80, -2.80), (-2.80, 2.80))
WALL_RADIUS_MIN = 0.30         # MOVEMENT §5.1 sphere minimum radius (states 1-5 stand-in)
RUN_SPEED = 0.12               # movement.ts run level 2 (12 units / update)


@lru_cache(maxsize=None)
def ropes() -> dict[str, dict]:
    """The B2 rope tubes of side 0 (rope-north-*: glTF +z = sim +z): axis y and z, radius and x extent (sim metres)."""
    out = {}
    for p in wp.ring_parts():
        if p["kind"] == "rope" and p["name"].startswith("rope-north-"):
            v = p["verts"]
            out[p["name"].split("-")[-1]] = {"y": float((v[:, 1].min() + v[:, 1].max()) / 2),
                                             "z": float((v[:, 2].min() + v[:, 2].max()) / 2),
                                             "radius": float((v[:, 1].max() - v[:, 1].min()) / 2),
                                             "x": [float(v[:, 0].min()), float(v[:, 0].max())]}
    return out


def side_parts(sides=("north",), corners=("nw", "ne")) -> list[dict]:
    """B2 ring parts for a replica on side 0: that side's ropes (rope-north-* is sim +z), the canvas, its apron skirt and
    the two corner posts / pads / bolts at its ends (glTF nw = sim (+x, +z), ne = sim (-x, +z))."""
    keep = []
    for p in wp.ring_parts():
        n = p["name"]
        if p["kind"] == "rope" and any(n.startswith(f"rope-{s}-") for s in sides):
            keep.append(p)
        elif p["kind"] in ("canvas",) or n == "apron-south":
            keep.append(p)
        elif p["kind"] in ("post", "pad", "bolt") and any(f"-{c}" in n for c in corners):
            keep.append(p)
    return keep


def stance_rope_root(fid: int = STANCE, f: int = 0) -> tuple[float, float]:
    """Root z (side 0, facing +z) at which `fid` sample `f` touches the rope wall under MOVEMENT §5.1's push-out: sphere
    centre = horizontal centre of the joints' bounding box, radius = largest horizontal half-extent, at least 0.30 m.
    Returns (root z, radius)."""
    P = dv.P(fid, f)
    lo, hi = P[:, [0, 2]].min(0), P[:, [0, 2]].max(0)
    centre, half = (lo + hi) / 2, (hi - lo) / 2
    radius = max(WALL_RADIUS_MIN, float(half.max()))
    return ROPE_Z - radius - float(centre[1]), radius


# ------------------------------------------------------------------------------------------------ replica placement

def world_joints(fid: int, f: int, origin, yaw: float) -> np.ndarray:
    """Engine Body.joints for clip `fid` sample `f` with its clip frame at `origin` turned by `yaw` (root motion on or
    off draw the same rigid placement while the yaw is constant; see the packet §3.1)."""
    return rot_y(dv.P(fid, f), yaw) + np.asarray(origin, float)


def skin(model: str, fid: int, f: int, origin, yaw: float) -> np.ndarray:
    v, _ = wp.form_l(model, fid, f, (0.0, 0.0, 0.0), 0.0)
    return rot_y(v, yaw) + np.asarray(origin, float)


def chain_origin(a: int, b: int, origin, yaw: float, mode: str) -> np.ndarray:
    """Clip frame of step 2 (`b`) after step 1 (`a`) played with root motion from `origin`:
    'same-origin' = AnimationPlayer.continueWith (b authored in a's frame), 'rebased' = a fresh root-motion player (b's
    origin moves by a's root travel)."""
    if mode == "same-origin":
        return np.asarray(origin, float)
    d = dv.P(a, -1)[0] - dv.P(a, 0)[0]
    return np.asarray(origin, float) + rot_y(np.array([d[0], 0.0, d[2]]), yaw)


def chain_mode(a: int, b: int) -> tuple[str, float, float]:
    """Pick the step-2 placement that continues step 1: (mode, world joint distance cm at the switch for that mode, the
    other mode's distance)."""
    end = dv.P(a, -1)
    same = dv.world_dist(end, dv.P(b, 0))
    d = dv.P(a, -1)[0] - dv.P(a, 0)[0]
    reb = dv.world_dist(end, dv.P(b, 0) + np.array([d[0], 0.0, d[2]]))
    return ("same-origin", same, reb) if same <= reb else ("rebased", reb, same)


# ------------------------------------------------------------------------------------------------ clearance (analytic)

def rope_clearance(verts: np.ndarray) -> dict:
    """Nearest body-vertex distance (cm, surface to surface) to each side-0 rope tube, treating the rope as a cylinder
    along x (exact for the B2 tubes away from their corner bends)."""
    out = {}
    for name, rp in ropes().items():
        m = (verts[:, 0] >= rp["x"][0]) & (verts[:, 0] <= rp["x"][1])
        if not m.any():
            out[name] = None
            continue
        d = np.hypot(verts[m, 1] - rp["y"], verts[m, 2] - rp["z"]) - rp["radius"]
        out[name] = float(d.min() * 100)
    return out


@lru_cache(maxsize=None)
def trunk_mask(model: str) -> np.ndarray:
    """Vertices skinned to the trunk, head, upper arms and upper legs (not EXTREMITIES): a rope inside these is a
    body passing through a rope, not a hand or foot planted on it."""
    return ~np.isin(wp.vert_joint(model), EXTREMITIES)


def rope_clearance_split(verts: np.ndarray, model: str) -> dict:
    """rope_clearance for all vertices and for the trunk vertices only (cm)."""
    m = trunk_mask(model)
    return {"all": rope_clearance(verts), "trunk": rope_clearance(verts[m])}


def platform_depth(verts: np.ndarray) -> float:
    """Deepest body vertex inside the ring platform (canvas + apron box: |x|, |z| < 2.80, y < 0.90), cm (0 when none)."""
    m = (np.abs(verts[:, 0]) < SKIRT_Z) & (np.abs(verts[:, 2]) < SKIRT_Z) & (verts[:, 1] < MAT_Y)
    return float((MAT_Y - verts[m, 1]).max() * 100) if m.any() else 0.0


def floor_depth(verts: np.ndarray) -> float:
    """Deepest body vertex under the arena floor (y < 0) outside the platform, cm."""
    m = ~((np.abs(verts[:, 0]) < SKIRT_Z) & (np.abs(verts[:, 2]) < SKIRT_Z)) & (verts[:, 1] < 0)
    return float((-verts[m, 1]).max() * 100) if m.any() else 0.0


def rope_gap(verts: np.ndarray, band: float = 0.06) -> str | None:
    """Which gap of the side-0 ropes the body passes when it crosses the rope plane: body vertices within `band` of
    z = 2.30, compared with the rope tubes' y extents."""
    m = np.abs(verts[:, 2] - ROPE_Z) < band
    if not m.any():
        return None
    lo, hi = float(verts[m, 1].min()), float(verts[m, 1].max())
    rp = ropes()
    names = ("bottom", "middle", "top")
    tops = [rp[n]["y"] + rp[n]["radius"] for n in names]
    bots = [rp[n]["y"] - rp[n]["radius"] for n in names]
    if lo > tops[2]:
        return "over the top rope"
    if hi < bots[0]:
        return "under the bottom rope"
    for i in range(2):
        if lo > tops[i] and hi < bots[i + 1]:
            return f"between the {names[i]} and {names[i + 1]} ropes"
    return "through the ropes (overlaps a rope band)"


# ------------------------------------------------------------------------------------------------ hit model

def radii(model: str) -> list[float]:
    return dv.normalized_radii()[model]


def connects(points, attacker_joints, a_model, target_joints, t_model) -> bool:
    return dv.strike_connects(points, attacker_joints, radii(a_model), target_joints, radii(t_model))


def posture(p) -> str:
    return dv.posture(p - np.array([0.0, 0.0, 0.0]))


def surface_posture(p, surface_y: float) -> str:
    """dv.posture with the pose expressed above `surface_y` (world)."""
    q = np.asarray(p, float).copy()
    q[:, 1] -= surface_y
    return dv.posture(q)
