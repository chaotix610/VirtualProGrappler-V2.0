"""Write ../manifest.json: the proposed catalog and engine changes of the ground placement review, from
../inventory.json, ../mesh_results.json and ../continuations.json. Approved and applied 2026-11-24 (apply_placements.py writes the catalog part).
    python3 docs/animations/ground-placement-review/scripts/manifest.py
"""
import json, math, pathlib

here = pathlib.Path(__file__).resolve().parent
review = here.parent
inv = json.loads((review / "inventory.json").read_text())
mesh = json.loads((review / "mesh_results.json").read_text())
cont = json.loads((review / "continuations.json").read_text())
shared = json.loads((review / "shared_placements.json").read_text())
recs = {f"R{r['record']}": r for r in inv["records"]}

def quat(yaw):
    h = math.radians(yaw) / 2
    return [0, round(math.sin(h), 6) + 0.0, 0, round(math.cos(h), 6) + 0.0]

def placement(p, status="hypothesis"):
    return {"translation_m": [round(v, 2) + 0.0 for v in p["translation_m"]], "yaw_degrees": float(p["yaw_degrees"] % 360),
            "rotation_xyzw": quat(p["yaw_degrees"] % 360), "status": status}

files = []
for key, m in mesh["records"].items():
    r = recs[key]
    files.append({"file": r["receiver"]["file"], "id": r["receiver"]["id"], "path": r["receiver"]["path"],
                  "record": r["record"], "name": r["name"], "slot": r["slot"], "category": m["category"], "role": m["role"],
                  "current": r["receiver"]["placement"], "proposed": placement(m["placement"])})
conts = []
for c in cont:
    if c["group"] != "ground":
        continue
    r = recs[f"R{c['record']}"]["continuation"]
    conts.append({"file": r["receiver"]["file"], "id": r["receiver"]["id"], "path": r["receiver"]["path"], "record": r["record"],
                  "continues": c["record"], "current": r["receiver"]["placement"],
                  "proposed_with_rule": placement(c["derivedContinuationPlacement"], "derived"),
                  "pose_jump_with_rule_cm": c["rulePoseJumpCm"], "actor_jump_engine_now_cm": c["actorJumpEngineNow"]})
out = {
    "packet": "ground placement review (package G, part 2)",
    "reviewed": "2026-11-24",
    "status": "all seven decisions approved 2026-11-24 (decision log §32) and integrated the same day; entries are VPG stand-ins (UNVERIFIED in code), not recovered source rules.",
    "evidence": "docs/animations/ground-placement-review.md",
    "entries": [
        {"id": "ground-category-placements", "approval_required": True, "decision": 1, "approved": True, "kind": "placement",
         "change": "Set each listed receiver file's catalog placement (data/animations/animations.json) to its category placement; status 'hypothesis', no raw (raw is reserved for recovered source values; the current raw 0/0 is removed with the assumed status).",
         "categories": mesh["categories"], "files": sorted(files, key=lambda f: (f["category"], f["slot"], f["record"])),
         "rule_status": "hypothesis: mesh review; the per-category structure follows from 70 choosing the move after the pair is placed"},
        {"id": "continuation-reanchor", "approval_required": True, "decision": 2, "approved": True, "kind": "engine rule + placement",
         "change": "At every continuation start (72/73, 74/75, 68/69 after a move), re-anchor each member's base so his first continuation pelvis (x, z) lands on his last part-1 pelvis, keeping his yaw (src/game/combat/mat.ts commitSubmission/commitPin). Set the listed continuation receivers' placements to the derived values.",
         "files": conts, "rule_status": "VPG design proposal (engine-wide); evidence in continuations.json"},
        {"id": "ground-setup-12168", "approval_required": True, "decision": 3, "approved": True, "kind": "selector",
         "change": "groundSetup(actor, receiver, atHead): actor playback 12168 (going-down-on-one-knee-12168, engine-CSV 15 updates, not looping, no root motion); receiver keeps his lying loop. Over the 15 updates code motion moves the actor (not the receiver) linearly to the inverse of the category placement relative to the receiver and turns him to its yaw; 70 then holds the last pose until a pick, C-Left or a reversal.",
         "evidence": "12168 first frame 14.5 cm mean from stance 11737; last frame 3.5 cm from the bent pose (12358 frame 0), no root travel; nm-player-states.csv lists 'Going down on one knee' as state 54's sample animation.",
         "rule_status": "VPG stand-in (UNVERIFIED): no source setup motion is traced"},
        {"id": "rollover", "approval_required": True, "decision": 5, "kind": "placement + selector", "approved": True,
         "change": "rollover(actor, receiver): from 70, keep the attacker at his category spot; actor/receiver playbacks from shared_placements.json rollover pairs (direction by the opponent's posture; approach 3 at the feet, 1/2/4 at the head by the match RNG), placement = the current category placement, receiver end turn 180 deg, clocks = baked lengths (32/24), UNVERIFIED; then the existing release.",
         "pairs": shared["rollover"]["pairs"]},
        {"id": "pin-cover", "approval_required": True, "decision": 6, "kind": "placement", "approved": True,
         "change": "Record the four approach placements on the pin-cover receiver files (steps 1-4 share them), status hypothesis; step 3 = kick-out, step 4 = other releases; approach selector deferred to milestone 9 (dives).",
         "approaches": shared["pin_cover"]["approaches"]},
        {"id": "pick-up-step-1", "approval_required": True, "decision": 7, "kind": "placement + selector", "approved": True,
         "change": "Record the four pick-up step-1 placements (steps 1-3 share them) and the approach rule (posture x the side the opponent's head is on) for state 56's integration; steps 4-5 need their own handoff review.",
         "approaches": shared["pick_up"]["approaches"]},
    ],
}
(review / "manifest.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print("files", len(files), "continuations", len(conts))
