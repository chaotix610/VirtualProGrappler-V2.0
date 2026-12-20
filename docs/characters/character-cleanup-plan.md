# Character cleanup proposal

Planning draft, 2026-10-27. Austin's VPG `rosterIndex` is **0**, as requested.
This document proposes the template and migration; it does not activate a new
character catalog or rename assets.

The live Character Editor now composes the modular 19-bone rig, stores edits
per save, and makes those wrestlers selectable in Production Singles. The
proposal below is a record of the earlier asset migration design. Bundled
match models are still referenced by their existing filenames.
[Current resource layout](../resource-layout.md) ·
[Wrestler storage](../settings/save-storage.md#wrestlers)

## Scope and naming

- Rename all 23 GLBs directly under `assets/characters/models/` from
  `<id>.glb` to `<id>_attire_01.glb`. Future alternate models use `_attire_02`,
  `_attire_03` and `_attire_04`. A rename preserves the existing binary contents.
- Author only `data/characters/steve_austin.json` during the pilot. Other model
  files can exist without corresponding roster entries. Add other character
  JSON files after the Austin template is settled.
- Use the requested existing directories: `data/characters/` and
  `assets/characters/models/`. Update `docs/resource-layout.md`, which currently
  proposes a different, nested wrestler directory structure.
- A character's stable `id` matches its JSON filename, without `.json`.
  `rosterIndex` is a unique, zero-based VPG ordering number; it is independent
  of reference indices, attire numbers and match participant indices.
- Identify an attire by `(characterId, attireSlot)`. Slot keys are the fixed
  strings `"01"`, `"02"`, `"03"` and `"04"`. Every character has all four
  slots. Slot `01` supplies the base values; slots `02`–`04` override only the
  fields they fill in. The default must name one of these four slots.

## Proposed Austin JSON

```json
{
  "schemaVersion": 1,
  "id": "steve_austin",
  "rosterIndex": 0,
  "defaultAttireSlot": "01",
  "fightingStyle": "wrestling",
  "attributes": {
    "speed": 2,
    "specificWeapon": 0,
    "attack": {
      "head": 2,
      "body": 3,
      "arms": 4,
      "legs": 2,
      "flying": 4
    },
    "defence": {
      "head": 3,
      "body": 4,
      "arms": 2,
      "legs": 2,
      "flying": 2
    }
  },
  "combatReference": {
    "dataset": "no_mercy",
    "characterId": "steve-austin"
  },
  "attires": {
    "01": {
      "displayName": "Steve Austin",
      "ringName": "Stone Cold",
      "shortName": "Austin",
      "billedHeight": { "value": 74, "unit": "in" },
      "billedWeight": { "value": 252, "unit": "lb" },
      "themeSong": null,
      "entranceVideo": null,
      "portrait": null,
      "entranceAnimation": null,
      "victoryAnimation": null,
      "model": {
        "glb": "assets/characters/models/steve_austin_attire_01.glb",
        "rigProfile": "aki_19",
        "rootNode": "steveaustin",
        "skin": "steveaustin",
        "rootMotionNode": "root_motion",
        "adjustments": {
          "position": [0, 0, 0],
          "rotation": [0, 0, 0],
          "scale": [1, 1, 1]
        }
      }
    },
    "02": {},
    "03": {},
    "04": {}
  }
}
```

The measurements have explicit units: 74 inches is 6 feet 2 inches. The UI can
format them for display without parsing free-form text. They do not prescribe
model scale. **The selected attire's billed weight also supplies gameplay
weight**, as requested. At match setup, use that pound value for the
participant's runtime weight and derive the existing combat weight factor and
class from it. Austin's first attire supplies 252 lb, yielding weight factor
3 and weight class `0x800` under the current formulas. Another attire can
therefore change weight-dependent gameplay while sharing attributes and moves.
Treat authored pounds as literal weight, without the reference export's raw
weight encoding or reserved codes.

Each resolved attire contains identity, billing, presentation and model fields.
An attire can represent a different persona sharing the character's attributes,
fighting style and moveset. All four slots are available: an empty override
object, as shown for slots `02`–`04`, inherits slot `01` in full, including its
model and gameplay weight. An inherited model path remains the slot `01` path;
selecting slot `02` does not invent or require an `_attire_02.glb` file.

## Attire inheritance rules

- Slot `01` is the complete base record. Required identity, measurement and
  model fields must have valid values there. Optional fields such as media
  may be `null` in this base record.
- For slots `02`, `03` and `04`, any missing field, `null` value, empty string
  or whitespace-only string inherits the corresponding value from slot `01`.
  An entirely empty object or `null` slot inherits the whole base record.
  `null` in an alternate slot therefore follows inheritance, rather than
  clearing a value supplied by slot `01`.
- Merge objects recursively. For example, an override of
  `"billedWeight": { "value": 275 }` inherits `"unit": "lb"`; an override
  of `model.glb` inherits the other model fields. Validate those resolved
  fields against the selected GLB, since a different model may require
  different node names or rig settings.
- Arrays are complete values: a supplied position, rotation or scale vector
  replaces the whole base vector. An incomplete or empty vector is invalid.
  Values such as numeric `0` and boolean `false` are explicit overrides.
- Every alternate inherits directly from slot `01`. Slot `03` does not inherit
  from `02`, and an override in one slot does not change another slot or the
  base record.
- Resolve inheritance before validating the complete attire, resolving its
  assets or calculating gameplay weight. Keep the authored sparse overrides
  intact; each resolved record must be independent of the base and other slots.

For example, a later slot can contain only:

```json
{
  "displayName": "Alternate Persona",
  "billedWeight": { "value": 275 },
  "model": {
    "glb": "assets/characters/models/steve_austin_attire_02.glb"
  }
}
```

That slot inherits Austin's ring name, short name, height, weight unit, media
and other model settings. Its own weight of 275 lb supplies its gameplay weight.
The alternate GLB path is illustrative; the model must exist and match the
resolved metadata before that override is used.

The media fields above are reserved as `null` for the pilot. The reference
export's numeric theme/video IDs are research data, rather than working VPG
media paths. Add concrete media types and playback behavior with those features.
Further appearance or presentation fields can be added when their behavior is
defined; a different moveset or attributes requires another character entry.

`combatReference` is a proposed temporary bridge for Austin's existing 157
stored moveset slots and the profile parameters that have not yet been given
authored VPG fields. The existing source ID is `steve-austin`; its reference
roster index is 4. Neither value determines his VPG ID or roster index.
The authored attributes and fighting style take precedence over corresponding
reference fields. Keep the remaining reference profile fields explicit in the
adapter until they can be migrated with known meanings, rather than replacing
them with guessed values or duplicating all 49 raw parameters in this template.

## Model metadata contract

The proposed `rigProfile` names a shared definition of the existing 19-joint
mapping. Implement that definition once, using the mapping currently embedded
in `src/data/combat/hitRadii.ts`; each attire references it. `rootNode`, `skin`
and `rootMotionNode` identify actual names in Austin's current GLB. The presence
of `root_motion` does not establish how its tracks should drive gameplay.

The current GLB has an embedded uniform root scale of approximately
`0.0109667126` and a 180-degree Y rotation. Preserve those authored transforms.
`adjustments` is an additional parent transform, with position in metres,
rotation in Euler radians `[x, y, z]`, and unitless scale multipliers. Identity
values apply no extra correction; they are a starting proposal, not a claim
that the model has been verified against combat animation poses. Validate
skinning and orientation before changing them. Any extra scaling must affect
visible geometry and model-derived hit bounds consistently.

The GLB contains 119 embedded animations. The current combat system instead
uses verified numeric identities from `data/animations/`. Continue using that
catalog; do not infer move assignments from the model's animation names.
Hit radii should be derived and cached from the selected model and applicable
adjustments, rather than copied as arrays into every character JSON.

## Implementation sequence

1. **Rename model files and repair references together.** Update the hard-coded
   AKI Man path in `src/ui/CombatSandbox.vue` and the paths in
   `tests/combat/{hitRadii,strikeClips,taunts}.test.ts`, including the generated
   `${id}.glb` path. Scan the repository for any remaining old model paths.
   `src/data/assets.ts` already bundles GLBs through a glob. Keep renaming
   separate from changes to model contents or animation data.

2. **Establish Austin's authored file and schema.** Once this template is
   settled, populate `data/characters/steve_austin.json` and add
   `data/schemas/character.schema.json`. Require exactly four slot keys,
   a complete slot `01` base record, sparse override objects or `null` for
   slots `02`–`04`, a valid default slot, supported units, a nonnegative integer
   roster index and the known attribute ranges. Validate authored override
   types and then each complete resolved attire. Check filename/ID agreement,
   unique roster indices, asset resolution and model node/skin names as
   cross-file checks. Only permit resolved media `null` values until their
   concrete contracts exist.

3. **Add the bundled character loader.** Put typed loading and lookup in
   `src/data/characters.ts`, using the existing asset resolver. During the
   Austin pilot, explicitly import Austin only: the existing `aki_man.json`
   is empty and is not a valid JSON document. Leave it outside pilot imports.
   When more characters are ready, populate their files and use bundled JSON
   discovery so adding a validated character file adds a roster entry. Reject
   malformed files with actionable errors. Order entries by `rosterIndex`.
   Resolve all four attires using the inheritance rules above before exposing
   them to selection, rendering or match setup. Share this resolver across
   consumers so all features use the same resolved values.

4. **Connect character/attire selection to match setup.** Build the runtime
   profile from shared character data and the selected resolved attire. Adapt
   authored speed, weapon and attack/defence values into the engine's existing
   numeric profile representation, preserving the remaining reference-backed
   fields and existing moveset resolution. Apply `fightingStyle` through an explicit
   supported-style mapping; it is distinct from movement and reversal styles.
   Use the VPG ID/index for authored roster selection and the reference ID only
   for the temporary source lookup and reference repairs. Override the
   reference weight with the selected attire's billed weight, then recompute
   the runtime weight factor/class and their corresponding numeric profile
   fields. Construct each participant's resolved profile without mutating the
   shared character definition or reference profile.

   The authored roster contains Austin only. The existing 64-character
   reference catalog remains available to the research inspector and its
   regression tests; it does not automatically add authored roster entries.
   Replace the preview's implicit first-four-reference-wrestlers selection
   with explicit character/attire choices when it uses the authored roster.
   Several match participants can select Austin without creating more JSONs.

   Load hit bounds per selected attire. `StrikePreview` currently accepts one
   AKI Man radius array for everyone, so its lookup must become participant
   specific. The existing renderer shows numeric skeletons; displaying skinned
   GLBs requires a separate rendering step. A model path in JSON alone does
   not implement that renderer.

5. **Validate before expanding the roster.** Extend the existing data checks
   for the new schema and cross-file constraints. Check all four selectable
   slots, full inheritance from empty overrides, missing/null/blank-field
   inheritance, nested overrides, array replacement, valid zero/false values,
   direct inheritance from `01` and independence of resolved records. Check
   default selection, authored attribute precedence, temporary source lookup,
   inherited or overridden weight and model-specific hit bounds. Verify that
   two attire selections with different billed weights produce the expected
   weight factors/classes while retaining shared attributes and leaving other
   participants' resolved profiles intact. Run the
   affected data/combat tests and typecheck. Check production asset resolution
   with a Vite build into a temporary directory, since `dist/` is tracked.
   Use the existing reference moveset/profile tests to detect adapter drift.
   Add further character JSONs after Austin's data and selection behavior are
   settled.

No save-format or Create-a-Wrestler changes are needed for this bundled-data
pilot. Those features can adopt the settled character contract later through
the existing persistence roadmap.
