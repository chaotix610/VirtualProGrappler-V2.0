"""Shared pure-numpy helpers for the Package J packet (apron lock-ups 145-152, whip wall crash 21, over the top
rope 112, apron corner continuation and handling-state inventory).

Imported by `survey.py` (headless CPython) and `pkgj_review.py` (Blender 5.0.1's bundled Python), so both use
exactly the same clip decoding (`glb_tools.decode`, the forward kinematics of `src/data/combat/clips.ts`) and the
same engine transforms. Never writes anything.

Engine conventions (src/game/combat/geometry.ts, animation.ts, pairedMoves.ts, location.ts):
- metres, +Y up, a clip starts facing +Z; `rotate(v, yaw)` is right-handed about +Y, `bearing(v) = atan2(v.x, v.z)`.
- With root motion on, `AnimationPlayer` moves the body by the pelvis x/z travel and draws `frames[f] - travel(f)`,
  so a member's world joints are `root0 + rotate(frames[f], yaw)` plus the member's base y (its surface height);
  clip y is never added to the base. At a handoff the body keeps `root0 + rotate(travel(f), yaw)` and the next clip
  draws its own frame 0 (frame-0 pelvis offset kept) unless it is re-based (`continueWith`).
- `PairedMoves.prepare` snaps the receiver to `actor.root + rotate(placement.translation, actor.yaw)` with yaw
  `actor.yaw + placement.yaw`. A placement here is (x, z, yaw) in actor-local metres/degrees. The y component is a
  surface-height difference supplied by the wrestlers' own locations (Package H inc 2 decision 1).
- Surfaces (MOVEMENT 2.2, nm-ring-geometry.csv `surfaces`): floor y = 0, ring mat and apron y = 0.90 m. At the end of
  every clip the location code resets base y to its surface (MOVEMENT 5.4).
"""
from __future__ import annotations

import math

import numpy as np

import glb_tools as gt

HEADINGS = (0.0, 90.0, 180.0, 275.0)

# Ring geometry, metres (nm-ring-geometry.csv; MOVEMENT 2.4-2.6; src/data/combat/movement.ts; collision.ts)
MAT = 0.90                 # ring mat and apron surface (floor = 0)
ROPE = 2.30                # rope planes x / z = +-2.30
ROPE_LINES = (0.45, 0.85, 1.25)  # rope heights above the mat used by the Package I/J props
ROPE_TOP = 1.30            # rope wall band 90-220 units: the mat to 1.30 m above it
APRON_IN, APRON_OUT = 2.35, 2.95   # apron box (radial), +-2.08 along the side
APRON_TRACK = 2.65         # 1D apron track radial (movement.ts: (zMin + zMax) / 2)
APRON_LIMIT = 1.78         # tangential clamp (xMax - 30)
APRON_BOX_HALF = 2.08
SKIRT = 2.80               # ring skirt (floor walls, band 0-90)
POST = 2.80                # posts at (+-2.80, +-2.80)
BODY_RADIUS = 0.30         # collision.ts wall sphere
RING_LIMIT = ROPE - BODY_RADIUS   # 2.00: deepest root/pelvis position a standing ring wrestler reaches toward a rope
BARRICADE = 5.30


def ang(a: float) -> float:
    return (a + 180.0) % 360.0 - 180.0


def quat_y(yaw_deg: float) -> list:
    h = math.radians(yaw_deg) / 2
    return [0, round(math.sin(h), 10), 0, round(math.cos(h), 10)]


def frames(rel: str) -> np.ndarray:
    return gt.decode(rel)["frames"]


def world(pose: np.ndarray, root_xz, yaw: float, base_y: float = 0.0) -> np.ndarray:
    """Engine world joints of one clip-space pose drawn at a body root (x, z) with a yaw and a surface height."""
    out = gt.roty(pose, yaw)
    out[..., 0] += root_xz[0]
    out[..., 1] += base_y
    out[..., 2] += root_xz[1]
    return out


def travel_xz(F: np.ndarray, f: int) -> np.ndarray:
    d = F[min(f, len(F) - 1), 0] - F[0, 0]
    return np.array([d[0], d[2]])


def rot_xz(v2, yaw: float) -> np.ndarray:
    """Engine `rotate` of a horizontal (x, z) vector."""
    return gt.roty(np.array([v2[0], 0.0, v2[1]]), yaw)[[0, 2]]


def receiver_root(actor_root, actor_yaw, placement):
    x, z, yaw = placement[:3]
    o = gt.roty(np.array([x, 0.0, z]), actor_yaw)
    return np.array([actor_root[0] + o[0], actor_root[1] + o[2]]), actor_yaw + yaw


def actor_root_from_receiver(receiver_root_xz, receiver_yaw, placement):
    """Inverse of receiver_root: the actor root/yaw that puts the receiver at a fixed anchor."""
    x, z, yaw = placement[:3]
    a_yaw = receiver_yaw - yaw
    o = rot_xz((x, z), a_yaw)
    return np.asarray(receiver_root_xz, float) - o, a_yaw


def pair_world(A, T, fa, ft, placement, actor_root=(0.0, 0.0), actor_yaw=0.0, ya=0.0, yt=0.0):
    r_root, r_yaw = receiver_root(actor_root, actor_yaw, placement)
    return (world(A[min(fa, len(A) - 1)], actor_root, actor_yaw, ya),
            world(T[min(ft, len(T) - 1)], r_root, r_yaw, yt))


def max_cm(a: np.ndarray, b: np.ndarray) -> float:
    return round(float(np.max(np.linalg.norm(a - b, axis=-1)) * 100), 1)


def pelvis_cm(a: np.ndarray, b: np.ndarray) -> float:
    return round(float(np.linalg.norm(a[0] - b[0]) * 100), 1)


def align_placement(prev_target_world, new_target_f0, actor_root=(0.0, 0.0), actor_yaw=0.0, yaw_range=None):
    """Placement (x, z, yaw) for a new pair whose receiver frame 0 best matches the receiver's current world pose
    (least-squares horizontal translation for each yaw, max-joint error minimised over yaw; y untouched)."""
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
            off = np.array([t[0] - actor_root[0], 0.0, t[1] - actor_root[1]])
            loc = gt.roty(off, -actor_yaw)
            cand = world(new_target_f0, t, actor_yaw + yaw)
            cand[:, 1] = new_target_f0[:, 1]
            ref = prev_target_world.copy()
            err = float(np.max(np.linalg.norm(cand - ref, axis=1)))
            if best is None or err < best[3]:
                best = (float(loc[0]), float(loc[2]), float(ang(yaw)), err)
    x, z, yaw, err = best
    return {"translation_m": [round(x, 3), 0.0, round(z, 3)], "yaw_degrees": round(yaw, 1),
            "receiver_max_joint_cm": round(err * 100, 1)}


def json_key(d):
    return tuple(sorted(d.items()))


def lockup_to_move(LA, LT, lock_place, MA, MT, move_place, lock_frames=None, headings=HEADINGS):
    """Handoff from a looping lock-up (any update) into a paired move that re-places the receiver (actor root fixed,
    both on one surface). Returns the worst and loop-point jumps for actor and receiver, at every heading."""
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


def counter_handoff(LA, LT, lock_place, CA, CT, counter_place, headings=HEADINGS, lock_frame=0):
    """Immediate own-slot counter (REVERSALS 3.1, apron 148/152 like back 84/85): the defender (lock-up receiver)
    keeps its body root and yaw and starts the counter's actor clip; the attacker (lock-up actor) is re-placed as
    the counter's receiver relative to the defender."""
    out = {}
    for h in headings:
        la, lt = pair_world(LA, LT, lock_frame, lock_frame, lock_place, (0.0, 0.0), h)
        d_root, d_yaw = receiver_root((0.0, 0.0), h, lock_place)
        ca, ct = pair_world(CA, CT, 0, 0, counter_place, d_root, d_yaw)
        out[str(int(h))] = {"defender_cm": max_cm(lt, ca), "attacker_cm": max_cm(la, ct), "attacker_pelvis_cm": pelvis_cm(la, ct)}
    vals = {json_key(v) for v in out.values()}
    return {"by_heading": out, "identical_at_headings": len(vals) == 1, **out["0"]}


def counter_alignment(LA, LT, lock_place, CT, lock_frame=0):
    """Counter placement (relative to the defender) that best continues the attacker's lock-up pose."""
    la, _ = pair_world(LA, LT, lock_frame, lock_frame, lock_place)
    d_root, d_yaw = receiver_root((0.0, 0.0), 0.0, lock_place)
    return align_placement(la, CT[0], d_root, d_yaw)


def end_handoff(X, root0, yaw0, next_pose, turn=0.0, base0=0.0, base1=None):
    """A member finishing clip X (root motion on) and starting a stance/next clip with an end turn and the location
    code's surface. As-is: next frame 0 at the body root (root0 + rotate(travel)), yaw0 + turn (AnimationPlayer).
    Re-based: next frame-0 pelvis placed horizontally on X's final drawn pelvis (continueWith). Returns
    (as_is_cm, rebased_cm, vertical_pop_cm) where the pop is the pelvis height change caused by the surface reset."""
    base1 = base0 if base1 is None else base1
    last = world(X[-1], root0, yaw0, base0)
    body = np.asarray(root0, float) + rot_xz(travel_xz(X, len(X) - 1), yaw0)
    asis = world(next_pose, body, yaw0 + turn, base1)
    off = np.array([next_pose[0, 0], 0.0, next_pose[0, 2]])
    reb = world(next_pose - off, (last[0, 0], last[0, 2]), yaw0 + turn, base1)
    return max_cm(last, asis), max_cm(last, reb), round(float((asis[0, 1] - last[0, 1]) * 100), 1)


# ----------------------------------------------------------------------------- world anchors (side 0, +Z)

def apron_anchor(placement, apron_member="receiver", tangential=0.0):
    """World roots on ring side 0 for an apron pair: the apron member stands on the 1D track (x = tangential,
    z = 2.65) facing the ring (yaw 180, inward), the other member is derived from the placement.
    Returns (actor_root, actor_yaw, receiver_root, receiver_yaw)."""
    track = np.array([tangential, APRON_TRACK])
    if apron_member == "receiver":
        a_root, a_yaw = actor_root_from_receiver(track, 180.0, placement)
        return a_root, a_yaw, track, 180.0
    r_root, r_yaw = receiver_root(track, 180.0, placement)
    return track, 180.0, r_root, r_yaw


FRONT_LOCKUP = (0.0, 0.74, 180.0)
KIND8, KIND8_REL, KIND4, KIND4_REL = (11921, 11922), (11923, 11924), (11925, 11926), (11927, 11928)

# (label, actor, target, slots / users, lock-up kind it continues, role note)
APRON_MOVES = [
    ("Club to Chest", 16827, 16828, "145: Rock, Austin, Undertaker, Kane", "kind8", "move"),
    ("Suplex to Inside", 16825, 16826, "146: Rock, Austin, Undertaker, Kane", "kind8", "move"),
    ("Suplex to Inside, reversal into ring (record 721)", 16829, 16830, "unassigned in the four movesets", "kind8", "move"),
    ("Arm Breaker", 16841, 16842, "149: Rock", "kind4", "move"),
    ("Guillotine", 16839, 16840, "149: Austin, Undertaker, Kane; 150: Rock", "kind4", "move"),
    ("Guillotine Drop", 16837, 16838, "150: Austin, Undertaker, Kane", "kind4", "move"),
    ("Chokeslam to Outside", 16853, 16854, "151: Undertaker", "kind4", "move"),
    ("Suplex to Outside", 16843, 16844, "category survey (not in the four movesets)", "kind4", "move"),
    ("Powerbomb to Outside", 16855, 16856, "category survey", "kind4", "move"),
    ("Tiger Driver to Outside", 16857, 16858, "category survey", "kind4", "move"),
    ("Sunset Flip Over Ropes", 16835, 16836, "category survey", "kind4", "move"),
    ("Praying Rope Walk", 16847, 16848, "category survey (part 1)", "kind4", "move"),
    ("Suplex Reverse", 16831, 16832, "148: Rock, Austin (defender on the apron)", "kind8", "counter"),
    ("Suplex Reverse to Outside", 16833, 16834, "148: Undertaker, Kane (defender on the apron)", "kind8", "counter"),
    ("Suplex Reversal to Inside", 16859, 16860, "152: Rock, Austin, Undertaker, Kane (defender in the ring)", "kind4", "counter"),
]
SANDBOX_MOVES = {"Club to Chest", "Suplex to Inside", "Arm Breaker", "Guillotine", "Guillotine Drop", "Chokeslam to Outside",
                 "Suplex Reverse", "Suplex Reverse to Outside", "Suplex Reversal to Inside"}


def move_anchor(kind, role, lock_place, move_place):
    """World roots on side 0 for an apron move/counter at its lock-up anchor.
    Moves: kind 8 actor in the ring (derived from the apron receiver on the track), kind 4 actor on the track.
    Counters (own slot, defender keeps its lock-up root): 148 = kind-8 receiver (apron), 152 = kind-4 receiver (ring).
    Returns (actor_root, actor_yaw, receiver_root, receiver_yaw, (actor_start, receiver_start))."""
    if role == "move":
        if kind == "kind8":
            a_root, a_yaw, _, _ = apron_anchor(lock_place, "receiver")
            starts = ("ring", "apron")
        else:
            a_root, a_yaw, _, _ = apron_anchor(lock_place, "actor")
            starts = ("apron", "ring")
    else:
        if kind == "kind8":
            _, _, a_root, a_yaw = apron_anchor(lock_place, "receiver")
            starts = ("apron", "ring")
        else:
            _, _, a_root, a_yaw = apron_anchor(lock_place, "actor")
            starts = ("ring", "apron")
    r_root, r_yaw = receiver_root(a_root, a_yaw, move_place)
    return np.asarray(a_root, float), a_yaw, r_root, r_yaw, starts


# Embedded GLB id -> repository path under assets/animations/. survey.py re-verifies every entry
# (asset.extras.animation_file == animations[0].extras.file == key).
FILES = {
    11892: "shared/grappling/lock-up/grapple-attempt-weak.glb",
    11893: "shared/grappling/lock-up/grapple-attempt-strong.glb",
    11902: "shared/apron/standing-on-apron/grapple-attempt-kind-5.glb",
    11903: "shared/apron/standing-on-apron/grapple-attempt.glb",
    11737: "shared/standing/stances/standing-movement-style-0.glb",
    12519: "shared/standing/stances/back-to-a-stance-after-an-action-stances.glb",
    11745: "unidentified/unnamed/unnamed-11745.glb",
    11754: "shared/standing/walking/walk-sideways-one-side-movement-style-0.glb",
    11757: "shared/standing/walking/walk-sideways-other-side-movement-style-0.glb",
    11905: "shared/grappling/lock-up/lock-up-actor.glb",
    11906: "shared/grappling/lock-up/lock-up-target.glb",
    11907: "shared/grappling/lock-up/lock-up-actor-kind-2.glb",
    11908: "shared/grappling/lock-up/lock-up-target-kind-2.glb",
    11921: "shared/grappling/lock-up/lock-up-actor-kind-8.glb",
    11922: "shared/grappling/lock-up/lock-up-target-kind-8.glb",
    11923: "shared/grappling/lock-up/lock-up-actor-kind-11.glb",
    11924: "shared/grappling/lock-up/lock-up-target-kind-11.glb",
    11925: "shared/grappling/lock-up/lock-up-actor-kind-4.glb",
    11926: "shared/grappling/lock-up/lock-up-target-kind-4.glb",
    11927: "shared/grappling/lock-up/lock-up-actor-kind-12.glb",
    11928: "shared/grappling/lock-up/lock-up-target-kind-12.glb",
    16825: "moves/ringside/grapple-to-apron/suplex-to-inside-grapple-to-apron.glb",
    16826: "moves/ringside/grapple-to-apron/suplex-to-inside-grapple-to-apron-target.glb",
    16827: "moves/ringside/grapple-to-apron/club-to-chest.glb",
    16828: "moves/ringside/grapple-to-apron/club-to-chest-target.glb",
    16829: "moves/ringside/grapple-to-apron/suplex-to-inside-suplex-reversal-into-ring.glb",
    16830: "moves/ringside/grapple-to-apron/suplex-to-inside-suplex-reversal-into-ring-target.glb",
    16831: "moves/apron/grapple-from-apron/suplex-reverse.glb",
    16832: "moves/apron/grapple-from-apron/suplex-reverse-target.glb",
    16833: "moves/apron/grapple-from-apron/suplex-reverse-to-outside.glb",
    16834: "moves/apron/grapple-from-apron/suplex-reverse-to-outside-target.glb",
    16835: "moves/apron/grapple-from-apron/sunset-flip-over-ropes.glb",
    16836: "moves/apron/grapple-from-apron/sunset-flip-over-ropes-target.glb",
    16837: "moves/apron/grapple-from-apron/guillotine-drop.glb",
    16838: "moves/apron/grapple-from-apron/guillotine-drop-target.glb",
    16839: "moves/apron/grapple-from-apron/guillotine-apron-strong-grapple.glb",
    16840: "moves/apron/grapple-from-apron/guillotine-apron-strong-grapple-target.glb",
    16841: "moves/apron/grapple-from-apron/arm-breaker-apron-strong-grapple.glb",
    16842: "moves/apron/grapple-from-apron/arm-breaker-apron-strong-grapple-target.glb",
    16843: "moves/apron/grapple-from-apron/suplex-to-outside.glb",
    16844: "moves/apron/grapple-from-apron/suplex-to-outside-target.glb",
    16845: "unidentified/named-by-similarity/arm-breaker-16845.glb",
    16846: "unidentified/named-by-similarity/arm-breaker-16846-target.glb",
    16847: "moves/apron/grapple-from-apron/praying-rope-walk.glb",
    16848: "moves/apron/grapple-from-apron/praying-rope-walk-target.glb",
    16849: "moves/apron/grapple-from-apron/praying-rope-walk-part-2.glb",
    16850: "moves/apron/grapple-from-apron/praying-rope-walk-part-2-target.glb",
    16851: "unidentified/unnamed/unnamed-16851.glb",
    16852: "unidentified/unnamed/unnamed-16852.glb",
    16853: "moves/apron/grapple-from-apron/chokeslam-to-outside.glb",
    16854: "moves/apron/grapple-from-apron/chokeslam-to-outside-target.glb",
    16855: "moves/apron/grapple-from-apron/powerbomb-to-outside.glb",
    16856: "moves/apron/grapple-from-apron/powerbomb-to-outside-target.glb",
    16857: "moves/apron/grapple-from-apron/tiger-driver-to-outside.glb",
    16858: "moves/apron/grapple-from-apron/tiger-driver-to-outside-target.glb",
    16859: "moves/ringside/grapple-to-apron/suplex-reversal-to-inside.glb",
    16860: "moves/ringside/grapple-to-apron/suplex-reversal-to-inside-target.glb",
    11890: "shared/apron/grapples/grappling-from-the-apron-kind-1.glb",
    11891: "shared/apron/grapples/grappled-from-the-apron-kind-1.glb",
    16870: "moves/special/unused-special.glb",
    16871: "unidentified/named-by-similarity/grappled-across-the-ropes.glb",
    12003: "shared/running/collisions/running-into-the-ring-steps-kind-3.glb",
    12004: "shared/running/collisions/running-into-the-ring-steps-kind-2.glb",
    12005: "shared/running/collisions/running-into-the-ring-steps-kind-1.glb",
    12006: "shared/running/collisions/running-into-the-ring-steps-12006.glb",
    12007: "shared/running/collisions/running-into-the-ring-steps-12007.glb",
    11839: "shared/running/running/run-movement-styles-0-to-3.glb",
    12556: "shared/standing/stances/dazed-on-the-feet-kind-1.glb",
    12557: "shared/standing/stances/dazed-on-the-feet-kind-2.glb",
    12558: "shared/standing/stances/dazed-on-the-feet-kind-3.glb",
    12562: "shared/standing/stances/doubled-over-after-a-move.glb",
    12143: "shared/ropes/falling-over-the-top-rope-kind-1.glb",
    12144: "shared/ropes/falling-over-the-top-rope-kind-2.glb",
    12145: "shared/ropes/falling-over-the-top-rope-kind-3.glb",
    12146: "shared/ropes/falling-over-the-top-rope-kind-4.glb",
    12151: "shared/ropes/falling-over-the-top-rope-kind-5.glb",
    12152: "shared/ropes/falling-over-the-top-rope-kind-6.glb",
    12908: "shared/ropes/falling-over-the-top-rope-kind-7.glb",
    12909: "shared/ropes/falling-over-the-top-rope-kind-8.glb",
    12911: "shared/ropes/falling-over-the-top-rope-kind-9.glb",
    12162: "shared/ropes/falling-over-the-top-rope-12162.glb",
    12163: "shared/ropes/falling-over-the-top-rope-12163.glb",
    13054: "shared/ropes/falling-over-the-top-rope-13054.glb",
    13055: "shared/ropes/falling-over-the-top-rope-13055.glb",
    13056: "shared/ropes/falling-over-the-top-rope-13056.glb",
    13057: "shared/ropes/falling-over-the-top-rope-13057.glb",
    13058: "shared/ropes/falling-over-the-top-rope-13058.glb",
    13059: "shared/ropes/falling-over-the-top-rope-13059.glb",
    13060: "shared/ropes/falling-over-the-top-rope-13060.glb",
    13061: "shared/ropes/falling-over-the-top-rope-13061.glb",
    12910: "shared/apron/standing-on-apron/on-the-apron-12910.glb",
    12126: "shared/apron/standing-on-apron/on-the-apron-kind-6.glb",
    12877: "shared/ground/lying/lying-on-the-mat-pose-1.glb",
    12878: "shared/ground/lying/lying-on-the-mat-pose-2.glb",
    12886: "shared/ground/lying/lying-on-the-mat-pose-10.glb",
    12907: "shared/hit-reactions/hit-by-a-strike-other-reaction-kind-8.glb",
    12093: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-12093.glb",
    12094: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-from-outside-the-ring-kind-1.glb",
    12095: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-12095.glb",
    12096: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-from-outside-the-ring-kind-2.glb",
    12097: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-getting-down-from-outside-the-ring-kind-2.glb",
    12098: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-getting-down-from-outside-the-ring-kind-1.glb",
    12092: "shared/turnbuckle/climbing/springing-onto-the-turnbuckle-crouching-on-top.glb",
    12056: "shared/turnbuckle/corner/stuck-in-the-corner-kind-2.glb",
    12057: "shared/turnbuckle/corner/stuck-in-the-corner-kind-2-other-side.glb",
    12050: "shared/turnbuckle/corner/stuck-in-the-corner-kind-1.glb",
    12058: "shared/turnbuckle/corner/stuck-in-the-corner-kind-3.glb",
    12147: "shared/turnbuckle/corner/leaning-in-the-corner-kind-1.glb",
    12148: "shared/turnbuckle/corner/leaning-in-the-corner-kind-2.glb",
    12149: "shared/turnbuckle/corner/leaning-in-the-corner-kind-3.glb",
    12150: "shared/turnbuckle/corner/leaning-in-the-corner-kind-4.glb",
    12060: "shared/turnbuckle/corner/stuck-in-the-corner-stumbling-out.glb",
    11909: "shared/grappling/lock-up/lock-up-actor-kind-3.glb",
    11910: "shared/grappling/lock-up/lock-up-target-kind-3.glb",
    11913: "unidentified/named-by-similarity/front-special-grapple-11913.glb",
    11914: "shared/turnbuckle/corner/stuck-in-the-corner-11914.glb",
    11917: "shared/grappling/lock-up/lock-up-actor-kind-7.glb",
    11918: "shared/grappling/lock-up/lock-up-target-kind-7.glb",
    13829: "moves/grappling/front-grapple/oklahoma-slam.glb",
    13830: "moves/grappling/front-grapple/oklahoma-slam-target.glb",
    13831: "moves/grappling/front-grapple/oklahoma-slam-part-2.glb",
    13832: "moves/grappling/front-grapple/oklahoma-slam-part-2-target.glb",
    13475: "moves/grappling/front-grapple/rope-drop-clothesline.glb",
    13476: "moves/grappling/front-grapple/rope-drop-clothesline-target.glb",
    13477: "moves/grappling/front-grapple/rope-drop-clothesline-part-2.glb",
    13478: "moves/grappling/front-grapple/rope-drop-clothesline-part-2-target.glb",
    12061: "unidentified/unnamed/unnamed-12061.glb",
    12062: "shared/hit-reactions/hit-by-a-strike-other-reaction-kind-1.glb",
    12063: "unidentified/unnamed/unnamed-12063.glb",
    12064: "shared/hit-reactions/hit-by-a-strike-other-reaction-kind-2.glb",
    12065: "unidentified/unnamed/unnamed-12065.glb",
    12066: "unidentified/unnamed/unnamed-12066.glb",
    12067: "unidentified/unnamed/unnamed-12067.glb",
    12068: "unidentified/unnamed/unnamed-12068.glb",
    12069: "unidentified/unnamed/unnamed-12069.glb",
    12070: "unidentified/unnamed/unnamed-12070.glb",
    12071: "unidentified/unnamed/unnamed-12071.glb",
    12072: "unidentified/unnamed/unnamed-12072.glb",
    12073: "unidentified/unnamed/unnamed-12073.glb",
    12099: "shared/grappling/lock-up/leaping-onto-the-target-from-the-lock-up-kind-1.glb",
    12100: "unidentified/unnamed/unnamed-12100.glb",
    12101: "shared/grappling/lock-up/leaping-onto-the-target-from-the-lock-up-kind-2.glb",
    12102: "unidentified/unnamed/unnamed-12102.glb",
    11991: "shared/irish-whip/irish-whip-actor-start-kind-2.glb",
    11992: "shared/irish-whip/irish-whip-target-11992.glb",
    11993: "shared/irish-whip/irish-whip-actor-start-kind-4.glb",
    11994: "shared/irish-whip/irish-whip-target-11994.glb",
    12559: "shared/standing/stances/dazed-on-the-feet-kind-4.glb",
    15600: "moves/turnbuckle/front-grapple/superplex.glb",
    15601: "moves/turnbuckle/front-grapple/superplex-target.glb",
    15698: "moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back.glb",
    15699: "moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-target.glb",
}


_SCAN: dict = {}


def path_of(fid: int) -> str:
    """FILES entry, else the GLB whose embedded `asset.extras.animation_file` equals fid (header scan, cached)."""
    if fid in FILES:
        return FILES[fid]
    if not _SCAN:
        for p in sorted(gt.ASSETS.rglob("*.glb")):
            h = gt.header(p)
            if h["asset_animation_file"] is not None:
                _SCAN.setdefault(int(h["asset_animation_file"]), str(p.relative_to(gt.ASSETS)))
    return _SCAN[fid]


def F(fid: int) -> np.ndarray:
    return frames(path_of(fid))
