"""Identity, start continuity and end-pose fits for the whip-start variant pairs (front C-Up candidates).

    python3 -I docs/animations/rope-throw-roll-in-packet/scripts/identity_endings.py <out_dir>

For 11995/11996, 11997/11998, 11999/12000 and 12823/12824: catalog path and embedded `extras.file`, sample count,
joint-identical duplicates among all 5,789 GLBs, start distance to the ordinary whip start 11981/11982 frame 0 and
to the front lock-up loop end 11905/11906, and each half's final pose fitted (pelvis-relative mean joint distance
with a 0.5-degree yaw scan, engine rotate() sign) against stance 12519 / 11737 and lying 12520 (face up) / 12521
(face down). The yaw is the end turn that makes the target pose match the clip's final pose in the clip's own frame.
Writes identity_endings.json.
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import rope_geometry as g  # noqa: E402
import rig_tools as rt  # noqa: E402
import scan  # noqa: E402

PAIRS = {"throw_out": (11995, 11996), "roll_in": (11997, 11998), "doubled_over": (11999, 12000),
         "all_fours": (12823, 12824)}
TARGETS = {"stance_12519": 12519, "stance_11737": 11737, "lying_face_up_12520": 12520, "lying_face_down_12521": 12521}


def rel(P):
    return P - P[..., :1, :]


def dist(a, b):
    return float(np.linalg.norm(rel(a) - rel(b), axis=-1).mean() * 100)


def fit(end, target):
    best = None
    for yaw in np.arange(-180.0, 180.0, 0.5):
        d = float(np.linalg.norm(g.rot_y(rel(target), yaw) - rel(end), axis=-1).mean() * 100)
        if best is None or d < best[0]:
            best = (d, float(yaw))
    return {"cm": round(best[0], 2), "end_turn_deg": best[1]}


def embedded(path):
    with open(path, "rb") as fh:
        data = fh.read()
    n = struct.unpack("<I", data[12:16])[0]
    gl = json.loads(data[20:20 + n])
    return (gl["animations"][0].get("extras") or {}).get("file"), gl["animations"][0].get("name")


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    every = {}
    for p in sorted(scan.ANIM.rglob("*.glb")):
        c = scan.joints_only(p)
        every.setdefault(c["file"], []).append(c["P"])
    P = {f: g.joints(f) for f in (11905, 11906, 11981, 11982, *TARGETS.values())}
    result = {}
    for name, (a, r) in PAIRS.items():
        row = {}
        for role, f, whip, lock in (("actor", a, 11981, 11905), ("receiver", r, 11982, 11906)):
            path = rt.path_of(f)
            J = g.joints(f)
            dups = sorted(k for k, lst in every.items() if k != f and any(x.shape == J.shape and np.abs(x - J).max() < 1e-6 for x in lst))
            row[role] = {
                "file": f, "path": path, "embedded": embedded(scan.ANIM / path), "samples": int(len(J)),
                "duplicates": dups,
                "start_vs_whip_start_cm": round(dist(J[0], P[whip][0]), 2),
                "start_vs_lockup_end_cm": round(dist(J[0], P[lock][-1]), 2),
                "end_fits": {k: fit(J[-1], P[t][0]) for k, t in TARGETS.items()},
            }
            best = min(row[role]["end_fits"].items(), key=lambda kv: kv[1]["cm"])
            row[role]["best_end"] = best[0]
        result[name] = row
        print(name, json.dumps({k: (v["file"], v["samples"], v["duplicates"], v["start_vs_whip_start_cm"],
                                    v["best_end"], v["end_fits"][v["best_end"]]) for k, v in row.items()}))
    (out_dir / "identity_endings.json").write_text(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
