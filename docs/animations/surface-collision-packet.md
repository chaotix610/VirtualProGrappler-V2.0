# Surface collision packet (whip impacts)

Reviewed **2026-12-13** with Blender 5.0.1 (headless, factory startup, nothing
saved). This is the clip evidence for
[SURFACE-COLLISION-SPEC](../combat/SURFACE-COLLISION-SPEC.md). No `src/`, test,
catalog or schema file changed.

```sh
docs/animations/surface-collision-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](surface-collision-packet/analysis.json) | Per chain: clip facing change, pelvis height and travel, seams, end-pose fits, and reach toward a face-first wall |
| [whip_impact_chains.jpg](surface-collision-packet/screenshots/whip_impact_chains.jpg) | Eight chains at six samples each, side view. The grey bar is the surface: behind the body for back-first types, 0.98 m in front for face-first (Package J trigger) |

## Findings

| Chain | Result |
|---|---|
| Corner `12052 → 12056 → 12058` (existing `24`) | Back to the post, dazed loop, exit to stance (1.77 cm). Seams 1.23 / 1.53 cm. |
| Turnbuckle arrival `12055 → 12056` (proposed) | `12055` (state `25`, "stop and turn") ends in **stance turned 180°** (2.0 cm), which is why today's arrival goes to standing. After the engine's corner yaw anchoring, `12056`'s first frame is 15.2 cm away (yaw-fitted); the raw, unanchored seam is 53.2 cm. |
| Fixture `12147 → 12148 → 12149` (rope-lean set) | Back-first lean with the arms along the top, dazed loop, exit to standing. Seams 0.65 / 1.23 cm. |
| Brick, stays up: `12005 → 12003` | Face-first recoil, sits (pelvis 0.29 m), rises, ends in dazed `50` (Package J). Its reach toward the wall stays inside the impact's own contact (74.1 vs 80.6 cm). |
| Brick, recovers: `12005 → 12004` | Existing state-21 success; reaches 112.8 cm toward the wall (Package J handles this with its 1.00 m trigger). Not used by the brick type. |
| **Brick, falls: `12005 → 12603`** | "Knocked flat, kind 2" (state `46`): falls **1.40 m backward**, never past 26 cm toward the wall, ends face up within **0.73 cm** of `12520`, 21.3 cm seam (same size as Package J's accepted 22.2 / 20.9 cm). |
| Rejected `12005 → 12929` | Falls *forward* 1.04 m; reaches 152 cm toward the wall, about 70 cm past the contact. |
| Rejected `12005 → 12662` | A backward somersault: inverted at frame 9, slides 2.24 m. |

None of the entry clips animates the turn (each turns less than 3°). The
existing corner code snaps the yaw before playing the impact, and the fixture
type uses the same snap.
