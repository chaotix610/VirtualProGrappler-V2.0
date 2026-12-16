"""Merge the stage outputs into the packet's analysis.json.

    python3 -I build_outputs.py <work_dir> <analysis.json>

Inputs (all in <work_dir>): facts.json (facts.py), scan.json (scan.py), measure.json and prepare.json (measure.py),
study.json (blender_study.py) and sheets.json (build_sheet.py). Wall-clock timings from scan.json and the per-update
instance lists of prepare.json are dropped (the instances are reproducible from the scripts; the timings are not
deterministic). Everything else is kept.
"""
import json
import os
import sys


def main():
    work, out = sys.argv[1], sys.argv[2]

    def load(name):
        with open(os.path.join(work, name)) as fh:
            return json.load(fh)

    facts, scan, measure, prep, study, sheets = (load(n) for n in (
        "facts.json", "scan.json", "measure.json", "prepare.json", "study.json", "sheets.json"))
    analysis = {
        "packet": "rollaway-153-packet",
        "regenerate": "docs/animations/rollaway-153-packet/scripts/run_all.sh",
        "blender": study["blender"],
        "conventions": {
            "units": "engine metres, +Y up, clips face +Z; combat units are centimetres (nm-ring-geometry.csv)",
            "seams": "mean / max distance over the 19 joints between the outgoing clip's last drawn sample and the "
                     "incoming clip's first sample; 'turned' = best yaw about the pelvis plus a pelvis XZ rebase",
            "playback": "Playback in measure.py replays Recovery per update: rootMotion phases move Body.position by "
                        "the pelvis XZ delta and draw localJoints(); proposed per-phase turn/rebase/travel/reverse "
                        "are the Integration Contract's additions; wall push = lying wallSphere (minimum radius 0) "
                        "against the rope walls (ring) or the combat floor walls and posts (floor)",
            "ring_props": "ring-standard.glb through the B2 match-scene wrapper (as the apron-grapple packet)",
            "directions": "'own right' = the wrestler's right while lying face up; 12135 and 12139 roll that way",
        },
        "facts": facts,
        "scan": {k: v for k, v in scan.items() if k not in ("seconds", "decode_seconds")},
        "measure": measure,
        "scenario_meta": prep["scenario_meta"],
        "blender_study": study,
        "sheets": sheets,
    }
    with open(out, "w") as fh:
        json.dump(analysis, fh, indent=1, sort_keys=False)
        fh.write("\n")
    print(f"analysis.json: {os.path.getsize(out)} bytes")


main()
