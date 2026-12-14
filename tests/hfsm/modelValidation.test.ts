import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  createState,
  createTransition,
  deleteState,
  deleteTransition,
  getStatePath,
  moveStateLayout,
  parseHfsmDocument,
  parseHfsmJson,
  renameState,
  reparentState,
  resolveInitialLeafId,
  serializeHfsmDocument,
  setInitialState,
  updateTransition,
} from "@/game/hfsm/model";
import { sampleWrestlerRegistry } from "@/game/hfsm/sampleRegistry";
import type { HfsmDocument } from "@/game/hfsm/types";
import { validateHfsm } from "@/game/hfsm/validate";

const loadSampleRaw = () =>
  readFileSync(new URL("../../data/hfsm/wrestler-core.hfsm.json", import.meta.url), "utf8");
const loadSchema = () =>
  JSON.parse(readFileSync(new URL("../../data/schemas/hfsm.schema.json", import.meta.url), "utf8"));

describe("HFSM schema, serialization, and model operations", () => {
  it("validates the sample wrestling HFSM against JSON Schema and semantic rules with zero diagnostics", () => {
    const rawText = loadSampleRaw();
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    const validateSchema = ajv.compile(loadSchema());
    expect(validateSchema(JSON.parse(rawText)), JSON.stringify(validateSchema.errors)).toBe(true);

    const doc = parseHfsmJson(rawText);
    const result = validateHfsm(doc, sampleWrestlerRegistry);
    expect(result.valid, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);

    expect(resolveInitialLeafId(doc, doc.initialStateId)).toBe("standing_neutral");
    expect(getStatePath(doc, "standing_attacking").map((s) => s.id)).toEqual([
      "standing",
      "standing_attacking",
    ]);
  });

  it("round-trips serialize -> parse without losing states, hierarchy, hooks, or transitions", () => {
    const doc = parseHfsmJson(loadSampleRaw());
    const serialized = serializeHfsmDocument(doc);
    const reparsed = parseHfsmJson(serialized);
    expect(reparsed).toEqual(doc);
    expect(serializeHfsmDocument(reparsed)).toBe(serialized);
  });

  it("supports creating, renaming, moving, reparenting, editing transitions, and deleting states", () => {
    let doc = parseHfsmJson(loadSampleRaw());

    // Create nested state inside Standing
    const created = createState(doc, {
      label: "Taunting",
      kind: "leaf",
      parentId: "standing",
      layout: { x: 240, y: 120 },
    });
    doc = created.doc;
    expect(created.state.id).toBe("taunting");
    expect(doc.states.some((s) => s.id === "taunting" && s.parentId === "standing")).toBe(true);

    // Rename without changing stable ID
    doc = renameState(doc, "taunting", "Crowd Taunt");
    expect(doc.states.find((s) => s.id === "taunting")?.label).toBe("Crowd Taunt");

    // Moving a group with includeDescendants shifts children by the exact same delta
    const standingBefore = doc.states.find((s) => s.id === "standing")!.layout;
    const neutralBefore = doc.states.find((s) => s.id === "standing_neutral")!.layout;
    doc = moveStateLayout(doc, "standing", standingBefore.x + 25, standingBefore.y + 15, {
      includeDescendants: true,
    });
    const neutralAfter = doc.states.find((s) => s.id === "standing_neutral")!.layout;
    expect(neutralAfter.x).toBe(neutralBefore.x + 25);
    expect(neutralAfter.y).toBe(neutralBefore.y + 15);

    // Add and update a transition
    const tr = createTransition(doc, {
      sourceId: "standing_neutral",
      targetId: "taunting",
      event: "MOVE_INPUT",
      label: "Taunt",
    });
    doc = updateTransition(tr.doc, tr.transition.id, { guard: "hasStamina", priority: 2 });
    const updatedTr = doc.transitions.find((t) => t.id === tr.transition.id)!;
    expect(updatedTr.guard).toBe("hasStamina");
    expect(updatedTr.priority).toBe(2);

    // Reparent out to top level and set as root initial, then delete cleanly
    doc = reparentState(doc, "taunting", null);
    expect(doc.states.find((s) => s.id === "taunting")?.parentId).toBeNull();
    doc = setInitialState(doc, null, "taunting");
    expect(doc.initialStateId).toBe("taunting");

    doc = deleteTransition(doc, tr.transition.id);
    expect(doc.transitions.some((t) => t.id === tr.transition.id)).toBe(false);

    doc = deleteState(doc, "taunting");
    expect(doc.states.some((s) => s.id === "taunting")).toBe(false);
    expect(doc.initialStateId).not.toBe("taunting");
  });

  it("deleting a compound state cascades to descendants and removes orphaned transitions", () => {
    const doc = parseHfsmJson(loadSampleRaw());
    const after = deleteState(doc, "standing");
    expect(after.states.some((s) => s.id === "standing" || s.parentId === "standing")).toBe(false);
    expect(
      after.transitions.some(
        (t) =>
          t.sourceId === "standing" ||
          t.targetId === "standing" ||
          t.sourceId.startsWith("standing_") ||
          t.targetId.startsWith("standing_"),
      ),
    ).toBe(false);
  });
});

describe("HFSM validation diagnostics", () => {
  it("detects missing and duplicate state/transition IDs and missing endpoints", () => {
    const bad: HfsmDocument = {
      schemaVersion: 1,
      id: "",
      name: "Broken",
      initialStateId: "a",
      states: [
        { id: "", label: "No ID", kind: "leaf", parentId: null, layout: { x: 0, y: 0 } },
        { id: "a", label: "A", kind: "leaf", parentId: null, layout: { x: 0, y: 0 } },
        { id: "a", label: "A dup", kind: "leaf", parentId: null, layout: { x: 10, y: 0 } },
      ],
      transitions: [
        { id: "", sourceId: "a", targetId: "missing_target", event: "" },
        { id: "t1", sourceId: "missing_source", targetId: "a", event: "GO" },
        { id: "t1", sourceId: "a", targetId: "a", event: "GO" },
      ],
    };

    const result = validateHfsm(bad);
    expect(result.valid).toBe(false);
    const codes = new Set(result.errors.map((d) => d.code));
    expect(codes).toContain("MISSING_MACHINE_ID");
    expect(codes).toContain("MISSING_STATE_ID");
    expect(codes).toContain("DUPLICATE_STATE_ID");
    expect(codes).toContain("MISSING_TRANSITION_ID");
    expect(codes).toContain("DUPLICATE_TRANSITION_ID");
    expect(codes).toContain("MISSING_TRANSITION_SOURCE");
    expect(codes).toContain("MISSING_TRANSITION_TARGET");
    expect(codes).toContain("MISSING_TRANSITION_EVENT");
  });

  it("detects invalid or missing initial states, non-group parents, cycles, and empty groups", () => {
    const bad: HfsmDocument = {
      schemaVersion: 1,
      id: "bad-hierarchy",
      name: "Bad Hierarchy",
      initialStateId: "child_of_leaf",
      states: [
        { id: "leaf_a", label: "Leaf A", kind: "leaf", parentId: null, initialStateId: "x", layout: { x: 0, y: 0 } },
        { id: "child_of_leaf", label: "Bad Child", kind: "leaf", parentId: "leaf_a", layout: { x: 0, y: 0 } },
        { id: "empty_grp", label: "Empty Group", kind: "group", parentId: null, initialStateId: null, layout: { x: 0, y: 0 } },
        { id: "cyc_1", label: "Cycle 1", kind: "group", parentId: "cyc_2", initialStateId: "cyc_2", layout: { x: 0, y: 0 } },
        { id: "cyc_2", label: "Cycle 2", kind: "group", parentId: "cyc_1", initialStateId: "leaf_a", layout: { x: 0, y: 0 } },
      ],
      transitions: [],
    };

    const result = validateHfsm(bad);
    const codes = new Set(result.errors.map((d) => d.code));
    expect(codes).toContain("ROOT_INITIAL_NOT_TOP_LEVEL");
    expect(codes).toContain("LEAF_HAS_INITIAL");
    expect(codes).toContain("PARENT_NOT_GROUP");
    expect(codes).toContain("EMPTY_GROUP");
    expect(codes).toContain("MISSING_GROUP_INITIAL");
    expect(codes).toContain("PARENT_CYCLE");
    expect(codes).toContain("GROUP_INITIAL_NOT_CHILD");
  });

  it("reports unreachable states as warnings and unknown registry refs as errors", () => {
    const doc = parseHfsmDocument({
      ...parseHfsmJson(loadSampleRaw()),
      states: [
        ...parseHfsmJson(loadSampleRaw()).states,
        {
          id: "isolated_state",
          label: "Isolated",
          kind: "leaf",
          parentId: null,
          onEnter: ["nonexistentAction"],
          layout: { x: 900, y: 400 },
        },
      ],
      transitions: [
        ...parseHfsmJson(loadSampleRaw()).transitions,
        {
          id: "tr_bad_refs",
          sourceId: "standing_neutral",
          targetId: "stunned",
          event: "UNKNOWN_EVENT_XYZ",
          guard: "unknownGuardXyz",
          actions: ["unknownActionXyz"],
        },
      ],
    });

    const result = validateHfsm(doc, sampleWrestlerRegistry);
    expect(result.valid).toBe(false);
    expect(result.warnings.some((w) => w.code === "UNREACHABLE_STATE" && w.stateId === "isolated_state")).toBe(true);
    expect(result.errors.some((e) => e.code === "UNKNOWN_EVENT" && e.refId === "UNKNOWN_EVENT_XYZ")).toBe(true);
    expect(result.errors.some((e) => e.code === "UNKNOWN_GUARD" && e.refId === "unknownGuardXyz")).toBe(true);
    expect(result.errors.some((e) => e.code === "UNKNOWN_ACTION" && e.refId === "nonexistentAction")).toBe(true);
    expect(result.errors.some((e) => e.code === "UNKNOWN_ACTION" && e.refId === "unknownActionXyz")).toBe(true);
  });

  it("validates optional VPG numericId bindings against duplicates, groups, and reserved empty IDs", () => {
    const bad: HfsmDocument = {
      schemaVersion: 1,
      id: "bad-numeric",
      name: "Bad Numeric",
      initialStateId: "grp",
      states: [
        { id: "grp", label: "Group", kind: "group", parentId: null, initialStateId: "s1", numericId: 1, layout: { x: 0, y: 0 } },
        { id: "s1", label: "S1", kind: "leaf", parentId: "grp", numericId: 83, layout: { x: 0, y: 0 } },
        { id: "s2", label: "S2", kind: "leaf", parentId: "grp", numericId: 10, layout: { x: 0, y: 0 } },
        { id: "s3", label: "S3", kind: "leaf", parentId: "grp", numericId: 10, layout: { x: 0, y: 0 } },
      ],
      transitions: [],
    };
    const result = validateHfsm(bad);
    const codes = new Set(result.errors.map((d) => d.code));
    expect(codes).toContain("GROUP_HAS_NUMERIC_ID");
    expect(codes).toContain("INVALID_NUMERIC_ID");
    expect(codes).toContain("DUPLICATE_NUMERIC_ID");
  });
});
