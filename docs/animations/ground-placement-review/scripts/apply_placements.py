"""Write the approved ground placements onto their target catalog entries only (decisions 1 and 2, approved 2026-11-24).

Reads ../manifest.json: the 26 preview ground-move receivers get their category placement (the reversals the inverse);
the 12 continuation receivers get the placement derived from their part 1 (status 'hypothesis': the catalog schema has
no 'derived' status, and both rest on the reviewed category fits). Fitted values carry no `raw`; the catalog's assumed
raw 0/0 is dropped with its status. The catalog is re-serialised exactly as stored (indent 2, UTF-8, no trailing
newline), so only these entries change. Re-running is a no-op.
Since the roster spot check (decision log §35) it also applies ../roster/manifest.json's approved entries: the rest of
the roster's ground-move receivers (category placements) and continuation receivers (derived placements).
    python3 docs/animations/ground-placement-review/scripts/apply_placements.py
"""
import json, math, pathlib

here = pathlib.Path(__file__).resolve().parent
root = here.parents[3]
path = root / "data/animations/animations.json"
text = path.read_text(encoding="utf-8")
catalog = json.loads(text)
assert json.dumps(catalog, indent=2, ensure_ascii=False) == text, "catalog no longer round-trips; edit by hand"
by_path = {a["path"]: a for a in catalog["animations"]}
manifest = json.loads((here.parent / "manifest.json").read_text())
entries = {e["id"]: e for e in manifest["entries"]}
assert entries["ground-category-placements"]["approved"] and entries["continuation-reanchor"]["approved"]


def num(v):
    return 0 if v == 0 else float(v)


def placement(p):
    yaw = float(p["yaw_degrees"]) % 360
    half = math.radians(yaw) / 2
    return {"translation_m": [num(round(v, 2)) for v in p["translation_m"]], "yaw_degrees": yaw,
            "rotation_xyzw": [0, num(round(math.sin(half), 6)), 0, num(round(math.cos(half), 6))], "status": "hypothesis"}


changes = [(f["path"], placement(f["proposed"])) for f in entries["ground-category-placements"]["files"]]
changes += [(f["path"], placement(f["proposed_with_rule"])) for f in entries["continuation-reanchor"]["files"]]
# Roster spot check (decision log §35): the rest of the roster's ground-move and continuation receivers.
roster = here.parent / "roster/manifest.json"
if roster.exists():
    for e in json.loads(roster.read_text())["entries"]:
        if e["approved"]:
            changes += [(f["path"], placement(f["proposed"])) for f in e["files"]]
seen, changed = {}, 0
for repo_path, new in changes:
    rel = repo_path.removeprefix("assets/animations/")
    entry = by_path[rel]
    assert entry["role"] == "target" and "pair" in entry, rel
    if rel in seen:
        assert seen[rel] == new, f"{rel} would get two placements"
        continue
    seen[rel] = new
    if entry.get("placement") == new:
        continue
    rebuilt = {}
    for key, value in entry.items():
        if key == "placement":
            continue
        rebuilt[key] = value
        if key == "pair":
            rebuilt["placement"] = new
    entry.clear(); entry.update(rebuilt)
    changed += 1
path.write_text(json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"placements: {len(seen)} files, {changed} changed")
