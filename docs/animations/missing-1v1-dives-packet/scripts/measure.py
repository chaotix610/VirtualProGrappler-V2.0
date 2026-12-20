"""Measurements for the missing 1v1 dives packet (pure Python + numpy). The Blender BVH contacts come from blender_tool.py
ring jobs that this script writes (ring_<family>.npz / .json).

    python3 -I -B measure.py <work_dir>        (reads engine.json; writes measure.json, ring_*.npz/.json, rings.txt)

Per record of slots 265-269, 272-275, 278 (31 records, 42 played clips), and for the 268 fallback files:

* clips: samples, pelvis start / apex / end (clip frame), horizontal travel, the travel inside the flight window
  t11..t12, and the last pose against the end code;
* identities: sample-identical clips and shared prefixes in scope;
* 113 chains: how the record's second file continues the first (the same origin, AnimationPlayer.continueWith, or
  rebased, a fresh root-motion player) and whether it is the diver's own step 2 (pose continuity);
* entry seams: the first pose against the pose the state is entered from (run 11839, stance 12519, apron stance 11745);
* side-0 replicas under two models:
    R  the clip's own root travel (root motion on), the root kept on the start surface while the clip carries the
       drop, the last step's location code applied at the clip end;
    D  Turnbuckle.launch / diving as integrated for 117 / 121-123 (src/game/combat/turnbuckle.ts): root motion off,
       code travel clamp(distance to the aim joint, minimum, 2 x diveReach x T) over t11..t12, closed-flight height;
       'D-drop' keeps the root on the start surface during the flight when the clip carries its own drop (the 117
       clipDrop rule, generalised), 'D-as-is' does not (clipDrop is 117-only today);
  per update: analytic rope clearance (cylinders), the rope gap crossed, ring platform and floor penetration; the
  landing against the skirt (2.80) and the barricade (5.30); the end seam into the end state's first clip, with and
  without a pelvis rebase;
* hit envelopes: target distances at which jointStrikeConnects (CHAR-02 normalized radii; Austin dives at AKI Man)
  connects: standing on the floor outside (113, 114, 118), standing in the ring (119 273/275, 120), lying across the
  line in the ring (115, 119 274, 120);
* springboard foot plants: the root-to-rope distance the clip was authored for, against the launch;
* the 117 reference: the end seam the integrated 271 path leaves today.
"""
from __future__ import annotations

import math
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import md_common as md  # noqa: E402

dv, wp = md.dv, md.wp
r = md.r
DIVER_M, TARGET_M = "steve_austin", "aki_man"
MIN_TRAVEL = {113: 1.00, 114: 1.00, 115: 1.00, 117: 0.60, 118: 1.00, 119: 1.00, 120: 1.00}
RUN = 11839
KNEEL_RISE = 12157
ENG: dict = {}
RING_KINDS = ("rope", "canvas", "apron", "post", "pad")
A_BAND: dict = {}     # record -> (lo, hi) model A correction band, filled by measure_record before the envelopes


def load(work: Path) -> None:
    eng = md.read_json(work / "engine.json")
    ENG["rec"] = {x["id"]: x for x in eng["records"]}
    ENG["file"] = {x["file"]: x for x in eng["files"]}


# ------------------------------------------------------------------------------------------------ record helpers

def R_(rec: int) -> dict:
    return ENG["rec"][rec]


def F_(fid: int) -> dict:
    return ENG["file"][fid]


def steps(rec: int) -> list[int]:
    x = R_(rec)
    return [x["actorFile"], x["receiverFile"]] if rec in md.RUNNING_113 else [x["actorFile"]]


def last_row(rec: int) -> dict:
    return F_(steps(rec)[-1])


def flight_window(rec: int) -> tuple[int, int]:
    row = F_(steps(rec)[0])
    return int(row["t11"] or 0), int(row["t12"] or 0)


def has_flight(rec: int) -> bool:
    return flight_window(rec)[1] > 0


def location_code(rec: int) -> int:
    return int(last_row(rec)["locationCode"] or 0)


def end_code(rec: int) -> tuple[int, float]:
    row = last_row(rec)
    return int(row["endCode"]), float(row["endTurn"])


def end_state(code: int) -> int:
    return 49 if 20 <= code <= 47 else 48


def lying_pose_file(code: int) -> int | None:
    """reactionRules.lyingPoseFile."""
    if 20 <= code <= 43:
        return 12877 + code - 20
    return {44: 12202, 45: 12227, 46: 12520, 47: 12521}.get(code)


def next_clips(code: int) -> list[int]:
    """End state first clips: lying -> lyingPoseFile; 48 -> stance 12519 (Turnbuckle today) and, for end code 2, the
    kneel rise 12157 the strikes path uses (strikeCombat prepareKneelRise)."""
    if end_state(code) == 49:
        return [lying_pose_file(code)]
    return [md.STANCE, KNEEL_RISE] if code == 2 else [md.STANCE]


def clip_drop(rec: int) -> bool:
    """The clip itself goes from the start surface to the floor: its last pose has a joint more than 0.60 below the
    clip's ground (lying on the floor, or standing on it like 1643 / 1668)."""
    return float(dv.P(steps(rec)[-1], -1)[:, 1].min()) < -0.60


def family_slots(rec: int) -> list[int]:
    fam = md.RECORD_FAMILY[rec]
    return [int(s) for s in fam[fam.index("(") + 1:fam.index(")")].split("/")]


def hit_kinds(rec: int) -> list[str]:
    st = md.RECORD_STATE[rec]
    if st in (113, 114, 118):
        return ["standing-floor"]
    if st == 115:
        return ["lying-ring"]
    if st == 119:
        return ["lying-ring"] if rec in md.FAMILY_RECORDS["119 apron to ring, lying (274)"] else ["standing-ring"]
    return ["standing-ring", "lying-ring"]


# ------------------------------------------------------------------------------------------------ clips

def clip_summary(fid: int, t11: int = 0, t12: int = 0) -> dict:
    P = dv.P(fid)
    pel = P[:, 0]
    n = len(P)
    out = {"file": fid, "samples": n, "pelvis_start_cm": r(pel[0] * 100, 0), "pelvis_end_cm": r(pel[-1] * 100, 0),
           "apex_cm": r(float(pel[:, 1].max()) * 100, 0), "apex_sample": int(np.argmax(pel[:, 1])),
           "lowest_joint_cm": r(float(P[:, :, 1].min()) * 100, 0),
           "travel_cm": r(float(np.hypot(*(pel[-1, [0, 2]] - pel[0, [0, 2]]))) * 100, 1),
           "travel_xz_cm": r((pel[-1, [0, 2]] - pel[0, [0, 2]]) * 100, 0),
           "start_posture": dv.posture(P[0]), "end_posture": dv.posture(P[-1])}
    if t12:
        a, b = min(t11, n - 1), min(t12, n - 1)
        out["flight_window_travel_cm"] = r(float(np.hypot(*(pel[b, [0, 2]] - pel[a, [0, 2]]))) * 100, 1)
        out["travel_before_t11_cm"] = r(float(np.hypot(*(pel[a, [0, 2]] - pel[0, [0, 2]]))) * 100, 1)
        out["travel_after_t12_cm"] = r(float(np.hypot(*(pel[-1, [0, 2]] - pel[b, [0, 2]]))) * 100, 1)
    return out


def end_posture_check(fid: int, code: int, drop: bool) -> dict:
    p = dv.P(fid, -1).copy()
    if drop:
        p[:, 1] += md.MAT_Y
    got = dv.posture(p)
    want = ("lying face up" if code % 2 == 0 else "lying face down") if 20 <= code <= 43 else (
        "on hands and knees" if code == 2 else "upright" if code in (1, 13, 52) else "continues")
    return {"end_code": code, "expected": want, "measured": got,
            "agrees": want == got or want == "continues"
            or (want == "upright" and got == "airborne or transitional" and float(p[0, 1]) > 0.7)}


def identities(files: list[int]) -> dict:
    same, prefixes = [], []
    for i, a in enumerate(files):
        for b in files[i + 1:]:
            A, B = dv.P(a), dv.P(b)
            if A.shape == B.shape and float(np.abs(A - B).max()) < 1e-6:
                same.append([a, b])
                continue
            n = min(len(A), len(B))
            k = 0
            while k < n and float(np.abs(A[k] - B[k]).max()) < 1e-6:
                k += 1
            if k >= 8:
                prefixes.append({"files": [a, b], "identical_samples": k})
    return {"sample_identical": same, "shared_prefixes": prefixes}


def entry_seam(fid: int, prior: int) -> dict:
    """Yaw-fitted pose distance (cm) between the first sample of `fid` and the closest sample of `prior`."""
    first = dv.P(fid, 0)
    best = min((dv.yaw_fit(dv.P(prior, k), first)[0], k) for k in range(dv.samples(prior)))
    return {"prior": prior, "closest_sample": best[1], "pose_cm": r(best[0], 1)}


@lru_cache(maxsize=None)
def foot_plants(fid: int) -> dict:
    """Rope plants: samples where a foot (or a hand) is at middle- / top-rope height above the clip's ground (rope
    axis +- 9 cm), nearly still horizontally (< 6 cm per sample) and ahead of the root: its forward distance (clip z)
    is the root-to-rope distance the clip was authored for. Keys feet_middle, feet_top, hands_top."""
    rp = md.ropes()
    P = dv.P(fid)
    out = {}
    for part, joints, ropes_ in (("feet", md.FEET, ("middle", "top")), ("hands", md.HANDS, ("top",))):
        for name in ropes_:
            y = rp[name]["y"] - md.MAT_Y
            rows = []
            for f in range(1, len(P)):
                for jf in joints:
                    p, q = P[f, jf], P[f - 1, jf]
                    if abs(p[1] - y) <= 0.09 and math.hypot(p[0] - q[0], p[2] - q[2]) < 0.06 and p[2] > 0.05:
                        rows.append((f, float(p[2])))
            if rows:
                zs = [z for _, z in rows]
                out[f"{part}_{name}"] = {"samples": sorted({f for f, _ in rows}),
                                         "z_cm": [r(min(zs) * 100, 0), r(max(zs) * 100, 0)],
                                         "median_z_cm": r(float(np.median(zs)) * 100, 0)}
    return out


# ------------------------------------------------------------------------------------------------ launch / replicas

def rope_root() -> float:
    return md.stance_rope_root()[0]


def first_plant(fid: int, key: str) -> float | None:
    """Median forward distance (m) of the first contiguous run of `key` rope-plant samples (foot_plants)."""
    fp = foot_plants(fid).get(key)
    if not fp:
        return None
    run = [fp["samples"][0]]
    for f in fp["samples"][1:]:
        if f != run[-1] + 1:
            break
        run.append(f)
    P = dv.P(fid)
    joints = md.HANDS if key.startswith("hands") else md.FEET
    y = md.ropes()[key.split("_")[1]]["y"] - md.MAT_Y
    zs = [float(P[f, j, 2]) for f in run for j in joints if abs(P[f, j, 1] - y) <= 0.09 and P[f, j, 2] > 0.05]
    return float(np.median(zs)) if zs else None


def plant_root_distance(rec: int) -> float | None:
    """Root-to-rope distance the clip's first rope plant implies: 114 hands on the top rope, 119 hands on the top rope
    (the clips open holding it), 115 / 120 feet on the middle rope."""
    st = md.RECORD_STATE[rec]
    key = {114: "hands_top", 119: "hands_top", 115: "feet_middle", 120: "feet_middle"}.get(st)
    return first_plant(steps(rec)[0], key) if key else None


def launch(rec: int, x0: float = 0.0, heading: float | None = None, rule: bool = False) -> dict:
    """Side-0 launch transform: clip origin, body yaw, travel yaw, rule. 114 and 119 start, unless `rule`, where the
    clip's first rope plant lands on the rope (MD-D4); `rule` gives the rope-contact / apron-track start."""
    st = md.RECORD_STATE[rec]
    flags = R_(rec)["flags"]
    plant = None if rule else plant_root_distance(rec)
    if st == 113:
        rng = 3.90 if rec in md.RUNNING_113 and flags & 0x20 else 1.80
        return {"origin": [x0, md.MAT_Y, md.ROPE_Z - (rng - 0.06)], "yaw": 0.0, "travel_yaw": 0.0, "range_m": rng,
                "rule": f"running straight at the ropes; the dive starts in the band {rng - 0.12:.2f}-{rng:.2f} m from the "
                        "rope wall (MOVEMENT §4.8), replica at the band centre"}
    if st == 114:
        if plant is not None:
            return {"origin": [x0, md.MAT_Y, md.ROPE_Z - plant], "yaw": 0.0, "travel_yaw": 0.0, "plant_m": r(plant, 3),
                    "rule": "root where the clip's first top-rope hand plant lands on the rope, facing out"}
        return {"origin": [x0, md.MAT_Y, rope_root()], "yaw": 0.0, "travel_yaw": 0.0,
                "rule": "stance 12519 touching the rope wall (MOVEMENT §5.1 sphere), facing out"}
    if st in (115, 120):
        return {"origin": [x0, md.MAT_Y, rope_root()], "yaw": 0.0, "travel_yaw": 180.0,
                "rule": "at the rope wall facing out (12519 sphere contact); reversed strike, travel inward"}
    if st == 118:
        h = 0.0 if heading is None else heading
        return {"origin": [x0, md.MAT_Y, md.APRON_RADIAL], "yaw": h, "travel_yaw": h,
                "rule": "apron track (radial 2.65), dive heading straight out unless stated"}
    if st == 119:
        if plant is not None:
            return {"origin": [x0, md.MAT_Y, md.ROPE_Z + plant], "yaw": 180.0, "travel_yaw": 180.0, "plant_m": r(plant, 3),
                    "rule": "on the apron where the clip's opening top-rope hand grip lands on the rope, facing in"}
        return {"origin": [x0, md.MAT_Y, md.APRON_RADIAL], "yaw": 180.0, "travel_yaw": 180.0,
                "rule": "apron track (radial 2.65), inward-facing apron stance 11745"}
    raise ValueError(rec)


def frame(fid, f, origin, yaw, position, step=0, flight=False) -> dict:
    return {"file": fid, "f": int(f), "step": step, "origin": np.asarray(origin, float).tolist(), "yaw": float(yaw),
            "position": np.asarray(position, float).tolist(), "flight": flight,
            "joints": md.world_joints(fid, f, origin, yaw)}


def replica_r(rec: int, lc: dict | None = None) -> list[dict]:
    """Model R. Drawn pose = clip frame at the launch (same origin) or at the launch + step-1 travel (rebased);
    position = launch + root travel."""
    lc = lc or launch(rec)
    o, yaw = np.asarray(lc["origin"], float), lc["yaw"]
    files = steps(rec)
    out, travel = [], np.zeros(3)
    for k, fid in enumerate(files):
        origin = o if k == 0 else md.chain_origin(files[0], fid, o, yaw, md.chain_mode(files[0], fid)[0])
        P = dv.P(fid)
        for f in range(len(P)):
            d = P[f, 0] - P[0, 0]
            pos = o + travel + md.rot_y(np.array([d[0], 0.0, d[2]]), yaw)
            out.append(frame(fid, f, origin, yaw, pos, k))
        d = P[-1, 0] - P[0, 0]
        travel = travel + md.rot_y(np.array([d[0], 0.0, d[2]]), yaw)
    return out


def replica_d(rec: int, aim_xz, lc: dict | None = None, drop_rule: bool = True, factor: float = 1.0):
    """Model D (Turnbuckle.launch / diving). Returns (frames, info)."""
    lc = lc or launch(rec)
    st = md.RECORD_STATE[rec]
    fid = steps(rec)[0]
    reach = R_(rec)["diveReach"] / 100.0
    pos = np.asarray(lc["origin"], float).copy()
    aim = np.asarray(aim_xz, float)
    dist = float(np.hypot(*(aim - pos[[0, 2]])))
    travel = min(2 * reach * factor, max(MIN_TRAVEL[st], dist))
    t11, t12 = flight_window(rec)
    P = dv.P(fid)
    n = len(P)
    length = int(F_(fid)["length"])
    drop = drop_rule and clip_drop(rec)
    lcode = 2 if location_code(rec) == 2 else 1
    surface = 0.0 if lcode == 2 else md.MAT_Y
    duration = t12 - t11 + 1
    start_h = pos[1] + P[min(t11, n - 1), 0, 1]
    end_h = surface + P[min(t12, n - 1), 0, 1]
    th = math.radians(lc["travel_yaw"])
    head = np.array([math.sin(th), 0.0, math.cos(th)])
    yaw = lc["yaw"]
    out = [frame(fid, 0, pos, yaw, pos)]
    age, landed, elapsed = 0, False, 0
    while True:
        elapsed += 1
        f = min(elapsed, n - 1)
        flight = False
        if not landed and elapsed >= t11:
            age += 1
            flight = True
            h = start_h + (end_h - start_h) * age / duration + 0.0008 * age * (duration - age)
            if age <= duration:
                pos = pos + head * travel / duration
            if not drop:
                pos[1] = max(h, end_h) - P[f, 0, 1]
            landed = age >= duration
            if landed and not drop:
                pos[1] = surface
        out.append(frame(fid, f, pos, yaw, pos, 0, flight))
        if elapsed >= length and landed:
            break
    if drop:
        out[-1]["position"][1] = 0.0
    return out, {"travel_m": r(travel, 3), "aim_distance_m": r(dist, 3), "max_travel_m": r(2 * reach * factor, 2),
                 "min_travel_m": MIN_TRAVEL[st], "clip_drop_rule": drop, "landing_code": lcode,
                 "flight_updates": duration}


def heading_vec(yaw: float) -> np.ndarray:
    th = math.radians(yaw)
    return np.array([math.sin(th), 0.0, math.cos(th)])


def a_limit(rec: int, factor: float = 1.0) -> float:
    """Model A correction limit: diveReach x T (half the integrated maximum code travel)."""
    return R_(rec)["diveReach"] / 100.0 * factor


def replica_a(rec: int, correction: float, lc: dict | None = None) -> list[dict]:
    """Model A: model R plus a code offset of `correction` metres along the travel heading, spread over the flight
    window t11..t12 (root motion on, so the position keeps tracking the clip root)."""
    lc = lc or launch(rec)
    base = replica_r(rec, lc)
    t11, t12 = flight_window(rec)
    if not t12:
        return base
    duration = t12 - t11 + 1
    head = heading_vec(lc["travel_yaw"])
    out = []
    for fr in base:
        e = fr["f"] if fr["step"] == 0 else 10_000
        age = 0 if e < t11 else min(duration, e - t11 + 1)
        off = head * correction * age / duration
        out.append(frame(fr["file"], fr["f"], np.asarray(fr["origin"]) + off, fr["yaw"], np.asarray(fr["position"]) + off,
                         fr["step"], 0 < age <= duration and e <= t12))
    return out


def self_sink(rec: int, model: str = DIVER_M) -> tuple[float, float]:
    """The clip's own ground penetration (cm, skinned): the deepest vertex below the clip's start ground (every sample
    of a clip that keeps its surface; for a clip that carries the drop, its samples before t11 with every joint above
    -0.10), and below the floor ground (-0.90) over the samples with a joint under -0.60. Impact samples sink by design (1656 dips its lowest joint 13 cm), so the platform / floor checks
    count only penetration beyond this."""
    mat = flo = 0.0
    drop = clip_drop(rec)
    t11 = flight_window(rec)[0]
    for k, fid in enumerate(steps(rec)):
        P = dv.P(fid)
        for f in range(len(P)):
            v, _ = wp.form_l(model, fid, f, (0.0, 0.0, 0.0), 0.0)
            low = float(P[f, :, 1].min())
            if low <= -0.60:
                flo = max(flo, (-md.MAT_Y - float(v[:, 1].min())) * 100)
            elif not drop or (k == 0 and f < t11 and low > -0.10):
                mat = max(mat, -float(v[:, 1].min()) * 100)
    return mat, flo


RING_INSET = 0.40      # an in-ring landing pelvis at least 0.40 inside the rope line (0.30 wall sphere + 0.10)
FLOOR_OFF_SKIRT = 0.30  # a floor landing pelvis at least 0.30 past the skirt (2.80)
BARRICADE_GAP = 0.10   # every joint of a floor landing at least 0.10 inside the barricade line (5.30)


def correction_band(rec: int, model: str = DIVER_M) -> dict | None:
    """Model A validity: sweep the flight-window correction c (-2.5..2.5 m, 0.05 m) on the model R frames and keep the
    c for which (a) no body vertex is more than 2 cm inside the ring platform or under the floor, (b) no trunk vertex
    enters a rope tube, (c) the last pelvis is on the declared surface (ring: >= 0.40 inside the rope line; floor:
    >= 0.30 past the skirt with every joint >= 0.10 inside the barricade line). Returns the per-constraint and joint
    intervals."""
    if not has_flight(rec):
        return None
    lc = launch(rec)
    frames = replica_r(rec, lc)
    t11, t12 = flight_window(rec)
    duration = t12 - t11 + 1
    head = heading_vec(lc["travel_yaw"])
    frac = np.array([0.0 if fr["f"] < t11 else min(1.0, (fr["f"] - t11 + 1) / duration) for fr in frames])
    V = np.stack([md.skin(model, fr["file"], fr["f"], fr["origin"], fr["yaw"]) for fr in frames])
    mask = md.trunk_mask(model)
    rp = md.ropes()
    lcode = location_code(rec)
    ring_land = lcode != 2
    grid = np.round(np.arange(-2.5, 2.501, 0.05), 2)
    ok = {"platform": [], "floor": [], "ropes": [], "surface": []}
    detail = []
    last_p = frames[-1]["joints"][0]
    last_j = frames[-1]["joints"]
    sink_mat, sink_floor = self_sink(rec, model)
    for c in grid:
        W = V + (frac[:, None, None] * c) * head[None, None, :]
        inside = (np.abs(W[..., 0]) < md.SKIRT_Z) & (np.abs(W[..., 2]) < md.SKIRT_Z)
        plat = float(np.where(inside & (W[..., 1] < md.MAT_Y), md.MAT_Y - W[..., 1], 0).max() * 100)
        flo = float(np.where(~inside & (W[..., 1] < 0), -W[..., 1], 0).max() * 100)
        T = W[:, mask]
        rope = 99.0
        contacts = 0
        for name in ("bottom", "middle", "top"):
            q = rp[name]
            d = (np.hypot(T[..., 1] - q["y"], T[..., 2] - q["z"]) - q["radius"]).min(1) * 100
            rope = min(rope, float(d.min()))
            contacts += int((d < 0).sum())
        p = last_p + head * c
        j = last_j + head[None, :] * c
        if ring_land:
            surface = max(abs(p[0]), abs(p[2])) <= md.ROPE_Z - RING_INSET
        else:
            surface = (max(abs(p[0]), abs(p[2])) >= md.SKIRT_Z + FLOOR_OFF_SKIRT
                       and float(np.max(np.maximum(np.abs(j[:, 0]), np.abs(j[:, 2])))) <= md.BARRICADE - BARRICADE_GAP)
        flags = {"platform": plat <= sink_mat + 2.0, "floor": flo <= sink_floor + 2.0, "ropes": contacts == 0,
                 "surface": bool(surface)}
        for k, v in flags.items():
            ok[k].append(v)
        detail.append({"c": float(c), "platform_cm": r(plat, 1), "floor_cm": r(flo, 1), "trunk_rope_min_cm": r(rope, 1),
                       "trunk_rope_contacts": contacts, **flags})

    def intervals(vals):
        out = []
        for c, v in zip(grid, vals):
            if v:
                if out and abs(c - out[-1][1] - 0.05) < 1e-6:
                    out[-1][1] = float(c)
                else:
                    out.append([float(c), float(c)])
        return out
    allv = [all(ok[k][i] for k in ok) for i in range(len(grid))]
    soft = [ok["platform"][i] and ok["floor"][i] and ok["surface"][i] for i in range(len(grid))]
    band = intervals(allv)
    soft_band = intervals(soft)
    pick = lambda bands: min(bands, key=lambda iv: (0 if iv[0] <= 0 <= iv[1] else min(abs(iv[0]), abs(iv[1])), -(iv[1] - iv[0]))) if bands else None
    zero = next(d for d in detail if d["c"] == 0.0)
    return {"self_sink_cm": {"mat": r(sink_mat, 1), "floor": r(sink_floor, 1)},
            "constraints": {k: intervals(v) for k, v in ok.items()}, "valid": band, "valid_without_ropes": soft_band,
            "band": pick(band), "band_without_ropes": pick(soft_band), "at_zero": zero,
            "landing_rule": "ring: pelvis >= 0.40 inside the rope line" if ring_land
            else "floor: pelvis >= 0.30 past the skirt, every joint >= 0.10 inside the barricade line"}


def aim_along(rec: int, T: np.ndarray, lc: dict | None = None) -> float:
    lc = lc or launch(rec)
    aim = T[(R_(rec)["diveAimJoint"] or 3) - 1]
    d = aim - np.asarray(lc["origin"], float)
    return float(d[0] * heading_vec(lc["travel_yaw"])[0] + d[2] * heading_vec(lc["travel_yaw"])[2])


def rope_fit(rec: int, model: str = DIVER_M) -> dict | None:
    """Sweep the launch root's distance to the rope line along the facing (model R frames; for 115 / 120 only the
    frames before t11, since their code travel moves them inward after it) and count the updates in which trunk
    vertices (not EXTREMITIES) enter a rope tube. Returns the zero-contact intervals, the best distance and the
    count at the launch rule."""
    st = md.RECORD_STATE[rec]
    if st == 118:
        return None
    lc = launch(rec, rule=True)
    sign = 1.0 if math.cos(math.radians(lc["yaw"])) > 0 else -1.0
    z0 = lc["origin"][2]
    rule = sign * (md.ROPE_Z - z0)
    frames = replica_r(rec, lc)
    if st in (115, 120):
        frames = [fr for fr in frames if fr["f"] < flight_window(rec)[0]]
    grid = np.round(np.arange(0.20, 4.61, 0.02), 2)
    rp = md.ropes()
    mask = md.trunk_mask(model)
    counts = np.zeros(len(grid), int)
    worst = np.full(len(grid), 99.0)
    for fr in frames:
        v = md.skin(model, fr["file"], fr["f"], fr["origin"], fr["yaw"])[mask]
        shift = sign * (rule - grid)          # z shift that puts the root `grid` from the rope line
        best = np.full(len(grid), 99.0)
        for name in ("bottom", "middle", "top"):
            q = rp[name]
            dy = (v[:, 1] - q["y"])[None, :]
            dz = (v[:, 2][None, :] + shift[:, None]) - q["z"]
            d = (np.sqrt(dy * dy + dz * dz) - q["radius"]).min(1) * 100
            best = np.minimum(best, d)
        counts += best < 0
        worst = np.minimum(worst, best)
    zero = []
    for g, c in zip(grid, counts):
        if c == 0:
            if zero and abs(g - zero[-1][1] - 0.02) < 1e-6:
                zero[-1][1] = float(g)
            else:
                zero.append([float(g), float(g)])
    near = int(np.argmin(np.abs(grid - rule)))
    if zero:
        lo, hi = min(zero, key=lambda iv: (0 if iv[0] <= rule <= iv[1] else min(abs(iv[0] - rule), abs(iv[1] - rule)), -(iv[1] - iv[0])))
        best_d = round((lo + hi) / 2, 2)
    else:
        k = int(np.lexsort((-worst, counts))[0])
        lo = hi = best_d = float(grid[k])
    return {"rule_root_to_rope_m": r(rule, 3), "rule_trunk_contact_updates": int(counts[near]),
            "rule_trunk_min_clearance_cm": r(float(worst[near]), 1),
            "zero_contact_intervals_m": [[r(a, 2), r(b, 2)] for a, b in zero],
            "fit_interval_m": [r(lo, 2), r(hi, 2)], "fit_root_to_rope_m": r(best_d, 2), "frames_tested": len(frames)}


# ------------------------------------------------------------------------------------------------ metrics

def ring_metrics(frames: list[dict], model: str = DIVER_M, keep_rows: bool = False) -> dict:
    rows = []
    for fr in frames:
        v = md.skin(model, fr["file"], fr["f"], fr["origin"], fr["yaw"])
        split = md.rope_clearance_split(v, model)
        rows.append({"rope": split["all"], "trunk": split["trunk"], "platform": md.platform_depth(v),
                     "floor": md.floor_depth(v), "gap": md.rope_gap(v)})
    names = ("bottom", "middle", "top")
    worst = {k: min((x["rope"][k] for x in rows if x["rope"][k] is not None), default=None) for k in names}
    trunk = {k: min((x["trunk"][k] for x in rows if x["trunk"][k] is not None), default=None) for k in names}
    crossings = [i for i, x in enumerate(rows) if x["gap"]]
    out = {"rope_min_clearance_cm": {k: r(v, 1) for k, v in worst.items()},
           "rope_contact_updates": {k: sum(1 for x in rows if x["rope"][k] is not None and x["rope"][k] < 0) for k in worst},
           "trunk_rope_min_clearance_cm": {k: r(v, 1) for k, v in trunk.items()},
           "trunk_rope_contact_updates": {k: sum(1 for x in rows if x["trunk"][k] is not None and x["trunk"][k] < 0) for k in names},
           "gaps_crossed": sorted({x["gap"] for x in rows if x["gap"]}),
           "crossing_updates": [crossings[0], crossings[-1]] if crossings else None,
           "platform_max_depth_cm": r(max(x["platform"] for x in rows), 1),
           "platform_updates_over_2cm": sum(1 for x in rows if x["platform"] > 2.0),
           "floor_max_depth_cm": r(max(x["floor"] for x in rows), 1),
           "floor_updates_over_2cm": sum(1 for x in rows if x["floor"] > 2.0)}
    if keep_rows:
        out["rows"] = rows
    return out


def landing(frames: list[dict], rec: int) -> dict:
    p = frames[-1]["joints"][0]
    lowest = frames[-1]["joints"][:, 1].min()
    return {"pelvis_world_m": r(p, 3), "pelvis_beyond_rope_line_m": r(float(p[2] - md.ROPE_Z), 2),
            "pelvis_beyond_skirt_m": r(float(p[2] - md.SKIRT_Z), 2),
            "barricade_margin_m": r(float(md.BARRICADE - frames[-1]["joints"][:, 2].max()), 2),
            "lowest_joint_m": r(float(lowest), 3)}


def end_seams(frames: list[dict], rec: int, lcode: int | None = None) -> list[dict]:
    """The end state's first clip drawn at the body position (after the location code and the end turn), against the
    last drawn dive pose: pelvis jump, pose distance, and the same after a pelvis rebase (Body.rebasePelvis)."""
    code, turn = end_code(rec)
    last = frames[-1]
    lcode = location_code(rec) if lcode is None else lcode
    body = np.asarray(last["position"], float).copy()
    if lcode == 2:
        body[1] = 0.0
    elif lcode in (1, 3):
        body[1] = md.MAT_Y
    out = []
    for nxt in next_clips(code):
        drawn = md.world_joints(nxt, 0, body, last["yaw"] + turn)
        prev = last["joints"]
        shift = np.array([prev[0, 0] - drawn[0, 0], 0.0, prev[0, 2] - drawn[0, 2]])
        out.append({"end_code": code, "end_state": end_state(code), "next_clip": nxt, "end_turn_deg": r(turn, 1),
                    "pelvis_jump_cm": r(float(np.hypot(*(drawn[0] - prev[0])[[0, 2]])) * 100, 1),
                    "pelvis_height_change_cm": r(float(drawn[0, 1] - prev[0, 1]) * 100, 1),
                    "pose_distance_cm": r(dv.world_dist(drawn, prev), 1),
                    "rebased_pose_distance_cm": r(dv.world_dist(drawn + shift, prev), 1)})
    return out


# ------------------------------------------------------------------------------------------------ hits

def target_standing(z: float, surface: float, facing: float, x: float = 0.0) -> np.ndarray:
    return md.world_joints(md.STANCE, 0, [x, surface, z], facing)


def target_lying(aim_joint: int, aim_z: float, heading: float) -> np.ndarray:
    """Lying 12520 across the dive line (yaw = heading + 90), its aim joint on the line at z = aim_z."""
    j = md.rot_y(dv.P(md.LYING_UP, 0), heading + 90.0)
    k = max(0, aim_joint - 1)
    return j + np.array([-j[k, 0], md.MAT_Y, aim_z - j[k, 2]])


def target_for(rec: int, kind: str, d: float) -> np.ndarray:
    lc = launch(rec)
    o = np.asarray(lc["origin"], float)
    if kind == "standing-floor":
        return target_standing(md.ROPE_Z + d, 0.0, 180.0)
    sgn = 1.0 if math.cos(math.radians(lc["travel_yaw"])) > 0 else -1.0
    if kind == "standing-ring":
        return target_standing(o[2] + sgn * d, md.MAT_Y, 0.0 if sgn < 0 else 180.0)
    return target_lying(R_(rec)["diveAimJoint"] or 3, o[2] + sgn * d, lc["travel_yaw"])


def r_hit_updates(rec: int, frames: list[dict]) -> list[int]:
    """Model R tests: the flight window t11..t12 joined with the strike window t3..t4 of the first step; for 113 (no
    flight bytes) the last step's t3..t4."""
    row = F_(steps(rec)[-1]) if rec in md.RUNNING_113 else F_(steps(rec)[0])
    w = row["window"] or [0, 0]
    lo, hi = w[0], w[1]
    t11, t12 = flight_window(rec)
    step = len(steps(rec)) - 1 if rec in md.RUNNING_113 else 0
    if t12:
        lo, hi = min(lo, t11), max(hi, t12)
    return [i for i, fr in enumerate(frames) if fr["step"] == step and lo <= fr["f"] <= hi]


def envelope(rec: int, kind: str) -> dict:
    x = R_(rec)
    pts = x["diveStrikePoints"]
    aim_j = x["diveAimJoint"] or 3
    grid = [round(v, 2) for v in np.arange(0.30 if kind != "standing-floor" else 0.40, 4.01, 0.05)]
    out = {"target": kind, "distance_from": "rope line (z 2.30)" if kind == "standing-floor" else "launch root",
           "strike_points": pts, "aim_joint": aim_j}
    rframes = replica_r(rec)
    ridx = r_hit_updates(rec, rframes)
    models = ["R"] + (["D", "A"] if has_flight(rec) else [])
    for model in models:
        hits, first = [], {}
        if model == "A":
            cen = out["R"]["centre"]
            out["A_natural_aim_m"] = r(aim_along(rec, target_for(rec, kind, cen["distance_m"])), 3) if cen else None
            out["A_limit_m"] = a_limit(rec)
        for d in grid:
            T = target_for(rec, kind, d)
            if model == "R":
                frames, idx = rframes, ridx
            elif model == "A":
                if out["A_natural_aim_m"] is None:
                    break
                lo, hi = A_BAND.get(rec) or (-a_limit(rec), a_limit(rec))
                c = max(max(lo, -a_limit(rec)), min(min(hi, a_limit(rec)), aim_along(rec, T) - out["A_natural_aim_m"]))
                frames = replica_a(rec, c)
                idx = r_hit_updates(rec, frames)
            else:
                aim = T[aim_j - 1]
                frames, _ = replica_d(rec, (aim[0], aim[2]))
                idx = [i for i, fr in enumerate(frames) if fr["flight"]]
            got = next((i for i in idx if md.connects(pts, frames[i]["joints"], DIVER_M, T, TARGET_M)), None)
            if got is not None:
                hits.append(d)
                first[d] = {"update": got, "file": frames[got]["file"], "sample": frames[got]["f"]}
        ranges = []
        for d in hits:
            if ranges and abs(d - ranges[-1][1] - 0.05) < 1e-6:
                ranges[-1][1] = d
            else:
                ranges.append([d, d])
        centre = None
        if ranges:
            lo, hi = max(ranges, key=lambda rg: rg[1] - rg[0])
            dm = round(round((lo + hi) / 2 / 0.05) * 0.05, 2)
            dm = min(first, key=lambda k: abs(k - dm))
            centre = {"distance_m": dm, **first[dm]}
        out[model] = {"connect_ranges_m": ranges, "count": len(hits), "of": len(grid), "centre": centre}
    return out


# ------------------------------------------------------------------------------------------------ per record

def measure_record(rec: int) -> dict:
    x = R_(rec)
    st = md.RECORD_STATE[rec]
    a, b = x["actorFile"], x["receiverFile"]
    t11, t12 = flight_window(rec)
    code, turn = end_code(rec)
    drop = clip_drop(rec)
    row = {"record": rec, "name": dv.records()[rec]["name"], "family": md.RECORD_FAMILY[rec], "state": st,
           "slots": family_slots(rec), "files": steps(rec), "receiver_file": b,
           "flags_hex": f"0x{x['flags']:08X}", "dive_reach": x["diveReach"], "dive_aim_joint": x["diveAimJoint"],
           "dive_strike_points": x["diveStrikePoints"], "dive_miss_spirit": x["diveMissSpirit"],
           "timing": {str(f): {k: F_(f)[k] for k in ("length", "endCode", "endTurn", "locationCode", "window", "t11", "t12",
                                                       "timingSource", "gap")} for f in steps(rec)},
           "clips": [clip_summary(f, t11 if k == 0 else 0, t12 if k == 0 else 0) for k, f in enumerate(steps(rec))],
           "clip_drop": drop, "end_check": end_posture_check(steps(rec)[-1], code, drop)}
    mode, dsw, dother = md.chain_mode(a, b)
    fit, yaw = dv.yaw_fit(dv.P(a, -1), dv.P(b, 0))
    owners = sorted(o for o, y in ENG["rec"].items() if y["actorFile"] == b and o != rec)
    entry = dv.catalog_entry(b) or {}
    row["receiver_file_role"] = {
        "pose_continuity_cm": r(fit, 1), "continuity_yaw_deg": r(yaw, 1), "chain_mode": mode,
        "switch_world_cm": r(dsw, 1), "other_mode_world_cm": r(dother, 1),
        "diver_step_2": rec in md.RUNNING_113, "actor_of_records": owners,
        "catalog_placement": (entry.get("placement") or {}).get("status")}
    prior = {113: RUN, 114: md.STANCE, 115: md.STANCE, 118: RUN, 119: md.APRON_STANCE, 120: RUN}[st]
    row["entry_seam"] = entry_seam(a, prior)
    if st in (114, 115, 120):
        row["entry_seam_stance"] = entry_seam(a, md.STANCE)
    row["launch"] = launch(rec)
    if st in (114, 119):
        lr = launch(rec, rule=True)
        frr = replica_r(rec, lr)
        row["rule_launch"] = {**lr, "R": {"ring": ring_metrics(frr), "landing": landing(frr, rec)},
                              "rope_fit_note": "rope_fit below is measured from this rule launch"}
    fr = replica_r(rec)
    row["R"] = {"updates": len(fr), "ring": ring_metrics(fr), "landing": landing(fr, rec), "end_seams": end_seams(fr, rec),
                "location_code": location_code(rec)}
    band = correction_band(rec)
    if band:
        row["correction_band"] = band
        b0 = band["band_without_ropes"]
        A_BAND[rec] = tuple(b0) if b0 else None
    row["hits"] = {k: envelope(rec, k) for k in hit_kinds(rec)}
    if has_flight(rec):
        k0 = hit_kinds(rec)[0]
        cen = row["hits"][k0].get("D", {}).get("centre") or row["hits"][k0]["R"]["centre"]
        d = cen["distance_m"] if cen else 1.5
        T = target_for(rec, k0, d)
        aim = T[(x["diveAimJoint"] or 3) - 1]
        row["D"] = {"target_distance_m": d}
        variants = (("D-drop", True), ("D-as-is", False)) if drop else (("D", True),)
        for name, rule in variants:
            frd, info = replica_d(rec, (aim[0], aim[2]), drop_rule=rule)
            row["D"][name] = {**info, "updates": len(frd), "ring": ring_metrics(frd), "landing": landing(frd, rec),
                              "end_seams": end_seams(frd, rec, info["landing_code"])}
        for label, dd in (("min_travel", 0.0), ("max_travel", 9.0)):
            lc = launch(rec)
            o = np.asarray(lc["origin"], float)
            th = math.radians(lc["travel_yaw"])
            frd, info = replica_d(rec, (o[0] + math.sin(th) * dd, o[2] + math.cos(th) * dd))
            row["D"][label] = {"travel_m": info["travel_m"], "landing": landing(frd, rec)}
    if has_flight(rec):
        k0 = hit_kinds(rec)[0]
        nat = row["hits"][k0].get("A_natural_aim_m")
        if nat is not None:
            lo, hi = A_BAND.get(rec) or (-a_limit(rec), a_limit(rec))
            lo, hi = max(lo, -a_limit(rec)), min(hi, a_limit(rec))
            row["A"] = {"natural_aim_m": nat, "limit_m": a_limit(rec), "correction_range_m": [r(lo, 2), r(hi, 2)]}
            for label, c in (("natural", min(max(0.0, lo), hi)), ("near", lo), ("far", hi)):
                fra = replica_a(rec, c)
                row["A"][label] = {"correction_m": r(c, 2), "ring": ring_metrics(fra), "landing": landing(fra, rec),
                                   "end_seams": end_seams(fra, rec)}
    fit = rope_fit(rec)
    if fit:
        row["rope_fit"] = fit
    if st in (113, 114, 115, 119, 120):
        fp = foot_plants(a if st != 113 or rec in md.TAUNT_267 else b)
        if fp:
            o = row["launch"]["origin"]
            gap = (md.ROPE_Z - o[2]) if st != 119 else (o[2] - md.ROPE_Z)
            row["foot_plants"] = {**fp, "launch_root_to_rope_cm": r(gap * 100, 0)}
    return row


# ------------------------------------------------------------------------------------------------ extra studies

def fallback_268() -> dict:
    z = rope_root()
    out = {}
    for fid in md.FALLBACK_268:
        o = [0.0, md.MAT_Y, z]
        frames = [frame(fid, f, o, 0.0, o) for f in range(dv.samples(fid))]
        out[str(fid)] = {"clip": clip_summary(fid), "ring_facing_out": ring_metrics(frames),
                         "entry_seam_from_stance": entry_seam(fid, md.STANCE),
                         "end_seam_to_stance_cm": r(dv.yaw_fit(dv.P(fid, -1), dv.P(md.STANCE, 0))[0], 1)}
    fit, yaw = dv.yaw_fit(dv.P(12103, -1), dv.P(12104, 0))
    m = md.chain_mode(12103, 12104)
    out["12103_to_12104"] = {"pose_cm": r(fit, 1), "yaw_deg": r(yaw, 1), "chain_mode": m[0], "switch_world_cm": r(m[1], 1)}
    return out


def headings_118() -> dict:
    """Model R at the apron track centre and ends, heading straight out, 45 deg and the 4.81 m corner-point heading
    (the point read as 4.81 m out along the corner diagonal from the rope corner (2.30, 2.30))."""
    px = pz = 2.30 + 4.81 / math.sqrt(2)
    out = {}
    for rec in md.FAMILY_RECORDS["118 running dive off the apron (272)"]:
        rows = {}
        for x0 in (0.0, md.APRON_LIMIT, -md.APRON_LIMIT):
            h481 = math.degrees(math.atan2(px - x0, pz - md.APRON_RADIAL))
            for label, h in (("out", 0.0), ("45", 45.0), ("481", h481)):
                lc = launch(rec, x0, h)
                frames = replica_r(rec, lc)
                post = min(float(np.min(np.hypot(fr["joints"][:, 0] - qx, fr["joints"][:, 2] - qz)))
                           for fr in frames for qx, qz in md.POSTS)
                rm = ring_metrics(frames)
                land = frames[-1]["joints"]
                rows[f"x{x0:+.2f}_{label}"] = {
                    "heading_deg": r(h, 1), "platform_max_depth_cm": rm["platform_max_depth_cm"],
                    "rope_min_clearance_cm": rm["rope_min_clearance_cm"],
                    "min_joint_to_post_axis_cm": r(post * 100, 0),
                    "landing_pelvis_m": r(land[0], 2),
                    "barricade_margin_m": r(float(md.BARRICADE - max(np.abs(land[:, 0]).max(), land[:, 2].max())), 2)}
        out[str(rec)] = rows
    return out


def reference_117() -> dict:
    """The integrated 271 path (turnbuckle.ts: root motion off, clipDrop, travel clamp(distance, 60, 2 x reach x T))
    for the two apron dives, aimed 1.0 m past the skirt: the end seam into the lying pose (no rebase today)."""
    out = {}
    for rec in (1662, 1663):
        row = dv.timing()[rec]["attacker"]
        fid = int(row["anim_file"])
        t11, t12 = int(row["t11_motion_effect_frame"] or 0), int(row["t12_motion_effect_value"] or 0)
        reach = int(dv.records()[rec]["fly_target"]) / 100.0
        pos = np.array([0.0, md.MAT_Y, md.APRON_RADIAL])
        travel = min(2 * reach, max(0.60, (md.SKIRT_Z + 1.0) - md.APRON_RADIAL))
        P = dv.P(fid)
        dur = t12 - t11 + 1
        frames, age = [], 0
        for e in range(1, int(row["length_half_frames"]) + 1):
            if e >= t11 and age < dur:
                age += 1
                pos = pos + np.array([0.0, 0.0, travel / dur])
            frames.append(frame(fid, min(e, len(P) - 1), pos, 180.0, pos))
        frames[-1]["position"][1] = 0.0
        code = int(row["end_code"])
        turn = dv.csv_end_turn(float(row["end_angle_deg"]))
        body = np.asarray(frames[-1]["position"], float)
        nxt = md.world_joints(next_clips(code)[0], 0, body, 180.0 + turn)
        prev = frames[-1]["joints"]
        out[str(rec)] = {"file": fid, "name": dv.records()[rec]["name"], "end_code": code, "next_clip": next_clips(code)[0],
                         "clip_travel_cm": clip_summary(fid)["travel_cm"], "code_travel_m": r(travel, 2),
                         "pelvis_jump_cm": r(float(np.hypot(*(nxt[0] - prev[0])[[0, 2]])) * 100, 1)}
    return out


def springboard_launch_offsets(recs: dict) -> dict:
    """The root-to-rope distance the first rope plant implies (plant_root_distance) against the rule launch
    (114 / 115 / 120: 12519 at the rope wall, 0.50 m; 119: the apron track, 0.35 m)."""
    out = {}
    for rec in md.RECORDS:
        d = plant_root_distance(rec)
        if d is None:
            continue
        lr = launch(rec, rule=True)
        rule = abs(md.ROPE_Z - lr["origin"][2])
        out[str(rec)] = {"plant": {114: "hands_top", 119: "hands_top"}.get(md.RECORD_STATE[rec], "feet_middle"),
                         "plant_root_to_rope_m": r(d, 3), "rule_root_to_rope_m": r(rule, 3),
                         "rule_minus_plant_cm": r((rule - d) * 100, 0)}
    return out


# ------------------------------------------------------------------------------------------------ Blender ring jobs

RECOMMENDED_MODEL = {113: "R", 114: "A", 115: "D", 118: "A", 119: "A", 120: "D"}


def recommended_frames(rec: int, row: dict) -> tuple[list[dict], str]:
    """The replica the packet recommends (MD-D3): R for 113, A at its natural correction (0 clamped into the band) for
    114 / 118 / 119, D at the R envelope centre for 115 / 120."""
    st = md.RECORD_STATE[rec]
    model = RECOMMENDED_MODEL[st] if has_flight(rec) else "R"
    if model == "R":
        return replica_r(rec), "R"
    if model == "A":
        return replica_a(rec, row["A"]["natural"]["correction_m"]), "A"
    k0 = hit_kinds(rec)[0]
    T = target_for(rec, k0, row["D"]["target_distance_m"])
    aim = T[(R_(rec)["diveAimJoint"] or 3) - 1]
    return replica_d(rec, (aim[0], aim[2]))[0], "D"


def family_key(fam: str) -> str:
    return "f" + fam.split()[0] + ("t" if "taunt" in fam else "l" if "lying" in fam else "")


def ring_jobs(work: Path, recs: dict) -> list[str]:
    """One ring job file per family: the recommended replica of every record (R for 113 / 114 / 118, D for 115 / 119 /
    120 at the envelope centre), both models as the diver, against the side-0 B2 parts."""
    parts_src = [p for p in md.side_parts() if p["kind"] in RING_KINDS]
    names = []
    for fam, members in md.FAMILY_RECORDS.items():
        key = family_key(fam)
        arrays, parts, jobs = {}, [], []
        for p in parts_src:
            arrays[f"pv_{p['name']}"] = p["verts"].astype(np.float32)
            arrays[f"pt_{p['name']}"] = p["tris"]
            parts.append({"name": p["name"], "kind": p["kind"], "verts": f"pv_{p['name']}", "tris": f"pt_{p['name']}",
                          "closed": p["kind"] in ("post", "rope")})
        for m in wp.MODELS:
            arrays[f"tris_{m}"] = wp.tris(m)
            arrays[f"vj_{m}"] = wp.vert_joint(m)
        for rec in members:
            frames, model = recommended_frames(rec, recs[str(rec)])
            bodies = []
            for m in wp.MODELS:
                V = np.stack([md.skin(m, fr["file"], fr["f"], fr["origin"], fr["yaw"]) for fr in frames]).astype(np.float32)
                arrays[f"v_{rec}_{m}"] = V
                bodies.append({"verts": f"v_{rec}_{m}", "tris": f"tris_{m}", "vj": f"vj_{m}", "role": "diver", "model": m,
                               "files": [fr["file"] for fr in frames], "samples": [fr["f"] for fr in frames]})
            jobs.append({"id": str(rec), "record": rec, "model": model, "parts": [p["name"] for p in parts], "bodies": bodies})
        np.savez_compressed(work / f"ring_{key}.npz", **arrays)
        md.write_json(work / f"ring_{key}.json", {"parts": parts, "jobs": jobs})
        names.append(key)
    return names


# ------------------------------------------------------------------------------------------------ main

def main() -> None:
    work = Path(sys.argv[1])
    load(work)
    out: dict = {"conventions": "sim metres, ring side 0 (+z): ropes z 2.30, skirt 2.80, barricade 5.30, mat y 0.90, "
                                "floor 0; Austin (steve_austin.glb) dives, AKI Man (aki_man.glb) is the target"}
    files = sorted({f for rec in md.RECORDS for f in (R_(rec)["actorFile"], R_(rec)["receiverFile"])})
    out["identities"] = identities(files + list(md.FALLBACK_268))
    out["ropes_b2"] = {k: r(v, 3) for k, v in md.ropes().items()}
    z, rad = md.stance_rope_root()
    zr, radr = md.stance_rope_root(RUN, 0)
    out["rope_contact_roots"] = {"stance_12519": {"root_z_m": r(z, 3), "sphere_radius_m": r(rad, 3)},
                                 "run_11839_f0": {"root_z_m": r(zr, 3), "sphere_radius_m": r(radr, 3)}}
    recs = {}
    for rec in md.RECORDS:
        recs[str(rec)] = measure_record(rec)
        print(f"measured {rec} {recs[str(rec)]['name']}", flush=True)
    out["records"] = recs
    out["fallback_268"] = fallback_268()
    out["apron_118_headings"] = headings_118()
    out["reference_117"] = reference_117()
    out["springboard_offsets"] = springboard_launch_offsets(recs)
    names = ring_jobs(work, recs)
    (work / "rings.txt").write_text("\n".join(names) + "\n")
    md.write_json(work / "measure.json", out)
    print(f"measure: OK ({len(recs)} records, {len(names)} ring job files)")


if __name__ == "__main__":
    main()
