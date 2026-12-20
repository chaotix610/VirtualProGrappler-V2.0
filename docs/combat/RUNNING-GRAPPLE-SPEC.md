# Running grapples (slots 104/105, source labels 160/161)

**Status: integrated (`RG-D1..RG-D11` approved with the widened `50 cm` `RG-D4` snap bound and merged 2026-12-19, `cc808a5e` / `9811e74f`, Orca Run `run_61dad3957048`).**
The [evidence packet](../animations/running-grapple-packet.md) contains the
source selectors, clip identities, the attempt measurements, the Blender-verified
receiver placements, seams, ring fit, the engine probe and the M10-08 replay
scan. The [machine-readable evidence](../animations/running-grapple-packet/analysis.json)
supplies the exact rows (`proposed_data`). The table and decisions below record
the original integration.

**Contact input update (2026-12-20).** A human runner can tap A in current grab
reach or on the run step that brings them into body contact. The attempt
starts at the authored contact portion of the clip. Holding A on approach
still plays the full start. Loading preserves the accepted move and rearms
the physical controls. A pause, blur, or writer change invalidates the
pending input through the normal host input boundary. Use
[the promotion spec](RUNNING-GRAPPLE-PROMOTION-SPEC.md) for certified CPU
behavior and current placements.

| Area | Evidence at the baseline | Proposed Singles treatment |
| --- | --- | --- |
| Input | `StrikeInput.running` handles B, L and R. A held while running does nothing: the runner stops at body contact (62 cm) and no engagement forms. | A human voluntary runner holding A starts a running attempt in `80` (RG-D2, RG-D11). |
| Attempt | Each master's `--K` start record owns the clip, the window and the effects. 14 start files share 11904's content, which has no engine row or file-map entry. | Play the master's own start file with root motion and its timing row. 11904 stays unmapped (RG-D3). |
| Connect | `-1A` (master + 2) is the move. `-2A` (master + 4) has no traced selector. No record is reversible and every record works on a giant. | Connect through `catalog.masters` into `85/86`. No reversal roll, no giant substitution, no `-2A` (RG-D4, RG-D5). |
| Placement | All 40 receivers have only the catalog's assumed `[0, 0, 0] / 0` (score 7–83, bodies inside each other). | Write the 40 measured rows: 7 `likely`, 33 `hypothesis`. Play only `likely` (17 of 46 playable entries) (RG-D6). |
| Endings | 11 kneel, 3 stance, 5 lying and 1 code-13 actor endings. All receivers end lying. | `attackEnding`, kneel via 12157, five new `ACTOR_LYING_FILES` (RG-D7). |
| 107 block | The source turns a blocked running attempt into the defender's slot 90 → 91/92. 13 playable defenders own a gated throw. | Use the 108/109 block counter for every front block; rear contact bypasses. Defer the 91/92 route (RG-D8). |
| Ring | 1–48% of in-ring starts fit without a wall slide. | Shared paired boundary with the CT-D2 snap rules; apron, cornered and lying targets excluded (RG-D9). |
| Loading | 914 startup files. On-demand staging pauses match time for one update. | Stage the three files at the press. Startup and the 529 certificates do not change (RG-D10). |
| CPU | 110 replays: no runner ever holds A, and no runner meets a blocker. | Human-only now; certified CPU opt-in later (RG-D11). |

Labels. **Data** and **Measured** cite the packet. **VPG design** marks an
engine rule the source does not give. An implementation of a VPG-design stand-in
carries `// UNVERIFIED: RUNNING-GRAPPLE-SPEC RG-Dn`.

## Design decisions

### RG-D1 · State machine: reuse `80` and `85/86`; leave 160/161 unallocated

- **Recommended.**
  - A running grapple is `3 → 80 → 85/86`.
  - The attempt is a third variant of `Grapples`' attempt in `GRAPPLE_ATTEMPT` (`80`), beside the ordinary
    grab and the CT-D1 whip catch. It is `running`, stores its master, slot, timing and attempt-content
    reference, and uses steps 3 (before the window) and 4 (in the window), as the catch does.
  - The connect plays the master's `-1A` pair in `MOVE_ACTOR / MOVE_RECEIVER` (`85/86`) under a new
    `EngagementKind` `"running"`. This scopes the entry rebase, diagnostics and the human gate, and lets the
    CPU trace tell running grapples from other moves.
  - Do not allocate states 160/161. Do not change `inTransition` (neither `80` nor `85/86` is in it) or
    `SHARED_BOUNDARY_STATES` (`85/86` are already in it).
  - A wrestler in a running attempt is not a target for another wrestler's ordinary grab, whip catch or
    running grapple: exclude `80` with the running variant from `TARGET_STATES` use. Strikes and collisions
    still apply.

```text
          A down this and last update, voluntary run, eligible target ahead (RG-D2)
 3 RUNNING ──────────────────────────────────────────▶ 80 GRAPPLE_ATTEMPT, running variant
                                                      │ step 3: start clip with root motion
                                                      │ step 4: start-record t3..t4 (RG-D3)
                                                      │
          contact + preflight, target not blocking    ├─────────────▶ 85 MOVE_ACTOR / 86 MOVE_RECEIVER
          (RG-D4, RG-D5, RG-D6)                       │               engagement "running", -1A pair
                                                      │                  │ shared completion (RG-D7)
                                                      │                  ├─▶ actor: 48 → 1 | 48 kneel (12157) → 1 | 49
                                                      │                  └─▶ receiver: 49 knockdown → recovery
          front contact on a 107 blocker, age ≤ 4     ├─────────────▶ 108/109 block counter (RG-D8)
          (rear contact bypasses the block)           │
          no contact in the window, or preflight fails└─────────────▶ start clip plays out (end code 1) → 48 → 1
```

- **Evidence.**
  - States 160/161 are not defined at HEAD [Data].
  - Their source handlers (`0x80129f04`, `0x8012a034`) are untraced, and 161's only traced setter goes to
    `81/82`. The slot map routes running grapples into `85/86` ("no lock-up") [Data].
  - VPG already uses some source numbers for other states. For example, `RUN_HURDLE` is VPG state 159, while
    source 159 is "running up to a wrestler on the mat". New numbers could collide again.
  - `85/86` already have paired boundary handling, and `80` already hosts two attempt variants with a timing
    row and window steps (`grapples.ts`, `grab.catch`).
- **Alternatives.**
  - (a) Allocate `160/161` as VPG state IDs for the connect, matching the HFSM-blueprint label. This
    duplicates `85/86` playback and boundary code with no trace behind it.
  - (b) Reuse engagement kind `"move"`. Simpler, but the entry rebase and CPU trace cannot tell the route
    apart.
  - (c) Leave a running attempt targetable by ordinary grabs. This lets a lock-up start on a wrestler who is
    sliding forward at 5–12 cm per update.
- **Open questions.**
  - Should a simultaneous ordinary grab by the target, with the target in `80` step 4 inside 3 updates, give a
    swapped lock-up as it does today for two standing grabbers? The recommendation lets the running grapple
    win, because the source says a running grapple has no lock-up. This is untraced.
- **Gate impact.**
  - CPU: none.
  - M10-08: none. No new state or kind is reachable without the human input.
  - 529 certificates: none.
  - Startup preload: none.
  - The state map must be rebuilt after integration to show the new `3 → 80` and `80 → 85/86` edges.

### RG-D2 · Input and eligibility

- **Recommended.**
  - In `StrikeInput.running`, after the existing B branch, accept A only when all of these hold:
    - the wrestler is a human;
    - the run is voluntary (the existing `run.bits & 0x20` early return already excludes a whipped runner);
    - A is down this update and was down last update (`pad.down & A && pad.downLast & A`);
    - there is no weapon.
  - Take `body.focus` as the target if it is all of these:
    - available, with no engagement and not `inTransition`;
    - on the same surface (ring mat or floor);
    - standing in the grab `TARGET_STATES` set, including `107`;
    - not lying, not cornered (`24`, or a stuck runner with `run.bits & 0x28`) and not on the apron.
  - Choose the slot at the press with the packet's facing test:
    - 104 when the target faces the runner (`|wrap(targetYaw − (bearing(runner → target) + 180))| ≤ 90°`);
    - 105 otherwise.
  - Resolve `availableAttack(moveset, slot)` to master `M`. The press is eligible only if all of these hold:
    - the moveset has the slot;
    - `M` is one of the 20 running-grapple masters;
    - `M + 2` resolves;
    - its receiver placement passes the RG-D6 gate.
  - An ineligible press does nothing, so the runner keeps running exactly as at HEAD.
- **Evidence.**
  - Slot 104 and 105 rows: "A down this and the last update while running", "not while being the whipped
    runner", and 105 needs "attacker behind the target" [Data].
  - The source also names cornered (108/130) and apron (145) routes, and source state 159 for a lying target.
  - All 46 playable slot entries resolve to one of nine masters [Measured].
  - The HEAD probe shows the A press is inert today, so an ineligible press keeps today's behaviour.
- **Alternatives.**
  - (a) Start the attempt for every wrestler and let a gated move always miss. This shows the whiff
    animation but no move for 29 of 46 entries.
  - (b) Choose the slot at contact instead of at the press. The start file can differ by slot, for example
    aki-man's 104 starts 16724 and 105 starts 16754, so the clip would change mid-attempt.
  - (c) Accept a fresh A press too. This is not the source input.
- **Open questions.**
  - Should the facing class be re-checked at contact? The recommendation keeps the press-time choice.
  - The cornered (108/130), apron (145) and lying-target (source 159) running routes need their own packet.
- **Gate impact.**
  - CPU: none, because the route is human-only (RG-D11).
  - M10-08: none. The scripted human never holds A while running (0 of 396,000 updates).
  - 529 certificates and startup preload: none.

### RG-D3 · Attempt clip, timing and miss recovery

- **Recommended.**
  - At the press, clear the run state and play `M`'s own start file (`--K`, the record's actor file) from the
    runner's root and yaw with root motion.
  - Take the clock from the start record's timing row:
    - length 54 (11904 content);
    - 56 (Neck Breaker, Bulldog);
    - 55 (Rock Spinning DDT, Face Crushers);
    - 47 (Two-Handed Facebuster).
  - The window is `t3..t4`: 20–21, 15–16 or 19–20. Step 4 is set inside the window.
  - Do not turn the runner toward the target. The attempt follows its heading, and the 80° aim cone (RG-D4)
    decides contact.
  - On a miss, the clip plays to its end (end code 1, with turn 0, or 20° for 16749), then `48 → 1`. A miss
    has no damage, spirit or stun.
  - Wall contact during the attempt uses the existing per-update body boundary with no rebound.
  - Leave 11904 out of the file map and the timing data. Runtime never plays it, because each family plays
    its own content-identical start file.
- **Evidence.**
  - The attempts carry the runner 2.4–2.8 m, 1.35–1.78 m of it by the window.
  - The first speeds (12.5 / 12.5 / 11 cm per update for 11904) match VPG run speed 2 (12 cm per update).
  - Each attempt starts 6.9–9.9 cm from the best run-cycle pose and ends 0.6–1.1 cm from stance after the
    engine turn (packet §4).
  - 11904 has no CSV row and a `clipGap` identity gap. Its 14 content twins have timing rows (packet §2).
- **Alternatives.**
  - (a) Map 11904 with `proposed_data.attempt_file_11904` (identity `grapple-attempt-kind-4`, timing copied
    from record 575 as `UNVERIFIED`) and play it for the 14 families. This saves nothing at runtime and adds a
    file whose timing is not source.
  - (b) Snap the runner's yaw toward the target at the press. This hides the source drift of 16684 and 16749
    that the placements (RG-D6) depend on.
  - (c) Cut a miss short at the window end and go straight to `48`. This leaves 0.9–1.2 m of the travel
    unplayed and gives a 20–28 cm pose jump to stance.
- **Open questions.**
  - The source attempt's own clock and its exit from a wall are untraced.
- **Gate impact.**
  - CPU and M10-08: none.
  - 529 certificates: none. The start files are not in `strikeClipFiles`.
  - Startup preload: none (RG-D10).

### RG-D4 · Contact sweep and atomic entry

- **Recommended.**
  - Inside the window, test the selected target once per update with `frontLockup.ts` `grabContacts`
    geometry:
    - either animated hand within `BODY_RADIUS × 0.8 + reach / 2` of the target's pelvis, chest or head;
    - horizontal pelvis gap ≤ 96 cm;
    - aim ≤ 80° about the runner's yaw.
  - Also run `sweptGrabContact` between consecutive window samples, with the attempt heading as the run
    direction. Take the first valid contact.
  - Before mutating either body, preflight all of these:
    - `M + 2`'s record, both files and their timing rows;
    - the `-1A` receiver placement (RG-D6);
    - both endings (RG-D7).
  - Keep the CT-D2 entry rules:
    - preserve the actor's drawn horizontal pelvis across the switch to `-1A` sample 0;
    - place the receiver with the approved actor-frame placement;
    - require at most 45 cm horizontal and 15 cm vertical receiver adjustment;
    - keep the initial root adjustment on the same side of every ring boundary and clear of the posts;
    - apply the render-only entry blend to both members;
    - enter `85/86` together, with paired push exclusion.
  - A failed preflight is a miss.
- **Evidence.**
  - A standing target on the heading line passes this test from D = 1–95 cm (11904, 16769), 6–80/90 cm
    (16684) and 6–90 cm (16749).
  - Body contact keeps D ≥ 62 cm, so in play the contact is decided at D ≈ 62–95 cm (packet §4).
  - The actor seam with the pelvis preserved is 4.5–6.6 cm (10.2 cm Neck Breaker / Bulldog, 8.6 cm
    Two-Handed Facebuster).
  - Every receiver's first pose is 0.9–4.5 cm from stance (packet §6).
  - Connect ranges with a ≤ 45 cm snap: Chin Breaker 57–95, Chokeslam 36–95, Swinging Neck Breaker 66–95,
    Face Crushers 12–90, Release German 26–95, Two-Handed Facebuster 1–87 cm (packet §5.2).
- **Alternatives.**
  - (a) A wider snap bound for running grapples (for example 50 cm). This covers Swinging Neck Breaker at
    body contact (62–65 cm), where 45 cm fails (see the open question).
  - (b) Point contact only, without the sweep. The window is two updates at 5–7 cm per update, so the sweep
    mostly matters for a target running toward the runner.
- **Open questions.**
  - Swinging Neck Breaker (9 owners) connects only from D ≥ 66 cm at the 45 cm bound. A target held at
    62–65 cm by body collision would see a miss. Accept that, widen the bound for this route, or let the
    runner's attempt pass through the 2 × 33 cm body push until the window?
  - The source's contact rule for state 80 step 8 is untraced.
- **Gate impact.**
  - CPU and M10-08: none.
  - 529 certificates: none.
  - Startup preload: none.

### RG-D5 · Move selection, giants and reversals

- **Recommended.**
  - Connect with `M + 2` resolved through `catalog.masters`. `availableAttack(…, 104)` returns `M`, whose
    `receiverFile` is the `-1A` actor file, so it must never be played as a receiver.
  - Never route `M + 4` (`-2A`).
  - No giant substitution: every record has `works_on_a_giant`, so the `grapples.ts:483` check passes. Andre
    receives the normal move, and performs Neck Breaker / Bulldog once RG-D6 promotes them.
  - No reversal roll, no t9 front swap and no immediate back reversal. A running grapple is countered only
    by the 107 block (RG-D8).
  - Damage 15 and spirit +3 / −2 come from the start record `M` and apply once, at shared completion. The
    `-1A` record carries zeros.
- **Evidence.**
  - All 60 records have `reversible = 0`, `t7 = t8 = t9 = 0` and flags `0x2000`. The start records carry
    damage 15, spirit +3 / −2; the `-1A` and `-2A` records carry 0 [Data].
  - COMBAT.md line 323 says there is "no lock-up and no reversal roll".
  - No traced code chooses master + 4 [Data].
- **Alternatives.**
  - (a) Route `-2A` when the facing class changes between press and contact (the opposite-facing reading,
    packet §7). There is no source selector, and 5 of 6 `-2A` contents only fit the other facing.
  - (b) Apply the CT-style giant fallback to 159/161 anyway. The data says no running record needs it.
- **Open questions.**
  - What is `-2A` for? The fits say it is the opposite-facing variant, and the catalog calls it "reversal".
  - Does the source apply the damage at the `-1A` hit frame (receiver `t10`, where present) rather than at
    completion?
- **Gate impact.**
  - CPU and M10-08: none.
  - 529 certificates: none.
  - Startup preload: none.

### RG-D6 · Receiver placements and the `likely` gate

- **Recommended.**
  - Replace the 40 assumed placements in `data/animations/animations.json` with
    `proposed_data.placements`, matched by file and catalog ID and copied verbatim: `translation_m`,
    `yaw_degrees`, `rotation_xyzw` and `status`, with no `raw`.
  - At runtime, play only `likely` `-1A` receivers. Check this at the press (RG-D2), and keep a hard check
    in preflight for `assets/animations/moves/running/running-grapple/`, like the ground gate at
    `strikePreview.ts:309`.
  - Promote families in this order after an in-play review:
    1. Bulldog (15 owners);
    2. Neck Breaker (5);
    3. Head Scissor Takedown 01 (4);
    4. Monkey Flip (3);
    5. Head Scissor Takedown 02 and Jump Swinging DDT (1 each).

| Record | Receiver | Placement (m / deg) | Status | Playable owners |
| --- | --- | --- | --- | --- |
| 576 Chin Breaker -1A | 16746 | [0, 0, 1.02] / 180 | likely | 0 |
| 579 Chokeslam -1A | 16706 | [0, 0, 0.86] / 180 | likely | 0 |
| 582 Head Scissor Takedown 01 -1A | 16691 | [0, 0, 0.96] / 180 | hypothesis | 4 |
| 585 Head Scissor Takedown 02 -1A | 16731 | [0, 0, 1.00] / 180 | hypothesis | 1 |
| 588 Hurracanrana -1A | 16711 | [0, 0, 0.70] / 180 | hypothesis | 0 |
| 591 Jump Swinging DDT -1A | 16736 | [0, 0, 0.86] / 180 | hypothesis | 1 |
| 594 Monkey Flip -1A | 16716 | [0, 0, 0.82] / 180 | hypothesis | 3 |
| 597 Neck Breaker -1A | 16686 | [0.30, 0, 0.88] / 180 | hypothesis | 5 |
| 600 Rock Spinning DDT -1A | 16751 | [−0.34, 0, 0.58] / 180 | hypothesis | 0 |
| 603 Running DDT 01 -1A | 16741 | [0, 0, 0.56] / 180 | hypothesis | 0 |
| 606 Running DDT 02 -1A | 16721 | [0, 0, 0.64] / 180 | hypothesis | 0 |
| 609 Sambo Suplex -1A | 16701 | [0, 0, 1.06] / 180 | hypothesis | 0 |
| 612 Swinging Neck Breaker -1A | 16726 | [0, 0, 1.10] / 180 | likely | 9 |
| 615 T-Bone Suplex -1A | 16696 | [0, 0, 0.78] / 180 | hypothesis | 0 |
| 618 Bulldog -1A | 16756 | [0.30, 0, 0.66] / 0 | hypothesis | 15 |
| 621 Face Crusher 01 -1A | 16761 | [−0.34, 0, 0.56] / 0 | likely | 4 |
| 624 Face Crusher 02 -1A | 16766 | [−0.34, 0, 0.56] / 0 | likely | 0 |
| 627 Half Nelson Suplex -1A | 16776 | [0, 0, 0.78] / 0 | hypothesis | 0 |
| 630 Release German Suplex -1A | 16781 | [0, 0, 0.74] / 0 | likely | 4 |
| 633 Two Handed Facebuster -1A | 16771 | [0, 0, 0.42] / 0 | likely | 0 |

  The 20 `-2A` rows (records 577 … 634) are all `hypothesis`, and RG-D5 never routes them. They are in
  `proposed_data.placements` and packet §5.2.

- **Evidence.**
  - Model:
    - The source stores grapple placements as a turn and a distance on the actor's forward line.
    - Running grapples follow the runner's heading.
    - `x` is minus the attempt's lateral drift at the window.
    - `d` is fitted in Blender along that line.
  - `likely` needs all four tests:
    - L1: the `-1A` role;
    - L2: an interior optimum;
    - L3: a medium fit (score ≤ 3, core ≤ 10, grip ≤ 3 cm);
    - L4: the opposite facing at least 0.5 worse.
  - Results: 7 `likely`, 33 `hypothesis`. The assumed `[0, 0, 0] / 0` scores 7.1–82.8.
  - Off the line, the mesh optimum mirrors the drift (+0.32…+0.48 m after 16684, −0.24…−0.32 m after 16749).
    The Face Crusher `-2A` receiver fits at −0.34 m (0.18) but not at 0 (13.82) (packet §5, §7).
- **Alternatives.**
  - (a) Also play `hypothesis` rows. Bulldog would play with core overlap 25.4 per frame and Neck Breaker
    with a 5.6 cm hand gap.
  - (b) Write only the 7 `likely` rows and leave the others `assumed`. This loses the measured values.
  - (c) Use the off-line grid optimum. It is under-determined and often sits on its boundary.
- **Open questions.**
  - Promotion criteria for close-contact moves (head scissors, DDTs, suplexes). The mesh proxy cannot tell
    an intended leg wrap from interpenetration.
  - Rock Spinning DDT fails only L4 (0.47 vs 0.39 for the opposite facing). Should its facing be decided by
    in-play review?
  - Half Nelson / Release German `-2A` prefers the same facing as its `-1A`.
- **Gate impact.**
  - CPU: none.
  - M10-08: none.
  - 529 certificates: placement data is outside `strikeClipFiles`, so the counts do not change.
  - Startup preload: none.
  - With the gate, 17 of 46 playable slot entries are enabled: Swinging Neck Breaker 104 ×9, Face Crusher 01
    105 ×4, Release German 105 ×4.

### RG-D7 · Endings and root rebases

- **Recommended.**
  - Dispatch through `PairedMoves` completion and `attackEnding` with the exact timing-row end code, turn and
    location.
  - Actor endings:
    - code 1 → `48` (Chin Breaker turn 45°, Face Crusher 01 −109.7°, Face Crusher 02 −90°);
    - code 2 → the existing pelvis-preserving kneel rise through `48/12157` (11 families);
    - lying (code 20 or 38) → `49` and the existing getting-up rise (`79`), after adding 16690, 16715,
      16720, 16740 and 16750 to `ACTOR_LYING_FILES`.
  - Two-Handed Facebuster's actor 16770 ends code 13 with a 10.2 cm seam to stance after −112.5°. It stays
    gated until that code is traced. It has no playable owner.
  - Receivers end lying (codes 20, 21, 22, 38) through the shared knockdown and recovery path.
  - Keep the existing `85/86` completion and recovery handling for root travel. Actors travel up to 3.7 m
    and receivers up to 3.0 m, so the end roots must come from the played clips, not the entry roots.
- **Evidence.**
  - Kneel seams are 1.5–2.0 cm, stance 1.1–2.9 cm and lying 0.7–1.1 cm, except Head Scissor Takedown 01's
    16690 (code 38, 8.6 cm).
  - Receiver endings are within 1.7 cm of their state-49 poses (packet §6).
- **Alternatives.**
  - (a) Send lying actors to `48` like the others. Their pelvis ends 18–20 cm high against stance's 90 cm,
    a posture jump of about 70 cm.
  - (b) Treat code 13 as `48`. The seam is 10.2 cm with no source meaning.
- **Open questions.**
  - Is Head Scissor Takedown 01's 8.6 cm lying seam acceptable with the render blend?
  - Trace end code 13.
- **Gate impact.**
  - CPU and M10-08: none.
  - 529 certificates: none.
  - Startup preload: none.
  - The five lying files only matter once their families are promoted.

### RG-D8 · The 107 block against a running attempt

- **Recommended.**
  - A front contact with a target in `107` whose block is within `GRAPPLE_BLOCK_WINDOW_MAX_AGE` (4) plays
    the existing 108/109 block counter, with the blocker as actor and the runner as receiver.
  - A rear contact bypasses the block, as it does for ordinary grabs, and the 105 move connects.
  - This applies to all 23 playable defenders, whatever their slot 90.
  - Mark it `// UNVERIFIED: RUNNING-GRAPPLE-SPEC RG-D8`.
- **Evidence.**
  - Slot 90 [Data]: a defender who blocks a running grapple "plays his own 90 and the pair becomes 91/92".
  - 10 playable defenders own one of the five CT-D3-approved throws (3182, 3192, 3262, 3312, 3412). 13 own a
    gated throw (3132, 3252, 3302, 3342, 3362, 3392).
  - The runner's window pose is 14.8–25.7 cm from the throw receivers' first poses. The blocker's 107 pose
    is 15–39 cm from the throw actors' first poses.
  - The 108/109 pair fits both sides better:
    - runner → 11859: 13.2 / 14.9 cm (after a −27° turn);
    - blocker → 11858: 4.3–13.2 cm at ages 0–4.
  - No replay runner ever met a blocker (packet §8, §11).
- **Alternatives.**
  - (a) Source route for the 10 approved-throw defenders: the defender's slot-90 catch clip in `80` against
    the runner, then CT-D2 entry into `91/92`. Use 108/109 for the 13 gated-throw defenders. This needs a
    fit of the catch clip from a 107 pose and a runner in `80` rather than `3`.
  - (b) A clean stop: the runner's attempt misses and the blocker stays in 107. This is the simplest, but
    blocking then has no reward.
  - (c) The source route for every defender, including gated throws. This plays the 13 low-confidence throw
    placements that CT-D3 held back.
- **Open questions.**
  - What does the attempt do in the source when blocked (timing, who moves first)? Only the slot-90
    sentence is traced.
  - Does the source block accept a running attempt at any block age?
- **Gate impact.**
  - CPU: none. CPU blockers keep their HEAD 107 behaviour, and only a human can start the attempt.
  - M10-08: none (0 runner-meets-blocker events).
  - 529 certificates and startup preload: none. 11858/11859 are already startup files (`strikeClips.ts`
    `sharedFiles`).

### RG-D9 · Ring and floor fit

- **Recommended.**
  - Use the shared paired boundary for `85/86` and the CT-D2 preflight (snap legality, same side of every
    boundary, post clearance).
  - Do not pre-shift the pair with a `clampLockupTravel`-style move.
  - Allow ring mat and floor entries where both wrestlers share the surface.
  - Exclude the apron and stairs.
- **Evidence.**
  - Only 1–48% of in-ring starts fit a whole running grapple without a slide. The median shift is
    0.06–1.62 m and the 95th percentile 1.12–3.33 m.
  - Floor starts fit 6–40% of the time. Reach radius is 1.65–4.0 m (packet §9).
  - A pre-shift would teleport pairs by metres.
- **Alternatives.**
  - (a) Refuse entries whose footprint would cross a wall. This removes most running grapples near the
    ropes, which is where runs end.
  - (b) Pre-shift up to a bound (for example 0.5 m) and slide the rest.
- **Open questions.**
  - Should a running grapple started on the floor collide with the barricade like other paired moves? The
    model ignores the steps, aisle and table.
- **Gate impact.**
  - CPU and M10-08: none.
  - 529 certificates: none.
  - Startup preload: none.

### RG-D10 · On-demand loading (Strategy A)

- **Recommended.**
  - At an eligible press, stage the start file, the `-1A` actor and the `-1A` receiver (about 310 KiB)
    through `StrikePreview.stageClips`. Selections already stage for one update with match time paused.
  - Begin the attempt on the update after staging succeeds.
  - A staging gap leaves the runner running and reports the gap.
  - Do not add running-grapple files to startup or `strikeClipFiles`.
- **Evidence.**
  - 914 distinct startup files today. The alternatives, all with no identity or timing gaps:
    - A′: +9 files, 929 KiB, worst directed pair +4 / 413 KiB;
    - B: +27 files, 2,804 KiB, worst pair +12 / 1,249 KiB;
    - C: +45 files, 4,700 KiB.
  - The "Match time is paused between those updates" staging path exists at HEAD (packet §10).
- **Alternatives.**
  - (a) A′: preload the 9 start files so the attempt starts on the press, and stage the `-1A` pair during the
    attempt's 15–21 updates before the window.
  - (b) B or C: preload everything, as CT-D9 did for whip catches. This adds 2.8–4.7 MiB at startup for
    17 playable entries today.
- **Open questions.**
  - Is a one-update pause at the press acceptable mid-run? A′ removes it for 929 KiB.
- **Gate impact.**
  - CPU and M10-08: none.
  - 529 certificates: unchanged counts. Add a separate test that every playable entry's three files resolve.
  - Startup preload: +0 files.

### RG-D11 · Human now, certified CPU opt-in later

- **Recommended.**
  - Gate the RG-D2 input to `control.kind === "human"`. CPU runners and the CPU AI do not change.
  - A CPU wrestler can receive a human running grapple and can block it (RG-D8).
  - A later CPU opt-in needs:
    - a decision table (run toward an eligible target, hold A once within reach of the window);
    - promoted placements;
    - a re-baselined M10-08, like the Batch 5 CPU-D work.
- **Evidence.**
  - In 110 replays (396,000 updates) the CPU starts 74 voluntary and 98 whipped runs and the scripted human
    116 and 92.
  - Nobody holds A while running, no runner meets a blocker and states 159–161 never appear (packet §11).
- **Alternatives.**
  - (a) Enable the CPU now with a simple rule. This changes M10-08 traces and RNG use and needs new
    certificates.
- **Open questions.**
  - How often should the CPU use the move, and against which target states?
- **Gate impact.**
  - CPU: none now.
  - M10-08: unchanged.
  - 529 certificates: unchanged.
  - Startup preload: unchanged.

## Integration contract

### Data

- Apply `proposed_data.placements` (40 rows) to `data/animations/animations.json`:
  - match file and catalog ID;
  - copy `translation_m`, `yaw_degrees`, `rotation_xyzw` and `status` verbatim;
  - keep `raw` absent;
  - verify the embedded ID, role and pairing against `data/schemas/animations.schema.json`.
- Do not add 11904 to the file map or the timing data (RG-D3).
- Add 16690, 16715, 16720, 16740 and 16750 to `ACTOR_LYING_FILES`, but only when RG-D6 promotes their
  families.

### Source

- **`StrikeInput.running`.** Add the RG-D2 A branch after B, human only. Keep the whipped-runner early
  return, B priority and the L/R handling.
- **`Grapples`.** Add the running attempt variant in `80` (RG-D1, RG-D3):
  - eligibility and slot choice at the press;
  - the start file with root motion and its timing row;
  - window steps 3/4;
  - contact by `grabContacts` geometry plus `sweptGrabContact` against the selected target only (RG-D4);
  - miss by clip end → `48`.
- **Preflight and entry.** Use the CT-D2 rules. Pair into `85/86` with engagement kind `"running"`, `M + 2`,
  and no reversal or giant logic (RG-D5).
- **Block.** A front contact on a blocking target (age ≤ 4) dispatches the existing 108/109 counter. A rear
  contact bypasses it (RG-D8).
- **Targeting.** Exclude a running attempt from ordinary-grab, whip-catch and running-grapple targeting
  (RG-D1).
- **Staging.** Stage the three files with `stageClips` at the press (RG-D10).
- **Placement gate.** Add the `likely` gate for `moves/running/running-grapple/` beside
  `strikePreview.ts:309` (RG-D6).
- **Endings.** Use `attackEnding` with the RG-D7 codes. Keep Two-Handed Facebuster gated while its actor
  ends with code 13.
- **Afterwards.** Rebuild the state map, and update the Match Dev Tool move preflight to list running
  grapples.

### Unit tests

- **Input.** Cover:
  - A down for two updates while running;
  - a single press, a whipped runner, a CPU runner, a weapon;
  - targets that are lying, cornered, on the apron, on the other surface or in transition;
  - the 104/105 facing boundary at exactly 90°;
  - a gated master, where the runner keeps running.
- **Attempt.** Cover:
  - the clock and window for each of the four start contents;
  - root travel (169–178 cm by the window for 11904 / 16769);
  - a miss that ends in `48 → 1` with no effects;
  - a wall during the attempt;
  - a staging gap.
- **Contact.** Cover:
  - first contact inside `t3..t4`;
  - a swept crossing by an oncoming runner;
  - aim at 80°;
  - the pelvis cap at 96 cm;
  - a snap just over 45 cm, which must miss;
  - Swinging Neck Breaker at 62–66 cm, to record the RG-D4 decision.
- **Pairing.** Drive real clips into `85/86` for Swinging Neck Breaker, Face Crusher 01 and Release German
  Suplex, both wrestler orders, several headings. Assert:
  - one paired hit with damage 15, spirit +3 / −2;
  - no reversal roll and no giant substitution (Andre as receiver);
  - pelvis continuity within the packet seams;
  - the kneel and stance endings.
- **107 block.**
  - Front contact, age 0 and age 4 → 108/109.
  - Age 5 → move.
  - Rear contact → the 105 move.
- **Catalog.**
  - All 46 playable entries resolve their three files with identity and timing.
  - `hypothesis` receivers are refused at the press.
  - The 529 certificates are unchanged.

### Browser tests

Use real inputs in `tests/browser-combat/` and inspect WebGL plus the combat snapshots.

- Show a running Swinging Neck Breaker (slot 104) and a Face Crusher 01 (slot 105). Capture the attempt,
  the connect, the finish and the recovery.
- Show a miss followed by recovery to stance.
- Show a 107 block that turns into the 108/109 counter.
- Show a running grapple near the ropes, sliding along the shared boundary.
- Assert zero clip gaps, a single effect, legal positions and a single staging pause.

### Gate

- Pass `npm run typecheck` and `npx vitest run --maxWorkers=2`. The baseline at `edded9b8` is 1,811 tests
  in 86 files, all passing (110 deterministic M10-08 replays, 529 certificates). Report the new totals.
- Keep the M10-08 assertions and replay inputs unchanged. Require deterministic outcomes and unchanged CPU
  RNG use. The packet's scan shows the scripted inputs never reach the new route.
- Run `npx vite build --outDir <temporary dir> --emptyOutDir`, serve it to the production Chromium suite,
  and run `npm run test:browser:combat`.
- Keep startup at 914 distinct files and tracked `dist/` clean.
- Reproduce the packet with `bash docs/animations/running-grapple-packet/scripts/run_all.sh` at its
  evidence commit.

## Open questions

1. **RG-D1 / RG-D2.** Approve reusing `80` and `85/86` with a `"running"` engagement, and leaving 160/161
   unallocated? Should the slot choice made at the press survive a facing change, and should a running
   grapple beat a simultaneous ordinary grab by the target?
2. **RG-D4.** Swinging Neck Breaker cannot connect at body contact (62–65 cm) under the 45 cm snap bound.
   Accept the miss, widen the bound for this route, or change the collision during the attempt?
3. **RG-D6.** Approve the `likely`-only gate (17 of 46 entries) and the promotion order: Bulldog, Neck
   Breaker, Head Scissor Takedowns, Monkey Flip, Jump Swinging DDT. Promoting a close-contact move needs a
   rule for intended overlap.
4. **RG-D8.** Approve 108/109 as the stand-in for the source's slot 90 → 91/92 block route? The source
   route would need a fitted catch from a 107 pose and still could not play the 13 gated throws.
5. **RG-D10.** Accept the one-update staging pause at the press, or preload the 9 start files (A′, +929 KiB)?
6. **Untraced.** The source handlers for 160/161, the `-2A` selector, 11904's own clock, end code 13, and
   the cornered (108/130), apron (145) and lying-target (source 159) running routes.
