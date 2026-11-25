"""Contact sheets from blender_drag.renders(): python3 docs/animations/drag-source-packet/scripts/sheet.py"""
import os
from PIL import Image, ImageDraw

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "screenshots")
S, L = 300, 30
ROWS = [
    ("face up, head 1.3 m / 0", "D12328_faceUpHead"),
    ("face up, feet 1.5 m / 180", "D12336_faceUpFeet"),
    ("face down, head 1.3 m / 180", "D12344_faceDownHead"),
    ("face down, feet 1.4 m / 0", "D12352_faceDownFeet"),
]


def tile(sheet, name, x, y):
    sheet.paste(Image.open(os.path.join(DIR, name)).convert("RGB"), (x, y))


loops = Image.new("RGB", (3 * S, len(ROWS) * (S + L)), "white")
d = ImageDraw.Draw(loops)
for r, (label, stem) in enumerate(ROWS):
    y = r * (S + L)
    d.text((6, y + 8), f"loop {label}   (side f0 | side f13 | top f13)", fill="black")
    for c, suffix in enumerate(("side_f000", "side_f013", "top_f013")):
        tile(loops, f"{stem}_{suffix}.png", c * S, y + L)
loops.save(os.path.join(DIR, "drag_loops_sheet.png"))

chain = Image.new("RGB", (4 * S, 2 * (S + L)), "white")
d = ImageDraw.Draw(chain)
d.text((6, 8), "face up head: entry f0 | f11 | f22 at 1.3 m  ||  loop f13 at the 70 spot (1.0 m)", fill="black")
for c, name in enumerate(("D12326_faceUpHead_entry_side_f000.png", "D12326_faceUpHead_entry_side_f011.png",
                          "D12326_faceUpHead_entry_side_f022.png", "D12328_faceUpHead_at70spot_side_f013.png")):
    tile(chain, name, c * S, L)
d.text((6, S + L + 8), "face up head: let-go f0 | f10 at 1.3 m", fill="black")
for c, name in enumerate(("D12330_faceUpHead_letGo_side_f000.png", "D12330_faceUpHead_letGo_side_f010.png")):
    tile(chain, name, c * S, S + 2 * L)
chain.save(os.path.join(DIR, "drag_chain_sheet.png"))
