"""Joint measurements of the whip throws (91/92) and the turnbuckle counters (136/137), their proxy placement fits,
and the Blender grid-sweep specs that refine those fits.

    python3 -I -B measure.py <work_dir>        (reads scan.json; writes measure.json and sweep_grid_*.npz/.json)

Distances use the mean of the 19 joint distances in cm. A pose distance aligns the pelvises in all three axes.
An absolute distance keeps each clip's origin. An after-turn distance also fits yaw about +Y. The separate
pelvis_rebased catch seam translates in XZ only, as the runtime's actor-root adjustment would.

Proxy fit (joints only): for a receiver placement (t, yaw) in the actor's clip frame, over every second sample of the
paired clips,
  core   = sum over torso joint pairs of max(0, 0.26 m - distance)
  limbs  = sum over all joint pairs of max(0, 0.10 m - distance)
  grip   = max(0, nearest attacker hand-to-receiver joint distance - 0.12 m), mean over the first third of the move
  cost   = core + 0.3 limbs + 2 grip.
Two fits are made per pair:
* convention fit: the family convention of the catalog's recorded paired placements (front grapples [0, 0, d] / 180,
  back and turnbuckle-back grapples [0, 0, d] / 0): only the distance d is searched (1 cm steps);
* free fit (diagnostic): x, z and yaw searched together (4 cm / 10 deg, refined to 1 cm / 2.5 deg). It shows how
  weakly joints alone pin a placement down.
blender_tool.py scores skinned mesh contact along d in 2 cm steps (whips 0.10–1.30 m, turnbuckle counters
−0.20–1.20 m). place.py chooses the placement, then checks six neighbours and the free-fit diagnostic.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ct_common as ct  # noqa: E402
import numpy as np  # noqa: E402

WHIP_CATCH = (86, 88, 90, 92, 94)
TB_SLOTS = (141, 142)
RUNS = (11839, 11840, 11841, 11842)
WHIP_LINE, TB_LINE = (0.10, 1.30), (-0.20, 1.20)   # metres of d searched by the BVH grid


def rng(values) -> list[float]:
    v = sorted(values)
    return [round(v[0], 1), round(float(np.median(v)), 1), round(v[-1], 1)]


def pose_cm(a, b) -> float:
    return ct.joint_dist(ct.rel(a), ct.rel(b))


def end_pose_file(code: int) -> int | None:
    """Compare lying codes with their state-49 pose and standing or kneeling codes with stance 12519."""
    if 20 <= code <= 47:
        return ct.lying_pose_file(code)
    if code in (0, 1, 2, 13, 49):
        return ct.STANCE
    return None


# ------------------------------------------------------------------------------------------------ inventories

def whip_pairs(scan: dict) -> list[dict]:
    """Group the catch/throw master pairs of the 23 Singles wrestlers and retain their slots and owners."""
    ms = ct.movesets()
    play = {p["moveset"]: [q["id"] for q in ct.playable() if q["moveset"] == p["moveset"]] for p in ct.playable()}
    rows: dict[tuple[int, int], dict] = {}
    for s in WHIP_CATCH:
        for wid in sorted(play):
            c, t = ms[wid].get(s), ms[wid].get(s + 1)
            if not c:
                continue
            if not t or t["master"] != c["master"] + 2:
                raise SystemExit(f"measure: {wid} slot {s + 1} is not catch master + 2")
            row = rows.setdefault((c["master"], t["master"]), {"catch_master": c["master"], "throw_master": t["master"],
                                                               "slots": set(), "owners": set()})
            row["slots"].add(s)
            row["owners"].update(play[wid])
    out = []
    for (cm, tm), row in sorted(rows.items(), key=lambda kv: kv[0][1]):
        catch, _ = ct.master_files(cm)
        a, b = ct.master_files(tm)
        rec = int(ct.masters()[tm]["damage_record"])
        r = ct.records()[rec]
        out.append({"catch_master": cm, "throw_master": tm, "record": rec, "name": r["name"], "link": int(r["link_slot"] or 0),
                    "flags": r["flags_set"], "catch": catch, "actor": a, "receiver": b,
                    "slots": sorted(row["slots"]), "owners": sorted(row["owners"])})
    return out


def tb_pairs(scan: dict) -> list[dict]:
    out = []
    for s in TB_SLOTS:
        for m in scan["turnbuckle_counter"][str(s)]["masters"]:
            out.append({"slot": s, "master": m["master"], "record": m["record"], "name": m["name"], "flags": m["flags"],
                        "actor": m["actor"]["file"], "receiver": m["receiver"]["file"], "owners_64": m["owners_64"],
                        "owners": m["owners_playable"]})
    return out


# ------------------------------------------------------------------------------------------------ proxy fit

PAIRS_CORE = [(i, j) for i in ct.TORSO for j in ct.TORSO]


def proxy_cost(A, B, T, grip_n):
    """A, B [F,19,3] (B already turned); T [G,3] translations. Returns cost terms [G] (metres)."""
    Bt = B[None] + T[:, None, None, :]                                   # G,F,19,3
    d = np.linalg.norm(A[None, :, :, None, :] - Bt[:, :, None, :, :], axis=-1)  # G,F,19,19
    core = np.maximum(0, 0.26 - d[:, :, list(ct.TORSO)][:, :, :, list(ct.TORSO)]).sum((2, 3)).mean(1)
    limbs = np.maximum(0, 0.10 - d).sum((2, 3)).mean(1)
    grip = np.maximum(0, d[:, :grip_n, list(ct.HANDS), :].min((2, 3)) - 0.12).mean(1)
    return core, limbs, grip


def proxy_fit(a: int, b: int, yaw0: float, span: float = 60, tz=(0.0, 1.2), tx=(-0.48, 0.48)) -> dict:
    n = min(ct.samples(a), ct.samples(b))
    idx = list(range(0, n, 2))
    A, B = ct.P(a)[idx], ct.P(b)[idx]
    grip_n = max(2, len(idx) // 3)

    def search(yaws, xs, zs):
        T = np.array([[x, 0.0, z] for x in xs for z in zs])
        best = None
        for yaw in yaws:
            core, limbs, grip = proxy_cost(A, ct.rot_y(B, yaw), T, grip_n)
            cost = core + 0.3 * limbs + 2 * grip
            # deterministic tie-break: lowest cost, then smallest |x|, then smallest z, then yaw nearest yaw0
            for g in range(len(T)):
                key = (round(float(cost[g]), 9), round(abs(T[g, 0]), 6), round(T[g, 2], 6), abs(ct.wrap(yaw - yaw0)))
                if best is None or key < best[0]:
                    best = (key, [float(T[g, 0]), 0.0, float(T[g, 2])], float(yaw), float(core[g]), float(limbs[g]), float(grip[g]))
        return best

    xs = np.round(np.arange(tx[0], tx[1] + 1e-9, 0.04), 4)
    zs = np.round(np.arange(tz[0], tz[1] + 1e-9, 0.04), 4)
    coarse = search(np.arange(yaw0 - span, yaw0 + span + 1e-9, 10.0), xs, zs)
    cx, cz, cy = coarse[1][0], coarse[1][2], coarse[2]
    fine = search(np.arange(cy - 10, cy + 10 + 1e-9, 2.5), np.round(np.arange(cx - 0.04, cx + 0.04 + 1e-9, 0.01), 4),
                  np.round(np.arange(cz - 0.04, cz + 0.04 + 1e-9, 0.01), 4))
    return {"translation_m": ct.r(fine[1], 3), "yaw_degrees": round(fine[2] % 360, 1), "cost": round(fine[0][0], 4),
            "core": round(fine[3], 4), "limbs": round(fine[4], 4), "grip_excess_m": round(fine[5], 4),
            "samples_used": len(idx), "grip_samples": grip_n, "coarse": {"translation_m": ct.r(coarse[1], 3), "yaw_degrees": round(cy % 360, 1)}}


def convention_fit(a: int, b: int, yaw: float, zs=(0.20, 1.20)) -> dict:
    """Distance-only fit at x = 0 and the family yaw."""
    n = min(ct.samples(a), ct.samples(b))
    idx = list(range(0, n, 2))
    A, B = ct.P(a)[idx], ct.rot_y(ct.P(b)[idx], yaw)
    grip_n = max(2, len(idx) // 3)
    Z = np.round(np.arange(zs[0], zs[1] + 1e-9, 0.01), 4)
    T = np.array([[0.0, 0.0, z] for z in Z])
    core, limbs, grip = proxy_cost(A, B, T, grip_n)
    cost = core + 0.3 * limbs + 2 * grip
    g = int(min(range(len(Z)), key=lambda i: (round(float(cost[i]), 9), Z[i])))
    curve = {f"{Z[i]:.2f}": [round(float(cost[i]), 4), round(float(core[i]), 4), round(float(limbs[i]), 4), round(float(grip[i]), 4)]
             for i in range(0, len(Z), 5)}
    return {"translation_m": [0.0, 0.0, float(Z[g])], "yaw_degrees": float(yaw % 360), "cost": round(float(cost[g]), 4),
            "core": round(float(core[g]), 4), "limbs": round(float(limbs[g]), 4), "grip_excess_m": round(float(grip[g]), 4),
            "curve_every_5cm": curve, "curve_columns": ["cost", "core", "limbs", "grip excess"]}


def convention_at(a: int, b: int, yaw: float, z: float) -> dict:
    n = min(ct.samples(a), ct.samples(b))
    idx = list(range(0, n, 2))
    core, limbs, grip = proxy_cost(ct.P(a)[idx], ct.rot_y(ct.P(b)[idx], yaw), np.array([[0.0, 0.0, z]]), max(2, len(idx) // 3))
    return {"translation_m": [0.0, 0.0, z], "yaw_degrees": yaw, "cost": round(float(core[0] + 0.3 * limbs[0] + 2 * grip[0]), 4),
            "core": round(float(core[0]), 4), "limbs": round(float(limbs[0]), 4), "grip_excess_m": round(float(grip[0]), 4)}


def relation(A, B) -> dict:
    """Receiver pelvis relative to the attacker pelvis (cm): right (+X), ahead (+Z), up."""
    d = (B[0] - A[0]) * 100
    return {"right_cm": round(float(d[0]), 1), "ahead_cm": round(float(d[2]), 1), "up_cm": round(float(d[1]), 1),
            "distance_cm": round(float(math.hypot(d[0], d[2])), 1)}


def run_fit(pose) -> dict:
    """Best phase of every run cycle for a pose, after the best yaw (the run cycle faces +Z)."""
    out = {}
    for c in RUNS:
        n = ct.samples(c) - 1
        fits = [ct.yaw_fit(pose, ct.P(c, i)) for i in range(n)]
        k = min(range(n), key=lambda i: fits[i][0])
        out[str(c)] = {"best_cm": round(fits[k][0], 1), "yaw_deg": round(fits[k][1], 1), "phase": k, "cycle_samples": n}
    return out


def ends(a: int, b: int) -> dict:
    out = {}
    for who, f in (("actor", a), ("receiver", b)):
        tm = ct.timing(f) or {}
        code = tm.get("end_code")
        nxt = end_pose_file(code) if code is not None else None
        E = ct.P(f, -1)
        row = {"file": f, "end_code": code, "csv_end_angle": tm.get("csv_end_angle"), "engine_end_turn": tm.get("end_turn"),
               "next_pose_file": nxt}
        if nxt:
            gap, turn = ct.yaw_fit(E, ct.P(nxt, 0))
            row |= {"pose_cm_after_turn": round(gap, 1), "fitted_turn_deg": round(turn, 1),
                    "pose_cm_with_engine_turn": round(ct.joint_dist(ct.rot_y(ct.rel(ct.P(nxt, 0)), tm.get("end_turn") or 0), ct.rel(E)), 1)}
        out[who] = row
    return out


# ------------------------------------------------------------------------------------------------ whip

def whip(pairs: list[dict]) -> list[dict]:
    stance = ct.P(ct.STANCE, 0)
    out = []
    for p in pairs:
        c, a, b = p["catch"], p["actor"], p["receiver"]
        tc = ct.timing(c)
        last = ct.samples(c) - 1
        k0, k1 = min(tc["t3"], last), min(tc["t4"], last)
        seams = [[k, round(ct.joint_dist(ct.P(c, k), ct.P(a, 0)), 1), round(pose_cm(ct.P(c, k), ct.P(a, 0)), 1),
                  round(ct.horiz(ct.P(a, 0)[0] - ct.P(c, k)[0]) * 100, 1)] for k in range(k0, k1 + 1)]
        best = min(seams, key=lambda s: (s[1], s[0]))
        C = ct.P(c)
        # Three ways to start the throw's actor at the connect sample k (joint distance to the drawn catch pose, cm):
        # origin = at the catch's start root; carried = at the start root plus the catch's horizontal pelvis travel
        # (what the engine's root motion accumulates); pelvis_rebased = the throw's first pelvis put on the drawn
        # catch pelvis horizontally (the PK-D5 rebaseActorRoot rule).
        A0c = ct.P(a, 0)
        variants: dict[str, list[list[float]]] = {"origin": [], "carried": [], "pelvis_rebased": []}
        for k in range(k0, k1 + 1):
            travel, onto = C[k, 0] - C[0, 0], C[k, 0] - A0c[0]
            for name, off in (("origin", np.zeros(3)), ("carried", np.array([travel[0], 0.0, travel[2]])),
                              ("pelvis_rebased", np.array([onto[0], 0.0, onto[2]]))):
                variants[name].append([k, round(ct.joint_dist(C[k], A0c + off), 1)])
        handoffs = {name: {"best": min(v, key=lambda s: (s[1], s[0])), "worst_cm": max(s[1] for s in v)}
                    for name, v in variants.items()}
        rf = run_fit(ct.P(b, 0))
        heading = rf["11839"]["yaw_deg"]
        free = proxy_fit(a, b, 180.0)
        fit = convention_fit(a, b, 180.0)
        A0, B0 = ct.P(a, 0), ct.place(ct.P(b, 0), fit["translation_m"], fit["yaw_degrees"])
        Af = ct.place(ct.P(b, 0), free["translation_m"], free["yaw_degrees"])
        to_actor_free = math.degrees(math.atan2(A0[0, 0] - Af[0, 0], A0[0, 2] - Af[0, 2]))
        to_actor = math.degrees(math.atan2(A0[0, 0] - B0[0, 0], A0[0, 2] - B0[0, 2]))
        cont = None
        if p["flags"] and ("submission" in p["flags"] or "ends_in_a_pin" in p["flags"]):
            nxt = p["throw_master"] + 1
            ca, cb = ct.master_files(nxt) if nxt in ct.masters() else (None, None)
            cont = {"master": nxt, "files": [ca, cb]}
            if ca and cb:
                cont |= {"actor_absolute_cm": round(ct.joint_dist(ct.P(a, -1), ct.P(ca, 0)), 1),
                         "receiver_absolute_cm": round(ct.joint_dist(ct.P(b, -1), ct.P(cb, 0)), 1),
                         "placement": ct.catalog_placement(cb)}
        out.append(p | {
            "catch_clip": {"file": c, "samples": ct.samples(c), "length": tc["length"], "t3": tc["t3"], "t4": tc["t4"],
                           "window_clamped": [k0, k1], "start_from_stance_pose_cm": round(pose_cm(stance, C[0]), 1),
                           "root_travel_cm": {"to_t3": round(ct.horiz(C[k0, 0] - C[0, 0]) * 100, 1), "to_t4": round(ct.horiz(C[k1, 0] - C[0, 0]) * 100, 1),
                                              "to_end": round(ct.horiz(C[-1, 0] - C[0, 0]) * 100, 1)}},
            "connect_seam": {"by_frame": seams, "best": best, "at_t3": seams[0], "columns": ["catch sample", "absolute cm", "pose cm", "pelvis jump cm"],
                             "handoffs": handoffs, "handoff_columns": ["catch sample", "joint cm"]},
            "throw_clip": {"actor_samples": ct.samples(a), "receiver_samples": ct.samples(b), "actor_timing": ct.timing(a), "receiver_timing": ct.timing(b)},
            "receiver_f0_vs_run": rf, "receiver_f0_vs_stance_after_turn": ct.r(ct.yaw_fit(ct.P(b, 0), stance), 1),
            "receiver_heading_in_clip_deg": heading,
            "proxy_fit": fit, "free_fit": free | {"runner_heading_vs_actor_deg": round(ct.wrap(free["yaw_degrees"] + heading - to_actor_free), 1)},
            "at_front_grapple_convention_0.63": convention_at(a, b, 180.0, 0.63),
            "start_relation_at_proxy": relation(A0, B0),
            "runner_heading_vs_actor_deg": round(ct.wrap(fit["yaw_degrees"] + heading - to_actor), 1),
            "ends": ends(a, b), "continuation": cont,
        })
    return out


# ------------------------------------------------------------------------------------------------ turnbuckle

def turnbuckle(pairs: list[dict]) -> list[dict]:
    stance, perch = ct.P(ct.STANCE, 0), ct.P(ct.PERCH)
    out = []
    for p in pairs:
        a, b = p["actor"], p["receiver"]
        R0 = ct.P(b, 0)
        n = ct.samples(ct.PERCH) - 1
        pf = [ct.yaw_fit(R0, perch[i]) for i in range(n)]
        k = min(range(n), key=lambda i: pf[i][0])
        climbs = {}
        for f, label in ct.CLIMBS.items():
            g = [pose_cm(ct.P(f, i), R0) for i in range(ct.samples(f))]
            j = int(np.argmin(g))
            climbs[str(f)] = {"label": label, "end_pose_cm": round(g[-1], 1), "best_sample": j, "best_pose_cm": round(g[j], 1),
                              "end_after_turn": ct.r(ct.yaw_fit(R0, ct.P(f, -1)), 1)}
        yaw0 = 180.0 if p["slot"] == 141 else 0.0
        free = proxy_fit(a, b, yaw0, span=40, tz=(0.0, 1.0))
        fit = convention_fit(a, b, yaw0, zs=(0.0, 1.2))
        A0, B0 = ct.P(a, 0), ct.place(R0, fit["translation_m"], fit["yaw_degrees"])
        out.append(p | {
            "actor_f0_from_stance_pose_cm": round(pose_cm(stance, ct.P(a, 0)), 1),
            "actor_f0_from_stance_after_turn": ct.r(ct.yaw_fit(ct.P(a, 0), stance), 1),
            "receiver_f0_pelvis_cm": ct.r(R0[0] * 100, 1), "perch_12092_pelvis_cm": ct.r(perch[0, 0] * 100, 1),
            "receiver_f0_vs_perch": {"best_cm": round(pf[k][0], 1), "yaw_deg": round(pf[k][1], 1), "phase": k,
                                     "absolute_cm_phase0": round(ct.joint_dist(R0, perch[0]), 1),
                                     "pelvis_height_difference_cm": round(float(R0[0, 1] - perch[0, 0, 1]) * 100, 1)},
            "receiver_f0_vs_climbs": climbs,
            "proxy_fit": fit, "free_fit": free, "start_relation_at_proxy": relation(A0, B0),
            "at_turnbuckle_grapple_convention": convention_at(a, b, yaw0, 0.70 if yaw0 == 180.0 else 0.38),
            "ends": ends(a, b),
            "actor_lying_end": {"end_code": (ct.timing(a) or {}).get("end_code"),
                                "pelvis_height_end_cm": round(float(ct.P(a, -1)[0, 1]) * 100, 1),
                                "vs_lying_pose_after_turn": ct.r(ct.yaw_fit(ct.P(a, -1), ct.P(ct.lying_pose_file(20), 0)), 1)
                                if (ct.timing(a) or {}).get("end_code") == 20 else None},
            "clip_extent_cm": extent(a, b, fit),
        })
    return out


def extent(a: int, b: int, fit: dict) -> dict:
    """Pair extent in the actor's clip frame at the proxy placement: every joint, every sample."""
    n = max(ct.samples(a), ct.samples(b))
    A = np.array([ct.P(a, i) for i in range(n)])
    B = np.array([ct.place(ct.P(b, i), fit["translation_m"], fit["yaw_degrees"]) for i in range(n)])
    J = np.concatenate([A, B], 1) * 100
    return {"x": ct.r([J[..., 0].min(), J[..., 0].max()], 0), "z": ct.r([J[..., 2].min(), J[..., 2].max()], 0),
            "y_max": round(float(J[..., 1].max()), 0), "receiver_end_pelvis": ct.r(B[-1, 0] * 100, 0), "actor_end_pelvis": ct.r(A[-1, 0] * 100, 0)}


# ------------------------------------------------------------------------------------------------ Blender grid specs

class Jobs:
    def __init__(self):
        self.arrays, self.jobs = {}, []

    def ref(self, key: str, verts, fid: int) -> dict:
        self.arrays[key] = np.asarray(verts, np.float32)
        self.arrays[f"t{fid}"], self.arrays[f"j{fid}"] = ct.mesh_tris(fid), ct.tri_joint(fid)
        self.arrays[f"vj{fid}"] = ct.vert_joint(fid)
        return {"verts": key, "tris": f"t{fid}", "joint": f"j{fid}", "vjoint": f"vj{fid}"}

    def stack(self, fid: int, frames: list[int]) -> dict:
        key = f"m{fid}_" + "_".join(map(str, frames[:1] + frames[-1:])) + f"_{len(frames)}"
        return self.ref(key, np.stack([ct.mesh(fid, i) for i in frames]), fid)

    def write(self, work: Path, name: str) -> None:
        np.savez_compressed(work / f"sweep_{name}.npz", **self.arrays)
        ct.write_json(work / f"sweep_{name}.json", {"jobs": self.jobs})


def grid_frames(a: int, b: int) -> list[int]:
    """Every second sample of the shorter clip (and its last sample)."""
    n = min(ct.samples(a), ct.samples(b))
    return sorted(set(range(0, n, 2)) | {n - 1})


def grid_line(zs: tuple[float, float], yaw: float) -> list[list[float]]:
    """The convention line: x = 0, the family yaw, d every 2 cm over the family range."""
    n = int(round((zs[1] - zs[0]) / 0.02))
    return [[0.0, 0.0, round(zs[0] + 0.02 * i, 4), yaw] for i in range(n + 1)]


def grid_specs(work: Path, whips: list[dict], tbs: list[dict]) -> list[str]:
    names = []
    groups = [("grid_w0", whips[0::3]), ("grid_w1", whips[1::3]), ("grid_w2", whips[2::3]), ("grid_tb", tbs)]
    for name, rows in groups:
        J = Jobs()
        for p in rows:
            fr = grid_frames(p["actor"], p["receiver"])
            line = grid_line(WHIP_LINE if name != "grid_tb" else TB_LINE, p["proxy_fit"]["yaw_degrees"])
            J.jobs.append({"id": f"{p['actor']}/{p['receiver']}", "kind": "grid", "frames": fr, "placements": line,
                           "actor": J.stack(p["actor"], fr), "receiver": J.stack(p["receiver"], fr)})
        J.write(work, name)
        names.append(name)
    return names


def main() -> None:
    work = Path(sys.argv[1])
    scan = ct.read_json(work / "scan.json")
    wp, tp = whip_pairs(scan), tb_pairs(scan)
    whips, tbs = whip(wp), turnbuckle(tp)
    names = grid_specs(work, whips, tbs)
    ct.write_json(work / "measure.json", ct.r({"whip": whips, "turnbuckle": tbs, "grid_sweeps": names}, 3))
    worst = max(w["connect_seam"]["best"][1] for w in whips)
    print(f"measure: {len(whips)} whip throws (worst best-window connect seam {worst} cm), {len(tbs)} turnbuckle counters; "
          f"grid specs {' '.join(names)}")


if __name__ == "__main__":
    main()
