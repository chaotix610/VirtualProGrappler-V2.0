"""Render specs (spec_<sheet>.npz/.json) and sheet layouts (layout_<sheet>.json) for the missing 1v1 moves packet,
part 1. Every body is steve_austin.glb (attacker, orange) or aki_man.glb (target, blue) skinned by the Form L retarget,
either in the attacker's clip frame or on an engine probe snapshot (root recovered from the gameplay pelvis); grey is
the pose before a seam (HEAD), green the proposed alternative. The Spec class and the tile layout are the whip-throw
/ perch-grab packet's (tiles.py, imported); ring parts are the RAW is WAR B2 ring.

    python3 -I -B tiles.py <work_dir>     (reads facts.json, measure.json, engine.json, contact.out.json)

Sheets:
  ducking_strike  slot 217, one row per clip: proposed entry from the 12157 kneel rise (grey) to frame 0; the engine's
                  first connecting update at the middle of the hit band (three-quarter and side); the end pose with
                  HEAD's 48 stance (grey) and the proposed next pose (green: CS-D9 kneel rise or lying).
  apron_inside    slots 218 (and 219 controls) on the north apron with the B2 ropes: start from 11745 (grey); the
                  first window sample (side view across the rope plane); the engine's first connecting update with a
                  ring target at the ropes (219: floor target); the end pose with 11745 (grey).
  walking_style   slot 225, one row per clip: four cycle phases with the nearest in-match walk at the aligned phase
                  (grey), side view, plus a three-quarter view.
  second_rope     slot 270 at corner 0 with the B2 corner: perch at HEAD's 56.6 cm climb distance and at the proposed
                  66 cm; HEAD's hit update (engine, along 150 cm, target lying across); HEAD's drawn landing; the
                  proposed aim-compensated landing at the window (Python replica); the exit pose with the next state's
                  clip at the root (HEAD, grey) and rebased at the pelvis (proposed, green).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402
import m1_common as m  # noqa: E402
import m1_measure as ms  # noqa: E402

wp = m.wp
sys.path.insert(0, str(m.WP_SCRIPTS))
import tiles as wpt  # noqa: E402  (whip-throw / perch-grab packet: Spec, VIEWS, PART_C)

A, T, G, ALT = wpt.A, wpt.T, wpt.G, wpt.ALT
wpt.VIEWS.update({"apron_side": [1.0, 0.2, 0.4], "apron_ring": [0.35, 0.45, -1.0], "walk_side": [1.0, 0.15, 0.1]})
AM, RM = m.ACTOR_M, m.RECEIVER_M


def clip_body(sh, model, fid, f, color, t=(0.0, 0.0, 0.0), yaw=0.0, root_motion=True):
    """Clip-frame body as AnimationPlayer draws it relative to the body position (root motion keeps frame 0's
    horizontal pelvis offset)."""
    n = m.samples(fid)
    f = max(0, min(int(f), n - 1))
    shift = np.zeros(3)
    if root_motion:
        d = m.P(fid, f)[0] - m.P(fid, 0)[0]
        shift = -np.array([d[0], 0.0, d[2]])
    v, _ = wp.form_l(model, fid, f, (0.0, 0.0, 0.0), 0.0)
    return sh.verts(model, m.rot_y(v + shift, yaw) + np.asarray(t, float), color) | {"file": fid, "sample": f}


def world_body(sh, model, fid, f, root_m, yaw, color, origin=None):
    v, _ = wp.form_l(model, fid, f, root_m, yaw)
    if origin is not None:
        v = v - origin
    return sh.verts(model, v, color) | {"file": fid, "sample": int(f)}


def contact_index(work: Path) -> dict:
    return {p["id"]: p for p in json.loads((work / "contact.out.json").read_text())["pairs"]}


# ------------------------------------------------------------------------------------------------ 217

def sheet_217(work, meas, engine, contacts) -> str:
    sh = wpt.Spec("ducking_strike", "Slot 217 recovering attack (state 37) - 11 clips, Austin attacker / AKI Man target",
                  "Col 1: proposed entry - 12157 kneel-rise sample (grey) -> clip frame 0 (orange), clip frame. "
                  "Col 2-3: engine probe, first connecting update at the middle of the hit band (three-quarter, side). "
                  "Col 4: last sample (orange), HEAD 48 stance 12519 (grey) and the proposed next pose (green).")
    s = meas["217"]
    for c in s["clips"]:
        fid, n = c["file"], c["samples"]
        e = c["entry"]
        k = e["kneel_rise_best"]["frame"]
        dk = m.P(m.KNEEL_RISE, k)[0] - m.P(m.KNEEL_RISE, 0)[0]
        g = f"e{fid}"
        cells = [sh.tile(g, "three_quarter", f"12157 s{k} -> s0: {e['kneel_rise_best']['rigid_cm']:.1f} cm",
                         [clip_body(sh, AM, m.KNEEL_RISE, k, G), clip_body(sh, AM, fid, 0, A)], mat_y=0.0)]
        mid = c["masters"][0]
        key = next((kk for kk in contacts if kk.startswith(f"217:{mid}:") and ":mid:" in kk), None)
        run = None
        if key:
            entry = key.split(":")[2]
            eff = float(key.split(":")[-1])
            runs = [x for x in engine["runs217"] if x["master"] == mid and x["entry"] == entry and x["facing"] == "toward"
                    and x["hit"] and x["contact"] and not x["errors"]]
            run = min(runs, key=lambda x: abs((x["target_pre"]["pel"][2] - x["start"]["p"][2]) - eff))
        if run:
            ca, ct_ = run["contact"]["actor"], run["contact"]["target"]
            origin = np.array([ca["pel"][0], 0.0, ca["pel"][2]]) / 100.0
            gap = contacts[key]["strike_gap_cm"]
            for view in ("three_quarter", "side"):
                cells.append(sh.tile(f"c{fid}{view}", view, f"hit d {eff:.0f} cm ({entry}) gap {gap:.1f} cm",
                                     [sh.engine(AM, ca, A, origin), sh.engine(RM, ct_, T, origin)], mat_y=wp.MAT_Y))
        else:
            cells += [{"blank": "no engine contact"}, {"blank": "no engine contact"}]
        # The body position does not move at the state change: the last sample is drawn with root motion, the next
        # clip's frame 0 at the same position after the end turn.
        bodies = [clip_body(sh, AM, m.STANCE, 0, G, yaw=c["end_turn"], root_motion=False), clip_body(sh, AM, fid, n - 1, A)]
        cap = f"end {c['end_code']}: 48 {c['exit']['head_48_stance']['rigid_cm']:.0f} cm"
        if "kneel_rise_12157" in c["exit"]:
            bodies.append(clip_body(sh, AM, m.KNEEL_RISE, 0, ALT, yaw=c["end_turn"]))
            cap += f", kneel rise {c['exit']['kneel_rise_12157']['rigid_cm']:.0f}"
        if "lying_49" in c["exit"]:
            bodies.append(clip_body(sh, AM, m.LYING_FACE_UP, 0, ALT, yaw=c["end_turn"], root_motion=False))
            cap += f", lying {c['exit']['lying_49']['rigid_cm']:.0f}"
        cells.append(sh.tile(f"x{fid}", "three_quarter", cap, bodies, mat_y=0.0))
        note = (f"{c['name']} (file {fid}, record {c['record']}, masters {c['masters']}): {n} samples, window {c['window']}, "
                f"end code {c['end_code']} turn {c['end_turn']:+.0f}; pelvis {c['pelvis_y_m'][0]:.2f} -> {c['pelvis_y_m'][1]:.2f} m; "
                f"travel {c['travel_m'][1]:+.2f} m; entry kneel f0 {e['kneel_rise_f0']['rigid_cm']:.1f} / best s{k} "
                f"{e['kneel_rise_best']['rigid_cm']:.1f} / stance {e['stance_12519']['rigid_cm']:.1f} cm")
        sh.row(note, cells)
    sh.write(work)
    return sh.sheet


# ------------------------------------------------------------------------------------------------ 218

def north_parts(sh):
    keep = [p for p in wp.ring_parts() if p["name"].startswith("rope-north-") or p["name"] == "apron-north"]
    return [sh.part(p) for p in keep]


def sheet_218(work, meas, engine, contacts) -> str:
    sh = wpt.Spec("apron_inside", "Slot 218 apron attack into the ring (state 31) and slot 219 controls - north apron, B2 ropes",
                  "Actor on the apron track (radial 2.65 m) facing the ring; ropes at radial 2.283-2.317 m. Col 1: 11745 "
                  "apron stance (grey) -> frame 0. Col 2: first window sample, side view across the rope plane. Col 3: "
                  "engine probe, first connecting update (218: ring target held at the ropes; 219: floor target). "
                  "Col 4: last sample with 11745 (grey).")
    parts = north_parts(sh)
    root = np.array([0.0, wp.MAT_Y, m.APRON_RADIAL])
    for c in meas["218"]["clips"]:
        if c["slot"] not in (218, 219):
            continue
        fid, n = c["file"], c["samples"]
        g = f"a{fid}"
        w0 = c["window"][0]
        cells = [sh.tile(g, "apron_ring", f"11745 -> s0: {c['entry_from_11745']['rigid_cm']:.1f} cm",
                         [world_body(sh, AM, m.APRON_STANCE, 0, root, 180.0, G), world_body(sh, AM, fid, 0, root, 180.0, A)],
                         scenery=parts)]
        st = [x for x in c["strikes_at_window"] if x["frame"] == w0]
        cap = f"s{w0}: limb {min(x['radial_m'] for x in st):.2f} m in, {max(x['height_m'] for x in st):.2f} m up"
        cells.append(sh.tile(f"w{fid}", "apron_side", cap, [world_body(sh, AM, fid, w0, root, 180.0, A)], scenery=parts))
        mid = c["masters"][0]
        depth = 195 if c["slot"] == 218 else 330
        run = next((x for x in engine["runsApron"] if x["slot"] == c["slot"] and x["master"] == mid and x["depth"] == depth
                    and x["facing"] == "toward" and not x["guard"] and x["lateral"] == 0), None)
        if run and run["contact"]:
            key = f"218:{mid}:{depth}"
            gap = f", gap {contacts[key]['strike_gap_cm']:.1f}" if key in contacts else ""
            cells.append(sh.tile(f"h{fid}", "three_quarter",
                                 f"hit: target {abs(run['contact']['target']['pel'][2]):.0f} cm{gap}",
                                 [sh.engine(AM, run["contact"]["actor"], A), sh.engine(RM, run["contact"]["target"], T)],
                                 scenery=parts))
        else:
            cells.append({"blank": "no engine contact"})
        cells.append(sh.tile(f"x{fid}", "apron_ring", f"s{n - 1} -> 11745: {c['exit_to_11745']['rigid_cm']:.1f} cm",
                             [world_body(sh, AM, m.APRON_STANCE, 0, root, 180.0 + c["end_turn"], G),
                              world_body(sh, AM, fid, n - 1, root, 180.0, A)], scenery=parts))
        b = meas["218"]["engine_bands"].get(f"{c['slot']}:{mid}:toward:open:0", {})
        note = (f"slot {c['slot']} {c['name']} (file {fid}, record {c['record']}, master {mid}): {n} samples, window "
                f"{c['window']}, end code {c['end_code']}; deepest joint radial {c['deepest_joint_radial_m']['radial']:.2f} m; "
                f"engine hits {b.get('hit_count')}/{b.get('runs')} at target radial {b.get('hit_target_radial_cm')} cm, "
                f"reaction {b.get('reactions')}")
        sh.row(note, cells)
    sh.write(work)
    return sh.sheet


# ------------------------------------------------------------------------------------------------ 225

def sheet_225(work, meas) -> str:
    sh = wpt.Spec("walking_style", "Slot 225 walking style - 12 entrance walk cycles (in place, zero root travel)",
                  "Cols 1-4: cycle phases 0, 1/4, 1/2, 3/4 (orange) with the nearest in-match forward walk at the "
                  "phase-aligned sample (grey), side view, both pelvises at the origin. Col 5: frame 0, three-quarter.",
                  width=200, height=210)
    for c in meas["225"]["clips"]:
        fid, n = c["file"], c["samples"]
        wf = c["nearest_match_walk"]["file"]
        _, shift = ms.phase_distance(ms.resample(fid), ms.resample(wf))
        nw = m.samples(wf)
        cells = []
        for k, ph in enumerate((0.0, 0.25, 0.5, 0.75)):
            f = int(round(ph * n)) % n
            gfr = int(round(((ph + shift / 32.0) % 1.0) * nw)) % nw
            pa, pw = m.P(fid, f)[0], m.P(wf, gfr)[0]
            cells.append(sh.tile(f"w{fid}", "walk_side", f"s{f} / walk s{gfr}",
                                 [clip_body(sh, AM, wf, gfr, G, t=(-pw[0], 0.0, -pw[2]), root_motion=False),
                                  clip_body(sh, AM, fid, f, A, t=(-pa[0], 0.0, -pa[2]), root_motion=False)], mat_y=0.0))
        cells.append(sh.tile(f"q{fid}", "three_quarter", "s0", [clip_body(sh, AM, fid, 0, A, root_motion=False)], mat_y=0.0))
        note = (f"{c['name']} (file {fid}, record {c['record']}, masters {c['masters']}): {n} samples, end code {c['end_code']}, "
                f"loop seam {c['loop_seam_cm']:.1f} cm, planted-foot slip {c['planted_slip_cm_per_update']:.1f} cm/update; "
                f"nearest in-match walk style {c['nearest_match_walk']['style']} (file {wf}) {c['nearest_match_walk']['pose_cm']:.1f} cm; "
                f"11737 seam {c['entry_from_11737']['rigid_cm']:.1f} cm")
        sh.row(note, cells)
    sh.write(work)
    return sh.sheet


# ------------------------------------------------------------------------------------------------ 270

def corner_scenery(sh):
    keep = [p for p in wp.corner_parts(0) if p["kind"] in ("post", "pad", "bolt")
            or p["name"].startswith("rope-north-") or p["name"].startswith("rope-west-")]
    return [sh.part(p) for p in keep]


def sheet_270(work, meas, engine, contacts) -> str:
    sh = wpt.Spec("second_rope", "Slot 270 second-rope attack (state 116) at corner 0 - 5 clips, B2 corner",
                  "Col 1-2: perch on the middle rope, view from the ring, root at 56.6 cm (HEAD climb distance) and at "
                  "the proposed 66 cm from the corner point, facing the corner. Col 3: HEAD launch (state 123 stand-in, flag 8) first "
                  "hit update, target lying across at 150 cm. Col 4: HEAD drawn landing (last sample). Col 5: proposed "
                  "aim-compensated launch at the window. Col 6: exit - next clip at the root (HEAD, grey) and rebased "
                  "at the pelvis (proposed, green).", width=230, height=210)
    scen = corner_scenery(sh)
    cp = m.corner_point(0)
    out = 45.0
    cm = meas["270"]
    eng = cm["engine"]
    corner_box = [[2.0, 0.9, 2.0], [2.8, 2.3, 2.8]]
    for c in cm["clips"]:
        fid, n = c["file"], c["samples"]
        mid = c["masters"][0]
        fr = c["on_rope_frames"]
        pf = (fr[0] + fr[1]) // 2 if fr else c["t11_t12"][0] - 5
        cells = []
        for d in (0.566, 0.66):
            root = np.array([cp[0] - d * math.sin(math.radians(out)), wp.MAT_Y, cp[1] - d * math.cos(math.radians(out))])
            cells.append(sh.tile(f"p{fid}{d}", "corner_in", f"perch s{pf}, root {d * 100:.1f} cm",
                                 [world_body(sh, AM, fid, pf, root, out, A)], scenery=scen, extra=corner_box))
        run = next((x for x in engine["runs270"] if x["master"] == mid and x["along"] == 150 and x["lie"] == "across"
                    and x["side"] == 0), None)
        if run and run.get("at_lying_hit"):
            key = f"270:{mid}:150"
            gap = contacts.get(key, {}).get("strike_gap_cm")
            cells.append(sh.tile(f"h{fid}", "corner_in", f"HEAD hit t{run['hit_tick']}" + (f", gap {gap:.0f} cm" if gap is not None else ""),
                                 [sh.engine(AM, run["at_lying_hit"]["actor"], A), sh.engine(RM, run["at_lying_hit"]["target"], T)],
                                 scenery=scen))
            p = np.asarray(run["final"]["p"], float) / 100.0   # the dive leaves the root here (rootMotion false)
            stand = np.asarray(run["start"]["p"], float)
            tj = np.asarray(run["target_start"]["j"], float)
            aim = tj[c["dive_aim_joint"] - 1]
            yaw0 = ms.turn_toward(225.0, ms.bearing(aim[0] - stand[0], aim[2] - stand[2]), 20.0) + 180.0
            row = next(x for x in eng["head_rows"] if x["master"] == mid and x["along"] == 150 and x["lie"] == "across" and not x["side"])
            cells.append(sh.tile(f"l{fid}", "corner_in", f"HEAD landing: +{row['overshoot_cm']:.0f} cm past aim",
                                 [world_body(sh, AM, fid, n - 1, (p[0], wp.MAT_Y, p[2]), yaw0, A),
                                  sh.engine(RM, run["target_start"], T)], scenery=scen))
            ms.points_cache[fid] = c["dive_strike_points"]
            prop = ms.simulate(fid, {"t11": c["t11_t12"][0], "t12": c["t11_t12"][1], "w0": c["window"][0]}, stand, aim, tj,
                               [np.asarray(engine["radii"]["steve_austin"]), np.asarray(engine["radii"]["aki_man"])],
                               c["dive_reach"], proposed=eng["aim_offsets_cm"][str(fid)], min_travel=0.0)
            fp = prop["final_p"] / 100.0
            err = float(np.linalg.norm((prop["last_centroid"] - aim)[[0, 2]]))
            cells.append(sh.tile(f"q{fid}", "corner_in", f"proposed s{c['window'][0]}: centroid {err:.0f} cm from aim",
                                 [world_body(sh, AM, fid, c["window"][0], (fp[0], wp.MAT_Y, fp[2]), yaw0, ALT),
                                  sh.engine(RM, run["target_start"], T)], scenery=scen))
            # Exit: last sample, next clip at the root (grey) and rebased under the drawn pelvis (green).
            last_root = (p[0], wp.MAT_Y, p[2])
            seams = c["end_seams"]
            nxt, sname = {2: (m.KNEEL_RISE, "kneel_rise_12157"), 13: (m.STANCE, "stance_12519"),
                          20: (m.LYING_FACE_UP, "lying_12520"), 21: (m.LYING_FACE_DOWN, "lying_12521")}.get(c["end_code"], (None, None))
            bodies = [world_body(sh, AM, fid, n - 1, last_root, yaw0, A)]
            if nxt:
                vlast, jl = wp.form_l(AM, fid, n - 1, last_root, yaw0)
                bodies.append(world_body(sh, AM, nxt, 0, last_root, yaw0 + c["end_turn"], G))
                vn, jn = wp.form_l(AM, nxt, 0, last_root, yaw0 + c["end_turn"])
                shift = np.array([jl[0][0] - jn[0][0], 0.0, jl[0][2] - jn[0][2]])
                bodies.append(sh.verts(AM, vn + shift, ALT))
            at, rb = seams.get(f"{sname}_at_root"), seams.get(f"{sname}_rebased")
            cap = f"exit: root {at['rigid_cm']:.0f} cm, rebased {rb['rigid_cm']:.0f} cm" if at and rb else "exit"
            cells.append(sh.tile(f"x{fid}", "corner_in", cap, bodies, scenery=scen))
        else:
            cells += [{"blank": "no engine run"}] * 4
        s = eng["summary"][str(mid)]
        note = (f"{c['name']} (file {fid}, record {c['record']}, master {mid}): {n} samples, flight t11-t12 {c['t11_t12']}, "
                f"window {c['window']}, end code {c['end_code']} turn {c['end_turn']:+.0f}; reach {c['dive_reach']}, aim joint "
                f"{c['dive_aim_joint']}; sole on rope {c['sole_above_mat_m']} m (rope top {c['middle_rope_top_above_mat_m']:.2f}); "
                f"HEAD overshoot {s['head']['overshoot_cm']} cm, exit pop {s['head']['exit_pop_cm']} cm; proposed centroid "
                f"{s['proposed_min0']['centroid_error_reachable_cm']} cm over {s['proposed_min0']['reachable_runs']} reachable runs")
        sh.row(note, cells)
    sh.write(work)
    return sh.sheet


def main():
    work = Path(sys.argv[1])
    meas = m.read_json(work / "measure.json")
    engine = json.loads((work / "engine.json").read_text())
    contacts = contact_index(work)
    names = [sheet_217(work, meas, engine, contacts), sheet_218(work, meas, engine, contacts), sheet_225(work, meas),
             sheet_270(work, meas, engine, contacts)]
    (work / "sheets.txt").write_text("".join(n + "\n" for n in names))
    print(f"tiles: {len(names)} sheets ({', '.join(names)})")


if __name__ == "__main__":
    main()
