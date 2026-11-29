"""Part B: ground drag, submission crawl and state 153 roll-away source evidence (headless, numpy only).

    python3 -I docs/animations/continuity-and-mat-gaps-packet/scripts/mat_gaps.py <out_dir> [ring_geometry.json]

Writes `<out_dir>/mat_gaps.json` (merged into analysis.json by build_outputs.py) and `<out_dir>/mat_tiles.npz` +
`mat_tiles.json` (vertex tiles for blender_render.py). Reads GLBs and reference CSVs only; writes nothing in the repo.
"""
from __future__ import annotations

import csv
import json
import math
import sys

sys.dont_write_bytecode = True   # keep __pycache__ out of the repository (also for rig_tools.py)
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packet_tools as pt  # noqa: E402

rt = pt.rt
REPO = pt.REPO
ANIM = REPO / "assets" / "animations"
CSV_ENGINE = REPO / "data" / "reference" / "no-mercy" / "nm-engine-animations.csv"
CSV_TIMING = REPO / "data" / "reference" / "no-mercy" / "nm-move-timing.csv"
CSV_MASTER = REPO / "data" / "reference" / "no-mercy" / "nm-master-moves.csv"
CSV_STATES = REPO / "data" / "reference" / "no-mercy" / "nm-player-states.csv"
CSV_MOVES = REPO / "data" / "reference" / "no-mercy" / "nm-move-data.csv"
FILE_MAP = REPO / "data" / "animations" / "animation-file-map.json"
J = rt.J
HANDS = [J(n) for n in ("left-hand", "left-fingers", "right-hand", "right-fingers")]
LIMBS = [J(n) for n in ("left-hand", "right-hand", "left-forearm", "right-forearm", "left-foot", "right-foot",
                        "left-lower-leg", "right-lower-leg", "head", "neck")]
CORE = [J(n) for n in ("pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-upper-leg", "right-upper-leg")]


# ----------------------------------------------------------------------------- light decoding

_CACHE: dict = {}


def decode(rel: str) -> dict:
    """World joint positions P [f,19,3] (metres), rotations, sample count, embedded ids (clips.ts forward kinematics)."""
    if rel in _CACHE:
        return _CACHE[rel]
    g, binary = rt.read_glb(ANIM / rel)
    nodes = g["nodes"]
    par = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    anim = g["animations"][0]
    nf = None
    lt = None
    for ch in anim["channels"]:
        s = anim["samplers"][ch["sampler"]]
        out = rt.accessor(g, binary, s["output"])
        if nf is None:
            nf = len(out)
            lt = np.zeros((nf, len(nodes), 3))
            lq = np.zeros((nf, len(nodes), 4))
            for i, n in enumerate(nodes):
                lt[:, i] = n.get("translation", (0, 0, 0))
                lq[:, i] = n.get("rotation", (0, 0, 0, 1))
        if ch["target"]["path"] == "translation":
            lt[:, ch["target"]["node"]] = out
        else:
            lq[:, ch["target"]["node"]] = out
    wt, wq, done = np.zeros_like(lt), np.zeros_like(lq), set()

    def fk(i):
        if i in done:
            return
        if i in par:
            fk(par[i])
            p = par[i]
            wt[:, i] = wt[:, p] + rt.qrot(wq[:, p], lt[:, i])
            wq[:, i] = rt.qmul(wq[:, p], lq[:, i])
        else:
            wt[:, i], wq[:, i] = lt[:, i], lq[:, i]
        done.add(i)

    for i in range(len(nodes)):
        fk(i)
    name_to_node = {n.get("name"): i for i, n in enumerate(nodes)}
    jn = [name_to_node[n] for n in rt.joints()]
    times = rt.accessor(g, binary, anim["samplers"][anim["channels"][0]["sampler"]]["input"])[:, 0]
    out = {"rel": rel, "samples": nf, "P": wt[:, jn], "Q": rt.qnorm(wq[:, jn]),
           "asset_file": (g.get("asset", {}).get("extras") or {}).get("animation_file"),
           "anim_file": (anim.get("extras") or {}).get("file"),
           "time_ok": bool(np.allclose(times, np.arange(nf) / 30.0, atol=1e-5))}
    _CACHE[rel] = out
    return out


_INDEX: dict = {}


def index_files():
    """Every GLB under assets/animations by its embedded asset.extras.animation_file (JSON chunk only), plus
    file-name number checks. Cached."""
    if _INDEX:
        return _INDEX
    for p in sorted(ANIM.rglob("*.glb")):
        g, _ = rt.read_glb(p, json_only=True)
        fid = (g.get("asset", {}).get("extras") or {}).get("animation_file")
        if fid is not None:
            _INDEX.setdefault(int(fid), []).append(str(p.relative_to(ANIM)))
    return _INDEX


def csv_rows(path, key):
    with open(path, newline="") as fh:
        return {int(r[key]): r for r in csv.DictReader(fh) if r.get(key, "").strip().isdigit()}


def file_map():
    """animation-file-map.json: numeric file -> catalog clipId."""
    return {int(e["file"]): e["clipId"] for e in json.loads(FILE_MAP.read_text())["animations"]}


def catalog_by_path():
    return {a["path"]: a for a in rt.catalog()["animations"]}


# ----------------------------------------------------------------------------- posture helpers

def torso_normal(P, f):
    """Unit normal of the torso plane (front of the chest) from shoulders and spine at sample f."""
    l, r = P[f, J("left-upper-arm")], P[f, J("right-upper-arm")]
    up = P[f, J("neck")] - P[f, J("pelvis")]
    across = l - r
    n = np.cross(across, up)   # wrestler faces +Z at rest: left (+X) x up (+Y) = +Z
    return n / (np.linalg.norm(n) + 1e-12)


def posture(P, f):
    py = float(P[f, 0, 1])
    n = torso_normal(P, f)
    if py > 0.55:
        return "upright" if py > 0.85 else "crouch/kneel"
    if n[1] > 0.5:
        return "face up"
    if n[1] < -0.5:
        return "face down"
    return "on side"


def body_axis_yaw(P, f):
    """Heading (deg, rotate(v, yaw) convention: 0 = +Z, 90 = +X) of the pelvis->head axis projected on the mat."""
    d = P[f, J("head")] - P[f, 0]
    return math.degrees(math.atan2(d[0], d[2]))


def facing_yaw(P, f):
    n = torso_normal(P, f)
    return math.degrees(math.atan2(n[0], n[2]))


def rel_pose(P, f, root_xz=True):
    out = P[f].copy()
    if root_xz:
        out[:, [0, 2]] -= P[f, 0, [0, 2]]
    return out


def yawed(P, deg):
    return rt.qrot(rt.qyaw(deg), P)


def pose_dist(a, b):
    return float(np.linalg.norm(a - b, axis=-1).max())


def best_yaw_dist(a, b, step=1.0):
    """min over yaw of max joint distance between root-relative poses a and yawed b."""
    best = (1e9, 0.0)
    for deg in np.arange(-180, 180, step):
        d = pose_dist(a, yawed(b, deg))
        if d < best[0]:
            best = (d, float(deg))
    return best


# ----------------------------------------------------------------------------- 1. pool scan

def pool_scan(index):
    """Unidentified pool + shared/ground + moves/ground (submission holds): members that stay lying on > 70% of samples while the pelvis travels > 0.2 m,
    with a root-relative loop seam < 5 cm (a travelling loop), and members whose pelvis travels with a partner."""
    rels = sorted({r for rs in index.values() for r in rs if r.startswith(("unidentified/", "shared/ground/", "moves/ground/"))})
    rows = []
    for rel in rels:
        try:
            c = decode(rel)
        except Exception as exc:  # noqa: BLE001
            rows.append({"rel": rel, "error": str(exc)})
            continue
        P = c["P"]
        low = float(np.mean(P[:, 0, 1] < 0.35))
        travel = float(np.linalg.norm(P[-1, 0, [0, 2]] - P[0, 0, [0, 2]]))
        seam = pose_dist(rel_pose(P, 0), rel_pose(P, -1))
        rows.append({"rel": rel, "file": c["asset_file"], "samples": c["samples"], "low_fraction": round(low, 3),
                     "pelvis_travel_m": round(travel, 3), "loop_seam_cm": round(seam * 100, 1)})
    lying_travel = [r for r in rows if r.get("low_fraction", 0) > 0.7 and r["pelvis_travel_m"] > 0.2]
    travelling_loops = [r for r in lying_travel if r["loop_seam_cm"] < 5.0]
    return {"scanned": len(rows), "errors": [r for r in rows if "error" in r],
            "lying_and_travelling": lying_travel, "lying_travelling_loops": travelling_loops}


# ----------------------------------------------------------------------------- 2. ground drag

DRAG_GROUPS = [  # (label, entry actor file); files: entry a/r, loop a/r, let-go a/r, short a/r
    ("face up, head", 12326), ("face up, feet", 12334), ("face down, head", 12342), ("face down, feet", 12350),
]


def rel_of(index, fid):
    rs = index.get(fid, [])
    return rs[0] if rs else None


def grip_fit(actor, receiver, frames, hands=HANDS, limbs=LIMBS):
    """Rigid-grip fit over frames: actor hand(f) = t + rotate(receiver limb(f), yaw). Searches yaw at 1 deg and
    returns the best (hand, limb, yaw, t, residual)."""
    best = None
    A, R = actor["P"], receiver["P"]
    for h in hands:
        for limb in limbs:
            for deg in np.arange(-180, 180, 1.0):
                pr = yawed(R[frames, limb], deg)
                t = (A[frames, h] - pr).mean(0)
                res = float(np.linalg.norm(A[frames, h] - pr - t, axis=-1).max())
                if best is None or res < best[4]:
                    best = (h, limb, float(deg), t, res)
    h, limb, deg, t, res = best
    return {"hand": rt.joints()[h], "limb": rt.joints()[limb], "yaw_deg": deg, "t_m": [round(float(v), 3) for v in t],
            "residual_cm": round(res * 100, 2)}


def both_hands_fit(actor, receiver, frames):
    """Best common placement (t, yaw) for both hands, each holding its own receiver limb."""
    A, R = actor["P"], receiver["P"]
    best = None
    for deg in np.arange(-180, 180, 1.0):
        for lh in LIMBS:
            for rh in LIMBS:
                prl = yawed(R[frames, lh], deg)
                prr = yawed(R[frames, rh], deg)
                dl = A[frames, J("left-hand")] - prl
                dr = A[frames, J("right-hand")] - prr
                t = np.concatenate([dl, dr]).mean(0)
                res = float(max(np.linalg.norm(dl - t, axis=-1).max(), np.linalg.norm(dr - t, axis=-1).max()))
                if best is None or res < best[0]:
                    best = (res, deg, lh, rh, t)
    res, deg, lh, rh, t = best
    return {"left_hand_on": rt.joints()[lh], "right_hand_on": rt.joints()[rh], "yaw_deg": float(deg),
            "t_m": [round(float(v), 3) for v in t], "residual_cm": round(res * 100, 2)}


def placement_quat(deg):
    return [round(float(v), 6) for v in rt.qyaw(deg)]


def drag_analysis(index, engine, timing, master, fmap, catalog):
    stand0 = decode(rel_of(index, 12519))["P"]
    kneel = decode(rel_of(index, 12168))["P"]
    lie_up = decode(rel_of(index, 12520))["P"]
    lie_dn = decode(rel_of(index, 12521))["P"]
    groups = []
    ids = []
    for label, base in DRAG_GROUPS:
        files = {"entry": (base, base + 1), "loop": (base + 2, base + 3), "letgo": (base + 4, base + 5),
                 "short": (base + 6, base + 7)}
        g = {"group": label, "files": {}, "identity": []}
        clips = {}
        for step, (a, r_) in files.items():
            for role, fid in (("actor", a), ("receiver", r_)):
                rel = rel_of(index, fid)
                c = decode(rel)
                clips[(step, role)] = c
                P = c["P"]
                ids.append(fid)
                g["identity"].append({
                    "file": fid, "step": step, "role": role, "path": f"assets/animations/{rel}",
                    "asset_extras_animation_file": c["asset_file"], "animation_extras_file": c["anim_file"],
                    "embedded_match": c["asset_file"] == fid == c["anim_file"], "samples": c["samples"],
                    "played_half_frames": c["samples"] - 1, "time_30hz": c["time_ok"],
                    "animations_json_id": catalog.get(rel, {}).get("id"), "file_map_clip_id": fmap.get(fid),
                    "nm_engine_animations_row": fid in engine, "nm_move_timing_row": fid in timing,
                    "nm_master_moves_row": master.get(fid, {}).get("name") if fid in master else None,
                    "pelvis_travel_m": [round(float(v), 3) for v in (P[-1, 0] - P[0, 0])],
                    "pelvis_y_m": [round(float(P[:, 0, 1].min()), 3), round(float(P[:, 0, 1].max()), 3)],
                    "posture_first_last": [posture(P, 0), posture(P, -1)],
                })
        A, R = clips[("loop", "actor")]["P"], clips[("loop", "receiver")]["P"]
        n = len(A)
        loop_frames = list(range(n))
        fit1 = grip_fit(clips[("loop", "actor")], clips[("loop", "receiver")], loop_frames)
        fit2 = both_hands_fit(clips[("loop", "actor")], clips[("loop", "receiver")], loop_frames)
        travel_a = A[-1, 0] - A[0, 0]
        travel_r = R[-1, 0] - R[0, 0]
        cyc = n - 1
        # receiver root relative to actor root: clips share one origin, so the authored placement is (0, 0, 0) / 0 deg
        # *if* both members are exported in one frame. Check: the receiver's pelvis relative to the actor's pelvis.
        sep0 = R[0, 0] - A[0, 0]
        chain = {}
        e_a, e_r = clips[("entry", "actor")]["P"], clips[("entry", "receiver")]["P"]
        l_a, l_r = clips[("letgo", "actor")]["P"], clips[("letgo", "receiver")]["P"]
        lie = lie_dn if "down" in label else lie_up
        chain["12168_end_to_entry_actor_shape_cm"] = round(pose_dist(rel_pose(kneel, -1), rel_pose(e_a, 0)) * 100, 1)
        chain["lying_pose_to_entry_receiver_best_yaw"] = [round(v, 1) for v in best_yaw_dist(rel_pose(lie, 0) * [1, 1, 1], rel_pose(e_r, 0))]
        chain["entry_end_to_loop_start_cm"] = {"actor": round(pose_dist(e_a[-1], A[0]) * 100, 1),
                                               "receiver": round(pose_dist(e_r[-1], R[0]) * 100, 1)}
        chain["loop_wrap_with_cycle_travel_cm"] = {
            "actor": round(pose_dist(A[-1], A[0] + np.array([travel_a[0], 0, travel_a[2]])) * 100, 1),
            "receiver": round(pose_dist(R[-1], R[0] + np.array([travel_r[0], 0, travel_r[2]])) * 100, 1)}
        chain["loop_wrap_without_travel_cm (rootMotion step-back today)"] = {
            "actor": round(pose_dist(A[-1], A[0]) * 100, 1), "receiver": round(pose_dist(R[-1], R[0]) * 100, 1)}
        # let-go is authored at the loop start (head groups) or one cycle further (feet groups)
        d0 = pose_dist(A[0], l_a[0])
        d1 = pose_dist(A[-1], l_a[0])
        chain["letgo_authored_at"] = "loop start" if d0 <= d1 else "loop end (one cycle on)"
        chain["loop_to_letgo_cm"] = {"actor": round(min(d0, d1) * 100, 1),
                                     "receiver": round(min(pose_dist(R[0], l_r[0]), pose_dist(R[-1], l_r[0])) * 100, 1)}
        mid = cyc // 2
        chain["mid_cycle_to_letgo_shape_cm (release without waiting)"] = {
            "actor": round(pose_dist(rel_pose(A, mid), rel_pose(l_a, 0)) * 100, 1),
            "receiver": round(pose_dist(rel_pose(R, mid), rel_pose(l_r, 0)) * 100, 1)}
        chain["letgo_end_actor_to_12168_end_shape_cm"] = round(pose_dist(rel_pose(l_a, -1), rel_pose(kneel, -1)) * 100, 1)
        chain["letgo_end_actor_to_12519_shape_cm"] = round(pose_dist(rel_pose(l_a, -1), rel_pose(stand0, 0)) * 100, 1)
        chain["letgo_end_receiver_to_lying_best_yaw"] = [round(v, 1) for v in best_yaw_dist(rel_pose(l_r, -1), rel_pose(lie, 0))]
        g.update({
            "loop_samples": n, "cycle_updates": cyc,
            "loop_travel_m": {"actor": [round(float(v), 3) for v in travel_a], "receiver": [round(float(v), 3) for v in travel_r]},
            "speed_cm_per_update": round(float(np.linalg.norm(travel_a[[0, 2]])) * 100 / cyc, 2),
            "travel_heading_deg_actor_frame": round(math.degrees(math.atan2(travel_a[0], travel_a[2])), 1),
            "receiver_minus_actor_pelvis_frame0_m": [round(float(v), 3) for v in sep0],
            "grip_single_hand": fit1, "grip_both_hands": fit2,
            "receiver_body_axis_yaw_deg": round(body_axis_yaw(R, 0), 1),
            "receiver_posture": posture(R, 0),
            "actor_facing_deg": round(facing_yaw(A, 0), 1),
            "chain": chain,
        })
        groups.append(g)
    return {"groups": groups, "ids": ids}


# ----------------------------------------------------------------------------- 3. roll-away 153

ROLL_FILES = (12135, 12136, 12137, 12138, 12139, 12140)


LYING_CANDIDATES = (*range(12877, 12901), 12202, 12227, 12520, 12521, 12218, 12243, 12204, 12229, 12620, 12709, 12732,
                    12244, 12308, 12318)
GETUP_STARTS = (12153, 12154, 12155, 12156, 12158, 12159, 12160, 12161, 12166, 12220, 12221, 12222, 12245, 12246, 12247,
                12162, 12163, 12164, 12165, 12167)


def nearest(P_end, refs, k=3):
    rows = []
    for fid, ref in refs.items():
        d, deg = best_yaw_dist(rel_pose(ref, 0), rel_pose(P_end, -1), step=2.0)
        rows.append((d, fid, deg))
    rows.sort()
    return [{"file": fid, "best_yaw_dist_cm": round(d * 100, 1), "yaw_deg": deg} for d, fid, deg in rows[:k]]


def roll_analysis(index, engine, fmap, catalog, states):
    lying = {f: decode(rel_of(index, f))["P"] for f in (12520, 12521, 12877, 12878)}
    getup = {f: decode(rel_of(index, f))["P"] for f in (12153, 12158)}
    all_lying = {f: decode(rel_of(index, f))["P"] for f in LYING_CANDIDATES if rel_of(index, f)}
    all_getup = {f: decode(rel_of(index, f))["P"] for f in GETUP_STARTS if rel_of(index, f)}
    stand = decode(rel_of(index, 12519))["P"]
    rows = []
    for fid in ROLL_FILES:
        rel = rel_of(index, fid)
        c = decode(rel)
        P = c["P"]
        row = engine.get(fid, {})
        end_units = float(row.get("end_turn_units") or 0)
        f_turn = facing_yaw(P, -1) - facing_yaw(P, 0)
        axis_turn = body_axis_yaw(P, -1) - body_axis_yaw(P, 0)
        wrap = lambda a: (a + 180) % 360 - 180
        ext = np.linalg.norm(P[:, :, [0, 2]] - P[:, :1, [0, 2]], axis=-1).max()
        xs, zs = P[:, :, 0], P[:, :, 2]
        half_x = float(((xs.max(1) - xs.min(1)) / 2).max())
        half_z = float(((zs.max(1) - zs.min(1)) / 2).max())
        ends = {}
        for name, ref in {**{f"lying_{k}": v for k, v in lying.items()}, **{f"getup_{k}_start": v for k, v in getup.items()}}.items():
            d, deg = best_yaw_dist(rel_pose(ref, 0), rel_pose(P, -1))
            ends[name] = {"best_yaw_dist_cm": round(d * 100, 1), "yaw_deg": deg}
        starts = {}
        for name, ref in {f"lying_{k}": v for k, v in lying.items()}.items():
            d, deg = best_yaw_dist(rel_pose(ref, 0), rel_pose(P, 0))
            starts[name] = {"best_yaw_dist_cm": round(d * 100, 1), "yaw_deg": deg}
        rows.append({
            "file": fid, "path": f"assets/animations/{rel}", "asset_extras_animation_file": c["asset_file"],
            "animation_extras_file": c["anim_file"], "embedded_match": c["asset_file"] == fid == c["anim_file"],
            "samples": c["samples"], "played_half_frames": c["samples"] - 1,
            "animations_json_id": catalog.get(rel, {}).get("id"), "file_map_clip_id": fmap.get(fid),
            "csv": {k: row.get(k) for k in ("anvil_name", "length_updates", "end_code", "end_code_next_state", "end_turn_units",
                                            "end_turn_deg", "travel_x", "travel_z_forward", "used_by")} if row else None,
            "engine_end_turn_deg (-end_turn rule)": round(-end_units * 360 / 4096, 3),
            "posture_first_last": [posture(P, 0), posture(P, -1)],
            "pelvis_y_m": [round(float(P[:, 0, 1].min()), 3), round(float(P[:, 0, 1].max()), 3)],
            "pelvis_travel_m": [round(float(v), 3) for v in (P[-1, 0] - P[0, 0])],
            "pelvis_travel_game_units": [round(float(v) * 100, 1) for v in (P[-1, 0] - P[0, 0])],
            "max_pelvis_lateral_swing_m": [round(float(P[:, 0, 0].min() - P[0, 0, 0]), 3), round(float(P[:, 0, 0].max() - P[0, 0, 0]), 3)],
            "torso_facing_turn_deg": round(wrap(f_turn), 1), "body_axis_turn_deg": round(wrap(axis_turn), 1),
            "body_axis_yaw_first_deg": round(body_axis_yaw(P, 0), 1),
            "max_joint_reach_from_pelvis_m": round(float(ext), 3),
            "wall_sphere_half_extent_units": [round(half_x * 100, 1), round(half_z * 100, 1)],
            "start_vs_lying_poses": starts, "end_vs_lying_and_getup_starts": ends,
            "end_vs_12519_standing_shape_cm": round(pose_dist(rel_pose(P, -1), rel_pose(stand, 0)) * 100, 1),
            "end_nearest_lying_poses": nearest(P, all_lying),
            "end_nearest_getup_starts": nearest(P, all_getup),
            "end_vs_roll_entries": {str(f): round(best_yaw_dist(rel_pose(decode(rel_of(index, f))["P"], 0), rel_pose(P, -1), 2.0)[0] * 100, 1)
                                    for f in (12136, 12139, 12140)},
            "wall_sphere_radius_units_max": round(max(half_x, half_z) * 100, 1),
        })
    # chains: entry end -> cycle start (with the cycle placed at the entry's end root and best yaw)
    chain = {}
    for a in (12135, 12136, 12137):
        for b in (12139, 12140):
            Pa, Pb = decode(rel_of(index, a))["P"], decode(rel_of(index, b))["P"]
            d, deg = best_yaw_dist(rel_pose(Pa, -1), rel_pose(Pb, 0))
            chain[f"{a}->{b}"] = {"best_yaw_dist_cm": round(d * 100, 1), "yaw_deg": deg}
    for a in (12139, 12140):
        for b in (12139, 12140):
            Pa, Pb = decode(rel_of(index, a))["P"], decode(rel_of(index, b))["P"]
            chain[f"{a}->{b}"] = {"same_frame_dist_cm": round(pose_dist(Pa[-1], Pb[0]) * 100, 1)}
    st = {}
    with open(CSV_STATES, newline="") as fh:
        for r_ in csv.reader(fh):
            if r_ and r_[0] in ("49", "79", "153"):
                st[r_[0]] = r_
    return {"clips": rows, "chain": chain, "nm_player_states_rows": st}


# ----------------------------------------------------------------------------- 4. submission crawl

def crawl_evidence(pool, catalog, engine, timing):
    names = [path for path, a in catalog.items() if "crawl" in json.dumps(a).lower()]
    files = [r for r in pool["lying_travelling_loops"]]
    with open(CSV_MOVES, newline="") as fh:
        moves = list(csv.DictReader(fh))
    subs = [m for m in moves if "submission" in (m.get("flags_set") or "")]
    nocrawl = [m for m in subs if "no_crawl_to_the_ropes" in (m.get("flags_set") or "")]
    rows = []
    with open(CSV_STATES, newline="") as fh:
        for r_ in csv.reader(fh):
            if r_ and r_[0] in ("72", "73"):
                rows.append(r_)
    return {
        "catalog_entries_mentioning_crawl": sorted(set(names)),
        "engine_csv_names_with_crawl": [k for k, v in engine.items() if "crawl" in (v.get("anvil_name") or "").lower()],
        "move_timing_names_with_crawl": [k for k, v in timing.items() if "crawl" in json.dumps(v).lower()],
        "glb_paths_with_crawl": [r for rs in index_files().values() for r in rs if "crawl" in r.lower()],
        "lying_travelling_loops_in_pool": files,
        "records_with_submission_flag": len(subs),
        "records_with_no_crawl_flag": len(moves and [m for m in moves if "no_crawl_to_the_ropes" in (m.get("flags_set") or "")]),
        "submission_records_with_no_crawl_flag": len(nocrawl),
        "nm_player_states_72_73": rows,
    }


# ----------------------------------------------------------------------------- tiles

def mesh_at(rel, f, root=(0.0, 0.0, 0.0), yaw=0.0):
    c = rt.decode_clip(rel)
    v = rt.clip_mesh(c, min(f, c["samples"] - 1))
    return rt.qrot(rt.qyaw(yaw), v) + np.asarray(root, float)


def joints_at(rel, f, root=(0.0, 0.0, 0.0), yaw=0.0):
    P = decode(rel)["P"][min(f, decode(rel)["samples"] - 1)]
    return rt.qrot(rt.qyaw(yaw), P) + np.asarray(root, float)


def face_labels(c):
    """Per-triangle joint of the animation GLB's native rigid mesh (first vertex's joint)."""
    m = c["mesh"]
    vj = m["jnt"][np.arange(len(m["jnt"])), np.argmax(m["wts"], 1)]
    return vj[m["tris"][:, 0]]


def export_meshes(index, out_dir):
    """Clip-space native-mesh vertices of every drag step and roll clip for blender_study.py / renders."""
    arrays, meta = {}, {}
    files = [f for _, base in DRAG_GROUPS for f in range(base, base + 6)] + list(ROLL_FILES) + [12520, 12521, 12168]
    for fid in files:
        rel = rel_of(index, fid)
        c = rt.decode_clip(rel)
        arrays[f"v{fid}"] = np.stack([rt.clip_mesh(c, f) for f in range(c["samples"])]).astype(np.float32)
        arrays[f"j{fid}"] = c["P"].astype(np.float32)
        meta[str(fid)] = {"rel": rel, "samples": c["samples"]}
    c = rt.decode_clip(rel_of(index, 12326))
    arrays["tris"] = c["mesh"]["tris"].astype(np.int32)
    arrays["face_joint"] = face_labels(c).astype(np.int32)
    np.savez_compressed(out_dir / "mat_meshes.npz", **arrays)
    (out_dir / "mat_meshes.json").write_text(json.dumps({"files": meta, "joints": list(rt.joints()),
                                                       "core": CORE, "hands": [J(n) for n in ("left-hand", "left-fingers", "right-hand", "right-fingers", "left-forearm", "right-forearm")]}, indent=1))


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    index = index_files()
    engine = csv_rows(CSV_ENGINE, "anim_id")
    timing_rows = {}
    with open(CSV_TIMING, newline="") as fh:
        rdr = csv.DictReader(fh)
        for r_ in rdr:
            for k in r_:
                if k and "file" in k.lower() and (r_[k] or "").strip().isdigit():
                    timing_rows[int(r_[k])] = r_
    master = csv_rows(CSV_MASTER, list(csv.DictReader(open(CSV_MASTER)).fieldnames)[0])
    fmap = file_map()
    catalog = catalog_by_path()
    pool = pool_scan(index)
    drag = drag_analysis(index, engine, timing_rows, master, fmap, catalog)
    roll = roll_analysis(index, engine, fmap, catalog, None)
    crawl = crawl_evidence(pool, catalog, engine, timing_rows)
    export_meshes(index, out_dir)
    result = {"pool_scan": pool, "drag": drag, "roll_153": roll, "crawl": crawl}
    (out_dir / "mat_gaps.json").write_text(json.dumps(result, indent=1, default=float))
    print(json.dumps({"pool": {k: (len(v) if isinstance(v, list) else v) for k, v in pool.items()},
                      "travelling_loops": pool["lying_travelling_loops"]}, indent=1))


if __name__ == "__main__":
    main()
