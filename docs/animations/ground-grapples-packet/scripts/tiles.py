"""Contact-sheet render specs from measure.json (one spec per sheet; blender_tool.py renders, build_sheet.py assembles).

    python3 -I -B tiles.py <work_dir>   # measure.json -> render/<sheet>.{npz,json} + render/layout.json

Colours: blue = actor clip (the attacker for openers and continuations, the lying defender for reversals), orange =
receiver clip, grey = the opener's last drawn frame (ghost) in the "current engine" continuation tile.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import gg_common as g  # noqa: E402
import measure as M  # noqa: E402

BLUE = [0.25, 0.45, 1.0, 1.0]
ORANGE = [1.0, 0.45, 0.3, 1.0]
GREY = [0.62, 0.62, 0.64, 1.0]
VIEW = [1.0, 0.55, 0.45]
TILE = 240
SPAN = 3.0

SHEETS = [
    ("01_calibration_package_g", "Calibration: Package G likely placements from the same 12168 kneel"),
    ("02_openers_head_face_up", "Openers, at head / face-up receiver (12520)"),
    ("03_openers_head_face_down_all_fours", "Openers, at head / face-down (12521) and all-fours (12227) receiver"),
    ("04_openers_feet_face_up", "Openers, at feet / face-up receiver (12520)"),
    ("05_openers_feet_face_down_sitting_all_fours", "Openers, at feet / face-down, sitting (12202) and all-fours"),
    ("06_reversals", "Universal ground reversals 237-251 (actor = lying defender, anchored)"),
    ("07_continuations_a", "Hold/pin continuations (GG-D2 re-base, derived placement) and current-engine jump"),
    ("08_continuations_b", "Hold/pin continuations (GG-D2 re-base, derived placement) and current-engine jump"),
]


def opener_sheet(m: dict) -> str:
    if m["family"] == "reversal":
        return "06_reversals"
    end, post = m["class"]
    if (end, post) == ("head", "face_up"):
        return "02_openers_head_face_up"
    if end == "head" and post in ("face_down", "all_fours"):
        return "03_openers_head_face_down_all_fours"
    if (end, post) == ("feet", "face_up"):
        return "04_openers_feet_face_up"
    return "05_openers_feet_face_down_sitting_all_fours"


class Sheet:
    def __init__(self, name: str, title: str):
        self.name, self.title = name, title
        self.arr: dict = {}
        self.tiles: list = []
        self.rows: list = []

    def body(self, key: str, fid: int, s: int, t, yaw: float, color) -> dict:
        self.arr[key] = g.place(g.mesh(fid, s), np.asarray(t, float), yaw).astype(np.float32)
        tk = f"tris{fid}"
        if tk not in self.arr:
            self.arr[tk] = g.tris(fid).astype(np.int32)
        return {"key": key, "tris": tk, "color": color}

    def tile(self, tid: str, bodies: list) -> str:
        self.tiles.append({"id": tid, "view_dir": VIEW, "bodies": bodies})
        return tid

    def pair_row(self, rid: str, label: str, a: int, b: int, t, yaw: float, flags: list | None = None) -> None:
        n = min(M.played(a), M.played(b))
        S = sorted({int(round(v)) for v in np.linspace(0, n, 4)})
        ids, caps = [], []
        for i, s in enumerate(S):
            tid = f"{rid}_{i}"
            ids.append(self.tile(tid, [self.body(f"{tid}a", a, s, [0, 0, 0], 0.0, BLUE),
                                       self.body(f"{tid}b", b, s, t, yaw, ORANGE)]))
            caps.append(f"f{s}/{n}")
        self.rows.append({"label": label, "flags": flags or [], "tiles": ids, "captions": caps})

    def write(self, out: Path) -> None:
        np.savez_compressed(out / f"{self.name}.npz", **self.arr)
        (out / f"{self.name}.json").write_text(json.dumps(
            {"sheet": self.name, "width": TILE, "height": TILE, "span": SPAN, "tiles": self.tiles}))


def fmt_place(t, yaw) -> str:
    def z(v: float) -> float:
        return 0.0 if abs(v) < 0.005 else float(v)
    y = ((float(yaw) + 180.0) % 360.0) - 180.0
    y = 180.0 if abs(y + 180.0) < 0.05 else y
    return f"[{z(t[0]):.2f}, 0, {z(t[2]):.2f}] / {z(y):.1f} deg"


def continuation_row(sh: Sheet, m: dict) -> None:
    c = m["continuation"]
    cm = c["model"]
    a, r, ca, cr = m["actor"], m["receiver"], c["actor"], c["receiver"]
    t_o, y_o = m["placement"]["translation_m"], m["placement"]["yaw_degrees"]
    La, Lr = cm["opener_last_samples"]
    turn = cm["opener_actor_end_turn_deg"]
    d = [cm["rebased"]["rebase_offset_m"][0], 0.0, cm["rebased"]["rebase_offset_m"][1]]
    dp = [cm["actor_root_travel_m"][0], 0.0, cm["actor_root_travel_m"][1]]
    tc, yc = c["placement"]["translation_m"], c["placement"]["yaw_degrees"]
    rid = f"c{c['master']}"

    def recv(dd):
        return list(g.rot_y(np.asarray(tc, float), turn) + np.asarray(dd, float)), g.wrap(turn + yc)

    mid = max(0, min(M.played(ca), M.played(cr)) // 2)
    ids = [sh.tile(f"{rid}_0", [sh.body(f"{rid}_0a", a, La, [0, 0, 0], 0.0, BLUE),
                                sh.body(f"{rid}_0b", r, Lr, t_o, y_o, ORANGE)])]
    tr, yr = recv(d)
    ids.append(sh.tile(f"{rid}_1", [sh.body(f"{rid}_1a", ca, 0, d, turn, BLUE),
                                    sh.body(f"{rid}_1b", cr, 0, tr, yr, ORANGE)]))
    ids.append(sh.tile(f"{rid}_2", [sh.body(f"{rid}_2a", ca, mid, d, turn, BLUE),
                                    sh.body(f"{rid}_2b", cr, mid, tr, yr, ORANGE)]))
    tj, yj = recv(dp)
    ids.append(sh.tile(f"{rid}_3", [sh.body(f"{rid}_3g", a, La, [0, 0, 0], 0.0, GREY),
                                    sh.body(f"{rid}_3h", r, Lr, t_o, y_o, GREY),
                                    sh.body(f"{rid}_3a", ca, 0, dp, turn, BLUE),
                                    sh.body(f"{rid}_3b", cr, 0, tj, yj, ORANGE)]))
    ce, rb = cm["current_engine"], cm["rebased"]
    label = (f"{m['name']} -> {c['master']} cont. slot {c['slot']} | {ca}/{cr} | derived {fmt_place(tc, yc)} | "
             f"{c['status']}{' (Package G reviewed)' if c['reviewed_package_g'] else ''}")
    caps = [f"opener end f{La}", f"cont f0 re-based (step {rb['actor_max_step_cm']:.0f}/{rb['receiver_max_step_cm']:.0f} cm)",
            f"cont f{mid}", f"current engine (jump {ce['actor_max_step_cm']:.0f}/{ce['receiver_max_step_cm']:.0f} cm)"]
    sh.rows.append({"label": label, "flags": c.get("flags", []), "tiles": ids, "captions": caps})


def main(work: Path) -> None:
    data = g.read_json(work / "measure.json")
    out = work / "render"
    out.mkdir(exist_ok=True)
    sheets = {n: Sheet(n, t) for n, t in SHEETS}
    cal = sheets["01_calibration_package_g"]
    for c in data["calibration"]:
        yaw, tz = c["verified"]
        win = c["window_m"]
        cal.pair_row(f"cal{c['receiver']}", f"{c['label']} | {c['actor']}/{c['receiver']} | verified "
                     f"{fmt_place([0, 0, tz], yaw)} | window {win[0]:.2f}-{win[1]:.2f} m | "
                     f"{'in window' if c['verified_in_window'] else 'OUTSIDE window'}",
                     c["actor"], c["receiver"], [0, 0, tz], yaw)
    for m in data["moves"]:
        sh = sheets[opener_sheet(m)]
        t, yaw = m["placement"]["translation_m"], m["placement"]["yaw_degrees"]
        label = (f"{m['name']} ({m['master']}) slots {','.join(map(str, m['slots']))} {m['kind']} | "
                 f"{m['actor']}/{m['receiver']} | {fmt_place(t, yaw)} | {m['status']}"
                 f"{' (Package G reviewed)' if m['reviewed_package_g'] else ''}")
        sh.pair_row(m["key"], label, m["actor"], m["receiver"], t, yaw, m["flags"])
    conts = [m for m in data["moves"] if m["continuation"]]
    half = (len(conts) + 1) // 2
    for i, m in enumerate(conts):
        continuation_row(sheets["07_continuations_a" if i < half else "08_continuations_b"], m)
    layout = []
    for n, _ in SHEETS:
        sheets[n].write(out)
        layout.append({"sheet": n, "title": sheets[n].title, "rows": sheets[n].rows})
    (out / "layout.json").write_text(json.dumps(layout, indent=1))
    print(f"tiles: {len(SHEETS)} sheets, {sum(len(s.tiles) for s in sheets.values())} tiles")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
