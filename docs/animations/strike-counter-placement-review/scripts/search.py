"""Coarse capsule search over static target placements (review aid; final values are checked on meshes in Blender).

For each candidate (yaw, x, z) the target clip is placed in the actor frame (engine geometry.rotate convention)
and both clips run on one clock of max(CSV length) updates, each holding its final GLB sample.
core penetration: deepest overlap between torso/head/upper-leg capsules; gap: closest approach of any capsules.
"""
import json, sys
import numpy as np
import pairs as P

PARENT = [None if j["parent"] is None else P.JOINTS.index(j["parent"]) for j in P.CATALOG["skeleton"]]
SEGS = [(i, p) for i, p in enumerate(PARENT) if p is not None]
CORE_R = {"lower-abdomen": .15, "upper-body": .16, "neck": .11, "head": .10, "left-upper-leg": .08, "right-upper-leg": .08}
def radius(i): return CORE_R.get(P.JOINTS[i], .06 if "leg" in P.JOINTS[i] or "foot" in P.JOINTS[i] else .05)
CORE = np.array([P.JOINTS[i] in CORE_R for i, _ in SEGS] + [True])
RAD = np.array([radius(i) for i, _ in SEGS] + [.11])
S = 4  # samples per segment


def points(frames):
    """(F, segments*S, 3) sample points; one extra segment runs from the head joint to an estimated crown."""
    f = np.asarray(frames)
    a = np.stack([f[:, i] for i, _ in SEGS] + [f[:, P.JOINTS.index("head")]], 1)
    b = np.stack([f[:, p] for _, p in SEGS] + [2*f[:, P.JOINTS.index("head")] - f[:, P.JOINTS.index("neck")]], 1)
    t = np.linspace(0, 1, S)[None, None, :, None]
    return (a[:, :, None] + (b - a)[:, :, None] * t).reshape(len(f), -1, 3)


def clock(frames, length):
    return [frames[min(k, len(frames)-1)] for k in range(length)]


def evaluate(A, T, yaws, xs, zs, step=2):
    pa, pt = points(A)[::step], points(T)[::step]
    seg = np.repeat(np.arange(len(RAD)), S)
    rsum = RAD[seg][:, None] + RAD[seg][None, :]
    core = CORE[seg][:, None] & CORE[seg][None, :]
    out = []
    for yaw in yaws:
        c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw))
        rt = np.stack([pt[..., 0]*c + pt[..., 2]*s, pt[..., 1], pt[..., 2]*c - pt[..., 0]*s], -1)
        for x in xs:
            for z in zs:
                q = rt + np.array([x, 0, z])
                d = np.linalg.norm(pa[:, :, None] - q[:, None], axis=-1) - rsum  # (F, Na, Nt)
                pen = np.maximum(0, -np.where(core, d, 9).min(axis=(1, 2)))
                gap = d.min(axis=(1, 2))
                out.append((yaw, x, z, float(pen.max()), float(gap.min()), int((gap <= 0).sum()), float(np.maximum(0, -gap).max())))
    return out
