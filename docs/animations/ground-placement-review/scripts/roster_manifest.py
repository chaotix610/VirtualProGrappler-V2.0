"""Write ../roster/manifest.json: the roster spot check's catalog changes (decision log §35), from
../roster/roster_inventory.json and ../roster/continuations.json. apply_placements.py writes them into the catalog.
    python3 docs/animations/ground-placement-review/scripts/roster_manifest.py

- Every unreviewed roster ground-move receiver gets its category placement (decision 1, approved 2026-11-24 for the
  roster after a spot check; the spot check passed, see ground-placement-review.md#roster-spot-check). All eight shared
  reversals were already in the reviewed set.
- Every unreviewed continuation receiver gets the placement decision 2's rule derives from its part 1 (end turns
  roster_continuations.mjs; no part-1 end turn at the handoff since decision log §36).
"""
import json, math, pathlib, subprocess

here = pathlib.Path(__file__).resolve().parent
roster = here.parent / "roster"
inv = json.loads((roster / "roster_inventory.json").read_text())
conts = {c["record"]: c for c in json.loads((roster / "continuations.json").read_text())}
review = json.loads((here.parent / "manifest.json").read_text())
# Placements before the spot check: the catalog at 95b3ae3b, which none of these files had changed since.
BASE = "95b3ae3b"
before = {a["path"]: a.get("placement") for a in json.loads(subprocess.run(
    ["git", "show", f"{BASE}:data/animations/animations.json"], cwd=here, capture_output=True, text=True, check=True).stdout)["animations"]}
prev = lambda repo_path: before.get(repo_path.removeprefix("assets/animations/"))
reviewed_loops = {f["path"] for e in review["entries"] if e["id"] == "continuation-reanchor" for f in e["files"]}
CATEGORY = {"up_head": (0, 1.0, 0), "down_head": (0, 1.3, 180), "up_feet": (0, 1.5, 180), "down_feet": (0, 1.4, 0),
            "sit_head": (0, 0.9, 0), "sit_feet": (0.2, 0.6, 180), "kneel_head": (-0.2, 1.2, 180), "kneel_feet": (0, 1.0, 0)}
# Decision log §36 settled the end-turn question (no part-1 turn at a continuation handoff), so no continuation is held
# back any more; Ultimate Punching's (2113 -> 2114) is placed like the rest.
OPEN = {}


def placement(x, z, yaw):
    yaw = float(yaw % 360)
    h = math.radians(yaw) / 2
    return {"translation_m": [round(x, 2) + 0.0, 0.0, round(z, 2) + 0.0], "yaw_degrees": yaw,
            "rotation_xyzw": [0, round(math.sin(h), 6) + 0.0, 0, round(math.cos(h), 6) + 0.0], "status": "hypothesis"}


moves, continuations, open_items = [], [], []
for r in inv["records"]:
    if r["reviewed"]:
        continue
    assert r["role"] != "reversal", "all shared reversals were reviewed"
    x, z, yaw = CATEGORY[r["category"]]
    moves.append({"file": r["receiver"]["file"], "id": r["receiver"]["id"], "path": r["receiver"]["path"], "record": r["record"],
                  "name": r["name"], "slots": r["slots"], "category": r["category"], "users": len(r["users"]),
                  "previous": prev(r["receiver"]["path"]), "proposed": placement(x, z, yaw)})
    c = r["continuation"]
    if not c:
        continue
    if r["record"] in OPEN:
        open_items.append({"file": c["receiver"]["file"], "path": c["receiver"]["path"], "record": c["record"], "continues": r["record"],
                           "name": r["name"], "reason": OPEN[r["record"]], "kept": c["receiver"]["placement"]})
        continue
    d = conts[r["record"]]["derivedContinuationPlacement"]
    new = placement(d["translation_m"][0], d["translation_m"][2], d["yaw_degrees"])
    if c["receiver"]["path"] in reviewed_loops:
        assert c["receiver"]["placement"] == new, c["receiver"]["path"]
        continue  # a loop shared with a reviewed move already carries the same value
    continuations.append({"file": c["receiver"]["file"], "id": c["receiver"]["id"], "path": c["receiver"]["path"], "record": c["record"],
                          "continues": r["record"], "name": r["name"], "previous": prev(c["receiver"]["path"]), "proposed": new,
                          "pose_jump_with_rule_cm": conts[r["record"]]["rulePoseJumpCm"]})
out = {
    "packet": "ground placement review: roster spot check",
    "reviewed": "2026-11-24",
    "previous_from": f"data/animations/animations.json at {BASE}",
    "status": "decision 1 approved the category placements roster-wide after a spot check and decision 2 the derived continuation placements (decision log §32); the spot check passed (§35); the end-turn rule (§36) released Ultimate Punching's continuation. VPG stand-ins (UNVERIFIED in code), status hypothesis.",
    "evidence": "docs/animations/ground-placement-review.md#roster-spot-check",
    "entries": [
        {"id": "roster-category-placements", "approved": True, "decision": 1, "kind": "placement",
         "change": "Set each listed ground-move receiver's catalog placement to its category placement (status hypothesis, no raw).",
         "files": sorted(moves, key=lambda f: (f["category"], f["slots"][0], f["record"]))},
        {"id": "roster-continuation-placements", "approved": True, "decision": 2, "kind": "placement",
         "change": "Set each listed continuation receiver's catalog placement to the value decision 2's rule derives from its part 1's category placement (no part-1 end turn at the handoff, decision log §36).",
         "files": sorted(continuations, key=lambda f: f["continues"])},
        {"id": "roster-open", "approved": False, "kind": "unchanged", "files": open_items},
    ],
}
(roster / "manifest.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print("moves", len(moves), "continuations", len(continuations), "open", len(open_items))
