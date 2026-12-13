# TP transition protection

Local commit `6ecf962a3cf3a396c6faa80f99d93bf86fee37fb` on `chaotix610/bh-d2-lockup-options`.

## Target phase rules

| State | Protected | Attackable under the existing attack rules |
| --- | --- | --- |
| 79, 153, 48, 52, 110, 111, 155, 112 | Both get-up phases, mat roll, stance return, tree of woe, ring transits, slide-in and rope fall | |
| 10 | Climb start, descent and perch taunt | Step 3 perch |
| 50 and 51 | Step 1 recovery | Step 0 wait |
| 23 | Entry 12147 and exit 12149 | Dazed loop 12148 and re-hit 12150 |
| 24 | Entry 12052 or non-looping 12057, exits 12058 and 12059 | Dazed loops 12056 and looping 12057, re-hit 12050 |
| 45, 53 and 49 | | Hit reaction, stagger and lying |

The engine predicate is in `src/game/combat/transitions.ts`. Its callers include shared strike contact, grab contacts and revalidation, mat attack entry, turnbuckle and apron dives, apron strikes and CPU target facts. Dive launches aimed at a protected target take the normal miss path. A dive also checks eligibility again before contact. The tests verified body push against a get-up target and the running B slot switch between corner impact and the dazed loop.

For the authored parry 180 to Punch 188, only a currently committed counter link with that exact recipient can hold step 0. The stun countdown keeps ticking. In the real-clip fixture, the recipient waited two full updates past timer expiry and the punch connected at frame 17. A forced miss released into step 1 at the frame 18 contact-window boundary, and a distinct attacker's strike remained excluded during that recovery.

The existing state 24 routes supply the impact and dazed-loop test. The whip-to-corner follow-up depends on the upcoming surface-collision slice, which owns the change from arriving at standing to turning into the front state 24 corner position.
## M10-08 replay comparison

All 110 replays changed against ea1e431f. Both runs of each seed, matchup and index assignment matched each other in the baseline and in the candidate. All 529 Singles certificates matched byte for byte.

The first difference in the 55 matchup cases was at get-up in 50 cases (including two that observed the start of get-up within that update), doubled-over recovery in three cases, a rope-lean impact in one case and a stance recovery in one case. CPU legality can remove a decision draw even when the fallback pad word matches the baseline. The implementation adds no RNG draw calls.

With seed 18446744073709551615, Normal CPU as wrestler 0 versus the scripted human ended in a CPU count-out win at update 2,453. The baseline reached the 3,600-update cap without a result. The other 54 matchup cases retained their baseline result status.

Each row lists the first differing update in both deterministic runs for that seed and assignment. A numeric phase is shown as state/step/clip.

| Seed and writers in index order | Update | Protected phase | First trace fields that changed |
| --- | ---: | --- | --- |
| 0 easy/easy | 190 | 79/1/12157 | pads, states, cpuRngs |
| 0 normal/normal | 218 | 79/0/12153 | pads, states, cpuRngs |
| 0 hard/hard | 391 | 79/1/12157 | pads, states, positions, cpuRngs |
| 0 easy/hard | 196 | 79/1/12157 | pads, states, positions, cpuRngs |
| 0 hard/easy | 190 | 79/1/12157 | pads, states, cpuRngs |
| 1 easy/easy | 360 | 79/1/12157 | pads, states, cpuRngs |
| 1 normal/normal | 330 | 79/1/12157 | pads, states, cpuRngs |
| 1 hard/hard | 298 | 79/1/12157 | pads, states, cpuRngs |
| 1 easy/hard | 171 | 79/1/12157 | pads, states, positions, cpuRngs |
| 1 hard/easy | 145 | 79/1/12157 | pads, states, positions, cpuRngs |
| 42 easy/easy | 196 | 51/1/12563 | pads, states, positions, cpuRngs |
| 42 normal/normal | 169 | 79/0/12153 | pads, states, positions, cpuRngs |
| 42 hard/hard | 1798 | 79/1/12157 | pads, states, positions, cpuRngs |
| 42 easy/hard | 363 | 79/1/12157 | pads, states, cpuRngs |
| 42 hard/easy | 491 | 79/1/12157 | pads, states, cpuRngs |
| 2026 easy/easy | 155 | 51/1/12563 | pads, states, cpuRngs |
| 2026 normal/normal | 298 | 79/0/12153 | pads, states, cpuRngs |
| 2026 hard/hard | 527 | 79/1/12157 | pads, states, positions, cpuRngs |
| 2026 easy/hard | 270 | 79/1/12157 | pads, states, cpuRngs |
| 2026 hard/easy | 231 | 23/0/12147 | pads, states, positions, cpuRngs |
| 18446744073709551615 easy/easy | 278 | 79/1/12157 | pads, states, cpuRngs |
| 18446744073709551615 normal/normal | 342 | 79/1/12157 | pads, states, cpuRngs |
| 18446744073709551615 hard/hard | 197 | 48/0/12519 | pads, states, positions, cpuRngs |
| 18446744073709551615 easy/hard | 427 | 79/1/12157 | pads, states, positions, cpuRngs |
| 18446744073709551615 hard/easy | 368 | 79/1/12157 | pads, states, cpuRngs |
| 0 easy/scripted | 180 | 79/1/12157 | pads, states, cpuRngs |
| 0 scripted/easy | 279 | 79/1/12157 | pads, states, cpuRngs |
| 0 normal/scripted | 181 | 79/1/12157 | pads, states, cpuRngs |
| 0 scripted/normal | 309 | 79/1/12157 | pads, states, cpuRngs |
| 0 hard/scripted | 179 | 79/1/12157 | pads, states, cpuRngs |
| 0 scripted/hard | 219 | 79/1/12157 | pads, states, cpuRngs |
| 1 easy/scripted | 320 | 79/1/12157 | pads, states, cpuRngs |
| 1 scripted/easy | 145 | 79/1/12157 | pads, states, positions, cpuRngs |
| 1 normal/scripted | 323 | 79/1/12157 | pads, states, cpuRngs |
| 1 scripted/normal | 129 | 79/0/12153 | cpuRngs |
| 1 hard/scripted | 228 | 79/1/12157 | pads, states, cpuRngs |
| 1 scripted/hard | 171 | 79/1/12157 | pads, states, positions, cpuRngs |
| 42 easy/scripted | 206 | 79/0/12158 | cpuRngs |
| 42 scripted/easy | 283 | 79/1/12157 | pads, states, cpuRngs |
| 42 normal/scripted | 370 | 79/0/12153 | pads, states, positions, cpuRngs |
| 42 scripted/normal | 176 | 79/1/12157 | pads, states, cpuRngs |
| 42 hard/scripted | 883 | 79/1/12157 | pads, states, positions, cpuRngs |
| 42 scripted/hard | 363 | 79/1/12157 | pads, states, cpuRngs |
| 2026 easy/scripted | 480 | 79/1/12157 | pads, states, positions, cpuRngs |
| 2026 scripted/easy | 1101 | 79/1/12157 | pads, states, cpuRngs |
| 2026 normal/scripted | 210 | 79/0/12153 | cpuRngs |
| 2026 scripted/normal | 484 | 79/1/12157 | pads, states, cpuRngs |
| 2026 hard/scripted | 210 | 79/0/12153 | cpuRngs |
| 2026 scripted/hard | 442 | 79/0/12153 | pads, states, positions, cpuRngs |
| 18446744073709551615 easy/scripted | 312 | 79/1/12157 | pads, states, cpuRngs |
| 18446744073709551615 scripted/easy | 122 | 51/1/12563 | pads, states, cpuRngs |
| 18446744073709551615 normal/scripted | 308 | 79/1/12157 | pads, states, positions, cpuRngs |
| 18446744073709551615 scripted/normal | 323 | 79/0/12153 | pads, states, cpuRngs |
| 18446744073709551615 hard/scripted | 366 | 79/1/12157 | pads, states, positions, cpuRngs |
| 18446744073709551615 scripted/hard | 352 | 79/1/12157 | pads, states, positions, cpuRngs |

## Validation

| Gate | Result | Wall time |
| --- | --- | ---: |
| Typecheck | Zero errors | 12.12 s |
| Focused Vitest | 505/505 across 12 files | 29.94 s |
| Full Vitest with two workers | 1,338/1,338 across 70 files | 103.65 s |
| Baseline M10-08 and roster certificate comparison | 110 replays and 529 certificates passed | 75.63 s |
| Candidate M10-08 and roster certificate comparison | 110 replays and 529 certificates passed | 69.57 s |
| Vite build to /tmp/vpg-tp-build | 9,559 modules, chunk-size warning | 5.27 s |
| Focused development Chromium | 2/2 | 27.87 s |
| Full development Chromium | 54/54 | 566.50 s |
| Production Chromium served from the temporary build | 24/24 | 311.86 s |

The browser suites ran sequentially with no skipped or flaky cases. The static audit checked 426 module specifiers across 63 engine files and found zero forbidden imports. There are zero production callers of grappleResources, legacy aki_man_2x.glb runtime references or Python cache directories. Tracked docs, reference data, assets and dist are untouched. The worktree is clean.
