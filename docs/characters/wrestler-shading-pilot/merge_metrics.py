"""Build pilot_metrics.json from the pilot's raw outputs (plain Python 3 + numpy).

    python3 -I merge_metrics.py --work /tmp/vpg-shading-pilot

Reads <work>/raw_metrics.json (pilot_driver.py), <work>/measure.json
(measure_pilot.test.ts) and, if present, <work>/pose_check.json (the live
Blender animation check), re-reads the GLBs for corner-level UV checks, and
writes pilot_metrics.json next to this script.
"""

import hashlib
import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MODELS = ("steve_austin", "aki_man", "cactus_jack")
PRESETS = ("A", "B", "C")
_DTYPE = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
_WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + json_len])
    bin_start = 20 + json_len + 8

    def accessor(index):
        acc = doc["accessors"][index]
        view = doc["bufferViews"][acc["bufferView"]]
        width = _WIDTH[acc["type"]]
        start = bin_start + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        arr = np.frombuffer(data, dtype=np.dtype(_DTYPE[acc["componentType"]]),
                            count=acc["count"] * width, offset=start)
        return arr.reshape(acc["count"], width) if width > 1 else arr

    return data, doc, accessor


def corner_triangles(path):
    """Per material: sorted triangles of (position, UV, bone) corners, normals ignored."""
    _, doc, accessor = read_glb(path)
    out = {}
    for prim in doc["meshes"][0]["primitives"]:
        attrs = prim["attributes"]
        pos = accessor(attrs["POSITION"])
        uv = accessor(attrs["TEXCOORD_0"]) if "TEXCOORD_0" in attrs else np.zeros((len(pos), 2), "<f4")
        bone = accessor(attrs["JOINTS_0"])[:, 0]
        tris = accessor(prim["indices"]).reshape(-1, 3)
        corners = [pos[i].tobytes() + uv[i].tobytes() + bytes([int(bone[i])]) for i in range(len(pos))]
        rows = []
        for tri in tris:
            keys = [corners[i] for i in tri]
            k = keys.index(min(keys))                      # rotate, keep winding
            rows.append(tuple(keys[k:] + keys[:k]))
        out[prim["material"]] = sorted(rows)
    return out


def uv_report(original, polished, raw):
    a, b = corner_triangles(original), corner_triangles(polished)
    identical = a == b
    within = True
    before = raw["before"]["uv_bounds_per_material"]
    after = raw["after"]["uv_bounds_per_material"]
    for material, (lo, hi) in after.items():
        blo, bhi = before[material]
        within &= all(lo[k] >= blo[k] - 1e-6 and hi[k] <= bhi[k] + 1e-6 for k in range(2))  # float32 ULP
    blender = raw["blender"]
    return {
        "corner_uvs_positions_bones_identical_to_original": identical,
        "uv_bounds_per_material_within_original": within,
        "uv_bounds_before": raw["before"]["uv_bounds"],
        "uv_bounds_after": raw["after"]["uv_bounds"],
        "uv_seam_edges": blender["uv_seams"],
        "uv_seams_before_after_bevel": [blender.get("uv_seams_before_bevel", blender["uv_seams"]),
                                        blender.get("uv_seams_after_bevel", blender["uv_seams"])],
        "uv_seam_length_before_after_bevel_m": [blender.get("uv_seam_length_before_bevel"),
                                                blender.get("uv_seam_length_after_bevel")],
        "bevel_uv_vertices_reprojected": blender.get("bevel_uv_vertices_reprojected", 0),
        "bevel_uv_max_change_from_bmesh": blender.get("bevel_uv_max_change_from_bmesh", 0.0),
        "bevel_uv_tears_repaired": blender.get("bevel_uv_tears_repaired", 0),
    }


def normal_split_survey():
    """Roster-wide: positions (same bone, same bind position) whose stored
    normals disagree by more than 5 degrees, i.e. shading breaks at seams."""
    import glob
    rows = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "assets", "characters", "models", "*.glb"))):
        _, doc, accessor = read_glb(path)
        groups = {}
        for prim in doc["meshes"][0]["primitives"]:
            a = prim["attributes"]
            pos, nrm, bone = accessor(a["POSITION"]), accessor(a["NORMAL"]).astype(np.float64), accessor(a["JOINTS_0"])[:, 0]
            for i in range(len(pos)):
                groups.setdefault((int(bone[i]), pos[i].tobytes()), []).append(nrm[i])
        spreads = [max(float(np.degrees(np.arccos(np.clip(x @ y, -1, 1)))) for x in g for y in g)
                   for g in groups.values() if len(g) > 1]
        rows[os.path.basename(path)[:-4]] = {
            "split_positions_over_5deg": sum(1 for v in spreads if v > 5),
            "max_normal_split_deg": round(max(spreads), 1),
        }
    return dict(sorted(rows.items(), key=lambda kv: -kv[1]["split_positions_over_5deg"]))


def pct(new, old):
    return round(100.0 * (new - old) / old, 2)


def counts(stats):
    keys = ("bytes", "vertices", "triangles", "primitives", "materials", "textures", "images",
            "animations", "nodes", "rigid_single_bone_weight_1", "max_normal_length_error")
    return {k: stats[k] for k in keys}


def main(argv):
    work = argv[argv.index("--work") + 1] if "--work" in argv else "/tmp/vpg-shading-pilot"
    raw = json.load(open(os.path.join(work, "raw_metrics.json")))
    measure = json.load(open(os.path.join(work, "measure.json")))
    pose_path = os.path.join(work, "pose_check.json")
    pose = json.load(open(pose_path)) if os.path.exists(pose_path) else None
    found = {(r["id"], r["label"]): r for r in measure["results"]}
    joints = measure["jointNames"]
    runs = raw["runs"]
    result = {
        "generated": "2026-12-18",
        "tool": "docs/characters/wrestler-shading-pilot/polish_wrestler.py (Blender 5.0.1)",
        "recommended_preset": raw["recommended"],
        "hit_radii": "numericHitRadii(buffer, { rootScale: 0.01 }) in cm, joint order = jointNames",
        "bind_dimensions": "rig-audit skinned bind pose [minY, maxY, height, xSpan, zSpan] in metres",
        "joint_names": joints,
        "preset_config": {p: runs[f"steve_austin/{p}"]["config"] for p in PRESETS},
        "models": {},
        "roster_normal_split_survey": normal_split_survey(),
    }
    for model in MODELS:
        original_path = os.path.join(ROOT, "assets", "characters", "models", f"{model}.glb")
        none = runs[f"{model}/none"]
        orig_measure = found[(model, "original")]
        entry = {
            "original": {
                **counts(none["before"]),
                "sha256": hashlib.sha256(open(original_path, "rb").read()).hexdigest(),
                "multi_vg": orig_measure["multi_vg"],
                "hit_radii_cm": orig_measure["hitRadiiNormalized"],
                "bind_dimensions_m": orig_measure["dimensions"],
            },
            "roundtrip_preset_none_byte_identical": none["byte_identical_to_input"],
            "json_number_style": none["json_number_style"],
            "presets": {},
        }
        for preset in PRESETS:
            run = runs[f"{model}/{preset}"]
            m = found[(model, preset)]
            before, after = run["before"], run["after"]
            radii_delta = [b - a for a, b in zip(orig_measure["hitRadiiNormalized"], m["hitRadiiNormalized"])]
            worst = max(range(len(radii_delta)), key=lambda i: abs(radii_delta[i]))
            dims_delta = [100.0 * (b - a) for a, b in zip(orig_measure["dimensions"], m["dimensions"])]
            entry["presets"][preset] = {
                **counts(after),
                "vertices_delta_pct": pct(after["vertices"], before["vertices"]),
                "triangles_delta_pct": pct(after["triangles"], before["triangles"]),
                "bytes_delta": after["bytes"] - before["bytes"],
                "multi_vg": m["multi_vg"],
                "rig_animation_material_texture_bytes_unchanged": all(
                    before[k] == after[k] for k in ("sha256_non_mesh_buffer_views", "sha256_image_bytes",
                                                    "sha256_json_without_mesh_storage")),
                "blender": run["blender"],
                "uv": uv_report(original_path, run["output"], run),
                "hit_radii_cm": m["hitRadiiNormalized"],
                "hit_radii_delta_cm": radii_delta,
                "hit_radii_max_abs_delta_cm": abs(radii_delta[worst]),
                "hit_radii_max_delta_joint": joints[worst],
                "bind_dimensions_m": m["dimensions"],
                "bind_dimensions_delta_cm": dims_delta,
                "bind_dimensions_max_abs_delta_cm": max(abs(d) for d in dims_delta),
            }
        export = os.path.join(HERE, "exports", f"{model}.glb")
        entry["export"] = {
            "path": os.path.relpath(export, ROOT),
            "preset": raw["recommended"],
            "bytes": os.path.getsize(export),
            "sha256": hashlib.sha256(open(export, "rb").read()).hexdigest(),
        }
        if pose:
            entry["animation_pose_check"] = pose[model]
        result["models"][model] = entry
    with open(os.path.join(HERE, "pilot_metrics.json"), "w") as handle:
        json.dump(result, handle, indent=1)
        handle.write("\n")
    for model in MODELS:
        rec = result["models"][model]["presets"][raw["recommended"]]
        print(model, {k: rec[k] for k in ("vertices", "triangles", "bytes_delta", "hit_radii_max_abs_delta_cm")},
              rec["uv"]["corner_uvs_positions_bones_identical_to_original"])


if __name__ == "__main__":
    main(sys.argv[1:])
