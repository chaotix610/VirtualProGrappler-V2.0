"""Builds the contact-sheet render specs from detail.json and endings.json, renders them in headless Blender and
assembles the PNGs.

    python3 -I -B figures.py <work_dir> <screenshots_dir> <blender>

Every tile has its own camera (close-up). Bodies are the character meshes posed by Form L (rgp_common): the -1A
actor in orange, the receiver in blue, a pose being replaced or compared in grey, a second comparison pose in green.
Red boxes mark the deepest penetration beyond the allowance (promote.py deepest_point) at that sample in the first model
order (steve_austin.glb actor, aki_man.glb receiver). The attempt frame is the actor's: the actor's clip at the
origin, the receiver's clip placed by translation_m and yaw_degrees (to_actor_frame).
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import sheets as SH  # noqa: E402
import numpy as np  # noqa: E402

c = g.c
W, H = 300, 260
KEYS = ("connect", "peak", "impact", "end")


def pair(sh: SH.Sheet, f: dict, k: int, t, yaw: float, order=0) -> list[dict]:
    an, rn = (("steve_austin", "aki_man"), ("aki_man", "steve_austin"))[order]
    ka = min(k, c.samples(f["actor"]) - 1)
    kr = min(k, c.samples(f["receiver"]) - 1)
    return [sh.body(an, f["actor"], ka, (0, 0, 0), 0.0, SH.ACTOR_C), sh.body(rn, f["receiver"], kr, t, yaw, SH.RECV_C)]


def boxes(mark) -> list[dict]:
    return [SH.marker(mark[1])] if mark else []


def family_sheet(work: Path, mid: int, sel: dict, det: dict) -> SH.Sheet:
    f = g.family_rows()[mid]
    t0, yaw = f["catalog_placement"]["translation_m"], f["catalog_placement"]["yaw_degrees"]
    ch = sel["chosen"]
    tc = [ch["x"], 0.0, ch["d"]]
    keys = det["key_frames"]
    tag = f"{f['name']} ({mid}, slot {f['slot']}, {f['actor']}/{f['receiver']})"
    sh = SH.Sheet(f"family_{mid}", tag, "Orange: -1A actor (steve_austin.glb in rows 1-3, aki_man.glb in row 4). Blue: "
                  "receiver. Red box: deepest penetration beyond the allowance (4 cm core, 8 cm limb). Each tile has its own "
                  "close-up camera; the grey slab is the mat.", W, H)
    b = det["base"]["worst"]
    note = (f"RG-D6 placement x {t0[0]:+.2f} d {t0[2]:.2f} yaw {yaw:.0f}: clip mean {b['clip_mean_cm']} cm, p90 "
            f"{b['clip_p90_cm']} cm, grip {b['grip_cm']} cm (worse model order). Key samples: connect 0, peak contact "
            f"{keys['peak']}, impact {keys['impact']}, end {keys['end']}. Three-quarter view.")
    sh.row(note, [sh.tile(f"a{k}", "three_quarter", f"{k} s{keys[k]}" + (f" +{m[0]}cm" if (m := det['markers'][k]['base']) else ""),
                          pair(sh, f, keys[k], t0, yaw), boxes(det["markers"][k]["base"])) for k in KEYS])
    sh.row("RG-D6 placement, side view (camera on the actor's +X side).",
           [sh.tile(f"b{k}", "side", f"{k} s{keys[k]}", pair(sh, f, keys[k], t0, yaw), boxes(det["markers"][k]["base"])) for k in KEYS])
    if sel["changed"]:
        cw = det["chosen"]["worst"]
        sh.row(f"Refined placement x {tc[0]:+.2f} d {tc[2]:.2f} (offset {sel['chosen']['offset_m']}): clip mean "
               f"{cw['clip_mean_cm']} cm, p90 {cw['clip_p90_cm']} cm, grip {cw['grip_cm']} cm. Three-quarter view.",
               [sh.tile(f"c{k}", "three_quarter", f"{k} s{keys[k]}" + (f" +{m[0]}cm" if (m := det['markers'][k]['chosen']) else ""),
                        pair(sh, f, keys[k], tc, yaw), boxes(det["markers"][k]["chosen"])) for k in KEYS])
    else:
        sh.row("RG-D6 placement, front view (camera ahead of the actor, on its +Z side).",
               [sh.tile(f"c{k}", "front", f"{k} s{keys[k]}", pair(sh, f, keys[k], t0, yaw), boxes(det["markers"][k]["base"]))
                for k in KEYS])
    tp = tc if sel["changed"] else t0
    sh.row(f"Swapped models (aki_man.glb actor, steve_austin.glb receiver) at the {'refined' if sel['changed'] else 'RG-D6'} "
           "placement, three-quarter view.",
           [sh.tile(f"d{k}", "three_quarter", f"{k} s{keys[k]}", pair(sh, f, keys[k], tp, yaw, 1)) for k in KEYS])
    return sh


def calibration_sheet(sel: dict, det: dict) -> SH.Sheet:
    sh = SH.Sheet("calibration", "Approved likely -1A families at their RG-D6 placements (the acceptance envelope)",
                  "Orange: -1A actor (steve_austin.glb). Blue: receiver (aki_man.glb). Red box: deepest penetration beyond "
                  "the allowance. Peak contact and impact samples, three-quarter and side views.", W, H)
    for mid in g.CALIBRATION:
        f = g.family_rows()[mid]
        t0, yaw = f["catalog_placement"]["translation_m"], f["catalog_placement"]["yaw_degrees"]
        d = det[str(mid)]
        keys, w = d["key_frames"], d["base"]["worst"]
        sh.row(f"{f['name']} ({mid}, {f['actor']}/{f['receiver']}) x {t0[0]:+.2f} d {t0[2]:.2f} yaw {yaw:.0f}: clip mean "
               f"{w['clip_mean_cm']} cm, p90 {w['clip_p90_cm']} cm, grip {w['grip_cm']} cm.",
               [sh.tile(f"{mid}{k}{v}", v, f"{k} s{keys[k]} {v.replace('three_quarter', '3/4')}", pair(sh, f, keys[k], t0, yaw),
                        boxes(d["markers"][k]["base"]))
                for k in ("peak", "impact") for v in ("three_quarter", "side")])
    return sh


def ending_bodies(sh: SH.Sheet, model: str, fid: int, nxt: int, turn: float, alt: int | None = None) -> list[dict]:
    """Last sample of fid (orange) and next sample 0 turned by the engine end turn (grey), pelvises aligned at the
    origin horizontally; heights as authored."""
    ch = g.character(model)
    E, T = c.P(fid, -1), c.P(nxt, 0)
    ve = ch.pose(fid, c.samples(fid) - 1) - np.array([E[0, 0], 0.0, E[0, 2]])
    vt = c.rot_y(ch.pose(nxt, 0) - np.array([T[0, 0], 0.0, T[0, 2]]), turn)
    out = [sh.verts(model, ve, SH.ACTOR_C), sh.verts(model, vt, SH.GHOST_C)]
    if alt is not None:
        A = c.P(alt, 0)
        out.append(sh.verts(model, c.rot_y(ch.pose(alt, 0) - np.array([A[0, 0], 0.0, A[0, 2]]), turn), SH.ALT_C))
    return out


def lying_sheet(end: dict) -> SH.Sheet:
    sh = SH.Sheet("lying_actor_exits", "Lying -1A actor exits: last sample against the state-49 pose (ACTOR_LYING_FILES)",
                  "Orange: the -1A actor's last sample. Grey: the state-49 pose of its end code (20 -> 12877, 38 -> 12895) "
                  "at the engine end turn, pelvises aligned horizontally (the DEV-06 3-tick render blend covers the seam). "
                  "steve_austin.glb in the first two tiles, aki_man.glb in the last two.", W, H)
    for r in end["lying_actors"]:
        sh.row(f"{r['name']} {r['file']} code {r['end_code']} -> {r['next_file']}: joint mean {r['joint_cm_engine_turn']} cm "
               f"(best yaw {r['best_yaw']}), vertex mean / max {r['steve_austin']['vertex_mean_cm']} / "
               f"{r['steve_austin']['vertex_max_cm']} cm (Austin), {r['aki_man']['vertex_mean_cm']} / {r['aki_man']['vertex_max_cm']} "
               f"cm (AKI); {r['blend_cm_per_sample']} cm per blended sample.",
               [sh.tile(f"{r['file']}{m}{v}", v, f"{m.split('_')[0]} {v.replace('three_quarter', '3/4')}",
                        ending_bodies(sh, m, r["file"], r["next_file"], r["engine_turn"]))
                for m in g.MODELS for v in ("three_quarter", "top")])
    return sh


def thf_sheet(sel: dict, det: dict, end: dict) -> SH.Sheet:
    f = g.family_rows()[3710]
    t0, yaw = f["catalog_placement"]["translation_m"], f["catalog_placement"]["yaw_degrees"]
    d, e = det["3710"], end["two_handed_facebuster"]
    keys = d["key_frames"]
    turn = f["actor_timing"]["end_turn"]
    sh = SH.Sheet("two_handed_facebuster", "Two-Handed Facebuster (3710, slot 105, 16770/16771): contact and the code-13 ending",
                  "Rows 1-2: orange -1A actor, blue receiver. Rows 3-4: orange = 16770 last sample; grey = stance "
                  "12519 sample 0 (what endState(13) = 48 plays) at the engine turn; green = kneel rise 12157 (code 2's path).", W, H)
    bw = d["base"]["worst"]
    sh.row(f"RG-D6 x {t0[0]:+.2f} d {t0[2]:.2f} yaw {yaw:.0f}: clip mean {bw['clip_mean_cm']} cm, p90 {bw['clip_p90_cm']} cm, "
           f"grip {bw['grip_cm']} cm; entry fails at body contact 93-95 cm. Three-quarter view.",
           [sh.tile(f"a{k}", "three_quarter", f"{k} s{keys[k]}", pair(sh, f, keys[k], t0, yaw), boxes(d["markers"][k]["base"]))
            for k in KEYS])
    ch = sel["3710"]["chosen"]
    tc = [ch["x"], 0.0, ch["d"]]
    cw = d["chosen"]["worst"]
    sh.row(f"Connect-repaired placement x {tc[0]:+.2f} d {tc[2]:.2f} (clean 62-95 cm connect): clip mean {cw['clip_mean_cm']} "
           f"cm, p90 {cw['clip_p90_cm']} cm, grip {cw['grip_cm']} cm. Side view.",
           [sh.tile(f"b{k}", "side", f"{k} s{keys[k]}", pair(sh, f, keys[k], tc, yaw), boxes(d["markers"][k]["chosen"]))
            for k in KEYS])
    st, kr = e["stance"], e["kneel_rise"]
    sh.row(f"End code 13 at turn {turn}: stance seam {st['joint_cm_engine_turn']} cm joint mean (vertex mean "
           f"{st['steve_austin']['vertex_mean_cm']} cm Austin); kneel-rise seam {kr['joint_cm_engine_turn']} cm. steve_austin.glb.",
           [sh.tile(f"e{v}", v, v.replace("three_quarter", "3/4"), ending_bodies(sh, "steve_austin", 16770, c.STANCE, turn, c.KNEEL_RISE))
            for v in ("three_quarter", "side", "front", "top")])
    s13 = end["code13_survey"]
    ref = next(r for r in s13["by_file"] if r["file"] == 14075)
    sh.row(f"For comparison, Last Ride 14075 (code 13, {ref['stance_cm']} cm) against stance, and 16770 on aki_man.glb. "
           f"All {s13['files']} code-13 files end {s13['stance_cm_percentiles']['10']}-{s13['stance_cm_max']} cm from stance.",
           [sh.tile("f14075a", "three_quarter", "14075 3/4", ending_bodies(sh, "steve_austin", 14075, c.STANCE, ref["engine_turn"])),
            sh.tile("f14075b", "side", "14075 side", ending_bodies(sh, "steve_austin", 14075, c.STANCE, ref["engine_turn"])),
            sh.tile("faki_a", "three_quarter", "16770 aki 3/4", ending_bodies(sh, "aki_man", 16770, c.STANCE, turn)),
            sh.tile("faki_b", "side", "16770 aki side", ending_bodies(sh, "aki_man", 16770, c.STANCE, turn))])
    return sh


def facing_sheet(sel: dict, det: dict) -> SH.Sheet:
    f = g.family_rows()[3600]
    t0, yaw = f["catalog_placement"]["translation_m"], f["catalog_placement"]["yaw_degrees"]
    o = sel["3600"]["opposite_facing_best"]
    to, yo = [o["x"], 0.0, o["d"]], (yaw + 180) % 360
    d = det["3600"]
    keys = d["key_frames"]
    od = d["opposite_facing_detail"]["worst"]
    sh = SH.Sheet("rock_spinning_ddt_facing", "Rock Spinning DDT (3600, 16750/16751): receiver yaw 180 (slot 104 facing) vs 0",
                  "Orange: -1A actor (steve_austin.glb). Blue: receiver (aki_man.glb). Red box: deepest penetration beyond "
                  "the allowance.", W, H)
    sh.row(f"Yaw {yaw:.0f} (RG-D6, receiver faces the runner) x {t0[0]:+.2f} d {t0[2]:.2f}, three-quarter view.",
           [sh.tile(f"a{k}", "three_quarter", f"{k} s{keys[k]}", pair(sh, f, keys[k], t0, yaw), boxes(d["markers"][k]["base"]))
            for k in KEYS])
    sh.row(f"Yaw {yo:.0f} (receiver faces away) at its best placement x {to[0]:+.2f} d {to[2]:.2f}: clip mean "
           f"{od['clip_mean_cm']} cm, p90 {od['clip_p90_cm']} cm, grip {od['grip_cm']} cm.",
           [sh.tile(f"b{k}", "three_quarter", f"{k} s{keys[k]}", pair(sh, f, keys[k], to, yo)) for k in KEYS])
    sh.row(f"Yaw {yaw:.0f}, top view.", [sh.tile(f"c{k}", "top", f"{k} s{keys[k]}", pair(sh, f, keys[k], t0, yaw)) for k in KEYS])
    sh.row(f"Yaw {yo:.0f}, top view.", [sh.tile(f"d{k}", "top", f"{k} s{keys[k]}", pair(sh, f, keys[k], to, yo)) for k in KEYS])
    return sh


SEQUENCE = (3540, 3570, 3580)   # the families whose verdict turns on the intended contact through the move


def sequence_sheet(mid: int, sel: dict, det: dict) -> SH.Sheet:
    f = g.family_rows()[mid]
    yaw = f["catalog_placement"]["yaw_degrees"]
    ch = sel["chosen"]
    t = [ch["x"], 0.0, ch["d"]]
    imp = det["key_frames"]["impact"]
    ks = sorted({int(round(v)) for v in np.linspace(0, imp, 8)})
    rows = det["chosen_frames"][0]
    s = det["chosen"]
    sh = SH.Sheet(f"sequence_{mid}", f"{f['name']} ({mid}): samples 0-{imp} (impact) at x {t[0]:+.2f} d {t[2]:.2f} yaw {yaw:.0f}",
                  f"Orange: -1A actor (steve_austin.glb). Blue: receiver (aki_man.glb). Caption: sample, intended-contact gap "
                  f"({det['kind']}, cm; 0 = touching or inside). Intended contact held on {s['intended_contact_share_min']:.0%} of "
                  f"the samples before impact (worse model order), longest run {s['intended_contact_longest_run_min']} samples.", W, H)
    for view in ("three_quarter", "side"):
        for part in (ks[:4], ks[4:]):
            sh.row(f"{view.replace('_', '-')} view.",
                   [sh.tile(f"{view}{k}", view, f"s{k} gap {rows[k][7]:.1f}", pair(sh, f, k, t, yaw)) for k in part])
    return sh


def palette(path: Path) -> None:
    """64-colour palette PNG (Workbench flat shading survives it; about a third of the RGB size)."""
    from PIL import Image
    im = Image.open(path).convert("RGB")
    im.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)


def main() -> None:
    work, shots, blender = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    only = set(sys.argv[4].split(",")) if len(sys.argv) > 4 else None
    detail = g.read_json(work / "detail.json")
    end = g.read_json(work / "endings.json")
    sel, det = detail["select"], detail["detail"]
    sheets = [family_sheet(work, mid, sel[str(mid)], det[str(mid)]) for mid in g.PROMOTE]
    sheets += [sequence_sheet(mid, sel[str(mid)], det[str(mid)]) for mid in SEQUENCE]
    sheets += [calibration_sheet(sel, det), lying_sheet(end), thf_sheet(sel, det, end), facing_sheet(sel, det)]
    specs, raw = work / "specs", work / "specs" / "raw"
    tool = Path(__file__).resolve().parent / "blender_promo.py"
    build = g.OLD / "build_sheet.py"
    for sh in sheets:
        if only and sh.name not in only:
            continue
        sh.write(specs)
        subprocess.run([blender, "--background", "--factory-startup", "--python-exit-code", "1", "--python", str(tool), "--",
                        "render", str(specs / f"spec_{sh.name}.npz"), str(specs / f"spec_{sh.name}.json"), str(raw)],
                       check=True, stdout=subprocess.DEVNULL)
        subprocess.run([sys.executable, "-I", "-B", str(build), str(specs), sh.name, str(shots / f"{sh.name}.png")], check=True)
        palette(shots / f"{sh.name}.png")


if __name__ == "__main__":
    main()
