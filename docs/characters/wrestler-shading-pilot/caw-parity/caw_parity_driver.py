"""Run the Stage 1 pilot's polish_wrestler.py on Character Creator GLBs.

Headless only (Blender 5.0.1):
    /opt/blender/blender -b --factory-startup --python caw_parity_driver.py -- \
        --script docs/characters/wrestler-shading-pilot/polish_wrestler.py \
        --work /tmp/vpg-caw-parity --ids the-rock steve-austin

Reads <work>/<id>_source.glb (written by caw_parity.test.ts in export mode) and
writes <work>/<id>_blenderA.glb plus <work>/<id>_blenderA.json (metrics).

polish_wrestler.py is used unchanged. Its verify() pins the roster GLB root
(scale 0.010966712608933449, rotation [0, 1, 0, 6.1e-17]); a compiled CAW GLB
has the creator armature root instead (scale 0.01, identity rotation). The
wrapper below accepts that one difference when the output root equals the
input root, then repeats verify()'s remaining checks. Mesh processing never
reads node transforms, so the normals are exactly what preset A produces.
"""

import argparse
import json
import os
import sys


def load_pilot(path):
    ns = {"__name__": "vpg_polish_wrestler"}
    with open(path) as handle:
        exec(compile(handle.read(), path, "exec"), ns)
    original_verify = ns["verify"]

    def verify_caw(original, polished):
        try:
            return original_verify(original, polished)
        except AssertionError as error:
            if str(error) != "Root transform changed":
                raise
        a, b = original.doc, polished.doc
        root_a = a["nodes"][a["scenes"][a.get("scene", 0)]["nodes"][0]]
        root_b = b["nodes"][b["scenes"][b.get("scene", 0)]["nodes"][0]]
        if root_a != root_b:
            raise AssertionError("Root transform changed")
        stats = ns["mesh_stats"](polished)
        if not stats["rigid_single_bone_weight_1"]:
            raise AssertionError("Output skin weights are not rigid")
        if stats["max_normal_length_error"] > 1e-5:
            raise AssertionError("Output normals are not unit length")
        if stats["animations"] != len(a.get("animations", [])):
            raise AssertionError("Animation count changed")
        return stats

    ns["verify"] = verify_caw
    return ns


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--script", required=True)
    parser.add_argument("--work", required=True)
    parser.add_argument("--ids", nargs="+", required=True)
    parser.add_argument("--preset", default="A")
    args = parser.parse_args(argv)
    pilot = load_pilot(args.script)
    for wrestler in args.ids:
        source = os.path.join(args.work, f"{wrestler}_source.glb")
        output = os.path.join(args.work, f"{wrestler}_blender{args.preset}.glb")
        metrics = pilot["polish"](source, output, args.preset, keep=False)
        with open(os.path.join(args.work, f"{wrestler}_blender{args.preset}.json"), "w") as handle:
            json.dump(metrics, handle, indent=2, sort_keys=True, default=str)
        blender = metrics["blender"]
        print(f"{wrestler}: merged {blender['merged_vertices']} of {blender['source_vertices']} vertices, "
              f"{blender['hard_edges']} hard edges, {blender['blender_triangles_final']} triangles")


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
