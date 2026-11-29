"""Build the Package H (Increment 2) Workbench JPEG contact sheets.

Reads `screenshots/raw/manifest.json` and the raw PNG tiles written by `inc2_review.py`
(`render_sheet(name)` inside Blender 5.0.1, scene "VPG Ring Positions Inc2 Review") and writes one
labelled JPEG per sheet under `screenshots/`:

  apron_grapple_placements.jpg      134/135 and 156/157 shared apron grapples over ring/apron/floor props
  irish_whip_and_rebounds.jpg       11/12 whip start/release at the lock-up placement, 12 -> 3, rope rebounds 4
  turnbuckle_climb_perch_dive.jpg   10 climbs (ring/apron), perch 12092, climb-downs, Austin/Rock dives and taunts
  corner_tree_of_woe_audit.jpg      62/63 tree of woe, 52 loop/drop, 25 stop-and-turn, 26 slot 207, unpaired whip clips

Usage (repository root):

    python3 -I docs/animations/ring-positions-inc2-packet/scripts/build_sheets.py [--delete-raw]

`--delete-raw` removes `screenshots/raw/` after the sheets are written (raw PNGs are never committed).
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw

PACKET = Path(__file__).resolve().parent.parent
RAW = PACKET / "screenshots" / "raw"
OUT = PACKET / "screenshots"

TITLES = {
    "apron_grapple_placements": "Package H2 - shared apron grapples (134/135, 156/157). Blue = actor, red = receiver. Grey = ring mat, blue = apron, "
                                "violet = skirt (2.80 m), dark = floor 0.90 m below, red lines = ropes. View along the ring side",
    "irish_whip_and_rebounds": "Package H2 - Irish whip 11/12 (blue whipper, red whipped) at the lock-up placement [0, 0, 0.74] / 180, the 12 -> 3 run "
                               "handoff and rope rebounds (state 4). Side views from the wrestler's left: forward = image left",
    "turnbuckle_climb_perch_dive": "Package H2 - turnbuckle (10): climbs, perch 12092, climb-downs and Austin/Rock dives/taunts in world ring coordinates at "
                                   "corner c0. Green = rope corner (2.30, 2.30), yellow = turnbuckle segment and post (2.80, 2.80)",
    "corner_tree_of_woe_audit": "Package H2 - corner source audit: 62/63 tree of woe (no CSV), 52 loop and drop, 25 stop-and-turn 12055, 26 slot-207 "
                                "counters, unpaired whip-family clips. 58/59, 60/61 and 89/90 have no identified clip",
}
ORDER = list(TITLES)


def build(name: str, sheet: dict) -> Path:
    rows = list(sheet.values())  # plan order (inc2_review.SHEETS), preserved by the manifest
    tw, th = Image.open(RAW / rows[0]["tiles"][0]["file"]).size
    cols = max(len(r["tiles"]) for r in rows)
    hdr, rh, cap = 30, 22, 18
    width = max(cols * tw, 900)
    height = hdr + len(rows) * (rh + th + cap)
    canvas = Image.new("RGB", (width, height), (18, 20, 24))
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 0, width, hdr], fill=(32, 36, 44))
    d.text((8, 9), TITLES[name], fill=(245, 248, 255))
    y = hdr
    for r in rows:
        d.rectangle([0, y, width, y + rh], fill=(28, 31, 38))
        d.text((8, y + 5), r["label"], fill=(190, 215, 255))
        y += rh
        for i, t in enumerate(r["tiles"]):
            im = Image.open(RAW / t["file"]).convert("RGB")
            if im.size != (tw, th):
                im = im.resize((tw, th), Image.Resampling.LANCZOS)
            canvas.paste(im, (i * tw, y))
            d.rectangle([i * tw, y + th, (i + 1) * tw, y + th + cap], fill=(24, 26, 32))
            d.text((i * tw + 5, y + th + 3), t["caption"], fill=(222, 226, 234))
        y += th + cap
    out = OUT / f"{name}.jpg"
    canvas.save(out, "JPEG", quality=86, optimize=True)
    return out


def main() -> None:
    manifest = json.loads((RAW / "manifest.json").read_text())
    for name in ORDER:
        if name in manifest:
            p = build(name, manifest[name])
            print(f"wrote {p.relative_to(PACKET)} ({p.stat().st_size // 1024} KB)")
    if "--delete-raw" in sys.argv:
        shutil.rmtree(RAW)
        print(f"deleted {RAW.relative_to(PACKET)}")


if __name__ == "__main__":
    main()
