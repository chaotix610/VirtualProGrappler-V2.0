"""Stitch raw Workbench renders of `pkgk_blender.py render` into labelled JPEG contact sheets.

    PYTHONDONTWRITEBYTECODE=1 python3 -I docs/animations/elevated-corner-whip-packet/scripts/build_sheets.py [--delete-raw]

Each row shows its label (from `screenshots/raw/panels.json`), followed by 3 orthographic views.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True

from PIL import Image, ImageDraw, ImageFont

PACKET = Path(__file__).resolve().parents[1]
RAW = PACKET / "screenshots" / "raw"
OUT = PACKET / "screenshots"

TITLES = {
    "elevated_climbs_and_handoffs": "Part A: Elevated corner climbs 12099/12100 (front) & 12101/12102 (back) -> moves at corner c0",
    "elevated_front_moves_23roster": "Part A: All 9 elevated front corner moves & 4 front reversals (23-wrestler Singles union) at c0",
    "elevated_back_moves_and_reversals": "Part A: All 3 elevated back corner moves, back reversal 15704/15705 & perch endings (endCode=9) at c0",
    "corner_whips_11991_11994": "Part B: Front-corner whip 11991/11992 -> 11983/11984 -> 11839 run & blocked whip 11993/11994 at c0",
    "blend_d9a_lying_flips": "Part C (BLEND-D9a): Form L 13540->12877, 15023->12520/12521 & end_turn spot-check",
}

VIEW_LABELS = {
    "side": "side (engine +X)",
    "front34": "front 3/4",
    "top": "top",
    "corner_side": "corner c0 diagonal side",
    "corner_34": "corner c0 3/4",
    "corner_top": "corner c0 top",
}


def font(size: int):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def build():
    labels = json.loads((RAW / "panels.json").read_text())
    sheets: dict[str, list[tuple[str, str, list[str]]]] = {}
    for panel, info in labels.items():
        sheets.setdefault(info["sheet"], []).append((panel, info["label"], info["views"]))
    written = []
    f_title, f_lab, f_view = font(20), font(15), font(14)
    for sheet, panels in sorted(sheets.items()):
        panels.sort(key=lambda x: x[0])
        views = panels[0][2]
        tiles = [[Image.open(RAW / f"{p}_{v}.png").convert("RGB") for v in vs] for p, _, vs in panels]
        w, h = tiles[0][0].size
        lab_h, title_h, head_h = 28, 38, 22
        W = w * len(views)
        H = title_h + head_h + len(panels) * (h + lab_h)
        img = Image.new("RGB", (W, H), (250, 250, 252))
        d = ImageDraw.Draw(img)
        d.text((10, 8), TITLES.get(sheet, sheet), fill=(20, 20, 20), font=f_title)
        for i, v in enumerate(views):
            d.text((i * w + 8, title_h + 2), VIEW_LABELS.get(v, v), fill=(70, 70, 70), font=f_view)
        y = title_h + head_h
        for (panel, label, _), row in zip(panels, tiles):
            d.rectangle([0, y, W, y + lab_h], fill=(230, 235, 242))
            d.text((10, y + 5), label, fill=(15, 15, 15), font=f_lab)
            y += lab_h
            for i, t in enumerate(row):
                img.paste(t, (i * w, y))
            y += h
        path = OUT / f"{sheet}.jpg"
        img.save(path, quality=88)
        written.append(path)
    return written


if __name__ == "__main__":
    for p in build():
        print(p.relative_to(PACKET.parents[2]))
    if "--delete-raw" in sys.argv:
        shutil.rmtree(RAW)
        print("deleted screenshots/raw/")
