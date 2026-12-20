# Project handoff

## Start here: current state (2026-12-19)

- **Branch.** All remaining playable 1v1 move types from `moves.xlsx`
  (`M1-D1..M1-D15` slots `217, 218, 225, 270` + `MD-D1..MD-D11` rope/apron/
  springboard dives `265–269, 272–275, 278`) are merged and verified on `main`
  (merges `4e8bfe91` and `166e184a`, docs checkpoint
  [§57](combat/IMPLEMENTATION-DECISIONS.md#57-remaining-1v1-move-types-closed-out-movesxlsx-audit-slots-217-218-225-265270-272275-278-m1-d1m1-d15--md-d1md-d11--2026-12-19)).
- **Gate.** **2,029/2,029 Vitest in 92 files** (including 110 deterministic
  M10-08 replays at SHA-256 `4fe3acbc...` and 529 directed Singles certificates
  with 483 front / 529 rear running grapples & 4,186 ground openers at SHA-256
  `eeba7eba...`), **24/24** production and **105/105** development combat
  Chromium/WebGL. Tracked `dist/` is untouched (see the Git note in
  [validation](#validation-and-session-notes)).
- **Integrated on 2026-12-19 (decision log §57, Orca Run `run_ffac29e809b9`):**
  - **Standing, Apron Kick & 2nd-Rope Moves (`M1-D1..M1-D15`, slots `217, 218, 225, 270`):**
    wired human-only slot `217` recovering attack (`79 R+B → 37` latched to
    per-file `12157` samples, `CS-D9` kneel-rise & `15729 → 49`), registered
    state `31` apron attack to inside (`218`, inward `b.yaw`, guard-block without
    counter, on-demand `+0`), closed slot `225` (`walking_style`) as
    entrance-only, and registered state `116` 2nd-turnbuckle dive (`270`,
    `66.0 cm` stand facing corner, per-file `DV-D7` aim offsets with
    `minTravel = 0`, exit pelvis rebase, no auto-pin, `+0` startup preload);
    added `31/32/116` to CPU `ATTACK_LEAVES`.
  - **Rope, Apron & Springboard Dives (`MD-D1..MD-D11`, slots `265–269, 272–275, 278`):**
    registered states `113, 114, 115, 118, 119, 120` (human-only, Strategy A
    `+0` startup preload: `537` Match Dev / `914` Singles, `0` catalog edits)
    across Models R/A/D, 1D apron running (`12.0 u/upd` for `272`), `267`
    zero-damage diving taunt, empty-`268` no-op (`MD-D6(a)`), `12157` kneel-rise,
    and dive-exit `rebasePelvis` applied to all 6 new states plus existing
    state `117` (`271`, `MD-D7`), closing out every playable 1v1 combat move
    type in `moves.xlsx`.
- **Integrated on 2026-12-19 (decision log §56, Orca Run `run_f042453815a7`):**
  - **Whip-Throw & Perch-Grab Polish (`WP-D1..WP-D9`):** wrote `20` mesh-reviewed
    receiver rows (zero `raw`), promoted `+10` whip throws (`11 → 21` in
    `approvedThrowRecords`, incl. `4` hold continuations `3132/3202/3362/3482`
    wired into `91/92 → 72/73` via `WP-D3` standing-counter `ready` & `4` new
    `fittedContinuationParents` edges `24 → 28`), and enabled **Super Back Drop**
    (`4250`, slot `142`, `15725` `likely`) under `WP-D8`'s torso-only
    `clearPerchArc` rule (`Rack Em Up` `4230`, `3162`, `3242`, `3252`, `3392`
    stay gated; `+0` startup preload).
  - **Running-Grapple Promotions & CPU Opt-In (`RGP-D1..RGP-D13`):** promoted
    **5** `-1A` families with refined skinned-mesh placements (`Bulldog`,
    `Neck Breaker`, `Head Scissor Takedown 01`, `Monkey Flip`,
    `Rock Spinning DDT`) + `Two-Handed Facebuster` connect repair (`16771`,
    ungating code `13`), raising playable Singles coverage `17/46 → 44/46`
    (`21/23` front `104`, `23/23` rear `105`); wired `16690/16715/16750` into
    `ACTOR_LYING_FILES` + `49/49` checks; enabled pad-only CPU running-grapple
    opt-in under Strategy A (`+0` startup: `537` Match Dev / `914` Singles) with
    two-lock `runningGrappleAllowed`, `runningGrapple:A` (`250/400/550‰`
    once-per-run roll), and `12` engine-confirmed `RGP-D12` `±1°` hold bands
    (Swinging Neck Breaker `248–287 cm`, Bulldog `122–242 cm`, keeping `50 cm`
    snap & collision unchanged).
- **Integrated on 2026-12-19 (decision log §55, Orca Run `run_61dad3957048`):**
  - **Remaining Catalog Ground Moves (`GM-D1..GM-D10`):** wrote all `71`
    remaining ground receiver placements (`60` `likely` / `11` `hypothesis`,
    zero `raw`; promoting Singles Armbar 01 part 2 `15740` and Release German
    Suplex `16501` at `1.50 m` while keeping Eye Gouge part 2 `15902`
    `hypothesis` under strict O1), added Ultimate Punching (`15879 → 15881`)
    `-146.6°` turn-undo edge (`fittedContinuationParents` `23 → 24`), appended
    `11` missing `continuationParents` (`273 → 284`) unlocking `33/36` custom
    Character Creator ground moves on-demand (`+0` startup preload), added
    `16500` to `ACTOR_LYING_FILES`, and generalized `groundMoveFits` to gate
    Special-slot openers (`155–158`) with base-slot fallback near ropes/walls
    (`529` certs `4,140 → 4,186`, Benoit `6 → 8`).
  - **Running Grapple Moves (`RG-D1..RG-D11`, 50 cm `RG-D4` snap bound):**
    wrote all `40` running-grapple receiver placements (`7` `likely` / `33`
    `hypothesis`, zero `raw`; `11904` unmapped; Two-Handed Facebuster gated on
    code `13`), implemented human-only voluntary running `A` down 2 updates
    (`3 → 80 → 85/86` with `"running"` `EngagementKind`, `160/161` unallocated)
    for front (`104`) and rear (`105`) running grapples with Strategy A
    on-demand 3-clip staging (`+0` startup: `537` Match Dev / `914` Singles),
    master start-clip motion & timing, swept contact + CT-D2 preflight with the
    approved `50 cm` horizontal snap bound (connecting Swinging Neck Breaker at
    `62–65 cm` body contact), `M + 2` execution carrying `M`'s damage/Spirit
    once at completion, `107` front block → `108/109` counter (rear bypass),
    and shared ring/floor paired boundary.
- **Integrated on 2026-12-17 / 2026-12-18 (decision log §54, Orca Run `run_26245489d350`):**
  - **Stage B `153` Rope Roll-Out (`RA-D8`, `12141/12142` → floor; `RA-D13` deferred):**
    added `unnamed-12141` / `unnamed-12142` catalog, file-map, `recoveryFallbacks`,
    `engineLocationCodes` (code `2`), and 4-phase 102-update roll-out plans
    (`Rout`/`Lout`/`Dout`/`DoutL`) with single-rope-wall crossing bypass and
    floor clearance checks, rising via `12153` (turned 180°, rebased) → `12157`.
  - **Whip Catches (`91/92`), Chained Handoffs (`CT-D5`) & Perch Grabs (`136/137`) (`CT-D1..CT-D9`):**
    applied 28 receiver placements (`hypothesis`, never `raw`), registered paired
    `91/92` and `136/137` in `inTransition` & `SHARED_BOUNDARY_STATES`, added
    human standing whip catches (`86→87`, `88→89`, `90→91`, `92→93`, Special
    `94→95`; first 11 medium-confidence throws enabled, 13 low-confidence gated)
    and stable-perch `136/137` (`Throw` `15720/15721` enabled; `Rack Em Up` /
    `Super Back Drop` held for post-clearance mesh review), added 9 `CT-D5`
    chained handoff overrides + unified `chainedCandidates` preflight (`81→161`,
    others `→159`), closed `102/103` for Singles, deferred cage `208/209` to
    Item 2, and preloaded `CT-D9` candidates (**537** Match Dev / **914** Singles).
  - **CPU AI Opt-In for Batch 3/4 Combat Moves (`CPU-D1..CPU-D8`, Strategy A):**
    lifted `cpuGroundPairs` freeze under Strategy A (`+0` startup preload files,
    `460 → 4,140` certified ground openers across 529 pairs), hardened
    `Mat.groundReversalFits` on `LOCATION.FLOOR`, classified Batch 3/4 + `91/92`
    + `136/137` in `perception.ts`, wired two-lock `cpuOptInHooks` across
    Production Singles / Match Dev Tool / 2P Sandbox, and enabled pad-only CPU
    `97/98` ground strikes (cap=2), certified `237–251` ground reversals,
    purposeful `56/57` pick-ups, and `159` run hurdles (`158` step-over & `153`
    roll-away deferred), re-baselining M10-08 at 55/55 pair determinism and 0 gaps.
- **Engine map.** [state-diagram.html](combat/state-diagram.html), rebuilt
  with `docs/combat/state-diagram/run_all.sh` (**214 states, 110 implemented,
  846 edges, 32 pairs**).
- **Interactive HFSM Editor (dev-only).** [HFSM-EDITOR.md](combat/HFSM-EDITOR.md):
  structured JSON HFSM model (`data/hfsm/wrestler-core.hfsm.json`), validator,
  deterministic runtime + `StateRegistry` bridge (`src/game/hfsm/`), dev Vite
  persistence (`tools/vite-hfsm-editor.mjs`), and visual editor (`?hfsm=1`).
- **Workflow.** Claude (Opus 5.5) produces Blender 5.0.1 evidence packets
  (`docs/animations/*-packet.md`) and specs, and runs TypeScript integration in
  Orca child worktrees; Codex (`gpt-6.2-sol`), Claude (`Opus 5.5`), or Gemini
  (`4 Neon` / `antigravity`) integrates one local commit per task, and the
  coordinator reviews, merges with `--no-ff`, rebuilds the state map, and
  verifies the merged gate.
- **Next.** Core 1v1 Singles combat (**Item 3**) and every playable 1v1 move
  type in `moves.xlsx` are complete (**110** implemented states). Pick up
  [Next work, in order](#next-work-in-order):
  - **Item 2A — Multi-Man / Tag / Triple-Threat / Handicap Rules** (3–4 active
    wrestlers in Production Match & Match Director, 4P CPU targeting, tag states
    `148/149/168/169`, partner back-hold options `127/128` & `129/130`,
    double-team `131–133` & the 5 remaining double-team move types);
  - **Item 2B — Championship / Survival Modes & Full Persistence S5** (quest
    progression, survival gauntlet, live unlockables like `arena:budokan`);
  - **Item 2C — Weapons / DQ / Cage (`208/209`, `194–206`) / Ladder (`170–189`)**;
  - Optional polish: **`ARENA-D7`** far-barricade / announce-table, **`STAGE-D8`**
    Royal Rumble aisle walls / walkway, **`RA-D13`** post-match loser roll, and
    gated `Rack Em Up` / remaining 4 low-confidence whip throws (`3162, 3242, 3252, 3392`;
    `58/59`, `60/61`, `102/103` remain deferred/closed pending source evidence).

Reviewed **2026-10-26** against the source, catalogs and test suite. Combined
Wave 4 + Wave 5 release integration status was updated **2026-12-09**. The
BLEND-D9-D3 slice, BH-D2 lock-up options and the test baseline were updated
**2026-12-12**.
This is the current implementation and next-step guide. The combat specs define
intended behavior; a rule appearing in a spec does not mean it is implemented.
Historical test counts and checkpoints remain in the decision log and placement
review, with their dates.

**Wave 4 + Wave 5 are integrated on
`chaotix610/coordinate-project-implementation`.** The branch fast-forwarded to
checkpoint `6c8484e5` after verification of merge `95fe2acb` (parents
`36cb30a9` and `e52fcdac`). The merge combines the Wave 4 Stage 2 19-bone AKI
Character Editor, Configuration Menus, and playable custom/edited wrestlers with the
Wave 5 Package K + BLEND-D9 combat runtime (`e52fcdac`, inheriting `main`
`6d934a0f` and reviewed Stage 1C save safeguards `fd7fc086`, `d2c6a4ab`,
`e47e8083`). Verified at **1,199/1,199 Vitest tests in 70 files**, **24/24
production Chromium/WebGL cases**, and **49/49 development combat Chromium/WebGL
cases**.
[Release integration checkpoint](combat/IMPLEMENTATION-DECISIONS.md#41-wave-4--wave-5-release-integration--2026-12-09) ·
[Wave 5 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#40-wave-5-package-k-and-blend-d9--2026-12-08) ·
[Wave 4 review](combat/IMPLEMENTATION-DECISIONS.md#39-wave-4-stage-1-independent-review--2026-11-29)

**BLEND-D9-D3 is integrated on
`chaotix610/Coordination-of-Continued-Combat-System-Implementation`
(2026-12-12).** The packet (`542283a3`) confirms the pin kick-out turns
`12270`/`12290`, adds `12280` at `−20.39025°`, and found that timed `68/69`
releases teleported the pinner 26–182 cm. `fb6184d8` rebases both members'
pelvis there. Verified at **1,212/1,212 Vitest tests in 70 files**, **24/24**
production and **49/49** development combat Chromium/WebGL cases.
[D9-D3 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#42-blend-d9-d3-pin-kick-out-turns-and-timed-mat-release-rebase--2026-12-12) ·
[Packet](animations/pin-kickout-turn-packet.md)

**BH-D2 is merged as `f80d18cf` (2026-12-12).** The "rear-corner whip" does not
exist. Back `C-Down` (`127/128`) restrains the opponent and back `C-Up`
(`129/130`) is a shoulder carry, both for a partner's attack, so both belong to
the multi-man rules ([packet](animations/back-hold-run-option-packet.md)). Front
`C-Up`, `C-Right`, and every option without an implemented route are now
ignored instead of ending Production Singles matches (`d7ddfd6d`). The front
`C-Up` throw-out and roll-in are identified
([packet](animations/rope-throw-roll-in-packet.md)) and in integration. The
gate is **1,236/1,236 Vitest tests in 70 files**, **24/24** production and
**49/49** development combat Chromium/WebGL cases.
[BH-D2 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#43-back-hold-options-and-bh-d2-lock-up-option-eligibility--2026-12-12)

**Front `C-Up` rope throw-out is merged as `77733c01` (2026-12-13).** From a
front lock-up with his back to the ropes, the attacker throws the defender out
of the ring (`11995/11996`). The roll-in (`11997/11998`) is built and becomes
reachable once floor lock-ups land. The gate is **1,270/1,270 Vitest tests in
70 files**, **24/24** production and **51/51** development combat
Chromium/WebGL cases. The floor lock-up slice was scoped and approved
([packet](animations/floor-lockup-packet.md)). It also fixes a live defect: any
floor grab currently ends Production Singles matches.
[RT checkpoint](combat/IMPLEMENTATION-DECISIONS.md#44-front-c-up-rope-throw-out-and-roll-in-and-floor-lock-up-scoping--2026-12-13)

**Style-4 corner flurry reversal (FX-D1), 2026-12-13.** Record 639
(`15460/15461`) interprets location code 5 as ring. The reversing wrestler
enters `48` and the receiver enters `24` at the reached corner. The
interpretation is marked `UNVERIFIED`.
[Packet](animations/flurry-t0-5-packet.md)

**Floor lock-ups and the flurry fix are merged as `b1b0136e` and `ea1e431f`
(2026-12-13).** A grab with both wrestlers on the floor now enters the normal
lock-up instead of ending Production Singles matches. The gate is
**1,299/1,299 Vitest tests in 70 files**, **24/24** production and **53/53**
development combat Chromium/WebGL cases.
- **Integrated:** [transition protection](combat/TRANSITION-PROTECTION-AUDIT.md),
  merged as `1f56d39f` ([§46](combat/IMPLEMENTATION-DECISIONS.md#46-transition-protection-integrated--2026-12-13)).
  Wrestlers getting up, rolling, returning to stance, in transit, or entering
  or leaving the ropes, corner or a stun recovery can no longer be attacked.
  The gate is now **1,338/1,338 Vitest**, **24/24** production and **54/54**
  development combat Chromium/WebGL.
- **Integrated:** [surface collision types](combat/SURFACE-COLLISION-SPEC.md),
  merged as `f607141a` and verified by the coordinator at **1,344/1,344
  Vitest**, **24/24** production and **54/54** development combat
  Chromium/WebGL ([§47](combat/IMPLEMENTATION-DECISIONS.md#47-surface-collision-types-integrated--2026-12-13)).
  - **Corner:** a whip into a ring corner now ends in the front-turnbuckle
    dazed loop.
  - **Ringside pieces:** they are `fixture`s; the wrestler leans back dazed.
  - **Data:** arenas can override pieces to `brick`.
  - **Brick outcome (SC-D3b):** an automatic health roll, merged as
    `02295031` (**1,345/1,345** Vitest).
- **Integrated:** the [mid-rope whip](animations/mid-rope-whip-packet.md)
  (MR-D1), merged as `05a8a56b` at **1,356/1,356 Vitest**, **24/24**
  production and **55/55** development combat Chromium/WebGL
  ([§48](combat/IMPLEMENTATION-DECISIONS.md#48-brick-health-roll-mid-rope-whip-and-the-test-of-strength-spec--2026-12-13)).
  - **Default:** `C-Down` from a rope lean throws straight across.
  - **Far-corner diagonal:** sends the opponent to that corner.
- **Integrated:** the [Test of Strength](combat/TEST-OF-STRENGTH-SPEC.md),
  a new VPG feature built from content No Mercy never plays. It is merged as
  `178353de` at **1,373/1,373 Vitest in 71 files**, **24/24** production and
  **56/56** development combat Chromium/WebGL
  ([§49](combat/IMPLEMENTATION-DECISIONS.md#49-test-of-strength-integrated-and-the-live-state-map-flags--2026-12-13)).
  - **Entry and struggle:** front `C-Right`, then a mash meter in the HUD.
  - **Finish:** a choice of two moves; the defender can win too.
  - **State map:** rebuilt with the six VPG-only states (1000–1005), with
    transition flags now read from the live engine.
- **New:** the engine's interactive [state map](combat/state-diagram.html).

[§45](combat/IMPLEMENTATION-DECISIONS.md#45-floor-lock-ups-flurry-code-5-and-the-transition-surface-and-state-map-specs--2026-12-13)

The Wave 3 baseline was **1,052 passing unit tests in 61 files** on 2026-11-29.
**Packages A, B, C, D, E, G, H (Increments 1 & 2),
I and J**, the **Skinned-Mesh Combat Renderer & AKI Man Austin-rig rebuild**,
**Local Multiplayer (P1–P4 Controllers, Workspace v3 / Controls v2)**, the
**Match Dev Tool (Austin vs. AKI Man in RAW is WAR)**, **CHAR-02 Normalized
Per-Model Hit Radii**, **Milestone 10 (CPU AI + M10-08 gate)**, **Match Director
(initial 1v1 singles rules)**, **DEV-06 render-only cross-clip pose blending**,
**Mat `groundDrag` (`12326–12355`) + `MATREC-D7` `submissionCrawl`**,
**Production Singles Mode (Exhibition & Single Play across all 23 skinned
wrestlers)**, **Multi-Stage Arena Alignment (`raw_is_war` `B2`, `royal_rumble`
`B2-RR`, `monday_nitro` `B2-NITRO` + leased custom arenas)**, and **Persistence
S5-alpha (Workspace v4 / `.vpg` Format v3 / `progress: 1`)** are complete. The
**Package F** development-Chromium target passed **43/43 real-input combat &
WebGL tests** on Wave 3, and the production suite passed **22/22 tests** (13
S1–S3 save/arena/image + 2 multiplayer ControlMapper/migration/backup + 4
Production Singles journeys + 3 S5-alpha Exhibition progress/retry/backup
journeys).
Covered combat flows include both reviewed
strike counters, front/back/mat-side-corner/apron lock-ups (`11905–11914`,
`11917–11928`), apron attempts (`11902/11903`), moves, defender-owned back &
apron reversals (`84/85`, `148/152`), `t9` front & corner reversals (`131/133 → 85`),
re-based break-offs (`11927 → 12559 → 11745`), front-only standing grab counters
(`107 → 108/109`, `11858/11859 → 48/51`) + rear-grab bypass, repeatable
recovery/two-phase `79` get-up, rollover `54/55`, ground setup `12168` +
4-approach `groundDrag` (`12326–12355` with `continueWith` loop & look-ahead
rope stop) + verified ground moves/submission escape, 4-approach manual pin
cover/kick-out/release, `C-Up` ring/apron/floor transits, apron `11745` 1D track
+ L-path corner continuation, floor slide-in `11853`, whipped floor wall crash
`21` (`12005 → 12004/12003` + type-4 stun), over-the-top falls `112`
(`12143/12144`), running-`L` `11850 → 11851` duck-around, Irish whip
`11/12 → 3 → 4` rebounds/counters (`25/26`), turnbuckle climbs `10` / perch
`12092` / top-rope & apron taunts (`233/234`) / dives (`256/271`), tree of woe
`62/63 → 52`, ringside/apron grapple `156/157` (slot `154`), skinned-mesh WebGL
alignment (`0.562 µm` max joint error, `0.394 µm` across `15020/15021 → 15022/15023`,
`0.143 µm` midpoint bone-length error) with render-only N=3 offset-decay
cross-clip pose blending (`Body.pose` gameplay-truth overlays), `0.01`-normalized
per-model hit radii across all 23 roster rigs, P1–P4 independent device routing,
pad-only M10 CPU AI (`Easy / Normal / Hard`, 110 passing 3600-update M10-08
replays), and authoritative 1v1 Match Director officiating (clock, 12-update
approach + `30/60/90` pin counts, shared 10/20 count-out, KO/time-limit/draw
arbitration, typed audio cues, and optional detached slot-`235` winner
presentation) in the B2-aligned RAW is WAR arena.
See [current work](#current-work-and-delegation) and
[decision log §36](combat/IMPLEMENTATION-DECISIONS.md#36-wave-3-production-singles-mode-multi-stage-alignment-and-persistence-s5-alpha--2026-11-29).
The [persistence roadmap](#persistence-roadmap) now has **S1–S4 and S5-alpha
implemented** (**Workspace v5 / Format v4 / `wrestlers: 1` / `progress: 1`** on
`DATABASE_VERSION = 2` with v1–v4 save and v1–v3 `.vpg` backward
compatibility): IndexedDB P1–P4 controls/audio/user arenas, recovery drafts,
local save management, imported texture images, created wrestlers, bundled
wrestler edits, Exhibition W-L-D & bounded
50-match history (with `runId`-idempotent non-blocking `Retry Saving`), `.vpg`
backup/restore and explicit Exit reminders.

## Read first

1. [Root README](../README.md): project layout, commands, menus and sandbox.
2. [HFSM blueprint](combat/HFSM-BLUEPRINT.md), especially §§2, 5–8 and **§10's
   build order**; then all five companion specs linked there. The interactive
   [state map](combat/state-diagram.html) shows every engine state by group,
   whether it is implemented, and its links (open it in a browser; rebuild with
   `docs/combat/state-diagram/run_all.sh`).
3. [Settled decisions](combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions)
   and [open questions](combat/IMPLEMENTATION-DECISIONS.md#4-questions-still-open).
   §§5–41 of that log are dated implementation/review checkpoints.
4. [Resource layout](resource-layout.md), [animation guide](animations/README.md)
   and [counter placement review](animations/strike-counter-placement-review.md).
5. [Save-system plan](settings/save-file-plan.md): agreed storage/backup
   behavior, application tasks S1–S5 and feature release gates.
   The [storage contract](settings/save-storage.md) records the implemented
   database v2 / workspace v5 / backup format v4 (`controls: 2`, `progress: 1`,
   `wrestlers: 1`) details and migration compatibility. See also
   [PERSISTENCE-S4-S5-SPEC.md](settings/PERSISTENCE-S4-S5-SPEC.md),
   [PRODUCTION-SINGLES-CONTRACT.md](combat/PRODUCTION-SINGLES-CONTRACT.md),
   [multi-stage-alignment-packet.md](animations/multi-stage-alignment-packet.md),
   [MULTIPLAYER-CONTROLS-CONTRACT.md](settings/MULTIPLAYER-CONTROLS-CONTRACT.md),
   [MATCH-DEV-TOOL-CONTRACT.md](combat/MATCH-DEV-TOOL-CONTRACT.md),
   [CHAR02-HIT-RADII-AUDIT.md](combat/CHAR02-HIT-RADII-AUDIT.md),
   [CPU-SPEC.md](combat/CPU-SPEC.md), [MATCH-DIRECTOR-SPEC.md](combat/MATCH-DIRECTOR-SPEC.md),
   and [continuity-and-mat-gaps-packet.md](animations/continuity-and-mat-gaps-packet.md).
6. [Agent implementation plan](IMPLEMENTATION-PLAN.md): work packages,
   Sol/Blender-enabled Opus assignments, dependencies and evidence gates.

Use the agreed VPG rules in the specs/decision log over the unchanged No Mercy
input prose in reference data. Ask about behavior that has no source or approved
stand-in. Keep `// UNVERIFIED: <owning spec section>` on approved stand-ins.
Authoritative initial 1v1 singles rules ([MATCH-DIRECTOR-SPEC.md](combat/MATCH-DIRECTOR-SPEC.md)),
Milestone 10 CPU AI ([CPU-SPEC.md](combat/CPU-SPEC.md)), Production Singles Mode
([PRODUCTION-SINGLES-CONTRACT.md](combat/PRODUCTION-SINGLES-CONTRACT.md)),
Persistence S4 + S5-alpha ([PERSISTENCE-S4-S5-SPEC.md](settings/PERSISTENCE-S4-S5-SPEC.md)),
the 19-bone AKI Character Editor + playable custom wrestlers, and Wave 5
Package K + BLEND-D9 were integrated on
`chaotix610/coordinate-project-implementation` and carried forward onto the
current branch ([Start here](#start-here-current-state-2026-12-13)).
Championship/Survival, full S5, and multi-man/tag/DQ/weapon rules remain future
specs.

## What runs

The app has data-driven menus, the **19-bone AKI Character Editor**
(`Settings → Character Editor`, modular look & attire customization, 30-pt
stat budget, moveset slot editor with live 3D preview, `.glb` export, and
Workspace v5 / Format v4 persistence), **Production Singles Mode** (`Multi Play
→ Exhibition` and `Single Play → Single Match` with all 23 skinned wrestlers
plus created custom wrestlers, lazy 3D preview, P1 Human / P2 CPU / Controller 2
/ CPU vs. CPU watch mode, all 9 visible bundled arenas across
`raw_is_war`/`royal_rumble`/`monday_nitro` plus saved custom arenas, full rules
UI, pause/rejoin/recovery, and persistent S5-alpha Exhibition W-L-D & match
history with non-blocking `Retry Saving`), Configuration Menus-styled P1–P4
control mapper, arena viewer/editor (with save, edit, and delete), Save Data
(with custom wrestler management, Exhibition summaries, and `.vpg` Format v4
backups), and menu/match audio. Arena Editor saves custom copies into the
selected browser save in development and production; recovery drafts remain
separate from playable records. Texture slots accept imported PNG/JPEG images,
re-encoded into the selected save's library; Save Data lists, imports and
deletes unused images. Settings hydrate before menus open. A second tab or
unavailable storage uses labeled temporary mode with export access. Development
launchers (`Match Dev Tool` and `Combat sandbox`) are compiled out of
production builds behind `import.meta.env.DEV`.

|Blueprint milestone|Current implementation|Remaining work|
|---|---|---|
|1 — Tick/input|Complete: fixed 30 Hz, PCG32 (with optional 63-bit stream selector), rotating/pairs-first turns, virtual input and HFSM ownership|Preserve determinism and the approved rerun stand-in|
|2 — Locomotion|Complete for ring states 1/2/48/3/4/5, focus, walls and push-out|Full outside/apron geometry, transits, climbing and dives belong to 9; style decoding remains a source gap|
|3 — Data|Complete reference adapters, moveset construction, numeric clip join and inspector|Known source holes remain explicit; migration off research exports is future work|
|4 — Strikes|Handlers, hit/reaction tables, guard, counter/kick-catch playback, automatic links and `0.01`-normalized per-model hit radii (`CHAR-02`) implemented; parry 180 plays into Austin Punch; approved 15021 and derived 15023 placements are in the catalog, and their real-clip 100/101 → 72/73 handoff passes headlessly and through automated real input in development Chromium/WebGL with skinned-mesh alignment verified (`0.394 µm` max joint error on `steve_austin.glb`, exact 36/23 core series match)|**Not complete:** other placeholders and the restricted target filter remain. The 15023 overlap is an accepted documented limitation, not an open approval|
|5 — Grappling/timers|80 → 81/82 → 85/86, numeric chooser, positioning/pick clocks, move endings, stun/get-up timers, front (`11905–11908`), back (`11909–11912`, 76 back moves at `[0,0,0.39]`), mat-side corner (`11913/11914` front, `11917–11920` back, 29 front flurry moves + `15706/15707`), and apron (`11921–11928`, attempts `11902/11903`, slots `145–152`) lock-ups, and Package E recovery (`49`, `50/51/52`, two-phase `79`). Package K adds front-corner `48/48` release and elevated picks. BLEND-D9 preserves endings at the paired boundary and fits synthetic lying poses.|Lock-up spins (`kinds 5/6/13`), unsupported back/corner/apron options, `153` roll entry and remaining positional variants stay explicit hooks|
|6 — Damage/Spirit|Health/max health/joints, damage log/formula, regeneration, bleeding/KO, Spirit/Special!, hurt locomotion/guard, ring/apron/top-rope taunts (27/28, kneel 12168, mock taunt, 233/234), and optional detached slot-`235` winner presentation in `MatchDirector`|Field-5 bleed Spirit bonus uses an approved UNVERIFIED stand-in; detached `235` is off by default in the Match Dev fixture|
|7 — Reversals|Lock-up rolls/probability (`type 1`/`8`), `nm-reversal-variants.csv` loader, `t9` front/corner swaps (including elevated picks and `131/133 →` new actor's slot `85`), immediate back (`84/85/162`) and apron (`148/152`) reversals, chained grapple links (`73–80`, `108–123`) with automatic giant rolls, standing `L` (`107`) → front-only paired grab counter (`108/109`, `11858/11859 → 48/51`), simultaneous-grab swap, running `R` (`6`, slot `208`), running `L` (`11850 → 11851`), Irish whip/corner counters (`11/12`, `25/26`), and state `21` type-3 wall-crash counter (`12004`); ground Spirit-only reversals live in the mat module|Carries (`89/90`), `dazedCounter` (`50/51/53`) and alternate block clips (`11879/11880`) remain explicit hooks|
|8 — Mat|Ground grapples `70/71` (`12168` setup + 4 Blender-verified Austin/Rock ground moves on-demand), 4-approach `groundDrag` (`12326–12355`, `C-Left` entry → `continueWith` loop → look-ahead rope stop & let-go returning to `70/71` kneel), 4-approach rollover `54/55` (`12358–12373`), 4-approach pinning `68/69` (`12256–12293` with `entry → hold → kick-out/release`), authoritative `MatchDirector` `refereeCount` + directed `74/75 → 48/49` release, immediate submission release `72/73`, `UNVERIFIED` `submissionCrawl = () => false` escape-mash stand-in, and approved M8 resolutions C1–C4 integrated and verified|**Not complete:** 142 unreviewed ground-grapple targets and `submissionCrawl` source movement (confirmed source gap) remain explicit hooks/stand-ins|
|9 — Ring positions|Increments 1–3 (H1, H2 & J) integrated and verified in Chromium: 6 `C-Up` ring/apron/floor transits (`110/111`, re-based via `AnimationPlayer.continueWith`), inward-facing `11745` 1D apron track (`265`, `±178`) + L-path corner continuation + floor walls, running slide-in (`155` → `11853`), whipped floor wall crashes (`21`, `12005 → 12004/12003` + type-4 stun), over-the-top falls (`112`, `12143/12144` ring → floor), running-`L` `11850 → 11851`, corners `23/24`, Irish whips `11/12 → 3 → 4` rebounds & first-rope/corner counters (`25/26`), turnbuckle climbs `10` / perch `12092` / climb-downs / dives / taunts (`233/234`), tree of woe `62/63 → 52`, apron lock-ups (`145–152`), and apron grapples `134/135` & `156/157` (slot `154`). Package K adds paired climbs `12099–12102`, live perch adoption and front corner whips `11991–11994`.|**Explicit remaining gaps:** apron grapple kinds `2/4/6` (and selectors for `3/5`), alternate whip clips and `11957`, states `22`, `58/59`, `60/61` and `89/90`, rear-corner and mid-rope whip starts, broader dive-hit reactions/auto-pins, and skirt corner pieces/step heights|
|10 — CPU|Complete (M10-01..M10-08): pad-only `ControlHooks`/`PadSource` multiplexer (`WriterCoordinator`), domain-separated per-index PCG32 streams, public `CpuPerception` & legality certificates, Easy/Normal/Hard policy table, all 110 full 3600-update M10-08 replays passing, enabled in Match Dev Tool and 2P full Sandbox preview|Multi-man/4P CPU targeting and roster-specific AI tendencies remain future scope|

The preview runs milestone 6's live condition and Spirit/Special! models (health
**255**, max health **255**, five joints at **50.0**, Spirit **50**, movement
style **0**), updating hurt locomotion/guard, KO/bleeding and ring taunts.
The combat sandbox renders **skinned 3D character meshes** in Babylon.js
(defaulting P1–P4 to `steve_austin.glb` with P1–P4 badges and a live 23-model
roster selector, including rebuilt Austin-rig `aki_man.glb`), driven by plain-TS
Form L local channels with skeleton-exact `0.01 m/unit` normalization,
render-only N=3 offset-decay cross-clip pose blending (`DEV-06`, with `0 µm`
root / `0°` yaw accuracy and snap/flip/override exemptions), key+fill PBR
lighting, `Body.pose`-truth `Debug skeleton` (off by default once loaded) /
`Hit bounds` / `Focus lines` toggles, and per-player skeleton fallback.
Gameplay hit bounds now use **`0.01`-normalized per-model hit radii**
(`CHAR-02`: `41.60 cm` pelvis, `5.00 cm` Neck, `17.25 cm` Austin vs. `18.75 cm`
AKI Man head; deterministic pause-and-commit live swaps in Sandbox; `legacy/
aki_man_2x.glb` excluded from runtime globs and kept test-only). Real input,
skinned-mesh alignment (`≤ 0.562 µm` in Chromium), hot-swap, reach calibration,
and fallback pass in the Wave 5 development Chromium/WebGL suite.

## Run and inspect

Use Node.js 22.12+ and the existing npm scripts from the repo root:

```sh
npm install
npm run dev
npm test
npm run typecheck
npm run build
npm run test:browser:combat
```

The dev server defaults to `http://localhost:8080`.
- Open the **Match Dev Tool** from the development root Main Menu or
  `http://localhost:8080/?match=1` (Austin vs. initially Idle AKI Man in
  B2-aligned RAW is WAR with authoritative `MatchDirector` singles officiating,
  HUD clock + `1/2/3` pin & count-out warnings, official bell/count/result audio
  cues, P1 Start pause with Opponent Control `Idle / Controller 2 / CPU` +
  `Easy / Normal / Hard` difficulty, independent `Sound Effects` & `Background
  Music`, `HUD`, camera presets & dev orbit, 4 debug overlays, 9 read-only `Dev
  Outputs` panels including Director & CPU diagnostics, `Reset match`, and
  confirmed `Exit`).
- Open the **Combat sandbox** development shortcut or
  `http://localhost:8080/?combat=1` (`?combat=1` takes precedence if both query
  flags are set; production builds ignore both). The sandbox defaults to
  4-wrestler Single-pad mode and also offers **Local multiplayer (2)** (with P2
  `Idle / Controller 2 / CPU` + `Difficulty` in full strike preview) and
  **Local multiplayer (4)** routed through `InputRouter`.
- **Settings → Controls** maps **P1–P4** independently with per-slot device
  assignment (P1 Keyboard & Mouse default; P2–P4 gamepad-only), isolated device
  capture, explicit disconnect rejoin, Standard Gamepad defaults, and per-slot
  JSON export.

- Input-only mode registers **0**. **Load ring locomotion** adds **1, 2, 3, 4,
  5, 48**. **Inspect combat data** loads the inspector and on-demand sample
  scrubber; it does not install the full combat system.
- **Load strike preview** uses The Rock, Steve Austin, Undertaker and Kane.
  Choose the Human pad:
  - **Standing / locomotion / ring positions:** tap/hold B strikes, R guards
    standing, L defends against grabs (107), B strikes running, R rolls/cartwheels
    while running in the ring area (6, slot 208), L performs the `11850 → 11851`
    running duck-around evade, and stick taunts play 27 (or 28 toward a corner,
    234 on the apron, 233 on the top rope; holding down 10 updates kneels via
    `12168`).
  - **Ring/apron/floor transits & climbs:** C-Up tap/hold drives the 6 ring ↔
    apron ↔ floor transits (`110/111`); the apron runs the inward-facing `11745`
    1D track (`±178`, `265`); running into the skirt from the floor slides into
    the ring (`155` → `11853`); running into a corner with Run held climbs (`10`)
    to the perch (`12092`) for climb-downs, top-rope taunts (`233`), or dives
    (`256–271`); and Irish whips (`11/12`) drive `3 → 4` rebounds and first-rope/
    corner counters (`25/26`) as well as tree of woe (`62/63 → 52`).
  - **Grapples, recovery & mat:** tap/hold A attempts grabs (`11892/11893`)
    into front (`11905–11908`), back (`11909–11912`), or mat-side corner
    (`11913/11914` front from state `23`/`24` code 7, `11917–11920` back from
    state `24` code 8) lock-ups with on-demand moves, immediate back reversals
    (`84/85/162`), `t9` front/corner reversals (`131/133 → 85`), and re-based
    break-offs; standing `L` (`107`) within its 5-update window counters front
    grabs into `108/109` (`11858/11859` → `48/51` with type-2 stun) while rear
    grabs bypass `108/109` into back lock-up; A+B during a grab follows the
    strike pipeline; ringside/apron grabs resolve `134/135` (kinds `1/3/5`) and
    `156/157` (slot `154`). Standing/lying recovery plays repeatable stun chains
    (`50/51/52`), lying (`49`), and two-phase `79` get-up. Near a lying opponent
    in state `49` (`<100` units, same area), A plays `12168` ground setup into
    verified Austin/Rock ground moves or 4-approach pins (`68/69` `entry → hold
    → kick-out/release`) and submissions (`72/73` with immediate release and
    `UNVERIFIED` `submissionCrawl = () => false` escape-mash stand-in); holding
    C-Left inside `70/71` runs 4-approach `groundDrag` (`12326–12355`, `continueWith`
    loop + look-ahead rope stop & let-go returning to `70/71` kneel); standing
    C-Left plays 4-approach rollovers (`54/55`).
- **Package K corner controls.** R breaks a front-corner lock-up directly into
  `48/48`. Confirmed elevated picks stage both climb halves in `81/82` before
  the move. A rear reversal can lead to a live perch with normal climb-down
  control. C-Down from a true front corner launches the opposite-corner whip
  or plays the resisted start if the defender wins the roll.
- **Ignored lock-up options (BH-D2).** Back `C-Down`/`C-Up`, front `C-Up`,
  `C-Right`, and rope-lean or back-corner `C-Down` are skipped before the pick
  priority. The hold continues and any move pressed with them wins.
- **Expected strict gaps.** `dazedCounter` (`50/51/53`), unreviewed
  ground/dive targets, deferred corner handling (`58/59`, `60/61`), untraced
  apron grapple kind `2` and non-standing cross-surface contacts, unassigned
  carry records (`158/335/727`), giant slot `159` (`17159`), and `153` roll
  entry still report explicit named gaps and pause the preview. Reset restarts
  the probe. Fixture alignment/playback in tests is never a production fallback.

The strike preview registers these **102 leaves**, verified by the live registry dump:

```text
0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 21, 22, 23, 24, 25, 26, 27, 28, 32, 34,
35, 36, 37, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60,
61, 62, 63, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 85,
86, 89, 90, 91, 92, 97, 98, 99, 100, 101, 104, 105, 106, 107, 108, 109, 110,
111, 112, 117, 121, 122, 123, 134, 135, 136, 137, 151, 152, 153, 155, 156,
157, 158, 159, 1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007
```

Registration does not imply every branch is complete: undirected `StrikePreview`
defaults to `null` for `refereeCount` (overridden by `MatchDirector` in directed
sessions), uses the approved `MATREC-D7` `submissionCrawl = () => false` stand-in,
wires `groundDragPlayback`, and leaves unverified positional/grapple variants
behind explicit gap reports. Unregistered leaves fail explicitly; the blueprint's
full state tree is a spec.

Ordinary strike eligibility remains the explicitly restricted set in
`strikeGeometry.ts`; newly registered recovery/grapple/positional states are not
implicitly added. Only an automatic linked strike gets its former receiver's
standing-stun 50/51 exception. Expanding this filter still requires the missing
posture rules.

## Where to change things

|Responsibility|Files|
|---|---|
|Virtual devices, P1–P4 routing and sampled words|`src/game/InputRouter.ts`, `src/game/VirtualController.ts`, `src/game/combat/input/`, `src/data/controls.ts`, `data/settings/{control-mappings,gamepad-control-mappings}.json`|
|Scheduling, HFSM and pair ownership|`src/game/combat/{fixedTick,Match,Wrestler,Engagement,stateRegistry,hooks}.ts`|
|Locomotion, bounds, location, samples|`src/game/combat/{locomotion,body,collision,geometry,location,animation}.ts`|
|Strike composition/execution|`src/game/combat/{strikeCombat,strikeInput,strikes,attackSelection,strikeGeometry,reactions,reactionRules,guard,guardRules,strikeCounters}.ts`|
|Shared paired playback/end dispatch|`src/game/combat/{pairedMoves,moveEndings}.ts`|
|Grapples, front lock-up and chooser|`src/game/combat/{grapples,grappleRules,frontLockup}.ts`; on-demand front clips in `src/data/combat/frontGrappleClips.ts`; audit-only `src/data/combat/grappleResources.ts`|
|Timers/recovery|`src/game/combat/{timerRules,countdown,combatTimers,recovery}.ts`|
|Damage, condition, Spirit and taunts|`src/game/combat/{damageRules,condition,spirit,taunts}.ts`|
|Reversals and running/grapple defenses|`src/game/combat/{reversalRules,reversals}.ts`, `src/data/combat/reversalVariants.ts`|
|Ground grapples, ground drag, pins, submissions and rollover|`src/game/combat/{matRules,mat,matSelectors}.ts`, `src/data/combat/matPlayback.ts` (`groundDragPlayback`, `directedMatReleasePlayback`), `tests/combat/{mat,groundDragData}.test.ts`; on-demand ground clips in `src/data/combat/groundGrappleClips.ts`|
|Ring transits, apron/floor, whips, climbs/dives, apron grapples|`src/game/combat/{positionPairs,turnbuckle}.ts`, `src/game/combat/{locomotion,location,geometry,taunts}.ts`; tests in `tests/combat/{ringTransit,ringPositions}.test.ts`|
|Milestone 10 CPU AI|`src/game/combat/cpu/{types,perception,actions,navigation,policy,controller,writers}.ts`, `src/game/combat/rng.ts`; tests in `tests/combat/{cpuPolicy,cpuIntegration}.test.ts`|
|Match Director (initial singles rules)|`src/game/combat/director/{types,rules,referee,countOut,MatchDirector}.ts`, `src/ui/combat/matchWinnerPresentation.ts`; tests in `tests/combat/matchDirector.test.ts`|
|Reference loading/normalization & Match Dev fixture|`src/data/combat/`; `hitRadii.ts` (`CombatModelResources` `0.01`-normalized cache), `matchDevFixture.ts` (Austin + `data/characters/aki_man.json`, `391` startup clips); `referenceExpectations.ts` is a test oracle only; preview preload list in `src/data/combat/strikeClips.ts`|
|Shared match bootstrap, Sandbox and Match Dev Tool UI|`src/ui/combat/{matchBootstrap,strikePreview,matchDevSession,matchDevInput,matchDevSnapshots,matchWinnerPresentation}.ts`, `src/ui/combat/{MatchDevPause,MatchParticipantHud,MatchDevOutputs}.vue`, `src/ui/{CombatSandbox,MatchDevTool}.vue`|
|Babylon visualization & DEV-06 blending|`src/renderer/{CombatDebugScene,CombatCharacterViews,CombatCharacterRig,MatchArenaScene,matchArenaPresets}.ts`, `src/data/combat/skeleton.ts`; `tests/renderer/{matchArenaScene,renderBlend}.test.ts`; character rig rebuild tool `tools/rebuild-character-on-austin-rig.mjs`|
|Audio ownership & official cues|`src/audio/menuAudio.ts` (token-scoped menu/match leases, independent SFX/BGM gains, impact cues & typed Director bell/count/result cues)|
|Arena persistence|`src/data/{arenas,arenaDraft,arenaStore}.ts`; Vite endpoint retained for explicit developer authoring only|
|Player saves and backups|`src/data/save/` types, schemas/validation, migrations, repository, coordinator, archive and runtime adapters; `src/ui/{SaveData,ExitSession}.vue`; [storage contract](settings/save-storage.md)|
|Imported texture images|`src/data/save/{images,imageCodec}.ts` (references, header checks, import processing, browser codec), `src/data/userImages.ts` (object URL leases), `src/renderer/{ArenaScene,ArenaLoader}.ts` texture resolver; editor slot import in `src/ui/ArenaEditor.vue`|

Keep engine code plain TypeScript, independent of Babylon, devices and CSVs.
Only `src/data/` imports the research inputs. States/slots stay numeric.
Each member runs CPU → input → state → regions in his own turn; pairs run actor
then receiver before solo players, anchored in the rotating order. Paired
playback uses the same `PairedMoves` instance across grapples/counters to retain
per-member tick guards; completion and linked-phase effects apply once.

## Next work, in order

Waves 1–5 (**Packages A–K**, **BLEND-D9**, **Skinned-Mesh Combat Renderer**,
**Local Multiplayer P1–P4**, **Match Dev Tool**, **CHAR-02 Normalized Hit
Radii**, **M10 CPU AI**, **Match Director**, **DEV-06 Render Blending**,
**Mat `groundDrag`**, **Production Singles Mode**, **Multi-Stage Arena
Alignment**, **Persistence S4 + S5-alpha**, **Configuration Menus**, and the
**19-bone AKI Character Editor + playable custom wrestlers**) are combined and
verified at merge `95fe2acb` (parents `36cb30a9` and `e52fcdac`). The verified
checkpoint `6c8484e5` was fast-forwarded onto
`chaotix610/coordinate-project-implementation`. See
[decision log §§25–41](combat/IMPLEMENTATION-DECISIONS.md#41-wave-4--wave-5-release-integration--2026-12-09)
and the [follow-up backlog](IMPLEMENTATION-PLAN.md#follow-up-backlog-post-aj-skinned-renderer-mp--match-dev-tool)
for the exact remaining scope.

Use **Codex gpt-6.2-sol** for regression gates, mode implementation and
TypeScript integration. Use an assigned Blender-enabled model for the remaining
animation evidence.

1. **Keep the combined Wave 4 + Wave 5 gate green.** Maintain the current
   counts in [validation](#validation-and-session-notes) (**2,029** Vitest
   tests across 92 files including 110 full 3,600-update M10-08 replays and
   529 directed roster certificates with 483 front / 529 rear running grapples
   and 4,186 ground openers, **24/24** production Chromium cases, and **105/105**
   development combat Chromium cases). Preserve strict missing-placement
   checks, zero forbidden `src/game/combat/` imports, zero
   `grappleResources.ts` production callers, zero `legacy/aki_man_2x.glb`
   runtime refs, and the lazy production entry graph.
2. **Championship / Survival Modes, Full S5 & Multi-Man Rules.**
   Specify and build Championship quest progression, Survival gauntlet, live
   unlockables (such as unlocking hidden `arena:budokan`), and multi-man/tag/
   triple-threat/handicap/cage/DQ/weapon rules.
3. **Remaining source-evidence slices & stage assets.** BLEND-D9-D3 is done
   ([§42](combat/IMPLEMENTATION-DECISIONS.md#42-blend-d9-d3-pin-kick-out-turns-and-timed-mat-release-rebase--2026-12-12)).
   The rear-corner whip is resolved: there is no whip from behind, and the
   back options are multi-man
   ([§43](combat/IMPLEMENTATION-DECISIONS.md#43-back-hold-options-and-bh-d2-lock-up-option-eligibility--2026-12-12)).
   The front `C-Up` throw-out is integrated
   ([§44](combat/IMPLEMENTATION-DECISIONS.md#44-front-c-up-rope-throw-out-and-roll-in-and-floor-lock-up-scoping--2026-12-13)).
   Floor lock-ups (FL-D1..D6) and the style-4 flurry reversal are integrated
   ([§45](combat/IMPLEMENTATION-DECISIONS.md#45-floor-lock-ups-flurry-code-5-and-the-transition-surface-and-state-map-specs--2026-12-13)).
   Transition protection (TP-D1..D3) is integrated
   ([§46](combat/IMPLEMENTATION-DECISIONS.md#46-transition-protection-integrated--2026-12-13)).
   Surface collision types (SC-D1..D4) are integrated
   ([§47](combat/IMPLEMENTATION-DECISIONS.md#47-surface-collision-types-integrated--2026-12-13)); the SC-D3b brick health
   roll is merged (`02295031`). The MR-D1 mid-rope whip
   ([packet](animations/mid-rope-whip-packet.md)) is merged (`05a8a56b`,
   [§48](combat/IMPLEMENTATION-DECISIONS.md#48-brick-health-roll-mid-rope-whip-and-the-test-of-strength-spec--2026-12-13)).
   The `11945–11950` chain into `15456–15459` is unused Test of Strength
   content that No Mercy never plays
   ([packet](animations/test-of-strength-packet.md)). The user asked for it as
   a new VPG feature: the [spec](combat/TEST-OF-STRENGTH-SPEC.md) (TS-D1..D6)
   is integrated (`178353de`,
   [§49](combat/IMPLEMENTATION-DECISIONS.md#49-test-of-strength-integrated-and-the-live-state-map-flags--2026-12-13)).
   **Item-3 integration (`2026-12-14`, [§50](combat/IMPLEMENTATION-DECISIONS.md#50-item-3-combat-slices-integrated-apron-grapple-34-post-crash-22-lock-up-spins--dazed-spin-151152-and-handling-carries-8990--2026-12-14)):**
   apron grapple kind `3/4` selectors (`AG-D1..D6`; kinds `2/5/6` closed as
   untraced/duplicates) and post crash `22` (`PC-D1..D6` Option A, amending
   SC-D4) are integrated (`53e26ec7`); lock-up spins (`kinds 5/6/13` via VPG
   `1006/1007`) and dazed spin (`151/152` stand-in) are integrated (`49525476`);
   and playable `89/90` carries (`188/190/206`) are integrated (`6874606f`),
   while `58/59` and `60/61` stay deferred pending source clips (`HS-D14`).
   **Item-3 Batch-2 integration (`2026-12-16`, [§51](combat/IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16)):**
   dazed counters (`50/51/53`) and protected state `104` rear-strike dodge
   (`11887`, `DC-D1..D10`) are integrated (`74911b24`); state `153` mat
   roll-away Stage A (`RA-D1..D7`, `RA-D9..D14`, superseding `MATREC-D8`,
   Stage B `RA-D8` and `RA-D13` deferred) is integrated (`cdc10d93`); and
   kick-catch `11888/11889` playback, `KC-D4(a)` family placements, and
   `record 856` → `slot 81` preloading (`KC-D1..D10`) are integrated (`7e44efc8`).
   **Item-3 Batch-3 integration (`2026-12-17`, [§52](combat/IMPLEMENTATION-DECISIONS.md#52-item-3-batch-3-combat-slices-integrated-ground-grapples-roster-7071-dive-reactions-457699--auto-pins-and-giant-159162--missing-placements--kc-d4--link-183--2026-12-17)):**
   80 ground-grapple roster placements + human widening + CPU freeze + `GG-D2/D3`
   rebases + `GG-D8` kneel lerp (`3aca580f`, merged `8b5a88d3`); dive
   reactions (`45/76/99`), deferred outcomes, `endsInPin` auto-pins, outside
   `264` no-pin & apron `271` reversal (`70e99491`, merged `026d080f`); and
   giant `159–162` fallbacks/rebases, `KC-D4` overrides (`15423/15451`), `31`
   missing placements, `30` same-take continuation rebases & link-`183`
   overrides (`453345aa`, merged `17e2a7a2`).
   **Item-3 Batch-4 integration (`2026-12-17`, [§53](combat/IMPLEMENTATION-DECISIONS.md#53-item-3-batch-4-combat-slices-integrated-continuation-seams--human-ground-reversals-cs-d1d10--q3-ground-strikes-9798-gs-d1d13-and-pick-up-5657--step-overhurdle-158159-ps-d1d15--2026-12-17)):**
   23 fitted non-same-take continuations, loop-wrap facing hold, standing hold
   release easing, updated kneel distances, 14 promoted human ground openers,
   and human on-demand ground reversals (`237–251`) with `§11 Q3` wall-fit
   check & `12157` rise (`fdd7abcb`, merged `f54c5747`); human ground strikes
   `97/98` (slots `209–216`), steered contact, lying (`12901–12906`) & sitting/
   all-fours reactions, `keepGetUp` floor, `79` get-up exits & pair push
   exemption (`e22b6e7b`, merged `7828c8fc`); and human fresh-R pick-up
   `56/57` (64-file tree + `shared_pick_up_pair` schema allow-list) & step-over
   `158` (`11979`) / running hurdle `159` (`11980` → `3`) (`8af3b529`, merged
   `48c730d5` / `31aedb82` on `main`).
   **Item-3 Batch-5 integration (`2026-12-17` / `2026-12-18`, [§54](combat/IMPLEMENTATION-DECISIONS.md#54-item-3-batch-5-combat-slices-integrated-stage-b-153-rope-roll-out-ra-d8-whip-catches-9192--chained-handoffs--perch-grabs-136137-ct-d1d9-and-cpu-ai-opt-in-for-batch-34-moves-cpu-d1d8--2026-12-18)):**
   Stage B `153` rope roll-out `RA-D8` (`12141/12142` → floor, `a5c0a348`,
   merged `683fe2ab`; `RA-D13` deferred); whip catches `91/92` (first 11
   medium-confidence throws + 28 placements), 9 `CT-D5` chained handoffs +
   general chain preflight, and stable-perch `136/137` (`Throw` `15720/15721`
   enabled, `102/103` closed, cage `208/209` deferred, `35d77a41`, merged
   `e46f3392`); and pad-only CPU AI opt-in `CPU-D1..CPU-D8` (Strategy A `+0`
   preload + floor `groundReversalFits` hardening + M10-08 re-baselining,
   `6060db76`, merged `fd60bb1f`).
   Core 1v1 Singles combat and every playable 1v1 move type in `moves.xlsx` are
   complete (**110** states; see [§55](combat/IMPLEMENTATION-DECISIONS.md#55-remaining-catalog-ground-moves-gm-d1gm-d10-and-running-grapple-moves-rg-d1rg-d11-50-cm-rg-d4-bound-integrated--2026-12-19)–[§57](combat/IMPLEMENTATION-DECISIONS.md#57-remaining-1v1-move-types-closed-out-movesxlsx-audit-slots-217-218-225-265270-272275-278-m1-d1m1-d15--md-d1md-d11--2026-12-19));
   continue with **Item 2** (Multi-Man / Tag / Triple-Threat / Handicap +
   double-team move types, Championship / Survival / full S5, Weapons / DQ /
   Cage / Ladder) or optional polish (`ARENA-D7`, `STAGE-D8` Royal Rumble aisle
   walls / walkway, `RA-D13`, and gated `Rack Em Up` / 4 remaining
   low-confidence whip throws).

Do not re-ask settled decisions: front diagonals use Up/Down priority; finisher
steal precedes **Run → L → C-Up → C-Right → A → B**; positioning gets six full
updates before **150/210/90** pick updates; missed grabs provisionally finish
through **48**. Front lock-up uses `[0, 0, 0.74]` m / 180° (`11905–11908`);
back lock-up uses `[0, 0, 0.70]` m / 0° (`11909–11912`) with re-based `+180°`
release and `[0, 0, 0.39]` m / 0° on the 76 lock-up-entry back moves; mat-side
corner lock-ups anchor the state-`23`/`24` receiver (`11913/11914` at
`[0, 0, 0.70]` / 180° front, `11917–11920` at `[0, 0, 0.38]` / 0° back, `{0,0}`
`walkDelta`); standing `107 → 108/109` (`11858/11859`) is front-only with
`max(0.62, sep - 0.03)` m / 180° contact-distance placement, blocker turn, and
`48/51` exit. On-demand grapple clips (`frontGrappleClips.ts`) load only the
selected route while `grappleResources.ts` stays audit-only. Stun/get-up
durations floor only the final expression, then clamp at zero; the special-move
−2 adjusts effective K only; Special! zeros stun types 2/4/5/7/10 while type 3
is 60. CSV `end_turn` applies the negated turn (`-end_turn`, `cc155344`). M8
conflict resolutions C1–C4 are settled (`<= 0` expiry, written submission
health formula at hold entry, ring-rope contact check, state `49`-only ground
target eligibility). Ring transits re-base step chains via
`AnimationPlayer.continueWith(...)` with `UNVERIFIED` `engineLocationCodes`;
apron movement uses inward-facing `11745` on the 1D track (`265`, `±178`);
running-`L` plays `11850 → 11851`. The 15021/15023 counter placement and its
recorded hold overlap remain an accepted compromise. CSV gameplay timing and
actual GLB motion remain the approved authorities. Full settled rules are in
[the decision log](combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions).

## Persistence roadmap

IndexedDB now stores global controls/audio/reminders and save-owned custom
arenas/recovery drafts/imported-image libraries, with image bytes shared by
SHA-256 across saves. `.vpg` downloads back up one selected save; restore
defaults to a new UUID and optionally applies global settings. Writes serialize
behind a lifetime Web Lock and an atomic revision check. Legacy settings migrate
once without overwriting newer database data. Failed writes remain visible;
temporary sessions and retry/export remain usable. The production save/reload/
clean-profile restore path, with and without imported textures, is verified in
Chromium. See the
[full plan](settings/save-file-plan.md) and [storage contract](settings/save-storage.md).

|Stage|When to do it|Release gate|
|---|---|---|
|S1 — Save foundation|Implemented and verified|Transactional repository, startup hydration, settings migration, ordered writes, tab ownership and visible failures|
|S2 — Arenas and backups|Implemented and verified in Chromium|Reactive user-arena catalog, production save/reload, staged atomic `.vpg` restore and Save Data/exit-reminder UI|
|S3 — Imported textures|Implemented and verified in Chromium|Actual image Blobs, stable references, deduplication, limits and clean-browser backup restore|
|S4 — Created wrestlers|Persistence and backup implemented in Wave 4 Stage 1C|Workspace v5 and `.vpg` Format v4 store created wrestlers, bundled edits and sparse movesets per save|
|S5 — Progress/unlockables|**S5-alpha implemented and verified in Chromium** (`progress: 1`); Full S5 deferred to Championship/Survival|Versioned Exhibition progress records, `runId`-idempotent commit & non-blocking `Retry Saving`, reload and clean-profile `.vpg` restore|

S1–S3 serve the existing settings and arena tools. Preserve the relative combat
build order while working through its source inputs; persistence does not
resolve or bypass missing combat rules. S3–S5 extend the same repository as
their features land, without introducing separate save mechanisms.

Backups include all image bytes in the selected save's library, including
unused images. An explicit in-game Exit action can offer a backup after local writes
complete; browser-tab closure cannot guarantee this prompt/download. Global
preferences live separately from save contents and can be applied optionally
on restore. Keep persistence APIs outside the deterministic combat engine.

## Data inventory and unresolved sources

|Resource|Current count or behavior|
|---|---|
|`data/combat/move-slots.json`, `moves.json`|v3 slots/move catalog; matching schemas in `data/schemas/`|
|`data/reference/no-mercy/_all-wrestlers.json`|64 profiles × 49 fields and 157 stored slots; costume indices cover 256 reference entries; replaces the missing minimized roster|
|Normalized reference tables|2,136 records; 2,875 masters; 3,145 move timing files|
|`data/combat/reference-setup.json`|13 fixed masters, 273 filled continuation-parent lookups, 8 empty continuation families and 53 explicit Chop 01 repairs; reference inputs unchanged|
|`data/animations/animations.json` plus `animation-file-map.json`|**4,035** total catalog entries (**903** `group: "shared"`, including `front-turnbuckle-lock-up-actor-11913`, 24 `groundDrag` clips `12326–12355`, `roll-away-dodge-11887`, kick-catch pair `11888/11889`, 27 `unnamed-*` dive outcome clips, 3 `unnamed-*` sitting/all-fours ground-reaction clips, 64 `shared_pick_up_pair` pick-up clips, and `unnamed-12141`/`unnamed-12142` Stage B roll-out clips), **592** explicit map entries; **130** files in `locomotionFiles`, **537** Match Dev startup clips (`+24` `groundDragFiles`), and **914** Singles startup union|
|11892/11893, 11902/11903|Embedded GLB IDs verified; ring attempts `11892/11893` (22/34, windows 13–14/20–21) and apron zero-lunge attempts `11902/11903` (26/34, windows 8–10/17–19); approved miss-to-48 fallback, marked UNVERIFIED|
|11905–11914, 11917–11928|Embedded GLB IDs verified (`shared_front_lockup`, `shared_package_i_pair`, `shared_package_j_pair`): front `11905–11908` `[0,0,0.74]/180°`, back `11909–11912` `[0,0,0.70]/0°` (re-based `+180°` release), front corner `11913/11914` `[0,0,0.70]/180°`, back corner `11917–11920` `[0,0,0.38]/0°` (`+180°` release), kind-8 apron `11921–11924` `[0,0,0.73]/180°`, kind-4 apron `11925–11928` `[0,0,0.85]/180°` (`11927` via `12559` → `11745`); all `likely` with `UNVERIFIED` timing|
|12168|Embedded GLB IDs verified (`going-down-on-one-knee-12168`); `nm-engine-animations.csv` `length_updates = 10` → 48 (used for kneel taunt and state `70` ground setup)|
|11858/11859, 11877–11882|Embedded GLB IDs verified (`11877=11878`, `11879=11880`, `11858=11881`, `11859=11882` byte-identical); `11878` plays provisionally for `107` (`UNVERIFIED`); `11858/11859` placed at floor `[0,0,0.62]/180°` (`hypothesis`, `shared_package_i_pair`) for front-only `108/109` → `48/51`|
|19 master-used receiver identity gaps|14793, 14903, 15014, 15019, 15076, 15096, 15099, 15102, 15114, 15127, 15247, 15257, 15286, 15292, 15295, 15311, 15334, 15338, 17524 (`16871` was resolved in Package H2 for `156/157`); **17524 also lacks timing**|
|Shared source coverage|**70** of the 393 engine CSV rows still need reconciliation (`323` mapped); the catalog has **834** shared clips, beyond that CSV's coverage|
|Counter & paired placements|All 20/20 preview counter receiver files placed (60 assignments, plus derived hold `15023`, user-approved compromise); Blender-verified `likely`/`hypothesis` placements added for front/back/corner lock-ups (`shared_front_lockup`, `shared_package_i_pair`), 76 back-grapple lock-up targets (`[0,0,0.39]/0°`), 5 back reversals (`84/85/162`), 29 front flurry targets + `15706/15707` + flurry/`15700` `t9` reversals, `11859`/`11882`, 4 Austin/Rock ground moves (`groundGrappleClips.ts`), 4-approach rollover/pin pairs (`shared_mat_pair`), and whip/corner/tree-of-woe/apron-grapple pairs (`shared_increment_2_pair`); zero `raw` fields on inferred placements|

Do not edit the temporary reference roster/CSVs. The approved adapter lookups
and repairs are explicit data, not runtime name guesses. Availability is keyed
by numeric slot; original packed capability positions are unknown. No-animation
masters 13090/13091 stay assigned in the data but unavailable to attacks.
M8 cross-spec conflicts C1–C4 are now settled ([decision log §27–§28](combat/IMPLEMENTATION-DECISIONS.md#27-package-e-recovery-integration-and-package-g-mat-source-packet--2026-11-27)):
`<= 0` expiry, written submission health formula at hold entry, ring-rope
contact check, and state `49`-only ground target eligibility. Remaining
unresolved conflicts include runtime end-flag meaning and incomplete engine
damage/chance tables. The dazed 500/200/300 row and type-7 quick-recovery
probability remain approved provisional decisions.

## Current work and delegation

**Floor lock-ups, flurry, transitions and surfaces (2026-12-13).** The worker
built floor lock-ups (`21047e28`, merged `b1b0136e`) and the flurry fix
(`3ba507ea`, merged `ea1e431f`). It is now integrating transition protection,
then surface collision types. The coordinator wrote the transition audit, the
surface spec with its Blender packet, and the state map.

**Front `C-Up` and floor lock-ups (2026-12-13).** The Codex worker built the
throw-out and roll-in (`b2977934`, then `93e6552e` restoring the normal
lying-entry roll), merged as `77733c01`. Its three full production runs each
timed out once in the count-out journey. The coordinator traced that to the
test's race with the CPU under load: one fresh run passed 24/24 on the
baseline build and one on the merged build. Floor lock-ups (FL-D1..D6) went
to the same worker.

**Lock-up options (2026-12-12).** Claude Opus 5.5 delivered the back-hold
option packet (`a62cb485`, `b732870b`) and the front `C-Up` rope packet
(`9e0b849a`, `6e0ca45f`). The user corrected the identities of back
`C-Down`/`C-Up` and front `C-Up` from game knowledge. A Codex gpt-6.2-sol Orca
worker in child worktree `bh-d2-lockup-options` integrated BH-D2 (`d7ddfd6d`,
merged as `f80d18cf`) and is building the front `C-Up` throw-out/roll-in
(RT-D1..D5).
[§43](combat/IMPLEMENTATION-DECISIONS.md#43-back-hold-options-and-bh-d2-lock-up-option-eligibility--2026-12-12)

**BLEND-D9-D3 (2026-12-12).** Claude Opus 5.5 delivered the Blender 5.0.1 and
runtime packet ([pin-kickout-turn-packet.md](animations/pin-kickout-turn-packet.md),
`542283a3`). The user approved D3-a/b/c. A Codex gpt-6.2-sol Orca worker
integrated `fb6184d8`: the `12280` turn `−20.39025°` and a committed-pose
pelvis rebase of both members in `Mat.advanceRelease` for `68/69` covers.
The rollover actor's upright snap into `12519` is a separate, unscheduled
posture question (packet §6).
[D9-D3 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#42-blend-d9-d3-pin-kick-out-turns-and-timed-mat-release-rebase--2026-12-12)

**Wave 4 + Wave 5 Release Integration (2026-12-09).** Two-parent merge
`95fe2acb` on `chaotix610/w5-project-integration` combines Wave 4 Stage 2
(`36cb30a9`) and Wave 5 (`e52fcdac`, including reviewed Stage 1C save
safeguards `fd7fc086`, `d2c6a4ab`, `e47e8083`), passing typecheck, **1,199/1,199
Vitest tests in 70 files**, the temporary-output Vite build/manifest audit,
**24/24 production Chromium/WebGL cases**, and **49/49 development combat
Chromium/WebGL cases**.
[Release integration checkpoint](combat/IMPLEMENTATION-DECISIONS.md#41-wave-4--wave-5-release-integration--2026-12-09)

**Wave 5 (2026-12-08).** Contract audits `edb57a5c` and `b63b38c9`, Blender
evidence `74257cf1`, Package K data and preflight `7bbba05d`, BLEND-D9 core
`337b659e` and Package K runtime/CPU certification `69822d72` are on
`chaotix610/w5-pkg-k-runtime`. The Stage 2D checkpoint closes the browser gate
for that branch. [Wave 5 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#40-wave-5-package-k-and-blend-d9--2026-12-08)

All eight packages (**A–H**) of the [implementation plan](IMPLEMENTATION-PLAN.md)
are complete and pushed on `chaotix610/continue-project-implementation`:

- **Package A & F (initial counter slice, 2026-10-26 – 2026-11-04):** user-approved
  `15021` / derived `15023` placement (`d3ddbbf5`), headless authored-discontinuity
  handoff gate ([§22](combat/IMPLEMENTATION-DECISIONS.md#22-counter-handoff-validation--2026-10-27)),
  Blender hold-overlap documentation ([§23](combat/IMPLEMENTATION-DECISIONS.md#23-blender-handoff-check--2026-10-27)),
  and initial Chromium/WebGL combat gate ([§24](combat/IMPLEMENTATION-DECISIONS.md#24-combat-browser-gate--2026-11-04)).
- **Packages B & C (2026-11-27, `f1155856`):** Blender 5.0.1
  [front lock-up source packet](animations/ordinary-grapple-source-packet.md) and
  audit-only `grappleResources.ts` closure with strict zero-production-caller
  guarantee ([§25](combat/IMPLEMENTATION-DECISIONS.md#25-package-c-closure-and-package-b-evidence-packet--2026-11-27)).
- **Package D (2026-11-27, `981ad5f2`):** front lock-up (`11905–11908`),
  on-demand `frontGrappleClips.ts`, and 4-test Chromium gate ([§26](combat/IMPLEMENTATION-DECISIONS.md#26-package-d-front-lock-up-integration-and-package-e-recovery-packet--2026-11-27)).
- **Package E (2026-11-27, `43f57724` / `cc155344`):**
  [recovery source packet](animations/recovery-source-packet.md), repeatable
  lying/stun/two-phase `79` get-up, CSV `end_turn` sign fix, and 6-test Chromium
  gate ([§27](combat/IMPLEMENTATION-DECISIONS.md#27-package-e-recovery-integration-and-package-g-mat-source-packet--2026-11-27)).
- **Package G (2026-11-27, `6761b1f5` / `51531602`):**
  [mat source packet](animations/mat-source-packet.md), `12168` ground setup,
  4-approach rollover `54/55` and pin `68/69` (`entry → hold → kick-out/release`),
  4 Blender-verified Austin/Rock ground moves on-demand (`groundGrappleClips.ts`),
  immediate submission release, M8 resolutions C1–C4, and 10-test Chromium gate
  ([§28](combat/IMPLEMENTATION-DECISIONS.md#28-package-g-mat-integration-and-package-h-increment-1-ring-positions-packet--2026-11-27)).
- **Package H Increment 1 (2026-11-27, `2bd92289` / `5d7f08db`):**
  [ring-positions Increment 1 packet](animations/ring-positions-packet.md),
  6 `C-Up` transits with `AnimationPlayer.continueWith(...)` re-basing and
  `UNVERIFIED` `engineLocationCodes`, inward-facing `11745` 1D apron track
  (`265`, `±178`), outside floor walls, running slide-in `11853`, running-`L`
  `11850 → 11851` duck-around, corners `23/24`, and 12-test Chromium gate
  ([§29](combat/IMPLEMENTATION-DECISIONS.md#29-package-h-increment-1-integration-and-increment-2-evidence-packet--2026-11-27)).
- **Package H Increment 2 (2026-11-27, `e3538be3` / `b8cb07e7`):**
  [ring-positions Increment 2 packet](animations/ring-positions-inc2-packet.md),
  apron grapples `134/135` (kinds `1/3/5`) & `156/157` (slot `154`, `16870/16871`),
  Irish whips `11/12` (`11981/11982 → 11983/11984` re-based into `11839` run),
  rope rebounds `11953–11956/11958`, whip corner counters `25/26` (`12055`,
  slot `207`), turnbuckle climbs `10` / perch `12092` / climb-downs / dives
  (`256–271`, including `t12=255` airborne descent) / taunts (`233/234`), tree
  of woe `62/63 → 52`, and 16-test Chromium gate
  ([§30](combat/IMPLEMENTATION-DECISIONS.md#30-package-h-increment-2-integration-and-full-ah-plan-completion--2026-11-27)).
- **Package I (2026-11-27, `efc311c3` / `ef7e92a8` / `74bfc00c`):**
  [contract audit](combat/PACKAGE-I-CONTRACT-AUDIT.md),
  [Blender 5.0.1 packet](animations/back-corner-counter-packet.md), back
  lock-up/release `11909–11912` (`[0,0,0.70]/0°`, re-based `+180°` release),
  76 back-grapple lock-up targets (`[0,0,0.39]/0°`), back reversals `84/85/162`,
  mat-side corner front (`11913/11914`, `[0,0,0.70]/180°`) and back
  (`11917–11920`, `[0,0,0.38]/0°`) lock-ups anchored to states `23/24`, 29
  ground-level front flurry moves + `15706/15707` + flurry/`15700` `t9`
  reversals (`131/133 →` new actor's slot `85`), front-only `107 → 108/109`
  (`11858/11859` contact-distance placement `max(0.62, sep - 0.03)` → `48/51`),
  and 20-test Chromium gate
  ([§31](combat/IMPLEMENTATION-DECISIONS.md#31-package-i-back-and-corner-lock-ups-and-108109-grab-counters--2026-11-27)).
- **Package J (2026-11-28, `b14f379c` / `39503591` / `2069995b`):**
  [contract audit](combat/PACKAGE-J-CONTRACT-AUDIT.md),
  [Blender 5.0.1 packet](animations/apron-lockup-m9-packet.md), `kind-8`
  (`11921–11924`, `[0,0,0.73]/180°`) and `kind-4` (`11925–11928`,
  `[0,0,0.85]/180°`, `11927` re-based via `12559` → `11745`) apron lock-ups,
  apron attempts `11902/11903`, 6 sandbox apron moves + 3 immediate `148/152`
  counters, `outsideSlot` exemption for `149–151`, empty Special! `147/151`
  fallback, state `21` whipped floor wall crash (`12005 → 12004/12003` + type-4
  stun), state `112` over-the-top falls (`12143/12144` ring → floor), apron
  corner L-path continuation with held-Run climb priority, and 25-test
  Chromium gate
  ([§32](combat/IMPLEMENTATION-DECISIONS.md#32-package-j-apron-lock-ups-145152-states-21112-and-apron-corners--2026-11-28)).
- **Skinned-Mesh Combat Renderer & AKI Man Rig Rebuild (2026-11-28, `33b6c706` / `dd1b0bd6` / `bafed57f` / `77ed6c1f`):**
  [23-model rig & architecture audit](combat/SKINNED-RENDERER-AUDIT.md),
  [Blender 5.0.1 + Babylon 9.30 retargeting & alignment packet](characters/skinned-renderer-rig-packet.md),
  reproducible Austin-rig rebuild of `assets/characters/models/aki_man.glb`
  (`4,115,648` bytes, `--neck-quad`, via `tools/rebuild-character-on-austin-rig.mjs`)
  with legacy `94,792`-byte hit-size fixture retained at
  `assets/characters/models/legacy/aki_man_2x.glb` (D2/D3), plain-TS Form L
  local-channel snapshots (`clips.ts` → `AnimationPlayer` → `Body`) with
  explicit snap vs continuous rebase handling, Babylon.js `CombatCharacterRig`
  (`0.01 m/unit` normalization wrapper, dynamic `B(j)` conjugation, `NONE`
  animation start & disposal, `alwaysSelectAsActiveMesh`, cached
  `AssetContainer` clones, Setup B key+fill lighting), P1–P4 badges, live
  roster model selector, `Debug skeleton` / `Hit bounds` / `Focus lines`
  toggles, per-player fallback, and **31-test Chromium/WebGL gate**
  ([§33](combat/IMPLEMENTATION-DECISIONS.md#33-skinned-mesh-combat-renderer-and-aki-man-rig-rebuild--2026-11-28)).
- **Match Dev Tool (Austin vs. AKI Man in RAW is WAR) & Local Multiplayer P1–P4 (2026-11-28, `6b342317` / `3ea6ae31` / `d60470a9` / `efbd2ef3` / `dbe4ea1a` / `086b892f`):**
  [Match Dev Tool contract](combat/MATCH-DEV-TOOL-CONTRACT.md),
  [Local Multiplayer contract](settings/MULTIPLAYER-CONTROLS-CONTRACT.md),
  [RAW is WAR Blender/Babylon alignment packet](animations/raw-arena-alignment-packet.md),
  `src/game/InputRouter.ts` (P1–P4 independent slots, Standard Gamepad preset,
  Workspace v3 / Format 2 controls v2 migration & backups, isolated
  `ControlMapper.vue`, explicit disconnect rejoin + release/center gating,
  `CombatSandbox` 2/4-player modes), restored `data/characters/aki_man.json`
  with donor Austin moveset (`367` startup clips), strict `bundledArenaById("raw")`
  loading + B2 split-wrapper `MatchArenaScene` (uniform `0.825314` skirt,
  `c0/c2` steps override, split lighting **D**, `-Z` hard cam + presets + dev
  orbit), token-scoped `menuAudio.ts` SFX/BGM lease, shared `matchBootstrap.ts`,
  `MatchDevTool.vue` (pause freeze, Opponent Control `Idle / Controller 2 / CPU
  disabled`, HUD, 9 read-only Dev Outputs panels, development `30/60/90`
  referee/result/gap handling, deterministic Reset, confirmed Exit), and
  **40/40 combat WebGL + 15/15 production Chromium gates**
  ([§34](combat/IMPLEMENTATION-DECISIONS.md#34-match-dev-tool-austin-vs-aki-man-in-raw-is-war-and-local-multiplayer-p1p4--2026-11-28)).
- **Wave 2: CHAR-02, M10 CPU AI, Match Director, DEV-06 Render Blending & Ground Drag (2026-11-28, `bbf1b9bd` / `1360584e` / `ecabe340` / `8e27c2cd` / `ff836048` / `768f4447` / `2a6d9701` / `e8f3412d` / `86b24b57`):**
  [CHAR02-HIT-RADII-AUDIT.md](combat/CHAR02-HIT-RADII-AUDIT.md),
  [CPU-SPEC.md](combat/CPU-SPEC.md),
  [MATCH-DIRECTOR-SPEC.md](combat/MATCH-DIRECTOR-SPEC.md),
  [continuity-and-mat-gaps-packet.md](animations/continuity-and-mat-gaps-packet.md),
  `0.01`-normalized per-model hit radii across all 23 roster rigs with shared
  `CombatModelResources` cache & deterministic live swaps (`legacy/aki_man_2x.glb`
  excluded from runtime globs), pure plain-TS `src/game/combat/cpu/*` &
  `src/game/combat/director/*` modules, 24 `groundDrag` catalog/file-map entries
  (`12326–12355`, narrow `shared_ground_drag_pair` schema exception, `391`
  startup clips) + `MATREC-D7` `submissionCrawl = () => false`, render-only N=3
  offset-decay cross-clip pose blending (`Body.pose` gameplay-truth overlays &
  `MatchArenaScene` tick/override isolation), official HUD clock/counts +
  `AudioLease` Director cues + detached slot-`235` winner presentation, all 110
  full 3600-update M10-08 replays passing, enabled `CPU` + `Difficulty` in Match
  Dev Tool & 2P Sandbox preview, and **902/902 Vitest + 43/43 combat WebGL +
  15/15 production Chromium gates**
  ([§35](combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28)).
- **Wave 3: Production Singles Mode, Multi-Stage Alignment & Persistence S5-alpha (2026-11-29, `d6609f76` / `0fdbf2d2` / `36e590de` / `98911542` / `a60f1ca7` / `82e6c4fd` / `033ae8f7` / `fa853888`):**
  [PRODUCTION-SINGLES-CONTRACT.md](combat/PRODUCTION-SINGLES-CONTRACT.md),
  [multi-stage-alignment-packet.md](animations/multi-stage-alignment-packet.md),
  [PERSISTENCE-S4-S5-SPEC.md](settings/PERSISTENCE-S4-S5-SPEC.md), Workspace v4 /
  `.vpg` Format v3 / `progress: 1` Exhibition W-L-D & 50-match history
  (`saves.recordMatchResult`, non-blocking `Retry Saving`, `SaveData.vue`
  summary), stage-keyed `B2`/`B2-RR`/`B2-NITRO` presets & stage-invariant
  `ceiling` + custom leased textures, 23-wrestler `singlesRoster` (574 startup
  clips, 529 directed CPU certificates) + lazy `MatchRosterPreview.vue`, shared
  generation-guarded 30 Hz `MatchSession` & mirror/dual-CPU bootstrap,
  `MatchSetup.vue` + `ProductionMatch.vue` (pause/rejoin/result/recovery),
  compile-time removal of `CombatSandbox` and `MatchDevTool` from production
  builds, custom arena deletion in `ArenaEditor.vue`, and **1,052/1,052 Vitest +
  22/22 production Chromium/WebGL + 43/43 dev combat WebGL gates**
  ([§36](combat/IMPLEMENTATION-DECISIONS.md#36-wave-3-production-singles-mode-multi-stage-alignment-and-persistence-s5-alpha--2026-11-29)).
- **Wave 4 Stages 1A and 1B (2026-11-29).** Stage 1A (`fcc0f46b`)
  applies the shared Retropix menu kit to Arena Viewer, Arena Editor,
  Controls and Save Data. Stage 1B (`51563191`) supplies the native 19-bone
  creator rig, Form L preview stage, modular GLB compiler and moveset slot
  editor. [Configuration Menus](ui/configuration-menus.md) ·
  [Wave 4 checkpoint](combat/IMPLEMENTATION-DECISIONS.md#37-wave-4-stages-1a-and-1b--2026-11-29)
- **Wave 4 Stage 1C (2026-11-29).** Workspace v5 and `.vpg` Format v4
  store created wrestlers and bundled edits. Stage 2 can read the active
  save’s records and load conversion and validation through `loadWrestlerTools()`.
  [Storage contract](settings/save-storage.md#wrestlers) ·
  [Stage 1C checkpoint](combat/IMPLEMENTATION-DECISIONS.md#38-wave-4-stage-1c-wrestler-persistence--2026-11-29)

## Validation and session notes

**Remaining 1v1 Move Types (`moves.xlsx` audit: `M1-D1..M1-D15` slots `217, 218, 225, 270` + `MD-D1..MD-D11` rope/apron/springboard dives `265–269, 272–275, 278`) under Orca Run `run_ffac29e809b9`, on `main`, 2026-12-19.**
- **Phase A audit & headless Blender 5.0.1 skinned-mesh packets:** Codex `gpt-6.2-sol` 14-slot contract audit (`b366b6b0`, merged `8e6c72b6`, [MISSING-1V1-MOVES-CONTRACT-AUDIT.md](combat/MISSING-1V1-MOVES-CONTRACT-AUDIT.md)); Gemini/`antigravity` part-1 packet & spec (`6e898b19`, merged `573caa0e`, [missing-1v1-part1-packet.md](animations/missing-1v1-part1-packet.md), [MISSING-1V1-PART1-SPEC.md](combat/MISSING-1V1-PART1-SPEC.md)) and dives packet & spec (`7fe246b8`, merged `10138319`, [missing-1v1-dives-packet.md](animations/missing-1v1-dives-packet.md), [MISSING-1V1-DIVES-SPEC.md](combat/MISSING-1V1-DIVES-SPEC.md)).
- **Phase B1 — Standing, Apron Kick & 2nd-Rope Moves (`M1-D1..M1-D15`):** Claude `Opus 5.5` commit `d08844f5` (merged `4e8bfe91`). Worker + coordinator gate: typecheck `0` errors, **1,997/1,997 Vitest in 91 files** (`529` Singles certificates `eeba7eba...` and `110` M10-08 replays `4fe3acbc...` byte-identical; `+0` startup preload: `537` Match Dev / `914` Singles), real state-`116` re-probe verified (`16813–16817`), static audit & temp Vite build clean (`293` JS chunks, `0` dev-tool chunks, `dist/` untouched), **101/101** dev combat Chromium (`0` retries).
- **Phase B2 — Rope, Apron & Springboard Dives (`MD-D1..MD-D11`):** Codex `gpt-6.2-sol` commit `6fafb3fb` (merged `166e184a`). Worker + coordinator gate: typecheck `0` errors, **2,029/2,029 Vitest in 92 files** (`529` Singles certificates `483` front / `529` rear / `4,186` ground openers SHA-256 `eeba7eba18a275d1956034ce39304e1aa6dae734512725a53c638c80562e242c` and `110` M10-08 replays **55/55 pair deterministic**, `396,000` updates, SHA-256 `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9` byte-identical; `+0` startup preload: `537` Match Dev / `914` Singles), static audit & temp Vite build clean (`293` JS chunks, `0` dev-tool chunks, `dist/` untouched), **105/105** dev combat Chromium & **24/24** production Chromium (`0` retries). Coordinator verified `typecheck` (0 errors) + `311/311` focused Vitest on merged `main`.
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states (110 implemented), 846 edges, 32 pairs**.

**1v1 Combat Polish (`WP-D1..WP-D9` whip-throw & perch-grab polish + `RGP-D1..RGP-D13` running-grapple promotions & CPU opt-in) under Orca Run `run_f042453815a7`, on `main`, 2026-12-19.**
- **Phase A audit & headless Blender 5.0.1 skinned-mesh packets:** Codex `gpt-6.2-sol` contract audit & CPU feasibility probe (`9bee0a9d`, merged `92cb8301`, [V1-POLISH-CPU-RG-AUDIT.md](combat/V1-POLISH-CPU-RG-AUDIT.md)); Claude `Opus 5.5` running-grapple promotion packet & spec (`d2625407`, merged `f1baa496`, [running-grapple-promotion-packet.md](animations/running-grapple-promotion-packet.md), [RUNNING-GRAPPLE-PROMOTION-SPEC.md](combat/RUNNING-GRAPPLE-PROMOTION-SPEC.md)); Claude `Opus 5.5` whip-throw & perch-grab polish packet & spec (`3187c0e0`, merged `305d76ef`, [whip-perch-polish-packet.md](animations/whip-perch-polish-packet.md), [WHIP-PERCH-POLISH-SPEC.md](combat/WHIP-PERCH-POLISH-SPEC.md)).
- **Phase B1 — Whip-Throw & Perch-Grab Polish (`WP-D1..WP-D9`):** Claude `Opus 5.5` commit `388f3d6a` (merged `e2af454c`). Worker + coordinator gate: typecheck `0` errors, **1,921/1,921 Vitest in 90 files** (`529` Singles certificates `4,186` openers `7c3a875f...` and `110` M10-08 replays `4fe3acbc...` byte-identical; `+0` startup preload: `537` Match Dev / `914` Singles), static audit & temp Vite build clean (`293` JS chunks, `0` dev-tool chunks, `dist/` untouched), **95/95** dev combat Chromium (`0` retries).
- **Phase B2 — Running-Grapple Promotions & CPU Opt-In (`RGP-D1..RGP-D13`):** Codex `gpt-6.2-sol` commit `aff89037` (merged `96bd2db7`). Worker + coordinator gate: typecheck `0` errors, **1,949/1,949 Vitest in 90 files** (`529` Singles certificates: `483` front / `529` rear running grapples, `4,186` ground openers, new SHA-256 `eeba7eba18a275d1956034ce39304e1aa6dae734512725a53c638c80562e242c`; `110` M10-08 replays **55/55 pair deterministic**, `396,000` updates, `0` gaps/stalls/NaNs/pending>9, SHA-256 `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9`; `+0` startup preload: `537` Match Dev / `914` Singles), static audit & temp Vite build clean (`293` JS chunks, `0` dev-tool chunks, `dist/` untouched), **98/98** dev combat Chromium & **24/24** production Chromium (`0` retries). Coordinator verified `typecheck` (0 errors) + `179/179` focused Vitest on merged `main`.
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states (102 implemented), 808 edges, 32 pairs**.

**Remaining Catalog Ground Moves (`GM-D1..GM-D10`) and Running Grapple Moves (`RG-D1..RG-D11`, 50 cm `RG-D4` bound) under Orca Run `run_61dad3957048`, on `main`, 2026-12-19.**
- **Phase A audit & headless Blender 5.0.1 packets:** Codex `gpt-6.2-sol` baseline gate & contract audit (`56f6bdaa`, merged `62f761af`, [RUNNING-GRAPPLE-GROUND-CONTRACT-AUDIT.md](combat/RUNNING-GRAPPLE-GROUND-CONTRACT-AUDIT.md)); Claude `Opus 5.5` running-grapple Blender packet & spec (`50fc746a`, merged `4bbf6569`, [running-grapple-packet.md](animations/running-grapple-packet.md), [RUNNING-GRAPPLE-SPEC.md](combat/RUNNING-GRAPPLE-SPEC.md)); Claude `Opus 5.5` remaining-ground-moves Blender packet & spec (`ce0dab1e`, merged `9ef7eed3`, [ground-moves-remaining-packet.md](animations/ground-moves-remaining-packet.md), [GROUND-MOVES-REMAINING-SPEC.md](combat/GROUND-MOVES-REMAINING-SPEC.md)).
- **Phase B1 — Remaining Catalog Ground Moves (`GM-D1..GM-D10`):** Claude `Opus 5.5` commit `aaf339d6` (merged `f4257da3`). Worker + coordinator gate: typecheck `0` errors, **1,850/1,850 Vitest in 89 files** (`529` Singles certificates `4,140 → 4,186` ground openers, Benoit `6 → 8`, SHA-256 `7c3a875f5d99e49a38332c1e6497dbb692b3331855996615c28aff3ce4037c4e`; `110` M10-08 replays **55/55 pair deterministic**, byte-identical `4fe3acbc...`; `+0` startup preload), static audit & temp Vite build clean (`0` dev-tool chunks, `dist/` untouched), **89/89** dev combat Chromium (`0` retries).
- **Phase B2 — Running Grapple Moves (`RG-D1..RG-D11`, 50 cm `RG-D4` snap bound):** Codex `gpt-6.2-sol` commit `cc808a5e` (merged `9811e74f`). Worker + coordinator gate: typecheck `0` errors, **1,899/1,899 Vitest in 90 files** (`529` Singles certificates unchanged at `4,186` / `7c3a875f...`; `110` M10-08 replays **55/55 pair deterministic**, byte-identical `4fe3acbc...`; `+0` startup preload: `537` Match Dev / `914` Singles union), static audit & temp Vite build clean (`293` JS chunks, `0` dev-tool chunks, `dist/` untouched), **94/94** dev combat Chromium & **24/24** production Chromium (`0` retries). Coordinator verified `typecheck` (0 errors) + `98/98` focused Vitest on merged `main`.
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states (102 implemented), 805 edges, 32 pairs**.

**Item-3 Batch-5 combat integration (Tasks C1–C3 under Orca Run `run_26245489d350`, on `main`), 2026-12-17 / 2026-12-18.**
- **Phase A audit, Blender packet & CPU probe:** Codex `gpt-6.2-sol` baseline gate & audit (`c9046aa7` → `112339a7`, [ITEM3-BATCH5-CONTRACT-AUDIT.md](combat/ITEM3-BATCH5-CONTRACT-AUDIT.md), 79/79 merged dev combat Chromium after `9cdeb604` key sync); Gemini `4 Neon` CPU Batch 3/4 opt-in probe & spec (`f3849f92` → `9789f617`, [CPU-BATCH34-OPTIN-SPEC.md](combat/CPU-BATCH34-OPTIN-SPEC.md)); Claude `Opus 5.5` + Codex `gpt-6.2-sol` headless Blender 5.0.1 packet & spec (`a64c19c2` → `f523bc2c`, [chained-counters-tb-packet.md](animations/chained-counters-tb-packet.md), [CHAINED-COUNTERS-TB-SPEC.md](combat/CHAINED-COUNTERS-TB-SPEC.md)).
- **Task C1 — Stage B `153` rope roll-out (`RA-D8`, `12141/12142` → floor; `RA-D13` deferred):** Gemini `4 Neon` commit `a5c0a348` (merged `683fe2ab`). Gate: typecheck `0` errors, **1,734/1,734 Vitest in 84 files** (529 certificates + 110 M10-08 replays byte-identical to `49f7c426...`), **80/80** dev combat Chromium.
- **Task C2 — Whip catches (`91/92`), chained handoffs (`CT-D5`) & perch grabs (`136/137`) (`CT-D1..CT-D9`):** Codex `gpt-6.2-sol` + Claude `Opus 5.5` commit `35d77a41` (merged `e46f3392`). Gate: typecheck `0` errors, **1,800/1,800 Vitest in 86 files** (529 certificates + 110 M10-08 replays byte-identical to `49f7c426...`, 102 leaves, 537 Match Dev / 914 Singles startup), **83/83** dev combat Chromium.
- **Task C3 — CPU AI opt-in for Batch 3/4 combat moves (`CPU-D1..CPU-D8`, Strategy A + floor `groundReversalFits` hardening):** Gemini `4 Neon` commit `6060db76` (merged `fd60bb1f`). Worker + coordinator gate: typecheck `0` errors, **1,809/1,809 Vitest in 86 files** (529 Singles certificates SHA-256 `b644dc5ed3f694fd0e29e5f4f775b4e4c4baa053d001cb240cebef7e9a52ae75`, 4,140 ground openers, `+0` startup preload delta; 110 M10-08 replays **55/55 pair deterministic**, 0 gaps/stalls/NaNs/pending>9, ordered aggregate SHA-256 `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9`), static invariants clean (`0` dev-tool chunks in `/tmp/vpg-b5-final-build` manifest, tracked `dist/` untouched), **87/87** dev combat & **24/24** production Chromium (incl. `saves.spec.ts` `9cdeb604` menu key sync).
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states (102 implemented), 804 edges, 32 pairs**.

**Item-3 Batch-4 combat integration (Tasks C1–C3 under Orca Run `run_88fe8c7c3f8b`, on `chaotix610/item3-batch4-integration`), 2026-12-17.**
- **Phase A packets & contract audit:** Codex `gpt-6.2-sol` contract audit (`f17e2412`, [ITEM3-BATCH4-CONTRACT-AUDIT.md](combat/ITEM3-BATCH4-CONTRACT-AUDIT.md)) + three headless Blender 5.0.1 evidence packets (`286287be`, `9a76e5b6`, `5f12a1c5`) merged cleanly on `main` at `83157bcf`.
- **Task C1 — Continuation seams & human ground reversals (`CS-D1..CS-D10 + §11 Q3`):** Codex `gpt-6.2-sol` commit `fdd7abcb` (merged `f54c5747`). Gate: typecheck `0` errors, **1,623/1,623 Vitest in 81 files** (`529` Singles certificates passing, `55/55` M10-08 replay pairs deterministic), **72/72** dev combat & **24/24** production Chromium.
- **Task C2 — Ground strikes (`97/98`, slots `209–216`, reactions `12901–12906`, `GS-D1..GS-D13`):** Claude `Opus 5.5` commit `e22b6e7b` (merged `7828c8fc`). Worker + coordinator gate: typecheck `0` errors, **1,697/1,697 Vitest in 82 files** (`529` Singles certificates and `110/110` M10-08 replays SHA-256 identical to `f54c5747`), **76/76** dev combat & **24/24** production Chromium.
- **Task C3 — Pick-Up (`56/57`) & Step-Over / Run Hurdle (`158/159`, `PS-D1..PS-D15`):** Gemini `4 Neon` (`antigravity`) commit `8af3b529` (merged `48c730d5`). Worker + coordinator gate: typecheck `0` errors, **1,717/1,717 Vitest in 84 files** (`529` Singles certificates green, all `110/110` M10-08 replays deterministic & unchanged), static invariants clean (`0` forbidden `src/game/combat/` imports, `0` `grappleResources`/`aki_man_2x` refs, `0` dev-tool chunks in `/tmp/vpg-b4-final-build` manifest, tracked `dist/` untouched), **79/79** dev combat & **24/24** production Chromium (4.5m against `/tmp/vpg-b4-final-build`).
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states (98 implemented), 793 edges, 32 pairs**.

**Item-3 Batch-3 combat integration (Tasks C1–C3 under Orca Run `run_5ab3ce390e2b`), 2026-12-17.**
- **Phase A packets & contract audit:** Codex `gpt-6.2-sol` contract audit (`757c2148`, [ITEM3-BATCH3-CONTRACT-AUDIT.md](combat/ITEM3-BATCH3-CONTRACT-AUDIT.md)) + three headless Blender 5.0.1 evidence packets (`8214918a`, `88d8629a`, `d8bfd134`) merged cleanly at `ff237de7`.
- **Task C1 — Ground Grapples Roster (`70/71`, `GG-D1..GG-D10`):** Codex `gpt-6.2-sol` commit `3aca580f` (merged `8b5a88d3`). Worker gate: typecheck `0` errors, **1,543/1,543 Vitest in 80 files** (`529` Singles certificates unchanged), **66/66** development & **24/24** production Chromium, `55/55` M10-08 replay pairs deterministic (`2` matching `ff237de7`, `108` diverging strictly in `70/71` positions and restored by baseline-mat control).
- **Task C2 — Dive reactions (`45/76/99`), outcomes & auto-pins (`DV-D1..DV-D12`):** Claude `Opus 5.5` commit `70e99491` (merged `026d080f`). Worker gate: typecheck `0` errors, **1,603/1,603 Vitest in 80 files** (`529` Singles certificates unchanged), `110/110` M10-08 replay SHA-256 hashes byte-identical to `8b5a88d3`, **67/67** development & **24/24** production Chromium.
- **Task C3 — Giant `159–162`, missing placements, `KC-D4`, `GP-D6` continuations & link-`183` (`GP-D1..GP-D8`):** Codex `gpt-6.2-sol` commit `453345aa` (merged `17e2a7a2`). Worker gate: typecheck `0` errors, **1,614/1,614 Vitest in 81 files** (`529` Singles certificates passing), `55/55` M10-08 replay pairs deterministic (`11` matching `026d080f`, `42` starting at `GP-D6` rebases, `2` at `GP-D5` CPU corner picks), **68/68** development combat (new `"giant fallback 159 plays"`) & **24/24** production Chromium.
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states (92 implemented), 773 edges, 32 pairs**.

**Item-3 Batch-2 combat integration (Tasks C1–C3 under Orca Run `run_2041c5985d5c`, following menu 2D D-pad fix `bc78bf9d`), 2026-12-16.**
- **Phase A packets & contract audit:** Codex `gpt-6.2-sol` contract audit (`74271dd3`, [ITEM3-BATCH2-CONTRACT-AUDIT.md](combat/ITEM3-BATCH2-CONTRACT-AUDIT.md)) + three headless Blender 5.0.1 evidence packets (`0eaf6c76`, `367dc361`, `f50e86cd`) merged cleanly at `55cd881a`.
- **Task C1 — Dazed counters (`50/51/53`) & State `104` (`DC-D1..D10`):** Codex commit `a4ddc46e` (merged `74911b24`). Worker gate: typecheck `0` errors, **1,500/1,500 Vitest in 79 files**, **63/63** development & **24/24** production Chromium, byte-identical 110 M10-08 replay & 529 Singles certificate hashes to `55cd881a`.
- **Task C2 — State `153` mat roll-away Stage A (`RA-D1..D7`, `RA-D9..D14`):** Codex commit `afb8a69e` (merged `cdc10d93`). Worker gate: typecheck `0` errors, **1,524/1,524 Vitest in 80 files**, **64/64** development & **24/24** production Chromium, byte-identical 110 M10-08 replay & 529 Singles certificate hashes to `74911b24`.
- **Task C3 — Kick-catch (`105/106 → 100/101`, `KC-D1..D10`) & `record 856 → slot 81` preload fix:** Codex implementation + Claude `Opus 5.5` review/verification commit `a24823ea` (merged `7e44efc8`). Worker gate: typecheck `0` errors, **1,532/1,532 Vitest in 80 files**, **65/65** development & **24/24** production Chromium, 529 Singles certificates green, and M10-08 replays (`86/110` identical to `cdc10d93`, `22` scripted-human runs diverging strictly at first `105/106` catch snap, `2` CPU-vs-CPU runs diverging at tick `2720` on `record 2061 → 183` `15417` placement; all 110 replay pairs identical).
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states (91 implemented), 766 edges, 32 pairs**.

**Spirit Meter HUD & Cyber-HUD Menus (`chaotix610/Spirit-Meter-HUD`), 2026-12-15.**
- Implemented the SVG Spirit Meter HUD from `docs/ui/spirit-meter-hud.md` across
  both `ProductionMatch.vue` and `MatchDevTool.vue`: pure rules module
  (`src/ui/combat/spiritMeterHud.ts`), compact 60%-scale SVG card with 29-level
  (`-10..19`) fluctuating bar, 2x CSS `Bungee` flashing `FINISHER` (red bg) /
  `DANGER` & `LOSING IT` (blue bg) states (`src/ui/combat/SpiritMeterCard.vue`),
  5-color non-repeating random palette, local `Press Start 2P` font
  (`src/ui/global.css`), controller badges (`1`–`4` or `C` for CPU), and
  4-corner layout (`1P/C` bottom-left, `2P/C` bottom-right, `3P/C` top-left,
  `4P/C` top-right) in `src/ui/combat/MatchParticipantHud.vue`.
- Added shared cyber-HUD dialog frame (`src/ui/combat/MatchHudDialogFrame.vue`)
  guided by `pause-menu.svg` (pause menus) and `hud-menus.svg` (`.match-dialog`
  result/loading/recovery/confirm dialogs and `.modal__box` in `MainMenu.vue`
  and `ControlMapper.vue`).
- Verified: `npm run typecheck` clean, **1,474/1,474 Vitest in 78 files**
  (including `tests/combat/spiritMeterHud.test.ts`), temporary Vite build
  clean (tracked `dist/` untouched), **7/7** `match-dev-tool.spec.ts` dev
  Chromium tests, and **6/6** `singles-match.spec.ts` +
  `multiplayer-controls.spec.ts` production Chromium tests (plus visual
  screenshot checks).

**Item-3 combat integration (Tasks 1–3 under Orca Run `run_d3ff291b959c`), 2026-12-14.**
- **Task 1 — Apron grapple 3/4 & Post crash 22 (`AG-D1..D6`, `PC-D1..D6`):**
  Codex worker commit `0ce8a9b6` (merged `53e26ec7`). Worker gate: typecheck
  clean, **1,401/1,401 Vitest in 75 files**, temporary Vite build, **59/59
  development** and **24/24 production** Chromium, 110 M10-08 & 529 Singles
  certificates green. Coordinator re-ran typecheck and 1,401/1,401 Vitest on `53e26ec7`.
- **Task 2 — Lock-up spins (`5/6/13`) & Dazed spin (`151/152`) (`SP-D1..D7`):**
  Codex worker commit `7803e2e9` (merged `49525476`). Worker gate: typecheck
  clean, **1,420/1,420 Vitest in 76 files**, temporary Vite build, **61/61
  development** and **24/24 production** Chromium, byte-identical 110 M10-08
  traces & 529 Singles certificates. Coordinator re-ran typecheck and
  1,420/1,420 Vitest on `49525476`.
- **Task 3 — Handling carries `89/90` (`188/190/206`, `HS-D1..D14`):**
  Claude Opus 5.5 worker commit `223cf2e0` (merged `6874606f`). Worker gate:
  typecheck clean, **1,465/1,465 Vitest in 77 files** (`carries.test.ts` 38
  tests), static audits clean, temporary Vite build (0 dev chunks), **62/62
  development** and **24/24 production** Chromium, byte-identical 110 M10-08
  replay & 529 Singles certificate hashes.
- **Evidence packets & audit (`run_d3ff291b959c`):** all four headless
  Blender 5.0.1 / contract audit docs merged prior (`696d12d9`, `003eefa3`,
  `8453dddd`, `d9acebef`).
- **State map:** rebuilt (`docs/combat/state-diagram/run_all.sh`): **214 states
  (90 implemented), 759 edges, 32 pairs**.
- **Final coordinator verification on `main`:** typecheck clean, **1,465/1,465
  Vitest in 77 files**, temporary Vite build (`/tmp/vpg-final-item3-build`),
  static invariants clean, tracked `dist/` untouched.

**TS Test of Strength, 2026-12-13**, worker commit `2cc16abd` (merged
`178353de`).
- **Worker gate:** typecheck; **1,373/1,373 Vitest in 71 files**; temporary
  build; **56/56 development** combat (one new real-input case) and **24/24
  production** Chromium, run sequentially.
- **Replays:** all 110 M10-08 traces and 529 certificates are identical to
  MR-D1.
- **Coordinator, on the merged tree:** `src/`, `tests/` and `data/` are
  identical to the worker's tree; typecheck clean and 1,373/1,373 Vitest.
- **State map:** rebuilt (212 states, 85 implemented, 749 links, 30 pairs).
  It renders in headless Chromium with no errors.

**MR-D1 mid-rope whip, 2026-12-13**, worker commit `405cd336` (merged
`05a8a56b`).
- **Worker gate:** typecheck; **1,356/1,356 Vitest in 70 files**; temporary
  build; **55/55 development** combat (one new real-input mid-rope case) and
  **24/24 production** Chromium, run sequentially.
- **Replays:** all 110 M10-08 traces and 529 certificates are identical to
  SC-D3b.
- **Merged tree:** `src/` and `tests/` are identical to the worker's tested
  tree. Coordinator re-run: typecheck clean and 1,356/1,356 Vitest.

**SC-D3b brick health roll, 2026-12-13**, worker commit `e4549bb8` (merged
`02295031`).
- **Worker gate:** typecheck; **1,345/1,345 Vitest in 70 files**; temporary
  build; **54/54 development** and **24/24 production** Chromium, run
  sequentially.
- **Replays:** all 110 M10-08 traces and 529 certificates are identical to
  SC.
- **Coordinator, on the merged tree:** typecheck clean and 1,345/1,345 Vitest.
  The `src/` is identical to the worker's tested tree; only docs changed since.

**Surface collision types (SC), 2026-12-13**, worker commit `c1dc7871`
(merged `f607141a`). The worker hit its usage limit during its own gate, so
the coordinator ran the whole gate on the merged tree:
- typecheck clean;
- **1,344/1,344 Vitest in 70 files** (2m18s);
- temporary Vite build (`/tmp/vpg-coord-sc-build`);
- **54/54 development combat** Chromium (9.7m) and **24/24 production**
  Chromium (5.1m), run sequentially with zero retries.

[§47](combat/IMPLEMENTATION-DECISIONS.md#47-surface-collision-types-integrated--2026-12-13)

**Transition protection (TP), 2026-12-13**, `6ecf962a` (merged `1f56d39f`).
Worker gate:
- typecheck clean; focused Vitest 505/505; **1,338/1,338 Vitest in 70 files**;
  temporary Vite build;
- **54/54 development** and **24/24 production** Chromium, run sequentially;
- static audit clean.

All 529 Singles certificates are byte-identical. All 110 M10-08 traces
changed, as expected now that the CPU no longer attacks protected phases, and
each candidate passes its deterministic rerun. One new legitimate count-out
appears. The coordinator re-ran typecheck and 190 focused tests after the
merge.
[Integration report](combat/transition-protection/integration-report.md) ·
[§46](combat/IMPLEMENTATION-DECISIONS.md#46-transition-protection-integrated--2026-12-13)

**Floor lock-ups (FL) and flurry (FX), 2026-12-13**, merged as `b1b0136e` / `ea1e431f`.
Worker gates:
- FL `21047e28`: typecheck, 1,292/1,292 Vitest, 110 M10-08 hashes
  identical, **53/53** development and **24/24** production Chromium, run
  sequentially.
- FX `3ba507ea`: **1,299/1,299 Vitest in 70 files**, 529 certificates and 110
  replay hashes identical, 53/53 development and 24/24 production Chromium.

The coordinator re-ran typecheck and the focused suites after each merge.
[§45](combat/IMPLEMENTATION-DECISIONS.md#45-floor-lock-ups-flurry-code-5-and-the-transition-surface-and-state-map-specs--2026-12-13)

**Front `C-Up` (RT), 2026-12-13**, merged as `77733c01`
(`b2977934` + `93e6552e`). Typecheck (`0` errors), **1,270/1,270 Vitest tests
in 70 files** (110 M10-08 traces hash-identical to `f80d18cf`, 529 Singles
certificates), temporary Vite build. On the merged tree the coordinator ran
**24/24 production** Chromium/WebGL cases (5.4m, from `/tmp/vpg-coord-rt-build`;
the pre-RT baseline was also 24/24) and **51/51 development combat** cases
(9.3m), both with zero retries. The worker's full production runs under
concurrent load timed out once each in the `leaveRing` count-out journey,
where the CPU catches P1 before the ropes. That is a known load-sensitive race
in the test.
[RT details](combat/IMPLEMENTATION-DECISIONS.md#44-front-c-up-rope-throw-out-and-roll-in-and-floor-lock-up-scoping--2026-12-13)

**BH-D2, 2026-12-12**, at `d7ddfd6d` (merged as `f80d18cf`). Typecheck
(`0` errors), **1,236/1,236 Vitest tests in 70 files** (`201.37s`, including
110 identical-trace M10-08 replays and 529 directed Singles certificates), a
temporary-output Vite 8.3.4 build (`/tmp/vpg-bhd2-build`, 9,558 modules, 292 JS
chunks, tracked `dist/` untouched), **49/49 development combat** and **24/24
production** Chromium/WebGL cases (zero retries/skips, Chromium rev 1254), and
the static audit all passed. After the merge, typecheck and 153 focused tests
passed again on `f80d18cf`.
[BH-D2 details](combat/IMPLEMENTATION-DECISIONS.md#43-back-hold-options-and-bh-d2-lock-up-option-eligibility--2026-12-12)

**BLEND-D9-D3, 2026-12-12**, at `fb6184d8` (packet `542283a3`). Typecheck
(`0` errors), **1,212/1,212 Vitest tests in 70 files** (`175.33s`, including
110 M10-08 replays and 529 directed Singles certificates), a temporary-output
Vite 8.3.4 build (`/tmp/vpg-d9d3-build`, 9,558 modules, 292 JS chunks, tracked
`dist/` untouched), **49/49 development combat** and **24/24 production**
Chromium/WebGL cases (production served from the temporary build with
`VPG_BUILD_DIR`, zero retries/skips, Chromium rev 1254 via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) all passed. The 64-case packet probe
measures 0.00 cm pelvis seams on every pin kick-out and rope break.
[D9-D3 details](combat/IMPLEMENTATION-DECISIONS.md#42-blend-d9-d3-pin-kick-out-turns-and-timed-mat-release-rebase--2026-12-12)

**Wave 4 + Wave 5 Release Integration, 2026-12-09**, at merge commit `95fe2acb`
(parents `36cb30a9` + `e52fcdac`, on `chaotix610/w5-project-integration`).
Typecheck (`0` errors), **1,199/1,199 Vitest tests in 70 files** (`109.75s`,
including 146/146 save tests, 110 M10-08 replays, and 529 directed Singles
certificates), the temporary-output Vite **8.3.4** production build
(`/tmp/vpg-w5-release-build`, `3.28s`, 9,537 modules, 292 JS chunks, 6 static
entry chunks totaling `1,172,216 B` disk / `228,248 B` gzip, zero dev/Babylon/
combat/roster/creator chunks in entry, tracked `dist/` untouched), **24/24
production Chromium/WebGL cases** (`4.5m`, served from `/tmp/vpg-w5-release-build`
on port 4179 with `VPG_BUILD_DIR`, covering all 22 Wave 3 cases +
`character-editor.spec.ts` + `wrestlers.spec.ts`), and **49/49 development
combat Chromium/WebGL cases** (`9.0m`, zero retries/skips) passed. Playwright
1.64.1 used installed Chromium **158.0.8127.18** (revision 1254) via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.
[Release integration details](combat/IMPLEMENTATION-DECISIONS.md#41-wave-4--wave-5-release-integration--2026-12-09)

**Wave 5 Stage 2D, 2026-12-08**, at runtime `69822d72` and browser test
commit `88845790`. Typecheck, **1,155 Vitest tests in 69
files**, the fresh temporary-output Vite build, **49/49 development
Chromium/WebGL cases** and **23/23 production Chromium cases** passed. The
production suite includes the 22 Wave 3 cases and the inherited wrestler
persistence case. Playwright 1.64.1 used installed Chromium **158.0.8127.18**
(revision 1254) through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` because revision
1248 was absent. [Exact build and browser evidence](combat/IMPLEMENTATION-DECISIONS.md#40-wave-5-package-k-and-blend-d9--2026-12-08)

**Wave 4 Stage 1 review fixes, 2026-11-29**, at `e47e8083`.
Typecheck, the temporary Vite build, 1,097 Vitest tests and 23 production
Chromium tests passed. [Review and validation](combat/IMPLEMENTATION-DECISIONS.md#39-wave-4-stage-1-independent-review--2026-11-29)

**Wave 4 Stage 1C, 2026-11-29**, at `d2c43455`.
Typecheck, the temporary Vite build, 1,092 Vitest tests in 66 files, 23
production Chromium tests, and two development combat browser smoke tests
passed. [Validation details](combat/IMPLEMENTATION-DECISIONS.md#38-wave-4-stage-1c-wrestler-persistence--2026-11-29)

**Wave 4 Stages 1A and 1B, 2026-11-29**, at `fcc0f46b`.
Typecheck and the temporary Vite build passed. Vitest passed 1,077 tests
across 65 files. Chromium 1254 passed all 22 production tests and all 43
development combat tests. The four updated menus passed desktop and phone
layout checks. [Validation details](combat/IMPLEMENTATION-DECISIONS.md#37-wave-4-stages-1a-and-1b--2026-11-29)

**Wave 3 baseline, 2026-11-29**, at `fa853888` (plus docs-only sync commit):
- Static invariants: passed (zero `@babylonjs/*`, Vue, DOM, `.csv`, `#data`, or
  IndexedDB/save imports in `src/game/`; zero production callers of
  `grappleResources.ts`; zero `legacy/aki_man_2x.glb` refs in `src/`; zero edits
  to `data/reference/*`, `assets/*`, `dist/`, `node_modules/`, or
  `src/game/combat/*`).
- `npm run typecheck`: passed (`vue-tsc --noEmit`, 0 errors).
- `npm test -- --maxWorkers=2`: **1,052 tests passed across 61 files** (`89.96s`,
  adding `progress.test.ts`, `singlesRoster.test.ts`, `singlesArena.test.ts`,
  `matchSession.test.ts`, `singlesSetup.test.ts`, and
  `productionMatchView.test.ts`), with tracked Vitest caches restored clean.
- Temporary-output production build & manifest audit (`npx vite build --outDir
  /tmp/vpg-w3-final-audit --emptyOutDir --manifest`): passed (`3.61s`), leaving
  tracked `dist/` untouched; **0** `CombatSandbox`/`MatchDevTool` chunks emitted;
  **0** Babylon/roster/match-runtime modules in the entry graph (`1,176,900 B`
  min / `238,246 B` gzip).
- Production Chromium/WebGL suite (`tests/browser/*.spec.ts` served from `/tmp`
  build, Chromium 1254): **22/22 passed** (`221.09s`, zero retries/skips; all
  15 existing S1–S3/multiplayer + 4 Production Singles + 3 S5-alpha progress
  journeys).
- `npm run test:browser:combat`: **43/43 Playwright Chromium/WebGL combat tests
  passed** (`523.22s`, zero retries/skips, Playwright 1.64.1, Chromium 1254).
  Physical gamepad hardware smoke testing remains manual.

**Historical baseline, 2026-11-28 (Wave 2)**, at `86b24b57` (`9d116af6`):
- Static invariants: passed (zero `@babylonjs/*`, Vue, DOM, `.csv`, or `#data`
  imports in `src/game/`; zero production callers of `grappleResources.ts`; zero
  `legacy/aki_man_2x.glb` refs in `src/` or build; zero edits to `data/reference/*`,
  `assets/*`, `dist/`, or `node_modules/`).
- `npm run typecheck`: passed (`vue-tsc --noEmit`, 0 errors).
- `npm test -- --maxWorkers=2`: **902 tests passed across 55 files** (adding
  `cpuPolicy.test.ts`, `cpuIntegration.test.ts` with all 110 full 3600-update
  M10-08 replays, `matchDirector.test.ts`, `groundDragData.test.ts`, and
  `renderBlend.test.ts` with 11 headless Babylon real-clip blending tests), with
  tracked Vitest caches restored clean.
- Temporary-output production build (`npx vite build --outDir /tmp/vpg-wave2-final-build --emptyOutDir`):
  passed (`3.86s`), leaving tracked `dist/` untouched.
- `npm run test:browser:combat`: **43/43 Playwright Chromium/WebGL combat tests
  passed** in one uninterrupted run (`8.4m`, Playwright 1.64.1, Chromium 1254;
  Form L alignment `1.86e-7 m` – `5.62e-7 m`; zero page/console/WebGL errors).
- Production Chromium persistence & multiplayer suite (`tests/browser/*.spec.ts`
  served from `/tmp/vpg-wave2-final-build`): **15/15 passed** (`1.2m`, tracked
  `dist/` untouched). Physical gamepad hardware smoke testing remains manual.

**Historical baseline, 2026-11-28 (Wave 1 — Match Dev Tool & Local Multiplayer)**, at `086b892f` (`9c299baa`):
- `npm test -- --maxWorkers=2`: **794 tests passed across 50 files** (adding
  `inputRouter.test.ts`, `matchDevFixture.test.ts`, `matchArenaScene.test.ts`,
  `matchAudio.test.ts`, `matchBootstrap.test.ts`, `matchDevSession.test.ts`,
  and `matchDevInput.test.ts`), with tracked Vitest cache restored after the run.
- `npm run typecheck`: passed (`vue-tsc --noEmit`).
- Temporary-output production build (`npx vite build --outDir /tmp/vpg-gramma-final-build --emptyOutDir`):
  passed, leaving tracked `dist/` untouched.
- `npm run test:browser:combat`: **40/40 Playwright Chromium/WebGL combat tests
  passed** in one uninterrupted run (`7.8m`, Playwright 1.64.1, Chromium 1254):
  all **25** Package A–J gameplay tests + **6** skinned-renderer WebGL tests +
  **3** multiplayer input tests (`tests/browser-combat/multiplayer-input.spec.ts`)
  + **6** Match Dev Tool acceptance tests (`tests/browser-combat/match-dev-tool.spec.ts`).
  Zero page/console/WebGL errors; zero production callers of `grappleResources.ts`;
  zero `@babylonjs/*` or `.csv` imports in `src/game/`.
- Production Chromium persistence & multiplayer suite (`tests/browser/*.spec.ts`):
  **15/15 passed** (`1.2m`, restoring `dist/` clean afterward): all **13** S1–S3
  save/arena/image tests + **2** new multiplayer ControlMapper/Workspace v3/
  Backup v2 tests (`tests/browser/multiplayer-controls.spec.ts`). Physical
  gamepad hardware smoke testing remains manual.

**Historical baseline, 2026-11-28 (Skinned-Mesh Renderer)**, at `77ed6c1f` (`910c58a7`):
- `npm test -- --maxWorkers=2`: **720 tests passed across 43 files** (including
  `rigAudit.test.ts` 26/26 and `skinnedRetarget.test.ts`), with tracked Vitest
  cache restored after the run.
- `npm run typecheck`: passed (`vue-tsc --noEmit`).
- Temporary-output production build (`npx vite build --outDir <temporary dir>
  --emptyOutDir`): passed, leaving tracked `dist/` untouched.
- `npm run test:browser:combat`: **31/31 Playwright Chromium/WebGL combat tests
  passed** (Playwright 1.64.1, Chromium revision 1254): all **25** Package A–J
  real-input combat scenarios plus **6** new skinned-renderer WebGL tests
  (`tests/browser-combat/skinned-renderer.spec.ts`) covering cached startup,
  4 independent skeletons, sub-micron joint alignment (**0.562 µm** max across
  all checkpoints, **0.394 µm** across `15020/15021 → 15022/15023`,
  **0.143 µm** max midpoint bone-length error at `alpha = 0.5`), live roster
  model hot-swap (`aki_man.glb`), overlay toggles, and per-player load-failure
  fallback. Zero page/console/WebGL errors; zero production callers of
  `grappleResources.ts`; zero `@babylonjs/*` imports in `src/game/`.
- NullEngine verification: **0.362 µm** max joint error on Austin and rebuilt
  AKI Man; **0.390 µm** max across the full 23-model roster sweep.
- The 13 production persistence/arena Chromium tests were not rerun (save/arena
  files were untouched).

**Historical baseline, 2026-11-28 (A–J)**, at `2069995b` (docs `2d4ddf71`):
- `npm test -- --maxWorkers=2`: **687 tests passed across 41 files** (including
  `packageJAudit.test.ts`, `apronLockupM9.test.ts`, `packageIAudit.test.ts`,
  `backCornerCounter.test.ts`, `ringTransit.test.ts`, and `ringPositions.test.ts`),
  with tracked Vitest cache restored after the run.
- `npm run typecheck`: passed (`vue-tsc --noEmit`).
- Temporary-output production build (`npx vite build --outDir <temporary dir>
  --emptyOutDir`): passed, leaving tracked `dist/` untouched.
- `npm run test:browser:combat`: **25/25 Playwright Chromium/WebGL combat tests
  passed** (Playwright 1.64.1, Chromium revision 1254) covering all 20 Package
  A–I scenarios plus ring↔apron lock-ups/moves (`145–151`)/immediate `148/152`
  counters/re-based releases (`11927 → 12559 → 11745`), state `21` whipped
  floor wall crash (`12004` stance vs `12003` type-4 stun), state `112`
  over-the-top falls (`12143/12144`), and SE apron corner L-path continuation
  with held-Run climb priority. Zero page/console errors, HTTP error responses,
  or failed requests; zero production callers of `grappleResources.ts`; zero
  `raw` fields on inferred placements; `animations.schema.json` validation
  passes.

**Historical baseline, 2026-11-27 (A–I)**, at `c4f69366` (code `74bfc00c`):
**631 tests passed across 39 files**, `npm run typecheck`, temporary Vite build,
and **20/20** Chromium 1254 combat tests.

**Historical baseline, 2026-11-27 (A–H)**, at `56fec645` (code `84d1a11f`):
**573 tests passed across 37 files**, `npm run typecheck`, temporary Vite build,
and **16/16** Chromium 1254 combat tests.

**Historical baseline, 2026-11-04**, at `04765075` plus the package-C/F
integration diff (unrelated pre-existing dirty files excluded): the Node
22.12.0 full run passed **438 tests in 35
files**; `npm run typecheck` passed; and Vite 8.3.4 built into
`/tmp/vpg-combat-integration-build`, leaving tracked `dist/` unchanged. The
hardened headless development Chromium test passed with Playwright 1.64.1 and
Chromium revision 1248. It always starts a fresh strict-port server and
validates renderer startup/WebGL2, real input, exact parry/counter/hold
transforms, one-time effects, strict missing-grab reporting, five screenshots,
and absence of page/console errors, HTTP error responses and failed requests.
Its browser artifacts and Vite cache use per-process operating-system temporary
paths. Generated Vitest cache residue was removed from the worktree after the
full run. The 13 production persistence/arena Chromium tests were not rerun.

**Historical baseline, 2026-10-27**, at `d3ddbbf5` plus the package-A test change:
`npm test -- --maxWorkers=2` passed **431 tests in 34 files**; `npm run
typecheck` passed; `npx vite build --outDir <temporary dir> --emptyOutDir`
passed, with the same 5.53 MB Babylon core chunk warning. The default worker
count can be OOM-killed on this machine; use `--maxWorkers=2`. The Chromium
suites were not rerun: their persistence/arena paths did not change, and they
do not cover combat. The 2026-10-26 runs below remain the browser baseline.

Runtime validation was rerun on **2026-10-26** for persistence S3, after S1–S2
and the earlier mat-test fix ([decision log §19](combat/IMPLEMENTATION-DECISIONS.md#19-mat-test-baseline-repair--2026-10-26)).
Combat source/data are unchanged by the save implementation; the arena renderer
gained only a texture-URL resolver. The later counter-placement second pass
([decision log §20](combat/IMPLEMENTATION-DECISIONS.md#20-counter-placement-second-pass--2026-10-26))
changed catalog data and tests only, with no engine source change.

- `npm test`: **427 passed across 34 files** on 2026-10-26: the original 367
  combat tests, 29 S1–S2 save tests, 29 S3 image tests (headers, import
  processing, library rules, sharing/deletion, quota, database upgrade, image
  backups) and 2 real-clip counter-placement cases from the second pass. The
  2026-10-27 count of 431 replaces the single 15021 rejection case with four
  approved-handoff headings plus a strict missing-placement rejection.
- Typecheck and production build: passed (`vue-tsc --noEmit`, then
  `vite build` into a temporary `--outDir` so the committed `dist/` stays
  unchanged; see the Git note below). No build optimization was attempted; the
  Babylon core chunk is about 5.53 MB before gzip, above the configured
  4000 kB warning threshold.
- Production Chromium checks: **13 passed**. The 9 S1–S2 checks cover real
  IndexedDB, tab ownership, temporary export, aborted writes, draft recovery,
  corrupt/cancelled import, restore rollback, mapped menu navigation and Exit.
  Image checks render an imported texture in WebGL after reload and after a
  clean-profile restore without the source file; verify orientation, metadata
  removal, downscaling, duplicates, invalid files and deletion rules; upgrade a
  real version 1 database; and measure a 64-image, 61 MiB backup (peak
  Chromium memory over two runs: export about +305 MiB, staged restore
  +190–197 MiB, commit +5–116 MiB).
- The installed `@playwright/test` 1.64.1 expects Chromium revision 1248, which
  was not in `~/.cache/ms-playwright`. These runs used the installed revision
  1234 through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=~/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
  `npx playwright install chromium` would fetch the expected one.
- Sandbox SSR smoke and the **79-leaf** preview registry check are verified
  against the current `StrikePreview` registry.
- Markdown links/anchors, fences and trailing whitespace are checked. Design
  equations and dated decision-log checkpoints §§5–33 are preserved; §33 is
  the 2026-11-28 Skinned-Mesh Combat Renderer & AKI Man rig rebuild checkpoint.
- Other browser engines (Firefox/WebKit) remain unverified; Chromium/WebGL
  skinned-mesh alignment is now verified (`31/31` combat browser tests).
  Arena/menu persistence checks have separate scope.

**Test-harness note:** a fresh wrestler (Health 255, Spirit 50, no damage)
entering 49 gets `B4 = 180 − 152.5 − 80 < 0`, so the get-up timer is **0** and
it moves to 79 on its first update. Tests that need a target to stay in 49
must hold it down explicitly, for example `timers.extendGetUp(target, n)`
right after `setState(target, 49)`. Without that, a test runs against a
wrestler who is already getting up.

Focused checks for implementation work:

```sh
npx vitest run tests/save
npx vitest run tests/save/images.test.ts tests/save/imageBackups.test.ts
npm run test:browser
npm run test:browser:combat
npx vitest run tests/combat/mat.test.ts tests/combat/counterEndings.test.ts
npx vitest run tests/combat/grappleRules.test.ts tests/combat/grapples.test.ts
npx vitest run tests/combat/backCornerCounter.test.ts tests/combat/packageIAudit.test.ts
npx vitest run tests/combat/apronLockupM9.test.ts tests/combat/packageJAudit.test.ts
npx vitest run tests/combat/animations.test.ts tests/combat/strikeClips.test.ts
npx vitest run tests/combat/recovery.test.ts tests/combat/timers.test.ts
npx vitest run tests/combat/ringTransit.test.ts tests/combat/ringPositions.test.ts
npx vitest run tests/combat/counterEndings.test.ts tests/combat/strikeCounters.test.ts
```

The supplied videos live at `/home/chris/Videos/counters-1a.mp4` and
`/home/chris/Videos/counters-1b.mp4`, outside the repo. Both were available and
reviewed for the 2026-10-26 counter-placement second pass. Future sessions
must check availability.
Blender review artifacts and scripts are repo-local files under
`docs/animations/strike-counter-placement-review/`; no open Blender session is
assumed, and the review `.blend` reflects the first pass only (`placements.json`
is authoritative). The 2026-10-26 pass used Blender 5.0.1 with MCP addon 1.8
(protocol 14). The MCP server expects protocol 15 and suggests
`uvx mcp-for-blender install-addon`; that update was not applied, and the
review's calls worked on protocol 14.

**Git:** the app root is a Git checkout (`main`, origin
`github.com/chaotix610/VirtualProGrappler-V2.0`). Work through the 15021/15023
approval and the delegation plan is committed (`d3ddbbf5`, 2026-10-26); check
`git status` and `git log` for later commits. The nested `VirtualProGrappler-V2/`
checkout mentioned in earlier notes is no longer present. `dist/` (about
6,150 files) is tracked, so `npm run build` / `npm run test:browser`
regenerate it. Restore it with `git checkout -- dist` (and remove new
untracked `dist/` files) unless the change is intended, or check the build
with `npx vite build --outDir <temporary dir> --emptyOutDir`.
`node_modules/` was tracked from the initial commit until **2026-11-30**,
when the user chose to untrack it (`git rm -r --cached node_modules`) and add
it to `.gitignore`. Run `npm install` after cloning. Vitest caches and the dev
server's `node_modules/.vite/deps/` no longer produce Git changes. Earlier
checkpoints that mention tracked `node_modules/` describe the repository
before that change.
