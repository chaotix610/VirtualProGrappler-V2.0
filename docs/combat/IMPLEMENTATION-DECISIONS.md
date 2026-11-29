# Combat implementation decisions

Updated **2026-11-27**. The tick/input foundation, ring locomotion, reference
data pipeline, milestone 6's condition/Spirit/ring-taunt owners and milestone 7's
lock-up/grapple reversals and running Roll/Cartwheel are implemented. Milestone 4
has strike, reaction, guard, counter and virtual-pad handlers with a development
preview. All 20 preview receiver files now have placement: the user approved
15021's recorded overlap compromise and derived hold 15023 (§21). Its real-clip
handoff passed headless validation on 2026-10-27 (§22), and the A-related
package-F browser slice passed automated real-input Chromium/WebGL validation
on 2026-11-04 (§24). Remaining placeholders, the restricted target filter and
lack of skinned-mesh validation keep the milestone incomplete.
Milestone 5's timer/recovery and grapple handlers are installed with required
selectors. The in-ring front lock-up (§26) and in-ring recovery from standing
stuns and lying (§27) and the in-ring back hold with its chained links (§30)
now run on user-approved `UNVERIFIED` stand-ins; turnbuckle and apron holds,
lock-up options, tree of woe and state 153 still pause the preview. Package C's audit passed its integration review on
2026-11-24 (§29) and remains audit-only. Milestone 5 is
not complete. Milestone 8 now has ground grapple,
rollover, pin and submission handlers, escape timers, wrench damage and defeat
callbacks. Its four cross-spec rule questions were settled on 2026-11-24
(§28): below-zero pin/submission expiry, the submission health formula, rope
contact and state-49-only ground targets. Missing production selectors and
referee integration keep that milestone incomplete.

For a new session, use [the project handoff](../HANDOFF.md) for the exact preview
registry, current validation, source-input checklist and ordered next steps.
**Sections 1–4 describe current decisions/gaps; §§5–47 are dated
checkpoints**, with test counts and module availability at that point in time.
The CHAR-02 baseline (**2026-11-27**, §47) passed **541 unit tests in 42
files**, **eight combat Chromium tests**, typecheck and a temporary-output
production build. BASE-01 resolved the 14 arena and catalog failures from
`d6cdd0a2` and passed all 13 production Chromium persistence tests (§42).

This records the kickoff decisions and the remaining questions. The owning specs
contain the agreed rules: [HFSM-BLUEPRINT.md](HFSM-BLUEPRINT.md),
[MOVE-SYSTEM.md](MOVE-SYSTEM.md), [MOVEMENT.md](MOVEMENT.md) and
[REVERSALS.md](REVERSALS.md). User-approved VPG rules take precedence over the
original No Mercy behavior. They are labeled **VPG design**, not **[Confirmed]**
research findings. Research CSVs and catalog input prose still describe the
exported No Mercy behavior; they are not executable chooser rules.

**Current roadmap:** the [implementation plan's queue](../IMPLEMENTATION-PLAN.md#the-queue)
([§41](#41-ordered-queue-aki-man-rig-and-model-recommendations--2026-11-25)).
It finishes a complete in-ring match (remaining in-ring gaps, the CPU's
in-ring scope, the real director) before combat milestone 9's ring positions,
deliberately ahead of Blueprint §10's milestone order; the milestone numbers
are unchanged. CPU and director remain hooks today. M10-01 and DIR-01 supply
their separate specifications before dependent implementation. Unresolved
gameplay rules still need sources or a settled decision before coding.

The separate [save-system plan](../settings/save-file-plan.md) and
[handoff persistence roadmap](../HANDOFF.md#persistence-roadmap) schedule
application tasks S1–S5. They preserve this combat order and do not authorize
inventing future wrestler/progress/director behavior. Persistence **S1–S3 is
implemented**; S4–S5 wait for their owning features. The
[implementation plan](../IMPLEMENTATION-PLAN.md) defines the ordered steps,
dependencies, model/tool recommendations and evidence gates. Start at the
first step not marked Done (DEV-02 after CHAR-02 on 2026-11-27).

## 1. Settled decisions

|Area|Decision|Owner|
|---|---|---|
|Player numbering|Zero-based internal indices; index 0 is displayed as player 1. Player 1 starts the first tick; rotate the starting index after each tick.|Blueprint §2|
|Random numbers|PCG32 XSH-RR, an unsigned 64-bit seed and one fixed stream; use rejection sampling for uniform integers 0–999. Verify against the reference generator.|MOVE-SYSTEM §2|
|Virtual stick|Integer axes −80 through +80; scale normalized device axes into that range. A digital stick binding supplies full deflection (±80). Tilted means an absolute axis value greater than 41.|MOVE-SYSTEM §3.2|
|Opposing D-pad inputs|Most recently pressed held direction wins independently on each axis.|MOVE-SYSTEM §3.2|
|Short presses|Latch observed press edges until the next simulation sample, even when the button has already been released. `pressed` can be set while `down` is clear.|MOVE-SYSTEM §3.2|
|Tap/hold|Eight consecutive held samples classify a hold. C-Up uses the same 8-update threshold as A/B.|MOVE-SYSTEM §3.3|
|Focus|Keep the selected opponent until the player changes focus. C-Right cycles opponents by horizontal distance, nearest through farthest and back, with player index breaking ties. Focus can change while climbing or perched.|MOVEMENT §2.7|
|Focus turning|A C-Right focus change while standing/walking uses the normal turn of up to 30° per update; it does not enter state 2.|MOVEMENT §§2.7, 3.3, 8|
|Focus lifecycle|Initially choose nearest; if the target becomes unavailable choose nearest remaining; process C-Right before movement.|MOVEMENT §2.7|
|Corner walking speed|Preserve the unit direction `(dx, dz)` and use the scalar speed `dx² × xSpeed + dz² × zSpeed`, with each axis's toward/away choice.|MOVEMENT §3.3|
|Run restart|After a voluntary stop, require a new Run press. Held Run cannot restart; diagonal slide-in continuation is an explicit exception.|MOVEMENT §§4.2, 4.7|
|States 2 and 48 provisionally|Enter 2 only through an explicit transition supplying left/right turn; use the corresponding ±90° clip. State 48 plays file 12519 for one update, then 1.|MOVEMENT §8|
|Corner approach/contact|Aim diagonals at (±200, ±200); keep physical corners at (±230, ±230). Animated bounds can block that aim point, so touching both adjacent ropes ends a diagonal run without rebounding.|MOVEMENT §§2.3–2.4, 5.1|
|Wall radius stand-in|Use a minimum radius of 30 for all six locomotion leaves, retaining an `UNVERIFIED` comment for the untraced original selector.|MOVEMENT §5.1|
|Walking clips|Use the nearest of 0°, +45°, +90°, 180°, −45°, −90° in the six-clip style group. Retain an `UNVERIFIED` comment for the original thresholds and side ordering.|MOVEMENT §3.4|
|Exact body overlap|Lower player index separates west; higher index east. Retain an `UNVERIFIED` comment for the original tie direction.|MOVEMENT §5.2|
|Immediate voluntary stop|A fresh D-pad/Run press returns a voluntary runner immediately to 1; the source stop-animation path is not used.|MOVEMENT §4.2|
|Rebound motion|Five in-updates hold position; all thirteen out-updates move inward at full code-driven run speed.|MOVEMENT §4.3|
|Runner reaction ownership|A match-owned collision API atomically sets both runners to 5 without creating an engagement.|Blueprint §1.7; MOVEMENT §4.6|
|Collision clip stand-in|Use file 11860 for state 5 until its original variant selector is traced.|MOVEMENT §4.6|
|Sideways walking placeholder|Use the level's away speed on an axis with no opponent gap. Keep an `UNVERIFIED` comment because the original behavior remains untraced.|MOVEMENT §§3.3, 9|
|Runner-collision placeholder|State 5 lasts 45 updates, then returns to 1. Keep an `UNVERIFIED` comment because the original choice between 53 and 1 remains untraced.|MOVEMENT §§4.6, 9|
|Gameplay animation timing|Use the research CSV length for gameplay. Sample the GLB at the normal rate and hold its final sample for any extra gameplay update; do not stretch the clip.|MOVE-SYSTEM §§2, 13.2|
|Timer rounding|Floor the final stun/get-up duration, then clamp to zero. Retain intermediate fractions and apply any get-up location multiplier before rounding. Pin kick-out and submission escape end below zero (next row).|Blueprint §§7.1–7.2|
|Mat timer expiry (approved 2026-11-24)|Pin kick-out and submission escape are signed countdowns that end on the update they would go **below 0**: a timer of R ends on update R+1, and a mash press that overshoots ends it at once. A tilted stick clamps a pin at 0, so it cannot end that update. Blueprint §7's floor at 0 covers the stun and get-up clocks, which act when observed at 0: the same update as the source's `B4 < 0` (49 → 79).|Blueprint §7; MOVE-SYSTEM §9.2; DAMAGE-SYSTEM §7|
|Submission escape and health (approved 2026-11-24)|Use the confirmed formula `floor((300 + AttackerSpirit/2 − Spirit/4 − Health) / 2)` (60 in Special!), computed once when the hold starts. Lower health gives a **longer** escape; health lost to the hold's wrenches does not recalculate it. The contrary prose was a summary error and is corrected.|DAMAGE-SYSTEM §7; PARAMETERS §5; Blueprint §7.1|
|Rope break (approved 2026-11-24)|With the rule on, a pinned or held wrestler in the ring breaks the pin or hold when his body touches an in-ring rope: pins unless `ignores_the_ropes`, submissions only with `rope_break_applies` and not `ignores_the_ropes`. "230 units" is the ropes' distance from ring centre, not a range.|MOVE-SYSTEM §9.2; DAMAGE-SYSTEM §7|
|Ground-grapple and rollover targets (approved 2026-11-24)|`UNVERIFIED`: only a wrestler in **state 49** with the lying posture qualifies for A (70/71) and C-Left (54/55). Falling (46/47), getting up (79) and rolling away (153) do not, even while the posture stays lying; A near such a wrestler is an ordinary grab attempt (80). Stand-in for the source test `+0x80 & 9 == 8`, whose bit 0x1 is untraced. Ground strikes keep their own lying test.|Blueprint §§6.1, 6.4|
|Special stun timers|In Special!, types 2, 4, 5, 7 and 10 are zero; type 3 remains 60. This resolves the source-table omission against MOVE-SYSTEM's blanket Special! summary.|Blueprint §7.1; MOVE-SYSTEM §8.5|
|Special-move get-up adjustment|Subtract 2 only from K used for that get-up calculation. The stored consecutive-knockdown count increases by 1 on each real entry to 49 and resets on state-1 updates.|Blueprint §7.2|
|Recovery selectors|Use required selection hooks for the missing animations and 79-versus-153 choice. Keep the preview paused wherever a needed choice is still missing (tree of woe 52 and the 153 playback).|Blueprint §7.2|
|Recovery clips (approved 2026-11-23)|`UNVERIFIED`: 49 loops lying pose (entry end code − 19): 12877–12900, then 12202/12227/12520/12521 for 44–47. The entry code is the end code of the clip that put him in 49. 79 plays two phases as steps: the get-up for his posture flags (face up 12153, face down 12158, sitting 12220, sitting face down 12245) to the kneel, then 12157 to standing (end code 1 → 48). Dazed 50 loops 12558 and recovers with 12559; doubled-over 51 plays 12562 (final pose held) and recovers with 12563 when the type-2 stun expires. Poses 25–28 and 12220/12245 use the `recovery-fallback` timing (baked half-frames; 12220 end turn +110° in CSV convention).|§27; Blueprint §§7.1–7.2; recovery source packet|
|Untraced lying rules|Expose the force-15 flag and lying-entry type-7 success through explicit hooks. Do not invent a packed flag or success action; roll once per real entry and consume no draw when P is zero.|Blueprint §7.2|
|Untraced recovery stand-ins (approved 2026-11-23)|`UNVERIFIED`: always choose 79 (153's flag `+0x94&1` is treated as clear); force-15 is off; a type-7 entry success runs no action (the roll is still consumed). Get-up blockers: any other wrestler in 27/28 taunts at him, `runningAt`'s approved half-plane is running at him, and nothing obstructs him until the world owner supplies it.|§27; Blueprint §7.2|
|End-turn sign (approved 2026-11-23)|The research CSVs' end turns have the opposite rotational sense to the GLBs and engine yaw. Convert every CSV and stand-in end turn once at the data boundary (`engineYaw`, a negation). State 2's provisional rule plays 11796 (engine −90°) for a negative turn and 11795 (+90°) for a positive one.|§27; MOVE-SYSTEM §6.2; MOVEMENT §8|
|Lock-up diagonals|Up/Down takes priority over Left/Right in front-table diagonal inputs. Opposing directions are resolved by the virtual pad before classification.|REVERSALS §4.2; Blueprint §8|
|Lock-up pick timer|Give all six positioning updates first, then count the full 150/210/90-update picking window. Input on the final update can still pick.|Blueprint §5.3|
|Lock-up simultaneous inputs|Eligible finisher steal first, then Run → L → C-Up → C-Right → A → B. L applies only from the front; R alone breaks off. This allows Run while A remains held from the grab.|Blueprint §5.3; REVERSALS §4.2|
|Grab contact|Use a required contact hook for the missing exact joints, radius/reach definitions and candidate order. Null reports a gap; an empty ordered result means no contact. Preview pauses at the contact frame while geometry is missing.|Blueprint §5.2|
|Missed grab|Provisionally finish the weak/strong 22/34-update attempt through state 48. Mark `UNVERIFIED`; source end codes are missing.|Blueprint §5.2; REVERSALS §4.1|
|Animation motion|GLB joint/root samples govern motion, even where CSV travel summaries disagree. Do not rescale the trajectory to the summary.|MOVEMENT §5.3|
|Setup reference lookups|Use the 13 invariant fixed masters and 273 observed filled-continuation parents. Eight additional pin-ending parents reserve empty slots. Allocate in ascending parent-slot order, preserving duplicate masters and holes.|MOVE-SYSTEM §4.2|
|Capabilities|Use numeric base-slot availability instead of inventing missing legacy capability bit positions.|MOVE-SYSTEM §4.2; PARAMETERS §6|
|Roster repairs|Apply 53 explicit wrestler-id/slot → master 4760 repairs for assigned Chop 01 entries with null `animationFile`. Preserve the master's no-animation sentinel; never guess from names or fabricate a GLB. Leave the reference roster unchanged.|MOVE-SYSTEM §4.3|
|Dazed weak-strike row|For health 32–63 use the provisional light/stagger/heavy row 500/200/300, assigning the otherwise missing 100 to heavy. The original 500/200/200 row totals 900 and remains a recorded source contradiction.|MOVE-SYSTEM §10.2|
|Strike reaction ownership|A match-owned strike-reaction API sets the target's reaction; damage still dispatches in the target's own turn. Implemented and tested; the damage calculation remains milestone 6.|Blueprint §1.7; MOVE-SYSTEM §10|
|Quick recovery placeholder|The user requested a different existing chance type until type 6 is sourced. Use type 7's lying-down probability as the temporary stand-in, marked `UNVERIFIED`; do not invent a profile-field-7 table.|REVERSALS §8; Blueprint §7.2|
|Quick recovery success|On success, skip the lying timer and enter state 78 with file 12153 for 33 updates, then follow its end code to 48. Implemented provisionally in the reaction module; the preview's effect probe does not generate KO/cut outcomes.|REVERSALS §8; Blueprint §7.3; MOVE-SYSTEM §6.3|
|No-animation attacks|An attack assigned the 13090/13091 sentinel is unavailable. The attack lookup returns no move and preserves its resolved assignment, including all 53 repaired Chop 01 entries. An unavailable standing attack returns to state 1.|MOVE-SYSTEM §4.3|
|Knocked-flat fallback|States 46 and 47 both use file 12603 for 45 updates, then enter 49 face up; 47 also carries the fresh-cut effect. Approved provisional selector, marked `UNVERIFIED`; consume no RNG draw to choose this clip.|Blueprint §4; MOVE-SYSTEM §6.3; DAMAGE-SYSTEM §8|
|Strike candidate order|Search candidates in ascending player index and stop at the first hit.|MOVE-SYSTEM §10.1|
|Initial strike filter|Restrict milestone 4's initial candidates to its implemented/tested states. Keep the two unnamed excluded postures as a source gap; do not assume every other state is eligible.|MOVE-SYSTEM §10.1|
|Model hit bounds|Provisionally use vertices rigidly assigned to each bone in the model's bind pose, including skin inverse-bind and parent transforms and model scale. Defer blended skin weights. Mark `UNVERIFIED`.|MOVE-SYSTEM §10.1|
|Running at a striker|Provisionally require the runner's travel direction to point into the half-plane toward the striker: angle strictly less than 90°. Mark `UNVERIFIED`.|Blueprint §6.1|
|Reaction health sample|Choose the ordinary reaction clip using health at connect, including the heavy below-100 variant. Keep that clip when step-0 damage changes health, except for a KO/cut transition.|MOVE-SYSTEM §10.2|
|Kick-catch placeholder|States 105/106 provisionally hold the contact poses for the documented 90/30-update decision window, until the catch animation identities/timing are reconciled. Implemented and tested.|REVERSALS §6|
|Kick-catch A+B|Simultaneous A and B press edges choose A, slot 183.|REVERSALS §6|
|Paired playback|Advance each member's clip only in his own turn, at most once per tick; complete atomically after both halves have fewer than two updates remaining.|Blueprint §§2, 5.4|
|Running strike flag|Provisionally use 0x8 for ordinary running strikes until the per-slot 0x10 selector is traced; mark `UNVERIFIED`.|MOVE-SYSTEM §10.1|
|Pending standing strike|Retain the initial target situation and distance while state 34 waits for B tap/hold. Use current D-pad/A inputs when the decision resolves.|Blueprint §6.1|
|Observed automatic counter|Supplied original-game footage confirms Austin's weak-arm-strike counter automatically links slot 180 to his own slot 188 (Austin Punch). A clothesline counter enters a ground submission using its allocated continuation. No new placement values were established.|REVERSALS §6; MOVE-SYSTEM §6.4|
|Approved clothesline-counter placement|User approved the reviewed 15021 compromise `[-0.1, 0, 0.8]` m / 180°, retaining its known lunge/clamp overlap, and derived 15023 `[0.28, 0, -0.55]` m / 180°. Both carry `hypothesis`, no `raw`. This is specific to this pair; missing placement elsewhere remains strict. The real-clip handoff passes headlessly (§22) and through automated real input in development Chromium (§24). At P2 the looping hold overlaps torso-to-torso on every update without showing the arm grip; the user kept the seamless placement and accepted that as a known limitation (§23).|MOVE-SYSTEM §6.2; placement review|
|Split-clip handoff check|A move split across clips need not be pose-continuous at the split. Test the handoff against the authored discontinuity computed from the decoded samples (every joint moves by exactly that difference plus its body's re-placement), not a blanket tolerance. Do not change placement, timing or root extraction to hide an authored jump.|§22; Blueprint §5.4; MOVEMENT §5.3|
|Lock-up placement (approved 2026-11-23)|Receiver 11906 at `[0, 0, 0.63]` m / 180° from actor 11905 (`likely`, no `raw`): the recovered front-grapple constant of all 241 moves that start in the lock-up pose. The tight clinch overlap (heads/upper arms, never torso-to-torso) is accepted.|§25; Blueprint §5.3; grapple source packet|
|Lock-up playback and release (approved 2026-11-23)|`UNVERIFIED`: 11905/11906 loop every 30 updates without root motion. An in-ring front lock-up's pick-timer expiry or R break-off plays 11907/11908 immediately from the current loop phase (length 26, end code 1, end turn 0, root motion), then both go to 48. Back/turnbuckle/apron releases remain gaps.|§25; Blueprint §5.3|
|Lock-up positioning (approved 2026-11-23)|VPG design, `UNVERIFIED`: over the six positioning updates, linearly turn the grabber to face the receiver and slide/turn the receiver along the line between them to the approved placement, each member moved in his own turn.|§25; Blueprint §5.3|
|Grab contact (approved 2026-11-23)|VPG design, `UNVERIFIED`: during the attempt's window a candidate connects when its pelvis is 0.56–0.94 m ahead of the grabber's pelvis and within 0.3 m of his facing line, checked in ascending player index. Mesh-calibrated on 11892/11893 against a standing target; Blueprint §5.2's radius/reach formula remains untraced.|§25; Blueprint §5.2|
|Back hold (approved 2026-11-24)|`UNVERIFIED`: a grab whose target is outside the grabber's front half-plane forms the in-ring back hold in 81/82. 11909/11910 loop every 30 updates without root motion, receiver at `[0, 0, 0.47]` m / 0° (`likely`, no `raw`): fitted to the 53 source-placed back moves (raw 16/0) that start in the loop pose, because the lock-up clips are exported from a different origin. Contacts reuse the front band; positioning mirrors the front (the receiver ends facing the same way as the grabber).|Blueprint §§5.2–5.3; [back-grapple packet](../animations/back-grapple-source-packet.md)|
|Back release (approved 2026-11-24)|`UNVERIFIED`: back-hold timer expiry or R plays 11911/11912 immediately from the current loop phase (length 38, end code 1, root motion; end turns −9° actor / +167° receiver in engine sign, stated +9 / −167 in the CSV convention), then both go to 48. The receiver ends facing the grabber about 1.7 m away.|Blueprint §5.3|
|Back counters (approved 2026-11-24)|`UNVERIFIED`: the defender's 84/85 place the grabber behind him at yaw 0, fitted per receiver file: 14764 −0.61 m, 14768 −0.55, 14762 (x 0.01) −0.63, 14770 −0.62, 14752 −0.49, 14766 −0.61, 14772 −0.53, 14774 −0.53 (`hypothesis`, no `raw`). Giant substitutions 159–162 stay unplaced.|REVERSALS §3.1|
|Chained back grapples (approved 2026-11-24)|`UNVERIFIED`: a link into 73–76/77–80 reads its random slot from the moveset **owner** (for a derived front reversal, the attacker) and is performed by the actor (the reverser), in **95/96**, which share 85/86's playback and endings. A giant's counter to a chained back grapple still plays in 85/86. Turnbuckle and direct links keep the performer's moveset and 85/86. The link handoff's 20–70 cm pop is an accepted known limitation, like the t9 swaps' 22–36 cm.|Blueprint §§4, 8; MOVE-SYSTEM §6.4|
|Mat release (approved 2026-11-24)|`UNVERIFIED`: a submission escape, pin kick-out or rope break releases at once (no release clips exist; the source handlers only set 48). The attacker goes to 48. The receiver keeps the posture his current pose shows (pelvis below 40 cm: on the mat; head 40 cm or more above the pelvis: sitting; torso facing down: face down) and goes to 49 when down, otherwise 48. Hold loops carry end code 0, so the end code cannot decide this. A 49 entry without a lying end code lies on the pose for that posture (codes 20 / 21 / 44 / 45) and gets up through 79.|Blueprint §5.5; [mat packet](../animations/mat-source-packet.md)|
|Submission crawl (approved 2026-11-24)|`UNVERIFIED`: each press the escape clock accepts (a mash button, at most one every 3 updates) moves both wrestlers 4 units straight toward the in-ring rope nearest the held wrestler's pelvis (first rope side on a tie); rope contact then breaks the hold. Records flagged `no_crawl_to_the_ropes` do not crawl.|DAMAGE-SYSTEM §7|
|Sandbox referee count (approved 2026-11-24)|`UNVERIFIED`, development preview only: count 1, 2, 3 after 30, 60, 90 updates of the pin (`nm-match-rules.csv`, Pinfall); 3 records the pinfall and pauses the preview. The engine keeps `refereeCount` as a hook, now given the pin's elapsed updates; the director replaces this.|MOVE-SYSTEM §9; Blueprint §5.5|
|Ground-move placements (approved 2026-11-24)|The catalog's 0/0 for ground moves is an assumed status, not a recovered fit. `hypothesis`: one placement per slot category (70 picks the move after the pair is placed), receiver relative to attacker: face up, head [0, 0, 1.0] m / 0°; face down, head [0, 0, 1.3] / 180°; face up, feet [0, 0, 1.5] / 180°; face down, feet [0, 0, 1.4] / 0°; sitting, head [0, 0, 0.9] / 0°; sitting, feet [0.2, 0, 0.6] / 180°; kneeling, head [−0.2, 0, 1.2] / 180°; kneeling, feet [0, 0, 1.0] / 0°. Reversals 237 … 251 use the inverse. Applied to the preview's 26 records; the rest of the roster only after a spot check.|§32; [ground placement review](../animations/ground-placement-review.md)|
|Continuation handoff (approved 2026-11-24)|`UNVERIFIED`, engine-wide: at every continuation start after a move (72/73, 74/75, 68/69), the attacker's base is re-anchored so his first loop pelvis (x, z) lands on his last part-1 pelvis, keeping his yaw, and the receiver is placed from him by the continuation's placement. Continuation placements are derived from part 1 so the receiver's pelvis continues too (equal to part 1's for loops authored in its frame; Armbar 02's 68 [0.21, 0, 0.24] m / 0°, Camel Clutch 1520 [0, 0, 0.05] / 180°). Approved as "each member re-anchored"; implemented this way, identical unless the receiver was displaced during part 1 (§33).|§§32–33|
|End turns on continued moves (approved 2026-11-24)|`UNVERIFIED`, engine-wide: a part 1 that hands off to its hold or pin continuation loop applies no end turn; a loop applies none when it wraps; the loop's end turn is applied once when the immediate mat release returns the wrestler to a free state. Links, strikes, counters, generic covers and other new moves keep the turn at completion. Evidence: every turned roster loop continues its part 1 and closes its seam unturned (0.3–4.6 cm, 17–67 cm turned), and the release turn cuts the facing change into stance (Ultimate Punching 149° → 31°).|§36|
|Ground setup (approved 2026-11-24)|`UNVERIFIED`: on entering 70 (A or C-Left) the attacker plays 12168 (10 updates per its engine-CSV row, no root motion) while code motion moves him, not the lying opponent, linearly to the inverse of the category placement and turns him to its yaw. At the end of the setup C-Left still held drags (§37); otherwise C-Left's rollover or A's move plays. The opponent keeps his lying loop in 71.|§§32–33, 37; Blueprint §6.4|
|Mat review order (approved 2026-11-24)|Finish the rollover, pin-cover and pick-up placements and their approach selectors before integrating the ground setup, category placements and continuation rule (done; integrated §33).|§32|
|Rollover (approved 2026-11-24)|`UNVERIFIED`: from 70 the pair plays at the current category placement (the attacker does not move). Direction by the opponent's posture (face down: 12358–12365, face up: 12366–12373); approach 3 at the feet, 1, 2 or 4 at the head by the match RNG; sitting opponents have no rollover. Clocks are the baked lengths (32 or 24), the opponent ends on code 20/21 turned 180°; then the attacker goes to 48 and the opponent to 49 with his posture flipped.|§§32–33; Blueprint §6.1|
|Ground drag (approved 2026-11-25)|`UNVERIFIED`: C-Left still held at the end of 70's setup drags inside 70/71 with 12326–12357 (identified by motion; moved to `shared/ground/dragging/`), approach by the opponent's posture × the attacker's end: face up head 12326 at [0, 0, 1.3] m / 0°, face up feet 12334 at [0, 0, 1.5] / 180°, face down head 12342 at [0, 0, 1.3] / 180°, face down feet 12350 at [0, 0, 1.4] / 0° (`hypothesis`; the last three are the 70 spots). Each approach: entry (+0, 22 updates; for face up head the attacker walks from the 1.0 m spot to 1.3 m over it, the opponent staying put), loop cycle (+2, 26 updates, root motion, the cycle's 62–63 cm travel carried into the base), let-go (+4, 10 updates). Every step re-anchors the attacker on his pelvis and places the opponent by the placement. Releasing C-Left finishes the current step, then the let-go plays; before each cycle, a cycle (or the let-go after it) that would bring either wrestler's wall sphere into a wall plays the let-go now. No steering; A/B, the ground reversal and Special! have no effect. After the let-go both pelvises stay put, the attacker goes to 48 and the opponent to 49 in his posture (codes 20 / 21). Sitting and kneeling opponents keep the `ground drag` gap; the short variants (+6/+7) are unused.|§37; Blueprint §6.4; [drag packet](../animations/drag-source-packet.md)|
|Paired push-out (approved 2026-11-25)|`UNVERIFIED`, engine-wide: two wrestlers engaged with each other leave walls as a unit. Each wall moves both by the larger of their two corrections, so the pair keeps its placement and both stay inside; each records the walls his own sphere touched (rope breaks read them). Unengaged wrestlers keep the per-wrestler push. The source's list of states that run the push-out stays untraced.|§37; MOVEMENT §5.1|
|Pin cover placements (approved 2026-11-24)|`hypothesis`, recorded in `src/data/combat/ground.ts`, not wired: approaches 1–4 at [0, 0, 0.25], [0, 0, 0.70], [−0.13, 0, 1.6] and [0.12, 0, 0.65] m, all 180°, shared by steps 1–4; step 3 for a kick-out, step 4 for other releases. The approach selector belongs with milestone 9's dives.|§32|
|Pick-up step 1 placements (approved 2026-11-24)|`hypothesis`: the attacker at the opponent's side about 0.76 m away; approach by posture × the side the head is on (1 face up/left, 2 face up/right, 3 face down/right, 4 face down/left). Every step of an approach shares the placement (§38); wired since 2026-11-25.|§§32, 38|
|Pick-up (approved 2026-11-25)|`UNVERIFIED`: R pressed from standing within 100 units of an opponent in 49 (same area) enters 56/57 before the guard. Approach by posture and the attacker's side in the opponent's frame (+X: 1 face up, 3 face down; −X: 2, 4); a sitting or kneeling opponent gets the short form. The attacker walks to the start spot over the lift (code motion; the opponent stays), at the recorded placements (face-down short form [∓0.31, 0, 0.99] m / 90°/270°, a mesh fit). Long form: lift, then **R still held → pull**, released → **half** (step 5: the opponent left sitting / on all fours in 49 on codes 44/45, the attacker 48). After the pull (the short form's lift) the opponent rolls **type 11** when his health is at most 128, on the six Spirit bands filled evenly between the recorded ends (100: 600, 81–99: 500, 61–80: 400, 31–60: 300, 11–30: 200, 0–10: 100). Face up: success plays the counter (he hits back; the attacker to 51 on a type-2 stun, the opponent 48), failure the stand-up (both 48). Face down: success plays the stand-up (he gets free, back turned), failure the counter into the in-ring **back hold** (81/82 back variant, re-anchored onto the loop, its positioning sliding him the remaining 12–15 cm). Baked lengths as `mat-fallback` clocks; endings carry fitted end turns and the next state's code. Corner outcomes (24, 52) stay with milestone 9.|§38; Blueprint §6.1; REVERSALS §8; [pick-up packet](../animations/pick-up-source-packet.md)|
|Movement directions|Cardinal D-pad directions are world-relative. Inside the ring, a diagonal travels directly toward its corresponding corner. Outside the ring, diagonals are ordinary NE/NW/SE/SW directions.|MOVEMENT §§2.3, 3.3, 4.1|
|Running|Face the travel direction and continue after releasing controls. A fresh D-pad or Run press stops a voluntary run; changing D-pad direction while Run remains held stops rather than steers.|MOVEMENT §4.2|
|Ropes/corners|Walking stops at the boundary. Running rebounds perpendicular to ropes, including an oblique no-D-pad approach. A diagonal run reaching a corner stops normally unless Run remains held, which starts climbing.|MOVEMENT §§4.3, 4.6, 7.1|
|Running defenses|R plays the wrestler's Roll or Cartwheel (state 6, slot 208). L is a separate duck-around running evade; its numeric state/animation mapping is still missing.|REVERSALS §7.5|
|Apron corners|Keep holding the tangential direction to continue onto the adjacent apron. South apron + Right through the SE corner continues onto the east apron. Holding Run at the corner mounts the turnbuckle.|MOVEMENT §6.4|
|Ring/table transit|C-Up tap stops on the apron; C-Up hold continues between ring and floor. Running C-Up at the ropes leads to the apron. Run held into the ring skirt slides into the ring. Run held into a climbable table climbs onto it.|MOVEMENT §§4.7, 6.1|
|Diagonal slide-in continuation|After a diagonal outside run slides into the ring (155) and gets up, Run still held automatically resumes 3. Preserve the approach's diagonal direction and aim directly at its corresponding ring corner from the new position. Ordinary running stop and corner-climb rules then apply.|MOVEMENT §4.7; Blueprint §6.2|
|Climb release|If Run is released during climbing with A/B released, finish the climb, then jump.|MOVEMENT §7.1|
|Perching|A, B or Run held maintains the perch. A/B can take over by being held before Run is released. Keep the 150-update maximum perch time; at the limit, jump.|MOVEMENT §7.2|
|Canceling an aerial|R pressed any time from climb start until the aerial begins cancels it. Return to the ring or apron according to the climb's origin.|MOVEMENT §§7.1–7.2|
|Aerial target|Use the existing focused opponent. Pick the dive slot and aim point at launch from that opponent's situation; no fresh target-selection action is required.|MOVEMENT §§7.2–7.3|
|Roster input|Use `data/reference/no-mercy/_all-wrestlers.json` in place of the missing `_all-wrestlers_min.json`.|Blueprint §9; MOVE-SYSTEM §4.3|
|State-1 condition/Spirit clocks|Reset consecutive state-1 regeneration (60/90 updates) and Spirit drift (120 updates) counters whenever leaving state 1. Use `w.body?.focus` for the in-ring vs. opponent-outside −8 Spirit drift rule.|DAMAGE-SYSTEM §1.1; MOVE-SYSTEM §8.1|
|Bleeding Spirit bonus|Provisionally map profile field 5 (`0..3`) as `[0, 1, 2, 3] -> [-1, 0, +1, +1]`, added to non-zero event/record Spirit gains and drains while bleeding. Mark `UNVERIFIED`.|DAMAGE-SYSTEM §5.4; PARAMETERS §6|
|KO vs. bleeding precedence|On strike reactions (45/53 step 0), KO (46) takes state precedence over fresh cut (47) while setting both `ko` and `bleeding` flags when both rolls pass. Paired move completions set `ko` and `bleeding` flags without entering strike-only states 46/47. Update attacker's `previousRecord` whenever a move, strike or taunt record applies.|DAMAGE-SYSTEM §§4.1, 8; MOVE-SYSTEM §10.2|
|Taunt timing and mock taunt|Start `Special!` at taunt entry (step 0) when Spirit is `Full` for slot 230 and corner 232; apply `ownSpiritGain`, `theirSpiritChange` (on `w.body?.focus`) and `previousRecord` at taunt completion, and apply −10 Spirit if interrupted in state 27. Map verified GLB 12168 for stick-down 10-update kneel → 48. Support 7-update (`w.frame < 7`) ≥135° opposite-stick mock taunt in 27 (opponent's 230 if in `Special!`, else uniform random from 227/228/229/231). Defer apron (234), top-rope (233) and winner (235) chooser triggers to milestone 9 / director.|MOVE-SYSTEM §§8.3–8.4, 10.2; Blueprint §§6.1, 6.3|
|Special grapple reversibility|Treat all special-requested moves (`70, 81, 128, 138, 147, 151`, stolen finishers and `specialRequested` strong `Special!` picks) as non-reversible even when both wrestlers are in `Special!` (VPG design): clear `pair.reversal.reversed = false` and play the special move normally. Also validate `slotDefinition.fill === "derived" && slotDefinition.base === baseSlot` on front/turnbuckle swaps.|REVERSALS §3.4; MOVE-SYSTEM §4.2|
|Front / turnbuckle swap at `t9`|Preflight both the attacker move and the reversal move (including strict receiver placement) before starting 85/86; swap roles atomically via `PairedMoves` when actor (`85`) reaches `w.frame >= Math.max(1, t9)`, preserving per-member `lastTick` guards so neither wrestler advances twice on the swap tick or on reruns.|REVERSALS §§3.1–3.2; Blueprint §5.4|
|Standing grapple defense (`107 -> 108/109`)|Map the six verified embedded-GLB shared clips (`11858, 11859, 11879–11882`); play provisional `11878` for standing `L` (`107`, `UNVERIFIED: REVERSALS §4.1`); require an explicit `grabCounter` selector/placement hook for paired `108/109` until the `#1/#2` variant selector and `11859`/`11882` placement are supplied.|REVERSALS §4.1; Blueprint §5.2|
|Milestone 7 feature slice|Wire voluntary running `R` in the ring area (`loc.bits & 0x3C5` -> state `6`, slot `208` Roll/Cartwheel) and automatic giant `type 8` reversal rolls on chained grapple links (`73–80` and `108–123`); export `type 0` and `type 3` probability helpers. Ground grapples were deferred to M8 and now have a mat implementation with required setup hooks. Whips/carries (`M9`), dazed-counter animations and the unmapped running `L` evade remain hooks.|REVERSALS §§2.6, 7.1–7.5; Blueprint §6.2|
|Requested application milestones (2026-11-25)|Plan additional local players and separately mapped controllers; a RAW is WAR match dev tool with Steve Austin on P1 and AKI Man initially Idle; pause controls for Exit confirmation, independent effects/music, participant HUD, opponent Idle/Controller 2/disabled CPU and selectable dev outputs. These are requested features, not implemented behavior. CPU development is explicitly scheduled as M10; CPU stays disabled in the tool until M10-08's readiness gate.|§40; implementation plan MP/DEV/M10|
|AKI Man model (2026-11-25)|The user chose to rebuild `aki_man.glb` on Austin's rig, as the 21 roster models were rebuilt on 2026-10-26. CHAR-01 retained a byte-for-byte copy of the old export for its hit bounds. CHAR-02 switches to per-wrestler hit bounds and removes the duplicate after validating the approved test updates.|§41; implementation plan CHAR-01–02|
|Combat model scale and AKI Man's Neck quad (2026-11-27)|Use an effective root scale of 0.01 m per raw unit for hit bounds and for DEV-05's visible meshes. AKI Man uses Austin's four-vertex Neck quad with an invisible material. Both models yield a 5 cm Neck radius.|§46; [skin-binding packet](../animations/skin-binding-packet.md#scale-a-decision-for-the-user)|

The 47-update state 2 has an explicit transition with supplied turn direction;
C-Right does not invoke it. C-Right's untraced lock-up option remains separate from the agreed focus
cycling while free to act, climbing or perched.

## 2. Milestones 1–3

The build order remains Blueprint §10. All combat state/slot keys are numbers,
the simulation is plain TypeScript under `src/game/`, and states read virtual
pad words rather than devices. Extend `src/game/VirtualController.ts` and reuse
`src/data/controls.ts`; preserve the existing menu input API.

|Milestone|Planned files and integration|
|---|---|
|1 — Tick/input — complete|`src/game/combat/{types,Match,Wrestler,stateRegistry,Engagement,hooks,fixedTick,rng}.ts`; `src/game/combat/input/{buttons,inputWords}.ts`; extended `src/game/VirtualController.ts`; `src/ui/CombatSandbox.vue` and development entry wiring; `tests/combat/{tick,input,rng}.test.ts`. Engagements supply scheduling and atomic transition contracts, not grapple logic.|
|2 — Locomotion — implemented|`src/game/combat/{body,locomotion,location,geometry,collision,animation}.ts`; `src/data/combat/{researchCsv,movement}.ts`; locomotion animation/clip loading; `src/renderer/CombatDebugScene.ts`; `tests/combat/{locomotion,location,collision,animations}.test.ts`. States 1, 2, 48, 3, 4 and 5 only; outside/apron geometry, full transit, turnbuckle and dive behavior remains milestone 9.|
|3 — Data — implemented|`src/data/combat/{types,slots,records,masters,movesets,profiles,timing,animations,clips,catalog}.ts`; `referenceExpectations.ts` is a test-only oracle adapter; `data/animations/animation-file-map.json` and `data/combat/reference-setup.json` have schemas under `data/schemas/`; `tests/combat/{catalog,movesets,animations}.test.ts`.|

The sandbox exposes tick/pad inspection, then controllable locomotion, then
resolved data and clip inspection. The renderer reads simulation output.
Authoritative joint/root-motion samples must be numeric data available without
a Babylon dependency in the simulation. Do not invent a linear motion curve
from a clip's total-travel summary.

Every milestone must pass **`npm test`** and **`npm run typecheck`**. Test the
spec's numbers and boundaries: rotating and paired turn order, no duplicate
normal turns, reference RNG sequences and bounded draws, 10 input samples,
8-sample holds, latched press edges, speed tables, 5/13-update rebounds and
45-update runner collisions. Milestone checks are recorded in §§6–8.

## 3. Data loading and animation joins

Only `src/data/` may read the reference CSVs or the reference roster JSON.
Import CSV text through Vite's raw-import mechanism, parse and normalize there,
then supply typed catalogs to `src/game/`. Preserve the exports unchanged during
the kickoff build; the eventual migration policy is Blueprint §9.

`_all-wrestlers.json` contains 64 wrestlers, each with 49 `profile.allParams`
fields and 157 `moveset.slots` entries, including null/empty assignments.
`costumeIndices` cover the 256 entries used by the reference CSVs. The four
costume entries for each wrestler have identical resolved movesets.

Load stored slots, resolve authoritative masters, fill the 13 fixed and 95
derived slots, append hold continuations, and compute capabilities. Preserve
**master → record** identity; multiple masters may share a record. Treat the
master's no-animation pair 13090/13091 as a sentinel before resolving clips.
Keep `nm-resolved-movesets.csv` as the expected result, including continuation
slot numbers and empty slots; do not use it to replace the stored roster input.

For move clips, join `animations[].moves[]` by **record and actor/target role**
to `nm-move-data.csv`'s attacker/receiver animation file. The inspected data
supplies 3,126 unambiguous file-number → GLB-id mappings. Preserve masters'
animation files when joining masters to records.

For shared clips, use reviewed explicit mappings in the animation-file map.
Initial name matching identified 306 of 393 engine rows uniquely; 87 needed
explicit reconciliation before file 12519 was reviewed. These 393 rows are only a subset of the 828
shared catalog clips. Name matching helps prepare the map; it must not become a
runtime guess. Resolve URLs with `requireAsset('assets/animations/' + path)`
through the existing asset registry, and convert metre-based samples/placement
to game units at the data boundary.

The explicit shared map now has **321** identities: 306 unique normalized
name joins, the reviewed file-12519 stance mapping, and file 12544 verified
against all decoded joint samples of its catalogued identical clip, plus
thirteen identities from both embedded GLB source fields: **11892/11893**
(attempts), **11905/11906** (base lock-up actor/target), **11907/11908**
(front lock-up release, added 2026-11-23), **12168** (going down on one knee)
and **11858/11859, 11879–11882** (grapple defense/counter clips, using their
engine-timing rows; `11859`/`11882` lack static placement). Attempts use spec
clocks and the approved missed-grab fallback. The lock-up loop and release
have no source timing; they load with the approved `UNVERIFIED`
`lockup-fallback` clocks (30 / 26, §25). Identity alone does not establish
positioning or variant selection. The complete **63**-file
locomotion subset loads eagerly only when requested. Move record/role joins add
**3,126** file identities; other move clips load on demand. **78** engine rows
still need reconciliation. The runtime reports the **20** master-used receiver
files with no verified identity; file **17524** also has no timing row.

The fixed/continuation lookups and 53 approved roster repairs live in
`data/combat/reference-setup.json`. Empty continuation allocations are real:
Steve Austin's 321 is empty, and 322 holds master 16517. Reference JSON and CSV
inputs remain unchanged. `referenceExpectations.ts` is used only by tests;
production catalog loading never imports the resolved-results export.

## 4. Questions still open

These remain visible rather than being resolved by assumption. Milestone 1's
tick/input choices are settled; resolve a question before implementing the
behavior it affects.

|When needed|Question or missing source|Owning section|
|---|---|---|
|Outside geometry|`nm-ring-geometry.csv` has 27 summary rows rather than all individual quads. Some corner-piece coordinates, steps' height bands and per-face flags are missing. Milestone 2 uses the four complete ring quads. The original minimum-radius states and body-overlap +20 case remain untraced; use the approved radius stand-in for the six locomotion states.|MOVEMENT §§2.6, 5.1–5.2, 10|
|Data|Twenty non-sentinel file numbers used by masters lack a record-link mapping; several corresponding assets exist under `unidentified/`. File 17524 also has no move-timing row. Complete the shared-file map without guessing aliases.|MOVE-SYSTEM §13.3|
|Data|Original category/index setup tables and legacy capability bit positions are absent. The approved reference lookup and numeric availability API cover milestone 3. Eight missing continuation family members remain explicit empty slots; do not invent their records.|MOVE-SYSTEM §4.2; PARAMETERS §6|
|Profile styles|The full movement-style bit decoding in field 45 is not specified. Body setup accepts an explicit style 0–6; the sandbox currently selects style 0. Preserve the source profile fields without inventing their decoding.|PARAMETERS §6; MOVEMENT §3.4|
|Paired combat|Approved counter playback advances each half in its member's own turn and completes atomically after both have fewer than two updates left. Implemented with per-member tick guards, including `t9` swaps; mat handlers also guard their per-member advances. Preserve these guarantees during selector integration.|Blueprint §§2, 5.4, 8|
|Paired-state source coverage|State 80 is solo until contact. Pairs 66/67, 151/152 and 160/161 remain absent from §5.1's list. The match-owned collision and strike-reaction API exceptions are implemented; the missing pair identities still need reconciliation before those later handlers are built.|Blueprint §§1.7, 4, 5.1–5.2; MOVE-SYSTEM §10|
|Whips|The reference clears whipped bit `0x20` on each rebound. Decide when a previously whipped runner gains the voluntary stopping controls. Do not silently extend forced running or infer eligibility solely from a cleared bit.|MOVEMENT §§4.3–4.5; REVERSALS §7.3|
|Running evade|The L duck-around behavior is agreed, but no numeric state/slot/clip mapping has been identified. R remains state 6/slot 208. Timing, displacement and counter windows for L still need tracing/specification.|REVERSALS §7.5|
|Transit / apron|Identify clips for the tap/hold transit paths, the held-Run table climb and continuous apron-corner traversal. Reconcile the four disconnected reference apron boxes with the agreed corner travel; apron facing and input behavior after changing sides still need exact rules.|MOVEMENT §§2.6, 6.1–6.4|
|Mat integration / validation|Release, crawl and the sandbox referee count (§31), the ground setup and rollover (§33) run on approved stand-ins, and every roster ground-move and continuation receiver carries its fitted placement (§§35–36). The drag runs on approved stand-ins and paired members are pushed out of walls as a unit (§37). The preview still leaves `pinPlayback` missing: the generic cover's approach selector (with the M9 dives) and manual-cover input are untraced. Pick-up (56/57) runs on approved stand-ins (§38). The drag's source timing, steering and short variants, and the pick-up's branch selectors, type 11's intermediate values and corner outcomes are untraced. Headless tests supply fixture plans, not recovered source rules.|Blueprint §§5.5, 6.4; MOVE-SYSTEM §9; DAMAGE-SYSTEM §7; mat packet; ground placement review|
|Recovery source data|The approved stand-ins (§1, §27) cover the preview's in-ring recovery, but the source rules stay untraced: the get-up variant and stand-up selectors, what sets `+0x94&1` (153) and which clip family 153 plays, the force-15 flag, the type-7 success action and the meaning of "something blocks him". Tree of woe (52) still needs its strength context and clip timing. Codes 22–37/40–43 loop poses no get-up starts from (14–37 cm jump).|Blueprint §§7.1–7.2; recovery source packet|
|Lock-up source data|Embedded GLB metadata identifies 11905–11912 but supplies no gameplay timing, placement, variant or release selectors. The in-ring front (§26) and back (§30) holds run on approved `UNVERIFIED` stand-ins; turnbuckle and apron holds, lock-up options (whip, carry, corner, tag) and the giant substitutions still report gaps. Fixture plans are not production defaults. The reversal and link handoffs pop 20–70 cm under the engine's delta root motion (§30): renderer blending or an engine-wide continuity rule is still to be chosen.|Blueprint §§5.2–5.4|
|Move-end flags|The runtime `0x400` end flag is not exported separately. Record 828 has flags 0x2000 and link 188; supplied footage confirms that link executes. Do not gate every link on the move-record 0x400 bit. The current ending resolver follows Blueprint §8's nonzero-link dispatch, marked UNVERIFIED for the untraced runtime gate. Submission/pin record bits classify hold handoffs separately.|MOVE-SYSTEM §6.4; Blueprint §§5.4–5.5, 8|
|Damage / reactions|The source dazed weak-strike row totals 900; the approved provisional row is 500/200/300. Type 6's formula is absent; use type 7's existing probability temporarily as approved. Engine damage-record numbering is separate from move-record numbering, and a complete engine-record table is still missing.|MOVE-SYSTEM §10.2; REVERSALS §8; DAMAGE-SYSTEM §5.2|
|Knocked-flat reactions|The original selector remains untraced. The approved shared file-12603 fallback covers 46/47; retain its `UNVERIFIED` marker. Other mapped clips in 12611–12618 begin near the mat and cannot be assumed to be initial falls.|Blueprint §4; MOVE-SYSTEM §6.3; DAMAGE-SYSTEM §8|
|Strike integration|Use approved provisional 0x8 for ordinary running strikes; retain initial target context during state 34's tap/hold decision. Both are implemented. The original per-slot 0x10 selector remains untraced.|MOVE-SYSTEM §§3.3, 10.1; Blueprint §6.1|
|Counter validation|All 60 initial-profile counter assignments now have placement across 20 receiver files. The user accepted 15021's reviewed overlap compromise and derived 15023 (§21); source values remain unavailable. The handoff is validated headlessly against its authored discontinuity (§22), the Blender check records the accepted hold overlap (§23), and automated real-input Chromium verifies the reviewed parry/counter/hold transforms (§24). Skinned-mesh alignment and other browser engines remain unverified. No generic contact-transform fallback is approved.|MOVE-SYSTEM §6.2; [placement review](../animations/strike-counter-placement-review.md)|
|Kick-catch data|Shared catch GLBs exist without a verified numeric file/timing join. Timing rows 13577/13578 have catch names but join by record 170 to Powerbomb Pin 07 continuation assets. Do not alias those files to the shared catch clips. Use the approved contact-pose placeholder pending reconciliation.|MOVE-SYSTEM §13.3; REVERSALS §6|
|Additional players/controllers|The existing mapper stores one control mapping and the sandbox uses one selected human adapter. MP-01 must define player/device ownership, conflict/disconnect behavior and the versioned mapping migration; four local slots are the recommended first target, not an existing multiplayer mode.|Implementation plan MP-01–06|
|Match dev tool|The [DEV-01 contract](match-dev-tool.md) settles fixture data, names, controls, audio and lifecycle. CHAR-02 supplies cached model hit sizes. Pending work includes the runtime bootstrap, skinned rendering, option routing and browser acceptance.|Implementation plan DEV-02–12|
|CPU/director contracts|M10-01 specifies CPU perception, legal pad actions, seeded decisions, cadence/difficulty and supported scope. DIR-01 specifies authoritative match/count/result rules. DEV may use a clearly labeled development count/outcome/reset; it does not establish production director rules.|Implementation plan M10-01–09, DIR-01–04|

Other unverified behavior and scope questions remain in the owning specs. Keep
their placeholders explicit and name the spec section in `// UNVERIFIED:`
comments. This log does not approve new damage formulas, timers, states, slots,
CPU logic or director behavior.

## 5. Documentation-pass validation

Historical baseline checked on **2026-10-21**, before combat implementation.
The Monday Nitro mismatch below was fixed in §6; it is not a current failure.

- Local documentation links/anchors, fenced blocks and introduced whitespace
  pass validation. Source, data and test files are unchanged from the start of
  this documentation pass.
- **`npm run typecheck` passes.**
- **`npm test`: 37 passed, 1 failed.** The failure is the existing stage
  compatibility check for `data/environments/arenas/mondaynitro.json`
  (`tests/data.test.ts:40`). Its `outer` is
  `assets/environments/arenas/shared/models/outer/nitro_outer.glb`, while stage
  `monday_nitro` in `data/environments/stages.json` allows only
  `assets/environments/arenas/shared/models/outer/arena_outer.glb`.
  Both data files are unchanged by this work. Resolve that baseline mismatch
  before claiming a future milestone passes the full suite.

## 6. Milestone 1 implementation and validation

Completed **2026-10-21**:

- The engine advances at 30 Hz, with rotating turns, engaged pairs first and
  actor before receiver. Each member completes its own CPU/input/state/regions
  sequence. Mid-pass pairing cannot give an already-run player another normal
  turn. Explicit reruns perform at most one extra state pass and reuse sampled
  input; their source behavior remains marked `UNVERIFIED`.
- Numeric leaf registration, hierarchical enter/update/exit, same-leaf steps,
  and atomic pair/release transitions are in place. Only state 0 (pre-bell) has
  a gameplay handler; unimplemented leaves fail explicitly when requested.
- PCG32, unbiased 0–999 draws, input history, tap/hold, analog scaling,
  D-pad precedence and between-sample press latching have tests. Director,
  CPU, gameplay regions and pose sampling are interfaces only.
- Open **Combat sandbox** from the development menu shortcut, or append
  `?combat=1` to the development URL. It exposes four virtual pads, fixed-tick
  run/pause/step, seed reset, player order and input words. It is not a playable
  wrestling match.
- Fixed the pre-existing Monday Nitro compatibility failure by allowing the
  existing `nitro_outer.glb` in stage `monday_nitro`. The arena's selected outer
  and the stage's existing default remain unchanged. Research inputs were not
  edited.
- **`npm test`: 79 passed (6 files). `npm run typecheck`: passed.
  `npm run build`: passed.** A server-rendering smoke check also constructed
  the sandbox, four players and input histories. Browser input and WebGL have
  not been exercised interactively.

## 7. Milestone 2 implementation and validation

- Registered numeric leaves **1, 2, 48, 3, 4, 5**, with full-speed first-update
  walking/running, leg/Special! speed levels, focus lifecycle and 30° turning,
  persistent runs, immediate voluntary stops, perpendicular rebounds and
  match-owned atomic runner collisions.
- Ring geometry comes through `src/data/`; wall displacement uses sampled
  joint bounds. Body radius 33, walk/run divisor 4 and the 15 → 7.5 push cap
  have boundary tests. Root travel is extracted once; rendering interpolates
  immutable numeric tick poses.
- **Load ring locomotion** opens the Babylon debug skeleton view. The engine
  has no Babylon dependency. The preview currently uses movement style 0;
  source movement-style decoding and hurt-pose selection remain future work.
- Tests include actual GLB joint bounds reaching a corner, both-rope corner
  contact, 5/13 rebound phases, 6-update rope-start turn, 45-update collisions,
  47-update turns and identical movement at 30/60/144 render FPS.
- The initial locomotion suite passed **108 tests** and typecheck. The subsequent
  milestone-3 checkpoint passed **121 tests (12 files)** and typecheck.
  Browser input and WebGL have not been exercised interactively.

## 8. Milestone 3 implementation and validation

- Loaded **2,136 records**, **2,875 masters**, **3,145 move timing files** and
  all **64 profiles**, preserving 49 source fields while computing the integer
  weight factor and weight class at setup.
- Built each moveset from its 157 stored entries, approved numeric repairs,
  fixed/derived masters and ordered continuations. Tests reproduce every
  filled/empty slot for **all 256 costume entries**, including continuation
  numbering and empty allocation holes.
- Joined **3,126 move files** by record and role plus **307 explicit shared
  identities**. Tests load real move and locomotion GLBs into 19-joint numeric
  samples, verify parent transforms, root extraction and endpoint holds.
- **Inspect combat data** exposes roster/slot selection, master/record identity,
  gameplay timing, source gaps and an on-demand clip sample scrubber.
- The 20 unresolved master receiver files, missing 17524 timing and eight
  missing continuation family members remain reported data gaps. No aliases,
  animations, probabilities or fallback moves have been invented for them.
- **`npm test`: 121 passed. `npm run typecheck`: passed. `npm run build`:
  passed**, with Vite's large-chunk warning. The sandbox server-rendering smoke
  check passed with four initial players, pad histories, locomotion controls and
  the data-inspector entry. Browser input and WebGL were not tested interactively.

At the milestone-3 checkpoint the sandbox registered only 0, 1, 2, 3, 4, 5 and
48. Later modules now register their own leaves when installed; see the handoff
for the current exact preview registry. This is not the full combat system.
Director/CPU and future condition/Spirit implementations remain hooks.

## 9. Milestone 4 progress — not complete

- `src/game/combat/reactions.ts` registers 45, 53, 46, 47 and 78 into a supplied
  registry. `Match.reactToStrike` owns receiver transitions; a fresh same-leaf
  hit restarts its animation and step-0 damage dispatch. The module copies the
  move record and does not apply damage on connect.
- States 46/47 use approved file 12603 for 45 updates, then hand off to 49 face
  up. State 47 dispatches the fresh-cut effect. State 46 permits one recovery
  attempt; success enters 78 with file 12153 for 33 updates, then 48. Actual
  GLB root samples and CSV clocks are verified. Both provisional selectors
  retain `UNVERIFIED` comments.
- `reactionRules.ts` holds the documented health/hit-count tables and end-code
  rules. `strikeGeometry.ts` holds hit windows, bone-radius multipliers,
  head/pelvis contact, the 180-unit height band, and the 460-unit candidate
  boundary. The initial candidate states are explicitly 1, 2, 3, 4, 5, 7, 9,
  34, 35, 36, 37, 45, 53, 76 and 77; lying/unavailable/engaged candidates are
  excluded, except for state 9's documented posture exception. Search order
  is ascending player index.
- `attackSelection.ts` resolves available attacks and numeric standing/running
  choices. `strikes.ts` registers 34–37 and 7, advances hit windows, connects once,
  dispatches guard/counter/reaction outcomes, and returns from a finished strike.
  `strikeInput.ts` extends locomotion through sampled pad words. State 34 retains
  its initial target context, resolves at B release or eight held samples, and
  selects variants with current D-pad/A. Ordinary running strikes use provisional
  0x8. `strikeCombat.ts` composes the modules and world physics. `no_return_to_stance` is
  normalized from the record's named flags in `src/data/`.
- `guard.ts` registers 76/77 with a five-update guard minimum, six-update
  release and four-update block. Its required Spirit callback receives +1 at
  block completion; it never confuses engine record 3 with move record 3.
  After a block, age 5 represents the source's high age for both the <3 counter
  window and >=5 release gate. `guardRules.ts` supplies counter/clip choices.
- `src/data/combat/hitRadii.ts` computes provisional rigid-bone bounds from
  supplied GLBs, using an explicit model-to-catalog bone-name map and glTF
  skin bind transforms. Tests catch inverse-bind scale compensation, unit
  conversion, and rejection of blended weights. Both supplied rigid wrestler
  models load; no extra radius is invented for an empty bone mesh.
- At this milestone-4 checkpoint reaction destinations 49/51 still required
  milestone 5's handlers (now registered with required selectors in §12). Damage,
  fresh-cut condition effects and condition queries are required integration
  callbacks, not fabricated implementations of milestone 6. The development
  `src/ui/combat/strikePreview.ts` probe counts effect callbacks and pauses at
  the mat-state handoff. `CombatSandbox.vue` exposes **Load strike preview**;
  it reports simulation/resource failures and requires Reset to continue.
- `pairedMoves.ts` and `strikeCounters.ts` implement 100/101 and 105/106:
  own/incoming moveset ownership, per-member clips and root motion, atomic
  release, frozen contact poses, 90/30-update catch timers, A/B follow-ups,
  A-over-B priority, own-slot-182 timeout and Special slot 185.
- Runner/guard contact atomically changes states to 5/77. A collision restarts
  an already active block; the new four-update clip dispatches +1 Spirit once.
  Attack body push uses divisor 2; paired partners do not push each other apart.
- `src/data/combat/strikeClips.ts` loads solo actor clips and both counter halves
  for supplied numeric movesets. Solo receiver files 15257/15295 are not needed
  for generic strike reactions. They remain identity gaps for later paired use.
- Counter placement: 18 of 20 preview receiver files now carry reviewed,
  visually inferred placement; 15021 and 15347 remain open. No universal
  distance or turn is assumed. **`npm test`: 191 passed (20 files).
  `npm run typecheck`: passed. `npm run build`: passed.** The real-GLB preview
  test lands a strike, dispatches its effect in the receiver's turn and reaches
  the documented stagger/mat handoff. A server-rendering smoke check verifies
  the strike loader, four pad cards and tick controls. Edited documentation
  links, fences and whitespace pass. Browser input and WebGL remain untested.

## 10. Resumed counter completion — 2026-10-25

- `moveEndings.ts` classifies release, automatic strike/counter links, holds,
  lock-ups and later positional links. `pairedMoves.ts` preflights the next
  handler before effects, applies completion effects once, and preserves each
  member's tick guard across linked counter phases.
- `strikes.ts` arms an automatic follow-up with the original moveset owner,
  aims at the former receiver and begins advancing on the next update. It uses
  the normal hit/reaction path. Only that linked target gets the additional
  standing-stun 50/51 eligibility; ordinary candidate filtering stays intact.
- The development preview allows the automatic punch to resolve before
  stopping at a mat handoff. It atomically enters 72/73 for a submission or
  74/75 for a pin-type hold, exposing the allocated continuation and pausing.
  These are explicitly development handoffs, not milestone-8 hold gameplay.
- `strikeClips.ts` additionally loads the counter's available hold continuation
  clips. The Rock's 191 resolves to continuation 312 / record 887 / 15022–15023.
  The two missing placement entries remain missing; tests use fixture alignment
  and do not present it as recovered data. No reference exports or GLBs changed.
- **Validation:** `npm test`: **196 passed (21 files)**; `npm run typecheck`:
  passed; `npm run build`: passed. A sandbox SSR smoke check and edited-doc
  links/fences/whitespace checks pass. New tests exercise the automatic punch,
  owner preservation across linked counters, same-tick reruns, atomic 72/73
  handoff with continuation 312, unavailable-link preflight and the narrow
  linked-target eligibility exception. Browser input/WebGL remain untested.
  Milestone 4 remains incomplete while placement 15021/15347 is unresolved.
  Timer rounding was subsequently approved: floor the final result and clamp
  to zero, as recorded above.

## 11. Milestone 5 timer core — not complete

- `timerRules.ts` implements the six documented stun formulas, get-up B4,
  location multipliers and the lying-entry type-7 probability. Only duration
  expressions are floored; the probability retains its fractional threshold.
  The existing provisional quick-recovery rule now shares that probability
  function. No additional RNG draw or recovery action is introduced.
- `countdown.ts` accepts sampled A/B/L/R edges at most every three updates,
  subtracts an extra update on every fourth accepted press and clamps at zero.
  A repeated tick cannot decrement again, including after a restart. It is
  for stun/get-up clocks; pin/submission escape termination remains unresolved.
- `combatTimers.ts` supplies per-wrestler clocks, a timer-region callback,
  consecutive-knockdown bookkeeping and the climb extension API. Locomotion
  can reset the streak at the beginning of state 1, before Run or another
  input transitions away. Reaction completion has an integration hook for
  starting type-2 stun after damage and before destination entry.
- At this timer-core checkpoint the sandbox still paused at mat handoffs;
  states 49–52/79 and the remaining grappling handlers were not installed.
  The subsequent decisions and recovery implementation are recorded below.
- **Validation:** `npm test`: **224 passed (22 files)**; `npm run typecheck`:
  passed. Numeric tests cover all six formulas, intermediate fractions,
  location multipliers, zero clamps, probability thresholds, three-update
  press acceptance, fourth-press reductions, latched taps, held buttons,
  reruns, region order and post-damage reaction handoff. State-1 reset is
  checked on an update that immediately starts running. Edited documentation
  fences and trailing whitespace pass. No browser/WebGL checks were run for
  this engine-only change.

## 12. Recovery handlers and settled timer decisions

- Applied the approved Special! overrides and special-move effective-K rule.
  Stored knockdowns remain unchanged by the −2 calculation adjustment.
- `recovery.ts` registers **49, 50, 51, 52, 79 and 153**. It counts each real
  lying entry once, rolls type 7 once, initializes get-up time with the 180
  last-damage override after 46/47 or a supplied submission context, and holds
  an expired clock while the virtual stick is tilted or a blocker query says
  obstructed, taunted-at or approached by a runner.
- Tree-of-woe entry uses type 7 with the supplied weak/strong hold context.
  Standing-stun states play supplied waiting/recovery clips; get-up and roll
  playback uses supplied clips and their numeric end codes. End turn, posture
  and location apply once. Reruns do not advance either phase twice.
- Missing animation/context/selection hooks report a specific gap. The force-15
  flag and type-7 success remain explicit hooks with no invented behavior.
  Selector fixtures in tests are not production defaults or recovered source.
- The strike preview now installs these handlers and wires the timer region
  into each wrestler. Reaction and paired-move completion start type-2 stun
  from the current condition. It retains the automatic linked-strike handoff
  behavior and shows the specific missing recovery choice when pausing.
- **At this checkpoint milestone 5 remained incomplete:** grapple handlers
  80 → 81/82 → 85/86 and runtime chooser integration were still pending (now
  implemented in §13 with the missing source inputs kept explicit).
  CPU/director, condition/Spirit effects and hold resolution remain hooks.

`grappleRules.ts` now supplies the independent numeric table for front/back,
turnbuckle and apron holds, including all Special! gates, plus the 22/34-update
grab timings, inclusive 13–14/20–21 windows and 150/210/90 pick durations.
At this checkpoint it took an explicit direction category; virtual-pad
classification and runtime integration followed in §13 after the user's answers.

**Validation:** `npm test`: **277 passed (24 files)**; `npm run typecheck`:
passed. The production build passes with the existing large-chunk warning;
sandbox SSR and edited-doc links/fences/whitespace checks pass. Recovery tests
cover 49-entry counting, effective K, the 180 override, blockers, hook gaps,
type-7 thresholds and once-only effects, same-tick reruns, numeric 79/153
selection and end metadata. The new grab/table tests cover every documented
hold row, Special! gate, window and pick duration. Browser input and WebGL
remain untested interactively.

## 13. Grapple and lock-up flow — source inputs still required

- `grapples.ts` registers solo **80**, paired **81/82** and **85/86**. State 80
  snapshots Special! at entry, resolves the virtual-pad eight-update A decision,
  diverts A+B to the strike owner, and checks only frames 13–14 or 20–21.
  Missing geometry holds the contact frame without extra input samples or drawing
  random numbers. Ordinary contact preflights setup before atomically pairing;
  grapple blocks and role swaps call the milestone-7 response hook.
- Lock-ups position each member in his own turn for six updates, then preserve
  the full 150/210/90 picking clock. The chooser implements vertical diagonal
  priority and the approved simultaneous-input priority. It retains moveset
  ownership for finisher steal, checks numeric slot availability, substitutes
  159/161 for giant-incompatible records and exposes later reversal/outside/
  positional owners through hooks. Named giant/reversible flags are normalized
  only in `src/data/`; no new packed capability assignments were invented.
- D-pad held seven samples uses MOVEMENT §3.7's shared walking stand-in, once
  per member per tick. Timeout or R alone starts the supplied release clips,
  then releases both through 48 without move damage. Missing release data holds
  the pair rather than skipping that animation.
- Ordinary moves reuse counter playback's per-member guards and ending
  resolver. Both halves finish atomically; an end-code-6 lock-up preflights
  its setup before effects and reuses the same engagement. Missing setup can
  be supplied later without applying completion effects twice.
- Added four reviewed file-map entries from embedded GLB source metadata;
  weak/strong attempts use spec clocks with the approved 48 fallback, marked
  `UNVERIFIED`. Base lock-up 11905/11906 remain identity-only. The research
  roster, CSVs, GLBs and existing placement values are unchanged.
- **Load strike preview** now accepts A tap/hold and plays the real attempts
  until the first missing contact query. A+B uses the existing strike pipeline.
  **Milestone 5 remains incomplete:** contact geometry, lock-up timing/
  positioning/variant/release rules and recovery selectors still need source
  inputs. CPU/director, condition effects, reversals and mat/position options
  remain with their scheduled owners.

**Validation:** `npm test`: **322 passed (25 files)**; `npm run typecheck`:
passed. Production build and sandbox SSR smoke pass; the existing large-chunk
warning remains. Edited-document links/fences/whitespace pass. Added coverage
checks virtual-pad diagonal/opposing inputs, simultaneous priorities and
Special!/companion gates; grab clocks, contact/setup gaps and atomic pairing;
six-update positioning and full pick windows; release, ownership, availability,
giant/outside/reversal dispatch, per-member walking and end-code-6 preflight.
Real GLB tests verify the four embedded identities and the preview's weak/strong
contact pauses and A+B diversion. Browser input and WebGL remain untested
interactively.

## 14. Documentation handoff — 2026-10-26

- Audited every repository Markdown file against the current runtime/data/test
  composition. Added [HANDOFF.md](../HANDOFF.md) with the installed state list,
  milestone boundaries, source-input contracts, file map, controls, known data
  holes and ordered next steps. README and all domain guides link to it.
- Corrected stale future-tense loader/player/grapple claims and distinguished
  historic checkpoints from current status. The nested project README now
  redirects to the real root. Spec formulas, settled behavior, reference data,
  runtime code, tests and placement evidence were not changed by this pass.
- The next work remains source review for 15021/15347 and milestone 5's required
  contact/setup/release/recovery inputs, then production grapple resource loading
  and browser verification. Follow Blueprint §10 after those slices are complete;
  director/CPU still require their own specifications.
- Re-ran **322 tests in 25 files**, typecheck and production build: all pass,
  retaining the existing Vite chunk warning. Sandbox SSR and runtime registry/
  catalog inspection pass. All **14 Markdown files** pass local link/anchor,
  fence and trailing-whitespace checks. No interactive browser/WebGL or new
  Blender placement review was performed.

## 15. Milestone 6: Damage, condition, Spirit and ring taunts — 2026-10-26

- `damageRules.ts` implements four-factor main health damage, modes 0/1/2,
  max-health decay floored at 64, tenths-rounded five-part joint stamina with
  held-limb selection (`< 15`), KO/bleed probability tables, low-health `+3`
  attacker Spirit bonus, the provisional field-5 bleeding Spirit bonus
  (`UNVERIFIED: DAMAGE-SYSTEM §5.4`) and the 30-second `DamageLog`.
- `spirit.ts` owns per-wrestler Spirit (`0..100`, initial `50`, companion cap
  `99`), frozen `Empty` (`300 -> 40`), `Full` (`600 -> 70`) and `Special!`
  (`600 -> 60`, `−60` per special attack), consecutive 120-update state-1 drift
  with the in-ring vs. outside-opponent `−8` rule, and `w.body.special` sync.
- `condition.ts` owns health/max health, joints, `heldLimb`, `bleeding`, `ko`,
  `lastDamage`, `lastMoveSpecial`, `afterSubmission`, `previousRecord`, 60/90
  state-1 health regeneration, strike reactions (`46` over `47`), paired move
  completions, taunt completion/interruption (`−10`) and block Spirit (`+1`).
  Locomotion and guard select hurt stand (`11746 + limb`), hurt walk
  (`11797 + 6 * limb + selected`) and hurt guard/block (`base + 2 + limb`),
  and `w.body.leg` halves walking/running speed when leg stamina drops below 15.
- `taunts.ts` registers **27** (`taunt`) and **28** (`corner taunt`) under
  `Match.Taunting`, adds verified file **12168** (`going-down-on-one-knee-12168`)
  to `animation-file-map.json`, wires standing (`227–230` / `12168`), corner
  (`232`), getting-up (`231` from `78`/`79`) and 7-update ≥135° mock taunts,
  and exposes `isTaunting` to recovery's get-up blocker. Apron (`234`), top-rope
  (`233`) and winner (`235`) triggers remain with milestone 9 and the director.
- `strikePreview.ts` and `CombatSandbox.vue` now run live condition, Spirit and
  taunt regions and display HP/MaxHP, Spirit/phase, joint stamina and flags.
- **Validation:** `npm test`: **337 passed (28 files)**; `npm run typecheck`:
  passed; `npm run build`: passed. New tests in
  `tests/combat/{damage,spirit,taunts}.test.ts` cover every damage factor, mode,
  joint/held-limb threshold, KO/bleed precedence, regen, Spirit phases/drift and
  taunt/mock/kneel/interruption paths.

## 16. Milestone 7: Reversals, grapple defense and running evade — 2026-10-26

- `src/data/combat/reversalVariants.ts` loads all **2,136** rows of
  `nm-reversal-variants.csv` (`record`, `reversible`, `styles[0..5]`), validates
  parity with `moveRecords`, and exposes `reversalVariants` on `combatCatalog`.
- `data/animations/animation-file-map.json` adds six embedded-GLB-verified
  grapple-defense/counter shared identities (**11858, 11859, 11879–11882**),
  raising explicit shared coverage to **319** (**78** engine rows remaining).
  `strikeClips.ts` loads slot **208** (`Roll` / `Cartwheel`) and `11858–11859`,
  `11877–11882`.
- `reversalRules.ts` implements `type 0` (`spiritReversalChance`), `type 1` /
  `type 8` (`lockupReversalChance`, `giantReversalChance`, weight bonus, strong-grab
  health/max-health scaling), `type 3` (`whipCounterChance`), `nm-reversal-variants`
  offset selection (`n = 0` for `130–136`, `159/161`, `287`), effective `t9`
  (`Math.max(1, t9 ?? 0)`) and non-reversible special-choice filtering.
- `pairedMoves.ts` adds `PendingMoveSwap` (`swapFrame`, `activate`) and swaps
  actor/receiver atomically when actor (`85`) reaches `t9`, capturing current
  per-member `lastTick` guards at swap time so neither member advances twice.
- `reversals.ts` registers **6** (`Moving.Running`), **107** (`Control.Defending`)
  and paired **108/109** (`Engaged.Grab`), wiring lock-up reversal rolls (one
  press per lock-up, no-draw `Special!` gate, companion restriction except for
  automatic giant rolls), back/apron immediate counters (`84/85/162/148/152`),
  front/turnbuckle `t9` swaps (including `131` chaining into defender's `85`),
  chained grapple links (`73–80` uniform 4-way random, `108–123`, direct links)
  with automatic giant rolls, standing `L` (`107`, 5-update window -> `108/109`
  behind `grabCounter`), simultaneous-grab role swap (`80` step 4 `< 3` updates)
  and voluntary running `R` (`loc.bits & 0x3C5` -> `6`, slot `208`, `+1` Spirit).
- **Validation:** `npm test`: **346 passed (29 files)**; `npm run typecheck`:
  passed; `npm run build`: passed. New tests in `tests/combat/reversals.test.ts`
  cover every probability band/modifier, variant table lookup, Special!/companion/
  giant roll rules, `t9` front swap with reruns, back/apron/turnbuckle-back
  chains, `107 -> 108/109` 5-update boundary, simultaneous-grab role swap and
  running `R`/`L` rules.

## 17. Mat implementation and documentation review — 2026-10-26

- Reviewed the current source after the milestone-7 checkpoint. `matRules.ts`
  and `mat.ts` now implement ground grapples **70/71**, rollover **54/55**,
  pins **68/69**, submissions **72/73** and pin-type holds **74/75**. The core
  includes posture/head-or-feet slot selection, Special! replacement/steal,
  type-0 ground reversals, sampled pin/escape timers, 31-update wrench damage,
  tap-out checks, rope-contact checks and pinfall/submission defeat callbacks.
- `StrikePreview` installs `Mat` on the same registry and `PairedMoves`
  instance as strikes/grapples/counters. Available hold continuations play
  without a stop-only 72/73 handoff. Ground setup/drag, rollover, pin cover,
  hold release, submission crawl and referee count remain missing selectors.
  The current preview has **50 registered leaves**. Ground slots **236–251**
  and **155–158**, including available hold/pin continuations, are preloaded;
  ordinary standing-grapple coverage is still incomplete.
- **Milestone 8 is not complete.** The current negative-expiry timers,
  submission health formula and ring-rope-contact implementation need review
  against §4's unresolved questions. This documentation update records the
  code's behavior without approving new design rules or promoting fixtures to
  production defaults. Director/CPU remain hooks pending their specifications.
- **Latest validation:** `npm test` reports **366 passed, 1 failed, 367 total
  in 30 files**; the new mat file has **20 passing and 1 failing** tests. Its
  ground-grapple range test fails at `tests/combat/mat.test.ts:921`: expected
  lying state **49**, received get-up state **79** after one update. The cause
  has not been resolved. Typecheck and production build pass (build output was
  directed to `/tmp`, preserving `dist/`); the Babylon core chunk remains
  large. Preview registry inspection and sandbox SSR pass. Browser input,
  WebGL, skinned alignment and a new Blender placement review were not run.
- Updated README, handoff and relevant domain guides to match that baseline,
  preserve historical checkpoints, and identify source/selector work and the
  failing test as open work. This pass changes documentation only; runtime,
  tests, reference data, animation placement and assets are unchanged.
- All **14 Markdown files** pass local link/anchor (**104 links**), fence and
  trailing-whitespace checks. Design equations and checkpoints §§5–16 are
  unchanged.

## 18. Save-system design and scheduling — 2026-10-26

- Recorded the agreed design in [save-file-plan.md](../settings/save-file-plan.md):
  IndexedDB owns normal saves/autosaves for settings, custom arenas, created
  wrestlers and imported image bytes as their features become available;
  `.vpg` is a portable backup rather than the live save mechanism.
- Scheduled S1–S2 as the next application milestone after investigation/repair
  of the known mat-test failure. It covers the existing settings/arena tools
  plus tested backup/restore. It does not wait for all combat milestones or
  untraced animation placement and does not renumber the HFSM build order.
- S3 must land before player texture-image import; S4 accompanies approved
  Create-a-Wrestler data/UI; S5 accompanies playable-mode progress/result rules.
  No wrestler schema, unlock condition or director behavior was invented here.
- Replaced the original required first-launch file dialog and live ZIP-save
  assumptions with automatic local saves, optional global-settings restore,
  atomic backup import and reminders through an explicit in-game Exit action.
  Browser-tab closure cannot reliably run a backup download.
- This pass updates documentation only. Runtime, tests, dependencies, bundled
  assets and source data are unchanged. The previous source-review test/build
  baseline remains recorded; runtime checks were not rerun for this planning
  pass. Documentation links/anchors, fences and whitespace are checked, with
  design equations and historical checkpoints §§5–17 preserved.

## 19. Mat test baseline repair — 2026-10-26

- **Cause of the §17 failure:** the ground-grapple range test put a fresh
  wrestler (Health 255, Spirit 50, LastDamage 0) into 49, with K = 1 after
  the entry. Blueprint §7.2 gives `B4 = 180 − 152.5 − 80 = −52.5`, which floors
  to a **0** get-up timer, so the recovery handler correctly moved the target
  to 79 on its first update. The engine matched the spec; the test never held
  its target down.
- **Fix:** `tests/combat/mat.test.ts` now calls
  `h.timers.extendGetUp(target, 20)` immediately after `setState(target, 49)`.
  This follows the existing `recovery.test.ts` pattern. The test spans six
  updates. No runtime source, data or other assertion changed.
- **Observation, not a decision:** tracing the other ground tests showed that
  the rollover test's successful rollover begins with its target in **79**.
  The mat gates check `posture.lying`, which remains true until the get-up clip
  finishes. This is recorded as the open "Ground-target eligibility" question
  in §4; the gate and test were left unchanged pending that decision.
- **Validation:** `npm test` reports **367 passed (30 files)**, including all
  21 mat tests. `vue-tsc --noEmit` and `vite build` pass, with build output in
  a temporary directory so `dist/` stays unchanged; the Babylon core chunk is
  still about 5.53 MB. Sandbox SSR and the 50-leaf registry check were not
  rerun because no runtime source changed since §17.
- Updated README, handoff, blueprint status, the save-system plan and the
  animation guides to the green baseline. Persistence S1–S2 is now unblocked.
  The handoff records the 49-entry test pitfall and the nested Git checkout's
  actual contents. Design equations and checkpoints §§5–18 are unchanged.

## 20. Counter placement second pass — 2026-10-26

- **Scope:** handoff item 2. Blender MCP review of the two unresolved counter
  receivers against the supplied footage, using the 2026-10-23 harness and
  acceptance rules unchanged. Evidence and values are in the
  [placement review](../animations/strike-counter-placement-review.md#second-pass--2026-10-26)
  and its `placements.json`. No engine source changed.
- **15347 placed (`hypothesis`):** `[0, 0, 1.1]` m at 180°. The footage shows a
  parry, not the head strike the first pass searched for. The actor's raised
  left hand/forearm meets the target's extended fist on frame 0 and sweeps it
  aside through frame 7, with zero core overlap on all 26 updates. The distance
  band is 1.04–1.22 m, on a yaw ridge of 130–230° with compensating lateral
  offset. That is a single contact event, hence `hypothesis`. The linked
  Austin Punch connects across 0.8–1.8 m, so it does not narrow the band.
  Identical sibling clips were not changed.
- **15021 still unresolved:** the footage confirms a pass-by arm catch. Part 2
  (15022/15023) is exactly continuous with part 1, so its placement is
  `P1 + (0.38, 0, −1.35)` at the same 180° yaw. It is clean at the derived
  value for the end-hold fit. A full 360° part-1 search found no core-free
  placement with both the catch and the end hold; the best compromise
  `[−0.1, 0, 0.8]` at 180° overlaps up to 36 core face pairs during the lunge
  and the arm clamp. **Open decision:** accept that compromise under a new
  multi-part counter rule, or keep waiting for source placement.
- **Data and tooling:** `animations.json` gains one `placement` block (15
  lines). `apply_placements.py` now skips entries already carrying exactly
  their reviewed value and still refuses any other existing placement.
  `verification.json` adds 15347, and a `15347_final.jpg` contact sheet was
  added.
- **Validation:** `npm test` reports **427 passed (34 files)**. That includes
  the updated boundary expectation ({15021} missing, 17 assignments, 19 placed)
  and two real-clip cases. Parry 180 plays with catalog placement into 35/51,
  slot 188 (file 15198) and a connecting strike. Counter 191 still throws for
  15021. `vue-tsc --noEmit` and `vite build` pass; the build wrote to a
  temporary directory so `dist/` stays unchanged. Interactive WebGL alignment
  was not run.

## 21. Approved counter compromise and delegation plan — 2026-10-26

- **Decision:** the user explicitly chose “Accept the reviewed placement and
  its derived hold placement.” This settles 15021 at `[-0.1, 0, 0.8]` m /
  180°, retaining the measured lunge/clamp overlap, and 15023 at
  `[0.28, 0, -0.55]` m / 180°, derived by `P2 = P1 + (0.38, 0, -1.35)`.
  Both are `hypothesis`, no `raw`. This does not approve generic fallback
  placement or change the criteria for other files.
- **Worktree:** both catalog placement blocks and their approval/derivation
  evidence are present. The application script reproduces them. No engine
  source has changed. The current real-clip integration test remains unfinished.
- **Diagnostic:** the new blanket <3 cm all-joints continuity assertion fails.
  At yaw 0, receiver maximum change is 2.94 cm; actor maximum is 7.17 cm while
  the actor body position stays fixed. Both part-1 clips have gameplay length
  35 and 34 baked half-frames, transitioning at frame 34. Distinguish authored
  pose differences from placement error; neither a timing change nor a wider
  tolerance is approved by this observation. The last full 427-test baseline
  predates these changes; fresh full tests/typecheck/build remain required.
- **Delegation:** user requested a plan using Sol Extra High and an external
  Blender-enabled Opus Extra High agent. The
  [implementation plan](../IMPLEMENTATION-PLAN.md) assigns Sol the current
  diagnosis, code integration and validation, and Opus animation evidence and
  source packets. An independent read-only Sol review informed that plan; no
  external Opus/Blender session was launched. Milestone-5 contacts/setup/release
  and recovery are the next integration focus, followed by mat and ring
  positions. Director, CPU and persistence S4–S5 remain behind their contracts.

## 22. Counter handoff validation — 2026-10-27

- **Scope:** plan package A, the approved 15021/15023 slice from §21. Commit
  `d3ddbbf5` plus one test change; no engine source, catalog or placement
  changed. The user had this Claude Opus 5.5 session act as the single writer.
- **Diagnosis:** decoding 15020/15021 and 15022/15023 with the project's own
  GLB decoder reproduces the failing measurements exactly. The jump is
  authored in the source clips:
  - **Receiver:** at the derived P2, 15023's root continues 15021's final root
    horizontally to 0.00 cm. The 2.94 cm maximum is a 2-unit authored drop
    plus pose differences up to 3.05 cm, so the §21 derivation is confirmed.
  - **Actor:** the body is not re-placed. Part 2's raw frame 0 sits
    `(−30, −1, 0)` from part 1's last frame, while the pelvis travels
    `(32, 0, −3)`. Under MOVEMENT §5.3's pelvis-into-base rule that leaves a
    `(2, −1, −3)`-unit root offset, plus an authored pose change of up to
    5.44 cm; together, 7.17 cm at the right foot.
  - **Timing and root motion excluded:** CSV length 35 completes on the last of
    34 baked half-frames (fewer than two remain); no other part-2 frame
    matches better; the hold's `rootMotion:false` gives the same frame-0 pose
    as root extraction would. Each jump is smaller than that member's final
    in-clip step (actor 10.25 cm, receiver 6.28 cm). The GLBs have no base
    node above the pelvis, and record 886/887's timing rows carry no motion
    value that would explain the offset.
- **Decision:** the user chose to assert the exact authored jump rather than a
  tolerance (§1, *Split-clip handoff check*). `tests/combat/strikeClips.test.ts`
  now checks, at yaws 0/90/180/275: each joint moves by the authored
  difference plus its body's re-placement (±5×10⁻⁷ units); the actor body does
  not move; the receiver root lands within 0.1 cm horizontally; both halves
  complete at frame 34 of length 35; and the maximum jumps are 7.17/2.94 cm.
  Moving P2 by 1 cm or starting the hold one frame late fails all four cases.
- **Validation:** `npm test -- --maxWorkers=2` **431 passed (34 files)**;
  `vue-tsc --noEmit` passed; `vite build` into a temporary directory passed,
  leaving `dist/` unchanged. `apply_placements.py` reproduces
  `animations.json` byte-for-byte. Chromium suites were not rerun (unchanged
  persistence/arena paths).
- **Still open:** a browser/WebGL walkthrough of the counter (package F), and
  Blender mesh-overlap evidence and views for 15023 at its derived placement.
  Milestone 4 stays incomplete.

## 23. Blender handoff check — 2026-10-27

- **Scope:** the Blender evidence left open in §22, for the approved
  15021 → 15023 pair. Blender 5.0.1 (MCP addon 1.8, protocol 14) in its own
  scene built by the review's new `scripts/handoff_check.py`, which reuses
  `blender_review.py`. Both parts sit in the engine's world frame, with the
  hold on a base at the actor's body after part 1; five pelvis positions match
  the engine decoder exactly. No engine source, catalog value or test changed.
- **Part 1:** 15021 at P1 reproduces the second pass: up to 36 core face pairs
  on updates 0–8 and 27–32.
- **Hold:** 15023 at P2 overlaps core on all 30 looping updates (up to 23 face
  pairs; actor upper body/pelvis into target upper body), and the actor's hands
  never touch the target's arm. The second pass's end-hold P2′
  `[0.43, 0, -0.38]` m is core-free with the grip on 30/30 updates, but it sits
  `(0.15, 0, 0.17)` m from P2 (the same offset as between the end-hold P1 fit
  and the approved P1) and would pop the receiver root 22.7 cm at the handoff.
  The nearest core-free offset with the grip on every update is 18 cm away.
- **Seam:** hold frame 0 differs from part 1's processed-but-unshown frame 34 by
  up to 8.32 cm of mesh (actor) and 3.82 cm (target). Shown ticks go frame 33 →
  hold 0 (actor 19.9 cm after a 14.1 cm step). The hold's own loop wrap jumps
  8.65 cm every 30 updates.
- **Decision:** the user chose “Keep as approved.” The seamless placement stays;
  the continuous hold overlap and missing grip are a known limitation of the
  15021 compromise, recorded on 15023 in `placements.json`. This does not
  approve overlap elsewhere.
- **Evidence:** `handoff_check.json`; `verification.json` rows for 15021 and
  15023 (existing rows unchanged); contact sheets `15021_final`, `15023_final`,
  `15021-15023_handoff` and `15023_p2_compare`. See the
  [placement review](../animations/strike-counter-placement-review.md#blender-handoff-check--2026-10-27).
- **Still open:** browser/WebGL validation (package F); milestone 4 stays
  incomplete.

## 24. Combat browser gate — 2026-11-04

- **Scope:** the A-related slice of package F. A separate Playwright target
  serves the development-only combat sandbox; the production persistence target
  still serves the production app. It always starts a fresh strict-port server.
  Browser output and Vite caches use the operating system's temporary directory
  with per-process names, so concurrent runs do not reuse stale evidence or
  write tracked `node_modules/.vite`/`dist/` output.
- **Real input paths:** headless Chromium uses the saved default virtual-pad
  bindings and the sandbox's one-update step control. It walks Rock into range,
  drives weak slot 172 into Austin's fresh-guard parry 180, and verifies the
  automatic slot-188 Austin Punch link. It separately holds B for eight updates
  with A on the eighth to select Rock's slot 190, starts Austin's guard one
  update before the hit window, observes 15020/15021 in states 100/101, then
  advances exactly 34 updates into 15022/15023 in states 72/73.
- **Runtime assertions:** the test rejects renderer alerts before and after
  requiring a live WebGL2 context. It checks real GLB loads, exact reviewed
  parry/counter/hold transforms, exactly one paired effect, five screenshots,
  and no page errors, console errors, HTTP error responses or failed requests.
  A real weak grab also reaches file 11892 update 13 and pauses with
  `Missing grab contact`; the test does not fabricate the package-B/D selector.
- **Result:** the hardened gate passed on 2026-11-04 with Playwright 1.64.1,
  Chromium revision 1248 and Node 22.12.0. The tested integration candidate
  comprised the package-C changes in `animations.ts`, `moveEndings.ts`,
  `grappleResources.ts`, its test/audit, and the package-F script, configs and
  browser spec on top of `04765075`. The full unit suite passed 438 tests in
  35 files; typecheck and a production build outside tracked `dist/` passed.
- **Boundary:** package A remains closed; this A-related F slice now passes.
  Package C still awaits integration review. Package F remains open for
  ordinary-grapple, break-off and recovery paths after B–E provide contracts.
  `CombatDebugScene` renders numeric skeleton lines, so this validates browser
  input, playback, placement and WebGL runtime behavior, not skinned-mesh
  alignment. Other browser engines remain untested, and milestone 4 retains
  its separately documented placeholders/restricted target filter.

## 25. Grapple source packet — 2026-11-23

- **Scope:** implementation plan package B, delivered as
  [the grapple source packet](../animations/grapple-source-packet.md) with
  machine-readable results, contact sheets, reproducible scripts and a narrow
  [manifest](../animations/grapple-source-packet/manifest.json). No engine
  source, test, catalog or schema changed.
- **Source facts:** embedded GLB metadata verifies 11907/11908
  (`lock-up-…-kind-2`) alongside 11892/11893 and 11905/11906. None of these
  six files has a row in either research timing table. Every catalog `raw`
  placement is one of three constants: 63/512, 16/0 or 0/0.
- **Evidence:** 11905/11906 are seamless 30-update loops with no root travel.
  The grab attempts' window frames are their closest poses to the loop start.
  All 241 move pairs whose halves start in the lock-up pose carry `raw`
  63 units / turn 512. `head-butt-02` at that placement meets head to head on
  its impact frames and misses at 0.75 m and beyond. 11907/11908 is the only
  pair that starts in the lock-up pose and ends standing apart. Mesh hand
  contact against a standing target spans 0.56–0.94 m ahead of the grabber
  pelvis; radius-based hand tests reach 1.04–1.25 m.
- **Approved the same day:** the user chose every recommended option, now in
  [settled decisions](#1-settled-decisions): lock-up placement `[0, 0, 0.63]` m
  / 180° (`likely`, no `raw`); the `UNVERIFIED` 30-update loop and immediate
  11907/11908 release (length 26, end code 1, end turn 0, root motion); the
  grabber-turns/receiver-slides positioning plan; and the mesh-calibrated
  contact band (0.56–0.94 m ahead, within 0.3 m of the facing line, ascending
  player index). These are approved stand-ins, not recovered rules.
- **Boundary:** this evidence does not establish source gameplay timing, the
  meaning of Blueprint §5.2's `radius`/`reach`, release selection in No Mercy,
  back/turnbuckle/apron variants, other wrestler models or skinned rendering.
  Package D can now integrate the approved contract through the packet's
  manifest; C's integration review is unchanged.

## 26. First ordinary grapple slice — 2026-11-23

- **Scope:** implementation plan package D, using the stand-ins approved in
  §25. The user asked this session to continue implementation, so it was done
  here rather than by the plan's separate coding owner.
- **Data:** `animation-file-map.json` adds 11907/11908 (321 shared
  identities). `animations.ts` loads 11905–11908 with the `lockup-fallback`
  clocks (loop 30, release 26, end code 1, end turn 0). `src/data/combat/lockup.ts`
  holds the approved files, placement (63 units / 180°), contact band and the
  corner radius. The preview preload adds the front table, its reversal
  variants and slot 70 with their continuations (`frontLockupPreloadSlots`).
  Package C's audit still has no production caller.
- **Engine:** `src/game/combat/frontLockup.ts` supplies `contacts`, `lockup`
  and `release` for `Grapples`. Back, turnbuckle and apron holds return null,
  so their named gaps remain. The back bit uses the target's front half-plane,
  and the turnbuckle bit MOVEMENT §2.4's 56.6-unit standing corner radius;
  both are `UNVERIFIED` and can only block. `grapples.ts` is unchanged.
- **Evidence:** `tests/combat/frontLockup.test.ts` (19 real-clip tests)
  covers the band edges, ordering, back/corner gaps, weak/strong contact
  through the virtual pad, exact 63-unit / 180° positioning, a linear off-axis
  plan, pick A without receiver re-placement, R and timer-expiry releases
  (170 units apart afterwards), and the option gap. All 159 preloaded
  front-slice receivers use the same placement as the lock-up. The combat
  browser gate now drives a real grab into the lock-up, the R release and a
  pick-A move to its recovery pause.
- **Results:** the full suite ran 457 tests in 36 files: 443 passed. All 14
  failures come from uncommitted arena/data edits outside this work: the
  `move-slots.json` schema (`source` removed) and 13 save tests rejecting
  `ringTextures.turnbuckleBoltCoverColor` after the bolt-cover slot was
  removed. Typecheck, a temporary-directory production build and the combat
  Chromium gate passed. Chromium 1248 was not installed, so the gate used
  revision 1254 through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.
- **Observed:** a weak grab from 66 units connects on window frame 14, not 13,
  because the lunge only reaches the band's 56-unit near edge then. The
  debug renderer steps positioning at 30 Hz, because `Grapples.advance` resets
  the previous transform after `position()`.
- **Boundary:** front-reversal moves that link to back-grapple slot 77 stop
  with `nextSlot = 77`, since back grapples are not preloaded.
  Undertaker's slot 35 still carries C's `continuation rule` flag and plays
  with the existing ending resolver. Options (whip, corner, tag) report
  `lock-up option`. Recovery after a move (package E) remains the next pause.
  Skinned-mesh alignment is still unverified.

## 27. Recovery integration — 2026-11-23

- **Scope:** implementation plan package E, evidence and integration in one
  session at the user's request. The
  [recovery source packet](../animations/recovery-source-packet.md) holds the
  measurements, a reproducible script and a [manifest](../animations/recovery-source-packet/manifest.json).
- **Evidence:** lying pose *n* carries end code 19 + *n*; 677 of 710 lying
  endings land nearest their own code's pose, and all 76 endings with codes
  44–47 land on poses 25–28. Get-up kinds split by posture flags and all end
  on one kneel pose that 12157 raises to standing. 12558 loops exactly into
  12559; every code-3 ending starts 12562, which ends at 12563's first pose.
- **Approved the same day** (now in [settled decisions](#1-settled-decisions)):
  two-phase get-up in 79; dazed and doubled-over pairs with the stun timer
  deciding; always 79, force-15 off and a no-op type-7 success; the existing
  `isTaunting`/`runningAt` blocker queries with obstructed never true; and the
  end-turn sign fix below.
- **End-turn sign:** the research CSVs' end turns rotate in the opposite sense
  to the GLBs and engine yaw. In the engine's handoff math, get-up 12154 (CSV
  +90°) jumps 148.8 cm as applied and 12.6 cm negated. Of 80 move-CSV clips
  ending near the stance with a turn of at least 20°, 46 continue only when
  negated and none with the CSV sign. `engineYaw` in
  `src/data/combat/animations.ts` now negates every end turn once. State 2's
  provisional files swap accordingly; it has no production caller.
- **Data:** `animation-file-map.json` adds 12202, 12227, 12520, 12521, 12220
  and 12245 (327 shared identities), verified from both embedded GLB fields.
  `animations.ts` gives them `recovery-fallback` timing. `src/data/combat/recovery.ts`
  holds the approved files; the preview preload adds its 37 clips.
- **Engine:** `Recovery` passes the entry end code to `lyingPlayback`, and
  `recoveryPlayback` may return ordered phases. Each phase end applies its end
  turn, lying flags and location as a same-leaf step; reruns do not advance a
  new phase. `src/game/combat/recoverySelection.ts` supplies the selectors;
  52 and 153 return null, so their gaps remain.
- **Evidence in tests:** `tests/combat/recoverySelection.test.ts` (14 real-clip
  tests) covers the data, selection, five lying entries through both get-up
  phases with world-space handoff bounds, dazed recovery, taunting and running
  blockers, the getting-up taunt (231) and the remaining gaps. Its gate test
  repeats real-input grab → front lock-up → Rock's slot 1 → Austin lying →
  get-up → control three times, identically across two runs. The third round
  wears Austin down through the condition owner so the real get-up clock is
  nonzero; he loops pose 26 for exactly that clock, then acts again (B → 34).
  `recovery.test.ts` adds three engine cases (entry code, phases, rejection).
  `animations.test.ts` checks the sign conversion and 12154/12156 continuity.
  The strike-preview and counter tests now expect recovery instead of a pause.
  The combat Chromium gate follows Austin's get-up to standing.
- **Results:** the full suite ran 475 tests in 37 files: 461 passed. The 14
  failures are unchanged from §26: the `move-slots.json` schema case and 13
  save tests rejecting `ringTextures.turnbuckleBoltCoverColor`. Typecheck, a
  temporary-directory build and the combat Chromium gate (revision 1254)
  passed. The 13 production persistence/arena Chromium tests were not rerun.
- **Boundary:** the stand-ins are not recovered rules. Codes 22–37/40–43 loop
  poses that no get-up starts from (14–37 cm jump); short doubled-over stuns
  pop up to 40 cm. Tree of woe, 153, the get-up variant selectors and the
  79/153 mat-eligibility question remain open. Skinned-mesh alignment is still
  unverified.

## 28. Milestone 8 rule review — 2026-11-24

- **Scope:** the four cross-spec questions that gate package G, reviewed
  against the specs, the research CSVs and the current code. The user chose
  every recommended option the same day; they are now in
  [settled decisions](#1-settled-decisions).
- **Termination:** Blueprint §7 floors timers at 0, while MOVE-SYSTEM §9.2
  and DAMAGE-SYSTEM §7 end the kick-out and escape below 0. A tilted stick
  "holds it at 0", which only works if 0 is not the end. The state table
  records 49 → 79 on `B4 < 0`, and the existing get-up acts on the update it
  is observed at 0, which is the same update. **Approved:** pins and
  submissions end strictly below 0, as implemented; the floor covers the stun
  and get-up clocks.
- **Submission health:** the formula
  `floor((300 + AttackerSpirit/2 − Spirit/4 − Health) / 2)` appears in the
  state table (73) and as Blueprint §7.1's type 3. It makes a worn-down
  wrestler's escape longer: 28 updates for a fresh defender (255 health, 50
  Spirit) against a 50-Spirit attacker, so he escapes before the first
  31-update wrench, but 126 updates (about four wrenches) for a worn one
  (80 health, 30 Spirit) against an 80-Spirit attacker. **Approved:** the
  formula, computed once at hold entry, as implemented. The prose in
  DAMAGE-SYSTEM §7, PARAMETERS §5 and COMBAT.md is corrected.
- **Rope break:** `nm-match-rules.csv` says a pinned or held wrestler
  "touching the ropes in the ring" breaks the pin or hold. State 69 says
  "rope contact + rule", and `nm-ring-geometry.csv` places the ropes at ±230
  and lists "rope break" among their uses. **Approved:** contact with an
  in-ring rope, as implemented; "230 units" was the rope coordinate.
- **Ground targets:** slots 236–250 require the opponent's status word to
  satisfy `+0x80 & 9 == 8`: lying bit 8 set and bit 0x1 clear. Bit 0x1 is not
  documented anywhere in the research. The code tested only lying posture,
  which stays true through 79's first phase and 153. **Approved stand-in,
  `UNVERIFIED`:** only a wrestler in 49 qualifies for A (70/71) and C-Left
  (54/55).
- **Code:** `isGroundGrappleTarget` in `src/game/combat/matRules.ts` now
  guards `Mat.requestGroundGrapple`, `Mat.requestRollover` and the ground
  branch of `Grapples.request`. A near a wrestler in 46/47/79/153 is therefore
  an ordinary grab attempt (80), §6.1's "otherwise" row, rather than nothing.
  The other three decisions needed no code change.
- **Tests:** `mat.test.ts` adds a predicate test and two cases (79 and 153)
  in which C-Left with a supplied rollover plan neither rolls nor reports a
  gap, and A starts a grab attempt. The rollover and type-0 reversal tests
  now hold their targets in 49 with `extendGetUp`; both had been grabbing a
  wrestler already in 79 (the handoff's 49-entry pitfall). Existing tests
  already covered the tilt-at-0 hold, below-zero escape, the health direction
  (200 → 65, 50 → 140) and rope contact.
- **Boundary:** this settles rules only. Ground setup/drag, rollover, pin
  cover, release, crawl and the referee count are still missing selectors,
  so milestone 8 stays incomplete. The state table enters 54 from 70 "no
  drag", whereas Blueprint §6.1 lists C-Left → 54/55 directly; the
  rollover-plan packet should reconcile that.

## 29. Package C integration review — 2026-11-24

- **Scope:** the plan's three closure checks for `grappleResources.ts`, done
  in this session at the user's request to continue implementation.
- **Audit-only:** nothing under `src/` imports the module. Package D's
  preload uses its own `frontLockupPreloadSlots`; the audit's 238-file list
  is used only by tests.
- **Ending parity:** runtime `moveEnding` delegates to `attackEnding`, and the
  clip loader copies `clipDefinition`'s end code, so the dispatch is shared by
  construction. A new test feeds the runtime resolver the decoded clips for
  every audited pair of the four preview profiles and checks it against the
  audit's kind and next slot. The pairs cover release, link, counter, hold,
  pin and lock-up endings.
- **Error classification (fixed):** the audit caught every exception from
  `attackEnding` and filed it as a `continuation` gap. `attackEnding` now
  throws `MissingContinuationError` for its three missing-continuation cases,
  and the audit rethrows anything else.
  `tests/combat/grappleResourceErrors.test.ts` checks the typed error, the
  gap classification and that an unrelated failure surfaces. The runtime
  still throws on these cases, as before.
- **Results (§§28–29 together):** the full suite ran 482 tests in 38 files:
  468 passed. The 14 failures are unchanged from §27 (the `move-slots.json`
  schema case and 13 save tests rejecting `ringTextures.turnbuckleBoltCoverColor`).
  All 31 combat files passed. Typecheck, a temporary-directory build and the
  combat Chromium gate (revision 1254), which drives the grab path, passed.
- **Result:** C is closed. Sol may review it with D and E. Its remaining
  rows are the known placement gaps (back counters 84/85, giant fallbacks
  159–162) and the four carry records with `continuation rule`.

## 30. Back-grapple slice — 2026-11-24

- **Scope:** the back hold and the chained back grapples that slot-77 reversal
  links need, evidence and integration in one session at the user's request.
  The [back-grapple source packet](../animations/back-grapple-source-packet.md)
  holds the measurements, reproducible scripts and a
  [manifest](../animations/back-grapple-source-packet/manifest.json).
- **Evidence:** all 103 placed back-grapple clips carry `raw` 16 units / turn
  0. Lock-up kind 3 (11909/11910) is a seamless 30-update loop in the pose 53
  of them start from; fitted to those starts, its receiver sits at 0.47 m / 0
  (spread 0.45–0.53), because 11910 is exported with its pelvis at z −29
  against the moves' +3. Kind 9 (11911/11912) starts in the hold and ends with
  the pair upright and apart, the receiver facing the grabber. All eight back
  counters start in the hold pose with roles swapped. The six reversals that
  link into 77 end in the hold's poses but not its positions: their first
  frames are exported 15–35 cm from their origins, so the link pops 20–70 cm,
  as the approved t9 swaps into the same clips already pop 22–36 cm.
- **Approved the same day** (now in [settled decisions](#1-settled-decisions)):
  the 0.47 m hold and its 30-update loop; the 11911/11912 release; the front
  contact band and mirrored positioning; the fitted counter placements; enabling
  the links with the pop recorded as a known limitation; the owner's moveset
  for chained back grapples; and 95/96 sharing 85/86's playback.
- **Data:** `animation-file-map.json` adds 11909–11912 (331 shared
  identities); `animations.ts` gives them `lockup-fallback` timing.
  `scripts/apply_placements.py` in the packet writes the eight counter
  placements into `animations.json`. `lockup.ts` holds the back files and
  placement, and the preview preload adds back slots 73–81, 84 and 85 with
  their continuations.
- **Engine:** `FrontLockup` takes an optional `back` kind and serves setup and
  release for plain back holds; turnbuckle and apron holds still return null.
  `Grapples` registers 95/96 beside 85/86 under `Engaged.Chained`.
  `Reversals.prepareChainedLink` reads back-chain slots from `move.owner` and
  starts them in 95/96; the giant-counter branch and other chains are
  unchanged.
- **Evidence in tests:** `tests/combat/backLockup.test.ts` (10 real-clip
  cases) covers the data, a grab from behind into 11909/11910 at exactly
  0.47 m / 0, slot 73 starting at 16/0, Rock's 75 continuing the hold pose
  within 8 cm, the R and timer releases (176° apart, about 1.7 m), the
  defender's 84 at −0.61 m, and a front reversal of Rock's slot 10 that chains
  Rock's own 77–80 into 95/96 performed by Austin. `frontLockup.test.ts` and
  `grappleResources.test.ts` were updated for the back preload and the placed
  counters (audit: 247 ready, 17 blocked).
- **Results:** the full suite ran 492 tests in 39 files: 478 passed; the 14
  failures are unchanged from §27. All 32 combat files passed. Typecheck, a
  temporary-directory build and the combat Chromium gate passed; that gate
  does not yet drive a back hold.
- **Boundary:** turnbuckle and apron holds, back options (whip 127/128, carry
  129/130), giant substitutions and their counters, and the handoff
  continuity rule remain open. Rock's 73 (Falling Back Drop) is one of the
  back moves that does not start in the hold pose (43 cm receiver jump). No
  mesh overlap or contact check was run, and skinned rendering is unverified.

## 31. Mat source packet and release slice — 2026-11-24

- **Scope:** package G's first source packet and the selectors it could
  settle without placements, in one session at the user's request. The
  [mat source packet](../animations/mat-source-packet.md) holds the
  measurements, scripts, Blender screenshots and machine-readable results.
- **Evidence:** every preview ground move starts with the actor bent over at
  his origin and the receiver in his exact lying pose at his own root; no clip
  goes from standing to that pose. The catalog's 0/0 ground placement is an
  assumed status: at 0/0 the Choke Hold's actor kneels at the feet (Blender
  mesh check), and only 7 of 26 preview ground records keep the hands within
  25 cm of the receiver at yaw 0 or 180. Identified, untimed shared clips:
  rollover 12358–12373 (four approaches each way) and pin covers 12256–12293
  (four approaches × cover, loop, kick-out, stand-up). No hold or pin release
  clip exists; the handlers set 48. `nm-match-rules.csv` gives the referee
  count (1 per 30 updates, 3 wins). 133 of 138 hold and pin loops roster-wide
  carry end code 0.
- **Approved the same day** (now in [settled decisions](#1-settled-decisions)):
  a mesh placement review before enabling ground grapples; immediate release;
  the 4-unit rope crawl; and the sandbox-only referee count. Decision 2 was
  amended after the end-code finding: the receiver's posture comes from his
  pose, not his clip's end code.
- **Engine:** `src/game/combat/matSelection.ts` holds the stand-ins
  (`immediateMatRelease`, `releasePosture`, `lyingEntryCode`, `ropeCrawl`,
  `sandboxRefereeCount`). `Mat` passes `{ updates }` to `refereeCount`, lets an
  immediate release carry the receiver's posture, and crawls only on presses
  the escape clock accepts (before, any press crawled). The preview wires all
  three, picks the lying pose by posture when a 49 entry has no lying code,
  and pauses on a fall ("Pinfall (match end needs the director)").
- **Tests:** `tests/combat/matSelection.test.ts` (9 cases): the pure
  functions, with real hold-loop poses; and real clips through the preview: a
  back Surfboard Stretch that escapes after exactly its clock and returns
  Austin to control; a 4-unit crawl on an accepted press and none on a second
  press within 3 updates; a School Boy kick-out that leaves Rock lying face up
  on pose 1 and gets him up; and a worn-down Rock pinned on the third count at
  update 90.
- **Results:** the full suite ran 501 tests in 40 files: 487 passed; the 14
  failures are unchanged from §27. All 33 combat files passed. Typecheck, a
  temporary-directory build and the combat Chromium gate (revision 1254)
  passed; the gate does not drive a hold.
- **Boundary:** ground setup, drag, rollover and the generic pin cover stay
  missing until the placement review. Testing showed that holds formed near
  the ropes break on their first update: back moves carry the bodies a metre
  or more, and the rope test uses the joints' bounding sphere. That is the
  approved contact rule, not a defect.


## 32. Ground placement review — 2026-11-24

- **Scope:** package G part 2, the mesh placement review chosen in §31, in one
  session at the user's request: the preview's 26 ground records, their 12
  continuations, the 70 setup motion and a first pass over the shared rollover
  and pin-cover pairs. Evidence, scripts, sheets and the proposed changes are
  in the [ground placement review](../animations/ground-placement-review.md)
  and its `manifest.json`.
- **Evidence:** 70 chooses the move after the pair is placed (slot-map step 4),
  so a placement can only depend on the end and the posture. A mesh search
  summed over each category's moves and its inverted reversal, checked
  visually record by record, puts the attacker 0.3–0.8 m outside the end he is
  at, facing along the body, on an aligned yaw. Face up, head [0, 0, 1.0] m /
  0°; face down, head [0, 0, 1.3] / 180°; face up, feet [0, 0, 1.5] / 180°;
  face down, feet [0, 0, 1.4] / 0°; sitting, head [0, 0, 0.9] / 0°; sitting,
  feet [0.2, 0, 0.6] / 180°; kneeling, head [−0.2, 0, 1.2] / 180°; kneeling,
  feet [0, 0, 1.0] / 0°. 22 of 26 records score better than at the catalog 0/0,
  and frame-0 overlap falls (sitting and kneeling 9–19 → 0–6 deep vertices).
  10 of 12 continuation loops continue part 1 in its clip frame, but the engine
  re-bases the attacker first, so he jumps 26–195 cm (integrated front and back
  holds 26–172 cm). 12168 runs from the stance to the bent pose (3.5 cm) without
  travel. Rollover pairs fit side approaches best (preliminary); covers and
  pick-ups are unresolved.
- **Approved the same day** (now in [settled decisions](#1-settled-decisions)):
  all four as recommended: the category placements for the preview's 26
  records (roster-wide only after a spot check); the pelvis re-anchoring rule
  at continuation starts with derived continuation placements; 12168 as the
  70 setup with the attacker, not the opponent, moved to the start spot; and
  finishing the rollover, cover and pick-up placements before integrating.
- **Shared pairs (same day, per the fourth decision):** the overlap score
  cannot rank them, so the fits come from poses checked visually. Rollover
  approach 3 lifts the legs from the feet spot; 1, 2 and 4 roll the opponent
  from the head spot. Each ends with the opponent in the opposite lying pose
  turned 180°, and the actor clips are shared by both directions. Each pin-cover
  approach is one placement for all four steps (1 cover, 2 loop, 3 kick-out,
  4 stand-up, which follows the loop): [0, 0, 0.25], [0, 0, 0.70],
  [−0.13, 0, 1.6] and [0.12, 0, 0.65] m, all 180°. Pick-up step 1 stands at the
  opponent's side about 0.76 m away and lifts the head; the approach is the
  posture × the side the head is on. Steps 1–3 of both chains share a frame;
  pick-up steps 4–5 do not. Decisions 5–7 (rollover selector and placement,
  pin-cover placements with the selector left to M9, pick-up step-1 placements
  for state 56) were approved the same day, and the slice was integrated (§33).
- **Engine and tests:** unchanged by the review itself; see §33.

## 33. Ground grapple and rollover integration — 2026-11-24

- **Scope:** the user approved decisions 5–7 and asked for integration of all
  seven, in the same session. Packet: [ground placement review](../animations/ground-placement-review.md#integration).
- **Data:** `src/data/combat/ground.ts` (category placements, 12168 setup,
  rollover pairs; pin-cover and pick-up placements recorded, unwired). The
  catalog's 26 preview ground-move receivers and 12 continuation receivers carry
  the approved placements (`hypothesis`, written by the packet's
  `apply_placements.py`). The 16 rollover files are verified identities in
  `animation-file-map.json` with `mat-fallback` clocks in `animations.ts`.
- **Engine:** `GroundGrappleSetup` gains `approach` (move the actor over his
  setup clip to the inverse placement; the receiver stays) and an optional
  receiver playback (omitted: he keeps his lying loop). A and C-Left share one
  70 entry; the drag/rollover/move decision moved to the end of the setup.
  `rollover` hooks receive `atHead`; both rollover members start on the same
  update. `Mat.prepareHold` re-anchors the attacker by pelvis continuity before
  committing a continuation and places the receiver by its placement.
  Selectors in `matSelection.ts` (`groundCategory`, `inversePlacement`,
  `groundSetupPlan`, `rolloverPlan`) are wired in the strike preview.
- **Decision 2 as implemented:** approved as re-anchoring each member. That is
  identical to re-anchoring the attacker and placing the receiver by the derived
  placement unless the receiver was displaced during part 1. The combat browser
  gate showed such a case: rope physics pushed Rock 48 cm during the 15020/15021
  counter near a corner, and per-member re-anchoring would have left the 15023
  hold misaligned by 48 cm throughout. The attacker-only form keeps pairs aligned
  and the approved P2 authoritative. The gate's expected handoff transforms
  changed accordingly (Austin 104.0 / 139.9, previously 105.8 / 143.0; Rock 140.8 /
  189.5, previously 142.6 / 192.6).
- **Correction:** 12168's engine-CSV row is 10 updates, not the 15 the handoff's
  data table (and decision 3's text) stated; the engine uses the CSV.
- **Tests:** new `tests/combat/groundSelection.test.ts` (9 cases): categories,
  placements and inverses, catalog placements for all 68 preview ground slots,
  rollover clocks/end turns, the approach selector, and real clips through the
  preview (Choke Hold setup and hold start, Armbar 02's re-based loop, a
  feet-end rollover, Surfboard Stretch's hold start). `mat.test.ts`: the C-Left
  rollover now passes through 70, plus a drag-decision case. `strikeClips.test.ts`
  asserts the new 15022/15023 handoff (attacker pelvis continuous, receiver
  placed by P2; largest joint jumps 5.00 / 5.35 cm, previously 7.17 / 2.94).
  Identity counts rise by 16 (`animations.test.ts`, `catalog.test.ts`).
- **Results:** the full suite ran 511 tests in 41 files: 497 passed; the 14
  failures are the unchanged arena/data set (§27). Typecheck, a scratch-directory
  build and the combat Chromium gate (revision 1254) passed; the gate still does
  not drive a ground grapple. Generated caches were removed.
- **Boundary:** the drag, the generic pin cover (milestone 9) and pick-up
  (state 56) stay gaps; only the preview roster's ground files carry fitted
  placements (the rest of the roster keeps the assumed 0/0 until a spot check).
  Physics pushing one member of an active paired move (the rope push above) is a
  separate engine question, not changed here.

## 34. Ground grapple browser gate — 2026-11-24

- **Scope:** the first remaining milestone-8 item in the handoff. Package F's
  development Chromium target now drives the §33 slice through real input in a
  second spec, `tests/browser-combat/ground-grapple.spec.ts`. The shared driver
  (step, control, reset, tap/hold, failure recorder, preview start-up) moved to
  `tests/browser-combat/sandbox.ts`; `strike-counter.spec.ts` keeps its
  assertions unchanged. No engine, data or UI source changed.
- **Real input path:** nothing holds the receiver down artificially. Austin
  first walks 25 updates toward mid-ring. Rock's weak grab, then B + D-pad Down
  (his Shoulder Breaker, 13303/13304), leaves Austin face up on lying pose 12879
  at (84.7, 110.5), within reach, with a 14-update get-up clock from the move's
  damage. In that window:
  - **A:** 70/71 with 12168 for 10 updates. Rock alone slides to the face-up
    head spot (100 units from Austin's root, facing along him). Rock's slot-236
    Armbar 02 (15747/15748) starts there and hands off to its 72/73 loop
    (15739/15740) with no pause; Rock's base is re-anchored. The move's damage
    is dispatched once. One 31-update wrench takes the held arm's joint from 46
    to 44. Austin's escape clock runs out 44 updates into the hold, and the
    immediate release leaves him on face-up lying pose 12877.
  - **C-Left:** the same setup and spot, then the rollover from the head
    (approach 2 by the match RNG, 12368/12369). The 180° end turn leaves Austin
    face down (12878); his face-down get-up 12158, then 12157, returns both
    wrestlers to state 1.
  - Austin's root stays at (84.7, 110.5) from 71 through 86, 73 and 55.
- **Runtime assertions:** exact transforms and animation file/frame at each
  phase, the condition line's health, joints and held limb, effect-dispatch
  counts, no pause status, six screenshots, and no page errors, console errors,
  HTTP error responses or failed requests.
- **Finding (push-out):** the same moves staged where the first spec walks Rock
  put Austin at x 164.5, near the +x rope. There the wall push-out
  (`Locomotion.physics`, a whole-skeleton sphere against the ropes) moved the
  lying receiver 6.6 units at the Armbar's start. The hold start re-placed him,
  and the hold broke on rope contact on its third update. This is the open
  question of whether physics may push one member of an active paired move
  (§33's 48 cm counter case). The gate stages mid-ring so that it shows the
  approved placements without the push.
- **Not followed:** after escaping a submission, Austin's get-up clock is 423
  updates (last damage counts as 180). The rollover leg covers a get-up to
  standing instead.
- **Result:** both combat specs passed twice (Chromium revision 1254 via
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, Playwright 1.64.1): 32 s and 24 s.
  `npm run typecheck` passed. `npx vitest run --maxWorkers=2` ran 511 tests in
  41 files: 497 passed, with the same 14 unrelated failures (§33); no unit test
  changed. Generated caches were removed; tracked `dist/` was not written.
- **Boundary:** debug skeletons, not skinned meshes; Chromium only. The back
  hold (§30), the rope crawl and the sandbox referee count are not yet driven by
  the browser gate.

## 35. Roster ground placement spot check — 2026-11-24

- **Scope:** the next milestone-8 item in the handoff. Decision 1 (§32)
  approved the category placements for the rest of the roster only after a
  spot check. Evidence:
  [ground placement review, roster spot check](../animations/ground-placement-review.md#roster-spot-check)
  and its `roster/` files.
- **Inventory:** the 64 movesets reach 71 ground records. The 26 reviewed ones
  include all eight shared reversals, so 45 move receivers remained (none in
  the sitting-feet or kneeling-feet categories), 38 of them with hold or pin
  continuations.
- **Evidence:** every unreviewed receiver starts in exactly its category's
  reviewed lying pose, and every attacker in the shared bent pose (within
  4 cm). A capsule screen, calibrated against the review's mesh results (18 of
  19 reviewed moves agree), scores the category placement above the catalog 0/0
  for 42 of 45. Mesh scores and five-sample sheets for 24 of the 45 (all
  outliers, both thin categories, the most-used moves and controls) show every
  move working its end and making its named contact. The three that score below
  0/0 mount the chest or lie on the back, which the score counts as core overlap
  (as for the reviewed face-down Camel Clutch). With the sample added, no
  category's summed optimum moves more than 0.2 m, within the review's stated
  uncertainty. One per-move outlier: the Goku-Raku Stretch (Special! slot 155,
  one user) overlaps the opponent's back during its lift at 1.0 m and is clean
  at 1.3 m. 70 cannot know the move, so it keeps the category placement as a
  known limitation.
- **Applied under §32's approval:** 45 move receivers took their category
  placement and 36 continuation receivers the placement decision 2's rule
  derives (both `hypothesis`, no `raw`), through the extended
  `apply_placements.py`. The derivation then included part-1 end turns, which the
  engine applied before re-anchoring (superseded by §36, which removed that
  turn), and reproduced all 12 reviewed values. The two loop files shared by two moves (15740, 15872) derive one value
  from both. Pose-only jumps with the rule are 0–5 cm mean.
- **Open at the time (settled in §36):** Ultimate Punching's part 1 and loop end with a
  −146.6° attacker turn that the engine applies at the handoff and at every loop
  wrap. The loop is authored without it, so its continuation receiver keeps its
  catalog value. Nine roster continued moves carry end turns, including Austin's
  Knee Strikes 01 (−270.7°) in the preview.
- **Tests:** `groundSelection.test.ts` gains two cases. Every roster ground
  receiver is at its category placement (reversals inverted), and every roster
  continuation receiver is checked against the derivation recomputed from the
  real clips (engine loader and `rotate`). Both fail on the previous catalog.
- **Results:** `npx vitest run --maxWorkers=2` ran 513 tests in 41 files: 499
  passed, with the same 14 unrelated failures (§33). `npm run typecheck`
  passed. No engine or UI source changed; the combat Chromium gate's moves
  (Rock's Shoulder Breaker, Armbar 02 and the rollover) are reviewed preview
  files whose placements did not change. Generated caches were removed.

## 36. End turns on continued moves — 2026-11-24

- **Scope:** the question §35 raised. The user approved the recommended rule
  the same day: end turns apply only when a move returns the wrestler to a free
  state, not at a continuation handoff and not on loop wraps. Evidence:
  [ground placement review, end turns](../animations/ground-placement-review.md#end-turns-on-continued-moves)
  and `roster/end_turns.json`.
- **Evidence:** across the 299 master clips with a turn of 20° or more that end
  in stance and stand upright, the end turn equals the final chest facing after
  a constant measurement offset (signed residual quartiles −29° to −15°): a turn
  re-aligns the base for a next clip authored facing +Z. Of the nine roster
  continued moves with turns, Somersault Kick ends as a release (its turn is
  correct as applied) and Shoulder Thrusts and Cocky Pin turn about −360°. In the
  other six (Knee Strikes 01/02/03, Stalling Piledriver, Jumping Armbar
  Takedown, Ultimate Punching), each loop continues part 1 and closes its seam
  unturned (0.3–4.6 cm mean) and jumps 17–67 cm turned. Applying the loop's turn
  at the release cuts the facing change into stance: Ultimate Punching 149° →
  31°, Knee Strikes 01/03 53° → 36°, Stalling Piledriver 28° → 16°, Knee Strikes
  02's receiver 30° → 14° (offset-corrected means over the loop).
- **Engine:** `pairedMoves.ts` skips a member's end turn at completion when
  `continuesInLoop` (a hold, or a pin with a continuation); `Mat.advanceLoop`
  no longer turns at a wrap; `Mat.tryBeginRelease` applies each member's loop
  end turn before the immediate release (`applyLoopEndTurns`). All marked
  `UNVERIFIED: MOVE-SYSTEM §6.4`. Other completion sites (strikes, reactions,
  grabs, reversals, recovery, taunts, rollover, release clips) end in free
  states and are unchanged; so are locomotion loops, which this decision does
  not cover.
- **Data:** with no turn at the handoff, the continuation derivation is the
  review's own formula again. Ultimate Punching's continuation receiver
  (15882) took its derived `[0.01, 0, 1.01]` m / 0° (pose-only jump 3.6 cm); every
  other placement is unchanged. The roster manifest now lists 38 continuation
  entries (37 files) and records the previous assumed values from `95b3ae3b`.
- **Tests:** `frontLockup.test.ts` gains two cases: `continuesInLoop` by ending
  kind, and Austin's Knee Strikes 01 through real input, where the handoff keeps
  his yaw and continues his pose under 10 cm mean, no loop wrap turns him, and the
  release to 48 applies −270.7° once. Restoring any one of the three old
  behaviours fails it. The roster continuation case in `groundSelection.test.ts`
  now covers all 51 continued ground moves.
- **Results:** `npx vitest run --maxWorkers=2` ran 515 tests in 41 files: 501
  passed, with the same 14 unrelated failures. `npm run typecheck` passed. `npm
  run test:browser:combat` (Chromium 1254) passed both specs unchanged (31 s and
  24 s). Generated caches were removed; tracked `dist/` was not written.

## 37. Ground drag and paired push-out — 2026-11-25

- **Scope:** the two milestone-8 decisions in the handoff's next-work list, in one session at the user's request.
  Evidence: the [drag source packet](../animations/drag-source-packet.md) (headless decoding plus a Blender mesh check,
  Blender 5.0.1 with MCP add-on 1.8, protocol 15).
- **Evidence:** the mat packet's "no drag clip" covered only the catalog. In the unidentified pool (1,835 GLBs) three
  receivers lie on every frame and travel 62–63 cm per seamless cycle: 12337, 12345, 12353. Their block, 12326–12357,
  holds four approaches of entry, loop, let-go and a short variant, actor even and receiver odd. In every loop the
  actor's hands hold one limb rigidly (2.0–3.5 cm residual over 27 frames) at the 70 categories' yaws. The mesh regions
  with the grip on every frame and no core overlap contain the 70 start spot for face up feet, face down head and face
  down feet; for face up head the 1.0 m spot sinks the actor's legs into the shoulders (338 deep vertices, 52 at 1.3 m).
  The chain 12168 → entry → loop → wrap → let-go → free poses is continuous to 0.2–3.2 cm when the let-go waits for a
  wrap (mid-cycle it pops 12–31 cm). Separately, the wall push-out moved one member of a paired move (§§33–34).
- **Approved 2026-11-25** (now in [settled decisions](#1-settled-decisions)): the drag clips by posture × end with the
  70 spots and 1.3 m for face up head, reached by walking the attacker over the entry; baked-length clocks, the
  release finishing the cycle, the wall look-ahead, no steering, then 48/49 as after the rollover; and pushing an
  engaged pair out of walls as a unit.
- **Data:** the 24 files moved, bytes unchanged, to `assets/animations/shared/ground/dragging/` as
  `dragging-a-downed-target-approach-N-step-M` / `being-dragged-on-the-mat-approach-N-step-M`, with catalog entries
  (directory count 24) and verified identities in `animation-file-map.json` (347 → 371 explicit shared identities).
  `mat-fallback` clocks in `animations.ts`; the four approaches in `src/data/combat/ground.ts` (`drag`), preloaded
  with the ground files.
- **Engine:** `MatOptions.groundDrag` now returns a `GroundDragPlan` (entry, loop, let-go pairs and a placement).
  `Mat` runs the drag inside 70/71 (`startDrag`, `updateDrag`, `startDragStep`, `dragCycleFits`, `finishDrag`); the
  setup and the drag share `approachTo`. The loop cycle plays once per cycle with root motion, so its last sample
  (first plus travel) carries the travel into the base. Feet-end let-gos are authored a cycle from their origin;
  re-anchoring at the step and pelvis continuity at the release absorb that (without it the release jumped 55–65 cm).
  `groundDragPlan` in `matSelection.ts` is wired in the strike preview. `Locomotion.physics` pushes an engaged pair as a
  unit (`pairWallPush`).
- **Tests:** `mat.test.ts` gains the drag flow (entry 22, cycles of 26, a mid-cycle release finishing its cycle, a
  10-update let-go, 48/49; A ignored); the existing gap case stays. `groundSelection.test.ts` gains the configuration and
  clocks, all four approaches with real clips through the preview from mid-ring (per-update pelvis steps under 7 cm
  including the release, no wall contact, about 62 cm per cycle, the look-ahead stopping before the ropes) and a
  mid-ring release. `locomotion.test.ts` gains the unit push. Identity counts and the drag files' embedded IDs are
  checked in `animations.test.ts` and `catalog.test.ts`.
- **Browser gate:** `ground-grapple.spec.ts` gains a real-input drag (C-Left held through the setup, the entry and part
  of a cycle; the cycle finishes, the let-go plays, Rock 48 and Austin 49), its transforms taken from a headless
  replica. In `strike-counter.spec.ts` the corner ropes now push the counter pair together: the 15022/15023 handoff
  sits 48.7 cm further from the corner (Austin 67.6 / 107.6, Rock 104.4 / 157.2; previously 104.0 / 139.9 and
  140.8 / 189.5) with P2 kept throughout.
- **Results:** `npx vitest run --maxWorkers=2` ran 523 tests in 41 files: 509 passed, with the same 14 unrelated
  failures. `npm run typecheck` passed. `npm run test:browser:combat` (Chromium 1254 via
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) passed all three tests. Generated caches were removed; tracked `dist/` was not
  written.
- **Boundary:** the drag's source name, timing and steering, the short variants and the sitting/kneeling drag stay
  untraced; skinned rendering is unverified. Pick-up (56) is next.

## 38. Pick-up (56/57) — 2026-11-25

- **Scope:** the last milestone-8 item in the handoff, in one session at the user's request. Evidence: the
  [pick-up source packet](../animations/pick-up-source-packet.md) (headless decoding plus a Blender mesh check, Blender
  5.0.1 with MCP add-on 1.8, protocol 15).
- **Evidence:** the pick-up chains are a tree, not a line. Step 1 lifts the head; then either step 2 (pull up) or
  step 5 (sit him up and let go); after step 2 either step 3 (stand him up) or step 4. Every join continues in one frame
  (1–5 cm, pair relation 0–3 cm); the review's 17–104 cm "jumps" (§32) were 3 → 4 and 4 → 5, which are not joins.
  Face up, step 4 is the opponent hitting back (the attacker ends on 12562's first pose, 3.5–4 cm); face down, both end
  in the back-hold loop's poses (1.6–1.9 cm), 12–15 cm closer than its placement. Step 5 leaves him sitting (0.6 cm from
  12220) or on all fours (1 cm from lying pose 26). The short form (12206–12242) picks up a sitting or kneeling
  opponent; the face-up one shares the long placement, the face-down one needed a mesh fit (kneeling up moves the root
  29 cm). The source gives the entry and an automatic type-11 roll "(health ≤ 128)", no branch selectors and no timing.
- **Approved 2026-11-25** (now in [settled decisions](#1-settled-decisions)): all four recommendations: the tree with
  the entry, approach and walk; R held at the end of the lift for the full pick-up, otherwise the half; the type-11
  roll at health ≤ 128 with banded values picking the ending; the face-down counter into the back hold.
- **Data:** 64 pick-up files (long steps 1–5 and short steps 1–3 of four approaches) are verified identities in
  `animation-file-map.json` (371 → 435 explicit shared identities) with `mat-fallback` clocks, end codes and fitted end
  turns in `animations.ts`; `pickUpConfig` in `src/data/combat/ground.ts` replaces the step-1-only record and is
  preloaded with the ground files.
- **Engine:** new `src/game/combat/pickUp.ts` (`PickUp`, states 56/57 under `Engaged.Handling`): the lift with the
  approach walk, steps re-anchoring the attacker and placing the receiver by the approach's placement, the R decision,
  the roll, endings with the end turns applied before the pelvises are kept (both pelvises the player last saw), 51 with
  a stun, and the back-hold handoff through `Grapples.prepareLockup` after re-anchoring onto the loop. `pickUpApproach`
  / `pickUpPlan` in `matSelection.ts`; `PICK_UP_ROLL_MAX_HEALTH` / `pickUpReversalChance` in `reversalRules.ts`;
  `StrikeInput` gives R's press to the pick-up before the guard; the strike preview wires it (two more leaves, 54).
- **Tests:** new `tests/combat/pickUp.test.ts` (15 cases): the chance bands, the data (identities, clocks, end codes,
  placements), the approach and plan selectors, and real clips through the preview: full pick-ups on both sides, the
  half for both postures, the face-down back hold with its slide to 0.47 m, a successful face-up counter (51, stun) and
  face-down escape, no roll above 128 health, the short forms, and R still guarding. Step changes stay under 8 cm mean
  joint jump, attacker endings under 9 cm; the stand-up's receiver changes by up to 22 cm (his hunched end pose).
- **Browser gate:** `ground-grapple.spec.ts` gains a real-input pick-up (R held through the lift, then the pull and
  stand-up to 48/48 and 1/1), its transforms taken from a headless replica.
- **Results:** `npx vitest run --maxWorkers=2` ran 538 tests in 42 files: 524 passed, with the same 14 unrelated
  failures. `npm run typecheck` passed. `npm run test:browser:combat` (Chromium 1254) passed all four tests. Generated
  caches were removed; tracked `dist/` was not written.
- **Boundary:** the source's branch selectors, type 11's intermediate values and the meaning of its health gate, the
  corner outcomes (24, 52), 11951/11952 and skinned rendering stay unverified. Milestone 8's remaining gaps are the
  generic pin cover (with milestone 9's dives) and the director's referee count.

## 39. Combat browser gate: back hold, crawl and referee count — 2026-11-25

- **Scope:** the package-F legs the handoff still listed (the back hold, the submission crawl and the referee count),
  at the user's request. New spec `tests/browser-combat/holds.spec.ts` (three tests); transforms and clocks were taken
  from a headless replica of each key sequence first.
- **Staging:** back grabs need the target's back to the grabber, but wrestlers face their focus while walking. So the
  target presses C-Right (focus the wrestler beyond him) and walks down 15 updates, and the grabber walks in behind
  along z = 110.
- **Back hold:** Rock's weak grab from behind forms 81/82 on 11909/11910; the six positioning updates slide Austin to
  0.47 m; R plays 11911/11912 to Rock 48 and Austin 1, turned to face him.
- **Crawl and rope break:** staged 0.4 m further right, Rock's strong back grab and A play his slot 77 (Surfboard
  Stretch) into 72/73. Austin's accepted presses (one per 3 updates) each crawl the pair exactly 4 units toward the +x
  rope and take one more off his escape clock; a press one update after an accepted one is ignored. The ninth press
  brings him into the rope and the hold breaks with 12 updates left on the escape clock (an escape would come at 36).
- **Referee count:** a fresh wrestler's kick-out clock floors at 15 updates, before the first count. With the user's
  approval the sandbox gained a development aid, a "Debug: wear down" button per wrestler card (HP 40, Spirit 0), and a
  display-only readout of pin and submission clocks (kick-out or escape, the referee's last count, accepted presses,
  wrenches). Worn down, Rock is pinned by Austin's School Boy (slot 77 from a strong back grab) with a 99-update
  kick-out clock; the counts 1, 2, 3 arrive at 30-update intervals and the third pauses the preview with "Pinfall
  (match end needs the director)".
- **Results:** `npm run test:browser:combat` (Chromium 1254) passed all seven tests (2.2 min). `npm run typecheck`
  passed. No engine or data source changed (only `CombatSandbox.vue`, the browser driver and the new spec), so the
  unit suite was not rerun; the §38 baseline stands.
- **Boundary:** debug skeletons, Chromium only. The debug control is a staging aid, not a game rule.

## 40. Session-sized roadmap and requested features — 2026-11-25

- **Scope:** documentation only, at the user's request. Reorganized the
  [implementation plan](../IMPLEMENTATION-PLAN.md) and the
  [handoff's next work](../HANDOFF.md#next-work-in-order) into fresh-session
  steps with prerequisites, deliverables, completion checks and recommended
  models/tools. Preserved the dated package checkpoints; their older next-step
  suggestions are historical. README links to the current queue.
- **Additional players/controllers (MP-01–06):** player/device ownership,
  per-player saved mappings and migration, isolated input routing, mapper and
  assignment UI, participant-list setup and independent hardware/browser
  checks. Four local slots are the recommended first target, following the
  existing four virtual pads; that limit is a planning recommendation.
- **Match dev tool (DEV-01–12):** Steve Austin is controlled by Player 1 in
  the bundled RAW is WAR arena/ring; AKI Man initially receives neutral input.
  His combat simulation, reactions, damage, Spirit and recovery continue.
  Pause offers **Opponent Control: Idle / Controller 2 / CPU**; CPU is visible
  but greyed out until the readiness gate. Ownership changes clear old inputs
  and allow only one pad writer.
- **Required pause options:** **Exit → Yes / No**, **Sound Effects → On /
  Off**, **Background Music → On / Off**, **HUD → On / Off**, opponent mode
  and selectable **Dev Outputs**. HUD is one small box per current participant,
  containing display name (falling back to Short Name when unset/blank) and
  the live Spirit / Attitude meter. Diagnostics expose inputs/modes,
  state/frame/clip/move IDs, transforms/focus/pairs, condition/damage/Spirit,
  combat clocks/counts and missing-data gaps independently of HUD visibility.
- **Prerequisites found:** Austin/AKI character GLBs and bundled `raw` arena
  (`raw_is_war` stage) exist, but `data/characters/aki_man.json` is empty;
  DEV-01 must resolve the development data instead of silently relabeling a
  reference wrestler. The current profile adapter lacks the requested name
  fallback, the combat scene shows debug skeletons and audio currently has a
  shared mute/volume setting. Binding evidence, skinned rendering and separate
  audio channels are explicit tasks.
- **Remaining combat:** H-01–22 split M9 into geometry, transit, apron/corner,
  climb/dive, cover, whip/carry, taunt and browser slices. R-01–14 separately
  track the remaining counter, running-L, strike posture, giant, recovery,
  drag and numeric/source gaps. Evidence and integration are separate steps;
  accepted overlap and approved stand-ins are preserved.
- **CPU (M10-01–08):** behavior contract, perception/legal actions, scheduled
  virtual-pad writing, in-ring offense, grapple/mat, defense/difficulty,
  positional policies and seeded acceptance scenarios. **M10-08 enables the
  CPU menu option only after the agreed CPU scope passes its readiness checks.**
  A deterministic controller is recommended; exact policy values, RNG stream
  ownership and difficulty behavior are not approved merely by listing them.
- **Director/persistence:** DIR-01–03 separate real count/result/lifecycle
  rules from a development-only outcome/reset. S1–S3 stay complete; S4/S5
  remain gated by actual creation/mode contracts, with contract/integration
  steps now listed. No new storage system is proposed.
- **Model/tools:** GPT-6.2 Astra Extra High for difficult contracts/evidence,
  GPT-6.2 Sol High for bounded implementation and GPT-6.1 Terra High for
  visual/browser review. Per-step recommendations include shell/tests,
  Blender MCP or the established headless scripts, and browser/Playwright
  checks. These are task-fit judgments with a model-selection source in the
  plan; tool connections must be checked by the implementing session.
- **Validation:** documentation link/anchor, step-ID/dependency and requested
  feature coverage checks, plus `git diff --check`. No game, data, assets,
  tests or generated outputs changed. No unit/browser rerun was required;
  the implementation baseline remains §§38–39.

## 41. Ordered queue, AKI Man rig and model recommendations — 2026-11-25

- **Scope:** documentation only, at the user's request, after a review of the
  §40 roadmap. Rewrote the [implementation plan](../IMPLEMENTATION-PLAN.md) as
  one ordered queue of 81 numbered steps with a status column, and updated the
  [handoff](../HANDOFF.md), README and `CLAUDE.md` to point to it. §40's
  ordering (starting at DEV-01, M9 before M10) is superseded; its feature
  requirements stand.
- **Session-start steps (user request):** every agent starts at the first step
  not marked Done. Before working it names the step and its recommended model;
  if it is a different model or lacks a needed tool such as Blender, it says
  which model is recommended and why and asks the user whether to continue or
  stop. Model recommendations are recommendations, not assignments.
  `AGENTS.md` (GPT/Codex) and `GEMINI.md` (Gemini) were added on 2026-11-27
  with the same rules as `CLAUDE.md`, so each tool loads these steps.
- **Models (user request):** steps that use Blender recommend Claude (Opus 5.5,
  Extra High) or the latest Gemini Pro, which have Blender access in this
  project's setup. Contract steps keep GPT-6.2 Astra, coding steps GPT-6.2 Sol
  and browser acceptance GPT-6.1 Terra.
- **Review findings folded in:** `aki_man.glb` is the old export (armature 2×
  Austin's, no `root_motion`, no animations), and its hit sizes are exactly
  2× Austin's (pelvis 91.5 vs. 45.6 game units, measured with
  `numericHitRadii`); the sandbox applies them to every wrestler, and ten test
  files load the file. The match has no sound effects. No character field
  holds a display name. The user's new `aki_man.json` has a profile but no
  moveset, and its model path names `aki-man.glb`. The [character cleanup plan](../characters/character-cleanup-plan.md)
  already proposes a loader and per-wrestler hit bounds and is now linked.
- **New steps:** BASE-01 fixes the 14 failures first; CHAR-01 rebuilds AKI Man
  on Austin's rig behind a legacy copy and commits the converter under
  `tools/`; CHAR-02 switches to per-wrestler hit sizes after user approval;
  R-15–16 move the manual pin cover out of the dive packet, so H-13/H-15 now
  cover dives and dive-to-cover handoffs; `M10-07/<family>` rows follow each H
  family, M10-09 re-checks full-scope CPU readiness, and DIR-04 adds ring-out
  rules after H-04.
- **Order:** baseline → AKI rig and hit sizes → dev tool (DEV-02 no longer waits
  for MP-03; DEV-04 no longer waits for DEV-03) → local players with DEV-08 and
  DEV-12 → remaining in-ring gaps → in-ring CPU (M10-08 enables the menu
  option) → director → ring positions with CPU policies → giants/data batches →
  gated S4/S5. Moving the in-ring CPU and director ahead of milestone 9 departs
  from Blueprint §10's milestone order; the milestone numbers are unchanged.
- **Validation:** `npx vitest run --maxWorkers=2` at `d6cdd0a2` with only
  documentation changed: **538 tests in 42 files, 524 passed**; the same 14
  failures (13 save/backup tests rejecting
  `ringTextures.turnbuckleBoltCoverColor` at `src/data/save/validation.ts:87`,
  one `move-slots.json` schema case missing `source`) are now committed. The
  tracked Vitest cache was restored. Documentation links/anchors, queue
  numbering and prerequisite order were checked, and `git diff --check` is
  clean. No game, data, asset or test files changed.

## 42. Green baseline — 2026-11-27

- The initial `npx vitest run --maxWorkers=2` reproduced the 14 failures from
  `d6cdd0a2`, with 524 passing of 538 tests in 42 files.
- `src/data/textureSlots.ts` and `src/data/save/validation.ts` accept
  `turnbuckleBoltCoverColor` as a legacy color and validate old
  `mat_turnbuckle` textures against the current pad slot. The new ring's
  hardware uses its embedded art. `src/data/arenaDraft.ts`,
  `src/ui/ArenaEditor.vue` and `src/renderer/ArenaLoader.ts` use `mat_pad` for
  older textures when opening a draft, saving an edit or rendering the ring.
  The arena and backup schemas already accommodate both legacy keys.
- `data/schemas/move-slots.schema.json` makes `source` optional in line with
  the catalog edit in `d6cdd0a2`. A supplied block retains its existing schema.
- `tests/save/archive.test.ts` checks both legacy fields through backup
  round trips and verifies the old pad key becomes `mat_pad` on edit.
  `tests/browser/saves.spec.ts` explicitly selects RAW is WAR for the
  production save, reload, download and clean-browser restore test.
- `npx vitest run --maxWorkers=2 tests/data.test.ts tests/save` passed 83
  tests. `npx vitest run --maxWorkers=2` passed all **539 tests in 42 files**.
  `npm run typecheck` and `npx vite build --outDir <temporary dir> --emptyOutDir`
  passed, with the existing Vite chunk-size warning. `npx playwright test
  --config <temporary config>` passed all **13 production persistence tests**
  using Chromium 1254 and the temporary Vite build. The Vitest cache was
  restored. The plan, handoff and README reflect the current baseline.
- **Next is DEV-01**, the fixture and lifecycle contract. The recommended
  model is **GPT-6.2 Astra, Extra High**.

## 43. Match dev tool fixture and lifecycle contract — 2026-11-27

- Completed [DEV-01](match-dev-tool.md) after the user's go-ahead with the
  proposed defaults. Austin supplies AKI Man's development moveset. AKI's
  authored attributes take precedence over the overlapping raw fields. The
  HUD uses optional `profile.displayName` with Short Name fallback. Impacts
  are synthesized and the menu base track supplies placeholder music.
- The contract sets seed 42 and fixed facing starts, freezes gameplay during
  pause, restores Idle on reset and returns to the main-menu launcher on
  confirmed exit. Presentation switches last for one tool visit. A sandbox
  fall and a missing-rule stop each offer a deterministic reset. The queue,
  handoff and root README now point to CHAR-01.
- Read-only Python checks parsed the two character JSON files and the
  64-entry reference roster. Both profiles contain all 49 parameter indices.
  AKI's six raw/named discrepancies are listed in the contract. Austin's 157
  stored slots equal the donor export. Both model GLB v2 JSON chunks parsed
  with one skin each. Austin has `root_motion` and 119 animations. AKI has
  neither. His authored costume path already names the correct file.
- Checked 11 distinct RAW asset paths across arena, stage and shared ring,
  and all three bundled menu MP3s. Loaded the catalog and strike-clip modules
  through Vite SSR, passed the resolved Austin moveset for both participants
  to `strikeClipFiles` and `loadStrikeClips` with local file bytes, and
  confirmed all 477 selected clips had frames. Checked local document links,
  queue order and `git diff --check`. These are contract and inventory checks.
  BASE-01 (§42) remains the latest full unit and browser validation.
- **Next is CHAR-01**, recommended for **Claude Opus 5.5, Extra High**, or the
  **latest Gemini Pro, high thinking**, with Blender MCP. Its model conversion
  and contact-sheet evidence are pending.

## 44. AKI Man on Austin's rig — 2026-11-27

- Completed [CHAR-01](../characters/aki-man-rebuild.md) with Claude Opus 5.5
  and Blender 5.0.1 over MCP. `assets/characters/models/aki_man.glb` now
  carries Austin's nodes, skin, inverse binds, scenes, sampler and 119
  animations byte-for-byte. AKI's mesh maps through one root-to-root matrix,
  (−x, y, −z) × 0.4984869: both rigs bind in world space, and their raw bone
  offsets agree within 1.5×10⁻⁵ units. Each part's touched UV tiles (rounded up
  to powers of two) are baked 8× bilinearly with the source's wraps into 0–1
  UVs, with Austin's material and nearest sampler. The generator text is VPG's
  own.
- The old export is preserved byte-for-byte (SHA-256 `5ebd18f2…`, equal to
  `HEAD`) at `assets/characters/models/legacy/aki_man_2x.glb`.
  `src/ui/CombatSandbox.vue` and the ten test files that read hit sizes load
  it, so no combat result changed. `tests/combat/hitRadii.test.ts` keeps its
  legacy assertions on that copy. It adds two checks on the new file: sizes
  equal the legacy × 0.4984869 and lie within 10% of Austin's apart from Neck,
  and the rig and animations match Austin's.
- New `tools/rebuild-character-on-austin-rig.mjs` (Node, no dependencies)
  replaces the uncommitted 2026-10-26 converter. It verifies before writing.
  Results: rig byte identity; bind error 0.00015 mm; pose error 0.00033 mm
  over all 5,077 keyframe poses of Austin's animations; joint error vs. Austin
  0. Two runs produced identical output (`7480d20b…`, 4,114,460 bytes). A
  separate numpy check gave 0.00014 mm. The baked textures differ from bilinear
  lookups of the source by 0.95/255 on average (max 16.6 at sharp edges).
  Heights: rebuilt 1.952 m, Austin 1.941 m, legacy 3.916 m.
- Contact sheet (rest, `austin_punch`, `suplex`, get-up 12153) and an
  as-stored panel are in `docs/characters/aki-man-rebuild/screenshots/`; the
  scripts are beside them. The renders use EEVEE: Workbench ignores the glTF
  importer's mirrored-repeat UV nodes. The temporary Blender scene was removed
  afterwards.
- **Findings, not integrated:** AKI's mesh has no Neck vertices, so its Neck
  radius is 0, as in the legacy file. The plan's CHAR-02 row now asks the user
  whether to add the roster's hidden Neck quad. Austin's embedded animations
  turn the Pelvis 180° from the bind pose (Y180 × clip rotation). The
  clip-to-rig conventions were measured, and the embedded `austin_punch`
  differs mid-swing from the numeric clip by up to 0.16 per quaternion
  component. The DEV-04 row points to these findings.
- Checks: ten focused files passed 114 tests. `npx vitest run --maxWorkers=2`
  passed **541 tests in 42 files**. `npm run typecheck` and `npx vite build
  --outDir <temporary dir> --emptyOutDir` passed with the existing chunk-size
  warning; both GLBs were bundled with the expected hashes.
  `npm run test:browser:combat` (Chromium 1254) passed all
  7 tests, with the sandbox loading the legacy file. The tracked Vitest cache was restored.
- **Next is DEV-04**, recommended for **Claude Opus 5.5, Extra High**, or the
  **latest Gemini Pro, high thinking**, with Blender MCP.

## 45. Skin-binding evidence — 2026-11-27

- Completed [DEV-04](../animations/skin-binding-packet.md) with Claude Opus 5.5
  and Blender 5.0.1 over MCP. The packet maps `body.position`, `body.yaw` and
  the clip sample onto Austin's rig. Both character models use this mapping.
  The model root keeps its Y180, and the Pelvis takes `Y180⁻¹ · q` and the clip
  translation in the root's turned frame. Upper limbs take `q · X180`, the rest
  of each limb `X180⁻¹ · q · X180`, and spine, neck and head take `q`. All six
  translations the clips animate are applied. With root motion on, the pelvis
  x/z stays at sample 0's. Pure functions are in `skin_mapping.mjs`.
- Checks: `verify_binding.mjs` ran the real catalog, clip loader,
  `AnimationPlayer`, `Body` and `rotate` through Vite SSR over all 477 DEV-01
  fixture clips. It used six headings, root motion on and off, and root motion
  advanced as `PairedMoves` does. Model joints matched `Body.joints` within
  **2.1×10⁻⁵ units** over 203,652 updates. Austin's skinned mesh matched each
  clip's embedded mesh within 0.0006 mm. The two meshes have the same 408
  vertex positions on the same bones. AKI's joints equal Austin's. Blender's
  importer posed 608 joints within 0.007 mm of the simulation's. In the rest
  pose, both models face the simulation heading (AKI's shoes point 4.9° off).
  In the stance their feet sit 1.7–1.8 mm below the mat.
- Contact sheets: a strike, the front lock-up, a suplex, a get-up and a
  root-motion release at 0°/90°/225°, with the simulation joints overlaid.
  A second sheet shows the bind pose against the clips' rest pose, and the
  stance and lock-up at both scales. The committed Blender script reproduced
  them, and its scene was removed afterwards.
- **Finding for the user (open question, §4):** the models' authored root
  scale 0.0109667 is 9.67% larger than the simulation's 0.01. At it, joints
  miss the meshes by 14.5 cm (stance head), about 15 cm (lock-up hands) and up
  to 32 cm overall. **Recommended:** render at 0.01, with hit sizes at the
  same scale, settled at the start of CHAR-02. Asset constraints for DEV-05:
  never show the bind pose (it faces −Z with its origin at the waist); load
  without Babylon's default autoplay of the first embedded animation; leave
  `root_motion` alone. Interface gaps for DEV-05: the decoder drops rotations
  and the bone translations, and nothing snapshots clip and sample at
  `samplePose`. No new placement gap was found.
- No `src/`, data, asset or test file changed. The test baseline stays §44's
  541. Checks run: the three scripts, the Blender joint check, document links
  and `git diff --check`.
- **Next is CHAR-02**, recommended for **GPT-6.2 Sol, High** (shell, Vitest,
  browser). It first asks the user to settle the render scale.

## 46. CHAR-02 model hit sizes — 2026-11-27

- The user approved root scale **0.01** for render and hit sizes and the
  hidden four-vertex Neck quad for AKI Man. At that scale Austin's model
  measures **1.77 m**, about **11 cm** below his billed 6′2″ (1.88 m).
  DEV-05 uses this scale for mesh alignment.
- `src/data/combat/hitRadii.ts` normalizes the rig root and caches each model
  read by path. `src/ui/{CombatSandbox.vue,combat/strikePreview.ts}` use the
  existing per-wrestler `radii(w)` callback. The sandbox loads Austin's own
  model and keeps AKI Man as the stand-in for The Rock, Undertaker and Kane,
  whose character models are absent. The nine real-clip unit fixtures now
  use the same assignment. The synthetic `counterEndings.test.ts` fixture
  supplies its radii through the callback.
- Rebuilt `assets/characters/models/aki_man.glb` with the converter's
  `--neck-quad` option. The original mesh matches the previous rebuild's bind
  and animation tolerances (0.00015 mm and 0.00033 mm over 5,077 keyframe
  poses). Nodes, skin, inverse binds and 119 animations match Austin's rig.
  The historical CHAR-01 script can reproduce its original model and pose
  assets from `d6cdd0a2`.
- **Proposed test updates at `CHAR-02/expectations`.** In
  `tests/combat/hitRadii.test.ts`, “loads both supplied rigid wrestler models”
  should load rebuilt AKI Man and expect a 5 cm Neck radius instead of 0.
  “Sizes the rebuilt AKI Man like Austin” should verify the 0.01 scale and
  the 41.6 cm pelvis radius in both models (91.52 cm with the legacy shared
  bounds). The Rock's Front Kick 01 (slot 174, file 13116, right lower leg,
  upper leg and foot) used to hit Austin at 148 cm starting separation. It now
  misses there and hits from 142 cm. Add a regression for those two inputs.
  The existing browser gameplay assertions pass. Update the sandbox label
  and the effect text assertions to identify the model stand-in.
- Preapproval checks: `npx vitest run --maxWorkers=2 --no-cache --no-fsModuleCache`
  passed 540/541 tests across 42 files, with the old radius assertion as the
  sole failure. `npm run typecheck` and
  `npx vite build --outDir /tmp/vpg-char02-build --emptyOutDir` passed (existing
  chunk-size warning). `npm run test:browser:combat` passed all seven tests
  with Chromium 1254 in a clean rerun (2.2 minutes). A Vite reload had
  interrupted the pin test during the initial run. It also passed its focused
  retry with `-- --grep 'pins a worn-down'`. The CHAR-01 reproduction script
  recreated the original model hash and all three posed files.
- The session paused for approval. See §47 for the continuation and final
  validation.

## 47. CHAR-02 validation and legacy export removal — 2026-11-27

- The user said to continue with the test updates proposed in §46.
  `tests/combat/hitRadii.test.ts` verifies path caching, the 0.01 scale,
  41.6 cm pelvis and 5 cm Neck radii in both models, and distinct head radii
  of 18.75 cm (AKI Man) and 17.25 cm (Austin).
- `src/ui/CombatSandbox.vue` names the model assignments in the preview.
  `tests/browser-combat/sandbox.ts` and `strike-counter.spec.ts` verify the
  label and the reach boundary through actual keyboard inputs. The initial
  test named Elbow Strike and expected clip 13093. The browser and the slot
  selector established that both distances choose Front Kick 01 (slot 174,
  clip 13116). At 148 cm the kick misses. At 142 cm it connects once and
  Austin's health falls from 255 to 252.
- Removed the duplicate `assets/characters/models/legacy/aki_man_2x.glb`
  after the runtime and tests stopped referencing it. The original exported
  bytes match the `d6cdd0a2` Git blob. The CHAR-01 historical evidence can
  reproduce its assets using that blob.
- Checks passed: `npx vitest run tests/combat/hitRadii.test.ts --maxWorkers=2
  --no-cache --no-fsModuleCache` (five tests), `npx vitest run --maxWorkers=2
  --no-cache --no-fsModuleCache` (541 tests in 42 files),
  `npm run typecheck`, `npx vite build --outDir /tmp/vpg-char02-final-build
  --emptyOutDir`, and `npm run test:browser:combat` with Chromium 1254
  (eight tests). Vite reported the existing chunk-size warning and a
  development config extension warning. `git diff --check` passed.
- **Next is DEV-02** with **GPT-6.2 Sol, High** (shell and real-clip Vitest).
  The next session starts from DEV-01's fixture contract and the match setup
  in `src/ui/{CombatSandbox.vue,combat/strikePreview.ts}`.
