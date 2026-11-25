"""Contact sheets from blender_pickup.renders(): python3 docs/animations/pick-up-source-packet/scripts/sheet.py"""
import glob, os
from PIL import Image, ImageDraw

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "screenshots")
S, L = 280, 26


def sheet(rows, name):
    img = Image.new("RGB", (3 * S, len(rows) * (S + L)), "white")
    d = ImageDraw.Draw(img)
    for r, (label, stem) in enumerate(rows):
        files = sorted(glob.glob(os.path.join(DIR, stem + "*.png")))[:3]
        d.text((6, r * (S + L) + 7), label + "  (start | middle | end)", fill="black")
        for c, f in enumerate(files):
            img.paste(Image.open(f).convert("RGB"), (c * S, r * (S + L) + L))
    img.save(os.path.join(DIR, name))


sheet([("face up, approach 1, step 3: stood up (12178)", "S12178_a1_high_f"),
       ("face up, approach 1, step 4: he hits back, attacker doubled over (12182)", "S12182_a1_high_f"),
       ("face up, approach 1, step 5: left sitting up (12198)", "S12198_a1_high_f")], "face_up_branches.png")
sheet([("face down, approach 3, step 3: stood up, back turned (12192)", "S12192_a3_high_f"),
       ("face down, approach 3, step 4: into the back hold (12196)", "S12196_a3_high_f"),
       ("face down, approach 3, step 5: left on all fours (12225)", "S12225_a3_high_f")], "face_down_branches.png")
sheet([("short form 1 (sitting), step 1 (12206)", "S12206_short1_high_f"),
       ("short form 3 (kneeling) at [-0.31, 0, 0.99] m / 90, step 1 (12233)", "S12233_short3_high_f"),
       ("short form 3, step 3: into the back hold (12241)", "S12241_short3_high_f")], "short_forms.png")
