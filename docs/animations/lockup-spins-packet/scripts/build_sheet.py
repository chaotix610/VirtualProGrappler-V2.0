"""Assembles Blender Workbench tiles into captioned contact sheets (Pillow).

    python3 -I docs/animations/lockup-spins-packet/scripts/build_sheet.py <raw_dir> <screenshots_dir>

One sheet per render spec (side, top, seams). Rows follow the tile id prefix (`row__col`) in manifest order. Blue =
actor file, orange = receiver file (each animation GLB's own reference mesh); dark wireframes = the hold (or stance /
dazed pose) a spin starts from or hands over to; green wireframe = dazed 12556.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

SHEETS = {
    "side": ("lockup_spins_side.jpg", "3/4 view, six samples per pair, at the packet's recommended placement"),
    "top": ("lockup_spins_top.jpg", "Top view of the same samples (actor file's start faces +Z, up in the frame)"),
    "seams": ("lockup_spins_seams.jpg", "Seams: frame 0 over the starting hold, final sample over the next hold (wireframes)"),
}
ROW_NOTES = {
    "kind5": "Kind 5, 11929/11930 at [0.154,0,0.69]/-179.5: blue starts in stance, goes behind orange (front -> back lock-up)",
    "kind6": "Kind 6, 11937/11938 (= 11939/11940) at [0.224,0,0.656]/-175.2: orange starts in stance, goes behind blue",
    "kind13": "Kind 13, 11933/11934 at [0.010,0,0.311]/2.1: back hold -> blue turns orange round into a front lock-up",
    "turnout_11935": "11935/11936 at [0.002,0,0.297]/3.2: back hold -> orange turns round and takes the front lock-up",
    "dazed": "151/152 stand-in (kind 5): green = dazed 12556 at the receiver's start / end; dark wire = stance 12519",
}


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def build(raw: Path, sheet: str, dest: Path, heading: str):
    manifest = json.loads((raw / f"{sheet}_manifest.json").read_text())
    rows: dict[str, list] = {}
    for m in manifest:
        rows.setdefault(m["id"].split("__")[0], []).append(m)
    w, h = Image.open(raw / manifest[0]["file"]).size
    top, head, cap = 26, 20, 16
    cols = max(len(v) for v in rows.values())
    img = Image.new("RGB", (w * cols, top + len(rows) * (h + head + cap)), (30, 33, 40))
    d = ImageDraw.Draw(img)
    d.text((6, 6), heading, fill=(255, 255, 255), font=font(14))
    for r, (group, tiles) in enumerate(rows.items()):
        y = top + r * (h + head + cap)
        d.text((6, y + 3), ROW_NOTES.get(group, group), fill=(235, 235, 240), font=font(12))
        for c, m in enumerate(tiles):
            img.paste(Image.open(raw / m["file"]), (c * w, y + head))
            d.text((c * w + 4, y + head + h + 2), m["title"][:44], fill=(200, 204, 214), font=font(10))
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, quality=86)
    print(f"wrote {dest} {img.size}")


def main():
    raw, out = Path(sys.argv[1]), Path(sys.argv[2])
    for sheet, (name, heading) in SHEETS.items():
        build(raw, sheet, out / name, heading)


if __name__ == "__main__":
    main()
