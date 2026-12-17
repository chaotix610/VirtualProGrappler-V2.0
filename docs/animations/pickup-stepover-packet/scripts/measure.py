"""Pose, seam, travel and end-turn measurements (joints only) and the Blender sweep specs.

    python3 -I -B measure.py <work_dir>

Writes measure.json, plus sweep_track, sweep_grid, sweep_over and sweep_hurdle (.npz/.json) for blender_tool.py. All pose distances are
mean / max joint distance in cm with the pelvises aligned, which is what a pelvis rebase leaves visible; "absolute"
distances keep the clip origin, which is what `AnimationPlayer.continueWith` leaves visible.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ps_common as ps  # noqa: E402
import numpy as np  # noqa: E402

IDLES = {f"style {i}": 11737 + i for i in range(7)}
WALKS = {f"style {i}": range(11752 + 6 * i, 11758 + 6 * i) for i in range(7)}
VARIANT_POSES = {20 + i: 12877 + i for i in range(24)}   # 49's damage poses, end codes 20-43 (even = face up)


def rng(values) -> list[float]:
    v = sorted(values)
    return [round(v[0], 1), round(float(np.median(v)), 1), round(v[-1], 1)]


def loop_gaps(fid: int, target) -> list[float]:
    """[best, median, worst] mean joint gap over every phase of a looping clip."""
    n = max(1, ps.samples(fid) - 1)
    return rng(ps.pose_gap(ps.P(fid, i), target)[0] for i in range(n))


def entry(ap: int, form: str) -> dict:
    lift = ps.step_file(ap, form, "lift")
    A, R = ps.P(lift, 0), ps.P(lift + 1, 0)
    t, yaw = ps.placement(ap, form)
    down = ps.CHAIN[ap]["faceDown"]
    codes = [45 if down else 44] if form == "short" else [47 if down else 46]
    out = {
        "lift": [lift, lift + 1],
        "actor_from_stance_12519_cm": ps.r(ps.pose_gap(ps.P(ps.STANCE, 0), A), 1),
        "actor_from_idles_cm": {k: loop_gaps(f, A) for k, f in IDLES.items()},
        "actor_from_walks_cm": rng(g for fs in WALKS.values() for f in fs for g in loop_gaps(f, A)),
        "receiver_from_canonical_cm": {str(c): {"file": ps.LYING[c], "gap": loop_gaps(ps.LYING[c], R),
                                                "absolute_cm": round(ps.joint_dist(ps.P(ps.LYING[c], 0), R), 1)} for c in codes},
        "start_relation": ps.relation(A, ps.place(R, t, yaw)),
    }
    if form == "long":
        out["receiver_from_damage_poses_cm"] = {str(c): loop_gaps(f, R) for c, f in VARIANT_POSES.items() if (c % 2 == 1) == down}
        medians = {c: g[1] for c, g in out["receiver_from_damage_poses_cm"].items()}
        out["damage_pose_medians_cm"] = rng(medians.values())
    return out


def joins(ap: int) -> list[dict]:
    out = []
    pairs = [("long", "lift", "pull"), ("long", "lift", "half"), ("long", "pull", "stand"), ("long", "pull", "counter"),
             ("short", "lift", "stand"), ("short", "lift", "counter")]
    for form, a, b in pairs:
        fa, fb = ps.step_file(ap, form, a), ps.step_file(ap, form, b)
        row = {"form": form, "join": f"{a} -> {b}", "files": [fa, fb]}
        for who, o in (("actor", 0), ("receiver", 1)):
            e, s = ps.P(fa + o, -1), ps.P(fb + o, 0)
            row[f"{who}_absolute_cm"] = round(ps.joint_dist(e, s), 1)
            row[f"{who}_pose_cm"] = round(ps.pose_gap(e, s)[0], 1)
            row[f"{who}_root_jump_cm"] = round(ps.horiz(s[0] - e[0]) * 100, 1)
        out.append(row)
    return out


NEXT = {  # (form, ending) -> next state and first clip for (actor, receiver)
    "stand": ((48, ps.STANCE), (50, ps.DAZED)),
    "counter_up": ((51, ps.DOUBLED), (48, ps.STANCE)),
    "counter_down": ((81, ps.BACK_HOLD[0]), (82, ps.BACK_HOLD[1])),
    "half_up": ((48, ps.STANCE), (49, ps.LYING[44])),
    "half_down": ((48, ps.STANCE), (49, ps.LYING[45])),
}


def endings(ap: int) -> list[dict]:
    down, out = ps.CHAIN[ap]["faceDown"], []
    for form, steps in (("long", ("stand", "counter", "half")), ("short", ("stand", "counter"))):
        t, yaw = ps.placement(ap, form)
        for step in steps:
            f = ps.step_file(ap, form, step)
            key = step if step == "stand" else step + ("_down" if down else "_up")
            row = {"form": form, "ending": step, "files": [f, f + 1], "lengths": [ps.samples(f) - 1, ps.samples(f + 1) - 1]}
            ends = []
            for who, o in (("actor", 0), ("receiver", 1)):
                E = ps.P(f + o, -1)
                state, clip = NEXT[key][o]
                gap, turn = ps.yaw_fit(E, ps.P(clip, 0))
                peak = float(np.linalg.norm(ps.rot_y(ps.rel(ps.P(clip, 0)), turn) - ps.rel(E), axis=1).max() * 100)
                as_is = ps.pose_gap(E, ps.P(clip, 0))[0]
                options = {}
                for name, c in (("stance 12519", ps.STANCE), ("dazed 12556", ps.DAZED), ("dazed 12557", 12557), ("doubled 12562", ps.DOUBLED),
                                ("back-hold actor 11909", 11909), ("back-hold target 11910", 11910), ("sitting 12202", 12202), ("all fours 12227", 12227)):
                    options[name] = ps.r(ps.yaw_fit(E, ps.P(c, 0)), 1)
                best = min(options, key=lambda k: options[k][0])
                row[who] = {"next_state": state, "next_file": clip, "pose_cm_after_turn": round(gap, 1), "pose_max_cm_after_turn": round(peak, 1), "pose_cm_without_turn": round(as_is, 1),
                            "fitted_end_turn_deg_engine": round(turn, 1), "best_free_pose": [best, *options[best]], "all_fits": options,
                            "root_at_end_cm": ps.r(E[0] * [100, 0, 100], 1), "rebase_needed_cm": round(ps.horiz(E[0] - ps.P(clip, 0)[0]) * 100, 1)}
                ends.append(E)
            row["end_relation"] = ps.relation(ends[0], ps.place(ends[1], t, yaw))
            # after both end turns: the receiver's bearing and facing in the attacker's new frame
            ta, tr = row["actor"]["fitted_end_turn_deg_engine"], row["receiver"]["fitted_end_turn_deg_engine"]
            d = ps.rot_y(ps.place(ends[1], t, yaw)[0] - ends[0][0], -ta) * 100
            row["after_turns"] = {"receiver_right_cm": round(float(d[0]), 1), "receiver_ahead_cm": round(float(d[2]), 1),
                                  "receiver_yaw_relative_deg": round(ps.wrap(yaw + tr - ta), 1)}
            if key == "counter_down":
                A, R = ends[0], ps.place(ends[1], t, yaw)
                la, lr = ps.P(11909, 0), ps.P(11910, 0)
                turn = row["actor"]["fitted_end_turn_deg_engine"]
                # back-hold placement relative to the actor's drawn pelvis
                d = ps.rot_y(R[0] - A[0], -turn) * 100
                row["end_relation_in_hold_frame_cm"] = {"right": round(float(d[0]), 1), "ahead": round(float(d[2]), 1),
                                                        "receiver_yaw": round(ps.wrap(yaw + row["receiver"]["fitted_end_turn_deg_engine"] - turn), 1)}
                row["loop_first_pelvis_cm"] = [ps.r(la[0] * 100, 1), ps.r(lr[0] * 100, 1)]
            out.append(row)
    return out


def play_orders(ap: int) -> list[dict]:
    """Root travel and pair extents of every play order in the actor's clip frame."""
    out = []
    for name, steps in ps.PLAYS.items():
        form = name.split()[0]
        t, yaw = ps.placement(ap, form)
        A, R, updates = [], [], 0
        for s in steps:
            f = ps.step_file(ap, form, s)
            n = max(ps.samples(f), ps.samples(f + 1)) - 1
            updates += n
            A += [ps.P(f, i) for i in range(n + 1)]
            R += [ps.place(ps.P(f + 1, i), t, yaw) for i in range(n + 1)]
        A, R = np.array(A), np.array(R)
        allj = np.concatenate([A, R], 1)
        gaps = np.hypot(A[:, 0, 0] - R[:, 0, 0], A[:, 0, 2] - R[:, 0, 2]) * 100
        out.append({"play": name, "files": [ps.step_file(ap, form, s) for s in steps], "updates": updates,
                    "actor_root_travel_cm": round(ps.horiz(A[-1, 0] - A[0, 0]) * 100, 1),
                    "receiver_root_travel_cm": round(ps.horiz(R[-1, 0] - R[0, 0]) * 100, 1),
                    "pelvis_distance_cm": [round(float(gaps[0]), 1), round(float(gaps.min()), 1), round(float(gaps[-1]), 1)],
                    "pair_extent_cm": {"x": ps.r([allj[..., 0].min() * 100, allj[..., 0].max() * 100], 0),
                                       "z": ps.r([allj[..., 2].min() * 100, allj[..., 2].max() * 100], 0)}})
    return out


def step_clip(fid: int) -> dict:
    A = ps.P(fid)
    feet = [A[:, i] for i in ps.FEET]
    lf, rf = (f * 100 for f in feet)
    rows = [{"sample": i, "pelvis_forward_cm": round(float(A[i, 0, 2] * 100), 1), "pelvis_height_cm": round(float(A[i, 0, 1] * 100), 1),
             "left_foot": ps.r([lf[i, 2], lf[i, 1]], 0), "right_foot": ps.r([rf[i, 2], rf[i, 1]], 0)} for i in range(len(A))]
    low = np.minimum(lf[:, 1], rf[:, 1])
    air = [i for i in range(len(A)) if low[i] > 20]
    return {"file": fid, "path": ps.glb_index()[fid], "samples": len(A), "engine_row": ps.engine()[fid],
            "root_travel_cm": round(ps.horiz(A[-1, 0] - A[0, 0]) * 100, 1), "lateral_drift_cm": round(float((A[-1, 0, 0] - A[0, 0, 0]) * 100), 1),
            "pelvis_peak_cm": round(float(A[:, 0, 1].max() * 100), 1), "foot_peaks_cm": ps.r([lf[:, 1].max(), rf[:, 1].max()], 0),
            "both_feet_above_20cm_samples": [air[0], air[-1]] if air else None,
            "pelvis_per_update_cm": ps.r(np.hypot(*(np.diff(A[:, 0, [0, 2]], axis=0) * 100).T), 1), "track": rows}


def step_seams() -> dict:
    """The start seams of 158 and 159 against every clip they can follow, and their end seams."""
    A, B = ps.P(ps.STEP_OVER), ps.P(ps.HURDLE)
    over = {"start_from_stance_12519": ps.r(ps.pose_gap(ps.P(ps.STANCE, 0), A[0]), 1),
            "start_from_idles": {k: loop_gaps(f, A[0]) for k, f in IDLES.items()},
            "start_from_walks": rng(g for fs in WALKS.values() for f in fs for g in loop_gaps(f, A[0])),
            "start_from_run_phases": {str(c): loop_gaps(c, A[0]) for c in ps.RUN_CYCLES},
            "end_to_stance_12519_after_turn": ps.r(ps.yaw_fit(A[-1], ps.P(ps.STANCE, 0)), 1),
            "end_to_stance_12519_without_turn": ps.r(ps.pose_gap(A[-1], ps.P(ps.STANCE, 0)), 1),
            "end_to_run_cycle_best": {str(c): min(ps.r(ps.yaw_fit(A[-1], p), 1) for p in ps.P(c)) for c in ps.RUN_CYCLES}}
    hurdle = {"start_by_run_phase_cm": {}, "end_to_run_phase_cm": {}, "start_from_stance_12519": ps.r(ps.pose_gap(ps.P(ps.STANCE, 0), B[0]), 1),
              "end_to_stance_12519": ps.r(ps.pose_gap(B[-1], ps.P(ps.STANCE, 0)), 1), "start_from_rebound_out_11954_end": ps.r(ps.pose_gap(ps.P(11954, -1), B[0]), 1)}
    for c in (11835, 11836):  # the one-shot run start that state 3 plays first
        g = [ps.pose_gap(p, B[0])[0] for p in ps.P(c)]
        hurdle.setdefault("start_by_run_start_sample_cm", {})[str(c)] = ps.r(g, 1)
    for c in ps.RUN_CYCLES:
        n = ps.samples(c) - 1
        starts = [ps.pose_gap(ps.P(c, i), B[0]) for i in range(n)]
        ends = [ps.pose_gap(B[-1], ps.P(c, i)) for i in range(n)]
        best = min(range(n), key=lambda i: starts[i][0])
        hurdle["start_by_run_phase_cm"][str(c)] = {"cycle_updates": n, "mean_by_phase": ps.r([s[0] for s in starts], 1), "best_phase": best,
                                                   "best_mean_max": ps.r(starts[best], 1)}
        hurdle["end_to_run_phase_cm"][str(c)] = {"phase_0_mean_max": ps.r(ends[0], 1), "best_phase": int(min(range(n), key=lambda i: ends[i][0])),
                                                 "best_mean": round(min(e[0] for e in ends), 1)}
    return {"158": over, "159": hurdle}


def phase_wait() -> dict:
    """If 159 may start at any update while the target is inside a distance window, how good is the best phase?"""
    B0, out = ps.P(ps.HURDLE, 0), {}
    for speed in (9.0, 10.5, 12.0, 13.5):
        row = {}
        for cyc in (11839, 11842):
            n = ps.samples(cyc) - 1
            gap = [ps.pose_gap(ps.P(cyc, i), B0)[0] for i in range(n)]
            for width in (0, 20, 40, 60):
                k = int(width // speed) + 1
                best = [min(gap[(p + j) % n] for j in range(k)) for p in range(n)]
                row[f"{cyc} window {width} cm"] = {"updates": k, "mean_seam_cm": round(float(np.mean(best)), 1), "worst_seam_cm": round(max(best), 1)}
        out[f"{speed} units/update"] = row
    return out


def hold_fits() -> dict:
    """The receiver placement that makes a face-down "counter" end exactly in the back-hold loop 11909/11910 at that
    loop's catalog placement, and how far the recorded and proposed placements leave the opponent from it."""
    lt, ly, status = ps.catalog_placement(11910)
    A0, R0 = ps.P(11909, 0), ps.place(ps.P(11910, 0), lt, ly)
    out = {"loop_placement": {"translation_m": lt, "yaw_degrees": ly, "status": status}, "loop_pelvis_relation": ps.relation(A0, R0), "fits": []}
    for ap in (3, 4):
        for form in ("long", "short"):
            f = ps.step_file(ap, form, "counter")
            t, yaw, ra = ps.rigid_fit(A0, ps.P(f, -1))
            target = ps.place(R0, t, yaw)
            ft, fy, rr = ps.rigid_fit(ps.P(f + 1, -1), target)
            row = {"approach": ap, "form": form, "files": [f, f + 1], "fitted_translation_m": ps.r(ft, 3), "fitted_yaw_degrees": round(fy % 360, 1),
                   "actor_residual_cm": round(ra, 1), "receiver_residual_cm": round(rr, 1)}
            for name, (pt, py) in (("recorded", ps.recorded(ap, form)), ("proposed", ps.placement(ap, form))):
                end = ps.place(ps.P(f + 1, -1), pt, py)
                row[f"{name}_slide_into_hold_cm"] = round(ps.horiz(end[0] - target[0]) * 100, 1)
                row[f"{name}_end_relation"] = ps.relation(ps.P(f, -1), end)
            out["fits"].append(row)
    return out


def half_to_short() -> list[dict]:
    """After a half pick-up (step 5) a second R starts the short form: how far does the attacker have to step?"""
    out = []
    for ap in ps.CHAIN:
        h, s = ps.step_file(ap, "long", "half"), ps.step_file(ap, "short", "lift")
        rows = {}
        for name, get in (("recorded", ps.recorded), ("proposed", ps.placement)):
            a, b = ps.relation(ps.P(h, -1), ps.place(ps.P(h + 1, -1), *get(ap, "long"))), ps.relation(ps.P(s, 0), ps.place(ps.P(s + 1, 0), *get(ap, "short")))
            rows[name] = {"half_end": a, "short_start": b, "step_cm": round(float(np.hypot(a["right_cm"] - b["right_cm"], a["ahead_cm"] - b["ahead_cm"])), 1)}
        out.append({"approach": ap, **rows})
    return out


def entry_glide() -> dict:
    """How far the attacker moves to the lift's start spot, from anywhere the entry rule accepts: pelvis distance 66
    (two body radii) to 100, every bearing, side chosen by which side of the body axis the attacker is on."""
    out = {}
    for (ap_pos, ap_neg), code, form in (((1, 2), 46, "long"), ((3, 4), 47, "long"), ((1, 2), 44, "short"), ((3, 4), 45, "short")):
        pelvis = ps.P(ps.LYING[code], 0)[0] * 100
        d, turns, side = [], [], []
        for dist in (66, 75, 85, 99):
            for b in range(0, 360, 5):
                a = pelvis + ps.rot_y([0, 0, dist], b)
                t, yaw = ps.placement(ap_pos if a[0] >= 0 else ap_neg, form)
                ay = -yaw
                spot = -ps.rot_y(np.asarray(t) * 100, ay)
                move = ps.horiz(spot - a)
                facing = np.degrees(np.arctan2(pelvis[0] - a[0], pelvis[2] - a[2]))
                d.append(move)
                turns.append(abs(ps.wrap(ay - facing)))
                if abs(a[0] - pelvis[0]) >= dist * 0.5:
                    side.append(move)
        out[f"{ps.POSTURE[code]} ({form})"] = {"move_cm_min_median_max": rng(d), "move_cm_within_60_deg_of_a_side": rng(side), "turn_deg_median_max": rng(turns)[1:]}
    return out


# ---------------------------------------------------------------- Blender sweep specs

class Jobs:
    def __init__(self):
        self.arrays, self.jobs = {}, []

    def ref(self, key: str, verts, fid: int) -> dict:
        self.arrays[key] = np.asarray(verts, np.float32)
        self.arrays[f"t{fid}"], self.arrays[f"j{fid}"] = ps.mesh_tris(fid), ps.tri_joint(fid)
        self.arrays[f"vj{fid}"] = ps.clip(fid)["mesh"]["jnt"][:, 0].astype(np.int32)
        return {"verts": key, "tris": f"t{fid}", "joint": f"j{fid}", "vjoint": f"vj{fid}"}

    def stack(self, frames) -> dict:
        """frames: [(file, sample)]; negative samples count from the end, others clamp."""
        key = "m" + "_".join(f"{f}.{i}" for f, i in (frames[0], frames[-1])) + f"_{len(frames)}"
        return self.ref(key, np.stack([ps.mesh(f, i if i >= 0 else ps.samples(f) + i) for f, i in frames]), frames[0][0])

    def write(self, work: Path, name: str) -> None:
        np.savez_compressed(work / f"sweep_{name}.npz", **self.arrays)
        ps.write_json(work / f"sweep_{name}.json", {"jobs": self.jobs})


def hold_frames(ap: int, form: str) -> list[tuple[int, int]]:
    L, S = ps.step_file(ap, form, "lift"), ps.step_file(ap, form, "stand")
    if form == "long":
        return [(L, 12), (L, 16)] + [(ps.CHAIN[ap]["pull"], i) for i in (5, 10, 15, 20, 25)] + [(S, 2), (S, 5)]
    return [(L, i) for i in (8, 12, 16, 20, 24)] + [(S, 2), (S, 6)]


def sweep_specs(work: Path) -> None:
    J = Jobs()
    for ap in ps.CHAIN:
        for form, steps in (("long", ps.LONG_STEPS), ("short", ps.SHORT_STEPS)):
            sets = [("proposed", ps.placement(ap, form))] + ([("recorded", ps.recorded(ap, form))] if ps.recorded(ap, form) != ps.placement(ap, form) else [])
            for label, (t, yaw) in sets:
                for s in steps:  # every sample
                    f = ps.step_file(ap, form, s)
                    n = max(ps.samples(f), ps.samples(f + 1))
                    J.jobs.append({"id": f"{label} a{ap} {form} {s}", "kind": "track", "placements": [[*t, yaw]],
                                   "actor": J.stack([(f, i) for i in range(n)]), "receiver": J.stack([(f + 1, i) for i in range(n)])})
    for z in (0.47, 0.70):  # baseline: the back-hold loop itself
        J.jobs.append({"id": f"back-hold loop {z}", "kind": "track", "placements": [[0, 0, z, 0]], "actor": J.stack([(11909, i) for i in range(0, 30, 5)]),
                       "receiver": J.stack([(11910, i) for i in range(0, 30, 5)])})
    J.write(work, "track")

    J = Jobs()
    for ap in ps.CHAIN:
        side, y0 = (1, 90) if ap in (1, 3) else (-1, 270)
        grid = [[side * x / 100, 0.0, z / 100, y0 + side * dy] for x in range(-24, 25, 4) for z in range(72, 93, 4) for dy in (-10, 0, 10)]
        for form in ("long", "short"):
            fr = hold_frames(ap, form)
            J.jobs.append({"id": f"a{ap} {form} hold", "kind": "grid", "placements": grid, "actor": J.stack(fr), "receiver": J.stack([(f + 1, i) for f, i in fr])})
    J.write(work, "grid")

    across = [a for c in (90, 270) for a in range(c - 60, c + 61, 15)]
    for name, fid, coarse, fine, best in (("over", ps.STEP_OVER, range(20, 181, 10), range(50, 141, 5), 95), ("hurdle", ps.HURDLE, range(30, 191, 10), range(30, 106, 5), 60)):
        J = Jobs()
        mover = J.stack([(fid, i) for i in range(ps.samples(fid))])
        start = ps.P(fid, 0)[0]

        def clear(label, pose, angles, lats, dists):
            root, placements, labels = ps.P(pose, 0)[0], [], []
            for ang in angles:
                base = ps.rot_y(root, ang)
                for lat in lats:
                    for d in dists:
                        placements.append([lat / 100 - base[0] + start[0], 0.0, d / 100 - base[2] + start[2], float(ang)])
                        labels.append([ang, lat, d])
            J.jobs.append({"id": label, "kind": "clear", "actor": mover, "receiver": J.ref(f"p{pose}", ps.mesh(pose, 0)[None], pose),
                           "placements": placements, "labels": labels})

        for code, pose in ps.LYING.items():
            clear(f"coarse {code}", pose, range(0, 360, 30), (0,), coarse)
        for code in (46, 47):
            clear(f"fine {code}", ps.LYING[code], across, range(-40, 41, 10), fine)
        for code, pose in VARIANT_POSES.items():
            clear(f"pose {code}", pose, [a for a in across if abs(ps.wrap(a - 90)) <= 30 or abs(ps.wrap(a - 270)) <= 30], (-20, 0, 20), (best,))
        J.write(work, name)


def main() -> None:
    work = Path(sys.argv[1])
    data = {
        "tree": {str(ap): {"face_down": c["faceDown"], **{form: {
            "placement": ps.placement(ap, form), "recorded_placement": ps.recorded(ap, form),
            "steps": {s: ps.step_file(ap, form, s) for s in (ps.LONG_STEPS if form == "long" else ps.SHORT_STEPS)}} for form in ("long", "short")}}
            for ap, c in ps.CHAIN.items()},
        "pickup": {str(ap): {"entry": {f: entry(ap, f) for f in ("long", "short")}, "joins": joins(ap), "endings": endings(ap),
                             "play_orders": play_orders(ap)} for ap in ps.CHAIN},
        "hold_fits": hold_fits(), "half_to_short": half_to_short(), "entry_glide": entry_glide(),
        "step_clips": {"158": step_clip(ps.STEP_OVER), "159": step_clip(ps.HURDLE)},
        "step_seams": step_seams(), "hurdle_phase_wait": phase_wait(),
    }
    ps.write_json(work / "measure.json", ps.r(data, 3))
    sweep_specs(work)
    worst = max(j["actor_absolute_cm"] for a in data["pickup"].values() for j in a["joins"])
    print(f"measure: 4 approaches, worst step join {worst} cm (attacker, shared origin); sweep specs written")


if __name__ == "__main__":
    main()
