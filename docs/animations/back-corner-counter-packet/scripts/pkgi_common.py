"""Shared pure-numpy helpers for the Package I (back/corner lock-ups and 108/109 grab counters) packet.

Imported by `survey.py` (headless CPython) and `pkgi_review.py` (Blender 5.0.1's bundled Python), so both
use exactly the same clip decoding (`glb_tools.decode`, the forward kinematics of
`src/data/combat/clips.ts`) and the same engine transforms. Never writes anything.

Engine conventions (src/game/combat/geometry.ts, animation.ts, pairedMoves.ts):
- metres, +Y up, a clip starts facing +Z; `rotate(v, yaw)` is right-handed about +Y,
  `bearing(v) = atan2(v.x, v.z)`.
- With root motion on, `AnimationPlayer` moves the body by the pelvis travel and draws
  `frames[f] - travel(f)`, so a member's world joints are `root0 + rotate(frames[f], yaw)`; at a
  handoff the body keeps `root0 + rotate(travel(f), yaw)` and the next clip draws its own frame 0
  (frame-0 pelvis offset kept).
- `PairedMoves.prepare` / `Reversals.startGrabCounter` snap the receiver to
  `actor.root + rotate(placement.translation, actor.yaw)` with yaw `actor.yaw + placement.yaw`.
- A placement is (x, z, yaw) in actor-local metres/degrees (y = 0: both members on one surface).
"""
from __future__ import annotations

import math

import numpy as np

import glb_tools as gt

HEADINGS = (0.0, 90.0, 180.0, 275.0)


def ang(a: float) -> float:
    return (a + 180.0) % 360.0 - 180.0


def quat_y(yaw_deg: float) -> list:
    h = math.radians(yaw_deg) / 2
    return [0, round(math.sin(h), 10), 0, round(math.cos(h), 10)]


def frames(rel: str) -> np.ndarray:
    return gt.decode(rel)["frames"]


def world(pose: np.ndarray, root_xz, yaw: float) -> np.ndarray:
    """Engine world joints of one clip-space pose drawn at a body root (x, z) with a yaw."""
    out = gt.roty(pose, yaw)
    out[..., 0] += root_xz[0]
    out[..., 2] += root_xz[1]
    return out


def travel_xz(F: np.ndarray, f: int) -> np.ndarray:
    d = F[min(f, len(F) - 1), 0] - F[0, 0]
    return np.array([d[0], d[2]])


def rot_xz(v2, yaw: float) -> np.ndarray:
    """Engine `rotate` of a horizontal (x, z) vector."""
    return gt.roty(np.array([v2[0], 0.0, v2[1]]), yaw)[[0, 2]]


def receiver_root(actor_root, actor_yaw, placement):
    x, z, yaw = placement
    o = gt.roty(np.array([x, 0.0, z]), actor_yaw)
    return np.array([actor_root[0] + o[0], actor_root[1] + o[2]]), actor_yaw + yaw


def pair_world(A: np.ndarray, T: np.ndarray, fa: int, ft: int, placement, actor_root=(0.0, 0.0), actor_yaw=0.0):
    """World joints of a paired clip at (actor frame fa, target frame ft), both with root motion."""
    r_root, r_yaw = receiver_root(actor_root, actor_yaw, placement)
    return (world(A[min(fa, len(A) - 1)], actor_root, actor_yaw),
            world(T[min(ft, len(T) - 1)], r_root, r_yaw))


def max_cm(a: np.ndarray, b: np.ndarray) -> float:
    return round(float(np.max(np.linalg.norm(a - b, axis=-1)) * 100), 1)


def pelvis_cm(a: np.ndarray, b: np.ndarray) -> float:
    return round(float(np.linalg.norm(a[0] - b[0]) * 100), 1)


def align_placement(prev_target_world: np.ndarray, new_target_f0: np.ndarray, actor_root=(0.0, 0.0), actor_yaw=0.0,
                    yaw_range=None):
    """Placement (x, z, yaw) for a new pair whose receiver frame 0 best matches the receiver's current world
    pose (least-squares translation for each yaw, max-joint error minimised over yaw; y untouched)."""
    best = None
    grid = np.arange(-180.0, 180.0, 1.0) if yaw_range is None else np.arange(*yaw_range)
    for stage in (grid, None):
        if stage is None:
            y0 = best[2]
            stage = np.arange(y0 - 1.0, y0 + 1.0001, 0.1)
        for yaw in stage:
            q = gt.roty(new_target_f0, actor_yaw + yaw)
            d = prev_target_world - q
            t = np.array([d[:, 0].mean(), d[:, 2].mean()])
            # express the receiver root offset in the actor frame
            off = np.array([t[0] - actor_root[0], 0.0, t[1] - actor_root[1]])
            loc = gt.roty(off, -actor_yaw)
            cand = world(new_target_f0, t, actor_yaw + yaw)
            err = float(np.max(np.linalg.norm(cand - prev_target_world, axis=1)))
            if best is None or err < best[3]:
                best = (float(loc[0]), float(loc[2]), float(ang(yaw)), err)
    x, z, yaw, err = best
    return {"translation_m": [round(x, 3), 0.0, round(z, 3)], "yaw_degrees": round(yaw, 1),
            "receiver_max_joint_cm": round(err * 100, 1)}


def lockup_to_move(LA, LT, lock_place, MA, MT, move_place, lock_frames=None, headings=HEADINGS):
    """Handoff from a looping lock-up (any update) into a paired move that re-places the receiver.

    Lock-up clips carry no root travel here, so the actor body stays put; the move draws its frame 0.
    Returns the worst and frame-0 (loop point) jumps for actor and receiver, at every heading."""
    lock_frames = range(len(LA)) if lock_frames is None else lock_frames
    out = {}
    for h in headings:
        worst_a = worst_t = 0.0
        f0 = None
        for k in lock_frames:
            la, lt = pair_world(LA, LT, k, k, lock_place, (0.0, 0.0), h)
            ma, mt = pair_world(MA, MT, 0, 0, move_place, (0.0, 0.0), h)
            a, t = max_cm(la, ma), max_cm(lt, mt)
            if k == 0:
                f0 = (a, t, pelvis_cm(lt, mt))
            worst_a, worst_t = max(worst_a, a), max(worst_t, t)
        out[str(int(h))] = {"actor_f0_cm": f0[0], "receiver_f0_cm": f0[1], "receiver_pelvis_f0_cm": f0[2],
                            "actor_worst_cm": worst_a, "receiver_worst_cm": worst_t}
    vals = {json_key(v) for v in out.values()}
    return {"by_heading": out, "identical_at_headings": len(vals) == 1, **out["0"]}


def json_key(d):
    return tuple(sorted(d.items()))


def swap_handoff(MA, MT, move_place, RA, RT, rev_place, swap_frame=1, headings=HEADINGS):
    """REVERSALS §3.3 / pairedMoves.ts: at the attacker's reversal frame the defender (move receiver) keeps
    its body root and starts the reversal's actor clip; the attacker is re-placed as the reversal receiver
    relative to the defender. Returns defender/attacker jumps (cm) at each heading."""
    out = {}
    for h in headings:
        a_root = np.zeros(2)
        r_root, r_yaw = receiver_root(a_root, h, move_place)
        attacker_before = world(MA[min(swap_frame, len(MA) - 1)], a_root, h)
        defender_before = world(MT[min(swap_frame, len(MT) - 1)], r_root, r_yaw)
        d_root = r_root + rot_xz(travel_xz(MT, swap_frame), r_yaw)
        defender_after = world(RA[0], d_root, r_yaw)
        a2_root, a2_yaw = receiver_root(d_root, r_yaw, rev_place)
        attacker_after = world(RT[0], a2_root, a2_yaw)
        out[str(int(h))] = {"defender_cm": max_cm(defender_before, defender_after),
                            "attacker_cm": max_cm(attacker_before, attacker_after),
                            "attacker_pelvis_cm": pelvis_cm(attacker_before, attacker_after)}
    vals = {json_key(v) for v in out.values()}
    return {"by_heading": out, "identical_at_headings": len(vals) == 1, **out["0"]}


def swap_alignment(MA, MT, move_place, RA, RT, swap_frame=1):
    """Reversal placement (relative to the defender) that best continues the attacker's pose at the swap."""
    r_root, r_yaw = receiver_root(np.zeros(2), 0.0, move_place)
    attacker_before = world(MA[min(swap_frame, len(MA) - 1)], (0.0, 0.0), 0.0)
    d_root = r_root + rot_xz(travel_xz(MT, swap_frame), r_yaw)
    return align_placement(attacker_before, RT[0], d_root, r_yaw)


# Embedded GLB id -> repository path under assets/animations/. survey.py re-verifies every entry
# (asset.extras.animation_file == animations[0].extras.file == key).
FILES = {
    11892: "shared/grappling/lock-up/grapple-attempt-weak.glb",
    11893: "shared/grappling/lock-up/grapple-attempt-strong.glb",
    11737: "shared/standing/stances/standing-movement-style-0.glb",
    12519: "shared/standing/stances/back-to-a-stance-after-an-action-stances.glb",
    11905: "shared/grappling/lock-up/lock-up-actor.glb",
    11906: "shared/grappling/lock-up/lock-up-target.glb",
    11909: "shared/grappling/lock-up/lock-up-actor-kind-3.glb",
    11910: "shared/grappling/lock-up/lock-up-target-kind-3.glb",
    11911: "shared/grappling/lock-up/lock-up-actor-kind-9.glb",
    11912: "shared/grappling/lock-up/lock-up-target-kind-9.glb",
    11913: "unidentified/named-by-similarity/front-special-grapple-11913.glb",
    11914: "shared/turnbuckle/corner/stuck-in-the-corner-11914.glb",
    11915: "unidentified/named-by-similarity/reversal-11915-target.glb",
    11916: "unidentified/identical-to-known/reversal-11916.glb",
    11917: "shared/grappling/lock-up/lock-up-actor-kind-7.glb",
    11918: "shared/grappling/lock-up/lock-up-target-kind-7.glb",
    11919: "shared/grappling/lock-up/lock-up-actor-kind-10.glb",
    11920: "shared/grappling/lock-up/lock-up-target-kind-10.glb",
    11921: "shared/grappling/lock-up/lock-up-actor-kind-8.glb",
    11922: "shared/grappling/lock-up/lock-up-target-kind-8.glb",
    11923: "shared/grappling/lock-up/lock-up-actor-kind-11.glb",
    11924: "shared/grappling/lock-up/lock-up-target-kind-11.glb",
    11925: "shared/grappling/lock-up/lock-up-actor-kind-4.glb",
    11926: "shared/grappling/lock-up/lock-up-target-kind-4.glb",
    11927: "shared/grappling/lock-up/lock-up-actor-kind-12.glb",
    11928: "shared/grappling/lock-up/lock-up-target-kind-12.glb",
    11929: "shared/grappling/lock-up/lock-up-actor-kind-5.glb",
    11930: "shared/grappling/lock-up/lock-up-target-kind-5.glb",
    11933: "shared/grappling/lock-up/lock-up-actor-kind-13.glb",
    11934: "shared/grappling/lock-up/lock-up-target-kind-13.glb",
    11937: "shared/grappling/lock-up/lock-up-actor-kind-6.glb",
    11938: "shared/grappling/lock-up/lock-up-target-kind-6.glb",
    11939: "shared/grappling/lock-up/lock-up-11939.glb",
    11940: "shared/grappling/lock-up/lock-up-11940.glb",
    12438: "shared/grappling/lock-up/lock-up-12438.glb",
    11877: "shared/grappling/lock-up/blocking-a-grapple-attempt-kind-2.glb",
    11878: "shared/grappling/lock-up/blocking-a-grapple-attempt-kind-1.glb",
    11879: "shared/grappling/lock-up/blocking-a-grapple-attempt-11879.glb",
    11880: "shared/grappling/lock-up/blocking-a-grapple-attempt-11880.glb",
    11858: "shared/grappling/lock-up/countering-a-grapple-attempt-11858.glb",
    11859: "shared/grappling/lock-up/grapple-attempt-countered-11859.glb",
    11881: "shared/grappling/lock-up/countering-a-grapple-attempt-11881.glb",
    11882: "shared/grappling/lock-up/grapple-attempt-countered-11882.glb",
    12562: "shared/standing/stances/doubled-over-after-a-move.glb",
    12563: "shared/standing/stances/doubled-over-after-a-move-straightening-up.glb",
    12556: "shared/standing/stances/dazed-on-the-feet-kind-1.glb",
    12056: "shared/turnbuckle/corner/stuck-in-the-corner-kind-2.glb",
    12147: "shared/turnbuckle/corner/leaning-in-the-corner-kind-1.glb",
    12148: "shared/turnbuckle/corner/leaning-in-the-corner-kind-2.glb",
    12149: "shared/turnbuckle/corner/leaning-in-the-corner-kind-3.glb",
    12150: "shared/turnbuckle/corner/leaning-in-the-corner-kind-4.glb",
    12057: "shared/turnbuckle/corner/stuck-in-the-corner-kind-2-other-side.glb",
    12050: "shared/turnbuckle/corner/stuck-in-the-corner-kind-1.glb",
    12051: "shared/turnbuckle/corner/stuck-in-the-corner-kind-1-other-side.glb",
    12052: "shared/turnbuckle/corner/stuck-in-the-corner-12052.glb",
    12058: "shared/turnbuckle/corner/stuck-in-the-corner-kind-3.glb",
    12059: "shared/turnbuckle/corner/stuck-in-the-corner-kind-3-other-side.glb",
    12060: "shared/turnbuckle/corner/stuck-in-the-corner-stumbling-out.glb",
    14380: "moves/grappling/back-grapple/falling-back-drop.glb",
    14381: "moves/grappling/back-grapple/falling-back-drop-target.glb",
    14442: "moves/grappling/back-grapple/shin-breaker-01.glb",
    14443: "moves/grappling/back-grapple/shin-breaker-01-target.glb",
    14404: "moves/grappling/back-grapple/surfboard-stretch-back-weak.glb",
    14405: "moves/grappling/back-grapple/surfboard-stretch-back-weak-target.glb",
    14382: "moves/grappling/back-grapple/atomic-drop.glb",
    14383: "moves/grappling/back-grapple/atomic-drop-target.glb",
    14480: "moves/grappling/back-grapple/reverse-ddt-02.glb",
    14481: "moves/grappling/back-grapple/reverse-ddt-02-target.glb",
    14440: "moves/grappling/back-grapple/forearm-smash-back-weak.glb",
    14441: "moves/grappling/back-grapple/forearm-smash-back-weak-target.glb",
    14414: "moves/grappling/back-grapple/school-boy.glb",
    14415: "moves/grappling/back-grapple/school-boy-target.glb",
    14482: "moves/grappling/back-grapple/big-clothesline.glb",
    14483: "moves/grappling/back-grapple/big-clothesline-target.glb",
    14618: "moves/grappling/back-grapple/rear-naked-choke-back-strong.glb",
    14619: "moves/grappling/back-grapple/rear-naked-choke-back-strong-target.glb",
    14394: "moves/grappling/back-grapple/abdominal-stretch-back-weak.glb",
    14395: "moves/grappling/back-grapple/abdominal-stretch-back-weak-target.glb",
    14434: "moves/grappling/back-grapple/sideslam.glb",
    14435: "moves/grappling/back-grapple/sideslam-target.glb",
    14384: "moves/grappling/back-grapple/sleeper-hold-back-weak.glb",
    14385: "moves/grappling/back-grapple/sleeper-hold-back-weak-target.glb",
    14432: "moves/grappling/back-grapple/reverse-suplex-back-strong.glb",
    14433: "moves/grappling/back-grapple/reverse-suplex-back-strong-target.glb",
    17162: "moves/special/historic-back-drop.glb",
    17163: "moves/special/historic-back-drop-target.glb",
    14763: "moves/grappling/counters/counter-elbow-strike.glb",
    14764: "moves/grappling/counters/counter-elbow-strike-target.glb",
    14767: "moves/grappling/counters/counter-grapple.glb",
    14768: "moves/grappling/counters/counter-grapple-target.glb",
    14761: "moves/grappling/counters/counter-groin-kick.glb",
    14762: "moves/grappling/counters/counter-groin-kick-target.glb",
    14769: "moves/grappling/counters/counter-russian-leg-sweep.glb",
    14770: "moves/grappling/counters/counter-russian-leg-sweep-target.glb",
    17164: "moves/special/hip-push-escape-from-a-throw.glb",
    17165: "moves/special/hip-push-escape-from-a-throw-target.glb",
    15572: "moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak.glb",
    15573: "moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak-target.glb",
    15562: "moves/turnbuckle/front-grapple/knee-strikes.glb",
    15563: "moves/turnbuckle/front-grapple/knee-strikes-target.glb",
    15510: "moves/turnbuckle/front-grapple/foot-choke.glb",
    15511: "moves/turnbuckle/front-grapple/foot-choke-target.glb",
    15520: "moves/turnbuckle/front-grapple/10-punch.glb",
    15521: "moves/turnbuckle/front-grapple/10-punch-target.glb",
    15558: "moves/turnbuckle/front-grapple/mudhole-stomping.glb",
    15559: "moves/turnbuckle/front-grapple/mudhole-stomping-target.glb",
    15532: "moves/turnbuckle/front-grapple/eye-rake-on-ropes.glb",
    15533: "moves/turnbuckle/front-grapple/eye-rake-on-ropes-target.glb",
    15560: "moves/turnbuckle/front-grapple/walk-on-the-rope.glb",
    15561: "moves/turnbuckle/front-grapple/walk-on-the-rope-target.glb",
    15600: "moves/turnbuckle/front-grapple/superplex.glb",
    15601: "moves/turnbuckle/front-grapple/superplex-target.glb",
    15630: "moves/turnbuckle/front-grapple/super-rb-turnbuckle-front-strong.glb",
    15631: "moves/turnbuckle/front-grapple/super-rb-turnbuckle-front-strong-target.glb",
    15598: "moves/turnbuckle/front-grapple/super-ddt.glb",
    15599: "moves/turnbuckle/front-grapple/super-ddt-target.glb",
    15468: "moves/turnbuckle/front-grapple/flury-reversal-1-of-4-hh.glb",
    15469: "moves/turnbuckle/front-grapple/flury-reversal-1-of-4-hh-target.glb",
    15460: "moves/turnbuckle/front-grapple/flury-reversal-2-of-4.glb",
    15461: "moves/turnbuckle/front-grapple/flury-reversal-2-of-4-target.glb",
    15462: "moves/turnbuckle/front-grapple/flury-reversal-3-of-4.glb",
    15463: "moves/turnbuckle/front-grapple/flury-reversal-3-of-4-target.glb",
    15464: "moves/turnbuckle/front-grapple/flury-reversal-4-of-4.glb",
    15465: "moves/turnbuckle/front-grapple/flury-reversal-4-of-4-target.glb",
    15602: "moves/turnbuckle/front-grapple/superplex-reversal-1-of-3.glb",
    15603: "moves/turnbuckle/front-grapple/superplex-reversal-1-of-3-target.glb",
    15604: "moves/turnbuckle/front-grapple/superplex-reversal-2-of-3.glb",
    15605: "moves/turnbuckle/front-grapple/superplex-reversal-2-of-3-target.glb",
    15606: "moves/turnbuckle/front-grapple/superplex-reversal-3-of-3.glb",
    15607: "moves/turnbuckle/front-grapple/superplex-reversal-3-of-3-target.glb",
    13090: "unidentified/identical-to-known/chop-13090.glb",
    13091: "moves/standing/strikes/chop-02-weak-arm-strike.glb",
    15706: "moves/turnbuckle/back-grapple/forearm-smash-turnbuckle-back.glb",
    15707: "moves/turnbuckle/back-grapple/forearm-smash-turnbuckle-back-target.glb",
    15698: "moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back.glb",
    15699: "moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-target.glb",
    15700: "moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-reversal.glb",
    15701: "moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-reversal-target.glb",
    15704: "moves/turnbuckle/back-grapple/reverse-frankensteiner-reversal.glb",
    15705: "moves/turnbuckle/back-grapple/reverse-frankensteiner-reversal-target.glb",
}

def F(fid: int) -> np.ndarray:
    return frames(FILES[fid])


def end_handoff(X, root0, yaw0, next_pose, turn=0.0):
    """A member finishing clip X (root motion on) and starting a stance/next clip with an end turn.
    As-is: the next clip's frame 0 drawn at the body root (root0 + rotate(travel)), yaw0 + turn (AnimationPlayer).
    Re-based: the next clip's frame-0 pelvis placed horizontally on X's final drawn pelvis
    (AnimationPlayer.continueWith-style). Returns (as_is_cm, rebased_cm)."""
    last = world(X[-1], root0, yaw0)
    body = np.asarray(root0, float) + rot_xz(travel_xz(X, len(X) - 1), yaw0)
    asis = world(next_pose, body, yaw0 + turn)
    off = np.array([next_pose[0, 0], 0.0, next_pose[0, 2]])
    reb = world(next_pose - off, (last[0, 0], last[0, 2]), yaw0 + turn)
    return max_cm(last, asis), max_cm(last, reb)
