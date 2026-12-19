"""Assembles Blender Workbench tiles into a captioned contact sheet (Pillow); adapted from the continuation-seams packet (PNG, 256-colour palette).

    python3 -I build_sheet.py <work_dir> <sheet> <out.png>

Reads layout_<sheet>.json (tiles.py) and the render manifest raw/<sheet>_manifest.json (blender_tool.py render).
Each layout row is one strip of tiles under a caption; a cell is either a rendered tile id or a blank panel with
text (for example a follow-up with no catalog placement). Long captions wrap.
"""
from __future__ import annotations

import json
import sys
import textwrap
from pathlib import Path

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

BG, PANEL = (30, 33, 40), (52, 56, 66)
TEXT, CAPTION, BLANK_TEXT = (235, 235, 240), (200, 204, 214), (240, 170, 120)


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main():
    work, sheet_name, dest = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    layout = json.loads((work / f"layout_{sheet_name}.json").read_text())
    manifest = {m["id"]: m for m in json.loads((work / "raw" / f"{sheet_name}_manifest.json").read_text())}
    first = next(c["id"] for r in layout["rows"] for c in r["cells"] if "id" in c)
    w, h = Image.open(work / "raw" / manifest[first]["file"]).size
    cols = max(len(r["cells"]) for r in layout["rows"])
    width = w * cols
    f_title, f_row, f_cap = font(16), font(13), font(11)
    chars = max(40, int(width / 7.2))
    title_lines = [layout["title"]] + textwrap.wrap(layout["legend"], int(width / 6.6))
    head = 10 + 20 + 16 * (len(title_lines) - 1) + 8
    row_lines = [textwrap.wrap(r["note"], chars) for r in layout["rows"]]
    cap = 16
    height = head + sum(len(lines) * 16 + 8 + h + cap for lines in row_lines)
    sheet = Image.new("RGB", (width, height), BG)
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), title_lines[0], fill=TEXT, font=f_title)
    for i, line in enumerate(title_lines[1:]):
        d.text((8, 30 + 16 * i), line, fill=CAPTION, font=f_cap)
    y = head
    for row, lines in zip(layout["rows"], row_lines):
        for i, line in enumerate(lines):
            d.text((6, y + 4 + 16 * i), line, fill=TEXT, font=f_row)
        y += len(lines) * 16 + 8
        for c, cell in enumerate(row["cells"]):
            x = c * w
            if "id" in cell:
                sheet.paste(Image.open(work / "raw" / manifest[cell["id"]]["file"]).convert("RGB"), (x, y))
                d.text((x + 4, y + h + 2), cell["caption"], fill=CAPTION, font=f_cap)
            else:
                d.rectangle((x + 2, y + 2, x + w - 3, y + h - 3), fill=PANEL)
                for i, line in enumerate(cell["blank"].split("\n")):
                    d.text((x + 12, y + h // 2 - 10 + 16 * i), line, fill=BLANK_TEXT, font=f_row)
        y += h + cap
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Workbench tiles use few flat colours: an adaptive 256-colour palette keeps the PNG small and lossless enough.
    sheet.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(dest, optimize=True)
    print(f"wrote {dest} {sheet.size}")


if __name__ == "__main__":
    main()
