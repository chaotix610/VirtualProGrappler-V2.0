"""Per-frame closest capsule contact for one candidate placement (review aid)."""
import numpy as np
import pairs as P, search as Sx

NAMES = [P.JOINTS[i] + "<" + P.JOINTS[p] for i, p in Sx.SEGS] + ["head-crown"]


def timeline(A, T, t, yaw):
    pa, pt = Sx.points(A), Sx.points(T)
    seg = np.repeat(np.arange(len(Sx.RAD)), Sx.S)
    rsum = Sx.RAD[seg][:, None] + Sx.RAD[seg][None, :]
    core = Sx.CORE[seg][:, None] & Sx.CORE[seg][None, :]
    c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw))
    q = np.stack([pt[..., 0]*c + pt[..., 2]*s, pt[..., 1], pt[..., 2]*c - pt[..., 0]*s], -1) + np.array(t)
    d = np.linalg.norm(pa[:, :, None] - q[:, None], axis=-1) - rsum
    out = []
    for f in range(len(d)):
        i, j = np.unravel_index(d[f].argmin(), d[f].shape)
        pen = max(0.0, -float(np.where(core, d[f], 9).min()))
        out.append((f, round(float(d[f].min()), 3), NAMES[seg[i]].split("<")[0], NAMES[seg[j]].split("<")[0], round(pen, 3)))
    return out
