"""Shared helpers for the whip-throw / perch-grab polish packet (the 13 low-confidence whip throws, the Double Handed
Choke Lift and the hold/pin continuations of 91/92, and the held 136/137 perch grabs Rack Em Up and Super Back Drop).
Pure Python + numpy; never writes a GLB or anything outside the packet's work dir and its outputs.

Bodies are the two canonical skinned roster meshes, assets/characters/models/steve_austin.glb and aki_man.glb, posed
with the renderer's Form L retarget (docs/characters/skinned-renderer-rig-packet: per-joint local channels conjugated
by the model's bind rotations, 0.01 m per model unit). Form L reproduces every clip joint to < 1e-6 m (facts.py checks
it), so a skinned body is exactly where the engine's joints are. The ring is the shipped
assets/environments/arenas/shared/ring/models/ring-standard.glb under the approved RAW is WAR B2 group wrappers of
src/renderer/matchArenaPresets.ts (posts, pads, bolts and ropes), parsed from that file at run time.

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, engine yaw is `rotate()` in
src/game/combat/geometry.ts (x' = x cos + z sin, z' = -x sin + z cos). A placement (t, yaw) puts the receiver's clip
frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw. In engine (world) coordinates the mat is y 0.90 m.

The source tables, catalog and roster readers come from the chained-counters packet's ct_common.py (imported, not
copied), which this packet extends.
"""
from __future__ import annotations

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
CT_SCRIPTS = REPO / "docs" / "animations" / "chained-counters-tb-packet" / "scripts"
ARENA_SCRIPTS = REPO / "docs" / "animations" / "raw-arena-alignment-packet" / "scripts"
for p in (CT_SCRIPTS, ARENA_SCRIPTS, REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))
import ct_common as ct  # noqa: E402
import rig_tools as rt  # noqa: E402

J = rt.J
PELVIS, HEAD = 0, J("head")
TORSO = ct.TORSO
HANDS = ct.HANDS
FEET = ct.FEET
r, rot_y, wrap, joint_dist, rel = ct.r, ct.rot_y, ct.wrap, ct.joint_dist, ct.rel
STANCE, PERCH, KNEEL_RISE = 12519, 12092, 12157
MAT_Y = 0.90

# ------------------------------------------------------------------------------------------------ scope

# CT-D3's 13 low-confidence throws (chained-counters-tb-packet/analysis.json measured.placements confidence "low").
LOW_THROWS = (3132, 3152, 3162, 3222, 3242, 3252, 3302, 3342, 3352, 3362, 3392, 3432, 3482)
CHOKE_LIFT = 3202
# CT-D3's first playable group (already allow-listed at HEAD), kept as controls.
APPROVED_THROWS = (3182, 3192, 3212, 3262, 3282, 3312, 3332, 3412, 3462, 3492, 3512)
GATED_THROWS = tuple(sorted(LOW_THROWS + (CHOKE_LIFT,)))
LEG_GRIP = {3222, 3352}            # Hurracanrana and Scissor Sweep grip the runner with the legs
LATE_WINDOW_T3 = 16                # catches whose window opens at t3 >= 16 (Lou Thesz Presses, Front Special Grapple)
PERCH_GRABS = {4230: "Rack Em Up", 4250: "Super Back Drop"}
PERCH_CONTROL = 4240               # Throw, enabled by CT-D6
PERCH_SLOT = {4230: 141, 4240: 141, 4250: 142}

MODELS = ("steve_austin", "aki_man")
PAIRINGS = (("steve_austin", "aki_man"), ("aki_man", "steve_austin"))   # (actor mesh, receiver mesh)
ACTOR_C, TARGET_C = (1.0, 0.5, 0.25, 1.0), (0.3, 0.5, 1.0, 1.0)
GHOST_C, ALT_C = (0.62, 0.63, 0.67, 1.0), (0.35, 0.8, 0.45, 1.0)
POST_C, PAD_C, ROPE_C, BOLT_C = (0.45, 0.47, 0.52, 1.0), (0.85, 0.2, 0.25, 1.0), (0.92, 0.9, 0.86, 1.0), (0.7, 0.7, 0.72, 1.0)
CANVAS_C, APRON_C = (0.80, 0.81, 0.84, 1.0), (0.25, 0.27, 0.33, 1.0)


def master_name(mid: int) -> str:
    m = ct.masters()[mid]
    return ct.records()[int(m["damage_record"])]["name"]


def label(name: str) -> str:
    """Sheet fonts carry Latin glyphs only; a non-ASCII catalog name (master 3212) is named in analysis.json."""
    return name if name.isascii() else "(non-Latin catalog name)"


# ------------------------------------------------------------------------------------------------ Form L bodies

@lru_cache(maxsize=None)
def model(name: str):
    m = rt.Model(rt.MODELS / f"{name}.glb")
    return m, m.bind_rotations(), m.rest_scales(), m.wrapper(0.01), rt.parents()


@lru_cache(maxsize=None)
def tri_joint(name: str) -> np.ndarray:
    m = model(name)[0]
    return m.vbone[m.tris[:, 0]].astype(np.int32)


def vert_joint(name: str) -> np.ndarray:
    return model(name)[0].vbone.astype(np.int32)


def tris(name: str) -> np.ndarray:
    return model(name)[0].tris.astype(np.int32)


def clip(fid: int) -> dict:
    return ct.clip(fid)


def samples(fid: int) -> int:
    return ct.samples(fid)


def form_l(name: str, fid: int, f: int, root=(0.0, 0.0, 0.0), yaw: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """Skinned vertices [V, 3] and joint positions [19, 3] (metres) of `name` posed by clip `fid` sample `f` with its
    clip frame at `root`, turned by `yaw` (the engine's Body.joints rule)."""
    m, B, S, W, par = model(name)
    c = clip(fid)
    f = max(0, min(int(f), c["samples"] - 1))
    h = math.radians(yaw) / 2
    qy = np.array([0.0, math.sin(h), 0.0, math.cos(h)])
    pelvis = rt.qrot(qy, c["P"][f, 0]) + np.asarray(root, float)
    local = {0: (pelvis / 0.01, rt.qmul(rt.qmul(qy, c["Q"][f, 0]), B[0]))}
    for j in range(1, 19):
        p = par[j]
        local[j] = (rt.qrot(rt.qconj(B[p]), c["t"][f, j]) / 0.01 / S[p],
                    rt.qmul(rt.qmul(rt.qconj(B[p]), c["q"][f, j]), B[j]))
    jw = m.pose_world(local, W)
    return m.skin(jw), jw[:, :3, 3]


def form_l_check() -> float:
    """Max |Form L joint - clip joint| (m) over a few samples of a throw and the perch: the exactness claim."""
    worst = 0.0
    for name in MODELS:
        for fid, f in ((14838, 0), (14838, 20), (15725, 60), (12092, 0)):
            _, j = form_l(name, fid, f, (0.3, 0.0, -0.2), 37.0)
            worst = max(worst, float(np.abs(j - (rot_y(ct.P(fid, f), 37.0) + np.array([0.3, 0.0, -0.2]))).max()))
    return worst


def body_track(name: str, fid: int, frames, root=(0, 0, 0), yaw=0.0) -> np.ndarray:
    return np.stack([form_l(name, fid, f, root, yaw)[0] for f in frames]).astype(np.float32)


def engine_body(name: str, snap: dict) -> tuple[np.ndarray, float]:
    """Skin `name` on one engine probe body snapshot (file, frame, yaw, joints in cm). The clip root is recovered from
    the gameplay pelvis (root motion and rebases included); returns (vertices m, max joint residual cm)."""
    fid, f, yaw = int(snap["f"]), int(snap["fr"]), float(snap["y"])
    P = ct.P(fid, f)
    pel = np.asarray(snap["pel"], float) / 100.0
    root = pel - rot_y(P[0], yaw)
    v, j = form_l(name, fid, f, root, yaw)
    resid = float(np.abs(j - np.asarray(snap["j"], float) / 100.0).max() * 100) if snap.get("j") else float("nan")
    return v, resid


# ------------------------------------------------------------------------------------------------ ring (B2)

RING_GLB = "assets/environments/arenas/shared/ring/models/ring-standard.glb"


@lru_cache(maxsize=None)
def b2_groups() -> dict[str, np.ndarray]:
    """The RAW is WAR B2 ring group wrappers, parsed from src/renderer/matchArenaPresets.ts (glTF -> sim metres)."""
    text = (REPO / "src/renderer/matchArenaPresets.ts").read_text()
    block = text[text.index("const RING_GROUPS"):]
    block = block[:block.index("} as const satisfies")]
    out = {}
    num = r"-?\d+(?:\.\d+)?"
    for m in re.finditer(rf"(ring_\w+):\s*{{\s*position:\s*\[({num}),\s*({num}),\s*({num})\],\s*scaling:\s*"
                         rf"(?:uniform\(({num})\)|\[({num}),\s*({num}),\s*({num})\]),\s*rotationQuaternion:\s*identity", block):
        name = m.group(1)
        pos = [float(m.group(i)) for i in (2, 3, 4)]
        sc = [float(m.group(5))] * 3 if m.group(5) else [float(m.group(i)) for i in (6, 7, 8)]
        M = np.eye(4)
        M[:3, :3] = np.diag(sc)
        M[:3, 3] = pos
        out[name] = M
    if set(out) != {"ring_platform", "ring_turnbuckles", "ring_ropes_x", "ring_ropes_z"}:
        raise SystemExit(f"wp_common: unexpected B2 ring groups {sorted(out)}")
    return out


def ring_group(mesh: str) -> str | None:
    """src/renderer/matchArenaPresets.ts matchRingGroup."""
    if mesh == "canvas" or mesh.startswith("apron-"):
        return "ring_platform"
    if mesh.startswith("turnbuckle-") or mesh.startswith("ring-post-"):
        return "ring_turnbuckles"
    if mesh.startswith("rope-north-") or mesh.startswith("rope-south-"):
        return "ring_ropes_x"
    if mesh.startswith("rope-east-") or mesh.startswith("rope-west-"):
        return "ring_ropes_z"
    return None


def part_kind(mesh: str) -> str:
    if mesh.startswith("ring-post-"):
        return "post"
    if mesh.startswith("turnbuckle-pad-"):
        return "pad"
    if mesh.startswith("turnbuckle-"):
        return "bolt"
    if mesh.startswith("rope-"):
        return "rope"
    if mesh == "canvas":
        return "canvas"
    return "apron"


@lru_cache(maxsize=None)
def ring_parts() -> tuple[dict, ...]:
    """Every ring mesh primitive in sim metres (world y: mat 0.90): name, kind, glTF corner tag, vertices, triangles."""
    import arena_tools as at  # noqa: E402  (raw-arena-alignment packet decoder; identity loader root = RH Babylon)
    glb = at.load(RING_GLB)
    groups = b2_groups()
    out = []
    for p in glb.parts:
        g = ring_group(p.name)
        if g is None:
            raise SystemExit(f"wp_common: no B2 group for ring mesh {p.name}")
        v = at.apply(groups[g], p.vertices)
        out.append({"name": p.name, "kind": part_kind(p.name), "group": g, "verts": v.astype(np.float64),
                    "tris": np.asarray(p.triangles, np.int32)})
    return tuple(out)


def corner_tag(c: int) -> str:
    """Sim corner c (0: +x+z, 1: +x-z, 2: -x-z, 3: -x+z) -> the ring GLB's corner names (glTF (+x, +z) is nw)."""
    return ("nw", "sw", "se", "ne")[c]


def corner_parts(c: int) -> list[dict]:
    """Post, pads and bolts of sim corner c, plus every rope, the canvas and the apron skirts."""
    tag = corner_tag(c)
    keep = []
    for p in ring_parts():
        if p["kind"] in ("post", "pad", "bolt"):
            if f"-{tag}" in p["name"]:
                keep.append(p)
        else:
            keep.append(p)
    return keep


def post_axis(c: int) -> np.ndarray:
    """Sim XZ (m) of the B2 post mesh axis at corner c (its vertex centroid)."""
    tag = corner_tag(c)
    v = next(p["verts"] for p in ring_parts() if p["name"] == f"ring-post-{tag}")
    return np.array([v[:, 0].mean(), v[:, 2].mean()])


def corner_point(c: int) -> np.ndarray:
    return np.array([[1, 1], [1, -1], [-1, -1], [-1, 1]][c], float) * 2.30


def write_json(path: Path, data) -> None:
    ct.write_json(Path(path), data)


def read_json(path: Path):
    return ct.read_json(Path(path))
