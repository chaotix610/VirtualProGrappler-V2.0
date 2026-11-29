"""Stitch the raw Workbench renders of `blender_review.py render` into labelled JPEG contact sheets.

    python3 -I docs/characters/skinned-renderer-rig-packet/scripts/build_sheets.py [--delete-raw]

Each panel is one row: its label, then every tile (native animation GLB / steve_austin / aki_man, or the rejected
mappings) with its views side by side. Colours: grey = native animation-GLB mesh, blue = actor or steve_austin,
red = receiver, orange = aki_man, green = other roster models, magenta = a rejected mapping, grey wire = the native
animation-GLB mesh drawn over a retargeted model, dark slab = mat top (y = 0) or the turnbuckle top under a perch.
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
TITLES = {
    "rest_scale_audit": "Rest pose and scale: authored GLB transforms vs skeleton-exact normalization (ruler ticks every 0.5 m)",
    "retarget_counterexamples": "Section 4 retarget vs rejected mappings (grey wire = native animation-GLB mesh)",
    "locomotion_grounding": "Locomotion and foot grounding: 11737 / 11752 / 11839 / 12877 / 12092 (grey wire = native mesh)",
    "strike_counter_15020_15023": "Reviewed strike counter 15020/15021 (P1) -> 15022/15023 (P2): native vs steve_austin vs aki_man",
    "lockups_counters": "Lock-ups, pin and grab counter at approved placements: native vs steve_austin vs aki_man",
    "textured_importer_check": "Blender glTF importer + section 4 drive (textured): faces +Z",
}


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def build(sheet: str) -> Path | None:
    man = RAW / f"{sheet}_manifest.json"
    if not man.exists():
        return None
    rows = json.loads(man.read_text())
    panels: dict[int, dict] = {}
    for r in rows:
        p = panels.setdefault(r["panel"], {"label": r["label"], "tiles": {}})
        p["tiles"].setdefault(r["tile"], {"title": r["title"], "views": []})["views"].append((r["view"], r["file"]))
    sample = Image.open(RAW / rows[0]["file"])
    w, h = sample.size
    head, sub, pad = 34, 24, 10
    width = max(sum(len(t["views"]) for t in p["tiles"].values()) * w + (len(p["tiles"]) - 1) * pad for p in panels.values())
    title_h = 46
    width = max(width, int(ImageDraw.Draw(sample).textlength(TITLES.get(sheet, sheet), font=font(22))) + 10)
    height = title_h + len(panels) * (head + sub + h + pad)
    sheet_img = Image.new("RGB", (width + 2 * pad, height), "white")
    d = ImageDraw.Draw(sheet_img)
    d.text((pad, 10), TITLES.get(sheet, sheet), fill="black", font=font(22))
    y = title_h
    for pi in sorted(panels):
        p = panels[pi]
        d.text((pad, y + 6), p["label"], fill=(20, 20, 20), font=font(18))
        x = pad
        for ti in sorted(p["tiles"]):
            t = p["tiles"][ti]
            d.text((x + 4, y + head + 2), f'{t["title"]}  [{" / ".join(v for v, _ in t["views"])}]', fill=(60, 60, 60), font=font(15))
            for _, f in t["views"]:
                sheet_img.paste(Image.open(RAW / f).convert("RGB"), (x, y + head + sub))
                x += w
            d.line([(x + pad // 2, y + head), (x + pad // 2, y + head + sub + h)], fill=(200, 200, 200), width=2)
            x += pad
        y += head + sub + h + pad
    out = OUT / f"{sheet}.jpg"
    sheet_img.save(out, quality=82, optimize=True)
    return out


def main():
    for sheet in TITLES:
        out = build(sheet)
        if out:
            print(out.relative_to(PACKET), Image.open(out).size, out.stat().st_size)
    if "--delete-raw" in sys.argv and RAW.exists():
        shutil.rmtree(RAW)


if __name__ == "__main__":
    main()
