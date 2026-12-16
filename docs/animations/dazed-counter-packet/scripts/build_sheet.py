"""Stitch the Blender tiles from <work_dir>/raw into the packet's JPEG contact sheets.

    python3 -I -B build_sheet.py <work_dir> <screenshots_dir>

Each sheet row is one manifest row: the caption above it is the row label written by blender_study.py, and each
tile carries its view or frame title. Writes <work_dir>/sheets.json.
"""
import json
import os
import sys
import textwrap

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
VIEWS = ("Views: front = from the start facing (+Z), left side = from the wrestler's left (+X), top = straight "
         "down with +X to the right and +Z (the start facing) down the image.")
SHEETS = [
    ("seams", "start_seams_50_51_53_to_11887.jpg",
     "Start seams: dazed-family poses (50, 51, 53) against 11887 Roll #1 frame 0 at the same body position and yaw",
     "Blue = the source pose as the runtime draws it (12556 and 12562 without root motion, staggers with the "
     "pelvis held at its first-frame xz); orange = 11887 frame 0 with the body yaw kept. Every source frame is "
     "measured in analysis.json (measure.start_seams); each row shows the source frame at the median seam. " + VIEWS),
    ("ends", "end_seams_11887_to_48_and_1.jpg",
     "End seams: 11887's last frame against the next states' first poses at the engine end turn (-149.77 deg)",
     "Orange = 11887 frame 28 (root motion extracted, pelvis held at its first-frame xz); green = 12519 (state 48, "
     "one update, then state 1) or 11737 frame 0 turned by the end turn; the last row is the shipped state-6 "
     "Roll 15320 with its -160 deg move-CSV turn. " + VIEWS),
    ("candidates", "roll_candidates_11887_15320_12105.jpg",
     "Candidates: 11887 Roll #1 against the slot-208 Roll 15320, and the 12105 crouch dodge",
     "Clip frames (root motion included). Orange = 11887, blue = 15320 (rows 1-3) or 12105 (row 4). 11887 is "
     "the same motion as 15320 turned about +Y, not a duplicate file. " + VIEWS),
    ("ring", "roll_away_ring_boundaries.jpg",
     "State 104 roll-away in the ring: representative starts with the runtime wall push (ring-standard.glb, B2)",
     "Strobe colours run light to dark orange over frames 0-28 (every 4th), green = the state-48 stance after the "
     "roll. Positions come from prepare.py's wall-pass simulation (rope walls at +-2.30 m, wall-sphere minimum "
     "radius 0 during the roll, 30 at 48); BVH counts are from Blender. Platform overlaps are the mesh dipping "
     "under the canvas, as the shipped state-6 roll does."),
    ("floor", "roll_away_floor_boundaries.jpg",
     "State 104 roll-away on the floor: skirt, barricade and steps with the runtime floor-wall and post push",
     "Strobe colours run light to dark orange over frames 0-28 (every 4th), green = the state-48 stance. Floor "
     "walls use floorWallPush (approach test) and pushOffPosts; visual barricade.glb (RAW environment wrapper) "
     "and ring-steps.glb (MATCH_STEPS)."),
]


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def build(raw, out_path, manifest, title, legend):
    rows = []
    for e in manifest:
        if not rows or rows[-1]["id"] != e["row"]:
            rows.append({"id": e["row"], "label": e["label"], "tiles": []})
        rows[-1]["tiles"].append(e)
    f_title, f_text, f_tile = font(BOLD, 20), font(FONT, 14), font(FONT, 13)
    tile = Image.open(os.path.join(raw, rows[0]["tiles"][0]["file"])).size
    cols = max(len(r["tiles"]) for r in rows)
    width = max(cols * tile[0], 900)
    chars = max(60, width // 8)
    titles = textwrap.wrap(title, max(40, width // 12))
    head = textwrap.wrap(legend, chars)
    top = 6 + 26 * len(titles)
    head_h = top + 2 + 20 * len(head) + 10
    wrapped = [textwrap.wrap(r["label"], chars) for r in rows]
    height = head_h + sum(10 + 18 * len(w) + tile[1] for w in wrapped)
    sheet = Image.new("RGB", (width, height), "white")
    d = ImageDraw.Draw(sheet)
    for i, line in enumerate(titles):
        d.text((8, 6 + 26 * i), line, fill="black", font=f_title)
    for i, line in enumerate(head):
        d.text((8, top + 2 + 20 * i), line, fill=(60, 60, 60), font=f_text)
    y = head_h
    for r, lines in zip(rows, wrapped):
        d.line([(0, y + 2), (width, y + 2)], fill=(170, 170, 170))
        for i, line in enumerate(lines):
            d.text((8, y + 6 + 18 * i), line, fill="black", font=f_text)
        y += 10 + 18 * len(lines)
        for col, t in enumerate(r["tiles"]):
            im = Image.open(os.path.join(raw, t["file"])).convert("RGB")
            sheet.paste(im, (col * tile[0], y))
            d.text((col * tile[0] + 6, y + 4), t["title"], fill="black", font=f_tile)
        y += tile[1]
    sheet.save(out_path, quality=86, optimize=True)
    return {"file": os.path.basename(out_path), "rows": [r["id"] for r in rows], "size": [width, height]}


def main():
    work, out = sys.argv[1], sys.argv[2]
    raw = os.path.join(work, "raw")
    os.makedirs(out, exist_ok=True)
    made = []
    for kind, name, title, legend in SHEETS:
        manifest = json.load(open(os.path.join(raw, f"{kind}_manifest.json")))
        made.append(build(raw, os.path.join(out, name), manifest, title, legend))
        print(f"{name}: {len(made[-1]['rows'])} rows, {made[-1]['size'][0]}x{made[-1]['size'][1]}")
    json.dump(made, open(os.path.join(work, "sheets.json"), "w"), indent=1)


main()
