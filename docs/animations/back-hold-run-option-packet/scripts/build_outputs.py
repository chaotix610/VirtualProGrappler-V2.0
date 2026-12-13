"""Merges the packet's machine-readable results into analysis.json.

    python3 -I docs/animations/back-hold-run-option-packet/scripts/build_outputs.py <work_dir> <analysis.json>

Inputs from work_dir: option_gaps.json (option_gaps.probe.ts), survey.json (survey.py), scan.json (scan.py) and
chains.json (chains.py). The scan's full
432-row match list is kept; the walking-hold filter used by the packet is recomputed here so the criterion is
explicit and reproducible.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True

START_CM, LOOP_CM, FEET_CM = 6.0, 8.0, 12.0


def main():
    work, dest = Path(sys.argv[1]), Path(sys.argv[2])
    survey = json.loads((work / "survey.json").read_text())
    scan = json.loads((work / "scan.json").read_text())
    chains = json.loads((work / "chains.json").read_text())
    options = json.loads((work / "option_gaps.json").read_text())
    near = [r for r in scan["matches"] if min(r["start_cm"].values()) <= START_CM]
    loops = [r for r in near if r["loop_closure_cm"] <= LOOP_CM]
    walking = [r for r in loops if max(r["foot_excursion_cm"]) >= FEET_CM]
    result = {
        "packet": "Back-hold Run option 127/128 ('rear-corner whip') identity",
        "conventions": "metres in clip data, cm in reports, pelvis-relative mean joint distance, engine yaw",
        "current_option_behavior": options["rows"],
        "holds": survey["holds"],
        "candidates": survey["candidates"],
        "chains": chains,
        "scan": {
            "glbs_scanned": scan["glbs_scanned"], "failures": scan["failures"],
            "decoder_check_max_abs_m": scan["decoder_check_max_abs_m"], "threshold_cm": scan["threshold_cm"],
            "criteria": {"start_within_cm": START_CM, "loop_closure_max_cm": LOOP_CM, "foot_excursion_min_cm": FEET_CM},
            "start_in_hold_count": len(near),
            "start_in_hold_and_loop": [{k: r[k] for k in ("file", "path", "start_cm", "loop_closure_cm",
                                                           "root_travel_cm", "foot_excursion_cm", "pelvis_y_cm")}
                                       for r in loops],
            "start_in_hold_loop_and_step": [r["file"] for r in walking],
            "matches": scan["matches"],
        },
    }
    dest.write_text(json.dumps(result, indent=1) + "\n")
    print(f"wrote {dest}: {len(near)} start in a hold, {len(loops)} loop, walking candidates {[r['file'] for r in walking]}")


if __name__ == "__main__":
    main()
