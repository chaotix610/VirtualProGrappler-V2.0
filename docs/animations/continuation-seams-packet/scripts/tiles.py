"""Render specs and sheet layouts for the continuation-seam / ground-reversal packet (pure Python + numpy).

    python3 -I -B tiles.py <work_dir>

Reads measure.json, sweeps.json and the engine probes (today.json, proposed_probe.json); writes spec_<sheet>.npz/json
(blender_tool.py render) and layout_<sheet>.json (build_sheet.py) for every sheet in SHEETS.

Colours: actor blue, receiver orange. The pose the previous state leaves is drawn as dark wireframe ghosts (previous
actor dark blue, previous receiver dark red), so a start seam is the gap between ghost and solid. "today" is the
hand-off of mat.ts at 8776e8ae (the actor keeps its body and the opener's end turn, the receiver takes its catalog
placement); "proposed" is the spec (CS-D1..CS-D9). Every body is the clip GLB's own reference mesh (the Austin rig).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import decisions as D  # noqa: E402
import measure as M  # noqa: E402
from cs_common import *  # noqa: E402,F403

A, R, GA, GR = c.ACTOR_C, c.RECEIVER_C, c.GHOST_A, c.GHOST_R
SHEETS = ("a_pin_entries", "a_hold_entries", "a_loops", "a_turns_releases", "b_classes", "b_openers",
          "b_continuations", "b_reversals")
Q, SIDE, TOP = "three_quarter", "side", "top"


def fmt(t, yaw) -> str:
    return f"[{t[0]:.2f}, 0, {t[2]:.2f}] / {yaw:g} deg"


def world(t, yaw, origin, oyaw):
    """World (position, yaw) of a receiver placed at (t, yaw) against an actor frame (origin, oyaw)."""
    return (np.asarray(origin, float) + c.rot_y(np.asarray(t, float), oyaw)).tolist(), oyaw + yaw


def seam(s: dict) -> str:
    return f"A {s['actor_cm']:.1f} / R {s['receiver_cm']:.1f} cm"


def contact(k: dict | None) -> str:
    if not k:
        return ""
    return f"hands {k['both_hands_pct']:.0f}/{k['one_hand_pct']:.0f}%, depth {k['max_depth_cm']:.0f} cm"


def last_of(*files) -> int:
    return min(c.timing(f)["length"] for f in files) - 1


# ----------------------------------------------------------------------------- Part A

def edge_bodies(e: dict, mode: str) -> list[tuple]:
    (pa, pr), (ca, cr) = e["parent_files"], e["files"]
    last = last_of(pa, pr)
    if mode == "today":
        pt, py = M.cat(pr)
        o, y = c.handoff(pa, last, [0, 0, 0], 0.0, c.timing(pa)["endTurn"])
        t, yaw = M.cat(cr)
    else:
        pt, py = M.new_placement(pr)
        if e["proposed"]["rebase"]:
            o, y = M.base(P(pa, last), P(ca, 0), 0.0), 0.0
        else:
            o, y = c.handoff(pa, last, [0, 0, 0], 0.0, c.timing(pa)["endTurn"])
        t, yaw = e["proposed"]["t"], e["proposed"]["yaw"]
    ro, ry = world(t, yaw, o, y)
    return [(pa, last, [0, 0, 0], 0.0, GA, True), (pr, last, list(pt), py, GR, True),
            (ca, 0, list(o), y, A, False), (cr, 0, ro, ry, R, False)]


def entries(m: dict, w: Path, kind: str) -> None:
    pins = kind == "pin"
    rows = [e for e in m["edges"] if not e["same_take"] and not e["ground_path"] and (e["kind"] == "pin") == pins]
    rows.sort(key=lambda e: -e["seam_today"]["receiver_cm"])
    sh = Sheet(f"a_{'pin' if pins else 'hold'}_entries",
               f"Part A: non-same-take {'pin' if pins else 'hold'} continuations, start of the continuation "
               f"({len(rows)} edges)",
               "Ghosts: the opener's last pair. Solid: the continuation's first sample. 'today' = actor keeps its body "
               "and the opener's end turn, receiver at its catalog row; 'proposed' = CS-D1 pelvis rebase (no end "
               "turn, CS-D3) and the CS-D2 receiver placement. Seams are mean joint distances (actor / receiver).")
    for e in rows:
        p = e["proposed"]
        how = "rebase" if p["rebase"] else "kept as today"
        cells = sh.row(f"{e['parent_files'][0]} -> {e['files'][0]}/{e['files'][1]} {e['name']} ({e['owners']} "
                       f"owner{'s' if e['owners'] > 1 else ''}): today {seam(e['seam_today'])}, receiver "
                       f"{fmt(e['placement_today']['t'], e['placement_today']['yaw'])}"
                       f"{' raw' if e['placement_today']['raw'] else ''}; proposed {seam(e['seam_proposed'])}, {how}, "
                       f"{fmt(p['t'], p['yaw'])}{' (edge override)' if p['override'] else ''}")
        for mode in ("today", "proposed"):
            for view in (Q, TOP):
                sh.tile(cells, f"{mode} {view.replace('three_quarter', '3/4')}", view, edge_bodies(e, mode))
    if not pins:  # the lock-up reversal's receiver (a parent placement) against the first base move it swaps into
        x = m["reversal_13295_swaps"][0]
        ba, br = x["base_files"]
        t9 = x["t9"]
        bt, by = M.cat(br)
        o, y = c.handoff(br, t9, bt, by, 0.0)
        cells = sh.row(f"Lock-up reversal 13295/13296 swapping out of {ba}/{br} at t9 {t9} (ghosts: the base move at "
                       f"t9; solid: the reversal's sample 0, the old receiver now acts): 13296 today "
                       f"{fmt(*M.cat(13296))} seam {x['seam_today_cm']:.1f} cm, proposed {fmt(*D.PARENT[13296])} "
                       f"{x['seam_proposed_cm']:.1f} cm")
        ghosts = [(ba, t9, [0, 0, 0], 0.0, GA, True), (br, t9, list(bt), by, GR, True)]
        for mode, (t, yaw) in (("today", M.cat(13296)), ("proposed", D.PARENT[13296])):
            ro, ry = world(t, yaw, o, y)
            for view in (Q, TOP):
                sh.tile(cells, f"{mode} {view.replace('three_quarter', '3/4')}", view,
                        ghosts + [(13295, 0, list(o), y, A, False), (13296, 0, ro, ry, R, False)])
    sh.write(w)


def loops(m: dict, s: dict, w: Path) -> None:
    sh = Sheet("a_loops", "Part A: continuation loops with today's and the proposed receiver placement",
               "Actor loop at its clip origin, receiver placed against it (the hold keeps this relation for the whole "
               "loop). BVH contact from the sweep: share of 16 samples with both / one actor hand within 3 cm of the "
               "receiver's surface, and the largest overlap depth.")
    for rf in sorted(set(D.CONTINUATION) | set(D.PARENT)):
        af, k = rf - 1, s["continuation_loops"][str(rf)]
        last = last_of(af, rf)
        first = 9 if rf == 13296 else 0
        mid = (first + last) // 2
        (t0, y0), (t1, y1) = M.cat(rf), M.new_placement(rf)
        cells = sh.row(f"{af}/{rf} {c.entry(rf)['name']}: today {fmt(t0, y0)} "
                       f"({contact(k['today'])}); proposed {fmt(t1, y1)} ({contact(k['proposed'])})")
        sh.tile(cells, f"today s{mid}", Q, [(af, mid, [0, 0, 0], 0.0, A, False), (rf, mid, list(t0), y0, R, False)])
        for smp, view in ((first, Q), (mid, Q), (mid, SIDE), (last, Q)):
            sh.tile(cells, f"proposed s{smp}{' side' if view == SIDE else ''}", view,
                    [(af, smp, [0, 0, 0], 0.0, A, False), (rf, smp, list(t1), y1, R, False)])
        for (ca, pa), (t, yaw) in sorted(D.OVERRIDE.items()):
            if ca == af:
                o = next(x for x in k["overrides"] if abs(x["t"][2] - t[2]) < 1e-6 and abs(x["t"][0] - t[0]) < 1e-6)
                sh.tile(cells, f"from {pa} s{mid}", Q, [(af, mid, [0, 0, 0], 0.0, A, False), (rf, mid, t, yaw, R, False)])
                cells[-1]["caption"] += f" ({contact(o)})"
    sh.write(w)


def release_files(probe: dict, parent: int) -> tuple[int, int]:
    e = next(x for x in probe["edges"] if x["parent"][0] == parent)
    return tuple(next(l for l in reversed(e["log"]) if l["event"] == "change")["to"][1])


def turns_releases(m: dict, today: dict, proposed: dict, w: Path) -> None:
    sh = Sheet("a_turns_releases", "Part A: opener end turns in hold loops (CS-D3) and standing-hold releases (CS-D4)",
               "End turns: today the loop starts turned by the opener's end turn and turns again at every loop wrap "
               "(mat.ts advanceLoop); proposed: no turn at entry, wraps or release. Releases: hold loop sample 0 "
               "(ghosts) and the 48/49 clips; today they start at the body origins, proposed on the drawn pelvises.")
    for x in m["end_turns"]:
        e = next(r for r in m["edges"] if r["parent_files"] == x["parent_files"])
        (pa, pr), (ca, cr) = x["parent_files"], x["files"]
        last = last_of(pa, pr)
        o, y = c.handoff(pa, last, [0, 0, 0], 0.0, x["end_turn_deg"])
        ct, cy = M.cat(cr)
        ro, ry = world(ct, cy, o, y)
        ghosts = [(pa, last, [0, 0, 0], 0.0, GA, True), (pr, last, list(M.cat(pr)[0]), M.cat(pr)[1], GR, True)]
        cells = sh.row(f"{pa} -> {ca} {x['name']}: end turn {x['end_turn_deg']:g} deg at entry and at every loop wrap "
                       f"today; facing error to the opponent at release {x['facing_error_to_opponent_deg']['turn_once']:.0f}"
                       f" deg with one turn, {x['facing_error_to_opponent_deg']['no_turn']:.0f} deg without")
        sh.tile(cells, "today entry", Q, ghosts + [(ca, 0, list(o), y, A, False), (cr, 0, ro, ry, R, False)])
        for k in (1, 2):
            yy = y + k * x["loop_end_turn_deg"]
            sh.tile(cells, f"today wrap {k}", TOP, [(ca, 0, list(o), yy, A, False), (cr, 0, ro, ry, R, False)])
        sh.tile(cells, "proposed entry", Q, edge_bodies(e, "proposed"))
        sh.tile(cells, "proposed wraps", TOP, edge_bodies(e, "proposed")[2:])
    for parent in (13817, 14404, 14384, 14320):
        e = next(r for r in m["edges"] if r["parent_files"][0] == parent)
        (pa, pr), (ca, cr) = e["parent_files"], e["files"]
        fa, fr = release_files(today, parent)
        t, yaw = M.cat(cr)
        La, Lr = P(ca, 0), c.place(P(cr, 0), t, yaw)
        pt = next(x for x in today["edges"] if x["parent"][0] == parent)
        pp = next(x for x in proposed["edges"] if x["parent"][0] == parent)
        step = lambda probe: next(l for l in reversed(probe["log"]) if l["event"] == "change")["step"]  # noqa: E731
        st, sp = step(pt), step(pp)
        cells = sh.row(f"{ca}/{cr} {e['name']} released to 48/49 ({fa}/{fr}): engine step at the release today A "
                       f"{st[0]['mean']:.0f} / R {st[1]['mean']:.0f} cm (pelvis {st[0]['pelvis']:.0f} / "
                       f"{st[1]['pelvis']:.0f}); proposed A {sp[0]['mean']:.0f} / R {sp[1]['mean']:.0f} cm (pelvis "
                       f"{sp[0]['pelvis']:.0f} / {sp[1]['pelvis']:.0f}), eased by the 20 cm pose step limit")
        ghosts = [(ca, 0, [0, 0, 0], 0.0, GA, True), (cr, 0, list(t), yaw, GR, True)]
        today_b = [(fa, 0, [0, 0, 0], 0.0, A, False), (fr, 0, list(t), yaw, R, False)]
        prop_b = [(fa, 0, list(M.base(La, P(fa, 0), 0.0)), 0.0, A, False),
                  (fr, 0, list(M.base(Lr, P(fr, 0), yaw)), yaw, R, False)]
        for mode, b in (("today", today_b), ("proposed", prop_b)):
            for view in (Q, TOP):
                sh.tile(cells, f"{mode} {view.replace('three_quarter', '3/4')}", view, ghosts + b)
    sh.write(w)


# ----------------------------------------------------------------------------- Part B

CLASS_ROWS = {("feet", "face_down"): (16450, 16451), ("head", "sitting"): (16103, 16104), ("feet", "sitting"): (17314, 17315)}
HEAD_FACE_UP = ((15909, 15910), (15859, 15860), (15869, 15870), (15889, 15890))


def classes(m: dict, s: dict, w: Path) -> None:
    sh = Sheet("b_classes", "Part B: ground class distances (CS-D7) and the head / face-up open question",
               "Kneel rows: the attacker's kneel 12168 (last sample, blue) against the lying pose (orange) at the "
               "class distance; 'clear' is the first distance with no triangle pair (Blender BVH). Opener rows: a "
               "representative opener of the class at today's and the proposed distance.")
    for cls, (af, rf) in CLASS_ROWS.items():
        k = s["kneel"][f"{cls[0]}/{cls[1]}"]
        z0, yaw = CLASS_NOW[cls]
        z1 = D.CLASS[cls]
        pose = POSTURE[cls[1]]
        kl = len(P(KNEEL)) - 1
        cells = sh.row(f"{cls[0]} / {cls[1].replace('_', ' ')}: kneel 12168 against {pose}: today {z0:.2f} m, first "
                       f"clear {k['first_clear_z']:.2f} m, proposed {z1:.2f} m")
        for label, z in (("today", z0), ("clear", k["first_clear_z"]), ("proposed", z1)):
            for view in (SIDE, TOP):
                sh.tile(cells, f"{label} {z:.2f} {view}", view, [(KNEEL, kl, [0, 0, 0], 0.0, A, False),
                                                                 (pose, 0, [0, 0, z], yaw, R, False)])
        last = last_of(af, rf)
        cur = s["ground"][str(rf)]
        cells = sh.row(f"{af}/{rf} {M.ROW[rf]['name']}: today {z0:.2f} m ({contact(cur[f'{z0:.2f}'])}), proposed "
                       f"{z1:.2f} m ({contact(cur[f'{z1:.2f}'])})")
        for smp in (0, last // 3, 2 * last // 3):
            for label, z in (("today", z0), ("proposed", z1)):
                sh.tile(cells, f"{label} s{smp}", Q, [(af, smp, [0, 0, 0], 0.0, A, False), (rf, smp, [0, 0, z], yaw, R, False)])
    for af, rf in HEAD_FACE_UP:
        last = last_of(af, rf)
        cur = s["ground"][str(rf)]
        z1 = D.HEAD_FACE_UP_REVIEW
        cells = sh.row(f"Open question (head / face up, approved at 1.00): {af}/{rf} {M.ROW[rf]['name']} at 1.00 "
                       f"({contact(cur['1.00'])}) and {z1:.2f} ({contact(cur[f'{z1:.2f}'])})")
        for smp in (last // 3, 2 * last // 3):
            for z in (1.00, z1):
                for view in (Q, SIDE):
                    sh.tile(cells, f"{z:.2f} s{smp}{' side' if view == SIDE else ''}", view,
                            [(af, smp, [0, 0, 0], 0.0, A, False), (rf, smp, [0, 0, z], 0.0, R, False)])
    sh.write(w)


def openers(m: dict, s: dict, w: Path) -> None:
    sh = Sheet("b_openers", "Part B: hypothesis ground openers at the proposed distance (CS-D8)",
               "Attacker (blue) at its clip origin, defender (orange) at the proposed class placement, five samples "
               "and a top view of the middle one. Contact from the Blender BVH sweep at that distance (24 samples).")
    for o in m["openers"]:
        af, rf = o["files"]
        last = last_of(af, rf)
        k = s["ground"][str(rf)][f"{o['z']:.2f}"]
        cells = sh.row(f"{af}/{rf} {o['name']} (slots {', '.join(map(str, o['slots']))}; {o['class'][0]} / "
                       f"{o['class'][1].replace('_', ' ')}): {o['z_today']:.2f} -> {o['z']:.2f} m, {o['status']}; "
                       f"{contact(k)}, any limb {k['limb_pct']:.0f}%; footprint radius {o['footprint_radius_m']:.2f} m")
        smp = lerp_samples(0, last, 5)
        for x in smp:
            sh.tile(cells, f"s{x}", Q, [(af, x, [0, 0, 0], 0.0, A, False), (rf, x, [0, 0, o["z"]], o["yaw"], R, False)])
        sh.tile(cells, f"s{smp[2]} top", TOP, [(af, smp[2], [0, 0, 0], 0.0, A, False),
                                              (rf, smp[2], [0, 0, o["z"]], o["yaw"], R, False)])
        if o["footprint_radius_m"] > 2.3:
            sh.tile(cells, f"s{last} top", TOP, [(af, last, [0, 0, 0], 0.0, A, False),
                                                (rf, last, [0, 0, o["z"]], o["yaw"], R, False)])
    sh.write(w)


def part2_bodies(p: dict, z: float, t, yaw) -> list[tuple]:
    (pa, pr), (ca, cr) = p["opener_files"], p["files"]
    last = last_of(pa, pr)
    oy = M.opener_yaw(pr)
    b = M.base(P(pa, last), P(ca, 0), 0.0)
    ro, ry = world(t, yaw, b, 0.0)
    return [(pa, last, [0, 0, 0], 0.0, GA, True), (pr, last, [0, 0, z], oy, GR, True),
            (ca, 0, list(b), 0.0, A, False), (cr, 0, ro, ry, R, False)]


def continuations(m: dict, s: dict, w: Path) -> None:
    sh = Sheet("b_continuations", "Part B: ground hold / pin continuations refitted to the proposed opener (CS-D8)",
               "Ghosts: the opener's last pair. Solid: the continuation's first sample after the GG-D2 pelvis rebase, "
               "with today's receiver row and opener distance, then the refit; then the loop at the refit. Armbar 01 "
               "and Eye Gouge continuations stay 'hypothesis' (their approved openers keep 1.00).")
    for p in m["part2"] + m["held_back_part2"]:
        (pa, pr), (ca, cr) = p["opener_files"], p["files"]
        now = p["placement_today"]
        z0 = M.ROW[pr]["placement"]["translation_m"][2]
        held = "variant" in p
        cells = sh.row(f"{pa}/{pr} -> {ca}/{cr} {p['name']}{' (' + p['variant'] + ')' if held else ''}: today "
                       f"{fmt(now['t'], now['yaw'])} after the opener at {z0:.2f}; refit {fmt(p['t'], p['yaw'])} after "
                       f"{p['opener_z']:.2f}: seams A {p['actor_seam_cm']:.1f} / R {p['receiver_seam_cm']:.1f} cm"
                       + ("" if held else f"; loop {contact(s['part2_proposed'].get(str(cr)))}"))
        sh.tile(cells, "today entry", Q, part2_bodies(p, z0, now["t"], now["yaw"]))
        sh.tile(cells, "refit entry", Q, part2_bodies(p, p["opener_z"], p["t"], p["yaw"]))
        last = last_of(ca, cr)
        for x, view in ((last // 2, Q), (last // 2, SIDE), (last, Q)):
            sh.tile(cells, f"loop s{x}{' side' if view == SIDE else ''}", view,
                    [(ca, x, [0, 0, 0], 0.0, A, False), (cr, x, list(p["t"]), p["yaw"], R, False)])
    sh.write(w)


def reversals(m: dict, w: Path) -> None:
    sh = Sheet("b_reversals", "Part B: the eight fixed ground reversals 237..251 (CS-D5, CS-D6, CS-D9)",
               "The defender (blue, lying pose ghost) reverses the kneeling attacker (orange, kneel 12168 ghost at the "
               "class placement). Start: the reversal's first sample with today's and the proposed receiver row. Then "
               "the move, and its end: the winner rises with 12157 (CS-D9) on its drawn pelvis.")
    for v in m["reversals"]:
        af, rf = v["files"]
        cls = tuple(v["class"])
        def ghosts(table):
            kt, ky = M.inverse(*M.class_place(cls, table))
            return [(POSTURE[cls[1]], 0, [0, 0, 0], 0.0, GA, True), (KNEEL, len(P(KNEEL)) - 1, kt, ky, GR, True)]
        now, prop = v["placement_today"], v["placement"]
        cells = sh.row(f"{v['slot']} {af}/{rf} {v['name']} ({cls[0]} / {cls[1].replace('_', ' ')}): attacker start "
                       f"seam {v['attacker_start_seam_cm']['today']:.1f} -> {v['attacker_start_seam_cm']['proposed']:.1f} cm "
                       f"({fmt(now['t'], now['yaw'])} -> {fmt(prop['t'], prop['yaw'])}); defender travel "
                       f"{v['defender_root_travel_m']} m; footprint {v['footprint_radius_m']:.2f} m")
        for label, p, table in (("today", now, {}), ("proposed", prop, D.CLASS)):
            sh.tile(cells, f"{label} start", Q, ghosts(table) + [(af, 0, [0, 0, 0], 0.0, A, False),
                                                          (rf, 0, list(p["t"]), p["yaw"], R, False)])
        last = last_of(af, rf)
        for x in lerp_samples(0, last, 5)[1:4]:
            sh.tile(cells, f"s{x}", Q, [(af, x, [0, 0, 0], 0.0, A, False), (rf, x, list(prop["t"]), prop["yaw"], R, False)])
        Aw, Rw = P(af, last), c.place(P(rf, last), prop["t"], prop["yaw"])
        turn = v["end_turn_deg"][0]
        rise = M.base(Aw, P(12157, 0), turn)
        sh.tile(cells, "end + 12157", Q, [(af, last, [0, 0, 0], 0.0, GA, True), (rf, last, list(prop["t"]), prop["yaw"], R, False),
                                            (12157, 0, list(rise), turn, A, False)])
        sh.tile(cells, "end top", TOP, [(af, last, [0, 0, 0], 0.0, A, False), (rf, last, list(prop["t"]), prop["yaw"], R, False)])
    sh.write(w)


def main() -> None:
    w = Path(sys.argv[1])
    m, s = c.read_json(w / "measure.json"), c.read_json(w / "sweeps.json")
    today, proposed = c.read_json(w / "today.json"), c.read_json(w / "proposed_probe.json")
    entries(m, w, "pin")
    entries(m, w, "hold")
    loops(m, s, w)
    turns_releases(m, today, proposed, w)
    classes(m, s, w)
    openers(m, s, w)
    continuations(m, s, w)
    reversals(m, w)
    print("tiles: " + ", ".join(SHEETS))


if __name__ == "__main__":
    main()
