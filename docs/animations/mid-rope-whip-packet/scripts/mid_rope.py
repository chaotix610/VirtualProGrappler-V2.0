"""Mid-rope (rope-lean, state 23) Irish whip launch evidence.

    python3 -I docs/animations/mid-rope-whip-packet/scripts/mid_rope.py <analysis.json>

The rope-lean hold uses the front-corner lock-up 11913/11914 at [0, 0, 0.70] m / 180 deg. The corner whip chain is
11991/11992 (start, same placement) -> 11983/11984 (release, re-based on each half's end like continueWith). Actor
frame: actor at the origin facing +Z, receiver at +0.70 m with his back to the rope. The rope plane is the hold
receiver's furthest joint. Reports: the receiver's launch heading, the bodies' penetration past the rope plane when
the pair is rotated about the receiver's pelvis by 0-75 degrees (to aim a whip), and the rotation needed to aim at each
far corner from points along a rope (ring corners at +-2.30 m, rope line z = 2.30). Writes analysis.json.
"""
import json, math, sys
from pathlib import Path
sys.dont_write_bytecode = True
import numpy as np
REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / "docs/animations/back-hold-run-option-packet/scripts"))
import scan  # noqa: E402
import rig_tools as rt  # noqa: E402

def J(f): return scan.joints_only(scan.ANIM / rt.path_of(f))["P"]
def roty(v, deg):
    h = math.radians(deg); c, s = math.cos(h), math.sin(h); v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)

R0 = roty(J(11914), 180) + np.array([0, 0, 0.70]); A0 = J(11913)
SA, SR = J(11991), roty(J(11992), 180) + np.array([0, 0, 0.70])
RA, RR = J(11983), roty(J(11984), 180) + np.array([0, 0, 0.74])
RA = RA + (SA[-1, 0] - RA[0, 0]) * np.array([1, 0, 1]); RR = RR + (SR[-1, 0] - RR[0, 0]) * np.array([1, 0, 1])
rope = float(R0[0, :, 2].max()); pivot = R0[0, 0].copy()
d = RR[-1, 0] - RR[-6, 0]
out = {"rope_plane_actor_frame_m": round(rope, 3),
       "receiver_pelvis_path_cm": {"start": [round(SR[0, 0, 2] * 100, 1), round(SR[-1, 0, 2] * 100, 1)],
                                   "release": [round(RR[0, 0, 2] * 100, 1), round(RR[-1, 0, 2] * 100, 1)]},
       "launch_heading_from_inward_normal_deg": round(math.degrees(math.atan2(d[0], -d[2])), 2),
       "rotation_penetration_cm": {}, "far_corner_aim_deg": []}
for th in (0, 15, 30, 45, 60, 75):
    row = {}
    for phase, (A, R) in (("hold", (A0, R0)), ("start", (SA, SR)), ("release", (RA, RR))):
        pens = {who: float((roty(X - pivot, th) + pivot)[:, :, 2].max() - rope) * 100 for who, X in (("actor", A), ("receiver", R))}
        who = max(pens, key=pens.get)
        row[phase] = {"cm": round(pens[who], 1), "body": who}
    out["rotation_penetration_cm"][str(th)] = row
# Far corners from points along rope side 0 (z = 2.30, receiver facing -Z into the ring).
for x in (0.0, 0.5, 1.0, 1.5, 2.0):
    p = np.array([x, 2.30])
    angles = [abs(math.degrees(math.atan2(cx - p[0], -(cz - p[1])))) for cx, cz in ((-2.30, -2.30), (2.30, -2.30))]
    out["far_corner_aim_deg"].append({"x_m": x, "to_far_corners_deg": [round(a, 1) for a in angles]})
Path(sys.argv[1]).write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
