"""Stitch the raw Workbench renders of `pkgj_review.py render` into labelled JPEG contact sheets.

    python3 -I docs/animations/apron-lockup-m9-packet/scripts/build_sheets.py [--delete-raw]

Each panel is one row: its label, then the side / front-3/4 / top views. Blue = actor, red = target/receiver,
grey = ghost reference (the lock-up or the pre-swap pose). Apron/corner/wall panels are drawn in world ring coordinates on side 0 (mat and apron at y 0.90, ropes z 2.30,
apron 2.35-2.95, skirt 2.80, floor y 0; corner c0 with turnbuckle segment and post (2.80, 2.80)); green = a third pose.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

PACKET = Path(__file__).resolve().parents[1]
RAW = PACKET / "screenshots" / "raw"
OUT = PACKET / "screenshots"
VIEWS = ("side", "front34", "top")
TITLES = {
    "apron_lockups_kind8_kind4": "Apron lock-ups across the ropes (side 0): kind 8 11921-11924, kind 4 11925-11928, grab contact",
    "apron_moves_and_reversals": "Apron moves 145/146/149-151 and own-slot counters 148/152 at the track anchor",
    "whip_wall_crash_21": "State 21: whip into a solid wall (skirt z 2.80, band 0-0.90): sphere contact vs 1.00 m trigger",
    "over_the_top_112": "State 112 over the top rope: floor falls, apron-side starts, apron landings, same-level falls",
    "apron_corner_c0": "Apron corner c0: limit (1.78, 2.65), post (2.80, 2.80), continuation paths, authored climb route",
    "handling_candidates": "Handling-state candidates (58/59, 60/61), carry loop evidence (89/90), carried-forward corner climb",
}


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def build():
    labels = json.loads((RAW / "panels.json").read_text())
    sheets = {}
    for panel, info in labels.items():
        sheets.setdefault(info["sheet"], []).append((panel, info["label"]))
    written = []
    f_title, f_lab, f_view = font(22), font(17), font(14)
    for sheet, panels in sheets.items():
        panels.sort()
        tiles = [[Image.open(RAW / f"{p}_{v}.png").convert("RGB") for v in VIEWS] for p, _ in panels]
        w, h = tiles[0][0].size
        lab_h, title_h, head_h = 28, 40, 22
        W = w * len(VIEWS)
        H = title_h + head_h + len(panels) * (h + lab_h)
        img = Image.new("RGB", (W, H), (250, 250, 250))
        d = ImageDraw.Draw(img)
        d.text((10, 8), TITLES.get(sheet, sheet), fill=(20, 20, 20), font=f_title)
        for i, v in enumerate(VIEWS):
            d.text((i * w + 8, title_h + 2), {"side": "side (engine +X)", "front34": "front 3/4", "top": "top"}[v], fill=(80, 80, 80), font=f_view)
        y = title_h + head_h
        for (panel, label), row in zip(panels, tiles):
            d.rectangle([0, y, W, y + lab_h], fill=(232, 236, 242))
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
