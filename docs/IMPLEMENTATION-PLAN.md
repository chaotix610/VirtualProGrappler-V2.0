# Implementation and agent delegation plan

Prepared **2026-10-26** from the [handoff](HANDOFF.md),
[Blueprint §10](combat/HFSM-BLUEPRINT.md#10-build-order-vpg-design),
[settled decisions](combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions),
open source contracts and the current uncommitted changes. This is a work
allocation plan; future tasks and proposed rules below are not implemented or
approved merely by appearing here.

**Status 2026-12-13 (floor lock-ups and flurry merged).** `ea1e431f`: **1,299/1,299
Vitest tests in 70 files**, **24/24** production and **53/53** development combat Chromium/WebGL cases. Transition
protection and surface collision types are approved and in integration.
[§45](combat/IMPLEMENTATION-DECISIONS.md#45-floor-lock-ups-flurry-code-5-and-the-transition-surface-and-state-map-specs--2026-12-13)

**Status 2026-12-13 (front `C-Up` throw-out merged; floor lock-ups approved).**
`77733c01` passed **1,270/1,270 Vitest tests in 70 files**, **24/24**
production and **51/51** development combat Chromium/WebGL cases. Floor
lock-ups (FL-D1..D6) are in integration.
[§44](combat/IMPLEMENTATION-DECISIONS.md#44-front-c-up-rope-throw-out-and-roll-in-and-floor-lock-up-scoping--2026-12-13)

**Status 2026-12-12 (BH-D2 lock-up options merged).** `f80d18cf` makes
unbuilt lock-up options ineligible, with **1,236/1,236 Vitest tests in 70
files**, **24/24** production and **49/49** development combat Chromium/WebGL
cases. The front `C-Up` throw-out/roll-in is in integration.
[§43](combat/IMPLEMENTATION-DECISIONS.md#43-back-hold-options-and-bh-d2-lock-up-option-eligibility--2026-12-12)

**Status 2026-12-12 (BLEND-D9-D3 integrated).** The Opus/Blender pin
kick-out packet (`542283a3`) and Codex integration (`fb6184d8`) on
`chaotix610/Coordination-of-Continued-Combat-System-Implementation` passed
typecheck, **1,212/1,212 Vitest tests in 70 files**, the temporary Vite build,
**24/24 production** and **49/49 development combat** Chromium/WebGL cases.
[D9-D3 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#42-blend-d9-d3-pin-kick-out-turns-and-timed-mat-release-rebase--2026-12-12)

**Status 2026-12-09 (Wave 4 + Wave 5 Release Integration Verified).**
`chaotix610/coordinate-project-implementation` fast-forwarded to checkpoint
`6c8484e5` after verification. Two-parent merge `95fe2acb` combines the
Wave 4 Stage 2 Character Editor and playable custom-wrestler candidate
(`36cb30a9`) with the Wave 5 Package K + BLEND-D9 combat candidate (`e52fcdac`,
inheriting `main` `6d934a0f` and reviewed Stage 1C save safeguards `fd7fc086`,
`d2c6a4ab`, `e47e8083`). On the combined candidate, `npm run typecheck`,
**1,199/1,199 Vitest tests in 70 files**, the temporary Vite 8.3.4 production
build & entry-graph audit (9,537 modules, 292 JS chunks, 6 static entry chunks
totaling `1,172,216 B` / `228,248 B` gzip, zero dev/Babylon/combat/roster
modules in entry, tracked `dist/` untouched), **24/24 production Chromium/WebGL
cases** (all 22 Wave 3 cases + Character Editor/Singles/backup + wrestler
restore/reload/re-export), and **49/49 development combat Chromium/WebGL cases**
passed.
[Release integration checkpoint](combat/IMPLEMENTATION-DECISIONS.md#41-wave-4--wave-5-release-integration--2026-12-09)

**Status 2026-12-08 (Wave 5 Stage 2D).** Package K and BLEND-D9 are verified
on `chaotix610/w5-pkg-k-runtime`, the Wave 5 integration branch. The
Wave 4 Character Editor and playable custom-wrestler candidate is
`36cb30a9` on `chaotix610/coordinate-project-implementation` with 23/23
production Chromium cases. The branches are separate until release
integration. On Wave 5, typecheck, the temporary Vite build,
**1,155/1,155 Vitest tests in 69 files**, **49/49 development Chromium/WebGL
combat cases** and **23/23 production Chromium cases** passed.
[Wave 5 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#40-wave-5-package-k-and-blend-d9--2026-12-08)

- Stage 1 produced the BLEND-D9 audit (`edb57a5c`), the Package K roster and
  contract audit (`b63b38c9`) and the Blender packet (`74257cf1`).
  [Continuity audit](combat/BLEND-D9-CONTINUITY-TRIAGE.md) ·
  [Corner contracts](combat/PACKAGE-K-CONTRACT-AUDIT.md) ·
  [Blender source evidence](animations/elevated-corner-whip-packet.md)
- Stages 2A–2C integrated animation data and branch-specific preflight
  (`7bbba05d`), deferred authored turns, synthetic lying and paired boundary
  resolution (`337b659e`), then elevated climbs, corner release/whips and CPU
  certificates (`69822d72`).
- Stage 2D (`88845790`) added real-pad coverage of both climb routes, a rear `t9` swap and
  perch climb-down, direct front `48/48` break-off, normal and resisted front
  whips, and T3/T5 simulation and skinned-renderer checks.
  [Corner browser tests](../tests/browser-combat/strike-counter.spec.ts) ·
  [Continuity browser tests](../tests/browser-combat/skinned-renderer.spec.ts)

**Status 2026-10-27:** package A's integration gate has passed
([decision log §22](combat/IMPLEMENTATION-DECISIONS.md#22-counter-handoff-validation--2026-10-27)).
The handoff jump is authored in the source clips, and the test now checks it
exactly; the full suite (431), typecheck and a temporary build pass. A's
Blender evidence is done
([§23](combat/IMPLEMENTATION-DECISIONS.md#23-blender-handoff-check--2026-10-27)):
the 15023 hold's overlap at P2 is an accepted known limitation. Browser
validation (F) stays open. Next: B (Opus) and C (coding). The starting point
below records the plan's original 2026-10-26 state.

**Status 2026-11-29 (Wave 3 Complete — Production Singles Mode, Multi-Stage Alignment & Persistence S5-alpha):** **Production Singles Mode** (`Multi Play → Exhibition` & `Single Play → Single Match`), **Multi-Stage Arena Alignment** (`raw_is_war` `B2`, `royal_rumble` `B2-RR`, `monday_nitro` `B2-NITRO`, plus custom user arenas with leased `user-image:` textures), and **Persistence S5-alpha** (Workspace v4 / `.vpg` Format v3 / `progress: 1` Exhibition W-L-D & bounded 50-match history with non-blocking `Retry Saving`, plus full S4/S5 specification) are complete, passing **1,052/1,052** Vitest tests in 61 files, **22/22** production Chromium/WebGL tests, and **43/43** development combat Chromium/WebGL tests ([decision log §36](combat/IMPLEMENTATION-DECISIONS.md#36-wave-3-production-singles-mode-multi-stage-alignment-and-persistence-s5-alpha--2026-11-29)).
- **Stage 1 contracts & Blender packet (`d6609f76`, `0fdbf2d2`, `36e590de`):** [PRODUCTION-SINGLES-CONTRACT.md](combat/PRODUCTION-SINGLES-CONTRACT.md) (all 23 skinned wrestlers, 574 startup clips, 529 directed CPU capability certificates), [multi-stage-alignment-packet.md](animations/multi-stage-alignment-packet.md) (Blender 5.0.1 audit of all 10 bundled + 9 user arenas, `B2-RR` centred wrapper + stage-invariant `ceiling` + `24.3 m` orbit cap, `B2-NITRO` shared wrapper, 5 contact sheets), and [PERSISTENCE-S4-S5-SPEC.md](settings/PERSISTENCE-S4-S5-SPEC.md) (`SAVE-D1`–`D9`, Track A S5-alpha & deferred Track B S4).
- **Stage 2 Batch 1 (`98911542`, `a60f1ca7`, `82e6c4fd`):** S5-alpha persistence schemas/migrations/archive/coordinator/`SaveData.vue`, stage-keyed presets + strict `MatchArenaScene` + 23-wrestler `singlesRoster` + `loadMatchResources` + lazy `MatchRosterPreview.vue`, and extracted generation-guarded 30 Hz `MatchSession` + mirror/dual-CPU `matchBootstrap` + structural `MatchParticipantHud` + disabled-aware `menuForm`.
- **Stage 2 Batch 2 (`033ae8f7`, `fa853888`):** `main-menu.json`/`MainMenu.vue`/`App.vue` (lazy Setup & Match, compile-time `import.meta.env.DEV` removal of both `CombatSandbox` and `MatchDevTool`), `singlesSetup.ts` & `MatchSetup.vue`, `ProductionMatch.vue` + pause/rejoin/result/recovery & S5-alpha `Retry Saving`, custom arena deletion in `ArenaEditor.vue`, roster-preview teardown & temporary-banner fixes, and full Chromium acceptance gates (`tests/browser/{singles-match,progress}.spec.ts`: **22/22** production + **43/43** dev combat, zero retries/skips).

**Status 2026-11-28 (Wave 2 Complete — CHAR-02, M10 CPU AI, Match Director, DEV-06 Blending & Ground Drag):** **CHAR-02** (normalized per-model `0.01` hit radii), **Milestone 10 (CPU AI + M10-08 gate)**, **Match Director (initial 1v1 singles rules)**, **DEV-06 (render-only N=3 cross-clip pose blending)**, and **Mat `groundDrag` (`12326–12355`) + `MATREC-D7` `submissionCrawl = () => false`** are complete, passing **902/902** Vitest tests in 55 files, **43/43** Chromium 1254 WebGL combat tests, and **15/15** production Chromium tests ([decision log §35](combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28)).
- **Stage 1 audits, specs & Blender packet (`bbf1b9bd`, `1360584e`, `ecabe340`):** [CPU-SPEC.md](combat/CPU-SPEC.md), [MATCH-DIRECTOR-SPEC.md](combat/MATCH-DIRECTOR-SPEC.md), [CHAR02-HIT-RADII-AUDIT.md](combat/CHAR02-HIT-RADII-AUDIT.md), and [continuity-and-mat-gaps-packet.md](animations/continuity-and-mat-gaps-packet.md) (Blender 5.0.1 BVH + Form L continuity sweep + 3 contact sheets).
- **Stage 2A CHAR-02 (`8e27c2cd`):** `COMBAT_MODEL_ROOT_SCALE = 0.01` normalization, `CombatModelResources` shared bytes/radius cache, per-wrestler `radii(w)` for strikes & dives, per-slot `setHitRadii`, pause-and-commit deterministic live swaps, `legacy/aki_man_2x.glb` excluded from runtime globs, and Front Kick `142/148 cm` / forced `190` asymmetric `204 cm` / dive calibration tests.
- **Stage 2B Core Engine (`ff836048`):** pure plain-TS `src/game/combat/cpu/*` (7 modules, domain-separated PCG32 streams, pad-only `WriterCoordinator`), `src/game/combat/director/*` (5 modules, `STANDARD_SINGLES`, `pre_bell`/`active`/`ending`/`finished`, 12-update approach + `30/60/90` counts, shared 10/20 count-out, KO/time-limit arbitration), and `Mat` `GroundDragPlan` state machine + directed eligibility hooks.
- **Stage 2C Ground Drag Data (`768f4447`):** 24 catalog & file-map entries (`431 → 455` explicit map rows, `3,960 → 3,984` catalog entries), narrow `shared_ground_drag_pair` schema exception (zero `raw` fields), `groundDragFiles`, `groundDragPlayback`, `directedMatReleasePlayback`, and `mat-source-packet.md` §7 errata.
- **Stage 2D Render Blending (`2a6d9701` + `86b24b57`):** N=3 linear tick-clocked offset decay (`BLEND-D1`–`D8`) with `0 µm` root / `0°` yaw accuracy, snap/flip/override exemptions, `Body.pose` gameplay-truth overlays, `MatchArenaScene` tick-forwarding, and 11 real-clip headless Babylon tests (`tests/renderer/renderBlend.test.ts`).
- **Stage 2E Host/UI/Audio Integration & M10-08 Gate (`e8f3412d`):** `391` startup clips (`+24` `groundDragFiles`), `groundDragPlayback` & `submissionCrawl = () => false` (`UNVERIFIED`) in `StrikePreview`, authoritative `MatchDirector` + `AudioLease` official cues + HUD clock & `1/2/3`/count-out callouts + detached slot-`235` `MatchWinnerPresentation`, all **110** full 3600-update M10-08 replays passing (`tests/combat/cpuIntegration.test.ts`), and enabled `CPU` + `Difficulty` selectors in Match Dev Tool and 2-wrestler full CombatSandbox preview.

**Status 2026-11-28 (Match Dev Tool & Local Multiplayer Complete):** **Packages A–J**, the **Skinned-Mesh Combat Renderer & AKI Man rebuild**, **Local Multiplayer (P1–P4 Controllers, Workspace v3 / Controls v2)**, and the **Match Dev Tool (Austin vs. AKI Man in RAW is WAR)** are complete, passing **794/794** Vitest tests in 50 files, **40/40** Chromium 1254 WebGL combat tests, and **15/15** production Chromium persistence/multiplayer tests ([decision log §34](combat/IMPLEMENTATION-DECISIONS.md#34-match-dev-tool-austin-vs-aki-man-in-raw-is-war-and-local-multiplayer-p1p4--2026-11-28)).
- **Stage 1 contracts & Blender packet (`6b342317`, `3ea6ae31`, `d60470a9`):** [MATCH-DEV-TOOL-CONTRACT.md](combat/MATCH-DEV-TOOL-CONTRACT.md), [MULTIPLAYER-CONTROLS-CONTRACT.md](settings/MULTIPLAYER-CONTROLS-CONTRACT.md), and [raw-arena-alignment-packet.md](animations/raw-arena-alignment-packet.md) (Blender 5.0.1 + Babylon 9.30 audit proving RH `loadArena` unchanged, B2 split wrappers, c0/c2 steps override, `-Z` hard cam, split lighting D).
- **Stage 2A Local Multiplayer (`dbe4ea1a`, from `bbc7f55e`):** `InputRouter.ts` (P1–P4 slots, one device per slot, sparse/identical Gamepad disambiguation, explicit disconnect rejoin + release/center gating), W3C Standard Gamepad preset, Workspace v3 / Archive Format 2 Controls v2 migration & backward compatibility, isolated `ControlMapper.vue`, `CombatSandbox` 2/4-player modes, and `InputHistory.reset` / `Wrestler.resetInput` / `StrikePreview.cancelPendingDecision`.
- **Stage 2B Core/Renderer/Audio (`efbd2ef3`, from `e2de4980`):** restored `data/characters/aki_man.json`, `matchDevFixture.ts` (`367` startup clips, donor Austin provenance, legacy hit radii per DEV-D2), `bundledArenaById`, `condition`/`mat`/solo-move readbacks, strict `ArenaLoader`, B2 `MatchArenaScene` + `CombatCharacterViews`, and token-scoped `menuAudio.ts` SFX/BGM leases.
- **Stage 2C Match Dev Tool UI & Acceptance (`086b892f`, from `48d4bb31`):** shared `matchBootstrap.ts`, root Main Menu launcher + `?match=1` (`?combat=1` precedence), `MatchDevTool.vue` (loading/error Exit, P1 Start pause freeze, Opponent Control `Idle / Controller 2 / CPU disabled`, HUD, 9 read-only Dev Outputs panels, development `30/60/90` referee/result/gap handling, deterministic Reset, confirmed Exit), and full regression + Chromium/WebGL acceptance gate (**794/794** unit, **40/40** combat WebGL, **15/15** production Chromium).

**Status 2026-11-28 (Skinned-Mesh Combat Renderer Complete):** **Packages A–J** plus the **Skinned-Mesh Combat Renderer & AKI Man Austin-rig rebuild** are complete, passing **720/720** Vitest tests in 43 files and **31/31** Chromium 1254 WebGL tests (25 gameplay + 6 skinned-renderer alignment/hot-swap/overlay/fallback)
([decision log §33](combat/IMPLEMENTATION-DECISIONS.md#33-skinned-mesh-combat-renderer-and-aki-man-rig-rebuild--2026-11-28)).
- **Skinned-Mesh Combat Renderer (Audit `33b6c706`, Blender/Babylon packet `dd1b0bd6`, D2 rebuild `bafed57f`, Integration `77ed6c1f`):** delivered the 23-model GLB audit ([SKINNED-RENDERER-AUDIT.md](combat/SKINNED-RENDERER-AUDIT.md)) and Blender 5.0.1 + Babylon 9.30 retargeting packet ([skinned-renderer-rig-packet.md](characters/skinned-renderer-rig-packet.md)), rebuilt `assets/characters/models/aki_man.glb` on Austin's rig (`4,115,648` bytes, `--neck-quad`, via `tools/rebuild-character-on-austin-rig.mjs`) while preserving `assets/characters/models/legacy/aki_man_2x.glb` for unchanged gameplay hit radii (D2/D3), and integrated plain-TS Form L local channels (`clips.ts` → `AnimationPlayer` → `Body`, explicit snap vs continuous rebase), Babylon `CombatCharacterRig` (`0.01 m/unit` normalization wrapper, dynamic `B(j)` conjugation, `NONE` animation start & group disposal, `alwaysSelectAsActiveMesh`, cached `AssetContainer` clones, Setup B key+fill lighting), default `steve_austin.glb` P1–P4 with badges & live 23-model roster selector, `Debug skeleton` (off by default once loaded) / `Hit bounds` / `Focus lines` toggles, and per-player skeleton fallback. Verified max joint errors: **0.362 µm** (Austin & rebuilt AKI Man in NullEngine), **0.390 µm** (23-model roster sweep), **0.562 µm** (Chromium WebGL), **0.394 µm** (reviewed `15020/15021 → 15022/15023` counter), and **0.143 µm** midpoint bone-length error at `alpha = 0.5`.

**Status 2026-11-28 (Packages A–J Complete):** **Packages A, B, C, D, E, G, H (Increments 1 & 2), I and J are all complete**, and the **Package F** combat browser gate passes **25 real-input Chromium/WebGL tests** (**687/687** Vitest tests passing in 41 files)
([decision log §32](combat/IMPLEMENTATION-DECISIONS.md#32-package-j-apron-lock-ups-145152-states-21112-and-apron-corners--2026-11-28)).
- **Package J (+ F apron/wall-crash/over-the-top/corner gate; Audit `b14f379c`, Blender packet `39503591`, Integration `2069995b`):** delivered the Sol contract audit (`PACKAGE-J-CONTRACT-AUDIT.md`) and Opus Blender 5.0.1 packet (`apron-lockup-m9-packet.md`), then integrated all 16 approved D1–D16 decisions: narrow `shared_package_j_pair` schema exception (forbidding `raw`), `kind-8` (`11921–11924` at `[0, 0, 0.73] / 180°`) and `kind-4` (`11925–11928` at `[0, 0, 0.85] / 180°`, chaining `11927` re-based through `12559` into `11745`) apron lock-ups/releases, apron grab attempts `11902/11903` (zero forward lunge), cross-rope same-side `grabContacts` & apron-anchored positioning (`{0, 0}` `walkDelta`), `outsideSlot` exemption for `149–151`, empty Special! `147/151` fallback to `146/150`, all 6 sandbox apron move & 3 immediate `148/152` counter placements with clean cross-surface `t0`/`endTurn` landings, registered state **`21`** whipped floor wall crash (`1.00 m` trigger, `12005 → 12004/12003` with type-3 roll & type-4 stun, bringing preview leaves to **79**), state **`112`** over-the-top falls (`12143/12144` ring → floor `y = 0` → `49`), and apron corner L-path continuation through `(±265, ±265)` with held-Run climb priority. Handling states `58/59`, `60/61`, `89/90`, elevated corner climbs `12099–12102`, corner whips `11991–11994`, apron kinds `2/4/6`, and unused duplicates stay cleanly deferred; `grappleResources.ts` keeps zero production callers.

**Status 2026-11-27 (Packages A–I Complete):** **Packages A, B, C, D, E, G, H (Increments 1 & 2) and I are all complete**, and the **Package F** combat browser gate passes **20 real-input Chromium/WebGL tests** (**631/631** Vitest tests passing in 39 files)
([decision log §31](combat/IMPLEMENTATION-DECISIONS.md#31-package-i-back-and-corner-lock-ups-and-108109-grab-counters--2026-11-27)).
- **Package I (+ F back/corner/counter gate; Audit `efc311c3`, Blender packet `ef7e92a8`, Integration `74bfc00c`):** delivered the Sol contract audit (`PACKAGE-I-CONTRACT-AUDIT.md`) and Opus Blender 5.0.1 packet (`back-corner-counter-packet.md`), then integrated all 15 approved D1–D15 decisions: narrow `shared_package_i_pair` schema exception (forbidding `raw`) + new catalog entry `front-turnbuckle-lock-up-actor-11913`, back lock-up/release `11909–11912` at `[0, 0, 0.70] / 0°` with re-based `+180°` release into `12519`, replacement of disproved `[0, 0, 0.16]` back-grapple placement with `[0, 0, 0.39] / 0°` across all 76 lock-up-entry targets, back reversals `84/85/162`, mat-side corner front (`11913/11914` at `[0, 0, 0.70] / 180°`) and back (`11917–11920` at `[0, 0, 0.38] / 0°`) lock-ups anchored to states `23/24` with `{0, 0}` `walkDelta`, 29 ground-level front-turnbuckle targets + Forearm Smash `15706/15707` + flurry/`15700` `t9` reversals (preflighting `131/133 →` new actor's slot `85` and handling Rock's `85` end-code-6 return), and front-only `107 → 108/109` (`11858/11859`) contact-distance placement `max(0.62, sep - 0.03)` with blocker turn, `previousPosition` rebase, wall clamping, and `48/51` exit. Elevated corner moves (`123/128/134/136/138`), front-corner release, spins (`kinds 5/6/13`), apron lock-ups (`kinds 8/4`), `11879/11880`, `dazedCounter`, `12438`, and slot `124` sentinel stay explicitly gated; `grappleResources.ts` keeps zero production callers.

**Status 2026-11-27 (All Packages A–H Complete):** **Packages A, B, C, D, E, G and H (Increments 1 & 2) are all complete**, and the **Package F** combat browser gate passes **16 real-input Chromium/WebGL tests** (**573/573** Vitest tests passing in 37 files)
([decision log §30](combat/IMPLEMENTATION-DECISIONS.md#30-package-h-increment-2-integration-and-full-ah-plan-completion--2026-11-27)).
- **Package H Increment 2 (+ F climbs/whips/apron-grapple gate, Sol `b8cb07e7`):** integrated all 14 approved D1–D14 decisions: narrow `shared_increment_2_pair` schema exception strictly for the 13 approved paired IDs (forbidding `raw`), new plain-TS `positionPairs.ts` and `turnbuckle.ts`, Irish whips `11/12` (`11981/11982 → 11983/11984` re-based into `11839` run), rope rebounds (`11953–11956`, `11958`), whip corner counters `25/26` (`12055`, slot `207`), turnbuckle climbs `10` (`d0 = 56.6` ring, `(178, 265)` apron) / perch `12092` / climb-downs (`12089/12090/12097/12098`) / dives (`256/257/261/263/264/271` including `t12 = 255` airborne descent) / taunts (`233/234` with `locationCode = 4` stay perched), tree of woe `62/63` (`12074/12075 → 52` `12076 → 12081`), and apron grapples `134/135` & `156/157` (slot `154` `16870/16871`, kinds `1/3/5`), preserving `grappleResources.ts` strictly audit-only with zero production callers and keeping `2/4/6`, `58/59`, `60/61`, `89/90`, `112`, and unreviewed variants explicitly gated. Next follow-up slices beyond A–H are back/corner lock-ups (`11909–11912`), `108/109` grab counters, broader ground/dive move placements, or director/CPU/persistence S4–S5 once their feature specifications exist.

**Status 2026-11-27 (Package H Increment 1 integrated + Increment 2 evidence packet ready):** **Packages A, B, C, D, E, G and H (Increment 1) are complete**, the expanded **Package F** combat browser gate passes **12 real-input Chromium/WebGL tests**, and **Package H (Increment 2)'s Blender evidence packet is ready for user decision**
([decision log §29](combat/IMPLEMENTATION-DECISIONS.md#29-package-h-increment-1-integration-and-increment-2-evidence-packet--2026-11-27)).
- **Package H Increment 1 (+ F ring-transit & running-L gate, Sol `5d7f08db`):** integrated all 11 approved D1–D11 decisions: 6 `C-Up` ring/apron/floor transit routes (`110/111`) with `AnimationPlayer.continueWith(...)` root re-basing and `UNVERIFIED` `engineLocationCodes` (`±0.90 m` surface transitions with zero pop), inward-facing `11745` 1D apron track (`265`, `±178`) and outside floor walls (`nm-ring-geometry.csv`), running slide-in `155` (`11853`), running-`L` `11850 → 11851` duck-around (`state 3 step 4`), corners `23/24` (`12147–12150`, `12050`, `12052`, `12056–12060`), and `MOVEMENT.md §6.2` label fixes. Verified **536/536** unit tests in 36 files and **12/12** Chromium tests.
- **Package H Increment 2 evidence packet (Opus 5.5 + Blender 5.0.1):** [ring-positions-inc2-packet.md](animations/ring-positions-inc2-packet.md) audited 116 GLBs (`0` embedded ID mismatches; `end_turn` sign fix re-confirmed on 9 more clips), ran 25,200-placement BVH + surface-role sweeps for shared apron grapples (resolving `hypothesis` placements for kinds `1`, `154`, `3`, `5`; proving kinds `2`, `4`, `6` remain non-unique gaps), proved Irish whip `11981/11982 → 11983/11984` inherits the `[0, 0, 0.74] m / 180°` lock-up placement (`0/29` core faces, `29/29` hand contact, re-based release into `11839` run at `5.4 cm`), mapped rope rebounds (`11953–11956`, `11958`), `25/26` (`12055`, slot `207`), tree of woe `62/63` (`12074/12075` at `180°`, `(-0.20, 0, 0.80)`), and verified turnbuckle climbs/perch/climb-downs/dives/taunts (`10`, `12084–12098`, `233/234`, `256–272`) at exact world corner geometry. Fourteen numbered decisions in `ring-positions-inc2-packet.md` §6 await user approval before Sol integrates Increment 2.

**Status 2026-11-27 (Package G integrated + Package H Increment 1 packet ready):** **Packages A, B, C, D, E and G are complete**, the expanded **Package F** combat browser gate passes **10 real-input Chromium/WebGL tests**, and **Package H (Increment 1)'s Blender ring-positions evidence packet is ready for user decision**
([decision log §28](combat/IMPLEMENTATION-DECISIONS.md#28-package-g-mat-integration-and-package-h-increment-1-ring-positions-packet--2026-11-27)).
- **Package G (+ F mat browser gate, Sol `51531602`):** added narrow `shared_mat_pair` schema exception for the 48 shared pinning/rollover clips, mapped `12358–12373` (4-approach rollover with `endTurn = π`), `12256–12293` (4-approach pin `entry → hold → kick-out (49/49) / release (48/49)`), and 4 Blender-verified Austin/Rock ground moves on-demand (`groundGrappleClips.ts`, keeping `grappleResources.ts` strictly audit-only and rejecting unreviewed `assumed` ground targets), wired `12168` ground setup and immediate submission release, resolved M8 conflicts C1–C4 (restricting ground/rollover/pin targets to `STATE.LYING` `49` and updating `DAMAGE-SYSTEM.md`, `MOVE-SYSTEM.md`, `HFSM-BLUEPRINT.md`), and extended Chromium coverage to **10/10** tests (**482/482** Vitest tests passing in 35 files).
- **Package H Increment 1 evidence packet (Opus 5.5 + Blender 5.0.1, `2bd92289`):** [ring-positions-packet.md](animations/ring-positions-packet.md) audited 126 GLBs (`0` embedded ID mismatches), mapped all `C-Up` transit routes (`12109→12110/12111`, `12128`, `12122`, `12119→12120/12121`, `11853`), flagged missing engine-clip `location_code`s (`±0.90 m` pop hazard), shared-origin step-2 double-counting (`44–65 cm` pop hazard vs `3.5–10.3 cm` re-based), apron stance `11745` inward-facing convention and 60u apron-track geometry, confirmed the `end_turn` sign fix on 24 more turned clips, audited corners `23/24`, climbs `10`, and shared apron grapples (needing a dedicated placement study), and confirmed running-`L` is a source gap with `11850 → 11851` duck-around as the only authored candidate. Eleven numbered decisions in `ring-positions-packet.md` §9 await user approval before Sol integrates Package H Increment 1.

**Status 2026-11-27 (Package E integrated + Package G evidence packet ready):** **Packages A, B, C, D and E are complete**, the expanded **Package F** combat browser gate passes **6 real-input Chromium/WebGL tests** (repeatable in-ring combat loop verified), and **Package G's Blender mat evidence packet is ready for user decision**
([decision log §27](combat/IMPLEMENTATION-DECISIONS.md#27-package-e-recovery-integration-and-package-g-mat-source-packet--2026-11-27)).
- **Package E (+ F repeatable combat + `end_turn` sign fix, `cc155344`):** integrated the 645-clip numeric `endCode -> 49` lying pose table (`20–43 -> 12877+(code-20)`, `44/45/46/47 -> 12202/12227/12520/12521`), 50/51/52 stun chains, two-phase `79` get-up chains (`posture -> kneel -> 12157`), `end_turn` sign negation matching GLB facing (fixing state-2 `11795/11796` and turned get-ups), and extended `tests/browser-combat/strike-counter.spec.ts` to **6 real-input Chromium/WebGL tests** (**461/461** Vitest tests passing in 35 files).
- **Package G evidence packet (Blender 5.0.1 `VPG Mat Source Review`):** [mat-source-packet.md](animations/mat-source-packet.md) verified all 157 mat-related GLBs (`0` embedded ID mismatches), confirmed `12168` (`going-down-on-one-knee`, CSV `len=10`) is the shared kneeling entry for ground grapples, rollovers and pins, recovered the 4-cardinal-approach placement system for rollover `54/55` (`12358–12373`, requiring `endTurn = 180°` on `55 -> 49`) and pinning `68/69` (`12256–12293`, 4 approaches × 4 steps with `0.0 cm` hold loops), disproved the catalog's `"assumed"` `[0, 0, 0] / 0°` placement on all 4 spot-checked Austin/Rock ground moves (`Head Pound`, `Sitting Reverse Armbar` + p2, `Groin Knee Drop`, `Mahistrol Cradle` + p2), explicitly audited missing hooks (`groundDrag`, `submissionCrawl`, submission release clips, director-owned `refereeCount`), and documented the 4 M8 cross-spec conflicts with 9 numbered decisions in `mat-source-packet.md` §8 awaiting user approval before Sol integrates Package G.

**Status 2026-11-27 (integrated):** **Packages A, B, C and D are complete**, the expanded **Package F** combat browser gate passes **4 real-input Chromium/WebGL tests**, and **Package E's Blender recovery evidence packet is ready for user decision**
([decision log §26](combat/IMPLEMENTATION-DECISIONS.md#26-package-d-front-lock-up-integration-and-package-e-recovery-packet--2026-11-27)).
- **Package D (+ F extension, Sol `981ad5f2`):** applied Package B's narrow manifest (`11907/11908` map entries, narrow `animations.schema.json` exception for `11905–11908`, `[0, 0, 0.74]` m / `180°` `likely` placement on `11906/11908`, explicit `UNVERIFIED` timing stand-ins `30/26`), wired plain-TS `frontLockup.ts` (grab contacts, 6-update positioning, ring-clamped lock-up travel) and on-demand `frontGrappleClips.ts` (keeping `grappleResources.ts` strictly audit-only), verified real-clip weak/strong grabs, authored `t9` front reversals, `11907/11908` break-off through `48`, misses, and strict gaps for back/apron/corner lock-ups, `108/109` grab counters and recovery.
- **Package E evidence packet (Opus 5.5 + Blender 5.0.1, `43f57724`):** [recovery-source-packet.md](animations/recovery-source-packet.md) verified all 275 candidate GLB identities, recovered the 645-clip numeric `endCode -> 49` lying pose table, mapped 50/51/52 stun chains, proved `79` requires a two-phase chain (`lying -> kneel -> 12157`), catalogued the `153` sideways roll family, and flagged a cross-cutting CSV `end_turn` sign inversion (`295:75` votes, including state-2 `11795/11796`) for Sol triage. Nine numbered decisions in `recovery-source-packet.md` §7 await user approval before Sol integrates Package E.

**Status 2026-11-27:** **Package C is closed** and **Package B's Blender evidence packet is ready for user decision**
([decision log §25](combat/IMPLEMENTATION-DECISIONS.md#25-package-c-closure-and-package-b-evidence-packet--2026-11-27)).
Package C (`grappleResources.ts` + `moveEndings.ts` + 9 unit tests) passed integration review: `ContinuationResolutionError` now separates missing/unavailable continuations from unexpected runtime errors, runtime `moveEnding` and data-only `attackEnding` are tested for exact parity across every `MoveEnding` kind (`release`, `strike`, `counter`, `pin` filled/empty, `hold` 72/73 & 74/75, `lockup`, `link`), and the 238-file audit remains audit-only with zero production callers.
Package B's Blender 5.0.1 review ([ordinary-grapple-source-packet.md](animations/ordinary-grapple-source-packet.md)) verified numeric identities, BVH mesh-contact placement, grab-window kinematics, multi-heading handoff continuity and visual classification of `11892–11940`: front lock-up `11905/11906` and visually confirmed front release `11907/11908` are both 100% core-free (`0/31` and `0/27` core frames) at `[0, 0, 0.74]` m / `180°` (`likely`), while matching `[0, 0, 0.63]` m introduces 66-pair forehead/chest overlap. Gameplay timing for `11905–11908` is confirmed absent from all reference CSVs. Five narrow contract decisions (placement tradeoff, timing stand-ins, grab contact search policy, 6-update positioning interpolation and front-only slice scope) await user approval before Package D enables ordinary grabs.

**Status 2026-11-04:** package A remains closed, and its package-F
browser/runtime slice now passes
([decision log §24](combat/IMPLEMENTATION-DECISIONS.md#24-combat-browser-gate--2026-11-04)).
The separate development-server Chromium target drives real virtual-pad input
through the 180 parry into the automatic Austin Punch link, then the reviewed
15020/15021 counter into 15022/15023 states 72/73. It checks WebGL startup,
renderer startup, assets, exact reviewed transforms, one-time effects, network
failures and the strict missing-grab boundary. This is package F's first slice;
F remains open for the ordinary-grapple, break-off and recovery flows after
B–E supply their missing
contracts. The renderer still shows debug skeletons, so skinned-mesh alignment
is not established. The current integrated worktree passes 438 unit tests in
35 files, typecheck, a temporary production build and the hardened combat
Chromium test. Package C's audit/resource draft and seven tests are present in
that baseline; C still needs integration review and has no production caller.
Package B's source-backed contact/setup/release packet remains the blocker for D.

## Recommendation

For the Wave 5 regression gate and release integration, use **Codex
gpt-6.2-sol**. The original package plan used **GPT-6.1 Sol Extra High** for
TypeScript integration, source-table joins,
deterministic tests and browser validation. Use **Claude Opus 5.5 Extra High
with Blender MCP** for animation identity, mesh contact, placement and
continuation reviews. This assignment follows the work and tool access; it
does not depend on a comparative model benchmark.

Keep one coding owner and one animation-evidence owner. Run their independent
work in parallel, then integrate one reviewed packet at a time. Preserve
Blueprint order: review C while B produces the missing evidence, then make
ordinary grappling and recovery usable before expanding the mat and ring
positions.

Claude's package-C draft is already in the shared worktree. Continue exchanging
bounded review/evidence packets under the ownership rules below; package B
still requires Blender-enabled animation review.

## Historical starting point (2026-10-26)

This section preserves the baseline from which the packages were assigned.
The live status above and dated decision-log checkpoints supersede it.

- Persistence **S1–S3 is implemented**. Do not restart it. S4 waits for an
  approved Create-a-Wrestler contract; S5 waits for playable modes and their
  result/director rules.
- Combat milestones **1–3, 6 and the existing milestone-7 slice** are
  implemented. Milestones 4, 5 and 8 have working cores with remaining
  integration, source or validation gaps. No complete match runs yet.
- The user has **approved** 15021's reviewed overlap compromise
  `[-0.1, 0, 0.8]` m at 180° and the derived 15023 hold placement
  `[0.28, 0, -0.55]` m at 180°. Both are already in the uncommitted catalog as
  `hypothesis`. All 60 counter assignments for the first four profiles now
  have placement. Do not ask for this approval again.
- That change is **not yet validated as a complete slice**. The new
  `strikeClips.test.ts` continuity test currently fails its blanket <3 cm
  all-joints assumption. At yaw 0, the receiver changes by at most **2.94 cm**
  and the actor by **7.17 cm** at the handoff; the actor body transform does
  not move at the handoff. Both part-1 clips have gameplay length 35 and 34
  baked half-frames, and transition at frame 34. Determine the source of the
  pose difference before choosing the correct regression assertion. This is
  an observation, not a reason to change approved placement or gameplay clocks.
- **427 unit tests / 34 files and 13 production Chromium tests** are the last
  documented full baseline, before this worktree change. They are not a fresh
  pass for the current tree. The production browser tests cover persistence
  and arenas; combat is development-only in `src/ui/App.vue`.

## Work packages and dependencies

|Order / package|Status|Concrete deliverable|Completion record|
|---|---|---|---|
|**A — Finish the approved counter slice**|**Complete**|Reviewed 15021/15023 catalog/test changes, authored-jump explanation and dated status records|Closed 2026-10-27 ([§22](combat/IMPLEMENTATION-DECISIONS.md#22-counter-handoff-validation--2026-10-27), [§23](combat/IMPLEMENTATION-DECISIONS.md#23-blender-handoff-check--2026-10-27)); browser gate passed 2026-11-04 ([§24](combat/IMPLEMENTATION-DECISIONS.md#24-combat-browser-gate--2026-11-04))|
|**B — Grapple source packet**|**Complete**|Blender 5.0.1 audit of `11892–11940` (`11905–11908` `[0, 0, 0.74]` m / `180°` `likely`), grab contact bands, multi-heading continuity and 5 contact sheets|Delivered 2026-11-27 (`f1155856`, [§25](combat/IMPLEMENTATION-DECISIONS.md#25-package-c-closure-and-package-b-evidence-packet--2026-11-27), [ordinary-grapple-source-packet.md](animations/ordinary-grapple-source-packet.md))|
|**C — Grapple loading and contract preparation**|**Complete**|Audit-only 238-file inventory (`grappleResources.ts`), `ContinuationResolutionError` narrow classification, and full `moveEnding` / `attackEnding` parity tests|Closed 2026-11-27 (`f1155856`, [§25](combat/IMPLEMENTATION-DECISIONS.md#25-package-c-closure-and-package-b-evidence-packet--2026-11-27))|
|**D — First ordinary grapple flow**|**Complete**|In-ring front lock-up (`11905–11908`), 6-update positioning, on-demand `frontGrappleClips.ts`, authored `t9` reversals, break-off through `48`, and strict back/apron/corner gaps|Integrated 2026-11-27 (`981ad5f2`, [§26](combat/IMPLEMENTATION-DECISIONS.md#26-package-d-front-lock-up-integration-and-package-e-recovery-packet--2026-11-27))|
|**E — Recovery packet and integration**|**Complete**|Blender 5.0.1 packet (`43f57724`), 645-clip numeric `endCode → 49` lying table, `50/51/52` stun chains, two-phase `79` get-up, and CSV `end_turn` sign fix|Integrated 2026-11-27 (`cc155344`, [§27](combat/IMPLEMENTATION-DECISIONS.md#27-package-e-recovery-integration-and-package-g-mat-source-packet--2026-11-27), [recovery-source-packet.md](animations/recovery-source-packet.md))|
|**F — Combat browser gate**|**Complete (A–J + Skinned Renderer)**|Fresh-server Chromium/WebGL real-input suite (`tests/browser-combat/{strike-counter,skinned-renderer}.spec.ts`) expanded to **31 passing tests** (25 gameplay + 6 skinned-renderer WebGL alignment, hot-swap, overlay & fallback)|Passing 31/31 in Chromium 1254 as of `77ed6c1f` ([§33](combat/IMPLEMENTATION-DECISIONS.md#33-skinned-mesh-combat-renderer-and-aki-man-rig-rebuild--2026-11-28))|
|**G — Mat integration**|**Complete**|Blender 5.0.1 packet (`6761b1f5`), 4-approach rollover `54/55` & pin `68/69` (`entry → hold → kick-out/release`), `12168` setup + 4 verified ground moves, immediate submission release, and M8 resolutions C1–C4|Integrated 2026-11-27 (`51531602`, [§28](combat/IMPLEMENTATION-DECISIONS.md#28-package-g-mat-integration-and-package-h-increment-1-ring-positions-packet--2026-11-27), [mat-source-packet.md](animations/mat-source-packet.md))|
|**H — Ring positions (Increments 1 & 2)**|**Complete**|Inc 1 (`2bd92289` → `5d7f08db`): 6 `C-Up` transits with `continueWith` re-basing, `11745` 1D apron track, floor walls, `11853`, running-`L` `11850→11851`, corners `23/24`. Inc 2 (`e3538be3` → `b8cb07e7`): whips `11/12`, rebounds `4`, `25/26`, climbs `10`/perch/dives/taunts `233–234`, tree of woe `62/63 → 52`, apron grapples `134/135` & `156/157`|Integrated 2026-11-27 ([§29](combat/IMPLEMENTATION-DECISIONS.md#29-package-h-increment-1-integration-and-increment-2-evidence-packet--2026-11-27), [§30](combat/IMPLEMENTATION-DECISIONS.md#30-package-h-increment-2-integration-and-full-ah-plan-completion--2026-11-27), [Inc 1](animations/ring-positions-packet.md), [Inc 2](animations/ring-positions-inc2-packet.md))|
|**I — Back & corner lock-ups + `108/109` grab counters**|**Complete**|Contract audit (`efc311c3`), Blender 5.0.1 packet (`ef7e92a8`), and integration (`74bfc00c`): back lock-up/release `11909–11912`, 76 back-move `[0,0,0.39]` placements, `84/85/162` back reversals, mat-side corner front (`11913/11914`) & back (`11917–11920`) lock-ups, 29 front flurry moves + `15706/15707` + `t9` reversals (`131/133 → 85`), and front-only `107 → 108/109` (`11858/11859`)|Integrated 2026-11-27 ([§31](combat/IMPLEMENTATION-DECISIONS.md#31-package-i-back-and-corner-lock-ups-and-108109-grab-counters--2026-11-27), [audit](combat/PACKAGE-I-CONTRACT-AUDIT.md), [packet](animations/back-corner-counter-packet.md))|
|**J — Apron lock-ups (`145–152`), states `21`/`112` & apron corners**|**Complete**|Contract audit (`b14f379c`), Blender 5.0.1 packet (`39503591`), and integration (`2069995b`): `kind-8`/`kind-4` apron lock-ups/releases (`11921–11928` + `12559`), apron attempts `11902/11903`, 6 sandbox apron moves + 3 `148/152` counters, empty `147/151` fallback, state `21` whipped wall crash (`12005 → 12004/12003`), state `112` over-the-top falls (`12143/12144`), and apron corner L-path continuation|Integrated 2026-11-28 ([§32](combat/IMPLEMENTATION-DECISIONS.md#32-package-j-apron-lock-ups-145152-states-21112-and-apron-corners--2026-11-28), [audit](combat/PACKAGE-J-CONTRACT-AUDIT.md), [packet](animations/apron-lockup-m9-packet.md))|
|**Skinned-Mesh Combat Renderer & AKI Man rebuild**|**Complete**|23-model audit (`33b6c706`), Blender/Babylon packet (`dd1b0bd6`), Austin-rig `aki_man.glb` rebuild (`bafed57f`) + legacy `aki_man_2x.glb` fixture, Form L `CombatCharacterRig`, and 31/31 Chromium gate (`77ed6c1f`)|Integrated 2026-11-28 ([§33](combat/IMPLEMENTATION-DECISIONS.md#33-skinned-mesh-combat-renderer-and-aki-man-rig-rebuild--2026-11-28), [audit](combat/SKINNED-RENDERER-AUDIT.md), [packet](characters/skinned-renderer-rig-packet.md))|
|**MP — Local Multiplayer & P1–P4 Controls**|**Complete**|Contract (`3ea6ae31`) & integration (`dbe4ea1a`): `InputRouter.ts` (P1–P4 slots, explicit disconnect rejoin, release/center gating), Standard Gamepad defaults, Workspace v3 / Controls v2 migration & backups, isolated `ControlMapper.vue`, and `CombatSandbox` 2/4-player modes|Integrated 2026-11-28 ([§34](combat/IMPLEMENTATION-DECISIONS.md#34-match-dev-tool-austin-vs-aki-man-in-raw-is-war-and-local-multiplayer-p1p4--2026-11-28), [contract](settings/MULTIPLAYER-CONTROLS-CONTRACT.md))|
|**DEV — Match Dev Tool (Austin vs. AKI Man in RAW is WAR)**|**Complete**|Contract (`6b342317`), RAW Blender/Babylon B2 alignment packet (`d60470a9`), core/renderer/audio (`efbd2ef3`), and UI/bootstrap/acceptance (`086b892f`): `MatchArenaScene`, split lighting D, token-scoped SFX/BGM leases, pause/Opponent Control/HUD/9 Dev Outputs/result/reset/confirmed Exit|Integrated 2026-11-28 ([§34](combat/IMPLEMENTATION-DECISIONS.md#34-match-dev-tool-austin-vs-aki-man-in-raw-is-war-and-local-multiplayer-p1p4--2026-11-28), [contract](combat/MATCH-DEV-TOOL-CONTRACT.md), [alignment packet](animations/raw-arena-alignment-packet.md))|
|**CHAR-02 — Normalized Per-Model Hit Radii**|**Complete**|Audit (`1360584e`) & integration (`8e27c2cd`): `0.01`-normalized per-model radii across all 23 rigs, shared `CombatModelResources`, per-wrestler `radii(w)` for strikes & dives, per-slot overlays, deterministic live swaps, `legacy/aki_man_2x.glb` test-only|Integrated 2026-11-28 ([§35](combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28), [audit](combat/CHAR02-HIT-RADII-AUDIT.md))|
|**M10 — CPU AI Controller**|**Complete**|Spec (`bbf1b9bd`), pure-TS core (`ff836048`), M10-08 gate (110 full 3600-update replays) & Match Dev / 2P Sandbox UI (`e8f3412d`): pad-only `WriterCoordinator`, domain-separated PCG32 streams, public perception & legality certificates, Easy/Normal/Hard|Integrated 2026-11-28 ([§35](combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28), [spec](combat/CPU-SPEC.md))|
|**DIR — Match Director (Initial Singles Rules)**|**Complete**|Spec (`bbf1b9bd`), pure-TS core (`ff836048`), host/HUD/audio/detached `235` presentation (`e8f3412d`): `STANDARD_SINGLES`, `pre_bell`/`active`/`ending`/`finished`, 12-update approach + `30/60/90` counts, shared 10/20 count-out, KO/time-limit arbitration, official audio cues|Integrated 2026-11-28 ([§35](combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28), [spec](combat/MATCH-DIRECTOR-SPEC.md))|
|**DEV-06 & MATREC — Render Blending & Ground Drag**|**Complete**|Blender/Form L packet (`ecabe340`), 24-clip `groundDrag` data (`768f4447`), `Mat` drag machine (`ff836048`), N=3 render blending (`2a6d9701` + `86b24b57`), `391` startup clips & `MATREC-D7` `submissionCrawl = () => false` (`e8f3412d`); `153` stays explicit gap|Integrated 2026-11-28 ([§35](combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28), [packet](animations/continuity-and-mat-gaps-packet.md))|
|**Wave 3 — Production Singles, Multi-Stage Alignment & Persistence S5-alpha**|**Complete**|Contracts & Blender packet (`d6609f76`, `0fdbf2d2`, `36e590de`), S5-alpha Workspace v4 / Format v3 (`98911542`), stage-keyed `B2`/`B2-RR`/`B2-NITRO` + 23-wrestler roster & preview (`a60f1ca7`), shared `MatchSession` (`82e6c4fd`), Production Singles Setup/Match UI + DEV-gated dev tools (`033ae8f7`), and 22/22 production + 43/43 dev Chromium gates (`fa853888`)|Integrated 2026-11-29 ([§36](combat/IMPLEMENTATION-DECISIONS.md#36-wave-3-production-singles-mode-multi-stage-alignment-and-persistence-s5-alpha--2026-11-29), [singles contract](combat/PRODUCTION-SINGLES-CONTRACT.md), [multi-stage packet](animations/multi-stage-alignment-packet.md), [S4/S5 spec](settings/PERSISTENCE-S4-S5-SPEC.md))|

The repeatable combat sandbox, P1–P4 local multiplayer, **Match Dev Tool (Austin vs. AKI Man in RAW is WAR)** with **CHAR-02** normalized hit radii, **M10 CPU AI**, **Match Director (initial 1v1 singles rules)**, **DEV-06** render-only cross-clip blending, and **`groundDrag`** are achieved (**902/902** Vitest, **43/43** combat WebGL, **15/15** production Chromium). Full playable game modes additionally need production Single Play / Multi Play match setup & launchers, Persistence S4–S5 (Create-a-Wrestler & progress/unlockables), multi-man/tag/DQ/weapon rules, and remaining source-evidence combat slices.

## Follow-up backlog (post A–J, Skinned Renderer, MP & Match Dev Tool)

1. Preserve the combined regression gate (**1,373** Vitest / **24** production
   Chromium / **56** development combat Chromium, last verified 2026-12-13 at
   TS merge `178353de`; MR-D1 merge `05a8a56b`, SC-D3b merge `02295031`, SC merge `f607141a`, TP merge `1f56d39f`, FX merge `ea1e431f`, RT merge `77733c01`, BH-D2 `d7ddfd6d` / merge `f80d18cf`, BLEND-D9-D3 `fb6184d8` and the
   Wave 4 + Wave 5 merge `95fe2acb` before that).
   [Current gate](HANDOFF.md#validation-and-session-notes)
2. Specify Championship, Survival, full S5 progression/unlockables and
   multi-man/tag/triple-threat/handicap/cage/DQ/weapon rules before implementation.
3. Review unresolved combat and arena evidence. BLEND-D9-D3 is integrated
   ([§42](combat/IMPLEMENTATION-DECISIONS.md#42-blend-d9-d3-pin-kick-out-turns-and-timed-mat-release-rebase--2026-12-12)).
   The rear-corner whip is resolved (no whip from behind; the back options
   `127/128` and `129/130` belong to the multi-man rules). Front `C-Up` is
   integrated, and floor lock-ups are approved and in integration. The style-4 flurry `t0=5` and the mid-rope whip launch still
   require evidence.
   The positional backlog includes handling `58/59`, `60/61`, `89/90`, apron
   grapple kinds `2/4/6`, skirt corners/step heights and post crash `22`.
   Remaining move work includes lock-up spins, `dazedCounter`, `153` roll-away
   travel, broader ground/dive targets, automatic pins and kick-catch clips.
   Arena work includes RAW far barricade/announce table (`ARENA-D7`) and
   Royal Rumble aisle walls/walkway. [Handoff order](HANDOFF.md#next-work-in-order)

## Evidence contract between agents

For each animation packet, deliver:

1. **Identity:** numeric file, catalog ID, repository path, actor/receiver role
   and evidence for the join (`extras.animation_file` and explicit record/file
   mapping). A filename or resemblance alone is insufficient.
2. **Timing and playback:** gameplay timing source and row, GLB sample count,
   end/location/turn data where known, and the evidence for loop/root-motion
   choices. Label missing values rather than filling them from sample counts.
3. **Placement:** translation in metres in the actor frame, yaw about +Y,
   quaternion, confidence, tested range and contact/overlap evidence. Never
   add `raw` for inferred values. State any approved overlap exception.
4. **Transitions:** exact outgoing/incoming samples, extracted root travel,
   world-space continuity measurements and results at multiple headings. A
   clean static pose does not prove a clean move-to-hold handoff.
5. **Rule status:** distinguish recovered source facts, approved VPG design,
   hypotheses and unresolved questions. Every required selector must identify
   its source or the user approval needed before integration.

For B specifically, the missing contract must address `GrappleOptions.contacts`
(joint/radius/reach definitions, candidate order and target eligibility),
`lockup` (numeric playbacks, variants and six-update positioning plan) and
`release` (both playbacks and selection conditions). `null` means missing
geometry; `[]` means a verified search with no contact. Blender contact fits
cannot establish the gameplay search policy.

## Decisions to request at their owning stage

|Stage|Unresolved input|What the agents should present before asking|
|---|---|---|
|M5 grab / lock-up|Contact geometry/order, absent timing/variant selectors, setup and release rules|Exact missing hook fields, available source evidence and a narrowly scoped proposed stand-in only if recovery fails|
|M5 recovery|79 versus 153, force-15 semantics, lying-entry type-7 success, tree-of-woe strength and blocker rules|Known clip facts separated from gameplay conditions; identify what condition/world owners already supply|
|M8 mat|Strictly below-zero versus zero termination; submission-health wording versus formula; rope contact versus stated range; whether 79/153 remains ground-target eligible|Cross-spec citations, current behavior, concrete examples and test implications. Current implementation/tests are not approval|
|Director / future features|Referee count, match results, mode lifecycle, CPU behavior and creation/progress contracts|Separate feature specification; never derive behavior from research filenames alone|

Batch related questions after source review. The accepted 15021/15023 placement,
six full positioning updates, 150/210/90 pick clocks, input priority, approved
miss-to-48 rule and timer rounding are settled; do not reopen them routinely.

## Integration and ownership

- Use separate branches/worktrees or separate checkouts. Share an agreed base
  and exchange focused patches/evidence packets; do not let independent agents
  edit one live checkout concurrently without file ownership.
- Sol is the **single writer** for `src/`, tests, catalogs and schemas. Opus
  owns task-specific Blender scripts/results/screenshots. Coordinate changes
  to the existing placement review instead of overwriting its historical
  second-pass findings.
- The coordinator publishes `docs/HANDOFF.md`, README status and current
  sections of the decision log after each gate. Preserve dated historical
  checkpoints. Record approvals once and link their evidence.
- Keep the engine plain TypeScript. CSV/asset adapters belong in `src/data/`;
  Babylon stays in the renderer. Persistence APIs stay outside combat.
- Do not edit the reference roster/CSVs, promote fixture selectors into
  production rules, broaden strike eligibility implicitly, or invent missing
  state/slot identities. Keep approved stand-ins marked `UNVERIFIED`.
- `dist/` is tracked. Build into a temporary directory and remove only
  generated changes attributable to the task. `node_modules/` is ignored and
  untracked since 2026-11-30, so its caches need no cleanup.

## Verification and status reporting

For each implementation packet, run focused meaningful checks, then the
required full unit suite and typecheck before declaring a milestone complete.
Build the integration candidate outside tracked `dist/`. Re-run browser suites
when their runtime paths change; persistence checks and combat checks have
different scope.

For any future integration candidate, run:

```sh
npm test -- --maxWorkers=2
npm run typecheck
npx vite build --outDir /tmp/vpg-integration-build --emptyOutDir
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=$(ls -d ~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome | tail -n 1) npm run test:browser:combat
```

For the production Chromium gate, point Playwright's preview command at the
temporary build with `vite preview --outDir` and set `VPG_BUILD_DIR` to the
same directory so the dev-chunk assertion reads the served build. If port
4173 is occupied, use a free strict port for both the preview server and
Playwright's base URL.

Report the exact tested revision/worktree, checks run, evidence files,
remaining named gaps and whether validation used fixtures, real clips, debug
skeletons, skinned meshes or a browser. Keep a milestone incomplete while a
required source or integration gate remains unresolved. Preparation, passing
core tests and a working browser renderer each establish different properties.
