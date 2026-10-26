"""Least-squares static placement from reviewed contact constraints (review aid).

A constraint (frame, actor_joint, target_joint) says those joints meet on that shared-clock frame.
The fit is a 2D rigid transform about +Y (engine geometry.rotate convention); vertical placement stays 0
because the clips share the floor (feet at y = 0). Optional fixed_yaw constrains the rotation.
"""
import math
import numpy as np
import pairs as P


def fit(A, T, constraints, fixed_yaw=None):
    a = np.array([[A[min(f, len(A)-1)][P.JOINTS.index(ja)][k] for k in (0, 2)] for f, ja, jt in constraints])
    t = np.array([[T[min(f, len(T)-1)][P.JOINTS.index(jt)][k] for k in (0, 2)] for f, ja, jt in constraints])
    if fixed_yaw is None:
        ac, tc = a.mean(0), t.mean(0)
        # rotate t into a: x' = x c + z s, z' = z c - x s  ->  angle maximising alignment
        num = sum((tz*ax - tx*az) for (tx, tz), (ax, az) in zip(t-tc, a-ac))  # s coefficient
        den = sum((tx*ax + tz*az) for (tx, tz), (ax, az) in zip(t-tc, a-ac))  # c coefficient
        yaw = math.degrees(math.atan2(num, den))
    else:
        yaw = fixed_yaw
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    rt = np.stack([t[:, 0]*c + t[:, 1]*s, t[:, 1]*c - t[:, 0]*s], 1)
    off = (a - rt).mean(0)
    res = np.linalg.norm(a - (rt + off), axis=1)
    dy = [A[min(f, len(A)-1)][P.JOINTS.index(ja)][1] - T[min(f, len(T)-1)][P.JOINTS.index(jt)][1] for f, ja, jt in constraints]
    return yaw % 360, (float(off[0]), 0.0, float(off[1])), [round(float(r), 3) for r in res], [round(d, 3) for d in dy]
