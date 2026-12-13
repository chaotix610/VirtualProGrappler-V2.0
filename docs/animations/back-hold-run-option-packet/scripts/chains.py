"""Chain context for the unreviewed lock-up family pairs: which clips end where each one starts, and which clips
start where each one ends (pelvis-relative mean joint distance over all 5,789 GLBs, joints-only decoder of scan.py).

    python3 -I docs/animations/back-hold-run-option-packet/scripts/chains.py <out_dir>

Writes chains.json: for every file in FILES, the six nearest predecessors (clip end -> this frame 0) and
successors (this end -> clip frame 0), excluding the file itself.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import scan  # noqa: E402

FILES = [11929, 11930, 11933, 11934, 11935, 11936, 11937, 11938, 11941, 11942, 11945, 11946, 11947, 11948, 11949, 11950]


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    clips = []
    for p in sorted(scan.ANIM.rglob("*.glb")):
        c = scan.joints_only(p)
        clips.append((c["file"], str(p.relative_to(scan.ANIM)), c["P"]))
    starts = np.stack([scan.rel(P[0]) for _, _, P in clips])
    ends = np.stack([scan.rel(P[-1]) for _, _, P in clips])
    by_file = {f: P for f, _, P in clips}
    result = {}
    for f in FILES:
        P = by_file[f]
        d_pre = np.linalg.norm(ends - scan.rel(P[0]), axis=-1).mean(-1) * 100
        d_next = np.linalg.norm(starts - scan.rel(P[-1]), axis=-1).mean(-1) * 100

        def top(d):
            order = [i for i in np.argsort(d) if clips[i][0] != f][:6]
            return [{"file": clips[i][0], "path": clips[i][1], "cm": round(float(d[i]), 2)} for i in order]

        result[str(f)] = {"predecessors": top(d_pre), "successors": top(d_next)}
    (out_dir / "chains.json").write_text(json.dumps(result, indent=1))
    for f, r in result.items():
        pre = ", ".join(f"{x['file']} {x['cm']}" for x in r["predecessors"][:3])
        nxt = ", ".join(f"{x['file']} {x['cm']}" for x in r["successors"][:3])
        print(f"{f}: from [{pre}] -> to [{nxt}]")


if __name__ == "__main__":
    main()
