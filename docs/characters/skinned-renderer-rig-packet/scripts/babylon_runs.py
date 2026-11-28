"""Run babylon_check.mjs over the packet's model x clip matrix and collect one JSON file.

    python3 -I docs/characters/skinned-renderer-rig-packet/scripts/audit.py --fixture-dir <dir>   # numpy fixtures
    python3 -I docs/characters/skinned-renderer-rig-packet/scripts/babylon_runs.py <dir> <out.json>
    python3 -I docs/characters/skinned-renderer-rig-packet/scripts/audit.py --babylon <out.json> --blender <study.json>

Needs Node 22 and the repository's node_modules (@babylonjs/core and @babylonjs/loaders 9.30). About 1 minute.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(HERE))
import rig_tools as rt  # noqa: E402

RUNS = [
    ("steve_austin", 11752, "0,6,12,18,24", "walk", False),
    ("aki_man", 11752, "0,6,12,18,24", "walk", False),
    ("steve_austin", 15021, "0,8,20,28,33", None, False),
    ("aki_man", 15021, "0,8,20,28,33", None, False),
    ("steve_austin", 11906, "0,15,30", None, False),
    ("aki_man", 11906, "0,15,30", None, False),
    ("steve_austin", 12877, "0,15,30", None, False),
    ("steve_austin", 12092, "0,15,30", None, False),
    ("andre_the_giant", 11906, "0,15,30", None, False),
    ("steve_austin", 11752, "0,6,12", None, True),
    ("aki_man", 11752, "0,6,12", None, True),
]


def main():
    fixtures, out = Path(sys.argv[1]), Path(sys.argv[2])
    results = []
    for model, fid, frames, fixture, naive in RUNS:
        cmd = ["node", "babylon_check.mjs", f"../../../../assets/characters/models/{model}.glb", rt.path_of(fid), "--frames", frames]
        if fixture:
            cmd += ["--fixture", str(fixtures / f"{model}_{fixture}.json")]
        if naive:
            cmd.append("--naive")
        text = subprocess.run(cmd, cwd=HERE, capture_output=True, text=True, check=True).stdout
        report = json.loads(text[text.index("{"):])
        report["file"] = fid
        results.append(report)
        print(model, fid, "naive" if naive else "", {k: round(v, 7) for k, v in report["max"].items()}, flush=True)
    out.write_text(json.dumps({"runs": results}, indent=1))


if __name__ == "__main__":
    main()
