# Missing 1v1 dives: rope, apron, ringside & springboard flying attacks (`265–269`, `272–275`, `278`)

**Status: integrated on `main` (`MD-D1`…`MD-D11` with `MD-D6(a)` empty-268 no-op and `MD-D7` state-117 rebase, commit `6fafb3fb`, merge `166e184a`, 2026-12-19, Orca Run `run_ffac29e809b9`).** Evidence: [missing-1v1-dives packet](../animations/missing-1v1-dives-packet.md) (headless Blender 5.0.1, Form L skinned `steve_austin.glb` / `aki_man.glb`, RAW is WAR B2 `ring-standard.glb`, eight lossless contact sheets, reproducible with `bash docs/animations/missing-1v1-dives-packet/scripts/run_all.sh`). Every number cited here lives in [`analysis.json`](../animations/missing-1v1-dives-packet/analysis.json); exact runtime parameter tables live in `analysis.json → proposed_data` (zero `raw` fields). Base: `main` `cb5da70c`.

This spec closes out the remaining **10** 1v1 rope, apron, ringside, and springboard flying-attack & diving-taunt slots (`31` records: `29` solo attacks + `2` diving taunts; `42` played move clips) across engine states **`113`, `114`, `115`, `118`, `119`, `120`**, building directly on integrated `DIVES-AND-PINS-SPEC` (`DV-D1..DV-D12`).

**Source status:**

- **Confirmed [Data]:** slot → state mapping (`265/266/267 → 113`, `268 → 114`, `269 → 115`, `272 → 118`, `273/274/275 → 119`, `278 → 120`); `113` range rule (`180` cm, or `390` cm on flag `0x20` for `1647/1648`); `MOVEMENT §7.3` yaw clamps (`±20°` inward for `269/278`, `±30°` for `273–275`); `strikes.ts:184` reversed slots (`269, 278`); `42/42` played move clips resolve with `clipGap === null` via `move-csv`; `0` `endsInPin`, `0` open-flight (`t12 = 255`), and `0` paired records in scope.
- **Measured by the packet [Measured]:** all `11` `moves/ringside/flying-attacks/*-target` entries (`assumed` placements) are the diver's own step-2 clips in `113` (`0.0–13.8 cm` continuity, `4` `same-origin` / `7` `rebased`); `114` and `119` open with top-rope hand plants (`0.93–1.12 m` and `0.20–0.27 m` from the ropes); `113/114/118` floor dives carry their own `-0.90 m` drop (`clipDrop`); `114/118/119` need bounded flight-window correction (**Model A**), while `113` needs pure root motion (**Model R**) and `115/120` need closed-flight code travel (**Model D**); pelvis rebase + `12157` kneel-rise (`endCode 2`) closes all 31 landing seams to `0.9–10.1 cm`.
- **VPG design / not in source tables:** Model A flight-correction bands, `114`/`119` rope-plant launch offsets, `118` outward heading clamp vs corner diagonal, apron running on the `11745` 1D track, empty-`268` no-op vs `12104` fallback, pelvis rebase + `12157` kneel-rise, and human-only Phase B rollout.

---

## Summary

| Slot(s) | State | Records | Playable Singles | Solo / Paired | Motion model | Launch geometry | Landing / seams |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `265/266` | `113` | `11` (`1639–1649`) | `22/23` (`andre` empty) | Solo (2-clip chain) | **Model R** (pure root motion) | Run band `180`/`390 cm` from ropes | `1639` ring (`12157`); 10 floor (`clipDrop`, rebase `0.9–10.1 cm`) |
| `267` | `113` | `2` (`1650–1651`) | `1/23` (`essa-rios`) | Solo (taunt, 1 clip) | **Model R** (no hit test) | Rebounded run, `180 cm` from ropes | Ring (`lcode 0`), `1651` → `12157` (`1.5–4.5 cm`) |
| `268` | `114` | `4` (`1652–1655`) | `10/23` (`1653`) | Solo (1 clip) | **Model A** + `clipDrop` | Top-rope hand plant (`0.93–1.12 m` inside) | Floor (`lcode 2`), rebase `1.2–2.6 cm` |
| `269` | `115` | `1` (`1656`) | `2/23` (`jericho`, `essa`) | Solo (1 clip) | **Model D** (`reversed`, `±20°`) | Rope-wall contact (`12519`, `0.50 m`) | Ring (`lcode 0`), rebase `3.3 cm` |
| `272` | `118` | `4` (`1665–1668`) | `13/23` | Solo (1 clip) | **Model A** + `clipDrop` | Apron track (`z = 2.65`, `±1.78`), outward `±20°` | Floor (`lcode 2`), rebase `1.1–2.9 cm` |
| `273/275` | `119` | `4` (`1669–1672`) | `6/23` (`275`: `2/23`) | Solo (1 clip) | **Model A** (`±30°`) | Top-rope hand plant (`0.26–0.27 m` outside) | Ring (`lcode 1`), `3/4` → `12157` (`1.1–6.0 cm`) |
| `274` | `119` | `3` (`1674–1676`) | `6/23` | Solo (1 clip) | **Model A** (`±30°`) | Top-rope hand plant (`0.20–0.26 m` outside) | Ring (`lcode 1`), `3/3` → `12157` (`2.4–5.4 cm`) |
| `278` | `120` | `2` (`1677–1678`) | `6/23` | Solo (1 clip) | **Model D** (`reversed`, `±20°`) | Rope-wall contact (`12519`, `0.50 m`) | Ring (`lcode 1`), rebase `2.5–3.3 cm` |

- **Data edits under recommended choices:** **`0`** placements in `animations.json`, **`0`** rows in `animation-file-map.json`, **`0`** new rows in `DIVE_OUTCOMES` (`diveOutcomes.ts`), and **`+0`** startup preload files (`914` Singles / `537` Match Dev unchanged).

---

## Decisions awaiting approval

### MD-D1 · State IDs & `Turnbuckle` ownership (`113`, `114`, `115`, `118`, `119`, `120`)

- **Recommended.**
  - Register source dive states **`113`, `114`, `115`, `118`, `119`, `120`** inside `Turnbuckle` (`src/game/combat/turnbuckle.ts`, parent `"Attacking.Dives"`), alongside existing **`117`, `121`, `122`, `123`**.
  - Add `[113, 114, 115, 118, 119, 120]` to:
    - `Locomotion.physics` bypass list (`src/game/combat/locomotion.ts:1164`, beside `[10, 52, 62, 63, 117, 121, 122, 123, ...]`) so rope walls, apron walls, and body push-out do not block mid-flight trajectories;
    - `ATTACK_LEAVES` in `src/game/combat/cpu/perception.ts:60–64` (beside `117, 121, 122, 123`) so CPU defense perceives incoming dives accurately.
  - Keep `116` (`270` corner inside attack — out of scope) and `124/125` (tag-only) unallocated.
  - Do **not** add `113–115, 118–120` to `inTransition` (matching `117, 121–123`).
- **Evidence.** `nm-player-states.csv` (`analysis.json → facts.handlers`) defines `113–115, 118–120` as the exact handlers for these 10 slots; all 6 states share `Turnbuckle`'s `Dive` lifecycle, hit callbacks (`diveHit`, `diveLyingHit`, `diveMiss`), and on-demand `resource()` staging (packet §1, §2).
- **Alternatives.** (b) Collapse all rope/apron dives onto existing state IDs `117/121/122/123` — breaks HFSM/state-diagram correspondence with `MOVEMENT §7.5` and complicates diagnostics.
- **Open questions.** None.
- **Gate impact.** Adds 6 leaf states (`102 → 108` implemented leaves; rebuild `state-diagram.html` after Phase B merge). Zero effect on M10-08 or 529 certificates.

### MD-D2 · Input triggers, slot selection & priority over grabs/running grapples

- **Recommended.** Human-only triggers (see MD-D11), preserving existing non-dive behavior when a dive slot is empty or ineligible:
  1. **Running in ring (`StrikeInput.running`, voluntary run `!(run.bits & 0x20)`, before `runningGrab`):**
     - **State `113` (`265` / `266` / `267`):** runner in `LOCATION.RING`, running toward a rope side (`!(run.bits & 8)`, non-corner), focused opponent outside (`LOCATION.FLOOR` or `LOCATION.APRON`, `available`, `!inTransition`), and `A` held (`down & BUTTON.A`) — or stick tilted (`pad.stick.tilted`) for `267` only:
       - Pick slot **`265`** if `!(run.bits & 2)` (pre-rebound) or **`266`** if `run.bits & 2` (rebounded / aimed); if `A` is held and that slot is filled, range `R = (record.flags & 0x20) ? 390 : 180` cm.
       - Otherwise, if rebounded non-corner (`(run.bits & 0xA) === 2`), `267` is filled, and either `A` is held or `pad.stick.tilted`, pick **`267`** with `R = 180` cm.
       - Launch when forward distance along `run.direction` to the approached rope wall is in `[R - 12, R]` (matching `MOVEMENT §4.8`; widened to `≤ R` if already inside `[R - 24, R]` on the press update so a late press at 12 u/upd cannot skip the 12-unit window).
     - **State `120` (`278` rebound springboard):** runner in `LOCATION.RING`, rebounded non-corner (`(run.bits & 0xA) === 2`), focused opponent in `LOCATION.RING` (`available`, `!inTransition`), fresh `A` press (`pressed & BUTTON.A`) within `≤ 120` cm of the approached rope wall (or touching the rope wall) and `278` is filled → launch `120`.
     - If neither `113` nor `120` fires, fall through unchanged to `runningGrab` (`RG-D2`). Note: `runningGrapples.ts:64` already requires same location (`body.loc.bits === other.loc.bits`), so `113` (opponent outside) never conflicts with `runningGrapples` (opponent in ring), and `120` fires only on a fresh `A` press near the ropes after a rebound (`runningGrapples` requires `A` held 2 updates).
  2. **Standing in ring at ropes (`StrikeInput.standing`, before `grab` on `pressed & BUTTON.A`):**
     - Wrestler in `LOCATION.RING`, touching a rope wall (`contactWalls` contains a rope wall `side`), D-pad pointing into that rope side (or facing within `±45°` of outward normal `side * 90` for `268`), `pressed & BUTTON.A`:
       - **State `114` (`268`):** focused opponent outside (`LOCATION.FLOOR` or `LOCATION.APRON`) and slot `268` filled → launch `114`.
       - **State `115` (`269`):** D-pad pointing into the rope wall, focused opponent lying in `LOCATION.RING` (`posture.lying`), and slot `269` filled → launch `115`.
     - If neither fires, fall through unchanged to ordinary `grab` (`80`).
  3. **On the apron (`Turnbuckle.apron` and apron running):**
     - **State `119` (`273` / `274` / `275`):** standing on `LOCATION.APRON`, D-pad pointing **inward** toward the ring (`input.z < -0.5` in `baseSide`-local frame), `pressed & BUTTON.A`, focused opponent in `LOCATION.RING` (`available`):
       - `down = target.posture.lying || target.state === 68 || target.state === 69 || (target.state >= 72 && target.state <= 75)` (reusing `DV-D10`).
       - If `down` → slot `274`; else if `w.body.special` and `275` filled → slot `275`; else → slot `273`.
     - **State `118` (`272`):** running on `LOCATION.APRON` (MD-D5), `down & BUTTON.A`, focused opponent outside (`LOCATION.FLOOR`), slot `272` filled → launch `118`.
     - Existing **State `117` (`271`):** standing on `LOCATION.APRON`, D-pad pointing **outward** (`input.z > 0.5`), `pressed & BUTTON.A`, opponent on `LOCATION.FLOOR` — unchanged.
- **Evidence.** Matches `nm-slot-map.csv` (`analysis.json → facts.slots`) and `MOVEMENT §§4.8, 7.5`. Priority ordering guarantees zero interference with existing standing grabs (`80`), running grapples (`104/105`), and apron dive `271` (`117`).
- **Alternatives.** (b) Require `pressed & BUTTON.A` (not held) for `265/266` — misses the `12`-unit trigger band at `12 u/upd` run speed unless the player times a 1-frame press. (c) Trigger `120` anywhere in the ring after rebound instead of near the ropes — breaks springboard geometry because `1677/1678` jump off the middle rope!
- **Open questions.** Whether `120` (`278`) should trigger immediately when `A` is pressed near the ropes (`≤ 120 cm`, gliding/stepping to the rope wall) or latch `A` during the rebounded run and fire automatically upon reaching rope contact (`root_z = 1.803 m`). Recommended: allow `pressed & BUTTON.A` within `≤ 120 cm` of the approached rope (snapping cleanly to `rope_root` facing outward, or firing on arrival).
- **Gate impact.** Human-only; zero impact on existing tests, CPU, or M10-08.

### MD-D3 · Motion & flight models (`R` for `113`; `A` + `clipDrop` for `114/118/119`; `D` for `115/120`)

- **Recommended.** Support three explicit dive motion modes inside `Turnbuckle`:
  1. **Model R (`state === 113` — `265/266/267`):**
     - `rootMotion = true`, no code-driven horizontal travel or parabolic height curve (`t11 = t12 = 0`).
     - For `265/266` (`1639–1649`), play the 2-clip chain `[actorFile, receiverFile]` from `analysis.json → proposed_data.running_dive_chains_113`:
       - **`same-origin` (`1639, 1640, 1643, 1645`):** transition via `b.animation = b.animation!.continueWith(clips.get(step2File))` (step 2 authored in step 1's root frame).
       - **`rebased` (`1641, 1642, 1644, 1646, 1647, 1648, 1649`):** transition via a fresh root-motion `AnimationPlayer(clips.get(step2File), false, true)` at `b.position` (step 1's root displacement already applied).
     - Generalize `clipDrop` to any record whose final clip has `lowestJointY < -60 cm` (`1640–1649`, `1652–1655`, `1665–1668`, plus existing `1662–1663` in `117`): keep `b.position.y` on the start surface (`MAT_HEIGHT`) until the final clip finishes, then apply `locationCode = 2` (`y = 0`, `LOCATION.FLOOR`).
  2. **Model A (`states 114, 118, 119` — `268, 272, 273–275`):**
     - `rootMotion = true`, `clipDrop` as above (`true` for `114` and `118`; `false` for `119`).
     - Compute horizontal correction `c = clamp(aimAlong − naturalAim, lo, hi)` along `travel_yaw` from `analysis.json → proposed_data.model_a_parameters` (clamped by `±diveReach * T` and each record's safe `[lo, hi]` band; if no valid aim target, use `default_correction_cm`).
     - Spread `c` uniformly over the flight window `t11..t12` (`stride = c / (t12 - t11 + 1)` added to `b.position.x/z` alongside root motion). Keep `b.position.y` driven by the clip (no parabolic height overwrite).
  3. **Model D (`states 115, 120` — `269, 278`):**
     - Reuse existing `Turnbuckle` closed-flight code travel (`rootMotion = false`, `minTravel = 100`, `maxTravel = 2 * diveReach * factor`, parabolic closed-flight height over `t11..t12`), with `travelYaw = yaw + 180` (`reversed` inward, clamped `±20°`, `MOVEMENT §7.3`).
- **Evidence.** Packet §§4, 6–9 and `s1`–`s8`:
  - Model D on `114`/`118` without `clipDrop` sinks **`93.1–110.8 cm`** under the floor (`land_y = −0.70 m`), and even with `clipDrop` produces **`85.0–298.9 cm`** end jumps and **`-0.79 to -1.10 m`** barricade overshoots.
  - Model R on `118` (`1666–1668`) sinks **`57.3–88.8 cm`** into the ring platform/skirt; Model R on `119` (`1669`) leaves the diver outside the ropes (`z = 2.51 m`). Model A fixes all of them (`0.0–2.9 cm` platform depth on `118`, all `119` landings `≥ 0.40 m` inside the ring) while connecting `15/15` attacks (`0.40–3.40 m` outside, `0.30–3.20 m` in-ring).
  - Model R on `115/120` leaves `1656/1678` (`3.0 cm` clip travel) at the ropes; Model D launches cleanly across the mat (`0.30–1.90 m` / `0.30–2.55 m` / `0.30–2.05 m`).
- **Alternatives.** (b) Use Model D everywhere with `clipDrop` + pelvis rebase — still double-counts clip travel + code travel on `114`/`118`/`119`, blowing past the `5.30 m` barricade on every `114` dive. (c) Use pure Model R on `114/118/119` — leaves `1666–1668` sinking `57–89 cm` through the apron skirt and `1669` landing back on the apron.
- **Open questions.** None.
- **Gate impact.** Scoped purely to `Turnbuckle` (`113–115, 118–120`); existing `117/121–123` flight math stays bit-for-bit identical.

### MD-D4 · Rope-plant & apron launch geometry (`114`, `115`, `118`, `119`, `120`)

- **Recommended.**
  - **State `113`:** launch at the runner's current ring position when entering the `[R - 12, R]` band along `run.direction`, aligned perpendicular to the approached rope side (`yaw = side * 90`).
  - **State `114` (`268`):** snap/set the launch radial coordinate on the approached rope side to `ROPE_Z − plant_root_to_rope_cm` (`111.8 cm` for `1652/1653`, `109.9 cm` for `1654`, `93.3 cm` for `1655`; `proposed_data.model_a_parameters`), facing outward (`yaw = side * 90`, clamped `±20°` toward outside target — keep perpendicular `0°` default to prevent angled rope-post clipping).
  - **States `115` & `120` (`269`, `278`):** launch at rope-wall contact (`root_z = ROPE_Z − 49.7 cm`, facing outward `side * 90`), with `travelYaw` aimed inward (`side * 90 + 180`, clamped `±20°`, `MOVEMENT §7.3`).
  - **State `118` (`272`):** launch from the wrestler's current apron-track position (`radial = 265 cm`, clamped `±178 cm`), facing and traveling **outward** (`side * 90`, clamped `±20°` toward floor target, matching `117`). Do **not** aim toward the `4.81 m` corner diagonal (`MOVEMENT §7.3`).
  - **State `119` (`273–275`):** set launch radial coordinate on `baseSide` to `ROPE_Z + plant_root_to_rope_cm` (`20.0–26.8 cm` outside `230 cm`, i.e., `250.0–256.8 cm`, `8–15 cm` closer to the rope than the `265 cm` track), facing and traveling **inward** (`baseSide * 90 + 180`, clamped `±30°` toward the ring target per `MOVEMENT §7.3`).
- **Evidence.** Packet §§6–9 and contact sheets `s4_114_rope_dive.png` (row 3 vs row 5), `s5_115_120_springboard.png`, `s6_118_apron_running.png`, `s7_119_apron_standing.png` (row 4 vs row 5). Launching `114` from stance wall contact (`49.7 cm` from ropes) pushes hands/torso through the top rope at `f0` and overshoots the `5.30 m` barricade; aiming `118` along the `4.81 m` corner diagonal clips the corner post at `3–14 cm` and penetrates the platform by `33–103 cm`.
- **Alternatives.** (b) Keep `119` on the `265 cm` apron track without the `8–15 cm` inward shift — acceptable visually (`s7` row 5, only `8–15 cm` gap on the opening hand grip), whereas `114`'s `44–62 cm` offset is essential.
- **Open questions.** Whether `114`'s `44–62 cm` inward launch step should occur instantaneously on entry (`commitPose(true)` / DEV-06 blend) or only clamp the radial coordinate if closer than `plant_root_to_rope_cm` (so a player standing already at `1.1 m` sees `0 cm` snap). Recommended: set radial coordinate to `min(currentRadial, ROPE_Z - plant)` so it never pushes the wrestler closer to the rope.
- **Gate impact.** Local to `Turnbuckle` launch setup; zero impact on ring geometry or existing states.

### MD-D5 · Apron running & `272` (`118`) entry on the `11745` 1D apron track

- **Recommended.** Enable 1D apron running in `Locomotion.startRun` (`src/game/combat/locomotion.ts:515`, removing the blanket `if (b.loc.bits === LOCATION.APRON) return false;` refusal when a tangent D-pad direction along `baseSide` is held):
  - Pressing `C-Down` with a tangent D-pad input along `baseSide` (`|along| > 0.5`) on `LOCATION.APRON` enters `STATE.RUNNING` (`3`), moving along the `radial = 265 cm` apron track at `12.0 u/upd` (`MOVEMENT §4.7`) using the standard run clip (`11839` / style run) facing the tangent direction (`side * 90 ± 90°`).
  - Reaching `±178 cm` (`track.limit`): if `C-Down` is still held and a turnbuckle climb is eligible, invoke `positions.climb(w, match, corner, side)` (`MOVEMENT §4.7`); otherwise stop cleanly at `±178 cm` in `STATE.STANDING` (`1`, inward `11745`).
  - While running on the apron (`LOCATION.APRON`, `STATE.RUNNING`), pressing/holding `A` with a focused floor opponent and slot `272` filled launches **state `118`** (`MD-D2`, `MD-D3`, `MD-D4`). Standard voluntary stop (`stopPressed`) still stops into `STATE.STANDING` (`1`, realigned inward via `alignApron`).
- **Evidence.** `nm-slot-map.csv` specifies `272` input as *"A down while running along the apron"*; `MOVEMENT §4.7` states *"On the apron, running speed remains 12.0. Continuing to hold Run at a corner mounts the turnbuckle."* Currently `locomotion.ts:515` blocks apron running completely, making `272` unreachable for all `13/23` playable wrestlers who carry it (including Austin and AKI Man!).
- **Alternatives.** (b) Keep `startRun` disabled on the apron and trigger `272` from apron standing via `C-Down + A` (or outward D-pad + hold `A`) — avoids touching `Locomotion.running` on the apron, at the cost of diverging from `MOVEMENT §4.7` and `nm-slot-map.csv`.
- **Open questions.** None; stopping at `±178 cm` when `C-Down` is released avoids needing new apron-corner running geometry.
- **Gate impact.** Must preserve existing apron walking (`walkApron`), apron corner traversal (`apronCorners`), apron turnbuckle climbs (`10`), and apron lock-ups (`134/135`, `145–152`). Add unit tests verifying neutral `C-Down` on apron still refuses (no inward/outward run off the apron) and tangent `C-Down` runs at `12 u/upd` and stops cleanly at `±178`.

### MD-D6 · Diving taunts (`267`: `1650/1651`) and empty-`268` fallback (`12103/12104`)

- **Recommended.**
  - **Slot `267` (`1650` Fake Diving Attack `16806`, `1651` Flip Over Fake `16807`):** play in state `113` as a single-clip Model R animation (`no hit test`, `no diveMiss` penalty). On clip completion, invoke `options.completeTaunt(w, move)` (granting the taunt Spirit gain, matching top-rope taunt `233` and apron taunt `234`), apply `endTurn` + `setEndPosture(endCode)` + pelvis rebase (`MD-D7`), and use `prepareKneelRise` for `1651` (`endCode 2`, `MD-D8`).
  - **Empty slot `268` (`13/23` playable Singles, `MD-D6(a)`):** **no-op** when `A` is pressed at the ropes without slot `268` filled (leaving `12104` unmapped and keeping `animations.json` / `animation-file-map.json` untouched, `+0` catalog edits).
- **Evidence.** Packet §5 & `s3_267_taunt_268_fallback.png`: `1650/1651` never contact a floor opponent (`0/73` hits) and stay inside the ring (`z = 1.18–1.19 m`); `12103` (`walk-forward`) backs `0.51 m` away into a crouch (`27.7 cm` from stance) and does not chain into `12104` (`37.2 cm` world jump); `12104` (`unnamed-12104.glb`) has `clipGap === "identity"` and no `nm-engine-animations.csv` row, and is purely cosmetic (stepping onto ropes to look out, then stepping back).
- **Alternatives.** **(b) Wire `12104` as a non-attacking empty-`268` rope-lookout fallback:** add the schema-valid `unnamed-12104` catalog entry, file-map row, and `UNVERIFIED` fallback timing (`length: 60, endCode: 1, endTurn: 0`) from `analysis.json → proposed_data.optional_268_fallback_12104`, loaded on-demand (`+0` startup preload) when `A` is pressed at the ropes with an opponent outside and slot `268` empty.
- **Open questions.** Approve recommended **(a)** no-op on empty `268`, or alternative **(b)** cosmetic `unnamed-12104` rope-lookout fallback?
- **Gate impact.** Under (a): `0` catalog/file-map/timing edits. Under (b): `+1` shared `unidentified/unnamed` catalog entry (`unnamed-12104`, schema-valid with `role: null`, zero `raw`), `+1` file-map row, `+0` startup preload.

### MD-D7 · Landing surfaces, end turns & pelvis rebase (`Body.rebasePelvis`)

- **Recommended.** At the end of every dive clip in `113, 114, 115, 118, 119, 120` (and for consistency, existing `117`!):
  1. Capture `const prevPelvis = { ...b.pelvis };` before changing state/clip.
  2. Apply the final clip's `locationCode` (`2 → FLOOR y = 0`, `1` or `3 → RING/APRON y = 90`, `0 → keep current surface`).
  3. Apply `b.yaw += clip.endTurn;`, `w.setEndPosture(clip.endCode);`, and if `!dive.hit && !dive.isTaunt`, call `options.diveMiss(w, dive.move, w.posture.lying)`.
  4. If `endState(clip.endCode) === 48 && clip.endCode === 2`, call `options.prepareKneelRise(w)` (`MD-D8`).
  5. Transition `match.setState(w, endState(clip.endCode));` and immediately call `b.rebasePelvis(prevPelvis);` (keeping `b.position.y` on the landing surface).
- **Evidence.** Packet §10 & `analysis.json → measure.reference_117`: without rebasing, `113–120` jump up to `40.0 cm` and integrated `117` (`1662/1663`) jumps **`116.7–129.0 cm`** into `12877/12878`. With `rebasePelvis` + `12157`, **`30/31`** records hand off within **`0.9–6.0 cm`** (`10.1 cm` on `1643` upright `endCode 13`).
- **Alternatives.** (b) Rebase only `113–115, 118–120` and leave `117` un-rebased (avoids touching any `117` position assertions in existing tests, at the cost of keeping `117`'s `117–129 cm` pop).
- **Open questions.** Confirm whether `117` should receive the same `rebasePelvis` fix now (recommended) or remain untouched (b).
- **Gate impact.** Check `tests/combat/ringPositions.test.ts` `apron dive 271` assertions if `117` is rebased (only `x/z` moves to match the drawn pelvis; `state = 49`, `y = 0`, `LOCATION.FLOOR` are unchanged).

### MD-D8 · Kneel-rise `12157`, hit windows, target reactions & `DIVE_OUTCOMES` (`+0` rows)

- **Recommended.**
  - **Kneel-rise `12157`:** add `readonly prepareKneelRise: (w: Wrestler) => void;` to `TurnbuckleOptions` (wired to `w => this.motion.prepareKneelRise(w)` in `strikePreview.ts`, identical to `strikeCombat.ts:112`). Call it whenever a dive ends in `endCode === 2` (`8` records in scope: `1639, 1651, 1669, 1670, 1672, 1674, 1675, 1676`).
  - **Hit windows:**
    - **Model R (`113` attacks `1639–1649`):** test `jointStrikeConnects` during **step 2** inside step 2's `windowBegin..windowEnd` (`t3..t4`). (`267` taunts `1650/1651` never test hits.)
    - **Model A (`114`, `118`, `119`):** test `jointStrikeConnects` inside `[min(t3, t11), max(t4, t12)]` (joining the clip's strike window and flight window, matching `measure.py → r_hit_updates` so every record connects cleanly across its full flight).
    - **Model D (`115`, `120`):** test `jointStrikeConnects` during `t11..t12` (same as `121–123`).
  - **Target reactions:** reuse `DV-D1..DV-D5` unchanged!
    - Standing target: `diveHit(w, target, move, behind, match)` → guard crouch dodge `76/3` (`12105`), dazed roll `104`, or forced heavy `45` (`12626`/`12627`), with `behind` computed from `bearing(dive.direction)` (travel heading — automatically handles `115/120` `reversed` inward travel without double-flipping!).
    - Lying target (`115` `269`, `119` `274`, `120` `278`, or any dive meeting a lying target): `diveLyingHit(w, target, move, match)` → immediate `99` (`12107` face up / `12108` face down; none of the 31 records has `0x10` splash or `0x200` pin).
  - **`DIVE_OUTCOMES` (`src/data/combat/diveOutcomes.ts`):** **`+0` new rows** (stays at `19` rows).
- **Evidence.** Packet §§1, 2, 10: `0/31` records have `endsInPin`, `0/31` have `t12 === 255`, and `0/31` have `A+1/A+3/A+4` outcome clips; `12157` cuts `endCode 2` seams from `37.2–40.0 cm` down to `2.4–6.0 cm`.
- **Alternatives.** (b) Defer lying hits in `115`/`119(274)`/`120` to clip end even without `DIVE_OUTCOMES` — would trigger `99` AFTER the diver already finishes rolling/kneeling (`20–40` updates after impact on `1674`/`1676`!). Immediate contact matches `DV-D5`'s established no-outcome rule.
- **Open questions.** None.
- **Gate impact.** Reuses already-tested `DV-D1..DV-D5` callbacks and `Locomotion.prepareKneelRise`.

### MD-D9 · Catalog audit of `moves/ringside/flying-attacks/` `assumed` placements (zero `raw`)

- **Recommended.**
  - Record as settled evidence that **all `11`** `*-target` entries in `moves/ringside/flying-attacks/` (`16785, 16787, 16789, 16791, 16793, 16795, 16797, 16799, 16801, 16803, 16805`) are **solo step-2 diver clips** for state `113` (`1639–1649`), never paired opponent animations.
  - Follow the `dives-and-pins-packet` precedent (which left the 23 `laying-target` `assumed` diver-outcome rows untouched in `animations.json`): make **zero edits to `animations.json`** for these 11 entries, and ensure `Turnbuckle` plays them strictly as solo clips (never reading `.placement` or calling `PairedMoves`).
  - All `proposed_data` in `analysis.json` contains **zero `raw` fields**.
- **Evidence.** Packet §4.1 (`0.0–13.8 cm` step-1→step-2 pose continuity across all 11 records; `analysis.json → facts.assumed_placements` matches all 11 `113` step-2 files exactly).
- **Alternatives.** (b) Strip the unused `placement` field from the 11 `moves/ringside/flying-attacks/*-target` entries in `animations.json` (`animations.schema.json` allows `role: "target"` without `placement`, though `pair` remains required) — optional catalog cleanup, zero runtime effect.
- **Open questions.** Confirm keeping `animations.json` untouched (recommended, matching `dives-and-pins-packet`) vs stripping those 11 unused `placement` objects (b).
- **Gate impact.** Zero schema or `tests/catalogs.test.ts` impact.

### MD-D10 · Strategy A on-demand loading (`+0` startup preload)

- **Recommended.** Stage the actor clip (and step-2 clip for `113` records `1639–1649`) **on-demand** when a move is requested, using `Turnbuckle`'s existing `resources()` / `positionalResource(w, file)` gate (`src/ui/combat/strikePreview.ts:660`). Add **`+0`** files to `strikeClipFiles` (`src/data/combat/strikeClips.ts`).
- **Evidence.** `analysis.json → facts.preload`: the Singles startup union is **`914`** files (`537` Match Dev) and already contains all `6` dive reaction files (`12105–12108`, `12626–12627`). Every one of the `42` played move clips resolves with `clipGap === null` and `timingSource: "move-csv"`.
- **Alternatives.** (b) Preload all 10 slots in `strikeClipFiles` — adds up to `+42` GLBs to startup preload for moves that may never be triggered in a match, violating Strategy A.
- **Open questions.** None.
- **Gate impact.** Preserves `914` Singles / `537` Match Dev startup preload invariant (`tests/combat/strikeClips.test.ts`, `tests/combat/matchDevFixture.test.ts`).

### MD-D11 · Human-only rollout vs CPU opt-in

- **Recommended.** Keep all 10 new slots (`113, 114, 115, 118, 119, 120`) **human-only** in Phase B (`w.control.kind === "human"` gate on the new triggers), while registering `113–115, 118–120` in `cpu/perception.ts` `ATTACK_LEAVES` so CPU opponents can recognize and defend against human-initiated dives. Defer CPU dive opt-in to a future CPU policy pass.
- **Evidence.** Matches `DV-D12` (perch dives are human-only; 110 M10-08 replays visit 0 dive states), `RG-D11`, and `CT-D8`.
- **Alternatives.** (b) Opt CPU into `265/266` or `272` immediately — requires new CPU policy rules, legality certificates, and M10-08 re-baselining.
- **Open questions.** None.
- **Gate impact.** **Zero** change to the 110 M10-08 replays (SHA-256 `4fe3acbc...`) and **zero** change to the 529 Singles certificates (SHA-256 `eeba7eba...`).

---

## Integration contract (for the TypeScript worker, after approval)

Mark every VPG-design rule in code with `// VPG design: MISSING-1V1-DIVES-SPEC MD-Dn.` (or `// UNVERIFIED: MISSING-1V1-DIVES-SPEC MD-Dn.` where source behavior is untraced). All exact parameter tables come from `docs/animations/missing-1v1-dives-packet/analysis.json → proposed_data`.

### Data

1. **`data/animations/animations.json` & `data/animations/animation-file-map.json`:** **no change** under recommended `MD-D6(a)` and `MD-D9`. (Only if `MD-D6(b)` is approved: append `proposed_data.optional_268_fallback_12104.catalog_addition` and `file_map_addition`, plus `fallback_timing` in `src/data/combat/animations.ts`.)
2. **`src/data/combat/diveOutcomes.ts`:** **no change** (`+0` rows, `MD-D8`).
3. **`src/data/combat/strikeClips.ts`:** **no change** (`+0` startup preload, `MD-D10`).
4. **New `src/data/combat/ropeApronDives.ts`** (`MD-D3`, `MD-D4`, `MD-D8`):
   - Typed lookup tables copied verbatim from `analysis.json → proposed_data`:
     - `RUNNING_DIVE_CHAINS_113: ReadonlyMap<number, { readonly step2: number; readonly chainMode: "same-origin" | "rebased"; readonly rangeCm: 180 | 390; readonly clipDrop: boolean }>` (`11` rows: `1639–1649`).
     - `MODEL_A_DIVE_PARAMS: ReadonlyMap<number, { readonly plantRootToRopeCm: number | null; readonly naturalAimCm: number; readonly correctionMinCm: number; readonly correctionMaxCm: number; readonly defaultCorrectionCm: number; readonly clipDrop: boolean }>` (`15` rows: `1652–1655`, `1665–1668`, `1669–1672`, `1674–1676`).
     - `export function diveRequiredFiles(recordId: number, actorFile: number): readonly number[]` → `[actorFile, chain.step2]` for `113` attacks, else `[actorFile, ...diveOutcomeFiles(actorFile)]`.

### Source

5. **`src/game/combat/types.ts`** (`MD-D1`): optionally add named `STATE` constants for `113, 114, 115, 118, 119, 120` (matching `117/121–123` numeric usage).
6. **`src/game/combat/turnbuckle.ts`** (`MD-D1..MD-D8`, `MD-D10`):
   - Register states `[113, 114, 115, 117, 118, 119, 120, 121, 122, 123]` under `"Attacking.Dives"`.
   - Add `readonly prepareKneelRise?: (w: Wrestler) => void;` to `TurnbuckleOptions`.
   - Extend `Dive` with `mode: "R" | "A" | "D"`, `step2File: number | null`, `step2Mode: "same-origin" | "rebased" | null`, `inStep2: boolean`, `isTaunt: boolean`, `correctionCm: number`, `hitWindow: readonly [number, number] | null`.
   - Add public entry methods (human-only gated, with on-demand `resources()` request queuing matching `apronRequests`):
     - `runningDive(w: Wrestler, match: Match): boolean` (`113` `265/266/267`, `120` `278`, and `118` `272` when `b.loc.bits === LOCATION.APRON`);
     - `ropeDive(w: Wrestler, match: Match): boolean` (`114` `268` and `115` `269` when standing in ring touching a rope wall);
     - Extend `apron(w: Wrestler, match: Match)` to handle inward `D-pad + A` → `119` (`273/274/275`) alongside existing outward `271` (`117`).
   - Implement Model R (with `same-origin` `continueWith` vs `rebased` step-2 switch), Model A (root motion + clamped flight-window correction `c / duration`, generalized `clipDrop`, `114`/`119` plant radial alignment), and Model D (`115`/`120` reversed inward `±20°`).
   - At dive end (`diving`), apply `locationCode`, `endTurn`, `setEndPosture`, `completeTaunt` (for `267`) or `diveMiss` (on non-taunt miss), `prepareKneelRise` when `endCode === 2`, transition to `endState(endCode)`, and `b.rebasePelvis(prevPelvis)` (`MD-D7`, `MD-D8`).
7. **`src/game/combat/locomotion.ts`** (`MD-D1`, `MD-D5`):
   - Add `113, 114, 115, 118, 119, 120` to the `physics()` bypass list (`locomotion.ts:1164`).
   - In `startRun()` (`locomotion.ts:515`), allow tangent D-pad + `C-Down` on `LOCATION.APRON` to enter `STATE.RUNNING` along `baseSide` at `12.0 u/upd` (`radial = 265`), stopping cleanly at `±178 cm` (or climbing corner if `C-Down` held and climb eligible).
8. **`src/game/combat/strikeInput.ts`** (`MD-D2`):
   - Wire `runningDive` at the top of `running()` (after `B`/`R`/`L`, before `runningGrab`) and `ropeDive` in `standing()` on `pressed & BUTTON.A` (before ordinary `grab`).
9. **`src/game/combat/cpu/perception.ts`** (`MD-D1`, `MD-D11`):
   - Add `113, 114, 115, 118, 119, 120` to `ATTACK_LEAVES` (`perception.ts:60–64`).
10. **`src/ui/combat/strikePreview.ts`** (`MD-D2`, `MD-D8`):
    - Pass `prepareKneelRise: w => this.motion.prepareKneelRise(w)` to `new Turnbuckle({...})`.
    - Pass `runningDive` / `ropeDive` callbacks into `StrikeCombat` / `StrikeInput`.

### Unit & browser tests

- **Unit tests (`tests/combat/ringPositions.test.ts` & new `tests/combat/missingDives.test.ts`):**
  - `113` (`265/266`): Austin (`1639` Baseball Slide — stays in ring, `12157` kneel-rise, hits floor opponent at `1.0 m`), Essa Rios (`1644` `rebased` / `1640` `same-origin` — crosses top rope, lands on floor `y = 0`, `LOCATION.FLOOR`, rebased seam `≤ 2 cm`), `0x20` `390 cm` range (`1647/1648`), and `267` (`1650` Fake Diving Attack — taunt Spirit gain, `0` hits, stays in ring).
  - `114` (`268`): Jericho / Eddie (`1653` Vaulting Body Press) at ropes with opponent outside → plant offset `111.8 cm`, Model A correction, hits standing floor target (`45` / `12626`), lands on floor inside barricade; empty `268` (Austin) is a no-op under `MD-D6(a)`.
  - `115` (`269`) & `120` (`278`): Jericho (`1656` standing at ropes vs lying opponent; `1678` Lionsault after rebound) and Edge (`1677` Back Elbow) → Model D `reversed` inward travel, connects with lying target (`99` `12107/12108`) and standing target (`45` `12626/12627`), stays inside ring.
  - `118` (`272`): apron running (`C-Down` + tangent D-pad at `12 u/upd`, stops at `±178`, climbs with `C-Down` held), Austin (`1665`) and Benoit (`1666`) launch outward with Model A correction, clearing the `2.80 m` skirt (`0–3 cm` platform depth) and hitting floor target.
  - `119` (`273/274/275`): Jericho (`1670` standing, `1675` lying) and Essa Rios (`1672` Special!) from apron with inward `D-pad + A` → slingshot into ring (`lcode 1`), hit standing (`45`) / lying (`99`), and rise cleanly through `12157` (`endCode 2`).
  - Guard dodge (`76/3` `12105`) and dazed roll (`104`) work identically across `113/114/118/119/120`.
  - Preload & CPU gate: `strikeClipFiles` stays at `914` Singles / `537` Match Dev (`+0`); M10-08 replays and 529 certificates remain bit-identical.
- **Browser combat tests (`tests/browser-combat/`):**
  - Real-input Chromium/WebGL scenarios covering at least: (a) running `113` dive over/under the ropes to a floor opponent (`Baseball Slide` / `Suicide Dive`), (b) `118` apron running dive (`272`), (c) `119` apron → ring slingshot (`273/274`), and (d) `120` rebound springboard (`278` Lionsault), asserting `checkRuntime()`, zero "Preview paused", and exact state/clip transitions.

### Validation gate (Phase B)

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir /tmp/vpg-check-build --emptyOutDir
npm run test:browser:combat
```

---

## Open questions for user approval

1. **`MD-D6` (Empty `268` fallback):** approve recommended **(a)** no-op when slot `268` is empty (`0` catalog edits), or alternative **(b)** wire `unnamed-12104` (`61` samples, steps onto ropes to look out) as a cosmetic fallback using `proposed_data.optional_268_fallback_12104`?
2. **`MD-D5` (Apron running for `272`):** approve recommended **(a)** enable 1D tangent running at `12.0 u/upd` along the apron (`±178 cm` stop / corner climb) so `A` down while running triggers `118`, or alternative **(b)** keep apron running disabled and trigger `272` from apron standing (`C-Down + A`)?
3. **`MD-D7` (`117` rebase parity):** include integrated `117` (`271`, `1662/1663`) in the new dive-exit `rebasePelvis` fix (eliminating its `117–129 cm` landing jump) now, or restrict `rebasePelvis` to the six new states (`113–115, 118–120`)?
4. **`MD-D9` (11 unused `assumed` ringside placements):** leave the 11 unused `moves/ringside/flying-attacks/*-target` rows untouched in `animations.json` (recommended, matching `dives-and-pins-packet`), or strip their unused `placement` objects?
5. **`MD-D2` (`120` `278` trigger timing):** accept fresh `A` press within `≤ 120 cm` of the approached rope after rebound (recommended), or latch `A` during the rebounded run to fire strictly on rope contact?
