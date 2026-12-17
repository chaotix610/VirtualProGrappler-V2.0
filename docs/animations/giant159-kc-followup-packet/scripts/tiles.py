"""Render specs and sheet layouts for the giant-159 / kick-catch follow-up packet's contact sheets (pure Python).

    python3 -I -B tiles.py <work_dir>

Reads measure.json and scan.json; writes spec_<sheet>.npz/json (blender_tool.py render) and layout_<sheet>.json
(build_sheet.py) for every sheet. Colours: actor blue, receiver orange; the pose the previous state leaves is drawn
as dark wireframe ghosts (actor dark blue, receiver dark red), so a start seam is the gap between ghost and solid.
Every body is the animation GLB's own reference mesh (the Austin rig), as in the overlap measurements.
"""
from __future__ import annotations

import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import common as c  # noqa: E402
import measure as M  # noqa: E402

A, R, GA, GR = c.ACTOR_C, c.RECEIVER_C, c.GHOST_A, c.GHOST_R
SIZE = 250


class Sheet:
    def __init__(self, name: str, title: str, legend: str):
        self.spec = c.Spec(name, SIZE, SIZE)
        self.name, self.title, self.legend, self.rows, self.n = name, title, legend, [], 0

    def row(self, note: str) -> list:
        cells = []
        self.rows.append({"note": note, "cells": cells})
        return cells

    def tile(self, cells: list, caption: str, view: str, bodies: list[tuple]) -> None:
        """bodies: (file, sample, origin, yaw, colour, wire) in world coordinates; placements pre-composed."""
        self.n += 1
        tid = f"t{self.n:03d}"
        out = []
        for k, (fid, s, origin, yaw, colour, wire) in enumerate(bodies):
            out.append(self.spec.body(f"{tid}b{k}", fid, s, origin, yaw, colour, wire))
        self.spec.tile(f"r{len(self.rows)}_{view}", tid, view, caption, out)  # one camera per row and view
        cells.append({"id": tid, "caption": caption})

    @staticmethod
    def blank(cells: list, text: str) -> None:
        cells.append({"blank": text})

    def write(self, w: Path) -> None:
        self.spec.write(w)
        c.write_json(w / f"layout_{self.name}.json", {"title": self.title, "legend": self.legend, "rows": self.rows})


def compose(t, yaw, origin, oyaw):
    """World (position, yaw) of a receiver placed at (t, yaw) against an actor frame (origin, oyaw)."""
    return (c.place([list(t)], origin, oyaw)[0]).tolist(), oyaw + yaw


def picks(n: int, k: int) -> list[int]:
    return sorted({round(i * (n - 1) / (k - 1)) for i in range(k)})


def move_row(sh: Sheet, note: str, a: int, rf: int, t, yaw, samples: list[int], view="three_quarter", torso=None):
    cells = sh.row(note)
    for s in samples:
        mark = " T" if torso and s in torso else ""
        sh.tile(cells, f"s{s}{mark}", view, [(a, s, [0, 0, 0], 0.0, A, False), (rf, s, t, yaw, R, False)])


def ascii_name(name: str) -> str:
    """The sheet font has no CJK glyphs (record 1688 is named in Japanese)."""
    return name if name.isascii() else "(Japanese record name)"


def fmt(t, yaw) -> str:
    return f"[{t[0]:.2f}, 0, {t[2]:.2f}] / {yaw:g} deg"


# ----------------------------------------------------------------------------- sheets

def giant159(m: dict, w: Path) -> None:
    g, p = m["giant"]["159"], m["giant159_pick"]
    cont = g["continuity_rounded"]
    fl = c.FRONT_LOCKUP
    sh = Sheet("giant159", "Giant fallback 159 (17158 actor / 17159 giant receiver) from the front lock-up",
               f"Start: lock-up 11905/11906 at [0,0,0.74]/180 (last loop sample, ghosts) and the move's sample 0. Chosen "
               f"{fmt(p['t'], p['yaw'])} (mean loop seam {p['seam_cm']:.1f} cm, torso samples {p['torso_samples']}/"
               f"{p['samples']}); continuity {fmt(cont['t'], cont['yaw'])}. 'T' marks a sample with torso-class "
               "triangle pairs (Blender BVH). Both bodies are the Austin reference mesh; Andre's own model is bulkier.")
    ghosts = [(fl["actor"], 29, [0, 0, 0], 0.0, GA, True), (fl["receiver"], 29, fl["t"], fl["yaw"], GR, True)]
    cells = sh.row("Start seam: chosen placement (three views), then the continuity placement and the front lock-up "
                   "value [0,0,0.74]/180 (three-quarter)")
    for view in ("three_quarter", "side", "top"):
        sh.tile(cells, f"chosen {view}", view, ghosts + [(17158, 0, [0, 0, 0], 0.0, A, False),
                                                          (17159, 0, p["t"], p["yaw"], R, False)])
    sh.tile(cells, "continuity", "three_quarter", ghosts + [(17158, 0, [0, 0, 0], 0.0, A, False),
                                                           (17159, 0, cont["t"], cont["yaw"], R, False)])
    sh.tile(cells, "lock-up value", "three_quarter", ghosts + [(17158, 0, [0, 0, 0], 0.0, A, False),
                                                              (17159, 0, fl["t"], fl["yaw"], R, False)])
    torso = set(g["local"]["adjusted"]["torso_sample_list"] if g["local"]["adjusted"] else
                g["local"]["centre"]["torso_sample_list"])
    smp = [0, 16, 30, 52, 70, 84, 100, 130]
    move_row(sh, f"Chosen placement through the move (t9 = 52 is the giant's reversal frame)", 17158, 17159,
             p["t"], p["yaw"], smp, torso=torso)
    move_row(sh, "Same samples, side view", 17158, 17159, p["t"], p["yaw"], smp, view="side", torso=torso)
    sh.write(w)


def giant160_162(m: dict, w: Path) -> None:
    g, p = m["giant"], m["giant159_pick"]
    sh = Sheet("giant160_162", "Giant fallbacks 160 (159's reversal), 161 (back) and 162 (giant's back counter)",
               "Ghosts: the pose the previous state leaves. 160 at 159's t9 (frame 52): 'runtime' keeps 17159's root "
               "travel on the reversing giant (PairedMoves.enter), 'rebase' re-bases its pelvis (PK-D5). 162: the "
               "giant defender of the back lock-up becomes the actor; its clip starts 31 cm from the lock-up pelvis.")
    f = g["160"]["frame"]
    ghosts = [(17158, f, [0, 0, 0], 0.0, GA, True), (17159, f, p["t"], p["yaw"], GR, True)]
    cells = sh.row("160 start at 159 frame 52 (new actor = the giant, new receiver = the old 159 actor)")
    for mode in ("runtime", "rebase"):
        x = g["160"][mode]
        cr = x["continuity_rounded"]
        rt, ry = compose(cr["t"], cr["yaw"], x["origin"], x["yaw"])
        for view in ("three_quarter", "top"):
            sh.tile(cells, f"{mode} {view}", view, ghosts + [(17160, 0, x["origin"], x["yaw"], A, False),
                                                            (17161, 0, rt, ry, R, False)])
    x = g["160"]["rebase"]["continuity_rounded"]
    move_row(sh, f"160 through the move at the rebase placement {fmt(x['t'], x['yaw'])}", 17160, 17161, x["t"],
             x["yaw"], picks(c.clip(17160)["samples"], 6),
             torso=set(g["160"]["rebase"]["local"]["centre"]["torso_sample_list"]))
    bl = c.BACK_LOCKUP
    gh = [(bl["actor"], 29, [0, 0, 0], 0.0, GA, True), (bl["receiver"], 29, bl["t"], bl["yaw"], GR, True)]
    cat = g["161"]["catalog"]
    cells = sh.row(f"161 from the back lock-up at the catalog placement {fmt(cat['t'], cat['yaw'])}: start, then the move")
    sh.tile(cells, "start", "three_quarter", gh + [(17162, 0, [0, 0, 0], 0.0, A, False),
                                                  (17163, 0, cat["t"], cat["yaw"], R, False)])
    for s in picks(c.clip(17162)["samples"], 5):
        sh.tile(cells, f"s{s}", "three_quarter", [(17162, s, [0, 0, 0], 0.0, A, False),
                                                 (17163, s, cat["t"], cat["yaw"], R, False)])
    cat = g["162"]["catalog"]
    rb = g["162"]["rebase"]["local"]["adjusted"] or g["162"]["rebase"]["local"]["centre"]
    cells = sh.row(f"162 start (giant defender = actor): runtime with the catalog {fmt(cat['t'], cat['yaw'])} "
                   f"(actor jumps ~31 cm), re-based with {fmt(rb['t'], rb['yaw'])}")
    ghosts162 = [(bl["receiver"], 29, bl["t"], bl["yaw"], GA, True), (bl["actor"], 29, [0, 0, 0], 0.0, GR, True)]
    rt, ry = compose(cat["t"], cat["yaw"], bl["t"], bl["yaw"])
    for view in ("three_quarter", "side"):
        sh.tile(cells, f"runtime {view}", view, ghosts162 + [(17164, 0, bl["t"], bl["yaw"], A, False),
                                                            (17165, 0, rt, ry, R, False)])
    ref = M.lockup_ref("rb", bl, "receiver", 17165, 17164, rebase=True)
    o = ref["origins"][29]
    rt, ry = compose(rb["t"], rb["yaw"], o, ref["yaw"])
    for view in ("three_quarter", "side"):
        sh.tile(cells, f"rebase {view}", view, ghosts162 + [(17164, 0, o, ref["yaw"], A, False),
                                                           (17165, 0, rt, ry, R, False)])
    sh.write(w)


def kc_review(m: dict, w: Path) -> None:
    sh = Sheet("kc_review", "KC-D4 five-move review: kick-catch follow-ups out of 11888/11889",
               "Each row: the catch at sample 14 (ghosts) with the follow-up's sample 0 under family A "
               "[-0.03,0,1.08]/191; family A at the worst torso sample; the override (if any) at that sample and at "
               "its start. Torso = torso-class triangle pairs (pelvis to head on both bodies), Blender BVH.")
    ca = c.CATCH
    ghosts = [(ca["actor"], 14, [0, 0, 0], 0.0, GA, True), (ca["receiver"], 14, ca["t"], ca["yaw"], GR, True)]
    for mid, (name, a, rcv) in M.KC_MOVES.items():
        e = m["kc"][mid]
        fam = e["family"]
        ov = m["kc_overrides_at_5cm"].get(mid)
        note = (f"{mid} {name} [{a}/{rcv}]: family torso {fam['torso_samples']}/{fam['samples']} samples "
                f"({fam['torso_pairs']} pairs), s14 seam {fam['seams']['s14']:.1f} cm")
        if ov:
            b5 = e["by_seam_limit"]["5.0"]
            note += (f"; override {fmt(ov['t'], ov['yaw'])}: torso {b5['torso_samples']} ({b5['torso_pairs']} pairs), "
                     f"seam {e['override_seams']['s14']:.1f} cm")
        cells = sh.row(note)
        sh.tile(cells, "family start", "three_quarter", ghosts + [(a, 0, [0, 0, 0], 0.0, A, False),
                                                                 (rcv, 0, ca["t"], ca["yaw"], R, False)])
        ws = fam["worst_sample"] if fam["worst_sample"] is not None else picks(c.clip(a)["samples"], 3)[1]
        for view in ("three_quarter", "side"):
            sh.tile(cells, f"family s{ws} {view[:5]}", view, [(a, ws, [0, 0, 0], 0.0, A, False),
                                                             (rcv, ws, ca["t"], ca["yaw"], R, False)])
        if ov:
            sh.tile(cells, f"override s{ws}", "three_quarter", [(a, ws, [0, 0, 0], 0.0, A, False),
                                                               (rcv, ws, ov["t"], ov["yaw"], R, False)])
            sh.tile(cells, "override start", "three_quarter", ghosts + [(a, 0, [0, 0, 0], 0.0, A, False),
                                                                       (rcv, 0, ov["t"], ov["yaw"], R, False)])
        else:
            sh.blank(cells, "family A kept\n(no override passes\nthe GP-D4 rule)")
    sh.write(w)


def link183(m: dict, w: Path) -> None:
    sh = Sheet("link183", "Records linking to slot 183: hand-off from the record's last frame",
               "Ghosts: the record's last drawn pair. Solid: the owner's 183 follow-up at sample 0 after the runtime "
               "hand-off (actor keeps its body and turns by the record's endTurn; receiver re-placed), first with "
               "family A [-0.03,0,1.08]/191, then with the per-record link placement of GP-D7.")
    for rec in map(str, M.LINK_RECORDS):
        row = m["links"][rec]
        ra, rr = row["files"]
        p = row["receiver_placement"]
        if p is None or not row["targets"]:
            cells = sh.row(f"{rec} {ascii_name(row['name'])} [{ra}/{rr}]: no receiver placement and no owner "
                           "(never reachable)")
            sh.blank(cells, "not reachable:\nno owner in the\n64 movesets")
            continue
        fa, fr = row["last_frames"]
        pos, yw = c.handoff(ra, fa, [0, 0, 0], 0.0, row["timing"]["actor"]["endTurn"])
        ghosts = [(ra, fa, [0, 0, 0], 0.0, GA, True), (rr, fr, p["t"], p["yaw"], GR, True)]
        lp = row["link_placement"]
        mids = sorted(row["targets"])[:2] if rec != "2061" else ["5470", "5460"]
        cells = sh.row(f"{rec} {ascii_name(row['name'])} [{ra}/{rr}], playable owners: {', '.join(row['playable_owners']) or 'none'}; "
                       f"link placement {fmt(lp['t'], lp['yaw'])}")
        for mid_ in mids:
            tgt = row["targets"][mid_]
            fa183, fr183 = tgt["files"]
            for label, (t, y) in (("fam A", c.FAMILY_A), ("link", (lp["t"], lp["yaw"]))):
                rt, ry = compose(t, y, pos.tolist(), yw)
                seam = (tgt["seams"]["runtime_end_turn/family_a"]["receiver_cm"] if label == "fam A"
                        else lp["seams_cm"][mid_])
                sh.tile(cells, f"{mid_} {label} {seam:.0f} cm", "three_quarter",
                        ghosts + [(fa183, 0, pos.tolist(), yw, A, False), (fr183, 0, rt, ry, R, False)])
    sh.write(w)


def start_bodies(rf: int, af: int, ref: dict, t, yaw) -> list[tuple]:
    """Ghost pair the reference leaves + the new pair at sample 0 (world)."""
    if ref["kind"] == "lockup":
        L = c.BACK_LOCKUP if "back" in ref["from"] else c.APRON_TO_RING_LOCKUP
        anchor_actor = ref["origin"] == [0.0, 0.0, 0.0]
        ghosts = [(L["actor"], 29, [0, 0, 0], 0.0, GR if not anchor_actor else GA, True),
                  (L["receiver"], 29, L["t"], L["yaw"], GA if not anchor_actor else GR, True)]
        origin, oyaw = ref["origin"], ref["yaw"]
    elif ref["kind"] == "swap":
        ba, br = ref["base_files"]
        bp = ref["base_placement"]
        ghosts = [(ba, ref["frame"], [0, 0, 0], 0.0, GR, True), (br, ref["frame"], bp["t"], bp["yaw"], GA, True)]
        origin, oyaw = ref["origin"], ref["yaw"]
    else:
        pa, pr = ref["parent_files"]
        pp = ref["parent_placement"]
        fa, fr = ref["frames"]
        ghosts = [(pa, fa, [0, 0, 0], 0.0, GA, True), (pr, fr, pp["t"], pp["yaw"], GR, True)]
        origin, oyaw = ref["runtime_origin"], ref["runtime_yaw"]  # the runtime frame (shows any actor pop)
    rt, ry = compose(t, yaw, origin, oyaw)
    return ghosts + [(af, 0, origin, oyaw, A, False), (rf, 0, rt, ry, R, False)]


def missing_sheets(m: dict, scan: dict, w: Path) -> None:
    by = M.by_wrestler(scan)
    props = {k: v["proposed"] for k, v in m["missing"].items() if v["proposed"]}
    groups = defaultdict(list)
    for rf, row in m["missing"].items():
        groups["missing_strike_counters" if row["kind"] == "strike counter" else
               "missing_continuations" if row["kind"] == "continuation" else "missing_lockup"].append((rf, row))
    titles = {"missing_lockup": "Reachable receivers without a placement: swap, back-counter and apron starts",
              "missing_strike_counters": "Reachable strike-counter receivers without a placement (slots 180-203)",
              "missing_continuations": "Reachable hold/pin continuation receivers without a placement"}
    legends = {
        "missing_lockup": "First tile: the previous state's pose (ghosts) and sample 0 at the proposal; then the move. "
                          "Lock-up ghosts are the loop's last sample.",
        "missing_strike_counters": "No fixed previous pose (the striker can be anywhere in reach): sample 0, then the "
                                   "move. Chain parents (counter links) are shown as ghosts when they exist.",
        "missing_continuations": "Ghosts: the parent's last drawn pair; solid: the continuation at sample 0 in the "
                                 "runtime frame (PairedMoves root travel, no pelvis rebase) - the actor pop of a "
                                 "same-take continuation is GP-D5; then the hold/pin loop."}
    for name, items in groups.items():
        sh = Sheet(name, titles[name], legends[name])
        for rf, row in items:
            f = row["final"]
            af, rfi = row["actor_file"], int(rf)
            note = (f"{rf} {row['name'][:28]} [{af}/{rf}] slots {','.join(map(str, row['slots'][:6]))}: "
                    f"{fmt(f['t'], f['yaw'])} ({f['method']}; torso {f['torso_samples']}/{f['samples']})")
            cells = sh.row(note)
            m_scan = next(x for x in scan["missing"] if x["receiver_file"] == rfi)
            refs, _ = M.references(m_scan, by, props)
            if refs:
                sh.tile(cells, "start", "three_quarter", start_bodies(rfi, af, refs[0], f["t"], f["yaw"]))
            n = max(c.clip(af)["samples"], c.clip(rfi)["samples"])
            for s in picks(n, 4 if refs else 5):
                sh.tile(cells, f"s{s}", "three_quarter", [(af, s, [0, 0, 0], 0.0, A, False),
                                                         (rfi, s, f["t"], f["yaw"], R, False)])
        sh.write(w)


def main() -> None:
    w = Path(sys.argv[1])
    m, scan = c.read_json(w / "measure.json"), c.read_json(w / "scan.json")
    giant159(m, w)
    giant160_162(m, w)
    kc_review(m, w)
    link183(m, w)
    missing_sheets(m, scan, w)
    print("tiles: 7 sheets")


if __name__ == "__main__":
    main()
