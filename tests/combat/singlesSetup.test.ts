/**
 * Production Singles pre-match setup (MODE-D1–MODE-D5).
 * File: tests/combat/singlesSetup.test.ts
 *
 * Drafts, rule and start choice mappings, launch validation and frozen
 * snapshots, controller layouts against live device snapshots, and the arena
 * catalog lifecycle: hidden Budokan, unsaved editor drafts, committed custom
 * arenas, edits, deletion, missing imported images and save switches.
 * [Contract](../../docs/combat/PRODUCTION-SINGLES-CONTRACT.md#pre-match-setup)
 */
import { describe, expect, it } from "vitest";
import { bundledArenaById, bundledArenaIds, type ArenaData } from "@/data/arenas";
import { SINGLES_ROSTER_SUMMARY } from "@/data/combat/singlesRoster";
import type { ArenaRecovery, LibraryImage, SaveRecord } from "@/data/save/types";
import { STANDARD_SINGLES } from "@/game/combat/director/rules";
import type { DeviceSnapshot, DeviceStatus } from "@/game/InputRouter";
import {
  arenaKeyString, cloneSinglesDraft, COUNT_OUT_CHOICES, countOutChoice, countOutRule, createDefaultSinglesDraft,
  describeSlotDevice, isArenaLaunchError, listSinglesArenas, NO_FINISH_MESSAGE, parseArenaKeyString, PLANNED_MATCH_TYPES,
  PRE_BELL_CHOICES, preBellChoice, preBellUpdates, PRODUCTION_START, resolveSinglesLaunch, setSinglesControl,
  TIME_LIMIT_CHOICES, timeLimitChoice, timeLimitMinutes, type SinglesSetupContext, type SinglesSetupDraft,
} from "@/ui/combat/singlesSetup";

const SAVE_A = "11111111-1111-4111-8111-111111111111";
const SAVE_B = "22222222-2222-4222-8222-222222222222";
const HASH_1 = "a".repeat(64);
const HASH_2 = "b".repeat(64);
const NITRO_OUTER = "assets/environments/arenas/shared/models/outer/nitro_outer.glb";
const RUMBLE_FLOOR = "assets/environments/arenas/shared/models/floor/royal_rumble_floor.glb";

const KEYBOARD: DeviceStatus = Object.freeze({ state: "connected", device: Object.freeze({ kind: "keyboard-mouse" }), label: "Keyboard & Mouse" });
const PAD = Object.freeze({ kind: "gamepad" as const, index: 1, id: "Mock Pad", generation: 7 });
const CONNECTED_PAD: DeviceStatus = Object.freeze({ state: "connected", device: PAD, label: "Mock Pad" });
const DISCONNECTED_PAD: DeviceStatus = Object.freeze({ state: "disconnected", device: PAD, label: "Mock Pad" });
const UNASSIGNED: DeviceStatus = Object.freeze({ state: "unassigned", label: "Unassigned" });

function devices(p1: DeviceStatus = KEYBOARD, p2: DeviceStatus = UNASSIGNED): DeviceSnapshot {
  return Object.freeze({ slots: Object.freeze({ 0: p1, 1: p2, 2: UNASSIGNED, 3: UNASSIGNED }), gamepads: Object.freeze([]) });
}

function image(id: string): LibraryImage {
  return { id, mime: "image/png", width: 16, height: 16, byteLength: 128, name: id.slice(0, 6), importedAt: "2026-11-01T00:00:00.000Z" };
}

function nitroArena(id: string, displayName: string, overrides: Partial<ArenaData> = {}): ArenaData {
  const base = structuredClone(bundledArenaById("mondaynitro")!);
  return {
    ...base, id, displayName, outer: NITRO_OUTER,
    arenaTextures: { ...base.arenaTextures, mat_floor_ringside: `user-image:${HASH_1}` },
    ...overrides,
  };
}

type TestSave = Pick<SaveRecord, "id" | "arenas" | "images"> & { drafts: ArenaRecovery[] };

function save(id: string, arenas: ArenaData[], images: LibraryImage[] = [image(HASH_1)], drafts: ArenaRecovery[] = []): TestSave {
  return { id, arenas, images, drafts };
}

function context(activeSave: TestSave | null, live: DeviceSnapshot | null = devices()): SinglesSetupContext {
  return { activeSave, devices: live };
}

function draftWith(change: (draft: SinglesSetupDraft) => void, origin: SinglesSetupDraft["origin"] = "single_play"): SinglesSetupDraft {
  const draft = createDefaultSinglesDraft(origin);
  change(draft);
  return draft;
}

function codes(draft: SinglesSetupDraft, ctx: SinglesSetupContext) {
  const resolved = resolveSinglesLaunch(draft, ctx);
  return resolved.errors.map(error => error.code);
}

function launch(draft: SinglesSetupDraft, ctx: SinglesSetupContext) {
  const resolved = resolveSinglesLaunch(draft, ctx);
  if (!resolved.ok) throw new Error(resolved.errors.map(error => error.message).join(" | "));
  return resolved.launch;
}

describe("Singles setup drafts", () => {
  it.each(["exhibition", "single_play"] as const)("starts %s with Austin (P1 Human) vs. Normal CPU AKI Man in RAW is WAR", origin => {
    const draft = createDefaultSinglesDraft(origin);
    expect(draft).toEqual({
      origin,
      participants: [
        { wrestlerId: "steve-austin", control: "human", difficulty: "normal" },
        { wrestlerId: "aki-man", control: "cpu", difficulty: "normal" },
      ],
      arena: { kind: "bundled", arenaId: "raw" },
      rules: { pinfall: true, submission: true, countOut: { enabled: true, limit: 10 }, ko: false, timeLimitMinutes: null, ropeBreak: true },
      start: { preBellUpdates: 30, winnerTaunt: true },
    });
    expect(draft.rules).toEqual(STANDARD_SINGLES);
    expect(draft.start).toEqual(PRODUCTION_START);
    // A fresh, editable copy: never the frozen Director constant.
    expect(Object.isFrozen(draft.rules)).toBe(false);
    expect(draft.rules.countOut).not.toBe(STANDARD_SINGLES.countOut);
    const launched = launch(draft, context(save(SAVE_A, [])));
    expect(launched.origin).toBe(origin);
    expect(launched.start).toEqual({ preBellUpdates: 30, winnerTaunt: true });
  });

  it("clones drafts deeply so screens never share one record", () => {
    const draft = createDefaultSinglesDraft("exhibition");
    const copy = cloneSinglesDraft(draft);
    expect(copy).toEqual(draft);
    copy.participants[0].wrestlerId = "edge";
    copy.rules.countOut = countOutRule("20");
    copy.arena = { kind: "bundled", arenaId: "royalrumble" };
    expect(draft.participants[0].wrestlerId).toBe("steve-austin");
    expect(draft.rules.countOut).toEqual({ enabled: true, limit: 10 });
    expect(draft.arena).toEqual({ kind: "bundled", arenaId: "raw" });
  });

  it("lists the four planned Exhibition match types", () => {
    expect(PLANNED_MATCH_TYPES.map(type => type.name)).toEqual(["Tag Match", "Triple Threat Match", "Handicap Match", "Cage Match"]);
  });

  it("formats arena keys and device rows", () => {
    expect(arenaKeyString({ kind: "bundled", arenaId: "raw" })).toBe("bundled:raw");
    expect(arenaKeyString({ kind: "custom", saveId: SAVE_A, arenaId: "my_arena" })).toBe(`custom:${SAVE_A}:my_arena`);
    expect(parseArenaKeyString(`custom:${SAVE_A}:my_arena`)).toEqual({ kind: "custom", saveId: SAVE_A, arenaId: "my_arena" });
    expect(parseArenaKeyString("bundled:raw")).toEqual({ kind: "bundled", arenaId: "raw" });
    expect(parseArenaKeyString("nonsense")).toBeNull();
    expect(describeSlotDevice(KEYBOARD)).toBe("Connected · Keyboard & Mouse");
    expect(describeSlotDevice(DISCONNECTED_PAD)).toBe("Disconnected · Mock Pad");
    expect(describeSlotDevice(UNASSIGNED)).toBe("Unassigned");
  });
});

describe("Singles rule and start choices", () => {
  const ctx = context(save(SAVE_A, []));

  it.each([
    ["10", { enabled: true, limit: 10 }],
    ["20", { enabled: true, limit: 20 }],
    ["off", { enabled: false, limit: 10 }],
  ] as const)("maps Count-out %s", (choice, rule) => {
    expect(countOutRule(choice)).toEqual(rule);
    expect(countOutChoice(rule)).toBe(choice);
    const launched = launch(draftWith(draft => { draft.rules.countOut = countOutRule(choice); }), ctx);
    expect(launched.rules.countOut).toEqual(rule);
  });

  it("offers exactly 10, 20 and Off for Count-out", () => {
    expect(COUNT_OUT_CHOICES.map(choice => choice.label)).toEqual(["10", "20", "Off"]);
  });

  it.each([
    ["unlimited", "Unlimited", null],
    ["5", "5 min", 5],
    ["10", "10 min", 10],
    ["15", "15 min", 15],
    ["20", "20 min", 20],
    ["30", "30 min", 30],
  ] as const)("maps Time Limit %s", (choice, label, minutes) => {
    expect(TIME_LIMIT_CHOICES.find(entry => entry.value === choice)?.label).toBe(label);
    expect(timeLimitMinutes(choice)).toBe(minutes);
    expect(timeLimitChoice(minutes)).toBe(choice);
    expect(launch(draftWith(draft => { draft.rules.timeLimitMinutes = minutes; }), ctx).rules.timeLimitMinutes).toBe(minutes);
  });

  it("rejects a time limit the menu does not offer", () => {
    expect(codes(draftWith(draft => { draft.rules.timeLimitMinutes = 7; }), ctx)).toEqual(["invalid_rules"]);
    expect(codes(draftWith(draft => { draft.rules.timeLimitMinutes = 120; }), ctx)).toEqual(["invalid_rules"]);
  });

  it.each([["30", "30 ticks", 30], ["0", "Immediate", 0]] as const)("maps Pre-Bell Intro %s", (choice, label, updates) => {
    expect(PRE_BELL_CHOICES.find(entry => entry.value === choice)?.label).toBe(label);
    expect(preBellUpdates(choice)).toBe(updates);
    expect(preBellChoice(updates)).toBe(choice);
    expect(launch(draftWith(draft => { draft.start.preBellUpdates = updates; }), ctx).start.preBellUpdates).toBe(updates);
  });

  it("rejects pre-bell lengths outside the menu", () => {
    expect(codes(draftWith(draft => { draft.start.preBellUpdates = 45; }), ctx)).toEqual(["invalid_start"]);
  });

  it.each([true, false])("maps Winner Taunt %s", winnerTaunt => {
    expect(launch(draftWith(draft => { draft.start.winnerTaunt = winnerTaunt; }), ctx).start.winnerTaunt).toBe(winnerTaunt);
  });

  it.each(["pinfall", "submission", "ko", "ropeBreak"] as const)("maps the %s toggle both ways", rule => {
    for (const value of [true, false]) {
      const launched = launch(draftWith(draft => { draft.rules[rule] = value; draft.rules.timeLimitMinutes = 10; }), ctx);
      expect(launched.rules[rule]).toBe(value);
    }
  });

  it("blocks Start when no finish rule or time limit is enabled", () => {
    const draft = draftWith(next => {
      Object.assign(next.rules, { pinfall: false, submission: false, ko: false, timeLimitMinutes: null });
      next.rules.countOut = countOutRule("off");
    });
    const resolved = resolveSinglesLaunch(draft, ctx);
    expect(resolved.ok).toBe(false);
    expect(resolved.errors).toEqual([{ code: "no_finish", field: "rules", message: NO_FINISH_MESSAGE }]);
    expect(NO_FINISH_MESSAGE).toBe("Enable a finish rule or set a time limit.");
  });

  it("accepts any single finish route, and KO together with a time limit", () => {
    const allOff = (next: SinglesSetupDraft) => {
      Object.assign(next.rules, { pinfall: false, submission: false, ko: false, timeLimitMinutes: null });
      next.rules.countOut = countOutRule("off");
    };
    expect(resolveSinglesLaunch(draftWith(next => { allOff(next); next.rules.pinfall = true; }), ctx).ok).toBe(true);
    expect(resolveSinglesLaunch(draftWith(next => { allOff(next); next.rules.submission = true; }), ctx).ok).toBe(true);
    expect(resolveSinglesLaunch(draftWith(next => { allOff(next); next.rules.countOut = countOutRule("20"); }), ctx).ok).toBe(true);
    expect(resolveSinglesLaunch(draftWith(next => { allOff(next); next.rules.timeLimitMinutes = 5; }), ctx).ok).toBe(true);
    const koAndTime = launch(draftWith(next => { allOff(next); next.rules.ko = true; next.rules.timeLimitMinutes = 15; }), ctx);
    expect(koAndTime.rules).toEqual({ pinfall: false, submission: false, countOut: { enabled: false, limit: 10 }, ko: true, timeLimitMinutes: 15, ropeBreak: true });
  });
});

describe("Singles launch snapshots and writers", () => {
  const ctx = context(save(SAVE_A, []));

  it("freezes rules, start, participants, writers and the arena copy", () => {
    const draft = createDefaultSinglesDraft("exhibition");
    const launched = launch(draft, ctx);
    expect(Object.isFrozen(launched)).toBe(true);
    expect(Object.isFrozen(launched.rules)).toBe(true);
    expect(Object.isFrozen(launched.rules.countOut)).toBe(true);
    expect(Object.isFrozen(launched.start)).toBe(true);
    expect(Object.isFrozen(launched.writers)).toBe(true);
    expect(Object.isFrozen(launched.participants)).toBe(true);
    expect(Object.isFrozen(launched.arena)).toBe(true);
    expect(Object.isFrozen(launched.arena.arenaTextures)).toBe(true);
    expect(launched.arena).not.toBe(bundledArenaById("raw"));
    expect(launched.arena).toEqual(bundledArenaById("raw"));
    // Later draft edits never reach a launched snapshot.
    draft.rules.pinfall = false;
    draft.start.preBellUpdates = 0;
    expect(launched.rules.pinfall).toBe(true);
    expect(launched.start.preBellUpdates).toBe(30);
    expect(launched).toMatchObject({
      originSaveId: SAVE_A, arenaKey: "bundled:raw", arenaId: "raw", arenaDisplayName: "RAW is WAR",
      arenaPath: "data/environments/arenas/raw.json", isCustomArena: false, stageId: "raw_is_war",
      writers: [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "normal" }],
    });
    expect(launched.participants.map(row => [row.id, row.index, row.setup.position.x, row.setup.yaw]))
      .toEqual([["steve-austin", 0, -110, 90], ["aki-man", 1, 110, -90]]);
    expect(launched.textureValues).toEqual(expect.arrayContaining(Object.values(bundledArenaById("raw")!.arenaTextures!)));
  });

  it("allows all 23 wrestlers on either side", () => {
    expect(SINGLES_ROSTER_SUMMARY).toHaveLength(23);
    for (const entry of SINGLES_ROSTER_SUMMARY) {
      const launched = launch(draftWith(draft => {
        draft.participants[0].wrestlerId = entry.id;
        draft.participants[1].wrestlerId = entry.id === "edge" ? "chyna" : "edge";
      }), ctx);
      expect(launched.participants[0].id).toBe(entry.id);
      expect(launched.participants[0].modelPath).toBe(entry.modelPath);
    }
  });

  it("rejects an unknown wrestler for the right slot", () => {
    const resolved = resolveSinglesLaunch(draftWith(draft => { draft.participants[1].wrestlerId = "the-rock-unknown"; }), ctx);
    expect(resolved.errors).toEqual([expect.objectContaining({ code: "unknown_wrestler", field: "p2", message: "Choose a wrestler for P2." })]);
  });

  it("launches legal mirror matches with distinct slots, setups and writers", () => {
    const launched = launch(draftWith(draft => {
      draft.participants[1].wrestlerId = "steve-austin";
      draft.participants[1].difficulty = "hard";
    }), ctx);
    const [p1, p2] = launched.participants;
    expect([p1.id, p2.id]).toEqual(["steve-austin", "steve-austin"]);
    expect([p1.index, p2.index]).toEqual([0, 1]);
    expect(p1.profile).toBe(p2.profile);
    expect(p1.moveset).toBe(p2.moveset);
    expect(p1.modelPath).toBe(p2.modelPath);
    expect(p1.setup).not.toEqual(p2.setup);
    expect(launched.writers).toEqual([{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }]);
  });

  it.each(["easy", "normal", "hard"] as const)("passes %s CPU difficulty to the CPU writer", difficulty => {
    const launched = launch(draftWith(draft => { draft.participants[1].difficulty = difficulty; }), ctx);
    expect(launched.writers[1]).toEqual({ kind: "cpu", difficulty });
  });

  it("allows CPU vs. CPU watch mode only while P2 is CPU", () => {
    const watch = launch(draftWith(draft => {
      draft.participants[0].control = "cpu";
      draft.participants[0].difficulty = "easy";
    }), context(save(SAVE_A, []), devices(UNASSIGNED)));
    expect(watch.writers).toEqual([{ kind: "cpu", difficulty: "easy" }, { kind: "cpu", difficulty: "normal" }]);

    const illegal = draftWith(draft => {
      draft.participants[0].control = "cpu";
      draft.participants[1].control = "human";
    });
    expect(codes(illegal, context(save(SAVE_A, []), devices(KEYBOARD, CONNECTED_PAD)))).toEqual(["p1_cpu_requires_cpu_p2"]);
  });

  it("returns P1 to P1 Human when P2 switches to Controller 2", () => {
    const draft = createDefaultSinglesDraft("single_play");
    setSinglesControl(draft, 0, "cpu");
    expect(draft.participants.map(row => row.control)).toEqual(["cpu", "cpu"]);
    setSinglesControl(draft, 1, "human");
    expect(draft.participants.map(row => row.control)).toEqual(["human", "human"]);
  });

  it("blocks Controller 2 until P2 has an assigned, connected gamepad", () => {
    const versus = draftWith(draft => { draft.participants[1].control = "human"; }, "exhibition");
    expect(codes(versus, context(save(SAVE_A, []), devices(KEYBOARD, UNASSIGNED)))).toEqual(["p2_device_unassigned"]);
    expect(codes(versus, context(save(SAVE_A, []), devices(KEYBOARD, DISCONNECTED_PAD)))).toEqual(["p2_device_disconnected"]);
    const launched = launch(versus, context(save(SAVE_A, []), devices(KEYBOARD, CONNECTED_PAD)));
    expect(launched.writers).toEqual([{ kind: "human", slot: 0 }, { kind: "human", slot: 1 }]);
  });

  it("requires P1's device for a human P1 and leaves disconnects to the match host when devices are omitted", () => {
    expect(codes(createDefaultSinglesDraft("single_play"), context(save(SAVE_A, []), devices(DISCONNECTED_PAD))))
      .toEqual(["p1_device_disconnected"]);
    expect(codes(createDefaultSinglesDraft("single_play"), context(save(SAVE_A, []), devices(UNASSIGNED))))
      .toEqual(["p1_device_unassigned"]);
    const versus = draftWith(draft => { draft.participants[1].control = "human"; });
    expect(resolveSinglesLaunch(versus, context(save(SAVE_A, []), null)).ok).toBe(true);
  });

  it("reports every blocking issue at once with player-facing copy", () => {
    const draft = draftWith(next => {
      Object.assign(next.rules, { pinfall: false, submission: false, ko: false, timeLimitMinutes: null });
      next.rules.countOut = countOutRule("off");
      next.participants[1].control = "human";
      next.arena = { kind: "bundled", arenaId: "budokan" };
    });
    const resolved = resolveSinglesLaunch(draft, context(save(SAVE_A, []), devices(KEYBOARD, UNASSIGNED)));
    expect(resolved.errors.map(error => error.code)).toEqual(["no_finish", "p2_device_unassigned", "arena_hidden"]);
    for (const error of resolved.errors) expect(error.message).not.toMatch(/[\\/]|\.glb|\.json|Error/);
  });
});

describe("Singles arena catalog and launch lifecycle", () => {
  it("lists the nine visible bundled arenas by display name and omits hidden Budokan", () => {
    const options = listSinglesArenas(context(save(SAVE_A, [])));
    expect(options.map(option => option.arenaId)).toEqual([
      "kingofthering", "mondaynitro", "nomercy", "raw", "royalrumble", "smackdown", "summerslam", "survivorseries", "wrestlemania",
    ]);
    expect(options.map(option => option.displayName))
      .toEqual([...options.map(option => option.displayName)].sort((a, b) => a.localeCompare(b)));
    expect(options.every(option => option.supported && !option.isCustom && option.previewUrl)).toBe(true);
    expect(options.find(option => option.arenaId === "royalrumble")).toMatchObject({
      keyString: "bundled:royalrumble", stageId: "royal_rumble", stageName: "Royal Rumble", unsupportedReason: null,
    });
    expect(bundledArenaIds()).toContain("budokan");
  });

  it("refuses a direct launch of hidden Budokan", () => {
    const resolved = resolveSinglesLaunch(draftWith(draft => { draft.arena = { kind: "bundled", arenaId: "budokan" }; }), context(save(SAVE_A, [])));
    expect(resolved.ok).toBe(false);
    expect(resolved.errors).toEqual([expect.objectContaining({ code: "arena_hidden", field: "arena" })]);
    expect(resolved.errors.every(isArenaLaunchError)).toBe(true);
  });

  it("refuses a bundled ID that does not exist", () => {
    expect(codes(draftWith(draft => { draft.arena = { kind: "bundled", arenaId: "missing_arena" }; }), context(save(SAVE_A, []))))
      .toEqual(["arena_missing"]);
  });

  it("lists committed custom arenas from the selected save, never unsaved editor drafts", () => {
    const custom = nitroArena("magenta_nitro", "Magenta Nitro");
    const hidden = nitroArena("hidden_custom", "Hidden Custom", { hidden: true });
    const draftArena = nitroArena("draft_only", "Draft Only");
    const recovery: ArenaRecovery = { id: "editor", editingId: null, draft: draftArena as unknown as ArenaRecovery["draft"] };
    const options = listSinglesArenas(context(save(SAVE_A, [custom, hidden], [image(HASH_1)], [recovery])));
    const customOption = options.find(option => option.isCustom);
    expect(options.filter(option => option.isCustom)).toHaveLength(1);
    expect(customOption).toMatchObject({
      key: { kind: "custom", saveId: SAVE_A, arenaId: "magenta_nitro" }, keyString: `custom:${SAVE_A}:magenta_nitro`,
      displayName: "Magenta Nitro", stageId: "monday_nitro", stageName: "Monday Nitro", supported: true,
    });
    expect(options.some(option => option.arenaId === "draft_only" || option.arenaId === "hidden_custom")).toBe(false);
    // Display-name order across bundled and custom entries.
    expect(options.map(option => option.displayName).indexOf("Magenta Nitro"))
      .toBeLessThan(options.map(option => option.displayName).indexOf("Monday Nitro"));
  });

  it("uses the stage's namesake preview for a custom arena without its own", () => {
    const custom = nitroArena("bare_nitro", "Bare Nitro");
    delete custom.previewImage;
    const option = listSinglesArenas(context(save(SAVE_A, [custom]))).find(entry => entry.isCustom)!;
    const nitro = listSinglesArenas(context(save(SAVE_A, []))).find(entry => entry.arenaId === "mondaynitro")!;
    expect(option.previewUrl).toBe(nitro.previewUrl);
  });

  it("launches a committed custom arena with a frozen copy, its save ID and leased texture values", () => {
    const custom = nitroArena("magenta_nitro", "Magenta Nitro");
    const active = save(SAVE_A, [custom]);
    const draft = draftWith(next => { next.arena = { kind: "custom", saveId: SAVE_A, arenaId: "magenta_nitro" }; });
    const launched = launch(draft, context(active));
    expect(launched).toMatchObject({
      originSaveId: SAVE_A, arenaKey: `custom:${SAVE_A}:magenta_nitro`, arenaId: "magenta_nitro",
      arenaDisplayName: "Magenta Nitro", arenaPath: `custom/${SAVE_A}/magenta_nitro`, isCustomArena: true, stageId: "monday_nitro",
    });
    expect(launched.textureValues).toContain(`user-image:${HASH_1}`);
    expect(launched.arena).not.toBe(custom);
    expect(Object.isFrozen(launched.arena.arenaTextures)).toBe(true);
    custom.arenaTextures!.mat_floor_ringside = "assets/changed.png";
    expect(launched.arena.arenaTextures!.mat_floor_ringside).toBe(`user-image:${HASH_1}`);
  });

  it("supports both Monday Nitro outers", () => {
    for (const outer of ["assets/environments/arenas/shared/models/outer/arena_outer.glb", NITRO_OUTER]) {
      const custom = nitroArena("nitro_choice", "Nitro Choice", { outer });
      const launched = launch(draftWith(next => { next.arena = { kind: "custom", saveId: SAVE_A, arenaId: "nitro_choice" }; }),
        context(save(SAVE_A, [custom])));
      expect(launched.arena.outer).toBe(outer);
    }
  });

  it("marks unsupported, stage-less and invalid-piece arenas unavailable and refuses to launch them", () => {
    const stageless = nitroArena("legacy_arena", "Legacy Arena", { stage: undefined, arenaGlb: "assets/legacy.glb" });
    const unknownStage = nitroArena("odd_stage", "Odd Stage", { stage: "pay_per_view_stage" });
    const badPiece = nitroArena("bad_piece", "Bad Piece", { floor: RUMBLE_FLOOR });
    const active = save(SAVE_A, [stageless, unknownStage, badPiece]);
    const options = listSinglesArenas(context(active)).filter(option => option.isCustom);
    expect(options.map(option => [option.arenaId, option.supported])).toEqual([
      ["bad_piece", false], ["legacy_arena", false], ["odd_stage", false],
    ]);
    expect(options.every(option => option.unsupportedReason)).toBe(true);
    for (const arenaId of ["legacy_arena", "odd_stage", "bad_piece"]) {
      const result = codes(draftWith(next => { next.arena = { kind: "custom", saveId: SAVE_A, arenaId }; }), context(active));
      expect(result).toEqual(["arena_unsupported"]);
    }
  });

  it("detects a deleted custom arena and keeps the other draft fields", () => {
    const draft = draftWith(next => {
      next.arena = { kind: "custom", saveId: SAVE_A, arenaId: "magenta_nitro" };
      next.participants[0].wrestlerId = "edge";
    });
    expect(resolveSinglesLaunch(draft, context(save(SAVE_A, [nitroArena("magenta_nitro", "Magenta Nitro")]))).ok).toBe(true);
    const afterDelete = resolveSinglesLaunch(draft, context(save(SAVE_A, [])));
    expect(afterDelete.errors).toEqual([expect.objectContaining({ code: "arena_deleted", field: "arena" })]);
    expect(draft.participants[0].wrestlerId).toBe("edge");
  });

  it("picks up the latest committed edit on the next resolution", () => {
    const draft = draftWith(next => { next.arena = { kind: "custom", saveId: SAVE_A, arenaId: "magenta_nitro" }; });
    const first = launch(draft, context(save(SAVE_A, [nitroArena("magenta_nitro", "Magenta Nitro")])));
    const edited = nitroArena("magenta_nitro", "Magenta Nitro II", {
      arenaTextures: { mat_floor_ringside: `user-image:${HASH_2}` },
    });
    const second = launch(draft, context(save(SAVE_A, [edited], [image(HASH_1), image(HASH_2)])));
    expect(first.arenaDisplayName).toBe("Magenta Nitro");
    expect(first.textureValues).toContain(`user-image:${HASH_1}`);
    expect(second.arenaDisplayName).toBe("Magenta Nitro II");
    expect(second.textureValues).toContain(`user-image:${HASH_2}`);
    expect(second.textureValues).not.toContain(`user-image:${HASH_1}`);
  });

  it("refuses a custom arena whose imported image is missing from the save's library", () => {
    const custom = nitroArena("magenta_nitro", "Magenta Nitro", {
      ringTextures: { ...bundledArenaById("mondaynitro")!.ringTextures, mat_ring_canvas: `user-image:${HASH_2}` },
    });
    const active = save(SAVE_A, [custom], [image(HASH_1)]);
    expect(listSinglesArenas(context(active)).find(option => option.isCustom)).toMatchObject({ supported: false });
    expect(codes(draftWith(next => { next.arena = { kind: "custom", saveId: SAVE_A, arenaId: "magenta_nitro" }; }), context(active)))
      .toEqual(["arena_image_missing"]);
  });

  it("never resolves a stale custom key against a same-named arena in another save", () => {
    const draft = draftWith(next => { next.arena = { kind: "custom", saveId: SAVE_A, arenaId: "magenta_nitro" }; });
    const other = save(SAVE_B, [nitroArena("magenta_nitro", "Magenta Nitro")]);
    const resolved = resolveSinglesLaunch(draft, context(other));
    expect(resolved.ok).toBe(false);
    expect(resolved.errors).toEqual([expect.objectContaining({ code: "arena_other_save", field: "arena" })]);
    // The other save's own copy is listed under its own key.
    expect(listSinglesArenas(context(other)).find(option => option.isCustom)?.keyString).toBe(`custom:${SAVE_B}:magenta_nitro`);
    expect(resolveSinglesLaunch(draft, context(null)).errors.map(error => error.code)).toEqual(["arena_other_save"]);
  });

  it("launches a bundled arena under whichever save is selected", () => {
    expect(launch(createDefaultSinglesDraft("exhibition"), context(save(SAVE_B, []))).originSaveId).toBe(SAVE_B);
    expect(launch(createDefaultSinglesDraft("exhibition"), context(null)).originSaveId).toBeNull();
  });
});
