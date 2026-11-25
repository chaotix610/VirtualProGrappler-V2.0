"""Compose blender_ground.render() PNGs into one labelled sheet: one row per (tag, view), one column per frame.
    python3 sheet.py <render dir> <key> <out.png> [tag ...] [--label "text"]
"""
import pathlib, re, sys
from PIL import Image, ImageDraw

args = sys.argv[1:]
label = ""
if "--label" in args:
    i = args.index("--label"); label = args[i + 1]; del args[i:i + 2]
src, key, out, tags = pathlib.Path(args[0]), args[1], pathlib.Path(args[2]), args[3:]
rows = {}
for p in src.glob(f"{key}_*_f[0-9][0-9][0-9].png"):
    m = re.match(rf"{re.escape(key)}_(.+)_(side|top|front34)_f(\d+)\.png", p.name)
    if not m or (tags and m.group(1) not in tags):
        continue
    rows.setdefault((m.group(1), m.group(2)), {})[int(m.group(3))] = p
order = sorted(rows, key=lambda r: ((tags.index(r[0]) if tags else 0), r[0], r[1]))
frames = sorted({f for r in rows.values() for f in r})
tile = Image.open(next(iter(rows[order[0]].values()))).size[0]
head, lab = 16, 110
sheet = Image.new("RGB", (lab + tile * len(frames), head + tile * len(order)), "white")
d = ImageDraw.Draw(sheet)
d.text((4, 2), f"{key} {label}  |  blue = actor, red = target   frames: {', '.join(map(str, frames))}", fill="black")
for r, row in enumerate(order):
    d.text((4, head + r * tile + tile // 2), f"{row[0]}\n{row[1]}", fill="black")
    for c, f in enumerate(frames):
        if f in rows[row]:
            sheet.paste(Image.open(rows[row][f]).convert("RGB"), (lab + c * tile, head + r * tile))
out.parent.mkdir(parents=True, exist_ok=True)
sheet.save(out)
print(out, sheet.size)
