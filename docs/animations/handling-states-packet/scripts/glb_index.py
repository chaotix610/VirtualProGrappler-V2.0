"""Identity index of every animation GLB (JSON chunk only; no binary decoded, nothing written to assets).

    python3 -I docs/animations/handling-states-packet/scripts/glb_index.py <out_dir>

For each of the 5,789 GLBs under assets/animations it records the embedded file id (asset.extras.animation_file or
the animation's extras.file), the animation name, the repository path, the sample count and whether the catalog
(data/animations/animations.json) and the runtime file map (data/animations/animation-file-map.json) know it.
Writes glb_index.json in out_dir; the other packet scripts read it instead of re-walking the tree.
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
ANIM = REPO / "assets" / "animations"


def glb_json(path: Path) -> dict:
    with open(path, "rb") as fh:
        head = fh.read(20)
        n = struct.unpack("<I", head[12:16])[0]
        return json.loads(fh.read(n))


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    catalog = json.loads((REPO / "data/animations/animations.json").read_text())["animations"]
    by_path = {a["path"]: a for a in catalog}
    file_map = {e["file"]: e["clipId"] for e in json.loads((REPO / "data/animations/animation-file-map.json").read_text())["animations"]}
    rows = []
    for p in sorted(ANIM.rglob("*.glb")):
        g = glb_json(p)
        anim = (g.get("animations") or [{}])[0]
        ex = g.get("asset", {}).get("extras") or {}
        aex = anim.get("extras") or {}
        fid = ex.get("animation_file", aex.get("file"))
        rel = str(p.relative_to(ANIM))
        cat = by_path.get(rel)
        # Sample count from the first sampler input accessor.
        samples = None
        if anim.get("samplers"):
            samples = g["accessors"][anim["samplers"][0]["input"]]["count"]
        rows.append({"file": fid, "path": rel, "name": anim.get("name"), "samples": samples,
                     "catalog_id": cat["id"] if cat else None, "catalog_name": cat["name"] if cat else None,
                     "file_map": file_map.get(fid) if fid is not None else None})
    ids = [r["file"] for r in rows if r["file"] is not None]
    dup = sorted({i for i in ids if ids.count(i) > 1}) if len(ids) != len(set(ids)) else []
    result = {"glbs": len(rows), "with_file_id": len(ids), "distinct_file_ids": len(set(ids)),
              "duplicate_file_ids": dup[:50], "in_catalog": sum(r["catalog_id"] is not None for r in rows),
              "in_file_map": sum(r["file_map"] is not None for r in rows), "rows": rows}
    (out / "glb_index.json").write_text(json.dumps(result))
    print(f"index: {len(rows)} GLBs, {len(set(ids))} distinct file ids, {result['in_catalog']} in catalog, "
          f"{result['in_file_map']} in the runtime file map, {len(dup)} duplicated ids")


if __name__ == "__main__":
    main()
