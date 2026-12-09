"""Stack candidate rows of several keys into one image: python3 stack.py <render dir> <out.png> KEY:tag1,tag2 ..."""
import pathlib, re, sys
from PIL import Image, ImageDraw
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
rows = []
for spec in sys.argv[3:]:
    key, tags = spec.split(":")
    for tag in tags.split(","):
        fs = sorted(src.glob(f"{key}_{tag}_high_f*.png"), key=lambda p: int(re.search(r"_f(\d+)", p.name).group(1)))
        rows.append((f"{key} {tag}", [Image.open(p).convert("RGB") for p in fs], [int(re.search(r'_f(\d+)', p.name).group(1)) for p in fs]))
tile = rows[0][1][0].size[0]; lab = 150
W = lab + tile * max(len(r[1]) for r in rows)
sheet = Image.new("RGB", (W, tile * len(rows)), "white"); d = ImageDraw.Draw(sheet)
for i, (name, ims, frs) in enumerate(rows):
    d.text((4, i * tile + 6), name.replace(" ", "\n", 1) + "\nf " + ",".join(map(str, frs)), fill="black")
    for j, im in enumerate(ims):
        sheet.paste(im, (lab + j * tile, i * tile))
sheet.save(out); print(out, sheet.size)
