"""Write reviewed placements (placements.json, decision == "repair") onto their target catalog entries only.

Visually inferred values carry no `raw`: raw is reserved for recovered source values. The catalog is
re-serialised exactly as stored (indent 2, UTF-8, no trailing newline), so only these entries change.
"""
import json, math, pathlib

root = pathlib.Path(__file__).resolve().parents[4]
path = root / "data/animations/animations.json"
text = path.read_text(encoding="utf-8")
catalog = json.loads(text)
assert json.dumps(catalog, indent=2, ensure_ascii=False) == text, "catalog no longer round-trips; edit by hand"
by_id = {a["id"]: a for a in catalog["animations"]}
review = json.loads((pathlib.Path(__file__).resolve().parents[1] / "placements.json").read_text())


def num(v):
    return 0 if v == 0 else float(v)


for d in review["entries"]:
    entry = by_id[d["id"]]
    assert entry["role"] == "target", d["id"]
    if d["decision"] != "repair":
        assert "placement" not in entry, d["id"]
        continue
    yaw = float(d["yaw_degrees"])
    half = math.radians(yaw) / 2
    placement = {
        "translation_m": [num(v) for v in d["translation_m"]],
        "yaw_degrees": yaw,
        "rotation_xyzw": [0, round(math.sin(half), 6), 0, round(math.cos(half), 6)],
        "status": d["status"],
    }
    if "placement" in entry:  # applied by an earlier pass; it must match the reviewed decision exactly
        assert entry["placement"] == placement, d["id"]
        continue
    rebuilt = {}
    for key, value in entry.items():  # place it straight after `pair`, as on existing entries
        rebuilt[key] = value
        if key == "pair":
            rebuilt["placement"] = placement
    entry.clear(); entry.update(rebuilt)
path.write_text(json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8")
