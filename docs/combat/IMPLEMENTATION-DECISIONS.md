# Combat implementation decisions

Updated **2026-11-28**. All ten work packages (**A–J**), the **Skinned-Mesh
Combat Renderer & AKI Man Austin-rig rebuild**, **Local Multiplayer (P1–P4
Controllers)**, and the **Match Dev Tool (Austin vs. AKI Man in RAW is WAR)**
of the [implementation plan](../IMPLEMENTATION-PLAN.md) are complete and
integrated:
the tick/input foundation (M1), ring locomotion (M2), reference data pipeline
(M3), strikes/reactions/guards/counters with approved `15021`/`15023` placement
(M4), front/back/mat-side-corner/apron lock-ups (`11905–11914`, `11917–11928`),
apron attempts (`11902/11903`), re-based break-offs, and repeatable recovery
(`49`, `50/51/52`, two-phase `79` get-up, CSV `end_turn` sign fix) (M5),
condition/Spirit/ring+apron+top-rope taunts (M6), lock-up/back/corner/apron/
whip reversals, front-only standing grab counters (`107 → 108/109`,
`11858/11859`), state `21` type-3 wall-crash counter, and running `R`/`L`
evades (M7), ground setup `12168` + 4 verified Austin/Rock ground moves +
4-approach rollover `54/55` + 4-approach pins `68/69` + immediate submission
release + M8 conflict resolutions C1–C4 (M8), and ring positions Increments 1–3
(`C-Up` ring/apron/floor transits, inward-facing `11745` 1D apron track +
L-path corner continuation, floor walls & slide-in `11853`, whipped wall crash
`21`, over-the-top falls `112`, corners `23/24`, Irish whips `11/12` + rebounds
+ corner counters `25/26`, turnbuckle climbs `10` / perch `12092` / climb-downs
/ dives / taunts `233/234`, tree of woe `62/63 → 52`, apron lock-ups `145–152`,
and apron grapples `134/135` & `156/157`) (M9). Explicit gaps remain for
front-corner break-off, elevated corner climbs/moves (`12099–12102`,
`123/128/134/136/138`), corner whip starts (`11991–11994`), lock-up spins
(`kinds 5/6/13`), `dazedCounter` (`50/51/53`), `153` roll entry, `groundDrag`/
`submissionCrawl`/director `refereeCount`, unreviewed ground/dive targets,
apron kinds `2/4/6`, states `22`, `58/59`, `60/61` and `89/90`, skinned-mesh
alignment, and the unauthored CPU/director specs.

For a new session, use [the project handoff](../HANDOFF.md) for the exact
79-leaf preview registry, current validation, source-input checklist and
ordered next steps. **Sections 1–4 describe current decisions/gaps; §§5–34 are
dated checkpoints**, with test counts and module availability at that point in
time. The current integrated baseline is **794 unit tests passed in 50 files**
on 2026-11-28. Typecheck, a temporary-output production build, **40/40**
headless Playwright Chromium/WebGL combat tests, and **15/15** production
Chromium persistence/multiplayer tests pass.

This records the kickoff decisions and the remaining questions. The owning specs
contain the agreed rules: [HFSM-BLUEPRINT.md](HFSM-BLUEPRINT.md),
[MOVE-SYSTEM.md](MOVE-SYSTEM.md), [MOVEMENT.md](MOVEMENT.md) and
[REVERSALS.md](REVERSALS.md). User-approved VPG rules take precedence over the
original No Mercy behavior. They are labeled **VPG design**, not **[Confirmed]**
research findings. Research CSVs and catalog input prose still describe the
exported No Mercy behavior; they are not executable chooser rules.

**Current authorization:** implement the HFSM in Blueprint §10's build order.
The match director and CPU remain hooks pending their specifications. Resolve
unspecified behavior before implementing it.

The separate [save-system plan](../settings/save-file-plan.md) and
[handoff persistence roadmap](../HANDOFF.md#persistence-roadmap) schedule
application tasks S1–S5. They preserve this combat order and do not authorize
inventing future wrestler/progress/director behavior. Persistence **S1–S3 is
implemented**; S4–S5 wait for their owning features. The
[agent plan](../IMPLEMENTATION-PLAN.md) defines the next integration/evidence
assignments without changing those boundaries.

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
|Timer rounding|Floor the final stun/get-up duration, then clamp to zero. Retain intermediate fractions and apply any get-up location multiplier before rounding. This does not settle pin/submission termination below zero.|Blueprint §§7.1–7.2|
|Special stun timers|In Special!, types 2, 4, 5, 7 and 10 are zero; type 3 remains 60. This resolves the source-table omission against MOVE-SYSTEM's blanket Special! summary.|Blueprint §7.1; MOVE-SYSTEM §8.5|
|Special-move get-up adjustment|Subtract 2 only from K used for that get-up calculation. The stored consecutive-knockdown count increases by 1 on each real entry to 49 and resets on state-1 updates.|Blueprint §7.2|
|Recovery selectors|Use required selection hooks for the missing animations and 79-versus-153 choice. Keep the preview paused wherever a needed choice is missing.|Blueprint §7.2|
|Untraced lying rules|Expose the force-15 flag and lying-entry type-7 success through explicit hooks. Do not invent a packed flag or success action; roll once per real entry and consume no draw when P is zero.|Blueprint §7.2|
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
|Movement directions|Cardinal D-pad directions are world-relative. Inside the ring, a diagonal travels directly toward its corresponding corner. Outside the ring, diagonals are ordinary NE/NW/SE/SW directions.|MOVEMENT §§2.3, 3.3, 4.1|
|Running|Face the travel direction and continue after releasing controls. A fresh D-pad or Run press stops a voluntary run; changing D-pad direction while Run remains held stops rather than steers.|MOVEMENT §4.2|
|Ropes/corners|Walking stops at the boundary. Running rebounds perpendicular to ropes, including an oblique no-D-pad approach. A diagonal run reaching a corner stops normally unless Run remains held, which starts climbing.|MOVEMENT §§4.3, 4.6, 7.1|
|Running defenses|R plays the wrestler's Roll or Cartwheel (state 6, slot 208). L plays the separate duck-around running evade (`11850 → 11851` → `48`, integrated in Package H1, §29).|REVERSALS §7.5|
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
|Taunt timing and mock taunt|Start `Special!` at taunt entry (step 0) when Spirit is `Full` for slot 230 and corner 232; apply `ownSpiritGain`, `theirSpiritChange` (on `w.body?.focus`) and `previousRecord` at taunt completion, and apply −10 Spirit if interrupted in state 27. Map verified GLB 12168 for stick-down 10-update kneel → 48. Support 7-update (`w.frame < 7`) ≥135° opposite-stick mock taunt in 27 (opponent's 230 if in `Special!`, else uniform random from 227/228/229/231). Apron (234) and top-rope (233) taunts are wired in Package H2 (§30); winner (235) stays deferred to the director.|MOVE-SYSTEM §§8.3–8.4, 10.2; Blueprint §§6.1, 6.3|
|Special grapple reversibility|Treat all special-requested moves (`70, 81, 128, 138, 147, 151`, stolen finishers and `specialRequested` strong `Special!` picks) as non-reversible even when both wrestlers are in `Special!` (VPG design): clear `pair.reversal.reversed = false` and play the special move normally. Also validate `slotDefinition.fill === "derived" && slotDefinition.base === baseSlot` on front/turnbuckle swaps.|REVERSALS §3.4; MOVE-SYSTEM §4.2|
|Front / turnbuckle swap at `t9`|Preflight both the attacker move and the reversal move (including strict receiver placement) before starting 85/86; swap roles atomically via `PairedMoves` when actor (`85`) reaches `w.frame >= Math.max(1, t9)`, preserving per-member `lastTick` guards so neither wrestler advances twice on the swap tick or on reruns.|REVERSALS §§3.1–3.2; Blueprint §5.4|
|Standing grapple defense (`107 -> 108/109`)|Map the six verified embedded-GLB shared clips (`11858, 11859, 11879–11882`); play provisional `11878` for standing `L` (`107`, `UNVERIFIED: REVERSALS §4.1`); require an explicit `grabCounter` selector/placement hook for paired `108/109` until the `#1/#2` variant selector and `11859`/`11882` placement are supplied.|REVERSALS §4.1; Blueprint §5.2|
|Milestone 7 feature slice|Wire voluntary running `R` in the ring area (`loc.bits & 0x3C5` -> state `6`, slot `208` Roll/Cartwheel) and automatic giant `type 8` reversal rolls on chained grapple links (`73–80` and `108–123`); export `type 0` and `type 3` probability helpers. Ground grapples live in the mat module; whips/rebounds/counters and running `L` evade are integrated in Package H. Carries (`89/90`), paired `108/109` and dazed-counter animations remain hooks.|REVERSALS §§2.6, 7.1–7.5; Blueprint §6.2|
|Front lock-up & on-demand front clips (Package B/C/D)|Place front lock-up `11906`/`11908` at `[0, 0, 0.74]` m / 180° (`hypothesis`, `shared_front_lockup`, `UNVERIFIED` timing); load selected front grapple moves on demand via `frontGrappleClips.ts` (`grappleResources.ts` stays strictly audit-only with zero production callers); keep back/corner lock-ups as strict gaps.|Blueprint §§5.2–5.3; §§25–26|
|CSV `end_turn` sign & Package E recovery|Apply the negated CSV turn (`-end_turn`) on clip completion (`cc155344`). Map `endCode` transitions into `49` lying, repeatable stun chains (`50/51/52`), and two-phase `79` get-up from the Blender-verified recovery packet; keep `153` roll entry and lying-entry type-7/force-15 behind explicit hooks.|Blueprint §§7.2–7.3; §27|
|Mat playback & M8 conflict resolutions C1–C4 (Package G)|Settle M8 conflicts: **C1** `<= 0` pin/submission timer expiry, **C2** written submission health formula evaluated at hold entry, **C3** ring-rope contact check for rope break, **C4** state `49`-only eligibility for ground grapples and rollovers (not `79`/`153`). Wire `12168` ground setup, 4-approach rollover `54/55` (`12358–12373`), 4-approach pin `68/69` (`12256–12293`, `entry → hold → kick-out/release`), 4 Blender-verified Austin/Rock ground moves on-demand (`groundGrappleClips.ts`), and immediate submission release `72/73`. Keep `groundDrag`, `submissionCrawl`, director `refereeCount` and unreviewed ground moves strict.|Blueprint §§5.5, 6.4; DAMAGE-SYSTEM §7; MOVE-SYSTEM §9; §§27–28|
|Ring transits, apron track & running `L` (Package H1)|Wire the 6 `C-Up` ring/apron/floor transits (`110/111`) using `AnimationPlayer.continueWith(...)` step-chain re-basing and `UNVERIFIED` `engineLocationCodes`; run inward-facing `11745` on the 1D apron track (`265`, `±178`); add outside floor walls, running floor slide-in (`155` → `11853`), running-`L` duck-around (`11850 → 11851` → `48`), and corners `23/24`.|MOVEMENT §§4.7, 6.1–6.4; REVERSALS §7.5; §29|
|Whips, climbs/dives, tree of woe & apron grapples (Package H2)|Wire Irish whips `11/12` (`11981/11982 → 11983/11984` re-based into `11839` run), rope rebounds (`11953–11956/11958`), whip corner counters `25/26` (`12055`, slot `207`), turnbuckle climbs `10` (`d0=56.6` ring, `(178, 265)` apron) / perch `12092` / climb-downs / dives (`256–271`, `t12=255` airborne descent) / taunts (`233/234`), tree of woe `62/63 → 52`, and apron grapples `134/135` (kinds `1/3/5`) & `156/157` (slot `154`, `16870/16871`). Keep apron kinds `2/4/6`, states `58/59`, `60/61`, `89/90`, `112` and unreviewed whip/dive variants explicit.|MOVEMENT §§4.3–4.5, 7.1–7.3; REVERSALS §7.3; §30|
|Back & corner lock-ups + `108/109` grab counters (Package I)|Place back lock-up/release `11909–11912` at `[0, 0, 0.70]` / `0°` (`likely`, `shared_package_i_pair`, re-based `+180°` release into `12519`); replace disproved `[0, 0, 0.16]` back-move placement with `[0, 0, 0.39]` / `0°` (`hypothesis`, no `raw`) across all 76 lock-up-entry targets; place back reversals `84/85/162` (`hypothesis`); anchor mat-side corner front (`11913/11914` at `[0, 0, 0.70]` / `180°`) and back (`11917–11920` at `[0, 0, 0.38]` / `0°`, `+180°` release) lock-ups to states `23/24` (moving actor, `{0, 0}` `walkDelta`); place 29 ground-level front-turnbuckle targets + `15706/15707` + flurry/`15700` `t9` reversals (`131/133 →` new actor's slot `85`); defer elevated corner moves (`123/128/134/136/138`) & front-corner release as strict gaps; gate `107 → 108/109` (`11858/11859`) to front grabs with `max(0.62, sep - 0.03)` / `180°`, blocker turn, `previousPosition` rebase, wall clamping, and verified `48/51` exit.|Blueprint §§5.2–5.3; REVERSALS §§3–4; §31|
|Apron lock-ups `145–152`, states `21`/`112` & apron corners (Package J)|Place `kind-8` (`11921–11924`) at `[0, 0, 0.73]` / `180°` and `kind-4` (`11925–11928`, `11927` re-based via `12559` → `11745`) at `[0, 0, 0.85]` / `180°` (`likely`, `shared_package_j_pair`, `0°` releases); map apron attempts `11902/11903` (zero lunge, f8–10/f17–19 `UNVERIFIED`); anchor apron member on `265` track and move ring member (`{0, 0}` `walkDelta`), exempt `149–151` from `outsideSlot`, fall back empty `147/151` to `146/150`, place 6 sandbox apron moves + 3 immediate `148/152` counters (`hypothesis`), and apply CSV `t0`/`endTurn` cleanly without premature push-out or double Y-descent. Register state `21` whipped wall crash (`1.00 m` trigger, `12005 → 12004/12003` + type-3 roll + type-4 stun); wire state `112` `12143/12144` ring → floor `y = 0` → `49`; walk apron corners along the L path through `(±265, ±265)` (post collision off on corner leg, held-Run climb priority kept). Keep `58/59`, `60/61`, `89/90`, `12099–12102`, `11991–11994`, and unused duplicates deferred.|MOVEMENT §§4.6, 6.3–6.4; REVERSALS §§3.1, 4.2, 7.3; §32|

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

The explicit map (`data/animations/animation-file-map.json`) now has **431**
identities: the initial 306 unique normalized name joins, reviewed shared
mappings (`12519`, `12544`, `11892/11893`, `11905–11908`, `12168`,
`11858/11859`, `11879–11882`), and the Blender-verified Package E/G/H1/H2/I/J
recovery, mat, transit, apron, running-`L`, whip, climb/perch/dive, tree-of-woe,
apron-grapple, back/corner/apron lock-up, and apron-attempt entries (including
`16871` for `156/157`, `11902/11903`, `11921–11928`, and new catalog entry
`front-turnbuckle-lock-up-actor-11913` for `11913`). `animations.json` holds
**3,960** catalog entries (**834** `group: "shared"`), resolving **3,544**
numeric animation files in `combatCatalog.animationFiles`. The shared preload
subset (`locomotionFiles`) contains **129** files; front, back, corner, apron,
and ground move clips load on demand via `frontGrappleClips.ts` and
`groundGrappleClips.ts`. **70** of the 393 engine CSV rows still need
reconciliation. The runtime reports **19** master-used receiver files with no
verified identity (`16871` is resolved); file **17524** still lacks both
identity and a timing row.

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
|Outside geometry|`nm-ring-geometry.csv` has 27 summary rows rather than all individual quads. Skirt corner-piece coordinates, steps' height bands, step/table transits and per-face flags remain missing. Floor outer walls and the 1D apron track (`265`, `±178`) are integrated in Package H1; the original minimum-radius states and body-overlap +20 case remain untraced (approved radius stand-in kept).|MOVEMENT §§2.6, 5.1–5.2, 10|
|Data|**19** non-sentinel receiver file numbers used by masters lack a record-link mapping (`16871` was resolved in Package H2); several corresponding assets exist under `unidentified/`. File **17524** also has no move-timing row. **70** of 393 engine CSV rows remain unreconciled. Complete the shared-file map without guessing aliases.|MOVE-SYSTEM §13.3|
|Data|Original category/index setup tables and legacy capability bit positions are absent. The approved reference lookup and numeric availability API cover milestone 3. Eight missing continuation family members remain explicit empty slots; do not invent their records.|MOVE-SYSTEM §4.2; PARAMETERS §6|
|Profile styles|The full movement-style bit decoding in field 45 is not specified. Body setup accepts an explicit style 0–6; the sandbox currently selects style 0. Preserve the source profile fields without inventing their decoding.|PARAMETERS §6; MOVEMENT §3.4|
|Paired-state source coverage|State 80 is solo until contact. Pairs 66/67, 151/152 and 160/161 remain absent from §5.1's list, and states `22`, `58/59`, `60/61` and `89/90` (carries) remain explicit gaps awaiting source evidence (`12061–12073` & Undertaker `35 → 297` documented in Package J).|Blueprint §§1.7, 4, 5.1–5.2; MOVE-SYSTEM §10|
|Whips & dives (remaining M9 gaps)|Core whips (`11/12`), rebounds (`4`), corner counters (`25/26`), whipped floor wall crashes (`21`), over-the-top falls (`112`, `12143/12144`), tree of woe (`62/63`) and climbs/perch/dives (`10`/`12092`/`256–271`) are integrated (Packages H2 & J). Still open: post crash `22`, corner whip starts (`11991–11994`), alternate whip clips and `11957`, when a previously whipped runner regains voluntary stop after cleared `0x20`, state-`112` apron-landing / no-drop variants, broader dive-hit reactions and automatic dive pins.|MOVEMENT §§4.3–4.6, 6.3, 7.1–7.3; REVERSALS §7.3|
|Apron & transits (remaining M9 gaps)|The 6 `C-Up` transits, inward-facing `11745` 1D apron track + L-path corner continuation, floor slide-in `11853`, running-`L` `11850 → 11851`, apron lock-ups (`145–152`) and apron grapples `134/135` (kinds `1/3/5`) / `156/157` (slot `154`) are integrated. Still open: apron grapple kinds `2/4/6` (and selectors for kinds `3/5`), held-Run table/step climbs, skirt corner pieces/step heights, and excluded/untraced transit selectors.|MOVEMENT §§2.6, 6.1–6.4|
|Mat remaining hooks|M8 conflicts C1–C4 are settled (§1, §§27–28) and `12168` setup, 4-approach rollover `54/55`, 4-approach pins `68/69`, 4 verified Austin/Rock ground moves and immediate submission release are integrated. Still open: `groundDrag`, `submissionCrawl`, director-owned `refereeCount`, and Blender review of the remaining 142 ground-grapple targets.|Blueprint §§5.5, 6.4; MOVE-SYSTEM §9; DAMAGE-SYSTEM §7|
|Recovery remaining hooks|Package E wired repeatable `49` lying, `50/51/52` stun chains and two-phase `79` get-up (§27). Still open: `153` roll-away selection/entry, lying-entry type-7 success action, force-15 flag semantics, and world blocker queries.|Blueprint §7.2|
|Lock-up & grab-counter remaining hooks|Front (`11905–11908`), back (`11909–11912`), mat-side corner (`11913/11914`, `11917–11920`), and apron (`11921–11928`, attempts `11902/11903`, slots `145–152`) lock-ups, 76 back moves (`[0,0,0.39]`), back & apron reversals (`84/85/162`, `148/152`), 29 ground-level front-turnbuckle moves + `15706/15707` + flurry/`15700` `t9` reversals, and front-only `107 → 108/109` (`11858/11859`) are integrated (Packages D, I & J). Still open: front-corner release (no shared clip), elevated corner climbs (`12099–12102`) & moves/reversals (`123/128/134/136/138`), lock-up spins (`kinds 5/6/13`), `dazedCounter` (`50/51/53`), alternate block clips (`11879/11880`), `12438`, and slot `124` sentinel `13090/13091`.|Blueprint §§5.2–5.3; REVERSALS §§3–4, 7.2|
|Move-end flags|The runtime `0x400` end flag is not exported separately. Record 828 has flags 0x2000 and link 188; supplied footage confirms that link executes. Do not gate every link on the move-record 0x400 bit. The current ending resolver follows Blueprint §8's nonzero-link dispatch, marked UNVERIFIED for the untraced runtime gate. Submission/pin record bits classify hold handoffs separately.|MOVE-SYSTEM §6.4; Blueprint §§5.4–5.5, 8|
|Damage / reactions|The source dazed weak-strike row totals 900; the approved provisional row is 500/200/300. Type 6's formula is absent; use type 7's existing probability temporarily as approved. Engine damage-record numbering is separate from move-record numbering, and a complete engine-record table is still missing.|MOVE-SYSTEM §10.2; REVERSALS §8; DAMAGE-SYSTEM §5.2|
|Knocked-flat reactions|The original selector remains untraced. The approved shared file-12603 fallback covers 46/47; retain its `UNVERIFIED` marker. Other mapped clips in 12611–12618 begin near the mat and cannot be assumed to be initial falls.|Blueprint §4; MOVE-SYSTEM §6.3; DAMAGE-SYSTEM §8|
|Strike integration|Use approved provisional 0x8 for ordinary running strikes; retain initial target context during state 34's tap/hold decision. Both are implemented. The original per-slot 0x10 selector and the two unnamed excluded strike postures remain untraced.|MOVE-SYSTEM §§3.3, 10.1; Blueprint §6.1|
|Counter & mesh validation|All 60 initial-profile counter assignments have placement across 20 receiver files (including user-approved `15021`/`15023`, §§21–24), and Package F passes 16/16 Chromium/WebGL combat tests on debug skeletons. Skinned-mesh alignment and other browser engines remain unverified. No generic contact-transform fallback is approved.|MOVE-SYSTEM §6.2; [placement review](../animations/strike-counter-placement-review.md)|
|Kick-catch data|Shared catch GLBs exist without a verified numeric file/timing join. Timing rows 13577/13578 have catch names but join by record 170 to Powerbomb Pin 07 continuation assets. Do not alias those files to the shared catch clips. Use the approved contact-pose placeholder pending reconciliation.|MOVE-SYSTEM §13.3; REVERSALS §6|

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

## 25. Package C closure and Package B evidence packet — 2026-11-27

- **Package C closed:** reviewed `src/data/combat/grappleResources.ts`,
  `src/game/combat/moveEndings.ts`, `tests/combat/grappleResources.test.ts` and
  `docs/combat/GRAPPLE-CONTRACT-AUDIT.md`. Added `ContinuationResolutionError`
  in `moveEndings.ts` so `grappleResourceAudit` classifies only missing or
  unavailable hold/pin continuations as `"continuation"` gaps and rethrows
  unexpected errors instead of swallowing them. Confirmed zero production
  callers (audit-only 238-file boundary preserved) and added unit tests proving
  exact parity between runtime `moveEnding` and data-only `attackEnding` across
  every `MoveEnding` kind (`release`, `strike`, `counter`, `pin` filled/empty,
  `hold` 72/73 and 74/75, `lockup`, `link`) plus error-classification behavior.
- **Package B evidence packet delivered:** built and verified a reproducible
  Blender 5.0.1 review under
  [ordinary-grapple-source-packet.md](../animations/ordinary-grapple-source-packet.md)
  (`analysis.json`, `proposed-catalog-manifest.json`, Workbench scripts and
  five contact sheets). Confirmed embedded GLB numeric identities for all files
  in `shared/grappling/lock-up/`, confirmed absence of CSV gameplay timing for
  `11892–11940`, identified `11907/11908` (`lock-up-actor/target-kind-2`) as
  the front lock-up release pair (starts `6.55/4.01 cm` from `11905/11906[0]`,
  steps back `-0.49/-0.58 m`, ends `6.75/4.72 cm` from `12519`), measured
  `11905/11906` + `11907/11908` as 100% core-free (`0/31` and `0/27` core
  frames) with continuous grip at `[0, 0, 0.74]` m / `180°` (`likely`) vs.
  66-pair core overlap at front-grapple move distance `[0, 0, 0.63]` m,
  measured `11892/11893` clean front contact bands (`66–96 u` / `61–91 u`
  pelvis-to-pelvis), and visually identified `11909–11912` (back lock-up +
  release) and `kind-4..13` variants. No catalog or runtime grapple selector
  changed; five explicit decisions are presented for user approval before
  Package D.

## 26. Package D front lock-up integration and Package E recovery packet — 2026-11-27

- **Delegated execution:** under Orca run `run_1b602f38c5fe`, Codex (`gpt-6.2-sol`,
  `xhigh`) executed Package D (+ Package F Chromium extension) in child worktree
  `pkg-d-front-lockup` (`981ad5f2`), and Claude (`claude-opus-5-5`, `xhigh`,
  Blender 5.0.1 MCP) produced Package E's recovery evidence packet in child
  worktree `pkg-e-recovery-packet` (`43f57724`). Both merged cleanly with zero
  overlapping files onto `chaotix610/continue-project-implementation`.
- **Package D (+ F) integrated:**
  - Narrow schema exception `shared_front_lockup` in
    `data/schemas/animations.schema.json` strictly for the four approved IDs
    (`lock-up-actor`, `lock-up-target`, `lock-up-actor-kind-2`,
    `lock-up-target-kind-2`), preserving existing strict rules for all other
    shared clips.
  - Added `11907/11908` to `animation-file-map.json`, `[0, 0, 0.74]` m / `180°`
    `likely` placement (no `raw`) to `11906/11908`, and `UNVERIFIED`
    `lockup-fallback` clocks (`30/26`) in `src/data/combat/animations.ts`.
  - Added plain-TS `src/game/combat/frontLockup.ts` (grab contacts, 6-update
    positioning, ring-clamped lock-up walking) and `src/data/combat/frontGrappleClips.ts`
    (on-demand preflight loading only the selected move, reversal and
    continuation; `grappleResources.ts` remains audit-only with zero production
    callers).
  - Unsupported variants (back, apron, turnbuckle lock-ups, `108/109` grab
    counters, positional options and recovery states) remain explicit gaps.
  - Extended `tests/browser-combat/strike-counter.spec.ts` to 4 real-input
    Chromium/WebGL tests covering both reviewed counters, weak/strong front
    lock-up → move + authored `t9` reversal, `11907/11908` break-off through `48`,
    out-of-range miss, and strict `Missing lock-up setup` on a back grab.
- **Package E evidence packet delivered:**
  [recovery-source-packet.md](../animations/recovery-source-packet.md)
  (`analysis.json`, `proposed-catalog-manifest.json`, 4 reproducible scripts,
  5 Workbench contact sheets from Blender 5.0.1 scene `VPG Recovery Clip Review`).
  Verified 275 candidate GLB embedded IDs; recovered the 645-clip numeric
  `endCode -> 49` lying table (`20–43 -> 12877 + (code - 20)`,
  `44/45/46/47 -> 12202/12227/12520/12521`, with `12603 -> 12520`); mapped
  50/51/52 stun chains; demonstrated two-phase `79` get-up (`lying -> kneel -> 12157`)
  to avoid 71–79 cm crouch-to-stand snaps; documented the `153` sideways roll
  family; and flagged a cross-cutting CSV `end_turn` sign inversion (`295:75`
  votes, affecting state-2 `11795/11796` and turned get-ups) for Sol triage.
  Nine decisions in `recovery-source-packet.md` §7 await user approval before
  Sol integrates Package E.

## 27. Package E recovery integration and Package G mat source packet — 2026-11-27

- **Package E (+ F repeatable combat + `end_turn` sign fix) integrated (`cc155344`):**
  - Applied the user-approved Package E manifest: mapped all 49 lying/stun/get-up
    clips (`12877–12900`, `12202`, `12227`, `12520`, `12521`, `12556–12559`,
    `12562–12563`, `12076`, `12081`, `12153`, `12157–12158`, `12220`, `12245`)
    with explicit `UNVERIFIED` timing stand-ins where `nm-engine-animations.csv`
    rows are absent, stored `lastEndCode` on `Wrestler`, implemented the 645-clip
    numeric `endCode -> 49` selector, two-phase `79` get-up chains
    (`posture -> kneel -> 12157`), `selectGetUp = 79` (`153` kept as explicit gap),
    `forceFifteen = false`, and type-7 lying-entry `78/12153` stand-in.
  - Resolved the cross-cutting CSV `end_turn` sign inversion in
    `src/data/combat/animations.ts` (negating CSV `end_turn_deg` to match baked
    GLB facing, fixing state-2 `11795/11796` turns and turned get-ups).
  - Extended `tests/browser-combat/strike-counter.spec.ts` to **6 real-input
    Chromium/WebGL tests**, adding a full repeatable in-ring combat loop
    (front grapple → `49` lying `12877` → get-up timer → two-phase `79`
    `12153 -> 12157` → `48` → `1` → second strike connects) plus a standing-stun
    `50/51` recovery path.
  - **Validation:** `npm test -- --maxWorkers=2` **461 passed (35 files)**;
    `npm run typecheck` passed; temporary production Vite build outside `dist/`
    passed; `npm run test:browser:combat` **6/6 passed** in Chromium 1254.
- **Package G mat source evidence packet delivered:**
  [mat-source-packet.md](../animations/mat-source-packet.md)
  (`analysis.json`, `proposed-catalog-manifest.json`, 4 reproducible scripts,
  5 Workbench contact sheets from Blender 5.0.1 scene `VPG Mat Source Review`;
  no production catalog, schema, `src/`, or `tests/` file edited).
  - Audited **157 GLBs** (`shared/pinning/` 63, `shared/referee/` 16,
    `shared/ground/picking-up/` 66, and 12 spot-checked Austin/Rock
    `moves/ground/` files) with **0 embedded ID mismatches**.
  - Confirmed `12168` (`going-down-on-one-knee`, already mapped with verified
    CSV timing `length = 10`, `end_code = 2`) is the shared kneeling setup
    (`3.4 cm` from `12519[0]` to `y = 0.70 m`) matching the start of every tested
    ground grapple (`3.6–8.8 cm`), rollover (`6.3–16.7 cm`), and pin step-1
    (`8.5–10.3 cm`), whereas `shared/ground/picking-up/` belongs to `56/57`.
  - Verified the unified 4-cardinal-approach placement system (`Head`,
    `Right Side`, `Feet`, `Left Side`) for **rollover `54/55`** (`12358–12373`,
    all 8 targets requiring **`endTurn = 180°`** on `55 -> 49` handoff across
    headings `0°/90°/180°/275°`) and **pinning `68/69`** (`12256–12293`, 4 steps
    each with `0.0 cm` hold loops; step-3 kick-out ends with actor lying while
    step-4 release returns actor to `12519` standing). Confirmed all `shared/pinning/`
    files lack `nm-engine-animations.csv` rows and require explicit `UNVERIFIED`
    baked-`hf` timing stand-ins plus a narrow `animations.schema.json` exception.
  - **Ground grapple spot-check finding:** proved the catalog's `"assumed: target
    authored in the actor frame"` (`[0, 0, 0] / 0°`) status on all 148
    `moves/ground/*-target.glb` entries is **false** across all 4 tested
    Austin/Rock moves (`236 Head Pound`, `238 Sitting Reverse Armbar + 319 p2`,
    `240 Groin Knee Drop`, `246 Mahistrol Cradle + 322 p2`, up to `2.64 m`
    separation on `Mahistrol p2`), and recovered verified cardinal placements
    for those 4 moves.
  - Confirmed `groundDrag`, `submissionCrawl`, and dedicated submission release
    clips have no source GLBs (explicit gaps), `refereeCount` stays director-owned,
    and zero roster moves carry `flags & 0x600 === 0x600` (`74/75`).
  - Documented the 4 M8 cross-spec conflicts (`< 0` vs zero floor, submission
    health prose vs formula, rope break `230u` vs wall contact, `79/153`
    ground-target eligibility) and **9 numbered decisions** in
    `mat-source-packet.md` §8 awaiting user approval before Sol integrates
    Package G.

## 28. Package G mat integration and Package H (Increment 1) ring-positions packet — 2026-11-27

- **Delegated execution:** under Orca run `run_1b602f38c5fe`, Codex (`gpt-6.2-sol`,
  `xhigh`) executed Package G (+ Package F mat Chromium gate) in child worktree
  `pkg-g-mat-integration` (`51531602`), and Claude (`claude-opus-5-5`, `xhigh`,
  Blender 5.0.1 MCP) produced Package H Increment 1's ring-positions evidence
  packet in child worktree `pkg-h-ring-positions-packet` (`2bd92289`). Both
  merged cleanly onto `chaotix610/continue-project-implementation` with zero
  overlapping files.
- **Package G (+ F mat browser gate) integrated (`51531602`):**
  - Applied all 9 approved Package G decisions: narrow `shared_mat_pair` schema
    exception in `data/schemas/animations.schema.json` strictly for the 48
    shared pinning/rollover IDs (requiring `status: "likely"`, forbidding `raw`);
    mapped 16 rollover clips (`12358–12373` with `endTurn = Math.PI`), 32
    pinning clips across Approaches 1–4 (`12256–12263`, `12266–12273`,
    `12276–12283`, `12286–12293` with `entry → hold → kick-out (49/49) / release (48/49)`),
    and the 4 Blender-verified Austin/Rock ground moves (`236 Head Pound`,
    `238 Sitting Reverse Armbar + 319 p2`, `240 Groin Knee Drop`,
    `246 Mahistrol Cradle + 322 p2`) loaded on-demand via `groundGrappleClips.ts`
    (keeping `grappleResources.ts` strictly audit-only with zero production
    callers and rejecting unreviewed `"assumed"` ground targets).
  - Wired `groundSetup` (`12168` + current lying/sitting pose), plain-TS
    `matSelectors.ts` + `matPlayback.ts`, and immediate submission release
    (`{ kind: "immediate", actorState: 48, receiverState: 49 }`).
  - Settled M8 cross-spec conflicts C1–C4 (strictly `< 0` pin/submission
    termination, written submission health formula once at entry, ring-rope
    wall contact, and restricting ground grapple / rollover / manual pin targets
    to `STATE.LYING` `49` only) and updated `DAMAGE-SYSTEM.md §7`,
    `MOVE-SYSTEM.md §9.2`, and `HFSM-BLUEPRINT.md §7`.
  - Kept `groundDrag`, `submissionCrawl`, director-owned `refereeCount`
    (defaults to `null`), unreviewed ground moves, and Head Pound's unreviewed
    continuation explicitly gated.
  - **Integrated validation:** `npm test -- --maxWorkers=2` **482 passed (35 files)**;
    `npm run typecheck` passed; temporary Vite build (`/tmp/vpg-pkg-gh-build`)
    passed; `npm run test:browser:combat` **10/10 passed** in Chromium 1254.
- **Package H Increment 1 ring-positions evidence packet delivered (`2bd92289`):**
  [ring-positions-packet.md](../animations/ring-positions-packet.md)
  (`analysis.json`, `proposed-catalog-manifest.json`, 4 reproducible scripts,
  5 Workbench contact sheets from Blender 5.0.1 scene `VPG Ring Positions Review`;
  no `src/`, `tests/`, `data/`, or production catalog touched).
  - Audited **126 GLBs** across 8 ring-position directories + 15 explicit
    candidates with **0 embedded ID mismatches** and confirmed Package E's
    `end_turn` sign fix on 24 additional turned clips.
  - Verified all `C-Up` transit routes (`12109→12110` ring→apron, `12109→12111`
    ring→floor, `12128` apron→floor backward hop, `12122` apron→ring,
    `12119→12120` floor→apron, `12119→12121` floor→ring, `11853` slide-in) and
    flagged three critical integration hazards: absent `location_code` on engine
    clips (`±0.90 m` surface pop), shared-origin step-2 double-counting (`44–65 cm`
    pop vs `3.5–10.3 cm` when re-based), and 60-unit apron depth vs 74–77-unit
    standing wall sphere (recommending 1D apron-track geometry + unmapped static
    inward-facing idle `11745`).
  - Audited corners `23/24`, turnbuckle climbs `10` (deferred to Increment 2),
    and shared apron grapples (`134/135`, `156/157`, needing a dedicated placement
    study), and confirmed running-`L` is a source gap for input/state/slot with
    unmapped `11850 → 11851` duck-around as the only authored candidate.
  - **11 numbered decisions** in `ring-positions-packet.md` §9 await user
    approval before Sol integrates Package H Increment 1.

## 29. Package H Increment 1 integration and Increment 2 evidence packet — 2026-11-27

- **Delegated execution:** under Orca run `run_1b602f38c5fe`, Codex (`gpt-6.2-sol`,
  `xhigh`) executed Package H Increment 1 (+ Package F ring-transit & running-L
  gate) in child worktree `pkg-h1-ring-transits` (`5d7f08db`), and Claude
  (`claude-opus-5-5`, `xhigh`, Blender 5.0.1 MCP) produced Package H Increment
  2's full evidence packet in `pkg-h2-climbs-whips-packet` before hitting its
  5-hour limit right before final raw-PNG cleanup and commit; the coordinator
  validated, cleaned, and integrated both cleanly onto
  `chaotix610/continue-project-implementation`.
- **Package H Increment 1 (+ F) integrated (`5d7f08db`):**
  - Applied all 11 user-approved D1–D11 decisions: mapped `11745` (apron idle),
    `11850/11851` (running-`L` duck-around), and `12052` (corner stuck entry);
    added `engineLocationCodes` (`// UNVERIFIED`) in `src/data/combat/animations.ts`
    and `AnimationPlayer.continueWith(...)` in `src/game/combat/animation.ts`
    to re-base step-2 transits on step-1's extracted root without double-counting;
    wired all 6 `C-Up` ring/apron/floor transit routes (`110/111`), inward-facing
    1D apron track (`radial 265`, tangential `±178`, `3.0 u/upd` tangential walk),
    outside floor walls (`nm-ring-geometry.csv`), running slide-in `155` (`11853`),
    running-`L` `11850` f0–10 → `11851` duck-around (`state 3 step 4`), corners
    `23/24` (`12147–12150`, `12050`, `12052`, `12056–12060`), and `MOVEMENT.md §6.2`
    clip-label fixes.
  - Preserved `grappleResources.ts` strictly audit-only (zero production callers)
    and kept `112`, `134/135`, `156/157`, style-6 variants, skirt corner pieces,
    step heights, and apron corner continuation explicitly gated.
  - Added 409-line `tests/combat/ringTransit.test.ts` and extended
    `tests/browser-combat/strike-counter.spec.ts` to **12 real-input Chromium
    tests**.
- **Package H Increment 2 evidence packet delivered:**
  [ring-positions-inc2-packet.md](../animations/ring-positions-inc2-packet.md)
  (`analysis.json`, `proposed-catalog-manifest.json`, 4 reproducible scripts,
  4 visually verified Workbench contact sheets from Blender 5.0.1 scene
  `VPG Ring Positions Inc2 Review`; no `src/`, `tests/`, `data/`, or catalog
  touched).
  - Audited **116 GLBs** (`0` embedded ID mismatches; `cc155344` `end_turn` sign
    fix re-confirmed on 9 additional turned clips including apron climbs and
    outside climb-downs into `11745`).
  - **Dedicated apron-grapple placement study (`134/135`, `156/157`):** 25,200-placement
    BVH + surface-role feasibility sweeps resolved single-band `hypothesis`
    placements (no `raw`) for Kind 1 (`11891`: `340°`, `(-0.35, +0.90, 0.85)`,
    apron), Slot 154 (`16871`, record `746`: `345°`, `(-0.20, +0.90, 0.65)`,
    apron), Kind 3 (`13073`: `175°`, `(0.00, +0.90, 1.15)`, inside ring), and
    Kind 5 (`12913` = records `717/718`: `175°`, `(-0.20, +0.90, 1.50)`, inside
    ring); proved Kinds 2, 4, and 6 cannot be uniquely placed without gameplay
    context.
  - **Irish whips (`11/12`), rebounds (`4`), `25/26` & tree of woe (`62/63`):**
    proved `11981/11982` continues front lock-up `11905/11906` (`6.9/3.0 cm`) at
    the exact approved `[0, 0, 0.74] m / 180°` placement (`0/29` core faces,
    `29/29` hand contact), `11983/11984` release requires `continueWith` re-basing
    (`6.6/7.0 cm` vs `61.5/25.1 cm` pop) and hands into `11839` run at `5.4 cm`,
    verified rope rebounds `11953→11954` + first-rope counter `11955→11956`,
    `25` stop-and-turn `12055`, `62/63` tree of woe `12074/12075` at `180°`,
    `(-0.20, 0, 0.80)` (`0/65` core faces) → `12076 → 12081`, and confirmed
    `58/59`, `60/61`, and `89/90` have no identified source clips.
  - **Turnbuckle climbs (`10`), perch (`12092`), climb-downs, dives & taunts:**
    verified exact world corner geometry (`d0 = 56.6` ring climbs, `(178, 265)`
    apron climbs, post-axis clearance flags on `12086` and `12093/12094`),
    perch-facing climb-down pairings (`12089/12090/12097/12098`), Austin/Rock
    dives (flagging `t12 = 255` airborne end on `16643`/`16602`), and top-rope /
    apron taunts (`233`/`234`).
  - **Integrated validation:** `npm test -- --maxWorkers=2` **536 passed (36 files)**;
    `npm run typecheck` passed; temporary Vite build (`/tmp/vpg-pkg-h12-build`)
    passed; `npm run test:browser:combat` **12/12 passed** in Chromium 1254.
  - **14 numbered decisions** in `ring-positions-inc2-packet.md` §6 await user
    approval before Sol integrates Package H Increment 2.

## 30. Package H Increment 2 integration and full A–H plan completion — 2026-11-27

- **Delegated execution:** under Orca run `run_1b602f38c5fe`, Codex (`gpt-6.2-sol`,
  `xhigh`) executed Package H Increment 2 (+ Package F climbs/whips/apron-grapple
  Chromium gate) in child worktree `pkg-h2-climbs-whips-integration` (`b8cb07e7`),
  fast-forward merged onto `chaotix610/continue-project-implementation`.
- **Package H Increment 2 (+ F) integrated (`b8cb07e7`):**
  - Applied all 14 user-approved D1–D14 decisions: added narrow
    `shared_increment_2_pair` exception in `data/schemas/animations.schema.json`
    strictly for the 13 approved paired IDs (`11890/11891`, `13072/13073`,
    `12912/12913`, `16871`, `11981–11984`, `12074/12075`, forbidding `raw`),
    plus catalog/map entries for `12055`, `11955`, `12093`, `12095`, `16870`,
    and `16871`.
  - Added plain-TS `src/game/combat/positionPairs.ts` (Irish whip `11/12`
    `11981/11982 → 11983/11984` re-based via `continueWith` into `11839` run,
    tree of woe `62/63` `12074/12075 → 52`, and shared apron grapples `134/135`
    & `156/157` slot `154` `16870/16871`, kinds `1/3/5` with surface-driven `y`)
    and `src/game/combat/turnbuckle.ts` (ring climbs at `d0 = 56.6`, apron climbs
    at `(178, 265)`, perch `12092`, climb-downs `12089/12090/12097/12098` +
    out-facing apron `R`-cancel turn, top-rope/apron taunts `233/234` with
    `locationCode = 4` stay perched, and dives `256/257/261/263/264/271`
    including `t12 = 255` open-ended airborne descent).
  - Wired rope rebounds `11953→11954`, first-rope counter `11955→11956`, step 5
    `11958`, whip corner counter `25` (`12055`) and `26` (slot `207`), updated
    `MOVEMENT.md`, `HFSM-BLUEPRINT.md`, `REVERSALS.md`, and `MOVE-SYSTEM.md`,
    and added 361-line `tests/combat/ringPositions.test.ts` plus 4 new real-input
    Chromium tests in `tests/browser-combat/strike-counter.spec.ts`.
  - Preserved `grappleResources.ts` strictly audit-only (zero production callers)
    and kept apron kinds `2/4/6` (and selectors for `3/5`), alternate whip clips
    and `11957`, states `58/59`, `60/61`, `89/90`, `112`, broader dive-hit
    reactions/auto-pins, and whip floor crashes explicitly gated.
- **Full A–H Integrated Validation:**
  - `npm test -- --maxWorkers=2`: **573 passed (37 files)**
  - `npm run typecheck`: **passed**
  - Temporary Vite production build (`/tmp/vpg-pkg-h2-integrated`): **passed**
  - `npm run test:browser:combat` (Chromium 1254): **16/16 passed**
- **Plan Completion:** All eight work packages (**A–H**) in
  `docs/IMPLEMENTATION-PLAN.md` are now complete and verified through both
  headless deterministic unit tests and real-input Chromium/WebGL combat gates.
  Future milestones (back/corner lock-ups, `108/109` grab counters, broader
  ground/dive placements, skinned-mesh renderer, director/CPU, and persistence
  S4–S5) await their respective source studies or feature specifications.

## 31. Package I: back and corner lock-ups and 108/109 grab counters — 2026-11-27

- **Delegated execution:** under Orca run `run_9d0642fec226`, parallel passes
  completed the Sol contract/roster audit (`efc311c3`,
  [PACKAGE-I-CONTRACT-AUDIT.md](PACKAGE-I-CONTRACT-AUDIT.md)) and the Opus
  Blender 5.0.1 evidence packet (`ef7e92a8`,
  [back-corner-counter-packet.md](../animations/back-corner-counter-packet.md)).
  After user approval of all 15 recommendations (D1–D15), Codex (`gpt-6.2-sol`,
  `xhigh`) integrated Package I + expanded the Package F Chromium/WebGL gate in
  `da31f158` (cherry-picked cleanly as `74bfc00c`).
- **Key Blender discoveries & integrated changes (`74bfc00c`):**
  - Added narrow `shared_package_i_pair` exception in
    `data/schemas/animations.schema.json` (forbidding `raw`) plus catalog entry
    `front-turnbuckle-lock-up-actor-11913`
    (`unidentified/named-by-similarity/front-special-grapple-11913.glb`) and
    10 explicit entries in `animation-file-map.json` (`11909–11914`,
    `11917–11920`).
  - **Back lock-up & moves:** mapped `11909–11912` at `[0, 0, 0.70]` m / `0°`
    (`likely`, `UNVERIFIED` timing `30`/`38`), with re-based release into
    `12519` (`+180°` engine `endTurn` on `11912`, `2.8 cm` vs `29.3 cm` as-is).
    Disproved catalog `[0, 0, 0.16]` on all 14 sandbox back moves (`87–178` core
    pairs, `22.6–36.8 cm` pop) and updated all 76 lock-up-entry back targets to
    `[0, 0, 0.39]` m / `0°` (`hypothesis`, `raw` removed from `placement`).
    Applied 5 per-counter alignment placements for immediate defender-owned back
    reversals `84/85/162` (`14764`, `14768`, `14762`, `14770`, `17165`).
  - **Mat-side corner lock-ups & ground-level moves:** keyed `hold.turnbuckle`
    off states `23`/`24` (`24` code 7 `12056` / `23` → front `11913/11914` at
    `[0, 0, 0.70]` / `180°`; `24` code 8 `12057` → back `11917–11920` at
    `[0, 0, 0.38]` / `0°`, `+180°` release on `11920`) instead of perched
    `LOCATION.TURNBUCKLE`, keeping the cornered receiver anchored, positioning
    the actor over 6 updates, and returning `{x: 0, z: 0}` from `walkDelta`.
    Placed 29 ground-level front-turnbuckle targets (`[0, 0, 0.70]` / `180°`),
    turnbuckle-back Forearm Smash `15706/15707` (`[0, 0, 0.38]` / `0°`), flurry
    `t9` reversals `1/4–4/4` (`15469/15461/15463/15465`), and turnbuckle-back
    `t9` reversal `15700/15701` (`[0.01, 0, -0.43]` / `-1°`). Generalized
    on-demand preflight (`frontGrappleClips.ts`) for defender-owned back
    reversals, post-swap `131/133 →` new actor's slot `85` links, and Rock's
    slot-`85` end-code-6 lock-up return.
  - **Standing grab counters (`107 → 108/109`):** confirmed `11877=11878`,
    `11879=11880`, `11858=11881`, `11859=11882` are byte-identical duplicates;
    placed `11859`/`11882` at catalog floor `[0, 0, 0.62]` / `180°`
    (`hypothesis`) and wired front-only `107 → 108/109` (`11858/11859`) with
    contact-distance `max(0.62, sep - 0.03)` m / `180°`, blocker facing turn,
    `previousPosition` rebase, ring-wall clamping, and verified `48/51` exit
    with type-2 stun.
  - Preserved `grappleResources.ts` strictly audit-only (zero production
    callers) and kept elevated corner moves (`123/128/134/136/138`),
    front-corner release, spins (`kinds 5/6/13`), apron lock-ups (`kinds 8/4`),
    `11879/11880`, `dazedCounter`, `12438`, and slot-`124` sentinel explicitly
    gated.
- **Integrated Validation:**
  - `npm test -- --maxWorkers=2`: **631 passed (39 files)**
  - `npm run typecheck`: **passed**
  - Temporary Vite production build: **passed**
  - `npm run test:browser:combat` (Chromium 1254): **20/20 passed**

## 32. Package J: apron lock-ups 145–152, states 21/112 and apron corners — 2026-11-28

- **Delegated execution:** under Orca run `run_e96855d491bc`, parallel passes
  completed the Sol contract/roster audit (`b14f379c`,
  [PACKAGE-J-CONTRACT-AUDIT.md](PACKAGE-J-CONTRACT-AUDIT.md)) and the Opus
  Blender 5.0.1 evidence packet (`39503591`,
  [apron-lockup-m9-packet.md](../animations/apron-lockup-m9-packet.md)). After
  user approval of all 16 recommendations (D1–D16), Codex (`gpt-6.2-sol`,
  `xhigh`) implemented and staged all 24 integration files in
  `pkg-j-integration` before hitting its session usage limit; the coordinator
  verified the complete suite, committed cleanly, and cherry-picked as
  `2069995b`.
- **Key Blender discoveries & integrated changes (`2069995b`):**
  - Added narrow `shared_package_j_pair` exception in
    `data/schemas/animations.schema.json` (forbidding `raw`) and 10 explicit
    entries in `animation-file-map.json` (`11902–11903`, `11921–11928`).
  - **Apron lock-ups (`145–152`):** placed `kind-8` (`11921–11924`) at
    `[0, 0, 0.73]` / `180°` and `kind-4` (`11925–11928`) at `[0, 0, 0.85]` /
    `180°` (`likely`, `UNVERIFIED` timing, `0°` re-based releases into `12519`
    / `11745`, with `11927` chaining seamlessly through `12559` at `0.0 cm`).
    Wired zero-lunge apron grab attempts `11902/11903` (f8–10 / f17–19
    `UNVERIFIED`), same-side ring↔apron `grabContacts` (rejecting cross-corner
    and apron↔apron, keeping floor→apron `154` and same-ring `107 → 108/109`),
    apron-anchored 6-update positioning (`{0, 0}` `walkDelta`), `outsideSlot`
    exemption for `149–151`, empty Special! `147/151` fallback to `146/150`,
    all 6 sandbox apron move & 3 immediate `148/152` counter placements
    (`hypothesis`, zero `raw`), and clean cross-surface `t0`/`endTurn` landings
    without premature rope/skirt push-out or double Y-descent.
  - **State `21` whipped floor wall crash:** registered leaf `21` in
    `Locomotion` (**79** registered preview leaves), triggering at `1.00 m`
    pelvis distance from a solid outside wall (`UNVERIFIED`) into `12005` (11)
    → type-3 reversal roll (`0x2000`, Special! suppression, single draw) →
    re-based `12004` (`→ 48`) or `12003` (`→ 50` with stun type 4).
  - **State `112` over-the-top falls:** enabled `12143` (facing ropes) and
    `12144` (facing ring) from ring starts (heavy early-rope strike reaction
    and `0x80/0x100` early run rope contact) with `UNVERIFIED` end
    `locationCode = 2` (floor `y = 0`), CSV `endCode 21/20 → 49`, and verified
    `cc155344` end turns (`+101.25° / -89.65°`).
  - **Apron corner continuation (`MOVEMENT §6.4`):** holding tangential D-pad
    past `±178` walks the L path through `(±265, ±265)` at `3.0 u/update` with
    smooth yaw interpolation, diagonal `baseSide` switching, and post collision
    disabled on the corner leg while preserving held-Run climb priority.
  - Preserved `grappleResources.ts` strictly audit-only (zero production
    callers) and kept `58/59`, `60/61`, `89/90`, elevated corner climbs
    `12099–12102`, corner whip starts `11991–11994`, state-`112` apron/no-drop
    variants, and unused duplicates cleanly deferred.
- **Integrated Validation:**
  - `npm test -- --maxWorkers=2`: **687 passed (41 files)**
  - `npm run typecheck`: **passed**
  - Temporary Vite production build (`/tmp/vpg-pkg-j-build`): **passed**
  - `npm run test:browser:combat` (Chromium 1254): **25/25 passed**

## 33. Skinned-mesh combat renderer and AKI Man rig rebuild — 2026-11-28

- **Delegated execution:** under Orca run `run_f7f126b589f8`, parallel Stage 1
  passes completed the Sol 23-model rig & architecture audit (`33b6c706`,
  [SKINNED-RENDERER-AUDIT.md](SKINNED-RENDERER-AUDIT.md),
  `tests/combat/rigAudit.test.ts`) and the Opus Blender 5.0.1 + Babylon 9.30
  retargeting & alignment packet (`dd1b0bd6`,
  [skinned-renderer-rig-packet.md](../characters/skinned-renderer-rig-packet.md)
  with 9 reproducible scripts and 7 contact sheets).
- **Approved user decisions (D1–D10, 2026-11-28):** the user selected the **D2
  alternative** (rebuild `aki_man.glb` on Austin's rig and keep the legacy
  hit-size fixture) and approved all recommended decisions for **D1** and
  **D3–D10**:
  - **D1:** skeleton-exact `0.01 m/unit` normalization wrapper above `__root__`,
    reading root yaw `φ_N`, uniform root scale `s_N`, and per-joint bind
    rotations `B(j)` dynamically from each GLB.
  - **D2 (alternative, committed at `bafed57f`):** added
    `tools/rebuild-character-on-austin-rig.mjs`, rebuilt
    `assets/characters/models/aki_man.glb` (`4,115,648` bytes, `--neck-quad`,
    exact Austin rig/skin/IBMs/119 animations, `0.000153 mm` bind error,
    `0.000328 mm` max pose error across 5,077 keyframes), and preserved the
    byte-for-byte legacy `94,792`-byte export at
    `assets/characters/models/legacy/aki_man_2x.glb`.
  - **D3:** gameplay hit bounds continue reading
    `assets/characters/models/legacy/aki_man_2x.glb` so combat reach is
    unchanged; moving to `0.01`-normalized per-model hit radii stays a separate
    gameplay package.
  - **D4:** default P1–P4 rendered model `assets/characters/models/steve_austin.glb`
    with accessible P1–P4 badges and a live sandbox model selector covering all
    23 roster GLBs.
  - **D5:** plain-TS **Form L** local-channel pipeline (`clips.ts` →
    `AnimationPlayer` → `Body`, zero Babylon imports in `src/game/`), local
    slerp/lerp between 30 Hz ticks to prevent mid-tick limb shortening.
  - **D6:** `Debug skeleton` OFF by default once meshes load (drawn from
    skinned rig bone world positions when toggled ON), plus separate `Hit bounds`
    and `Focus lines` (ON by default) toggles in `CombatSandbox.vue`.
  - **D7:** Setup B key + fill PBR lighting (`HemisphericLight` fill `0.55`,
    ground `[0.35, 0.35, 0.35]` + `DirectionalLight` key `1.6`), zero shadow
    passes/bloom/env-map download.
  - **D8:** minor body-shape contact differences on non-Austin roster models
    accepted as cosmetic while placements stay canonically verified on Austin.
  - **D9:** load with `GLTFLoaderAnimationStartMode.NONE`, exclude and dispose
    embedded `AnimationGroup`s, clone via `instantiateModelsToScene` with
    `doNotInstantiate: true`, and set `alwaysSelectAsActiveMesh = true` on
    wrestler primitives.
  - **D10:** clips without channel data and failed/loading GLBs fall back
    per-player to skeleton lines with visible status; explicit placement snaps
    avoid cross-snap slerp while continuous `rebasePelvis` / `continueWith`
    transitions remain smooth.
- **Stage 2 integration (`138878d1`, cherry-picked as `77ed6c1f`):** Codex
  (`gpt-6.2-sol`, `xhigh`) implemented `src/data/combat/skeleton.ts`,
  `src/renderer/CombatCharacterRig.ts`, updated `clips.ts`, `animation.ts`,
  `body.ts`, `locomotion.ts`, `pairedMoves.ts`, `positionPairs.ts`,
  `grapples.ts`, `mat.ts`, `reversals.ts`, `CombatDebugScene.ts`, and
  `CombatSandbox.vue`, and added `tests/combat/skinnedRetarget.test.ts` and
  `tests/browser-combat/skinned-renderer.spec.ts`.
- **Integrated Validation & Measured Alignment:**
  - `npm test -- --maxWorkers=2`: **720 passed (43 files)** (max joint error
    **0.362 µm** for Austin & rebuilt AKI Man in NullEngine; **0.390 µm**
    across all 23 roster models)
  - `npm run typecheck`: **passed**
  - Temporary Vite production build: **passed**
  - `npm run test:browser:combat` (Chromium 1254): **31/31 passed** (25
    existing + 6 new skinned-renderer tests; **0.562 µm** max joint error in
    Chromium, **0.394 µm** across reviewed `15020/15021 → 15022/15023`,
    **0.143 µm** max midpoint bone-length error at `alpha = 0.5`; zero
    page/console/WebGL errors)
  - Invariants verified: zero `@babylonjs/*` imports in `src/game/`, zero
    production callers of `grappleResources.ts`, zero edits to
    `data/reference/*`, `data/animations/*`, `dist/`, or `node_modules/`.

## 34. Match Dev Tool (Austin vs. AKI Man in RAW is WAR) and Local Multiplayer (P1–P4) — 2026-11-28

- **Delegated execution:** under Orca run `run_e2307e6c9333` on branch
  `chaotix610/coordinate-project-implementation` (fast-forwarded to `910c58a7`),
  three parallel Stage 1 passes delivered the Match Dev Tool architecture
  contract (`6b342317`, [MATCH-DEV-TOOL-CONTRACT.md](MATCH-DEV-TOOL-CONTRACT.md)),
  the Local Multiplayer & Controller Mapping contract (`3ea6ae31`,
  [MULTIPLAYER-CONTROLS-CONTRACT.md](../settings/MULTIPLAYER-CONTROLS-CONTRACT.md)),
  and the Blender 5.0.1 + Babylon 9.30 RAW is WAR arena alignment packet
  (`d60470a9`, [raw-arena-alignment-packet.md](../animations/raw-arena-alignment-packet.md)
  with `analysis.json`, 11 reproducible scripts, and 3 contact sheets).
- **Approved user decisions (2026-11-28):** the user approved all recommended
  Stage 1 defaults (**DEV-D1–D8**, **MP-D1–D9**, **ARENA-D1–D15**):
  - **DEV-D1–D8:** restore authored `data/characters/aki_man.json` (`8,021` bytes,
    SHA-256 `7b8d1c58...`) with authored attribute/billed-weight precedence and
    read-only Austin donor moveset (`367` distinct startup clips = `320` shared +
    `47` Austin-specific); retain shared legacy `assets/characters/models/legacy/aki_man_2x.glb`
    hit radii in both tools until CHAR-02 (`DEV-D2` Option A); strict bundled-only
    `bundledArenaById("raw")` loading (`DEV-D3`); elevated hard-cam preset with
    dev orbit toggle and overlays Off by default (`DEV-D4`); P1 Start pause freeze,
    release/center input gating, unresolved `34`/`80` cancellation on writer/phase
    boundaries, and `CPU` disabled/programmatically rejected (`DEV-D5`);
    development-only `30/60/90` eligible pin-hold ordinal referee cadence, first
    `Mat.onDefeat` capture, and named-gap priority (`DEV-D6`); HUD/SFX/BGM On and
    Dev Outputs Off with memory-only lifetimes and token-scoped `menuAudio.ts`
    leases (`DEV-D7`); dev-only root Main Menu **Match Dev Tool** action +
    `?match=1` (`?combat=1` takes precedence, confirmed Exit clears `match=1`,
    production ignores both, `DEV-D8`).
  - **MP-D1–D9:** one active device per P1–P4 slot (`P1` Keyboard & Mouse default,
    switchable to a gamepad; `P2–P4` unassigned gamepad-only; duplicate-owner
    rejection); W3C Standard Gamepad preset (`data/settings/gamepad-control-mappings.json`),
    dual-family fresh/reset P1 + P1 gamepad-only reset; session-only device
    assignments (zero hardware IDs in saves/backups); disconnect reservation with
    **explicit rejoin** and release/center gating; `DATABASE_VERSION = 2`,
    `FORMAT_VERSION = 2`, `WORKSPACE_VERSION = 3`, `COMPONENTS.controls = 2`
    (`data/settings/controls/p1..p4.json`) with full v1 & v2 IndexedDB and `.vpg`
    migration/restore compatibility; isolated per-slot `ControlMapper.vue` capture
    and per-slot JSON export; P1-owned menu/pause navigation; default 4-wrestler
    Single-pad `CombatSandbox` plus Local multiplayer (2) & (4) modes; and shared
    input reset + unresolved `34`/`80` cancellation (`InputHistory.reset`,
    `Wrestler.resetInput`, `StrikePreview.cancelPendingDecision`).
  - **ARENA-D1–D15:** load RAW into the right-handed match scene with `loadArena`
    unchanged (`0 m` mirror error across 110 meshes, `ArenaViewer`/`ArenaEditor`
    left-handed untouched); identity orientation; **B2** split `TransformNode`
    wrappers (`ring_platform` uniform `0.825314` skirt, `ring_turnbuckles`
    `0.828694`, `ring_ropes_x`/`ring_ropes_z` `0.828694 × 0.760197`, `environment`
    `0.833333` with floor at `y = 0`, detached billboards parented to `environment`,
    and `ring-steps` nodes rotated/scaled `0.700389` onto sim corners `c0/c2`);
    accept far-barricade/announce-table gap (`-5.26 m` vs sim `-6.90 m`, logged for
    future asset follow-up with `Floor walls` overlay toggle), `±2.80` skirt line,
    and `12005` clip wall-crash overshoot; default hard cam `α = -90°, β = 1.24,
    r = 11.0, target = (0, 1.8, 1.5)` (note: P1 at `x = -110` sits screen-right in
    RH stage-facing view with world-relative D-pad preserved) plus `{stageWide,
    highAngle}` presets & dev orbit toggle; split lighting **D** (arena `hemi 1.0`,
    wrestlers Setup B with key `(0.35, -0.8, +0.6)` via `includedOnlyMeshes`);
    keep `lightCardBloom`; zero simulation, hit-bound, or GLB asset mutations.
- **Stage 2 implementation commits (disjoint parallel 2A + 2B, then 2C):**
  - **Stage 2B (`efbd2ef3`, from `e2de4980`):** `data/characters/aki_man.json`,
    `src/data/combat/{profiles,types,matchDevFixture}.ts`, `src/data/arenas.ts`
    (`bundledArenaById`), `src/game/combat/{condition,mat,strikes,taunts,turnbuckle}.ts`
    (confirmed-damage callback, per-pin eligible referee ordinal, active move/mat
    readbacks), `src/renderer/{ArenaLoader,matchArenaPresets,MatchArenaScene,CombatCharacterViews,CombatDebugScene}.ts`,
    `src/audio/menuAudio.ts` (token-scoped `AudioLease` + SFX/BGM gains + impact
    cues), and unit tests (`matchDevFixture`, `matchArenaScene`, `matchAudio`).
  - **Stage 2A (`dbe4ea1a`, from `bbc7f55e`):** `src/game/InputRouter.ts`,
    `src/game/VirtualController.ts`, `src/game/combat/input/inputWords.ts`,
    `src/game/combat/Wrestler.ts`, `src/ui/combat/strikePreview.ts`,
    `data/settings/gamepad-control-mappings.json`, `src/data/controls.ts`,
    `data/schemas/{player-control-mappings,save-v3,backup-v2-controls-v2}.schema.json`,
    `src/data/save/{types,validation,migrations,archive,runtime}.ts`,
    `src/ui/{App,MainMenu,ControlMapper,ArenaEditor,ArenaViewer,SaveData,CombatSandbox}.vue`,
    `src/ui/menuForm.ts`, `docs/settings/save-storage.md`, and unit + browser tests
    (`inputRouter`, `gamepadMock`, `multiplayer-controls.spec.ts`,
    `multiplayer-input.spec.ts`).
  - **Stage 2C (`086b892f`, from `48d4bb31`):** `src/ui/combat/matchBootstrap.ts`,
    `src/ui/combat/strikePreview.ts`, `src/ui/CombatSandbox.vue` (full-strike path
    routed through shared bootstrap), `src/ui/{App,MainMenu,MatchDevTool}.vue`,
    `src/ui/combat/{MatchDevPause,MatchParticipantHud,MatchDevOutputs}.vue`,
    `src/ui/combat/{matchDevSession,matchDevInput,matchDevSnapshots}.ts`, and tests
    (`matchBootstrap`, `matchDevSession`, `matchDevInput`, `match-dev-tool.spec.ts`).
- **Integrated Validation on `gramma` (`086b892f`):**
  - `npm run typecheck`: **passed** (`vue-tsc --noEmit`)
  - `npm test -- --maxWorkers=2`: **794 passed (50 files)**
  - Temporary Vite production build (`/tmp/vpg-gramma-final-build`): **passed**
    (tracked `dist/` unchanged)
  - `npm run test:browser:combat` (Chromium 1254, single uninterrupted pass):
    **40/40 passed** (25 Packages A–J gameplay + 6 Skinned-Mesh Renderer + 3 Local
    Multiplayer Input + 6 Match Dev Tool acceptance; zero page/console/WebGL errors)
  - Production Chromium persistence & multiplayer suite (`tests/browser/*.spec.ts`):
    **15/15 passed** (13 S1–S3 saves/arenas/images + 2 ControlMapper/v3/v2
    multiplayer persistence tests; `dist/` restored clean)
  - Invariants verified: zero `@babylonjs/*` or `.csv` imports in `src/game/`,
    zero production callers of `grappleResources.ts`, zero edits to
    `data/reference/*`, `assets/environments/*`, `assets/animations/*`, `dist/`,
    or `node_modules/`. Physical-controller hardware smoke testing remains manual.

## 35. Wave 2: CHAR-02 normalized hit radii, M10 CPU AI, Match Director, DEV-06 blending, and ground drag — 2026-11-28

- **Delegated execution:** under Orca run `run_da755dfe1e65` on branch
  `chaotix610/coordinate-project-implementation`, three parallel Stage 1
  research/contract passes delivered:
  - [CPU-SPEC.md](CPU-SPEC.md) and [MATCH-DIRECTOR-SPEC.md](MATCH-DIRECTOR-SPEC.md)
    (`bbf1b9bd`, from `f16aefb3`)
  - [CHAR02-HIT-RADII-AUDIT.md](CHAR02-HIT-RADII-AUDIT.md) (`1360584e`, from `8a4ffd37`)
  - [continuity-and-mat-gaps-packet.md](../animations/continuity-and-mat-gaps-packet.md)
    with `analysis.json`, `proposed-catalog-manifest.json`, reproducible
    Blender 5.0.1 scripts, and 3 contact sheets (`ecabe340`, from `2730cb25`).
- **Approved user decisions (2026-11-28):** the user approved all recommended
  Stage 1 defaults (**CHAR-D1–D7**, **CPU-D1–D8**, **DIR-D1–D8**,
  **BLEND-D1–D9**, **MATREC-D1–D9**):
  - **CHAR-D1–D7:** explicit `{ rootScale: 0.01 }` (`COMBAT_MODEL_ROOT_SCALE`
    from `skeleton.ts`) normalizing all 23 roster rigs (`41.60 cm` pelvis, `5.00 cm`
    Neck, `17.25 cm` Austin vs. `18.75 cm` AKI Man head; Chyna `32.50 cm` to
    Cactus Jack `66.30 cm` pelvis) while preserving raw reads; shared
    `CombatModelResources` byte & normalized radius cache; per-wrestler
    `radii(w)` for strikes and all dives + per-slot `setHitRadii(index, radii)`;
    4 Austin Sandbox defaults (all 23 selectable) and strict Austin/AKI Man in
    Match Dev; deterministic pause-and-commit live model swaps (`stageModel` +
    synchronous `commitStagedModel`); `legacy/aki_man_2x.glb` excluded from
    runtime URL globs and kept strictly as test-only regression evidence;
    Front Kick `142/148 cm`, running `196`, forced `190` asymmetric Austin vs.
    AKI Man at `204 cm`, forced `188`, and dive `256/261/264` calibration tests;
    unchanged `96 cm` grab contact and `BODY_RADIUS`.
  - **CPU-D1–D8:** pad-only `ControlHooks` / `PadSource` multiplexer
    (`human(slot) | idle | cpu`) with frozen per-update writer layout, neutral
    first CPU sample, human release/center return, and unresolved `34`/`80`
    cancellation; domain-separated per-index PCG32 streams (`0x43505500n + index`)
    isolated from `match.rng` with opaque roster AI params untouched; public
    per-turn `CpuPerception` and complete capability certificates; Easy/Normal/Hard
    policy table (default **Normal**, session-only) enabled in Match Dev Tool and
    2-wrestler full Sandbox preview only after passing the full **M10-08**
    acceptance gate.
  - **DIR-D1–D8:** standard 1v1 singles ruleset (pinfall, submission, rope break,
    count-out enabled; KO off; unlimited time; in-ring falls required; directed
    immediate `74/75 → 48/49` release on kick-out, rope break, or rules-disabled
    release); `pre_bell` (`0` default in Match Dev, `30` optional) → `active` →
    `ending` → `finished`; 12-update referee approach + counts at eligible
    ordinals `30 / 60 / 90`; AKI-style shared count-out (`10` default, `20`
    optional, apron outside, double count-out draw); arbitration order: Named gap
    → Pinfall → Submission → KO → Count-out → Time limit; optional detached
    slot-`235` winner presentation (off by default in Match Dev); typed official
    HUD & audio lease cues.
  - **BLEND-D1–D9:** render-only offset decay over **N = 3 ticks (100 ms)**,
    linear, tick-clocked (`-65%` visible-seam median reduction from `13.46` to
    `4.13 cm` per 120 Hz sample); exact `0 µm` pelvis position and `0°` yaw with
    `pelvis: auto` upright tilt; triggers only on new `AnimationPlayer` (loop
    wraps excluded); every `commitPose(true)` snap and `> 90°` non-upright lying
    flip (`13540 → 12877`, `15023 → 12520`) drawn unchanged; hard resets on match
    reset, rig instantiation/hot-swap, or fallback; debug skeleton, hit bounds,
    and focus overlays drawn from gameplay truth `Body.pose`; lying posture flips
    and per-member paired rope push-out (`46.9 cm` T5 drift) routed as separate
    non-render investigations (`BLEND-D9`).
  - **MATREC-D1–D9:** adopt `groundDrag` (`12326–12355`, 24 entry/loop/let-go
    files at existing unidentified paths with narrow `shared_ground_drag_pair`
    schema exception and zero `raw` fields; 8 short variants unused), 4
    BVH-verified `hypothesis` placements (`27/27` grip, `0` core overlap),
    `UNVERIFIED` `mat-fallback` clocks `22 / 26 / 10`, one-shot loop chained via
    `AnimationPlayer.continueWith`, look-ahead rope stop & let-go-only-at-wrap
    returning to the `70/71` post-setup kneel; `submissionCrawl = () => false`
    (`UNVERIFIED` stand-in: escape mash advances timer without moving pair or
    raising a named gap); keep `selectGetUp = 79` with state `153` roll-away as
    an explicit gap; record `mat-source-packet.md` §7 errata (`MATREC-D9`).
- **Stage 2 implementation commits (disjoint parallel Batch 1 + Batch 2 + hookup):**
  - **Stage 2A CHAR-02 (`8e27c2cd`, from `ee36e12b`):** `skeleton.ts`,
    `hitRadii.ts` (`CombatModelResources`), `matchDevFixture.ts`, `assets.ts`,
    `turnbuckle.ts`, `CombatCharacterRig/Views`, `CombatDebugScene`,
    `MatchArenaScene`, `strikePreview`, `matchBootstrap`, `matchDevSnapshots`,
    `CombatSandbox.vue`, `MatchDevTool.vue`, and 16 unit/Chromium test files.
  - **Stage 2B Pure Engine Core (`ff836048`, from `e5a1aa1a`):**
    `src/game/combat/cpu/*` (7 modules), `src/game/combat/director/*` (5 modules),
    `rng.ts` (optional 63-bit stream selector), `Match.ts` (directed pre-bell &
    lifecycle hooks), `locomotion.ts` (`initializeStance`, navigation affordances),
    `grapples.ts`/`grappleRules.ts` (non-mutating lock-up projections), `mat.ts`
    (`GroundDragPlan` state machine, `groundSnapshot`, directed `pinAllowed` /
    `submissionAllowed` hooks), and `tests/combat/{cpuPolicy,matchDirector,mat}.test.ts`.
  - **Stage 2C Ground Drag Data (`768f4447`, from `2b5123f0`):** 24 entries in
    `data/animations/{animation-file-map,animations}.json` (`431 → 455` explicit
    map entries; `3,960 → 3,984` catalog entries), `shared_ground_drag_pair` in
    `animations.schema.json`, `groundDragFiles` + `matFallbacks` in
    `src/data/combat/animations.ts`, `groundDragPlayback` +
    `directedMatReleasePlayback` in `matPlayback.ts`, `mat-source-packet.md` §7
    errata, and catalog/animation/ground-drag data tests.
  - **Stage 2D Render Blending (`2a6d9701`, from `c0789da1`):** `BLEND-D1–D8`
    offset decay in `CombatCharacterRig.ts`, `CombatCharacterViews.ts`
    (gameplay-truth `Body.pose` overlays), `CombatDebugScene.ts`, and 11
    real-clip headless Babylon tests in `tests/renderer/renderBlend.test.ts`.
  - **Stage 2E Host/UI/Audio Integration & M10-08 Gate (`e8f3412d`, from `9025ac07`):**
    `strikeClips.ts` (`367 → 391` startup clips with `groundDragFiles`),
    `strikePreview.ts` (`groundDragPlayback`, `submissionCrawl = () => false`,
    Director Mat hooks), `matchBootstrap.ts` (opt-in `MatchDirector`),
    `matchWinnerPresentation.ts` (detached slot-`235`), `menuAudio.ts`
    (official Director bell/count/result cues on `AudioLease`), `MatchDevSession` /
    `MatchDevInput` / `MatchDevPause` / `MatchDevOutputs` / `MatchParticipantHud` /
    `MatchDevTool.vue` / `CombatSandbox.vue`, and `tests/combat/cpuIntegration.test.ts`
    (all **110** full 3600-update M10-08 replays + 240-update scenarios + 120-update
    6-way handoffs + real-clip `groundDrag` integration). The 3600-update soak
    surfaced and fixed two Batch 1 CPU-core edge cases in `cpu/{actions,perception}.ts`
    (`STATE.ROPE_LEAN` `23` / `STAGGERING` `53` corner-grab guard and live
    `b.joints` ground-opener margin guard).
  - **Post-Batch 2 Hookup (`86b24b57`):** wired `match.tick` forwarding,
    `blendTicks`/`setBlendTicks`/`resetBlend`, and detached `poseOverrides`
    blend isolation across `MatchArenaScene.ts`, `MatchDevTool.vue`, and
    `tests/renderer/matchArenaScene.test.ts`.
- **Integrated Validation on `gramma` (`86b24b57`):**
  - Static invariants: **passed** (zero `@babylonjs/*`, Vue, DOM, `.csv`, or
    `#data` imports in `src/game/`; zero production callers of
    `grappleResources.ts`; zero `legacy/aki_man_2x.glb` refs in `src/` or build;
    zero edits to `data/reference/*`, `assets/*`, `dist/`, or `node_modules/`).
  - `npm run typecheck`: **passed** (`vue-tsc --noEmit`, 0 errors)
  - `npm test -- --maxWorkers=2`: **902 passed (55 files)**
  - Temporary Vite production build (`/tmp/vpg-wave2-final-build`): **passed**
    (`3.86s`, tracked `dist/` untouched)
  - `npm run test:browser:combat` (Chromium 1254, single uninterrupted run):
    **43/43 passed** (`8.4m`, zero page/console/WebGL errors; Form L alignment
    `1.86e-7 m` – `5.62e-7 m`)
  - Production Chromium suite (`tests/browser/*.spec.ts` served from
    `/tmp/vpg-wave2-final-build`): **15/15 passed** (`1.2m`, `dist/` untouched).

## 36. Wave 3: Production Singles Mode, Multi-Stage Alignment, and Persistence S5-alpha — 2026-11-29

- **Scope:** implement playable **Production Singles Mode** (both `Multi Play →
  Exhibition` and new `Single Play → Single Match` entry points, shared
  pre-match setup across all 23 audited skinned wrestlers, full rules & device
  configuration, and lazy player-facing match runtime), **Multi-Stage Arena
  Alignment** across all 3 stages (`raw_is_war` `B2`, `royal_rumble` `B2-RR`,
  `monday_nitro` `B2-NITRO`, plus custom user arenas via leased `user-image:`
  URLs), and **Persistence S5-alpha** (Workspace v4 / Format v3 / `progress: 1`
  Exhibition W-L-D & bounded 50-match history with non-blocking `Retry Saving`,
  while authoring the full S4/S5 spec and deferring S4 CAW implementation until
  CAW UI is prioritized).
- **Stage 1 contracts & Blender packet (parallel, 2026-11-28):**
  - [PRODUCTION-SINGLES-CONTRACT.md](PRODUCTION-SINGLES-CONTRACT.md) (`d6609f76`,
    from `93b5d6e6`): audited all 23 top-level skinned GLBs (**574** distinct
    decoded startup clips, slot `235` verified across all 23, **529/529**
    ordered directed CPU capability certificates without crashes, Essa Rios vs.
    Andre retaining certified front release and five strong front picks), all 10
    bundled arenas, bundle-isolation baseline, and `MODE-D1`–`MODE-D10`.
  - [multi-stage-alignment-packet.md](../animations/multi-stage-alignment-packet.md)
    (`0fdbf2d2`, from `ba3f26ff`): Blender 5.0.1 + Babylon audit of all 10
    bundled + 9 user arenas (`0 m` RH/LH mirror error, invariant B2 ring groups
    & `MATCH_STEPS`, `royal_rumble` centred environment + stage-invariant
    `ceiling` group + `24.3 m` orbit cap, `monday_nitro` shared B2 wrapper for
    both `nitro_outer` and `arena_outer`, unchanged split lighting D),
    reproducible `analysis.json` + 10 scripts (`run_all.sh`), 5 contact sheets,
    and `STAGE-D1`–`STAGE-D8`.
  - [PERSISTENCE-S4-S5-SPEC.md](../settings/PERSISTENCE-S4-S5-SPEC.md)
    (`36e590de`, from `7ebafe91`): full S4 (Created Wrestlers) and S5
    (S5-alpha Exhibition progress + deferred Championship/Survival/unlockables)
    specification, empirically verifying `move-slots.json` `nm_categories` covers
    `8,733/8,733` reference stored slots and hard combat-engine bounds, with
    `SAVE-D1`–`SAVE-D9`.
- **Approved user decisions (2026-11-28):** all recommended defaults approved
  (**MODE-D1–D10**, **STAGE-D1–D8**, **SAVE-D1–D9**), including shared
  `stageWide` camera target `y = 2.0` across all 3 stages, immediate S5-alpha
  delivery in Wave 3 Stage 2 with S4 deferred to CAW UI, and compile-time
  `import.meta.env.DEV` gating of both `MatchDevTool` and `CombatSandbox` in
  `src/ui/App.vue`.
- **Stage 2 implementation commits (disjoint Batch 1 + Batch 2A UI + Batch 2B browser gates):**
  - **Stage 2A Persistence S5-alpha (`98911542`, from `5166e4b0`):** added
    `data/schemas/{progress-v1,unlockables-v1,save-v4,backup-v3}.schema.json`
    (keeping `DATABASE_VERSION = 2` and all frozen v1–v3 / backup v1–v2 schemas
    intact), pure `src/data/save/progress.ts` (`emptyProgress`, `applyMatchResult`,
    `validateProgress`, `validateUnlockables`, `validateMatchCompletionRequest`,
    `isMatchCommitEligible`), Workspace v4 / Format v3 (`components.progress = 1`
    split into `state/progress.json` + `state/unlockables.json`), ordered
    v1→v2→v3→v4 migrations, `saves.recordMatchResult(request)` idempotent by
    `runId` (excluding `CPU vs. CPU` & `Idle` per `SAVE-D6`), `SaveData.vue`
    Exhibition W-L-D summaries & delete/replace notices, `docs/settings/save-storage.md`,
    and `tests/save/progress.test.ts` (+18 save tests).
    *Future S4 `backup-v4` sizing note:* while current S5-alpha bundled records
    stay comfortably below `LIMITS.entryBytes = 64 KiB`, a future S4 save with
    200 long `caw_<uuid>` `wrestlerRecords` keys plus 50 40-char CAW matches can
    reach ~73–78 KiB; account for `entryBytes` (e.g. raising or splitting
    `recentMatches`) when Track B S4 `backup-v4` lands.
  - **Stage 2B Multi-Stage Presets, 23-Wrestler Roster & Preview (`a60f1ca7`, from `51ad336e`):**
    stage-keyed `B2` / `B2-RR` / `B2-NITRO` presets (`matchArenaPresets.ts`,
    Babylon-free with piece-validated `matchArenaPresetFor`, `supportsMatchArena`,
    `MATCH_STAGE_ENVIRONMENTS`, `MATCH_CEILING`), narrow `MatchArenaSceneInput`
    + `resolveTexture` / `strictSkins` / `verifyInitialPose` + stage-invariant
    `ceiling` group in `MatchArenaScene.ts`, `allowSkeletonFallback` in
    `CombatCharacterViews.ts`, 23-wrestler registry (`singlesRoster.ts`, all 529
    directed CPU capability certificates verified), shared cancelable
    `loadMatchResources` (`matchResources.ts`), lazy single-viewport
    `MatchRosterPreview.vue`, and `tests/{combat/singlesRoster,renderer/singlesArena}.test.ts`.
  - **Stage 2C Shared MatchSession (`82e6c4fd`, from `9074db7f`):** extracted
    Vue/DOM-independent generation-guarded 30 Hz `MatchSession` (`matchSession.ts`,
    `randomMatchSeed`, `MatchSelectionChangedError`, `MatchResultCommitEvent`
    once-per-`runId` observer), dual-CPU and mirror bootstrap (`matchBootstrap.ts`),
    structural `MatchParticipantHud.vue`, disabled-aware `useMenuForm` +
    `assignedDeviceValue`/`deviceOptions`/`selectDevice` (`menuForm.ts`), keeping
    `MatchDevTool` / `42n` fixture intact, plus `tests/combat/matchSession.test.ts`.
  - **Stage 2D Production Singles UI & S5-alpha Wiring (`033ae8f7`, from `7890efd2`):**
    `data/ui/main-menu.json` (`single_match` under `singlePlay`, updated
    Exhibition planned copy), `MainMenu.vue` (`open-singles(origin)`, focus &
    submenu restoration, planned Championship/Survival status), `App.vue` (lazy
    `MatchSetup` & `ProductionMatch` with load-failure recovery preserving draft,
    compile-time `import.meta.env.DEV` removal of both `CombatSandbox` and
    `MatchDevTool`), `singlesSetup.ts` & `MatchSetup.vue` (all 23 wrestlers,
    lazy preview, P1/P2 controllers + watch mode + live device assignment,
    visible bundled & active-save custom arenas omitting hidden Budokan/drafts,
    all 8 rule/start controls with `"Enable a finish rule or set a time limit."`
    guard), `ProductionMatch.vue` + `ProductionMatchPause.vue` +
    `ProductionMatchResult.vue` + `productionMatchView.ts` (per-attempt arena
    revalidation, acquire-before-release `ImageUrls` lease & `scene → models →
    lease` teardown, strict initial-pose verification, controller disconnect/rejoin,
    sanitized recovery, non-blocking S5-alpha commit & exact-`runId` **Retry
    Saving**), `tests/combat/{singlesSetup,productionMatchView}.test.ts`, and
    `tests/browser/images.spec.ts` updated for Workspace v4.
  - **Stage 2E Production Chromium/WebGL Acceptance Gates & Live Fixes (`fa853888`, from `dff7a92a`):**
    added `tests/browser/{singles-match,progress}.spec.ts` and `matchHelpers.ts`
    covering all 4 Production Singles journeys (Exhibition Edge vs. Chyna in
    Royal Rumble with Controller 2 & real count-out 20 finish + Rematch; Single
    Play mapped form traversal + Controller 2 disconnect/replug/rejoin; custom
    Monday Nitro arena with imported magenta canvas texture via `magentaShare`,
    edit & delete; sanitized asset-failure recovery, query-flag isolation, and
    zero dev/Babylon/GLB eager requests) plus all 3 S5-alpha persistence journeys
    (completed match reload survival & clean-profile `.vpg` backup/restore;
    injected write-failure non-blocking **Retry Saving** with zero
    double-counting; Pause→Exit abandon writing zero records & temporary-session
    persistence/export). Also fixed 3 real Chromium bugs discovered by the gate:
    `MatchRosterPreview.vue` + `rosterPreviewScene.ts` WebGL teardown,
    temporary-session banner overlap in `App.vue`, and custom arena deletion UI
    in `ArenaEditor.vue`.
- **Integrated Validation on `gramma` (`fa853888`):**
  - Static invariants: **passed** (zero `@babylonjs/*`, Vue, DOM, `.csv`,
    `#data`, or IndexedDB/save imports in `src/game/`; zero production callers
    of `grappleResources.ts`; zero `legacy/aki_man_2x.glb` refs in `src/`; zero
    edits to `data/reference/*`, `assets/*`, `dist/`, `node_modules/`, or
    `src/game/combat/*`).
  - `npm run typecheck`: **passed** (`vue-tsc --noEmit`, 0 errors)
  - `npm test -- --maxWorkers=2`: **1,052 passed (61 files)** (`89.96s`)
  - Temporary Vite production build & manifest audit (`/tmp/vpg-w3-final-audit`,
    `3.61s`, tracked `dist/` untouched): **0** `CombatSandbox` / `MatchDevTool`
    chunks emitted; **0** Babylon / `singlesRoster` / `matchSession` /
    `MatchArenaScene` / `MatchSetup` / `ProductionMatch` modules in the entry
    graph; initial entry JS **1,176,900 B** minified / **238,246 B** gzip (vs.
    `1,141,823` / `230,171` pre-Wave-3 baseline, reflecting S5-alpha startup
    validation plus ~5.9 KB / ~1.8 KB gzip routing glue).
  - Production Chromium suite (`tests/browser/*.spec.ts`, single uninterrupted
    run against `/tmp` build, Chromium 1254): **22/22 passed** (`221.09s`, zero
    retries/skips; all 15 existing S1–S3/multiplayer + 4 Production Singles +
    3 S5-alpha progress tests).
  - Development combat Chromium suite (`npm run test:browser:combat`, Chromium
    1254): **43/43 passed** (`523.22s`, zero retries/skips).

## 37. Wave 4 Stages 1A and 1B — 2026-11-29

The Wave 4 run resumed on `chaotix610/resume-w4-stage-1a`. The integration
uses the Wave 3 completion and creator asset import at `2f1f973d` as its base.

- **Stage 1A (`fcc0f46b`).** The Configuration Menus kit provides the shared
  Retropix font, arena backdrop, preview booth, bars, controller hints and
  spatial navigation. Arena Viewer, Arena Editor, Controls and Save Data use
  the kit with their existing `InputRouter` and save flows. The narrow-screen
  layout wraps breadcrumb titles and stacks binding labels over their values.
  [Configuration Menus](../ui/configuration-menus.md)
- **Stage 1B (`51563191`).** The creator lazily loads modular assets and
  compiles a GLB using the native 19-bone AKI bind pose. `CharacterStage`
  previews Form L animation. The moveset editor enumerates eligible base
  masters for assignable slots and resolves overrides against donor movesets.
  The Stage 1B browser audit covered 520 bundled looks and 1,654 edited
  combinations. Both test exports yielded 19 positive hit radii and at most
  0.235 µm joint error. Slot validation covered 8,580 playable donor
  assignments and excluded 153 inherited catalog gaps and 53 inherited
  sentinel entries from new overrides.
- **Integrated checks (`fcc0f46b`).** Typecheck and the temporary Vite build
  passed. The production build inlines the Retropix WOFF2 font and bundles
  the OTF and TTF fallbacks. Babylon stays lazy, and the production build
  excludes both dev launchers. Chromium loaded all four menus at 1280 × 900
  and 390 × 844 with the bundled font. Vitest passed all 1,077 tests in 65
  files with `--maxWorkers=2 --testTimeout=15000` after the existing rig audit
  hit the default five-second limit during concurrent browser checks. With
  one Vitest worker and the default timeout, all 52 focused creator, menu
  and rig tests passed.
  Chromium 1254 passed all 22 production tests with `VPG_BUILD_DIR`
  pointing to the temporary build served by Vite preview. The development
  combat gate passed all 43 Chromium tests.
- **Next.** Stage 1C supplies Workspace v5 and `.vpg` Format v4 wrestler
  persistence. Stage 2 can consume `CharacterStage` and the look and moveset
  modules in Character Editor and pass the canvas-free
  `compileModularCharacterGlb` output through `CombatModelResources` for
  roster preview and Production Singles. [S4 and S5 persistence specification](../settings/PERSISTENCE-S4-S5-SPEC.md)

## 38. Wave 4 Stage 1C wrestler persistence — 2026-11-29

Stage 1C (`d2c43455`) adds created wrestlers and bundled wrestler edits to
Workspace v5 and `.vpg` Format v4 under `wrestlers: 1`. IndexedDB stays at
database version 2. Checked-in v1–v4 workspace schemas and v1–v3 backup
schemas continue to validate their historical formats. Format v4 allows
256 files per archive and 128 KiB per JSON entry. [Storage contract](../settings/save-storage.md)

- **Write and read APIs.** Use `saveWrestler`, `deleteWrestler`,
  `saveBundledWrestlerEdit` and `revertBundledWrestlerEdit` on `saves`.
  `newWrestlerId`, `WRESTLER_LIMITS`, the record types and active-save listing
  and lookup functions are exported by the save runtime. `loadWrestlerTools()`
  loads the record validators, `createdWrestlerToProfile` and
  `resolveCreatedWrestlerMoveset` on demand.
- **Validation and matches.** The workspace schema checks record shape and
  bounds. Populated records trigger reference catalog validation at storage
  and archive boundaries. The moveset resolver starts from the repaired donor
  assignments and computes derived and continuation slots from the overrides.
  Deleting a wrestler preserves their Exhibition results. Save Data displays
  wrestler counts during restore and uses the archive limits from the save API.
- **Checks.** Typecheck, the temporary production build and the initial
  bundle audit passed. Vitest passed 1,092 tests in 66 files, including 99
  save tests. Chromium 1254 passed all 23 production tests, including restore,
  reload and re-export of both wrestler record types, and two development
  combat smoke tests. The archive tests exercised all 256 file positions and
  a progress payload larger than 64 KiB with 200 created-wrestler entries.
- **Stage 2.** Wire Character Editor and the Singles roster to the record
  APIs and creator core. A created wrestler’s combat profile includes the
  locomotion style for the match body setup. [Creator checkpoint](#37-wave-4-stages-1a-and-1b--2026-11-29)

## 39. Wave 4 Stage 1 independent review — 2026-11-29

Claude reviewed the integrated Stage 1A–1C branch at `b2976f8e`. The review
found no defects in the configuration menu navigation or the creator rig and
GLB export. It reproduced two persistence defects and identified a history
pruning gap. Commit `fd7fc086` addresses all three.

- The coordinator checks the total Format v4 file count when a mutation
  adds content. Existing records can be edited or removed at the limit.
- Startup, unrelated writes and export keep structurally valid local records
  accessible even when the combat catalog changes. Edits to wrestler records
  and backup restore still check the current catalog. Stage 2 must validate a
  wrestler before using that record in a match and surface any obsolete move
  for repair in Character Editor.
- Match result recording passes the active save’s created-wrestler IDs to
  the Exhibition record pruner, which removes deleted wrestlers first.

Typecheck, the temporary production build, 1,094 unit tests in 66 files
and 23 production Chromium tests passed. The wrestler browser test verified
that reloading and exporting a populated save makes no combat catalog request.

Claude’s follow-up confirmed those fixes and reproduced a draft race at the
backup limit. Commits `d2c6a4ab` and `e47e8083` keep a late arena draft pending
while other writes proceed. The draft retries once a file is freed. Deleting
or replacing its save discards that save’s pending draft. The regression test
covers all three paths as well as exporting the save while recovery is pending.
Claude checked the three cases and found no release blocker. Typecheck, the
temporary production build, 1,097 unit tests and 23 production Chromium tests
passed on the final candidate.

Stage 2 still needs to decide whether to expose the creator’s `default`
template as an edit target. The creator inventory includes it today.

## 40. Wave 5 Package K and BLEND-D9 — 2026-12-08

The Wave 5 integration branch is `chaotix610/w5-pkg-k-runtime`, based on
`6d934a0f`. Wave 4 Character Editor Stage 2 is on the separate
`chaotix610/coordinate-project-implementation` branch at `36cb30a9`, with a
23/23 production Chromium gate. `chaotix610/resume-w4-stage-1a` at
`a2a5019c` records the earlier Stage 1 review. Release integration is pending.

- Stage 1 delivered the BLEND-D9 continuity audit (`edb57a5c`), Package K
  contract and 23-wrestler roster audit (`b63b38c9`) and Blender 5.0.1 source
  evidence (`74257cf1)). [Continuity audit](BLEND-D9-CONTINUITY-TRIAGE.md) ·
  [Package K audit](PACKAGE-K-CONTRACT-AUDIT.md) ·
  [Blender packet and proposals](../animations/elevated-corner-whip-packet.md#6-user-decisions-required-before-stage-2-integration-pk-d1--pk-d12)
- Stages 2A–2C integrated catalog and selected-route preflight (`7bbba05d`),
  BLEND-D9-D1, D2 and D4–D6 (`337b659e`), and Package K simulation and CPU
  certificates (`69822d72`). Free same-surface pairs share boundary
  translations. Paired endings consume their authored turns at the atomic
  handoff. Immediate synthetic lying entries fit posture and yaw to the
  outgoing pose. Holds check current receiver contact before projection.
  [BLEND-D9 implementation tests](../../tests/combat/blendD9.test.ts) ·
  [Package K implementation tests](../../tests/combat/packageK.test.ts)
- The approved front break-off is immediate `48/48` at frame 0 with both
  wrestlers on the ring. The normal front whip plays
  `11991/11992 → 11983/11984 → 11839` and forces the receiver toward the opposite
  corner. A winning defender roll plays `11993/11994 → 48/48`.
  Front `12099/12100` and rear `12101/12102` play both climb halves for 80
  and 112 updates respectively before the move. The rear climb keeps its
  shared root origin. Chromium exercised
  Superplex `15600/15601` to `49/49` and Super Back Drop `15698/15699`,
  including its frame-1 `t9` swap to `15704/15705`, live `10/12092` perch and
  pad-driven `12089` climb-down to stance. [Package K browser evidence](../../tests/browser-combat/strike-counter.spec.ts)
- The existing browser cases now check the 399-clip Match Dev Tool fixture,
  the paired Headlock and Punch ending before its first get-up update, and
  the prone synthetic release from Sitting Reverse Armbar.
  [Fixture assertions](../../tests/browser-combat/match-dev-tool.spec.ts) ·
  [Existing combat regressions](../../tests/browser-combat/strike-counter.spec.ts)

**Chromium simulation and renderer measurements.** The replay uses real
virtual-pad input and the sandbox's simulation and renderer readback.

| Replay | Browser evidence |
|---|---|
| T3, `13540 → 12877` | Austin holds `13540` frame 72 at ticks 123–125. Tick 126 enters `49/12877` with code 20, the `−164.9°` authored turn, a **0.352°** world pelvis residual and **12.20 cm** maximum world joint step. |
| T5, `15020/15021 → 15022/15023` | Both bodies receive the same projected translation on the sampled counter updates. At tick 79 the Austin and Rock roots in X/Z are **(69.35645, 110.77122)** and **(106.15588, 160.31719) cm**. The terminal counter to hold seam is **7.17 / 2.94 cm** maximum joint motion, respectively. |
| T5 release | Rock contacts south rope ID 0. At tick 80 the hold reaches frame 1, reports `ropeBreak`, and releases into prone `49/12521` with code 47 and the same horizontal pelvis. The yaw adjustment is **−150.11°** with a **7.34°** residual and one paired effect. |
| WebGL | Both lying handoffs activate the existing render blend and keep the visual pelvis within **1 µm** of simulation interpolation. Maximum endpoint joint errors after decay were **0.294 µm** for T3 and **0.353 µm** for T5. Browser error collection and the WebGL context check were clean. |

[Real-input T3/T5 and renderer assertions](../../tests/browser-combat/skinned-renderer.spec.ts)

**Stage 2D validation (`88845790` on runtime `69822d72`).** Typecheck passed.
`npx vitest run --maxWorkers=2`
passed **1,155 tests in 69 files**, including all 110 full 3,600-update M10-08
replays and 529 directed Singles certificates. The development Chromium
suite passed **49/49** (the inherited 43 cases, with the former corner-gap
case replaced by the approved break-off and five additional Package K cases,
plus the new near-rope T5 case). The production Chromium suite passed **23/23**
against the fresh temporary-output Vite build, after the development process
finished. It includes all 22 Wave 3 cases and the inherited
wrestler-persistence case. The first production run passed 22/23 because its
dev-chunk assertion read the tracked build. The focused case passed with
`VPG_BUILD_DIR` pointing at the served build. A two-worker run passed 21/23
with two timing failures waiting for the Exhibition count-out callout.
An isolated unseeded run passed 22/23 and hit the same symptom in the
temporary-session case. The failing trace showed the CPU and Austin still
grappling in the ring. The browser fixture now uses seed 42 for those
openings and keeps real pad input, native run IDs and every count-out and
persistence assertion. All three progress cases passed three consecutive
repetitions (**9/9**) before the final single-worker run.
[Exhibition fixture](../../tests/browser/progress.spec.ts)

Both suites used Playwright **1.64.1**
and installed Chromium **158.0.8127.18** (revision 1254), selected via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` because revision 1248 was absent.

Vite **8.3.4** transformed **9,526 modules** and emitted **286 JavaScript
chunks**. The HTML entry's eight static chunks contain zero Babylon, combat
runtime or roster modules (**1,166,886 B** on disk and **226,745 B** gzip in
total). The shared input-word and button modules support menu bindings. The
build emitted zero sandbox or Match Dev Tool chunks.
There are zero production callers of `grappleResources.ts` and zero
`legacy/aki_man_2x.glb` runtime references. The `src/game` dependency scan
found zero Babylon, Vue, CSV, data-alias or persistence imports. Stage 2D
changed browser tests and documentation.
[Validation commands](../IMPLEMENTATION-PLAN.md#verification-and-status-reporting)

**Remaining work.** The rear-corner whip, mid-rope corner whip invocation and
style-4 flurry `15460/15461` (`t0=5`) remain gated. BLEND-D9-D3 pin kick-out
actor turns on `12270/12290` and the separate `12280` seam still require
source review. After keeping the regression gate green, combine the Wave 4
editor and Wave 5 combat candidates at release integration and run the
combined gate. The mode and source-evidence backlog follows.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 41. Wave 4 + Wave 5 release integration — 2026-12-09

Release integration combined the verified Wave 4 Stage 2 Character Editor and
playable custom-wrestler candidate (`36cb30a9` on
`chaotix610/coordinate-project-implementation`) with the verified Wave 5
Package K and BLEND-D9 combat candidate (`e52fcdac` on
`chaotix610/w5-pkg-k-runtime`, inheriting `main` `6d934a0f` and reviewed
Stage 1C save safeguards `fd7fc086`, `d2c6a4ab` and `e47e8083`) in a two-parent
merge commit `95fe2acb` on `chaotix610/w5-project-integration` (merge base
`2f1f973d`). Both parents and their historical checkpoints are preserved.

- **Save schemas, persistence and safeguards.** Kept exact Workspace v5 and
  `.vpg` Format v4 (`wrestlers: 1`, `progress: 1`, `controls: 2`) on-disk
  compatibility on IndexedDB `DATABASE_VERSION = 2`. Preserved Wave 4 Stage 2's
  lightweight `src/data/save/wrestlerSchema.ts` split and null-returning
  `userWrestlerById` / `bundledWrestlerEditById` APIs (`src/data/wrestlers.ts`)
  alongside all independently reviewed Stage 1C safeguards:
  `backupFileCount` 256-file capacity enforcement across mutations (`fd7fc086`),
  deferred recovery drafts at backup capacity (`d2c6a4ab`) settled/discarded on
  save removal or replacement (`e47e8083`), structural-only startup/export
  validation keeping saves with obsolete catalog overrides accessible while
  validating wrestler edits, backup restores and Production Singles selection
  against the current `movesetEditor` catalog, active-CAW priority during
  Exhibition history pruning, and lazy `loadWrestlerTools()`.
- **Configuration Menus, Character Editor and Save Data UI.** Preserved the
  active 19-bone AKI Character Editor, GLB compilation/export, created and
  edited wrestler persistence, Production Singles custom-wrestler selection and
  3D preview, Stage 1A narrow-viewport responsive fixes in `ControlMapper.vue`
  and `ConfigBreadcrumbHeader.vue`, `LIMITS`-driven backup restore copy, and
  Stage 2's custom wrestler list/deletion UI in `SaveData.vue`. Reconciled
  the restore-confirmation count phrasing in `src/ui/SaveData.vue`
  (`created wrestlers and ... bundled wrestler edits`) and narrowly aligned
  `tests/browser/wrestlers.spec.ts` to match while keeping
  `tests/browser/character-editor.spec.ts` unchanged.
- **Wave 5 combat & test reconciliation.** Auto-merged all Wave 5 Package K and
  BLEND-D9 runtime, catalog, CPU, and combat browser-test files unchanged from
  `e52fcdac`. Merged `tests/save/{archive,images,progress,wrestlers}.test.ts`
  to retain both Wave 4 Stage 2 tests (validation, reactivity, v1–v4 migration,
  live IDB v4→v5 upgrade, light/giant combat conversion) and all reviewed
  Stage 1C safeguard tests (Format v3 restore, obsolete-override workspace
  usability, 256-file mutation caps, deferred draft races, active-CAW history
  pruning).

**Combined verification (`95fe2acb`).**

- **Static invariants:** zero `@babylonjs/*`, Vue, DOM, `.csv`, `#data`, or
  IndexedDB/save imports in `src/game/combat/`; zero production callers of
  `src/data/combat/grappleResources.ts`; zero `legacy/aki_man_2x.glb` runtime
  references in `src/` or build outputs; zero edits to `data/reference/*`,
  `assets/*`, tracked `dist/`, or tracked `node_modules/`.
- **Typecheck & unit suite:** `npm run typecheck` (`vue-tsc --noEmit`) passed
  with 0 errors. `npx vitest run --maxWorkers=2` passed **1,199/1,199 tests
  across 70 files** (`109.75s`, including 146/146 save tests, 110 full
  3,600-update M10-08 replays, and 529 directed Singles certificates). Tracked
  Vitest caches in `node_modules/` were restored clean afterward.
- **Temporary production build & entry-graph audit:** Vite **8.3.4**
  (`npx vite build --outDir /tmp/vpg-w5-release-build --emptyOutDir --manifest`)
  built in `3.28s`, transforming **9,537 modules** into **292 JavaScript
  chunks**, leaving tracked `dist/` untouched. The HTML entry's **6 static
  chunks** total **1,172,216 B** on disk (**228,248 B** gzip) with **0**
  Babylon, combat runtime, roster, creator, or wrestler-catalog modules in the
  static entry graph, **0** `CombatSandbox` or `MatchDevTool` dev chunks, and
  **0** `legacy/aki_man_2x.glb` references.
- **Production Chromium/WebGL suite:** **24/24 passed** (`4.5m`, zero
  retries/skips, Playwright 1.64.1, Chromium **158.0.8127.18** rev 1254 via
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), served from `/tmp/vpg-w5-release-build`
  via Vite preview on port 4179 (avoiding an existing Vite preview process on
  port 4173) with `VPG_BUILD_DIR=/tmp/vpg-w5-release-build`. Covers all 22
  Wave 3 journeys plus `tests/browser/character-editor.spec.ts` (19-bone AKI
  Character Editor → GLB export → 30-pt stat cap → custom moveset → Production
  Singles match → reload & `.vpg` backup restore) and
  `tests/browser/wrestlers.spec.ts` (created & bundled-edit restore, reload
  with zero combat-catalog network requests, and re-export).
- **Development combat Chromium/WebGL suite:** `npm run test:browser:combat`
  passed **49/49** (`9.0m`, zero retries/skips, Playwright 1.64.1, Chromium
  158.0.8127.18 rev 1254), retaining all 49 Wave 5 Package K, BLEND-D9,
  Packages A–J, Skinned-Mesh Renderer, Match Dev Tool and Local Multiplayer
  real-input checks.

`chaotix610/coordinate-project-implementation` fast-forwarded to verified
checkpoint `6c8484e5` on 2026-12-09.

**Next.** Keep the combined 1,199-unit / 24-production / 49-combat gate green,
and specify Championship / Survival Modes, Full S5 & Multi-Man Rules. The
remaining source-evidence slices and stage assets follow.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 42. BLEND-D9-D3 pin kick-out turns and timed mat release rebase — 2026-12-12

Branch `chaotix610/Coordination-of-Continued-Combat-System-Implementation`,
based on `330a84e8`. Claude Opus 5.5 produced the Blender 5.0.1 and runtime
evidence packet (`542283a3`). A Codex gpt-6.2-sol worker, the single `src/`
writer, integrated it (`fb6184d8`).
[Packet](../animations/pin-kickout-turn-packet.md) ·
[D9-D3 triage](BLEND-D9-CONTINUITY-TRIAGE.md#5-decisions-for-stage-2)

- **Evidence.** A read-only probe drives the real `StrikePreview` and `Match`
  pin flow on all four approaches at four headings, through kick-out, rope
  break and a rollover control (64 cases). It measures every seam from the last
  committed release tick, and Blender renders and BVH-checks both bodies.
  `12270` (`+139.92188°`) and `12290` (`−137.64157°`) are confirmed: after a
  pelvis rebase, the whole-body best fits are `+139.47°` and `−138.10°`.
  `12280` correctly ends face-down in `12521` and needs `−20.39025°` (0.13°
  pelvis residual). The packet also found that every timed `68/69` release
  teleported the pinner. His pelvis jumped 26–182 cm because
  `Mat.advanceRelease` installed recovery (49) or stance (48) at the body
  origin of the shared-origin pin clip without a pelvis rebase. Rollover
  `54/55` does not have this problem.
- **User decisions (2026-12-12).** D3-a: keep the `12270`/`12290` turns. D3-b:
  record `12280` at `−20.39025°`. D3-c: rebase both members' world pelvis in
  timed mat releases.
- **Integration (`fb6184d8`).** `src/data/combat/animations.ts` adds the
  `12280` turn and cites the packet in all three `UNVERIFIED` notes. For `68/69`
  covers only, `Mat.advanceRelease` captures each member's last committed
  world pelvis (`Body.pose[0]`, live `Body.pelvis` only before any committed
  pose) before `applyEnding`. After `Match.release` installs the destination
  players, it calls `rebasePelvis`, resets the previous transform and calls
  `commitPose(true)`. The committed pose is used deliberately, unlike the live
  pelvis in `Grapples.finishRelease`. The final release advance's root motion
  is never drawn, and the live pelvis missed the 0.5 cm limit by 1.00–1.50 cm
  on rope break. Tests: `animations.test.ts` adds the `12280 → 12521` case.
  `strikeClips.test.ts` runs every cover at headings 0/90/180/275 and asserts,
  for both members, a pelvis X/Z seam ≤ 0.5 cm, plus an actor max joint step
  ≤ 15 cm (≤ 12 cm for `12280`).
- **After-check.** The 64-case packet probe shows actor and receiver pelvis
  seams of **0.00 cm** on every kick-out and rope break. Actor max joint steps
  are **11.21 / 13.62 / 11.39 / 11.64 cm** for kick-out and
  **9.24 / 9.87 / 9.85 / 9.30 cm** for rope break (A1–A4). Over the following
  eight ticks there were no new wall contacts or push-outs. Four first-tick
  east-rope contacts disappeared, and the A1 275° push-out correction fell from
  41.96 cm to 5.52 cm. The packet outputs stay the pre-fix record.

**Verification (`fb6184d8`).**

- Static invariants passed: no Babylon/Vue/DOM/CSV/`#data`/persistence imports
  in `src/game/`, zero production callers of `grappleResources.ts`, zero
  `legacy/aki_man_2x.glb` runtime references, tracked `dist/` untouched, and no
  `__pycache__`.
- `npm run typecheck`: 0 errors (`13.46s`). Focused mat, animation, strike-clip,
  BLEND-D9 and Director tests: **139/139 in 5 files**.
- `npx vitest run --maxWorkers=2`: **1,212/1,212 tests in 70 files**
  (`175.33s`), including 110 M10-08 replays and 529 directed Singles
  certificates.
- `npx vite build --outDir /tmp/vpg-d9d3-build --emptyOutDir`: Vite 8.3.4,
  `4.57s`, 9,558 modules, 292 JS chunks (existing large-chunk warning).
- Development combat Chromium/WebGL: **49/49** (`12.9m`). Production
  Chromium/WebGL: **24/24** (`7.5m`), served from `/tmp/vpg-d9d3-build` with
  `VPG_BUILD_DIR`. Zero retries or skips. Chromium rev 1254 via
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

**Next.** Keep the 1,212-unit / 24-production / 49-combat gate green. The
remaining evidence slices are the rear-corner whip and the style-4 flurry
`t0=5` contract. The rollover actor's upright snap into `12519` (head and hands
rise 48–71 cm, pelvis within 3 cm) is recorded in the packet §6 as a separate
posture question.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 43. Back-hold options and BH-D2 lock-up option eligibility — 2026-12-12

Branch `chaotix610/Coordination-of-Continued-Combat-System-Implementation`.
Claude Opus 5.5 produced the evidence (`a62cb485`, `b732870b`). A Codex
gpt-6.2-sol Orca worker in child worktree `bh-d2-lockup-options` integrated
BH-D2 (`d7ddfd6d`), merged as `f80d18cf`.
[Back-hold packet](../animations/back-hold-run-option-packet.md) ·
[Rope throw packet](../animations/rope-throw-roll-in-packet.md)

- **Identity.** No whip from behind exists. `C-Down` from any back hold is the
  back-hold Run option `127/128` (`nm-player-states.csv`, MOVEMENT §3.5). The
  user confirmed from game knowledge that it restrains the opponent so a
  partner can attack. The user also confirmed that back `C-Up` (`129/130`) is a
  shoulder carry for a partner's aerial move. Both are multi-man features. A
  scan of all 5,789 GLBs found no walking or restraint back-hold clip. The
  unreviewed lock-up family `11929–11950` classifies as back-hold turn-outs,
  front-lock-up spins, a pick-up from the mat, and a front crouched tie-up
  chain into the style-4 flurry moves `15456–15459`.
- **Production defect found.** Five ordinary lock-up buttons (front
  `C-Up`/`C-Right`, back `C-Down`/`C-Up`/`C-Right`), plus back-corner and
  rope-lean `C-Down`, raised "Missing lock-up option". Production Singles
  turns that into "Match interrupted" (MODE-D9). Humans can reach them with
  the default mappings; the CPU never did.
- **User decision BH-D2.** Every option without an implemented route is
  ineligible in every session. `127/128` and `129/130` move to the multi-man
  rules.
- **Integration (`d7ddfd6d`).** `lockupOptionAvailable(hold, button,
  hasCornerAnchor)` in `src/game/combat/grappleRules.ts` is the single
  predicate for `projectLockupPick`/`lockupPick`, `PositionPairs.lockupOption`
  and the CPU certificates and legal actions. `C-Up`/`C-Right` fall through to
  A/B, and the defensive Grapples gap remains. A 20-case matrix checks:
  - ordinary front `C-Down` (`11981/11982`) and `L` (`12074/12075`), and the
    anchored front-corner `C-Down` (`11991/11992`, resisted `11993/11994`), stay
    available;
  - every other button in back, rope-lean and back-corner holds is ignored,
    with `81/82` kept, no gap and one pick tick elapsed;
  - front `C-Up`+A, front `C-Right`+B and back `C-Down`+A pick slots 1, 5 and
    73.

  The CPU keeps its certified whips, and the M10-08 traces are identical.
- **Front `C-Up` (user-described).** With the D-pad toward nearby ropes, front
  `C-Up` throws the defender out of the ring; from the floor, with the D-pad
  toward the ring, it rolls them back in. The rope packet (`9e0b849a`,
  `6e0ca45f`) identifies `11995/11996` (throw-out) and `11997/11998`
  (roll-in). Both throw the receiver behind the thrower, so the thrower stands
  with his back to the boundary. The user approved RT-D2: back to the boundary,
  the D-pad toward it, and anchoring at 0.50 m inside the rope line or 0.65 m
  outside the skirt. RT-D4: mid-ring front `C-Up` does nothing. Integration
  was sent to the same worker as a follow-up.

**Verification (`d7ddfd6d`).** Typecheck had 0 errors. Focused Vitest passed
266/266 in 7 files. The full suite passed **1,236/1,236 in 70 files**
(`201.37s`, including 110 identical-trace M10-08 replays and 529 directed
Singles certificates). The temporary-output Vite 8.3.4 build produced 9,558
modules and 292 JS chunks with tracked `dist/` untouched. Chromium rev 1254
passed **49/49** development combat and **24/24** production cases (from
`/tmp/vpg-bhd2-build` via `VPG_BUILD_DIR`) with zero retries or skips. The
static audit (412 imports in 62 `src/game` files) was clean. On merge
`f80d18cf`, typecheck and 153 focused tests passed again.

**Next.** Integrate front `C-Up` (RT-D1..D5), then review the style-4 flurry
`t0=5` evidence and the mid-rope whip launch.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 44. Front C-Up rope throw-out and roll-in, and floor lock-up scoping — 2026-12-13

Branch `chaotix610/Coordination-of-Continued-Combat-System-Implementation`.
[Rope packet](../animations/rope-throw-roll-in-packet.md) ·
[Floor packet](../animations/floor-lockup-packet.md)

- **Integration.** The Codex gpt-6.2-sol worker committed `b2977934` (RT) and
  `93e6552e` (fix), merged as `77733c01`.
  - **Eligibility.** Front `C-Up` is eligible when a rope side (throw-out) or
    the skirt (roll-in) lies behind the attacker within ±45°, the D-pad points
    toward it, and the attacker's pelvis is 0.30–0.60 m inside the rope line
    or 0.40–0.90 m outside the skirt. A lateral guard of ±200 cm is marked
    `UNVERIFIED`. The check lives in the shared `lockupOptionAvailable` and
    `PositionPairs.ropeThrowWall`.
  - **Anchoring and playback.** The pair is anchored perpendicular to that
    side, at 0.50 m inside the rope line or 0.65 m outside the skirt. It plays
    `11995/11996` or `11997/11998` inside a non-picking `81/82` option step:
    no picks, timers or reversal rolls, and no RNG draws.
  - **Endings.** The actor ends in `48` turned 180°. The receiver ends in `49`
    on `12520`, turned −100° on the floor (throw-out) or −71° in the ring
    (roll-in). Both carry their committed world pelvis across the handoff.
    The receiver's landing takes the ordinary single type-7 lying-entry roll
    (`93e6552e` removed an unrequested bypass).
  - **Data and CPU.** `11995–11998` are mapped with placement `likely`. The CPU
    never advertises `C-Up`.
  - **Reachability.** The roll-in is exercised through staged floor holds and
    becomes reachable once floor lock-ups exist.
- **Measured.** Seams are 0.000 cm at all four sides, the next-update wall
  settle is at most 4 cm (scoped cap), the throw-out landing starts the
  directed count-out, and the 110 M10-08 traces are hash-identical to
  `f80d18cf`.
- **Verification.**
  - Worker: typecheck 0 errors; **1,270/1,270 Vitest in 70 files**, including
    529 Singles certificates and again after the fix; temporary Vite build;
    **51/51** development combat Chromium. Its three full production runs (each
    under concurrent load) timed out once each in `leaveRing`'s count-out wait.
  - Coordinator, sequentially on the merged tree: **24/24 production** (5.4m,
    `/tmp/vpg-coord-rt-build`) against a **24/24** pre-RT baseline (5.7m), and
    **51/51 development combat** (9.3m). The failure screenshot shows the CPU
    catching P1 in a lock-up before the ropes. That is a load-sensitive race in
    the test, not an RT regression.
- **Floor lock-ups.** The user chose full floor lock-ups.
  - **Defect.** `floor-lockup-packet` shows that any floor-to-floor grab enters
    `134/135` with no kind and ends Production Singles matches ("Missing shared
    ringside grapple kind selector").
  - **Source and data facts.**
    - Slot 287, the outside substitute, is assigned in all 256 movesets.
    - Every lock-up table move keeps the location (code 0).
    - 104/12,484 assignments carry the `0x1800` carry flag.
    - The `134/135` kinds are ringside moves, not lock-up entries.
    - Lock-up move reach has a 1.62 m median against the 2.5 m aisle.
  - **Approval.** The user approved FL-D1..D6 as recommended:
    - floor-to-floor grabs enter the ordinary lock-up on the floor;
    - whips and the roll-in work there, with other unbuilt options ignored;
    - slot 287 substitutes for carry-flag moves;
    - the existing pair wall push applies;
    - floor-to-ring grabs miss until their selector is traced;
    - the CPU joins later.

**Next.** Integrate floor lock-ups, then the style-4 flurry `t0=5` evidence and
the mid-rope whip launch.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 45. Floor lock-ups, flurry code 5, and the transition, surface and state-map specs — 2026-12-13

Branch `chaotix610/Coordination-of-Continued-Combat-System-Implementation`.

- **Floor lock-ups (FL-D1..D6), `21047e28`, merged as `b1b0136e`.**
  - **Entry.** Same-floor grabs use the ordinary front/back `81/82` flows
    (`UNVERIFIED` FL-D1). Untraced floor-origin grabs now miss instead of
    stopping on "Missing shared ringside grapple kind selector".
  - **Options.** The shared `lockupOptionAvailable` covers floor `C-Down`
    (world-space diagonals, existing state-21 crash) and the `C-Up` roll-in,
    which is now reachable.
  - **Slot 287** substitutes for floor `0x1800` moves, with variant 288
    verified.
  - **Director.** Its existing count-out and outside-pin release rules apply.
  - **CPU.** It still never starts floor grabs.
  - **Walls.** Long moves are fitted by the shared solver. The worst case,
    Bulldog at the barricade, had a 38.4 cm peak correction and 5.8 cm
    residual.
  - **Gate.** 1,292/1,292 Vitest; M10-08 hashes identical; **53/53**
    development and **24/24** production Chromium, run sequentially.
- **Flurry rev 2/4 (FX-D1), `3ba507ea`, merged as `ea1e431f`.**
  - Location code 5 maps to ring for record 639 only, in
    `src/data/combat/timing.ts` (`UNVERIFIED`; the raw bytes are kept).
  - The `48/24` endings and the receiver's corner anchor are verified at all
    four corners. Host preflight now certifies the style-4 routes.
  - **Gate.** 529 certificates and 110 replay hashes identical;
    **1,299/1,299 Vitest in 70 files**; 53/53 development and 24/24 production
    Chromium. The worker also updated two `HANDOFF.md` lines to drop the
    flurry gap.
- **User design direction (2026-12-13).**
  - Floor lock-ups behave exactly like ring lock-ups.
  - Inside the ring, only the ropes and corners differ, and diagonal runs and
    whips head straight for the corner.
  - Every surface needs a whip-collision type.
  - Wrestlers in a transition must not be attackable.
  - The engine needs a state diagram.
- **[Transition protection audit](TRANSITION-PROTECTION-AUDIT.md).**
  - Dives have no state filter.
  - Strikes and grabs reach the rope/corner exit clips; grabs reach the stun
    recovery step.
  - The user approved TP-D1/TP-D3 and chose to protect the rope and corner
    impact too (TP-D2).
  - During integration, the authored parry 180 → Punch 188 link keeps its
    recipient in the attackable waiting step until the linked contact window
    ends (approved by the coordinator).
- **[Surface collision spec](SURFACE-COLLISION-SPEC.md) and
  [packet](../animations/surface-collision-packet.md).** The user approved
  SC-D1..D4:
  - **Turnbuckle:** `12055` hands off to the front `24` loop `12056`
    (15.2 cm yaw-anchored seam) instead of standing.
  - **Ringside fixtures:** the rope-lean set `12147 → 12148 → 12149`.
  - **Brick walls:** `12005`, then the type-3 roll: `12003 → 50` or
    `12603 → 49` face up. `12929` (falls forward into the wall) and `12662` (a
    backward somersault) are rejected.
  - **Data:** a `collision` field on every surface, with all ringside pieces
    defaulting to `fixture`.
- **[State map](state-diagram.html).** Generated from the live registry (79
  leaves in 22 groups), `nm-player-states.csv` (206 states) and the blueprint
  pair list. It has 735 documented links and 27 pairs. Rebuild with
  `docs/combat/state-diagram/run_all.sh`.

**Next.** Merge and verify TP, then SC. Then the mid-rope whip launch and the
`11945–11950` tie-up chain evidence.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 46. Transition protection integrated — 2026-12-13

`6ecf962a` (merged `1f56d39f`).
[Audit](TRANSITION-PROTECTION-AUDIT.md) ·
[Integration report](transition-protection/integration-report.md)

- **Predicate.** `inTransition(w)` in `src/game/combat/transitions.ts` is
  shared by:
  - strike contact, grab contacts and revalidation;
  - mat attack entry;
  - turnbuckle and apron dives, which also re-check before contact;
  - apron strikes;
  - CPU target facts and legal actions.
- **Protected:** `79`, `153`, `48`, `52`, `110`, `111`, `155`, `112`; climb `10`
  except the perch step; step 1 of `50/51`; the `23`/`24` entry and exit clips
  (`12147`/`12149`; `12052`, non-looping `12057`, `12058`/`12059`).
- **Attackable:** the dazed loops, re-hits, hit reactions `45`/`53`, and lying
  `49`.
- **Parry 180 → Punch 188.** The authored link holds its committed recipient
  in the waiting step (two extra updates past timer expiry in the real-clip
  fixture; contact at frame 17). A forced miss releases into protected step 1.
- **Determinism.** No new RNG draws. All 529 Singles certificates are
  byte-identical. All 110 M10-08 traces changed and pass deterministic reruns.
  The first differences across the 55 matchups:

  | First difference | Matchups |
  |---|---:|
  | get-up | 50 |
  | doubled-over recovery | 3 |
  | rope impact | 1 |
  | stance recovery | 1 |

  One new legitimate CPU count-out happens at update 2,453 (seed
  2^64 − 1, Normal vs the scripted human).
- **Gate.** Focused 505/505; **1,338/1,338 Vitest in 70 files**; temporary
  Vite build; **54/54 development** and **24/24 production** Chromium,
  sequential; static audit clean. The coordinator re-ran typecheck and 190
  focused tests on the merge.
- The whip-to-corner follow-up comes with the surface collision slice
  (SC-D2).

**Next.** Integrate surface collision types (SC-D1..D4).
[Next work in order](../HANDOFF.md#next-work-in-order)

## 47. Surface collision types integrated — 2026-12-13

Worker commit `c1dc7871` (merged `f607141a`).
[Spec](SURFACE-COLLISION-SPEC.md) ·
[Packet](../animations/surface-collision-packet.md)

- **Turnbuckle (SC-D2).** A forced (whipped) arrival plays the stop-and-turn
  `12055` (state `25`). It then enters front `24` directly in the dazed loop
  `12056` at the corner anchor, so the defender is attackable at once under
  TP. A whip-corner counter that wins still clears the forced bit and returns
  to stance.
- **Fixture.**
  - Barricades, steps, skirt, posts and the announce-table box default to
    `fixture`.
  - A whipped floor runner reaching one snaps yaw so his back faces it and
    plays the rope-lean set `12147 → 12148 → 12149` through state `23`.
  - A per-sample plane constraint keeps the body out of the fixture.
  - The over-the-top rope-lean branch is disabled for fixtures.
- **Brick.**
  - Face-first `12005` with the Package J clearance.
  - Success `12003 → 50`, failure `12603 → 49`. Brick posts trigger at
    100 cm.
  - The first integration reused the reversal-press and Spirit counter roll.
    The user then chose an automatic health roll (SC-D3b,
    `health / maxHealth`), queued to the worker.
- **Data (SC-D4).**
  - Walls carry `collision` and corners `turnbuckle`.
  - Arenas and the save schema accept an optional `collision` map that
    overrides `skirt`, `posts`, `steps`, `barricade` or `announceTable` to
    `fixture` or `brick`, defaulting to `fixture`.
  - No save-format version bump; older saves load unchanged.
- **Verification (coordinator, on the merged tree).** Typecheck clean;
  **1,344/1,344 Vitest in 70 files**; temporary Vite build; **54/54
  development** and **24/24 production** Chromium, run sequentially with zero
  retries. The worker stopped at its Codex usage limit during its own gate;
  Orca resumes it at 19:19 UTC with a queued note.

**Follow-up evidence (same day).**
- **Mid-rope whip (MR-D1)**, user-approved and queued
  ([packet](../animations/mid-rope-whip-packet.md)). The corner whip chain
  launches straight across from a rope lean; a far-corner diagonal rotates
  the pair by at most 45°.
- **Correction to §44.** The `11945–11950` chain feeds `15456–15459`. Those
  are the Test of Strength moves (records 735/736, category 30, slot 153
  "Not Played"), not the style-4 flurry. No Mercy never plays them, so the
  item closes as unused content
  ([packet](../animations/test-of-strength-packet.md)).

**Next.** SC-D3b, then MR-D1.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 48. Brick health roll, mid-rope whip and the Test of Strength spec — 2026-12-13

- **SC-D3b, `e4549bb8`, merged as `02295031`.**
  - **Rule:** state `21` takes one match-RNG sample per brick impact. The
    wrestler stays up dazed (`12003 → 50`) when the sample is below
    `health / maxHealth`, otherwise he falls (`12603 → 49`).
  - **Removed:** the reversal-press and Spirit counter.
  - **Scope:** every state-21 entry is now a brick impact.
  - **Gate:** 1,345/1,345 Vitest; 54/54 development and 24/24 production
    Chromium; replays and certificates identical.
- **MR-D1, `405cd336`, merged as `05a8a56b`**
  ([packet](../animations/mid-rope-whip-packet.md)).
  - **Detection:** a front rope-lean hold records the rope at the receiver's
    back (`Engagement.ropeLeanSide`), and `lockupOptionAvailable` accepts
    `C-Down` with that rope anchor.
  - **Clips:** the corner whip chain plays unchanged.
  - **Direction:**
    - A D-pad diagonal whose inward component is positive targets the far
      corner in that quadrant, with a turn of at most 45°.
    - Every other input goes straight across, along the rope's inward
      normal.
  - **Rope flex:** a shared per-sample correction limits it to 17 cm, the
    packet's 45° bound.
  - **Resisted path:** unchanged (`11993/11994 → 48/48`).
  - **CPU:** policy stays corner-only.
  - **Gate:** 1,356/1,356 Vitest; 55/55 development (new real-input case) and
    24/24 production Chromium; replays and certificates identical.
- **Test of Strength, [spec](TEST-OF-STRENGTH-SPEC.md) approved (TS-D1..D6).**
  - **Origin:** a new VPG feature built from the unused No Mercy content
    ([packet](../animations/test-of-strength-packet.md)).
  - **Entry and struggle:** front `C-Right` starts it, then both wrestlers
    mash; the push grows with health, and 60 points wins.
  - **Stalemate:** after 5 s the exchange plays and the leader wins.
  - **Finish:** the winner's last button picks Footwork (A/L/R) or Salto (B).
  - **Defender win:** roles swap.
  - **CPU:** never starts one yet.
  - **Status:** queued to the worker.

**Next.** Integrate TS, then rebuild the state map. The HANDOFF item-3 gaps
follow: handling states, apron grapple kinds, post crash `22`, lock-up spins.
[Next work in order](../HANDOFF.md#next-work-in-order)

## 49. Test of Strength integrated and the live state-map flags — 2026-12-13

Worker commit `2cc16abd` (merged `178353de`).
[Spec](TEST-OF-STRENGTH-SPEC.md) ·
[Packet](../animations/test-of-strength-packet.md)

- **Catalog.** The six `11945–11950` clips gain catalog entries (the
  `unidentified/unnamed` count goes from 30 to 36) with names and pairs.
  The targets get the front fit `[−0.007, 0, 0.728] m / −178.1°`
  (`likely`). The schema requires placements on the finish targets.
- **Engine.** `src/game/combat/testOfStrength.ts` registers six VPG-only
  states under `Engaged.LockUp`:

  | Phase | Actor / receiver | Clip pair |
  |---|---|---|
  | Entry | `1000/1001` | `11945/11946` |
  | Struggle | `1002/1003` | `11947/11948` |
  | Exchange | `1004/1005` | `11949/11950` |

  - **Entry:** front `C-Right` through `lockupOptionAvailable` and
    `projectLockupPick`.
  - **Struggle:**
    - Presses go through a new shared `acceptedMashButton` (A, B, L, R order;
      3-update spacing), which pins and submissions now also use, with
      identical results.
    - Each press pushes `4 + 4 × health / maxHealth`; 60 wins.
    - Clip changes keep the pair's pelvis midpoint.
  - **Stalemate:** at 150 updates the leader (the initiator on a tie) plays
    the exchange actor and wins.
  - **Finish:**
    - The finishes are ordinary paired moves of records 736 and 735
      (`slot 153`), with no reversal roll.
    - The winner's last button picks: B gives the Salto, anything else
      Footwork.
    - They blend in from the contest pose (`blendEntry`). The Salto's actor
      ends lying.
  - **Protection:** the entry and exchange are transitions.
- **Production.** The ten clips are staged on first use, the same way as the
  rope throw; a missing clip stops with "Missing lock-up Test of Strength
  animation". A HUD meter shows the struggle in development and production.
- **CPU (TS-D5).** In a struggle the CPU mashes A at its existing cadence; it
  has no certified entry action. Replays and certificates are identical.
- **Gate.** 1,373/1,373 Vitest in 71 files; 56/56 development (new real-input
  case) and 24/24 production Chromium.
- **State map.** `registry.probe.ts` now evaluates the live `inTransition`
  on stub wrestlers (steps 0–7), replacing the static list in `build.py`;
  that list lacked `21` and `25` after SC.
  - States 23/24 keep a clip-dependent label.
  - Registered states with no reference row must appear in `VPG_STATES`
    (spec and links), or the build fails.
  - Rebuilt page: 212 states (85 implemented), 749 links, 30 pairs.

**Next.** The HANDOFF item-3 gaps: handling states (`58/59`, `60/61`,
`89/90`), apron grapple kinds `2/4/6`, post crash `22` and lock-up spins
(kinds `5/6/13`).
[Next work in order](../HANDOFF.md#next-work-in-order)

## 50. Item-3 combat slices integrated: apron grapple 3/4, post crash 22, lock-up spins & dazed spin 151/152, and handling carries 89/90 — 2026-12-14

All four Item-3 evidence slices produced under Orca Run `run_d3ff291b959c` were approved by the user (`2026-12-14`, recommended choices across `AG-D1..D6`, `PC-D1..D6` Option A, `SP-D1..D7`, and `HS-D1..D14`), reviewed, and merged sequentially onto `main` (`4d45596c` baseline). Pre-integration contract audit: [ITEM3-CONTRACT-AUDIT.md](ITEM3-CONTRACT-AUDIT.md) (`761b9115`, merged `696d12d9`).

- **Task 1 — Apron grapple selectors (`AG-D1..D6`) & Post crash `22` (`PC-D1..D6` Option A):** commit `0ce8a9b6` (Codex gpt-6.2-sol, merged `53e26ec7`).
  [Decisions](APRON-AND-POST22-DECISIONS.md) · [Packet](../animations/apron-grapple-and-post-crash-packet.md)
  - **Apron grapples (`134/135`):** Standing floor grabs at a standing (`state 1`) ring receiver resolve via `sharedApron` to kind 3 (`13072/13073`) when the receiver faces the grabber (≤ 60°), else kind 4 (`13074/13075`, `[−0.20, 0.90, 1.40]` / 345° `hypothesis` placement, `26` updates, code `23` face-down lying → `49`). Kinds 5 & 6 (mid-motion duplicates of 3 & 4) and kind 2 (untraced front kick `13067`) stay unwired; apron receivers keep slot `154` (`156/157`) and slot-`219` counter kind 1 (`REVERSALS.md` slot-73 doc typo fixed).
  - **Post crash `22` (amends SC-D4):** `SurfaceCollision` gains `"post"` (`PostCollision = SolidCollision | "post"`, ring posts only); all three bundled arenas default ring posts to `"post"` while `collision.posts` overrides (`"fixture"`, `"brick"`, `"post"`) validate and round-trip in schemas/saves without bumping save version. Whipped floor runners within 55 u of a `"post"` post keep their run yaw (no rebase) and enter transition-protected `STATE.WHIPPED_POST_CRASH` (`22`, CPU `REACTION_LEAVES`) playing `12625` (file-map alias to `knocked-flat-kind-2`, `12625` in `locomotionFiles`, 45 updates, no counter) → `49` lying face up.
  - **Gate:** typecheck clean; **1,401/1,401 Vitest in 75 files** (verified on merged `main` `53e26ec7`); **59/59** development combat & **24/24** production Chromium/WebGL; 110 M10-08 replays & 529 Singles certificates green.

- **Task 2 — Lock-up spins (`kinds 5/6/13`) & Dazed spin (`151/152`) (`SP-D1..D7`):** commit `7803e2e9` (Codex gpt-6.2-sol, merged `49525476`).
  [Spec](LOCKUP-SPINS-SPEC.md) · [Packet](../animations/lockup-spins-packet.md)
  - **Catalog & data:** Mapped `11929/11930` (kind 5), `11933/11934` (kind 13), `11935/11936` (new `unnamed-11935/11936`), and `11937/11938` (kind 6) with measured `likely`/`hypothesis` receiver placements and `lockupFallbacks`; duplicate `11939/11940` remain unmapped.
  - **Engine (`src/game/combat/lockupSpins.ts`):** Added VPG states `1006/1007` (`LOCKUP_SPIN_ACTOR/RECEIVER`) under `Engaged.LockUpOptions` and source `151/152` (`DAZED_SPIN_ACTOR/RECEIVER`) under `Engaged.Handling`, all transition-protected (`inTransition`) and excluded from CPU picks. Lock-up priority is `Run → L → C-Up → C-Right → C-Left → A → B` on ordinary ring/floor holds (`clampLockupTravel` on ring; ignored on floor if walls block); spins flip `back`, reset reversals, keep/weaken hold on role swap, and re-enter `81/82` with fresh pick timers and pelvis rebase. Standing `C-Left` in front of a `state 50` opponent within 85 u tries `151/152` (kind-5 `11929/11930` stand-in, actor `48 → 1`, target back to `50` with stun countdown untouched) before rollover `54/55`.
  - **Gate:** typecheck clean; **1,420/1,420 Vitest in 76 files** (verified on merged `main` `49525476`); **61/61** development combat & **24/24** production Chromium/WebGL; 110 M10-08 traces & 529 Singles certificates byte-identical to baseline.

- **Task 3 — Handling states `89/90` carries (`HS-D1..D14`):** commit `223cf2e0` (Claude Opus 5.5, merged `6874606f`).
  [Spec](HANDLING-STATES-SPEC.md) · [Packet](../animations/handling-states-packet.md)
  - **Scope & catalog:** Integrated the three playable `0x1800` records — **188** Rope Drop Clothesline (6 playable wrestlers), **190** Running Knee Strike (Bradshaw), and **206** Somersault Kick (Essa Rios) — cataloging the 6 part-3 finish clips (`13479/13480`, `13469/13470`, `13489/13490`) with narrow schema support, fitted loop/finish placements, and `UNVERIFIED HS-D10` timing stand-ins. `CARRIES` (`src/data/combat/carries.ts`) and `CARRY_TIMEOUT_UPDATES = 300` hold the measured triggers (`58.7` / `123.1` cm rope ray; `217.7` cm corner), walk/run speed classes, end codes (`0/24`, `0/46`, `0/3`), and measured clip-frame `facing` (`UNVERIFIED HS-D6`). Unassigned/non-playable `158/335/727` stay gated, and **`58/59` and `60/61` stay deferred** (`HS-D14`: no source clips/selectors, input conflicts).
  - **Engine (`src/game/combat/carries.ts`):** `Grapples.prepareMove` now runs carry lookup (accepting move `owner` for stolen picks) → 6-clip `moveResources` preflight → `t9` lock-up reversal *before* any lift/carry; un-reversed lifts complete `85/86` into `PairedMoves.completeCarry` / `Carries` (`89` `CARRYING` / `90` `CARRIED`, protected transitions under `Engaged.Handling`), driving actor walk/run speed (`toward[level]` / `run[level]`, corner steering on 206), finishing with `"sides"` wall mode, and applying the lift's main-record effects **once** at finish end. CPU keeps `0x1800` excluded (`HS-D13`). Note: giant slot `159` (record `747`) lacks a catalog placement for `17159`, so carry picks against giant defenders stop at the existing `Missing lock-up move` gap.
  - **Gate:** typecheck clean; **1,465/1,465 Vitest in 77 files** (including 38 tests in `carries.test.ts`); **62/62** development combat & **24/24** production Chromium/WebGL; 110 M10-08 replay hashes & 529 Singles certificate hashes byte-identical to `main`.

- **State map:** Rebuilt `docs/combat/state-diagram.html` with `1006/1007` and `151/152` links (`build.py`): **214 states (90 implemented), 759 edges, 32 pairs**.

## 51. Item-3 Batch-2 combat slices integrated: dazed counters (50/51/53 & 104), state 153 roll-away Stage A, and kick-catch clips (105/106 → 100/101) — 2026-12-16

Following the 2D spatial D-pad menu navigation fix (`bc78bf9d`), all three Item-3 Batch-2 slices under Orca Run `run_2041c5985d5c` produced headless Blender 5.0.1 evidence packets, received user approval on all recommended decisions (`A1..A3`), and merged sequentially onto `main`. Pre-integration audit: [ITEM3-BATCH2-CONTRACT-AUDIT.md](ITEM3-BATCH2-CONTRACT-AUDIT.md) (`74271dd3`, merged with the three Phase A evidence branches in `55cd881a`).

- **Task C1 — Dazed counters (`50/51/53`) & State `104` roll-away dodge (`DC-D1..DC-D10`):** Codex `gpt-6.2-sol` commit `a4ddc46e` (merged `74911b24`).
  [Spec](DAZED-COUNTER-SPEC.md) · [Packet](../animations/dazed-counter-packet.md)
  - **Catalog & data:** Mapped `11887` (`unidentified/named-by-similarity/roll-11887.glb`, distinct from slot-208 `15320` by `+9.96°`) as `roll-away-dodge-11887` with narrow exact schema allowlist (`animations.schema.json`), existing engine-CSV timing (`28` updates, `endCode 2 → 48`, `endTurn −149.765625°`), and `strikeClips.ts` startup preloading. (`12105` was confirmed to be the guard strike-counter dodge.)
  - **Engine (`reversals.ts`, `reversalRules.ts`, `grapples.ts`, `strikes.ts`, `transitions.ts`):** `dazedButton` checks freshly pressed and still-held `R`/`L`/`A` (`pressAge < 3 && (down & b) !== 0`) consistently in `Grapples.exceptional` and `Reversals`; single RNG draw by state (`50 → 700` type 13, `51 → 600` type 15, `53 → 500` type 14; companions excluded; type 12 deferred). Grabs route `L → 108/109` (priority) and `A →` role-swapped weak lock-up (`dazedCounterStart` clears stun); rear strikes (`53`, or linked strikes into `50/51`) in ring/floor enter transition-protected `STATE.ROLL_AWAY` (`104`, `Reacting`) playing `11887` with standard wall push and clean miss bookkeeping, while front strikes do not draw and `INITIAL_STRIKE_TARGET_STATES` / CPU `dazedRoll` stay unchanged (`DC-D9`).
  - **Gate:** typecheck `0` errors; **1,500/1,500 Vitest in 79 files** (`dazedCounter.test.ts` + catalog/schema tests); **63/63** development combat & **24/24** production Chromium; all 110 M10-08 replay & 529 Singles certificate SHA-256 hashes byte-identical to `55cd881a`.

- **Task C2 — State `153` mat roll-away Stage A (`RA-D1..D7`, `RA-D9..D14`; supersedes `MATREC-D8`):** Codex `gpt-6.2-sol` commit `afb8a69e` (merged `cdc10d93`).
  [Spec](ROLLAWAY-153-SPEC.md) · [Packet](../animations/rollaway-153-packet.md)
  - **Source note:** `+0x94 & 1` is the pinfall loser flag (No Mercy `153` is inferred to be the post-match loser roll); interactive gameplay roll-away is VPG design, with Stage B (`RA-D8` bottom-rope roll-out `12141/12142`) and `RA-D13` post-match loser roll kept deferred.
  - **Engine (`animation.ts`, `recovery.ts`, `src/data/combat/matRoll.ts`, `src/game/combat/matRoll.ts`, `strikeClips.ts`, `strikePreview.ts`, `matchBootstrap.ts`):** Added `reversedClip` runtime clip views, multi-phase `turn`/`rebase`/`travel`/`reverse` support in `Recovery` (guarding `endCode === 0` exits in `153`), corrected cycle links `12135 → 12139` and `12137 → 12140` (`180°` yaw + pelvis rebase), calibrated cycle travel tables (`1.015 / −1.005 m`), `12204`/`12229` posture bridges, reversed `12136` exit into `12158 → 12157 → 48`, directional/opponent-aware `matRollSide` and `matRollFits` wall/post/corridor look-ahead on ring & floor, preloaded `12135–12140, 12204, 12229`, and human-only `matRoll` enabled in directed/Production matches (`cpuIntegration` keeps `153` forbidden for CPU/replays).
  - **Gate:** typecheck `0` errors; **1,524/1,524 Vitest in 80 files** (`matRoll.test.ts` + recovery/preload tests); **64/64** development combat & **24/24** production Chromium; all 110 M10-08 replay & 529 Singles certificate hashes byte-identical to `74911b24`.

- **Task C3 — Kick-catch clips (`105/106 → 100/101`, `KC-D1..D10`) & `record 856 → slot 81` preload fix:** Codex `gpt-6.2-sol` implementation + Claude `Opus 5.5` review/verification commit `a24823ea` (merged `7e44efc8`).
  [Spec](KICK-CATCH-SPEC.md) · [Packet](../animations/kick-catch-packet.md)
  - **Catalog & schema (`KC-D1`, `KC-D3`, `KC-D4(a)`):** Mapped embedded `11888` (`catching-a-kick`) and `11889` (`kick-caught-by-the-actor`) in `animation-file-map.json` / `animations.json` with narrow `shared_kick_catch_pair` schema validation and `kickCatchFallbacks` (`length 14`, `endCode 0`, `timingSource: "kick-catch-fallback"`), keeping `13577/13578` on Powerbomb Pin `07`. Applied unified family placement (`[-0.03, 0, 1.08]` m / `191.0°` `hypothesis` for `183–185` + Standing Ankle Lock continuation `15441`, inverse `[-0.24, 0, 1.05]` m / `169.0°` for `182` receiver `15455`), eliminating all 10 missing follow-up placements across the Singles roster.
  - **Engine & preloading (`strikeCounters.ts`, `strikeCombat.ts`, `pairedMoves.ts`, `strikePreview.ts`, `strikeClips.ts`, `reversals.ts`):** `StrikeCounters` anchors the catcher, pre-fits both roots in the ring via `clampLockupTravel` (`KC-D6`), snaps only the kicker (`106`) into the looping `11888/11889` catch (`KC-D2(a)` / `KC-D5`), keeps `immediateSlot === 185` and `90/30` timeouts unchanged, and enables `blendEntry` on follow-ups leaving `105/106` (`KC-D10`). Fixed cold `Missing continuation slot 81` on `record 856` (`Special Back Grapple` in `185`) by preloading direct `DIRECT_CHAIN_SLOTS` links (plus giant fallback `161`) in `strikeClipFiles` and routing `linkSlot === 81` against giants to `161` in `Reversals.prepareChainedLink`.
  - **Gate & parity:** typecheck `0` errors; **1,532/1,532 Vitest in 80 files** (including cold-loader `105/106 → 185 → 81/161` coverage across all 20 Singles owners of `record 856`); **65/65** development combat & **24/24** production Chromium; 529 Singles certificates green; M10-08 replays: `86/110` identical to `cdc10d93`, `22` scripted-human runs diverge at their exact first catch tick from the `KC-D3` placement snap (all ending in `182`), and `2` CPU-vs-CPU runs (seed `1` easy-vs-hard) diverge at tick `2720` where `record 2061` links into `183` (`15417`'s `KC-D4(a)` placement), with each replay pair matching identically.

- **State map:** Rebuilt `docs/combat/state-diagram.html` adding `(50/51/53 → 104 → 48)`, `(153 → 48)`, and `(105 → 100, 106 → 101)` in `build.py`: **214 states (91 implemented), 766 edges, 32 pairs**.

**Next.** Continue [Next work, in order](../HANDOFF.md#next-work-in-order): broader ground/dive targets, `KC-D4` 5-move BVH follow-up packet / link-183 check, Stage B `153` rope roll-out (`RA-D8`) / post-match `RA-D13` if wanted, `ARENA-D7`, Royal Rumble aisle/walkway gaps, or Championship/Survival/Multi-Man modes (`58/59` and `60/61` remain deferred).

## 52. Item-3 Batch-3 combat slices integrated: ground grapples roster (70/71), dive reactions (45/76/99) & auto-pins, and giant 159–162 / missing placements / KC-D4 / link-183 — 2026-12-17

All three Item-3 Batch-3 evidence slices under Orca Run `run_5ab3ce390e2b` received user approval on their recommended decisions (`GG-D1..GG-D10`, `DV-D1..DV-D12` with full up-to-180° 6-update glide & outside-ring `264` no-pin, and `GP-D1..GP-D8` plus the Giant `159` Chromium smoke test), and merged sequentially onto `main`. Pre-integration contract audit (`codex`): [ITEM3-BATCH3-CONTRACT-AUDIT.md](ITEM3-BATCH3-CONTRACT-AUDIT.md) (`757c2148`, merged with the three Phase A Blender 5.0.1 evidence branches `8214918a`, `88d8629a`, `d8bfd134` at `ff237de7`).

- **Task C1 — Ground Grapples Roster (`70/71`, `GG-D1..GG-D10`):** Codex `gpt-6.2-sol` commit `3aca580f` (merged `8b5a88d3`).
  [Spec](GROUND-GRAPPLES-SPEC.md) · [Packet](../animations/ground-grapples-packet.md)
  - **Catalog & data:** Applied all 80 receiver placements (`45` `likely` / `35` `hypothesis`, dropping `raw`, Mahistrol Cradle p2 `16136` `1.30 → 1.10`) in `data/animations/animations.json`.
  - **Filtering & CPU freeze (`groundGrappleClips.ts`, `matchBootstrap.ts`, `strikePreview.ts`):** Replaced hard-coded `reviewedPairs` with data-driven `likely` + `pair.actor_path` + gap checks for human play while retaining `cpuGroundPairs` (the 6 Package G pairs) under `{ cpu: true }` for `certifyGroundAttack`; `strikePreview.ts` keeps the `moves/ground/` `status !== "likely"` placement gate (naming the status) and leaves blocked reversals/hypothesis holds cleanly gated.
  - **Continuity & kneel lerp (`mat.ts`, `matRules.ts`, `body.ts`, `collision.ts`, `animation.ts`):** Scoped `GG-D2` actor-pelvis rebasing in `Mat.prepareHold` strictly to ground-grapple openers (`slots 155–158 / 236–251`) before `alignReceiver`/`commitPose(true)`; re-based both bodies on release (`GG-D3`) with `preparePoseStepLimit(20)` easing on immediate release; added `GG-D8` progressive `12168` kneel lerp (`groundClassPlacement`, ring/floor wall push clamp).
  - **Gate & parity:** typecheck `0` errors; **1,543/1,543 Vitest in 80 files** (`529` Singles certificates unchanged); **66/66** development combat & **24/24** production Chromium; `55/55` M10-08 replay pairs deterministic (`2` matching `ff237de7`, `108` diverging strictly in `70/71` positions and restored by baseline-mat control).

- **Task C2 — Dive reactions (`45/76/99`), landing outcomes & auto-pins (`DV-D1..DV-D12`):** Claude `Opus 5.5` commit `70e99491` (merged `026d080f`).
  [Spec](DIVES-AND-PINS-SPEC.md) · [Packet](../animations/dives-and-pins-packet.md)
  - **Catalog, data & preloading (`diveOutcomes.ts`, `animations.ts`, `strikeClips.ts`, `matPlayback.ts`):** Mapped `12105` and `12627`, added `27` shared `unnamed-*` `A+3/A+4` catalog entries (`4,030` total catalog / `898` shared / `522` map / `3,635` resolved) with `diveOutcomeFallbacks` (`timingSource: "dive-outcome-fallback"`), added `DIVE_OUTCOMES` (`19` lying-dive rows), preloaded `12105, 12106, 12107, 12108, 12626, 12627` (`428` Match Dev startup clips), and added `divePinPlayback`.
  - **Engine (`reactions.ts`, `Match.ts`, `guard.ts`, `turnbuckle.ts`, `mat.ts`, `strikePreview.ts`):** Standing dive hits force heavy `45` (`12626`/`12627`, damage at step `0`); front blockable dives on `76/77` trigger `dodgeDive` (`76` step `3` playing `12105` → `48`); dazed targets keep `dazedStrike` (`104`); registered `STATE.LYING_HIT = 99` (`12106` splash / `12107` face-up / `12108` face-down → `49` fresh knockdown); deferred lying hits to open-flight surface landing with `A+1/A+3/A+4` step-1 playback; added steered-launch `endsInPin` auto-pins (`startDivePin`/`canStartDivePin` with `A+1`/`12267` entry, anchored receiver, up-to-180° 6-update glide, `alignPair` `12268/12269` switch) while keeping outside `264` no-pin (`A+4`); dropped `70/71` from `flyingMove`; reversed apron `271` (`117`) launch yaw `180°` with clip-carried drop. Calibration note (`packet` open question 7): Benoit `1630` (slot `262`) connects `266–462` cm vs lying Austin.
  - **Gate & parity:** typecheck `0` errors; **1,603/1,603 Vitest in 80 files** (`529` Singles certificates unchanged); `110/110` M10-08 replay SHA-256 hashes byte-identical to `8b5a88d3`; **67/67** development combat & **24/24** production Chromium.

- **Task C3 — Giant `159–162`, missing placements, `KC-D4`, `GP-D6` continuations & link-`183` (`GP-D1..GP-D8`):** Codex `gpt-6.2-sol` commit `453345aa` (merged `17e2a7a2`).
  [Spec](GIANT159-AND-KC-FOLLOWUP-SPEC.md) · [Packet](../animations/giant159-kc-followup-packet.md)
  - **Catalog & data (`animations.json`, new `src/data/combat/pairedHandoffs.ts`):** Updated 48 receiver entries (`17159` `[-0.02, 0, 0.75]/177°` `likely`, `17161` `[0.02, 0, 0.75]/-177°` `likely`, `17163` `likely`, `17165` `[0.01, 0, -0.40]/0°` `likely`, `KC-D4` overrides `15423` `[0.01, 0, 1.12]/-174°` & `15451` `[-0.03, 0, 1.12]/-174°` `hypothesis`, `31` reachable unplaced receivers, `9` same-take back-hold receivers `0.16 → 0.39` dropping `raw`, `13332/13344` promoted `likely` dropping `raw`); exported `giantReversalActorRootRebaseFiles` (`17160, 17164`), `sameTakeContinuationParents` (`30` edges), and `counterLinkPlacements` (`861, 2061, 2064, 2095 → 183`).
  - **Engine (`strikePreview.ts`, `mat.ts`, `pairedMoves.ts`, `strikeCombat.ts`):** Wired `giantReversalActorRootRebaseFiles` into `rebaseActorRoot`; added `continueSameTake` before continuation commits in `Mat.prepareHold` keeping BLEND-D9 end-turn facing (composing cleanly with C1's ground-scoped `GG-D2`); added optional `placementOverride` in `PairedMoves.prepare` for link-`183` counter paths (`strikeCombat.ts`).
  - **Gate & parity:** typecheck `0` errors; **1,614/1,614 Vitest in 81 files** (`giantFallbacks.test.ts`, updated catalog/audit/carries/corner/`singlesRoster` expectations with all `529` Singles certificates passing); **68/68** development combat (new `"giant fallback 159 plays"`) & **24/24** production Chromium; `55/55` M10-08 replay pairs deterministic (`11` matching `026d080f`, `42` starting at `GP-D6` rebases, `2` at `GP-D5` CPU RNG picks: seed 1 Easy-vs-human tick `2325` before slot `113` and seed 42 Easy-vs-Easy tick `2878` before slot `118`; `GP-D7` verified by `strikeCounters.test.ts`).

- **State map:** Rebuilt `docs/combat/state-diagram.html` with state `99` and Batch-3 dive/auto-pin links (`build.py`): **214 states (92 implemented), 773 edges, 32 pairs**.

**Next.** Continue [Next work, in order](../HANDOFF.md#next-work-in-order): 19 non-same-take hold/pin continuation seams & `hypothesis` placement in-play reviews, optional `RA-D8` Stage B rope roll-out / `RA-D13`, `ARENA-D7`, Royal Rumble aisle/walkway gaps, or Item 2 Championship/Survival/Multi-Man modes (`58/59` and `60/61` remain deferred).

## 53. Item-3 Batch-4 combat slices integrated: continuation seams & human ground reversals (`CS-D1..D10 + Q3`), ground strikes (`97/98`, `GS-D1..D13`), and pick-up (`56/57`) & step-over/hurdle (`158/159`, `PS-D1..D15`) — 2026-12-17

All three Item-3 Batch-4 evidence slices under Orca Run `run_88fe8c7c3f8b` received user approval on their recommended decisions (`CS-D1..CS-D10 + §11 Q3`, `GS-D1..GS-D13`, and `PS-D1..PS-D15`), and merged sequentially onto clean integration branch `chaotix610/item3-batch4-integration` (branched from `83157bcf`, leaving the user's uncommitted UI/controls edits on `main` untouched). Pre-integration contract audit (`codex`): [ITEM3-BATCH4-CONTRACT-AUDIT.md](ITEM3-BATCH4-CONTRACT-AUDIT.md) (`f17e2412`, merged with the three Phase A headless Blender 5.0.1 evidence branches `286287be`, `9a76e5b6`, `5f12a1c5` at `83157bcf`).

- **Task C1 — Non-same-take continuation seams & human ground reversals (`CS-D1..CS-D10 + §11 Q3`):** Codex `gpt-6.2-sol` commit `fdd7abcb` (merged `f54c5747`, verified by coordinator).
  [Spec](CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md) · [Packet](../animations/continuation-seams-packet.md)
  - **Catalog & handoffs (`animations.json`, `pairedHandoffs.ts`):** Applied all 47 fitted catalog rows (never `raw`), added `fittedContinuationParents` (23 edges disjoint from `sameTakeContinuationParents`, plus per-edge `13600` overrides from `15468` and `16835`), fixed `13296` scoop-piledriver reversal swaps and `15220` strike counter placement, and promoted 14 reviewed `hypothesis` ground openers for human play while keeping CPU ground moves frozen.
  - **Engine (`mat.ts`, `matRules.ts`, `pairedMoves.ts`, `strikeCombat.ts`, `locomotion.ts`, `strikePreview.ts`):** Rebased all 23 fitted continuations on the opener's drawn pelvis while holding facing across loop wraps (`CS-D3`), eased standing-origin immediate hold releases onto drawn pelvises (`CS-D4`), updated `groundClassPlacement` kneel distances (`CS-D7`: `100/110/140/140/80/110/130/100`), enabled human on-demand ground reversals (`237–251`) with the `§11 Q3` `groundReversalFits` ring-wall sweep (falling back to the opener with roll consumed when clipped) and `12157` kneel rise (`prepareKneelRise`, `CS-D9`), keeping all 16 reversal files out of startup preloads and CPU certificates.
  - **Gate & parity:** typecheck `0` errors; **1,623/1,623 Vitest in 81 files** (529 Singles certificates green, 55/55 M10-08 replay pairs deterministic); **72/72** dev combat (incl. ground reversal & Knee Strikes hold wrap cases) & **24/24** production Chromium.

- **Task C2 — Ground strikes (`97/98`, slots `209–216`, reactions `12901–12906`, `GS-D1..GS-D13`):** Claude `Opus 5.5` commit `e22b6e7b` (merged `7828c8fc`).
  [Spec](GROUND-STRIKES-SPEC.md) · [Packet](../animations/ground-strikes-packet.md)
  - **Catalog, data & preloading (`animation-file-map.json`, `animations.json`, `animations.ts`, new `src/data/combat/groundStrikes.ts`, `strikeClips.ts`):** Added 4 file-map rows (`12205/12219/12230/12244`) and 3 shared `unnamed-*` catalog entries (`4,033` total / `901` shared / `526` map) with `groundReactionFallbacks` (`timingSource: "ground-reaction-fallback"`), preloaded slots `209–216` actor files + 12 new reaction files (`446` Match Dev startup clips).
  - **Engine (new `src/game/combat/groundStrikes.ts`, `types.ts`, `strikeInput.ts`, `locomotion.ts`, `reactions.ts`, `strikeCombat.ts`, `strikePreview.ts`):** Registered `STATE.GROUND_STRIKE = 97` and `STATE.RUNNING_GROUND_STRIKE = 98` (human-only, CPU frozen), range/facing choosers (`<120`/`<341` standing, `<130`/`<512` voluntary running), `GS-D4` progressive turn + 6 cm/update glide steering, automatic t3–t4 hit through `Reactions.receiveLying` (`12901–12906` lying by health/attacker-drop, `12204/12205/12218/12219/12229/12230/12243/12244` sitting/all-fours by damage/direction), `GS-D7` `keepGetUp` floor with K+1 knockdown, `GS-D8` `79` (`12157` / `12153 → 12157`) endings, `GS-D9` pair push exemption, and `GS-D10` `diveMissSpirit` miss penalty.
  - **Gate & parity:** typecheck `0` errors; **1,697/1,697 Vitest in 82 files** (529 Singles certificates and 110 M10-08 replays SHA-256 identical to `f54c5747`, plus directed hard-CPU parity test); **76/76** dev combat & **24/24** production Chromium.

- **Task C3 — Pick-Up (`56/57`) & Step-Over / Run Hurdle (`158/159`, `PS-D1..PS-D15`):** Gemini `4 Neon` (`antigravity`) commit `8af3b529` (merged `48c730d5`).
  [Spec](PICKUP-AND-STEPOVER-SPEC.md) · [Packet](../animations/pickup-stepover-packet.md)
  - **Catalog, schema, data & preloading (`animation-file-map.json`, `animations.json`, `animations.schema.json`, `animations.ts`, new `src/data/combat/pickUp.ts` & `stepOver.ts`, `strikeClips.ts`):** Restored 64 pick-up file-map rows (`590` map entries) and `role`/`pair`/`placement` metadata (approaches 1/2 `likely`, updated 3/4 `hypothesis` per `PS-D6`) under narrow coordinator-approved `shared_pick_up_pair` schema allow-list; added 64 `pickUpFallbacks` (`timingSource: "pick-up-fallback"`) and preloaded the 64 pick-up files + `11979/11980` (`512` Match Dev startup clips).
  - **Engine (new `src/game/combat/pickUp.ts` & `stepOver.ts`, `types.ts`, `transitions.ts`, `reversalRules.ts`, `combatTimers.ts`, `locomotion.ts`, `strikeInput.ts`, `strikeCombat.ts`, `strikePreview.ts`, `matchBootstrap.ts`):** Registered `STATE.PICK_UP_ACTOR = 56`, `PICK_UP_RECEIVER = 57`, `STEP_OVER = 158`, and `RUN_HURDLE = 159` in `inTransition` and `SHARED_BOUNDARY_STATES` (`56/57`); fresh-R standing pick-up (`<100` cm, `≤45°`, 4–10 update glide, 20 cm pose ease, held/tapped R full/half split, type-11 roll at health `≤128` with Special rule, `48/50` stand, `51/48` face-up counter, `81/82` back-hold face-down counter, `48/49` half preserving `getUp`/`knockdowns` via `restoreGetUp`); fresh neutral C-Down `158` step-over (`11979`, 5-update 95 cm glide) and runner-stop `159` hurdle (`11980` → `resumeRun` `3`) with crossable-pose allow-lists, wall/post path clearance, and crossing body-push exclusion; human-only hooks defaulted on in `matchBootstrap.ts` (`directedHooks`) and off in raw `StrikePreview`.
  - **Gate & parity:** typecheck `0` errors; **1,717/1,717 Vitest in 84 files** (529 Singles certificates green, all 110 M10-08 replays deterministic and unchanged); **79/79** dev combat & **24/24** production Chromium (coordinator-verified against `/tmp/vpg-b4-final-build`, tracked `dist/` untouched).

- **State map:** Rebuilt `docs/combat/state-diagram.html` with states `56, 57, 97, 98, 158, 159` and Batch-4 links (`build.py`): **214 states (98 implemented), 793 edges, 32 pairs**.

**Next.** Merge `chaotix610/item3-batch4-integration` onto `main` once uncommitted UI/controls edits on `main` are settled, then continue [Next work, in order](../HANDOFF.md#next-work-in-order): optional `RA-D8` Stage B rope roll-out / `RA-D13`, `ARENA-D7` far-barricade / announce-table follow-up, Royal Rumble aisle/walkway gaps, in-play review of remaining `hypothesis` placements, or Item 2 Championship/Survival/Multi-Man modes (`58/59` and `60/61` remain deferred).

## 54. Item-3 Batch-5 combat slices integrated: Stage B `153` rope roll-out (`RA-D8`), whip catches (`91/92`) / chained handoffs / perch grabs (`136/137`, `CT-D1..D9`), and CPU AI opt-in for Batch 3/4 moves (`CPU-D1..D8`) — 2026-12-18

All three Item-3 Batch-5 tracks under Orca Run `run_26245489d350` received user approval on their recommended decisions (`RA-D8` with `RA-D13` deferred; `CT-D1..CT-D9`; and `CPU-D1..CPU-D8` under Strategy A with floor `groundReversalFits` hardening), and merged sequentially onto `main` atop the merged Batch 4 + `9cdeb604` keybinding baseline (`fcf8703a`). Pre-integration contract audit (`codex`): [ITEM3-BATCH5-CONTRACT-AUDIT.md](ITEM3-BATCH5-CONTRACT-AUDIT.md) (`c9046aa7`, merged `112339a7`); CPU probe & spec (`gemini-4-neon`): [CPU-BATCH34-OPTIN-SPEC.md](CPU-BATCH34-OPTIN-SPEC.md) (`f3849f92`, merged `9789f617`); headless Blender 5.0.1 packet & spec (`claude` + `codex`): [chained-counters-tb-packet.md](../animations/chained-counters-tb-packet.md) / [CHAINED-COUNTERS-TB-SPEC.md](CHAINED-COUNTERS-TB-SPEC.md) (`a64c19c2`, merged `f523bc2c`).

- **Task C1 — Stage B `153` rope roll-out (`RA-D8`, `12141/12142` → floor; `RA-D13` deferred):** Gemini `4 Neon` (`antigravity`) commit `a5c0a348` (merged `683fe2ab`).
  [Spec](ROLLAWAY-153-SPEC.md) · [Packet](../animations/rollaway-153-packet.md)
  - **Catalog & data (`animation-file-map.json`, `animations.json`, `animations.ts`, `matRoll.ts`, `strikeClips.ts`):** Added `unnamed-12141` and `unnamed-12142` (`4,035` catalog / `903` shared / `592` explicit map / `514` Match Dev startup / `813` Singles union), `recoveryFallbacks` `{length: 44, endCode: 20, endTurn: 0}`, `engineLocationCodes` code `2` (floor), and 4-phase 102-update roll-out plans (`Rout`/`Lout`/`Dout`/`DoutL`).
  - **Engine (`matRoll.ts`, `recovery.ts`, `locomotion.ts`, `strikePreview.ts`):** When a full ring roll is blocked only by a single rope wall inside the `RA-D8` depth/along-rope bands (face-down `60–80 cm`, face-up `100–110 cm`) with clear floor landing, rolls under the ropes onto `LOCATION.FLOOR` with single-rope-wall crossing bypass, then `12153` (turned 180°, rebased) → `12157` → `48` → `1` while staying `inTransition`-protected.
  - **Gate & parity:** typecheck `0` errors; **1,734/1,734 Vitest in 84 files** (529 Singles certificates green, 110 M10-08 replays byte-identical to `49f7c4262d63d574eb81df309ca088aaaa51c51f4e3c9af5a8be293d2cb8480e`); **80/80** dev combat Chromium.

- **Task C2 — Whip catches (`91/92`), chained handoffs (`CT-D5`) & stable-perch grabs (`136/137`) (`CT-D1..CT-D9`):** Codex `gpt-6.2-sol` + Claude `Opus 5.5` review/completion commit `35d77a41` (merged `e46f3392`).
  [Spec](CHAINED-COUNTERS-TB-SPEC.md) · [Packet](../animations/chained-counters-tb-packet.md)
  - **Catalog & data (`animations.json`, new `src/data/combat/whipCatches.ts`, `pairedHandoffs.ts`, `frontGrappleClips.ts`, `strikeClips.ts`):** Applied all 28 receiver placements (`status: "hypothesis"`, never `raw`: 25 whip throws + 3 `141/142` perch counters); enabled the 11 medium-confidence whip throws (`CT-D3`) and perch `Throw` (`15720/15721`, `CT-D6`) while gating 13 low-confidence throws, `Rack Em Up`, and `Super Back Drop`; added `ACTOR_LYING_FILES` (`14897`, `14928`, `15724`); added 9 `CT-D5` chained handoff overrides keyed by source record & link (fixing reversal-slot triggering when `hold.swapped` is set) and unified `chainedCandidates` preflight (`81 → 161`, others `→ 159`); preloaded `CT-D9` candidates (**537** Match Dev startup, **914** Singles union).
  - **Engine (new `src/game/combat/standingCounters.ts` & `chainedGrapples.ts`, `types.ts`, `transitions.ts`, `frontLockup.ts`, `grapples.ts`, `locomotion.ts`, `moveEndings.ts`, `pairedMoves.ts`, `reversals.ts`, `strikeCombat.ts`, `strikeInput.ts`, `turnbuckle.ts`, `strikePreview.ts`, `matchBootstrap.ts`):** Registered paired `91/92` (`WHIP_CATCH_ACTOR`/`RECEIVER`) and `136/137` (`PERCH_GRAB_ACTOR`/`RECEIVER`) (**102** leaves) in `inTransition` and `SHARED_BOUNDARY_STATES`; implemented human-only standing whip catches (`86→87`, `88→89`, `90→91`, `92→93`, Special `94→95`) with swept `t3..t4` contact, atomic entry, render blend, and `48`/kneel `12157`/`49`/link-`70` endings; implemented human-only stable state-`10` step-`3` perch grab (`141`/`142`, ≤10-update approach, anchored receiver, corner arc check); closed `102/103` for Singles (`CT-D7`) and deferred cage-linked `208/209` to Item 2 (`CT-D8`).
  - **Gate & parity:** typecheck `0` errors; **1,800/1,800 Vitest in 86 files** (529 Singles certificates green, 110 M10-08 replays byte-identical to `49f7c426...`); **83/83** dev combat Chromium.

- **Task C3 — CPU AI opt-in for Batch 3 & Batch 4 combat moves (`CPU-D1..CPU-D8`, Strategy A):** Gemini `4 Neon` (`antigravity`) commit `6060db76` (merged `fd60bb1f`).
  [Spec](CPU-BATCH34-OPTIN-SPEC.md) · [Probe](cpu-batch34-probe/run_all.sh)
  - **Data, floor hardening & pure CPU (`groundGrappleClips.ts`, `mat.ts`, `src/game/combat/cpu/{types,perception,actions,controller,policy}.ts`):** Lifted the 6-pair `cpuGroundPairs` freeze under Strategy A (`+0` startup preload files, expanding CPU ground openers `460 → 4,140` across 529 pairs while keeping incomplete continuations excluded); hardened `Mat.groundReversalFits` to check `floorWalls` via `floorWallPush` on `LOCATION.FLOOR`; classified Batch 3/4 and C2 paired leaves (`91/92`, `136/137`) in `perception.ts`; enabled pad-only CPU `97/98` ground strikes (`MAX_CONSECUTIVE_GROUND_STRIKES = 2`), certified `237–251` ground reversals (`defense.groundRoll`), purposeful `56/57` pick-ups (`120`-tick cooldown + `Special!` boost + rollover cooldown), and `159` run hurdles while deferring `158` step-over and `153` mat roll-away (`CPU-D6`/`CPU-D7`).
  - **Host two-lock wiring (`strikePreview.ts`, `matchBootstrap.ts`, `matchDevSession.ts`, `CombatSandbox.vue`):** Wired per-wrestler `cpuOptInHooks(certificateFor)` across Production Singles, Match Dev Tool, and 2P Combat Sandbox, keeping undirected defaults strictly human-only.
  - **Gate & M10-08 re-baselining:** typecheck `0` errors; **1,809/1,809 Vitest in 86 files** (529 Singles certificates SHA-256 `b644dc5ed3f694fd0e29e5f4f775b4e4c4baa053d001cb240cebef7e9a52ae75`; 110 M10-08 replays **55/55 pair deterministic**, 0 gaps/stalls/NaNs/pending>9, new ordered aggregate SHA-256 `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9`); **87/87** dev combat & **24/24** production Chromium (including `saves.spec.ts` key sync to `9cdeb604`, served from `/tmp/vpg-b5-final-build` with tracked `dist/` untouched).

- **State map:** Rebuilt `docs/combat/state-diagram.html` with states `91/92` and `136/137` and Batch-5 links (`build.py`): **214 states (102 implemented), 804 edges, 32 pairs**.

**Next.** Core 1v1 Singles combat (Item 3) is functionally complete (**102** implemented states, full human + CPU parity). Continue with [Item 2](../HANDOFF.md#next-work-in-order): **Multi-Man / Tag / Triple-Threat / Handicap rules** (`127–133`, `148/149/168/169`, 4P CPU targeting), **Championship / Survival modes & full Persistence S5**, **Weapons / DQ / Cage (`208/209`, `194–206`) / Ladder (`170–189`)**, or optional asset/mesh reviews (`ARENA-D7`, `STAGE-D8` Royal Rumble aisle walls, `RA-D13`, and gated `Rack Em Up`/`Super Back Drop`/13 low-confidence whip throws).

## 55. Remaining Catalog Ground Moves (`GM-D1..GM-D10`) and Running Grapple Moves (`RG-D1..RG-D11`, 50 cm `RG-D4` bound) integrated — 2026-12-19

Both tracks under Orca Run `run_61dad3957048` received user approval on their design decisions (`GM-D1..GM-D10` as recommended with `15902` Eye Gouge part 2 kept `hypothesis` under strict O1 and `GM-D7` Special-slot wall-fit gate enabled; `RG-D1..RG-D11` as recommended with the widened `50 cm` `RG-D4` horizontal receiver snap bound so Swinging Neck Breaker connects cleanly at `62–65 cm` body contact) and merged sequentially onto `main`. Pre-integration contract audit (`codex` `gpt-6.2-sol`): [RUNNING-GRAPPLE-GROUND-CONTRACT-AUDIT.md](RUNNING-GRAPPLE-GROUND-CONTRACT-AUDIT.md) (`56f6bdaa`, merged `62f761af`); headless Blender 5.0.1 packets & specs (`claude` `Opus 5.5`): [running-grapple-packet.md](../animations/running-grapple-packet.md) / [RUNNING-GRAPPLE-SPEC.md](RUNNING-GRAPPLE-SPEC.md) (`50fc746a`, merged `4bbf6569`) and [ground-moves-remaining-packet.md](../animations/ground-moves-remaining-packet.md) / [GROUND-MOVES-REMAINING-SPEC.md](GROUND-MOVES-REMAINING-SPEC.md) (`ce0dab1e`, merged `9ef7eed3`).

- **Phase B1 — Remaining Catalog Ground Moves (`GM-D1..GM-D10`):** Claude `Opus 5.5` commit `aaf339d6` (merged `f4257da3`).
  [Spec](GROUND-MOVES-REMAINING-SPEC.md) · [Packet](../animations/ground-moves-remaining-packet.md)
  - **Catalog, setup & handoffs (`animations.json`, `reference-setup.json`, `pairedHandoffs.ts`):** Wrote all **71** measured ground receiver placements (**60 `likely` / 11 `hypothesis`**, zero `raw`, schema-valid), promoting Singles **Armbar 01 part 2** (`15740`) and **Release German Suplex** (`16501` at `1.50 m`) to `likely` while keeping Eye Gouge part 2 (`15902`), Sleeper Hold (`15750/15752`), Russian Neck Drop (`16036`), and the seven `252–255` reversal-folder clips `hypothesis`; added Ultimate Punching (`15879 → 15881`) `-146.6°` actor end-turn undo (`GM-D3`, `fittedContinuationParents` `23 → 24`); appended **11** missing played hold masters to `continuationParents` (`273 → 284`, `GM-D4`), unlocking **33/36** custom Character Creator ground moves on-demand with `+0` startup preload.
  - **Engine (`moveEndings.ts`, `mat.ts`):** Added Release German Suplex actor `16500` to `ACTOR_LYING_FILES` (`GM-D6`, ending `(49, 49)`); generalized `Mat.groundReversalFits` to `groundMoveFits` (ring & floor walls, anchored or actor-fixed) and gated Special-slot ground openers (`155–158`) with base-slot (`236/238/240/242`) fallback near ropes/walls (`GM-D7`).
  - **Gate & parity:** typecheck `0` errors; **1,850/1,850 Vitest in 89 files** (adding `groundMovesRemaining.test.ts` 18 tests + floor-wall `mat.test.ts` case); `529` Singles certificates expanded to **4,186 ground openers** (Benoit `6 → 8`, SHA-256 `7c3a875f5d99e49a38332c1e6497dbb692b3331855996615c28aff3ce4037c4e`); `110` M10-08 replays **55/55 pair deterministic** and byte-identical (`4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9`); **89/89** dev combat Chromium (adding Benoit `158` lying-finish & rope-fallback cases).

- **Phase B2 — Running Grapple Moves (`RG-D1..RG-D11`, 50 cm `RG-D4` snap bound):** Codex `gpt-6.2-sol` commit `cc808a5e` (merged `9811e74f`).
  [Spec](RUNNING-GRAPPLE-SPEC.md) · [Packet](../animations/running-grapple-packet.md)
  - **Catalog & data (`animations.json`, `matchDevFixture.ts`, `vite.config.ts`):** Wrote all **40** measured running-grapple receiver placements (**7 `likely` / 33 `hypothesis`**, zero `raw`, schema-valid); kept `11904` unmapped (`RG-D3`) and Two-Handed Facebuster gated on end code `13` (`RG-D7`); kept `+0` startup preload (**537** Match Dev / **914** Singles union, `RG-D10`); wired `VPG_BUILD_DIR` in `vite.config.ts`.
  - **Engine (new `src/game/combat/runningGrapples.ts`, `Engagement.ts`, `Wrestler.ts`, `condition.ts`, `frontLockup.ts`, `grapples.ts`, `pairedMoves.ts`, `reversals.ts`, `standingCounters.ts`, `strikeCombat.ts`, `strikeInput.ts`, `strikePreview.ts`, `CombatSandbox.vue`, `matchDevSession.ts`, `matchDevSnapshots.ts`):** Added `"running"` `EngagementKind` and `"running"` attempt variant in state `80` (`3 → 80 → 85/86`, leaving `160/161` unallocated, `RG-D1`), human-only voluntary running `A` down 2 updates (`RG-D2`/`RG-D11`) selecting slot `104` (front) or `105` (behind) at press with Strategy A on-demand 3-clip staging (`RG-D10`), master start-clip root motion & timing (`RG-D3`), swept contact + CT-D2 atomic preflight with the user-approved **50 cm** horizontal snap bound so Swinging Neck Breaker connects cleanly at `62–65 cm` body contact (`RG-D4`), `M + 2` execution carrying start record `M`'s damage `15` / Spirit `+3 / -2` once at completion without reversal rolls or giant substitution (`RG-D5`), hard `likely`-only gate (`RG-D6`), shared endings (`RG-D7`), `107` front block → `108/109` counter with rear bypass (`RG-D8`), and shared ring/floor paired boundary (`RG-D9`).
  - **Gate & parity:** typecheck `0` errors; **1,899/1,899 Vitest in 90 files** (adding `runningGrapples.test.ts` 47 tests + catalog checks); `529` Singles certificates unchanged at **4,186** ground openers (`7c3a875f...`); `110` M10-08 replays **55/55 pair deterministic** and byte-identical (`4fe3acbc...`); static audits & temp Vite build clean (`0` dev-tool chunks, `dist/` untouched); **94/94** dev combat Chromium (5 new real-input running-grapple cases: Swinging Neck Breaker `104`, Face Crusher 01 `105`, miss recovery, `107 → 108/109` block, near-rope boundary slide) and **24/24** production Chromium (`0` retries).

- **State map:** Rebuilt `docs/combat/state-diagram.html` with running-grapple `3 → 80` and `80 → 85/86` edges (`build.py`): **214 states (102 implemented), 805 edges, 32 pairs**.

**Next.** Continue with [Item 2](../HANDOFF.md#next-work-in-order) (**Multi-Man / Tag / Triple-Threat / Handicap**, **Championship / Survival / full S5**, **Weapons / DQ / Cage / Ladder**), or optional combat polish (in-play promotion of `hypothesis` running grapples such as Bulldog / Neck Breaker / Head Scissor Takedowns / Monkey Flip + CPU running-grapple opt-in, Eye Gouge `15902` / `Rack Em Up` / `Super Back Drop` / 13 low-confidence whip throws, `ARENA-D7`, `STAGE-D8`, `RA-D13`).

## 56. 1v1 Combat Polish integrated: Whip-Throw & Perch-Grab Polish (`WP-D1..WP-D9`) and Running-Grapple Promotions & CPU Opt-In (`RGP-D1..RGP-D13`) — 2026-12-19

Both 1v1 combat polish tracks under Orca Run `run_f042453815a7` received user approval on all recommended decisions (`WP-D1..WP-D9`; `RGP-D1..RGP-D13` including `RGP-D1` V2 8-sample run clause, `RGP-D9` Option (a) connect repair, and engine-measured `RGP-D12` hold bands keeping collision and the `50 cm` / `15 cm` snap bounds unchanged) and merged sequentially onto `main`. Pre-integration contract audit (`codex` `gpt-6.2-sol`): [V1-POLISH-CPU-RG-AUDIT.md](V1-POLISH-CPU-RG-AUDIT.md) (`9bee0a9d`, merged `92cb8301`); headless Blender 5.0.1 skinned-mesh packets & specs (`claude` `Opus 5.5`): [running-grapple-promotion-packet.md](../animations/running-grapple-promotion-packet.md) / [RUNNING-GRAPPLE-PROMOTION-SPEC.md](RUNNING-GRAPPLE-PROMOTION-SPEC.md) (`d2625407`, merged `f1baa496`) and [whip-perch-polish-packet.md](../animations/whip-perch-polish-packet.md) / [WHIP-PERCH-POLISH-SPEC.md](WHIP-PERCH-POLISH-SPEC.md) (`3187c0e0`, merged `305d76ef`).

- **Phase B1 — Whip-Throw & Perch-Grab Polish (`WP-D1..WP-D9`):** Claude `Opus 5.5` commit `388f3d6a` (merged `e2af454c`).
  [Spec](WHIP-PERCH-POLISH-SPEC.md) · [Packet](../animations/whip-perch-polish-packet.md)
  - **Catalog, allow-lists & handoffs (`animations.json`, `whipCatches.ts`, `pairedHandoffs.ts`):** Wrote all **20** mesh-reviewed receiver rows (zero `raw`, schema-valid): **10 `likely` whip throws** (`3132, 3152, 3202, 3222, 3302, 3342, 3352, 3362, 3432, 3482`, expanding `approvedThrowRecords` `11 → 21` while keeping `3162, 3242, 3252, 3392` `hypothesis` & gated), **3 `likely` + 2 `hypothesis` continuation receivers** (`14841, 14856, 15000` `likely`; `14783, 14986` `hypothesis`; `13808` unchanged), and **Super Back Drop `15725` `likely`** (enabled in `isApprovedPerchGrab`, while `Rack Em Up` `4230` stays gated); added **4** `fittedContinuationParents` edges (`24 → 28`: `14840←14838`, `14855←14853`, `14999←14997` `null`, and `13807←14869` override `{x:13, z:29, yaw:172.7}`).
  - **Engine (`strikePreview.ts`, `standingCounters.ts`):** Widened standing-counter `ready` callback (`WP-D3`) to accept `hold`/`pin` endings whose continuation has a `fittedContinuationParents` edge, finite placement, and loaded clips (`91/92 → 72/73`); replaced `clearPerchArc` all-joint check with the torso-only rule (joints 0–4, `30 cm` post clearance below B2 post top `231.3 cm`, `4 cm` receiver rope tolerance, last pelvis inside ring, `WP-D8`).
  - **Gate & parity:** typecheck `0` errors; **1,921/1,921 Vitest in 90 files**; `+0` startup preload (`537` Match Dev / `914` Singles); `529` Singles certificates (`4,186` openers, `7c3a875f...`) and `110` M10-08 replays (`4fe3acbc...`) byte-identical; **95/95** dev combat Chromium (`0` retries).

- **Phase B2 — Running-Grapple Promotions & CPU Opt-In (`RGP-D1..RGP-D13`):** Codex `gpt-6.2-sol` commit `aff89037` (merged `96bd2db7`).
  [Spec](RUNNING-GRAPPLE-PROMOTION-SPEC.md) · [Packet](../animations/running-grapple-promotion-packet.md)
  - **Catalog & endings (`animations.json`, `moveEndings.ts`, `reactionRules.ts`, `grapples.ts`, `runningGrapples.ts`, `strikePreview.ts`):** Promoted **5** `-1A` families with refined skinned-mesh placements (`16756` Bulldog `[0.34,0,0.62]/0°`, `16686` Neck Breaker `[0.34,0,0.84]/180°`, `16691` Head Scissor Takedown 01 `[0.04,0,0.96]/180°`, `16716` Monkey Flip `[0,0,0.74]/180°`, `16751` Rock Spinning DDT `[-0.30,0,0.54]/180°`) plus **Two-Handed Facebuster** connect repair (`16771` `[-0.04,0,0.46]/0°`, ungating end code `13`, `RGP-D9`), bringing playable Singles running-grapple coverage from `17/46` to **44/46** (**21/23** front `104`, **23/23** rear `105`); added `16690`, `16715`, `16750` to `ACTOR_LYING_FILES` and updated `connectRunning` / `endingReady` for `49/49` lying endings while rejecting unapproved lying actors (`RGP-D8`).
  - **CPU opt-in & `RGP-D12` engine-confirmed hold bands (`src/game/combat/cpu/{types,actions,policy,controller,perception}.ts`, `strikeInput.ts`, `matchBootstrap.ts`, `matchDevSession.ts`, `CombatSandbox.vue`):** Wired two-lock `runningGrappleAllowed` + `CapabilityCertificate.runningGrapple { front, back }` under Strategy A (`+0` startup preload: `537` Match Dev / `914` Singles), `runningGrapple:A` (`gesture("hold", A, { samples: 2 })`, `|aim| <= 1°`, once-per-run `250/400/550‰` roll, controller exemptions & 2nd-sample revalidation), and the 12 engine-measured `±1°` hold bands (in cm): `3520` `199–287`, `3530` `83–287`, `3540` `146–287`, `3580` `79–287`, `3590` `161–242`, `3600` `79–259`, `3640` Swinging Neck Breaker `248–287`, `3660` Bulldog `122–242`, `3670/3680` `79–259`, `3700` `79–287`, `3710` `79–290` (keeping collision & `50 cm`/`15 cm` snap bounds unchanged; user approved `248–287 cm` over modifying state-80 collision for the `201 cm` opening).
  - **Gate & parity:** typecheck `0` errors; **1,949/1,949 Vitest in 90 files**; **529 Singles certificates** (**483** front / **529** rear running grapples, **4,186** ground openers, new SHA-256 `eeba7eba18a275d1956034ce39304e1aa6dae734512725a53c638c80562e242c`); **110 M10-08 replays** **55/55 pair deterministic**, 0 gaps/stalls/NaNs/pending>9, SHA-256 `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9` (0 attempts/0 connects in the `88–207 cm` replay fixture; CPU Austin connects cleanly inside `248–287 cm` in Chromium and cold/warm Vitest); static audits & temp Vite build clean (`293` JS chunks, `0` dev-tool chunks, `dist/` untouched); **98/98** dev combat Chromium & **24/24** production Chromium (`0` retries).

- **State map:** Rebuilt `docs/combat/state-diagram.html` with `91/92 → 72/73` whip-hold and `136 → 49` Super Back Drop edges (`build.py`): **214 states (102 implemented), 808 edges, 32 pairs**.

**Next.** Core 1v1 Singles combat and 1v1 move/CPU polish are complete (**102** states, `44/46` Singles running grapples, `21` whip throws + `4` hold continuations, `4,186` certified ground openers). Continue with [Item 2](../HANDOFF.md#next-work-in-order): **Item 2A — Multi-Man / Tag / Triple-Threat / Handicap rules** (`127–133`, `148/149/168/169`, 4P CPU targeting), **Item 2B — Championship / Survival modes & full Persistence S5**, or **Item 2C — Weapons / DQ / Cage (`208/209`, `194–206`) / Ladder (`170–189`)**.

## 57. Remaining 1v1 Move Types Closed Out (`moves.xlsx` audit: slots `217, 218, 225, 265–270, 272–275, 278`; `M1-D1..M1-D15` & `MD-D1..MD-D11`) — 2026-12-19

Auditing all `79` `(position, group)` move types in the user-supplied `moves.xlsx` table identified **14** unwired 1v1 slots (`217, 218, 225, 265–270, 272–275, 278`; with the other non-wired rows being the 5 multi-man double-team move types and `entryway_taunt` `224`). Under Orca Run `run_ffac29e809b9`, all three Phase A deliverables merged onto `main` — contract audit (`codex` `gpt-6.2-sol`: [MISSING-1V1-MOVES-CONTRACT-AUDIT.md](MISSING-1V1-MOVES-CONTRACT-AUDIT.md), `b366b6b0`, merged `8e6c72b6`) and two headless Blender 5.0.1 skinned-mesh packets & specs (`gemini`/`antigravity` after Claude weekly-limit fallback: [missing-1v1-part1-packet.md](../animations/missing-1v1-part1-packet.md) / [MISSING-1V1-PART1-SPEC.md](MISSING-1V1-PART1-SPEC.md), `6e898b19`, merged `573caa0e`; [missing-1v1-dives-packet.md](../animations/missing-1v1-dives-packet.md) / [MISSING-1V1-DIVES-SPEC.md](MISSING-1V1-DIVES-SPEC.md), `7fe246b8`, merged `10138319`) — and the user approved all recommended decisions (`M1-D1..M1-D15`, `MD-D1..MD-D5`, `MD-D6(a)` empty-268 no-op, `MD-D7` state-117 exit rebase, `MD-D8..MD-D11`), closing out every playable 1v1 combat move type in `moves.xlsx` (`+8` implemented states, `102 → 110`).

- **Phase B1 — Standing, Apron Kick & 2nd-Rope Moves (`slots 217, 218, 225, 270`; `M1-D1..M1-D15`):** Claude `Opus 5.5` commit `d08844f5` (merged `4e8bfe91`).
  [Spec](MISSING-1V1-PART1-SPEC.md) · [Packet](../animations/missing-1v1-part1-packet.md)
  - **Slot `217` (Recovering attack, state `37`, 11 clips `15726–15736`):** Wired human-only `R + B` in state `79` (`STATE.GETTING_UP`, excluding quick recovery `78`) latched across phase 1 to per-file `12157` entry samples (`1.9–9.1 cm` entry seams vs `10–49 cm`), with `CS-D9` kneel-rise for `endCode 2` and lying `49` for Jumping Wheel Kick (`15729`, `endCode 46`). Already preloaded (`+0`).
  - **Slot `218` (Apron attack to inside, state `31`, 3 clips `16861–16863`):** Registered state `31` (`STATE.APRON_ATTACK_INSIDE`), human-only apron `B` trigger with Strategy A on-demand staging (`+0` startup preload), keeping inward `b.yaw` (no `+180°` flip), `HIT.STRONG` + state-`31` guard-block branch (no standing counter), and `48 → 11745 → 1` exit.
  - **Slot `225` (Walking style, 12 clips `17512–17523`):** Confirmed entrance-only single-direction forward cycles with no match reader; closed with zero engine wiring.
  - **Slot `270` (2nd-turnbuckle flying attack, state `116`, 5 clips `16813–16817`):** Registered state `116` (`STATE.SECOND_ROPE_DIVE`), corner `A` trigger with lying ring focus, Strategy A on-demand staging (`+0`), `66.0 cm` stand facing corner (`+180°` body yaw clamped `±20°`), per-file `DV-D7` aim offsets with `minTravel = 0`, exit pelvis rebase (`0–1.0 cm` exit step), `12157` kneel-rise / `49` lying exits, no `DIVE_OUTCOMES` or auto-pin; added `31, 32, 116` to `ATTACK_LEAVES` in `perception.ts`; zero `animations.json` / `strikeClipFiles` edits.
  - **Gate & re-probe:** typecheck `0` errors; **1,997/1,997 Vitest in 91 files** (adding `missing1v1Part1.test.ts` 48 tests); real state-`116` re-probe verified all 5 files (`16813–16817`); `529` Singles certificates (`eeba7eba...`) and `110` M10-08 replays (`4fe3acbc...`) byte-identical; `+0` startup preload (`537` Match Dev / `914` Singles); **101/101** dev combat Chromium (`0` retries, adding 3 real-input cases).

- **Phase B2 — Rope, Apron & Springboard Dives (`slots 265–269, 272–275, 278`; `MD-D1..MD-D11`):** Codex `gpt-6.2-sol` commit `6fafb3fb` (merged `166e184a`).
  [Spec](MISSING-1V1-DIVES-SPEC.md) · [Packet](../animations/missing-1v1-dives-packet.md)
  - **Data & engine (new `src/data/combat/ropeApronDives.ts`, `turnbuckle.ts`, `locomotion.ts`, `strikeInput.ts`, `strikeCombat.ts`, `types.ts`, `cpu/perception.ts`, `strikePreview.ts`):** Registered 6 human-only dive states (`113` `265/266/267` running rope dive + zero-damage diving taunt; `114` `268` ring-to-floor rope dive with empty-slot no-op `MD-D6(a)`; `115` `269` ring springboard; `118` `272` apron running dive; `119` `273/274/275` apron/ringside springboard; `120` `278` running-at-rope springboard) in `Turnbuckle`, `Locomotion.physics` bypass, and `ATTACK_LEAVES`; implemented Models **R** (pure root motion + 2-clip `113` step-2 chains), **A** (bounded flight-window correction + `clipDrop` + top-rope hand-plant launch offsets), and **D** (`reversed` closed-flight code travel), 1D apron running on the `11745` track (`12.0 u/upd`, `MD-D5`), `12157` kneel-rise (`endCode 2`) & `DV-D1..D5` reuse, and dive-exit `rebasePelvis` applied to all six new states plus existing state **`117` (`271`, `MD-D7`)**; zero `animations.json` / `DIVE_OUTCOMES` edits and Strategy A `+0` startup preload (`537` Match Dev / `914` Singles).
  - **Gate & parity:** typecheck `0` errors; **2,029/2,029 Vitest in 92 files** (adding `missingDives.test.ts` 32 tests); **529 Singles certificates** (`483` front / `529` rear running grapples, `4,186` ground openers, SHA-256 `eeba7eba18a275d1956034ce39304e1aa6dae734512725a53c638c80562e242c`) and **110 M10-08 replays** (`55/55` deterministic pairs, `396,000` updates, SHA-256 `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9`) byte-identical; static audit & temp Vite build clean (`293` JS chunks, `0` dev-tool chunks, `dist/` untouched); **105/105** dev combat Chromium (adding 4 real-input cases) and **24/24** production Chromium (`0` retries).

- **State map:** Rebuilt `docs/combat/state-diagram.html` with states `31, 37, 113–116, 118–120` and their links (`build.py`): **214 states (110 implemented), 846 edges, 32 pairs**. Coordinator verified `typecheck` (`0` errors) and `311/311` focused Vitest on merged `main`.

**Next.** Every playable 1v1 combat move type in `moves.xlsx` is now implemented (**110** states). Continue with [Item 2](../HANDOFF.md#next-work-in-order): **Item 2A — Multi-Man / Tag / Triple-Threat / Handicap rules** (`127–133`, `148/149/168/169`, 4P CPU targeting, 5 double-team move types), **Item 2B — Championship / Survival modes & full Persistence S5**, or **Item 2C — Weapons / DQ / Cage (`208/209`, `194–206`) / Ladder (`170–189`)**.
