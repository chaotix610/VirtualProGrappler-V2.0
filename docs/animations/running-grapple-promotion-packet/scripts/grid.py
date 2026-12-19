"""Skinned-mesh placement grids for the running-grapple promotion packet.

    python3 -I -B grid.py hull_input <work_dir>     (writes hull_in.json for blender_promo.py hulls)
    python3 -I -B grid.py sweep <work_dir> [jobs]   (reads hulls.json; writes grid.npz + grid.json)

For every family in rgp_common.PROMOTE + GATED_LIKELY + CALIBRATION the -1A pair is posed on both character models in
both orders (steve_austin actor / aki_man receiver, and aki_man actor / steve_austin receiver) at every third sample of
the paired period (0 .. min(actor, receiver) - 1, plus the last), and measured at

* the side grid: the catalog's RG-D6 placement (x0, d0, yaw) with x0 + (-0.08 .. +0.08 m, 4 cm) and d0 + (-0.40 ..
  +0.40 m, 4 cm), yaw unchanged (105 placements; x0 is the heading-line model, so the lateral steps stay small);
* the opposite-facing grid: yaw + 180, x0 + (-0.08, 0, +0.08 m) and d = -0.10 .. 1.58 m in 4 cm steps (129 placements).

Per placement, frame and model order it stores the deepest penetration in each pair class (core_core, limb_core,
limb_limb; rgp_common), the nearer attacker hand's gap to the receiver's surface and the attacker's limb gap (arms,
hands, legs, feet), all in cm. Scoring is done later (select.py) so the allowances can be read from the approved
families without re-sweeping.
"""
from __future__ import annotations

import json
import os
import sys
from multiprocessing import Pool
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import numpy as np  # noqa: E402

c = g.c
ORDERS = (("steve_austin", "aki_man"), ("aki_man", "steve_austin"))
SIDE_DX = np.round(np.arange(-0.08, 0.0801, 0.04), 3)
SIDE_DD = np.round(np.arange(-0.40, 0.4001, 0.04), 3)
OPP_DX = (-0.08, 0.0, 0.08)
OPP_D = np.round(np.arange(-0.10, 1.5801, 0.04), 3)
STEP = 3
GAP_CAP = 0.15
HAND = np.array([8, 9, 16, 17])
LIMB_JOINTS = np.array([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18])


def frames_of(n: int) -> list[int]:
    return sorted(set(range(0, n, STEP)) | {n - 1})


def gap(src: np.ndarray, src_joint: np.ndarray, joints, dst: np.ndarray, coarse_src: np.ndarray, coarse: np.ndarray) -> float:
    """Smallest distance (m) from the attacker vertices of `joints` to the receiver's surface samples, searched joint by joint inside each
    joint's box +- GAP_CAP. When no dst sample lies in any box the gap is at least GAP_CAP and the coarse vertex sets
    give it."""
    best = np.inf
    for j in joints:
        s = src[src_joint == j]
        if not len(s):
            continue
        lo, hi = s.min(0) - GAP_CAP, s.max(0) + GAP_CAP
        m = np.all((dst >= lo) & (dst <= hi), 1)
        if m.any():
            best = min(best, g.min_gap(s, dst[m]))
    if best < np.inf:
        return best
    return g.min_gap(coarse_src, coarse)


def measure(A: "g.Posed", R: "g.Posed", t, yaw: float) -> list[float]:
    """[core_core, limb_core, limb_limb depth cm, nearer hand gap cm, limb gap cm, left hand gap cm, right hand gap cm]
    for one placement."""
    pa = g.to_receiver_frame(A.s, t, yaw)
    pr = g.to_actor_frame(R.s, t, yaw)
    dm = g.depth_matrix(A, R, pa, pr)
    rd = g.region_depth(dm)
    cls = [float(rd[g.CLASS_OF == q].max()) for q in range(3)]
    va = g.to_receiver_frame(A.v, t, yaw)
    vj = A.ch.vbone
    hands = []
    for side in (HAND[:2], HAND[2:]):
        if dm[side].max() > 0:
            hands.append(0.0)
        else:
            hands.append(gap(va, vj, side, R.s, va[np.isin(vj, side)], R.v))
    limb = 0.0 if dm[LIMB_JOINTS].max() > 0 else gap(va, vj, LIMB_JOINTS, R.s, va[np.isin(vj, LIMB_JOINTS)], R.v)
    return [round(v * 100, 2) for v in (*cls, min(hands), limb, *hands)]


def placements(f: dict) -> tuple[list, list]:
    t0, yaw = f["catalog_placement"]["translation_m"], f["catalog_placement"]["yaw_degrees"]
    side = [[round(t0[0] + dx, 3), 0.0, round(t0[2] + dd, 3), yaw] for dx in SIDE_DX for dd in SIDE_DD]
    opp_yaw = (yaw + 180.0) % 360.0
    opp = [[round(t0[0] + dx, 3), 0.0, float(d), opp_yaw] for dx in OPP_DX for d in OPP_D]
    return side, opp


def _init(path: str) -> None:
    g.load_hulls(Path(path))


def sweep_family(mid: int) -> tuple[int, dict, np.ndarray, np.ndarray]:
    f = g.family_rows()[mid]
    n = min(c.samples(f["actor"]), c.samples(f["receiver"]))
    fr = frames_of(n)
    side, opp = placements(f)
    S = np.zeros((len(side), len(fr), len(ORDERS), 7), np.float32)
    O = np.zeros((len(opp), len(fr), len(ORDERS), 7), np.float32)
    for o, (an, rn) in enumerate(ORDERS):
        A, R = g.character(an), g.character(rn)
        for i, k in enumerate(fr):
            pa, pr = g.Posed(A, A.pose(f["actor"], k)), g.Posed(R, R.pose(f["receiver"], k))
            for p, (x, _, d, yaw) in enumerate(side):
                S[p, i, o] = measure(pa, pr, [x, 0.0, d], yaw)
            for p, (x, _, d, yaw) in enumerate(opp):
                O[p, i, o] = measure(pa, pr, [x, 0.0, d], yaw)
    meta = {"master": mid, "frames": fr, "paired_samples": n, "side": side, "opposite": opp,
            "orders": [list(x) for x in ORDERS]}
    return mid, meta, S, O


def main() -> None:
    stage, work = sys.argv[1], Path(sys.argv[2])
    if stage == "hull_input":
        g.write_json(work / "hull_in.json", {"models": {n: g.hull_input(n) for n in g.MODELS}})
        print("grid: hull input for", ", ".join(g.MODELS))
        return
    jobs = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    fams = list(g.PROMOTE + g.GATED_LIKELY + g.CALIBRATION)
    with Pool(jobs, initializer=_init, initargs=(str(work / "hulls.json"),)) as pool:
        res = pool.map(sweep_family, fams, chunksize=1)
    arrays, metas = {}, {}
    for mid, meta, S, O in res:
        arrays[f"side_{mid}"], arrays[f"opp_{mid}"] = S, O
        metas[str(mid)] = meta
    np.savez_compressed(work / "grid.npz", **arrays)
    g.write_json(work / "grid.json", {"families": metas, "columns": ["core_core_cm", "limb_core_cm", "limb_limb_cm",
                                                                       "nearer_hand_gap_cm", "limb_gap_cm",
                                                                       "left_hand_gap_cm", "right_hand_gap_cm"]})
    print(f"grid: {len(fams)} families, {sum(len(m['side']) + len(m['opposite']) for m in metas.values())} placements")


if __name__ == "__main__":
    main()
