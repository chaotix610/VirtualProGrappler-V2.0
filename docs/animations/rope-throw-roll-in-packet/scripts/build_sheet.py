"""Assembles Blender Workbench tiles into a captioned contact sheet (Pillow).

    python3 -I docs/animations/back-hold-run-option-packet/scripts/build_sheet.py <raw_dir> <sheet> <out.jpg>

Rows follow the render manifest's groups (one pair per row, five samples). Blue = actor half, orange = receiver half,
each animation GLB's own reference mesh. ROW_NOTES captions each row.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

ROW_NOTES = {
    "throw": "Front C-Up throw-out 11995/11996: thrower 0.50 m inside the rope line, back to the ropes (side view; ropes red, apron ledge dark grey)",
    "roll": "Front C-Up roll-in 11997/11998: thrower on the floor 0.65 m outside the skirt, back to the ring (side view)",
}


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main():
    raw, sheet_name, dest = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    manifest = json.loads((raw / f"{sheet_name}_manifest.json").read_text())
    rows: dict[str, list] = {}
    for m in manifest:
        rows.setdefault(m["id"].split("_")[0], []).append(m)
    w, h = Image.open(raw / manifest[0]["file"]).size
    head, cap = 22, 16
    cols = max(len(v) for v in rows.values())
    sheet = Image.new("RGB", (w * cols, len(rows) * (h + head + cap)), (30, 33, 40))
    d = ImageDraw.Draw(sheet)
    f_row, f_cap = font(13), font(11)
    for r, (group, tiles) in enumerate(rows.items()):
        y = r * (h + head + cap)
        d.text((6, y + 4), ROW_NOTES.get(group, group), fill=(235, 235, 240), font=f_row)
        for c, m in enumerate(tiles):
            sheet.paste(Image.open(raw / m["file"]), (c * w, y + head))
            d.text((c * w + 4, y + head + h + 2), m["title"], fill=(200, 204, 214), font=f_cap)
    dest.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dest, quality=86)
    print(f"wrote {dest} {sheet.size}")


if __name__ == "__main__":
    main()
