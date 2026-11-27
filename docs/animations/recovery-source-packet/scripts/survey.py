#!/usr/bin/env python3
"""Package E headless survey: identities, CSV timing joins, decoded trajectories and continuity.

Run from the repository root (reads only; writes `analysis.json` in the packet directory):

    python3 -I docs/animations/recovery-source-packet/scripts/survey.py

Conventions match the engine (`src/data/combat/clips.ts`, `src/game/combat/animation.ts`):
metres, +Y up, the wrestler faces +Z, joint order = catalog skeleton, `rotate(v, yaw)` is the
right-handed rotation about +Y. "render" continuity is the max joint distance between the
pose the engine draws on the last update of clip A and on the first update of clip B
(A's `localJoints()` vs B's frame 0 rotated by the end turn), with `body.position` carried
across. "shape" continuity removes both pelvises' horizontal positions first.
"""
from __future__ import annotations

import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glb_tools import (ASSETS, J, REPO, body_frame, catalog_by_path, decode, engine_rows,  # noqa: E402
                       file_map, header, local_pose, max_joint_cm, move_timing_rows,
                       pelvis_relative, posture_label, roty, state_rows)

PACKET = Path(__file__).resolve().parents[1]
OUT = PACKET / "analysis.json"


def r2(x, n=2):
    return None if x is None else round(float(x), n)


# ----------------------------------------------------------------------------- index
def build_index() -> dict[int, str]:
    idx: dict[int, list[str]] = defaultdict(list)
    for p in sorted(ASSETS.glob("**/*.glb")):
        h = header(p)
        if h["asset_animation_file"] != h["animation_extras_file"]:
            raise SystemExit(f"embedded id mismatch: {p}")
        idx[h["asset_animation_file"]].append(str(p.relative_to(ASSETS)))
    # Prefer the catalogued shared/move path over unidentified duplicates.
    out = {}
    for fid, paths in idx.items():
        paths.sort(key=lambda s: (s.startswith("unidentified/"), s))
        out[fid] = paths[0]
    return out


INDEX = build_index()


def path_of(fid: int) -> str:
    return INDEX[fid]


def frames(fid: int) -> np.ndarray:
    return decode(path_of(fid))["frames"]


# ----------------------------------------------------------------------------- inventory
GROUP_DIRS = [
    "shared/ground/getting-up", "shared/ground/lying", "shared/ground/rolling",
    "shared/ground/picking-up", "shared/hit-reactions", "shared/turnbuckle/corner",
    "shared/turnbuckle/climbing",
]
EXTRA_FILES = [11737, 12519, 12556, 12557, 12558, 12559, 12562, 12563, 12168, 12169, 12170,
               12162, 12163, 12164, 12165, 12167, 12173, 11887]
METRIC_SKIP_DIRS = ("shared/ground/picking-up", "shared/turnbuckle/climbing")


def csv_summary(fid: int) -> dict | None:
    r = engine_rows().get(fid)
    if not r:
        return None
    return {
        "source": "nm-engine-animations.csv",
        "anvil_name": r["anvil_name"],
        "length_updates": int(r["length_updates"]),
        "end_code": int(r["end_code"]),
        "end_code_next_state": r["end_code_next_state"],
        "end_turn_units": int(r["end_turn_units"]),
        "end_turn_deg": float(r["end_turn_deg"]),
        "pelvis_y_first_units": int(r["pelvis_y_first"]),
        "pelvis_y_last_units": int(r["pelvis_y_last"]),
        "travel_units_x_y_zforward": [int(r["travel_x"]), int(r["travel_y"]), int(r["travel_z_forward"])],
        "used_by": r["used_by"],
    }


def clip_metrics(fid: int) -> dict:
    d = decode(path_of(fid))
    fr = d["frames"]
    last = len(fr) - 1
    b0, b1 = body_frame(fr[0]), body_frame(fr[-1])
    trav = fr[-1, 0] - fr[0, 0]
    pel_y = fr[:, 0, 1]
    return {
        "samples": d["samples"],
        "played_half_frames_embedded": d["played_half_frames"],
        "baked_30hz": d["time_step_ok"],
        "root_travel_m": [r2(trav[0]), r2(trav[1]), r2(trav[2])],
        "root_travel_horizontal_m": r2(math.hypot(trav[0], trav[2])),
        "pelvis_xz_frame0_m": [r2(fr[0, 0, 0]), r2(fr[0, 0, 2])],
        "pelvis_xz_last_m": [r2(fr[-1, 0, 0]), r2(fr[-1, 0, 2])],
        "pelvis_y_m_first_last_min_max": [r2(pel_y[0]), r2(pel_y[-1]), r2(pel_y.min()), r2(pel_y.max())],
        "loop_wrap_max_joint_cm_raw": r2(max_joint_cm(fr[last], fr[0]), 1),
        "loop_wrap_max_joint_cm_pelvis_relative": r2(max_joint_cm(pelvis_relative(fr[last]), pelvis_relative(fr[0])), 1),
        "posture_first": {**b0, "label": posture_label(b0)},
        "posture_last": {**b1, "label": posture_label(b1)},
    }


def inventory() -> list[dict]:
    cats = catalog_by_path()
    fmap = file_map()
    mt = move_timing_rows()
    wanted: list[str] = []
    for d in GROUP_DIRS:
        wanted += sorted(str(p.relative_to(ASSETS)) for p in (ASSETS / d).glob("*.glb"))
    for fid in EXTRA_FILES:
        if path_of(fid) not in wanted:
            wanted.append(path_of(fid))
    rows = []
    for rel in wanted:
        h = header(ASSETS / rel)
        fid = h["asset_animation_file"]
        cat = cats.get(rel)
        cid = cat["id"] if cat else None
        row = {
            "file": fid,
            "path": f"assets/animations/{rel}",
            "catalog_id": cid,
            "embedded_asset_extras_animation_file": h["asset_animation_file"],
            "embedded_animations0_extras_file": h["animation_extras_file"],
            "embedded_ids_match": h["asset_animation_file"] == h["animation_extras_file"],
            "embedded_animation_name": h["animation_name"],
            "catalog_played_half_frames": cat["played_half_frames"] if cat else None,
            "in_animation_file_map": fid in fmap,
            "file_map_clip_id": fmap.get(fid),
            "file_map_agrees_with_path": (fmap.get(fid) == cid) if fid in fmap else None,
            "engine_csv": csv_summary(fid),
            "move_timing_rows": len(mt.get(fid, [])),
            "duplicate_of_path_index": path_of(fid) if path_of(fid) != rel else None,
        }
        if not rel.startswith(METRIC_SKIP_DIRS):
            row["glb"] = clip_metrics(fid)
        rows.append(row)
    return rows


# ----------------------------------------------------------------------------- continuity
def render_pose_end(fid: int, root_motion: bool) -> np.ndarray:
    fr = frames(fid)
    return local_pose(fr, len(fr) - 1, root_motion)


def render_pose_start(fid: int, turn_deg: float) -> np.ndarray:
    return roty(frames(fid)[0], turn_deg)


def continuity(a: int, b: int, turn_deg: float = 0.0, a_root=True, b_frame=0) -> dict:
    """A's last update -> B's first update; turn applied to B as `body.yaw += turn`."""
    pa = render_pose_end(a, a_root)
    pb = roty(frames(b)[b_frame], turn_deg)
    return {
        "render_cm": r2(max_joint_cm(pa, pb), 1),
        "shape_cm": r2(max_joint_cm(pelvis_relative(pa), pelvis_relative(pb)), 1),
        "pelvis_jump_cm": r2(float(np.linalg.norm(pa[0] - pb[0])) * 100, 1),
        "pelvis_dy_cm": r2((pb[0, 1] - pa[0, 1]) * 100, 1),
    }


def best_phase(a: int, b: int, turn_deg=0.0, a_root=True) -> dict:
    """A's last update against every frame of B (e.g., entry into a looping waiting clip)."""
    pa = render_pose_end(a, a_root)
    fb = frames(b)
    vals = [max_joint_cm(pelvis_relative(pa), pelvis_relative(roty(fb[i], turn_deg))) for i in range(len(fb))]
    i = int(np.argmin(vals))
    return {"best_frame": i, "shape_cm": r2(vals[i], 1), "frame0_shape_cm": r2(vals[0], 1)}


def turn_of(fid: int) -> float:
    r = engine_rows().get(fid)
    return float(r["end_turn_deg"]) if r else 0.0


# ----------------------------------------------------------------------------- end-turn sign
def end_turn_sign_check() -> list[dict]:
    """Compare the GLB's final facing with the facing the engine produces after `yaw += endTurn`."""
    cases = [  # (file, reference file whose frame 0 is the next neutral pose)
        (11795, 11795, "turning to face, kind 2 (state 2)"), (11796, 11796, "turning to face, kind 1 (state 2)"),
        (11848, 11848, "run stop during a move, kind 1"), (11849, 11849, "run stop during a move, kind 2"),
        (12154, 12157, "getting up kind 1 step 2"), (12156, 12157, "getting up kind 1 step 4"),
        (12161, 12157, "getting up kind 3 step 4"), (12617, 12157, "knocked flat kind 7 (sit -> kneel)"),
        (12162, 12519, "falling over the top rope #1 (full get-up)"), (12163, 12519, "falling over the top rope #2 (full get-up)"),
    ]
    out = []
    for fid, ref, label in cases:
        t = turn_of(fid)
        final = body_frame(frames(fid)[-1])["front_yaw_deg"]
        ref_front = body_frame(frames(ref)[0])["front_yaw_deg"]
        wrapd = lambda a: abs((a + 180) % 360 - 180)  # noqa: E731
        out.append({
            "file": fid, "label": label, "csv_end_turn_deg": t,
            "glb_final_front_yaw_deg": final, "reference_file_frame0": ref, "reference_front_yaw_deg": ref_front,
            "error_if_engine_adds_csv_turn_deg": r2(wrapd(ref_front + t - final), 1),
            "error_if_engine_subtracts_csv_turn_deg": r2(wrapd(ref_front - t - final), 1),
            "render_cm_plus_turn_to_ref": continuity(fid, ref, t)["render_cm"],
            "render_cm_minus_turn_to_ref": continuity(fid, ref, -t)["render_cm"],
        })
    return out


# ----------------------------------------------------------------------------- lying poses
POSE_FILES = list(range(12877, 12901))  # pose 1..24, CSV end codes 20..43
EXTRA_LYING = [12202, 12227, 12520, 12521, 12613, 12614, 12218, 12243, 12244, 12308, 12318, 12620, 12709, 12732]


def pose_number(fid: int) -> str:
    cid = catalog_by_path().get(path_of(fid), {}).get("id", "")
    return cid


def lying_pose_table() -> list[dict]:
    rows = []
    for fid in POSE_FILES + EXTRA_LYING:
        m = clip_metrics(fid)
        c = csv_summary(fid)
        rows.append({
            "file": fid, "catalog_id": pose_number(fid), "csv_end_code": c["end_code"] if c else None,
            "csv_length_updates": c["length_updates"] if c else None,
            "baked_half_frames": m["samples"] - 1, "pelvis_y_m": m["pelvis_y_m_first_last_min_max"][0],
            "posture_label_numeric": m["posture_first"]["label"], "front_up": m["posture_first"]["front_up"],
            "spine_up": m["posture_first"]["spine_up"], "head_dir_yaw_deg": m["posture_first"]["head_dir_yaw_deg"],
            "loop_wrap_cm": m["loop_wrap_max_joint_cm_raw"], "root_travel_m": m["root_travel_m"],
        })
    return rows


def lying_entries() -> list[tuple[int, int, float, str]]:
    """(file, end code 20..47, end turn, source) for every clip whose timing row ends lying."""
    out = {}
    for fid, r in engine_rows().items():
        c = int(r["end_code"])
        if 20 <= c <= 47 and fid not in POSE_FILES:
            out[fid] = (fid, c, float(r["end_turn_deg"]), "engine-csv")
    for fid, rows in move_timing_rows().items():
        for r in rows:
            try:
                c = int(r["end_code"])
            except ValueError:
                continue
            if 20 <= c <= 47 and fid not in out and r["role"] != "attacker":
                out[fid] = (fid, c, float(r["end_angle_deg"] or 0), "move-timing-csv")
    return sorted(v for v in out.values() if v[0] in INDEX)


def end_code_pose_match() -> dict:
    cands = POSE_FILES + EXTRA_LYING
    cand_pose = {f: pelvis_relative(frames(f)[0]) for f in cands}
    per_code: dict[int, list] = defaultdict(list)
    sign_votes = Counter()
    detail = []
    for fid, code, turn, src in lying_entries():
        try:
            fr = frames(fid)
        except Exception:  # noqa: BLE001 - unsupported/odd export, report and continue
            continue
        end = pelvis_relative(local_pose(fr, len(fr) - 1, True))
        best = None
        for f in cands:
            for sgn in ((1, -1) if abs(turn) > 1e-6 and abs(abs(turn) - 180) > 1e-6 else (1,)):
                d = max_joint_cm(end, roty(cand_pose[f], sgn * turn))
                if best is None or d < best[0]:
                    best = (d, f, sgn)
        expect = 12877 + code - 20 if code <= 43 else None
        generic = {44: 12202, 45: 12227}.get(code, 12521 if code % 2 else 12520)
        d_generic = min(max_joint_cm(end, roty(cand_pose[generic], s * turn)) for s in (1, -1))
        d_expect = None
        if expect:
            d_expect = min(max_joint_cm(end, roty(cand_pose[expect], s * turn)) for s in (1, -1))
        if best[2] != 1 or (abs(turn) > 1e-6 and abs(abs(turn) - 180) > 1e-6):
            sign_votes["minus" if best[2] == -1 else "plus"] += 1
        per_code[code].append((fid, best[1], best[0], d_expect, d_generic))
        detail.append({"file": fid, "source": src, "end_code": code, "end_turn_deg": turn,
                       "best_pose_file": best[1], "best_cm": r2(best[0], 1),
                       "expected_pose_file": expect, "expected_cm": r2(d_expect, 1),
                       "posture_generic_file": generic, "posture_generic_cm": r2(d_generic, 1)})
    summary = []
    for code in sorted(per_code):
        rows = per_code[code]
        hits = Counter(r[1] for r in rows)
        expect = 12877 + code - 20 if code <= 43 else None
        exp_d = [r[3] for r in rows if r[3] is not None]
        summary.append({
            "end_code": code, "clips": len(rows),
            "expected_pose_file_if_code_minus_19": expect,
            "best_match_counts": {str(k): v for k, v in hits.most_common(4)},
            "fraction_best_is_expected": r2(hits.get(expect, 0) / len(rows), 3) if expect else None,
            "median_cm_to_expected": r2(float(np.median(exp_d)), 1) if exp_d else None,
            "median_cm_to_best": r2(float(np.median([r[2] for r in rows])), 1),
            "posture_generic_file": {44: 12202, 45: 12227}.get(code, 12521 if code % 2 else 12520),
            "median_cm_to_posture_generic": r2(float(np.median([r[4] for r in rows])), 1),
            "max_cm_to_posture_generic": r2(float(max(r[4] for r in rows)), 1),
        })
    return {"summary": summary, "turn_sign_votes_on_nonsymmetric_turns": dict(sign_votes), "detail": detail}


# ----------------------------------------------------------------------------- stun
def stun_analysis() -> dict:
    entries = defaultdict(list)
    for fid, r in engine_rows().items():
        c = int(r["end_code"])
        if c in (3, 4, 10) and fid in INDEX:
            entries[c].append(fid)
    waiting = {50: [12556, 12558], 51: [12562, 12563], 52: [12076]}
    recovering = {50: [12557, 12559], 51: [12563], 52: [12081]}
    code_for = {50: 4, 51: 3, 52: 10}
    out = {}
    for state in (50, 51, 52):
        ent = entries[code_for[state]]
        if state == 52:
            ent = ent + [12075]  # 63 -> 52 corner hang receiver (no CSV row)
        rows = []
        for e in ent:
            for w in waiting[state]:
                rows.append({"entry": e, "waiting": w, **best_phase(e, w, turn_of(e) if e in engine_rows() else 0.0)})
        rec = []
        for w in waiting[state]:
            fw = frames(w)
            for rc in recovering[state]:
                pr = pelvis_relative(frames(rc)[0])
                vals = [max_joint_cm(pelvis_relative(fw[i]), pr) for i in range(len(fw))]
                rec.append({"waiting": w, "recovering": rc, "waiting_last_to_recovering0_shape_cm": r2(vals[-1], 1),
                            "waiting_frame0_to_recovering0_shape_cm": r2(vals[0], 1),
                            "best_waiting_frame": int(np.argmin(vals)), "best_shape_cm": r2(min(vals), 1)})
        ends = []
        for rc in recovering[state]:
            for dest in (12519, 11737):
                ends.append({"recovering": rc, "destination": dest,
                             "root_motion_true": continuity(rc, dest, turn_of(rc), True),
                             "root_motion_false": continuity(rc, dest, turn_of(rc), False)})
        out[str(state)] = {"entry_clip_files_with_end_code": ent, "entry_to_waiting": rows,
                           "waiting_to_recovering": rec, "recovering_to_stance": ends}
    # Tree-of-woe drop ends on the mat: which lying pose does it land in?
    end = pelvis_relative(render_pose_end(12081, True))
    best = sorted((max_joint_cm(end, pelvis_relative(frames(f)[0])), f) for f in POSE_FILES + EXTRA_LYING)[:4]
    out["52"]["drop_12081_end_best_lying_poses"] = [{"file": f, "shape_cm": r2(d, 1)} for d, f in best]
    return out


# ----------------------------------------------------------------------------- get-up chain
LYING_START = {"face up": [12877, 12520, 12895], "face down": [12878, 12521, 12896],
               "sitting": [12202, 12613], "all fours": [12227, 12243]}
TO_KNEEL = [12153, 12154, 12155, 12156, 12158, 12159, 12160, 12161, 12166, 12220, 12221, 12222,
            12245, 12246, 12247, 12164, 12165, 12167, 12617, 12618, 11931, 12203, 12228]
KNEEL = [12171, 12173]
TO_STAND = [12157, 12172, 11932]
FULL = [12162, 12163]


def getup_analysis() -> dict:
    starts = []
    for g in TO_KNEEL + FULL:
        f0 = pelvis_relative(frames(g)[0])
        row = {"getup": g, "csv": bool(engine_rows().get(g))}
        for label, files in LYING_START.items():
            row[label] = min((r2(max_joint_cm(pelvis_relative(frames(f)[0]), f0), 1), f) for f in files)
        best = min((row[k][0], k) for k in LYING_START)
        row["best_start_posture"] = best[1]
        starts.append(row)
    ends = []
    for g in TO_KNEEL:
        t = turn_of(g)
        row = {"getup": g, "csv_end_turn_deg": t}
        for dest in KNEEL + TO_STAND[:2] + [12519]:
            row[f"to_{dest}_turn_plus"] = continuity(g, dest, t)
            if abs(t) > 1e-6 and abs(abs(t) - 180) > 1e-6:
                row[f"to_{dest}_turn_minus"] = continuity(g, dest, -t)
        ends.append(row)
    stands = []
    for s in TO_STAND + KNEEL + FULL:
        for dest in (12519, 11737):
            stands.append({"clip": s, "destination": dest, "root_motion_true": continuity(s, dest, turn_of(s), True),
                           "root_motion_false": continuity(s, dest, turn_of(s), False)})
    kneel_links = [{"from": a, "to": b, **continuity(a, b, 0.0)} for a in KNEEL for b in TO_STAND[:2]]
    kneel_links += [{"from": 12168, "to": b, **continuity(12168, b, 0.0)} for b in KNEEL + [12157]]
    # Identical-clip checks (same frames).
    dups = []
    for a, b in [(12157, 11932), (12155, 11931), (12220, 12203), (12245, 12228), (12159, 12160)]:
        fa, fb = frames(a), frames(b)
        same = fa.shape == fb.shape and bool(np.allclose(fa, fb, atol=1e-6))
        n = min(len(fa), len(fb))
        dups.append({"a": a, "b": b, "samples": [len(fa), len(fb)], "identical": same,
                     "max_joint_cm_over_common_prefix": r2(max(max_joint_cm(fa[i], fb[i]) for i in range(n)), 2)})
    return {"lying_to_getup_start_shape_cm": starts, "getup_end_links": ends, "stand_to_stance": stands,
            "kneel_links": kneel_links, "duplicate_checks": dups}


# ----------------------------------------------------------------------------- 153 rolls
ROLLS = [12135, 12136, 12137, 12138, 12139, 12140]
POSTURE_ROLLS = [12204, 12218, 12229, 12243]


def roll_analysis() -> dict:
    rows = []
    for f in ROLLS + POSTURE_ROLLS:
        fr = frames(f)
        pel = fr[:, 0]
        lat = pel[:, 0] - pel[0, 0]
        fwd = pel[:, 2] - pel[0, 2]
        hd0 = body_frame(fr[0])["head_dir_yaw_deg"]
        # Body centre (mean of all joints) captures the roll even where the pelvis export stays put.
        cen = fr.mean(axis=1)
        clat = cen[:, 0] - cen[0, 0]
        starts = {lab: min((r2(max_joint_cm(pelvis_relative(frames(p)[0]), pelvis_relative(fr[0])), 1), p) for p in ps)
                  for lab, ps in LYING_START.items()}
        endp = pelvis_relative(render_pose_end(f, True))
        best_end = sorted((max_joint_cm(endp, pelvis_relative(frames(p)[0])), p) for p in POSE_FILES + EXTRA_LYING)[:3]
        rows.append({
            "file": f, "csv": csv_summary(f),
            "pelvis_lateral_x_m_end_min_max": [r2(lat[-1]), r2(lat.min()), r2(lat.max())],
            "pelvis_forward_z_m_end": r2(fwd[-1]),
            "body_centre_lateral_x_m_end_min_max": [r2(clat[-1]), r2(clat.min()), r2(clat.max())],
            "pelvis_y_m_min_max": [r2(pel[:, 1].min()), r2(pel[:, 1].max())],
            "head_dir_yaw_first_deg": hd0, "head_dir_yaw_last_deg": body_frame(fr[-1])["head_dir_yaw_deg"],
            "front_up_first_last": [body_frame(fr[0])["front_up"], body_frame(fr[-1])["front_up"]],
            "start_shape_cm_by_posture": starts,
            "end_best_lying_poses": [{"file": p, "shape_cm": r2(d, 1)} for d, p in best_end],
        })
    chain = [{"from": a, "to": b, **continuity(a, b)} for a in ROLLS for b in ROLLS if a != b]
    chain.sort(key=lambda r: r["render_cm"])
    return {"clips": rows, "roll_to_roll_links_best12": chain[:12]}


# ----------------------------------------------------------------------------- knocked flat / quick recovery
def knockdown_analysis() -> dict:
    out = {}
    for src in (12603, 12602):
        end = pelvis_relative(render_pose_end(src, True))
        best = sorted((max_joint_cm(end, pelvis_relative(frames(f)[0])), f) for f in POSE_FILES + EXTRA_LYING)[:5]
        out[str(src)] = {
            "csv": csv_summary(src), "best_lying_poses": [{"file": f, "shape_cm": r2(d, 1)} for d, f in best],
            "to_getups": {str(g): continuity(src, g) for g in (12153, 12158, 12166, 12154, 12155)},
        }
    out["12153_quick_recovery_end_to_stance"] = {
        "to_12519_root_true": continuity(12153, 12519, 0, True), "to_12519_root_false": continuity(12153, 12519, 0, False),
        "to_12157": continuity(12153, 12157), "to_12171": continuity(12153, 12171),
    }
    return out


def yaw_free_match(fid: int, cands: list[int], root_motion=True) -> list[dict]:
    """Best candidate frame-0 pose for clip fid's last pose, searching yaw in 5-degree steps."""
    end = pelvis_relative(render_pose_end(fid, root_motion))
    out = []
    for c in cands:
        pc = pelvis_relative(frames(c)[0])
        best = min((max_joint_cm(end, roty(pc, y)), y) for y in range(-180, 180, 5))
        out.append({"file": c, "shape_cm": r2(best[0], 1), "yaw_deg_applied_to_candidate": best[1]})
    out.sort(key=lambda r: r["shape_cm"])
    return out[:4]


def move_end_to_waiting() -> dict:
    """Receiver move endings (nm-move-timing.csv) with end code 3/4/10 against waiting candidates."""
    waits = {3: [12562, 12563], 4: [12556, 12558], 10: [12076]}
    out = {}
    for code, cands in waits.items():
        rows = []
        for fid, rs in move_timing_rows().items():
            r = next((x for x in rs if x["role"] != "attacker" and x["end_code"] == str(code)), None)
            if not r or fid not in INDEX:
                continue
            t = float(r["end_angle_deg"] or 0)
            best = []
            for c in cands:
                for s in ((1, -1) if t else (1,)):
                    best.append((best_phase(fid, c, s * t)["frame0_shape_cm"], c, s))
            b = min(best)
            rows.append({"file": fid, "end_turn_deg": t, "best_waiting": b[1], "frame0_shape_cm": b[0], "turn_sign": b[2]})
        cnt = Counter(r["best_waiting"] for r in rows)
        out[str(code)] = {"receiver_clips": len(rows), "best_waiting_counts": {str(k): v for k, v in cnt.items()},
                          "median_frame0_shape_cm": r2(float(np.median([r["frame0_shape_cm"] for r in rows])), 1) if rows else None,
                          "rows": rows}
    return out


def extra_matches() -> dict:
    lying = POSE_FILES + EXTRA_LYING
    return {
        "tree_of_woe_drop_12081_end_yaw_free": yaw_free_match(12081, lying),
        "roll_ends_yaw_free": {str(f): yaw_free_match(f, lying) for f in ROLLS},
        "full_getup_12162_12163_to_dazed": {
            str(f): {str(w): {"plus_turn": best_phase(f, w, turn_of(f)), "minus_turn": best_phase(f, w, -turn_of(f))}
                     for w in (12556, 12558)} for f in (12162, 12163)},
        "stagger_turned_12542_to_12562": {"plus_turn": best_phase(12542, 12562, turn_of(12542)),
                                          "minus_turn": best_phase(12542, 12562, -turn_of(12542))},
        "entry_render": {
            f"{a}_to_{b}{'_rm' + str(rm)}": continuity(a, b, turn_of(a), rm)
            for a, b, rm in [(12543, 12562, True), (12003, 12556, True), (12145, 12558, True), (12079, 12076, True),
                             (12075, 12076, True), (12562, 12563, True), (12562, 12563, False), (12563, 12519, True),
                             (12563, 12519, False), (12556, 12557, False), (12558, 12559, False), (12076, 12081, False)]
        },
    }



# ----------------------------------------------------------------------------- curated summary
# Manual visual classification from the Blender 5.0.1 Workbench contact sheets rendered by
# recovery_review.py (scene "VPG Recovery Clip Review"); see screenshots/*.jpg.
VISUAL = [
    (12556, "stun_50_51_52_loops.jpg", "Dazed on the feet, swaying in place; loopable (50 waiting, style A)."),
    (12557, "stun_50_51_52_loops.jpg", "Dazed wrestler shakes it off and steps back into the bladed fighting stance of 12519 (50 recovering, style A)."),
    (12558, "stun_50_51_52_loops.jpg", "Hunched dazed sway, hands low; seamless loop (50 waiting, style B)."),
    (12559, "stun_50_51_52_loops.jpg", "Straightens from the 12558 hunch to an upright square stance, not 12519's bladed stance (50 recovering, style B)."),
    (12562, "stun_50_51_52_loops.jpg", "Doubled over clutching the midsection, backing up 0.23 m; one-shot, not a loop (51 waiting)."),
    (12563, "stun_50_51_52_loops.jpg", "Straightens up from doubled over into a fighting stance (51 recovering)."),
    (12075, "stun_50_51_52_loops.jpg", "Receiver of the corner hang: from stuck-in-corner, is lifted and ends hanging upside down (63 receiver -> 52)."),
    (12076, "stun_50_51_52_loops.jpg", "Hanging upside down (tree of woe), static loop (52 waiting)."),
    (12081, "stun_50_51_52_loops.jpg", "Drops head-first out of the hang and ends lying face down on the mat (52 recovering -> lying)."),
    (12877, "lying_49_poses_by_end_code.jpg", "Flat on the back (end code 20)."),
    (12878, "lying_49_poses_by_end_code.jpg", "Flat face down (end code 21)."),
    (12202, "lying_49_poses_by_end_code.jpg", "Sitting up on the mat (end code 44)."),
    (12227, "lying_49_poses_by_end_code.jpg", "On hands and knees, face down (end code 45)."),
    (12520, "lying_49_poses_by_end_code.jpg", "Flat on the back, arms out (end code 46; the 12603 knocked-flat landing pose)."),
    (12521, "lying_49_poses_by_end_code.jpg", "Flat face down (end code 47; the 12602 knocked-flat landing pose)."),
    (12153, "getup_79_chain.jpg", "Face up: sits up, tucks a leg and rises to a one-knee crouch (lying -> kneel)."),
    (12158, "getup_79_chain.jpg", "Face down: pushes up to hands and knees, then to a one-knee crouch (lying -> kneel)."),
    (12166, "getup_79_chain.jpg", "Face up: rolls over onto the front, then rises to a one-knee crouch facing the other way (end turn 180)."),
    (12220, "getup_79_chain.jpg", "Sitting: rolls forward onto the knees and rises to a crouch (no CSV row)."),
    (12245, "getup_79_chain.jpg", "All fours: rises to a one-knee crouch (no CSV row)."),
    (12171, "getup_79_chain.jpg", "One-knee crouch held in place (kneel hold)."),
    (12157, "getup_79_chain.jpg", "Rises from the one-knee crouch into the 12519 fighting stance."),
    (12172, "getup_79_chain.jpg", "From the crouch, does a backward roll (somersault) and comes up standing 1.56 m behind (not a stumble)."),
    (12154, "getup_79_slow_and_full_variants.jpg", "Slow face-up get-up via a sideways roll to all fours, ends crouched facing 90 deg away."),
    (12155, "getup_79_slow_and_full_variants.jpg", "Slow face-up get-up: rolls over, crawls, ends crouched facing the other way."),
    (12156, "getup_79_slow_and_full_variants.jpg", "Very slow face-up get-up through all fours and kneeling, ends crouched facing ~160 deg away."),
    (12161, "getup_79_slow_and_full_variants.jpg", "Very slow face-down get-up through all fours and kneeling, ends crouched."),
    (12162, "getup_79_slow_and_full_variants.jpg", "Full groggy get-up from face up to standing (100 updates), ends dazed (end code 4)."),
    (12163, "getup_79_slow_and_full_variants.jpg", "Full groggy get-up from face down to standing (100 updates), ends dazed (end code 4)."),
    (12135, "roll_153_candidates.jpg", "Face up: half roll toward the wrestler's right onto the front, 0.49 m sideways (-X)."),
    (12137, "roll_153_candidates.jpg", "Face up: half roll toward the wrestler's left onto the front, 0.51 m sideways (+X)."),
    (12136, "roll_153_candidates.jpg", "Face down: brings the arms and legs in to the roll-ready pose; no body travel. Same samples as 12138."),
    (12139, "roll_153_candidates.jpg", "Full 360 deg sideways roll cycle with the pelvis pinned at the origin (no exported travel)."),
    (12140, "roll_153_candidates.jpg", "Full 360 deg sideways roll cycle the other way, also with no exported travel."),
    (12204, "roll_153_candidates.jpg", "Sitting -> lies back flat face up (posture change within 49; CSV end code 20)."),
    (12218, "roll_153_candidates.jpg", "Sitting idle (CSV end code 44)."),
    (12229, "roll_153_candidates.jpg", "All fours -> collapses flat face down (CSV end code 21)."),
    (12243, "roll_153_candidates.jpg", "All fours idle (CSV end code 45)."),
]


def curated(res: dict) -> dict:
    ec = {r["end_code"]: r for r in res["end_code_to_pose"]["summary"]}
    flat = [20, 21, 38, 39, 44, 45, 46, 47]
    n_all = sum(r["clips"] for r in ec.values())
    n_flat = sum(ec[c]["clips"] for c in flat if c in ec)
    getup = {r["getup"]: r for r in res["getup"]["getup_end_links"]}
    return {
        "lying_entry_clips_checked": n_all,
        "lying_entries_ending_in_flat_postures_20_21_38_39_44_47": n_flat,
        "lying_entries_ending_in_special_poses": n_all - n_flat,
        "special_pose_min_render_cm_to_any_getup_or_roll_start": min(
            min(v["render_cm"] for k, v in r.items() if k.isdigit()) for r in res["pose_to_getup_or_roll_start"]
            if r["end_code"] not in flat),
        "end_turn_sign_votes": res["end_code_to_pose"]["turn_sign_votes_on_nonsymmetric_turns"],
        "kneel_link_render_cm": {str(g): getup[g]["to_12171_turn_plus"]["render_cm"] for g in (12153, 12158, 12166, 12155)},
        "kneel_to_12519_snap_render_cm": {str(g): getup[g]["to_12519_turn_plus"]["render_cm"] for g in (12153, 12158, 12166)},
        "visual_classification_blender": [{"file": f, "sheet": f"screenshots/{sh}", "observation": o} for f, sh, o in VISUAL],
    }


GETUP_STARTS = [12153, 12166, 12154, 12158, 12161, 12220, 12617, 12245, 12162, 12163, 12135, 12137, 12136]


def pose_to_start_matrix() -> list[dict]:
    """Lying loop (rootMotion false, any phase ~ frame 0) -> first update of each get-up / roll candidate."""
    rows = []
    codes = {f: 20 + i for i, f in enumerate(POSE_FILES)}
    codes.update({12202: 44, 12227: 45, 12520: 46, 12521: 47})
    for pose, code in codes.items():
        row = {"pose_file": pose, "end_code": code,
               "posture": "sitting" if code == 44 else "sitting face down (all fours)" if code == 45 else
               ("face down" if code % 2 else "face up")}
        pa = frames(pose)[0]
        for g in GETUP_STARTS:
            pb = frames(g)[0]
            row[str(g)] = {"render_cm": r2(max_joint_cm(pa, pb), 1),
                           "shape_cm": r2(max_joint_cm(pelvis_relative(pa), pelvis_relative(pb)), 1)}
        best = min(GETUP_STARTS, key=lambda g: row[str(g)]["render_cm"])
        row["best_start"] = best
        rows.append(row)
    return rows


def dump(obj, depth=0) -> str:
    """Readable but compact JSON: nested objects indented to depth 2, list records one per line."""
    pad, inner = " " * depth, " " * (depth + 1)
    if isinstance(obj, dict) and depth < 2:
        body = ",\n".join(f"{inner}{json.dumps(k)}: {dump(v, depth + 1)}" for k, v in obj.items())
        return "{\n" + body + "\n" + pad + "}"
    if isinstance(obj, list) and obj and isinstance(obj[0], dict):
        body = ",\n".join(inner + json.dumps(v, ensure_ascii=False, separators=(",", ":")) for v in obj)
        return "[\n" + body + "\n" + pad + "]"
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def main() -> None:
    results = {
        "package": "E - Recovery, stun, lying and get-up source packet",
        "review_date": "2026-11-27",
        "generated_by": "docs/animations/recovery-source-packet/scripts/survey.py",
        "blender_review": {"version": "5.0.1", "mcp_addon": "1.8", "scene": "VPG Recovery Clip Review",
                           "engine": "BLENDER_WORKBENCH", "script": "scripts/recovery_review.py",
                           "sheets": "scripts/build_sheets.py -> screenshots/*.jpg"},
        "conventions": "Conventions match " + __doc__.split("Conventions match ")[1].strip(),
        "player_states_rows": {str(s): state_rows()[s] for s in (23, 24, 46, 47, 48, 49, 50, 51, 52, 62, 63, 78, 79, 99, 104, 153)},
        "inventory": inventory(),
        "end_turn_sign_check": end_turn_sign_check(),
        "lying_poses": lying_pose_table(),
        "end_code_to_pose": end_code_pose_match(),
        "stun": stun_analysis(),
        "getup": getup_analysis(),
        "rolls_153": roll_analysis(),
        "knockdown": knockdown_analysis(),
        "move_end_to_waiting": move_end_to_waiting(),
        "extra_matches": extra_matches(),
        "pose_to_getup_or_roll_start": pose_to_start_matrix(),
    }
    results["summary"] = curated(results)
    OUT.write_text(dump(results) + "\n")
    print("wrote", OUT.relative_to(REPO))


if __name__ == "__main__":
    main()
