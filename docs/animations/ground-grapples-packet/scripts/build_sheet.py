"""Assemble rendered tiles into captioned .jpg contact sheets.

    python3 -I -B build_sheet.py <work_dir> <screenshots_dir>   # render/layout.json + render/raw/*.png -> *.jpg
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

TILE = 240
HEAD = 30
ROW_LABEL = 34
CAP = 18
PAD = 6
LEGEND = ("blue = actor clip, orange = receiver clip, grey = opener end (ghost). Oblique view from +X/+Y/+Z of the "
          "actor frame (engine metres, +Y up).")


def font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Pillow without FreeType
        return ImageFont.load_default()


def build(work: Path, dest: Path) -> list[str]:
    layout = json.loads((work / "render" / "layout.json").read_text())
    raw = work / "render" / "raw"
    f_title, f_row, f_cap = font(16), font(13), font(12)
    written = []
    for sheet in layout:
        rows = sheet["rows"]
        ncol = max(len(r["tiles"]) for r in rows)
        W = PAD + ncol * (TILE + PAD)
        H = HEAD + 20 + len(rows) * (ROW_LABEL + TILE + CAP + PAD) + PAD
        img = Image.new("RGB", (W, H), (255, 255, 255))
        dr = ImageDraw.Draw(img)
        dr.text((PAD, 6), sheet["title"], fill=(0, 0, 0), font=f_title)
        dr.text((PAD, HEAD), LEGEND, fill=(70, 70, 70), font=f_cap)
        y = HEAD + 20
        for r in rows:
            dr.text((PAD, y + 2), r["label"], fill=(0, 0, 0), font=f_row)
            if r["flags"]:
                dr.text((PAD, y + 18), "FLAG: " + "; ".join(r["flags"]), fill=(190, 0, 0), font=f_cap)
            y += ROW_LABEL
            for i, (tid, cap) in enumerate(zip(r["tiles"], r["captions"])):
                x = PAD + i * (TILE + PAD)
                tile = Image.open(raw / f"{sheet['sheet']}_{tid}.png").convert("RGB")
                img.paste(tile.resize((TILE, TILE)), (x, y))
                dr.text((x + 2, y + TILE + 2), cap, fill=(40, 40, 40), font=f_cap)
            y += TILE + CAP + PAD
        out = dest / f"{sheet['sheet']}.jpg"
        img.save(out, "JPEG", quality=85, optimize=True)
        written.append(out.name)
    return written


if __name__ == "__main__":
    dest = Path(sys.argv[2])
    dest.mkdir(parents=True, exist_ok=True)
    names = build(Path(sys.argv[1]), dest)
    print(f"sheets: {len(names)} -> {dest}")
