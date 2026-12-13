"""Exhaustive scan of every animation GLB for clips that start in (or continue) the back hold.

    python3 -I docs/animations/back-hold-run-option-packet/scripts/scan.py <out_dir>

Joints-only glTF decoder (no mesh; same node FK as rig_tools.decode_clip, verified against it on the hold clips).
For each of the 5,789 GLBs under assets/animations it computes the pelvis-relative mean joint distance of its
frame 0 to the back-hold actor (11909) and receiver (11910) frame 0, and to the back-corner hold (11917/11918),
plus per-clip motion descriptors used to classify matches: loop closure, pelvis root travel, foot excursion
(range of each foot's pelvis-relative horizontal position, so an in-place walk cycle is visible even without
root travel), and end pose vs the hold. Writes scan.json (all clips within 12 cm of any hold half).
"""
from __future__ import annotations

import json
import struct
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

ANIM = REPO / "assets" / "animations"
NAMES = rt.joints()
LF, RF = rt.J("left-foot"), rt.J("right-foot")
THRESH_CM = 12.0
REFS = {"back_actor": 11909, "back_receiver": 11910, "corner_actor": 11917, "corner_receiver": 11918}


def joints_only(path: Path):
    with open(path, "rb") as fh:
        data = fh.read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20:20 + n])
    off = 20 + n
    blen = struct.unpack("<I", data[off:off + 4])[0]
    binary = data[off + 8:off + 8 + blen]
    nodes = g["nodes"]
    par = {}
    for i, nd in enumerate(nodes):
        for c in nd.get("children", []):
            par[c] = i
    anim = g["animations"][0]
    name_to_node = {nd.get("name"): i for i, nd in enumerate(nodes)}
    jn = [name_to_node[x] for x in NAMES]
    need = set()
    for j in jn:
        k = j
        while k is not None:
            need.add(k)
            k = par.get(k)
    times = None
    lt, lq = {}, {}
    for ch in anim["channels"]:
        node = ch["target"]["node"]
        if node not in need:
            continue
        s = anim["samplers"][ch["sampler"]]
        if times is None:
            times = rt.accessor(g, binary, s["input"])[:, 0]
        vals = rt.accessor(g, binary, s["output"])
        (lt if ch["target"]["path"] == "translation" else lq if ch["target"]["path"] == "rotation" else {})[node] = vals
    nf = len(times)
    wt, wq = {}, {}

    def fk(i):
        if i in wt:
            return
        t = lt.get(i, np.broadcast_to(np.asarray(nodes[i].get("translation", (0, 0, 0)), float), (nf, 3)))
        q = lq.get(i, np.broadcast_to(np.asarray(nodes[i].get("rotation", (0, 0, 0, 1)), float), (nf, 4)))
        if i in par:
            fk(par[i])
            p = par[i]
            wt[i] = wt[p] + rt.qrot(wq[p], t)
            wq[i] = rt.qmul(wq[p], q)
        else:
            wt[i], wq[i] = np.asarray(t, float), np.asarray(q, float)

    for j in jn:
        fk(j)
    ex = (g.get("asset", {}).get("extras") or {})
    aex = anim.get("extras") or {}
    return {"file": aex.get("file", ex.get("animation_file")), "name": anim.get("name"),
            "P": np.stack([wt[j] for j in jn], 1)}


def rel(p):
    return p - p[..., :1, :]


def dist(a, b):
    return float(np.linalg.norm(rel(a) - rel(b), axis=-1).mean() * 100)


def describe(P):
    feet = rel(P)[:, [LF, RF]][:, :, [0, 2]]
    excursion = np.ptp(feet, axis=0).max(axis=1)  # per foot, metres
    travel = P[-1, 0] - P[0, 0]
    return {
        "samples": int(len(P)),
        "loop_closure_cm": round(dist(P[-1], P[0]), 2),
        "root_travel_cm": [round(float(travel[0] * 100), 1), round(float(travel[2] * 100), 1)],
        "foot_excursion_cm": [round(float(excursion[0] * 100), 1), round(float(excursion[1] * 100), 1)],
        "pelvis_y_cm": [round(float(P[0, 0, 1] * 100), 1), round(float(P[:, 0, 1].min() * 100), 1),
                        round(float(P[-1, 0, 1] * 100), 1)],
    }


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    refs = {k: joints_only(ANIM / rt.path_of(v))["P"] for k, v in REFS.items()}
    # Decoder check against rig_tools on the reference clips.
    check = {k: float(np.abs(refs[k] - rt.decode_clip(rt.path_of(v))["P"]).max()) for k, v in REFS.items()}
    paths = sorted(ANIM.rglob("*.glb"))
    rows, failures = [], []
    for p in paths:
        try:
            c = joints_only(p)
        except Exception as e:  # noqa: BLE001
            failures.append([str(p.relative_to(ANIM)), repr(e)[:120]])
            continue
        P = c["P"]
        d0 = {k: round(dist(P[0], r[0]), 2) for k, r in refs.items()}
        # Also: does any frame of the clip match the hold (continuation into a hold loop)?
        dany = {k: round(min(dist(P[f], r[0]) for f in range(0, len(P), 2)), 2) for k, r in refs.items()}
        if min(d0.values()) <= THRESH_CM or min(dany.values()) <= THRESH_CM / 2:
            row = {"file": c["file"], "name": c["name"], "path": str(p.relative_to(ANIM)), "start_cm": d0,
                   "best_any_frame_cm": dany, **describe(P)}
            row["end_cm"] = {k: round(dist(P[-1], r[0]), 2) for k, r in refs.items()}
            rows.append(row)
    rows.sort(key=lambda r: min(r["start_cm"].values()))
    result = {"glbs_scanned": len(paths), "failures": failures, "decoder_check_max_abs_m": check,
              "threshold_cm": THRESH_CM, "matches": rows, "seconds": round(time.time() - t0, 1)}
    (out_dir / "scan.json").write_text(json.dumps(result, indent=1))
    print(f"scanned {len(paths)} GLBs in {result['seconds']} s, {len(rows)} matches, {len(failures)} failures, "
          f"decoder check {check}")


if __name__ == "__main__":
    main()
