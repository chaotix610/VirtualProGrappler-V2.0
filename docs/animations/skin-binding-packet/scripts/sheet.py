# DEV-04 contact sheets. Composites each panel's mesh render with its marker overlay (the simulation's 19 joints and
# bones, drawn on top) and lays the panels out with captions.
#
#   python3 docs/animations/skin-binding-packet/scripts/sheet.py <render dir> <panels.json> <output dir>
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

renders, panels_path, out = sys.argv[1:4]
panels = json.load(open(panels_path))
TILE = (480, 360)


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


F_HEAD, F_CAP, F_NOTE = font(22), font(16), font(14)


def tile(index, size=TILE):
    mesh = Image.open(os.path.join(renders, f"panel_{index:02d}_mesh.png")).convert("RGBA")
    marks = Image.open(os.path.join(renders, f"panel_{index:02d}_mk.png")).convert("RGBA")
    return Image.alpha_composite(mesh, marks).convert("RGB").resize(size, Image.LANCZOS)


def headings_sheet():
    rows = [r for r in dict.fromkeys(p["row"] for p in panels if p["sheet"] == "headings")]
    cols = sorted({p["heading"] for p in panels if p["sheet"] == "headings"})
    head, strip, foot = 70, 30, 60
    sheet = Image.new("RGB", (TILE[0] * len(cols), head + len(rows) * (strip + TILE[1]) + foot), "white")
    d = ImageDraw.Draw(sheet)
    d.text((10, 8), "DEV-04: simulation joints (orange: Austin, P1; cyan: AKI Man, P2) over the skinned models at render scale 0.01", font=F_CAP, fill="black")
    for c, h in enumerate(cols):
        d.text((c * TILE[0] + 10, 38), f"heading {h:g}°", font=F_HEAD, fill="black")
    for r, row in enumerate(rows):
        y = head + r * (strip + TILE[1])
        label = next(p["label"] for p in panels if p["row"] == row)
        d.text((10, y + 6), label, font=F_CAP, fill="black")
        for c, h in enumerate(cols):
            p = next(p for p in panels if p["row"] == row and p["heading"] == h)
            sheet.paste(tile(p["index"]), (c * TILE[0], y + strip))
    y = head + len(rows) * (strip + TILE[1]) + 8
    d.text((10, y), "Yellow: the actor's heading (AKI Man's in the get-up row). Red +X and blue +Z are the simulation's axes; yaw 0 faces +Z.", font=F_NOTE, fill="black")
    d.text((10, y + 22), "Same camera in every panel. Markers are Body.joints; meshes are posed by skin_mapping.mjs from the same clip samples.", font=F_NOTE, fill="black")
    sheet.save(os.path.join(out, "headings.jpg"), quality=88)


def scale_sheet():
    captions = {
        "bind": ["As stored, no pose. Left: the clips' rest pose (faces +Z, feet on the mat).",
                 "Right: Austin's bind pose (faces -Z, origin at the waist, 9.67% larger)."],
        "stance": ["Stance 11737 facing the camera. Left to right: model at the authored 0.0109667,",
                   "model at 0.01, the clip's embedded mesh. Lines: tops of head 165 / 181 cm."],
        "lockup-0.01": ["Front lock-up at 0.63 m, both models at root scale 0.01:", "meshes and simulation joints coincide."],
        "lockup-0.0109667": ["The same lock-up at the authored 0.0109667:", "meshes sit up to 15 cm off the simulation joints."],
    }
    scale = [p for p in panels if p["sheet"] == "scale"]
    big = (600, 450)
    cap = 50
    sheet = Image.new("RGB", (big[0] * 2, 40 + 2 * (big[1] + cap)), "white")
    d = ImageDraw.Draw(sheet)
    d.text((10, 10), "DEV-04: scale, axes and origin. Orange/cyan: simulation joints for each figure's position.", font=F_CAP, fill="black")
    for i, p in enumerate(scale):
        x, y = (i % 2) * big[0], 40 + (i // 2) * (big[1] + cap)
        for k, line in enumerate(captions[p["row"]]):
            d.text((x + 10, y + 4 + k * 20), line, font=F_NOTE, fill="black")
        sheet.paste(tile(p["index"], big), (x, y + cap))
    sheet.save(os.path.join(out, "scale-and-axes.jpg"), quality=88)


os.makedirs(out, exist_ok=True)
headings_sheet()
scale_sheet()
print("wrote", os.path.join(out, "headings.jpg"), os.path.join(out, "scale-and-axes.jpg"))
