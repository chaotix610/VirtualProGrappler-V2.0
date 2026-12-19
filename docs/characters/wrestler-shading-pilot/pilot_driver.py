"""Batch driver for the shading pilot (headless Blender 5.0.1).

    /opt/blender/blender -b --factory-startup --python pilot_driver.py -- \
        --work /tmp/vpg-shading-pilot [--recommended A]

For each pilot model it runs presets none/A/B/C through polish_wrestler.py,
writes every variant to --work, copies the recommended preset to exports/,
and dumps the raw per-run metrics to <work>/raw_metrics.json.
"""

import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MODELS = ("steve_austin", "aki_man", "cactus_jack")
PRESETS = ("none", "A", "B", "C")


def main(argv):
    work = argv[argv.index("--work") + 1] if "--work" in argv else "/tmp/vpg-shading-pilot"
    recommended = argv[argv.index("--recommended") + 1] if "--recommended" in argv else "A"
    os.makedirs(work, exist_ok=True)
    ns = {"__name__": "vpg_polish_wrestler"}
    with open(os.path.join(HERE, "polish_wrestler.py")) as handle:
        exec(compile(handle.read(), "polish_wrestler.py", "exec"), ns)
    raw = {}
    for model in MODELS:
        source = os.path.join(ROOT, "assets", "characters", "models", f"{model}.glb")
        for preset in PRESETS:
            out = os.path.join(work, f"{model}_{preset}.glb")
            metrics = ns["polish"](source, out, preset)
            metrics["input"] = os.path.relpath(source, ROOT)
            metrics["output"] = out
            raw[f"{model}/{preset}"] = metrics
            print("VPG_PILOT", model, preset, metrics["after"]["triangles"], metrics["after"]["bytes"])
        export = os.path.join(HERE, "exports", f"{model}.glb")
        os.makedirs(os.path.dirname(export), exist_ok=True)
        shutil.copyfile(os.path.join(work, f"{model}_{recommended}.glb"), export)
    with open(os.path.join(work, "raw_metrics.json"), "w") as handle:
        json.dump({"recommended": recommended, "runs": raw}, handle, indent=1, sort_keys=True)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
