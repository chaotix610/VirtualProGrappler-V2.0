"""Grid search: placements that keep reviewed contacts while avoiding core penetration on every frame.

contacts: [(frame, actor_joint, target_joint)] -> 3D joint-centre distance should be small.
Score = max core penetration over the whole clock (capsules) and RMS contact distance; both reported.
"""
import numpy as np
import pairs as P, search as Sx


def solve(A, T, contacts, yaws, xs, zs, top=8):
    pa, pt = Sx.points(A), Sx.points(T)
    seg = np.repeat(np.arange(len(Sx.RAD)), Sx.S)
    rsum = Sx.RAD[seg][:, None] + Sx.RAD[seg][None, :]
    core = Sx.CORE[seg][:, None] & Sx.CORE[seg][None, :]
    ca = np.array([A[f][P.JOINTS.index(j)] for f, j, _ in contacts]) if contacts else np.zeros((0, 3))
    ct = np.array([T[f][P.JOINTS.index(j)] for f, _, j in contacts]) if contacts else np.zeros((0, 3))
    res = []
    for yaw in yaws:
        c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw))
        rot = lambda p: np.stack([p[..., 0]*c + p[..., 2]*s, p[..., 1], p[..., 2]*c - p[..., 0]*s], -1)
        rt, rc = rot(pt), rot(ct)
        for x in xs:
            for z in zs:
                off = np.array([x, 0, z])
                d = np.linalg.norm(pa[:, :, None] - (rt + off)[:, None], axis=-1) - rsum
                pen = np.maximum(0, -np.where(core, d, 9).min(axis=(1, 2)))
                cd = np.linalg.norm(ca - (rc + off), axis=1) if len(ca) else np.zeros(1)
                res.append((round(float(pen.max()), 3), round(float(np.sqrt((cd**2).mean())), 3), yaw, round(float(x), 2), round(float(z), 2), int((pen > 0.02).sum())))
    return res
