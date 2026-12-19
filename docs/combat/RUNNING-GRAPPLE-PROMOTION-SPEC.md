# Running-grapple promotion and CPU opt-in (`RGP-D1..RGP-D13`)

**Status: integrated (`RGP-D1..RGP-D13` approved with engine-confirmed `RGP-D12` hold bands and merged 2026-12-19, `aff89037` / `96bd2db7`, Orca Run `run_f042453815a7`).**

- **Evidence.** [running-grapple-promotion-packet.md](../animations/running-grapple-promotion-packet.md), with
  [analysis.json](../animations/running-grapple-promotion-packet/analysis.json) (`proposed_data`) and the contact sheets
  in [screenshots/](../animations/running-grapple-promotion-packet/screenshots/).
- **Baseline.** The integrated [RUNNING-GRAPPLE-SPEC.md](RUNNING-GRAPPLE-SPEC.md) (`RG-D1..RG-D11`, §55,
  `9811e74f`).
- **Base commit.** `main` `ea2b5bca`.

| Area | Baseline (RG-D1..RG-D11) | Proposed |
| --- | --- | --- |
| Placements | 6 `likely` `-1A` families play; 13 `hypothesis` families and the code-13 Two-Handed Facebuster are gated | Promote 5 families with small refinements (RGP-D2..RGP-D5); keep 8 `hypothesis` (RGP-D6) |
| Playable coverage | slot 104 `likely` for 9 of 23 movesets, slot 105 for 8 | slot 104 for 21 of 23, slot 105 for 23 of 23 |
| Connect | 50 cm RG-D4 bound | unchanged; every promotion connects cleanly over body contact 62–95 cm (RGP-D7) |
| Endings | actor codes 1 and 2 only | lying actor codes 20/38 for 3 files (RGP-D8); code 13 ungated (RGP-D9) |
| CPU | human-only (RG-D11) | certified CPU opt-in: two-lock hook, `runningGrapple:A` with a measured press band, once-per-run roll (RGP-D10..RGP-D13) |
| Loading | Strategy A on-demand staging, +0 startup files | unchanged (+0); CPU certificates use on-demand staging |
| Gate | 529 certificates `7c3a875f…`; M10-08 `4fe3acbc…` | certificates gain a field (digest re-recorded, 4,186 ground openers unchanged); M10-08 re-baselined |

Labels:

- **Data** and **Measured** cite the packet.
- **VPG design** marks a rule the source does not give. Its implementation carries
  `// UNVERIFIED: RUNNING-GRAPPLE-PROMOTION-SPEC RGP-Dn`.

## Decisions awaiting approval

### RGP-D1 · Mesh-level verdict rule

- **Recommended.**
  - Promote a running-grapple `-1A` family to `likely` only when the checks below all pass at the proposed placement,
    on every sample, in both model orders (`steve_austin.glb` / `aki_man.glb`):

    | Check | Passes when |
    | --- | --- |
    | V1 clip | clip mean ≤ 4.70 cm, clip p90 ≤ 13.05 cm and grip ≤ 1.17 cm: the worst of the seven approved `likely` families at RG-D6 |
    | V2 intended contact | held on ≥ 50% of the samples before impact, or unbroken for ≥ 8 samples |
    | V3 connect | clean connect over body contact 62–95 cm at 50 cm |
    | V4 ending | supported ending |
    | V5 visual | the contact sheet confirms the move |

  - Refinements are limited to |Δx| ≤ 4 cm and |Δd| ≤ 12 cm, and must gain at least 0.5 cm of score.
  - A connect repair may replace a refinement when the refinement breaks V3.
- **Evidence.**
  - The envelope is set by the shipped families:

    | Bound | Set by |
    | --- | --- |
    | clip mean 4.70 cm, clip p90 13.05 cm, intended share 0.528 | Release German Suplex |
    | grip 1.17 cm | Two-Handed Facebuster |

  - The Blender triangle BVH agrees with the hull measure in 35 of 40 jobs. In the other 5 the hulls over-report
    (packet §9).
- **Alternatives.**
  - (a) A stricter "clean" tier (mean ≤ 1.5 cm, p90 ≤ 6 cm). Only Neck Breaker, Monkey Flip and Rock Spinning DDT
    would pass. Bulldog (2.54 / 5.94) and Head Scissor Takedown 01 (2.76 / 12.29) would stay gated, although they
    are no worse than Release German.
  - (b) V2 by share alone. Head Scissor Takedown 01 (0.42; legs on the head s13–s32) would stay gated, because the
    share counts its approach and post-release flip.
- **Open questions.**
  - Is the V2 run clause (≥ 8 samples, longer than the 3-tick blend) acceptable?
- **Gate impact.** None by itself.

### RGP-D2 · Promote Bulldog (105) and Neck Breaker (104)

- **Recommended.** Write the following rows with status `likely`:

  | File | Family | translation_m | yaw_degrees | rotation_xyzw |
  | --- | --- | --- | --- | --- |
  | 16756 | Bulldog | `[0.34, 0, 0.62]` | 0 | `[0, 0, 0, 1]` |
  | 16686 | Neck Breaker | `[0.34, 0, 0.84]` | 180 | `[0, 1, 0, 0]` |

- **Evidence.**
  - **Bulldog.** 15 playable owners. Clip 3.82 / 6.60 / 1.00 → 2.54 / 5.94 / 0.44, intended share 0.87.
    - Its start clip 16754 grabs only up to D = 88 cm, so 89–95 cm is a clean whiff, not a snap.
    - Sheet: [family_3660.png](../animations/running-grapple-promotion-packet/screenshots/family_3660.png).
  - **Neck Breaker.** 5 owners. Clip 1.16 / 5.53 / 0.45 → 0.90 / 5.13 / 0.22.
    - At RG-D6 the arm is off the neck for most of the move (share 0.20); the refinement brings it to 0.55.
    - Sheet: [family_3590.png](../animations/running-grapple-promotion-packet/screenshots/family_3590.png).
  - Both use the drifting 16754 / 16684 attempts. Each refinement is +4 cm lateral and −4 cm in d.
- **Alternatives.**
  - (a) Promote at RG-D6. The Bulldog would pass V1; the Neck Breaker would fail V2.
- **Open questions.** None.
- **Gate impact.**
  - Playable 105 coverage goes from 8 to 23 of 23 movesets; 104 coverage rises by 5.
  - 529 certificates: none until RGP-D10.

### RGP-D3 · Promote Head Scissor Takedown 01 (104)

- **Recommended.**
  - Write 16691 `[0.04, 0, 0.96]`, yaw 180, `[0, 1, 0, 0]`, `likely`.
  - Its actor 16690 ends lying (code 38), so this needs RGP-D8.
- **Evidence.**
  - 4 owners: D-Lo Brown, Dean Malenko, Eddie Guerrero and Edge.
  - Clip 2.76 / 12.29 / 0.64, within the envelope. Connect is clean over 62–95 cm.
  - Intended share 0.42, with an unbroken 12-sample leg wrap.
  - [sequence_3540.png](../animations/running-grapple-promotion-packet/screenshots/sequence_3540.png): legs around the
    head and neck s13–s32, then the flip at s39.
  - The peak penetration (12.4 cm beyond the allowance, s32–s34) matches the approved Release German's 13.37 cm.
  - Exit seam: 8.6 cm to 12895, which is 1.43 cm per blended sample.
- **Alternatives.**
  - (a) Keep `hypothesis` under RGP-D1 alternative (b).
- **Open questions.**
  - Should an in-play review of the s32–s34 torso dip come before merge?
- **Gate impact.** Slot 104 coverage +4.

### RGP-D4 · Promote Monkey Flip (104)

- **Recommended.**
  - Write 16716 `[0, 0, 0.74]`, yaw 180, `[0, 1, 0, 0]`, `likely`.
  - Its actor 16715 ends lying (code 20), so this needs RGP-D8.
- **Evidence.**
  - 3 owners: Benoit, Jericho and Christian.
  - The d − 8 cm refinement is also the full-line optimum. Clip 2.26 / 8.92 → 1.08 / 3.58; intended share 0.50,
    run 17.
  - The feet plant on the torso at s8.
  - Exit seam: 0.9 cm.
- **Alternatives.** Promote at RG-D6 (2.26 / 8.92, also within the envelope).
- **Open questions.** None.
- **Gate impact.** Slot 104 coverage +3.

### RGP-D5 · Promote Rock Spinning DDT (104, reference) and keep yaw 180

- **Recommended.**
  - Write 16751 `[-0.30, 0, 0.54]`, yaw 180, `[0, 1, 0, 0]`, `likely`.
  - Its actor 16750 ends lying (code 20), so this needs RGP-D8.
- **Evidence.**
  - Clip 1.15 / 3.59 → 0.23 / 1.05; intended share 0.80; exit seam 0.7 cm.
  - [rock_spinning_ddt_facing.png](../animations/running-grapple-promotion-packet/screenshots/rock_spinning_ddt_facing.png)
    compares the facings:

    | Yaw | Clip (cm) | Landing |
    | --- | --- | --- |
    | 180 | 0.23 / 1.05 | the head is driven down beside the actor's head |
    | 0 | 0.42 / 1.22 | side by side, head to feet |

  - No playable owner: the move appears only in reference and CAW movesets.
- **Alternatives.** Yaw 0. It is clean too, but it is not a DDT.
- **Open questions.** None.
- **Gate impact.** None in Singles.

### RGP-D6 · Keep eight families `hypothesis`

- **Recommended.** Leave the RG-D6 rows and `hypothesis` status for these eight families:

  | Family | Owners | Failure |
  | --- | --- | --- |
  | Head Scissor Takedown 02 | Al Snow | clip 5.95 / 14.40 at the best connect-clean placement; the inverted receiver sinks into the actor |
  | Jump Swinging DDT | Essa Rios | p90 13.22 > 13.05; the head passes through the actor's torso s24–s31 |
  | Hurracanrana | none | clip p90 14.98 / 13.64 |
  | Running DDT 01 | none | intended share 0.09 / 0.13: the facelock never holds and the bodies separate before the landing |
  | Running DDT 02 | none | same as Running DDT 01 |
  | Sambo Suplex | none | lifted-body clip 5.42 / 17.49 |
  | T-Bone Suplex | none | lifted-body clip 3.59 / 14.17 |
  | Half Nelson Suplex | none | grip 2.04 at the refinement; clip 5.93 at RG-D6 |

  - Do not add 16720 / 16740 to `ACTOR_LYING_FILES`.
  - Al Snow's and Essa Rios's slot 104 stays gated, with the RG-D6 behaviour (an ineligible press keeps running).
- **Evidence.** Packet §4–§5 and the family sheets.
  - Their full-line optima (Δd up to ±40 cm) only move the receiver out of the hold.
  - The Running DDTs have no start record. Their problem is likely a placement or start the heading-line model cannot
    express, which calls for a source trace.
- **Alternatives.**
  - (a) Promote Jump Swinging DDT on the margin (0.17 cm over the p90 bound). Not recommended: the head passes through
    the torso on the sheet.
- **Open questions.** None.
- **Gate impact.** None.

### RGP-D7 · Connect under the 50 cm RG-D4 bound: no change

- **Recommended.** Keep RG-D4 (50 cm horizontal, 15 cm vertical, first contact decides). No promoted family needs a
  wider bound.
- **Evidence.**
  - Over D = 62–95 cm every grab connects for the five promotions.
  - The entry snaps at D 62 / 95 are:

    | Family | Snap at 62 cm | Snap at 95 cm |
    | --- | --- | --- |
    | Bulldog | 4.5 | — (whiff past 88) |
    | Neck Breaker | 22.5 | 4.9 |
    | Head Scissor Takedown 01 | 34.2 | 4.1 |
    | Monkey Flip | 8.0 | 25.0 |
    | Rock Spinning DDT | 13.3 | 40.0 |

    All snaps are in cm.
  - The only failure among `likely` rows is the Two-Handed Facebuster at 93–95 cm (RGP-D9).
- **Alternatives.** None.
- **Open questions.** None.
- **Gate impact.** None.

### RGP-D8 · Lying `-1A` actor endings

- **Recommended.**
  - **Lying files.** Add 16690, 16715 and 16750 to `ACTOR_LYING_FILES` (`moveEndings.ts`). `attackEnding` then
    returns `actorState 49` for them.
  - **`endingReady`.** In the running options (`strikePreview.ts`), accept an actor end code whose `lyingPoseFile` is
    defined (20 → 12877, 38 → 12895) as well as 1 and 2. Require that lying pose clip as it does for the receiver.
  - **`connectRunning`.** In `grapples.ts`, accept `end.actorState === STATE.LYING` alongside `BACK_TO_STANCE`.
    Reject an actor whose end code is lying but whose file is not in `ACTOR_LYING_FILES`: today that would pop it
    upright in 48.
- **Evidence.**
  - Exit seams at the engine turn:

    | Actor | Seam | Per blended sample (3-tick DEV-06 blend) |
    | --- | --- | --- |
    | 16690 | 8.6 cm | 1.43 cm |
    | 16715 | 0.9 cm | 0.15 cm |
    | 16750 | 0.7 cm | 0.12 cm |

  - [lying_actor_exits.png](../animations/running-grapple-promotion-packet/screenshots/lying_actor_exits.png).
  - Approved front grapples (15598 and others) already use this lying-actor path.
- **Alternatives.**
  - (a) Drop the actor to 49 in a running-only branch. That would duplicate `attackEnding`.
- **Open questions.** None.
- **Gate impact.** None beyond the promoted families.

### RGP-D9 · Two-Handed Facebuster: ungate end code 13

- **Recommended.**
  - Remove the RG-D7 guard `actorTiming.endCode === 13` in `Grapples.requestRunning`.
  - Let `endingReady` accept actor code 13 like 1 (stance 12519). `endState(13)` is already 48, and `attackEnding`
    already returns 48.
  - **Placement**, option (a): write 16771 `[-0.04, 0, 0.46]`, yaw 0, `[0, 0, 0, 1]`, `likely`. This connect repair
    makes body contact 62–95 cm connect; the entry snap at 95 cm drops from 52.2 to 48.8 cm.
- **Evidence.**
  - The 62 code-13 files (106 rows) all end 9.8–10.4 cm from stance and 21.2–24.4 cm from the kneel rise. They
    include standing strikes, a running strike, front grapples and taunts.
  - 16770's 10.2 cm is typical. The end pose is the shared standing guard pose, not a kneel.
  - [two_handed_facebuster.png](../animations/running-grapple-promotion-packet/screenshots/two_handed_facebuster.png).
  - At RG-D6 the move is clean (0.70 / 1.21 / 1.17) but fails the entry at 93–95 cm. The repair is cleaner (0.44 /
    1.44) with grip 1.66 cm, 0.49 cm over the envelope that its own RG-D6 grip sets.
- **Alternatives.**
  - (b) Keep `[0, 0, 0.42]`. A contact at 93–95 cm then touches and whiffs.
  - (c) Keep the gate.
- **Open questions.** Option (a) or (b)?
- **Gate impact.** None in Singles: no playable moveset owns 105 = 3710. Reference and CAW movesets gain the move.

### RGP-D10 · CPU certificate and on-demand staging (Strategy A)

- **Recommended.**
  - **Certificate field.** Extend `CapabilityCertificate` with:

    ```ts
    runningGrapple: { front: CertifiedRunningGrapple | null; back: CertifiedRunningGrapple | null }
    ```

    where `CertifiedRunningGrapple = { slot: 104 | 105; master: number; holdCm: readonly [number, number] }`.
  - **Building it.** `buildHostCapabilityCertificate` adds `certifyRunningGrapple(slot)`. It certifies a slot when
    all of these hold:
    - the host opts in (`runningGrappleSupported`, true for Singles);
    - `runningGrappleSelection` resolves;
    - the `-1A` receiver's placement is `likely` and none of the three files has a clip gap;
    - start, actor and receiver timings exist;
    - the actor end code is supported (RGP-D8 / RGP-D9) and the receiver has a lying pose;
    - `attackEnding` is a release to 48/49 and 49;
    - the master has a `holdCm` band (RGP-D11).
  - **Staging.** Add `onDemandRunningGrapples` (default true, like `onDemandGroundMoves`). Files are then staged at
    the press, as for humans (RG-D10). With it false, the slot needs `allLoaded(runningGrappleFiles(selection))`.
- **Evidence.**
  - Strategy A adds +0 startup files: 914 Singles / 537 Match Dev files, unchanged.
  - **Vitest.** `cpuIntegration.test.ts flushPendingLoads` awaits `runtime.loadingMove` around every update. The
    attempt therefore starts on the update after the press, as in the browser.
  - **Browser.** `stageClips` pauses match time for one update (RG-D10).
  - Certified movesets:

    | Coverage | Slot 104 | Slot 105 |
    | --- | --- | --- |
    | With RGP-D2..RGP-D5 | 21 / 23 movesets (483 directed pairs) | 23 / 23 (529 pairs) |
    | Approved families only | 9 / 23 (207 pairs) | 8 / 23 (184 pairs) |

- **Alternatives.**
  - (a) Preload every certified running grapple (Strategy B / C of RG-D10, +2.8 to 4.7 MiB).
  - (b) Booleans only, with bands in the CPU module.
- **Open questions.** None.
- **Gate impact.**
  - 529 certificates: each gains the field. Ground openers stay 4,186; the certificate digest is re-recorded.

### RGP-D11 · CPU input, action and policy

- **Recommended.**
  - **Input.**
    - Replace `w.control.kind === "human"` in `StrikeInput.running` with a host hook
      `runningGrappleAllowed(w, slot)`, added to `cpuOptInHooks`. It is `human || certificate.runningGrapple[side]`
      (the two-lock pattern of CPU-D1).
    - `Grapples.requestRunning` asks the hook once the slot is known.
  - **Action** (`actions.ts`, voluntary state 3, listed before `runningStrike:B`):
    - Name: `runningGrapple:A`.
    - Gesture: `gesture("hold", BUTTON.A, { samples: 2 })`, progress `[3, 80]`, slots `[104]` or `[105]`.
    - Legal when the CPU predicts the engine's slot (`runningGrappleSlot` facing class) and that side is certified.
    - The target must be in a grab-target state other than 3/4/80/107, on the same surface, not lying, not in an
      engagement and not in transition.
    - Aim within ±1°, and pelvis gap inside the certified `holdCm`.
  - **Policy** (`policy.ts`, state-3 block, before `runningStrike`):
    - Roll a once-per-run token, `policyChance(rng, preset.runningGrapple)`, the first time the action is legal in a
      run (the `runGroundStrike` token pattern).
    - If the token is active, return the action.
    - Presets: `runningGrapple` easy 250, normal 400, hard 550‰.
  - **Hold bands.** Copy `proposed_data.cpu.hold_start_band_cm_by_family` once RGP-D12 confirms them:

    | Family | Hold band (cm) |
    | --- | --- |
    | Swinging Neck Breaker | 198–304 |
    | Bulldog | 96–254 |
    | Neck Breaker | 172–262 |
    | Head Scissor Takedown 01, Monkey Flip | 96–304 |
    | Rock Spinning DDT | 96–276 |
    | Release German, Chin Breaker, Chokeslam | 96–304 |
    | Face Crushers | 96–276 |
    | Two-Handed Facebuster | 96–308 |

- **Evidence.**
  - Press bands: attempt start = hold start − 36 cm (2-update hold, 18.0 cm closure per update).
  - At ±1°, the Swinging Neck Breaker needs P ≥ 162 cm; at ±2°, ≥ 202–220 cm.
  - In the replays the CPU aims within 0.4° (median) and starts runs 88–207 cm out.
  - 38 of the 128 CPU voluntary-run segments offer one legal update. All are slot 104 (Austin's Swinging Neck
    Breaker) at the 201 cm opening run.
  - That gives about 16 expected attempts (easy 2.0, normal 3.2, hard 7.7, mixed 3.2).
  - Packet §10.
- **Alternatives.**
  - (a) Use the ±4° collision-free band (SNB 234–268 cm). No CPU run in the replays starts that far out, so the move
    would never fire without a run-up rule.
  - (b) Add a run-up decision: start a voluntary run from 250–320 cm when the token is active. This gives more and
    rear (105) opportunities but changes navigation. Defer.
- **Open questions.**
  - Are the preset values right? The rate is low by construction (one window per run).
- **Gate impact.** M10-08 traces change (RGP-D12).

### RGP-D12 · Engine-confirmed press band and the M10-08 re-baseline

- **Recommended.**
  - **Engine probe first.** Before enabling the CPU rule, run a headless engine probe (Vitest, `CombatSandbox`
    replica) for every certified family.
    - Setup: a runner in voluntary state 3 against a standing stance target, gap 60–320 cm, aim error −2° to +2°.
    - The probe sets the final `holdCm`. Ship the band only if it contains the measured 201 cm opening-run gap for the
      Swinging Neck Breaker, which today sits 3 cm inside the model edge.
  - **Then re-baseline M10-08** as CPU-D8 did:
    - 55/55 pair determinism;
    - 0 gaps, stalls or NaNs;
    - the new ordered aggregate SHA-256 recorded in the handoff.
- **Evidence.**
  - The press model's collision push is cruder than the engine's.
  - Determinism holds: the seeded RNG token is drawn only at legal updates, and staging is drained per update in
    Vitest.
- **Alternatives.**
  - (a) Ship the modelled bands directly. This risks a CPU whiff on the opening run if the engine's collision differs.
- **Open questions.** None.
- **Gate impact.**
  - M10-08 digest `4fe3acbc…` changes.
  - Singles certificates gain `runningGrapple`.

### RGP-D13 · Perception, defense and controller

- **Recommended.**
  - **Perception.** No new classification. A running attempt is state 80, which `perception.ts` reports as `"grab"`
    after frame 0, so a defending CPU's `detectThreat` blocks within 120 cm and 95° with `timedCounter` probability.
    A front block becomes the RG-D8 108/109 counter. A rear attempt is never inside the 95° facing test.
  - **Controller.** Add `runningGrapple` to `gestureStillValid`'s engagement-appearance exemptions and to its
    focus-loss list, so the running engagement that forms at connect does not abort the gesture.
  - **Debugging.** Record `runningGrapple:A` in the CPU decision trace.
- **Evidence.**
  - `perception.ts:156`; `policy.ts detectThreat`.
  - A CPU already receives and blocks human running grapples (RG-D11).
- **Alternatives.** None.
- **Open questions.** None.
- **Gate impact.** None beyond RGP-D12.

## Integration contract

### Data

- Apply the six placements listed in `proposed_data.placements` (packet §11) to `data/animations/animations.json`.
  - Five promotions: 16756, 16686, 16691, 16716 and 16751.
  - The Two-Handed Facebuster row 16771, per the RGP-D9 option chosen.
  - Copy `translation_m`, `yaw_degrees`, `rotation_xyzw` and `status` verbatim, with no `raw`.
  - Validate against `data/schemas/animations.schema.json`.
- Leave every other running-grapple row unchanged.

### Engine

- **`moveEndings.ts`.** `ACTOR_LYING_FILES` gains 16690, 16715 and 16750 (RGP-D8).
- **`grapples.ts`.**
  - `connectRunning` accepts an actor ending in 49 for those files and rejects a lying end code otherwise (RGP-D8).
  - `requestRunning` drops the code-13 guard (RGP-D9) and asks `runningGrappleAllowed(w, slot)` (RGP-D11).
- **`strikePreview.ts`.** The running `endingReady` accepts actor codes 1, 2, 13 and lying codes with a
  `lyingPoseFile`.
- **`strikeInput.ts`.** The human-only check becomes the hook.

### CPU

- **`types.ts`.** Add `CapabilityCertificate.runningGrapple` and `CpuPreset.runningGrapple`.
- **`matchBootstrap.ts`.**
  - `certifyRunningGrapple`.
  - `HostCertificateOptions.runningGrappleSupported` and `onDemandRunningGrapples`.
  - `cpuOptInHooks.runningGrappleAllowed`.
  - `createHostCpuWriter` passes both options as true for Singles.
- **`actions.ts`.** `runningGrapple:A` (RGP-D11).
- **`policy.ts`.** The token roll and presets.
- **`controller.ts`.** The exemptions (RGP-D13).

## Tests

- **Data.**
  - The six rows match `proposed_data` byte for byte, are schema-valid and carry no `raw`.
  - The other 34 running-grapple rows are unchanged.
- **Endings.**
  - The three new lying actors end in 49 and rise through the lying path.
  - A code-13 Two-Handed Facebuster (reference moveset fixture) ends in 48 with stance 12519.
  - A lying code on a file outside `ACTOR_LYING_FILES` is ineligible.
- **Connect.** Per promoted family, a headless attempt connects at body contact 62 and 95 cm, or whiffs cleanly past
  the grab range (Bulldog at 89–95 cm).
- **Certificates.**
  - The 529 Singles certificates show `runningGrapple.front` for 21 movesets and `back` for all 23.
  - Al Snow and Essa Rios have `front` null.
  - Ground openers stay 4,186.
  - `runningGrappleSupported: false` gives nulls.
- **Hook.** The two locks: the certificate null, or the hook false, keeps a CPU from starting a running attempt.
  Humans are unaffected.
- **Action and policy.**
  - Band and aim edges.
  - The once-per-run token.
  - No action against lying, engaged, running (3/4), attempting (80) or blocking (107) targets.
  - Easy, normal and hard presets.
- **Probe.** RGP-D12 band confirmation.
- **M10-08.** Re-baselined digest, 55/55 pair determinism and attempt counts reported per difficulty.
- **Browser** (dev combat, Chromium).
  - A forced-token hard CPU (Austin) runs the opening Swinging Neck Breaker against a standing human.
  - A human Monkey Flip and a Head Scissor Takedown 01 end with the actor lying and getting up.
  - A Bulldog from behind connects.

## Verification gate

```bash
npm run typecheck
npx vitest run --maxWorkers=2
npx vite build --outDir /tmp/vpg-rgp-build --emptyOutDir
# combat Playwright (port 4175, PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH), dev combat + production
```

`dist/` stays untouched. Record these in the handoff:

- the new certificate digest;
- the new M10-08 digest;
- the startup file counts (914 / 537, unchanged).

## Open questions

1. RGP-D1: the V2 run clause, which decides Head Scissor Takedown 01 (RGP-D3).
2. RGP-D9: Two-Handed Facebuster placement option (a) `[-0.04, 0, 0.46]` or (b) `[0, 0, 0.42]`.
3. RGP-D11: the preset values, and whether to add the deferred run-up rule (alternative b) so CPUs also use slot 105.
