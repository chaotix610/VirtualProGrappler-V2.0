"""Joint measurements of the running-grapple attempts (state 80 step 8), the 40 receiver pairs and the 107-block
branch, plus the Blender line-sweep specs that place each receiver.

    python3 -I -B measure.py <work_dir>        (reads facts.json; writes measure.json and sweep_line_*.npz/.json)

Distances use the mean of the 19 joint distances in cm. A pose distance aligns the pelvises in all three axes. An
absolute distance keeps each clip's origin. An after-turn distance also fits yaw about +Y.

Attempt clips (the four distinct contents among the 20 `--K` start files and 11904):
* per sample: pelvis (cm), accumulated horizontal root travel, per-update speed, both hands relative to the pelvis
  (forward / lateral / up) and the VPG grab radius BODY_RADIUS * 0.8 + reach / 2 (frontLockup.ts grabHandRadius);
* the contact envelope: a standing target in stance 12519 (sample 0) on the runner's heading line (x = 0), its pelvis
  D cm ahead of the attempt's pelvis, facing the runner (front, yaw 180) or away (back, yaw 0). At each window sample the
  VPG grab test
  (either hand within its radius of the target pelvis / upper body / head, horizontal; pelvis gap <= 96 cm; target
  within 80 degrees of the runner's facing) is evaluated for D = 0..200 cm in 1 cm steps;
* entry from the run cycles 11839-11842 (best phase after yaw) and the miss seam: last sample against stance after the
  CSV end turn (80 -> 48).

Pairs (each family's M+2 `-1A` connect pair and M+4 `-2A` alternate pair):
* connect seam: the family's own start clip at each window sample t3..t4 against the pair actor's sample 0, kept at
  the start origin, carried by the accumulated root travel (what root motion accumulates), and pelvis-rebased in XZ;
* receiver sample 0 against stance and the run cycles; end poses against the next state's pose;
* proxy placement fits (joints only; diagnostic): the two family lines x = 0, yaw 180 (front) and yaw 0 (back), and a
  coarse free fit (x, d, yaw). Proxy cost = core + 0.3 limbs + 2 grip (the chained-counters packet's measure.py).

107 block: the runner's attempt pose at each window sample against the first receiver pose of every slot-91 throw the
playable roster owns and against 11859 (the 108/109 countered receiver); the blocker's 11877/11878 pose at block ages
0..4 against the throw's first actor pose and 11858.

Blender line sweeps (blender_tool.py sweep): one job per placement group (unique pair content and attempt content) and
facing (yaw 180 / 0), on the line x = line_x_m, d = -0.10 .. 1.60 m in 2 cm steps at every second sample (and the
last) of the shorter clip. line_x_m is minus the attempt pelvis's mean lateral drift over the grab window: a target that
stood on the runner's heading line sits there across the connect actor's frame (the connect clip starts on the rebased
pelvis and the root yaw does not turn).
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rg_common as c  # noqa: E402
import numpy as np  # noqa: E402

LINE = (-0.10, 1.60)
RUNS = tuple(c.RUN_CYCLES.values())


def rng(values) -> list[float]:
    v = sorted(values)
    return [round(v[0], 1), round(float(np.median(v)), 1), round(v[-1], 1)]


def run_fit(pose) -> dict:
    """Best phase of every run cycle for a pose, after the best yaw (the run cycle faces +Z)."""
    out = {}
    for cyc in RUNS:
        n = c.samples(cyc) - 1
        fits = [c.yaw_fit(pose, c.P(cyc, i)) for i in range(n)]
        k = min(range(n), key=lambda i: fits[i][0])
        out[str(cyc)] = {"best_cm": round(fits[k][0], 1), "yaw_deg": round(fits[k][1], 1), "phase": k, "cycle_samples": n}
    best = min(out.values(), key=lambda v: v["best_cm"])
    return {"by_cycle": out, "best_cm": best["best_cm"]}


# ------------------------------------------------------------------------------------------------ attempt clips

def grab_contact(A, T) -> bool:
    """frontLockup.ts grabContacts geometry for one runner pose A and one target pose T (metres, world)."""
    pa, pt = A[c.PELVIS], T[c.PELVIS]
    if math.hypot(pt[0] - pa[0], pt[2] - pa[2]) > c.GRAB_PELVIS_CAP_M:
        return False
    if abs(math.degrees(math.atan2(pt[0] - pa[0], pt[2] - pa[2]))) > 80.0:   # aim cone about body.yaw (+Z here)
        return False
    for h in c.GRAB_HANDS:
        hand = A[h]
        radius = c.BODY_RADIUS_M * 0.8 + math.hypot(hand[0] - pa[0], hand[2] - pa[2]) / 2
        for j in c.GRAB_BODY:
            if math.hypot(hand[0] - T[j][0], hand[2] - T[j][2]) <= radius:
                return True
    return False


def envelope(A, back: bool) -> dict:
    """Target in stance on the runner's heading line (x = 0 of the attempt frame: the runner aimed at it), its pelvis
    D cm ahead of the runner's pelvis, facing the runner (front) or away (back)."""
    stance = c.P(c.STANCE, 0)
    yaw = 0.0 if back else 180.0
    s0 = c.rot_y(stance[c.PELVIS] * np.array([1, 0, 1]), yaw)
    ok = []
    for d in range(0, 201):
        tgt = c.place(stance, np.array([0.0, 0.0, A[c.PELVIS, 2] + d / 100.0]) - s0, yaw)
        if grab_contact(A, tgt):
            ok.append(d)
    return {"contact_cm": [ok[0], ok[-1]] if ok else None, "contiguous": bool(ok) and ok[-1] - ok[0] + 1 == len(ok),
            "count": len(ok)}


def attempt(fid: int, start_records: list[int]) -> dict:
    A = c.P(fid)
    n = len(A)
    tm = c.timing_of(start_records[0], "attacker")
    pel = A[:, c.PELVIS]
    step = np.r_[0.0, np.hypot(np.diff(pel[:, 0]), np.diff(pel[:, 2]))]
    travel = np.cumsum(step)
    total = pel[-1] - pel[0]
    axis = math.degrees(math.atan2(total[0], total[2]))
    per = []
    for i in range(n):
        row = {"sample": i, "pelvis_cm": c.r(pel[i] * 100, 1), "travel_cm": round(float(travel[i]) * 100, 1),
               "speed_cm_per_update": round(float(step[i]) * 100, 2)}
        for name, h in (("left", c.L_HAND), ("right", c.R_HAND)):
            d = (A[i, h] - pel[i]) * 100
            reach = math.hypot(d[0], d[2])
            row[f"{name}_hand_rel_cm"] = c.r(d, 1)
            row[f"{name}_grab_radius_cm"] = round(c.BODY_RADIUS_M * 80 + reach / 2, 1)
        per.append(row)
    k0, k1 = tm["t3"], tm["t4"]
    win = list(range(min(k0, n - 1), min(k1, n - 1) + 1))
    # the runner's root yaw is its run heading and the clip faces +Z; the runner aimed at the target, so it stands on the
    # heading line x = 0 even when the attempt's pelvis has drifted sideways (Grapples aims along body.yaw)
    env = {}
    for back in (False, True):
        env["back" if back else "front"] = {str(k): envelope(A[k], back) for k in win}
    stance = c.P(c.STANCE, 0)
    miss_turn = tm["end_turn"]
    last = A[-1]
    return {
        "file": fid, "samples": n, "length": tm["length"], "window": [k0, k1], "end_code": tm["end_code"],
        "end_state": tm["end_state"], "csv_end_angle": tm["csv_end_angle"], "engine_end_turn": miss_turn,
        "start_records": start_records,
        "travel_cm": {"total_horizontal": round(float(np.hypot(total[0], total[2])) * 100, 1),
                      "path_length": round(float(travel[-1]) * 100, 1),
                      "to_window": [round(float(travel[k]) * 100, 1) for k in win],
                      "forward_axis_deg_from_plus_z": round(axis, 1),
                      "max_lateral_cm": round(float(np.abs(pel[:, 0] - pel[0, 0]).max()) * 100, 1)},
        "speed_cm_per_update": {"first_5": [round(float(s) * 100, 2) for s in step[1:6]],
                                "window": [round(float(step[k]) * 100, 2) for k in win],
                                "max": round(float(step.max()) * 100, 2), "sample_of_max": int(step.argmax()),
                                "after_window_mean": round(float(step[win[-1] + 1:].mean()) * 100, 2) if win[-1] + 1 < n else None,
                                "stops_at_sample": int(next((i for i in range(n - 1, 0, -1) if step[i] > 0.005), 0))},
        "pelvis_height_cm": rng(pel[:, 1] * 100),
        "per_sample": per,
        "first_pose_vs_run": run_fit(A[0]),
        "first_pose_vs_stance_pose_cm": round(c.pose_cm(A[0], stance), 1),
        "window_pose_vs_stance_pose_cm": [round(c.pose_cm(A[k], stance), 1) for k in win],
        "miss_seam": {"last_vs_stance_pose_cm": round(c.pose_cm(last, stance), 1),
                      "last_vs_stance_with_engine_turn_cm": round(c.joint_dist(c.rot_y(c.rel(stance), miss_turn), c.rel(last)), 1),
                      "last_vs_stance_after_fitted_turn": c.r(c.yaw_fit(last, stance), 1),
                      "pelvis_height_last_cm": round(float(last[c.PELVIS, 1]) * 100, 1)},
        "contact_envelope": env,
    }


# ------------------------------------------------------------------------------------------------ pairs

def proxy_cost(A, B, T, grip_n):
    """A, B [F,19,3] (B already turned); T [G,3] translations. Returns cost terms [G] (metres)."""
    Bt = B[None] + T[:, None, None, :]
    d = np.linalg.norm(A[None, :, :, None, :] - Bt[:, :, None, :, :], axis=-1)
    core = np.maximum(0, 0.26 - d[:, :, list(c.TORSO)][:, :, :, list(c.TORSO)]).sum((2, 3)).mean(1)
    limbs = np.maximum(0, 0.10 - d).sum((2, 3)).mean(1)
    grip = np.maximum(0, d[:, :grip_n, list(c.HANDS), :].min((2, 3)) - 0.12).mean(1)
    return core, limbs, grip


def frames_of(a: int, b: int) -> list[int]:
    n = min(c.samples(a), c.samples(b))
    return sorted(set(range(0, n, 2)) | {n - 1})


def line_fit(a: int, b: int, yaw: float) -> dict:
    idx = frames_of(a, b)
    A, B = c.P(a)[idx], c.rot_y(c.P(b)[idx], yaw)
    grip_n = max(2, int(math.ceil(len(idx) * 0.4)))
    Z = np.round(np.arange(LINE[0], LINE[1] + 1e-9, 0.01), 4)
    core, limbs, grip = proxy_cost(A, B, np.array([[0.0, 0.0, z] for z in Z]), grip_n)
    cost = core + 0.3 * limbs + 2 * grip
    g = int(min(range(len(Z)), key=lambda i: (round(float(cost[i]), 9), Z[i])))
    return {"d": float(Z[g]), "yaw": yaw, "cost": round(float(cost[g]), 4), "core": round(float(core[g]), 4),
            "grip_excess_m": round(float(grip[g]), 4)}


def free_fit(a: int, b: int) -> dict:
    """Coarse joint-proxy fit of x, d and yaw (diagnostic; 15 deg / 8 cm, then 5 deg / 2 cm)."""
    idx = frames_of(a, b)[::2]
    A0 = c.P(a)[idx]
    Bfull = c.P(b)[idx]
    grip_n = max(2, int(math.ceil(len(idx) * 0.4)))

    def search(yaws, xs, zs):
        T = np.array([[x, 0.0, z] for x in xs for z in zs])
        best = None
        for yaw in yaws:
            core, limbs, grip = proxy_cost(A0, c.rot_y(Bfull, yaw), T, grip_n)
            cost = core + 0.3 * limbs + 2 * grip
            for g in range(len(T)):
                key = (round(float(cost[g]), 9), round(abs(T[g, 0]), 6), round(T[g, 2], 6), round(float(yaw) % 360, 3))
                if best is None or key < best[0]:
                    best = (key, [float(T[g, 0]), 0.0, float(T[g, 2])], float(yaw))
        return best

    coarse = search(np.arange(0, 360, 15.0), np.round(np.arange(-0.48, 0.481, 0.08), 3), np.round(np.arange(-0.16, 1.441, 0.08), 3))
    cx, cz, cy = coarse[1][0], coarse[1][2], coarse[2]
    fine = search(np.arange(cy - 10, cy + 10.01, 5.0), np.round(np.arange(cx - 0.06, cx + 0.061, 0.02), 3),
                  np.round(np.arange(cz - 0.06, cz + 0.061, 0.02), 3))
    return {"translation_m": c.r(fine[1], 3), "yaw_degrees": round(fine[2] % 360, 1), "cost": round(fine[0][0], 4)}


def ends(a: int, b: int, rec: int) -> dict:
    out = {}
    for who, f, role in (("actor", a, "attacker"), ("receiver", b, "receiver")):
        tm = c.timing_of(rec, role) or {}
        code = tm.get("end_code")
        nxt = c.end_pose_file(code) if code is not None else None
        E = c.P(f, -1)
        row = {"file": f, "end_code": code, "end_state": tm.get("end_state"), "csv_end_angle": tm.get("csv_end_angle"),
               "engine_end_turn": tm.get("end_turn"), "next_pose_file": nxt, "pelvis_height_end_cm": round(float(E[0, 1]) * 100, 1),
               "location": tm.get("location"), "t10": tm.get("t10"), "t16": tm.get("t16")}
        if nxt:
            gap, turn = c.yaw_fit(E, c.P(nxt, 0))
            row |= {"pose_cm_after_fitted_turn": round(gap, 1), "fitted_turn_deg": round(turn, 1),
                    "pose_cm_with_engine_turn": round(c.joint_dist(c.rot_y(c.rel(c.P(nxt, 0)), tm.get("end_turn") or 0), c.rel(E)), 1)}
        out[who] = row
    return out


def handoff(start: int, actor: int, window: list[int]) -> dict:
    S = c.P(start)
    A0 = c.P(actor, 0)
    variants: dict[str, list] = {"origin": [], "carried": [], "pelvis_rebased": [], "pose": []}
    for k in window:
        k = min(k, len(S) - 1)
        travel, onto = S[k, 0] - S[0, 0], S[k, 0] - A0[0]
        variants["origin"].append([k, round(c.joint_dist(S[k], A0), 1)])
        variants["carried"].append([k, round(c.joint_dist(S[k], A0 + np.array([travel[0], 0.0, travel[2]])), 1)])
        variants["pelvis_rebased"].append([k, round(c.joint_dist(S[k], A0 + np.array([onto[0], 0.0, onto[2]])), 1)])
        variants["pose"].append([k, round(c.pose_cm(S[k], A0), 1)])
    out = {name: {"by_window_sample": v, "best": min(v, key=lambda s: (s[1], s[0]))} for name, v in variants.items()}
    out["pelvis_jump_cm_at_window"] = [[k, round(c.horiz(S[min(k, len(S) - 1), 0] - A0[0] - (S[min(k, len(S) - 1), 0] - S[0, 0])) * 100, 1)]
                                       for k in window]
    out["origin_pelvis_gap_cm"] = [[k, round(c.horiz(S[min(k, len(S) - 1), 0] - A0[0]) * 100, 1)] for k in window]
    return out


def line_x(start: int, window: list[int]) -> float:
    """Where a target that stood on the runner's heading line sits across the connect actor's frame: minus the attempt
    pelvis's lateral drift over the window (the connect clip starts on the rebased pelvis; the root yaw is unchanged)."""
    S = c.P(start)
    lat = float(np.mean([S[min(k, len(S) - 1), 0, 0] - S[0, 0, 0] for k in window]))
    return round(math.floor(-lat / 0.02 + 0.5) * 0.02, 2) + 0.0   # the sweep's 2 cm step


def pairs(facts: dict) -> tuple[list[dict], list[dict]]:
    stance = c.P(c.STANCE, 0)
    out, unique = [], {}
    for fam in facts["families"]:
        start = fam["start"]["actor"]
        tm = fam["start"]["timing"]["attacker"]
        window = list(range(tm["t3"], tm["t4"] + 1))
        lx = line_x(start, window)
        for role in ("connect", "alternate"):
            rec = fam[role]
            a, b = rec["actor"], rec["receiver_field"]
            key = f"{c.content_hash(a)}/{c.content_hash(b)}"
            expected = 180.0 if (fam["side"] == "front") == (role == "connect") else 0.0
            row = {"family": fam["master"], "name": fam["name"], "side": fam["side"], "slot": fam["slot"], "role": role,
                   "record": rec["record"], "master": rec["master"], "key": rec["key"], "actor": a, "receiver": b,
                   "actor_path": c.glb_index()[a], "receiver_path": c.glb_index()[b], "content_key": key,
                   "start": start, "start_content": c.content_hash(start), "window": window, "opposite_side_yaw": expected,
                   "line_x_m": lx, "placement_key": f"{key}/{c.content_hash(start)}",
                   "samples": {"actor": c.samples(a), "receiver": c.samples(b)},
                   "receiver_f0_vs_stance_after_turn": c.r(c.yaw_fit(c.P(b, 0), stance), 1),
                   "receiver_f0_vs_run": run_fit(c.P(b, 0))["best_cm"],
                   "actor_f0_vs_run": run_fit(c.P(a, 0))["best_cm"],
                   "actor_f0_vs_stance_pose_cm": round(c.pose_cm(c.P(a, 0), stance), 1),
                   "connect_seam": handoff(start, a, window), "ends": ends(a, b, rec["record"]),
                   "root_travel_cm": {"actor": c.r((c.P(a, -1)[0] - c.P(a, 0)[0]) * 100, 1),
                                      "receiver": c.r((c.P(b, -1)[0] - c.P(b, 0)[0]) * 100, 1)}}
            if key not in unique:
                unique[key] = {"key": key, "actor": a, "receiver": b, "members": [],
                               "line_180": line_fit(a, b, 180.0), "line_0": line_fit(a, b, 0.0), "free": free_fit(a, b)}
            unique[key]["members"].append(f"{rec['record']}:{b}")
            out.append(row)
    return out, list(unique.values())


# ------------------------------------------------------------------------------------------------ 107 block

def block(facts: dict, attempts: dict) -> dict:
    throws = []
    for k, owners in facts["playable_slot90_to_91"].items():
        catch, throw = (int(x) for x in k.split("->"))
        a, b = c.master_files(throw)
        e = c.catalog_entry(b) or {}
        pl = e.get("placement") or {}
        throws.append({"catch_master": catch, "throw_master": throw, "record": int(c.masters()[throw]["damage_record"]),
                       "name": c.records()[int(c.masters()[throw]["damage_record"])]["name"], "actor": a, "receiver": b,
                       "owners": owners, "approved_ct_d3": [throw, int(c.masters()[throw]["damage_record"])] in facts["head_code"]["approved_whip_throw_master_records"],
                       "catalog_placement": {k2: pl.get(k2) for k2 in ("translation_m", "yaw_degrees", "status")} if pl else None,
                       "receiver_f0_vs_run_cm": run_fit(c.P(b, 0))["best_cm"]})
    blockers = {str(f): c.P(f) for f in c.BLOCK_FILES}
    rows = []
    for t in throws:
        R0, A0 = c.P(t["receiver"], 0), c.P(t["actor"], 0)
        runner = {}
        for fid, at in attempts.items():
            k0, k1 = at["window"]
            runner[fid] = [[k, *c.r(c.yaw_fit(R0, c.P(int(fid), k)), 1)] for k in range(k0, k1 + 1)]
        blocker = {f: [[age, round(c.pose_cm(B[min(age, len(B) - 1)], A0), 1)] for age in range(0, 5)] for f, B in blockers.items()}
        rows.append(t | {"runner_attempt_to_throw_receiver_pose": runner, "blocker_to_throw_actor_pose_cm": blocker})
    counter = {}
    for fid, at in attempts.items():
        k0, k1 = at["window"]
        counter[fid] = [[k, *c.r(c.yaw_fit(c.P(c.COUNTER_PAIR[1], 0), c.P(int(fid), k)), 1)] for k in range(k0, k1 + 1)]
    return {"throws": rows, "runner_attempt_to_11859_pose": counter,
            "blocker_to_11858_pose_cm": {f: [[age, round(c.pose_cm(B[min(age, len(B) - 1)], c.P(c.COUNTER_PAIR[0], 0)), 1)] for age in range(5)]
                                         for f, B in blockers.items()},
            "block_clip_travel_cm": {f: round(c.horiz(B[-1, 0] - B[0, 0]) * 100, 1) for f, B in blockers.items()}}


# ------------------------------------------------------------------------------------------------ Blender specs

class Jobs:
    def __init__(self):
        self.arrays, self.jobs = {}, []

    def ref(self, key: str, verts, fid: int) -> dict:
        self.arrays[key] = np.asarray(verts, np.float32)
        self.arrays[f"t{fid}"], self.arrays[f"j{fid}"] = c.mesh_tris(fid), c.tri_joint(fid)
        self.arrays[f"vj{fid}"] = c.vert_joint(fid)
        return {"verts": key, "tris": f"t{fid}", "joint": f"j{fid}", "vjoint": f"vj{fid}"}

    def stack(self, fid: int, frames: list[int]) -> dict:
        key = f"m{fid}_{frames[0]}_{frames[-1]}_{len(frames)}"
        if key in self.arrays:
            return {"verts": key, "tris": f"t{fid}", "joint": f"j{fid}", "vjoint": f"vj{fid}"}
        return self.ref(key, np.stack([c.mesh(fid, i) for i in frames]), fid)

    def write(self, work: Path, name: str) -> None:
        np.savez_compressed(work / f"sweep_{name}.npz", **self.arrays)
        c.write_json(work / f"sweep_{name}.json", {"jobs": self.jobs})


def placement_groups(rows: list[dict]) -> list[dict]:
    """One placement per (pair content, attempt content): the line's x depends on the family's attempt clip."""
    out: dict[str, dict] = {}
    for p in rows:
        g = out.setdefault(p["placement_key"], {"key": p["placement_key"], "content_key": p["content_key"], "actor": p["actor"],
                                                "receiver": p["receiver"], "line_x_m": p["line_x_m"], "members": []})
        g["members"].append(f"{p['record']}:{p['receiver']}")
    return list(out.values())


def line_specs(work: Path, groups_: list[dict], groups: int = 4) -> list[str]:
    names = []
    n = int(round((LINE[1] - LINE[0]) / 0.02))
    for g in range(groups):
        J = Jobs()
        for u in groups_[g::groups]:
            fr = frames_of(u["actor"], u["receiver"])
            for yaw in (180.0, 0.0):
                line = [[u["line_x_m"], 0.0, round(LINE[0] + 0.02 * i, 4), yaw] for i in range(n + 1)]
                J.jobs.append({"id": f"{u['key']}@{int(yaw)}", "kind": "grid", "frames": fr, "placements": line,
                               "actor": J.stack(u["actor"], fr), "receiver": J.stack(u["receiver"], fr)})
        name = f"line_{g}"
        J.write(work, name)
        names.append(name)
    return names


def verify_spec(work: Path, facts: dict, extra: list[int]) -> int:
    """Every sample of every running-grapple GLB (and the other clips this packet measures) for blender_tool.py verify."""
    fids = sorted({int(f) for f in facts["files"]} | set(extra))
    c.write_json(work / "verify_files.json", {"joints": list(c.JOINTS), "files": [
        {"file": f, "path": str(c.ANIM / c.glb_index()[f]), "samples": list(range(c.samples(f)))} for f in fids]})
    return len(fids)


def main() -> None:
    work = Path(sys.argv[1])
    facts = c.read_json(work / "facts.json")
    groups: dict[str, list[int]] = {}
    for fam in facts["families"]:
        groups.setdefault(c.content_hash(fam["start"]["actor"]), []).append(fam["start"]["record"])
    attempts = {}
    for h, recs in groups.items():
        fid = next(f["start"]["actor"] for f in facts["families"] if f["start"]["record"] == recs[0])
        if h == c.content_hash(c.ATTEMPT_FILE):
            fid = c.ATTEMPT_FILE
        attempts[str(fid)] = attempt(fid, recs)
    rows, unique = pairs(facts)
    pgroups = placement_groups(rows)
    names = line_specs(work, pgroups)
    data = {"attempts": attempts, "attempt_content_of_start": {str(f["start"]["actor"]): c.content_hash(f["start"]["actor"]) for f in facts["families"]},
            "attempt_file_by_content": {c.content_hash(int(k)): int(k) for k in attempts},
            "pairs": rows, "unique_pairs": unique, "placement_groups": pgroups, "block_107": block(facts, attempts), "line_sweeps": names,
            "run_cycles": {str(cyc): {"samples": c.samples(cyc), "pelvis_height_cm": rng(c.P(cyc)[:, 0, 1] * 100)} for cyc in RUNS}}
    extra = [c.ATTEMPT_FILE, c.STANCE, c.KNEEL_RISE, *RUNS, *c.BLOCK_FILES, *c.COUNTER_PAIR,
             *(f for t in data["block_107"]["throws"] for f in (t["actor"], t["receiver"])),
             *{p["ends"][w]["next_pose_file"] for p in rows for w in ("actor", "receiver") if p["ends"][w]["next_pose_file"]}]
    data["verify_files"] = verify_spec(work, facts, extra)
    c.write_json(work / "measure.json", c.r(data, 3))
    print(f"measure: {len(attempts)} distinct attempt clips, {len(rows)} receivers in {len(unique)} unique pairs, "
          f"{len(pgroups)} placement groups; line specs {' '.join(names)}")


if __name__ == "__main__":
    main()
