import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Match } from "../../src/game/combat/Match";
import type { PoseQuaternion } from "../../src/game/combat/animation";
import { wallPush, wallSphere } from "../../src/game/combat/collision";
import { angleDifference, type Vec3, type Wall } from "../../src/game/combat/geometry";
import type { CombatDebugScene } from "../../src/renderer/CombatDebugScene";
import type { ModelSwap } from "../../src/ui/combat/matchBootstrap";
import type { StrikePreview } from "../../src/ui/combat/strikePreview";

type Readback = NonNullable<ReturnType<CombatDebugScene["developmentReadback"]>>;
interface ModelStateReadback {
  requested: string[];
  committed: string[];
  pending: boolean[];
  swaps: ModelSwap[];
  runSwaps: ModelSwap[];
  radii: (readonly number[] | null)[];
  counts: { reads: number; decodes: number } | null;
}
interface Sandbox extends HTMLElement {
  __vueParentComponent: {
    setupState: { match: Match; strikePreview: StrikePreview; refresh: () => void };
    exposed: {
      getCombatRenderer: () => Readback | undefined;
      getModelState: () => ModelStateReadback;
    };
  };
}

const canvas = (page: Page) => page.getByLabel("Ring and animated wrestler skeletons");
const sandbox = (page: Page) => page.locator("main.sandbox");
const stepButton = (page: Page) => page.getByRole("button", { name: "Step one update", exact: true });
const slotModel = (page: Page, index: number) => page.getByRole("combobox", { name: `P${index + 1} model`, exact: true });
const modelPath = (name: string) => `assets/characters/models/${name}.glb`;
const animationCatalog: typeof import("../../data/animations/animations.json") = JSON.parse(
  readFileSync(new URL("../../data/animations/animations.json", import.meta.url), "utf8"),
);
const parents = animationCatalog.skeleton.map(({ parent }) =>
  parent === null ? -1 : animationCatalog.skeleton.findIndex(({ node }) => node === parent));

function inspect(page: Page, bounds = false) {
  return sandbox(page).evaluate((element, includeBounds) =>
    (element as Sandbox).__vueParentComponent.exposed.getCombatRenderer()?.inspect(includeBounds) ?? [], bounds);
}

function modelState(page: Page) {
  return sandbox(page).evaluate(element => (element as Sandbox).__vueParentComponent.exposed.getModelState());
}

async function ready(page: Page) {
  await expect.poll(async () => (await modelState(page)).pending).toEqual([false, false, false, false]);
  await expect.poll(async () => (await inspect(page)).map(slot => slot.status)).toEqual(Array(4).fill("ready"));
  await sandbox(page).evaluate(element => (element as Sandbox).__vueParentComponent.exposed.getCombatRenderer()!.whenReadyAsync());
}

async function start(page: Page) {
  await page.goto("/?combat=1");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Load strike preview", exact: true }).click();
  await expect(canvas(page)).toBeVisible();
  await ready(page);
}

async function step(page: Page, count = 1) {
  await expect(stepButton(page)).toBeEnabled();
  await stepButton(page).evaluate((element, updates) => {
    for (let i = 0; i < updates; i++) (element as HTMLButtonElement).click();
  }, count);
}

async function hold(page: Page, key: string, count = 1) {
  await page.keyboard.down(key);
  try { await step(page, count); }
  finally { await page.keyboard.up(key); }
}

async function tap(page: Page, key: string) {
  await page.keyboard.press(key);
  await step(page);
}

async function control(page: Page, player: number) {
  await page.getByRole("region", { name: "Wrestlers" }).locator("article").nth(player).locator(".player-heading button").click();
}

function states(page: Page) {
  return sandbox(page).evaluate(element => (element as Sandbox).__vueParentComponent.setupState.match.wrestlers.map(w => ({
    state: w.state, file: w.body!.animation!.clip.file, frame: w.frame, y: w.body!.position.y, location: w.body!.loc.bits,
  })));
}

/** Compare the rendered bones to the independent simulation FK at both committed endpoints. */
async function checkAlignment(page: Page, label: string, snapSlots: number[] = [], endpointTolerance = .002) {
  const result = await sandbox(page).evaluate((element, jointParents) => {
    const { setupState: { match }, exposed } = (element as Sandbox).__vueParentComponent;
    const renderer = exposed.getCombatRenderer()!;
    const body = match.wrestlers.map(w => w.body!);
    renderer.render(-1);
    const before = renderer.inspect();
    renderer.render(.5);
    const halfway = renderer.inspect();
    renderer.render(2);
    const after = renderer.inspect();
    let endpointError = 0, lengthError = 0, rendered = 0;
    const snapMovement = [];
    for (const { index } of after) {
      const previous = body[index].previousPose, current = body[index].pose;
      const [a, mid, b] = [before[index].joints, halfway[index].joints, after[index].joints];
      if (after[index].status === "ready" && a.length === 19 && mid.length === 19 && b.length === 19) rendered++;
      snapMovement.push(Math.hypot(...a[0].map((v, axis) => v - b[0][axis])));
      for (let joint = 0; joint < b.length; joint++) {
        for (const [point, expected] of [[a[joint], previous[joint]], [b[joint], current[joint]]] as const) {
          endpointError = Math.max(endpointError, Math.hypot(point[0] - expected.x / 100, point[1] - expected.y / 100, point[2] - expected.z / 100));
        }
        const parent = jointParents[joint];
        if (parent < 0) continue;
        const old = body[index].previousPoseChannels!.translations[joint], next = body[index].poseChannels!.translations[joint];
        const expectedLength = Math.hypot((old.x + next.x) / 2, (old.y + next.y) / 2, (old.z + next.z) / 2);
        const measuredLength = Math.hypot(...mid[joint].map((v, axis) => v - mid[parent][axis]));
        lengthError = Math.max(lengthError, Math.abs(measuredLength - expectedLength));
      }
    }
    return { endpointError, lengthError, rendered, snapMovement };
  }, parents);
  expect(result.rendered, label).toBe(4);
  expect(result.endpointError, label).toBeLessThanOrEqual(endpointTolerance);
  expect(result.lengthError, label).toBeLessThan(2e-6);
  for (const index of snapSlots) expect(result.snapMovement[index], label).toBeLessThan(1e-6);
  console.info(`${label}: endpoint ${result.endpointError.toExponential(3)} m, midpoint bone length ${result.lengthError.toExponential(3)} m`);
  return result.endpointError;
}

test("four independent Austin rigs render from one GLB request", async ({ page }) => {
  const requests: string[] = [], errors: string[] = [];
  page.on("request", request => {
    if (request.resourceType() !== "script" && new URL(request.url()).pathname === "/" + modelPath("steve_austin")) requests.push(request.url());
  });
  page.on("pageerror", error => errors.push(error.message));
  await start(page);
  const rigs = await inspect(page, true);
  expect(rigs).toHaveLength(4);
  expect(new Set(rigs.map(rig => rig.skeletonId)).size).toBe(4);
  expect(new Set(rigs.flatMap(rig => rig.jointIds)).size).toBe(76);
  expect(new Set(rigs.flatMap(rig => rig.primitiveIds)).size).toBe(52);
  for (const [index, rig] of rigs.entries()) {
    expect(rig.path).toBe(modelPath("steve_austin"));
    expect(rig.joints).toHaveLength(19);
    expect(rig.animationGroupCount).toBe(0);
    expect(rig.activePrimitives).toBe(13);
    expect(rig.overlays).toEqual({ skeleton: false, hitBounds: false, focus: true });
    expect(rig.hitRadii?.[0]).toBeCloseTo(41.6, 4);
    expect(rig.hitRadii?.[3]).toBeCloseTo(5, 4);
    expect(rig.hitRadii?.[4]).toBeCloseTo(17.25, 4);
    expect(rig.bounds).toHaveLength(13);
    for (const { min, max } of rig.bounds!) {
      expect(min.every((value, axis) => Number.isFinite(value) && value <= max[axis])).toBe(true);
    }
    await expect(page.locator(".ring-badge").filter({ hasText: `P${index + 1}` })).toBeVisible();
    await expect(slotModel(page, index)).toHaveValue(modelPath("steve_austin"));
  }
  expect(await slotModel(page, 0).locator("option").count()).toBe(23);
  expect(requests).toHaveLength(1);
  expect((await modelState(page)).counts).toEqual({ reads: 1, decodes: 1 });
  const hitBounds = page.getByRole("checkbox", { name: "Hit bounds", exact: true });
  await hitBounds.check();
  await expect.poll(async () => (await inspect(page)).every(slot => slot.hitCircles?.length === 19)).toBe(true);
  for (const slot of await inspect(page)) {
    expect(slot.hitCircles![0]).toBeCloseTo(0.416, 4);
    expect(slot.hitCircles![3]).toBeCloseTo(0.05, 4);
    expect(slot.hitCircles![4]).toBeCloseTo(0.1725, 4);
  }
  await hitBounds.uncheck();
  await expect(page.getByRole("checkbox", { name: "Debug skeleton" })).not.toBeChecked();
  const pixels = await sandbox(page).evaluate(element => {
    const renderer = (element as Sandbox).__vueParentComponent.exposed.getCombatRenderer()!;
    renderer.render(1);
    return renderer.characterPixels();
  });
  expect(pixels).toBeGreaterThan(0);
  expect(await canvas(page).evaluate(element => (element as HTMLCanvasElement).getContext("webgl2")!.getError())).toBe(0);
  expect(errors).toEqual([]);
  await checkAlignment(page, "standing", [0, 1, 2, 3]);
});

test("model selection hot-swaps and reuses cached GLBs without a match reset", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => {
    if (request.resourceType() !== "script" && new URL(request.url()).pathname === "/" + modelPath("aki_man")) requests.push(request.url());
  });
  await start(page);
  await page.getByRole("checkbox", { name: "Hit bounds", exact: true }).check();
  await step(page, 7);
  await expect.poll(async () => (await inspect(page)).every(slot => slot.hitCircles?.length === 19)).toBe(true);
  const before = await inspect(page);
  expect(before[0].hitCircles![4]).toBeCloseTo(0.1725, 4);
  await slotModel(page, 0).selectOption(modelPath("aki_man"));
  await ready(page);
  await expect.poll(async () => (await inspect(page))[0].hitCircles?.[4] ?? 0).toBeCloseTo(0.1875, 4);
  const after = await inspect(page, true);
  expect(after[0]).toMatchObject({ path: modelPath("aki_man"), animationGroupCount: 0, activePrimitives: 21 });
  expect(after[0].joints).toHaveLength(19);
  expect(after[0].skeletonId).not.toBe(before[0].skeletonId);
  expect(after[0].hitCircles![4]).toBeCloseTo(0.1875, 4);
  for (const index of [1, 2, 3]) {
    expect(after[index].skeletonId).toBe(before[index].skeletonId);
    expect(after[index].hitCircles![4]).toBeCloseTo(0.1725, 4);
  }
  await expect(page.locator(".tick strong")).toHaveText("7");
  await expect(page.getByText("P1 hit radii · Aki Man · normalized 0.01 m/unit", { exact: true })).toBeVisible();
  expect((await modelState(page)).runSwaps).toEqual([{ slot: 0, path: modelPath("aki_man"), tick: 7 }]);
  await checkAlignment(page, "rebuilt AKI Man");

  // Same-path reuse in another slot requires no extra fetch or numeric decode.
  const countsAfterAki = (await modelState(page)).counts;
  await slotModel(page, 1).selectOption(modelPath("aki_man"));
  await ready(page);
  expect(requests).toHaveLength(1);
  expect((await modelState(page)).counts).toEqual(countsAfterAki);
  const shared = await inspect(page);
  expect(shared[1].skeletonId).not.toBe(shared[0].skeletonId);
  expect(shared[1].hitCircles![4]).toBeCloseTo(0.1875, 4);

  // Starting a swap during live play pauses at the completed tick, gates controls and stays paused after commit.
  const chyna = modelPath("chyna");
  let releaseChyna!: () => void;
  const holdChyna = new Promise<void>(resolve => { releaseChyna = resolve; });
  let chynaRequested = false;
  let chynaContinued!: () => void;
  const chynaDone = new Promise<void>(resolve => { chynaContinued = resolve; });
  await page.route(`**/${chyna}`, async route => {
    chynaRequested = true;
    await holdChyna;
    await route.continue();
    chynaContinued();
  });
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect.poll(async () => Number(await page.locator(".tick strong").textContent())).toBeGreaterThan(7);
  await slotModel(page, 3).selectOption(chyna);
  await expect.poll(() => chynaRequested).toBe(true);
  const pausedTick = Number(await page.locator(".tick strong").textContent());
  await expect(stepButton(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeDisabled();
  await expect(page.getByText(`Preparing the selected model · paused at tick ${pausedTick}.`, { exact: true })).toBeVisible();
  await page.waitForTimeout(150);
  expect(Number(await page.locator(".tick strong").textContent())).toBe(pausedTick);
  releaseChyna();
  await chynaDone;
  await page.unroute(`**/${chyna}`);
  await ready(page);
  expect(Number(await page.locator(".tick strong").textContent())).toBe(pausedTick);
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeEnabled();
  await expect(stepButton(page)).toBeEnabled();
  expect((await modelState(page)).runSwaps.at(-1)).toEqual({ slot: 3, path: chyna, tick: pausedTick });
  await expect.poll(async () => (await inspect(page))[3].hitCircles?.[0] ?? 0).toBeCloseTo(0.325, 4);

  const beforeReset = await inspect(page);
  const countsBeforeReset = (await modelState(page)).counts;
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator(".tick strong")).toHaveText("0");
  expect((await modelState(page)).runSwaps).toEqual([]);
  expect((await modelState(page)).committed).toEqual([
    modelPath("aki_man"), modelPath("aki_man"), modelPath("steve_austin"), chyna,
  ]);
  expect((await modelState(page)).counts).toEqual(countsBeforeReset);
  expect((await inspect(page)).map(slot => slot.skeletonId)).toEqual(beforeReset.map(slot => slot.skeletonId));
  await checkAlignment(page, "reset", [0, 1, 2, 3]);
});

test("overlay toggles and a failed model request fall back per player and allow retry", async ({ page }) => {
  await start(page);
  for (const [label, kind, initial] of [
    ["Debug skeleton", "skeleton", false], ["Hit bounds", "hitBounds", false], ["Focus lines", "focus", true],
  ] as const) {
    const checkbox = page.getByRole("checkbox", { name: label, exact: true });
    await expect(checkbox).toBeChecked({ checked: initial });
    await checkbox.setChecked(!initial);
    await expect.poll(async () => (await inspect(page)).every(slot => slot.overlays[kind] === !initial)).toBe(true);
    await checkbox.setChecked(initial);
  }

  // Rapid P1 choice race: a late-finishing superseded request must never overwrite the later selection.
  const slowModel = modelPath("al_snow");
  const winnerModel = modelPath("edge");
  let releaseSlow!: () => void;
  const holdSlow = new Promise<void>(resolve => { releaseSlow = resolve; });
  let slowRequested = false;
  let slowContinued!: () => void;
  const slowDone = new Promise<void>(resolve => { slowContinued = resolve; });
  await page.route(`**/${slowModel}`, async route => {
    slowRequested = true;
    await holdSlow;
    await route.continue();
    slowContinued();
  });
  await slotModel(page, 0).selectOption(slowModel);
  await expect.poll(() => slowRequested).toBe(true);
  await slotModel(page, 0).selectOption(winnerModel);
  await ready(page);
  releaseSlow();
  await slowDone;
  await page.unroute(`**/${slowModel}`);
  await page.waitForTimeout(150);
  const afterRace = await modelState(page);
  expect(afterRace.committed[0]).toBe(winnerModel);
  expect(afterRace.radii[0]?.[1]).toBeCloseTo(22.5, 4);
  expect((await inspect(page))[0].path).toBe(winnerModel);

  // Failed P3 request keeps previous Austin collision geometry and draws its hit circles on the skeleton fallback.
  await page.getByRole("checkbox", { name: "Hit bounds", exact: true }).check();
  const model = modelPath("chris_jericho");
  await page.route(`**/${model}`, route => route.abort("failed"));
  await slotModel(page, 2).selectOption(model);
  await expect(page.getByText("Model unavailable · showing skeleton", { exact: true })).toBeVisible();
  await expect.poll(async () => (await inspect(page)).map(slot => [slot.status, slot.overlays.skeleton, slot.overlays.hitBounds])).toEqual([
    ["ready", false, true], ["ready", false, true], ["error", true, true], ["ready", false, true],
  ]);
  const failedState = await modelState(page);
  expect(failedState.requested[2]).toBe(model);
  expect(failedState.committed[2]).toBe(modelPath("steve_austin"));
  expect(failedState.radii[2]?.[4]).toBeCloseTo(17.25, 4);
  expect((await inspect(page))[2].hitCircles![4]).toBeCloseTo(0.1725, 4);
  await expect(page.getByText("P3 hit radii · Steve Austin · normalized 0.01 m/unit", { exact: true })).toBeVisible();
  await step(page, 5);
  await expect(page.locator(".tick strong")).toHaveText("5");
  await page.unroute(`**/${model}`);
  await page.getByRole("button", { name: "Retry P3 model" }).click();
  await ready(page);
  await expect.poll(async () => (await inspect(page))[2].hitCircles?.[4] ?? 0).toBeCloseTo(0.1875, 4);
  expect((await modelState(page)).committed[2]).toBe(model);

  await sandbox(page).evaluate(element => {
    const body = (element as Sandbox).__vueParentComponent.setupState.match.wrestlers[2].body!;
    const player = body.animation!;
    body.animation = new (player.constructor as typeof import("../../src/game/combat/animation").AnimationPlayer)(
      { ...player.clip, localChannels: undefined }, player.loop, player.rootMotion,
    );
    body.commitPose();
  });
  await expect(page.getByText("Clip has no rig channels · showing skeleton", { exact: true })).toBeVisible();
  const withoutChannels = await inspect(page);
  expect(withoutChannels[2]).toMatchObject({ activePrimitives: 0, overlays: { skeleton: true, hitBounds: true } });
  expect(withoutChannels[2].hitCircles![4]).toBeCloseTo(0.1875, 4);
  expect(withoutChannels.filter(slot => slot.index !== 2).every(slot => slot.activePrimitives > 0)).toBe(true);
});

test("live model swap changes forced 190 reach at 204 cm as well as overlay radius", async ({ page }) => {
  await start(page);
  await page.getByRole("checkbox", { name: "Hit bounds", exact: true }).check();
  await expect.poll(async () => (await inspect(page)).every(slot => slot.hitCircles?.length === 19)).toBe(true);

  const runForced190 = async () => {
    await sandbox(page).evaluate(element => {
      const { match, strikePreview, refresh } = (element as Sandbox).__vueParentComponent.setupState;
      const [rock, austin, taker, kane] = match.wrestlers;
      Object.assign(rock.body!.position, { x: 0, y: 90, z: -206 });
      rock.body!.yaw = 0;
      rock.body!.focus = austin;
      Object.assign(austin.body!.position, { x: 0, y: 90, z: -2 });
      austin.body!.yaw = 180;
      austin.body!.focus = rock;
      Object.assign(taker.body!.position, { x: -200, y: 90, z: 200 });
      Object.assign(kane.body!.position, { x: 200, y: 90, z: 200 });
      for (const w of match.wrestlers) w.body!.commitPose(true);
      match.rng.draw = () => 999;
      if (!strikePreview.combat.strikes.start(rock, match, 35, 190)) throw new Error("Forced 190 failed to start");
      refresh();
    });
    await step(page, 30);
    return sandbox(page).evaluate(element => {
      const { match, strikePreview } = (element as Sandbox).__vueParentComponent.setupState;
      return {
        dispatches: strikePreview.strikeEffects,
        health: strikePreview.condition.snapshot(match.wrestlers[1]).health,
      };
    });
  };

  expect((await inspect(page))[0].hitCircles![4]).toBeCloseTo(0.1725, 4);
  const asAustin = await runForced190();
  expect(asAustin.dispatches).toBe(1);
  expect(asAustin.health).toBeLessThan(255);

  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await slotModel(page, 0).selectOption(modelPath("aki_man"));
  await ready(page);
  await expect.poll(async () => (await inspect(page))[0].hitCircles?.[4] ?? 0).toBeCloseTo(0.1875, 4);
  expect((await inspect(page))[1].hitCircles![4]).toBeCloseTo(0.1725, 4);
  const asAkiMan = await runForced190();
  expect(asAkiMan).toEqual({ dispatches: 0, health: 255 });
});

async function expectPair(page: Page, leaves: number[], files: number[], frame?: number) {
  const pair = (await states(page)).slice(0, 2);
  expect(pair.map(w => w.state)).toEqual(leaves);
  expect(pair.map(w => w.file)).toEqual(files);
  if (frame !== undefined) expect(pair.map(w => w.frame)).toEqual([frame, frame]);
}

function trackWebGLErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  return async () => {
    const status = await canvas(page).evaluate(element => {
      const context = (element as HTMLCanvasElement).getContext("webgl2");
      return { lost: context?.isContextLost(), error: context?.getError() };
    });
    expect(status).toEqual({ lost: false, error: 0 });
    expect(errors).toEqual([]);
  };
}

function worldPose(page: Page, index: number) {
  return sandbox(page).evaluate((element, player) => {
    const { match, strikePreview } = (element as Sandbox).__vueParentComponent.setupState;
    const w = match.wrestlers[player], body = w.body!;
    return {
      tick: match.tick, frame: w.frame, endCode: w.lastEndCode, posture: w.posture,
      yaw: body.poseYaw, simulationYaw: body.yaw, rotation: body.poseChannels!.pelvisRotation,
      joints: body.pose, targetJoints: body.joints,
      base: { ...body.position }, pairedEffects: strikePreview.pairedEffects, wrenchEffects: strikePreview.wrenchEffects,
    };
  }, index);
}

function rotationDelta(a: PoseQuaternion, b: PoseQuaternion): number {
  const cosine = Math.abs(a.reduce((sum, value, i) => sum + value * b[i], 0)) / (Math.hypot(...a) * Math.hypot(...b));
  return 2 * Math.acos(Math.min(1, cosine)) * 180 / Math.PI;
}

function maxJointStep(a: readonly Vec3[], b: readonly Vec3[]): number {
  return Math.max(...a.map((joint, i) => Math.hypot(joint.x - b[i].x, joint.y - b[i].y, joint.z - b[i].z)));
}

async function checkBlendPelvis(page: Page, index: number, blending: boolean) {
  const result = await sandbox(page).evaluate((element, slot) => {
    const { setupState: { match }, exposed } = (element as Sandbox).__vueParentComponent;
    const renderer = exposed.getCombatRenderer()!;
    renderer.render(.5);
    const rig = renderer.inspect()[slot], body = match.wrestlers[slot].body!;
    const a = body.previousPose[0], b = body.pose[0];
    const [x, y, z] = rig.joints[0];
    return { blending: rig.blending, error: Math.hypot(x - (a.x + b.x) / 200, y - (a.y + b.y) / 200, z - (a.z + b.z) / 200) };
  }, index);
  expect(result.blending).toBe(blending);
  expect(result.error).toBeLessThan(1e-6);
  return result.error;
}

async function startClotheslineCounter(page: Page) {
  await hold(page, "ArrowRight", 21);
  await page.keyboard.down("Escape");
  try {
    await step(page, 7);
    await hold(page, "Enter");
  } finally { await page.keyboard.up("Escape"); }
  await step(page, 14);
  expect((await states(page))[0]).toMatchObject({ file: 15030, frame: 15 });
  await control(page, 1);
  await hold(page, "KeyE", 2);
  await expectPair(page, [101, 100], [15021, 15020]);
  expect((await states(page)).slice(0, 2).map(w => w.frame)).toEqual([0, 1]);
}

test("Form L aligns through walking, yaw wrap and a 0.90 m surface change", async ({ page }) => {
  await start(page);
  await hold(page, "ArrowUp", 12);
  const walking = (await states(page))[0];
  expect(walking).toMatchObject({ state: 1, location: 1 });
  expect(walking.file).toBeGreaterThanOrEqual(11752);
  expect(walking.file).toBeLessThanOrEqual(11757);
  await checkAlignment(page, "walking");
  await sandbox(page).evaluate(element => {
    const body = (element as Sandbox).__vueParentComponent.setupState.match.wrestlers[0].body!;
    body.yaw = 179;
    body.commitPose(true);
    body.yaw = -179;
    body.commitPose();
  });
  await checkAlignment(page, "walking yaw 179° to −179°");

  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.keyboard.down("ArrowUp");
  try {
    await step(page, 30);
    await tap(page, "KeyI");
  } finally { await page.keyboard.up("ArrowUp"); }
  expect((await states(page))[0]).toMatchObject({ state: 110, file: 12109, frame: 0 });
  await step(page, 24);
  expect((await states(page))[0].file).toBe(12110);
  await checkAlignment(page, "ring-exit continuation");
  await step(page, 33);
  const apron = (await states(page))[0];
  expect(apron).toMatchObject({ state: 1, location: 2, y: 90 });
  await checkAlignment(page, "on apron");
  await hold(page, "ArrowRight", 4);
  await step(page);
  await page.keyboard.down("ArrowUp");
  try { await tap(page, "KeyI"); }
  finally { await page.keyboard.up("ArrowUp"); }
  expect((await states(page))[0]).toMatchObject({ state: 110, file: 12128 });
  await step(page, 13);
  await checkAlignment(page, "descending to floor");
  await step(page, 13);
  const floor = (await states(page))[0];
  expect(floor.location).toBe(4);
  expect((apron.y - floor.y) / 100).toBe(.90);
  await checkAlignment(page, "on floor");
});

test("Form L aligns at the 15020/15021 counter snap and through the 15022/15023 hold", async ({ page }) => {
  await start(page);
  // Translate the reviewed approach into open mat space so the hold advances before a rope break.
  await sandbox(page).evaluate(element => {
    const { match } = (element as Sandbox).__vueParentComponent.setupState;
    for (const wrestler of match.wrestlers.slice(0, 2)) {
      wrestler.body!.position.z -= 100;
      wrestler.body!.commitPose(true);
    }
  });
  await startClotheslineCounter(page);
  await checkAlignment(page, "reviewed strike counter snap", [0]);
  await step(page, 14);
  await expectPair(page, [101, 100], [15021, 15020]);
  await checkAlignment(page, "reviewed strike counter mid-move");
  await step(page, 20);
  await expectPair(page, [73, 72], [15023, 15022], 0);
  await checkAlignment(page, "reviewed strike hold frame zero", [0, 1]);
  await step(page);
  await expectPair(page, [73, 72], [15023, 15022], 1);
  await checkAlignment(page, "reviewed strike hold advance");
});

test("T5 shares near-rope counter translation and breaks prone on the next WebGL update", async ({ page }, info) => {
  const checkErrors = trackWebGLErrors(page);
  await start(page);
  await startClotheslineCounter(page);
  expect((await worldPose(page, 0)).tick).toBe(45);
  await checkAlignment(page, "T5 near-rope counter snap", [0]);

  const { corrections, seam, frames } = await stepButton(page).evaluate(element => {
    const button = element as HTMLButtonElement;
    const root = button.closest("main.sandbox") as Sandbox;
    const { match, strikePreview } = root.__vueParentComponent.setupState;
    const pair = [match.wrestlers[1], match.wrestlers[0]];
    const bodies = pair.map(wrestler => wrestler.body!);
    const corrections = [];
    for (let tick = 46; tick <= 78; tick++) {
      const authored = bodies.map(body => {
        const player = body.animation!;
        const from = player.sample(player.frame)[0], to = player.sample(player.frame + 1)[0];
        const sin = Math.sin(body.yaw * Math.PI / 180), cos = Math.cos(body.yaw * Math.PI / 180);
        return {
          x: body.position.x + (to.x - from.x) * cos + (to.z - from.z) * sin,
          z: body.position.z + (to.z - from.z) * cos - (to.x - from.x) * sin,
        };
      });
      button.click();
      corrections.push(bodies.map((body, i) => ({
        x: body.position.x - authored[i].x, z: body.position.z - authored[i].z,
      })));
    }
    // The hold publishes a snapped pose. Capture the final counter samples at the commit boundary.
    const mat = strikePreview.mat, prepare = mat.prepareHold;
    const seam: { before: readonly Vec3[]; after: readonly Vec3[] }[] = [];
    let frames: number[] = [];
    mat.prepareHold = (...args) => {
      const begin = prepare.apply(mat, args);
      return begin && (() => {
        frames = pair.map(w => w.frame);
        const before = bodies.map(body => body.joints);
        begin();
        bodies.forEach((body, i) => seam.push({ before: before[i], after: body.joints }));
      });
    };
    try { button.click(); }
    finally { mat.prepareHold = prepare; }
    return { corrections, seam, frames };
  });
  for (const [actor, receiver] of corrections) {
    expect(actor.x).toBeCloseTo(receiver.x, 7);
    expect(actor.z).toBeCloseTo(receiver.z, 7);
  }
  expect(corrections.filter(([actor]) => Math.hypot(actor.x, actor.z) > .001).length).toBeGreaterThan(1);
  expect(frames).toEqual([34, 34]);
  const jumps = seam.map(({ before, after }) => maxJointStep(before, after));
  expect(jumps).toHaveLength(2);
  expect(jumps[0]).toBeCloseTo(7.17, 2);
  expect(jumps[1]).toBeCloseTo(2.94, 2);
  await expectPair(page, [73, 72], [15023, 15022], 0);
  const rock = await worldPose(page, 0), austin = await worldPose(page, 1);
  expect(rock.tick).toBe(79);
  expect(austin.base.x).toBeCloseTo(69.35645, 4);
  expect(austin.base.z).toBeCloseTo(110.77122, 4);
  expect(rock.base.x).toBeCloseTo(106.15588, 4);
  expect(rock.base.z).toBeCloseTo(160.31719, 4);
  const walls = await page.evaluate(async (path): Promise<Wall[]> =>
    (await import(path)).ringGeometry.walls, "/src/data/combat/movement.ts");
  const contacts = walls.filter(wall => wallPush(wallSphere(rock.base, rock.joints, 0), wall)).map(wall => wall.id);
  expect(contacts).toEqual([0]);
  await checkAlignment(page, "T5 projected hold frame zero", [0, 1]);

  const release = await stepButton(page).evaluate(element => {
    const button = element as HTMLButtonElement;
    const root = button.closest("main.sandbox") as Sandbox;
    const { match, strikePreview } = root.__vueParentComponent.setupState;
    const recovery = strikePreview.recovery, prepare = recovery.prepareSyntheticLying;
    const outgoing: { frame: number; reason: string | null | undefined; pelvis: Vec3 }[] = [];
    recovery.prepareSyntheticLying = w => {
      outgoing.push({ frame: w.frame, reason: strikePreview.mat.submissionSnapshot(w)?.releaseReason, pelvis: w.body!.pelvis });
      return prepare.call(recovery, w);
    };
    try { button.click(); }
    finally { recovery.prepareSyntheticLying = prepare; }
    return outgoing;
  });
  expect(release).toEqual([{ frame: 1, reason: "ropeBreak", pelvis: expect.any(Object) }]);
  await expectPair(page, [49, 48], [12521, 12519], 0);
  const lying = await worldPose(page, 0);
  expect(lying).toMatchObject({
    tick: 80, endCode: 47, posture: { lying: true, faceDown: true, sitting: false },
    base: { y: 90 }, pairedEffects: 1, wrenchEffects: 0,
  });
  expect(lying.joints[0].x).toBeCloseTo(release[0].pelvis.x, 7);
  expect(lying.joints[0].z).toBeCloseTo(release[0].pelvis.z, 7);
  const turn = angleDifference(lying.yaw, rock.yaw);
  const residual = rotationDelta(rock.rotation, lying.rotation);
  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D4. Ease the drawn pose into the fitted lying pose.
  expect(angleDifference(lying.simulationYaw, rock.simulationYaw)).toBeCloseTo(-150.11, 1);
  expect(turn).toBeCloseTo(-35.15, 2);
  expect(residual).toBeCloseTo(1.72, 2);
  expect(maxJointStep(rock.joints, lying.joints)).toBeLessThanOrEqual(20.001);
  const blendRootError = await checkBlendPelvis(page, 0, true);
  await step(page);
  await checkBlendPelvis(page, 0, true);
  await step(page, 3);
  await checkBlendPelvis(page, 0, false);
  const pairPose = () => Promise.all([worldPose(page, 0), worldPose(page, 1)]);
  const remaining = (pair: Awaited<ReturnType<typeof pairPose>>) =>
    Math.max(...pair.map(w => maxJointStep(w.joints, w.targetJoints)));
  let settled = await pairPose();
  for (let updates = 0; updates < 15 && remaining(settled) > 1e-6; updates++) {
    await step(page);
    const next = await pairPose();
    for (const [index, w] of next.entries()) {
      expect(maxJointStep(settled[index].joints, w.joints)).toBeLessThanOrEqual(20.001);
    }
    settled = next;
  }
  expect(remaining(settled)).toBeLessThanOrEqual(1e-6);
  await step(page); // Both endpoints of the render interval are now settled poses.
  const settledError = await checkAlignment(page, "T5 after blend and pose easing", [], 1e-6);
  await checkErrors();
  await info.attach("T5 browser measurements", {
    contentType: "application/json",
    body: JSON.stringify({ corrections, frames, jumps, austin: austin.base, rock: rock.base, contacts, release, turn, residual, blendRootError, settledError }),
  });
});

test("Form L aligns through front lock-up, the paired move and pin entry to hold", async ({ page }) => {
  const checkErrors = trackWebGLErrors(page);
  await start(page);
  await hold(page, "ArrowRight", 17);
  await hold(page, "Enter", 8);
  await step(page, 19);
  await expectPair(page, [81, 82], [11905, 11906], 0);
  await checkAlignment(page, "front lock-up entry", [0, 1]);
  await step(page, 6);
  await expectPair(page, [81, 82], [11905, 11906], 6);
  await checkAlignment(page, "front lock-up positioning");
  await page.keyboard.down("ArrowDown");
  try { await tap(page, "Escape"); }
  finally { await page.keyboard.up("ArrowDown"); }
  await step(page);
  await expectPair(page, [85, 86], [13539, 13540]);
  await checkAlignment(page, "front grapple placement");
  await step(page, 32);
  await checkAlignment(page, "front grapple mid-move");
  await step(page, 39);
  await expectPair(page, [85, 86], [13539, 13540]);
  const frozen = await worldPose(page, 1);
  expect(frozen).toMatchObject({ tick: 123, frame: 72 });
  for (const tick of [124, 125]) {
    await step(page);
    const waiting = await worldPose(page, 1);
    expect(waiting).toMatchObject({ tick, frame: 72, yaw: frozen.yaw, rotation: frozen.rotation, joints: frozen.joints });
  }
  await checkAlignment(page, "T3 frozen short half");
  await step(page);
  await expectPair(page, [48, 49], [12519, 12877]);
  const landed = await worldPose(page, 1);
  expect(landed).toMatchObject({ tick: 126, endCode: 20, pairedEffects: 1 });
  expect(angleDifference(landed.yaw, frozen.yaw)).toBeCloseTo(-164.9, 6);
  expect(rotationDelta(frozen.rotation, landed.rotation)).toBeCloseTo(.352, 2);
  expect(maxJointStep(frozen.joints, landed.joints)).toBeCloseTo(12.20, 1);
  await checkBlendPelvis(page, 1, true);
  await step(page);
  await checkBlendPelvis(page, 1, true);
  await page.keyboard.down("ArrowLeft");
  try {
    await step(page, 4);
    await checkBlendPelvis(page, 1, false);
    await checkAlignment(page, "T3 after blend decay", [], 1e-6);
    await step(page, 16);
  } finally { await page.keyboard.up("ArrowLeft"); }
  await hold(page, "ArrowDown", 7);
  await step(page);
  await page.getByRole("checkbox", { name: "Sandbox referee count 0" }).check();
  await page.getByRole("button", { name: "Sandbox cover focused opponent" }).click();
  await expectPair(page, [68, 69], [12256, 12257], 0);
  await checkAlignment(page, "pin entry frame zero", [0, 1]);
  await step(page, 8);
  await checkAlignment(page, "pin entry mid-move");
  await step(page, 8);
  await expectPair(page, [68, 69], [12258, 12259], 0);
  await checkAlignment(page, "pin hold frame zero");
  await step(page);
  await checkAlignment(page, "pin hold advance");
  await checkErrors();
});
