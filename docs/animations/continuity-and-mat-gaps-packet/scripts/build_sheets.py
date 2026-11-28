"""Stitches the Workbench tiles into the three labelled JPEG contact sheets.

    python3 -I docs/animations/continuity-and-mat-gaps-packet/scripts/build_sheets.py <out_dir> <raw_dir> <screenshots_dir>

Labels come from the render specs (render_*.json) and from continuity.json / mat_final.json, so every number printed
on a sheet is the number in analysis.json.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    try:
        return ImageFont.truetype(str(FONT_DIR / name), size)
    except OSError:
        return ImageFont.load_default()


def text(draw, xy, s, size=15, bold=False, fill=(20, 20, 24)):
    draw.text(xy, s, font=font(size, bold), fill=fill)


def blending(out, raw, dest):
    spec = json.loads((out / "render_blending_comparison.json").read_text())
    cont = json.loads((out / "continuity.json").read_text())
    meta = spec["meta"]
    tiles = meta["tiles"]
    W, H, L = 300, 300, 250
    sheets = sorted({t["sheet"] for t in tiles})
    head, band = 118, 34
    canvas = Image.new("RGB", (L + 5 * W, head + len(sheets) * (band + 2 * H)), "white")
    d = ImageDraw.Draw(canvas)
    s = cont["sweep_summary"]
    rec = cont["recommended"]
    text(d, (12, 8), "Render-only cross-clip pose blend: today's renderer vs the recommended policy (steve_austin.glb, Form L)", 22, True)
    text(d, (12, 40), f"Recommended {rec}: offset decay over 3 ticks (100 ms), linear, local slerp/lerp; pelvis position and yaw exact (upright tilt only); "
                      f"snaps (commitPose(true)) and non-upright >90 deg pelvis flips drawn as today.", 15)
    text(d, (12, 62), f"Visible seams ({s[rec]['visible_events']}): median peak local step {s['N1_today']['peak_local_step_cm']['median']} cm "
                      f"-> {s[rec]['peak_local_step_cm']['median']} cm per 1/120 s (median reduction {round(100 * s[rec]['median_reduction_vs_today'])}%); "
                      f"median deviation from the simulation during the blend {s[rec]['max_dev_from_sim_cm']['median_visible']} cm.", 15)
    text(d, (12, 84), "Solid grey-blue = today (inter-tick slerp, N = 1). Solid orange = recommended; grey wire = today's pose at the same "
                      "instant. Columns: render time relative to the first incoming tick k; cm = max joint deviation from today.", 15)
    for si in sheets:
        y0 = head + si * (band + 2 * H)
        row_tiles = [t for t in tiles if t["sheet"] == si]
        d.rectangle([0, y0, L + 5 * W, y0 + band], fill=(232, 234, 240))
        text(d, (12, y0 + 7), f"{row_tiles[0]['label']}   [{row_tiles[0]['from']} -> {row_tiles[0]['to']}, first incoming tick k = {row_tiles[0]['switch_tick']}]", 17, True)
        for ri, row in enumerate(("today", "recommended")):
            yr = y0 + band + ri * H
            text(d, (12, yr + H // 2 - 22), "today (N = 1)" if row == "today" else "recommended", 17, True)
            text(d, (12, yr + H // 2 + 4), "inter-tick slerp" if row == "today" else "offset decay, 3 ticks", 14)
            for t in sorted((t for t in row_tiles if t["row"] == row), key=lambda t: t["tile"]):
                img = Image.open(raw / f"blending_comparison_s{si}_t{t['tile']}_{row}.png").resize((W, H))
                canvas.paste(img, (L + t["tile"] * W, yr))
                rel = t["rel"]
                lab = "k" if rel == 0 else (f"k{rel:+g}" if rel != int(rel) else f"k{int(rel):+d}")
                text(d, (L + t["tile"] * W + 8, yr + 6), f"tau = {lab}", 14, True)
                if row == "recommended":
                    text(d, (L + t["tile"] * W + 8, yr + H - 24), f"{t['dev_cm']} cm from today", 14)
    canvas.convert("RGB").save(dest / "blending_comparison.jpg", quality=88)


def drag(out, raw, dest):
    spec = json.loads((out / "render_ground_drag_approaches.json").read_text())
    final = json.loads((out / "mat_final.json").read_text())
    W, H, L = 300, 260, 300
    head = 96
    rows = spec["rows"]
    canvas = Image.new("RGB", (L + 5 * W, head + len(rows) * H), "white")
    d = ImageDraw.Draw(canvas)
    text(d, (12, 8), "Ground drag 12326-12357 (unidentified pool): four lying approaches at the BVH-verified placements (Blender 5.0.1)", 22, True)
    text(d, (12, 40), "Blue = actor (even file), red = receiver (odd file), native animation-GLB mesh. Actor root at the origin facing +Z; "
                      "the pair travels straight back (-Z, 62-63 cm per 26-update cycle). Let-go drawn where the loop ends.", 15)
    text(d, (12, 62), "Placement = receiver root in the actor frame (status hypothesis, no raw). Grip: gripping hand within 2 cm of the gripped limb; "
                      "core = pelvis/abdomen/chest/neck/head/upper-leg face overlap.", 15)
    for gi, (row, f) in enumerate(zip(rows, final["drag"])):
        y = head + gi * H
        p = row["placement"]
        b = f["bvh_at_placement"]
        text(d, (12, y + 14), row["group"], 18, True)
        text(d, (12, y + 44), f"t = {p['translation_m']}", 14)
        text(d, (12, y + 64), f"yaw = {p['yaw_degrees']:g} deg", 14)
        text(d, (12, y + 84), f"grip {row['grip']['hand']} -> {row['grip']['limb']}", 13)
        text(d, (12, y + 104), f"loop grip {b['loop']['grip_frames']}/{b['loop']['frames']}, core 0", 13)
        text(d, (12, y + 124), f"entry grip {b['entry']['grip_frames']}/{b['entry']['frames']}, let-go {b['letgo']['grip_frames']}/{b['letgo']['frames']}", 13)
        text(d, (12, y + 144), f"{row['speed']} cm/update, straight back", 13)
        text(d, (12, y + 164), f"look-ahead: {f['clearance']['clearance_behind_actor_for_next_cycle_and_letgo_m']} m behind", 13)
        for ti in range(5):
            t = next(t for t in spec["tiles"] if t["id"] == f"g{gi}_t{ti}")
            img = Image.open(raw / f"ground_drag_approaches_g{gi}_t{ti}.png").resize((W, H))
            canvas.paste(img, (L + ti * W, y))
            text(d, (L + ti * W + 8, y + 6), t["title"], 14, True)
    canvas.save(dest / "ground_drag_approaches.jpg", quality=88)


def roll(out, raw, dest):
    spec = json.loads((out / "render_roll_153_variants.json").read_text())
    gaps = json.loads((out / "mat_gaps.json").read_text())
    final = json.loads((out / "mat_final.json").read_text())
    clips = {c["file"]: c for c in gaps["roll_153"]["clips"]}
    W, H, L = 300, 260, 300
    head = 96
    rows = spec["rows"]
    canvas = Image.new("RGB", (L + 5 * W, head + len(rows) * H), "white")
    d = ImageDraw.Draw(canvas)
    text(d, (12, 8), "State 153 roll family 12135-12140 (shared/ground/rolling): entries and cycles, native mesh (Blender 5.0.1)", 22, True)
    text(d, (12, 40), "Green = sample shown, grey wire = sample 0. Bars on the mat: 0.5 m toward clip +X (dark) and -X (light) from the start pelvis. "
                      "Face up lies head toward -Z, face down head toward +Z; the wrestler's left is clip +X in both.", 15)
    text(d, (12, 62), "CSV end code 0 -> 48 for all six; no clip ends within 38 cm of any lying pose. 12136 = 12138 (identical samples).", 15)
    names = {12135: "face up -> right (-X)", 12137: "face up -> left (+X)", 12136: "face down gather (= 12138)",
             12139: "cycle, rolling on one way", 12140: "cycle, rolling on other way"}
    for ri, row in enumerate(rows):
        y = head + ri * H
        c = clips[row["file"]]
        rc = final["roll_clearance"][str(row["file"])]
        text(d, (12, y + 14), f"{row['file']}", 18, True)
        text(d, (12, y + 42), names[row["file"]], 14)
        text(d, (12, y + 64), f"{c['posture_first_last'][0]} -> {c['posture_first_last'][1]}", 13)
        text(d, (12, y + 84), f"CSV {c['csv']['length_updates']} updates, end {c['csv']['end_code']} (-> 48)", 13)
        text(d, (12, y + 104), f"pelvis travel x {c['pelvis_travel_m'][0]:+.2f} m", 13)
        text(d, (12, y + 124), f"end turn {abs(c['engine_end_turn_deg (-end_turn rule)']):g} deg (-end_turn rule)", 13)
        text(d, (12, y + 144), f"nearest lying pose {c['end_nearest_lying_poses'][0]['file']}: {c['end_nearest_lying_poses'][0]['best_yaw_dist_cm']} cm", 13)
        text(d, (12, y + 164), f"pelvis-to-rope needed {rc['pelvis_to_rope_needed_m']} m", 13)
        for ti, suffix in enumerate(("t0", "t1", "t2", "t3", "top")):
            t = next(t for t in spec["tiles"] if t["id"] == f"r{ri}_{suffix}")
            img = Image.open(raw / f"roll_153_variants_r{ri}_{suffix}.png").resize((W, H))
            canvas.paste(img, (L + ti * W, y))
            text(d, (L + ti * W + 8, y + 6), t["title"], 14, True)
    canvas.save(dest / "roll_153_variants.jpg", quality=88)


def main():
    out, raw, dest = (Path(a) for a in sys.argv[1:4])
    dest.mkdir(parents=True, exist_ok=True)
    blending(out, raw, dest)
    drag(out, raw, dest)
    roll(out, raw, dest)


if __name__ == "__main__":
    main()
