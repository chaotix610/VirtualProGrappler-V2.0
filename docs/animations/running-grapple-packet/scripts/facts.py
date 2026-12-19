"""Source tables, catalog / file-map / GLB identities, rosters, HEAD code anchors and git facts for the running-grapple
packet (read-only for the repo).

    python3 -I -B docs/animations/running-grapple-packet/scripts/facts.py <work_dir>      (writes facts.json)

* every GLB's embedded id (asset.extras.animation_file) and, for the 101 running-grapple files, both embedded ids
  (asset and animations[0].extras.file), the animation path field, keyframes and played half frames;
* the 20 families (master M = `--K` attempt, M+2 = `-1A` connect pair, M+4 = `-2A` alternate pair) with their
  nm-master-moves / nm-move-data / nm-move-timing / nm-reversal-variants rows and moves.json entries;
* decoded-content identity groups (joint samples to 0.1 mm), checked against the catalog's identical_to lists;
* reference (64) and playable (23) owners of slots 104/105, and the slot-90 throws that the 107 block branch needs;
* slot-map and player-state rows, engine-CSV / file-map presence of 11904, and HEAD code anchors (regex reads of
  src/, never executed here; the engine probe executes them).
"""
from __future__ import annotations

import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rg_common as c  # noqa: E402

SLOTS = (86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 103, 104, 105, 106, 107, 108, 109, 130, 141, 142, 145, 159, 160, 161, 162)
STATES = (1, 3, 4, 5, 6, 7, 48, 49, 80, 81, 82, 85, 86, 91, 92, 107, 108, 109, 159, 160, 161, 162)
SRC = c.REPO / "src"


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=c.REPO, capture_output=True, text=True, check=True).stdout.strip()


def text(rel: str) -> str:
    return (c.REPO / rel).read_text()


def grep_line(rel: str, pattern: str) -> list[int]:
    return [i + 1 for i, line in enumerate(text(rel).splitlines()) if re.search(pattern, line)]


def set_literal(rel: str, name: str) -> str:
    t = text(rel)
    i = t.index(name)
    j = t.index(";", i)
    return re.sub(r"\s+", " ", t[i:j + 1])


def head_code() -> dict:
    si = text("src/game/combat/strikeInput.ts")
    running = si[si.index("private running("):]
    running = running[:running.index("\n  }\n")]
    types = text("src/game/combat/types.ts")
    state_block = types[types.index("export const STATE"):types.index("} as const;")]
    state_ids = sorted({int(n) for n in re.findall(r":\s*(\d+)", state_block)})
    strike_clips = text("src/data/combat/strikeClips.ts")
    fl = text("src/game/combat/frontLockup.ts")
    col = text("src/game/combat/collision.ts")
    rev_rules = text("src/game/combat/reversalRules.ts")
    grapples = text("src/game/combat/grapples.ts")
    endings = text("src/game/combat/moveEndings.ts")
    actor_lying = sorted(int(x) for x in re.findall(r"\b(1\d{4})\b", endings[endings.index("ACTOR_LYING_FILES"):endings.index("ELEVATED_ACTOR_PERCH_FILES")]))
    whip = text("src/data/combat/whipCatches.ts")
    block = whip[whip.index("approvedThrowRecords"):whip.index("]);", whip.index("approvedThrowRecords"))]
    approved = [[int(a), int(b)] for a, b in re.findall(r"\[(\d+), (\d+)\]", block)]
    preview = text("src/ui/combat/strikePreview.ts")
    return {
        "strike_input_running_handles_A": bool(re.search(r"BUTTON\.A", running)),
        "strike_input_running_buttons": sorted(set(re.findall(r"BUTTON\.([A-Z_]+)", running))),
        "state_ids_defined": state_ids,
        "states_160_161_defined": any(s in state_ids for s in (160, 161)),
        "shared_boundary_states": set_literal("src/game/combat/locomotion.ts", "const SHARED_BOUNDARY_STATES"),
        "in_transition_cases": sorted(set(re.findall(r"case STATE\.([A-Z_]+):", text("src/game/combat/transitions.ts")))),
        "grab_target_states": set_literal("src/game/combat/frontLockup.ts", "const TARGET_STATES"),
        "grab_pelvis_cap_cm": int(re.search(r"GRAB_PELVIS_CAP = (\d+)", fl).group(1)),
        "grab_hand_radius": re.search(r"return (BODY_RADIUS \* 0\.8 \+ distance\(pelvis, hand\) / 2);", fl).group(1),
        "grab_aim_limit_deg": int(re.search(r"angleDifference\(aim, body\.yaw\)\) > (\d+)", fl).group(1)),
        "body_radius_cm": int(re.search(r"BODY_RADIUS = (\d+)", col).group(1)),
        "grapple_block_window_max_age": int(re.search(r"GRAPPLE_BLOCK_WINDOW_MAX_AGE = (\d+)", rev_rules).group(1)),
        "block_rear_contact_bypass": "contact.hold.back || !this.isInCounterWindow" in text("src/game/combat/reversals.ts"),
        "giant_substitution": re.search(r"if\(pair\.receiver\.profile\?\.weightClass===0x1000 && !move\.record\.worksOnGiant\) \{\s*move=lookup\(pair\.hold\.back\?161:159\)", grapples) is not None,
        "strike_clip_files_slots": {
            "solo": re.search(r"soloStrikeSlots:readonly number\[\]=Object\.freeze\(\[([^\]]*)\]", strike_clips).group(1),
            "mentions_104_or_105": bool(re.search(r"\b10[45]\b", strike_clips)),
        },
        "actor_lying_files": actor_lying,
        "approved_whip_throw_master_records": approved,
        "ground_placement_gate_line": grep_line("src/ui/combat/strikePreview.ts", r"moves/ground/\"\) && clip\.placement\?\.status!==\"likely\""),
        "running_strike_line": grep_line("src/game/combat/strikeInput.ts", r"private running\("),
        "whip_catch_capture_line": grep_line("src/game/combat/standingCounters.ts", r"capture\(actor: Wrestler, special: boolean\)"),
        "src_mentions_11904": bool(re.search(r"\b11904\b", "".join(p.read_text() for p in SRC.rglob("*.ts")))),
        "src_mentions_running_grapple_dir": bool(re.search(r"running-grapple", "".join(p.read_text() for p in SRC.rglob("*.ts")))),
        "on_demand_stage_comment": bool(re.search(r"Match time\s*//\s*is paused between those updates", preview)),
    }


def doc_refs() -> dict:
    out = {}
    for rel, pat in (("docs/combat/COMBAT.md", r"\*\*Running grapple\.\*\*"), ("docs/combat/COMBAT.md", r"It also stops running grapples"),
                     ("docs/combat/HFSM-BLUEPRINT.md", r"160 / 161 running grapple connect"),
                     ("docs/combat/HFSM-BLUEPRINT.md", r"A down 2 updates\|has a running grapple"),
                     ("docs/combat/HFSM-BLUEPRINT.md", r"Whip catch or running grapple\|straight into its move"),
                     ("docs/combat/REVERSALS.md", r"running and whip-catch grapples\|no lock-up"),
                     ("docs/combat/IMPLEMENTATION-DECISIONS.md", r"Pairs 66/67, 151/152 and 160/161 remain absent"),
                     ("docs/combat/CHAINED-COUNTERS-TB-SPEC.md", r"The L block of a running grapple via state 107 and slot 90")):
        out.setdefault(rel, []).append({"pattern": pat, "lines": grep_line(rel, pat)})
    return out


def moves_json() -> dict[str, dict]:
    data = c.read_json(c.REPO / "data/combat/moves.json")["moves"]
    return {m["actor_animation_id"]: m for m in data if m.get("position") == "running" and "grapple" in m.get("groups", "")}


def main() -> None:
    work = Path(sys.argv[1])
    census = c.glb_census()
    rg_paths = sorted(p for p in c.glb_index().values() if p.startswith(c.RG_DIR) or p.startswith("shared/running/running-grapple/"))
    files = {}
    for p in rg_paths:
        fid = c.path_index()[p]
        e = c.embedded_ids(p)
        cat = c.catalog_by_path().get(p) or {}
        files[str(fid)] = {"path": p, "catalog_id": cat.get("id"), "role": cat.get("role"), "embedded": e,
                           "ids_agree": e["asset"] == fid and e["animation"] == fid and e["animation_path"] == p,
                           "catalog_samples": cat.get("samples"), "catalog_played_half_frames": cat.get("played_half_frames"),
                           "decoded_samples": c.samples(fid), "content": c.content_hash(fid),
                           "catalog_identical_to": sorted(i["path"] for i in cat.get("identical_to", [])),
                           "records": [m["record"] for m in cat.get("moves", [])],
                           "category_ids": cat.get("category_ids", []), "wrestlers": len(cat.get("wrestlers", [])),
                           "placement": cat.get("placement")}
    groups = defaultdict(list)
    for fid, f in files.items():
        groups[f["content"]].append(int(fid))
    identity = [sorted(v) for v in groups.values() if len(v) > 1]
    identity.sort(key=lambda g: (-len(g), g[0]))
    # Catalog identical_to agrees with the decoded-content groups?
    cat_ok = True
    for fid, f in files.items():
        mine = sorted(files[str(o)]["path"] for o in groups[f["content"]] if str(o) != fid)
        if mine != f["catalog_identical_to"]:
            cat_ok = False
    fams = []
    mj = moves_json()
    for fam in c.families():
        row = {"master": fam["master"], "name": fam["name"]}
        for role in ("start", "connect", "alternate"):
            m = fam[role]
            rec = c.records()[m["record"]]
            var = c.variants()[m["record"]]
            row[role] = m | {
                "record_name": rec["name"], "flags": rec["flags_set"], "flags_hex": rec["flags_hex"],
                "link_slot": int(rec["link_slot"] or 0), "base_damage": int(rec["base_damage"] or 0),
                "own_spirit_gain": int(rec["own_spirit_gain"] or 0), "their_spirit_change": int(rec["their_spirit_change"] or 0),
                "pin_chance": int(rec["pin_chance"] or 0), "part_used": rec["part_used"], "part_hit": rec["part_hit"],
                "attack_with_joint": int(rec["attack_with_joint"] or 0),
                "connect_points": [int(rec["connect_point_1"] or 0), int(rec["connect_point_2"] or 0)],
                "attack_to_joint": int(rec["attack_to_joint"] or 0), "strike_reaction": int(rec["strike_reaction"] or 0),
                "reversible": int(var["reversible"]), "variant_styles": [int(var[f"style{i}"]) for i in range(6)],
                "timing": {"attacker": c.timing_of(m["record"], "attacker"), "receiver": c.timing_of(m["record"], "receiver")},
            }
        cat_ids = files[str(fam["connect"]["actor"])]["category_ids"]
        row["category"] = cat_ids[0] if cat_ids else None
        row["side"] = "front" if row["category"] == 10 else "back"
        row["slot"] = 104 if row["category"] == 10 else 105
        mv = mj.get(Path(c.glb_index()[fam["connect"]["actor"]]).name)
        row["moves_json"] = {k: mv[k] for k in ("move_id", "name", "groups", "slot_ids", "power", "actor_animation_id", "target_animation_id")} if mv else None
        fams.append(row)
    # ---- rosters
    ms, play = c.movesets(), c.playable()
    roster = {}
    for slot in (104, 105):
        ref = Counter(ms[w][slot]["master"] for w in ms if slot in ms[w])
        owners = defaultdict(list)
        for p in play:
            m = ms.get(p["moveset"], {}).get(slot)
            owners[str(m["master"]) if m else "none"].append(p["id"])
        roster[str(slot)] = {"reference_filled": sum(ref.values()), "reference_by_master": {str(k): v for k, v in sorted(ref.items())},
                             "playable_by_master": dict(sorted(owners.items()))}
    giants = sorted(p["id"] for p in play if c.wrestler_params().get(p["moveset"], {}).get("runtime_weight_class", "").startswith("giant"))
    slot90 = defaultdict(list)
    for p in play:
        m = ms.get(p["moveset"], {}).get(90)
        t = ms.get(p["moveset"], {}).get(91)
        if m:
            slot90[f"{m['master']}->{t['master'] if t else None}"].append(p["id"])
    data = {
        "base": {"head": git("rev-parse", "HEAD"), "subject": git("log", "-1", "--format=%s")},
        "census": {"glb_files": census["count"], "missing_ids": len(census["missing"]), "duplicate_ids": len(census["duplicates"])},
        "files": files,
        "running_files": len(files),
        "all_ids_agree": all(f["ids_agree"] for f in files.values()),
        "identity_groups": identity,
        "unique_contents": len(groups),
        "catalog_identical_to_matches_content": cat_ok,
        "families": fams,
        "roster": roster,
        "playable_giants": giants,
        "playable_slot90_to_91": dict(sorted(slot90.items())),
        "slots": {str(s): c.slot_rows().get(s) for s in SLOTS},
        "states": {str(s): c.states().get(s) for s in STATES},
        "engine_csv_rows": {str(f): c.engine_rows().get(f) for f in (c.ATTEMPT_FILE, 11892, 11893, 11902, 11903, *c.BLOCK_FILES, *c.COUNTER_PAIR, c.KNEEL_RISE)},
        "file_map": {str(f): c.file_map().get(f) for f in (c.ATTEMPT_FILE, 11892, 11893, 11902, 11903, *c.BLOCK_FILES, *c.COUNTER_PAIR)},
        "movement_run": [r for r in c.read_csv("nm-movement.csv") if r["category"] == "run" and r["item"] in ("run speed", "runner collision distance")],
        "head_code": head_code(),
        "doc_refs": doc_refs(),
    }
    c.write_json(work / "facts.json", data)
    print(f"facts: {len(files)} running-grapple GLBs (ids agree: {data['all_ids_agree']}), {len(fams)} families, "
          f"{data['unique_contents']} unique contents, catalog identical_to agrees: {cat_ok}")


if __name__ == "__main__":
    main()
