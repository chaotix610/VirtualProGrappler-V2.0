"""Builds the Blender render specs (spec_<sheet>.npz/.json), sheet layouts (layout_<sheet>.json) and the overlap spec
(spec_overlap.*) for the dives-and-pins packet from facts.json and measure.json.

    python3 -I tiles.py <work_dir>

Placement sources (no hand-tuned offsets):
* flight tiles: the VPG launch/diving replica in measure.py (root track per update, target root and yaw);
* auto-pin tiles: the target placement derived from the approach-2 hold (12268 rigid-fitted into the cover end,
  composed with the catalog placement of 12269);
* reaction tiles: engine clips at their own root.
Heights are shown relative to the surface the action happens on (the ring mat for in-ring dives, the floor for the
apron dive), with a grey slab at y = 0.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import dv_common as dv  # noqa: E402
import numpy as np  # noqa: E402

MAT = 0.9
D, T, G, A = dv.DIVER_C, dv.TARGET_C, dv.GHOST_C, dv.ALT_C
RED = (0.9, 0.15, 0.15, 1.0)


class Sheet(dv.Spec):
    def __init__(self, name, title, legend, width=300, height=300):
        super().__init__(name, width, height)
        self.title, self.legend, self.rows, self.n = title, legend, [], 0

    def key(self):
        self.n += 1
        return f"v{self.n}"

    def row(self, note, cells):
        self.rows.append({"note": note, "cells": cells})

    def layout(self, out: Path):
        dv.write_json(out / f"layout_{self.sheet}.json", {"title": self.title, "legend": self.legend, "rows": self.rows})


def run_of(meas, rid, dist=150, key="runs"):
    return next(r for r in meas["flight"][rid][key] if r["distance_cm"] == dist)


def at(run, update):
    tr = run["track_update_frame_root_cm"]
    row = next((t for t in tr if t[0] == update), tr[-1])
    return row[1], np.array(row[2:5]) / 100.0


def outcome_root(run):
    """Root the landing outcome clips continue from: the held last sample's root back on the mat (open flight) or
    the closed flight's landing root, with y snapped to the mat (heights relative to the mat)."""
    root = run["open_flight_root_reaches_surface"]
    u = root["update"] if root else run["landing"]["update"]
    _, pos = at(run, u)
    return np.array([pos[0], 0.0, pos[2]]), u


def flight_pair(sh: Sheet, rec, run, update, target_fid=None, target_frame=0, y0=MAT, target_override=None):
    """Diver and target bodies at one update of the flight replica (heights relative to the surface at y0)."""
    frame, pos = at(run, update)
    pos = pos - [0, y0, 0]
    diver = sh.body(sh.key(), rec["actor_file"], frame, pos, run["diver_body_yaw_deg"], D)
    troot = np.array(run["target_root_cm"]) / 100.0 - [0, y0, 0]
    if target_override:
        fid, f, t, yaw, color, wire = target_override
        tgt = sh.body(sh.key(), fid, f, t, yaw, color, wire)
    else:
        tgt = sh.body(sh.key(), target_fid, target_frame, troot, run["target_yaw_deg"], T)
    return diver, tgt, troot


def standing_hits(facts, meas, out):
    sh = Sheet("standing_dive_hits", "Standing-target dives: VPG placeholder vs the source reaction clips",
               "Orange = diver, blue = target. Flight = VPG launch/diving replica (Austin radii, target 1.5 m "
               "ahead, facing the diver). VPG today sets end posture 20 and state 49 on the hit update, so the "
               "target pops to lying in place; the source handler plays the dive-hit reaction 12626 (front) / "
               "12627 (from behind) in state 45. 12105 is the crouch dodge the 121-125 handler starts on a "
               "guarding target (76 steps 3/4) [Inferred].")
    rec = facts["records"]["1605"]
    run = run_of(meas, "1605")
    hit = run["hit"]["update"]
    cells = []
    for view in ("side", "three_quarter", "front", "top"):
        d_, t_, _ = flight_pair(sh, rec, run, hit, dv.STANCE)
        sh.tile(f"fc_{view}", f"fc_{view}", view, "hit", [d_, t_])
        cells.append({"id": f"fc_{view}", "caption": f"{view}: VPG hit update {hit}"})
    sh.row(f"1605 Flying Clothesline (Austin / AKI Man slot 257, state 121) at the VPG hit update {hit}: the "
           f"diver's pelvis is {run['hit']['diver_pelvis_above_mat_cm']:.0f} cm above the mat; four views.", cells)
    for fid, behind, frames in ((12626, False, (0, 8, 18, 36)), (12627, True, (0, 8, 16, 32))):
        cells = []
        for f in frames:
            d_, t_, troot = flight_pair(sh, rec, run, hit + f, target_override=None, target_fid=dv.STANCE)
            yaw = run["target_yaw_deg"] + (180.0 if behind else 0.0)
            tgt = sh.body(sh.key(), fid, f, troot, yaw, T)
            tid = f"r{fid}_{f}"
            sh.tile(f"g{fid}", tid, "three_quarter", f"{fid} {f}", [d_, tgt])
            cells.append({"id": tid, "caption": f"{fid} sample {f} (update {hit + f})"})
        what = "from the front: 2.4 m backward, ends face down (39 -> 49)" if not behind else \
            "from behind (target facing away): 2.45 m forward, ends face down"
        sh.row(f"{fid} dive-hit reaction {what}; started on the hit update, diver continuing its clip.", cells)
    cells = []
    for f in (0, 6, 12, 22):
        d_, t_, troot = flight_pair(sh, rec, run, hit + f - 4, target_fid=dv.STANCE)
        tgt = sh.body(sh.key(), dv.CROUCH_DODGE, f, troot, run["target_yaw_deg"], T)
        tid = f"dodge_{f}"
        sh.tile("dodge", tid, "side", f"12105 {f}", [d_, tgt])
        cells.append({"id": tid, "caption": f"12105 sample {f} (update {hit + f - 4})"})
    sh.row("Guarding target: 12105 crouch dodge (23 updates, pelvis down to 0.64 m, 0.42 m sidestep, 45-degree end "
           "turn, ends standing 48). Started 4 updates before the VPG hit update for illustration.", cells)
    return sh


def lying_hits(facts, meas, out):
    sh = Sheet("lying_dive_hits", "Lying-target dives: VPG hit timing and the source 'hit while lying' clips",
               "Orange = diver, blue = target lying face up (12520) across the dive line (relative yaw 90). VPG's "
               "dive hit test is horizontal with a 0-180 cm height window above the target's lowest joint, so a "
               "lying target is 'hit' while the diver is still near the top of the arc. 'Contact' = first update "
               "a strike joint is within 25 cm of the target's highest joint. Rows 3-5 are the state-99 clips.")
    for rid in ("1617", "1616"):
        rec = facts["records"][rid]
        run = run_of(meas, rid)
        h, l_ = run["hit"]["update"], run["landing"]["update"]
        root = run["open_flight_root_reaches_surface"]
        fam = {s["k"]: s for s in meas["families"][rid]["successors"]}
        cells = []
        d_, t_, _ = flight_pair(sh, rec, run, h, dv.LYING_UP)
        sh.tile(f"g{rid}", f"{rid}_0", "side", "hit", [d_, t_])
        cells.append({"id": f"{rid}_0", "caption": f"VPG hit update {h}"})
        if root:
            u = root["update"]
            d_, t_, _ = flight_pair(sh, rec, run, u, dv.LYING_UP)
            sh.tile(f"g{rid}", f"{rid}_1", "side", "root", [d_, t_])
            cells.append({"id": f"{rid}_1", "caption": f"root back on the mat, update {u}"})
            pos, _ = outcome_root(run)
            cov = fam[1]
            dvr = sh.body(sh.key(), cov["file"], cov["samples"] - 1, pos, run["diver_body_yaw_deg"], D)
            tg = sh.body(sh.key(), dv.LYING_UP, 0, np.array(run["target_root_cm"]) / 100.0 - [0, MAT, 0],
                         run["target_yaw_deg"], T)
            sh.tile(f"g{rid}", f"{rid}_2", "side", "A+1", [dvr, tg])
            cells.append({"id": f"{rid}_2", "caption": f"A+1 {cov['file']} end from that root"})
            d_, t_, _ = flight_pair(sh, rec, run, l_, dv.LYING_UP)
            sh.tile(f"g{rid}", f"{rid}_3", "side", "vpg", [d_, t_])
            cells.append({"id": f"{rid}_3", "caption": f"VPG landing {l_}: pelvis at mat + 20 cm"})
            note = (f"{rid} {rec['name']} (open flight, slots {', '.join(map(str, meas['flight'][rid]['slots']))}): VPG hits "
                    f"at update {h} with the pelvis {run['hit']['diver_pelvis_above_mat_cm']:.0f} cm above the mat. The held "
                    f"last sample's root is back on the mat at update {u}; the landing outcome clips continue from that "
                    f"root. VPG instead keeps falling until the pelvis is 20 cm above the mat (update {l_}).")
        else:
            end_u = max(l_, rec["actor_timing"]["length"])
            d_, t_, _ = flight_pair(sh, rec, run, end_u, dv.LYING_UP)
            sh.tile(f"g{rid}", f"{rid}_1", "side", "land", [d_, t_])
            cells.append({"id": f"{rid}_1", "caption": f"landing / clip end, update {end_u}"})
            pos, _ = outcome_root(run)
            troot = np.array(run["target_root_cm"]) / 100.0 - [0, MAT, 0]
            for k, cap in ((1, "A+1 hit-rise end"), (3, "A+3 miss end")):
                s_ = fam[k]
                dvr = sh.body(sh.key(), s_["file"], s_["samples"] - 1, pos, run["diver_body_yaw_deg"], D)
                tg = sh.body(sh.key(), dv.LYING_UP, 0, troot, run["target_yaw_deg"], T)
                sh.tile(f"g{rid}", f"{rid}_{k + 1}", "side", cap, [dvr, tg])
                cells.append({"id": f"{rid}_{k + 1}", "caption": f"{cap} {s_['file']}"})
            note = (f"{rid} {rec['name']} (closed flight, Austin / AKI Man in-ring slot 261): VPG hits at update {h} "
                    f"with the pelvis {run['hit']['diver_pelvis_above_mat_cm']:.0f} cm above the mat; the clip ends at "
                    f"update {end_u} on hands and knees (end code 0 -> 48 in VPG); A+1 / A+3 are the source's hit and "
                    f"miss continuations.")
        sh.row(note, cells)
    for fid, frames, note in ((12106, (0, 6, 12, 22), "12106 'hit while lying, by a splash': face-up bounce in place, ends 20 -> 49"),
                              (12107, (0, 7, 14, 20), "12107 'hit while lying, kind 1': face up, rolls 1.5 m sideways, ends 20 -> 49"),
                              (12108, (0, 9, 18, 25), "12108 'hit while lying, other side': face down, rolls 1.58 m, ends 21 -> 49")):
        cells = []
        for f in frames:
            tgt = sh.body(sh.key(), fid, f, (0, 0, 0), 0.0, T)
            tid = f"r{fid}_{f}"
            sh.tile(f"g{fid}", tid, "three_quarter", f"{fid} {f}", [tgt])
            cells.append({"id": tid, "caption": f"{fid} sample {f}"})
        sh.row(note + ".", cells)
    return sh


def pin_parts(meas, rid):
    ap = meas["auto_pin"]["records"][rid]
    cover, best = ap["cover_file"], ap["best_hold"]
    tt, tyaw = np.array(ap["target_in_diver_frame"]["translation_m"]), ap["target_in_diver_frame"]["yaw_deg"]
    fit = ap["hold_into_cover_frame"]
    return ap, cover, best, tt, tyaw, np.array(fit["translation_m"]), fit["yaw_deg"]


def auto_pin_entry(facts, meas, out):
    sh = Sheet("auto_pin_entry", "endsInPin auto-pin: cover landing vs the approach-2 pin hold",
               "Orange = diver cover clip (record actor + 1) at its last sample; blue = target lying face up "
               "(12520) at the placement implied by the approach-2 hold (12268 rigid-fitted into the cover end, "
               "composed with 12269's catalog placement [0.35, 0, 1.03] m / 90 deg); green wire = hold 12268 "
               "placed by that fit. Grey wire (last column) = where VPG's flight leaves the same cover pose: the "
               "diver root lands on the target's aim joint, so the body overshoots by the aim offset.")
    for rid in ("1617", "1627", "1633", "1638"):
        ap, cover, best, tt, tyaw, ft, fyaw = pin_parts(meas, rid)
        last = dv.samples(cover) - 1
        cells = []
        for view in ("three_quarter", "top"):
            dvr = sh.body(sh.key(), cover, last, (0, 0, 0), 0.0, D)
            tg = sh.body(sh.key(), dv.LYING_UP, 0, tt, tyaw, T)
            tid = f"{rid}_{view}"
            sh.tile(tid, tid, view, view, [dvr, tg])
            cells.append({"id": tid, "caption": f"{cover} end, {view}"})
        dvr = sh.body(sh.key(), cover, last, (0, 0, 0), 0.0, D)
        tg = sh.body(sh.key(), dv.LYING_UP, 0, tt, tyaw, T)
        hold = sh.body(sh.key(), best, 0, ft, fyaw, A, wire=True)
        sh.tile(f"{rid}_hold", f"{rid}_hold", "side", "hold", [dvr, tg, hold])
        cells.append({"id": f"{rid}_hold", "caption": f"vs hold {best} ({ap['cover_end_vs_holds'][str(best)][0]} cm)"})
        aim = ap["target_aim_joint_offset_from_diver_root_m"]
        ghost = sh.body(sh.key(), cover, last, (aim[0], 0, aim[1]), 0.0, G, wire=True)
        dvr = sh.body(sh.key(), cover, last, (0, 0, 0), 0.0, D)
        tg = sh.body(sh.key(), dv.LYING_UP, 0, tt, tyaw, T)
        sh.tile(f"{rid}_vpg", f"{rid}_vpg", "top", "vpg", [dvr, tg, ghost])
        cells.append({"id": f"{rid}_vpg", "caption": f"VPG landing: +{ap['target_aim_joint_offset_from_diver_root_cm']:.0f} cm"})
        sh.row(f"{rid} {ap['name']}: cover {cover} ({ap['cover_samples']} samples) ends {ap['cover_end_vs_holds'][str(best)][0]} cm "
               f"from hold {best}; target at {list(tt)} m / {tyaw} deg in the diver frame "
               f"({ap['target_vs_12520_at_placement_cm']} cm from 12269's first pose).", cells)
    return sh


def auto_pin_outcomes(facts, meas, out):
    sh = Sheet("auto_pin_outcomes", "Dive landing families: cover, roll-off, miss, no-pin rise, kick-out and release",
               "Orange = diver, blue = target 12520 at the cover placement (rows 1-3) or at the VPG flight landing "
               "(row 4, outcome clips from the root back on the mat). The record's '(opponent)' file and the unnamed files after it are the diver's own landing "
               "outcomes (actor + 1 .. + 4). Green = the pin hold / release pair at 12269's catalog placement.")
    rid = "1617"
    fam = meas["families"][rid]
    ap, cover, best, tt, tyaw, ft, fyaw = pin_parts(meas, rid)
    succ = {s["k"]: s for s in fam["successors"]}
    pl_t, pl_yaw = (dv.catalog_entry(best + 1) or {})["placement"]["translation_m"], \
        (dv.catalog_entry(best + 1) or {})["placement"]["yaw_degrees"]
    rt_t, rt_yaw = dv.compose(ft, fyaw, pl_t, pl_yaw)
    n = dv.samples(cover)
    entry_r = best - 1
    cells = []
    for i, f in enumerate((0, n // 2, n - 1)):
        dvr = sh.body(sh.key(), cover, f, (0, 0, 0), 0.0, D)
        rf = round(f * (dv.samples(entry_r) - 1) / max(1, n - 1))
        tg = sh.body(sh.key(), entry_r, rf, rt_t, rt_yaw, T)
        tid = f"cov_{i}"
        sh.tile("cov", tid, "three_quarter", "cover", [dvr, tg])
        cells.append({"id": tid, "caption": f"{cover} s{f} + {entry_r} s{rf}"})
    h = sh.body(sh.key(), best, 0, ft, fyaw, A)
    hr = sh.body(sh.key(), best + 1, 0, rt_t, rt_yaw, T)
    sh.tile("cov", "cov_hold", "three_quarter", "hold", [h, hr])
    cells.append({"id": "cov_hold", "caption": f"hold {best}/{best + 1} s0 (rebased)"})
    sh.row(f"{rid} Body Splash pin entry: the diver plays cover {cover} while the target plays the approach-2 "
           f"receiver entry {entry_r} (time-scaled here), then both switch to the hold loop {best}/{best + 1} "
           f"after a {abs(ap['pelvis_rebase_m'][2]) * 100:.0f} cm pelvis rebase.", cells)
    cells = []
    ko, rel = ap["release"]["kick_out"], ap["release"]["release"]
    for i, (a, f) in enumerate(((ko[0], 0), (ko[0], dv.samples(ko[0]) // 2), (ko[0], dv.samples(ko[0]) - 1),
                                (rel[0], dv.samples(rel[0]) - 1))):
        dvr = sh.body(sh.key(), a, f, ft, fyaw, A)
        tg = sh.body(sh.key(), a + 1, min(f, dv.samples(a + 1) - 1), rt_t, rt_yaw, T)
        tid = f"rel_{i}"
        sh.tile("rel", tid, "three_quarter", "release", [dvr, tg])
        cells.append({"id": tid, "caption": f"{a}/{a + 1} s{f}"})
    sh.row(f"Pin end: kick-out {ko[0]}/{ko[1]} (samples 0, mid, last) and release {rel[0]}/{rel[1]} (last); "
           f"both start {ap['release']['hold_end_to_kick_out_start_cm'][0]} cm from the hold loop's end.", cells)
    cells = []
    for k in (2, 3, 4):
        s = succ[k]
        dvr = sh.body(sh.key(), s["file"], s["samples"] - 1, (0, 0, 0), 0.0, D)
        tg = sh.body(sh.key(), dv.LYING_UP, 0, tt, tyaw, T)
        tid = f"k{k}"
        sh.tile("fam", tid, "three_quarter", s["role"], [dvr, tg])
        cells.append({"id": tid, "caption": f"A+{k} {s['file']}: {s['role'][:34]}"})
    s4 = succ[4]
    ho = s4["handoff"][0]
    dvr = sh.body(sh.key(), ho["file"], 0, (0, 0, 0), ho["turn_deg"] * 0.0, D)
    tg = sh.body(sh.key(), dv.LYING_UP, 0, tt, tyaw, T)
    sh.tile("fam", "k4h", "three_quarter", "handoff", [dvr, tg])
    cells.append({"id": "k4h", "caption": f"A+4 hands off to {ho['file']} ({ho['pose_cm']} cm)"})
    sh.row("No-pin outcomes with the target in place: A+2 rolls off and lies beside the target, A+3 is the miss crash "
           "(drawn here with the target present: it sinks into the target, so it is the empty-mat miss), A+4 rises "
           "to hands and knees and hands off to a getting-up/pin clip.", cells)
    rid2 = "1621"
    rec2 = facts["records"][rid2]
    run = run_of(meas, rid2)
    fam2 = {s["k"]: s for s in meas["families"][rid2]["successors"]}
    l_ = run["landing"]["update"]
    cells = []
    end_u = max(l_, rec2["actor_timing"]["length"])
    d_, t_, troot = flight_pair(sh, rec2, run, end_u, dv.LYING_UP)
    sh.tile("np", "np_a", "three_quarter", "actor end", [d_, t_])
    cells.append({"id": "np_a", "caption": f"actor {rec2['actor_file']} end (update {end_u})"})
    pos, root_u = outcome_root(run)
    for k, label in ((1, "A+1 hit-rise end"), (3, "A+3 miss end")):
        s = fam2[k]
        dvr = sh.body(sh.key(), s["file"], s["samples"] - 1, pos, run["diver_body_yaw_deg"], D)
        tg = sh.body(sh.key(), dv.LYING_UP, 0, troot, run["target_yaw_deg"], T)
        tid = f"np_{k}"
        sh.tile("np", tid, "three_quarter", label, [dvr, tg])
        cells.append({"id": tid, "caption": f"{label} {s['file']}"})
    ho = fam2[1]["handoff"][1]
    dvr = sh.body(sh.key(), ho["file"], 0, pos, run["diver_body_yaw_deg"], D)
    tg = sh.body(sh.key(), dv.LYING_UP, 0, troot, run["target_yaw_deg"], T)
    sh.tile("np", "np_h", "three_quarter", "handoff", [dvr, tg])
    cells.append({"id": "np_h", "caption": f"A+1 hands off to {ho['file']} ({ho['pose_cm']} cm)"})
    sh.row(f"{rid2} {rec2['name']} (non-pin lying dive): actor end at the VPG landing (update {end_u}), then A+1 "
           f"hit-and-rise, A+3 miss crash and the getting-up clip A+1 hands off to, all from the root the held last "
           f"sample has when it is back on the mat (update {root_u}).", cells)
    return sh


def pin_sweep(facts, meas, out):
    sh = Sheet("pin_alignment_sweep", "Auto-pin alignment: what each anchoring choice has to move (Body Splash 1617)",
               "Top views. Blue = the lying target as it lies at four relative yaws; grey wire = the cover end "
               "where VPG's flight leaves it; orange = the cover end where the hold placement needs it with the "
               "target anchored. Row 2 steers the flight so the aim offset is already corrected at launch.")
    rid = "1617"
    ap, cover, best, tt, tyaw, ft, fyaw = pin_parts(meas, rid)
    rec = facts["records"][rid]
    aim = rec["dive_aim_joint"] - 1
    L = dv.P(dv.LYING_UP, 0)
    last = dv.samples(cover) - 1
    T_aim = dv.place(dv.P(best + 1, -1), tt, tyaw)[aim]
    sweep = {s["relative_yaw_deg"]: s for s in ap["sweep"]}
    for steered in (False, True):
        cells = []
        for theta in (0, 90, 180, 270):
            abd = dv.rot_y(L[aim], theta)
            base = np.array([T_aim[0], 0.0, T_aim[2]]) if steered else np.zeros(3)
            tpos = base - np.array([abd[0], 0.0, abd[2]])
            f_yaw = theta - tyaw
            f_pos = tpos - dv.rot_y(np.asarray(tt, float), f_yaw)
            ghost = sh.body(sh.key(), cover, last, (0, 0, 0), 0.0, G, wire=True)
            need = sh.body(sh.key(), cover, last, f_pos, f_yaw, D)
            tg = sh.body(sh.key(), dv.LYING_UP, 0, tpos, theta, T)
            tid = f"{'s' if steered else 'v'}{theta}"
            sh.tile(tid, tid, "top", tid, [tg, ghost, need],
                    marks=[{"pos": [0.0, 0.05, 0.0], "color": list(RED), "half": 0.04}])
            k = "steered_anchor_target_diver_moves_cm" if steered else "anchor_target_diver_moves_cm"
            cells.append({"id": tid, "caption": f"rel yaw {theta}: moves {sweep[theta][k]:.0f} cm, turns "
                                                f"{sweep[theta]['anchor_target_diver_turn_deg']:.0f} deg"})
        sh.row(("Steered launch (VPG design): root aimed so the cover's expected aim offset is met; only the yaw "
                "mismatch is left." if steered else
                "VPG flight as written: diver root (red cube) lands on the target's aim joint (lower abdomen)."), cells)
    return sh


def apron_271(facts, meas, out):
    sh = Sheet("apron_dive_271", "Apron dive 271 (state 117): launch facing and landing height",
               "Side views, Dropping Elbow 1663 (Austin / AKI Man slot 271), standing target on the floor "
               "1.0 m out, heights relative to the floor (apron and ring at 0.9 m). Both slot-271 clips travel -Z "
               "in their own frame (1.21 m / 1.13 m), and MOVE-SYSTEM section 10.2 reverses the strike direction for "
               "slots 269-271.")
    rid = "1663"
    rec = facts["records"][rid]
    fl = meas["flight"][rid]
    length = rec["actor_timing"]["length"]
    for key, label in (("runs", "VPG today (facing the target, root lowered to the floor)"),
                       ("runs_reversed", "reversed (+180 deg, like flag 8), root still lowered to the floor"),
                       ("runs_reversed_apron_root", "reversed, root kept on the apron (the clip's own drop lands it)")):
        run = run_of(meas, rid, 100, key)
        cells = []
        for u in (8, 14, 20, length):
            d_, t_, _ = flight_pair(sh, rec, run, u, dv.STANCE, y0=0.0)
            tid = f"{key}_{u}"
            sh.tile("apron", tid, "side", f"update {u}", [d_, t_])
            cells.append({"id": tid, "caption": f"update {u}" + (" (clip end)" if u == length else "")})
        hit = run["hit"]
        end_p = fl["clip_end_pelvis_above_floor_cm"]["root_kept_on_apron" if key.endswith("apron_root")
                                                      else "vpg_landing_code_2"]
        sh.row(f"{label}: " + (f"hit at update {hit['update']}" if hit else "no update connects") +
               f"; the clip ends with the pelvis {abs(end_p):.0f} cm {'above' if end_p >= 0 else 'below'} the floor.", cells)
    return sh


def overlap_spec(facts, meas, out):
    sp = dv.Spec("overlap")
    for rid, ap in meas["auto_pin"]["records"].items():
        _, cover, best, tt, tyaw, ft, fyaw = pin_parts(meas, rid)
        fam = {s["k"]: s for s in meas["families"][rid]["successors"]}
        for k in (1, 2, 3, 4):
            s = fam[k]
            dvr = sp.body(f"{rid}_{k}_d", s["file"], s["samples"] - 1, (0, 0, 0), 0.0)
            tg = sp.body(f"{rid}_{k}_t", dv.LYING_UP, 0, tt, tyaw)
            sp.tile("o", f"{rid}_A{k}", "top", f"{rid} A+{k} {s['file']} end vs 12520 at the cover placement", [dvr, tg])
        aim = ap["target_aim_joint_offset_from_diver_root_m"]
        dvr = sp.body(f"{rid}_vpg_d", cover, dv.samples(cover) - 1, (aim[0], 0, aim[1]), 0.0)
        tg = sp.body(f"{rid}_vpg_t", dv.LYING_UP, 0, tt, tyaw)
        sp.tile("o", f"{rid}_vpg", "top", f"{rid} cover end where VPG's flight leaves it vs the target", [dvr, tg])
    for best in (12268,):
        e = dv.catalog_entry(best + 1)["placement"]
        h = sp.body("hold_d", best, 0, (0, 0, 0), 0.0)
        hr = sp.body("hold_t", best + 1, 0, e["translation_m"], e["yaw_degrees"])
        sp.tile("o", "hold_12268", "top", "hold 12268 vs 12269 at its catalog placement (reference)", [h, hr])
    for rid, fl in meas["flight"].items():
        if fl["state_modelled"] != 123 or rid in meas["auto_pin"]["records"]:
            continue
        rec = facts["records"][rid]
        run = run_of(meas, rid)
        pos, _ = outcome_root(run)
        frame = rec["actor_timing"]["length"]
        troot = np.array(run["target_root_cm"]) / 100.0 - [0, MAT, 0]
        fam = {s["k"]: s for s in meas["families"][rid]["successors"]}
        for k, (fid, f) in {0: (rec["actor_file"], frame), 1: (fam[1]["file"], fam[1]["samples"] - 1),
                            3: (fam[3]["file"], fam[3]["samples"] - 1)}.items():
            dvr = sp.body(f"{rid}_f{k}_d", fid, f, pos, run["diver_body_yaw_deg"])
            tg = sp.body(f"{rid}_f{k}_t", dv.LYING_UP, 0, troot, run["target_yaw_deg"])
            sp.tile("o", f"{rid}_F{k}", "top", f"{rid} {'actor' if k == 0 else f'A+{k}'} {fid} end from the landing "
                                               f"root on the mat (1.5 m flight, relative yaw 90) vs 12520", [dvr, tg])
    sp.write(out)
    return len(sp.tiles)


def main():
    out = Path(sys.argv[1])
    facts = dv.read_json(out / "facts.json")
    meas = dv.read_json(out / "measure.json")
    names = []
    for build in (standing_hits, lying_hits, auto_pin_entry, auto_pin_outcomes, pin_sweep, apron_271):
        sh = build(facts, meas, out)
        sh.write(out)
        sh.layout(out)
        names.append(f"{sh.sheet}:{len(sh.tiles)}")
    n = overlap_spec(facts, meas, out)
    print("tiles: " + ", ".join(names) + f"; overlap tiles {n}")


if __name__ == "__main__":
    main()
