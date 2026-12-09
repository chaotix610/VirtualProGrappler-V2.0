"""Shared pure-numpy helpers and inventories for the Package K source packet
(elevated corner climbs 12099-12102, 23-wrestler elevated corner moves & reversals,
front-corner break-off search, corner whips 11991-11994, and BLEND-D9a lying posture flips).

Imported by `survey.py` (headless CPython) and `pkgk_blender.py` (Blender 5.0.1 Python) so both
use identical GLB decoding (`glb_tools.decode`) and engine transforms (`geometry.ts`, `animation.ts`,
`pairedMoves.ts`). Read-only with respect to repository assets and data.
"""
from __future__ import annotations

import csv
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True

import numpy as np

import glb_tools as gt

HEADINGS = (0.0, 90.0, 180.0, 275.0)
ROPE = 2.30
POST = 2.80
CORNER_STANDING_RADIUS = 0.566
ROPE_BAND_TOP = 1.30

# Exact 23 playable Singles wrestlers (`src/data/combat/singlesRoster.ts`) + 4 Sandbox wrestlers
SINGLES_23 = (
    "aki-man", "al-snow", "albert", "andre-the-giant", "big-boss-man", "bradshaw",
    "british-bulldog", "buh-buh-ray-dudley", "bull-buchanan", "cactus-jack", "chris-benoit",
    "chris-jericho", "christian", "chyna", "crash", "d-lo-brown", "d-von-dudley",
    "dean-malenko", "eddie-guerrero", "edge", "essa-rios", "faarooq", "steve-austin",
)
SANDBOX_4 = ("the-rock", "steve-austin", "undertaker", "kane")

# Corner climbs & whip starts + reference lock-ups/stances/runs
CLIMB_FRONT = (12099, 12100)
CLIMB_BACK = (12101, 12102)
CORNER_WHIP_START = (11991, 11992)
CORNER_WHIP_STRUGGLE = (11993, 11994)

FRONT_LOCKUP_PLACEMENT = (0.0, 0.70, 180.0)   # Package I approved (`11913/11914`)
BACK_LOCKUP_PLACEMENT = (0.0, 0.38, 0.0)      # Package I approved (`11917/11918`)
RING_LOCKUP_PLACEMENT = (0.0, 0.74, 180.0)    # Package B/D/H2 approved (`11905/11906`, `11981/11982`)

# All 17 distinct elevated corner pairs across the 23 playable Singles + 4 Sandbox union
ELEVATED_FRONT_MOVES = (
    ("Super DDT", 15598, 15599),
    ("Superplex", 15600, 15601),
    ("Frankensteiner", 15614, 15615),
    ("Frankensteiner with Kiss", 15620, 15621),
    ("Double Underhook Suplex", 15626, 15627),
    ("Samoan Drop", 15628, 15629),
    ("Super RB", 15630, 15631),
    ("Super Belly to Belly", 15632, 15633),
    ("Super Powerbomb", 15678, 15679),
)
ELEVATED_FRONT_REVERSALS = (
    ("Superplex rev 1/3", 15602, 15603, "Superplex"),
    ("Superplex rev 2/3", 15604, 15605, "Superplex"),
    ("Superplex rev 3/3", 15606, 15607, "Superplex"),
    ("Frankensteiner rev 1/1", 15616, 15617, "Frankensteiner"),
)
ELEVATED_BACK_MOVES = (
    ("Super Back Drop", 15698, 15699),
    ("Reverse Frankensteiner", 15702, 15703),
    ("Super German Suplex", 15718, 15719),
)
ELEVATED_BACK_REVERSALS = (
    ("Turnbuckle back rev 1/1 (135/137)", 15704, 15705, "Super Back Drop"),
)

# Representative large-|end_turn| lying-ending spot-check clips for Part C (BLEND-D9a)
BLEND_D9A_SPOTCHECK = (
    (13540, 20, 12877, "Belly to Belly Suplex 01 (receiver)"),
    (13520, 20, 12877, "Fallaway Slam (receiver)"),
    (13522, 38, 12895, "Belly to Back Spin Suplex (receiver)"),
    (13542, 20, 12877, "Front Grapple rev 1/1 (receiver)"),
    (13204, 21, 12878, "Throat Thrust (receiver)"),
    (13884, 23, 12880, "DDT 02 (receiver)"),
)

LYING_POSE_IDS = tuple(list(range(12877, 12901)) + [12202, 12227, 12520, 12521])


def lying_pose_for_end_code(ec: int) -> int | None:
    if 20 <= ec <= 43:
        return 12877 + (ec - 20)
    return {44: 12202, 45: 12227, 46: 12520, 47: 12521}.get(ec)


def engine_end_turn(csv_end_angle_deg: float) -> float:
    """Exact formula from `src/data/combat/timing.ts`."""
    return (360.0 - csv_end_angle_deg) if csv_end_angle_deg >= 180.0 else (0.0 - csv_end_angle_deg)


@lru_cache(maxsize=1)
def embedded_id_index() -> tuple[dict[int, str], dict]:
    """Scan every GLB under `assets/animations/` by embedded `extras.animation_file`."""
    by_id: dict[int, str] = {}
    mismatches = []
    dups = {}
    total = 0
    for p in sorted(gt.ASSETS.rglob("*.glb")):
        total += 1
        rel = str(p.relative_to(gt.ASSETS))
        h = gt.header(p)
        af = h["asset_animation_file"]
        ef = h["animation_extras_file"]
        if af != ef or af is None:
            mismatches.append({"path": rel, "asset_file": af, "anim_file": ef})
        if af is not None:
            fid = int(af)
            if fid in by_id:
                dups.setdefault(fid, [by_id[fid]]).append(rel)
            else:
                by_id[fid] = rel
    stats = {
        "total_glbs_scanned": total,
        "unique_embedded_ids": len(by_id),
        "header_mismatches": len(mismatches),
        "duplicate_ids": len(dups),
        "mismatch_examples": mismatches[:10],
        "duplicate_examples": {str(k): v for k, v in list(dups.items())[:10]},
    }
    return by_id, stats


def rel_path(fid: int) -> str:
    return embedded_id_index()[0][int(fid)]


def F(fid: int) -> np.ndarray:
    return gt.decode(rel_path(fid))["frames"]


def ang(a: float) -> float:
    return (a + 180.0) % 360.0 - 180.0


def quat_y(yaw_deg: float) -> list[float]:
    h = math.radians(yaw_deg) / 2.0
    return [0, round(math.sin(h), 10), 0, round(math.cos(h), 10)]


def world(pose: np.ndarray, root_xz, yaw: float) -> np.ndarray:
    out = gt.roty(pose, yaw)
    out[..., 0] += root_xz[0]
    out[..., 2] += root_xz[1]
    return out


def travel_xz(frames_arr: np.ndarray, f: int) -> np.ndarray:
    d = frames_arr[min(f, len(frames_arr) - 1), 0] - frames_arr[0, 0]
    return np.array([d[0], d[2]], dtype=np.float64)


def rot_xz(v2, yaw: float) -> np.ndarray:
    return gt.roty(np.array([v2[0], 0.0, v2[1]], dtype=np.float64), yaw)[[0, 2]]


def receiver_root(actor_root, actor_yaw: float, placement) -> tuple[np.ndarray, float]:
    x, z, yaw = placement
    o = gt.roty(np.array([x, 0.0, z], dtype=np.float64), actor_yaw)
    return np.array([actor_root[0] + o[0], actor_root[1] + o[2]], dtype=np.float64), actor_yaw + yaw


def pair_world(A: np.ndarray, T: np.ndarray, fa: int, ft: int, placement,
               actor_root=(0.0, 0.0), actor_yaw: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    r_root, r_yaw = receiver_root(actor_root, actor_yaw, placement)
    return (
        world(A[min(fa, len(A) - 1)], actor_root, actor_yaw),
        world(T[min(ft, len(T) - 1)], r_root, r_yaw),
    )


def max_cm(a: np.ndarray, b: np.ndarray) -> float:
    return round(float(np.max(np.linalg.norm(a - b, axis=-1)) * 100.0), 1)


def pelvis_cm(a: np.ndarray, b: np.ndarray) -> float:
    return round(float(np.linalg.norm(a[0] - b[0]) * 100.0), 1)


def align_placement(prev_target_world: np.ndarray, new_target_f0: np.ndarray,
                    actor_root=(0.0, 0.0), actor_yaw: float = 0.0, yaw_range=None) -> dict:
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
            err = float(np.max(np.linalg.norm(cand - prev_target_world, axis=1)))
            if best is None or err < best[3]:
                best = (float(loc[0]), float(loc[2]), float(ang(yaw)), err)
    x, z, yaw, err = best
    return {
        "translation_m": [round(x, 3), 0.0, round(z, 3)],
        "yaw_degrees": round(yaw, 1),
        "receiver_max_joint_cm": round(err * 100.0, 1),
    }


def _jkey(d: dict):
    return tuple(sorted(d.items()))


def chain_handoff(A1: np.ndarray, T1: np.ndarray, p1, A2: np.ndarray, T2: np.ndarray, p2,
                  root_motion_1: bool = True, rebase_2: bool = False,
                  f1a: int | None = None, f1t: int | None = None, headings=HEADINGS) -> dict:
    """Measure paired handoff from clip-pair 1 (at final or specified frame) to clip-pair 2 frame 0
    across all four headings.
    - If `root_motion_1=True`, body 1 roots advance by pelvis travel of clip 1; else body 1 roots stay put.
    - If `rebase_2=True` (`continueWith` semantics), clip 2's frame-0 pelvis is placed on body 1's final pelvis
      (ignoring p2 re-snap); if `rebase_2=False`, actor keeps its root and receiver snaps to `p2`."""
    fa = (len(A1) - 1) if f1a is None else min(f1a, len(A1) - 1)
    ft = (len(T1) - 1) if f1t is None else min(f1t, len(T1) - 1)
    out = {}
    for h in headings:
        a0 = np.zeros(2)
        r0, r_yaw = receiver_root(a0, h, p1)
        a_before = world(A1[fa], a0, h)
        t_before = world(T1[ft], r0, r_yaw)
        a_root = a0 + (rot_xz(travel_xz(A1, fa), h) if root_motion_1 else np.zeros(2))
        r_root_nat = r0 + (rot_xz(travel_xz(T1, ft), r_yaw) if root_motion_1 else np.zeros(2))
        if rebase_2:
            # continueWith: place incoming f0 pelvis directly on outgoing final pelvis XZ
            a_off = A2[0, 0][[0, 2]]
            t_off = T2[0, 0][[0, 2]]
            a_after = world(A2[0], a_before[0][[0, 2]] - rot_xz(a_off, h), h)
            t_after = world(T2[0], t_before[0][[0, 2]] - rot_xz(t_off, r_yaw), r_yaw)
        else:
            a_after = world(A2[0], a_root, h)
            r_root_new, r_yaw_new = receiver_root(a_root, h, p2)
            t_after = world(T2[0], r_root_new, r_yaw_new)
        out[str(int(h))] = {
            "actor_cm": max_cm(a_before, a_after),
            "actor_pelvis_cm": pelvis_cm(a_before, a_after),
            "receiver_cm": max_cm(t_before, t_after),
            "receiver_pelvis_cm": pelvis_cm(t_before, t_after),
        }
    vals = {_jkey(v) for v in out.values()}
    return {"by_heading": out, "identical_at_headings": len(vals) == 1, **out["0"]}


def lockup_to_move(LA: np.ndarray, LT: np.ndarray, lock_place, MA: np.ndarray, MT: np.ndarray,
                   move_place, lock_frames=None, headings=HEADINGS) -> dict:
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
        out[str(int(h))] = {
            "actor_f0_cm": f0[0], "receiver_f0_cm": f0[1], "receiver_pelvis_f0_cm": f0[2],
            "actor_worst_cm": worst_a, "receiver_worst_cm": worst_t,
        }
    vals = {_jkey(v) for v in out.values()}
    return {"by_heading": out, "identical_at_headings": len(vals) == 1, **out["0"]}


def swap_handoff(MA: np.ndarray, MT: np.ndarray, move_place, RA: np.ndarray, RT: np.ndarray,
                 rev_place, swap_frame: int = 1, headings=HEADINGS) -> dict:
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
        out[str(int(h))] = {
            "defender_cm": max_cm(defender_before, defender_after),
            "defender_pelvis_cm": pelvis_cm(defender_before, defender_after),
            "attacker_cm": max_cm(attacker_before, attacker_after),
            "attacker_pelvis_cm": pelvis_cm(attacker_before, attacker_after),
        }
    vals = {_jkey(v) for v in out.values()}
    return {"by_heading": out, "identical_at_headings": len(vals) == 1, **out["0"]}


def swap_alignment(MA: np.ndarray, MT: np.ndarray, move_place, RA: np.ndarray, RT: np.ndarray,
                   swap_frame: int = 1) -> dict:
    r_root, r_yaw = receiver_root(np.zeros(2), 0.0, move_place)
    attacker_before = world(MA[min(swap_frame, len(MA) - 1)], (0.0, 0.0), 0.0)
    d_root = r_root + rot_xz(travel_xz(MT, swap_frame), r_yaw)
    return align_placement(attacker_before, RT[0], d_root, r_yaw)


def solo_handoff(F1: np.ndarray, F2: np.ndarray, end_turn_deg: float = 0.0,
                 f1: int | None = None, f2: int = 0, headings=HEADINGS) -> dict:
    """Single-wrestler handoff from F1[f1] to F2[f2] with `end_turn_deg` applied at finish,
    measuring both as-is (`AnimationPlayer` default) and re-based (`continueWith`) at 4 headings."""
    idx1 = (len(F1) - 1) if f1 is None else min(f1, len(F1) - 1)
    out = {}
    for h in headings:
        p1 = world(F1[idx1], (0.0, 0.0), h)
        root_next = rot_xz(travel_xz(F1, idx1), h)
        h_next = h + end_turn_deg
        p2_asis = world(F2[f2], root_next, h_next)
        # Re-based: place F2[f2] pelvis XZ on p1 pelvis XZ
        off2 = rot_xz(F2[f2, 0][[0, 2]], h_next)
        p2_reb = world(F2[f2], p1[0][[0, 2]] - off2, h_next)
        out[str(int(h))] = {
            "as_is_cm": max_cm(p1, p2_asis),
            "as_is_pelvis_cm": pelvis_cm(p1, p2_asis),
            "rebased_cm": max_cm(p1, p2_reb),
            "rebased_pelvis_cm": pelvis_cm(p1, p2_reb),
        }
    vals = {_jkey(v) for v in out.values()}
    return {"by_heading": out, "identical_at_headings": len(vals) == 1, **out["0"]}


def glb_bin_sha256(fid: int) -> str:
    import hashlib
    _, binary = gt.read_glb(gt.ASSETS / rel_path(fid))
    return hashlib.sha256(binary).hexdigest()[:16]


def load_reference_tables() -> dict:
    base = gt.REPO / "data" / "reference" / "no-mercy"
    all_w = json.loads((base / "_all-wrestlers.json").read_text())["wrestlers"]
    w_by_slug = {w["id"]: w for w in all_w}
    params = {int(r["roster_index"]): r for r in csv.DictReader((base / "nm-wrestler-params.csv").open())}
    masters = {int(r["master_id"]): r for r in csv.DictReader((base / "nm-master-moves.csv").open())}
    move_data = {int(r["record_index"]): r for r in csv.DictReader((base / "nm-move-data.csv").open())}
    rev_vars = {int(r["record"]): r for r in csv.DictReader((base / "nm-reversal-variants.csv").open())}
    resolved: dict[int, dict[int, dict]] = {}
    for r in csv.DictReader((base / "nm-resolved-movesets.csv").open()):
        resolved.setdefault(int(r["wrestler_id"]), {})[int(r["slot"])] = r
    return {
        "w_by_slug": w_by_slug,
        "params": params,
        "masters": masters,
        "move_data": move_data,
        "rev_vars": rev_vars,
        "resolved": resolved,
    }


_FORM_L_MODELS: dict = {}


def form_l_pose_verts(model_name: str, clip_fid: int, frame: int,
                      root_xz=(0.0, 0.0), yaw_deg: float = 0.0,
                      pelvis_xz_override=None) -> tuple[np.ndarray, np.ndarray]:
    """Compute exact Form L skinned mesh vertices (ENGINE metres) and triangles for a character model
    (`steve_austin` or `aki_man`) using `rig_tools.py` unchanged (same Form L as `CombatCharacterRig`)."""
    rig_dir = str(gt.REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts")
    if rig_dir not in sys.path:
        sys.path.insert(0, rig_dir)
    import rig_tools as rt  # noqa: E402

    if model_name not in _FORM_L_MODELS:
        m = rt.Model(rt.MODELS / f"{model_name}.glb")
        _FORM_L_MODELS[model_name] = (m, m.bind_rotations(), m.rest_scales(), m.wrapper(0.01), rt.parents())
    m, B, S, W, parents = _FORM_L_MODELS[model_name]

    c = rt.decode_clip(gt.ASSETS / rel_path(clip_fid))
    f = min(frame, c["samples"] - 1)
    h = math.radians(yaw_deg) / 2.0
    qy = np.array([0.0, math.sin(h), 0.0, math.cos(h)], dtype=np.float64)
    pelvis_m = gt.roty(c["P"][f, 0].copy(), yaw_deg)
    if pelvis_xz_override is not None:
        pelvis_m[0] = pelvis_xz_override[0]
        pelvis_m[2] = pelvis_xz_override[1]
    else:
        pelvis_m[0] += root_xz[0]
        pelvis_m[2] += root_xz[1]
    pelvis_q = rt.qmul(qy, c["Q"][f, 0])
    rot = c["q"][f]
    trans = c["t"][f]
    local = {0: (pelvis_m / 0.01, rt.qmul(pelvis_q, B[0]))}
    for j in range(1, 19):
        p = parents[j]
        local[j] = (rt.qrot(rt.qconj(B[p]), trans[j]) / 0.01 / S[p],
                    rt.qmul(rt.qmul(rt.qconj(B[p]), rot[j]), B[j]))
    jw = m.pose_world(local, W)
    return m.skin(jw), m.tris
