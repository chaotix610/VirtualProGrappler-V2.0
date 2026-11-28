"""Exact, read-only GLB geometry helpers for the RAW is WAR arena alignment packet.

Pure Python + numpy. Never writes to any GLB. All coordinates are **glTF space** (metres as authored,
+Y up, right-handed) unless a function says otherwise. In a Babylon scene with
`useRightHandedSystem = true` the glTF loader's `__root__` is the identity, so glTF space *is* the
right-handed Babylon world space; in Babylon's default left-handed scene `__root__` carries a 180° Y
turn and a `(1, 1, -1)` scale, i.e. a glTF point `(x, y, z)` lands at Babylon-LH `(-x, y, z)`.

The GLB decoder (`read_glb`, `accessor`) is shared with the skinned-renderer rig packet
(`docs/characters/skinned-renderer-rig-packet/scripts/rig_tools.py`) so both packets decode identically.
"""
from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
from rig_tools import accessor, node_matrix, read_glb, trs  # noqa: E402

RING = "assets/environments/arenas/shared/ring/models/ring-standard.glb"
STEPS = "assets/environments/arenas/shared/models/ring-steps.glb"
CEILING = "assets/environments/arenas/shared/models/ceiling_trusses_lit.glb"

# src/renderer/ArenaLoader.ts RING_STEPS_PLACEMENTS (position, quaternion [x, y, z, w]).
STEPS_PLACEMENTS = [
    {"corner": "ne", "position": [3.7936058044433594, 0.675000011920929, -3.80749249458313],
     "quaternion": [0.27059805393218994, 0.6532813310623169, -0.6532816290855408, 0.2705979645252228]},
    {"corner": "sw", "position": [-3.5595788955688477, 0.675000011920929, 3.2128915786743164],
     "quaternion": [0.6532816290855408, -0.27059799432754517, 0.2705981135368347, 0.6532813310623169]},
]


def repo_path(rel: str) -> Path:
    return REPO / rel


@dataclass
class MeshPart:
    name: str
    node: int
    material: str | None
    world: np.ndarray          # 4x4 node world matrix (glTF scene space)
    vertices: np.ndarray       # [n, 3] world-space vertices
    triangles: np.ndarray      # [m, 3] indices into vertices
    uvs: np.ndarray | None = None

    @property
    def bounds(self) -> tuple[np.ndarray, np.ndarray]:
        return self.vertices.min(0), self.vertices.max(0)

    def face_normals(self) -> np.ndarray:
        a, b, c = (self.vertices[self.triangles[:, k]] for k in range(3))
        n = np.cross(b - a, c - a)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    def face_centroids(self) -> np.ndarray:
        return self.vertices[self.triangles].mean(1)

    def face_areas(self) -> np.ndarray:
        a, b, c = (self.vertices[self.triangles[:, k]] for k in range(3))
        return 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)


@dataclass
class Glb:
    path: str
    gltf: dict
    parts: list[MeshPart] = field(default_factory=list)
    node_world: list[np.ndarray] = field(default_factory=list)

    def part(self, name: str) -> MeshPart:
        return next(p for p in self.parts if p.name == name)

    def named(self, prefix: str) -> list[MeshPart]:
        return [p for p in self.parts if p.name.startswith(prefix)]

    @property
    def bounds(self) -> tuple[np.ndarray, np.ndarray]:
        v = np.concatenate([p.vertices for p in self.parts])
        return v.min(0), v.max(0)


def load(rel: str, root: np.ndarray | None = None, node_override: dict[int, np.ndarray] | None = None) -> Glb:
    """Decode every mesh primitive into world space. `root` is an extra parent matrix (e.g. a wrapper);
    `node_override` replaces a node's local matrix (used for the ring-steps placements)."""
    g, binary = read_glb(repo_path(rel))
    nodes = g["nodes"]
    parent: dict[int, int] = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i
    local = [node_matrix(n) for n in nodes]
    for i, m in (node_override or {}).items():
        local[i] = m
    root = np.eye(4) if root is None else root

    def world(i: int) -> np.ndarray:
        m = local[i]
        while i in parent:
            i = parent[i]
            m = local[i] @ m
        return root @ m

    out = Glb(rel, g, node_world=[world(i) for i in range(len(nodes))])
    mats = [m.get("name") for m in g.get("materials", [])]
    for i, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        W = out.node_world[i]
        for prim in g["meshes"][n["mesh"]]["primitives"]:
            p = accessor(g, binary, prim["attributes"]["POSITION"])
            v = (W @ np.c_[p, np.ones(len(p))].T).T[:, :3]
            if "indices" in prim:
                t = accessor(g, binary, prim["indices"]).astype(int).reshape(-1, 3)
            else:
                t = np.arange(len(p)).reshape(-1, 3)
            uv = accessor(g, binary, prim["attributes"]["TEXCOORD_0"]) if "TEXCOORD_0" in prim["attributes"] else None
            out.parts.append(MeshPart(n.get("name", f"node{i}"), i,
                                      mats[prim["material"]] if "material" in prim else None, W, v, t, uv))
    return out


def steps_placement_matrix(placement: dict) -> np.ndarray:
    """ArenaLoader.placeSteps writes position + rotationQuaternion onto node `ring-steps` (scale kept)."""
    return trs(placement["position"], placement["quaternion"], (1, 1, 1))


def load_steps() -> list[Glb]:
    return [load(STEPS, node_override={0: steps_placement_matrix(p)}) for p in STEPS_PLACEMENTS]


# ----------------------------------------------------------------------------- transforms

def yaw_matrix(deg: float) -> np.ndarray:
    """Right-handed rotation about +Y (the sim's `rotate`): +Z turns toward +X for positive angles."""
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    return np.array([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]], float)


def similarity(scale: float, yaw_deg: float, translation) -> np.ndarray:
    """Wrapper M = T(t) · R_y(yaw) · S(scale): sim metres = M · glTF metres."""
    m = yaw_matrix(yaw_deg)
    m[:3, :3] *= scale
    m[:3, 3] = translation
    return m


def apply(m: np.ndarray, pts) -> np.ndarray:
    pts = np.atleast_2d(np.asarray(pts, float))
    return (m @ np.c_[pts, np.ones(len(pts))].T).T[:, :3]


def babylon_lh(pts) -> np.ndarray:
    """Babylon left-handed world position of glTF points (the loader's __root__: R_y(180°)·S(1,1,-1))."""
    p = np.array(pts, float)
    p[..., 0] *= -1
    return p


def r(x, nd=4):
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, nd) for v in np.asarray(x).tolist()] if not isinstance(x, list) else [r(v, nd) for v in x]
    return round(float(x), nd)


def dump(obj, path: Path) -> None:
    path.write_text(json.dumps(obj, indent=1) + "\n")
