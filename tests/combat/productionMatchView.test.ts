/**
 * Production Singles presentation (MODE-D8, MODE-D9, SAVE-D6, SAVE-D8).
 * File: tests/combat/productionMatchView.test.ts
 *
 * The result and pause dialogs are compiled from their real single-file
 * components and mounted on a minimal in-memory Vue renderer, so their
 * templates, accessible roles and emitted actions are checked without a
 * browser. Pure helpers cover the S5-alpha commit request, eligibility,
 * retry idempotency and sanitized player-facing failure copy.
 * [Contract](../../docs/combat/PRODUCTION-SINGLES-CONTRACT.md#production-match-lifecycle)
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { compileScript, parse } from "vue/compiler-sfc";
import * as Vue from "vue";
import { describe, expect, it, vi } from "vitest";
import { applyMatchResult, emptyProgress, validateMatchCompletionRequest } from "@/data/save/progress";
import { bundledArenaById, type ArenaData } from "@/data/arenas";
import { formatClock } from "@/game/combat/director/rules";
import type { DrawReason, MatchFinish, MatchResult as DirectorResult } from "@/game/combat/director/types";
import type { MatchRecovery, MatchResult, MatchResultCommitEvent } from "@/ui/combat/matchSession";
import * as productionMatchView from "@/ui/combat/productionMatchView";
import {
  buildMatchCommitRequest, CAMERA_CHOICES, DRAW_LABELS, FINISH_LABELS, matchCommitEligible, projectResultView,
  recoveryView, sanitizePlayerMessage, saveFailureMessage, SAVE_MESSAGES, slotLabel,
} from "@/ui/combat/productionMatchView";
import { createDefaultSinglesDraft, resolveSinglesLaunch, type SinglesSetupDraft } from "@/ui/combat/singlesSetup";

// ---------------------------------------------------------------------------
// A minimal Vue host: compile the SFC, evaluate it, mount it on plain objects.

interface TestNode {
  type: string;
  props: Record<string, unknown>;
  children: TestNode[];
  text: string;
  parent: TestNode | null;
  style: Record<string, string>;
}

function testNode(type: string, text = ""): TestNode {
  return { type, props: {}, children: [], text, parent: null, style: {} };
}

function detach(child: TestNode): void {
  const parent = child.parent;
  if (!parent) return;
  parent.children.splice(parent.children.indexOf(child), 1);
  child.parent = null;
}

const renderer = Vue.createRenderer<TestNode, TestNode>({
  createElement: type => testNode(type),
  createText: text => testNode("#text", text),
  createComment: text => testNode("#comment", text),
  setText: (node, text) => { node.text = text; },
  setElementText: (element, text) => {
    for (const child of element.children) child.parent = null;
    element.children = [];
    if (text) {
      const child = testNode("#text", text);
      child.parent = element;
      element.children.push(child);
    }
  },
  insert: (child, parent, anchor) => {
    detach(child);
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    if (index < 0) parent.children.push(child);
    else parent.children.splice(index, 0, child);
    child.parent = parent;
  },
  remove: detach,
  parentNode: node => node.parent,
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  patchProp: (element, key, _previous, next) => {
    if (next === null || next === undefined) delete element.props[key];
    else element.props[key] = next;
  },
});

function loadComponent(path: string): Vue.Component {
  const filename = fileURLToPath(new URL(`../../${path}`, import.meta.url));
  const { descriptor, errors } = parse(readFileSync(filename, "utf8"), { filename });
  if (errors.length) throw errors[0];
  const script = compileScript(descriptor, {
    id: path, inlineTemplate: true, templateOptions: { compilerOptions: { hoistStatic: false } },
  });
  const { outputText } = ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const modules: Record<string, unknown> = { vue: Vue, "./productionMatchView": productionMatchView };
  const exports: Record<string, unknown> = {};
  const load = (id: string) => {
    if (id in modules) return modules[id];
    throw new Error(`${path} imports "${id}" at runtime`);
  };
  new Function("require", "module", "exports", outputText)(load, { exports }, exports);
  return exports.default as Vue.Component;
}

function mount(component: Vue.Component, initial: Record<string, unknown>) {
  const props = Vue.reactive({ ...initial });
  const warnings: string[] = [];
  const root = testNode("#root");
  const app = renderer.createApp({ render: () => Vue.h(component, props) });
  app.config.warnHandler = message => { warnings.push(message); };
  app.mount(root);
  return { root, props, warnings, unmount: () => app.unmount() };
}

function textOf(node: TestNode): string {
  if (node.type === "#text") return node.text;
  if (node.type === "#comment") return "";
  return node.children.map(textOf).join("");
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

function findAll(node: TestNode, match: (node: TestNode) => boolean): TestNode[] {
  return [...(match(node) ? [node] : []), ...node.children.flatMap(child => findAll(child, match))];
}

function buttonNamed(root: TestNode, name: string | RegExp): TestNode {
  const found = findAll(root, node => node.type === "button")
    .filter(node => typeof name === "string" ? squash(textOf(node)) === name : name.test(squash(textOf(node))));
  if (found.length !== 1) throw new Error(`Expected one button ${String(name)}, found ${found.length}`);
  return found[0];
}

function buttonNames(root: TestNode): string[] {
  return findAll(root, node => node.type === "button").map(node => squash(textOf(node)));
}

function byRole(root: TestNode, role: string): TestNode[] {
  return findAll(root, node => node.props.role === role);
}

function click(node: TestNode): void {
  (node.props.onClick as (event: unknown) => void)({ target: node });
}

function heading(root: TestNode): string {
  return squash(textOf(findAll(root, node => node.type === "h1")[0]));
}

/** `<dl>` rows as term → definition. */
function definitions(root: TestNode): Record<string, string> {
  const rows: Record<string, string> = {};
  let term = "";
  for (const node of findAll(root, item => item.type === "dt" || item.type === "dd")) {
    if (node.type === "dt") term = squash(textOf(node));
    else rows[term] = squash(textOf(node));
  }
  return rows;
}

const ResultDialog = loadComponent("src/ui/combat/ProductionMatchResult.vue");
const PauseDialog = loadComponent("src/ui/combat/ProductionMatchPause.vue");

// ---------------------------------------------------------------------------
// Fixtures.

const SAVE_ID = "33333333-3333-4333-8333-333333333333";
const RUN_ID = "44444444-4444-4444-8444-444444444444";

function directorResult(kind: MatchFinish, winner: 0 | 1 | null, drawReason: DrawReason | null = null): DirectorResult {
  return Object.freeze({
    kind, winner, loser: winner === null ? null : (1 - winner) as 0 | 1, drawReason, tick: 2400, elapsedActiveTicks: 2345,
  });
}

function projected(result: DirectorResult, names: readonly [string, string]): MatchResult {
  return Object.freeze({
    ...result,
    winnerName: result.winner === null ? null : names[result.winner],
    loserName: result.loser === null ? null : names[result.loser],
    clock: formatClock(result.elapsedActiveTicks),
  });
}

function resolvedLaunch(change: (draft: SinglesSetupDraft) => void = () => {}, arenas: ArenaData[] = []) {
  const draft = createDefaultSinglesDraft("exhibition");
  change(draft);
  const resolved = resolveSinglesLaunch(draft, { activeSave: { id: SAVE_ID, arenas, images: [] }, devices: null });
  if (!resolved.ok) throw new Error(resolved.errors.map(error => error.message).join(" | "));
  return resolved.launch;
}

function commitEvent(launch: ReturnType<typeof resolvedLaunch>, result: DirectorResult, runId = RUN_ID): MatchResultCommitEvent {
  return Object.freeze({
    runId, result, seed: 0x1234n, arenaKey: launch.arenaKey, rules: launch.rules, originSaveId: launch.originSaveId,
    participantIds: Object.freeze([launch.participants[0].id, launch.participants[1].id] as const),
  });
}

// ---------------------------------------------------------------------------

describe("ProductionMatchResult", () => {
  const NAMES = ["STEVE AUSTIN", "AKI MAN"] as const;

  it.each(["pinfall", "submission", "ko", "count_out"] as const)("projects a decisive %s with slot-prefixed winner and loser", kind => {
    const { root, warnings } = mount(ResultDialog, { result: projected(directorResult(kind, 1), NAMES), saveState: "idle" });
    expect(heading(root)).toBe("Match Result");
    expect(definitions(root)).toEqual({
      Winner: "P2 · AKI MAN", Loser: "P1 · STEVE AUSTIN", "Finish Kind": FINISH_LABELS[kind], "Elapsed Time": "01:18",
    });
    expect(warnings).toEqual([]);
  });

  it.each([
    ["ko", "double_ko", "Double KO"],
    ["count_out", "double_count_out", "Double count-out"],
    ["time_limit", "time_limit", "Time limit draw"],
  ] as const)("projects a %s draw with its reason", (kind, reason, label) => {
    const { root } = mount(ResultDialog, { result: projected(directorResult(kind, null, reason), NAMES), saveState: "idle" });
    expect(definitions(root)).toEqual({ Draw: label, "Finish Kind": FINISH_LABELS[kind], "Elapsed Time": "01:18" });
    expect(buttonNames(root)).toEqual(["Rematch", "Match Setup", "Main Menu"]);
  });

  it("labels every finish and draw reason", () => {
    expect(FINISH_LABELS).toEqual({ pinfall: "Pinfall", submission: "Submission", ko: "KO", count_out: "Count-out", time_limit: "Time limit" });
    expect(DRAW_LABELS).toEqual({ double_ko: "Double KO", double_count_out: "Double count-out", time_limit: "Time limit draw" });
  });

  it("disambiguates mirror matches by slot", () => {
    const mirror = ["STEVE AUSTIN", "STEVE AUSTIN"] as const;
    const p2Wins = mount(ResultDialog, { result: projected(directorResult("pinfall", 1), mirror), saveState: "idle" });
    expect(definitions(p2Wins.root)).toMatchObject({ Winner: "P2 · STEVE AUSTIN", Loser: "P1 · STEVE AUSTIN" });
    const p1Wins = mount(ResultDialog, { result: projected(directorResult("submission", 0), mirror), saveState: "idle" });
    expect(definitions(p1Wins.root)).toMatchObject({ Winner: "P1 · STEVE AUSTIN", Loser: "P2 · STEVE AUSTIN" });
    expect(projectResultView(projected(directorResult("ko", 0), mirror))).toEqual({
      decisive: true, winner: "P1 · STEVE AUSTIN", loser: "P2 · STEVE AUSTIN", drawReason: null, finish: "KO", elapsed: "01:18",
    });
    expect(slotLabel(1, null)).toBe("P2 · Unknown");
  });

  it("emits Rematch, Match Setup and Main Menu", () => {
    const onRematch = vi.fn(), onSetup = vi.fn(), onMainMenu = vi.fn();
    const { root } = mount(ResultDialog, {
      result: projected(directorResult("pinfall", 0), NAMES), saveState: "saved", onRematch, onSetup, "onMain-menu": onMainMenu,
    });
    click(buttonNamed(root, "Rematch"));
    click(buttonNamed(root, "Match Setup"));
    click(buttonNamed(root, "Main Menu"));
    expect([onRematch, onSetup, onMainMenu].map(spy => spy.mock.calls.length)).toEqual([1, 1, 1]);
    expect(buttonNamed(root, "Rematch").props["data-initial"]).toBe("");
  });

  it("shows a non-blocking saving status", () => {
    const { root } = mount(ResultDialog, { result: projected(directorResult("pinfall", 0), NAMES), saveState: "saving" });
    expect(byRole(root, "status").map(node => squash(textOf(node)))).toEqual(["Saving match result…"]);
    expect(byRole(root, "alert")).toEqual([]);
    for (const name of ["Rematch", "Match Setup", "Main Menu"]) expect(buttonNamed(root, name).props.disabled).toBeUndefined();
  });

  it("keeps every action enabled beside a failed save and retries on request", async () => {
    const onRetrySave = vi.fn(), onRematch = vi.fn();
    const mounted = mount(ResultDialog, {
      result: projected(directorResult("count_out", 1), NAMES), saveState: "failed",
      saveError: "Browser storage is full. Free space in Options → Save Data, then retry.", onRetrySave, onRematch,
    });
    const [alert] = byRole(mounted.root, "alert");
    expect(squash(textOf(alert))).toContain("Browser storage is full.");
    const retry = buttonNamed(alert, "Retry Saving");
    click(retry);
    click(retry);
    expect(onRetrySave).toHaveBeenCalledTimes(2);
    for (const name of ["Rematch", "Match Setup", "Main Menu"]) {
      expect(buttonNamed(mounted.root, name).props.disabled).toBeUndefined();
    }
    click(buttonNamed(mounted.root, "Rematch"));
    expect(onRematch).toHaveBeenCalledOnce();

    mounted.props.saveState = "saved";
    await Vue.nextTick();
    expect(byRole(mounted.root, "alert")).toEqual([]);
    expect(buttonNames(mounted.root)).toEqual(["Rematch", "Match Setup", "Main Menu"]);
    expect(byRole(mounted.root, "status").map(node => squash(textOf(node)))).toEqual([SAVE_MESSAGES.saved]);
  });

  it("explains a temporary-session save", () => {
    const { root } = mount(ResultDialog, { result: projected(directorResult("pinfall", 0), NAMES), saveState: "temporary" });
    expect(byRole(root, "status").map(node => squash(textOf(node))))
      .toEqual(["Saved for this temporary session — download a backup from Save Data to keep your progress."]);
  });

  it("notes that spectated CPU vs. CPU matches are not recorded", () => {
    const { root } = mount(ResultDialog, { result: projected(directorResult("ko", 0), NAMES), saveState: "skipped" });
    expect(squash(textOf(root))).toContain("Spectated CPU vs. CPU matches are not recorded in Exhibition stats.");
    expect(byRole(root, "alert")).toEqual([]);
    expect(buttonNames(root)).toEqual(["Rematch", "Match Setup", "Main Menu"]);
  });
});

describe("ProductionMatchPause", () => {
  const presentation = Object.freeze({ camera: "default", sfx: true, bgm: true });
  const DEV_TERMS = /Dev Outputs|Opponent Control|HUD|Overlay|Skeleton|Hit bounds|Focus lines|Floor walls|Reset match|Orbit|Diagnostic|seed|clip/i;

  it("offers every player control without <select> elements and nothing from the development tool", async () => {
    const { root, warnings } = mount(PauseDialog, { presentation, slots: [] });
    expect(heading(root)).toBe("Match paused");
    expect(findAll(root, node => node.type === "select")).toEqual([]);
    expect(buttonNames(root)).toEqual([
      "Resume", "Restart", "Sound Effects On", "Background Music On", "Camera Angle Default", "Exit to Setup", "Exit to Main Menu",
    ]);
    expect(CAMERA_CHOICES.map(choice => choice.label)).toEqual(["Default", "Stage Wide", "High Angle"]);
    expect(buttonNamed(root, "Resume").props.disabled).toBe(false);
    expect(squash(textOf(root))).not.toMatch(DEV_TERMS);
    expect(byRole(root, "alert")).toEqual([]);
    expect(warnings).toEqual([]);

    // Opening Camera Angle enters a match-dialog sub-view instead of a <select>.
    click(buttonNamed(root, "Camera Angle Default"));
    await Vue.nextTick();
    expect(heading(root)).toBe("Camera Angle");
    expect(findAll(root, node => node.type === "select")).toEqual([]);
    expect(buttonNames(root)).toEqual(["Default", "Stage Wide", "High Angle", "Back"]);
    expect(buttonNamed(root, "Default").props["aria-pressed"]).toBe(true);
    click(buttonNamed(root, "Back"));
    await Vue.nextTick();
    expect(heading(root)).toBe("Match paused");
  });

  it("emits each action, opens hud-dialog for audio toggles, and selects camera in match-dialog", async () => {
    const handlers = {
      onResume: vi.fn(), onRestart: vi.fn(), onSetup: vi.fn(), "onMain-menu": vi.fn(),
      "onOpen-audio": vi.fn(), onCamera: vi.fn(), onSubview: vi.fn(),
    };
    const { root } = mount(PauseDialog, { presentation: { camera: "highAngle", sfx: true, bgm: false }, slots: [], ...handlers });
    click(buttonNamed(root, "Resume"));
    click(buttonNamed(root, "Restart"));
    click(buttonNamed(root, "Sound Effects On"));
    click(buttonNamed(root, "Background Music Off"));
    click(buttonNamed(root, "Exit to Setup"));
    click(buttonNamed(root, "Exit to Main Menu"));
    expect(buttonNamed(root, "Sound Effects On").props["aria-pressed"]).toBe(true);
    expect(buttonNamed(root, "Background Music Off").props["aria-pressed"]).toBe(false);

    click(buttonNamed(root, "Camera Angle High Angle"));
    await Vue.nextTick();
    expect(heading(root)).toBe("Camera Angle");
    expect(buttonNamed(root, "High Angle").props["aria-pressed"]).toBe(true);
    click(buttonNamed(root, "Stage Wide"));
    await Vue.nextTick();
    expect(heading(root)).toBe("Match paused");

    expect(handlers.onResume).toHaveBeenCalledOnce();
    expect(handlers.onRestart).toHaveBeenCalledOnce();
    expect(handlers.onSetup).toHaveBeenCalledOnce();
    expect(handlers["onMain-menu"]).toHaveBeenCalledOnce();
    expect(handlers["onOpen-audio"].mock.calls).toEqual([["sfx"], ["bgm"]]);
    expect(handlers.onCamera.mock.calls).toEqual([["stageWide"]]);
    expect(handlers.onSubview.mock.calls).toEqual([["camera"], ["main"]]);
  });

  it("identifies disconnected slots, disables Resume and offers rejoin devices via match-dialog without <select>", async () => {
    const onAssign = vi.fn();
    const slots = [{
      slot: 1, status: "Disconnected · Mock Pad", value: "disconnected",
      options: [
        { value: "unassigned", label: "Unassigned" },
        { value: "disconnected", label: "Disconnected · Mock Pad", disabled: true },
        { value: "9", label: "Rejoin · Mock Pad" },
      ],
    }];
    const { root } = mount(PauseDialog, { presentation, slots, notice: "", onAssign });
    expect(heading(root)).toBe("Controller disconnected");
    expect(findAll(root, node => node.type === "select")).toEqual([]);
    const [alert] = byRole(root, "alert");
    expect(squash(textOf(alert))).toMatch(/^P2 is disconnected\..*release and center every stick and button, then choose Resume\.$/);
    expect(byRole(root, "status").map(node => squash(textOf(node)))).toEqual(["P2 · Disconnected · Mock Pad"]);
    const resume = buttonNamed(root, "Resume");
    expect(resume.props.disabled).toBe(true);
    expect(resume.props["aria-disabled"]).toBe("true");
    // Every other control stays available so P1 can still exit or restart.
    for (const name of ["Restart", "Exit to Setup", "Exit to Main Menu"]) expect(buttonNamed(root, name).props.disabled).toBeUndefined();
    expect(squash(textOf(root))).not.toMatch(DEV_TERMS);

    click(buttonNamed(root, "P2 Device Disconnected · Mock Pad"));
    await Vue.nextTick();
    expect(heading(root)).toBe("P2 Device");
    expect(findAll(root, node => node.type === "select")).toEqual([]);
    expect(buttonNamed(root, "Disconnected · Mock Pad").props.disabled).toBe(true);
    expect(buttonNamed(root, "Rejoin · Mock Pad").props.disabled).toBeUndefined();
    click(buttonNamed(root, "Rejoin · Mock Pad"));
    await Vue.nextTick();
    expect(onAssign).toHaveBeenCalledWith(1, "9");
    expect(heading(root)).toBe("Controller disconnected");
  });

  it("lists both slots when both humans disconnect", () => {
    const slot = (index: 0 | 1) => ({ slot: index, status: "Disconnected · Pad", value: "disconnected", options: [] });
    const { root } = mount(PauseDialog, { presentation, slots: [slot(0), slot(1)], notice: "That device is unavailable." });
    expect(squash(textOf(byRole(root, "alert")[0]))).toMatch(/^P1 and P2 are disconnected\./);
    expect(byRole(root, "status").map(node => squash(textOf(node))))
      .toEqual(["P1 · Disconnected · Pad", "P2 · Disconnected · Pad", "That device is unavailable."]);
  });
});

describe("S5-alpha commit requests", () => {
  it("builds the exact request from a committed result with arena ID, snapshots and the raw Director result", () => {
    const launch = resolvedLaunch();
    const result = directorResult("pinfall", 0);
    const request = buildMatchCommitRequest(launch, commitEvent(launch, result), "2026-11-28T12:00:00.000Z");
    expect(request).toEqual({
      saveId: SAVE_ID, runId: RUN_ID, mode: "exhibition_singles", completedAt: "2026-11-28T12:00:00.000Z",
      arenaId: "raw", arenaDisplayName: "RAW is WAR",
      participants: [
        { slot: 0, wrestlerId: "steve-austin", wrestlerSource: "bundled", displayName: "STEVE AUSTIN", control: "human", cpuDifficulty: null },
        { slot: 1, wrestlerId: "aki-man", wrestlerSource: "bundled", displayName: "AKI MAN", control: "cpu", cpuDifficulty: "normal" },
      ],
      rules: { pinfall: true, submission: true, countOut: { enabled: true, limit: 10 }, ko: false, timeLimitMinutes: null, ropeBreak: true },
      result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 2400, elapsedActiveTicks: 2345 },
      phase: "ending", halt: null,
    });
    expect(request!.arenaId).not.toBe(launch.arenaKey);
    expect(Object.keys(request!.result).sort()).toEqual(["drawReason", "elapsedActiveTicks", "kind", "loser", "tick", "winner"]);
    expect(() => validateMatchCompletionRequest(structuredClone(request))).not.toThrow();
    expect(matchCommitEligible(request)).toBe(true);
  });

  it("records a custom arena by its arena ID and display-name snapshot", () => {
    const custom: ArenaData = { ...structuredClone(bundledArenaById("mondaynitro")!), id: "my_nitro", displayName: "My Nitro" };
    const launch = resolvedLaunch(draft => {
      draft.arena = { kind: "custom", saveId: SAVE_ID, arenaId: "my_nitro" };
      draft.rules.timeLimitMinutes = 10;
    }, [custom]);
    const draw = directorResult("time_limit", null, "time_limit");
    const request = buildMatchCommitRequest(launch, commitEvent(launch, draw), "2026-11-28T12:00:00.000Z");
    expect(launch.arenaKey).toBe(`custom:${SAVE_ID}:my_nitro`);
    expect(request).toMatchObject({ arenaId: "my_nitro", arenaDisplayName: "My Nitro", saveId: SAVE_ID, rules: { timeLimitMinutes: 10 } });
    expect(matchCommitEligible(request)).toBe(true);
    // The Director's rules decide eligibility: a time-limit draw under unlimited rules is never recorded.
    const unlimited = resolvedLaunch(draft => { draft.arena = { kind: "custom", saveId: SAVE_ID, arenaId: "my_nitro" }; }, [custom]);
    expect(matchCommitEligible(buildMatchCommitRequest(unlimited, commitEvent(unlimited, draw), "2026-11-28T12:00:00.000Z"))).toBe(false);
  });

  it("excludes CPU vs. CPU watch matches (SAVE-D6) and keeps human matches eligible", () => {
    const watch = resolvedLaunch(draft => { draft.participants[0].control = "cpu"; draft.participants[0].difficulty = "hard"; });
    const watchRequest = buildMatchCommitRequest(watch, commitEvent(watch, directorResult("ko", 1)), "2026-11-28T12:00:00.000Z");
    expect(watchRequest!.participants.map(row => [row.control, row.cpuDifficulty])).toEqual([["cpu", "hard"], ["cpu", "normal"]]);
    expect(matchCommitEligible(watchRequest)).toBe(false);

    const versus = resolvedLaunch(draft => { draft.participants[1].control = "human"; draft.participants[1].wrestlerId = "steve-austin"; });
    const versusRequest = buildMatchCommitRequest(versus, commitEvent(versus, directorResult("submission", 1)), "2026-11-28T12:00:00.000Z");
    expect(versusRequest!.participants.map(row => [row.wrestlerId, row.control, row.cpuDifficulty]))
      .toEqual([["steve-austin", "human", null], ["steve-austin", "human", null]]);
    expect(matchCommitEligible(versusRequest)).toBe(true);
    expect(matchCommitEligible(null)).toBe(false);
  });

  it("returns no request without an originating save or for another launch's result", () => {
    const launch = resolvedLaunch();
    const event = commitEvent(launch, directorResult("pinfall", 0));
    expect(buildMatchCommitRequest(launch, { ...event, originSaveId: null }, "2026-11-28T12:00:00.000Z")).toBeNull();
    expect(buildMatchCommitRequest(launch, { ...event, arenaKey: "bundled:royalrumble" }, "2026-11-28T12:00:00.000Z")).toBeNull();
  });

  it("retries the exact request without double counting", () => {
    const launch = resolvedLaunch();
    const request = buildMatchCommitRequest(launch, commitEvent(launch, directorResult("count_out", 0)), "2026-11-28T12:00:00.000Z")!;
    const first = applyMatchResult(emptyProgress(), request);
    expect(first).toMatchObject({ applied: true, duplicate: false });
    const retry = applyMatchResult(first.progress, request);
    expect(retry).toMatchObject({ applied: false, duplicate: true });
    expect(retry.progress.exhibition.summary.totalMatches).toBe(1);
    expect(retry.progress.exhibition.recentMatches.map(record => record.runId)).toEqual([RUN_ID]);
    // A Rematch is a new run and counts separately.
    const rematchId = "55555555-5555-4555-8555-555555555555";
    const rematch = buildMatchCommitRequest(launch, commitEvent(launch, directorResult("pinfall", 1), rematchId), "2026-11-28T12:05:00.000Z")!;
    expect(applyMatchResult(retry.progress, rematch).progress.exhibition.summary.totalMatches).toBe(2);
  });
});

describe("Sanitized player-facing failures", () => {
  it("passes the session's own recovery copy through unchanged", () => {
    const cases: [MatchRecovery, string][] = [
      [{ kind: "unavailable", title: "Match unavailable", message: "The match could not be loaded.", canRematch: true }, "The match could not be loaded."],
      [{ kind: "unavailable", title: "Match unavailable", message: "Choose an available arena in Match Setup.", canRematch: false }, "Choose an available arena in Match Setup."],
      [{ kind: "interrupted", title: "Match interrupted", message: "The match could not continue.", canRematch: true }, "The match could not continue."],
    ];
    for (const [recovery, message] of cases) {
      expect(recoveryView(recovery)).toEqual({ title: recovery.title, message, canRematch: recovery.canRematch });
    }
  });

  it.each([
    "assets/characters/models/edge.glb: HTTP 404",
    "Animation file 11905 (data/animations/nm/11905.json): network error",
    "TypeError: Cannot read properties of undefined (reading 'pose')\n    at render (MatchArenaScene.ts:12:3)",
    "Failed to fetch blob:http://localhost/abc",
    "user-image:" + "c".repeat(64) + " is missing",
    "P2 state 49 clip 12168 has no placement",
    "{\"kind\":\"gap\",\"file\":12345}",
  ])("replaces leaking detail with generic copy: %s", text => {
    expect(sanitizePlayerMessage(text, "The match could not continue.")).toBe("The match could not continue.");
    expect(recoveryView({ kind: "interrupted", title: "Match interrupted", message: text, canRematch: true }).message)
      .toBe("The match could not continue.");
    expect(recoveryView({ kind: "unavailable", title: "Match unavailable", message: text, canRematch: false }).message)
      .toBe("The match could not be loaded.");
  });

  it("maps save failures to actionable copy without storage internals", () => {
    const quota = Object.assign(new Error("Transaction failed: QuotaExceededError on store saves"), { name: "QuotaExceededError" });
    expect(saveFailureMessage(quota)).toBe("Browser storage is full. Free space in Options → Save Data, then retry.");
    expect(saveFailureMessage(new Error("Not enough browser storage for these images. Free space or delete unused images, then retry.")))
      .toBe("Browser storage is full. Free space in Options → Save Data, then retry.");
    expect(saveFailureMessage(new Error("The save selected for this match no longer exists.")))
      .toBe("The save selected for this match no longer exists. Your other saves are unchanged.");
    expect(saveFailureMessage(new Error("Local storage changed or closed. Reload to reconnect.")))
      .toBe("Local storage closed during the match. Retry, or download a backup from Save Data.");
    const generic = saveFailureMessage(new Error("Match commit request.arenaId: invalid arena identifier. at validate (progress.ts:12)"));
    expect(generic).toBe("The match result could not be saved. Retry, or download a backup from Save Data.");
    expect(saveFailureMessage("boom")).toBe(generic);
    for (const message of [generic, saveFailureMessage(quota)]) expect(message).not.toMatch(/\.ts|arenaId|Quota|Error/);
  });
});
