# Match dev tool fixture and lifecycle

DEV-01, 2026-11-27. This is the contract for the development match launched
from the main menu. The [implementation queue](../IMPLEMENTATION-PLAN.md#the-queue)
assigns the runtime work and acceptance checks.

## Launch fixture

|Participant|Identity and model|Combat data|Initial input|
|---|---|---|---|
|P1, index 0|[`steve-austin`](../../data/characters/steve_austin.json), [Austin GLB](../../assets/characters/models/steve_austin.glb)|Austin's authored profile and 157 stored slots, resolved with his reference repairs|P1's mapped human input|
|P2, index 1|[`aki-man`](../../data/characters/aki_man.json), costume 1, [AKI GLB](../../assets/characters/models/aki_man.glb)|AKI Man's authored profile and a development copy of Austin's moveset|Idle|

Select by character ID. Both the reference array position and the exported
roster index are independent of the participant index. Bind the bundled
[RAW is WAR](../../data/environments/arenas/raw.json) by ID `raw`, its
[`raw_is_war` stage](../../data/environments/stages.json), arena pieces and
textures, and the [shared ring](../../src/game/ringConfig.ts). Load through
the existing arena/asset loaders. A user-edited arena copy cannot override this
fixture. Present loading and identify a missing required asset by path before
allowing play. Exit must also work during loading or after a failed load.

Start a two-participant `Match` at tick 0 with seed 42 by default. Place the
standing wrestlers at (−110, 90, 0) and (+110, 90, 0) in simulation (x, y, z),
facing one another (+90° and −90°), with one another as initial focus. Use the
existing condition and Spirit defaults and the preview's movement style 0.
Both use the same 30 Hz rules, including the approved recovery and mat selectors.
The simulation owns root motion, timing and collisions. DEV-04/05 own the
mapping from that state to the rendered skin.

## Profile, moves and HUD

- Build a fresh runtime parameter array from each profile's 49 indexed
  `allParams` entries. Preserve the raw source values. Apply the authored
  speed and specific weapon at 0 and 9, then the named attack and defence
  attributes in head/body/arms/legs/flying order at 10–14 and 15–19. This
  follows the precedence in the [character cleanup proposal](../characters/character-cleanup-plan.md).
  It matters for AKI Man at indices 10, 13, 14, 15, 18 and 19. His effective
  attack is **1/3/4/1/3** and defence **1/4/2/3/3**. Use billed pounds (252
  and 242 respectively) for the existing setup calculation. Both yield
  factor 3 at index 21 and class `0x800` in the weight bits of index 45.
  Preserve the other flags. [Profile adapter](../../src/data/combat/profiles.ts)
- AKI Man has no stored moveset or reference roster entry. In DEV-02, record
  a fixture-only moveset source with recipient `aki-man`, donor `steve-austin`
  and dataset [No Mercy reference roster](../../data/reference/no-mercy/_all-wrestlers.json).
  Resolve those 157 stored slots with the **donor ID** so its repairs, fixed
  slots, derived slots and continuations survive. Bind that resolved moveset
  to P2 independently of his profile, model and pad. Keep the provenance
  visible in fixture diagnostics. The read-only slot data can be shared.
  [Moveset resolver](../../src/data/combat/movesets.ts)
- Load the shared clips plus those used by the two selected movesets through
  the [existing clip loader](../../src/data/combat/strikeClips.ts). At this
  checkpoint that set contains **477 distinct numeric files**. This counts
  clips for the implemented actions. Unsupported selectors keep their named
  gaps. DEV-02 loads hit radii from each participant's selected model via
  `loadModelHitRadii` at the approved 0.01 root scale. DEV-05 uses the same
  scale for the visible models.
- Each participant's HUD box uses the trimmed optional
  `profile.displayName`, falling back to `profile.shortName` for an absent
  or whitespace-only value. Today's boxes read **AUSTIN** and **AKI MAN**.
  Read the live Spirit / Attitude value and Empty, Full or Special! mode from
  the participant's Spirit snapshot. HUD visibility affects only those boxes.

## Input, pause and exit

P1's mapped Start opens pause before another gameplay update and closes it
from the top-level pause menu. Menu navigation continues while paused. Freeze
the last pose, RNG, tick, timers, referee counts and event delivery. Discard
elapsed wall time and reset the fixed-step accumulator/time origin on resume.
Clear pending virtual-pad edges, held samples, axes and tap/hold histories
at pause and resume. Suppress physically held buttons and tilted axes until
released or centered. Require a fresh action on return, including for Start.

Exactly one writer supplies each participant's pad for an update. Idle writes
zero buttons, edges and stick axes every tick. AKI still takes his turns,
reacts, takes damage, changes Spirit, recovers and makes automatic rolls.
Controller 2 uses only the device assigned to P2 through MP. Show an
unassigned/disconnected device and feed neutral input while it is absent.
Switch writers between updates while paused. Clear P2's input history and
require fresh input on a switch or reconnection. P1 retains Austin throughout.
CPU stays visible and disabled, including programmatic selection, until M10-08.

Exit opens **Yes / No**, focused on **No**. No or Back returns to the same
pause screen with the match frozen. Yes ends this tool instance and returns
to the main menu containing its development launcher. Cancel frame callbacks,
detach device and visibility listeners, dispose the scene and match-owned
audio, and ignore late results from the old load. The next launch starts a
fresh instance. The main menu's separate application Exit continues through
the existing [save and backup reminder](../../src/ui/ExitSession.vue).

## Options and audio ownership

|Pause option|Fresh launch|Scope|
|---|---|---|
|Sound Effects|On|Match impacts and pause-menu cues|
|Background Music|On|One looping instance of the menu base track|
|HUD|On|One box per participant|
|Dev Outputs|All off|Individually selectable read-only panels from DEV-11, independent of HUD|
|Opponent Control|Idle|P2 only|

Keep the four presentation choices across a match reset. Exit or reload
restores their launch defaults. Reset restores P2 to Idle. Device assignments,
saved mappings and the existing master mute/volume keep their own settings
lifecycle. Match options are memory-only and create no save or backup changes.

Use synthesized **placeholder impact** cues from confirmed combat effects,
once per event, and the bundled **placeholder music** from
[the base track](../../assets/ui/audio/music/menu-music-basetrack.mp3).
Route effects and music through independent gains before the saved master
mute/volume. The pause menu uses the effects channel and music may continue
while paused. Transfer music ownership from menu to match and back through
the [audio module](../../src/audio/menuAudio.ts) so a reset or rapid re-entry
cannot stack loops. A suspended audio context keeps match input and timing
working. Retry on a user gesture, respecting both switches and master mute.

## Development result and reset

Consume the mat handler's first `onDefeat` (pinfall or submission). Finish
the current update, stop before the next one, and show **Development result**
with the reported kind, winner, loser and event tick. Use the existing
sandbox referee stand-in at 30/60/90 pin updates. A missing move, asset or
selector gets its own diagnostic with participant and available state/slot/file
information. A gap does not award a fall. Offer **Reset match** and confirmed
**Exit** from either stopped state. DIR owns authoritative counts and results.

Reset reconstructs the fixture at tick 0 with its original seed, positions,
focus and neutral pads. Reinitialize RNG, scheduler, handlers, engagements,
health, Spirit, clocks, input histories and effect/result diagnostics. A held
reset-selection button must be released before it can affect the new match.
With identical fresh input samples, the replay must produce the same states,
events and outcome. Reuse immutable loaded resources across reset.

## Checks assigned to implementation

- **DEV-02/03/05** check IDs, selected assets, effective parameters, moveset
  provenance, neutral P2 during a hit and recovery, deterministic reset, RAW
  loading and the two skinned participants.
- **DEV-07/08** pause during a timed action. Verify identical tick and clocks
  after waiting, both exit choices, fresh input on resume and on changing or
  unplugging P2, and one listener/loop after re-entry.
- **DEV-09/10/11** exercise all four audio switch combinations, master mute
  and gesture retry. Check set/blank/missing HUD names, live Spirit mode,
  independent diagnostic panels, and option lifetimes across reset and exit.
- **DEV-12** replay a seeded input sequence, reset from a named gap and a
  development result, and exercise the fixture through real browser input.
  The existing combat sandbox remains a separate regression path.
