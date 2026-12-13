"""Assembles Blender Workbench tiles into a captioned contact sheet (Pillow).

    python3 -I docs/animations/back-hold-run-option-packet/scripts/build_sheet.py <raw_dir> <sheet> <out.jpg>

Rows follow the render manifest's groups (one pair per row, five samples). Blue = actor half, orange = receiver half,
each animation GLB's own reference mesh. ROW_NOTES states the classification the packet assigns to each row.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

ROW_NOTES = {
    "p11909": "Back hold loop 11909/11910 (approved [0,0,0.47]/0) - static, feet still",
    "p11917": "Back-corner hold loop 11917/11918 (approved [0,0,0.38]/0) - static, feet still",
    "p11933": "Kind 13, 11933/11934: starts in back hold, receiver turns to face actor",
    "p11935": "11935/11936: starts in back hold, receiver turns to face actor",
    "p11941": "11941/11942 (= 11943/11944): from the mat into back-grapple receiver poses",
    "p11929": "Kind 5, 11929/11930: from front lock-up, roles swap (lock-up spin)",
    "p11937": "Kind 6, 11937/11938 (= 11939/11940): from front lock-up, roles swap (lock-up spin)",
    "p11945": "11945/11946: from front lock-up into crouched tie-up (unused Test of Strength entry)",
    "p11947": "11947/11948: crouched tie-up loop, ends -> 15456/15458 Test of Strength moves",
    "p11949": "11949/11950: crouched tie-up long sequence, returns to the same crouch",
    "p15456": "15456/15457 Double Wrist Arm Salto (record 735, category 30, never selected)",
    "p15458": "15458/15459 Footwork Reversal Throw (record 736, category 30, never selected)",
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
            d.text((c * w + 4, y + head + h + 2), m["title"].split(" (")[0] + "  " + m["title"].split(" (")[-1].rstrip(")"),
                   fill=(200, 204, 214), font=f_cap)
    dest.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dest, quality=86)
    print(f"wrote {dest} {sheet.size}")


if __name__ == "__main__":
    main()
