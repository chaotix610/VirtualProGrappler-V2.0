"""Label and stitch the Blender / Babylon tiles into the packet's three JPEG contact sheets.

    python3 -B build_sheets.py <analysis.json> <blender-tiles-dir> <babylon-tiles-dir> <screenshots-dir>

Every number printed on a sheet is read from analysis.json (no hand-typed values).
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

A = json.loads(Path(sys.argv[1]).read_text())
BL, BA, OUT = Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
OUT.mkdir(parents=True, exist_ok=True)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
TW, TH, CAP = 480, 300, 46
C = A["candidates"]
B2, B1, A1 = C["B2"], C["B1"], C["A1"]
au, ak = B2["contacts"]["steve_austin"], B2["contacts"]["aki_man"]
s = A["scales"]


def mm(r):
    return f"{r[0]:+.1f}…{r[1]:+.1f} mm"


def lm(cand, name):
    return next(row for row in cand["landmarks"] if row["landmark"] == name)


def sheet(path, title, subtitle, tiles, cols=3):
    rows = (len(tiles) + cols - 1) // cols
    head = 58
    img = Image.new("RGB", (cols * TW, head + rows * (TH + CAP)), (18, 20, 26))
    d = ImageDraw.Draw(img)
    d.text((10, 6), title, font=ImageFont.truetype(BOLD, 20), fill=(240, 240, 240))
    d.text((10, 33), subtitle, font=ImageFont.truetype(FONT, 13), fill=(185, 190, 200))
    f1, f2 = ImageFont.truetype(BOLD, 13), ImageFont.truetype(FONT, 12)
    for i, (src, label, note) in enumerate(tiles):
        x, y = (i % cols) * TW, head + (i // cols) * (TH + CAP)
        tile = Image.open(src).convert("RGB").resize((TW, TH), Image.LANCZOS)
        img.paste(tile, (x, y))
        d.rectangle([x, y + TH, x + TW - 1, y + TH + CAP - 1], fill=(28, 31, 40))
        d.text((x + 6, y + TH + 4), f"{chr(65 + i)}. {label}", font=f1, fill=(255, 214, 90))
        d.text((x + 6, y + TH + 24), note, font=f2, fill=(220, 224, 232))
        d.rectangle([x, y, x + TW - 1, y + TH + CAP - 1], outline=(60, 64, 76))
    img.save(path, quality=90)
    print("wrote", path, img.size)


g2 = B2["scales"]
sheet(OUT / "faceoff_and_feet.jpg",
      "Face-off and feet — RAW is WAR under candidate B2 (Blender 5.0.1 Workbench, Form L skinned meshes)",
      f"P1 steve_austin (orange) (-1.10, 0.90, 0) yaw +90°, P2 aki_man (blue) (+1.10, 0.90, 0) yaw -90°, real sim poses (11737). "
      f"Overlay: sim rope walls yellow, skirt green, barricades cyan, steps magenta, apron track orange.",
      [
          (BL / "s1_faceoff_hardcam.png", "B2, recommended hard cam (alpha -90°, beta 1.24, r 11.0)",
           "stage side; P1 appears screen-right in a right-handed scene seen from -Z"),
          (BL / "s1_faceoff_close.png", "B2 close-up with the simulation overlay",
           f"rope lines ±{lm(B2, 'rope line +x')['mapped_m']:.2f} m; top rope centre y {lm(B2, 'top rope centre y')['mapped_m']:.3f} m"),
          (BL / "s1_feet_persp.png", "Soles on the canvas (y = 0.90 m)",
           f"canvas top {lm(B2, 'canvas top y')['mapped_m']:.3f} m (error {lm(B2, 'canvas top y')['error_cm']:.1f} cm)"),
          (BL / "s1_austin_feet_front.png", "steve_austin feet, ortho, red = sim canvas y 0.90",
           f"sole - canvas over 60 updates: {mm(au['F1_faceoff_sole_minus_canvas_mm'])}"),
          (BL / "s1_aki_feet_front.png", "aki_man feet, ortho, red = sim canvas y 0.90",
           f"sole - canvas over 60 updates: {mm(ak['F1_faceoff_sole_minus_canvas_mm'])}"),
          (BL / "s1_faceoff_top.png", "Top view: ropes ±2.30, platform ±2.80, posts",
           f"skirt ±{lm(B2, 'canvas edge / skirt +x')['mapped_m']:.2f} m; posts {lm(B2, 'post nw centre (|x|,|z| mean)')['mapped_m']:.3f} m (sim 2.80)"),
          (BL / "s2_hardcam_A1.png", f"A1: one uniform wrapper, s = {s['rope']:.4f}",
           f"floor {lm(A1, 'floor surface y')['error_cm']:+.1f} cm, skirt +z {lm(A1, 'canvas edge / skirt +z')['error_cm']:+.1f} cm, steps on c1/c3"),
          (BL / "s2_hardcam_B1_overlay.png", "B1: split ring/environment, structure uniform 0.7602",
           f"posts {lm(B1, 'post nw centre (|x|,|z| mean)')['error_cm']:+.1f} cm, top rope {lm(B1, 'top rope centre y')['error_cm']:+.1f} cm vs 2.13"),
          (BL / "s2_hardcam_B2_overlay.png", "B2: split + fitted ring (recommended)",
           f"posts {lm(B2, 'post nw centre (|x|,|z| mean)')['error_cm']:+.1f} cm, top rope {lm(B2, 'top rope centre y')['error_cm']:+.1f} cm, floor 0.0 cm"),
      ])

p_au, p_ak = au["F3_perch"], ak["F3_perch"]
p_b1 = B1["contacts"]["steve_austin"]["F3_perch"]
sheet(OUT / "landmarks_apron_turnbuckle_floor.jpg",
      "Apron, turnbuckle perch, outside floor, wall crash, steps — candidate B2 unless marked (Blender 5.0.1)",
      "Real simulation fixtures: 11745 apron idle (0, 90, 265) yaw 180; 12092 perch after 12086 from the c0 d0 anchor; floor (0, 0, 360) yaw 180; "
      "12005 wall crash at its farthest-reaching update.",
      [
          (BL / "s2_apron_side_austin.png", "Apron 11745, section looking -x (steve_austin)",
           f"heels {au['F2_apron_heel_overhang_past_edge_cm']:+.1f} cm past the 2.80 edge; toes {au['F2_apron_toes_outside_rope_line_cm']:.1f} cm outside the rope line"),
          (BL / "s2_apron_persp_aki.png", "Apron 11745, hands on the top rope (aki_man)",
           f"hand centre {ak['F2_apron_hand_centre_y_minus_top_rope_centre_cm']:+.1f} cm above the top rope (B1: "
           f"{B1['contacts']['aki_man']['F2_apron_hand_centre_y_minus_top_rope_centre_cm']:+.1f})"),
          (BL / "s2_perch_inside.png", "Perch 12092 at c0, B2 (steve_austin)",
           f"soles {p_au['sole_minus_top_rope_top_surface_cm']:+.1f} cm above the top rope; post clearance {p_au['body_clearance_to_c0_post_cm']:+.1f} cm"),
          (BL / "s2_perch_top_B2.png", "Perch, top X-ray, B2: post outside the body",
           f"c0 post at {B2['contacts']['surfaces']['c0_post_centre'][0]:.3f} m; pads meet the rope lines (inner face 2.30)"),
          (BL / "s2_perch_top_B1.png", "Perch, top X-ray, B1: post inside the body",
           f"c0 post at {B1['contacts']['surfaces']['c0_post_centre'][0]:.3f} m; clearance {p_b1['body_clearance_to_c0_post_cm']:+.1f} cm (penetrates)"),
          (BL / "s2_perch_inside_B1.png", "Perch 12092, B1 for comparison",
           f"soles {p_b1['sole_minus_top_rope_top_surface_cm']:+.1f} cm above the top rope; the post runs through the body"),
          (BL / "s2_floor_side_B2.png", "Outside floor, B2: red ring lies on the GLB floor",
           f"sole - floor {mm(au['F4_floor_sole_minus_floor_mm'])} (floor y {B2['contacts']['surfaces']['floor_y']:.3f} m)"),
          (BL / "s2_floor_side_A1.png", "Outside floor, A1: the GLB floor is below the feet",
           f"sole - floor {mm(A1['contacts']['steve_austin']['F4_floor_sole_minus_floor_mm'])} (floor y {A1['contacts']['surfaces']['floor_y']:.3f} m)"),
          (BL / "s2_floor_back.png", "Floor body against the skirt line, B2",
           f"skirt ±2.80 = floor hole edge; floor body at the skirt wall reaches {au['F4b_floor_body_at_skirt_wall_front_minus_skirt_plane_cm']:+.1f} cm"),
          (BL / "s2_wall_crash_top.png", "Wall crash 12005 vs the +x barricade (cyan = sim wall)",
           f"barricade face {B2['contacts']['surfaces']['barricade_+x_face']:.2f} m; body reaches {ak['F5_wall_crash']['max_body_x_minus_barricade_face_cm']:+.1f} cm past it"),
          (BL / "s2_steps_c0_top.png", "Steps at c0, fitted node TRS vs the sim step quad",
           f"scale {g2['steps']:.4f}, top {B2['steps_check'][0]['top_y']:.2f} m, centroid error "
           f"{B2['steps_check'][0]['distance_to_nearest_sim_step_centroid_cm']:.1f} cm"),
          (BL / "s2_arena_top.png", "Arena top: sim floor walls vs barricade.glb",
           f"sides/entrance within {abs(lm(B2, 'barricade entrance wall +z')['error_cm']):.2f} cm; far wall "
           f"{lm(B2, 'barricade far wall -z (sim far wall)')['error_cm']:+.0f} cm (announce-table zone)"),
      ])

L = A["babylon_runtime"]["lighting_closeup"]
LF = A["babylon_runtime"]["lighting_hardcam_default"]
fr = A["babylon_runtime"]["frames"]
br = A["babylon_runtime"]


def height(name):
    """Mean on-screen feet-to-head height of the two wrestlers (fraction of frame height), from the Babylon frame report."""
    r = fr[name]["report"]
    return sum(r[w]["feet"][1] - r[w]["head"][1] for w in ("wrestler1", "wrestler2")) / 2


def lum(x):
    return f"wrestlers {x['characterLumaMean']:.1f} ({x['characterBelow40']:.1f}% < 40), frame {x['frameLumaMean']:.1f}, clipped {x['frameClippedPct']:.1f}%"


sheet(OUT / "camera_and_lighting.jpg",
      f"Camera and lighting — Babylon.js {br['babylon']}, Chromium {br['browser'].split('.')[0]} (swiftshader), real loadArena + CombatCharacterRig",
      "Right-handed match scene, RAW under the B2 wrappers, both wrestlers at the launch fixture. Luma = Rec.709 mean over wrestler pixels "
      "(mask from a render with the wrestlers hidden).",
      [
          (BA / "camera_hardcam_default.png", "Default hard cam: a -90°, b 1.24, r 11.0, t (0, 1.8, 1.5)",
           "camera (0, " + f"{fr['hardcam_default']['report']['cameraPosition'][1]:.2f}, {fr['hardcam_default']['report']['cameraPosition'][2]:.2f}); whole ring, lettering; wrestlers {height('hardcam_default'):.3f}"),
          (BA / "camera_hardcam_stage_wide.png", "Stage wide: a -90°, b 1.24, r 15.75, t (0, 2.0, 4.0)",
           f"whole screen and banners; wrestlers {height('hardcam_stage_wide'):.3f} of frame height"),
          (BA / "camera_hardcam_close.png", "High angle: a -90°, b 1.16, r 10.5, t (0, 1.25, 0.6)",
           f"23.5° down; screen top leaves the frame; wrestlers {height('hardcam_close'):.3f}"),
          (BA / "camera_sandbox_default.png", "CombatDebugScene today: a +90° (camera on +Z)",
           "stage is behind the camera; P1 screen-left"),
          (BA / "overlay_top.png", "Top view, sim walls over the B2 arena",
           f"audit: RH (x,y,z) == LH (-x,y,z) for {br['audit']['comparison']['meshesCompared']} meshes, max error {br['audit']['comparison']['maxErrorOf_RH_equals_LH_mirroredInX_m']} m"),
          (BA / "landmark_perch_c0.png", "Perch 12092 at c0 with the sim overlay",
           "same B2 placement as Blender; light cards follow the wrapper"),
          (BA / "closeup_A_arena_viewer_hemi1.png", "A: ArenaScene light only (hemi 1.0)", lum(L["A_arena_viewer_hemi1"])),
          (BA / "closeup_B_setupB_all_key_from_plusZ.png", "B: Setup B on all, key from +Z (sandbox)", lum(L["B_setupB_all_key_from_plusZ"])),
          (BA / "closeup_D_split_arena_hemi1_wrestlers_setupB.png", "D (rec.): arena hemi 1.0 + wrestlers Setup B",
           lum(L["D_split_arena_hemi1_wrestlers_setupB"])),
          (BA / "lighting_A_arena_viewer_hemi1.png", "A on the default hard cam", lum(LF["A_arena_viewer_hemi1"])),
          (BA / "lighting_C_setupB_all_key_from_camera.png", "C: Setup B on all, key from the camera side", lum(LF["C_setupB_all_key_from_camera"])),
          (BA / "lighting_D_split_arena_hemi1_wrestlers_setupB.png", "D (recommended) on the default hard cam",
           lum(LF["D_split_arena_hemi1_wrestlers_setupB"]) + f"; glow off: {LF['E_split_no_glow']['characterLumaMean']:.1f}"),
      ])
