"""Shared helpers for the continuity & mat-gaps packet (pure Python + numpy, never writes a GLB).

Reuses `docs/characters/skinned-renderer-rig-packet/scripts/rig_tools.py` (GLB decoder with world rotations and local
channels, character models, glTF rigid skinning) unchanged, and adds:

* `fk(pelvis_m, pelvis_q, rot, trans)`: Form L forward kinematics of committed Body channels (catalog skeleton, the
  animation armature's identity bind), giving world joint positions/rotations. It reproduces `Body.pose` exactly.
* `retarget(model, pelvis_m, pelvis_q, rot, trans)`: rig packet section 4.3 (Form L) onto a character model, then
  rigid skinning with the skeleton-exact wrapper (0.01 m per model unit).
* the render-only cross-clip blend policies swept in Part A (`BlendSim`).

Conventions: metres, +Y up, right-handed, clips face +Z, quaternions glTF [x, y, z, w], game units = cm.
"""
from __future__ import annotations

import math
import sys

sys.dont_write_bytecode = True   # keep __pycache__ out of the repository (also for rig_tools.py)
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PACKET = HERE.parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

UNIT = 0.01
PARENTS = rt.parents()
JOINTS = rt.joints()
# Bones (child joint index) whose local translation is never animated in any GLB (rig packet section 1.3): their
# length is a rig constant. The six animated translation channels are lower-abdomen, upper-body, both upper arms and
# both upper legs (children of the pelvis / lower abdomen / upper body).
ANIMATED_T = {rt.J(n) for n in ("lower-abdomen", "upper-body", "left-upper-arm", "right-upper-arm", "left-upper-leg",
                                "right-upper-leg")}
FIXED_BONES = [j for j in range(1, 19) if j not in ANIMATED_T]


def _topological():
    order, seen = [], {0}
    while len(order) < 18:
        for j in range(1, 19):
            if j not in seen and PARENTS[j] in seen:
                order.append(j)
                seen.add(j)
    return tuple(order)


ORDER = _topological()   # parents before children (the catalog order lists e.g. left-lower-leg before its parent)


def qmul(a, b):
    return rt.qmul(np.asarray(a, float), np.asarray(b, float))


def qconj(q):
    return rt.qconj(np.asarray(q, float))


def qnorm(q):
    return rt.qnorm(np.asarray(q, float))


def qangle(a, b):
    """Rotation angle (degrees) between unit quaternions, sign-agnostic; works on [..., 4]."""
    d = np.abs(np.sum(np.asarray(a, float) * np.asarray(b, float), -1))
    return np.degrees(2 * np.arccos(np.clip(d, 0, 1)))


def qpow(q, t):
    """q^t for unit quaternions [..., 4] along the shortest arc (q and -q identical)."""
    q = np.array(q, float)
    flip = q[..., 3] < 0
    q[flip] *= -1
    w = np.clip(q[..., 3], -1, 1)
    ang = np.arccos(w)
    s = np.sin(ang)
    small = s < 1e-12
    axis = np.where(small[..., None], 0.0, q[..., :3] / np.where(small, 1, s)[..., None])
    t = np.asarray(t, float)
    out = np.concatenate([axis * np.sin(ang * t)[..., None], np.cos(ang * t)[..., None]], -1)
    return out


def slerp(a, b, t):
    a = np.asarray(a, float)
    b = np.array(b, float)
    neg = np.sum(a * b, -1) < 0
    b[neg] *= -1
    return qnorm(qmul(a, qpow(qmul(qconj(a), b), t)))


def fk(pelvis_m, pelvis_q, rot, trans):
    """World joint positions (metres) and rotations of Body channels.

    pelvis_m: world pelvis (metres, = Body.pose[0] / 100); pelvis_q: Body pelvisRotation (yaw included);
    rot: [19, 4] local rotations; trans: [19, 3] local translations in metres. Joint 0's entries are ignored."""
    P = np.zeros((19, 3))
    Q = np.zeros((19, 4))
    P[0], Q[0] = pelvis_m, pelvis_q
    for j in ORDER:
        p = PARENTS[j]
        P[j] = P[p] + rt.qrot(Q[p], trans[j])
        Q[j] = qmul(Q[p], rot[j])
    return P, qnorm(Q)


def bone_lengths(P):
    return np.array([np.linalg.norm(P[j] - P[PARENTS[j]]) for j in range(1, 19)])


_MODELS: dict = {}


def model(name):
    if name not in _MODELS:
        m = rt.Model(rt.MODELS / f"{name}.glb")
        _MODELS[name] = (m, m.bind_rotations(), m.rest_scales(), m.wrapper(UNIT))
    return _MODELS[name]


def retarget(name, pelvis_m, pelvis_q, rot, trans):
    """Rig packet section 4.3 Form L, then glTF rigid skinning: vertices (metres, engine frame) and joint world matrices."""
    m, B, S, W = model(name)
    local = {0: (np.asarray(pelvis_m) / UNIT, qmul(pelvis_q, B[0]))}
    for j in range(1, 19):
        p = PARENTS[j]
        local[j] = (rt.qrot(qconj(B[p]), trans[j]) / UNIT / S[p], qmul(qmul(qconj(B[p]), rot[j]), B[j]))
    jw = m.pose_world(local, W)
    return m.skin(jw), jw


def smoothstep(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


# ----------------------------------------------------------------------------- blend simulation

class Channels:
    """One committed pose: world pelvis (metres), pelvis world rotation, local rotations/translations (metres)."""
    __slots__ = ("pelvis", "pq", "rot", "trans")

    def __init__(self, pelvis, pq, rot, trans):
        self.pelvis = np.asarray(pelvis, float)
        self.pq = qnorm(np.asarray(pq, float))
        self.rot = qnorm(np.asarray(rot, float))
        self.trans = np.asarray(trans, float)

    @staticmethod
    def of(frame, snap=False):
        ch = frame["snapChannels"] if snap else frame["channels"]
        pose = frame["snapPose"] if snap else frame["pose"]
        return Channels(np.asarray(pose[0]) / 100.0, ch["pelvisRotation"], ch["rotations"], ch["translations"])

    def interp(self, other, a):
        """The current renderer between ticks: pelvis lerp, pelvis/local slerp, translation lerp (CombatCharacterRig)."""
        return Channels(self.pelvis + (other.pelvis - self.pelvis) * a, slerp(self.pq, other.pq, a),
                        slerp(self.rot, other.rot, a), self.trans + (other.trans - self.trans) * a)

    def world(self):
        return fk(self.pelvis, self.pq, self.rot, self.trans)


def swing_twist_y(q):
    """Split a world rotation into swing (axis in the XZ plane) and twist about world +Y: q = swing * twist."""
    q = np.asarray(q, float)
    t = np.array([0.0, q[1], 0.0, q[3]])
    n = np.linalg.norm(t)
    t = t / n if n > 1e-12 else np.array([0.0, 0.0, 0.0, 1.0])
    return qnorm(qmul(q, qconj(t))), t


def angle_of(q):
    return float(np.degrees(2 * np.arccos(min(1.0, abs(float(np.asarray(q)[3]))))))


UPRIGHT_DEG = 45.0        # pelvis tilt from the upright bind below which a pose counts as standing/upright


def flip_guard(off, max_change_deg):
    """Posture-flip guard: a switch whose pelvis world rotation changes by more than max_change_deg is drawn as
    today unless both poses are upright (an upright yaw snap, e.g. a run start or transit start, still blends)."""
    return max_change_deg is not None and off.pelvis_change_deg > max_change_deg and not off.upright


class Offset:
    """Render-only offset between a displayed pose S and an incoming pose C: rotations left-multiplied in the parent
    frame, translations additive. Root (pelvis world position) is never offset.

    Pelvis world rotation modes:
      * 'swing' (recommended VPG design): split both pelvis rotations into swing * twist about world +Y and decay only
        the swing offset; the drawn twist (yaw) is always today's interpolated twist, so the simulated yaw is exact.
      * 'world': decay the whole world offset (the drawn yaw lags the simulation during the blend).
      * 'none': the pelvis rotation is drawn exactly as today.
      * 'auto' (recommended): 'swing' when both poses are upright (pelvis tilt < UPRIGHT_DEG), else 'none'. The swing/twist
        split is only meaningful for an upright pelvis; for a sitting or lying body a yaw change leaks into the swing."""

    def __init__(self, S: Channels, C: Channels, pelvis="swing"):
        full = qnorm(qmul(S.pq, qconj(C.pq)))
        sS, _ = swing_twist_y(S.pq)
        sC, _ = swing_twist_y(C.pq)
        self.mode = pelvis
        self.pelvis_change_deg = angle_of(full)
        self.upright = angle_of(sS) < UPRIGHT_DEG and angle_of(sC) < UPRIGHT_DEG
        self.pelvis_swing_deg = angle_of(qmul(sS, qconj(sC)))
        self.pelvis_twist_deg = angle_of(swing_twist_y(full)[1])
        if pelvis == "auto":     # swing offset only between upright poses; tilted/lying pelvis drawn as today
            pelvis = "swing" if self.upright else "none"
        self.mode = pelvis
        self.pq = {"world": full, "swing": qnorm(qmul(sS, qconj(sC))), "none": np.array([0.0, 0.0, 0.0, 1.0])}[pelvis]
        self.rot = qnorm(qmul(S.rot, qconj(C.rot)))
        self.trans = S.trans - C.trans

    def pelvis(self, base_pq, ref_pq, k):
        if self.mode == "world":
            return qnorm(qmul(qpow(self.pq, k), base_pq))
        if self.mode == "none":
            return ref_pq
        sb, _ = swing_twist_y(base_pq)
        _, tr = swing_twist_y(ref_pq)
        blended, _ = swing_twist_y(qmul(qpow(self.pq, k), sb))   # re-impose today's twist: the yaw stays exact
        return qnorm(qmul(blended, tr))

    def apply(self, base: Channels, k: float, ref: Channels) -> Channels:
        """base with k (1 = full, 0 = none) of this offset; ref supplies today's pelvis twist."""
        return Channels(base.pelvis, self.pelvis(base.pq, ref.pq, max(k, 0.0)), qnorm(qmul(qpow(self.rot, max(k, 0.0)), base.rot)),
                        base.trans + self.trans * max(k, 0.0))


def is_clip_switch(prev, cur):
    return prev["player"] != cur["player"]


def is_loop_wrap(prev, cur):
    return prev["player"] == cur["player"] and cur["loop"] and cur["frame"] < prev["frame"]


def blend_window(frames, policy, alphas=(0.0, 0.25, 0.5, 0.75)):
    """What `CombatCharacterRig.applyPose` would draw under a render-only cross-clip blend policy.

    policy: dict(ticks=N, mode='offset'|'crossfade', curve='linear'|'smooth', exempt_snap=bool, loops=bool,
                 pelvis='auto'|'swing'|'world'|'none', max_change_deg=90 or None).
    A switch is a new AnimationPlayer between consecutive committed ticks (optionally also a loop wrap). The blend
    starts at the last outgoing tick k-1 from the pose displayed there (S) and lasts N ticks:
      * 'offset' (inertial offset decay): disp = (S - C0)^(1-w) applied to the incoming stream, C0 = first incoming
        sample; the incoming motion keeps its own velocity.
      * 'crossfade': disp = slerp(S frozen, incoming stream, w).
    N = 1 with a linear curve is exactly today's renderer (inter-tick slerp/lerp); N = 0 is a hard cut at k-1.
    The root is never blended: the pelvis world position is always today's interpolation of Body.pose[0]; with the
    default pelvis='auto' the drawn pelvis yaw is today's too (only an upright pelvis's tilt/roll offset decays). `flip_guard` draws a
    non-upright switch whose pelvis world rotation changes by more than max_change_deg exactly as today.
    `commitPose(true)` snaps are drawn exactly as today (from the snap pose) when exempt_snap is set.

    Returns dicts: tau, k, alpha, disp (Channels), ref (Channels, today's renderer)."""
    N = policy["ticks"]
    mode, curve = policy.get("mode", "offset"), policy.get("curve", "linear")
    exempt, loops = policy.get("exempt_snap", True), policy.get("loops", False)
    pelvis_mode, max_change = policy.get("pelvis", "auto"), policy.get("max_change_deg", 90.0)
    weight = (lambda x: x) if curve == "linear" else smoothstep
    out = []
    disp_end = Channels.of(frames[0])
    active = None
    for k in range(1, len(frames)):
        pf, cf = frames[k - 1], frames[k]
        cur = Channels.of(cf)
        snapped = bool(cf.get("snap")) and cf.get("snapChannels") is not None
        today_start = Channels.of(cf, True) if snapped else Channels.of(pf)
        switch = is_clip_switch(pf, cf) or (loops and is_loop_wrap(pf, cf))
        hard = False
        if switch and not (snapped and exempt):
            if N <= 0:
                active, hard = None, True
            elif N == 1 and curve == "linear":
                active = None
            else:
                inc0 = today_start if snapped else cur
                off = Offset(disp_end, inc0, pelvis_mode)
                if flip_guard(off, max_change):
                    active = None      # posture flip guard: draw exactly as today
                else:
                    active = {"t0": k - 1, "src": off if mode == "offset" else disp_end, "off": off, "dur": N,
                              "first": k, "inc0": inc0}
        elif snapped:
            active = None
        for a in alphas:
            tau = k - 1 + a
            ref = today_start.interp(cur, a)
            if hard:
                base = cur
            elif active is not None:
                if k == active["first"]:
                    base = today_start.interp(cur, a) if snapped else cur
                else:
                    base = Channels.of(pf).interp(cur, a)
            else:
                base = ref
            if active is not None and tau - active["t0"] < active["dur"]:
                w = weight((tau - active["t0"]) / active["dur"])
                src = active["src"]
                disp = src.apply(base, 1 - w, ref) if mode == "offset" else Channels(
                    base.pelvis, active["off"].pelvis(base.pq, ref.pq, 1 - w), slerp(src.rot, base.rot, w),
                    src.trans + (base.trans - src.trans) * w)
            else:
                disp = base
            disp = Channels(ref.pelvis, disp.pq, disp.rot, disp.trans)   # root stays authoritative
            out.append({"tau": tau, "k": k, "alpha": a, "disp": disp, "ref": ref})
        if active is not None and k - active["t0"] < active["dur"]:
            w = weight((k - active["t0"]) / active["dur"])
            src = active["src"]
            disp_end = src.apply(cur, 1 - w, cur) if mode == "offset" else Channels(
                cur.pelvis, active["off"].pelvis(cur.pq, cur.pq, 1 - w), slerp(src.rot, cur.rot, w),
                src.trans + (cur.trans - src.trans) * w)
        else:
            active = None
            disp_end = cur
    return out


def r(x, nd=3):
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, nd) for v in x]
    if x is None:
        return None
    return round(float(x), nd)
