# State 153 roll-away spec (VPG feature, `MATREC-D8` follow-up)

**Status: Stage A (`RA-D1..D7`, `RA-D9..D14`, `cdc10d93`, [§51](IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16)) and Stage B (`RA-D8` rope roll-out `12141/12142`, `a5c0a348` / `683fe2ab`, [§54](IMPLEMENTATION-DECISIONS.md#54-item-3-batch-5-combat-slices-integrated-stage-b-153-rope-roll-out-ra-d8-whip-catches-9192--chained-handoffs--perch-grabs-136137-ct-d1d9-and-cpu-ai-opt-in-for-batch-34-moves-cpu-d1d8--2026-12-18)) integrated; post-match `RA-D13` remains deferred.** Evidence:
[rollaway-153 packet](../animations/rollaway-153-packet.md) (headless
Blender 5.0.1, `analysis.json`, five contact sheets). This spec supersedes the
pairing, space and exit parts of
[`MATREC-D8`](../animations/continuity-and-mat-gaps-packet.md).

**Source status.**

- **Confirmed.** 153 "rolling sideways on the mat" is entered only from 49,
  when `+0x94&1` is set. Its timing is "anim 15–23"; its inputs and
  `leaves_to` are not traced.
- **Confirmed.** Only the Pinfall result writes `+0x94|=1` (loser; the winner
  gets `|=4`). Slot 235's automatic winner taunt reads `+0x94&4`.
- **Inferred.** No Mercy's 153 is the **pinned loser's post-match roll**,
  not a gameplay move.
- **VPG design.** Every gameplay rule below (trigger, direction, travel,
  exit, space) is VPG design. The clips are No Mercy's roll family.

## Clips and seams (packet §2–§5, §8)

| Role | Clips | Measured |
|---|---|---|
| Entry, face up (half roll to face down) | `12135` (own right, −X), `12137` (own left, +X) | authored travel 0.49 / 0.51 m; lying `12520` → entry 6.5 / 4.3 cm |
| Entry, face down ("gather") | `12136` (= `12138`) | no travel; `12521` → `12136` 5.2 cm |
| Roll cycle (pinned) | `12139` (+X), `12140` (−X), 23 updates, face down → face down | no authored travel; calibrated code travel 1.015 / 1.005 m |
| Posture bridges | kind 1 `12204` (sitting → face up), kind 3 `12229` (all fours → face down) | `12202` → `12204` 1.3 cm, `12227` → `12229` 1.7 cm |
| Idles (unused) | kind 2 `12218`, kind 4 `12243` | sitting / all-fours loops |
| Exit | `12136` **reversed**, then `12158 → 12157` | cycle end → reversed `12136` 2.2–2.9 cm, → `12158` 2.3 cm |
| Roll-out (stage B) | `12141` (+X), `12142` (−X), unnamed, 45 samples | roll under the bottom rope, 0.93 m drop, lands face up |

The full-roll chain is `12135 → 12139 → 12136 rev → 12158 → 12157`. Its
handoffs are 4.3/13.5, 2.2/6.8, 2.3/5.2 and 10.1/12.4 cm (mean/max). The
direct exit `12139 → 12158` that this replaces is **19.8/75.6 cm**.

## Decisions (awaiting approval)

- **RA-D1 Scope.**
  - **Recommended:** build 153 as a **player roll-away from 49** (VPG design)
    now. Keep No Mercy's post-match loser roll as a later, optional
    presentation (RA-D13).
  - **Alternatives:**
    - (b) Build only the post-match loser roll: source-faithful, no gameplay
      change.
    - (c) Leave 153 as an explicit gap (`selectGetUp = 79`, today).
- **RA-D2 Trigger.**
  - **Recommended:** the roll is chosen in `selectGetUp`, the update 49's
    get-up countdown reaches 0 (the instant 79 would start), **if a D-pad
    direction is held** (`w.pad.down` direction bits).
    - No direction held: 79 as today.
    - A tilted stick still holds the count at 0 first (source rule,
      unchanged).
  - **Why:** it adds no new timer and no RNG draw, and 49's mash / count
    rules stay untouched. The roll replaces the get-up rather than
    shortening the down time.
  - **Alternatives:**
    - (b) **Early roll:** a D-pad tap allowed while `getUp ≤ N`. It escapes
      sooner, changes the get-up balance, and needs a timer rule.
    - (c) A dedicated button (for example L) at expiry.
- **RA-D3 Direction.**
  - **Recommended:** the held D-pad is a **world** direction (`dpadDirection`:
    Up +Z, Right +X, Down −Z, Left −X, as movement). Project it on the body's
    lateral axis `X̂ = rotate({x: 1, y: 0, z: 0}, body.yaw)` (clip +X):
    - `s = dot(unit(d), X̂)`. Roll toward −X when `s ≤ −0.5`, toward +X when
      `s ≥ 0.5`.
    - When `|s| < 0.5` (direction along the body), roll **away from** the
      focused opponent: `side = −sign(dot(focus.pelvis − pelvis, X̂))`, or
      the nearest other wrestler on the same surface. With no opponent, or a
      zero dot, play 79.
  - **Alternatives:**
    - (b) Always roll away from the opponent; any D-pad direction only
      triggers.
    - (c) Camera-relative D-pad (not how VPG movement works).
- **RA-D4 Plans by posture** (packet §8). Each plan is a `RecoverySequence`
  ending in `12158 → 12157`, so 153 always ends in 48 like 79. Travel is
  body-local cm at the entry yaw (x lateral, z along the body); lead is the
  space the body needs beyond its end pelvis (RA-D9).

  | Posture (`w.posture`) | Side | Full plan | Half plan | Travel (x, z) | Lead |
  |---|---|---|---|---|---:|
  | face up | −X | **R1** `12135, 12139, 12136r, 12158, 12157` | **R0** `12135, 12136r, 12158, 12157` | R1 (−152.5, +40), R0 (−51, +40) | 84 / 85 |
  | face up | +X | **L1** `12137, 12140, 12136r, 12158, 12157` | **L0** `12137, 12136r, 12158, 12157` | L1 (+149.5, +40), L0 (+49, +40) | 76 / 76 |
  | face down | +X | **D1** `12136, 12139, 12136r, 12158, 12157` | — | (+103.5, −40) | 84 |
  | face down | −X | **D1L** `12136, 12140, 12136r, 12158, 12157` | — | (−98.5, −40) | 76 |
  | sitting (code 44) | ±X | `12204` + the face-up plan | `12204` + the face-up half plan | face-up travel + (0, −13) | same |
  | all fours (code 45) | ±X | `12229` + the face-down plan | — | face-down travel + (0, +10) | same |

  - **Order:** full plan if it fits, else the half plan (face up / sitting
    only), else 79.
  - **Alternatives:**
    - (b) Half rolls only (smaller space need, 30 extra updates instead of
      53).
    - (c) Face up only; face down / sitting / all fours get 79.
- **RA-D5 Links: pairing, turn and rebase** (amends MATREC-D8).
  - **Recommended:**
    - **`12135 → 12139`** and **`12137 → 12140`**, each with a **180° yaw
      turn plus `rebasePelvis`** at the phase start (4.3/13.5 and 4.3/9.3 cm;
      as-is ≈ 98 cm).
    - Face down `12136 → 12139/12140` needs no turn.
    - The half roll's reversed `12136` follows `12135/12137` with the same
      180° turn.
  - **Why the pairing changed:** MATREC-D8's `12135 → 12140` is 1.4 cm
    closer by pose, but after the turn `12140` rolls back the way the body
    came. Roll sense and travel continue only with `12139`.
  - **Alternative:** (b) MATREC-D8's pose-only pairing. It looks continuous
    for one frame, then the body reverses.
- **RA-D6 Cycle travel.**
  - **Recommended:** the pinned cycles get a **per-update lateral travel
    table** (cm along clip +X, update k uses entry k−1), applied by Recovery
    as `rotate({x: t, y: 0, z: 0}, body.yaw)`:
    - **Calibrated:** 1.057 m per 360° (the authored rate of `12135`,
      `12137` and the roll-outs) × each sample's roll increment.
    - 1.015 / −1.005 m per cycle; torso slide 1.45–1.50 cm per update,
      which matches the authored `12135/12137` (1.1–1.5 cm).
    - `12139`: 5.03, 5.03, 5.01, 5.17, 5.09, 5.13, 5.64, 5.57, 5.59, 5.60,
      6.43, 6.58, 6.18, 5.87, 4.89, 5.18, 2.38, 2.32, 2.20, 2.24, 2.15,
      2.16, 0.
    - `12140`: −4.52, −4.63, −4.73, −4.76, −4.30, −4.77, −4.45, −4.19,
      −3.97, −3.85, −4.61, −4.69, −6.27, −6.16, −6.18, −6.07, −4.55, −4.70,
      −3.24, −3.27, −3.37, −3.25, 0.
  - **Alternatives:**
    - (b) Uniform 4.6 cm per update: same total, slide 1.35–1.94 cm.
    - (c) No-slip: 1.16 / 1.09 m, jittery 0.1–11.6 cm steps.
    - (d) None (today's pinned clip skates 5 cm per update).
- **RA-D7 Exit.**
  - **Recommended:** after the cycle (or after the entry, for half rolls),
    play **`12136` reversed** (15 updates, no travel, rebased). The body
    un-gathers flat face down; then the existing face-down get-up
    `12158 → 12157` runs inside 153.
  - **Cost:** +15 updates. It ends at 48 like 79.
  - **Why:** no GLB chains out of a roll (5,789 scanned).
    - The direct exits are 18–21 cm mean with 75–77 cm arm jumps: to
      `12158`, to 49 `12521`, and `fitLyingPose`.
    - `12245` is 29 / 47 cm.
    - The reversed gather keeps every exit handoff ≤ 2.9 / 8.9 cm.
  - **Alternatives:**
    - (b) Direct `12158` with the DEV-06 render blend: 76 updates, a
      visible 75 cm arm pop.
    - (c) End in 49 lying face down (`12521`, 18 cm). It needs new 49
      re-entry rules: no knockdown count, no type-7 roll, no new timer.
- **RA-D8 Roll-out under the ropes (`12141/12142`), stage B.**
  - **Recommended:** specify now; **build only after separate approval** of
    this decision.
    - When the full ring plan is refused **only** by a rope wall ahead, roll
      out instead. That needs a ring rope side in front, and:
      - face down with the pelvis **60–80 cm** from that rope: `12136 →
        12141/12142`;
      - or face up at **100–110 cm**: `12135/12137 → 12141/12142` turned
        180°.
    - Both also need the pelvis offset along that side within **−160 …
      +140 cm toward the stepped corner** (face up −180 … +120).
    - Then `12153` (turned 180°, rebased) → `12157` on the floor.
  - **Edge fit:** 0 hover updates, ≤ 15 cm platform-edge penetration. The
    landing is 2.9–4.6 cm from `12877` / `12153`.
  - **Costs:**
    - the body crosses the bottom rope by 17–36 cm (the clips roll taller
      than VPG's 0.38 m gap);
    - identity and timing are UNVERIFIED (no CSV row; the 44-update stand-in
      is the GLB's played length);
    - a count-out may start.
  - **Alternatives:**
    - (b) Never roll out: the rope wall refuses the plan and 79 plays.
    - (c) Build it now, without separate approval.
- **RA-D9 Space look-ahead.**
  - **Recommended:** a plan fits when **no wall the travel approaches**
    overlaps a sphere of radius `lead` at the **end pelvis**. That is,
    `dot(T, wall.normal) < 0`, and `wallPush({center: endPelvis + (0, 20,
    0), radius: lead}, wall) !== null` refuses the plan.
    - **Walls:** the body's surface walls — ring rope walls on the ring,
      `ringside.walls` (skirt, steps, barricade, table) on the floor.
    - **Floor posts:** the travel segment must stay ≥ `lead` from every
      `ringside.posts` point.
    - **Opponents:** every other available wrestler on the same surface must
      be ≥ `2 × BODY_RADIUS` (66) from the travel segment.
  - **What it rules out** (packet §7):
    - a full roll fits from the ring centre only along a diagonal;
    - a half roll needs 125–136 cm to the rope ahead;
    - without the check, the lying wall push turns a blocked roll into a
      1–1.6 m skate in place (scenarios B, E, I–K).
  - **Alternatives:**
    - (b) Allow the skate.
    - (c) A fixed MATREC-D8 threshold (≥ 121–130 cm). It is right for half
      rolls only.
- **RA-D10 Eligibility.**
  - **Recommended:** ring (`LOCATION.RING`) and floor (`LOCATION.FLOOR`)
    only, unengaged, after 49's existing blockers (obstructed, opponent
    taunting, opponent running at you).
  - **Not** on the apron: there is no lying wall there, and a roll leaves
    the 0.60 m apron (scenario L hovers 18 cm beyond its edge). Not on
    turnbuckle or other areas.
  - **Alternative:** (b) ring only.
- **RA-D11 Control, CPU and determinism.**
  - **Recommended:** `StrikePreviewHooks.matRoll` (default **off** in the
    sandbox `StrikePreview` and `createMatch`'s undirected path; **on** in its
    directed path, which `createSinglesMatch` always takes).
    - Only `w.control.kind === "human"` wrestlers may select 153.
    - The CPU never does: its 49 policy is a neutral B mash or `EMPTY_PAD`.
      Guarding by control kind as well keeps a later CPU policy change from
      leaking in.
    - Selection uses no RNG.
    - The 110 M10-08 replays (their scripted human taps B with no
      direction) and the 529 certificates must stay byte-identical with the
      hook on.
  - **Alternatives:**
    - (b) Also for the CPU, behind a CPU-SPEC policy rule (a new decision).
    - (c) Sandbox only.
- **RA-D12 Protection and targeting.**
  - **Recommended:** unchanged.
    - 153 is already in `inTransition` (TP-D1–D3) for the whole sequence,
      including its get-up phases, as 79 is.
    - CPU perception reports "down".
    - The lying wall push and body push run through `afterUpdate →
      physics` as for 79.
  - **Alternative:** (b) protect only the rolling phases and make the
    `12158/12157` tail attackable. That needs a step-aware `inTransition`.
- **RA-D13 Post-match loser roll.**
  - **Recommended:** defer.
  - If wanted later: after a pinfall, the director plays R0/R1 away from the
    winner for the loser lying in 49. It would be a detached presentation
    like DIR-D6's slot 235, with the same space check, and no gameplay
    state.
  - **Alternative:** (b) build it with this contract.
- **RA-D14 Data and catalog.**
  - **Recommended:**
    - Preload `12135, 12136, 12137, 12139, 12140, 12204, 12229` with the
      recovery files. All have identities and engine-CSV timing.
    - Build the reversed `12136` as a **runtime clip view** (frames and
      local channels in reverse order, same length 15 and end code). There
      is no new asset or catalog entry.
    - Stage A adds no catalog rows. Stage B adds `unnamed-12141` /
      `unnamed-12142` (catalog + file map). Their timing stand-ins are
      `{length: 44, endCode: 20, endTurn: 0}` and their location code is 2
      (floor). All are UNVERIFIED.
  - **Alternative:** (b) bake a reversed `12136` GLB (an asset change; not
    needed).

## Integration contract

For the TypeScript worker, after approval. "Stage A" is RA-D1–D7 and
RA-D9–D14. "Stage B" is RA-D8, built only if it is approved separately.
Game units are cm and yaw is in degrees. Anchors are listed in
`analysis.json → facts.source`.

### 1. `src/game/combat/animation.ts`

- Add `export function reversedClip(clip: AnimationClip): AnimationClip`.
  - It returns a frozen copy with `id: \`${clip.id}:reversed\``,
    `frames: [...clip.frames].reverse()` and `localChannels` reversed when
    present.
  - `length`, `playedHalfFrames`, `endCode`, `endTurn` and `locationCode`
    are unchanged.
- Unit-tested on `12136`: reversed `frames[k]` deep-equals original
  `frames[14 − k]`, and the `AnimationPlayer` constructor accepts it.

### 2. `src/game/combat/recovery.ts`

- Extend `RecoveryPlayback` (all optional; absent = today's behaviour, so 79,
  50–52 and 49 are unchanged):

  ```ts
  readonly turn?: number;               // degrees added to body.yaw when this phase starts (after the previous clip's endTurn)
  readonly rebase?: boolean;            // after play(): body.rebasePelvis(pelvis drawn on the previous update)
  readonly travel?: readonly number[];  // per-update lateral cm along clip +X; update k adds travel[k-1]
  readonly reverse?: boolean;           // play reversedClip(clip) (cache one reversed clip per file)
  ```

- `recoveryPlayers` keeps its whole-sequence preflight. Store the
  `RecoveryPlayback` beside each prepared `AnimationPlayer`:
  `remainingPhases: { player; playback }[]`, plus the current phase's
  playback on the instance.
- `advance()`: after `rotate(player.advance(), body.yaw)`, if the current
  playback has `travel`, add `rotate({x: travel[player.elapsed − 1] ?? 0,
  y: 0, z: 0}, body.yaw)`.
- `finish(w, match, following)`, when `following` exists:
  1. capture `const pelvis = { x: body.pelvis.x, z: body.pelvis.z }`
     **before** anything changes;
  2. apply `clip.endTurn`, the location code and the end posture (as now),
     then `body.yaw += following.playback.turn ?? 0`;
  3. `match.setState(w, next, w.step + 1)`, then `play(w, following.player)`;
  4. if `turn || rebase`, call `body.rebasePelvis(pelvis)`.
- The first phase is played as now: no turn and no rebase at 153 entry. The
  lying pose and the entry are yaw-aligned (packet §4).
- Throw if a 153 sequence's last phase is not `12157`. That guards the
  "never through CSV code 0 → 48" rule.
- The intermediate `setEndPosture(0)` between roll phases is harmless. It
  happens inside a protected transition, and the final `12157` sets the same
  posture as 79.

### 3. `src/data/combat/matRoll.ts` (new, data)

- Export the plan table of RA-D4 as frozen data:

  ```ts
  { id, posture: "faceUp"|"faceDown"|"sitting"|"allFours", side: -1|1, kind: "full"|"half",
    phases: RecoverySequence, travel: {x, z}, lead }
  ```

  - Phases:
    - entry `{file: 12135|12137|12136|12204|12229, loop: false, rootMotion: true}`
      (`12136` with `rootMotion: false`);
    - cycle `{file: 12139|12140, loop: false, rootMotion: false, travel:
      MAT_ROLL_TRAVEL_1213x, turn: 180 /* after 12135/12137 only */,
      rebase: true /* after 12204/12229 */}`;
    - exit `{file: 12136, loop: false, rootMotion: false, reverse: true,
      rebase: true, turn: 180 /* half plans */}`;
    - `{file: 12158, loop: false, rootMotion: true, rebase: true}`;
    - `{file: 12157, loop: false, rootMotion: true}`.
  - Sitting / all-fours plans prepend the bridge and use `rebase: true` on
    the next phase.
- Export `MAT_ROLL_TRAVEL_12139` / `MAT_ROLL_TRAVEL_12140` (the RA-D6
  tables, 23 entries each). Mark the file `// VPG design:
  ROLLAWAY-153-SPEC RA-D4/RA-D6`.

### 4. `src/game/combat/matRoll.ts` (new, rules; pure, no RNG)

- `matRollSide(w, match): -1 | 1 | 0`, as RA-D3:
  `dpadDirection(w.pad.down)`, the body lateral axis, and the
  away-from-opponent fallback.
- `matRollFits(w, match, plan, geometry): boolean`, as RA-D9:
  - `T = rotate({x: plan.travel.x, y: 0, z: plan.travel.z}, body.yaw)`;
  - surface walls are `geometry.walls` filtered by
    `wall.location & body.loc.bits` on the ring, or
    `geometry.ringside?.walls ?? []` on the floor;
  - floor posts are `geometry.ringside?.posts`;
  - opponent corridor 66.
- `selectMatRoll(w, match, geometry): MatRollPlan | null`, as
  RA-D2/D4/D10/D11:
  - `null` unless the location is ring or floor, the wrestler is not
    engaged, a D-pad direction is held, and the side is ≠ 0;
  - posture from `w.posture` (`sitting && faceDown` = all fours);
  - try full, then half;
  - return the first that fits.

### 5. `src/ui/combat/strikePreview.ts`

- `StrikePreviewHooks`: add `readonly matRoll?: boolean; // ROLLAWAY-153-SPEC
  RA-D11`.
- In the `Recovery` options:
  - `selectGetUp: (w, m) => { if (!hooks.matRoll || w.control.kind !==
    "human") return 79; const plan = selectMatRoll(w, m, this.geometry);
    if (!plan) return 79; this.matRolls.set(w, plan); return 153; }`
    - `matRolls` is a private `WeakMap<Wrestler, MatRollPlan>`.
  - `recoveryPlayback: (w, state) => { if (state === 153) { const plan =
    this.matRolls.get(w); this.matRolls.delete(w); return plan?.phases ??
    null; } … }`
    - The 79 branch is unchanged. A missing plan still reports the
      "recovery animation" gap.
  - Replace the comment `// Roll-away travel and exit are unresolved.` with
    `// VPG design: ROLLAWAY-153-SPEC RA-D2..D9.`
- `blockers`, `forceFifteen`, `lyingPlayback` and `afterUpdate` are
  unchanged.

### 6. `src/data/combat/strikeClips.ts`

- Add `12135,12136,12137,12139,12140,12204,12229` to `recoveryFiles`, with
  the comment `// Mat roll-away, 153 (ROLLAWAY-153-SPEC RA-D14).`

### 7. `src/ui/combat/matchBootstrap.ts`

- In `createMatch`'s `directedHooks`, add `matRoll: hooks?.matRoll ?? true`.
  `createSinglesMatch` always passes a director, so production singles get
  the roll. The undirected path passes `hooks` through unchanged, and the
  sandbox `StrikePreview` default stays off.

### 8. Unchanged

- `transitions.ts` (153 already protected).
- `cpu/perception.ts` ("down").
- `cpu/policy.ts`.
- `animations.ts` in stage A.
- `locomotion.ts` (lying wall radius 0 already applies to 153).

### 9. Stage B only (RA-D8)

- Catalog and file-map rows `unnamed-12141` / `unnamed-12142`.
- In `animations.ts`:
  - `recoveryFallbacks` gets `[12141, {length: 44, endCode: 20, endTurn: 0}]`
    and the same for `12142`;
  - `engineLocationCodes` gets `[12141, 2]` and `[12142, 2]` (all
    `// UNVERIFIED`).
- `matRoll.ts` gets roll-out plans:
  - `12136 → 12141|12142 (rootMotion, rebase)`, or
    `12135|12137 → 12141|12142 (turn 180)`;
  - then `12153 (turn 180, rebase) → 12157`.
- `selectMatRoll` tries them when the full ring plan is refused only by a
  rope wall, inside the RA-D8 gap and band.
- Preload `12141, 12142, 12153`.

### Unit tests (`tests/combat/matRoll.test.ts`, new; plus `recovery.test.ts`)

1. **Direction:**
   - face-up body at yaw 0, D-pad **Left** → plan R1 (first file `12135`),
     **Right** → L1 (`12137`);
   - at yaw 90 (`X̂ = −Z`), **Down** → L1 and **Up** → R1;
   - Up at yaw 0 (along the body) with the opponent at +X → R1 (away).
2. **Posture:**
   - face down + Right at yaw 0 → `[12136, 12139, 12136r, 12158, 12157]`;
   - Left → `12140`;
   - `lastEndCode` 44 → first file `12204`; 45 → `12229`.
3. **Space** (`ringGeometry`):
   - ring centre, roll toward a rope → the full plan is refused (needs
     237 cm, has 230), the half plan is chosen;
   - pelvis 100 cm from the rope, rolling at it → `selectMatRoll` null and
     `selectGetUp` 79;
   - the same spot rolling away → the full plan;
   - floor 80 cm from the skirt, rolling at it → null;
   - apron → null.
4. **Corridor:** an opponent pelvis on the travel segment → the half plan
   or null.
5. **Gates:**
   - no D-pad → 79;
   - a tilted stick holds the count (unchanged);
   - `control.kind === "cpu"` with D-pad Left → 79;
   - `hooks.matRoll` false → 79.
6. **Playback (R1):** from a face-up lying pose at expiry with Left held:
   - state 153 steps 0–4 with files `12135, 12139, 12136, 12158, 12157`;
   - `body.yaw` changes by 180 at step 1 only;
   - then state 48;
   - pelvis lateral displacement −152.5 ± 5 cm;
   - at the rebased handoffs (steps 1–3) the pelvis XZ jump is ≤ 2 cm;
   - the mean joint distance across each handoff is ≤ 5 cm, and ≤ 11 cm at
     the existing `12158 → 12157` seam (pelvis shift 10 cm, as in 79).
7. **Travel tables:** 23 entries each, last 0; sums 101.5 / −100.5 ± 0.1 cm.
8. **Reverse:** `reversedClip` (as §1), and the `12139` end → reversed
   `12136` first frame mean joint distance ≤ 3 cm.
9. **Protection:** `inTransition(w)` is true at every 153 step, and
   `strikeGeometry` never targets the roller.
10. **Preload:** `strikeClipFiles` contains the seven files.
11. **M10-08** (`tests/combat/cpuIntegration.test.ts`):
    - the 110 replays and 529 certificates are unchanged with
      `matRoll: true`;
    - no wrestler enters 153 in any replay.

### Browser test (`tests/browser-combat/match-dev-tool.spec.ts`)

- Add: "real P1 input rolls away from 49 and stands up".
- Drive P1 into 49 with the dev harness, as the existing pinfall test does.
- Hold **D-pad Left** through the get-up expiry, then assert, with no
  combat gap reported:
  - state 153 appears;
  - the first clip is `12135` or `12137`, by facing;
  - P1 ends in 48 → 1;
  - the pelvis moved ≥ 40 cm sideways.
- Repeat with no direction held: state 79 (regression).

### Gate

- `npx vitest run --maxWorkers=2`: the existing count plus the new tests.
  M10-08: 110 replays, 529 certificates.
- `npm run typecheck`.
- `npx vite build --outDir <tmp> --emptyOutDir`. Do not write to `dist/`.
- Dev Chromium: `npx playwright test --config playwright.combat.config.ts`
  with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` exported.
- Docs (the integrating worker's commit):
  - this spec's status;
  - `IMPLEMENTATION-DECISIONS.md` (RA-D record; MATREC-D8 superseded);
  - `HANDOFF.md` next-work.

## Open questions

1. **Trigger:** expiry only (RA-D2), or an early roll as well?
2. **Protection:** a full roll is protected for 91 updates (3.0 s), against
   38 for a plain get-up. Should the get-up tail be attackable (RA-D12 b)?
3. **CPU:** should the CPU roll away (RA-D11 b)? It would need a new
   CPU-SPEC policy rule and new replays.
4. **Roll-out:** approve RA-D8 (the roll under the ropes, with bottom-rope
   clipping and UNVERIFIED `12141/12142`)?
5. **Sitting / all fours:** roll after the kind 1/3 bridges (RA-D4), or play
   79 from those postures?
6. **Post-match:** should the pinned loser roll away after the bell (RA-D13,
   the No Mercy use)?
