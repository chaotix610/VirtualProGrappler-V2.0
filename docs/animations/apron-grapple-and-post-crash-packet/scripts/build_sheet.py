"""Stitch the Blender tiles from <work_dir>/raw into the packet's JPEG contact sheets.

    python3 -I build_sheet.py <work_dir> <screenshots_dir>

Each sheet row is one manifest row (one placement or one post set-up): the caption above it is the row label
written by blender_study.py, and each tile carries its frame title.
"""
import json
import os
import sys
import textwrap

from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
APRON_LEGEND = ("orange = actor (the floor wrestler, or the apron wrestler for A>R); blue = receiver. "
                "Ring side 0 seen along the ropes from outside: platform box (canvas + apron, skirt at 2.80 m) "
                "and the side-0 ropes (red, seen end-on as a vertical stroke). F>A = floor to apron, "
                "F>R = floor to ring, A>R = apron to ring.")
SHEETS = [
    ("apron", "apron_kinds_1_154_3_5.jpg", ("k1-", "k154-", "k3-", "k5-"),
     "Apron grapple kinds 1, 154, 3 and 5: swept representatives and the approved catalog placements", APRON_LEGEND),
    ("apron", "apron_kinds_2_4.jpg", ("k2-", "k4-"),
     "Apron grapple kinds 2 and 4 (no catalog entry): best placement per context and receiver facing", APRON_LEGEND),
    ("apron", "apron_kind_6.jpg", ("k6-",),
     "Apron grapple kind 6 (no catalog entry): best placement per context and receiver facing", APRON_LEGEND),
    ("post", "post_crash_options.jpg", ("post",),
     "Post crash at the reachable south-west post (combat (280, -280)): Options A, A', B, B', B0 and C",
     "One wrestler (the whipped runner) against ring-standard.glb after the B2 wrapper: posts (dark grey), "
     "turnbuckles (blue), ropes (red), platform. Same geometry in raw_is_war, royal_rumble and monday_nitro."),
]


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def build(raw, out_path, manifest, prefixes, title, legend):
    rows = []
    for e in manifest:
        if not e["row"].startswith(prefixes):
            continue
        if not rows or rows[-1]["id"] != e["row"]:
            rows.append({"id": e["row"], "label": e["label"], "tiles": []})
        rows[-1]["tiles"].append(e)
    rows.sort(key=lambda r: next(i for i, p in enumerate(prefixes) if r["id"].startswith(p)))
    f_title, f_text, f_tile = font(BOLD, 20), font(FONT, 14), font(FONT, 13)
    tile = Image.open(os.path.join(raw, rows[0]["tiles"][0]["file"])).size
    cols = max(len(r["tiles"]) for r in rows)
    width = max(cols * tile[0], 900)
    chars = max(60, width // 8)
    head = [title] + textwrap.wrap(legend, chars)
    head_h = 34 + 20 * (len(head) - 1) + 10
    wrapped = [textwrap.wrap(r["label"], chars) for r in rows]
    height = head_h + sum(10 + 18 * len(w) + tile[1] for w in wrapped)
    sheet = Image.new("RGB", (width, height), "white")
    d = ImageDraw.Draw(sheet)
    d.text((8, 6), head[0], fill="black", font=f_title)
    for i, line in enumerate(head[1:]):
        d.text((8, 34 + 20 * i), line, fill=(60, 60, 60), font=f_text)
    y = head_h
    for r, lines in zip(rows, wrapped):
        d.line([(0, y + 2), (width, y + 2)], fill=(170, 170, 170))
        for i, line in enumerate(lines):
            d.text((8, y + 6 + 18 * i), line, fill="black", font=f_text)
        y += 10 + 18 * len(lines)
        for c, t in enumerate(r["tiles"]):
            im = Image.open(os.path.join(raw, t["file"])).convert("RGB")
            sheet.paste(im, (c * tile[0], y))
            d.text((c * tile[0] + 6, y + 4), t["title"], fill="black", font=f_tile)
        y += tile[1]
    sheet.save(out_path, quality=86, optimize=True)
    return {"file": os.path.basename(out_path), "rows": [r["id"] for r in rows], "size": [width, height]}


def main():
    work, out = sys.argv[1], sys.argv[2]
    raw = os.path.join(work, "raw")
    os.makedirs(out, exist_ok=True)
    made = []
    for kind, name, prefixes, title, legend in SHEETS:
        manifest = json.load(open(os.path.join(raw, f"{kind}_manifest.json")))
        made.append(build(raw, os.path.join(out, name), manifest, prefixes, title, legend))
        print(f"{name}: {len(made[-1]['rows'])} rows, {made[-1]['size'][0]}x{made[-1]['size'][1]}")
    json.dump(made, open(os.path.join(work, "sheets.json"), "w"), indent=1)


main()
