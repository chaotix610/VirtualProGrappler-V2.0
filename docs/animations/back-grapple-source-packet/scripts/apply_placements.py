"""Write the approved back-counter placements onto their target catalog entries only.

Generates ../placements.json from ../analysis_results.json (back_counter_fits), then applies it. Fitted values
carry no `raw`: raw is reserved for recovered source values. The catalog is re-serialised exactly as stored
(indent 2, UTF-8, no trailing newline), so only these entries change. Re-running is a no-op.
    python3 docs/animations/back-grapple-source-packet/scripts/apply_placements.py
"""
import json, math, pathlib

here = pathlib.Path(__file__).resolve().parent
root = here.parents[3]
path = root / "data/animations/animations.json"
text = path.read_text(encoding="utf-8")
catalog = json.loads(text)
assert json.dumps(catalog, indent=2, ensure_ascii=False) == text, "catalog no longer round-trips; edit by hand"
by_path = {a["path"]: a for a in catalog["animations"]}
fits = json.loads((here.parent / "analysis_results.json").read_text())["back_counter_fits"]
ident = {i["file"]: i["path"] for i in json.loads((here.parent / "analysis_results.json").read_text())["identities"] if i.get("path")}

def num(v):
    return 0 if v == 0 else float(v)

entries = []
for f in fits:
    rel = ident[f["receiver"]].removeprefix("assets/animations/")
    t = f["fitted_placement"]["translation"]
    entries.append({"file": f["receiver"], "id": by_path[rel]["id"], "translation_m": [num(round(v / 100, 2)) for v in t],
                    "yaw_degrees": float(f["fitted_placement"]["yaw"]), "status": "hypothesis",
                    "fit_mean_cm": f["fitted_placement"]["mean"]})
(here.parent / "placements.json").write_text(json.dumps({"approved": "2026-11-24", "source": "analysis_results.json back_counter_fits",
    "frame": "receiver (the grabber, behind) relative to the counter actor (the defender)", "entries": entries}, indent=1) + "\n")

for d in entries:
    entry = by_path[ident[d["file"]].removeprefix("assets/animations/")]
    assert entry["role"] == "target", d["id"]
    half = math.radians(d["yaw_degrees"]) / 2
    placement = {"translation_m": d["translation_m"], "yaw_degrees": d["yaw_degrees"],
                 "rotation_xyzw": [0, round(math.sin(half), 6), 0, round(math.cos(half), 6)], "status": d["status"]}
    if "placement" in entry:
        assert entry["placement"] == placement, d["id"]
        continue
    rebuilt = {}
    for key, value in entry.items():  # straight after `pair`, as on existing entries
        rebuilt[key] = value
        if key == "pair":
            rebuilt["placement"] = placement
    assert "placement" in rebuilt, f"{d['id']} has no pair"
    entry.clear(); entry.update(rebuilt)
path.write_text(json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8")
print("applied", len(entries))
