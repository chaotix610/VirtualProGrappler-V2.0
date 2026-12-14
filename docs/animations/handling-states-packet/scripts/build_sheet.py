"""Assembles Blender Workbench tiles into a captioned contact sheet (Pillow).

    python3 -I docs/animations/handling-states-packet/scripts/build_sheet.py <raw_dir> <sheet> <out.jpg>

Rows follow the render manifest's groups. Blue = actor half, orange = receiver half, each animation GLB's own
reference mesh; red bars = rope strands, grey post = corner post. ROW_NOTES captions each row.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

ROW_NOTES = {
    "rd1": "Rope Drop Clothesline (record 188): lift 13475/13476 at the catalog [0,0,0.63]/180 (t9 = 14), then the carry loop 13477/13478 at the fitted placement",
    "rd2": "Rope Drop arrival finish 13479/13480 (uncatalogued, loop files + 2): neck rests on the top rope (1.19 m) at f17, 0.59 m ahead of the actor",
    "kn1": "Running Knee Strike (record 190): lift 13465/13466 turns the pair (t9 = 21); the receiver runs ahead in loop 13467/13468 (runs_there)",
    "kn2": "Running Knee Strike arrival finish 13469/13470: the receiver rebounds and is knee-struck; ends lying face up",
    "ss1": "Somersault Kick (record 206, to_a_corner): lift 13485/13486 (t9 = 21); receiver runs ahead in loop 13487/13488",
    "ss2": "Somersault Kick finish 13489/13490: receiver hits the corner (12050 pose at f0), turns its back to the post (drawn 0.566 m behind it), ends doubled over",
    "ok": "13491/13492 starts on the Oklahoma Slam carry (record 158, unassigned): carrier ends doubled over, carried stands - an escape",
    "c12066": "12066/12067 (code-7 receiver, back to the post): pulled out of the corner - UNVERIFIED sweep placement",
    "c12068": "12068/12069 (code-8 receiver, facing the post): pulled out of the corner - UNVERIFIED sweep placement",
    "c12070": "12070/12071 (code 7): receiver turned round to face the post (code-8 pose) - UNVERIFIED sweep placement",
    "c12072": "12072/12073 (code 8): receiver turned round to face the ring (code-7 pose) - UNVERIFIED sweep placement",
    "solo": "Unpaired cornered receivers 12065 (code 8, thrown down face up) and 12061 (code 8, backs out 1.87 m); grey-blue = 12519 stance for scale",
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
    sheet = Image.new("RGB", (max(w * cols, 1100), len(rows) * (h + head + cap)), (30, 33, 40))
    d = ImageDraw.Draw(sheet)
    f_row, f_cap = font(12), font(11)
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
