"""Source rows, catalog gaps, git history and VPG code anchors for the pick-up and step-over packet (read-only).

    python3 -I -B facts.py <work_dir>

Writes facts.json. Everything here is read from files in the repository or from `git` (no network): the No Mercy
reference CSVs, the animation catalog and file map, the combat docs, the current TypeScript sources, and the commits
that once integrated the pick-up.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ps_common as ps  # noqa: E402

REPO = ps.REPO
STATE_IDS = (1, 3, 48, 49, 50, 51, 56, 57, 58, 59, 64, 65, 76, 81, 82, 95, 96, 158, 159)
STATE_COLUMNS = ("label", "role", "accepts_input", "entered_from", "leaves_to", "tag", "chance_types_rolled",
                 "static_setter_targets", "sample_animations", "notes")
OLD_INTEGRATION = "6f598aa8"
DROPPING_MERGE = "6d934a0f"
OLD_FILES = ("src/game/combat/pickUp.ts", "src/game/combat/matSelection.ts", "src/data/combat/ground.ts",
             "tests/combat/pickUp.test.ts", "src/game/combat/reversalRules.ts", "src/ui/combat/strikePreview.ts")


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=REPO, capture_output=True, text=True).stdout


def text(path: str) -> str:
    return (REPO / path).read_text()


def lines(path: str, pattern: str) -> list[dict]:
    """Every line of a doc that matches, with its line number (the quotes the spec cites)."""
    rx = re.compile(pattern)
    return [{"line": i, "text": t.strip()} for i, t in enumerate(text(path).splitlines(), 1) if rx.search(t)]


def mentions(path: str, file: int) -> bool:
    return re.search(rf"(?<![0-9]){file}(?![0-9])", text(path)) is not None


def clip_status(fid: int) -> dict:
    path = ps.glb_index()[fid]
    entry = ps.catalog_by_path().get(path)
    head = ps.glb_json_head(ps.ANIM / path)
    return {
        "file": fid, "path": path, "samples": ps.samples(fid),
        "embedded_ids": [head["asset"]["extras"]["animation_file"], head["animations"][0]["extras"]["file"]],
        "catalog_id": entry["id"] if entry else None, "catalog_role": entry.get("role") if entry else None,
        "catalog_pair": entry.get("pair") if entry else None, "catalog_placement": entry.get("placement") if entry else None,
        "file_map": ps.file_map().get(fid), "engine_row": fid in ps.engine(),
        "timing_fallback_in_animations_ts": mentions("src/data/combat/animations.ts", fid),
        "named_in_src_data_combat": any(mentions(str(p.relative_to(REPO)), fid) for p in sorted((REPO / "src/data/combat").glob("*.ts"))),
    }


def code_facts() -> dict:
    loco, trans, inp = text("src/game/combat/locomotion.ts"), text("src/game/combat/transitions.ts"), text("src/game/combat/strikeInput.ts")
    types, cpu, preview = text("src/game/combat/types.ts"), text("tests/combat/cpuIntegration.test.ts"), text("src/ui/combat/strikePreview.ts")
    shared = re.search(r"SHARED_BOUNDARY_STATES = new Set\(\[(.*?)\]\)", loco, re.S).group(1)
    standing = re.search(r"private standing\(w:Wrestler,match:Match\):boolean \{(.*?)\n  \}", inp, re.S).group(1)
    return {
        "shared_boundary_states": " ".join(shared.split()),
        "shared_boundary_has_56_57": bool(re.search(r"(?<![0-9])5[67](?![0-9])", shared)),
        "in_transition_cases": re.findall(r"case STATE\.([A-Z_]+):", trans),
        "state_names_for_56_57_158_159": [m for m in re.findall(r"([A-Z_]+): (56|57|158|159)\b", types)],
        "standing_input_order": [l.strip() for l in standing.strip().splitlines()],
        "runner_stops_at_lying_body": "else if(others.some(other=>distance(b.pelvis,other.body!.pelvis)<=66))match.setState(w,1);" in loco,
        "ducking_skips_body_push": "if (!ducking) {" in loco and "const ducking = w.state === STATE.RUNNING && w.step === RUN_DUCK_STEP;" in loco,
        "start_run_on_fresh_c_down": "if (w.pad.pressed & BUTTON.C_DOWN && this.startRun(w, match)) {" in loco,
        "stop_run_on_fresh_dpad_or_c_down": "(w.pad.pressed & (DPAD | BUTTON.C_DOWN))" in loco,
        "ground_grapple_range": int(re.search(r"GROUND_GRAPPLE_RANGE\s*=\s*(\d+)", text("src/game/combat/matRules.ts")).group(1)),
        "cpu_forbidden_leaves": re.search(r"const FORBIDDEN_LEAVES = new Set\(\[(.*?)\]\)", cpu).group(1),
        "m10_08_rig_hooks": re.search(r"createCpuMatchRig\(\{ seed, writers, humanScript, hooks: (\{[^}]*\}) \}\)", cpu).group(1),
        "mat_roll_hook_is_human_only": 'if (!hooks.matRoll || w.control.kind !== "human") return 79;' in preview,
        "pick_up_on_head": [f for f in OLD_FILES if (REPO / f).exists() and "pickUp" in text(f)],
    }


def git_facts() -> dict:
    out = {"old_integration_commit": git("log", "-1", "--format=%H %ad %s", "--date=short", OLD_INTEGRATION).strip(),
           "old_integration_is_ancestor_of_head": subprocess.run(["git", "merge-base", "--is-ancestor", OLD_INTEGRATION, "HEAD"], cwd=REPO).returncode == 0,
           "dropping_merge": git("log", "-1", "--format=%H %ad %s", "--date=short", DROPPING_MERGE).strip(),
           "files": {}}
    for f in OLD_FILES:
        old = git("show", f"{OLD_INTEGRATION}:{f}")
        out["files"][f] = {"pick_up_lines_then": sum("pickUp" in l or "PickUp" in l or "PICK_UP" in l for l in old.splitlines()),
                           "pick_up_lines_at_head": sum("pickUp" in l or "PickUp" in l or "PICK_UP" in l for l in text(f).splitlines()) if (REPO / f).exists() else None,
                           "exists_at_head": (REPO / f).exists()}
    # Which parent of the merge still had pickUp.ts, and whether the merge result kept it.
    parents = git("log", "-1", "--format=%P", DROPPING_MERGE).split()
    out["dropping_merge_parents"] = [{"commit": p[:8], "has_pickUp_ts": bool(git("ls-tree", p, "src/game/combat/pickUp.ts").strip())} for p in parents]
    out["dropping_merge_has_pickUp_ts"] = bool(git("ls-tree", DROPPING_MERGE, "src/game/combat/pickUp.ts").strip())
    return out


def main() -> None:
    work = Path(sys.argv[1])
    states = {sid: {c: ps.states()[sid][c] for c in STATE_COLUMNS} for sid in STATE_IDS}
    code12 = [{"file": int(r["anim_id"]), "name": r["anvil_name"], "length": int(r["length_updates"]), "used_by": r["used_by"]}
              for r in ps.read_csv("nm-engine-animations.csv") if r["end_code"] == "12"]
    tree = ps.pickup_files()
    files = sorted({f + o for f in tree for o in (0, 1)})
    tree_clips = [clip_status(f) for f in files]
    clips = tree_clips + [clip_status(f) for f in (11951, 11952, 16107, ps.STEP_OVER, ps.HURDLE)]
    gaps = {
        "tree_files": len(files),
        "with_catalog_entry": sum(c["catalog_id"] is not None for c in tree_clips),
        "with_role": sum(c["catalog_role"] is not None for c in tree_clips),
        "with_pair": sum(c["catalog_pair"] is not None for c in tree_clips),
        "with_placement": sum(c["catalog_placement"] is not None for c in tree_clips),
        "with_file_map": sum(c["file_map"] is not None for c in tree_clips),
        "with_engine_row": sum(c["engine_row"] for c in tree_clips),
        "with_timing_fallback": sum(c["timing_fallback_in_animations_ts"] for c in tree_clips),
        "embedded_ids_match": all(c["embedded_ids"] == [c["file"], c["file"]] for c in clips),
    }
    data = {
        "states": {str(k): v for k, v in states.items()},
        "engine_rows": {str(f): ps.engine()[f] for f in (ps.STEP_OVER, ps.HURDLE)},
        "engine_selector_or_name_hits": [r for r in ps.engine().values()
            if re.search(r"\b(?:56|57|158|159)\b", r["used_by"])
            or re.search(r"\bpick(?:ing|ed)?[ -]?up\b|\bstepp?ing over\b|\brunning up to\b", r["anvil_name"], re.I)],
        "end_code_12_clips": code12,
        "clips": clips, "pickup_catalog_gaps": gaps,
        "docs": {
            "HFSM-BLUEPRINT.md": lines("docs/combat/HFSM-BLUEPRINT.md", r"158|159 running|pick up \(56\)|56 / 57 pick-up|pick-up reversal"),
            "MOVEMENT.md": lines("docs/combat/MOVEMENT.md", r"158|159|downed wrestler"),
            "REVERSALS.md": lines("docs/combat/REVERSALS.md", r"\|11\|Spirit|pick-up reversal"),
        },
        "code": code_facts(), "git": git_facts(),
    }
    ps.write_json(work / "facts.json", data)
    print(f"facts: {gaps['tree_files']} tree files, {gaps['with_file_map']} in the file map, {gaps['with_placement']} with a placement, "
          f"{gaps['with_engine_row']} engine rows; end code 12 on {len(code12)} clips; old pick-up at {OLD_INTEGRATION} "
          f"(ancestor: {data['git']['old_integration_is_ancestor_of_head']}, at HEAD: {bool(data['code']['pick_up_on_head'])})")


if __name__ == "__main__":
    main()
