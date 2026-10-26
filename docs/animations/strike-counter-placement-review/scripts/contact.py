"""Bone-segment proximity between an actor clip and a placed target clip (review aid, metres).

Segments run from each joint to its catalog parent. Extremity segments end at the hand/finger/foot/head joints.
Frames advance on one shared clock; a clip shorter than the gameplay length holds its final sample.
"""
import math, sys
import pairs as P

PARENT = [None if j["parent"] is None else P.JOINTS.index(j["parent"]) for j in P.CATALOG["skeleton"]]
SEGS = [(i, p) for i, p in enumerate(PARENT) if p is not None]
TORSO = {P.JOINTS.index(n) for n in ("pelvis", "lower-abdomen", "upper-body", "neck")}


def segdist(a, b, c, d):
    """Closest distance between segments ab and cd (sampled; adequate for 2 cm review precision)."""
    best = 9e9
    for i in range(6):
        s = i / 5; p = [a[k] + (b[k]-a[k])*s for k in range(3)]
        cd = [d[k]-c[k] for k in range(3)]; L = sum(v*v for v in cd) or 1e-9
        t = max(0, min(1, sum((p[k]-c[k])*cd[k] for k in range(3)) / L))
        q = [c[k]+cd[k]*t for k in range(3)]
        best = min(best, math.dist(p, q))
    return best


def profile(actor, target, t, yaw, length):
    out = []
    for f in range(length):
        A = actor[min(f, len(actor)-1)]; T = [P.place(p, t, yaw) for p in target[min(f, len(target)-1)]]
        best = min((segdist(A[i], A[p], T[j], T[q]), i, j) for i, p in SEGS for j, q in SEGS)
        torso = min(segdist(A[i], A[p], T[j], T[q]) for i, p in SEGS if i in TORSO for j, q in SEGS if j in TORSO)
        pel = math.dist((A[0][0], A[0][2]), (T[0][0], T[0][2]))
        out.append((f, best[0], P.JOINTS[best[1]], P.JOINTS[best[2]], torso, pel))
    return out
