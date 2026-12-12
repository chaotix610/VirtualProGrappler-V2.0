"""Merges the packet's machine-readable results into analysis.json.

    python3 -I docs/animations/pin-kickout-turn-packet/scripts/build_outputs.py <work_out_dir> <kickout_recordings.json> <analysis.json>

Inputs: seams.json (seam_analysis.py), overlap.json (blender_tool.py overlap) and the probe recording's closed-form
yaw fits. The per-tick recordings themselves stay in the work directory (about 20 MB).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True


def main():
    out, rec_path, dest = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    seams = json.loads((out / "seams.json").read_text())
    overlap = json.loads((out / "overlap.json").read_text())
    rec = json.loads(rec_path.read_text())
    result = {
        "packet": "BLEND-D9-D3 pin kick-out turn and timed mat release continuity",
        "conventions": "game units = cm, angles in degrees, engine yaw (rotate() in src/game/combat/geometry.ts); "
                       "seam = last committed release tick vs first committed recovery/stance tick",
        "actor_profile": seams["actor_profile"],
        "receiver_profile": seams["receiver_profile"],
        "timing": seams["timing"],
        "closed_form_yaw_fits": rec["yawFits"],
        "summary": seams["summary"],
        "blender_overlap": overlap,
        "cases": seams["cases"],
    }
    dest.write_text(json.dumps(result, indent=1) + "\n")
    print(f"wrote {dest}")


if __name__ == "__main__":
    main()
