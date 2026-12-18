"""Render specs (spec_<sheet>.npz/.json) and sheet layouts (layout_<sheet>.json) for the chained-counters / turnbuckle
packet.

    python3 -I -B tiles.py <work_dir>        (reads measure.json, placements.json, engine.json)

Every body comes from a GLB's own reference mesh skinned by its clip (ct_common.mesh); every placement comes from
placements.json (the packet's proposed placements and link overrides), the catalog, or engine.json (VPG's perch);
nothing is hand-tuned here. Orange = attacker, blue = receiver, grey = the pose being replaced (the catch frame's
successor, or the last drawn source pose of a chained link), green = the alternative placement. Turnbuckle tiles are
in ring coordinates (metres above the mat) with the corner-0 post and top-rope bars drawn as boxes. All tiles of one
row share one camera.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ct_common as ct  # noqa: E402
import numpy as np  # noqa: E402
from place import anchor, perches  # noqa: E402

A, T, G, ALT = ct.ACTOR_C, ct.TARGET_C, ct.GHOST_C, ct.ALT_C
POST_C, ROPE_C = (0.55, 0.45, 0.35, 1.0), (0.85, 0.2, 0.25, 1.0)


def label(name: str) -> str:
    """The sheet font has Latin glyphs only; a non-ASCII catalog name (e.g. master 3212) is named in analysis.json."""
    return name if name.isascii() else "(non-Latin catalog name)"


def frames_of(n: int) -> list[int]:
    return [0, n // 3, (2 * n) // 3, n - 1]


def whip_sheets(work: Path, measure: dict, placed: dict) -> list[str]:
    rows = {(e["actor"], e["receiver"]): e for e in placed["pairs"] if e["kind"] == "whip"}
    whips = measure["whip"]
    names = []
    for part, chunk in (("a", whips[:13]), ("b", whips[13:])):
        name = f"whip_throws_{part}"
        sh = ct.Spec(name, f"Whip throws 91/92 at the proposed placements ({part.upper()})",
                     "Orange = attacker, blue = runner (receiver) at the proposed placement [0, 0, d] m / 180 deg in the attacker's clip "
                     "frame. Column 1: the catch clip (state 80 step 3) at its best connect sample, with the throw's first attacker pose in "
                     "grey and the runner's first pose. Columns 2-5: throw samples 0, 1/3, 2/3 and last.", 250, 210)
        for p in chunk:
            e = rows[(p["actor"], p["receiver"])]
            t, yaw = e["chosen"]["translation_m"], e["chosen"]["yaw_degrees"]
            g = f"w{p['throw_master']}"
            k = p["connect_seam"]["best"][0]
            cells = [sh.tile(g, "three_quarter", f"catch {p['catch']} s{k} -> {p['actor']} s0",
                             [sh.body(p["catch"], k, (0, 0, 0), 0.0, A), sh.body(p["actor"], 0, (0, 0, 0), 0.0, G),
                              sh.body(p["receiver"], 0, t, yaw, T)])]
            n = min(ct.samples(p["actor"]), ct.samples(p["receiver"]))
            for f in frames_of(n):
                cells.append(sh.tile(g, "three_quarter", f"{p['actor']}/{p['receiver']} s{f}",
                                     [sh.body(p["actor"], f, (0, 0, 0), 0.0, A), sh.body(p["receiver"], f, t, yaw, T)]))
            c = e["chosen"]
            sh.row(f"{label(p['name'])} (master {p['throw_master']}, record {p['record']}, slots {'/'.join(str(s + 1) for s in p['slots'])}; "
                   f"{len(p['owners'])} playable): d = {t[2]:.2f} m, score {c['score']:.2f} (core {c['core']:.1f}, grip {c['grip_cm']:.1f} cm), "
                   f"{c['confidence']}{', line end' if c['edge'] else ''}; connect seam {p['connect_seam']['best'][1]:.1f} cm", cells)
        sh.write(work)
        names.append(name)
    return names


def ring_boxes(lo_y=0.0) -> list[dict]:
    """Corner 0: the post (2.80, 2.80) and the top-rope bars x = 2.30 / z = 2.30 at 1.30 m above the mat (rope band
    0.90-2.20 m in floor units, nm-ring-geometry.csv). The post is drawn to rope-top height; its height is not in the CSV."""
    return [{"lo": [2.74, lo_y, 2.74], "hi": [2.86, 1.30, 2.86], "color": list(POST_C)},
            {"lo": [0.80, 1.28, 2.28], "hi": [2.80, 1.32, 2.32], "color": list(ROPE_C)},
            {"lo": [2.28, 1.28, 0.80], "hi": [2.32, 1.32, 2.80], "color": list(ROPE_C)}]


def tb_sheet(work: Path, measure: dict, placed: dict, engine: dict) -> str:
    sh = ct.Spec("turnbuckle_counters", "Turnbuckle counters 136/137 anchored on VPG's corner-0 perch (proposed placements)",
                 "Ring coordinates, metres above the mat; brown = ring post (2.80, 2.80), red = top-rope bars. Column 1: VPG's perch "
                 "(12092, blue) from engine.json with the attacker's first pose (orange) where the counter would start him. Columns 2-5: "
                 "counter samples 0, 1/3, 2/3 and last, receiver anchored on the perched pelvis.", 270, 240)
    rows = {(e["actor"], e["receiver"]): e for e in placed["pairs"] if e["kind"] == "turnbuckle"}
    for p in measure["turnbuckle"]:
        e = rows[(p["actor"], p["receiver"])]
        t, yaw = e["chosen"]["translation_m"], e["chosen"]["yaw_degrees"]
        perch = perches(engine, faces_in=p["slot"] == 141)[0]
        an = anchor(p, t, yaw, perch)
        ra, ry = (an["receiver_origin"] - [0, 90, 0]) / 100, an["receiver_yaw"]
        aa, ay = (an["actor_origin"] - [0, 90, 0]) / 100, an["actor_yaw"]
        pp = (np.array(perch["perch"]["position"], float) - [0, 90, 0]) / 100
        g = f"tb{p['master']}"
        cells = [sh.tile(g, "corner", f"perch {perch['start']['file']} + attacker start",
                         [sh.body(ct.PERCH, 0, pp, perch["perch"]["yaw"], T), sh.body(p["actor"], 0, aa, ay, A)], ring_boxes())]
        n = max(ct.samples(p["actor"]), ct.samples(p["receiver"]))
        for f in frames_of(n):
            cells.append(sh.tile(g, "corner", f"{p['actor']}/{p['receiver']} s{f}",
                                 [sh.body(p["actor"], f, aa, ay, A), sh.body(p["receiver"], f, ra, ry, T)], ring_boxes()))
        c = e["chosen"]
        sh.row(f"Slot {p['slot']} {label(p['name'])} (master {p['master']}): [0, 0, {t[2]:.2f}] m / {yaw:g} deg on the "
               f"{'faces-in' if p['slot'] == 141 else 'faces-out'} perch; score {c['score']:.2f}, {c['confidence']}", cells)
    sh.write(work)
    return "turnbuckle_counters"


def chained_sheet(work: Path, placed: dict) -> str:
    sh = ct.Spec("chained_links", "Chained links (85/86 'chained'): HEAD handoff vs per-record override",
                 "Grey = last drawn source poses (reverser and opponent). Column 1: the source move's last sample. Column 2: the link's "
                 "first sample as HEAD draws it (actor at the accumulated root and end turn, receiver at the link file's catalog "
                 "placement). Column 3: the same with the packet's fitted per-record receiver override (green). Target = the link "
                 "master most playable movesets hold.", 260, 220)
    picks = [l for l in placed["chained"] if l["summary_min_median_max"]]
    for l in picks:
        a, b = l["source_files"]
        cp = ct.catalog_placement(b)
        src = (cp["translation_m"], cp["yaw_degrees"]) if cp else next(
            (e["chosen"]["translation_m"], e["chosen"]["yaw_degrees"]) for e in placed["pairs"] if e["receiver"] == b)
        tg = max((r for r in l["targets"] if isinstance(r["seam"], dict)), key=lambda r: (len(r["held_by"]), -r["target_master"]))
        la, lb = tg["files"]
        pa = ct.P(a)
        t1 = [float(pa[-1, 0, 0] - pa[0, 0, 0]), 0.0, float(pa[-1, 0, 2] - pa[0, 0, 2])]
        y1 = (ct.timing(a) or {}).get("end_turn") or 0.0
        lp = tg["link_placement"]
        tr, yr = ct.compose(t1, y1, lp["translation_m"], lp["yaw_degrees"])
        g = f"c{l['record']}"
        src_bodies = lambda c1, c2: [sh.body(a, ct.samples(a) - 1, (0, 0, 0), 0.0, c1), sh.body(b, ct.samples(b) - 1, src[0], src[1], c2)]
        cells = [sh.tile(g, "three_quarter", f"source {a}/{b} last", src_bodies(A, T)),
                 sh.tile(g, "three_quarter", f"HEAD: {la}/{lb} s0", src_bodies(G, G) + [sh.body(la, 0, t1, y1, A), sh.body(lb, 0, tr, yr, T)])]
        ov = l["fitted_override"]
        if ov:
            to, yo = ct.compose(t1, y1, ov["translation_m"], ov["yaw_degrees"])
            cells.append(sh.tile(g, "three_quarter", f"override {ov['translation_m']} / {ov['yaw_degrees']:g}",
                                 src_bodies(G, G) + [sh.body(la, 0, t1, y1, A), sh.body(lb, 0, to, yo, ALT)]))
        s = l["summary_min_median_max"]
        note = (f"Record {l['record']} {label(l['name'])} -> link {l['link']} (target {label(tg['name'])}, master {tg['target_master']}): HEAD actor "
                f"{s['actor_mean_cm'][1]:.0f} cm, receiver {s['receiver_mean_cm'][1]:.0f} cm (median over {len(l['targets'])} targets)")
        if ov:
            note += f"; override receiver {ov['receiver_mean_cm_min_median_max'][1]:.0f} cm"
        sh.row(note, cells)
    sh.write(work)
    return "chained_links"


def main() -> None:
    work = Path(sys.argv[1])
    measure, placed, engine = (ct.read_json(work / n) for n in ("measure.json", "placements.json", "engine.json"))
    sheets = whip_sheets(work, measure, placed) + [tb_sheet(work, measure, placed, engine), chained_sheet(work, placed)]
    ct.write_json(work / "sheets.json", sheets)
    print(f"tiles: {' '.join(sheets)}")


if __name__ == "__main__":
    main()
