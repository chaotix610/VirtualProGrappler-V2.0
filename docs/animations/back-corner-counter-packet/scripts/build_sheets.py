"""Stitch the raw Workbench renders of `pkgi_review.py render` into labelled JPEG contact sheets.

    python3 -I docs/animations/back-corner-counter-packet/scripts/build_sheets.py [--delete-raw]

Each panel is one row: its label, then the side / front-3/4 / top views. Blue = actor, red = target/receiver,
grey = ghost reference (the lock-up or the pre-swap pose). Corner panels are drawn in world ring coordinates at
corner c0 (mat, ropes meeting at the rope corner (2.30, 2.30), turnbuckle segment and post (2.80, 2.80)).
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
    "back_lockup_and_release": "Back lock-up 11909/11910 + release 11911/11912 at [0, 0, 0.70] / 0; back grab",
    "back_moves_catalog_vs_category": "Back moves: catalog [0, 0, 0.16] vs aligned category [0, 0, 0.39]; reversal 84",
    "corner_lockups_and_moves": "Corner c0: front 11913/11914 + flurry + t9 swap; back 11917/11918, release, 130",
    "corner_elevated_moves": "Corner c0: elevated superplex / Super Back Drop starts (grey = lock-up replaced)",
    "grab_block_counter_107_108_109": "107 block variants, grab contact, 108/109 11858/11859 at [0, 0, 0.62] / 180",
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
