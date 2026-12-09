# CHAR-01 contact sheet: labels and stacks blender_contact_sheet.py's renders (Pillow).
#   python3 docs/characters/aki-man-rebuild/scripts/sheet.py <render dir> <screenshots dir>
import os
import sys

from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
COLUMNS = [("Steve Austin (reference)", "steve_austin.glb"), ("AKI Man, rebuilt", "aki_man.glb"), ("AKI Man, legacy 2x *", "legacy/aki_man_2x.glb")]
ROWS = [
    ("1_rest", "Rest (bind pose)"),
    ("2_strike", "Strike: austin_punch at 0.5 s"),
    ("3_grapple", "Grapple: suplex at 1.5 s"),
    ("4_getup", "Get-up: clip 12153 (getting-up-kind-1) at 0.5 s"),
]
NOTE = ["* Legacy shown at Austin's root scale (0.0109667) and 180 degree turn for comparison; its file stores 0.022 and no turn.",
        "The same raw node values pose every model (pose_models.mjs). Blender 5.0.1, EEVEE (blender_contact_sheet.py)."]


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def main(render_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    tiles = [Image.open(os.path.join(render_dir, name + ".png")).convert("RGB") for name, _ in ROWS]
    width, label_h, header_h, note_h = tiles[0].width, 44, 76, 70
    sheet = Image.new("RGB", (width, header_h + sum(t.height + label_h for t in tiles) + note_h), (40, 40, 43))
    draw = ImageDraw.Draw(sheet)
    head, sub, label, small = font(BOLD, 24), font(FONT, 18), font(BOLD, 24), font(FONT, 18)
    for i, (title, file) in enumerate(COLUMNS):
        x = width * (2 * i + 1) // 6
        draw.text((x, 26), title, fill=(235, 235, 235), font=head, anchor="mm")
        draw.text((x, 56), file, fill=(180, 180, 180), font=sub, anchor="mm")
    y = header_h
    for tile, (_, text) in zip(tiles, ROWS):
        draw.text((16, y + label_h // 2), text, fill=(250, 210, 120), font=label, anchor="lm")
        sheet.paste(tile, (0, y + label_h))
        y += label_h + tile.height
    for k, line in enumerate(NOTE):
        draw.text((16, y + 20 + 26 * k), line, fill=(200, 200, 200), font=small, anchor="lm")
    sheet.save(os.path.join(out_dir, "contact-sheet.jpg"), quality=88)

    stored = Image.open(os.path.join(render_dir, "5_as_stored.png")).convert("RGB")
    panel = Image.new("RGB", (stored.width, stored.height + 50), (40, 40, 43))
    panel.paste(stored, (0, 50))
    ImageDraw.Draw(panel).text((16, 25), "As stored, rest pose: rebuilt aki_man.glb (1.952 m, Austin's facing) vs legacy aki_man_2x.glb "
                               "(3.916 m, root 0.022, no turn)", fill=(235, 235, 235), font=font(BOLD, 21), anchor="lm")
    panel.save(os.path.join(out_dir, "as-stored.jpg"), quality=88)


if __name__ == "__main__":
    main(*sys.argv[1:3])
