# Remaining ground moves: placements, hand-offs and Character Creator parity (`GM-D1..GM-D10`)

**Status: integrated (`GM-D1..GM-D10` approved and merged 2026-12-19, `aaf339d6` / `f4257da3`, Orca Run `run_61dad3957048`).** Evidence:
[remaining-ground-moves packet](../animations/ground-moves-remaining-packet.md). It was produced with headless Blender
5.0.1 and four read-only Vitest probes (engine and CPU, each before and after the contract applied in memory). It
includes `analysis.json` and five PNG contact sheets, and is reproducible with
`docs/animations/ground-moves-remaining-packet/scripts/run_all.sh`. Base: `edded9b8`.

This spec builds on:
- [GROUND-GRAPPLES-SPEC](GROUND-GRAPPLES-SPEC.md) (Batch 3: GG-D2 pelvis rebase, class placements);
- [CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC](CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md) (Batch 4: CS-D3
  turn undo, CS-D7 class distances, CS-D8 promotions, §11 Q1 per-move kneel distance, §11 Q3 wall fallback);
- [CPU-BATCH34-OPTIN-SPEC](CPU-BATCH34-OPTIN-SPEC.md) (Batch 5: certificates, M10-08, preload strategy A).

It covers the 71 `moves/ground/` receivers that are still `assumed` or `hypothesis`.

**Source status.**

- **Confirmed** (the runtime at `edded9b8`, read in code and measured by the probes):
  - **Human path.** A human ground grapple plays only if `strikePreview.reviewedGroundPlacement` finds a `likely`
    receiver row. `groundGrappleClips.reviewedPair` must also find `likely` rows, a matching `actorPath` and no
    `clipGap`. A hold whose continuation is not reviewed loads only its opener for a human ("Missing hold
    continuation"), and returns null for the CPU.
  - **Kneel and snap.** `Mat.alignKneel` kneels the attacker at `matRules.groundClassPlacement`. The paired move
    then starts at the receiver's catalog placement, and the attacker snaps by the difference.
  - **Hand-off.** For ground slots, `Mat.prepareHold` rebases the hold on the opener's drawn pelvis (GG-D2).
    `continueSameTake` undoes the opener's end turn only for edges listed in `pairedHandoffs`.
  - **Release.** `moveEndings.attackEnding` sends a release attacker to stance 48 unless the record has
    `noReturnToStance` or the attacker file is in `ACTOR_LYING_FILES`.
  - **Continuations.** `resolveMoveset` allocates a continuation only for masters in `continuationParents` or
    `emptyContinuationParents`.
  - **Slots 252–255.** These slots have no selector (nm-slot-map "Not Played").
- **Identified by the packet:** every placement and seam below, the 11 missing continuation parents, the shared
  authored frame of the reversal folder, the German suplex's lying finish and 3.31 m reach, and the CPU / M10-08 /
  preload outcomes.

## 1. Summary

| | Today | With GM-D1..GM-D6 |
|---|---|---|
| Rows `likely` / `hypothesis` / `assumed` (of 71) | 0 / 3 / 68 | **60 / 11 / 0** |
| Engine plays that reach their end (36 custom wrestlers + 4 bundled owners) | 0 | **35** (33 of 36 custom) |
| Singles: Armbar 01 part 2, Eye Gouge part 2, Release German Suplex | all three stopped | **Armbar 01 and RGS play**; Eye Gouge stays "Missing hold continuation" |
| CPU certificates (529 directed pairs) | 4,140 | **4,186** (Benoit 6 → 8) |
| 110 Austin / AKI Man M10-08 replays | `4fe3acbc…` | `4fe3acbc…` (unchanged) |
| Startup preload (Strategy A) | 914 files | 914 files (**+0**) |
| Source files changed | – | `animations.json`, `reference-setup.json`, `pairedHandoffs.ts`, `moveEndings.ts` (+ `mat.ts` if GM-D7 is approved) |

No change is needed in `mat.ts` (except GM-D7), `matRules.ts`, `groundGrappleClips.ts`, `strikePreview.ts` or
`matchBootstrap.ts`. The reviewed-placement gates, the class kneel, the GG-D2 rebase, the CS-D3 turn undo and the CPU
certification all work for the new rows as they are, for the 23 bundled Singles wrestlers and for Character Creator
movesets.

## 2. Decisions (awaiting approval)

### GM-D1 Write measured rows for the 71 receivers (60 `likely`, 11 `hypothesis`)

- **Recommended:** replace the `placement` of the 71 catalog rows listed in §5. The values are 0.01 m / 0.5°,
  `rotation_xyzw` to 6 dp, and no `raw`. Openers sit at the class distance or the nearest passing distance within
  ±0.20 m. Continuations sit at the GG-D2 continuity fit from their opener's proposed distance.
- **Evidence:**
  - The objective rules O1–O3, C1–C3, R1 and F1 are in packet §2.3. The opener results are in packet §3 and the
    continuations in packet §4.
  - With the rows (plus GM-D3 / GM-D4 / GM-D6), 35 of 40 engine plays reach their end (33 of 36 custom
    wrestlers). Start steps are
    3.6–26 cm and hold hand-off steps 1–32 cm (maximum joint).
  - Ten openers sit off class by 0.05–0.20 m. Their attacker snaps measure 17–25 cm at 0.15–0.20 m, the RNC 246
    precedent.
- **Alternatives:**
  - (b) **Class distance for every opener.** Ten units would stay `hypothesis`:
    - Dragon Sleeper, Eastern Stretch, Neck Wrench, Surfboard Stretch, Triangle Hold, Front Headlock 155, Goku-Raku
      Stretch, Recliner Pin and the German suplex fail O1, with 11.1–14.6 cm torso depth (mostly the shared
      head-grab opener);
    - Ne-han's loop fails C1 at 10.37 cm.
- **Open questions:**
  - Should the snap window shrink to ±0.10 m? Dragon Sleeper, Neck Wrench (1.20), Eastern Stretch, Front Headlock
    155, Goku-Raku (1.15) and Recliner Pin (1.25 vs 1.10) would turn `hypothesis`.
  - Should `matRules.groundClassPlacement` take a per-move distance (CS §11 Q1)? This removes the snaps, but the
    kneel starts before the move is chosen, so the choice would have to move ahead of the kneel.
- **Gate impact:**
  - `animations.json` only.
  - `tests/combat/catalog.test.ts` "uses the 80 ground receiver placements from the evidence packet" must accept
    `15740` as `likely`.

### GM-D2 The three Singles receivers

- **Recommended:**
  - **Armbar 01 part 2 `15740`:** `likely` at `[0.21, 0, 0.25] / -2.5°` (today's values). The opener `15738` stays
    at its reviewed 1.00 m. Armbar 02 (The Rock's reference 236, Character Creator) shares the row.
  - **Release German Suplex `16501`:** `likely` at `[0, 0, 1.50] / 0°`, with GM-D6 and GM-D7.
  - **Eye Gouge part 2 `15902`:** stays `hypothesis` at `[-0.01, 0, 1.02] / -0.5°`. Bradshaw and Bull Buchanan keep
    "Missing hold continuation" on 236 and 7 CPU ground openers.
- **Evidence:**
  - **Armbar 01:** loop limb contact 100 % of 24 samples, torso depth 1.28 cm, seams 7.34 / 6.39 cm, fit residual
    6.49 cm. Benoit 155 plays `(85, 86) → (72, 73) → (48, 49)`.
  - **German suplex:** depth 14.57 cm at the class 1.40 m; 8.02 cm at 1.50 m with 75 % limb contact. Benoit 158
    plays to `(49, 49)`.
  - **Eye Gouge:** the loop is at 11.78 cm torso depth at the reviewed 1.00 m. Over the window 0.80–1.20 m it
    measures 10.95–14.18 cm. The loop passes from 1.25 m (CS packet: 9.2 cm), but the opener drops to 58.3 % limb contact there.
  - **Packet anomaly:** the reviewed opener `15900` itself measures 14.12 cm at 1.00 m.
- **Alternatives (Eye Gouge):**
  - (b) **Promote under a pair tolerance.** A continuation may not interpenetrate more than its reviewed opener at
    the same distance (11.78 ≤ 14.12 cm). This gives Bradshaw and Bull Buchanan 8 ground openers each; the expected
    certificate total is 4,232 (not run).
  - (c) **Move opener and loop to 1.25 m.** Opener `15900` moves to 1.25 m and the loop to `[-0.01, 0, 1.27]`. The
    snap is 0.25 m (O2 fails) and the opener fails O1 (58.3 %).
- **Open questions:**
  - Approve (b)? It is the only decision in this spec that would relax a measured rule.
  - Should the reviewed `15900` be re-reviewed under the current O1?
- **Gate impact:**
  - CPU 4,186 as recommended (4,232 with (b)).
  - `catalog.test.ts` CS rows "applies every proposed row" must take `16501` at `[0, 0, 1.50]` `likely`.
  - CPU-D4 "preflights reviewed ground pairs" must expect `[15737, 15738, 15739, 15740]` for Armbar 01.
  - `singlesRoster.test.ts:352` Benoit 6 → 8.

### GM-D3 Register Ultimate Punching for the end-turn undo

- **Recommended:** add `[15881, new Map([[15879, null]])]` to `fittedContinuationParents` (catalog placement, CS-D3
  undo of the opener's -146.6° actor end turn).
- **Evidence:**
  - With the turn undone, the loop starts 5.39 / 2.90 cm from the opener's last pose. Contact is 100 %, depth
    7.37 cm.
  - The probe turns the attacker 0° at the hand-off and at the release.
  - The loop's own -146.6° end turn is not applied at wraps (CS-D3 removed the wrap step) or at the release.
  - Only edge needed: every other population opener has a 0° end turn. Armbar 02 → `15740`, Venis → `15872` and
    RNC / Delay → `15988` share their rows within 2.49 cm, so no per-edge placement overrides are needed.
- **Alternatives:** (b) a fitted row in the turned frame (the receiver row would rotate 146.6°, and the attacker would
  face away from the defender during the hold).
- **Open questions:** none.
- **Gate impact:** `tests/combat/mat.test.ts:1770` counts 24 fitted edges (23 today).

### GM-D4 Allocate continuations for 11 played hold masters

- **Recommended:** append 11540, 11550, 11610, 11620, 11640, 11650, 11700, 11740, 11750, 16660 and 16670 to
  `data/combat/reference-setup.json` `continuationParents` (273 → 284).
- **Evidence:**
  - The Character Creator offers these unused masters in 155–158 / 236–244 (`movesetEditor.eligibleMastersForSlot`).
  - Without an allocated continuation `attackEnding` throws `ContinuationResolutionError`, and the move stops with
    "Missing ground move" even with `likely` rows. This was measured on RNC / Delay 11700 before the parent was
    added.
  - No bundled or reference moveset stores these masters, so the resolved movesets of the 23 Singles wrestlers and
    the 64 reference wrestlers are unchanged (M10-08 digest unchanged).
- **Alternatives:** (b) hide hold masters without a parent from the editor (`movesetEditor.ts`).
- **Open questions:** the reversal-folder masters 12100 / 12120 and the unreachable reversal 566 are left out, since
  nothing selects them.
- **Gate impact:** `tests/combat/movesets.test.ts:22` expects 284.

### GM-D5 Reversal folder (slots 252–255): measured `hypothesis` rows, no runtime change

- **Recommended:** write the 7 rows at identity `[0, 0, 0] / 0` as `hypothesis` (the continuation rows at their fit;
  §5), and add no selector.
- **Evidence:**
  - The clips share one authored frame: Triangle Hold reproduces Armbar's frame 0 with the roles swapped
    (3.63 / 3.72 cm), and Ebi reproduces Rear Naked Choke's (0.00 cm).
  - Identity contact fails O1: Armbar 58.3 %, Triangle 33.3 % (bodies separate mid-move), RNC 14.6 cm, Ebi 12.3 cm.
  - Their start poses are 20–48 cm from the kneel. They need a seated-tangle entry that the match code does not
    have (nm-slot-map: no selector).
- **Alternatives:**
  - (b) **Keep the rows `assumed`.** This keeps `raw`, which conflicts with the zero-`raw` rule.
  - (c) **Promote at the nearest passing grid point** (Armbar `[0, 0, 0.10]`, RNC `-10°`). This contradicts the
    shared-frame evidence.
- **Open questions:** should the editor stop offering slots 252–255 (one candidate each, stored by all 64 reference
  wrestlers)? Assigning them has no effect in a match.
- **Gate impact:** none (unreachable).

### GM-D6 The German suplex attacker lands lying

- **Recommended:** add `16500` to `ACTOR_LYING_FILES` in `src/game/combat/moveEndings.ts`. This is the exact edit in
  `proposed_data.source_edits`.
- **Evidence:**
  - The attacker ends with code 20 (state 49), 2.86 cm from the face-up loop and 54.7 cm from stance.
  - With the edit the probe ends in `(49, 49)` with a 15.75 cm attacker step.
- **Alternatives:** (b) today's forced stance (a 55 cm pose jump); (c) set `noReturnToStance` on record 1550 (data
  edit of a reference record).
- **Open questions:** none.
- **Gate impact:** none beyond a new unit test (§7).

### GM-D7 Wall fit for long ground openers

- **Recommended:**
  - **Gate.** Reuse `Mat.groundReversalFits` (generalised to any paired `AttackMove`) before a Special-slot ground
    opener (155–158) starts.
  - **Fallback.** When the special does not fit, play the class base slot (236 / 238 / 240 / 242) of the same
    moveset, as CS §11 Q3 does for reversals. Base-slot openers play as today.
- **Evidence:**
  - The German suplex reaches 3.31 m from the defender's start pelvis and the Russian Neck Drop 3.27 m; every other
    unit stays within 1.90 m. The half ring is 2.30 m.
  - From the probe's start about 1.2 m off centre, the German suplex crosses a rope plane by 1.27 cm.
  - UNVERIFIED in the engine: the gate is not in the contract.
- **Alternatives:**
  - (b) **No gate.** The suplex clips through the ropes near them; the measured case is 1.27 cm.
  - (c) **Gate every ground opener** and report "Missing ground move" when it does not fit.
- **Open questions:**
  - Should the fallback also cover base slots? A Character Creator wrestler can put the German suplex in 242.
  - Is a 1.27 cm crossing acceptable without a gate?
- **Gate impact:**
  - CPU certificates are static (unchanged).
  - M10-08 is unchanged: Austin's moveset has no long opener.
  - New `mat.test.ts` cases (§7).

### GM-D8 Keep Sleeper Hold and Russian Neck Drop `hypothesis`

- **Recommended:** write the measured `hypothesis` rows with no source change:
  - Sleeper Hold `15750` at 1.20 m and `15752` at its fit;
  - Russian Neck Drop `16036` at 0.90 m / 180°.
- **Evidence:**
  - **Sleeper Hold:** no window distance passes O1 (best 1.20 m: depth 10.58 cm). It passes at 1.25 m (limb
    70.8 %, depth 8.48 cm; a 0.25 m snap) and at `[0.20, 0, 1.00]` (wide sweep, off-axis).
  - **Russian Neck Drop:** 13–15 cm torso depth at every on-axis distance from 0.70 to 1.90 m. Its only passes are
    0.2–0.4 m to the side (`[0.20, 0, 1.20] / 180`: limb 83.3 %, depth 7.6 cm).
- **Alternatives:** (b) Sleeper Hold at 1.25 m with a 0.25 m snap (relaxes O2).
- **Open questions:** support a lateral kneel offset per move? Today `groundClassPlacement` puts the attacker on the
  defender's axis.
- **Gate impact:** none. Both are unused masters (Character Creator only) and stay named gaps.

### GM-D9 Release and rise exits stay as they are

- **Recommended:** no change.
- **Evidence:**
  - People's Elbow (attacker end code 12) stands up to `12519` with a 92 cm maximum joint step (mean 28.8 cm),
    like Elbow crush in the CS packet.
  - Hold exits use the 20 cm blended step of the reviewed ground holds.
  - Russian Neck Drop and Ebi attackers end 1.8–1.9 cm from the `12157` kneel-to-stand start, which matters only
    once they are promoted.
- **Alternatives:** (b) route People's Elbow's exit through `12157` (34.3 cm from its last pose) or a recovery clip.
- **Open questions:** a recovery-clip pass for code-12 release exits.
- **Gate impact:** none.

### GM-D10 CPU, M10-08, preload and Character Creator parity

- **Recommended:** accept the CPU outcome of GM-D1..GM-D6 as measured, with no `matchBootstrap.ts` or CPU-AI change.
- **Evidence (Batch-5 probe, `CPU_B34_MODE=baseline`, with the contract):**
  - The 529 directed certificates go from 4,140 to **4,186** (`b644dc5e…` → `7c3a875f…`). Only Benoit changes:
    6 → 8, because 155 and 158 now certify and so release 236 and 242.
  - The 110 Austin / AKI Man replays keep `4fe3acbc…`.
  - `preload.groundOpenersOnDemand` stays **+0** (Strategy A). The startup set stays at 914 files, with no packet
    file in it.
  - Character Creator: 33 of the 36 selectable units certify their ground slot as custom movesets (0 today), plus
    Benoit's 155 and 158. The 5 cases that do not are Eye Gouge (custom, Bradshaw and Bull Buchanan), Sleeper Hold
    and Russian Neck Drop. They are named gaps for
    humans and withheld for the CPU.
- **Alternatives:** none.
- **Open questions:** with GM-D2 (b) the total becomes 4,232. That needs a new probe run.
- **Gate impact:** `tests/combat/singlesRoster.test.ts:352` (Benoit 8) and the Batch-5 CPU probe digests.

## 3. Integration contract (for the TypeScript worker, after approval)

`analysis.json` `proposed_data` is the contract, and `scripts/contract.mts` applies it in memory. The worker writes:

1. `data/animations/animations.json`: the 71 `catalog_placements` rows (§5), matched by `id` and checked against
   `path`, with `raw` removed.
2. `data/combat/reference-setup.json`: append the 11 `continuation_parents` (GM-D4).
3. `src/data/combat/pairedHandoffs.ts`: at the top of `fittedContinuationParents`:

   ```ts
   // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D3.
   [15881, new Map([[15879, null]])],
   ```

4. `src/game/combat/moveEndings.ts`: `16500` in `ACTOR_LYING_FILES` (GM-D6), with a
   `// VPG design: GROUND-MOVES-REMAINING-SPEC GM-D6.` marker.
5. If GM-D7 is approved: `mat.ts` generalises `groundReversalFits` to `groundMoveFits(actor, move)` and calls it in
   `executeGroundGrapple` before a Special-slot opener, falling back to the base slot.

## 4. Order of work

1. Data (GM-D1, GM-D2, GM-D4, GM-D5).
2. `pairedHandoffs.ts` (GM-D3).
3. `moveEndings.ts` (GM-D6).
4. Test updates (§7).
5. GM-D7 if approved.
6. Gate (§8).

## 5. Data: catalog rows (`proposed_data.catalog_placements`)

| File | Catalog `id` | Today (translation / yaw, status) | `translation_m` | `yaw_degrees` | `rotation_xyzw` | `status` | Decision |
|---|---|---|---|---|---|---|---|
| `15740` | `armbar-01-part-2-target` | [0.21, 0.0, 0.25] / -2.5, hypothesis | [0.21, 0.0, 0.25] | -2.5 | [0.0, -0.021815, 0.0, 0.999762] | likely | GM-D2 |
| `15748` | `armbar-02-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15750` | `sleeper-hold-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.2] | 0.0 | [0.0, 0.0, 0.0, 1.0] | hypothesis (O1) | GM-D1 |
| `15752` | `sleeper-hold-upper-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.48] | 0.5 | [0.0, 0.004363, 0.0, 0.99999] | hypothesis (C3) | GM-D1 |
| `15760` | `triangle-hold-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.05] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15762` | `triangle-hold-upper-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.25, 0.0, 0.45] | -1.0 | [0.0, -0.008727, 0.0, 0.999962] | likely | GM-D1 |
| `15770` | `surfboard-stretch-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.05] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15772` | `surfboard-stretch-upper-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [-0.05, 0.0, 0.46] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15780` | `eastern-stretch-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.15] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15782` | `eastern-stretch-upper-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.15] | 1.5 | [0.0, 0.01309, 0.0, 0.999914] | likely | GM-D1 |
| `15790` | `front-headlock-special-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.15] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15792` | `front-headlock-special-upper-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.14] | 1.5 | [0.0, 0.01309, 0.0, 0.999914] | likely | GM-D1 |
| `15800` | `strangle-hold-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15802` | `strangle-hold-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [-0.01, 0.0, 0.0] | -0.5 | [0.0, -0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `15810` | `dragon-sleeper-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.2] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15812` | `dragon-sleeper-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.54] | -0.5 | [0.0, -0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `15820` | `neck-wrench-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.2] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15822` | `neck-wrench-upper-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.58] | 0.5 | [0.0, 0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `15830` | `bow-pin-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15832` | `bow-pin-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.3] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15850` | `goku-raku-stretch-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.15] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15852` | `goku-raku-stretch-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.01, 0.0, 1.15] | 1.0 | [0.0, 0.008727, 0.0, 0.999962] | likely | GM-D1 |
| `15880` | `ultimate-punching-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15882` | `ultimate-punching-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.03, 0.0, 1.01] | -3.0 | [0.0, -0.026177, 0.0, 0.999657] | likely | GM-D1 |
| `15902` | `eye-gouge-part-2-target` | [-0.01, 0.0, 1.02] / -0.4, hypothesis | [-0.01, 0.0, 1.02] | -0.5 | [0.0, -0.004363, 0.0, 0.99999] | hypothesis (C1) | GM-D2 |
| `15924` | `gangsta-stretch-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15926` | `gangsta-stretch-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.5 | [0.0, 0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `15934` | `peoples-elbow-special-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15936` | `venis-grind-and-punch-upper-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15946` | `undertakers-pin-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15948` | `undertakers-pin-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.97] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `15996` | `rear-naked-choke-delay-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.1] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16016` | `rings-of-saturn-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.1] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16018` | `rings-of-saturn-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.02, 0.0, 1.1] | -179.5 | [0.0, -0.99999, 0.0, 0.004363] | likely | GM-D1 |
| `16026` | `recliner-pin-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.25] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16028` | `recliner-pin-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.25] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16036` | `russian-neck-drop-special-upper-body-facing-down-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.9] | 180.0 | [0.0, 1.0, 0.0, 0.0] | hypothesis (O1) | GM-D1 |
| `16064` | `front-headlock-upper-body-sitting-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.8] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `16066` | `front-headlock-upper-body-sitting-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.8] | 1.5 | [0.0, 0.01309, 0.0, 0.999914] | likely | GM-D1 |
| `16074` | `eastern-stretch-upper-body-sitting-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.8] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `16076` | `eastern-stretch-upper-body-sitting-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.79] | 3.5 | [0.0, 0.030539, 0.0, 0.999534] | likely | GM-D1 |
| `16084` | `buffalo-sleeper-hold-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.8] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `16086` | `buffalo-sleeper-hold-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.8] | 0.5 | [0.0, 0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `16094` | `dragon-sleeper-hold-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.8] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `16096` | `dragon-sleeper-hold-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.81] | -0.5 | [0.0, -0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `16124` | `ne-han-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.85] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `16126` | `ne-han-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [-0.01, 0.0, 0.83] | -0.5 | [0.0, -0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `16259` | `armbar-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | hypothesis (O1) | GM-D5 |
| `16261` | `armbar-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.08, 0.0, -0.02] | -1.0 | [0.0, -0.008727, 0.0, 0.999962] | hypothesis (C3, C1) | GM-D5 |
| `16269` | `triangle-hold-armbar-double-reversal-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | hypothesis (O1) | GM-D5 |
| `16271` | `triangle-hold-armbar-double-reversal-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.0] | 0.5 | [0.0, 0.004363, 0.0, 0.99999] | hypothesis (C3, C1) | GM-D5 |
| `16279` | `rear-naked-choke-ground-reversals-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | hypothesis (O1) | GM-D5 |
| `16281` | `rear-naked-choke-ground-reversals-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | hypothesis (C3, C1) | GM-D5 |
| `16289` | `ebi-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 0.0] | 0.0 | [0.0, 0.0, 0.0, 1.0] | hypothesis (O1) | GM-D5 |
| `16301` | `ankle-lock-lower-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16303` | `ankle-lock-lower-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.39] | -179.5 | [0.0, -0.99999, 0.0, 0.004363] | likely | GM-D1 |
| `16321` | `reverse-figure-4-leg-lock-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16323` | `reverse-figure-4-leg-lock-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | -179.5 | [0.0, -0.99999, 0.0, 0.004363] | likely | GM-D1 |
| `16331` | `boston-crab-lower-body-facing-up-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16333` | `boston-crab-lower-body-facing-up-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | -179.5 | [0.0, -0.99999, 0.0, 0.004363] | likely | GM-D1 |
| `16361` | `figure-4-pin-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16363` | `figure-4-pin-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.39] | -179.5 | [0.0, -0.99999, 0.0, 0.004363] | likely | GM-D1 |
| `16381` | `figure-4-leg-lock-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16383` | `figure-4-leg-lock-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 179.5 | [0.0, 0.99999, 0.0, 0.004363] | likely | GM-D1 |
| `16393` | `spinning-toe-hold-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 180.0 | [0.0, 1.0, 0.0, 0.0] | likely | GM-D1 |
| `16395` | `spinning-toe-hold-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | -179.5 | [0.0, -0.99999, 0.0, 0.004363] | likely | GM-D1 |
| `16471` | `indian-deathlock-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `16473` | `indian-deathlock-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [-0.01, 0.0, 1.39] | 0.5 | [0.0, 0.004363, 0.0, 0.99999] | likely | GM-D1 |
| `16501` | `release-german-suplex-lower-body-facing-down-target` | [0.0, 0.0, 1.4] / 0.0, hypothesis | [0.0, 0.0, 1.5] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D2 |
| `16505` | `ankle-lock-special-lower-body-facing-down-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.4] | 0.0 | [0.0, 0.0, 0.0, 1.0] | likely | GM-D1 |
| `16507` | `ankle-lock-special-lower-body-facing-down-part-2-target` | [0, 0, 0.0] / 0.0, assumed + raw | [0.0, 0.0, 1.39] | -1.5 | [0.0, -0.01309, 0.0, 0.999914] | likely | GM-D1 |

## 6. Source

| File | Change | Decision |
|---|---|---|
| `src/data/combat/pairedHandoffs.ts` | `fittedContinuationParents` + `[15881, Map([[15879, null]])]` | GM-D3 |
| `src/game/combat/moveEndings.ts` | `ACTOR_LYING_FILES` + `16500` | GM-D6 |
| `src/game/combat/mat.ts` | opener wall fit for Special-slot openers (only if approved) | GM-D7 |
| `mat.ts` (otherwise), `matRules.ts`, `groundGrappleClips.ts`, `strikePreview.ts`, `matchBootstrap.ts`, `movesets.ts`, `movesetEditor.ts` | none | GM-D10 |

## 7. Unit tests

The repository suite with the contract applied in memory (packet `vitest.probe.config.mts`, `GM_SUITE=1`): 1805
passed, 6 failed. All six pin today's values and must be updated:

| Test | Today | After |
|---|---|---|
| `tests/combat/catalog.test.ts` "uses the 80 ground receiver placements from the evidence packet" | `15740` `hypothesis` | `likely` |
| `tests/combat/catalog.test.ts` "preflights reviewed ground pairs and keeps CPU strict on reviewed continuations (CPU-D4)" | Armbar 01 human `[15737, 15738]`, CPU null | `[15737, 15738, 15739, 15740]` for both |
| `tests/combat/catalog.test.ts` CS rows "applies every proposed row, never raw, keyed by id and file" | `16501` `[0, 0, 1.40]` `hypothesis` | the GM row (`[0, 0, 1.50]` `likely`) |
| `tests/combat/mat.test.ts:1770` "CS-D1 keeps the 23 fitted continuation parents apart…" | 23 | 24 (GM-D3) |
| `tests/combat/movesets.test.ts:22` | 273 continuation parents | 284 (GM-D4) |
| `tests/combat/singlesRoster.test.ts:352` | Benoit 6 ground openers | 8 |

New tests:
- Every `moves/ground/` receiver row is `likely` or `hypothesis`, with no `raw`, and the 71 rows match `proposed_data`.
- A custom wrestler with each of the 35 promoted openers plays to its end (`groundGrappleClips` for human and CPU).
- Eye Gouge, Sleeper Hold and Russian Neck Drop keep their named gaps.
- `attackEnding` for `16500` returns attacker state 49.
- Ultimate Punching enters its hold with the attacker's yaw unchanged.
- GM-D7 fallback cases, if approved.

## 8. Gate

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir <temporary dir> --emptyOutDir
npm run test:browser:combat
```

Before writing anything, the worker can run the contract against an untouched checkout (nothing is written):

```sh
(
  packet="$PWD/docs/animations/ground-moves-remaining-packet"
  cache=$(mktemp -d "$packet/.suite.XXXXXX") || exit
  trap 'rm -rf -- "$cache"' EXIT
  GM_SUITE=1 GM_CONTRACT="$packet/analysis.json" GM_CACHE="$cache" TMPDIR="$cache" \
    npx vitest run --maxWorkers=2 --config "$packet/scripts/vitest.probe.config.mts"
)
```

To re-check the CPU outcome, add `GM_CPU=1 CPU_B34_MODE=baseline CPU_B34_OUT=<file>` in place of `GM_SUITE=1`. Leave
`npm run test:browser` to the coordinator, because it rebuilds the tracked `dist/`.

## 9. Open questions

1. GM-D2 (b): promote Eye Gouge part 2 under the pair tolerance (Bradshaw and Bull Buchanan 7 → 8, total 4,232)?
2. GM-D7: approve the Special-slot wall gate with base-slot fallback? Should it extend to base slots?
3. GM-D1: keep the ±0.20 m snap window, or move the move choice before the kneel for per-move distances (CS §11 Q1)?
4. GM-D5: should the editor hide the Not Played slots 252–255?
5. GM-D8: should the kneel support a lateral offset (Russian Neck Drop), or a 0.25 m snap (Sleeper Hold)?
6. GM-D9: recovery clips for code-12 release exits (People's Elbow)?

**Decisions needing user approval:** GM-D1, GM-D2 (and its alternative (b)), GM-D3, GM-D4, GM-D5, GM-D6, GM-D7,
GM-D8, GM-D9 and GM-D10.
