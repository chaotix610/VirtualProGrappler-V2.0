#!/usr/bin/env python3
"""Stitch Package E Workbench renders (screenshots/raw/*.png) into labelled JPEG contact sheets.

Run after `recovery_review.py` has rendered its JOBS:

    python3 -I docs/animations/recovery-source-packet/scripts/build_sheets.py [--delete-raw]

`--delete-raw` removes screenshots/raw/ after the sheets are written (the raw PNGs are
intermediates and are not committed).
"""
import glob
import os
import re
import shutil
import sys

from PIL import Image, ImageDraw

PACKET = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(PACKET, "screenshots", "raw")
OUT = os.path.join(PACKET, "screenshots")
TILE, HDR, LAB = 220, 22, 150

LABELS = {
    12556: "50 waiting A: dazed kind 1 (loop 54, e4)", 12557: "50 recovering A: dazed kind 2 (25, e1->48)",
    12558: "50 waiting B: dazed kind 3 (loop 22, e4)", 12559: "50 recovering B: dazed kind 4 (13, e1->48)",
    12562: "51 waiting: doubled over (19, e0, non-loop)", 12563: "51 recovering: straightening up (7, e1)",
    12075: "63 receiver -> 52: hung upside down (no CSV)", 12076: "52 waiting: hanging upside down (no CSV)",
    12081: "52 recovering: dropping down (no CSV)",
    12603: "46/47 knocked flat 12603 (45, e46)", 12153: "79/78 kind 1: face up -> kneel (33, e2)",
    12158: "79 kind 3: face down -> kneel (29, e2)", 12166: "79 kind 8: face up -> kneel, turn (45, e2)",
    12220: "kind 6: sitting -> kneel (no CSV)", 12245: "kind 7: all fours -> kneel (no CSV)",
    12171: "kind 4: kneel hold (24, e2)", 12157: "kind 2: kneel -> stand (10, e1)",
    12172: "kind 5: kneel -> backward roll -> stand, -1.56 m (28, e1)", 12154: "kind 1 step 2: slow face up (48, turn 90)",
    12155: "kind 1 step 3: slow face up (81, turn 180)", 12156: "kind 1 step 4: slow face up (142, turn 160)",
    12161: "kind 3 step 4: slow face down (132, turn -20)", 12162: "12162 full get-up from face up -> dazed (100, e4)",
    12163: "12163 full get-up from face down -> dazed (100, e4)",
    12135: "153? sideways one way: face up -> down, -0.49 m X (15)", 12137: "153? sideways other way: face up -> down, +0.51 m X (15)",
    12136: "153? one way other side: face down (15, 0 m)", 12138: "153? other way other side: face down (15, 0 m)",
    12139: "153? rolling on one way: 360 deg in place (23, 0 m)", 12140: "153? rolling on other way: 360 deg in place (23, 0 m)",
    12204: "posture roll kind 1: sitting -> face up (18, e20)", 12218: "posture roll kind 2: sitting (15, e44)",
    12229: "posture roll kind 3: all fours -> face down (22, e21)", 12243: "posture roll kind 4: all fours (15, e45)",
}

SHEETS = [
    ("stun_50_51_52_loops.jpg", "Stun states 50 / 51 / 52: waiting and recovering candidates (side + front-left-above)",
     [(f, v) for f in (12556, 12557, 12558, 12559, 12562, 12563, 12075, 12076, 12081) for v in ("side", "front34")]),
    ("getup_79_chain.jpg", "State 79 / 78 get-up chain: lying -> kneel -> (hold) -> stand (side view, wrestler faces left)",
     [(f, "side") for f in (12603, 12153, 12158, 12166, 12220, 12245, 12171, 12157, 12172)]),
    ("getup_79_slow_and_full_variants.jpg", "Slow 'step' get-up variants and full get-ups that end dazed (side view)",
     [(f, "side") for f in (12154, 12155, 12156, 12161, 12162, 12163)]),
    ("roll_153_candidates.jpg", "State 153 roll candidates and lying posture rolls (top: facing/+Z up, +X left; feet: from +Z)",
     [(f, v) for f in (12135, 12137, 12136, 12138, 12139, 12140, 12204, 12218, 12229, 12243) for v in ("top", "feet")]),
]


def frames_for(fid, view):
    out = []
    for p in sorted(glob.glob(os.path.join(RAW, f"{fid}_{view}_f*.png"))):
        out.append((int(re.search(r"_f(\d+)\.png$", p).group(1)), p))
    return out


def label_cell(draw, x, y, text, h):
    words, line, lines = text.split(" "), "", []
    for w in words:
        if len(line) + len(w) + 1 > 22:
            lines.append(line)
            line = w
        else:
            line = (line + " " + w).strip()
    lines.append(line)
    for i, ln in enumerate(lines[: h // 13]):
        draw.text((x + 6, y + 6 + i * 13), ln, fill=(235, 235, 240))


def sheet(fname, title, rows):
    cols = max(len(frames_for(f, v)) for f, v in rows)
    w = LAB + cols * TILE
    h = HDR + len(rows) * TILE
    canvas = Image.new("RGB", (w, h), (24, 24, 28))
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 0, w, HDR], fill=(48, 48, 56))
    d.text((8, 5), title, fill=(255, 235, 130))
    for ri, (fid, view) in enumerate(rows):
        y = HDR + ri * TILE
        d.rectangle([0, y, LAB - 2, y + TILE - 2], fill=(38, 38, 44))
        label_cell(d, 0, y, f"{fid} [{view}] " + LABELS.get(fid, ""), TILE)
        for ci, (f, p) in enumerate(frames_for(fid, view)):
            im = Image.open(p).convert("RGB").resize((TILE, TILE), Image.Resampling.LANCZOS)
            canvas.paste(im, (LAB + ci * TILE, y))
            d.rectangle([LAB + ci * TILE + 3, y + 3, LAB + ci * TILE + 50, y + 19], fill=(0, 0, 0))
            d.text((LAB + ci * TILE + 7, y + 6), f"f={f}", fill=(255, 235, 130))
    canvas.save(os.path.join(OUT, fname), "JPEG", quality=84, optimize=True)
    return fname


def lying_sheet():
    files = list(range(12877, 12901)) + [12202, 12227, 12520, 12521]
    codes = {f: 20 + i for i, f in enumerate(range(12877, 12901))}
    codes.update({12202: 44, 12227: 45, 12520: 46, 12521: 47})
    cols, t = 7, 200
    rows = (len(files) + cols - 1) // cols
    canvas = Image.new("RGB", (cols * t, HDR + rows * t), (24, 24, 28))
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 0, cols * t, HDR], fill=(48, 48, 56))
    d.text((8, 5), "State 49 lying poses by end code (front-left-above, frame 0). Odd codes face down; 44/45 sitting.", fill=(255, 235, 130))
    for i, f in enumerate(files):
        p = os.path.join(RAW, f"{f}_front34_f000.png")
        x, y = (i % cols) * t, HDR + (i // cols) * t
        canvas.paste(Image.open(p).convert("RGB").resize((t, t), Image.Resampling.LANCZOS), (x, y))
        d.rectangle([x + 2, y + 2, x + 150, y + 18], fill=(0, 0, 0))
        d.text((x + 5, y + 5), f"end {codes[f]} -> {f}", fill=(255, 235, 130))
    canvas.save(os.path.join(OUT, "lying_49_poses_by_end_code.jpg"), "JPEG", quality=84, optimize=True)


def main():
    for args in SHEETS:
        print("wrote", sheet(*args))
    lying_sheet()
    print("wrote lying_49_poses_by_end_code.jpg")
    if "--delete-raw" in sys.argv:
        shutil.rmtree(RAW)
        print("deleted", RAW)


if __name__ == "__main__":
    main()
