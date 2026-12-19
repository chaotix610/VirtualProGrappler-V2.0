"""Counts how often the proposed CPU running-grapple press rule (RGP-D spec) would fire in the 110 unchanged M10-08
replays (replays_raw.json from replay_scan.py) and derives its press band from the static press envelopes (detail.json).

    python3 -I -B cpu_window.py <work_dir>        (-> cpu_window.json)

* Press band (attempt start): the pelvis gaps P at which the attempt connects against a static standing target for
  every bearing error in PRESS_THETAS (within +-1 degree; contact.press_envelope, collision push included), per family
  at its proposed placement. Wider aim errors shrink the band fast (at +-2 degrees the 11904 families need P >= 220 cm),
  and the CPU aims a voluntary run within 0.4 degrees (median of the replays).
* Hold start: the CPU holds A for 2 updates (RG-D2) and the attempt begins on the update after the press (RG-D10
  staging, match time paused); the runner closes CLOSE_CM per update on a standing target (median of the replays), so
  the CPU starts holding when gap - 2 * CLOSE_CM is inside the band.
* Eligible: CPU writer, voluntary run (state 3, run bit 0x20 clear: replay_scan.py), same location bits, opponent not
  lying, no engagement, opponent state in the engine's grab-target states (isGrabTarget) minus running (3, 4), grapple
  attempt (80) and block (107).
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import contact as K  # noqa: E402
import numpy as np  # noqa: E402

GRAB_TARGET_STATES = {1, 2, 3, 4, 5, 23, 24, 34, 35, 36, 37, 45, 50, 51, 53, 76, 77, 80, 107}
CPU_TARGET_STATES = GRAB_TARGET_STATES - {3, 4, 80, 107}
PRESS_THETA = 1.0
PRESS_THETAS = (-1.0, -0.5, 0.0, 0.5, 1.0)
PROPOSED_PER_MILLE = {"easy": 250, "normal": 400, "hard": 550}


def band(spans: list[list[int]]) -> set[int]:
    return {p for lo, hi in spans for p in range(lo, hi + 1, 2)}


def spans_of(b: set[int]) -> list[list[int]]:
    return K.spans(sorted(b), 2)


def main() -> None:
    work = Path(sys.argv[1])
    runs = json.loads((work / "replays" / "replays_raw.json").read_text())
    out: dict = {"press_theta_deg": PRESS_THETA, "cpu_target_states": sorted(CPU_TARGET_STATES),
                 "proposed_per_mille": PROPOSED_PER_MILLE}
    # closure on a stationary standing target
    close = []
    for r in runs:
        rows = r["rows"]
        for a, b in zip(rows, rows[1:]):
            if a["k"] == b["k"] == "cpu" and a["run"] == b["run"] and b["tick"] == a["tick"] + 1 and a["ts"] == b["ts"] == 1:
                close.append(a["gap"] - b["gap"])
    v = float(np.median(close))
    out["closure_cm_per_update"] = {"median": round(v, 1), "p10": round(float(np.percentile(close, 10)), 1),
                                    "p90": round(float(np.percentile(close, 90)), 1), "samples": len(close)}
    sel = g.read_json(work / "detail.json")["select"]
    fams = g.family_rows()
    K.PRESS_THETA = PRESS_THETAS
    bands = {}
    for mid in g.PROMOTE + g.GATED_LIKELY + g.CALIBRATION:
        ch, f = sel[str(mid)]["chosen"], fams[mid]
        env = K.press_envelope(f, [ch["x"], 0.0, ch["d"]], f["catalog_placement"]["yaw_degrees"])
        bands[mid] = band(env["p_cm_all_theta_within"]["0"]) & set.intersection(
            *(band(env["p_cm_by_theta"][str(th)]) for th in PRESS_THETAS))
    out["press_band_cm_by_family"] = {str(m): spans_of(b) for m, b in bands.items()}
    out["hold_start_band_cm_by_family"] = {str(m): [[lo + round(2 * v), hi + round(2 * v)] for lo, hi in spans_of(b)]
                                           for m, b in bands.items()}
    # Austin's moveset in every M10-08 replay: 104 = 3640 Swinging Neck Breaker, 105 = 3660 Bulldog
    austin = {104: 3640, 105: 3660}
    results = {}
    for label, promoted in (("approved_only", {3640}), ("with_bulldog", {3640, 3660})):
        seg, fire, expect, states = set(), Counter(), defaultdict(float), Counter()
        firsts = []
        for ri, r in enumerate(runs):
            diff = json.loads(r["writers"])
            done = set()
            for row in r["rows"]:
                if row["k"] != "cpu":
                    continue
                key = (ri, row["run"])
                seg.add(key)
                if key in done:
                    continue
                mid = austin[row["slot"]]
                if mid not in promoted or not row["same"] or row["ly"] or row["te"] or row["ts"] not in CPU_TARGET_STATES:
                    continue
                if abs(row["th"]) > PRESS_THETA:
                    continue
                at = row["gap"] - 2 * v
                if int(round(at / 2) * 2) not in bands[mid]:
                    continue
                done.add(key)
                fire[row["slot"]] += 1
                states[row["ts"]] += 1
                firsts.append(row["gap"])
                # the row does not say which CPU runs; easy-vs-hard runs use the mean of the two chances
                who = sorted({w["difficulty"] for w in diff if w["kind"] == "cpu"})
                expect["/".join(who)] += float(np.mean([PROPOSED_PER_MILLE[d] for d in who])) / 1000
        results[label] = {"cpu_voluntary_run_segments": len(seg), "segments_with_a_press_update": sum(fire.values()),
                          "by_slot": {str(k): v_ for k, v_ in sorted(fire.items())},
                          "target_states": {str(k): v_ for k, v_ in sorted(states.items())},
                          "hold_start_gap_cm": [min(firsts), max(firsts)] if firsts else None,
                          "expected_attempts_by_difficulty": {k: round(x, 1) for k, x in sorted(expect.items())},
                          "expected_attempts_total": round(sum(expect.values()), 1)}
    out["replays"] = {"runs": len(runs), **results}
    g.write_json(work / "cpu_window.json", out)
    print(json.dumps({k: v_ for k, v_ in out.items() if k != "press_band_cm_by_family"}, indent=1))
    print(out["press_band_cm_by_family"])


if __name__ == "__main__":
    main()
