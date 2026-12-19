"""Composes the before/after sheet from capture.mjs shots (Pillow).
    python3 -I compose.py <shots-dir> <output.jpg>
"""
import sys
from PIL import Image, ImageDraw, ImageFont
S = sys.argv[1]
OUT = sys.argv[2]
F = "/usr/share/fonts/truetype/dejavu/"
title = ImageFont.truetype(F + "DejaVuSans-Bold.ttf", 30)
head = ImageFont.truetype(F + "DejaVuSans-Bold.ttf", 22)
small = ImageFont.truetype(F + "DejaVuSans.ttf", 17)
W, PAD, GAP = 1920, 16, 8
BG, FG, MUTED = (24, 26, 32), (235, 235, 240), (160, 165, 175)
TAG = {"before": (200, 90, 80), "after": (90, 190, 120)}

def load(name, box=None, scale=1.0):
    im = Image.open(f"{S}/{name}.png").convert("RGB")
    if box: im = im.crop(box)
    if scale != 1.0: im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    return im

def tagged(im, label, caption):
    d = ImageDraw.Draw(im)
    color = TAG[label]
    d.rectangle([0, 0, 112, 30], fill=color)
    d.text((8, 4), label.upper(), font=head, fill=(255, 255, 255))
    if caption:
        tw = d.textlength(caption, font=small)
        d.rectangle([im.width - tw - 16, im.height - 28, im.width, im.height], fill=(0, 0, 0))
        d.text((im.width - tw - 8, im.height - 25), caption, font=small, fill=FG)
    return im

rows = []
def section(text, sub, tiles):
    rows.append(("head", text, sub))
    rows.append(("tiles", tiles))

ids = ["the-rock", "steve-austin", "undertaker"]
section("Character Creator stage", "CharacterStage + AkiCharacterRig, idle stance frame 0, front camera",
        [tagged(load(f"creator_{i}_{t}", scale=0.75), t, i) for i in ids for t in ("before", "after")])
section("Match roster preview", "createRosterPreviewScene + compiled CAW GLB via loadCharacterContainer",
        [tagged(load(f"roster_{i}_{t}", (30, 60, 390, 600), scale=0.8), t, i) for i in ids for t in ("before", "after")])
for match, caption in (("match_rock_vs_taker", "undertaker vs the-rock"), ("match_austin_vs_rock", "the-rock vs steve-austin")):
    section(f"Match arena (RAW is WAR, gameplay camera, 2.6x crop): {caption}",
            "MatchArenaScene lighting D: wrestler-fill / wrestler-key / wrestler-rim scoped to the wrestlers",
            [tagged(load(f"{match}_{t}", (460, 360, 820, 560), scale=2.6), t, None) for t in ("before", "after")])
section("Close-ups (Character Creator, 2x)", "the-rock head camera, and torso crop of the front camera",
        [tagged(load(f"creator_the-rock_head_{t}", (70, 180, 350, 540), scale=1.55), t, "head") for t in ("before", "after")] +
        [tagged(load(f"creator_the-rock_{t}", (90, 80, 330, 330), scale=1.86), t, "torso") for t in ("before", "after")])

def layout(tiles):
    n = len(tiles)
    avail = W - 2 * PAD - GAP * (n - 1)
    total = sum(t.width for t in tiles)
    k = min(1.0, avail / total)
    return [t if k == 1.0 else t.resize((round(t.width * k), round(t.height * k)), Image.LANCZOS) for t in tiles]

blocks = []
y = 0
for row in rows:
    if row[0] == "head":
        blocks.append(("head", row[1], row[2])); y += 70
    else:
        tiles = layout(row[1]); blocks.append(("tiles", tiles)); y += max(t.height for t in tiles) + 18
H = 150 + y + 60
sheet = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(sheet)
d.text((PAD, 18), "Stage 2B: Character Creator wrestlers in Babylon.js WebGL, before vs after", font=title, fill=FG)
d.text((PAD, 62), "Headless Chromium 1254 (SwiftShader WebGL2). BEFORE = commit edded9b8. AFTER = Preset-A polishNormals.ts + roughness 0.76, trilinear/aniso-4 textures,", font=small, fill=MUTED)
d.text((PAD, 86), "cool rim lights (match 0.52, roster 0.52, creator 0.48), darker fill ground colours. Same harness page, same poses and cameras; only the code tree differs.", font=small, fill=MUTED)
y = 130
for block in blocks:
    if block[0] == "head":
        d.text((PAD, y + 14), block[1], font=head, fill=FG)
        d.text((PAD, y + 44), block[2], font=small, fill=MUTED)
        y += 70
    else:
        tiles = block[1]
        x = PAD
        for i, t in enumerate(tiles):
            sheet.paste(t, (x, y)); x += t.width + GAP
            if i % 2 == 1: x += 6
        y += max(t.height for t in tiles) + 18
d.text((PAD, H - 40), "Harness and capture: docs/characters/wrestler-shading-pilot/BABYLON-POLISH-REPORT.md", font=small, fill=MUTED)
sheet.save(OUT, quality=88, optimize=True, progressive=True)
print(OUT, sheet.size)
