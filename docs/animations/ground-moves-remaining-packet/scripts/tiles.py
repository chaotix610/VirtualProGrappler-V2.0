"""Render specs and sheet layouts for the packet's contact sheets (blender_tool.py render, build_sheet.py).

    python3 -I -B tiles.py <work_dir>

Every tile shows the clip GLBs' own reference mesh (Steve Austin) at the proposed placements of measure.json: the
attacker blue, the defender orange, ghosts (wireframe grey) for the pose a tile is compared with (the class kneel and
lying loop before a move starts, the opener's last drawn pose at a hold hand-off, the role-swapped mate of a reversal).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from gm_common import *  # noqa: E402,F403

A, R = c.ACTOR_C, c.RECEIVER_C
GA, GR = (0.35, 0.38, 0.45, 1.0), (0.55, 0.42, 0.38, 1.0)
Q, S, T = "three_quarter", "side", "top"
SHEETS = ["singles", "upper_body", "lower_body", "continuations", "reversals"]


def fmt(t, y):
    return f"[{t[0]:.2f}, 0, {t[2]:.2f}] / {y:g} deg"


def opener_bodies(s, f, ghost_class=False):
    pa, pr = s["files"]
    z, y = s["opener_choice"]["z"], s["class_placement"]["yaw"]
    out = [(pa, f, [0, 0, 0], 0.0, A, False), (pr, f, [0, 0, z], y, R, False)]
    if ghost_class and "entry" in s:
        z0 = s["opener_choice"]["class_z"]
        out += [(KNEEL, len(P(KNEEL)) - 1, [0, 0, 0], 0.0, GA, True), (s["entry"]["posture_loop"], 0, [0, 0, z0], y, GR, True)]
    return out


def loop_bodies(s, f, z=None, ghost=False):
    """Continuation loop sample f at the hand-off of opener distance z (default: the proposed one)."""
    co = s["continuation"]
    z = s["opener_choice"]["z"] if z is None else z
    g = co["fits"][str(z)]
    ca, cr = co["files"]
    b, ya = g["rebase"], g["actor_yaw_deg"]
    out = [(ca, f, b, ya, A, False), (cr, f, list(np.asarray(b) + c.rot_y(np.asarray(g["t"], float), ya)), ya + g["yaw"], R, False)]
    if ghost:
        pa, pr = s["files"]
        last = last_of(pa, pr)
        out += [(pa, last, [0, 0, 0], 0.0, GA, True), (pr, last, [0, 0, z], s["class_placement"]["yaw"], GR, True)]
    return out


def opener_row(sh, s, views=(Q,), note=""):
    pa, pr = s["files"]
    last = last_of(pa, pr)
    oc, ct = s["opener_choice"], s["opener_contact"]
    status = ("reviewed row kept" if oc.get("reviewed_z") is not None and "opener_row_change" not in s
              else "hypothesis" if s["opener_rules_failed"] else "likely")
    cells = sh.row(f"{s['master']} {s['name']} (slot {s['slot']}, {s['class']}) {pa}/{pr} at "
                   f"{fmt([0, 0, oc['z']], s['class_placement']['yaw'])} ({oc['why']}; limb {ct['limb_pct']:.0f} %, depth "
                   f"{ct['max_depth_cm']:.1f} cm) -> {status}{note}")
    for v in views:
        sh.tile(cells, f"start s0 + class ghosts {v[:5]}", v, opener_bodies(s, 0, True))
    for f in (last // 3, 2 * last // 3, last):
        sh.tile(cells, f"s{f}", views[0], opener_bodies(s, f))
    if s.get("continuation"):
        co = s["continuation"]
        L = last_of(*co["files"])
        sh.tile(cells, "hold s0 vs opener end", views[0], loop_bodies(s, 0, ghost=True))
        sh.tile(cells, f"hold s{L // 2}", views[0], loop_bodies(s, L // 2))
    return cells


def unit(m, master):
    return next(s for s in m["units"] if s["master"] == master)


def class_row(sh, end):
    cells = sh.row(f"Class reference ({end}): the 12168 kneel (blue) against each lying loop at the class distance of "
                   f"matRules.groundClassPlacement (CS-D7, integrated) - the start pose every {end} opener snaps from")
    for posture, loop in POSTURE.items():
        z, y = CLASS[(end, posture)]
        sh.tile(cells, f"{posture} {fmt([0, 0, z], y)}", Q,
                [(KNEEL, len(P(KNEEL)) - 1, [0, 0, 0], 0.0, A, False), (loop, 0, [0, 0, z], y, R, False)])


def main(w: Path) -> None:
    m = read_json(w / "measure.json")
    # ---------------------------------------------------------------- Singles
    sh = cs.Sheet("singles", "The three Singles hypothesis receivers: Armbar 01 part 2, Eye Gouge part 2, Release German Suplex",
                  "Blue attacker, orange defender (Steve Austin reference mesh). Grey wireframes: class kneel + lying loop "
                  "(start tiles) or the opener's last drawn pose (hold tiles).", 210)
    opener_row(sh, unit(m, 11500), note=" | part 2 15740 fitted at the reviewed 1.00 m: contact 100 %, depth 1.3 cm")
    eg = unit(m, 11560)
    cells = opener_row(sh, eg, note=" | part 2 15902: depth 11.8 cm at 1.00 m (rule 10) -> stays hypothesis")
    sh.tile(cells, "hold at opener 1.20", Q, loop_bodies(eg, 0, 1.2, ghost=True))
    rgs = unit(m, 11920)
    cells = opener_row(sh, rgs, views=(S,), note=f" | reach {rgs['reach_m']:.2f} m against the 2.30 m half ring")
    L = rgs["last_frame"]
    sh.tile(cells, f"top s0..s{L}", T, opener_bodies(rgs, 0) + [(f, L, t, y, col, True) for f, _, t, y, col, _ in opener_bodies(rgs, L)])
    sh.write(w)
    # ---------------------------------------------------------------- upper body
    sh = cs.Sheet("upper_body", "Upper-body receivers: face up, face down, sitting (and the head-end class references)",
                  "Start tiles carry the class kneel / lying-loop ghosts; hypothesis rows show the smallest-violation "
                  "distance of the class window.", 190)
    class_row(sh, "head")
    for master in (11630, 11540, 16640, 16700, 11700, 16730, 16740, 11970, 12020, 16690, 11620, 16750):
        opener_row(sh, unit(m, master))
    rnd = unit(m, 16750)
    if rnd.get("wide", {}).get("nearest_passing"):
        b = rnd["wide"]["nearest_passing"][0]
        cells = sh.row(f"16750 Russian Neck Drop, wide sweep: nearest passing placement {fmt([b['tx'], 0, b['tz']], b['yaw'])} "
                       f"(limb {b['limb_pct']:.0f} %, depth {b['max_depth_cm']:.1f} cm) is off the class kneel axis")
        pa, pr = rnd["files"]
        for f in (0, rnd["last_frame"] // 2, rnd["last_frame"]):
            sh.tile(cells, f"s{f}", Q, [(pa, f, [0, 0, 0], 0.0, A, False), (pr, f, [b["tx"], 0, b["tz"]], b["yaw"], R, False)])
    sh.write(w)
    # ---------------------------------------------------------------- lower body
    sh = cs.Sheet("lower_body", "Lower-body receivers: face up and face down (and the feet-end class references)",
                  "Start tiles carry the class kneel / lying-loop ghosts.", 190)
    class_row(sh, "feet")
    for master in (11740, 11750, 11760, 11810, 11890, 16760, 16780, 16810):
        opener_row(sh, unit(m, master))
    sh.write(w)
    # ---------------------------------------------------------------- continuations
    sh = cs.Sheet("continuations", "Hold hand-offs: the opener's last drawn pose (grey) against the continuation's first pose",
                  "GG-D2 rebase: the attacker loop starts on the opener's drawn pelvis; the defender at the proposed "
                  "continuation placement (shared catalog row or per-edge override).", 200)
    for master in (11500, 11510, 16700, 11660, 11700, 11550, 16730, 12020, 11560):
        s = unit(m, master)
        co = s["continuation"]
        g = co["fits"][str(s["opener_choice"]["z"])]
        cells = sh.row(f"{s['files'][0]} -> {co['files'][0]}/{co['files'][1]} {s['name']}: {co.get('catalog_row')} "
                       f"{fmt(g['t'], g['yaw'])}, seams {g['actor_seam_cm']:.1f} / {g['receiver_seam_cm']:.1f} cm, turn "
                       f"{co['opener_end_turn_deg']:g} deg ({co['mode']}), loop limb {co['contact']['limb_pct']:.0f} %, "
                       f"depth {co['contact']['max_depth_cm']:.1f} cm")
        L = last_of(*co["files"])
        for v in (Q, S):
            sh.tile(cells, f"s0 vs opener end {v[:5]}", v, loop_bodies(s, 0, ghost=True))
        for f in (L // 3, 2 * L // 3):
            sh.tile(cells, f"loop s{f}", Q, loop_bodies(s, f))
        if co["mode"] == "undone":
            pa, pr = s["files"]
            ya = c.timing(pa)["endTurn"]
            last = last_of(pa, pr)
            b = cs.base(P(pa, last), P(co["files"][0], 0), ya)
            sh.tile(cells, "turn kept (today) s0", Q, [(co["files"][0], 0, list(b), ya, A, False),
                                                        (pa, last, [0, 0, 0], 0.0, GA, True)])
    sh.write(w)
    # ---------------------------------------------------------------- reversals
    sh = cs.Sheet("reversals", "Reversal folder (slots 252-255, Not Played): Armbar / Triangle Hold / Rear Naked Choke / Ebi",
                  "Identity placement (one authored frame). Ghost: the role-swapped mate's frame 0 (12110 for 12100, "
                  "12130 for 12120 and back).", 190)
    for master in (12100, 12110, 12120, 12130):
        s = unit(m, master)
        pa, pr = s["files"]
        sf = s["shared_frame"]
        fa, fr = sf["mate_files"]
        last = s["last_frame"]
        ct = s["opener_contact"]
        cells = sh.row(f"{master} {s['name']} slot {s['slot']} {pa}/{pr}: shared frame with {sf['mate_master']} "
                       f"({sf['actor0_vs_mate_receiver0_cm']:.1f} / {sf['receiver0_vs_mate_actor0_cm']:.1f} cm); identity "
                       f"contact limb {ct['limb_pct']:.0f} %, depth {ct['max_depth_cm']:.1f} cm -> hypothesis ({', '.join(s['opener_rules_failed'])})")
        sh.tile(cells, "s0 + mate ghosts", Q, [(pa, 0, [0, 0, 0], 0.0, A, False), (pr, 0, [0, 0, 0], 0.0, R, False),
                                               (fa, 0, [0, 0, 0], 0.0, GR, True), (fr, 0, [0, 0, 0], 0.0, GA, True)])
        for f in (last // 3, 2 * last // 3, last):
            sh.tile(cells, f"s{f}", Q, [(pa, f, [0, 0, 0], 0.0, A, False), (pr, f, [0, 0, 0], 0.0, R, False)])
        if s.get("continuation"):
            L = last_of(*s["continuation"]["files"])
            sh.tile(cells, f"hold s{L // 2}", Q, loop_bodies(s, L // 2))
    sh.write(w)
    print(f"tiles: {len(SHEETS)} sheets")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
