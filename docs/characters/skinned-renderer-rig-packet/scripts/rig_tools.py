"""Headless rig, skin and retargeting helpers for the skinned combat renderer packet.

Pure Python + numpy (no Blender, no Babylon). Never writes to any GLB.

* `Model.load(path)` decodes a character GLB: node hierarchy, rest TRS, skin joints (mapped to the
  catalog's 19-joint order), inverse-bind matrices, rigid/blended weights, positions and materials.
* `decode_clip(rel_path)` decodes a baked 30 Hz animation GLB exactly like `src/data/combat/clips.ts`
  (forward kinematics over translation/rotation channels), but keeps the **world rotations** and the
  **local channels** as well as the world positions.
* `retarget_world` / `retarget_local` / `retarget_naive` / `retarget_rotation_only` turn an animation
  pose into character-bone local transforms; `skin()` applies glTF rigid skinning
  (`v' = Wjoint(t) * IBM * v`) with an optional wrapper (normalization) transform above the model root.

Conventions: glTF/engine metres, +Y up, right-handed; a clip faces +Z; quaternions are glTF `[x, y, z, w]`;
matrices are 4x4 column-vector (`p' = M @ p`). `rotate(v, yaw)` of `src/game/combat/geometry.ts` is the
right-handed rotation about +Y, i.e. the quaternion `[0, sin(yaw/2), 0, cos(yaw/2)]`.
"""
from __future__ import annotations

import json
import math
import struct
from functools import lru_cache
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[4]
ANIM = REPO / "assets" / "animations"
MODELS = REPO / "assets" / "characters" / "models"
CATALOG = REPO / "data" / "animations" / "animations.json"
FILE_MAP = REPO / "data" / "animations" / "animation-file-map.json"

# src/data/combat/hitRadii.ts `modelBones`, in catalog skeleton order.
MODEL_BONES = ("Pelvis", "LowerAbdomen", "UpperBody", "Neck", "Head", "LeftLowerLeg", "LeftUpperLeg", "LeftFoot",
               "LeftHand", "LeftFingers", "LeftForearm", "LeftUpperArm", "RightLowerLeg", "RightUpperLeg", "RightFoot",
               "RightForearm", "RightHand", "RightFingers", "RightUpperArm")


@lru_cache(maxsize=None)
def catalog() -> dict:
    return json.loads(CATALOG.read_text())


@lru_cache(maxsize=None)
def joints() -> tuple[str, ...]:
    return tuple(j["node"] for j in catalog()["skeleton"])


@lru_cache(maxsize=None)
def parents() -> tuple[int, ...]:
    names = joints()
    return tuple(-1 if j["parent"] is None else names.index(j["parent"]) for j in catalog()["skeleton"])


def J(name: str) -> int:
    return joints().index(name)


@lru_cache(maxsize=None)
def path_of(fid: int) -> str:
    clip = {e["file"]: e["clipId"] for e in json.loads(FILE_MAP.read_text())["animations"]}.get(fid)
    by_id = {a["id"]: a["path"] for a in catalog()["animations"]}
    if clip is not None and clip in by_id:
        return by_id[clip]
    for p in sorted(ANIM.rglob("*.glb")):  # fall back to the embedded identity
        g, _ = read_glb(p, json_only=True)
        if (g.get("asset", {}).get("extras") or {}).get("animation_file") == fid:
            return str(p.relative_to(ANIM))
    raise KeyError(fid)


# ----------------------------------------------------------------------------- GLB decoding

def read_glb(path: Path, json_only: bool = False) -> tuple[dict, bytes | None]:
    b = Path(path).read_bytes()
    magic, version, length = struct.unpack_from("<III", b, 0)
    if magic != 0x46546C67 or version != 2 or length != len(b):
        raise ValueError(f"bad GLB header: {path}")
    off, g, binary = 12, None, None
    while off < len(b):
        size, typ = struct.unpack_from("<II", b, off)
        off += 8
        if typ == 0x4E4F534A:
            g = json.loads(b[off:off + size])
            if json_only:
                return g, None
        elif typ == 0x004E4942:
            binary = b[off:off + size]
        off += size
    return g, binary


_WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
_DTYPE = {5121: "<u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}


def accessor(g: dict, binary: bytes, index: int) -> np.ndarray:
    a = g["accessors"][index]
    if a.get("sparse"):
        raise ValueError("sparse accessors are not used by these exports")
    bv = g["bufferViews"][a["bufferView"]]
    width, dt = _WIDTH[a["type"]], np.dtype(_DTYPE[a["componentType"]])
    stride = bv.get("byteStride", width * dt.itemsize)
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = np.empty((a["count"], width), dtype=np.float64)
    if stride == width * dt.itemsize:
        out[:] = np.frombuffer(binary, dtype=dt, count=a["count"] * width, offset=start).reshape(a["count"], width)
    else:
        for row in range(a["count"]):
            out[row] = np.frombuffer(binary, dtype=dt, count=width, offset=start + row * stride)
    if a.get("normalized") and a["componentType"] != 5126:
        out /= float(np.iinfo(dt).max)
    return out


# ----------------------------------------------------------------------------- quaternion / matrix math

def qmul(a, b):
    """Hamilton product a*b for [..., 4] arrays ([x, y, z, w]); same formula as clips.ts `multiply`."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    x, y, z, w = np.moveaxis(a, -1, 0)
    X, Y, Z, W = np.moveaxis(b, -1, 0)
    return np.stack([w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X,
                     w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z], -1)


def qconj(q):
    q = np.array(q, float)
    q[..., :3] *= -1
    return q


def qrot(q, v):
    """Rotate vectors v by unit quaternions q (broadcast); same formula as clips.ts `rotate`."""
    q, v = np.asarray(q, float), np.asarray(v, float)
    x, y, z, w = np.moveaxis(q, -1, 0)
    vx, vy, vz = np.moveaxis(v, -1, 0)
    tx, ty, tz = 2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)
    return np.stack([vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx], -1)


def qyaw(deg: float) -> np.ndarray:
    h = math.radians(deg) / 2
    return np.array([0.0, math.sin(h), 0.0, math.cos(h)])


def qnorm(q):
    q = np.asarray(q, float)
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def qangle_deg(a, b):
    """Rotation angle (degrees) of a^-1 b, sign-insensitive."""
    d = np.abs(np.sum(qnorm(a) * qnorm(b), axis=-1)).clip(0, 1)
    return np.degrees(2 * np.arccos(d))


def q2m(q) -> np.ndarray:
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def m2q(m) -> np.ndarray:
    m = np.asarray(m, float)
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1.0) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, 0.25 * s]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        q = [0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        q = [(m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else:
        s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s]
    return qnorm(np.array(q))


def trs(t=(0, 0, 0), q=(0, 0, 0, 1), s=(1, 1, 1)) -> np.ndarray:
    m = np.eye(4)
    m[:3, :3] = q2m(np.asarray(q, float)) * np.asarray(s, float)[None, :]
    m[:3, 3] = t
    return m


def node_matrix(n: dict) -> np.ndarray:
    if "matrix" in n:
        return np.array(n["matrix"], float).reshape(4, 4).T
    return trs(n.get("translation", (0, 0, 0)), n.get("rotation", (0, 0, 0, 1)), n.get("scale", (1, 1, 1)))


def axis_angle(q) -> tuple[list[float], float]:
    q = qnorm(q)
    if q[3] < 0:
        q = -q
    ang = 2 * math.degrees(math.acos(min(1.0, q[3])))
    s = math.sqrt(max(1e-30, 1 - q[3] ** 2))
    return [round(float(c / s), 6) for c in q[:3]], round(ang, 6)


# ----------------------------------------------------------------------------- character model

class Model:
    """A character GLB with one skinned mesh on the 19-joint No Mercy rig."""

    def __init__(self, path: Path):
        self.path = Path(path)
        g, binary = read_glb(self.path)
        self.g, self.bin = g, binary
        self.nodes = g["nodes"]
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get("children", []):
                self.parent[c] = i
        name_to_node = {n.get("name"): i for i, n in enumerate(self.nodes)}
        # joint node of each catalog joint (PascalCase or kebab-case names)
        self.jnode = []
        for k, kebab in enumerate(joints()):
            node = name_to_node.get(MODEL_BONES[k], name_to_node.get(kebab))
            if node is None:
                raise ValueError(f"{self.path.name}: missing joint {MODEL_BONES[k]}")
            self.jnode.append(node)
        self.pelvis_node = self.jnode[0]
        self.root_node = self.parent.get(self.pelvis_node)  # model root N (armature node), may be None
        self.rest_local = [node_matrix(n) for n in self.nodes]
        self.rest_world = [self._world(i, self.rest_local) for i in range(len(self.nodes))]
        skin_nodes = [i for i, n in enumerate(self.nodes) if "skin" in n and "mesh" in n]
        if len(skin_nodes) != 1:
            raise ValueError(f"{self.path.name}: expected one skinned mesh node, found {len(skin_nodes)}")
        self.mesh_node = skin_nodes[0]
        skin = g["skins"][self.nodes[self.mesh_node]["skin"]]
        self.skin_def = skin
        self.skin_to_joint = [self.jnode.index(n) for n in skin["joints"]]
        ibm = accessor(g, binary, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.ibm = np.zeros((19, 4, 4))
        for s, j in enumerate(self.skin_to_joint):
            self.ibm[j] = ibm[s]
        pos, jnt, wts, prim_mat, tris, base = [], [], [], [], [], 0
        self.attributes = set()
        for pi, prim in enumerate(g["meshes"][self.nodes[self.mesh_node]["mesh"]]["primitives"]):
            a = prim["attributes"]
            self.attributes |= set(a)
            p = accessor(g, binary, a["POSITION"])
            jj = accessor(g, binary, a["JOINTS_0"]).astype(int)
            ww = accessor(g, binary, a["WEIGHTS_0"])
            pos.append(p)
            jnt.append(np.vectorize(lambda s: self.skin_to_joint[s])(jj) if len(jj) else jj)
            wts.append(ww)
            prim_mat.append(np.full(len(p), prim.get("material", -1)))
            tris.append(triangles(g, binary, prim, len(p)) + base)
            base += len(p)
        self.tris = np.concatenate(tris)
        self.pos = np.concatenate(pos)
        self.jnt = np.concatenate(jnt)
        self.wts = np.concatenate(wts)
        self.prim_material = np.concatenate(prim_mat)
        self.vbone = self.jnt[np.arange(len(self.jnt)), np.argmax(self.wts, 1)]
        self.rigid = bool(np.all(np.sum(self.wts > 0, 1) == 1) and np.allclose(self.wts.max(1), 1.0, atol=1e-6))

    def _world(self, i, local):
        m = local[i]
        while i in self.parent:
            i = self.parent[i]
            m = local[i] @ m
        return m

    # ---- rest-pose facts
    @property
    def root_trs(self) -> dict:
        n = self.nodes[self.root_node] if self.root_node is not None else {}
        return {"name": n.get("name"), "translation": n.get("translation", [0, 0, 0]),
                "rotation": n.get("rotation", [0, 0, 0, 1]), "scale": n.get("scale", [1, 1, 1])}

    def joint_world_rest(self) -> np.ndarray:
        return np.array([self.rest_world[n][:3, 3] for n in self.jnode])

    def bind_world(self) -> np.ndarray:
        """Inverse of each IBM: the glTF bind matrix of each joint."""
        return np.linalg.inv(self.ibm)

    def ibm_consistency(self) -> float:
        """max |W_rest(j) @ IBM(j) - I| over joints: 0 means the node rest pose IS the bind pose."""
        return float(max(np.abs(self.rest_world[n] @ self.ibm[j] - np.eye(4)).max() for j, n in enumerate(self.jnode)))

    def bind_vertices(self) -> np.ndarray:
        """Vertices in glTF world space at the node rest pose (= POSITION when IBM is consistent)."""
        return self.skin_rest()

    def skin_rest(self) -> np.ndarray:
        mats = np.array([self.rest_world[n] @ self.ibm[j] for j, n in enumerate(self.jnode)])
        return skin_vertices(self.pos, self.jnt, self.wts, mats)

    # ---- normalization
    def facing_yaw(self) -> float:
        """Yaw (degrees) of the model root rotation about +Y (the root carries no other rotation here)."""
        q = np.asarray(self.root_trs["rotation"], float)
        if np.abs(q[[0, 2]]).max() > 1e-6:
            raise ValueError("root rotation is not a pure yaw")
        return math.degrees(2 * math.atan2(q[1], q[3]))

    def root_scale(self) -> float:
        s = self.root_trs["scale"]
        if max(s) - min(s) > 1e-9:
            raise ValueError("non-uniform root scale")
        return float(s[0])

    def bind_rotations(self) -> np.ndarray:
        """B_c(j): world rest rotation of each joint in the *normalized* model frame (root yaw removed,
        root scale removed), i.e. the product of the joint nodes' rest rotations from Pelvis down."""
        out = np.zeros((19, 4))
        for j in range(19):
            q = np.array([0.0, 0.0, 0.0, 1.0])
            chain = []
            n = self.jnode[j]
            while n != self.root_node and n is not None:
                chain.append(n)
                n = self.parent.get(n)
            for n in reversed(chain):
                q = qmul(q, self.nodes[n].get("rotation", [0, 0, 0, 1]))
            out[j] = qnorm(q)
        return out

    def rest_scales(self) -> np.ndarray:
        return np.array([self.nodes[n].get("scale", [1, 1, 1]) for n in self.jnode], float)

    def wrapper(self, unit_m: float, yaw_extra: float = 0.0) -> np.ndarray:
        """Parent transform W such that W @ root makes the model face +Z with `unit_m` metres per model unit."""
        k = unit_m / self.root_scale()
        return trs((0, 0, 0), qyaw(-self.facing_yaw() + yaw_extra), (k, k, k))

    # ---- posing / skinning
    def pose_world(self, local_tq: dict, wrapper: np.ndarray) -> np.ndarray:
        """World matrices of the 19 joints given {joint: (t, q)} overrides of the joint nodes' local TRS."""
        local = list(self.rest_local)
        for j, (t, q) in local_tq.items():
            n = self.nodes[self.jnode[j]]
            local[self.jnode[j]] = trs(t, q, n.get("scale", (1, 1, 1)))
        out = np.zeros((19, 4, 4))
        for j, n in enumerate(self.jnode):
            out[j] = wrapper @ self._world(n, local)
        return out

    def skin(self, joint_world: np.ndarray) -> np.ndarray:
        mats = np.einsum("jab,jbc->jac", joint_world, self.ibm)
        return skin_vertices(self.pos, self.jnt, self.wts, mats)


def triangles(g: dict, binary: bytes, prim: dict, nverts: int) -> np.ndarray:
    if prim.get("mode", 4) != 4:
        raise ValueError("only TRIANGLES primitives are expected")
    if "indices" in prim:
        return accessor(g, binary, prim["indices"]).astype(int).reshape(-1, 3)
    return np.arange(nverts).reshape(-1, 3)


def skin_vertices(pos, jnt, wts, mats) -> np.ndarray:
    hom = np.concatenate([pos, np.ones((len(pos), 1))], 1)
    out = np.zeros((len(pos), 3))
    for k in range(jnt.shape[1]):
        w = wts[:, k]
        nz = w > 0
        if not nz.any():
            continue
        m = mats[jnt[nz, k]]
        out[nz] += w[nz, None] * np.einsum("vab,vb->va", m, hom[nz])[:, :3]
    return out


# ----------------------------------------------------------------------------- animation clips

@lru_cache(maxsize=None)
def decode_clip(rel_path: str) -> dict:
    """World P [f, 19, 3] (metres, == clips.ts / 100), world Q [f, 19, 4], local t/q [f, 19, *],
    plus the animation GLB's own skinned mesh (rest positions, joints) for reference comparisons."""
    g, binary = read_glb(ANIM / rel_path)
    nodes = g["nodes"]
    par = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            par[c] = i
    anim = g["animations"][0]
    chans, times = [], None
    for ch in anim["channels"]:
        s = anim["samplers"][ch["sampler"]]
        t = accessor(g, binary, s["input"])[:, 0]
        times = t if times is None else times
        chans.append((ch["target"]["node"], ch["target"]["path"], accessor(g, binary, s["output"])))
    nf = len(times)
    name_to_node = {n.get("name"): i for i, n in enumerate(nodes)}
    jn = [name_to_node[n] for n in joints()]
    lt = np.zeros((nf, len(nodes), 3))
    lq = np.zeros((nf, len(nodes), 4))
    for i, n in enumerate(nodes):
        lt[:, i] = n.get("translation", (0, 0, 0))
        lq[:, i] = n.get("rotation", (0, 0, 0, 1))
    for node, kind, vals in chans:
        if kind == "translation":
            lt[:, node] = vals
        elif kind == "rotation":
            lq[:, node] = vals
    wt = np.zeros_like(lt)
    wq = np.zeros_like(lq)
    done = set()

    def fk(i):
        if i in done:
            return
        if i in par:
            fk(par[i])
            p = par[i]
            wt[:, i] = wt[:, p] + qrot(wq[:, p], lt[:, i])
            wq[:, i] = qmul(wq[:, p], lq[:, i])
        else:
            wt[:, i], wq[:, i] = lt[:, i], lq[:, i]
        done.add(i)

    for i in range(len(nodes)):
        fk(i)
    mesh_node = next(i for i, n in enumerate(nodes) if "skin" in n)
    skin = g["skins"][nodes[mesh_node]["skin"]]
    s2j = [jn.index(n) for n in skin["joints"]]
    ibm = accessor(g, binary, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    IBM = np.zeros((19, 4, 4))
    for s, j in enumerate(s2j):
        IBM[j] = ibm[s]
    pos, jnt, wts, tris, base = [], [], [], [], 0
    for prim in g["meshes"][nodes[mesh_node]["mesh"]]["primitives"]:
        a = prim["attributes"]
        pos.append(accessor(g, binary, a["POSITION"]))
        jnt.append(np.vectorize(lambda s: s2j[s])(accessor(g, binary, a["JOINTS_0"]).astype(int)))
        wts.append(accessor(g, binary, a["WEIGHTS_0"]))
        tris.append(triangles(g, binary, prim, len(pos[-1])) + base)
        base += len(pos[-1])
    return {
        "path": rel_path,
        "file": (g.get("asset", {}).get("extras") or {}).get("animation_file"),
        "samples": nf,
        "time_ok": bool(np.allclose(times, np.arange(nf) / 30.0, atol=1e-5)),
        "P": wt[:, jn], "Q": qnorm(wq[:, jn]), "t": lt[:, jn], "q": qnorm(lq[:, jn]),
        "rest_t": np.array([nodes[n].get("translation", (0, 0, 0)) for n in jn], float),
        "armature_world": (wt[:, par.get(jn[0], jn[0])], wq[:, par.get(jn[0], jn[0])]),
        "mesh": {"pos": np.concatenate(pos), "jnt": np.concatenate(jnt), "wts": np.concatenate(wts), "ibm": IBM,
                 "tris": np.concatenate(tris)},
    }


def clip_mesh(clip: dict, f: int) -> np.ndarray:
    """The animation GLB's own (reference) skinned mesh at sample f, in the clip frame (metres)."""
    mats = np.zeros((19, 4, 4))
    for j in range(19):
        mats[j] = trs(clip["P"][f, j], clip["Q"][f, j]) @ clip["mesh"]["ibm"][j]
    m = clip["mesh"]
    return skin_vertices(m["pos"], m["jnt"], m["wts"], mats)


def sim_pose(clip: dict, f: int, position=(0, 0, 0), yaw=0.0, root_motion=False) -> tuple[np.ndarray, np.ndarray]:
    """Engine `Body.joints` (AnimationPlayer.localJoints + rotate(yaw) + position) in metres, plus the
    matching world rotations q_yaw * Q_anim (the quantity the renderer needs and the engine does not yet keep)."""
    P = clip["P"][min(f, clip["samples"] - 1)].copy()
    if root_motion:
        d = P[0] - clip["P"][0, 0]
        P[:, 0] -= d[0]
        P[:, 2] -= d[2]
    qy = qyaw(yaw)
    Pw = qrot(qy, P) + np.asarray(position, float)
    Qw = qmul(np.broadcast_to(qy, (19, 4)), clip["Q"][min(f, clip["samples"] - 1)])
    return Pw, Qw


# ----------------------------------------------------------------------------- retargeting

def retarget_world(model: Model, P: np.ndarray, Q: np.ndarray, unit_m: float) -> dict:
    """Packet §4 form W: world joint positions P and world rotations Q (sim frame) -> local (t, q) of every
    character joint node, assuming the wrapper `model.wrapper(unit_m)` sits above the model root."""
    B = model.bind_rotations()
    S = model.rest_scales()
    Qc = qmul(Q, B)
    par = parents()
    out = {}
    for j in range(19):
        p = par[j]
        if p < 0:
            out[j] = (P[j] / unit_m, Qc[j])
        else:
            d = qrot(qconj(Qc[p]), P[j] - P[p]) / unit_m / S[p]
            out[j] = (d, qmul(qconj(Qc[p]), Qc[j]))
    return out


def retarget_local(model: Model, clip: dict, f: int, unit_m: float, position=(0, 0, 0), yaw=0.0,
                   root_motion=False) -> dict:
    """Packet §4 form L: per-joint local channels of the clip, conjugated by the parent's bind rotation."""
    B = model.bind_rotations()
    S = model.rest_scales()
    par = parents()
    f = min(f, clip["samples"] - 1)
    Pw, Qw = sim_pose(clip, f, position, yaw, root_motion)
    out = {}
    for j in range(19):
        p = par[j]
        if p < 0:
            out[j] = (Pw[j] / unit_m, qmul(Qw[j], B[j]))
        else:
            out[j] = (qrot(qconj(B[p]), clip["t"][f, j]) / unit_m / S[p],
                      qmul(qmul(qconj(B[p]), clip["q"][f, j]), B[j]))
    return out


def retarget_naive(model: Model, clip: dict, f: int, unit_m: float, position=(0, 0, 0), yaw=0.0,
                   root_motion=False) -> dict:
    """Counter-example: copy the animation's local channels onto the renamed bones unchanged."""
    par = parents()
    f = min(f, clip["samples"] - 1)
    Pw, Qw = sim_pose(clip, f, position, yaw, root_motion)
    return {j: (Pw[j] / unit_m, Qw[j]) if par[j] < 0 else (clip["t"][f, j] / unit_m, clip["q"][f, j])
            for j in range(19)}


LIMB_ROOTS = ("left-upper-arm", "right-upper-arm", "left-upper-leg", "right-upper-leg")
LIMB_CHAIN = ("left-forearm", "left-hand", "left-fingers", "left-lower-leg", "left-foot",
              "right-forearm", "right-hand", "right-fingers", "right-lower-leg", "right-foot")


def retarget_closed_form(clip: dict, f: int, unit_m: float, position=(0, 0, 0), yaw=0.0, root_motion=False) -> dict:
    """Packet §4.4 table form of L with B in {I, X180} (no per-model data): torso q, limb roots
    (w, z, -y, -x), limb chain (x, -y, -z, w); limb-chain translations (x, -y, -z)."""
    f = min(f, clip["samples"] - 1)
    Pw, Qw = sim_pose(clip, f, position, yaw, root_motion)
    names = joints()
    out = {0: (Pw[0] / unit_m, Qw[0])}
    for j in range(1, 19):
        x, y, z, w = clip["q"][f, j]
        t = clip["t"][f, j] / unit_m
        if names[j] in LIMB_ROOTS:
            out[j] = (t, np.array([w, z, -y, -x]))
        elif names[j] in LIMB_CHAIN:
            out[j] = (t * np.array([1, -1, -1]), np.array([x, -y, -z, w]))
        else:
            out[j] = (t, np.array([x, y, z, w]))
    return out


def retarget_naive_rename(model: Model, clip: dict, f: int, unit_m: float, position=(0, 0, 0), yaw=0.0,
                          root_motion=False) -> dict:
    """Counter-example: rename-only bone mapping that writes the clip's local rotations onto the model's
    joint nodes and keeps the model's own rest translations (what a plain name-mapped AnimationGroup does)."""
    par = parents()
    f = min(f, clip["samples"] - 1)
    Pw, Qw = sim_pose(clip, f, position, yaw, root_motion)
    out = {}
    for j in range(19):
        if par[j] < 0:
            out[j] = (Pw[j] / unit_m, Qw[j])
        else:
            out[j] = (np.asarray(model.nodes[model.jnode[j]].get("translation", (0, 0, 0)), float), clip["q"][f, j])
    return out


def retarget_rotation_only(model: Model, clip: dict, f: int, unit_m: float, position=(0, 0, 0), yaw=0.0,
                           root_motion=False) -> dict:
    """Counter-example: correct rotations (form L) but keep every non-pelvis joint at its rest offset."""
    out = retarget_local(model, clip, f, unit_m, position, yaw, root_motion)
    for j in range(1, 19):
        n = model.nodes[model.jnode[j]]
        out[j] = (np.asarray(n.get("translation", (0, 0, 0)), float), out[j][1])
    return out


def round_list(a, nd=6):
    return [round(float(x), nd) for x in np.asarray(a).ravel()]
