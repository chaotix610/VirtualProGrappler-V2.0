"""Picks the placement of every running-grapple receiver from the Blender BVH sweeps, assigns likely / hypothesis, and
measures ring and floor fit.

    python3 -I -B place.py line  <work_dir>   (measure.json, line_*.out.json   -> lines.json, sweep_coarse_*.npz/.json)
    python3 -I -B place.py final <work_dir>   (lines.json, coarse_*.out.json   -> placements.json, sweep_track.npz/.json)

Scoring (the chained-counters packet's whip-throw rule, documented in its place.py): per placement
  core  = mean core tri-pairs per frame + mean leg-on-core tri-pairs per frame   (all swept frames)
  grip  = mean over the first 40% of the swept frames of the nearer attacker hand's gap to the receiver surface (cm)
  score = core / 10 + grip
A "medium" fit has score <= 3, core <= 10 and grip <= 3 cm. Ties go to the smaller d.

Placement model. The source stores a grapple placement as a turn and a distance only (animations.json `raw`:
turn_units / distance_units; front grapples 512 / 63, back grapples 0 / 16): the receiver stands on a line through the
actor, turned by a fixed yaw. For a running grapple that line is the runner's heading: the runner aims at the target
(the grab test's 80-degree cone around body.yaw), the attempt clip carries the pelvis forward, and the connect pair
starts on the rebased pelvis without turning the root. So the proposed placement is [x, 0, d] / side yaw with
x = measure.py line_x_m (minus the attempt pelvis's mean lateral drift over the grab window, to the 2 cm step: 0 for the
11904-content and Two-Handed Facebuster attempts, +0.30 m after the Neck Breaker / Bulldog attempt, -0.34 m after the
Rock Spinning DDT / Face Crusher attempt) and d fitted by mesh contact on the line d = -0.10 .. 1.60 m (2 cm steps, every second sample of
the shorter clip plus the last). The side yaw is 180 (receiver faces the attacker) for a front family's -1A and a back
family's -2A, and 0 (receiver faces away) for a back family's -1A and a front family's -2A: slot 104 grabs from the
front and 105 from behind, and -2A is read as the opposite-facing variant (every clip content shared between families
agrees). A placement group is one pair content with one attempt content.

Diagnostics outside the model (never proposed): a coarse grid for both facings, x -0.48 .. 0.48 m (8 cm, about 0),
d = that facing's line optimum +-0.24 m (8 cm), yaw +-20 deg (10 deg), plus the catalog's assumed placement [0, 0, 0] /
0 and the joint-proxy free fit. Off the line the score is under-determined (any side-on placement with no overlap and
one hand on the receiver scores near 0, so optima drift to the grid boundary); the grid reports how much overlap a
lateral offset would remove, whether its optimum's x has the sign of line_x_m, and whether the opposite facing fits.

Status (likely needs every test; anything else is hypothesis):
  L1 role is the `-1A` connect pair (no traced route plays `-2A`);
  L2 the line optimum is interior (more than 4 cm from either end of the searched line);
  L3 the line optimum is a medium fit;
  L4 the mesh confirms the facing: the opposite facing's line optimum scores at least 0.5 worse.
Reported, not gated: the d band (every line placement scoring within 0.5 of the optimum; any of them fits equally well
by this measure).
Shared clip contents get one placement (the receiver rows are identical).

Ring fit: every joint of both bodies over every sample at the proposed placement, in the attacker's frame. In the ring
the attacker's start root is tried on a 10 cm grid inside the ropes (+-1.97 m: the rope plane less BODY_RADIUS) at 8
headings; a start fits when every joint below the top rope (clip y <= 1.30 m) stays inside +-2.30 m. On the floor the
start is tried between the ring skirt (+-2.80 m, 0.90 m tall) and the barricade rectangle (x +-5.30 m,
z -6.15 .. 4.55 m, 1.00 m tall; steps, aisle and announce table ignored); a start fits when no joint lower than each
wall crosses it. The required shift is the clampLockupTravel-style per-axis overflow.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rg_common as c  # noqa: E402
import numpy as np  # noqa: E402
from measure import LINE, Jobs, frames_of  # noqa: E402

GRIP_SHARE = 0.4
EDGE_M = 0.04
COARSE_X = np.round(np.arange(-0.48, 0.4801, 0.08), 3)
COARSE_D = np.round(np.arange(-0.24, 0.2401, 0.08), 3)
COARSE_YAW = (-20.0, -10.0, 0.0, 10.0, 20.0)
FACING_MARGIN = 0.5
PIN_SCORE = 0.5
GROUPS = 8
ROPE_TOP_CLIP_Y = 1.30
SKIRT, SKIRT_Y = 2.80, 0.90
BARRICADE_X, BARRICADE_Z, BARRICADE_Y = 5.30, (-6.15, 4.55), 1.00


def score_rows(grid: list) -> list[dict]:
    out = []
    for x, y, z, yaw, frames in grid:
        F = np.array(frames, float)
        k = max(2, int(round(len(F) * GRIP_SHARE)))
        near = np.minimum(F[:, 3], F[:, 4])
        core = float(F[:, 0].mean() + F[:, 1].mean())
        grip = float(near[:k].mean())
        out.append({"t": [x, y, z], "yaw": yaw, "core": round(core, 2), "core_frames": int((F[:, 0] + F[:, 1] > 0).sum()),
                    "frames": len(F), "grip_cm": round(grip, 2), "both_hands_cm": round(float(F[:k, 3:5].mean()), 2),
                    "other": round(float(F[:, 2].mean()), 2), "score": round(core / 10 + grip, 3)})
    return out


def medium(row: dict) -> bool:
    return row["score"] <= 3 and row["core"] <= 10 and row["grip_cm"] <= 3


def best(rows: list[dict]) -> int:
    return min(range(len(rows)), key=lambda i: (rows[i]["score"], abs(rows[i]["t"][0]), abs(c.wrap(rows[i]["yaw"] - round(rows[i]["yaw"] / 180) * 180)),
                                               rows[i]["t"][2]))


def side_yaw(members: list[dict]) -> float:
    yaws = {m["opposite_side_yaw"] for m in members}
    assert len(yaws) == 1, f"shared content with conflicting side yaws {yaws}"
    return yaws.pop()


# ------------------------------------------------------------------------------------------------ stages

def load_grids(work: Path, names: list[str]) -> dict[str, list]:
    grids = {}
    for name in names:
        for job in c.read_json(work / f"{name}.out.json")["jobs"]:
            grids[job["id"]] = job["grid"]
    return grids


def write_groups(work: Path, stem: str, jobs: list[tuple[int, int, dict]], n: int) -> list[str]:
    groups = [Jobs() for _ in range(n)]
    for k, (a, b, job) in enumerate(jobs):
        J = groups[k % n]
        fr = frames_of(a, b)
        J.jobs.append(job | {"kind": "grid", "frames": fr, "actor": J.stack(a, fr), "receiver": J.stack(b, fr)})
    names = []
    for g, J in enumerate(groups):
        J.write(work, f"{stem}_{g}")
        names.append(f"{stem}_{g}")
    return names


def view(row: dict) -> dict:
    return {k: row[k] for k in ("t", "yaw", "score", "core", "grip_cm")}


def stage_line(work: Path) -> None:
    measure = c.read_json(work / "measure.json")
    grids = load_grids(work, measure["line_sweeps"])
    rows_by_key: dict[str, list[dict]] = {}
    for p in measure["pairs"]:
        rows_by_key.setdefault(p["placement_key"], []).append(p)
    free = {u["key"]: u["free"] for u in measure["unique_pairs"]}
    lines, jobs = [], []
    for u in measure["placement_groups"]:
        key = u["key"]
        yaw = side_yaw(rows_by_key[key])
        res = {}
        for ly in (180.0, 0.0):
            scored = score_rows(grids[f"{key}@{int(ly)}"])
            i = best(scored)
            res[str(int(ly))] = scored[i] | {"edge": scored[i]["t"][2] <= LINE[0] + EDGE_M + 1e-9 or scored[i]["t"][2] >= LINE[1] - EDGE_M - 1e-9,
                                             "full_line": [[r["t"][2], r["score"]] for r in scored],
                                             "line_every_4cm": [[r["t"][2], r["core"], r["grip_cm"], r["score"]] for k, r in enumerate(scored) if k % 2 == 0]}
        boxes, placements = {}, []
        for fy in (yaw, 180.0 - yaw):
            d0 = res[str(int(fy))]["t"][2]
            box = [[float(x), 0.0, round(float(d0 + dd), 3), round(fy + dy, 1)] for dy in COARSE_YAW for x in COARSE_X for dd in COARSE_D]
            boxes[str(int(fy))] = {"start": len(placements), "count": len(box), "d0": d0}
            placements += box
        f = free[u["content_key"]]
        extras = {"assumed_catalog": [0.0, 0.0, 0.0, 0.0], "proxy_free_fit": [*f["translation_m"], f["yaw_degrees"]]}
        lines.append({"key": key, "actor": u["actor"], "receiver": u["receiver"], "members": u["members"], "side_yaw": yaw, "line_x_m": u["line_x_m"],
                      "lines": res, "coarse_boxes": boxes, "extras": list(extras), "coarse_count": len(placements)})
        jobs.append((u["actor"], u["receiver"], {"id": key, "placements": placements + list(extras.values())}))
    names = write_groups(work, "coarse", jobs, GROUPS)
    c.write_json(work / "lines.json", {"pairs": lines, "coarse_sweeps": names})
    print(f"place line: {len(lines)} unique pairs; coarse specs {' '.join(names)} ({len(jobs[0][2]['placements'])} placements each)")


# ------------------------------------------------------------------------------------------------ ring / floor fit

def footprint(actor: int, receiver: int, t, yaw) -> np.ndarray:
    A = c.P(actor).reshape(-1, 3)
    B = c.place(c.P(receiver), t, yaw).reshape(-1, 3)
    return np.concatenate([A, B])


def overflow_ring(J: np.ndarray, pos: np.ndarray) -> np.ndarray:
    """Per-axis inward shift each start needs so every joint under the top rope stays inside the rope planes."""
    low = J[J[:, 1] <= ROPE_TOP_CLIP_Y][:, [0, 2]]
    pts = pos[:, None, :] + low[None]
    over = np.maximum(0, np.abs(pts) - c.ROPE)
    return np.hypot(over[..., 0].max(1), over[..., 1].max(1))


def heading_turn(J: np.ndarray, deg: float) -> np.ndarray:
    return c.rot_y(J, deg)


def ring_fit(actor: int, receiver: int, t, yaw) -> dict:
    J0 = footprint(actor, receiver, t, yaw)
    lim = c.ROPE - c.BODY_RADIUS_M
    g = np.round(np.arange(-lim, lim + 1e-9, 0.10), 3)
    pos = np.array([[x, z] for x in g for z in g])
    shifts, fits = [], 0
    for h in range(0, 360, 45):
        s = overflow_ring(heading_turn(J0, h), pos)
        shifts.append(s)
        fits += int((s <= 1e-9).sum())
    S = np.concatenate(shifts)
    low = J0[J0[:, 1] <= ROPE_TOP_CLIP_Y]
    reach = {"forward_m": round(float(low[:, 2].max()), 2), "back_m": round(float(-low[:, 2].min()), 2),
             "left_m": round(float(low[:, 0].max()), 2), "right_m": round(float(-low[:, 0].min()), 2),
             "radius_m": round(float(np.hypot(low[:, 0], low[:, 2]).max()), 2)}
    # floor: starts between the skirt (plus body radius) and the barricades (less body radius)
    fx = np.round(np.arange(-BARRICADE_X + c.BODY_RADIUS_M, BARRICADE_X - c.BODY_RADIUS_M + 1e-9, 0.10), 3)
    fz = np.round(np.arange(BARRICADE_Z[0] + c.BODY_RADIUS_M, BARRICADE_Z[1] - c.BODY_RADIUS_M + 1e-9, 0.10), 3)
    fpos = np.array([[x, z] for x in fx for z in fz if max(abs(x), abs(z)) >= SKIRT + c.BODY_RADIUS_M])
    ffit = 0
    for h in range(0, 360, 45):
        Jh = heading_turn(J0, h)
        sk = Jh[Jh[:, 1] <= SKIRT_Y][:, [0, 2]]
        br = Jh[Jh[:, 1] <= BARRICADE_Y][:, [0, 2]]
        ps = fpos[:, None, :] + sk[None]
        in_skirt = ((np.abs(ps[..., 0]) < SKIRT) & (np.abs(ps[..., 1]) < SKIRT)).any(1)
        pb = fpos[:, None, :] + br[None]
        out_bar = ((np.abs(pb[..., 0]) > BARRICADE_X) | (pb[..., 1] < BARRICADE_Z[0]) | (pb[..., 1] > BARRICADE_Z[1])).any(1)
        ffit += int((~in_skirt & ~out_bar).sum())
    return {"reach_below_top_rope": reach,
            "ring_starts_fitting": round(fits / (len(pos) * 8), 3),
            "ring_shift_m_p50_p95_max": [round(float(np.quantile(S, q)), 2) for q in (0.5, 0.95)] + [round(float(S.max()), 2)],
            "floor_starts_fitting": round(ffit / (len(fpos) * 8), 3)}


# ------------------------------------------------------------------------------------------------ stage final

def stage_final(work: Path) -> None:
    measure, lines = c.read_json(work / "measure.json"), c.read_json(work / "lines.json")
    grids = load_grids(work, lines["coarse_sweeps"])
    by_key, J = {}, Jobs()
    for L in lines["pairs"]:
        key, yaw = L["key"], L["side_yaw"]
        side, other = L["lines"][str(int(yaw))], L["lines"][str(int(180 - yaw))]
        scored = score_rows(grids[key])
        coarse = {}
        for fy, box in L["coarse_boxes"].items():
            rows = scored[box["start"]:box["start"] + box["count"]]
            coarse[fy] = view(rows[best(rows)])
        extras = {k: view(v) for k, v in zip(L["extras"], scored[L["coarse_count"]:])}
        full = side["full_line"]
        near = [d for d, sc in full if sc <= side["score"] + PIN_SCORE]
        band = [round(min(near), 3), round(max(near), 3)]
        tests = {"L2_interior": not side["edge"], "L3_medium_fit": medium(side),
                 "L4_facing_confirmed": other["score"] >= side["score"] + FACING_MARGIN}
        t = [round(side["t"][0], 3) + 0.0, 0.0, round(side["t"][2], 3)]
        rf = ring_fit(L["actor"], L["receiver"], t, yaw)
        by_key[key] = {"translation_m": t, "yaw_degrees": yaw, "line_x_m": L["line_x_m"], "members": L["members"],
                       "fit": {k: side[k] for k in ("score", "core", "core_frames", "frames", "grip_cm", "both_hands_cm", "other")},
                       "tests": tests, "d_band_within_0_5_score_m": band, "opposite_facing_line": view(other) | {"edge": other["edge"]},
                       "coarse_off_line_side": coarse[str(int(yaw))], "coarse_off_line_opposite": coarse[str(int(180 - yaw))],
                       "assumed_catalog": extras["assumed_catalog"], "proxy_free_fit": extras["proxy_free_fit"], "ring": rf,
                       "line_side_every_4cm": side["line_every_4cm"], "line_opposite_every_4cm": other["line_every_4cm"]}
        a, b = L["actor"], L["receiver"]
        every = list(range(max(c.samples(a), c.samples(b))))
        J.jobs.append({"id": key, "kind": "track", "placements": [[*t, yaw]], "actor": J.stack(a, every), "receiver": J.stack(b, every)})
        if not any(j["id"] == f"assumed {L['actor']}/{L['receiver']}" for j in J.jobs):
            J.jobs.append({"id": f"assumed {L['actor']}/{L['receiver']}", "kind": "track", "placements": [[0.0, 0.0, 0.0, 0.0]],
                           "actor": J.stack(a, every), "receiver": J.stack(b, every)})
    J.write(work, "track")
    rows = []
    for p in measure["pairs"]:
        k = by_key[p["placement_key"]]
        status = "likely" if p["role"] == "connect" and all(k["tests"].values()) else "hypothesis"
        reasons = ([] if p["role"] == "connect" else ["L1_-2A_untraced"]) + [n for n, ok in k["tests"].items() if not ok]
        rows.append({"record": p["record"], "master": p["master"], "family": p["family"], "name": p["name"], "side": p["side"],
                     "slot": p["slot"], "role": p["role"], "actor": p["actor"], "receiver": p["receiver"],
                     "receiver_path": p["receiver_path"], "content_key": p["content_key"], "placement_key": p["placement_key"],
                     "proposed": {"translation_m": k["translation_m"], "yaw_degrees": k["yaw_degrees"],
                                  "rotation_xyzw": c.quat(k["yaw_degrees"]), "status": status},
                     "status_failures": reasons})
    c.write_json(work / "placements.json", c.r({"rule": {"grip_share": GRIP_SHARE, "score": "core/10 + grip_cm", "facing_margin": FACING_MARGIN,
                                                         "d_band_score": PIN_SCORE, "edge_m": EDGE_M},
                                                "by_content": by_key, "rows": rows}, 3))
    likely = sum(1 for r in rows if r["proposed"]["status"] == "likely")
    print(f"place final: {len(rows)} receivers, {likely} likely / {len(rows) - likely} hypothesis; track spec {len(J.jobs)} jobs")


if __name__ == "__main__":
    {"line": stage_line, "final": stage_final}[sys.argv[1]](Path(sys.argv[2]))
