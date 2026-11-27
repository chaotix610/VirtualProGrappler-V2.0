"""Build the Package H (Increment 1) Workbench JPEG contact sheets.

Reads `screenshots/raw/manifest.json` and the raw PNG tiles written by `ring_review.py`
(`render_sheet(name)` inside Blender 5.0.1, scene "VPG Ring Positions Review") and writes one
labelled JPEG per sheet under `screenshots/`:

  transit_121xx_family.jpg          ring <-> apron <-> floor C-Up routes (110 / 111), 121xx family
  transit_variants_rolls_130xx.jpg  other step families, running rolls/leaps (154 / 155), 130xx clips
  apron_stance_and_grapples.jpg     apron stance 11745 vs 12519, apron grapple attempt, 134/135 pairs
  corner_23_24_climb_10.jpg         23 lean, 24 stuck, 10 climbs/perch/climb-downs
  running_l_candidates.jpg          11850 -> 11851 duck-around, other evades, running/ confirmation

Usage (repository root):

    python3 -I docs/animations/ring-positions-packet/scripts/build_sheets.py [--delete-raw]

`--delete-raw` removes `screenshots/raw/` after the sheets are written (raw PNGs are never
committed).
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
    "transit_121xx_family": "Package H - C-Up transits 110/111, 121xx family (side view from the wrestler's left; forward = image left). "
                            "Grey = ring mat, blue = apron (2.30-2.95 m), dark = floor 0.90 m below, red = ropes, violet = skirt",
    "transit_variants_rolls_130xx": "Package H - other step families, running roll/leap exits and slide-in, apron->ring variants, 130xx clips (same props and view)",
    "apron_stance_and_grapples": "Package H - apron stance (11745) and shared apron grapples 134/135 (shared/apron/grapples) at zero placement",
    "corner_23_24_climb_10": "Package H - 23 lean, 24 stuck, 10 climb/perch/climb-down (side view; green lines: mat 0, 0.90, 1.30 rope band top, 1.77 perch pelvis)",
    "running_l_candidates": "Package H - running-L audit: 11850 (state 3 step 4) -> 11851 duck-around candidate vs other evades and the running/ set",
}
ORDER = list(TITLES)


def build(name: str, sheet: dict) -> Path:
    rows = list(sheet.values())  # plan order (ring_review.SHEETS), preserved by the manifest
    tiles0 = Image.open(RAW / rows[0]["tiles"][0]["file"])
    tw, th = tiles0.size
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
