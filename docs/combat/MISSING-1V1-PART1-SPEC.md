# Missing 1v1 Moves, Part 1: Slots `217`, `218`, `225`, and `270` (`M1-D1..M1-D15`)

**Status: integrated on `main` (`M1-D1..M1-D15`, commit `d08844f5`, merge `4e8bfe91`, 2026-12-19, Orca Run `run_ffac29e809b9`).**

- **Evidence packet.** [missing-1v1-part1-packet.md](../animations/missing-1v1-part1-packet.md), with machine-readable measurements and `proposed_data` in [analysis.json](../animations/missing-1v1-part1-packet/analysis.json) and multi-angle skinned-mesh contact sheets in [screenshots/](../animations/missing-1v1-part1-packet/screenshots/).
- **Base commit.** `main` `cb5da70c` (post-§56, 1,949/1,949 Vitest, 110 M10-08 replays at `4fe3acbc...`, 529 Singles certificates at `eeba7eba...` with 4,186 ground openers, 914 Singles / 537 Match Dev startup files).
- **Tooling.** Headless Blender 5.0.1 (`--factory-startup`, no MCP socket) on canonical Form L skinned meshes (`steve_austin.glb` / `aki_man.glb`, max joint error `6.7e-08 m`) and RAW is WAR B2 ring meshes (`ring-standard.glb`), paired with a read-only Vitest engine probe (`scripts/engine.probe.ts`).

Labels follow project convention: **Data** / **Measured** cite the packet and source CSVs; **VPG design** marks rules the source does not specify (implemented with `// UNVERIFIED: MISSING-1V1-PART1-SPEC M1-Dn`).

## Summary

| Slot | Move type | State | Scope & roster | Proposed outcome | Strategy A / eager preload | Decisions |
| --- | --- | --- | --- | --- | --- | --- |
| `217` | Recovering attack ("ducking strike") | `37` (registered, unreachable) | 11 clips (`15726–15736`), `64/64` roster, `23/23` Singles | Wire human-only `R` held + `B` pressed in `79`, latched to per-file `12157` sample; CS-D9 kneel rise for code `2` & lying `49` for code `46` | `+0` / `+0` (already in `soloStrikeSlots`) | `M1-D1..M1-D4` |
| `218` | Apron attack to inside | `31` (unregistered) | 3 clips (`16861–16863`), `64/64` roster, `23/23` Singles | Register state `31` on apron `B` handler, keep inward `b.yaw` (no `+180°` flip), guard block without counter, return via `48 → 11745 → 1`, human-only on-demand | `+0` / `+2` Singles (`+1` Match Dev) | `M1-D5..M1-D7` |
| `225` | Walking style | `—` | 12 clips (`17512–17523`), `64/64` roster, `23/23` Singles | **Close as entrance-only.** Single-direction forward cycles with no match reader and no entrance director; zero wiring | `+0` / `+5` Singles (`+1` Match Dev) | `M1-D8` |
| `270` | 2nd-turnbuckle flying attack | `116` (unregistered) | 5 clips (`16813–16817`), `32/64` roster, `15/23` Singles | Register state `116`, corner `A` trigger with lying ring focus, `66.0 cm` stand facing corner (flag-8 turn), per-file aim offsets with `minTravel = 0`, exit pelvis rebase, no `DIVE_OUTCOMES` / no pin, human-only on-demand | `+0` / `+3` Singles (`+1` Match Dev) | `M1-D9..M1-D13` |
| All | CPU, perception, catalog, gates | `31`, `32`, `37`, `116` | Zero catalog changes (all 31 clips are solo actor clips; zero `raw` fields) | Human-only in Phase B; add `31`, `32`, `116` to `ATTACK_LEAVES`; re-probe real state `116`; keep M10-08 & 529 certs unchanged | `+0` (`914` Singles / `537` Match Dev) | `M1-D14..M1-D15` |

---

## Decisions awaiting approval

### M1-D1 · Slot `217`: state-`79` trigger, latching, and exclusion of quick recovery `78`

- **Recommended.**
  - Wire slot `217` (state `37`, `STATE.RECOVERING_ATTACK`) into `Recovery.recovering` (`src/game/combat/recovery.ts:301`) via a new optional hook `recoveringAttack?: (w: Wrestler, match: Match) => boolean` alongside `gettingUpTaunt`.
  - **Trigger.** Human-only (`w.control.kind === "human"`), in state `79` (`STATE.GETTING_UP`), not in an engagement, `R` held (`w.pad.down & BUTTON.R`) and `B` pressed (`w.pad.pressed & BUTTON.B`), with `availableAttack(w.moveset, 217, catalog)` present.
  - **Latching (VPG design).** Because getting up (`79`) plays a first phase (`12153` / `12158` / `12220` / `12245`) followed by the 11-sample kneel rise `12157`, a valid `R + B` press during phase 1 or during phase 2 before the clip's `M1-D2` entry sample **latches** per wrestler for the current `stateRevision` and fires automatically on the update `12157` reaches its target sample (without requiring the player to keep holding `R` or `B` across the phase boundary). Any state exit or revision change clears the latch.
  - **Priority.** Check `recoveringAttack` before `gettingUpTaunt` (`recovery.ts:301`); the two inputs are disjoint in practice (`R + B` vs stick tilt), and a latched recovering attack suppresses `gettingUpTaunt` until it launches.
  - **Quick recovery `78` excluded.** Do **not** trigger state `37` from state `78` (`STATE.QUICK_RECOVERY`).
- **Evidence.**
  - **Data:** `nm-slot-map.csv` row `217` (`[Confirmed]`, `0x8013FBB8`): `79 getting up -> 37`, *"While getting up, hold R and press B"*, *"before the get-up window +0xB2 runs out (R + A instead -> grapple attempt 80 step 7)"*.
  - **Data:** `nm-player-states.csv`: state `79` lists `37` in `static_setter_targets` (`27 37 48 80`), whereas state `78` (`0x8013f9dc`) lists `27 70 71 81 82` and never sets `37`.
  - **Measured:** Entering immediately at the end of phase 1 (`12153` face-up) produces `10.3–44.1 cm` entry seams (`9.2–48.8 cm` after face-down `12158`), whereas waiting for the per-clip `12157` sample cuts seams to `1.9–9.1 cm` (`20.5 cm` for Jumping Wheel Kick; `analysis.json` `measured.217`).
- **Alternatives.**
  1. Fire immediately on the `R + B` press during phase 1 (`12153`/`12158`). Rejected: produces up to `48.8 cm` instantaneous pose pops when transitioning from a half-risen or lying posture into standing/kneeling attack frames.
  2. Only accept `R + B` during phase 2 (`12157`) with no phase-1 latch. Rejected: `12157` is only 11 updates (0.37 s) long, and kneeling-start moves fire at sample `0` or `1`, leaving a 1–2 frame (33–67 ms) human input window.
  3. Also allow `R + B` in quick recovery `78`. Rejected: contradicts `nm-player-states.csv` and `78` plays only `12153` without `12157`.
- **Open questions.**
  - The source `+0xB2` get-up window length and whether the ROM itself latches phase-1 presses are untraced. Is the VPG latch-through-phase-1 design acceptable?
- **Gate impact.**
  - CPU: none (human-only).
  - M10-08: unchanged (`4fe3acbc...`).
  - 529 certificates: unchanged (`eeba7eba...`).
  - Startup preload: `+0` under both Strategy A and eager (slot `217` is already in `soloStrikeSlots` at `src/data/combat/strikeClips.ts:20`).

### M1-D2 · Slot `217`: per-file `12157` kneel-rise entry sample table and late-press cutoff

- **Recommended.**
  - Enter state `37` from state `79` phase 2 (`12157`) at the per-actor-file sample index from `analysis.json` (`proposed_data.phase_b_constants["M1-D2 ..."]`):

    | Actor file | Move (master) | Start posture | `12157` entry sample | Seam at entry sample (cm) | Worst seam if started late (cm) |
    | --- | --- | --- | --- | --- | --- |
    | `15726` | Body Tackle (`9160`) | Standing | `9` | `2.8` | `4.8` |
    | `15727` | Rising Clothesline (`9220`) | Kneeling | `0` | `4.0` | `34.7` |
    | `15728` | Sweep (`9260`) | Kneeling | `0` | `1.9` | `37.2` |
    | `15729` | Jumping Wheel Kick (`9190`) | Standing | `10` | `20.5` | `20.5` |
    | `15730` | Side Sweep (`9250`) | Kneeling | `0` | `5.1` | `39.2` |
    | `15731` | High Flipping Dropkick (`9180`) | Standing | `9` | `7.5` | `8.7` |
    | `15732` | Rolling Wheel Kick (`9230`) | Standing | `10` | `2.7` | `2.7` |
    | `15733` | Low Blow (`9210`) | Kneeling | `0` | `6.0` | `37.5` |
    | `15734` | Jumping Side Hook Kick (`9200`) | Kneeling | `1` | `4.6` | `32.4` |
    | `15735` | Side Haymaker (`9240`) | Kneeling | `1` | `9.1` | `35.3` |
    | `15736` | Chop (`9170`) | Kneeling | `0` | `6.3` | `38.6` |

  - **Late-press cutoff (VPG design).** If the wrestler is already in `12157` past the clip's entry sample when `R + B` is pressed, decline the recovering attack (let `79` finish to stance `1`).
  - Advance the started state-`37` strike on the same update (matching `Strikes.advanceStarted` / `Taunts.requestGettingUp`) and face focus if needed? Keep `79`'s existing facing (`b.yaw` as `79` reaches the sample; do not snap yaw away from the rising orientation — verified in the engine probe).
- **Evidence.**
  - **Measured:** 7 clips start kneeling (`pelvis y 0.66–0.73 m`, best `12157` sample `0` or `1`, seam `1.9–9.1 cm`) and 4 start standing (`pelvis y 0.88–0.92 m`, best `12157` sample `9` or `10`, seam `2.7–7.5 cm`, Jumping Wheel Kick `20.5 cm` crouch-leap takeoff).
  - **Measured:** Allowing a late press in `12157` for the 7 kneeling-start moves causes `32.4–39.2 cm` downward pops back to the knees (`ducking_strike.png` col 1; `analysis.json` `worst_if_started_at_press_after_sample`).
  - **Measured:** Engine probe entry steps match Python seams (`1.9–9.2 cm`, Wheel Kick `20.7 cm`).
- **Alternatives.**
  1. Single global entry sample `0` for all 11 clips. Rejected: pops the 4 standing-start clips by `32.1–43.5 cm` (`Body Tackle 32.1`, `Dropkick 32.1`, `Rolling Wheel 35.0`, `Jumping Wheel Kick 43.5`).
  2. Allow late presses up to sample `3` for kneeling starts. Adds a few extra frames of late input tolerance at the cost of `12–20 cm` crouch pops; unnecessary when phase-1 latching already gives the entire first get-up clip (~20–30 updates) as a press window.
- **Open questions.**
  - Jumping Wheel Kick (`15729`) has a `20.5 cm` entry seam even at sample `10` (its frame 0 is already coiled mid-takeoff, `20.8 cm` from stance `12519`). Acceptable with the 3-tick DEV-06 blend (`~6.8 cm/tick`)?
- **Gate impact.**
  - Pure Phase B constant table; no CPU, M10-08, certificate, or preload impact (`+0`).

### M1-D3 · Slot `217`: exit transitions — CS-D9 kneel rise for end code `2` and lying `49` for end code `46`

- **Recommended.**
  - Update `Strikes.update` completion (`src/game/combat/strikes.ts:176`) for state `37` (`STATE.RECOVERING_ATTACK`):
    - **End code `1`** (4 clips: `15728` Sweep, `15734` Jumping Side Hook Kick, `15735` Side Haymaker, `15736` Chop): keep existing `48` (`BACK_TO_STANCE` → `12519` stance).
    - **End code `2`** (6 clips: `15726` Body Tackle, `15727` Rising Clothesline, `15730` Side Sweep, `15731` High Flipping Dropkick, `15732` Rolling Wheel Kick, `15733` Low Blow): invoke `prepareKneelRise(w)` (the existing CS-D9 mechanism at `locomotion.ts:264,464`) before entering state `48`, so `48` rises smoothly through `12157` instead of snapping to `12519`.
    - **End code `46`** (1 clip: `15729` Jumping Wheel Kick, lying face-up with `+90.4°` end turn): enter `endState(46) = 49` (`STATE.LYING`) instead of `48`, even though `record.noReturnToStance` is `false`. Set `w.setEndPosture(46)` so `Recovery` plays `lyingPoseFile(46) = 12520` (already preloaded in `recoveryFiles` at `strikeClips.ts:26`) and starts a normal get-up timer.
- **Evidence.**
  - **Measured:** At HEAD (`strikes.ts:176`), none of the 11 records sets `noReturnToStance`, so all 11 jump to `48` (`12519` stance):
    - End code `2` (6 clips): HEAD pops **`36.7–41.3 cm`** (`40–42 cm` engine exit step) → CS-D9 kneel rise cuts seams to **`2.3–7.3 cm`**.
    - End code `46` (`15729` Jumping Wheel Kick, end pelvis `y = 0.18 m`): HEAD pops **`101.6 cm`** (`100.8 cm` engine exit step) → entering `49` (`12520`) cuts the seam to **`10.5 cm`**.
    - End code `1` (4 clips, end pelvis `y = 0.90 m`): `48` stance seams are already **`0.1–5.6 cm`**.
  - Visually confirmed across all 11 rows in [ducking_strike.png](../animations/missing-1v1-part1-packet/screenshots/ducking_strike.png) col 4 (HEAD grey vs proposed green).
- **Alternatives.**
  1. Keep HEAD `strikes.ts:176` unchanged (all 11 clips enter `48 → 12519`). Rejected: severe `37–41 cm` knee-to-stand pops on 6/11 clips and a `102 cm` floor-to-stand teleport on Jumping Wheel Kick (`4/23` Singles wrestlers own `9190`).
  2. Generalize `endCode === 2 → kneelRise` and `endPosture(endCode).lying → 49` to all strike states (`7, 34–37`). Out of scope for Phase A1; scoping this to state `37` avoids altering tested standing/running strike exit behavior and M10-08 traces.
- **Open questions.**
  - When Jumping Wheel Kick (`15729`) ends in state `49` (`LYING`), should `StrikePreview` start a short self-fall get-up timer (e.g. `lastDamage: 25`, matching `diveMiss` at `strikePreview.ts:701`, or `0` so the wrestler gets up immediately after one lying frame)? Recommend `lastDamage: 0` (immediate recovery via `79` once unobstructed) on hit, and `lastDamage: 25` on whiff — or uniform `0` for simplicity; Phase B should confirm whichever matches `Recovery.initializeLying` (`timers.startGetUp`).
- **Gate impact.**
  - Scoped to state `37` (human-only): zero CPU, M10-08, certificate, or preload impact (`12157` and `12520` are already preloaded in `recoveryFiles`).

### M1-D4 · Slot `217`: hit flags, guard/counter behavior, and human-only scope

- **Recommended.**
  - Keep existing `HIT.RECOVERING` (`0x100`) at `strikes.ts:117` and existing `guardRules.ts:35` (`![36, 37].includes(strike.state)`):
    - Front guard blocks (`77`, `BLOCK`) with **no counter** (never "fresh").
    - Back-turned guard or unguarded standing target takes normal reaction `45`.
  - Keep `217` in `soloStrikeSlots` (`strikeClips.ts:20`, `+0` startup delta).
  - Keep state `37` human-only in Phase B.
  - Keep the companion `nm-slot-map.csv` note (`R + A -> grapple attempt 80 step 7`) out of scope for this spec.
- **Evidence.**
  - **Measured:** Engine probe confirms all 11 masters connect cleanly over effective bands `60–158 cm` (Low Blow/Haymaker) up to `66–299 cm` (Rolling Wheel Kick), with mid-band skinned mesh gaps `0.0–1.5 cm` (`6.0 cm` Side Sweep) and edge gaps `1.8–21.1 cm`, reaction `45` on both front and back-turned targets, and front guard blocking into `77` with zero errors (`analysis.json` `measured.217`).
  - **Data:** `64/64` reference roster (`23/23` Production Singles) own slot `217`; all 6 Singles actor files (`15726, 15727, 15729, 15731, 15733, 15734`) and Match Dev's `15727` are already preloaded at startup.
- **Alternatives.**
  1. Allow fresh-guard strike counters against state `37`. Rejected: contradicts `guardRules.ts:35` (`REVERSALS §§5–6`) and `nm-slot-map.csv` (no counter slot exists for `217`).
  2. Remove `217` from `soloStrikeSlots` and load on demand. Unnecessary: its 6 Singles files are already in the `914`-file baseline (`+0` delta) and `79 → 37` fires mid-animation where an async pause would stall the kneel-rise seam.
- **Open questions.** None.
- **Gate impact.**
  - CPU: none. M10-08: unchanged. 529 certificates: unchanged. Preload: `+0`.

---

### M1-D5 · Slot `218`: register state `31` and apron `B` directional/target router

- **Recommended.**
  - Add `APRON_STRIKE_TO_RING: 31` and `APRON_STRIKE_TO_FLOOR: 32` to `STATE` (`src/game/combat/types.ts`).
  - Register `[31, "apron strike to ring"]` in `strikeStates` (`src/game/combat/strikes.ts:25`), widen `Strikes.start()` / `select()` to accept `31`, and assign `HIT.STRONG` (`state === 35 || state === 31 || state === 32` at `strikes.ts:117`).
  - Replace the floor-only `B` check in `Turnbuckle.apron` (`src/game/combat/turnbuckle.ts:196-198`) with an apron `B` strike router using the existing apron-local D-pad vector `input = rotate({ ...dpadDirection(w.pad.down), y: 0 }, -b.loc.baseSide * 90)` (`turnbuckle.ts:181`):
    1. Only for human wrestlers (`w.control.kind === "human"`), when `(w.pad.down | w.pad.pressed) & BUTTON.B`:
    2. **D-pad inward** (`input.z < -0.5`): select **slot `218` (`state 31`)**, unless focus is in the ring and `inTransition(target)` is true.
    3. **D-pad outward** (`input.z > 0.5`): select **slot `219` (`state 32`)**, unless focus is on the floor and `inTransition(target)` is true.
    4. **Neutral or along-apron D-pad** (`|input.z| <= 0.5`):
       - if `target?.body?.loc.bits === LOCATION.RING && !inTransition(target)` → **slot `218` (`state 31`)**;
       - else if `target?.body?.loc.bits === LOCATION.FLOOR && !inTransition(target)` → **slot `219` (`state 32`)**;
       - else (e.g. target also on `LOCATION.APRON`, or in transition) → decline (slots `220/221` stay deferred per `M1-D7`).
- **Evidence.**
  - **Data:** `nm-slot-map.csv` rows `218` and `219` (`[Confirmed][Inferred]`): `1 on the apron -> 0x8013E6C0 -> 31` (`B` with D-pad toward ring, or neutral with opponent in ring) vs `-> 32` (`B` with D-pad away from ring, or opponent outside). Source states `31`/`32`/`33` share handler `0x80123058` (`nm-player-states.csv`).
  - **Data:** All 3 clips in slot `218` (`16861` Middle Kick, `16862` Roundhouse Kick, `16863` Elbow Smash; records `738/739/737`, masters `4460/4470/4450`) cover `64/64` roster (`23/23` Singles: Middle Kick 22, Elbow Smash 1). The brief's "5 moves" are these 3 plus fixed apron-to-apron `17302/17303` (`220/221`, category `112`, state `33`).
  - **Measured:** Engine probe hits ring targets held at the ropes cleanly across `14/19` to `18/19` depths (`138–190 cm` radial, reactions `53` and `51/53`, lateral hits at `±30/±60 cm`; `analysis.json` `measured.218`).
- **Alternatives.**
  1. Target-location only (ignore D-pad inward/outward). Simpler, but prevents a player from intentionally swinging inward/outward as in No Mercy (`0x8014D220` / `0x8014D218`).
  2. Reuse state `32` for both `218` and `219`. Rejected: conflates two distinct source states (`31` vs `32`), complicates `state-diagram.html`, and requires slot checks where state checks (`31` vs `32`) are cleaner.
- **Open questions.**
  - The ROM edge tables `0x8014D220` / `0x8014D218` are inferred as toward/away from the ring from the slot names. Confirmed acceptable as `VPG design` / `[Inferred]`?
- **Gate impact.**
  - Human-only: zero CPU, M10-08, or 529 certificate impact. Preload covered in `M1-D7`.

### M1-D6 · Slot `218`: inward facing (no `+180°` flip), guard block without counter, and `11745` return

- **Recommended.**
  - **Facing.** Keep `b.yaw` unchanged for slot `218` (apron `b.yaw = baseSide * 90 + 180`, facing into the ring). Keep the `+180°` strike-direction flip at `src/game/combat/strikes.ts:185` restricted to `slot === 219`.
  - **Guard block (required crash fix).** Extend `src/game/combat/strikes.ts:192` from `w.state === 26 || w.state === 32` to `w.state === 26 || w.state === 31 || w.state === 32`, so a front guard blocks into `77` (`this.options.guard.block(target, match)`) and a back-turned guard takes the hit.
  - **No apron counter.** Keep `strikes.ts:190` restricted to `slot === 219` (no counter into `134/135` for slot `218`).
  - **Return to apron idle.** Keep `strikes.ts:176` (`endCode = 1` → `48`); `Locomotion` state `48` (`locomotion.ts:265,268`) already plays `11745` on `LOCATION.APRON` for one update and returns to state `1`.
- **Evidence.**
  - **Measured:** All 3 clips start facing `+Z` (`0°` / `-1°` into the ring), have `0.0 m` root travel, and strike forward across the rope plane (`2.00–2.27 m` radial, heights `0.84–1.62 m` between middle and top ropes or over the top rope). Live `219` (`16864`/`16865`) kicks backward (`2.71–3.28 m`), which is why `:185` flips only `219`.
  - **Measured (B2 ropes):** All 3 clips have **`0` core triangle pairs** intersecting any rope (Middle Kick's hand brushes the top rope; live `219` puts `72–122` core pairs into the top rope; [apron_inside.png](../animations/missing-1v1-part1-packet/screenshots/apron_inside.png) col 2).
  - **Measured (seams):** Entry `11745 → s0` is **`0.3–2.9 cm`**; exit `last → 11745` is **`1.0–2.6 cm`** ([apron_inside.png](../animations/missing-1v1-part1-packet/screenshots/apron_inside.png) cols 1 & 4).
  - **Code:** Without extending `strikes.ts:192` to `w.state === 31`, hitting a guarding ring opponent calls `guardAnswer` (`src/game/combat/guardRules.ts:33`), which **throws** `"This guard chooser requires an ordinary milestone-4 strike"`.
  - **Data:** `APRON-AND-POST22-DECISIONS.md` `AG-D4`/`AG-D6`: only slot `219` has a traced apron strike counter (`kind 1`); kind-2 apron counter `13070/13071` stays unwired.
- **Alternatives.**
  1. Add `31` to `guardAnswer` in `guardRules.ts`. Rejected: `guardRules.ts` is for ordinary milestone-4 strikes (`7, 34–37`) and would still need a non-counter special case; matching state `32` at `strikes.ts:192` is symmetric and zero-risk.
  2. Wire a counter for `218`. Rejected: no source counter exists (`AG-D4`/`AG-D6`).
- **Open questions.** None.
- **Gate impact.**
  - Eliminates a deterministic throw when striking a guarding ring target from the apron; zero CPU, M10-08, certificate, or preload impact.

### M1-D7 · Slot `218`: human-only scope, Strategy A on-demand loading, and `220/221` deferral

- **Recommended.**
  - **Strategy A on-demand loading (`+0` startup).** Stage slot `218`'s actor file on demand in `Turnbuckle.apron` using the existing `positionalResource` latch pattern (identical to slot `271`'s `apronRequests` at `turnbuckle.ts:185-194` and apron taunt `234` at `strikePreview.ts:663-673`). Do **not** add `218` to `strikeClipFiles` (`strikeClips.ts:59`).
  - **Human-only.** Gate slot `218` to `w.control.kind === "human"` in Phase B.
  - **Defer `220/221`.** Keep fixed apron-to-apron slots `220/221` (`17302`/`17303`, category `112`, state `33`) out of scope and unwired.
- **Evidence.**
  - **Measured (`analysis.json` `confirmed.startup_preload`):** Eager loading `218` would add `+2` files to Singles (`16861`, `16863`; `914 → 916`) and `+1` to Match Dev (`16861`; `537 → 538`). Strategy A adds **`+0`** startup files (`914` / `537`) and matches `271` and `234` on the exact same apron handler.
  - **Measured:** `17302`/`17303` were included as controls in the B2 check (only hand brushes top rope), confirming they belong to apron-to-apron state `33`, not `218`.
- **Alternatives.**
  1. Add `218` to `strikeClipFiles` alongside `219` (`+2` Singles / `+1` Match Dev startup files). Avoids a 1-update first-use load pause on the apron, but breaks the `+0` startup budget invariant established under Strategy A (`RG-D10`, `GM-D9`, `CPU-D1`, `RGP-D10`).
- **Open questions.**
  - Confirm Strategy A (`+0` startup) is preferred over eager `+2` Singles / `+1` Match Dev for slot `218`.
- **Gate impact.**
  - Startup preload: **`+0`** (`914` Singles / `537` Match Dev). CPU, M10-08, 529 certificates: unchanged.

---

### M1-D8 · Slot `225` (`walking_style`): close as entrance-only; no match wiring

- **Recommended.**
  - **Close slot `225` as entrance-only.** Do **not** wire any of the 12 clips (`17512–17523`, masters `16020–16130`, category `122`) into match locomotion (`Locomotion.walkingFile` / `locomotion.ts:566`).
  - Keep `movesetEditor.ts:61` filing `walking_style` under taunts/presentation for Character Creator editing, and record slot `225` as closed for 1v1 combat (deferred to any future entrance director alongside slot `224` entryway taunt and `226`).
- **Evidence.**
  - **Data:** `nm-slot-map.csv` row `225` (`[Unverified]`): `states: -`, `input: Not read in the match overlay`, `notes: no reference to slot tables outside the match overlay either; the entrance code likely decodes the moveset itself`. Listed in `MOVE-SYSTEM.md:194` among the 12 stored slots never played by match code.
  - **Measured (`analysis.json` `measured.225` & [walking_style.png](../animations/missing-1v1-part1-packet/screenshots/walking_style.png)):**
    - All 12 clips are single-direction forward repeat cycles (`repeat [1, 1]`, `19–39` samples, loop seam `0.6–3.5 cm`, `0.0 m` root travel, planted-foot slip `2.0–6.2 cm/update`, `RUN 17523` at `15.1 cm/update`).
    - No back, strafe-left, strafe-right, or diagonal variants exist (in-match movement styles `0–6` use 6-direction clip sets `11752–11793`).
    - Distinct entrance struts (e.g. `Too Cool 17520` dancing walk is `22.5 cm` from nearest match walk and `35.1 cm` from stance `11737`; `Tazz 17521` is `23.1 cm` from `11737`).
    - `RUN` (`17523`) is pose-identical (`0.0 cm`) to in-match run cycle `11839` — an entrance sprint to the ring.
  - **Architecture:** No entrance director exists (`MATCH-DIRECTOR-SPEC.md`).
- **Alternatives.**
  1. Substitute slot `225` for the forward (`angle 0`) walk clip in `Locomotion.walkingFile` while keeping `11752–11793` for the other 5 directions. Rejected: produces jarring style switches whenever the player angles ±45° or backpedals, breaks authentic No Mercy combat movement styles, adds `6.1–35.1 cm` stance-to-walk seams (`11737`), and turns `RUN` owners into sprinting at walking speed.
- **Open questions.** None.
- **Gate impact.**
  - Zero code, catalog, CPU, M10-08, or certificate impact. Startup preload: **`+0`** (avoids `+5` Singles / `+1` Match Dev eager files).

---

### M1-D9 · Slot `270`: register state `116` and corner `A` trigger with lying ring focus

- **Recommended.**
  - Add `SECOND_ROPE_DIVE: 116` to `STATE` (`src/game/combat/types.ts`) and register `116` in `Turnbuckle` alongside `[117, 121, 122, 123]` (`src/game/combat/turnbuckle.ts:98`, parent `"Attacking.Dives"`).
  - **Trigger.** Add a corner-dive check `secondRope(w, match)` on `Turnbuckle` (invoked from `StrikeInput.standing` at `src/game/combat/strikeInput.ts` **after** corner taunt `:75` and `R` pick-up/guard `:77–78`, and **before** `this.grab` `:79`):
    - Human-only (`w.control.kind === "human"`), state `1` (`STANDING`), unpaired (`!w.engagement`), in the ring (`LOCATION.RING`).
    - `w.pad.pressed & BUTTON.A` while `inCorner(w)` is true (D-pad diagonal into corner `c0..c3` within `73.5 cm`, `locomotion.ts:507`).
    - Wrestler owns slot `270` (`availableAttack(w.moveset, 270, catalog)` — `32/64` reference roster, `15/23` Production Singles; wrestlers without `270` return `false` and fall through to normal `A` grab).
    - Focus target is available, unpaired, in the ring (`LOCATION.RING`), lying (`target.posture.lying`), and not in transition (`!inTransition(target)`).
  - **Get-up extension (VPG design).** On launching state `116`, call `this.options.extendGetUp(target, timing.rawBytes[12])` (`flightEnd`: `55–120` updates), mirroring `Turnbuckle.climb` (`turnbuckle.ts:145`) so the lying target does not stand up mid-climb.
- **Evidence.**
  - **Data:** `nm-slot-map.csv` row `270` (`[Confirmed]`, `0x8013E280`): `1 -> 116`, *"A pressed in a corner (D-pad into it)"*, *"has 270 (params+0x38&0x4000); opponent in the ring and lying"*. `HFSM-BLUEPRINT.md:528` confirms `corner, D-pad toward it | A | opponent lying in the ring | 116 → 270`.
  - **Code:** Without checking `secondRope` before `this.grab` (`strikeInput.ts:79`), `Grapples.request` (`grapples.ts:284-296`) intercepts `A` and either starts a ground grapple (`70/71`) when the lying target is within `100 cm` or whiffs a standing grapple attempt (`80`).
  - **Data:** `15/23` Production Singles wrestlers own slot `270` (`Jumping Leg Drop 12750`: 6, `Diving Elbow 12740`: 5, `Corner Sling Body Splash 12730`: 4; `Rikishi Banzai Drop 12760` is in the reference roster; `Bounce Sling Splash 12720` is unused in the reference roster but playable in Character Creator).
- **Alternatives.**
  1. Allow `target.state === 68/69/72–75` (matching `Turnbuckle.flyingMove` `down` at `turnbuckle.ts:296`) in addition to `target.posture.lying`. Irrelevant in 1v1 Singles (the attacker cannot be in a 1v1 pin/submission and simultaneously standing in the corner); can be widened for Item 2A Multi-Man.
  2. Check `secondRope` after `this.grab`. Rejected: `Grapples.request` always returns `true` (entering `80` or `70/71`), making `270` unreachable.
  3. Omit `extendGetUp`. Rejected: `16813` (Banzai) takes `104` updates just to reach `t11` (`120` to `t12`), so a lying opponent would frequently stand up before impact.
- **Open questions.**
  - Confirm `extendGetUp(target, flightEnd)` on state-`116` launch (matching `climb()`'s `extendGetUp(b.focus, clip.length)`).
- **Gate impact.**
  - Human-only: zero CPU, M10-08, or 529 certificate impact. Preload covered in `M1-D13`.

### M1-D10 · Slot `270`: `66.0 cm` stand distance, facing the corner (flag-8 turn), and `±20°` inward clamp

- **Recommended.**
  - When launching state `116` from corner `c`:
    - Snap attacker root to `cornerPoint - outward * 66.0` (instead of `Turnbuckle.climb`'s `56.6 cm` at `turnbuckle.ts:133-134`).
    - Pass `reference = bearing(outward) + 180` (corner inward) and `clamp = 20°` to `Turnbuckle.launch`.
    - Apply the `+180°` body-facing turn for state `116` at `turnbuckle.ts:311`:
      `const bodyYaw = yaw + (move.record.flags & 8 || state === 117 || state === 116 ? 180 : 0);`
- **Evidence.**
  - **Measured (facing & rope height):** All 5 clips start in standing stance facing `+Z` (the corner), climb onto the **middle** rope (soles `0.71–0.86 m` above mat vs B2 middle-rope top `0.78 m`), and dive toward `-Z` (into the ring). None of the 5 records sets flag `8` (`flags = 0x2000` on all 5), so state `116` must turn `bodyYaw` by `+180°` just as state `117` already does (`DV-D11`, `turnbuckle.ts:311`). `strikes.ts:184` already lists `270` in `reversed`.
  - **Measured (B2 corner BVH clearance, `analysis.json` `ring_b2_climb` & [second_rope.png](../animations/missing-1v1-part1-packet/screenshots/second_rope.png) cols 1–2):**

    | Stand distance `d` | Banzai (`16813`) | Corner Sling (`16814`) | Bounce Sling (`16815`) | Leg Drop (`16816`) & Diving Elbow (`16817`) |
    | --- | --- | --- | --- | --- |
    | `56.6 cm` (HEAD `climb`) | `0` mid / `11` top; pad `0` | `0` / `0`; pad `0` | `0` / `11`; pad `0` | **`167` mid / `299` top; pad `4.3 cm`** |
    | `62.0 cm` | `0` / `0`; pad `0` | `0` / `0`; pad `0` | `0` / `0`; pad `0` | `72` mid / `65` top; pad `0` |
    | **`66.0 cm` (proposed)** | **`0` / `0`; pad `0`** | **`0` / `0`; pad `0`** | **`0` / `0`; pad `0`** | **`0` mid / `48` top lean; pad `0`** |
    | `70.0 cm` | `0` / `0`; pad `0` | `0` / `0`; pad `0` | `0` / `0`; pad `0` | `0` mid / `54` top; pad `0` |

  - At `66.0 cm`, feet remain seated on the middle rope for all 5 clips (nearest foot vertex `0.0–0.4 cm`), pad and post penetration are `0.0 cm`, and the residual `48` top-rope pairs on Leg Drop/Elbow are the turned torso leaning against the top rope while facing the ring.
  - Yaw offsets `±10°`/`±20°` at `56.6 cm` do not fix the clipping (Bounce Sling at `+20°` and Leg Drop/Elbow at `±10°` still penetrate the pad by `3.8–4.0 cm`).
- **Alternatives.**
  1. Reuse `Turnbuckle.climb`'s `56.6 cm` stand distance. Rejected: puts Leg Drop and Diving Elbow (`11/15` Singles owners of slot `270`) visibly inside the middle/top ropes and `4.3 cm` into the turnbuckle pad.
  2. Stand distance `70.0 cm`. Slightly worse top-rope overlap (`54` vs `48` pairs) and further from the corner trigger radius (`73.5 cm`).
  3. Per-clip stand distance (`58 cm` for Banzai/Bounce Sling, `66 cm` for Leg Drop/Elbow). Unnecessary: `66.0 cm` clears all 5 clips with `0` pad penetration and `0.0–0.4 cm` foot contact on the middle rope.
- **Open questions.**
  - Confirm `66.0 cm` uniform stand distance and `±20°` inward clamp for state `116`.
- **Gate impact.**
  - Scoped to state `116` (human-only): zero impact on top-rope `climb()` (`10`), CPU, M10-08, certificates, or preload.

### M1-D11 · Slot `270`: per-file aim-offset steering (`DV-D7` pattern) and `minTravel = 0`

- **Recommended.**
  - Extend `Turnbuckle.launch` (`src/game/combat/turnbuckle.ts:307,313-323`) for state `116`:
    - Set `minTravel = 0` for `state === 116` (keeping `60` for `117`, `120` for `122`, `100` for `121/123`), with `maxTravel = 2 * move.record.diveReach * factor` unchanged.
    - Apply per-actor-file clip-frame aim offsets (from `analysis.json` `proposed_data.phase_b_constants["M1-D11 ..."]`) using the existing `DV-D7` `coverAim` steering formula (`end = aim - rotate(offset, bodyYaw)`, then clamp `travelYaw` within `±20°` of `cornerInward` and clamp `travel` to `[0, maxTravel]`):

      | Actor file | Move (master) | Aim offset `x` (cm) | Aim offset `z` (cm) | Reachable runs (`min 0` / `min 100`) | Centroid error: proposed vs HEAD (cm) |
      | --- | --- | --- | --- | --- | --- |
      | `16813` | Rikishi Banzai Drop (`12760`) | `+0.1` | `-48.8` | `19` / `0` | `0.2–5.7` vs `1.2–91.3` |
      | `16814` | Corner Sling Body Splash (`12730`) | `+0.1` | `-84.2` | `44` / `14` | `0.0` vs `5.8–97.1` |
      | `16815` | Bounce Sling Splash (`12720`) | `-0.1` | `-30.6` | `41` / `15` | `0.0` vs `2.2–92.2` |
      | `16816` | Jumping Leg Drop (`12750`) | `+9.7` | `-35.1` | `25` / `11` | `0.0` vs `10.4–70.3` |
      | `16817` | Diving Elbow (`12740`) | `+15.8` | `-68.1` | `27` / `15` | `3.7–10.5` vs `15.8–61.7` |

- **Evidence.**
  - **Measured:** `Turnbuckle.launch` plays clips with `rootMotion = false` (`turnbuckle.ts:326`), so each clip's authored pelvis travel (`-0.19` to `-1.12 m` in `-Z`) stacks on top of `dive.travel`. With HEAD's uncompensated aim and `minTravel = 100`, drawn landings overshoot the lying target by up to **`221 cm`** (Corner Sling), `179 cm` (Bounce Sling), `177 cm` (Diving Elbow), and `170 cm` (Banzai/Leg Drop; [second_rope.png](../animations/missing-1v1-part1-packet/screenshots/second_rope.png) col 4).
  - **Measured:** The Python replica reproduces **394 of 395** Vitest probe runs identically (same travel to `1 cm`, same first-hit update; 1 Banzai run differs by 1 update). Under the proposed aim offsets with `minTravel = 0`, strike-point centroid error at impact drops to **`0.0–10.5 cm`** across all reachable runs (`60–300 cm` along diagonal; col 5 green).
  - **Measured:** Banzai (`diveReach = 50` → `maxTravel = 100` at default `factor = 1.0`) has **`0` reachable runs** under `minTravel = 100` (its travel is locked to exactly `100 cm` regardless of target distance), vs `19` reachable runs (`60–260 cm`) under `minTravel = 0`.
- **Alternatives.**
  1. Keep `minTravel = 100` with aim offsets. Cuts reachable coverage by more than half across all 5 moves (`156 → 55` total reachable runs) and breaks Banzai completely (`0` reachable runs).
  2. Play state-`116` clips with `rootMotion = true` instead of aim offsets. Complicates the closed-flight height/stride integration in `Turnbuckle.diving` (`turnbuckle.ts:350-361`) and still leaves lateral strike-point offsets (`+9.7 cm` on Leg Drop, `+15.8 cm` on Diving Elbow) uncompensated.
- **Open questions.**
  - The source minimum travel for state `116` is untraced. Confirm `minTravel = 0` as `VPG design` (`// UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D11`).
- **Gate impact.**
  - Scoped to state `116` (human-only): zero CPU, M10-08, certificate, or preload impact.

### M1-D12 · Slot `270`: exit pelvis rebase, kneel-rise/lying exits, and no `DIVE_OUTCOMES` / no auto-pin

- **Recommended.**
  - At the end of state `116` (`src/game/combat/turnbuckle.ts:391-396`), before transitioning to `endState(endCode)`:
    1. Capture `const endpoint = b.pelvis;` before updating `b.yaw += player.clip.endTurn` and entering the next state.
    2. If `endCode === 2` (`16814` Corner Sling, `16815` Bounce Sling), invoke `prepareKneelRise(w)` before `match.setState(w, 48)` so `48` rises smoothly via `12157`.
    3. Enter `endState(endCode)` (`48` for `16813/16814/16815`; `49` `LYING` for `16816/16817`), and call `b.rebasePelvis(endpoint)` so the next clip starts at the diver's landed pelvis rather than snapping back to the un-travelled clip root.
  - Add **no** `DIVE_OUTCOMES` rows and **no** auto-pin for slot `270`:
    - None of the 5 records sets `endsInPin` (`false` for all 5; `flags = 0x2000`, `baseDamage = 15–25`, `diveMissSpirit = -10`).
    - Hits on lying targets continue through the existing immediate `diveLyingHit` path (`turnbuckle.ts:370`), hits on standing targets (if a target somehow rises) use `diveHit`, and misses apply `diveMiss` (`-10` Spirit; `lastDamage: 25` if ending lying).
- **Evidence.**
  - **Measured (exit seams, `analysis.json` `end_seams_cm` & [second_rope.png](../animations/missing-1v1-part1-packet/screenshots/second_rope.png) col 6):**

    | Clip | End code (turn) | Next state / clip | HEAD at root (cm) | Proposed rebased (cm) |
    | --- | --- | --- | --- | --- |
    | Rikishi Banzai Drop (`16813`) | `13` (`+60.1°`) | `48` / `12519` stance | `25.1` (`19` engine step) | **`10.1`** |
    | Corner Sling Body Splash (`16814`) | `2` (`0°`) | `48` / `12157` kneel rise | `111.6` (`112` engine step) | **`3.3`** |
    | Bounce Sling Splash (`16815`) | `2` (`0°`) | `48` / `12157` kneel rise | `67.2` (`67` engine step) | **`2.5`** |
    | Jumping Leg Drop (`16816`) | `20` (`-179.6°`) | `49` / `12877` (`12520`) | `43.8` (`43.3`) | **`1.4`** (`3.2` vs `12520`) |
    | Diving Elbow (`16817`) | `21` (`-179.6°`) | `49` / `12878` (`12521`) | `54.8` (`55.2`) | **`1.5`** (`4.3` vs `12521`) |

  - Without rebasing, `rootMotion = false` leaves `b.position` behind the drawn pelvis by `0.19–1.12 m`, snapping the diver backwards across the ring at state exit.
  - Note: `analysis.json` measures `16816`/`16817` against `12520`/`12521` (`3.2`/`4.3 cm`); the live engine selects `lyingPoseFile(20) = 12877` and `lyingPoseFile(21) = 12878`, which are even tighter (`1.4`/`1.5 cm`).
- **Alternatives.**
  1. Rebase pelvis for all dive states (`117, 121–123`) as well. Out of scope for Phase A1; top-rope dives with `DIVE_OUTCOMES` already transition via `land()` and `117` uses `clipDrop`. Keep the rebase scoped to state `116`.
  2. Skip `prepareKneelRise` for Corner Sling / Bounce Sling (`endCode = 2`). Leaves a `37.4–38.1 cm` knee-to-stand pop even after pelvis rebase (`analysis.json` `stance_12519_rebased`).
- **Open questions.** None.
- **Gate impact.**
  - Scoped to state `116` (human-only): zero CPU, M10-08, certificate, or preload impact.

### M1-D13 · Slot `270`: human-only scope and Strategy A on-demand loading

- **Recommended.**
  - **Strategy A on-demand loading (`+0` startup).** Stage slot `270`'s actor file on demand via `Turnbuckle.resources(w, move.master.actorFile)` (backed by `positionalResource`), latching the corner request across the 1-update async load exactly like `Turnbuckle.apronRequests` (`turnbuckle.ts:176-195`). Clear the latched request if `w.stateRevision` changes. Do **not** add `270` to `strikeClipFiles`.
  - **Human-only.** Gate state `116` to `w.control.kind === "human"` in Phase B.
- **Evidence.**
  - **Measured (`analysis.json` `confirmed.startup_preload`):** Eager loading `270` would add `+3` files to Singles (`16814`, `16816`, `16817`; `914 → 917`) and `+1` to Match Dev (`16817`; `537 → 538`). Strategy A keeps startup at **`+0`** (`914` / `537`), identical to all other Turnbuckle dives (`256–264`, `271`).
- **Alternatives.**
  1. Preload slot `270` in `strikeClipFiles` (`+3` Singles / `+1` Match Dev). Unnecessary: every other turnbuckle dive in VPG already stages on demand through `Turnbuckle.resources` (`DV-D12`).
- **Open questions.** None.
- **Gate impact.**
  - Startup preload: **`+0`** (`914` Singles / `537` Match Dev). CPU, M10-08, 529 certificates: unchanged.

---

### M1-D14 · Cross-cutting: CPU perception (`ATTACK_LEAVES`), zero catalog edits, and Strategy A preload budget

- **Recommended.**
  - **CPU scope.** Keep slots `217`, `218`, and `270` human-only in Phase B (no new CPU actions, policy rolls, or capability-certificate fields).
  - **Perception classification.** Add `31` (`STATE.APRON_STRIKE_TO_RING`), `32` (`STATE.APRON_STRIKE_TO_FLOOR`), and `116` (`STATE.SECOND_ROPE_DIVE`) to `ATTACK_LEAVES` in `src/game/combat/cpu/perception.ts:60-64` (state `37` `STATE.RECOVERING_ATTACK` is already listed there). This ensures a CPU opponent perceives a human performing `31`, `32`, or `116` as `"attack"` rather than `"other"`.
  - **Animation catalog (`data/animations/animations.json`).** Zero edits. Every in-scope clip (`217`: 11, `218`: 3, `225`: 12, `270`: 5; plus controls `219`/`220`/`221`) is a solo actor clip with no `pair` or `placement`, and **zero `raw` fields** are proposed (`analysis.json` `proposed_data`).
  - **Startup preload budget.** Maintain **`+0`** startup files under Strategy A:

    | Slot | Strategy A delta (Singles / Match Dev) | Eager delta (Singles / Match Dev) | Notes |
    | --- | --- | --- | --- |
    | `217` | `+0` / `+0` | `+0` / `+0` | Already in `soloStrikeSlots` (`6` Singles / `1` Match Dev files) |
    | `218` | `+0` / `+0` | `+2` / `+1` | On-demand via `positionalResource` (`16861, 16863` / `16861`) |
    | `225` | `+0` / `+0` | `+5` / `+1` | Closed as entrance-only (`M1-D8`) |
    | `270` | `+0` / `+0` | `+3` / `+1` | On-demand via `Turnbuckle.resources` (`16814, 16816, 16817` / `16817`) |
    | **Total** | **`+0` / `+0` (`914` / `537`)** | `+10` / `+3` (`924` / `540`) | Preserves Strategy A invariant |

- **Evidence.**
  - **Code:** `src/game/combat/cpu/perception.ts:60-64` lists `7, 34, 35, 36, 37, 97, 98, 117, 121, 122, 123` in `ATTACK_LEAVES`; `31`, `32`, and `116` would otherwise fall through to `"other"` at line `166`.
  - **Data:** `build_outputs.py` enforces zero `raw` fields and verifies `proposed_data["data/animations/animations.json"]["set_placement"] == []`.
- **Alternatives.**
  1. Leave `31`/`32`/`116` out of `ATTACK_LEAVES`. Rejected: leaves CPU perception blind (`"other"`) to human apron kicks and second-rope dives.
  2. Add CPU opt-in for `217`/`218`/`270` in the same phase. Rejected: requires CPU policy tuning, certificate schema changes, and M10-08 re-baselining; defer to a separate CPU pass if desired.
- **Open questions.** None.
- **Gate impact.**
  - Adding `31`, `32`, and `116` to `ATTACK_LEAVES` does not affect M10-08 (`4fe3acbc...`, CPU-vs-CPU never enters human-only `31`/`32`/`116`), 529 certificates (`eeba7eba...`), or startup preload (`+0`).

### M1-D15 · Phase B verification gates, required tests, and out-of-scope follow-ups

- **Recommended.**
  - **Gates.** Phase B must pass all repository gates before merge:
    1. `npm run typecheck`;
    2. `npx vitest run --maxWorkers=2` (all existing 1,949+ tests plus new Phase B tests);
    3. 110 deterministic M10-08 replays byte-identical at SHA-256 `4fe3acbc...`;
    4. 529 Singles certificates unchanged at SHA-256 `eeba7eba...` (4,186 ground openers);
    5. Production (`24/24`) and development combat (`98/98+`) Chromium/WebGL tests;
    6. Rebuild `docs/combat/state-diagram.html` via `docs/combat/state-diagram/run_all.sh` (registered implemented states `102 → 104`, adding `31` and `116`), without touching tracked `dist/`.
  - **Required Phase B tests:**
    - **Slot `217`:** state `79` `R + B` latching across phase 1 and launching at each clip's `M1-D2` `12157` sample across all 11 clips; late-press rejection past the sample; state `78` (`QUICK_RECOVERY`) rejection; end-code `2` kneel-rise and end-code `46` (`15729`) lying-`49` exit transitions; front-guard block (`77`, no counter) and back-turned hit (`45`); non-human rejection.
    - **Slot `218`:** state `31` entry from apron `B` via inward D-pad and via neutral D-pad with ring focus; no `+180°` yaw flip; ring-target hits and reactions (`53` / `51`); front-guard block (`77`, verifying `guardAnswer` is not called and does not throw, and no apron counter fires); clean return `31 → 48 → 11745 → 1`; on-demand staging; live `219` floor-kick regression check; apron-to-apron focus cleanly declined.
    - **Slot `270` (mandatory real-state-`116` re-probe):** Phase A1 probed launch via private `Turnbuckle.launch` with state `123` as a stand-in because `116` is unregistered at HEAD. Phase B must test real state `116` end-to-end across all 5 clips (`16813–16817`): corner `A` trigger priority over `grab` (`70/71` and `80`), fall-through for the `8/23` Singles wrestlers without slot `270`, `66.0 cm` stand position & flag-8 body turn, aim-offset steering with `minTravel = 0` (verifying Banzai `16813` lands within `≤ 10 cm` instead of overshooting), `extendGetUp`, pelvis rebase + kneel-rise (`16814/16815`) / lying `49` (`16816/16817`) / stance `48` (`16813`) exit seams, miss Spirit `-10`, and on-demand staging.
    - **Perception & preload:** unit test pinning states `31`, `32`, `116` → `"attack"` in `perception.ts`, and asserting `strikeClipFiles` stays at `914` Singles / `537` Match Dev.
  - **Out-of-scope follow-ups (no approval needed):**
    - Slots `220/221` (state `33`, fixed apron-to-apron strikes `17302`/`17303`).
    - Slot `217`'s companion `R + A → 80 step 7` recovering grapple attempt (`nm-slot-map.csv` note).
    - Lying-target body-separation push-out while a diver is airborne (up to `89.5 cm` before hit; affects all dive states, not specific to `270`).
    - Horizontal-cylinder hit-test vertical gap (`jointStrikeConnects` XZ distance gated to `[lowest joint, +180 cm]`, causing `2–21 cm` edge gaps on `217`/`218` and `12–109 cm` early flight hits on `270`).
    - Future CPU opt-in for `217`/`218`/`270` if desired after human Phase B lands.
- **Evidence.**
  - `analysis.json` `untraced_or_deferred` and `confirmed.hit_test` / `confirmed.startup_preload`.
  - Baseline gate numbers from [HANDOFF.md](../HANDOFF.md).
- **Alternatives.** None.
- **Open questions.** None.
- **Gate impact.** As specified above; zero regression to existing gates.
