# Whip-throw and perch-grab polish (Phase A2)

**Status: integrated (`WP-D1..WP-D9` approved and merged 2026-12-19, `388f3d6a` / `e2af454c`, Orca Run `run_f042453815a7`).** The [evidence packet](../animations/whip-perch-polish-packet.md) holds the methods, measurements and contact sheets. The [machine-readable evidence](../animations/whip-perch-polish-packet/analysis.json) holds the exact rows (`proposed_data`). Base: `main` `ea2b5bca`.

This spec covers every whip throw and perch grab still gated after Batch 5 ([CHAINED-COUNTERS-TB-SPEC](CHAINED-COUNTERS-TB-SPEC.md) CT-D3 and CT-D6):

- the 13 low-confidence whip throws;
- the Double Handed Choke Lift (3202);
- the hold and pin continuations 3133, 3253 and 3363, with 3203 as the reference;
- Rack Em Up (4230) and Super Back Drop (4250).

The review uses the roster's skinned meshes. `steve_austin.glb` and `aki_man.glb` are posed by the renderer's Form L retarget (maximum joint error 6.7e-08 m), in both pairings. The RAW is WAR B2 ring meshes (`ring-standard.glb` under the `matchArenaPresets.ts` group wrappers) supply the ring. All Blender work ran headless (Blender 5.0.1, factory startup).

## Summary

| Group | Pass mesh review and promote | Stay gated |
| --- | --- | --- |
| 13 low-confidence throws | **9**: Abdominal Stretch 3132, Back Toss 3152, Hurracanrana 3222, Powerslam 3302, Mountain Bomb 3342, Scissor Sweep 3352, Sleeper Hold 3362, Tilt A Whirl Sideslam 3432, Crippler Crossface 3482 | 4: Shoulder Back Toss 3162, Lou Thesz Press Knuckle 3242, Lou Thesz Press Pin 3252, Spinebuster 3392 |
| Double Handed Choke Lift 3202 | **1** (with a per-edge override for 3203) | — |
| Continuations 3133 / 3253 / 3363 | **2**: 14841 (3133) and 14856 (3363) | 1: 14783 (3253; its opener 3252 stays gated) |
| Perch grabs | **1**: Super Back Drop 4250 (needs the WP-D8 torso-only arc rule) | 1: Rack Em Up 4230 |

The Crippler Crossface's own continuation 3483 (15000) also promotes. The Choke Lift's shared receiver 13808 keeps its `likely` row; the whip edge gets a per-edge override.

Startup preload changes by **+0** files under CT-D9. The startup set is built from the movesets, not from the allow-lists. All 93 in-scope files (catch actors, throw pairs, the six continuation pairs and the three perch pairs) are already in the Singles startup union, which stays at 914 files, and none has a clip gap. Strategy A on-demand loading would also add +0 at startup. Every route is human-only, so CPU behaviour and M10-08 are unaffected. The 529 Singles certificates keep their counts, but one certificate test asserts the CT rows and must move to this packet's rows (WP-D9).

## Decisions awaiting approval

### WP-D1 · Whip-throw placement rule and the 14 placements

**Recommended.** Replace the receiver placements of the 14 gated throws with the packet's rows:

- 10 rows become `likely`: the nine promoted low throws and the Choke Lift.
- 4 rows stay `hypothesis` (WP-D5, WP-D6). The two Lou Thesz presses keep their CT values.

Each placement minimises, on both mesh pairings (the worse pairing counts):

```text
J = score + max(0, snap_median − 20 cm) / 10 + |yaw − 180°| / 20
score = core / 10 + grip                           (the CT definition)
```

The terms:

- **core** is the mean count of overlapping core-triangle pairs per frame, legs-on-core included except for the two leg-grip throws.
- **grip** is the nearer attacker hand's (or, for leg grips, foot's) mean gap to the receiver over its best 40 % window of frames.
- **snap** is the CT-D2 receiver entry adjustment. It is replayed for every census contact that the real `connectCatch` produced.

The search runs on a lattice with x and d in 4 cm steps and yaw in 5° steps, bounded to yaw 160–200° and d ≥ −0.10 m:

- pass 1 covers x ±0.32 m and d ±0.24 m around the CT value;
- up to four extension rounds re-search around any optimum that has an unsearched in-bound neighbour.

A throw becomes `likely` and joins the allow-list only when it passes all five tests:

| Test | Requirement |
| --- | --- |
| W1 | Optimum is interior. |
| W2 | Fit is inside the shipped envelope: score ≤ 3, grip ≤ 3 cm, core ≤ 11.62 (the worst approved control on the same metric, Body Press Drop). |
| W3 | Every census run with a contact connects (snap ≤ 45 cm horizontal and ≤ 15 cm vertical). |
| W4 | The ending preflights: a release, or a continuation fit with ≤ 5 cm residual and ≤ 5 cm actor step. |
| W5 | The catch window opens before the runner passes the catcher (t3 < 16). |

| Throw (receiver file) | CT [x, d] m / yaw | Proposed [x, d] m / yaw | Score CT → proposed (core, grip cm) | Snap median cm | Engine entries HEAD → proposed | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 3132 Abdominal Stretch (14839) | [0, 0.58] / 180 | [0.08, 0.66] / 175 | 3.07 → 0.85 (6.1, 0.24) | 39.5 → 33.0 | 10/10 → 10/10, hold reached 10/10 | likely |
| 3152 Back Toss (14872) | [0, 0.78] / 180 | [−0.08, 0.98] / 180 | 1.55 → 0.22 (0.9, 0.13) | 11.3 → 12.6 | 10/10 → 10/10 | likely |
| 3202 Double Handed Choke Lift (14870) | [0, 0.78] / 180 | [0.16, 0.74] / 180 | 0.47 → 0.74 (6.8, 0.06) | 44.4 → 38.9 (max 44.5 → 43.5) | 6/6 → 6/6, hold 6/6 | likely |
| 3222 Hurracanrana (14944) | [0, 0.10] / 180 | [−0.16, 0.50] / 185 | 8.43 → 0.59 (2.5, 0.34) | 31.2 → 21.1 | 6/6 → 6/6 | likely |
| 3302 Powerslam (14892) | [0, 0.80] / 180 | [−0.28, 0.16] / 180 | 4.26 → 0.82 (5.1, 0.31) | none connect → 21.1 | **0/6 → 6/6** | likely |
| 3342 Mountain Bomb (14929) | [0, 0.82] / 180 | [−0.08, 0.82] / 185 | 4.54 → 1.52 (7.2, 0.80) | 14.3 → 14.9 | 10/10 → 10/10 | likely |
| 3352 Scissor Sweep (14882) | [0, 0.10] / 180 | [0.04, 0.78] / 180 | 3.93 → 0.26 (0.0, 0.26) | 30.3 → 20.3 | 6/6 → 6/6 | likely |
| 3362 Sleeper Hold (14854) | [0, 0.66] / 180 | [−0.12, 0.74] / 180 | 1.93 → 0.09 (0.4, 0.05) | 33.9 → 30.6 | 10/10 → 10/10, hold 10/10 | likely |
| 3432 Tilt A Whirl Sideslam (14966) | [0, 0.66] / 180 | [−0.12, 0.58] / 165 | 1.29 → 1.18 (10.4, 0.14) | 30.3 → 19.9 | 6/6 → 6/6 | likely |
| 3482 Crippler Crossface (14998) | [0, 0.70] / 180 | [0.08, 0.82] / 175 | 1.11 → 0.35 (1.3, 0.22) | 24.8 → 16.6 | 10/10 → 10/10, hold 10/10 | likely |
| 3162 Shoulder Back Toss (14875) | [0, 0.66] / 180 | [0.20, 0.66] / 160 | 17.51 → 3.71 (5.7, 3.14) | 26.6 → 41.7 | 6/6 → 6/6 | hypothesis |
| 3392 Spinebuster (14950) | [0, 0.82] / 180 | [0.24, 0.74] / 170 | 3.37 → 1.91 (17.2, 0.19) | 6.0 → 21.5 | 10/10 → 10/10 | hypothesis |
| 3242 Lou Thesz Press Knuckle (14984) | [0, 1.24] / 180 | kept | 3.32 | no contact | 0 contacts | hypothesis |
| 3252 Lou Thesz Press Pin (14781) | [0, 1.14] / 180 | kept | 8.79 | no contact | 0 contacts | hypothesis |

How to read the engine column:

- "Engine entries" is entries over the probe runs that produced a catch contact. The census probe enables every throw and widens `ready` so that hold endings can be observed.
- "HEAD" uses the CT placements; "proposed" uses these rows plus WP-D3 and WP-D4.
- No run reports an error. The only gaps are the HEAD hold stops (WP-D3), and the proposed runs have none.

**Evidence.**

- The contact sheets `whip_a.png` and `whip_b.png` show the entry update, peak at the CT and proposed placements, peak side view, impact, and hold frame 0 or the last sample.
- At the CT placement, the receiver sits inside the attacker in the Powerslam and Mountain Bomb peaks (core 37–40 on the two pairings). At the proposed placement the receiver lies across the shoulder (core 5.1 and 7.2).
- At the Hurracanrana CT placement (d 0.10 m) the bodies overlap (core 20) and the leg grip is 6.4 cm off. At the Scissor Sweep CT placement the leg grip is 3.3 cm off. The proposed placements close the leg grips to 0.34 cm and 0.26 cm.
- No promoted throw exceeds the core of the worst approved control (11.62). Release seams are listed in the packet.

**Alternatives.**

1. Keep the CT line convention (x = 0, yaw 180) and refit d only. The best placements on that line leave five of the ten throws above the core envelope: Abdominal Stretch 20.0, Hurracanrana 13.7, Powerslam 12.3, Mountain Bomb 36.4 and Sleeper Hold 14.9. The Choke Lift's best line placement (d 0.86 m) connects in none of its 6 census runs with a contact.
2. Keep the CT values for the Choke Lift. They give a better mesh score (0.47 against 0.74), but the snap margin is only 0.5 cm under the 45 cm entry limit.
3. Use the first-40 % grip window of the CT packet. It mis-scores grips that form later in the clip. Sleeper Hold at the CT placement scores 12.1 cm in the first window against 0.93 cm in its best window, and Powerslam at the proposed placement 10.8 against 0.31 cm.

**Open questions.**

- The yaw changes (Mountain Bomb 185°, Hurracanrana 185°, Abdominal Stretch and Crippler Crossface 175°, Tilt A Whirl Sideslam 165°) show as an entry turn of up to 15°.
- Scissor Sweep moves from d 0.10 to 0.78 m and Powerslam from 0.80 to 0.16 m (x −0.28). Both were checked visually; approve them knowingly.

**Gate impact.**

- CPU: none. `StandingCounters` returns for non-human actors.
- M10-08: unchanged; no scripted-human presses.
- 529 certificates: see WP-D9.
- Startup preload: +0 under CT-D9 and under Strategy A.

### WP-D2 · Allow-list additions (`whipCatches.ts`)

**Recommended.** Add the 10 promoted throws to `approvedThrowRecords`:

`[3132, 472]`, `[3152, 479]`, `[3202, 493]`, `[3222, 497]`, `[3302, 522]`, `[3342, 531]`, `[3352, 533]`, `[3362, 535]`, `[3432, 556]`, `[3482, 567]`

Four of them end in holds (3132, 3202, 3362, 3482) and need WP-D3 and WP-D4. Without them, `ready` rejects these four and they stay unplayable.

**Evidence.** W1–W5 all pass. The proposed probe entered every census run with a contact, with no gaps. The four holds reached 72/73 and released to 1/49.

**Alternatives.** Promote only the six release throws now and the holds after WP-D3. Or leave out Back Toss and Mountain Bomb, the two throws whose entry snap median rises (by 1.3 and 0.6 cm).

**Open questions.** None beyond WP-D1.

**Gate impact.** Human-only. The startup preload already contains every catch actor, throw pair and continuation pair (CT-D9), so +0. Certificates: WP-D9.

### WP-D3 · Standing-counter readiness for hold and pin endings (`strikePreview.ts`)

**Recommended.** The standing-counter `ready` callback currently accepts only `release` endings and the slot-70 link. It should also accept a `hold` or `pin` ending when all of these hold:

- the continuation's actor and receiver clips load;
- the continuation receiver has a finite placement;
- `fittedContinuationParents` maps the continuation actor file to the opener actor file.

The probe used exactly this rule. It is needed by 3132, 3202, 3362 and 3482.

**Evidence.**

- HEAD `ready` returns false for all four.
  - For 3132, 3362 and 3482, `frontGrappleClips` finds no catalog placement for the continuation receivers 14841, 14856 and 15000. It reports "Missing standing counter playback" against the opener's receiver file.
  - For 3202 the plan resolves, because 13808 has a placement, but the ending is a hold.
- With `ready` widened to let every hold through (census probe), 3132, 3362 and 3482 enter. They reach the end of the opener and then stop in 91/92 with "Missing hold continuation" in 10/10 runs each. The Choke Lift hands off to 3203, with the 39.1 cm receiver jump that WP-D4 removes.
- With the rule plus WP-D4, every proposed run of the four hands off to 72/73 and releases to 1/49.

**Alternatives.** Accept every hold/pin ending whose continuation resolves, without the fitted-edge check. At HEAD that would draw 3132 and 3482 through the uncorrected end turn, with actor pelvis jumps of 33 cm and 25 cm. Alternatively, keep holds gated.

**Open questions.** Whether pins (68/69) should share the rule now. No promoted throw ends in a pin; only 3252, which stays gated.

**Gate impact.** `ready` is evaluated only for human standing counters, so there is no CPU or M10-08 change and +0 preload. A test should cover a hold without a fitted edge staying rejected.

### WP-D4 · Continuation edges and receiver rows (`pairedHandoffs.ts`, `animations.json`)

**Recommended.**

1. Add these `fittedContinuationParents` edges (continuation actor file ← opener actor file):

   | Edge | Override |
   | --- | --- |
   | 14840 ← 14838 (3133) | null |
   | 14855 ← 14853 (3363) | null |
   | 14999 ← 14997 (3483) | null |
   | 13807 ← 14869 (3203) | `{ translation: { x: 13, y: 0, z: 29 }, yaw: 172.7 }` |

2. Add the receiver rows:

   | Receiver | Placement [x, d] m / yaw | Status |
   | --- | --- | --- |
   | 14841 | [0.13, −0.18] / 176.6 | likely |
   | 14856 | [−0.14, 0.74] / 178.9 | likely |
   | 15000 | [0.08, 1.07] / 174.8 | likely |
   | 14783 | [0.00, 0.52] / −179.6 | hypothesis |
   | 14986 | [0.00, 1.24] / −179.9 | hypothesis |

   The two `hypothesis` rows rest on the CT opener placements of gated throws. Their edges (14782 ← 14780 and 14985 ← 14983) wait until the parent is enabled.

3. Leave 13808's `likely` catalog row (0.18 / 178.5) unchanged. It fits the existing ground-grapple edge 13805 → 13807 at 1.24 cm.

**Evidence.**

- Each receiver is fitted under the CS-D1 rebase model to the opener receiver's last drawn sample at the proposed opener placement (the CT values for the two gated presses). Residuals: 0.94 (3133), 0.94 (3363), 1.93 (3483), 4.93 cm (3203), 1.53 (3253) and 2.35 cm (3243).
- Loop wraps are ≤ 3 cm with end turn 0.
- Engine hand-offs (proposed probe, maximum joint jump):

  | Continuation | Attacker (cm) | Receiver (cm) |
  | --- | --- | --- |
  | 3133 | 11.1 | 4.0 |
  | 3203 | 3.7 | 19.7 (39.1 in the HEAD census: CT opener placement, no edge) |
  | 3363 | 11.7 | 13.1 |
  | 3483 | 9.7 | 7.9 |

  All are within the 20 cm per-update step that CS-D4 eases releases at.
- With the catalog row and no edge, the rebase leaves a 15.6 cm receiver step at the CT opener placement; the HEAD census draws it as a 39.1 cm jump. Hence the per-edge override, fitted at the proposed opener placement.
- Releases from the loops are 14–38 cm (attacker to stance) and 50–62 cm (receiver to lying 12877) at the best yaw. Both are eased by CS-D4 and are the same class as existing holds.

**Alternatives.** Give 13808 one catalog placement shared by both parents; the ground-grapple edge's fit would then degrade from 1.24 cm. Or leave the Choke Lift's hold seam at its HEAD value of 39 cm.

**Open questions.** The Choke Lift's 19.7 cm receiver jump at hold frame 0 sits at the edge of the CS-D4 step. The 4.93 cm residual is a pose difference between the whip opener's end and 13808's first sample, not a placement error.

**Gate impact.** Hold files are already in the startup union (+0). No CPU or M10-08 effect.

### WP-D5 · Lou Thesz Presses stay gated (3242, 3252)

**Recommended.** Keep both off the allow-list, with their CT placements at `hypothesis`. Defer their continuation edges.

**Evidence.**

- Both throws have t3 = 16 on held slot 92: the window opens 24 (3242) or 16 (3252) updates after the press.
- The whipped runner passes the catcher before the window opens, so none of the census runs (8 for 3242, 12 for 3252) has an in-window contact.
- The mesh-only optimum drifts to d 1.6–1.7 m with nothing to anchor it.
- The CT packet called 3242's ending untraced. At HEAD it resolves to hold 72/73 with continuation 3243 (14985/14986, 20 updates), because 3242 has been a continuation parent since the initial import.

**Alternatives.** A lead-time capture for held whip throws: predict the runner's time to contact and accept it while it is still well beyond the 150 cm runner capture. This needs its own CT-D1 change and probe; it is not proposed here.

**Open questions.** Whether the presses should use a different VPG route, such as a running-attack counter.

**Gate impact.** None.

### WP-D6 · Shoulder Back Toss and Spinebuster stay gated (3162, 3392)

**Recommended.** Keep both gated with the `hypothesis` rows from WP-D1.

**Evidence.**

- **Shoulder Back Toss:** at the CT placement the hands never reach the receiver (grip 17 cm). The best in-bound fit sits on the yaw bound (160°, a 20° turn at entry), so W1 fails, and its grip of 3.14 cm misses W2. The optimum lies beyond the bound, at a larger entry turn.
- **Spinebuster:** core stays at 17.2 overlapping pairs per frame against the 11.6 envelope.

**Alternatives.** Allow a larger entry turn for 3162 (for example, a render-side turn blend). Accept core 17 for 3392.

**Open questions.** None.

**Gate impact.** None.

### WP-D7 · Rack Em Up stays gated (4230, record 714)

**Recommended.** Do not add 4230 to `isApprovedPerchGrab`. Keep its placement at `hypothesis`. Record 714's `reversible` flag needs no handling: a perch grab starts directly (prepare kind `turnbuckle` in `standingCounters.ts`), and only `grapples.ts`, `chainedGrapples.ts` and `reversals.ts` read the flag. Record 714's reversal-variant row is `reversible 1` with all six style offsets 0. If 4230 is ever enabled, add a guard test that the 136/137 perch route never consults `reversible`.

**Evidence.**

- The CT-D6 arc replay reproduces all 48 engine verdicts.
- The attacker arc fails at all 8 corner/perch checks: left fingers 43.3 cm and head 26.6 cm through the rope plane.
- The receiver arc fails at all 8: right foot 67.9 cm, as the receiver is racked astride the top turnbuckle.
- On the B2 meshes, the attacker's head, chest, abdomen, pelvis, arms and legs overlap the ropes in 52–53 updates of the 56-update move. The ropes pass through the torso in the close-ups.
- Moving the attacker back from the corner along its facing, with the receiver on the perch, reduces the crossing by about 7 cm per 0.10 m. The figures below are the worst of the 8 checks, from the packet's offset sweep:

  | Moved back by | Torso rope excess (cm) | Any-joint rope excess (cm) | Hand-to-receiver joint gap, best 40 % window (cm) |
  | --- | --- | --- | --- |
  | 0 | 26.6 | 43.3 | 14.8 |
  | 0.10 m | 19.6 | 36.2 | 17.4 |
  | 0.20 m | 12.5 | 29.1 | 20.4 |
  | 0.30 m | 5.4 | 22.1 | 25.9 |

  The joint gap is measured between joint centres; at the catalog placement the mesh grip is 1.4–1.6 cm. Extrapolating, clearing the torso needs about 0.38 m, and the hands are already 11 cm further from the receiver at 0.30 m. No placement clears the ropes and keeps the grip.

**Alternatives.** Enable it anyway with the arc check bypassed for 4230 (visible rope clipping through the attacker for most of the move). Or retarget the clip to the B2 corner.

**Open questions.** None.

**Gate impact.** None.

### WP-D8 · Super Back Drop: torso-only perch arc, allow-list and `likely` (4250, record 716)

**Recommended.**

1. Replace CT-D6's all-joint arc rule in `clearPerchArc` with a torso-only rule for every approved perch grab:
   - the 30 cm post clearance and the rope-plane rule (receiver tolerance 4 cm) apply to pelvis, lower abdomen, upper body, neck and head;
   - the post rule applies only below the B2 post top (231.3 cm);
   - the last pelvis must stay inside the ring.
2. Add slot 142 / master 4250 / record 716 / files 15724/15725 to `isApprovedPerchGrab`.
3. Mark 15725's unchanged placement ([0, 1.00] / 0) `likely`.

15724 is already in `ACTOR_LYING_FILES`.

**Evidence.**

- At HEAD the attacker and receiver arcs both fail 8/8: the attacker's fingers are 29 cm over the rope plane while reaching up, and the receiver's dangling right foot is 71 cm past it.
- The torso-only rule passes 8/8 on both sides. The control Throw (4240) passes 8/8 under both rules. Rack Em Up still fails it: attacker head 26.6 cm, receiver pelvis 8.3 cm.
- On the B2 meshes:
  - the attacker's torso never touches a rope; the attacker's hands, feet and legs overlap the ropes in 58–61 updates of the 124-update move while climbing and standing on them;
  - the receiver's feet rest on the turnbuckle pads;
  - the receiver's right hand enters the post mesh by **5.3–6.6 cm for 14–19 updates** (deepest at receiver samples 54–55, gripping the post top). This is the one visible defect.
- Skinned contact at the placement scores 1.79 on the worse pairing (core 5.1, grip 1.3 cm), inside the whip envelope.
- Entry seams from the stable perch (state 10 step 3): receiver 1.8–2.0 cm; attacker 20 cm, the same approach-to-frame-0 seam as the approved Throw. The receiver's authored first sample is 0.91 cm and 1.0° from the perch pose, so no entry-angle or preflight tweak is needed beyond the arc rule.
- Ending seams:
  - attacker code 20 → 49 / 12877, turn −21.8°: 4.0 cm jump, then at most 17.8 cm per update while rising;
  - receiver code 28 → 12885, turn −45°: 8.0 cm.
- Canvas penetration is ≤ 6.0 cm; the control's is up to 7.3 cm.

**Alternatives.**

1. Keep 4250 gated until its clip is retargeted to the B2 post.
2. Enable it with a 4250-only exemption, keeping CT-D6 for Throw.
3. Use torso-only ropes but the all-joint post rule below the post top. This still rejects 4250 at 8/8 checks: a receiver joint comes within 9 cm of the simulated post below its top (21 cm inside the 30 cm clearance).

**Open questions.** Whether the hand-in-post defect (about half a second, at the post top) is acceptable.

**Gate impact.** Human-only, +0 preload: the three perch pairs are already in the Singles startup union (CT-D9). The certificates' perch slots are unchanged. A Phase B test should pin the three grabs' verdicts under the new rule.

### WP-D9 · Gates and tests for Phase B

**Recommended.** Phase B keeps the gates:

- typecheck;
- the full Vitest suite with `--maxWorkers=2`;
- 110 M10-08 replays byte-identical (`4fe3acbc...`);
- the 529 Singles certificates unchanged at 4,186 ground openers;
- Chromium.

Specific test changes:

- Update `tests/combat/singlesRoster.test.ts` "certifies the staged CT-D9 candidates and all 28 catalog placements…". It asserts every CT row's values and `hypothesis` status; it should read this packet's 20 rows for the changed receivers and their statuses.
- Add standing-counter tests for the 10 new throws (entry, hold hand-off) and for the WP-D3 rejection case.
- Add perch tests pinning 4240 and 4250 passing and 4230 failing under WP-D8.

**Evidence.** The probe reports `distinct_startup_files` 914, with all 93 in-scope files in that union and no missing file or clip gap. The gate figures are from [HANDOFF](../HANDOFF.md) (Phase B1 entry).

**Alternatives.** None.

**Open questions.** None.

**Gate impact.** As stated.

### WP-D10 · Follow-ups (no approval needed)

These were recorded while measuring and are out of this phase's scope:

- **Approved controls.** In the same census:
  - Spinebuster Slam (3212, approved) never connects (0 of its 6 runs with a contact);
  - Hard Powerslam (3312) connects 4/6;
  - Front Special Grapple (3512) has no in-window contact in its 12 runs (t3 = 17, a late window).

  A later packet could refit 3212 and 3312 with the WP-D1 rule.
- **Release pop.** Every whip and perch release that returns the attacker to state 48, approved ones included, shows a 68.7–77.0 cm drawn step within the next ten updates. The step happens at the 48 → 1 switch (12519 or 12157 → 11737). Releases straight to 49 (Mountain Bomb, Samoan Drop, Super Back Drop) step at most 17.8 cm.
- **Lou Thesz Presses.** A lead-time capture (WP-D5).
