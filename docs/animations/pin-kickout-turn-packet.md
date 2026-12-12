# BLEND-D9-D3 pin kick-out turn packet

Reviewed **2026-12-12** on `330a84e8` with Blender 5.0.1 (headless, factory
startup, nothing saved) and the unchanged runtime. This packet closes the source
review that [BLEND-D9-CONTINUITY-TRIAGE.md §5 D9-D3](../combat/BLEND-D9-CONTINUITY-TRIAGE.md#5-decisions-for-stage-2)
and [decision log §40](../combat/IMPLEMENTATION-DECISIONS.md#40-wave-5-package-k-and-blend-d9--2026-12-08)
left open. It changes no `src/`, test, catalog or schema file.

Reproduce everything (about 25 s) from the repository root:

```sh
docs/animations/pin-kickout-turn-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](pin-kickout-turn-packet/analysis.json) | Timing, closed-form yaw fits, per-case seams (64 cases), counterfactuals, Blender overlap |
| [pin_kickout_seams.jpg](pin-kickout-turn-packet/screenshots/pin_kickout_seams.jpg) | Kick-out actor seam per approach: outgoing, shipped, rebased, rebased with best turn |
| [pin_rope_break_seams.jpg](pin-kickout-turn-packet/screenshots/pin_rope_break_seams.jpg) | The same for the step-4 rope-break/release clips |
| [scripts/](pin-kickout-turn-packet/scripts) | Runtime recorder (Vitest probe), seam analysis, Blender BVH/render tool, sheet and output builders |

## 1. Summary

1. **The two recorded kick-out turns are correct.** `12270` (`+139.92188°`)
   and `12290` (`−137.64157°`) reproduce exactly with the triage's
   closed-form pelvis fit. In the real runtime, a whole-body fit with the pelvis
   held in place gives `+139.47°` and `−138.10°`. Each leaves the body axis
   within **0.3°** of the incoming lying pose. A1 `12260` (`π`, Package G) is
   confirmed the same way (`179.46°`).
2. **`12280` needs `−20.39025°`.** It is correctly face-down (`12521`, end
   code 47). The face-up alternative `12520` leaves a **179.9°** pelvis error.
   With no turn, the face-down body is twisted by **20.4°** (29.7 cm max joint
   error after a rebase). The turn removes it (0.13° pelvis residual, 11.4 cm
   max joint error).
3. **New finding: every timed pin release teleports the pinner.** The actor's
   world pelvis jumps **26 / 73 / 172 / 68 cm** (A1–A4) at the kick-out handoff
   and **37 / 82 / 182 / 76 cm** at the rope-break handoff. The turns cannot fix
   this. The shared-origin pin clips draw the actor's pelvis 36–182 cm from his
   body origin. `Mat.advanceRelease` then installs the recovery or stance clip
   at that origin without the pelvis rebase the other paired endings use.
   Rebasing the pelvis brings every actor seam to **9.2–13.7 cm** max joint
   motion (11.8 cm for A3 with its turn). Receivers already show **10.1–18.2 cm**
   at their own seams.
4. **Rollover `54/55` is not affected.** Its actor and receiver move ≤ 3 cm and
   ≤ 10 cm at the pelvis. The rollover actor's 73–75 cm change into stance
   `12519` is an upright posture snap (arms and head rise 48–71 cm), outside
   D9-D3 (§6).

All measurements are identical at world headings 0°, 90°, 180° and 275° (zero
spread at 0.01 cm / 0.01°).

## 2. Identity

Every file's GLB `animations[0].extras.file` equals its numeric file and
`extras.path` equals its catalog path. The join is
`animation-file-map.json` file → clip ID → `animations.json` path.

| Approach | Kick-out actor / receiver | Step-4 actor / receiver | Actor end code |
|---|---|---|---|
| A1 Head | `12260` `pinning-approach-1-step-3` / `12261` | `12262` / `12263` | 46 → `12520` |
| A2 Right Side | `12270` `pinning-approach-2-step-3` / `12271` | `12272` / `12273` | 46 → `12520` |
| A3 Feet | `12280` `pinning-approach-3-step-3` / `12281` | `12282` / `12283` | **47 → `12521`** |
| A4 Left Side | `12290` `pinning-approach-4-step-3` / `12291` | `12292` / `12293` | 46 → `12520` |

Recovery and stance targets: `12520` `lying-on-the-mat-pose-27` (face up),
`12521` `lying-on-the-mat-pose-28` (face down), `12519`
`back-to-a-stance-after-an-action-stances`. Paths are under
`assets/animations/shared/{pinning,ground/lying,standing/stances}/`.

## 3. Timing and playback

All files use Package G `mat-fallback` baked half-frame clocks
(`UNVERIFIED`; no `nm-engine-animations.csv` or `nm-move-timing.csv` row).
The kick-out lengths are 30/38 (A1), 30/30 (A2, A3) and 27/27 (A4). Both pairs
play one-shot with root motion (`matReleasePlayback`). `Mat.advanceRelease`
calls `applyEnding` for both members once both halves are complete on the same
update. `applyEnding` adds `clip.endTurn` to body yaw about the body origin,
applies the location code and sets the end posture. Then `match.release` hands
both wrestlers to recovery (49) or stance (48).

The last drawn sample is frame `length − 1` when both halves end together (A2:
29, A3: 29, A4: 26). For A1 it is frame 30, because `12260` ends 8 updates
before `12261` and holds its final sample. The GLB's final sample is never drawn
in A2–A4. This explains the 1.7–2.4° difference between the triage's
final-sample residuals and the runtime residuals below.

| File | Data end turn | Closed-form fit, final sample (residual) | Fit, last drawn frame (residual) | Error at turn 0 |
|---|---:|---:|---:|---:|
| `12260` | `+180°` | `−179.648°` (0.04°) | `−179.652°` (1.03°) | 179.65° |
| `12270` | `+139.92188°` | `+139.92188°` (0.03°) | `+139.759°` (1.74°) | 139.92° |
| `12280` | `0` | **`−20.39025°`** (0.13°) | **`−20.39025°`** (0.13°) | 20.39° |
| `12290` | `−137.64157°` | `−137.64157°` (1.18°) | `−137.832°` (2.36°) | 137.64° |

The fit is the triage's §2.2 formula, applied to the clip-local pelvis
rotations: `δ = 2·atan2(b, a)` with `a = dot(qOut, qIn)` and
`b = dot(qOut, Y(180)·qIn)`. Engine yaw follows `rotate()` in
`src/game/combat/geometry.ts`.

## 4. Placement

Unchanged. The runs use the approved Package G approach placements from the
catalog (`likely`, strict lookup). No placement is proposed. The rebase in §7
moves the body origin only after the pair is released.

## 5. Transitions

The recorder (`kickout_record.probe.ts`) reproduces the cover test in
`tests/combat/strikeClips.test.ts`: seed 42, The Rock's moveset pinning Steve
Austin, normalized Austin hit radii, and the receiver face up at the origin with
`sandboxRefereeCount = 0`. It runs each approach at four headings. The hold
count runs out into the kick-out pair. Rope break uses the test's method: after
the first hold update, both bodies move so the receiver touches the east ropes.
The seam compares the last committed release tick with the first committed
recovery or stance tick.

Counterfactuals come from the recorded poses, since `Body.joints = position +
rotate(localJoints, yaw)`. A different turn rotates the incoming pose about the
body origin. A rebase translates it so its pelvis matches the outgoing pelvis
in X/Z, which is what `Body.rebasePelvis` does.

**Kick-out actor** (max over four headings; joint distances in cm):

| Approach | Pelvis offset from origin out / in | Shipped pelvis / max joint | Rebase + shipped turn: max / mean | Pelvis rotation, body axis | Best full-joint turn after rebase |
|---|---:|---:|---:|---:|---:|
| A1 `12260` | 36 / 10 | **26.0 / 30.5** | 11.2 / 2.9 | 0.3°, 0.2° | `+179.46°` |
| A2 `12270` | 80 / 10 | **72.6 / 80.5** | 13.6 / 4.3 | 1.8°, 0.3° | `+139.47°` |
| A3 `12280` | 182 / 10 | **172.2 / 184.6** | 29.7 / 14.6 (11.8 / 5.0 at `−19.82°`) | 20.4°, 20.5° (0.1° at `−20.39°`) | `−19.82°` |
| A4 `12290` | 75 / 10 | **68.0 / 74.5** | 11.6 / 3.9 | 2.4°, 0.0° | `−138.10°` |

Without the rebase, turn 0 gives a 140–180° head/feet reversal on A1, A2 and A4
(170–203 cm max joint). The opposite sign gives 80–85°. The recorded signs are
the only good ones.

**Rope-break (step-4) actor into stance `12519`:**

| Approach | Data end turn | Shipped pelvis / max joint | Rebase + shipped turn: max / mean | Best turn after rebase |
|---|---:|---:|---:|---:|
| A1 `12262` | 0 | **36.5 / 41.9** | 9.2 / 2.6 | `+0.47°` |
| A2 `12272` | 0 | **81.5 / 86.7** | 9.9 / 4.6 | `+0.54°` |
| A3 `12282` | `−90°` | **181.8 / 185.6** | 9.8 / 3.7 | `−86.34°` |
| A4 `12292` | 0 | **75.5 / 80.3** | 9.3 / 4.5 | `+0.55°` |

The Package G step-4 turns are confirmed. Only the position is wrong.

**Receivers** (kick-out and rope break, all into `12520` at turn 0): pelvis
jumps are 0–10 cm and max joint motion is 10.1–18.2 cm shipped. A rebase gives
9.7–14.8 cm. The rope-break A4 receiver gains the most (18.2 → 10.9 cm).

**Blender BVH contact** (Austin mesh on both, 790 triangles each; actor vs
receiver triangle-pair overlap):

| Seam | Outgoing (authored) | Shipped | Rebased |
|---|---:|---:|---:|
| Kick-out A1 / A2 / A3 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| Kick-out A4 | 66 | 0 | 82 (77 at best turn) |
| Rope break A1 / A2 | 12 / 38 | 0 / 0 | 12 / 39 |
| Rope break A3 / A4 | 0 / 0 | 0 / 0 | 0 / 0 |

The rebase reproduces the contact already authored in the last release frame.
The shipped seam loses that contact only because the actor slides 40–70 cm
away. The lowest actor vertex sits 0.2–4.0 cm below the mat surface in every
column, including the authored outgoing frame. Pelvis-centroid separation goes back to the authored value: for example,
A3 kick-out is 105.6 cm outgoing, 149.8 cm shipped and 107.1 cm rebased.

## 6. Rule status

- **Source facts:** file identities, GLB sample counts, end codes 46/47
  (posture), the A3 face-down ending and the shared-origin authoring of the pin
  clips.
- **Audited stand-ins (`UNVERIFIED`):** all Package G baked clocks and every
  `mat-fallback` end turn. Engine yaw for `12260`, `12270`, `12280`, `12290`
  and `12282` is fitted from the clips, not recovered from the engine.
- **Approved VPG precedent for the rebase:** `Grapples.finishRelease`
  (back-corner-counter-packet §7.2/§7.9, `rebaseStance`), `Mat.finishDrag`
  (MATREC-D4), `PositionPairs` and the BLEND-D9-D2 synthetic lying entry all
  carry the final world pelvis into the new clip's origin.
- **Not D9-D3:** the rollover actor's stance handoff (`12358–12373` even →
  `12519`) keeps its pelvis within 3 cm, but its head and hands rise 48–71 cm
  as the bent-over pose snaps upright. That is a missing straighten-up or
  render-blend question. It is not a turn or rebase problem.

## 7. Decisions for integration

**Approved by the user on 2026-12-12: D3-a, D3-b and D3-c as recommended, with both members
rebased.** Integration is delegated to the single `src/` writer (Codex gpt-6.2-sol) under §8.

- **D3-a: keep `12270` and `12290` as recorded.** **Recommended:** keep
  `+139.92188°` and `−137.64157°` and cite this packet in their `UNVERIFIED`
  notes. Alternative: switch to the runtime-frame fits (`+139.76°` /
  `−137.83°`). This changes the residual by under 1° and is not worth the
  churn.
- **D3-b: record `12280` end turn `−20.39025°`.** **Recommended:** add it to
  `packageGMatFallbacks`, the same way as the other two. Alternative: leave
  `12280` at 0 and accept a 20° twisted face-down handoff.
- **D3-c: carry the world pelvis through timed mat releases.**
  **Recommended:** in `Mat.advanceRelease`, capture both members' world
  pelvis before `applyEnding`. After `match.release` installs the recovery or
  stance clips, call `rebasePelvis(endpoint)` on both bodies, set
  `previousPosition` and `previousYaw`, then call `commitPose(true)`, as
  `Grapples.finishRelease` does. This covers every clip-pair release of a `68/69`
  cover: kick-out (step 3), and rope break or the director's release
  (step 4). Immediate
  plans already rebase through BLEND-D9-D2. Alternative: actor only. The
  receivers' 5–10 cm A3/A4 jumps would remain.

## 8. Integration contract (single writer: `src/`, tests, catalog)

Production paths:

- `src/data/combat/animations.ts`: the `12280` turn, plus `UNVERIFIED` notes
  citing this packet.
- `src/game/combat/mat.ts`: the `advanceRelease` rebase.

No catalog, schema, placement or asset changes.

Tests to add or extend:

- `tests/combat/animations.test.ts`: add `[12280, -20.39025, 20.39, 0.13]`
  with lying target `12521` (generalize the face-up-only case).
- `tests/combat/strikeClips.test.ts` (cover through kick-out and rope break):
  expect an end turn of `−20.39025` for `12280`. For both members at headings
  0/90/180/275, assert that the world pelvis X/Z on the first recovery or
  stance tick is within 0.5 cm of the last release tick. Assert the actor's max
  joint step is ≤ 15 cm (≤ 12 cm for A3 with its turn).
- Keep `tests/combat/blendD9.test.ts` and every M10-08 and Singles certificate
  green.

Invariants:

- Turns are applied once, and the rebase happens once per member after the
  release.
- `MatchDirector` pin, rope-break and result order is unchanged.
- No `src/game/` imports of Babylon, CSV, data aliases or persistence.
- The rebased body origin is still subject to the existing wall and push-out
  rules. Report any new boundary contact.
- Rerun the full gate: typecheck, `npx vitest run --maxWorkers=2`, a
  temporary-output Vite build, and both Chromium suites. The combat suite's
  mat, recovery and apron cases cross this path.
