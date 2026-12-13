# Back-hold Run option packet ("rear-corner whip")

Reviewed **2026-12-12** on `2d050314` with Blender 5.0.1 (headless, factory
startup, nothing saved) and the unchanged runtime. It answers the open
"rear-corner whip" evidence item in the
[handoff](../HANDOFF.md#next-work-in-order) and
[decision log §40](../combat/IMPLEMENTATION-DECISIONS.md#40-wave-5-package-k-and-blend-d9--2026-12-08).
No `src/`, test, catalog or schema file changed.

Reproduce everything (about one minute) from the repository root:

```sh
docs/animations/back-hold-run-option-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](back-hold-run-option-packet/analysis.json) | Current option behavior, hold and candidate survey, chain search, and the full 5,789-GLB scan |
| [lockup_family_classification.jpg](back-hold-run-option-packet/screenshots/lockup_family_classification.jpg) | Both hold loops and all eight distinct unreviewed lock-up-family pairs, each anchored to the hold it starts from |
| [scripts/](back-hold-run-option-packet/scripts) | Option probe (Vitest), survey, joints-only scan, chain search, Blender tile renderer, and sheet and output builders |

## 1. Summary

1. **There is no rear-corner whip in the source.** `C-Down` (Run) from any
   back hold, in the corner or not, is the **back-hold Run option, states
   `127/128`**, not an Irish whip. **The user confirmed (2026-12-12) that it
   restrains the opponent so another wrestler can attack them.** The source
   tables agree with that. The actor can walk at the slow-walk speed
   (1.5 u/upd, flag `0x20`), presumably to bring the opponent to a partner,
   and the state can return to `81/82`. The receiver mashes against a type-5
   stun. No animation file is traced for either state, which suggests the
   back-hold loop keeps playing. **The user also confirmed two related lock-up
   options.** Back `C-Up` (`129/130`) lifts the opponent onto the shoulders for
   a partner's aerial move, such as the Doomsday Device. Front `C-Up` throws a
   defender near the ropes out of the ring, with the D-pad held toward those
   ropes. From the floor near the ring, with the D-pad held toward the ring, it
   rolls the defender back in. HFSM-BLUEPRINT §5's "C-Up: tag and partner
   logic" is therefore incomplete.
2. **No animation exists for it.** An exhaustive scan of all 5,789 GLBs found
   200 clips that start within 6 cm of a back-hold or back-corner-hold half.
   Only 9 of them loop. Apart from the two approved static hold loops, none is
   a walking hold: the 3 loops with stepping feet are move parts or a solo
   weapon walk. This agrees with Package K's corner search, which found no
   back-corner whip clip.
3. **None of the unreviewed lock-up-family clips is `127/128`.** `11929–11950`
   classify as back-hold turn-outs, front-lock-up spins, a pick-up from the
   mat, and a **front** crouched tie-up chain (`11945–11950`). That chain feeds
   `15456–15459`. *Correction 2026-12-13:* those are the unused Test of
   Strength moves (records 735/736), not the style-4 flurry
   ([Test of Strength packet](test-of-strength-packet.md)).
4. **Today, five ordinary lock-up buttons end a production match.** In an
   ordinary hold, front `C-Up` and `C-Right` and back `C-Down`, `C-Up` and
   `C-Right` each stop the simulation with "Missing lock-up option". In
   Production Singles that stop shows **"Match interrupted"** (MODE-D9). The
   back-corner and mid-rope `C-Down` cases do the same (`packageK.test.ts`).
   Humans can press all of these buttons with the default mappings. The CPU
   never does, because its action certificates exclude these options.

## 2. Source facts

| Fact | Source | Status |
|---|---|---|
| `C-Down` (Run) from the front picks Irish whip `11/12`; from behind it picks `127/128` | [HFSM-BLUEPRINT §5](../combat/HFSM-BLUEPRINT.md), pick table | Confirmed |
| State `127`: back-hold Run option, actor; entered from `81` back + Run; multi-step; static setter targets `81 82`; no sample animation | `nm-player-states.csv` row 127 (handler `0x80119e00`) | Confirmed |
| State `128`: receiver; accepts **mash**; stun **type 5**; no sample animation | `nm-player-states.csv` row 128 (handler `0x8011a06c`) | Confirmed |
| `127` moves at the slow walk, flag `0x20`, **1.5 u/upd** (0.45 m/s) | `nm-movement.csv` row 21, [MOVEMENT §3.5](../combat/MOVEMENT.md) | Confirmed |
| Type 5 stun: `(200 + AttackerSpirit/2 − Spirit/4 − Health) / 2`; 0 in Special! | [HFSM-BLUEPRINT §7.1](../combat/HFSM-BLUEPRINT.md) | Confirmed formula; VPG Special! decision |
| The `127/128` exit rule, the effect of a mash, walking direction control, and rope or corner behavior | none | **Not traced** |
| `127/128` restrains the opponent for a partner's attack | user, 2026-12-12 | **User-confirmed game behavior** |
| Back `C-Up` = `129/130` shoulder carry for a partner's aerial (e.g. Doomsday Device); the receiver's setter targets include `95/96` (chained back grapple) | user, 2026-12-12; `nm-player-states.csv` rows 129/130 | **User-confirmed**; animation untraced |
| Front `C-Up` + D-pad toward the near ropes throws the defender out of the ring; from the floor, + D-pad toward the ring rolls them back in | user, 2026-12-12 | **User-confirmed**; no source state is named. Candidate receiver clips: falling over the top rope kinds 3–9 (`12145–12152`, `12908–12911`) and rolling under the ropes kinds 1–6 (`11852–11857`, `13018/13019`); throwing-actor clips unidentified |

The type-5 stun is 0 for a fresh receiver (Health 255, Spirit 50, attacker
Spirit 50). It is 42 updates at Health 128 and 74 at Health 64.

## 3. Identity evidence

**Holds.** The back hold `11909/11910` (`[0,0,0.47]/0`) and the back-corner
hold `11917/11918` (`[0,0,0.38]/0`) are static loops. Their loop closure is
1.4/1.3 cm and 0.4/0.6 cm, and their feet move 2.9–4.5 cm.

**Exhaustive scan** (`scan.py`). A joints-only glTF decoder reproduces
`rig_tools.decode_clip` exactly (0.0 m difference on all four hold files) and
read all 5,789 GLBs with zero failures in 12 s. The table counts clips that
start within 6 cm (pelvis-relative mean joint distance) of a back-hold or
back-corner-hold half:

| Criterion | Count | Files |
|---|---:|---|
| Start in a hold | 200 | Mostly back and back-turnbuckle moves (full list in `analysis.json`) |
| … and loop (closure ≤ 8 cm) | 9 | `11909`, `11910`, `11917`, `11918`, `12057`/`12063` (stuck-in-the-corner receiver loops), `14739`, `15701`, `12404` |
| … and step (a foot moves ≥ 12 cm) | 3 | `14739` (Multiple German Suplex segment), `15701` (Super Back Drop reversal target, travels 38 cm), `12404` (solo walk holding a weapon, 5.9 cm from the corner actor) |

None of the three stepping loops is a two-person walking hold. A `127/128`
clip, if the game had one, would be such a loop.

**Unreviewed lock-up family** (`survey.py`, `chains.py`; the sheet anchors each
pair to the hold its actor starts from):

| Pair | Starts from (pose distance) | Ends in (pose distance) | Classification |
|---|---|---|---|
| `11933/11934` kind 13 | back hold (actor 3.2 cm, receiver fit 2.4 cm) | front-move start poses (0.9 cm) | Back-hold turn-out (prior release candidate) |
| `11935/11936` | back hold (1.2 / 1.3 cm) | front-move start poses (1.0 cm) | Back-hold turn-out (prior release candidate) |
| `11929/11930` kind 5 | front lock-up (`11930` ← `11905` end, 1.1 cm) | crouch, 10–15 cm from pick-up approaches | Front lock-up spin (listed gap, kinds 5/6/13) |
| `11937/11938` kind 6 (= `11939/11940`) | front lock-up (actor 1.9 cm, receiver at 0.71 m / −177°) | crouch, 10–14 cm | Front lock-up spin |
| `11941/11942` (= `11943/11944`) | mat poses (15–17 cm) | back-grapple receiver poses (0.9 cm) | Pick-up from the mat into a back hold |
| `11945/11946` | front lock-up (`11913`/`11905` end, 3.4–4.2 cm) | `11947`/`11949`, `15456`/`15458` (1.7 cm) | Front crouched tie-up entry |
| `11947/11948` | `11945`/`11949` end (1.2–2.0 cm) | Double Wrist Arm Salto `15456/15457` (1.0 / 0.4 cm) | Static crouched tie-up loop (closure 0.0 cm) |
| `11949/11950` | `11947` end (1.5 cm) | `11947` again (1.2 cm), `15456`/`15458` | 194-sample tie-up exchange that returns to the crouch |

The `11945–11950` chain sits between the front lock-up and the Test of
Strength moves (Double Wrist Arm Salto `15456/15457`, Footwork Reversal Throw
`15458/15459`). It is not `127/128`. *Correction 2026-12-13:* this packet first
called them the style-4 flurry moves. No Mercy never plays the chain
([Test of Strength packet](test-of-strength-packet.md)).

## 4. Current behavior

`option_gaps.probe.ts` reuses the `tests/combat/backCornerCounter.test.ts`
harness. It enters each hold, positions for six updates, then taps one option
button:

| Hold | `C-Down` | `L` | `C-Up` | `C-Right` |
|---|---|---|---|---|
| Front (ordinary) | Irish whip `11/12` (`11981/11982`) | Corner hang `62/63` (`12074/12075`) | **Missing lock-up option** | **Missing lock-up option** |
| Back (ordinary) | **Missing lock-up option** | Ignored (ineligible), hold continues | **Missing lock-up option** | **Missing lock-up option** |

`tests/combat/packageK.test.ts` pins the same gap for back-corner and
rope-lean (state `23`) `C-Down`. `backCornerCounter.test.ts` pins it for back
`C-Down`/`C-Up`. `projectLockupPick` emits these options before it considers a
move, so pressing `C-Up` together with A also stops the match. Production
Singles runs `StrikePreview` through `matchBootstrap`. `MatchSession.update`
fails the attempt on any named gap. The default keyboard and gamepad maps bind
all four C-buttons.

## 5. Decisions

**User decision, 2026-12-12:** BH-D1 as recommended, with the corrected identities in §1–§2. BH-D2 as
recommended: every unbuilt lock-up option is ineligible in every session. BH-D3: `127/128` and `129/130` are not
built for singles and move to the multi-man rules. Front `C-Up` gets its own evidence slice. Integration goes to the
single `src/` writer (Codex gpt-6.2-sol) under §6.

- **BH-D1: record the identity.** **Recommended:** rename the backlog item
  "rear-corner whip" to "back-hold restraint `127/128` for a partner's attack
  (multi-man; no clip; exit and mash rules untraced)". Add "back-hold shoulder
  carry `129/130` (multi-man)" and "front `C-Up` throw out of / roll into the
  ring (singles; needs an evidence slice)". Keep the Package K conclusion that
  no back-corner whip exists. Alternative: none. The source tables, the scan
  and the user's game knowledge agree.
- **BH-D2: unimplemented lock-up options in play.** These are back `C-Down`
  (restraint `127/128`, multi-man), back `C-Up` (shoulder carry `129/130`,
  multi-man), front `C-Up` (throw-out/roll-in, singles, not yet built),
  `C-Right` (`208/209`, mapping untraced), and corner or rope-lean `C-Down`
  without a reviewed route.
  - **Recommended:** make each one ineligible before the priority decision,
    as back-hold `L` already is. The button is ignored, a move or another
    eligible option pressed with it wins, and the hold and its pick timer
    continue. This removes the reachable production interruptions without
    inventing behavior. Every session keeps the gaps documented in the handoff
    backlog.
  - Alternative: make them ineligible only in directed sessions (Match Dev
    Tool and Production Singles), and keep the sandbox's strict pause.
  - Alternative: keep the strict gaps; production keeps interrupting.
- **BH-D3: building `127/128` now.** **Recommended:** do not build it yet. No
  animation exists, and the exit rule, mash effect and direction control are
  untraced. Alternative: an approved stand-in. It would loop the static back
  hold `11909/11910` and use the existing MOVEMENT §3.7 shared pair walk at
  1.5 u/upd in the stick direction. It would stay stationary in the corner,
  where the walk delta is already `{0,0}`. The receiver would mash against the
  type-5 timer and both would return to `81/82` at expiry. It would need user
  approval of each of those untraced rules.

## 6. Integration contract (for BH-D2 recommended)

Single writer: `src/` and tests.

- Production paths: `src/game/combat/grappleRules.ts` (`projectLockupPick`,
  `lockupPick`) and the shared eligibility source. `PositionPairs.lockupOption`
  in `src/game/combat/positionPairs.ts` decides availability today. The
  projection must use the **same** predicate, for example an `optionAvailable`
  hook beside `outsideSlot`, so the human pick, the CPU legal actions in
  `src/game/combat/cpu/actions.ts` and the runtime never disagree. Keep the
  approved priority: finisher steal, then Run → L → C-Up → C-Right → A → B,
  skipping ineligible options.
- Implemented options stay unchanged: front `C-Down` whip `11/12` with its
  D-pad corner, the true front-corner whip `11991/11992` and resisted
  `11993/11994` (`PK-D8`/`PK-D9`), corner hang `L`, and apron rules.
- Tests: change the three "Missing lock-up option" expectations
  (`backCornerCounter.test.ts` "keeps rear options explicit", `packageK.test.ts`
  back-corner and rope-lean `C-Down`) to "ignored, hold continues, pick timer
  decrements". Add front/back × `C-Down`/`C-Up`/`C-Right` rows, plus the
  `C-Up`+A and `C-Right`+B combinations, which must pick the move. The
  existing `grappleRules.test.ts` priority table must hold for eligible
  options.
- Gate: typecheck, `npx vitest run --maxWorkers=2` (110 M10-08 replays and 529
  Singles certificates), a temporary-output Vite build, and both Chromium suites.

## 7. Carried forward

- **Front `C-Up` throw-out and roll-in (singles).** Identify the throwing and
  rolling actor clips, pair them with the receiver falls (`12145–12152`,
  `12908–12911`) and rolls (`11852–11857`, `13018/13019`), and measure rope
  contact, placement and the D-pad direction gate. Until that slice lands it
  falls under BH-D2.
- **Multi-man options.** Restraint `127/128`, shoulder carry `129/130` and
  their partner attacks, including the Doomsday Device and the
  `moves/double-team/` family, belong to the multi-man rules specification
  (handoff next-work item 2).

- **Mid-rope whip.** A rope-lean (state `23`) receiver uses the front corner
  lock-up `11913/11914`, and the corner whip `11991/11992` starts from that pose
  (3.0 / 3.4 cm, Package K). Only the launch direction is undefined without a
  corner. Measure a straight-across launch and its rope rebound before opening
  it.
- **Style-4 flurry `t0=5`.** Resolved separately (record 639, `15460/15461`,
  FX-D1). The `11945–11950` chain into `15456–15459` is unused Test of Strength
  content ([Test of Strength packet](test-of-strength-packet.md)).
