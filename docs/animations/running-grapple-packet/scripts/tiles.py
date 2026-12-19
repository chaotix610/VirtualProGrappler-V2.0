"""Render specs (spec_<sheet>.npz/.json) and sheet layouts (layout_<sheet>.json) for the running-grapple packet.

    python3 -I -B tiles.py <work_dir>        (reads measure.json, placements.json; writes work_dir/render/)

Every body comes from a GLB's own reference mesh skinned by its clip (rg_common.mesh); every placement comes from
placements.json (the packet's proposed placements) or the catalog; nothing is hand-tuned here. Orange = attacker,
blue = receiver / target, grey = the pose being replaced (the attempt pose at the grab sample, or the stance a miss
returns to), green = an alternative placement. All tiles of one row share one camera.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rg_common as c  # noqa: E402
import numpy as np  # noqa: E402

A, T, G, ALT = c.ACTOR_C, c.TARGET_C, c.GHOST_C, c.ALT_C
CONTACT_D = 0.66   # 2 x BODY_RADIUS: the closest a runner's pelvis gets to a standing target (engine probe: 62 cm)


def frames_of(n: int) -> list[int]:
    return [0, n // 3, (2 * n) // 3, n - 1]


def stance_at(pelvis, d: float, yaw: float) -> tuple[list[float], float]:
    """Root of stance 12519 whose pelvis stands on the runner's heading line (x = 0), d m ahead (+Z) of `pelvis`."""
    s0 = c.P(c.STANCE, 0)[0]
    off = c.rot_y(np.array([s0[0], 0.0, s0[2]]), yaw)
    return [float(-off[0]), 0.0, float(pelvis[2] + d - off[2])], yaw


def seam_frame(p: dict) -> tuple[int, np.ndarray]:
    """The grab sample the connect seam prefers and the connect actor's root (pelvis-rebased onto the attempt)."""
    k = p["connect_seam"]["pelvis_rebased"]["best"][0]
    S, A0 = c.P(p["start"], k), c.P(p["actor"], 0)
    o = S[0] - A0[0]
    return k, np.array([o[0], 0.0, o[2]])


def by_record(placed: dict) -> dict[int, dict]:
    return {r["record"]: r for r in placed["rows"]}


def pair_row(sh: c.Spec, p: dict, row: dict, fit: dict, group: str, view: str) -> list[dict]:
    t, yaw = row["proposed"]["translation_m"], row["proposed"]["yaw_degrees"]
    k, o = seam_frame(p)
    cells = [sh.tile(group, view, f"attempt {p['start']} s{k} + {p['actor']}/{p['receiver']} s0",
                     [sh.body(p["start"], k, (0, 0, 0), 0.0, G), sh.body(p["actor"], 0, o, 0.0, A),
                      sh.body(p["receiver"], 0, o + np.asarray(t), yaw, T)])]
    n = min(c.samples(p["actor"]), c.samples(p["receiver"]))
    for f in frames_of(n)[1:]:
        cells.append(sh.tile(group, view, f"{p['actor']}/{p['receiver']} s{f}",
                             [sh.body(p["actor"], f, (0, 0, 0), 0.0, A), sh.body(p["receiver"], f, t, yaw, T)]))
    return cells


def note(p: dict, row: dict, fit: dict) -> str:
    t = row["proposed"]["translation_m"]
    f = fit["fit"]
    fails = ", ".join(row["status_failures"]) or "all tests pass"
    return (f"{p['name']} {p['role']} (record {p['record']}, {p['actor']}/{p['receiver']}): [{t[0]:.2f}, 0, {t[2]:.2f}] m / "
            f"{row['proposed']['yaw_degrees']:g} deg, {row['proposed']['status']} ({fails}); score {f['score']:.2f}, core {f['core']:.1f}, "
            f"grip {f['grip_cm']:.1f} cm; actor seam {p['connect_seam']['pelvis_rebased']['best'][1]:.1f} cm")


def attempt_sheet(work: Path, measure: dict) -> str:
    sh = c.Spec("attempt", "Running grapple attempts (state 80 step 8): the four distinct start clips",
                "Orange = runner (the attempt clip at its own origin, facing +Z), blue = a standing target (stance 12519) on the "
                "runner's heading line (x = 0), pelvis 0.66 m (2 x BODY_RADIUS) ahead of the runner's pelvis, facing the runner. "
                "Columns: sample 0 (run entry), the first and last grab-window samples with the target, the last sample (miss, back to "
                "stance via 48) with stance after the engine end turn, and a top view of samples 0 / window / last.", 230, 220)
    for fid, at in measure["attempts"].items():
        fid = int(fid)
        k0, k1 = at["window"]
        g = f"a{fid}"
        cells = [sh.tile(g, "three_quarter", f"{fid} s0", [sh.body(fid, 0, (0, 0, 0), 0.0, A)])]
        for k in (k0, k1):
            root, yaw = stance_at(c.P(fid, k)[0], CONTACT_D, 180.0)
            cells.append(sh.tile(g, "three_quarter", f"{fid} s{k} + target", [sh.body(fid, k, (0, 0, 0), 0.0, A), sh.body(c.STANCE, 0, root, yaw, T)]))
        last = at["samples"] - 1
        pl = c.P(fid, last)[0]
        cells.append(sh.tile(g, "three_quarter", f"{fid} s{last} (miss) + stance", [
            sh.body(fid, last, (0, 0, 0), 0.0, A), sh.body(c.STANCE, 0, [float(pl[0]), 0.0, float(pl[2])], at["engine_end_turn"], G)]))
        top = [sh.body(fid, s, (0, 0, 0), 0.0, A if s in (k0, k1) else G) for s in (0, k0, last)]
        cells.append(sh.tile(f"{g}top", "top", "top: s0 / window / last", top))
        tr = at["travel_cm"]
        sh.row(f"{fid} ({len(at['start_records'])} start records; {at['samples']} samples, window {k0}-{k1}, end code {at['end_code']}, "
               f"engine end turn {at['engine_end_turn']:g}): travel {tr['total_horizontal']:.0f} cm (axis {tr['forward_axis_deg_from_plus_z']:g} deg, "
               f"lateral up to {tr['max_lateral_cm']:.0f} cm), {tr['to_window'][0]:.0f} cm by the window", cells)
    sh.write(work / "render")
    return "attempt"


def connect_sheet(work: Path, measure: dict, placed: dict, name: str, title: str, records: list[int]) -> str:
    sh = c.Spec(name, title,
                "Column 1: the family's attempt at its preferred grab sample (grey) with the connect actor's first pose rebased onto "
                "the attempt pelvis (orange) and the receiver's first pose at the proposed placement (blue). Columns 2-4: pair samples "
                "1/3, 2/3 and last at the proposed placement, actor at its clip origin.", 240, 220)
    rows, pairs = by_record(placed), {p["record"]: p for p in measure["pairs"]}
    for rec in records:
        p, row = pairs[rec], rows[rec]
        fit = placed["by_content"][p["placement_key"]]
        sh.row(note(p, row, fit), pair_row(sh, p, row, fit, f"r{rec}", "three_quarter"))
    sh.write(work / "render")
    return name


def alternate_sheet(work: Path, measure: dict, placed: dict) -> str:
    sh = c.Spec("alternate_and_assumed", "-2A pairs read as the opposite-facing variant, and the catalog's assumed placement",
                "Rows 1-5: -2A pairs at the opposite-facing line (blue) - first pose with the attempt (grey) and samples 1/3, 2/3, last. "
                "Row 6: the same Face Crusher -2A receiver clip after the Two-Handed Facebuster attempt, which does not drift (x = 0). "
                "Rows 7-8: the catalog's assumed [0, 0, 0] / 0 placement (green) against the proposed one (blue) at sample 0 and 1/3.", 240, 220)
    rows, pairs = by_record(placed), {p["record"]: p for p in measure["pairs"]}
    for rec in (577, 598, 601, 628, 622, 634):
        p, row = pairs[rec], rows[rec]
        fit = placed["by_content"][p["placement_key"]]
        sh.row(note(p, row, fit), pair_row(sh, p, row, fit, f"r{rec}", "three_quarter"))
    for rec in (612, 618):
        p, row = pairs[rec], rows[rec]
        t, yaw = row["proposed"]["translation_m"], row["proposed"]["yaw_degrees"]
        n = min(c.samples(p["actor"]), c.samples(p["receiver"]))
        cells = []
        for f in (0, n // 3):
            cells.append(sh.tile(f"x{rec}", "three_quarter", f"assumed s{f}", [sh.body(p["actor"], f, (0, 0, 0), 0.0, A),
                                                                               sh.body(p["receiver"], f, (0, 0, 0), 0.0, ALT)]))
            cells.append(sh.tile(f"x{rec}", "three_quarter", f"proposed s{f}", [sh.body(p["actor"], f, (0, 0, 0), 0.0, A),
                                                                                sh.body(p["receiver"], f, t, yaw, T)]))
        a = placed["by_content"][p["placement_key"]]["assumed_catalog"]
        sh.row(f"{p['name']} {p['role']} (record {rec}): catalog assumed [0, 0, 0] / 0 scores {a['score']:.1f} (core {a['core']:.1f}) "
               f"against the proposed {row['proposed']['translation_m']} / {yaw:g}", cells)
    sh.write(work / "render")
    return "alternate_and_assumed"


def block_sheet(work: Path, measure: dict) -> str:
    sh = c.Spec("block_107", "Grapple block (107) against an incoming running attempt",
                "Row 1: the runner's 11904 attempt at grab samples 20 / 21 (orange) against a blocker (blue) in 11877 (block kind 2) at "
                "block ages 0, 2 and 4, on the heading line 0.66 m ahead of the runner's pelvis, facing the runner. Row 2: an approved slot-91 throw (Hard Powerslam "
                "3312, CT-D3) as the blocker's 90 would start it: the runner's window pose (grey) against the throw's first receiver "
                "pose (blue) at the throw placement and the throw actor (orange).", 240, 220)
    fid = c.ATTEMPT_FILE
    cells = []
    for k, age in ((20, 0), (20, 2), (21, 4)):
        root, yaw = stance_at(c.P(fid, k)[0], CONTACT_D, 180.0)
        cells.append(sh.tile("b1", "three_quarter", f"11904 s{k} vs 11877 age {age}",
                             [sh.body(fid, k, (0, 0, 0), 0.0, A), sh.body(c.BLOCK_FILES[0], age, root, yaw, T)]))
    sh.row("Runner vs blocker: the block clip is drawn where the target stood; ages 0-4 are GRAPPLE_BLOCK_WINDOW_MAX_AGE.", cells)
    throw = next(t for t in measure["block_107"]["throws"] if t["throw_master"] == 3312)
    pl = throw["catalog_placement"]
    a, b = throw["actor"], throw["receiver"]
    # the blocker (throw actor) stands where it blocked; the runner's pose is the throw receiver's replaced pose
    R0 = c.place(c.P(b, 0), pl["translation_m"], pl["yaw_degrees"])[0]
    S = c.P(fid, 20)[0]
    off = [float(R0[0] - S[0]), 0.0, float(R0[2] - S[2])]
    cells = [sh.tile("b2", "three_quarter", f"runner 11904 s20 (grey) vs {b} s0",
                     [sh.body(a, 0, (0, 0, 0), 0.0, A), sh.body(fid, 20, off, 0.0, G), sh.body(b, 0, pl["translation_m"], pl["yaw_degrees"], T)])]
    n = min(c.samples(a), c.samples(b))
    for f in frames_of(n)[1:3]:
        cells.append(sh.tile("b2", "three_quarter", f"{a}/{b} s{f}", [sh.body(a, f, (0, 0, 0), 0.0, A),
                                                                     sh.body(b, f, pl["translation_m"], pl["yaw_degrees"], T)]))
    seam = throw["runner_attempt_to_throw_receiver_pose"][str(fid)]
    sh.row(f"Hard Powerslam 3312 (faarooq's 90 -> 91): runner window pose to throw receiver first pose {min(s[1] for s in seam):.1f} cm "
           f"after the best yaw; catalog placement {pl['translation_m']} / {pl['yaw_degrees']:g} ({pl['status']})", cells)
    sh.write(work / "render")
    return "block_107"


def main() -> None:
    work = Path(sys.argv[1])
    measure, placed = (c.read_json(work / n) for n in ("measure.json", "placements.json"))
    (work / "render").mkdir(parents=True, exist_ok=True)
    sheets = [attempt_sheet(work, measure),
              connect_sheet(work, measure, placed, "front_connect", "Front running grapples (slot 104): -1A connect pairs at the proposed placements",
                            [612, 576, 579, 594, 591, 582, 585, 597, 600, 588]),
              connect_sheet(work, measure, placed, "back_connect", "Back running grapples (slot 105): -1A connect pairs at the proposed placements",
                            [618, 621, 624, 630, 627, 633]),
              alternate_sheet(work, measure, placed), block_sheet(work, measure)]
    c.write_json(work / "render" / "sheets.json", sheets)
    print(f"tiles: {' '.join(sheets)}")


if __name__ == "__main__":
    main()
