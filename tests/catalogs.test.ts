/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/catalogs.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020";
import movesFile from "../data/combat/moves.json";
import slotsFile from "../data/combat/move-slots.json";
import animationsFile from "../data/animations/animations.json";
import animationSchema from "../data/schemas/animations.schema.json";
import animationMap from "../data/animations/animation-file-map.json";

interface Animation {
  id: string;
  filename: string;
  directory: string;
  path: string;
  group: string;
  role: string | null;
  samples: number;
  played_half_frames: number;
  duration_seconds: number;
  category_ids?: number[];
  moves?: { category_id: number | null; move_ids: string[] }[];
  pair?: { actor_id?: string; actor_path?: string; target_id?: string; target_path?: string };
  identical_to?: { id: string; path: string }[];
}

const moves = movesFile.moves;
const slots = slotsFile.slots;
const animations: Animation[] = animationsFile.animations;
const slotsById = new Map(slots.map((slot) => [slot.slot_id, slot]));
const movesById = new Map(moves.map((move) => [move.move_id, move]));
const animationsById = new Map(animations.map((animation) => [animation.id, animation]));
const animationsByFilename = new Map(animations.map((animation) => [animation.filename, animation]));
const groups = new Set(slots.map((slot) => slot.group));
const categories: Record<string, { id: number; vpg_slot_ids: string[]; vpg_groups: string[] }> = animationsFile.categories;
const splitIds = (value: string) => value.split(",");

describe("combat and animation catalog integrity", () => {
  it("validates the full catalog and limits Increment 2 placements to approved pairs without raw metadata", () => {
    const ajv = new Ajv2020({ strict: false });
    const validateCatalog = ajv.compile(animationSchema);
    expect(validateCatalog(animationsFile), JSON.stringify(validateCatalog.errors)).toBe(true);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    const clip = (file: number) => animationsFile.animations.find(entry =>
      entry.id === animationMap.animations.find(animation => animation.file === file)!.clipId)!;
    for (const file of [11891, 13073, 12913, 16871, 11982, 11984, 12075]) {
      const target = clip(file);
      expect(validate(target)).toBe(true);
      expect(validate({ ...target, placement: { ...target.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
      expect(validate({ ...target, placement: undefined })).toBe(false);
      expect(validate({ ...target, pair: clip(11891 === file ? 11982 : 11891).pair })).toBe(false);
    }
    const unapproved = animationsFile.animations.find(entry => entry.id === "grappled-from-the-apron-kind-2")!;
    expect(validate({ ...unapproved, role: "target", placement: clip(11891).placement, pair: clip(11891).pair })).toBe(false);
  });
  it("allows the approved shared mat pairs and keeps other shared clips strict", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    const isMatFile = (file: number) => (file >= 12358 && file <= 12373) ||
      [12256, 12266, 12276, 12286].some(start => file >= start && file < start + 8);
    const matClips = animationMap.animations.filter(({ file }) => isMatFile(file))
      .map(({ clipId }) => animationsFile.animations.find(clip => clip.id === clipId)!);
    expect(matClips).toHaveLength(48);
    for (const clip of matClips) expect(validate(clip), JSON.stringify(validate.errors)).toBe(true);
    const target = matClips.find(clip => clip.role === "target")!;
    expect(validate({ ...target, placement: { ...target.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
    expect(validate({ ...target, placement: undefined })).toBe(false);
    const duplicate = animationsFile.animations.find(clip => clip.id === "pinned-12275")!;
    expect(validate({ ...duplicate, role: "target", pair: target.pair, placement: target.placement })).toBe(false);
    expect(validate({ ...duplicate, role: "actor" })).toBe(false);
  });

  it("accepts the exact shared roll-away dodge identity at its original path", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    const { clipId } = animationMap.animations.find(({ file }) => file === 11887)!;
    expect(clipId).toBe("roll-away-dodge-11887");
    const rollAway = animationsById.get(clipId)!;
    expect(validate(rollAway)).toBe(true);
    expect(rollAway).toMatchObject({ role: null, samples: 29, played_half_frames: 28, duration_seconds: 0.9333 });
    expect(validate({ ...rollAway, id: "roll-away-dodge-11888" })).toBe(false);
    expect(validate({ ...rollAway, filename: "roll-11888.glb" })).toBe(false);
    expect(validate({ ...rollAway, path: "unidentified/named-by-similarity/roll-11888.glb" })).toBe(false);
    expect(validate({ ...rollAway, path: "unidentified/named-by-similarity/reversal-11997.glb" })).toBe(false);
  });
  it("requires reciprocal kick-catch pairs and the caught kicker's hypothesis placement", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    expect(animationMap.animations.filter(({ file }) => file === 11888 || file === 11889)).toEqual([
      { file: 11888, clipId: "catching-a-kick" },
      { file: 11889, clipId: "kick-caught-by-the-actor" },
    ]);
    const actor = animationsFile.animations.find(({ id }) => id === "catching-a-kick")!;
    const target = animationsFile.animations.find(({ id }) => id === "kick-caught-by-the-actor")!;
    for (const clip of [actor, target]) {
      expect(validate(clip)).toBe(true);
      expect(validate({ ...clip, pair: undefined })).toBe(false);
    }
    expect(validate({ ...actor, pair: { ...actor.pair, target_id: "another-target" } })).toBe(false);
    expect(validate({ ...target, pair: { ...target.pair, actor_path: "shared/guarding/another-actor.glb" } })).toBe(false);
    expect(validate({ ...target, placement: undefined })).toBe(false);
    expect(validate({ ...target, placement: { ...target.placement, status: "likely" } })).toBe(false);
    expect(validate({ ...target, placement: { ...target.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
  });
  it("keeps Test of Strength pairs on their authored clips and front fit", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    const ids = ["unnamed-11946", "unnamed-11948", "unnamed-11950", "double-wrist-arm-salto-target", "footwork-reversal-throw-target"];
    for (const id of ids) {
      const target = animationsFile.animations.find(clip => clip.id === id)!;
      expect(validate(target)).toBe(true);
      expect(validate({ ...target, placement: undefined })).toBe(false);
      expect(validate({ ...target, placement: { ...target.placement, yaw_degrees: 180 } })).toBe(false);
      expect(validate({ ...target, placement: { ...target.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
      if (id.startsWith("unnamed-")) {
        expect(validate({ ...target, pair: { actor_id: "unnamed-11950", actor_path: "unidentified/unnamed/unnamed-11950.glb" } })).toBe(false);
      }
    }
  });

  it("limits the lock-up spin schema to the eight paired clips and four inferred placements", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    const clip = (file: number) => animationsFile.animations.find(entry =>
      entry.id === animationMap.animations.find(animation => animation.file === file)!.clipId)!;
    const pairs = [
      [11929, 11930, [0.154, 0, 0.69], -179.5, [0, -0.9999904807, 0, 0.0043633093], "likely"],
      [11933, 11934, [0.01, 0, 0.311], 2.1, [0, 0.0183249314, 0, 0.9998320843], "hypothesis"],
      [11935, 11936, [0.002, 0, 0.297], 3.2, [0, 0.0279216387, 0, 0.999610115], "hypothesis"],
      [11937, 11938, [0.224, 0, 0.656], -175.2, [0, -0.9991228301, 0, 0.0418756537], "likely"],
    ] as const;
    for (const [a, b, translation, yaw, rotation, status] of pairs) {
      const actor = clip(a), target = clip(b);
      expect(validate(actor)).toBe(true);
      expect(validate(target)).toBe(true);
      expect(actor.pair).toEqual({ target_id: target.id, target_path: target.path });
      expect(target.pair).toEqual({ actor_id: actor.id, actor_path: actor.path });
      expect(target.placement).toEqual({ translation_m: translation, yaw_degrees: yaw, rotation_xyzw: rotation, status });
      expect(validate({ ...target, placement: { ...target.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
      expect(validate({ ...target, placement: undefined })).toBe(false);
      expect(validate({ ...actor, placement: target.placement })).toBe(false);
    }
  });
  it("limits Package I shared placement to the seven approved receivers and forbids raw metadata", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    for (const file of [11910,11912,11914,11918,11920,11859,11882]) {
      const id = animationMap.animations.find(entry => entry.file === file)!.clipId;
      const target = animationsFile.animations.find(entry => entry.id === id)!;
      expect(validate(target)).toBe(true);
      expect(validate({ ...target, placement: { ...target.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
      expect(validate({ ...target, placement: undefined })).toBe(false);
      expect(validate({ ...target, id: "unreviewed-shared-receiver" })).toBe(false);
    }
    const actor = animationsFile.animations.find(entry => entry.id === "front-turnbuckle-lock-up-actor-11913")!;
    expect(validate(actor)).toBe(true);
    expect(validate({ ...actor, path: "unidentified/named-by-similarity/grappled-across-the-ropes.glb" })).toBe(false);
  });
  it("limits Package J shared placement to the four approved apron receivers", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    for (const kind of [4, 8, 11, 12]) {
      const target = animationsFile.animations.find(entry => entry.id === `lock-up-target-kind-${kind}`)!;
      const actor = animationsFile.animations.find(entry => entry.id === `lock-up-actor-kind-${kind}`)!;
      expect(validate(target)).toBe(true);
      expect(validate(actor)).toBe(true);
      expect(validate({ ...actor, pair: undefined })).toBe(false);
      expect(validate({ ...actor, placement: target.placement })).toBe(false);
      expect(validate({ ...target, placement: undefined })).toBe(false);
      expect(validate({ ...target, placement: { ...target.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
      expect(validate({ ...target, id: "unapproved-apron-lockup-receiver" })).toBe(false);
    }
  });
  it("limits the shared_ground_drag_pair exception to the 24 approved drag clips with hypothesis placements and no raw metadata", () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(animationSchema);
    const validate = ajv.getSchema(`${animationSchema.$id}#/$defs/animation`)!;
    const entries = [12326, 12334, 12342, 12350];
    const dragFiles = entries.flatMap(entry => Array.from({ length: 6 }, (_, i) => entry + i));
    const shortVariants = entries.flatMap(entry => [entry + 6, entry + 7]);
    const idOf = (file: number) => animationMap.animations.find(entry => entry.file === file)?.clipId;
    const dragClips = dragFiles.map(file => animationsFile.animations.find(clip => clip.id === idOf(file))!);
    expect(dragClips.every(Boolean)).toBe(true);
    // The schema lists exactly the 12 approved targets and their 12 actors.
    const exception = animationSchema.$defs.shared_ground_drag_pair;
    const targetIds = exception.if.properties.id.enum;
    const actorIds = exception.then.properties.pair.properties.actor_id.enum;
    expect(new Set([...actorIds, ...targetIds])).toEqual(new Set(dragClips.map(clip => clip.id)));
    expect(exception.else.properties.pair.properties.target_id.enum).toEqual(targetIds);
    for (const [index, clip] of dragClips.entries()) {
      const file = dragFiles[index];
      expect(validate(clip), `${clip.id} ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(clip).toMatchObject({ group: "shared", shared_by_all_wrestlers: true });
      expect(clip.notes?.[0]).toMatch(/^UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D1/);
      expect(validate({ ...clip, pair: undefined })).toBe(false);
      if (file % 2 === 1) {
        expect(clip.role).toBe("target");
        expect(clip.directory).toBe("unidentified/unnamed");
        expect(clip.pair).toEqual({ actor_id: idOf(file - 1), actor_path: dragClips[index - 1].path });
        expect(clip.placement?.status).toBe("hypothesis");
        expect(clip.placement).not.toHaveProperty("raw");
        expect(validate({ ...clip, placement: { ...clip.placement, raw: { turn_units: 0, distance_units: 0 } } })).toBe(false);
        expect(validate({ ...clip, placement: { ...clip.placement, status: "likely" } })).toBe(false);
        expect(validate({ ...clip, placement: undefined })).toBe(false);
        expect(validate({ ...clip, pair: { actor_id: "unnamed-12055", actor_path: "unidentified/unnamed/unnamed-12055.glb" } })).toBe(false);
      } else {
        expect(clip.role).toBe("actor");
        expect(clip.directory).toBe(file === 12342 ? "unidentified/named-by-similarity" : "unidentified/unnamed");
        expect(clip.pair).toEqual({ target_id: idOf(file + 1), target_path: dragClips[index + 1].path });
        expect(clip).not.toHaveProperty("placement");
        expect(validate({ ...clip, placement: dragClips[index + 1].placement })).toBe(false);
        expect(validate({ ...clip, role: null })).toBe(false);
      }
    }
    expect(validate({ ...dragClips[12], path: "unidentified/named-by-similarity/grappled-across-the-ropes.glb" })).toBe(false);
    // The short variants stay unmapped, uncatalogued and outside the exception.
    for (const file of shortVariants) {
      const id = `unnamed-${file}`;
      expect(idOf(file)).toBeUndefined();
      expect(animationsById.has(id)).toBe(false);
      const model = dragClips[file % 2 === 1 ? 5 : 4];
      expect(validate({ ...model, id, filename: `${id}.glb`, path: `unidentified/unnamed/${id}.glb` })).toBe(false);
      expect(validate({ ...model, id, filename: `${id}.glb`, path: `unidentified/unnamed/${id}.glb`, role: null, pair: undefined, placement: undefined })).toBe(true);
    }
  });
  it("has unique slot IDs, move IDs, animation IDs, filenames, and paths", () => {
    for (const values of [
      slots.map((slot) => slot.slot_id),
      moves.map((move) => move.move_id),
      animations.map((animation) => animation.id),
      animations.map((animation) => animation.filename),
      animations.map((animation) => animation.path),
    ]) {
      const seen = new Set<string>();
      const duplicates = values.filter((value) => {
        if (seen.has(value)) return true;
        seen.add(value);
        return false;
      });
      expect(duplicates).toEqual([]);
    }
  });

  it("maps moves to existing slots with matching positions and groups", () => {
    const errors: string[] = [];
    for (const move of moves) {
      const ids = splitIds(move.slot_ids);
      const moveGroups = splitIds(move.groups);
      if (new Set(ids).size !== ids.length) errors.push(`${move.move_id}: duplicate slots`);
      if (new Set(moveGroups).size !== moveGroups.length) errors.push(`${move.move_id}: duplicate groups`);
      for (const group of moveGroups) {
        if (!groups.has(group)) errors.push(`${move.move_id}: unknown group ${group}`);
      }
      for (const id of ids) {
        const slot = slotsById.get(id);
        if (!slot) errors.push(`${move.move_id}: unknown slot ${id}`);
        else {
          if (slot.position !== move.position) errors.push(`${move.move_id}: position differs from ${id}`);
          if (slot.group === null || !moveGroups.includes(slot.group)) {
            errors.push(`${move.move_id}: missing group ${slot.group} for ${id}`);
          }
        }
      }
    }
    expect(errors).toEqual([]);
  });

  it("resolves move animations and override slots with the correct animation roles", () => {
    const errors: string[] = [];
    const checkAnimation = (move: string, filename: string, role?: string) => {
      if (filename === "null") return;
      const animation = animationsByFilename.get(filename);
      if (!animation) errors.push(`${move}: unknown animation ${filename}`);
      else if (role && animation.role !== role) errors.push(`${move}: ${filename} must have role ${role}`);
    };
    for (const move of moves) {
      checkAnimation(move.move_id, move.actor_animation_id, "actor");
      checkAnimation(move.move_id, move.target_animation_id, "target");
      const overridden = new Set<string>();
      for (const override of move.slot_animation_overrides.split(";").filter(Boolean)) {
        const [slot, filename] = override.split(":");
        if (!splitIds(move.slot_ids).includes(slot)) errors.push(`${move.move_id}: override outside assigned slots ${slot}`);
        if (overridden.has(slot)) errors.push(`${move.move_id}: duplicate override ${slot}`);
        overridden.add(slot);
        checkAnimation(move.move_id, filename);
      }
    }
    expect(errors).toEqual([]);
  });

  it("resolves animation move, category, pair, and identical-animation references", () => {
    const errors: string[] = [];
    for (const animation of animations) {
      for (const category of animation.category_ids ?? []) {
        if (!categories[category]) errors.push(`${animation.id}: unknown category ${category}`);
      }
      for (const use of animation.moves ?? []) {
        if (use.category_id !== null && !categories[use.category_id]) errors.push(`${animation.id}: unknown move category ${use.category_id}`);
        for (const move of use.move_ids) {
          if (!movesById.has(move)) errors.push(`${animation.id}: unknown move ${move}`);
        }
      }
      if (animation.pair) {
        const id = animation.pair.actor_id ?? animation.pair.target_id;
        const other = id ? animationsById.get(id) : undefined;
        if (!other) errors.push(`${animation.id}: unknown pair ${id}`);
        else {
          if ((animation.pair.actor_path ?? animation.pair.target_path) !== other.path) errors.push(`${animation.id}: pair path mismatch`);
          const expectedRole = animation.role === "actor" ? "target" : "actor";
          if (other.role !== expectedRole) errors.push(`${animation.id}: pair must have role ${expectedRole}`);
        }
      }
      for (const identical of animation.identical_to ?? []) {
        const other = animationsById.get(identical.id);
        if (!other || other.path !== identical.path) errors.push(`${animation.id}: invalid identical reference ${identical.id}`);
      }
    }
    for (const [key, category] of Object.entries(categories)) {
      if (key !== String(category.id)) errors.push(`category ${key}: ID mismatch`);
      for (const slot of category.vpg_slot_ids) {
        if (!slotsById.has(slot)) errors.push(`category ${key}: unknown slot ${slot}`);
      }
      for (const group of category.vpg_groups) {
        if (!groups.has(group)) errors.push(`category ${key}: unknown group ${group}`);
      }
    }
    expect(errors).toEqual([]);
  });

  it("has consistent animation paths and existing GLB files", () => {
    const errors: string[] = [];
    const aliases: Readonly<Record<string, string>> = {
      "roll-away-dodge-11887": "roll-11887.glb",
      "front-turnbuckle-lock-up-actor-11913": "front-special-grapple-11913.glb",
      "elevated-corner-climb-front-target-12100": "unnamed-12100.glb",
      "elevated-corner-climb-back-target-12102": "unnamed-12102.glb",
      "rope-throw-out-actor-11995": "unnamed-11995.glb",
      "rope-roll-in-actor-11997": "reversal-11997.glb",
      // HANDLING-STATES-SPEC HS-D9: the carry arrival finishes keep their unnamed GLBs.
      "running-knee-strike-part-3": "unnamed-13469.glb",
      "running-knee-strike-part-3-target": "unnamed-13470.glb",
      "rope-drop-clothesline-part-3": "unnamed-13479.glb",
      "rope-drop-clothesline-part-3-target": "unnamed-13480.glb",
      "somersault-kick-front-strong-part-3": "unnamed-13489.glb",
      "somersault-kick-front-strong-part-3-target": "unnamed-13490.glb",
    };
    const carryFinishes = new Set([13469, 13470, 13479, 13480, 13489, 13490].map(file => `unnamed-${file}.glb`));
    for (const animation of animations) {
      const filename = aliases[animation.id] ?? `${animation.id}.glb`;
      if (animation.filename !== filename) errors.push(`${animation.id}: filename mismatch`);
      if (animation.path !== `${animation.directory}/${animation.filename}`) errors.push(`${animation.id}: path mismatch`);
      if (!animation.directory.startsWith(`${animation.group}/`) &&
        !(animation.group === "moves" && animation.directory === "unidentified/unnamed" && carryFinishes.has(animation.filename)) &&
        !(animation.group === "shared" && (animation.directory === "unidentified/unnamed" ||
          animation.path === "unidentified/named-by-similarity/grappled-across-the-ropes.glb" ||
          animation.path === "unidentified/named-by-similarity/front-special-grapple-11913.glb" ||
          animation.path === "unidentified/named-by-similarity/reversal-11997.glb" ||
          animation.path === "unidentified/named-by-similarity/front-headlock-12342.glb" ||
          animation.path === "unidentified/named-by-similarity/roll-11887.glb"))) {
        errors.push(`${animation.id}: directory/group mismatch`);
      }
      // The schema prohibits traversal; check disk presence independently of
      // the runtime bundler so missing files are reported by catalog path.
      if (!existsSync(new URL(`../assets/animations/${animation.path}`, import.meta.url))) errors.push(`${animation.id}: missing GLB ${animation.path}`);
    }
    expect(errors).toEqual([]);
  });

  it("matches sample counts, rounded durations, and directory totals", () => {
    const errors: string[] = [];
    const counts: Record<string, number> = {};
    for (const animation of animations) {
      counts[animation.directory] = (counts[animation.directory] ?? 0) + 1;
      if (animation.samples !== animation.played_half_frames + 1) errors.push(`${animation.id}: sample count mismatch`);
      // Authored durations are rounded to four decimal places at 30 fps.
      if (Math.abs(animation.duration_seconds - animation.played_half_frames / 30) > 0.00005) errors.push(`${animation.id}: duration mismatch`);
    }
    expect(errors).toEqual([]);
    expect(counts).toEqual(animationsFile.directories);
  });
});
