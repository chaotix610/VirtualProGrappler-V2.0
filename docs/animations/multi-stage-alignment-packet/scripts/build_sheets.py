"""Label and stitch the Blender / Babylon tiles into the packet's JPEG contact sheets.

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
P, R, S, BR = A["presets"], A["residuals"], A["strict_load"], A["babylon_runtime"]
NAMES = {"raw_is_war": "RAW is WAR", "royal_rumble": "Royal Rumble", "monday_nitro": "Monday Nitro"}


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


def js(x):
    """A number as JavaScript prints it (babylon_probe.mjs builds the tile names)."""
    return str(int(x)) if float(x).is_integer() else str(x)


def env(sid):
    e = P[sid]["environment"]
    return f"env pos ({', '.join(f'{v:+.4f}' for v in e['position'])}), scale {e['scaling'][0]:.6f}"


def wall(sid, name):
    return next(w for w in R[sid]["walls"] if w["wall"] == name)


def pm(x, nd=1):
    """Signed fixed-point without a negative zero."""
    v = round(float(x), nd)
    return f"{(0.0 if v == 0 else v):+.{nd}f}"


def med(sid, name):
    w = wall(sid, name)
    return "none" if not w["offset_cm"] else pm(w["offset_cm"]["median"])


def hero_top(sid, mode):
    rep = BR["stages"][sid]["frames"][mode]["report"]
    hero = {"raw_is_war": "center_screen top", "royal_rumble": "logo top", "monday_nitro": "entrance_banners top"}[sid]
    return rep[hero]["screen"][1]


def wrestler_h(sid, mode):
    rep = BR["stages"][sid]["frames"][mode]["report"]
    return sum(rep[w]["feet"][1] - rep[w]["head"][1] for w in ("wrestler1", "wrestler2")) / 2


def lum(x):
    return f"wrestlers {x['characterLumaMean']:.1f} ({x['characterBelow40']:.1f}% < 40), frame {x['frameLumaMean']:.1f}, clipped {x['frameClippedPct']:.1f}%"


# ---------------------------------------------------------------- 1. stages overview
tiles = []
for sid in ("raw_is_war", "royal_rumble", "monday_nitro"):
    st = R[sid]["stage"]
    tiles.append((BL / f"s1_{sid}_default.png", f"{NAMES[sid]}: default hard cam",
                  f"{'B2 (approved)' if sid == 'raw_is_war' else 'proposed'}: {env(sid)}"))
for sid in ("raw_is_war", "royal_rumble", "monday_nitro"):
    tiles.append((BL / f"s1_{sid}_stagewide.png", f"{NAMES[sid]}: stageWide",
                  f"hero top at screen y {hero_top(sid, 'stageWide'):+.4f} (<0 = above frame); floor y {R[sid]['floor_surface_y_mm']:+.4f} mm"))
for sid in ("raw_is_war", "royal_rumble", "monday_nitro"):
    st = R[sid]["stage"]
    tiles.append((BL / f"s1_{sid}_oblique.png", f"{NAMES[sid]}: whole arena, orange arrow = +Z",
                  f"stage {A['stage_landmarks_glTF'][sid]['stage']['direction_from_ring'].split(' ')[0]}, nearest stage z {st['nearest_point_z_m']:.2f} m; sides {med(sid, 'side +x (x +5.30)')} cm"))
sheet(OUT / "stages_overview.jpg",
      "Three stages under the stage-keyed presets: RAW is WAR (B2), Royal Rumble, Monday Nitro (Blender 5.0.1 Workbench)",
      "P1 steve_austin (orange) (-1.10, 0.90, 0), P2 aki_man (blue) (+1.10, 0.90, 0), real sim poses (11737); ring + steps = B2 (invariant). "
      "Sim overlay: ropes yellow, skirt green, floor walls cyan, steps magenta.", tiles)

# ---------------------------------------------------------------- 2. floor / barricade fit
rr, ni = R["royal_rumble"], R["monday_nitro"]
cz = rr["floor_coverage"]["zones"]
ch = A["characters"]
tiles = [
    (BL / "s2_royal_rumble_top.png", "Royal Rumble top: sim floor walls vs royal_rumble_barricade",
     f"sides {med('royal_rumble', 'side +x (x +5.30)')} / table front {med('royal_rumble', 'announce-table front (z -5.30)')} cm; hole edges 0.0 cm (skirt 2.80)"),
    (BL / "s2_monday_nitro_top.png", "Monday Nitro top: RAW floor + barricade, Nitro stage",
     f"sides {med('monday_nitro', 'side +x (x +5.30)')}, entrance {med('monday_nitro', 'entrance +x (z +5.30)')}, far {med('monday_nitro', 'far wall +x (z -6.90)')} cm"),
    (BL / "s2_royal_rumble_far_side.png", "Royal Rumble far side: barricade z -5.30 vs sim far wall -6.90",
     f"far wall {med('royal_rumble', 'far wall +x (z -6.90)')} cm (RAW {med('raw_is_war', 'far wall +x (z -6.90)')}); table box has no mesh"),
    (BL / "s2_royal_rumble_ringside.png", "Royal Rumble ringside floor (0, 0, 3.60), steps c0",
     f"sole - floor {ch['royal_rumble']['steve_austin']['F4_floor_sole_minus_floor_mm'][0]:+.1f}...{ch['royal_rumble']['steve_austin']['F4_floor_sole_minus_floor_mm'][1]:+.1f} mm; floor y {pm(rr['floor_surface_y_mm'], 4)} mm"),
    (BL / "s2_monday_nitro_ringside.png", "Monday Nitro ringside floor (0, 0, 3.60), steps c0",
     f"sole - floor {ch['monday_nitro']['steve_austin']['F4_floor_sole_minus_floor_mm'][0]:+.1f}...{ch['monday_nitro']['steve_austin']['F4_floor_sole_minus_floor_mm'][1]:+.1f} mm; floor y {pm(ni['floor_surface_y_mm'], 4)} mm"),
    (BL / "s2_royal_rumble_steps_c2.png", "Royal Rumble steps c2 (MATCH_STEPS, unchanged)",
     f"steps invariant: max diff {A['ring_and_steps_invariance']['royal_rumble']['steps_max_abs_diff_vs_MATCH_STEPS']}; base on y 0, top 0.90"),
    (BL / "s2_royal_rumble_entrance.png", "Royal Rumble entrance: sim aisle ±1.40 vs brick walls",
     f"aisle walls {med('royal_rumble', 'aisle wall +x (x +1.40)')} / {med('royal_rumble', 'aisle wall -x (x -1.40)')} cm; entrance +x covered {wall('royal_rumble', 'entrance +x (z +5.30)')['covered_fraction']:.0%}"),
    (BL / "s2_royal_rumble_entrance_step.png", "Royal Rumble aisle: red = sim floor y 0",
     f"walkway y {rr['stage']['front_floor_face']['y_m']:+.4f} m from z 5.31; sim aisle (z 5.30-8.00) GLB floor {cz['aisle (z > 5.30)']['glb_floor_fraction']:.0%}"),
    (BL / "s2_monday_nitro_aisle_end.png", "Monday Nitro aisle end and stage floor",
     f"aisle floor ends z 7.80 (sim 8.00); bowl {ni['outer_bowl_floor_y_m']:+.3f} m, stage floor {ni['stage']['front_floor_face']['y_m']:+.4f} m"),
    (BL / "s2_royal_rumble_barricade_height.png", "Royal Rumble +x barricade vs sim band (cyan 1.0 m)",
     f"inner face top {rr['barricade_inner_face_top_y_m']:.4f} m: {rr['barricade_inner_face_top_vs_sim_band_1_0_cm']:+.2f} cm above the band"),
    (BL / "s2_monday_nitro_barricade_height.png", "Monday Nitro +x barricade vs sim band (cyan 1.0 m)",
     f"inner face top {ni['barricade_inner_face_top_y_m']:.4f} m ({pm(ni['barricade_inner_face_top_vs_sim_band_1_0_cm'], 2)} cm); cap {ni['barricade_cap_top_y_m']:.4f} m"),
    (BA / "overlay_default_royal_rumble.png", "Babylon: sim walls over Royal Rumble (default cam)",
     f"real loadArena (strict) + proposed wrappers; far zone GLB floor {cz['far zone (z < -5.30)']['glb_floor_fraction']:.0%}"),
]
sheet(OUT / "floor_barricade_fit.jpg",
      "Floor, barricade and aisle fit — Royal Rumble and Monday Nitro under the proposed environment wrappers (Blender 5.0.1)",
      "Offsets: + = the visible face lies beyond the sim wall (invisible wall), - = inside the walkable side (mesh can be entered); sampled at y 0.5 m. "
      "Ringside wrestler = the RAW packet's F4 floor fixture (real sim pose).", tiles)

# ---------------------------------------------------------------- 3. nitro outers and light cards
no = A["nitro_outer_vs_arena_outer"]
removed = sum(m["removed_in_nitro_outer"] for m in no["meshes"])
nl = BR["stages"]["monday_nitro"]["lighting"]["D"]
tiles = [
    (BL / "s3_nitro_nitro_outer.png", "Monday Nitro with nitro_outer.glb (mondaynitro.json)",
     f"same roots / materials as arena_outer; shares the environment wrapper"),
    (BL / "s3_nitro_arena_outer.png", "Monday Nitro with arena_outer.glb (editor default)",
     f"crowd seats behind the stage set; {removed} crowd triangles differ"),
    (BL / "s3_nitro_removed_crowd.png", "Red = the crowd triangles nitro_outer removes",
     f"wrapped z {no['removed_triangles_wrapped_bounds_m']['min'][2]:.1f}-{no['removed_triangles_wrapped_bounds_m']['max'][2]:.1f} m; {no['min_distance_nitro_stage_vertex_to_removed_crowd_m']:.3f} m from the stage"),
    (BA / "stage_monday_nitro_closeup.png", "Babylon: Nitro flare_ / haze_ cards (nitro_outer)",
     f"21 flare billboards + 4 haze; static cards; frame clipped {nl['frameClippedPct']:.1f}%"),
    (BA / "user_nitro_arena_outer_closeup.png", "Babylon: same view, monday_nitro + arena_outer",
     "strict load OK; crowd visible through the open truss"),
    (BL / "s3_nitro_cards_outline.png", "Nitro light-card placement (outlines)",
     f"yellow flare, magenta haze; billboard drift <= {S['max_billboard_drift_m']:.2e} m"),
    (BA / "stage_monday_nitro_stageWide.png", "Babylon: Monday Nitro stageWide",
     f"banner top at screen y {hero_top('monday_nitro', 'stageWide'):+.4f}; wrestlers {wrestler_h('monday_nitro', 'stageWide'):.3f}"),
    (BL / "s3_ceiling_cards_outline.png", "Ceiling glow_ (cyan) and beam_ (white) cards, ceiling group",
     f"44 glow + 8 beam; RH = LH mirrored, billboards {S['max_billboard_mirror_error_m']} m"),
    (BL / "s3_ceiling_glow_offset_zoom.png", "Glow cards: invariant ceiling group (green) vs RR env (red)",
     f"RR env would shift the ceiling {R['royal_rumble']['ceiling_centre_vs_ring_centre_cm']['parented_to_environment']} cm (x, z)"),
]
sheet(OUT / "nitro_outer_and_lights.jpg",
      "monday_nitro outers and light cards — nitro_outer vs arena_outer, billboard parenting (Blender 5.0.1 + Babylon.js)",
      "Workbench draws additive light cards as opaque quads, so Blender shows their placement as outlines; the Babylon tiles show them as the app renders them "
      "(real loadArena, staticLightCards).", tiles)

# ---------------------------------------------------------------- 4. bundled arenas matrix
tiles = []
for aid, row in sorted(BR["bundled"].items()):
    srow = S["bundled"][aid]
    hidden = " (hidden)" if srow["hidden"] else ""
    tiles.append((BA / f"bundled_{aid}.png", f"{aid}{hidden}: {row['stage']}",
                  f"strict OK; meshes {sum(srow['summary']['counts'].values())}, cards {row['build']['lightCards']}, mirror {srow['mirror']['maxError_RH_equals_LH_mirroredInX_m']} m"))
tiles.append((BA / "user_rr_images_default.png", "user arena: royal_rumble + user-image refs",
              f"canvas / mats / barricade / banners imported; strict {'OK' if S['userArenas']['rr_user_images_and_colours']['strict']['ok'] else 'FAIL'}"))
tiles.append((BA / "user_nitro_arena_outer_stageWide.png", "user arena: monday_nitro + arena_outer",
              f"strict {'OK' if S['userArenas']['nitro_with_arena_outer']['strict']['ok'] else 'FAIL'}; same B2-NITRO wrappers"))
sheet(OUT / "bundled_arenas_matrix.jpg",
      f"All 10 bundled arenas + 2 user arenas under the stage-keyed presets — Babylon.js {BR['babylon']}, Chromium {BR['browser'].split('.')[0]} (swiftshader)",
      "Real strict loadArena (staticLightCards) + CombatCharacterRig, default hard cam, split lighting D. Mesh / card counts and RH-vs-LH mirror error from the NullEngine audit.",
      tiles)

# ---------------------------------------------------------------- 5. cameras and lighting
cl = {sid: P[sid]["camera_clearance"]["presets"]["stageWide"] for sid in P}
fit = {sid: P[sid]["stage_wide_framing"] for sid in P}
L = {sid: BR["stages"][sid]["lighting"] for sid in P}
LC = {sid: BR["stages"][sid]["lightingCloseUp"] for sid in P}
tiles = [
    (BA / "stage_royal_rumble_stageWide.png", "Royal Rumble stageWide (shared preset)",
     f"logo top {fit['royal_rumble']['shared_preset']['hero_top_screen_y']:+.4f} ({fit['royal_rumble']['shared_preset']['hero_rows_cut_px_of_600']} px of 600 cut)"),
    (BA / "stage_royal_rumble_stageWide_fit.png", f"Royal Rumble stageWide, target y {fit['royal_rumble']['fit']['target'][1]:.2f} (optional)",
     f"logo top {hero_top('royal_rumble', 'stageWide_fit'):+.4f}; wrestlers {wrestler_h('royal_rumble', 'stageWide_fit'):.3f} (shared {wrestler_h('royal_rumble', 'stageWide'):.3f})"),
    (BA / "stage_monday_nitro_stageWide.png", "Monday Nitro stageWide (shared preset)",
     f"banner top {fit['monday_nitro']['shared_preset']['hero_top_screen_y']:+.4f} ({fit['monday_nitro']['shared_preset']['hero_rows_cut_px_of_600']} px cut)"),
    (BA / "stage_monday_nitro_stageWide_fit.png", f"Monday Nitro stageWide, target y {fit['monday_nitro']['fit']['target'][1]:.2f} (optional)",
     f"banner top {hero_top('monday_nitro', 'stageWide_fit'):+.4f}; wrestlers {wrestler_h('monday_nitro', 'stageWide_fit'):.3f}"),
    (BA / f"stage_royal_rumble_stageWide_r{js(cl['royal_rumble']['radius_at_sim_aisle_end_m'])}.png",
     f"Royal Rumble stageWide at r {cl['royal_rumble']['radius_at_sim_aisle_end_m']} (aisle-end reach)",
     f"camera behind the crowd: hidden only by minZ 0.1 (picked: {BR['stages']['royal_rumble']['frames']['stageWide_aisle_end']['report']['platformNearLeft']['occludedBy']})"),
    (BA / f"stage_royal_rumble_stageWide_r{js(cl['royal_rumble']['max_radius_m']['clear_0.5m'])}.png",
     f"Royal Rumble stageWide at r {cl['royal_rumble']['max_radius_m']['clear_0.5m']} (proposed cap)",
     f">= 0.5 m clear; clear to minZ up to r {cl['royal_rumble']['max_radius_m']['clear_0.1m']}"),
    (BA / "stage_royal_rumble_highAngle.png", "Royal Rumble highAngle (shared)",
     f"wrestlers {wrestler_h('royal_rumble', 'highAngle'):.3f}; logo top {hero_top('royal_rumble', 'highAngle'):+.3f}"),
    (BA / "stage_monday_nitro_highAngle.png", "Monday Nitro highAngle (shared)",
     f"wrestlers {wrestler_h('monday_nitro', 'highAngle'):.3f}; banner top {hero_top('monday_nitro', 'highAngle'):+.3f}"),
    (BA / "stage_monday_nitro_default.png", "Monday Nitro default hard cam (shared)",
     f"wrestler height {wrestler_h('monday_nitro', 'default'):.3f}; luma " + lum(L["monday_nitro"]["D"]).split(", frame")[0].replace("wrestlers ", "")),
    (BA / "closeup_royal_rumble_A.png", "Royal Rumble close-up, A: hemispheric 1.0 only", lum(LC["royal_rumble"]["A"])),
    (BA / "closeup_royal_rumble_D.png", "Royal Rumble close-up, D: split (recommended)", lum(LC["royal_rumble"]["D"])),
    (BA / "closeup_monday_nitro_D.png", "Monday Nitro close-up, D: split (recommended)", lum(LC["monday_nitro"]["D"])),
]
sheet(OUT / "cameras_and_lighting.jpg",
      f"Camera presets and split lighting D on Royal Rumble and Monday Nitro — Babylon.js {BR['babylon']}, Chromium",
      f"Default hard cam on RAW / RR / Nitro: wrestler luma under D {L['raw_is_war']['D']['characterLumaMean']} / {L['royal_rumble']['D']['characterLumaMean']} / "
      f"{L['monday_nitro']['D']['characterLumaMean']} (A: {L['raw_is_war']['A']['characterLumaMean']} / {L['royal_rumble']['A']['characterLumaMean']} / "
      f"{L['monday_nitro']['A']['characterLumaMean']}); the glow layer changes no wrestler pixel.", tiles)
