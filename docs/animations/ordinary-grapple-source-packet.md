# Ordinary grapple source packet (Package B)

Reviewed **2026-11-27** with Blender 5.0.1 through Blender MCP (addon 1.8, protocol 15).
This packet supplies the animation identity, mesh-contact, placement, root-motion,
handoff-continuity and missing-rule evidence requested by
[IMPLEMENTATION-PLAN.md](../IMPLEMENTATION-PLAN.md) Package B for the first supported
in-ring front lock-up slice (`80 -> 81/82 -> 85/86` or break-off release).

**Rule boundary:** no catalog file (`data/animations/animations.json`,
`data/animations/animation-file-map.json`), timing loader or runtime grapple selector was
modified by this packet. Missing gameplay timing, grab-contact search policy,
six-update positioning and release selection remain explicit gaps requiring user approval
before Package D enables ordinary grabs in production.

## Artifacts in this packet

| File | Purpose |
| --- | --- |
| [`analysis.json`](ordinary-grapple-source-packet/analysis.json) | Machine-readable inventory, Blender BVH results, grab-window kinematics and multi-heading handoff measurements |
| [`proposed-catalog-manifest.json`](ordinary-grapple-source-packet/proposed-catalog-manifest.json) | Narrow proposed manifest for `animation-file-map.json` (`11907/11908`) and `animations.json` placement (`11906/11908`), plus explicit timing stand-ins awaiting approval |
| [`scripts/grapple_review.py`](ordinary-grapple-source-packet/scripts/grapple_review.py) | Reproducible Blender 5.0.1 import, BVH mesh-contact sweep and Workbench render script |
| [`scripts/build_sheets.py`](ordinary-grapple-source-packet/scripts/build_sheets.py) | Contact-sheet generator |
| [`screenshots/front_lockup_z63_vs_z74.jpg`](ordinary-grapple-source-packet/screenshots/front_lockup_z63_vs_z74.jpg) | `11905/11906` side/front34/top comparison at `z=0.63 m` vs core-free `z=0.74 m` |
| [`screenshots/front_release_z63_vs_z74.jpg`](ordinary-grapple-source-packet/screenshots/front_release_z63_vs_z74.jpg) | `11907/11908` break-off at `z=0.63 m` vs core-free `z=0.74 m` |
| [`screenshots/back_lockup_and_release_z70.jpg`](ordinary-grapple-source-packet/screenshots/back_lockup_and_release_z70.jpg) | `11909/11910` back lock-up and `11911/11912` back release at `z=0.70 m`, `0°` |
| [`screenshots/grab_attempts_contact_window.jpg`](ordinary-grapple-source-packet/screenshots/grab_attempts_contact_window.jpg) | `11892` (weak, frames 13–14) and `11893` (strong, frames 20–21) against standing stance `11737` |
| [`screenshots/lockup_variants_identification.jpg`](ordinary-grapple-source-packet/screenshots/lockup_variants_identification.jpg) | Visual identification of `kind-4`, `kind-5`, `kind-6`, `kind-7`, `kind-8` and `kind-13` |

---

## 1. Numeric identities and source timing inventory

Every GLB under `assets/animations/shared/grappling/lock-up/` carries matching embedded
`asset.extras.animation_file` and `animations[0].extras.file` integers. Checking both
`nm-engine-animations.csv` and `nm-move-timing.csv` confirms that **none of files
`11892–11940` have gameplay timing rows in the current research exports**. Baked GLB
sample counts (`played_half_frames + 1`) are recorded below as export measurements, never
as verified gameplay clocks.

### Core in-ring front slice candidates

| File | Catalog ID | Role | In `animation-file-map.json` | CSV timing | Baked half-frames | Root travel `(dx, dy, dz)` m | Loop wrap max joint | Evidence / visual identity |
| ---: | --- | --- | --- | --- | ---: | --- | ---: | --- |
| 11892 | `grapple-attempt-weak` | actor | Yes | **Absent** (spec 22, win 13–14, `UNVERIFIED`) | 22 | `(+0.00, -0.01, +0.77)` | 77.01 cm | Lunges forward; reaches collar-and-elbow height at f13–14 |
| 11893 | `grapple-attempt-strong` | actor | Yes | **Absent** (spec 34, win 20–21, `UNVERIFIED`) | 34 | `(+0.00, +0.00, +0.48)` | 48.00 cm | Winds up then steps forward; reaches collar-and-elbow height at f20–21 |
| 11905 | `lock-up-actor` | actor | Yes | **Absent** | 30 | `(0.00, 0.00, 0.00)` | 1.74 cm | Front collar-and-elbow lock-up idle loop (`3.79–5.17 cm` from front-grapple move f0) |
| 11906 | `lock-up-target` | target | Yes | **Absent** | 30 | `(0.00, 0.00, 0.00)` | 1.67 cm | Front collar-and-elbow lock-up receiver loop (`3.75–3.77 cm` from front-grapple move f0) |
| 11907 | `lock-up-actor-kind-2` | actor | **Proposed** | **Absent** | 26 | `(0.00, +0.02, -0.49)` | 34.50 cm | **Front lock-up release (actor)**: starts `6.55 cm` from `11905[0]`, pushes off, steps back `-0.49 m`, ends `6.75 cm` from `12519` (state 48) |
| 11908 | `lock-up-target-kind-2` | target | **Proposed** | **Absent** | 26 | `(0.00, +0.07, -0.58)` | 27.20 cm | **Front lock-up release (target)**: starts `4.01 cm` from `11906[0]`, pushes off, steps back `-0.58 m`, ends `4.72 cm` from `12519` (state 48) |

### Out-of-scope lock-up variants and transitions (visually identified in Blender)

These pairs remain outside Package D's minimal in-ring front lock-up slice, but are
catalogued here so future back/turnbuckle/option work does not re-scan them from scratch:

| Files | Catalog IDs | Baked half-frames | Visual identity from Blender renders and pose matching |
| --- | --- | ---: | --- |
| `11909 / 11910` | `lock-up-actor/target-kind-3` | 30 / 30 | **Back lock-up (waistlock) loop** (`8.4 / 9.6 cm` from `back-drop` f0; loop wrap `2.5 / 2.9 cm`; `11910` pelvis authored at `z = -0.29 m`) |
| `11911 / 11912` | `lock-up-actor/target-kind-9` | 38 / 38 | **Back lock-up release**: starts `1.62 / 4.52 cm` from `11909/11910[0]`; target breaks grip, steps `+0.77 m` and turns 180° to face actor; actor steps `-0.55 m` |
| `11917 / 11918` + `11919 / 11920` | `kind-7` (loop) + `kind-10` (release) | 24 / 24 + 42 / 42 | Front lock-up variant + release where actor backs `-1.49 m` while target stays at `dz = +0.05 m` (consistent with corner/turnbuckle hold) |
| `11921 / 11922` + `11923 / 11924` | `kind-8` (loop) + `kind-11` (release) | 30 / 30 + 16 / 33 | Upright front lock-up variant + asymmetric release |
| `11925 / 11926` + `11927 / 11928` | `kind-4` (loop) + `kind-12` (release) | 30 / 30 + 40 / 34 | High upright clinch (`pelvis.y = 0.95 m`) + release |
| `11929 / 11930` | `kind-5` | 20 / 20 | **Front-to-back spin (actor moves behind target into waistlock)** |
| `11937 / 11938` (`= 11939 / 11940`) | `kind-6` (identical to `11939/11940`) | 20 / 20 | **Front-to-back spin (target moves behind actor into waistlock)** |
| `11933 / 11934` | `kind-13` | 30 / 30 | **Back-to-front spin (waistlock spun around to front collar-and-elbow)** |
| `11894–11897, 11900, 12923` | other `grapple-attempt-*` | 16–28 | Additional grab-attempt variants (including `11897`, byte-identical to `front-special-grapple-irish-whip-special-start`); none needed for ordinary standing weak/strong grabs |

---

## 2. Placement evidence (Blender 5.0.1 BVH mesh contact)

Conventions match `src/game/combat/animation.ts` and the strike-counter placement review:
actor at identity facing `+Z` (`+Y` up), target parented to placement empty in actor
local metres, evaluated at 30 fps across every baked sample with rigid-skinned Steve
Austin meshes. No entry carries `raw`, because no original lock-up placement exists in
the reference CSVs or GLB extras.

### Front lock-up (`11905 / 11906`) and front release (`11907 / 11908`)

Tested grid: `yaw ∈ {175°, 180°, 185°}`, `x ∈ [-0.10, +0.10]` m (0.05 m steps),
`z ∈ [0.50, 0.86]` m (fine 0.02 m sweep along `x = 0, yaw = 180°`).

| Candidate placement (`translation_m`, `yaw`) | `11905/11906` max core pairs (core frames / 31) | `11905/11906` grip frames / 31 | `11907/11908` max core pairs (core frames / 27) | `11907/11908` grip frames / 27 | Receiver shift on handoff to `[0, 0, 0.63]` front move | Assessment |
| --- | --- | --- | --- | --- | ---: | --- |
| **`[0, 0, 0.74]` m, `180°`** (`[0, 1, 0, 0]`) | **0 (0/31)** | **31/31** | **0 (0/27)** | **13/27** (clean break-off) | 11.0 cm (11 units) | **Recommended (`likely`)**: closest placement where BOTH lock-up and release are 100% core-free while keeping continuous collar-and-elbow grip |
| `[0, 0, 0.72]` m, `180°` | 0 (0/31) | 31/31 | 7 (1/27) | 13/27 | 9.0 cm | Lock-up is core-free, but release clips 7 core face pairs on 1 frame |
| `[0, 0, 0.63]` m, `180°` (front-grapple move category) | 66 (31/31) | 31/31 | 45 (12/27) | 14/27 | **0.0 cm** | Matches 409 front-grapple moves in `animations.json`, but actor chest/head visibly penetrate target head on all 31 updates (`front_lockup_z63_vs_z74.jpg`) |

- **Root motion:** `11905` and `11906` have zero net pelvis travel `(0, 0, 0)` across all
  31 samples (`loop: true, rootMotion: false` is identical to `rootMotion: true`).
  `11907` (`-0.49 m`) and `11908` (`-0.58 m`) require `loop: false, rootMotion: true` so
  both wrestlers physically step apart to `1.81 m` separation (`0.74 + 0.49 + 0.58`)
  before returning to state `48`.

### Back lock-up (`11909 / 11910`) and back release (`11911 / 11912`) — follow-up reference

- At `[0, 0, 0.70]` m, `0°` (`[0, 0, 0, 1]`, confidence **`hypothesis`**): both
  `11909/11910` (`0/31` core frames, `31/31` waist-wrap contact) and `11911/11912`
  (`0/39` core frames, `19/39` contact before separation) are core-free. Because `11910`'s
  clip-space pelvis starts at `z = -0.29 m`, placement `z = 0.70 m` puts the target pelvis
  `0.41 m` ahead of the actor pelvis. (By contrast, the back-grapple move category
  placement `[0, 0, 0.16]` m leaves `11910` at `-0.13 m` behind the actor, causing 321 core
  overlap face pairs.)

---

## 3. Grab-contact kinematics (`11892 / 11893`)

Tested in Blender against standing stance `11737` (`standing-movement-style-0`) at `yaw = 180°`
(front) and `yaw = 0°` (behind) across `z ∈ [0.40, 2.10]` m:

| Clip | Grab window (updates) | Actor pelvis `z` in window (m) | Max forward hand/finger reach from pelvis (m) | Blender clean (core-free) front contact target `z` (m) | Resulting pelvis-to-pelvis separation at contact (m / game units) | Local pose diff to `11905[0]` (cm) |
| --- | --- | --- | ---: | --- | --- | ---: |
| `11892` (weak) | 13–14 | `0.690 – 0.720` | `0.666 – 0.690` | `1.35 – 1.65` | **`0.66 – 0.96 m` (66–96 u)** | `10.33 – 11.19 cm` |
| `11893` (strong) | 20–21 | `0.390 – 0.395` | `0.631 – 0.682` | `1.00 – 1.30` | **`0.61 – 0.91 m` (61–91 u)** | `10.32 – 13.79 cm` |

- **Relation to Blueprint §5.2:** Blueprint §5.2 records *"hand joints against his body
  within `radius × 0.8 + reach / 2`, facing within about 160°"*. Notice that both weak
  and strong attempts lunge to the **same ~61–96 unit pelvis-to-pelvis contact band** once
  their forward root travel (`+69..72 u` weak, `+39..40 u` strong) is accounted for!
- **What Blender cannot establish:** Blender mesh overlap proves where the hands physically
  touch a standing mesh; it **cannot** prove the original engine's exact joint indices,
  whether `radius` is `BODY_RADIUS` (`33` u) or per-bone `hitRadii`, candidate tie-breaking
  order, or the exact list of grabbable target states. Those require an approved VPG
  contract below.

---

## 4. Multi-heading handoff continuity (`0°, 90°, 180°, 275°`)

All measurements are heading-invariant to floating-point precision across `0°, 90°, 180°, 275°`:

| Transition | Actor max joint / pelvis delta | Target max joint / pelvis delta | Notes |
| --- | --- | --- | --- |
| `11905/11906` loop wrap (`f30 -> f0`) at `z = 0.74` | `1.74 cm / 0.00 cm` | `1.67 cm / 0.00 cm` | Seamless 30-update loop |
| `11905/11906 -> 11907/11908` (lock-up → release) at `z = 0.74` | `6.55 cm / 0.00 cm` | `4.01 cm / 1.00 cm` | Zero body re-placement; authored pose delta only |
| `11907/11908 [f26] -> 12519 [f0]` (release → state 48) | `6.75 cm` local | `4.72 cm` local | Both step back (`-49 / -58 u`) into neutral fighting stance |
| `11905/11906 (z=0.74) -> slap (z=0.63)` | `5.17 cm / 1.00 cm` | `11.10 cm / 10.00 cm` | 11 cm receiver pull-in to match front-grapple move category `[0, 0, 0.63]` |
| `11905/11906 (z=0.63) -> slap (z=0.63)` | `5.17 cm / 1.00 cm` | `3.75 cm / 1.00 cm` | 0 cm body shift, at the cost of 66-pair core overlap during lock-up |
| `11905/11906 (z=0.74) -> headlock-and-punch (z=0.63)` | `3.79 cm / 2.24 cm` | `12.02 cm / 11.00 cm` | Same 11 cm pull-in |
| `11905/11906 (z=0.63) -> headlock-and-punch (z=0.63)` | `3.79 cm / 2.24 cm` | `3.77 cm / 0.00 cm` | Same overlap tradeoff |

---

## 5. Rule status and decisions needed before Package D

Every item below is explicitly separated into **verified source facts** vs. **unresolved
contract decisions** needed before Package D wires ordinary front lock-ups into the
development sandbox:

| Status | Item | Details / proposed narrow VPG stand-in (all stand-ins marked `UNVERIFIED`) |
| --- | --- | --- |
| **Verified fact** | Numeric identities `11892/11893`, `11905/11906`, `11907/11908` | Embedded GLB `asset.extras.animation_file` == `animations[0].extras.file`; visually confirmed in Blender |
| **Verified fact** | Gameplay timing rows for `11905–11908` | **Absent** from both `nm-engine-animations.csv` and `nm-move-timing.csv`; `clipDefinition` currently rejects them |
| **Decision 1** | Front lock-up & release placement (`[0, 0, 0.74]` vs `[0, 0, 0.63]`) | **Recommended:** `[0, 0, 0.74]` m / `180°` (`likely`, core-free `0/31` lock-up and `0/27` release; 11 cm pull-in when a `[0, 0, 0.63]` move begins). Alternative: `[0, 0, 0.63]` m / `180°` (`hypothesis`, 0 cm pull-in into moves, accepts 66-pair forehead/chest overlap during lock-up). |
| **Decision 2** | Timing stand-in for `11905/11906` and `11907/11908` | **Proposed (`UNVERIFIED: Blueprint §5.3`):** allow explicit shared fallback clocks matching baked `played_half_frames`: `11905/11906` length `30` (`loop: true, rootMotion: false, endCode: 0`) and `11907/11908` length `26` (`loop: false, rootMotion: true, endCode: 1 -> state 48`). |
| **Decision 3** | `GrappleOptions.contacts` search contract | **Proposed (`UNVERIFIED: Blueprint §5.2`):** check actor `left-hand` / `right-hand` joints against eligible targets' `pelvis` / `upper-body` / `head` using `BODY_RADIUS * 0.8 + reach / 2` (or horizontal distance `< 96 u` matching Blender's `61–96 u` contact band) within the documented `±80°` (`160°` total) facing cone, in ascending player index (matching `strikeGeometry.ts`), restricted to standing/non-lying/non-engaged in-ring states `{1, 2, 3, 4, 5, 34, 35, 36, 37, 45, 50, 51, 53, 76, 77, 80, 107}`, returning front hold `{back: false, ...}` only for Package D's front-only slice. |
| **Decision 4** | Six-update positioning plan (`LockupSetup.position`) | **Proposed (`UNVERIFIED: Blueprint §5.3`):** linear interpolation over `progress = 1..6` of actor yaw toward target, target yaw to `actor.yaw + 180°`, and target `(x, z)` from contact position to `actor.position + rotate(lockupPlacement, actor.yaw)` (preserving ring wall bounds), so by update 6 both stand at exact lock-up placement with zero snap at pick start. |
| **Decision 5** | Package D first-slice scope | **Recommended:** in-ring **front** lock-up only (`11905/11906` + `11907/11908` release + audited front slots `1–4, 5..60` + front reversals + on-demand clip loading for the selected move/reversal/continuation). Back lock-up (`11909–11912`), corner/apron lock-ups, and `108/109` grab counters remain explicit named gaps until their own slices are approved. |
