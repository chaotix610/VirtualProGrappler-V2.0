"""Assemble analysis.json for the pick-up (56/57) and step-over (158/159) packet.

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Reads the work files written earlier by run_all.sh: facts.json and scan.json (source facts), measure.json (free-pose
fits), the four sweep_*_out.json files (Blender BVH), engine.json (Vitest engine probe), replays.json (M10-08 CPU
replays) and layout_<sheet>.json (sheet captions). It writes one byte-stable file with no wall-clock timestamps or
absolute paths and includes the proposed_data that PICKUP-AND-STEPOVER-SPEC asks the implementation to copy.
"""
from __future__ import annotations

import statistics
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ps_common as ps  # noqa: E402
import numpy as np  # noqa: E402
from tiles import SHEETS  # noqa: E402


def wrap(a: float) -> float:
    return (a + 180) % 360 - 180


def pickup_root_travel() -> list[dict]:
    """Authored clip-local pelvis travel, before glide, placement, or wall correction."""
    rows = []
    for file in (file for actor in ps.pickup_files() for file in (actor, actor + 1)):
        pelvis = ps.clip(file)["P"][:, 0] * 100
        delta = pelvis - pelvis[0]
        rows.append({"file": file, "net_delta_cm_xyz": ps.r(delta[-1], 1),
                     "max_horizontal_excursion_cm": round(float(np.linalg.norm(delta[:, [0, 2]], axis=1).max()), 1),
                     "horizontal_path_cm": round(float(np.linalg.norm(np.diff(pelvis[:, [0, 2]], axis=0), axis=1).sum()), 1)})
    return rows


def off_perpendicular(angle: float) -> float:
    return min(abs(wrap(angle - 90)), abs(wrap(angle - 270)))


# ------------------------------------------------------------------------------------------------ BVH summaries

def track_summary(jobs: list[dict]) -> list[dict]:
    out = []
    for j in jobs:
        fr = j["frames"]
        near = [min(f[3], f[4]) for f in fr]
        out.append({"id": j["id"], "frames": len(fr),
                    "frames_with_core_contact": sum(f[0] > 0 for f in fr), "max_core_pairs": max(f[0] for f in fr),
                    "frames_with_leg_on_core": sum(f[1] > 0 for f in fr), "max_leg_on_core_pairs": max(f[1] for f in fr),
                    "max_other_pairs": max(f[2] for f in fr),
                    "nearer_hand_gap_cm": {"first": near[0], "min": min(near), "last": near[-1]}})
    return out


def grid_summary(jobs: list[dict], measure: dict) -> list[dict]:
    out = []
    for j in jobs:
        ap, form = int(j["id"][1]), j["id"].split()[1]
        rows = sorted(j["grid"], key=lambda r: (r[4], r[5], r[8], r[7], r[0], r[2], r[3]))

        def nearest(placement):
            (t, yaw) = placement
            return min(j["grid"], key=lambda r: (round((r[0] - t[0]) ** 2 + (r[2] - t[2]) ** 2, 6), abs(wrap(r[3] - yaw)), r[0], r[2]))

        def row(r):
            return {"translation_m": [r[0], r[1], r[2]], "yaw_degrees": r[3], "core_pairs": r[4], "leg_on_core_pairs": r[5],
                    "other_pairs": r[6], "mean_hand_gap_cm": r[7], "nearer_hand_gap_cm": r[8]}

        tree = measure["tree"][str(ap)][form]
        out.append({"id": j["id"], "placements": len(j["grid"]), "hold_samples": "lift 12/16, pull 5-25, stand 2/5 (long); lift 8-24, stand 2/6 (short)",
                    "best_five": [row(r) for r in rows[:5]],
                    "nearest_to_proposed": row(nearest(tree["placement"])),
                    "nearest_to_recorded": row(nearest(tree["recorded_placement"]))})
    return out


def clear_summary(jobs: list[dict], clip: str) -> dict:
    out: dict = {"clip": clip, "columns": "the target pelvis is distance_cm ahead of the mover's first pelvis and lateral_cm to its "
                 "right; angle_deg is the target's yaw against the mover's facing (90/270 = lying across the path)", "jobs": []}
    for j in jobs:
        g = j["grid"]
        row: dict = {"id": j["id"], "positions": len(g), "clear_positions": sum(r[4] == 0 for r in g)}
        if j["id"].startswith(("coarse", "pose")):
            best = min(g, key=lambda r: (r[3], r[4], r[2], r[0], r[1]))
            row["least_contact"] = {"angle_deg": best[0], "lateral_cm": best[1], "distance_cm": best[2], "triangle_pairs": best[3], "frames": best[4]}
            row["median_triangle_pairs"] = statistics.median(r[3] for r in g)
        if j["id"].startswith("fine"):
            table = []
            for d in sorted({r[2] for r in g}):
                cell = {"distance_cm": d}
                for cone, lat in ((15, 20), (15, 40), (30, 20), (30, 40)):
                    rows = [r for r in g if r[2] == d and off_perpendicular(r[0]) <= cone and abs(r[1]) <= lat]
                    cell[f"within_{cone}_deg_{lat}_cm"] = {
                        "clear": f"{sum(r[4] == 0 for r in rows)}/{len(rows)}",
                        "triangle_pairs_median_max": [statistics.median(r[3] for r in rows), max(r[3] for r in rows)],
                        "contact_frames_median_max": [statistics.median(r[4] for r in rows), max(r[4] for r in rows)]}
                table.append(cell)
            row["by_distance"] = table
        out["jobs"].append(row)
    return out


# The crossing limits PS-D10 / PS-D12 propose, and the start distance each clip is aligned to.
CROSS_DEG, CROSS_LATERAL_CM = 30, 20
START_CM = {"over": 95, "hurdle": 60}
# A lying pose is crossable when the median contact over the positions inside the limits is at most this many frames:
# 11979 brushes even the canonical lying poses for one frame at its best distance; 11980 clears them.
MAX_MEDIAN_FRAMES = {"over": 1, "hurdle": 0}


def crossable(jobs: list[dict], name: str) -> dict:
    """Per lying end code (canonical 46/47 from the fine sweeps, damage poses 20-43 from the pose sweeps)."""
    rows_by_code = {}
    for j in jobs:
        kind, code = j["id"].split()
        if kind not in ("fine", "pose"):
            continue
        rows_by_code[int(code)] = [r for r in j["grid"] if r[2] == START_CM[name] and off_perpendicular(r[0]) <= CROSS_DEG
                                   and abs(r[1]) <= CROSS_LATERAL_CM]
    out = {}
    for code in sorted(rows_by_code):
        rows = rows_by_code[code]
        frames = [r[4] for r in rows]
        out[str(code)] = {"posture": "face down" if code % 2 else "face up", "clear": f"{sum(f == 0 for f in frames)}/{len(rows)}",
                          "median_contact_frames": statistics.median(frames), "max_contact_frames": max(frames),
                          "max_triangle_pairs": max(r[3] for r in rows),
                          "crossable": statistics.median(frames) <= MAX_MEDIAN_FRAMES[name]}
    return {"start_distance_cm": START_CM[name], "max_off_perpendicular_deg": CROSS_DEG, "max_lateral_cm": CROSS_LATERAL_CM,
            "max_median_contact_frames": MAX_MEDIAN_FRAMES[name], "by_end_code": out,
            "crossable_end_codes": [int(c) for c, v in out.items() if v["crossable"]]}


# ------------------------------------------------------------------------------------------------ proposed data

def end_codes(step: str, face_down: bool) -> tuple[int, int]:
    """(actor, receiver) end codes. 0 = the handler owns the exit (a chained step or the back-hold hand-off)."""
    if step in ("lift", "pull"):
        return 0, 0
    if step == "stand":
        return 1, 4                       # 48 back to stance / 50 dazed (stun type 2)
    if step == "counter":
        return (0, 0) if face_down else (3, 1)   # back hold 81/82 via prepareLockup / 51 doubled over and 48
    return 1, (45 if face_down else 44)   # half: 48 / 49 on all fours or sitting


NEXT_STATE = {0: "handler", 1: 48, 3: 51, 4: 50, 44: 49, 45: 49}


def proposed(facts: dict, measure: dict, cross: dict) -> dict:
    clips = {c["file"]: c for c in facts["clips"]}
    endings = {e["files"][0]: e for a in measure["pickup"].values() for e in a["endings"]}
    file_map, catalog, timing, chains = [], [], [], []
    for ap_s, tree in measure["tree"].items():
        ap, face_down = int(ap_s), tree["face_down"]
        for form in ("long", "short"):
            node = tree[form]
            t, yaw = node["placement"]
            status = "likely" if ap in (1, 2) else "hypothesis"
            chains.append({"approach": ap, "form": form, "face_down": face_down, "side": ps.CHAIN[ap]["side"],
                           "steps": node["steps"], "placement": {"translation_m": t, "yaw_degrees": yaw}})
            for step, fid in node["steps"].items():
                a, r = clips[fid], clips[fid + 1]
                file_map += [{"file": fid, "clipId": a["catalog_id"]}, {"file": fid + 1, "clipId": r["catalog_id"]}]
                catalog.append({"id": a["catalog_id"], "path": a["path"], "role": "actor",
                                "pair": {"target_id": r["catalog_id"], "target_path": r["path"]}})
                catalog.append({"id": r["catalog_id"], "path": r["path"], "role": "target",
                                "pair": {"actor_id": a["catalog_id"], "actor_path": a["path"]},
                                "placement": {"translation_m": t, "yaw_degrees": yaw, "rotation_xyzw": ps.quat(yaw), "status": status}})
                codes, e = end_codes(step, face_down), endings.get(fid)
                for k, (c, who) in enumerate(((a, "actor"), (r, "receiver"))):
                    timing.append({"file": c["file"], "length": c["samples"] - 1, "endCode": codes[k],
                                   "endTurn": e[who]["fitted_end_turn_deg_engine"] if e else 0.0,
                                   "next_state": NEXT_STATE[codes[k]] if step not in ("lift", "pull") else "next step",
                                   "approach": ap, "form": form, "step": step, "role": who})
    file_map.sort(key=lambda x: x["file"])
    catalog.sort(key=lambda x: x["path"])
    timing.sort(key=lambda x: x["file"])
    assert len(file_map) == 64 and len(catalog) == 64 and len(timing) == 64
    assert len({x["file"] for x in file_map}) == 64

    return {
        "status": "proposal; nothing below is in data/ or src/ yet. Copy only after the PS decisions are approved.",
        "data/animations/animation-file-map.json": {"add": file_map},
        "data/animations/animations.json": {
            "set_role_pair_placement": catalog,
            "placement_note": "Every step of one approach and form shares one clip frame (measure.json joins), so all its receiver "
                              "files carry the same placement. Approaches 1/2 keep the 2026-11-25 values (status likely); 3/4 are new "
                              "(PS-D6, status hypothesis until re-approved)."},
        "src/data/combat/animations.ts": {
            "pickUpFallbacks": timing,
            "note": "Map<number,{length,endCode,endTurn}> like recoveryFallbacks; endTurn is already in engine yaw (measure.json "
                    "fitted_end_turn_deg_engine). length = GLB samples - 1. Paired steps can differ in length; a step ends when both "
                    "players are done (engine.json pickup.endings)."},
        "src/data/combat/pickUp.ts": {
            "PICK_UP_CHAINS": chains,
            "PICK_UP_BACK_HOLD_LOOP": {"actor": ps.BACK_HOLD[0], "receiver": ps.BACK_HOLD[1]},
            "PICK_UP_RANGE_CM": 100, "PICK_UP_MAX_FACING_DEG": 45,
            "PICK_UP_GLIDE_CM_PER_UPDATE": 9, "PICK_UP_GLIDE_UPDATES_MIN": 4, "PICK_UP_GLIDE_UPDATES_MAX": 10,
            "PICK_UP_POSE_EASE_CM": 20,
            "PICK_UP_ROLL_MAX_HEALTH": 128,
            "PICK_UP_REVERSAL_CHANCE_BY_SPIRIT": [[100, 600], [81, 500], [61, 400], [31, 300], [11, 200], [0, 100]],
            "PICK_UP_FORM": "posture.sitting (end codes 44/45) -> short, else long (20-43, 46, 47)",
            "rules": ["approach = (faceDown ? 3 : 1) + (attacker pelvis x in the target's frame < 0 ? 1 : 0) (PS-D4)",
                      "long form: R still held when the lift ends -> pull, else half (approved 2026-11-25)",
                      "after the pull (long) or the lift (short): type-11 roll if receiver health <= 128 and not (attacker Special and receiver not); "
                      "face up: success -> counter, else stand; face down: success -> stand, else counter (back hold) (PS-D4)",
                      "stand -> 48/50, counter face up -> 51/48, both with stun type 2 on 50/51 (PS-D7)",
                      "half -> 48/49; the receiver keeps the get-up countdown saved when 57 began (PS-D8)",
                      "no damage and no Spirit change from 56/57 (PS-D15)"],
        },
        "src/data/combat/stepOver.ts": {
            "STEP_OVER_FILE": ps.STEP_OVER, "RUN_HURDLE_FILE": ps.HURDLE,
            "STEP_OVER_RANGE_CM": 100, "STEP_OVER_MIN_AHEAD_CM": 60,
            "STEP_OVER_START_GAP_CM": 95, "STEP_OVER_GLIDE_UPDATES": 5,
            "STEP_OVER_POSE_EASE_CM": 20,
            "CROSSING_MAX_OFF_PERPENDICULAR_DEG": CROSS_DEG, "CROSSING_MAX_LATERAL_CM": CROSS_LATERAL_CM,
            "STEP_OVER_CROSSABLE_END_CODES": cross["over"]["crossable_end_codes"],
            "HURDLE_CROSSABLE_END_CODES": cross["hurdle"]["crossable_end_codes"],
            "CROSSABLE_NOTE": "target.lastEndCode; a lying body with lastEndCode null counts as 46 (face up) or 47 (face down)",
            "HURDLE_TRIGGER_CM": 66, "HURDLE_MIN_AHEAD_CM": 50,
            "HURDLE_POSE_EASE_CM": 30, "HURDLE_EXIT_EASE_CM": 30,
            "TARGET_MIN_GET_UP_REMAINING": {"11979": 27, "11980": 20},
            "TARGET_TIMER_RULE": "clip length + ceil(length / 12) + 1 (max mash acceleration plus entry update); never extend get-up",
        },
        "preload": {"files": sorted({x["file"] for x in file_map} | {ps.BACK_HOLD[0], ps.BACK_HOLD[1], ps.STEP_OVER, ps.HURDLE}),
                    "where": "loadStrikeClips (the step-over and hurdle with the locomotion files)"},
        "states": {
            "56": {"name": "PICK_UP_ACTOR", "parent": "Engaged.Handling", "paired": True, "shared_boundary": True, "in_transition": True},
            "57": {"name": "PICK_UP_RECEIVER", "parent": "Engaged.Handling", "paired": True, "shared_boundary": True, "in_transition": True},
            "158": {"name": "STEP_OVER", "parent": "Control.Approach", "paired": False, "in_transition": True},
            "159": {"name": "RUN_HURDLE", "parent": "Moving.Running", "paired": False, "in_transition": True},
        },
        "entry_rules": {
            "56": ["hooks.pickUp && w.control.kind === 'human' (PS-D14)",
                   "w.state === 1, no engagement, fresh R press (pad.pressed & R) that is not a held R from an earlier update",
                   "target = body.focus: available, state 49, posture.lying, not engaged, not inTransition",
                   "equal location bits on exactly ring or floor; exclude corner state 24, apron and raised locations",
                   "0 < pelvis distance < PICK_UP_RANGE_CM; within PICK_UP_MAX_FACING_DEG of current yaw after faceFocus",
                   "otherwise R falls through to the existing guard (76)"],
            "158": ["hooks.stepOver && w.control.kind === 'human' (PS-D14)",
                    "w.state === 1, fresh C-Down press with no D-pad, after the corner-climb check and before startRun (locomotion.ts)",
                    "available target in 49, lying flat, not engaged, allowed end code, equal location bits on exactly ring or floor",
                    "target's remaining get-up >= 27 updates",
                    "target forward gap >= 60, horizontal distance < STEP_OVER_RANGE_CM, |lateral| <= CROSSING_MAX_LATERAL_CM",
                    "target yaw within CROSSING_MAX_OFF_PERPENDICULAR_DEG of perpendicular to the actor's facing",
                    "the clip's path from the glided start touches no wall or post (engine.probe.ts touchesAWall)",
                    "otherwise C-Down starts the run as today"],
            "159": ["hooks.stepOver && w.control.kind === 'human' (PS-D14)",
                    "w.state === 3, voluntary run (!(run.bits & 0x20)), not ducking, run.corner === null",
                    "at the update where the runner stop (pelvis <= HURDLE_TRIGGER_CM from a body) would fire",
                    "that body: available, state 49, lying flat, allowed end code, not engaged, equal location bits on exactly ring or floor",
                    "its remaining get-up >= 20 updates",
                    "forward gap >= 50, within CROSSING_MAX_OFF_PERPENDICULAR_DEG and |lateral| <= CROSSING_MAX_LATERAL_CM",
                    "the clip's path touches no wall or post",
                    "otherwise the runner stops at the body as today (setState 1)"],
        },
        "hooks": {"pickUp": "default false; human only", "stepOver": "default false; human only (covers 158 and 159)",
                  "m10_08_rig": "keeps hooks { matRoll: true } only, so M10-08 replays are unchanged"},
    }


# ------------------------------------------------------------------------------------------------ main

def main() -> None:
    work, out = Path(sys.argv[1]), Path(sys.argv[2])
    rd = lambda name: ps.read_json(work / name)  # noqa: E731
    facts, scan, measure = rd("facts.json"), rd("scan.json"), rd("measure.json")
    engine, replays = rd("engine.json"), rd("replays.json")
    sweeps = {n: rd(f"sweep_{n}_out.json") for n in ("track", "grid", "over", "hurdle")}
    cross = {n: crossable(sweeps[n]["jobs"], n) for n in ("over", "hurdle")}
    versions = sorted({s["blender"] for s in sweeps.values()})
    assert versions == ["5.0.1"], versions

    sheets = []
    for name in SHEETS:
        lay = rd(f"layout_{name}.json")
        sheets.append({"file": f"screenshots/{name}.jpg", "title": lay["title"], "legend": lay["legend"],
                       "tiles": sum(len(r["cells"]) for r in lay["rows"]),
                       "rows": [{"note": r["note"], "captions": [c["caption"] for c in r["cells"]]} for r in lay["rows"]]})

    analysis = {
        "packet": "docs/animations/pickup-stepover-packet",
        "spec": "docs/combat/PICKUP-AND-STEPOVER-SPEC.md",
        "generated_by": "docs/animations/pickup-stepover-packet/scripts/run_all.sh",
        "tools": {"blender": versions[0], "blender_mode": "headless, --factory-startup, no MCP socket",
                  "engine_probe": "Vitest, scripts/engine.probe.ts with scripts/vitest.probe.config.mts (read-only)",
                  "replays": "tests/combat/cpuIntegration.test.ts copied into a temporary dir with a read-only per-update hook"},
        "conventions": {"units": "metres in clips and catalog placements, cm in the engine and every *_cm field; 30 updates/s",
                        "axes": "+Y up, a clip faces +Z; engine yaw is geometry.ts rotate(); CSV end_turn has the opposite sign",
                        "placement": "receiver root = actor root + rotate(translation, actorYaw), yaw = actorYaw + yaw_degrees",
                        "tags": "facts = Confirmed (source tables and HEAD code); measure/bvh/engine/replays = Measured; proposed_data = VPG design"},
        "confirmed": {"facts": facts, "scan": scan},
        "measured": {
            "free_poses": measure,
            "pickup_root_travel": pickup_root_travel(),
            "bvh": {"track": track_summary(sweeps["track"]["jobs"]), "hold_grid": grid_summary(sweeps["grid"]["jobs"], measure),
                    "step_over_158": clear_summary(sweeps["over"]["jobs"], "11979"),
                    "hurdle_159": clear_summary(sweeps["hurdle"]["jobs"], "11980"),
                    "crossable_poses": {"step_over_158": cross["over"], "hurdle_159": cross["hurdle"]}},
            "engine": engine,
            "m10_08_replays": replays,
        },
        "sheets": sheets,
        "proposed_data": proposed(facts, measure, cross),
    }
    ps.write_json(out, analysis)
    print(f"analysis: {out.name}, {len(sheets)} sheets, {len(analysis['proposed_data']['data/animations/animation-file-map.json']['add'])} file-map rows")


if __name__ == "__main__":
    main()
