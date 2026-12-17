"""Render specs (spec_<sheet>.npz/.json) and sheet layouts (layout_<sheet>.json) for the pick-up and step-over packet.

    python3 -I -B tiles.py <work_dir>

Every body comes from a GLB's own reference mesh skinned by its clip (ps_common.mesh); every placement comes from
ps_common.PROPOSED / recorded() or measure.json (fitted end turns); nothing is hand-tuned here. Orange = attacker,
blue = opponent, grey = the free pose the next state plays (after the fitted end turn, pelvis kept), green = the
recorded 2026-11-25 placement or a reference loop. All tiles of one row share one camera.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ps_common as ps  # noqa: E402
import numpy as np  # noqa: E402

A, T, G, ALT = ps.ACTOR_C, ps.TARGET_C, ps.GHOST_C, ps.ALT_C


def ghost(sh: ps.Spec, end_fid: int, next_fid: int, turn: float, t=(0, 0, 0), yaw=0.0, color=G) -> dict:
    """The next state's first pose as the engine draws it: turned by the end turn about the kept pelvis."""
    end = ps.P(end_fid, -1)[0]
    nxt = ps.mesh(next_fid, 0) - ps.P(next_fid, 0)[0] * [1, 0, 1]
    v = ps.place(ps.rot_y(nxt, turn) + end * [1, 0, 1], t, yaw)
    sh.n += 1
    key = f"v{sh.n}"
    sh.arrays[key] = np.asarray(v, np.float32)
    return {"key": key, "tris": sh.tris(next_fid), "color": list(color), "file": next_fid, "sample": 0}


def pair(sh: ps.Spec, fid: int, f: int, t, yaw, ac=A, rc=T) -> list[dict]:
    return [sh.body(fid, f, (0, 0, 0), 0.0, ac), sh.body(fid + 1, f, t, yaw, rc)]


def long_sheet(work: Path) -> None:
    sh = ps.Spec("pickup_long", "Pick-up 56/57, long form (lying opponent), proposed placements",
                 "Orange = attacker 56, blue = opponent 57, both in the attacker's clip frame (every step shares one origin). "
                 "Approach 1/2: face up, attacker on the opponent's +X / -X side; 3/4: face down. Columns: lift start, lift end, "
                 "pull middle, stand-up end, counter end, half end.")
    for ap, c in ps.CHAIN.items():
        t, yaw = ps.placement(ap, "long")
        g = f"long{ap}"
        cells = []
        for step, f, label in (("lift", 0, "lift 0"), ("lift", -1, "lift end"), ("pull", 13, "pull 13"), ("stand", -1, "stand end"),
                               ("counter", -1, "counter end"), ("half", -1, "half end")):
            fid = ps.step_file(ap, "long", step)
            s = f if f >= 0 else ps.samples(fid) - 1
            cells.append(sh.tile(g, "three_quarter", f"a{ap} {label} ({fid}/{fid + 1})", pair(sh, fid, s, t, yaw)))
        sh.row(f"Approach {ap}: {'face down' if c['faceDown'] else 'face up'}, attacker on the {c['side']} side, placement "
               f"{t} m / {yaw:g} deg", cells)
    sh.write(work)


def short_sheet(work: Path) -> None:
    sh = ps.Spec("pickup_short", "Pick-up 56/57, short form (sitting or all-fours opponent), proposed placements",
                 "Orange = attacker, blue = opponent. Columns: lift start, lift middle, lift end, stand-up end, counter end.")
    for ap, c in ps.CHAIN.items():
        t, yaw = ps.placement(ap, "short")
        lift = ps.step_file(ap, "short", "lift")
        cells = [sh.tile(f"short{ap}", "three_quarter", f"a{ap} lift {s} ({lift})", pair(sh, lift, s, t, yaw))
                 for s in (0, ps.samples(lift) // 2, ps.samples(lift) - 1)]
        for step in ("stand", "counter"):
            fid = ps.step_file(ap, "short", step)
            cells.append(sh.tile(f"short{ap}", "three_quarter", f"a{ap} {step} end ({fid})", pair(sh, fid, ps.samples(fid) - 1, t, yaw)))
        sh.row(f"Approach {ap}: {'all fours' if c['faceDown'] else 'sitting'}, placement {t} m / {yaw:g} deg", cells)
    sh.write(work)


def placement_sheet(work: Path) -> None:
    sh = ps.Spec("pickup_facedown_placements", "Face-down approaches 3/4: recorded (2026-11-25) vs proposed placements",
                 "Orange = attacker; green = opponent at the recorded placement; blue = opponent at the proposed placement. "
                 "The last column is the back-hold loop 11909/11910 at its catalog placement, which the face-down counter must end in.")
    lt, ly, _ = ps.catalog_placement(11910)
    for ap in (3, 4):
        for form in ("long", "short"):
            rt, ry = ps.recorded(ap, form)
            pt, py = ps.placement(ap, form)
            frames = [("lift", -1), ("counter", 6), ("counter", -1)] if form == "long" else [("lift", 12), ("lift", -1), ("counter", -1)]
            if form == "long":
                frames.insert(1, ("pull", 13))
            cells = []
            for step, f in frames:
                fid = ps.step_file(ap, form, step)
                s = f if f >= 0 else ps.samples(fid) - 1
                for label, (t, yaw), color in (("recorded", (rt, ry), ALT), ("proposed", (pt, py), T)):
                    cells.append(sh.tile(f"pl{ap}{form}", "three_quarter", f"{label} {step} {s}", pair(sh, fid, s, t, yaw, rc=color)))
            cells.append(sh.tile(f"pl{ap}{form}", "three_quarter", "back-hold loop 11909/11910",
                                 [sh.body(11909, 0, (0, 0, 0), 0, A), sh.body(11910, 0, lt, ly, ALT)]))
            sh.row(f"Approach {ap} {form}: recorded {rt} m / {ry:g} deg vs proposed {pt} m / {py:g} deg", cells)
    sh.write(work)


def endings_sheet(work: Path, meas: dict) -> None:
    sh = ps.Spec("pickup_endings", "Pick-up endings: last frame vs the next state's free pose",
                 "Orange / blue = last frame of the step; grey = the next state's first frame after the fitted end turn with "
                 "the pelvis kept (attacker -> 48 stance 12519, 51 doubled over 12562 or 81 back hold 11909; opponent -> 50 "
                 "dazed 12556, 48 stance, 49 sitting 12202 / all fours 12227 or 82 back hold 11910). Pose cm = mean joint "
                 "distance after the turn.")
    for ap in ps.CHAIN:
        cells = []
        t, yaw = ps.placement(ap, "long")
        for row in meas["pickup"][str(ap)]["endings"]:
            if row["form"] != "long":
                continue
            fid = row["files"][0]
            for who, o, color in (("attacker", 0, A), ("opponent", 1, T)):
                info = row["actor" if o == 0 else "receiver"]
                tt, yy = ((0, 0, 0), 0.0) if o == 0 else (t, yaw)
                end = sh.body(fid + o, ps.samples(fid + o) - 1, tt, yy, color)
                g = ghost(sh, fid + o, info["next_file"], info["fitted_end_turn_deg_engine"], tt, yy)
                cells.append(sh.tile(f"end{ap}{row['ending']}{o}", "three_quarter",
                                     f"a{ap} {row['ending']} {who} -> {info['next_state']}: {info['pose_cm_after_turn']} cm, "
                                     f"{info['fitted_end_turn_deg_engine']:+.0f} deg", [end, g]))
        sh.row(f"Approach {ap} (long): stand-up, counter and half endings, attacker then opponent", cells)
    sh.write(work)


def crossing(sh: ps.Spec, mover: int, pose: int, ang: float, lat: float, dist: float, frames, group: str, label: str) -> list[dict]:
    """Mover at its own origin; the still target placed like measure.py's clearance sweep (pelvis `dist` cm ahead of
    the mover's first pelvis, `lat` cm to the side, body turned `ang` degrees)."""
    start, root = ps.P(mover, 0)[0], ps.P(pose, 0)[0]
    base = ps.rot_y(root, ang)
    t = [lat / 100 - base[0] + start[0], 0.0, dist / 100 - base[2] + start[2]]
    return [sh.tile(group, "side", f"{label} {f}", [sh.body(mover, f, (0, 0, 0), 0, A), sh.body(pose, 0, t, ang, T)]) for f in frames]


def stepping_sheets(work: Path) -> None:
    sh = ps.Spec("stepover_158", "158 stepping over (11979) a downed wrestler from a standing start",
                 "Orange = 11979 with its root travel; blue = the downed wrestler held still. Distance = opponent pelvis ahead "
                 "of the stepper's first pelvis. Across = the body lies at 90 deg to the path.")
    f = (0, 5, 9, 12, 16, 24)
    sh.row("Face up (46), across the path, 95 cm ahead: the proposed placement (clear but for a graze)", crossing(sh, 11979, 12520, 90, 0, 95, f, "o95", "46 across 95"))
    sh.row("Face down (47), across, 95 cm ahead", crossing(sh, 11979, 12521, 90, 0, 95, f, "o95d", "47 across 95"))
    sh.row("Face up, across, only 60 cm ahead: the feet come down on the body (why 158 glides its start to 95 cm)", crossing(sh, 11979, 12520, 90, 0, 60, f, "o60", "46 across 60"))
    sh.row("Face up lying along the path (0 deg): never clear", crossing(sh, 11979, 12520, 0, 0, 95, f, "o0", "46 along 95"))
    sh.row("Sitting (44), across, 95 cm: never clear, so sitting and all-fours targets are excluded", crossing(sh, 11979, 12202, 90, 0, 95, f, "o44", "44 across 95"))
    sh.write(work)

    sh = ps.Spec("hurdle_159", "159: the running hurdle 11980 over a downed wrestler",
                 "Orange = 11980 with its root travel; blue = the downed wrestler held still; grey = the run cycle 11839. "
                 "Distance = opponent pelvis ahead of the runner's first pelvis.")
    f = (0, 3, 6, 9, 12, 16)
    sh.row("Face up (46), across the path, 60 cm ahead (the 66 cm body-stop distance)", crossing(sh, 11980, 12520, 90, 0, 60, f, "h60", "46 across 60"))
    sh.row("Face down (47), across, 60 cm ahead", crossing(sh, 11980, 12521, 90, 0, 60, f, "h60d", "47 across 60"))
    sh.row("Face up, along the path: never clear", crossing(sh, 11980, 12520, 0, 0, 60, f, "h0", "46 along 60"))
    sh.row("All fours (45), across, 60 cm: never clear", crossing(sh, 11980, 12227, 90, 0, 60, f, "h45", "45 across 60"))
    seam = []
    for c, s, label in ((11839, 6, "run 11839 phase 6 (best start)"), (11839, 0, "run 11839 phase 0 (worst start)")):
        seam.append(sh.tile("seam", "side", f"{label} vs 11980 start", [sh.body(11980, 0, (0, 0, 0), 0, A),
                                                                          sh.body(c, s, ps.P(11980, 0)[0] * [1, 0, 1] - ps.P(c, s)[0] * [1, 0, 1], 0, G)]))
    end = ps.P(11980, -1)[0] * [1, 0, 1]
    seam.append(sh.tile("seam", "side", "11980 end vs run 11839 phase 0", [sh.body(11980, ps.samples(11980) - 1, (0, 0, 0), 0, A),
                                                                           sh.body(11839, 0, end - ps.P(11839, 0)[0] * [1, 0, 1], 0, G)]))
    seam.append(sh.tile("seam", "side", "11980 end vs stance 12519", [sh.body(11980, ps.samples(11980) - 1, (0, 0, 0), 0, A),
                                                                      sh.body(12519, 0, end - ps.P(12519, 0)[0] * [1, 0, 1], 0, G)]))
    sh.row("Seams: the hurdle's first frame against the run cycle, and its last frame against the run cycle and the stance", seam)
    sh.write(work)


SHEETS = ("pickup_long", "pickup_short", "pickup_facedown_placements", "pickup_endings", "stepover_158", "hurdle_159")


def main() -> None:
    work = Path(sys.argv[1])
    meas = ps.read_json(work / "measure.json")
    long_sheet(work)
    short_sheet(work)
    placement_sheet(work)
    endings_sheet(work, meas)
    stepping_sheets(work)
    print(f"tiles: {len(SHEETS)} sheets")


if __name__ == "__main__":
    main()
