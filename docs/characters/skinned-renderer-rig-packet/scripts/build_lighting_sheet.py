"""Stitch babylon_lighting.mjs output into screenshots/babylon_lighting.jpg and add luminance statistics.

    python3 -I docs/characters/skinned-renderer-rig-packet/scripts/build_lighting_sheet.py <out-dir>

The wrestler mask is every pixel that differs from the empty-scene render under the same lighting
(`lighting_bg<setup>.png`) in any setup. Luma is
Rec. 709 on 0-255 sRGB values. The statistics are appended to <out-dir>/lighting.json under `luma`.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

PACKET = Path(__file__).resolve().parents[1]
LABELS = {"A": "A  CombatDebugScene today: one HemisphericLight (intensity 1, black ground colour)",
          "B": "B  hemispheric fill 0.55 + ground colour 0.35 + directional key 1.6",
          "C": "C  A with glTF PBR materials set unlit"}


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main():
    out = Path(sys.argv[1])
    imgs = {k: np.asarray(Image.open(out / f"lighting_{k}.png").convert("RGB"), float) for k in "ABC"}
    bgs = {k: np.asarray(Image.open(out / f"lighting_bg{k}.png").convert("RGB"), float) for k in "ABC"}
    mask = np.zeros(imgs["A"].shape[:2], bool)
    for k, im in imgs.items():
        mask |= np.abs(im - bgs[k]).max(2) > 12
    bg = bgs["A"]
    stats = {}
    for k, im in imgs.items():
        luma = (0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2])[mask]
        stats[k] = {"mean": round(float(luma.mean()), 1), "p10": round(float(np.percentile(luma, 10)), 1),
                    "p90": round(float(np.percentile(luma, 90)), 1), "share_below_40": round(float((luma < 40).mean()), 3)}
    stats["mask_pixels"] = int(mask.sum())
    meta = json.loads((out / "lighting.json").read_text())
    meta["luma"] = stats
    (out / "lighting.json").write_text(json.dumps(meta, indent=1))
    h, w = bg.shape[:2]
    sheet = Image.new("RGB", (w, 46 + 3 * (h + 30)), "white")
    d = ImageDraw.Draw(sheet)
    d.text((8, 10), "Babylon.js 9.30 WebGL (Chromium, swiftshader): aki_man | native mesh | steve_austin on 11737 f0", fill="black", font=font(18))
    y = 46
    for k in "ABC":
        s = stats[k]
        d.text((8, y + 6), f"{LABELS[k]}   (wrestler luma mean {s['mean']}, p10 {s['p10']}, <40: {s['share_below_40']:.0%})",
               fill=(30, 30, 30), font=font(14))
        sheet.paste(Image.open(out / f"lighting_{k}.png").convert("RGB"), (0, y + 28))
        y += h + 30
    target = PACKET / "screenshots" / "babylon_lighting.jpg"
    sheet.save(target, quality=85, optimize=True)
    print(target.relative_to(PACKET), json.dumps(stats))


if __name__ == "__main__":
    main()
