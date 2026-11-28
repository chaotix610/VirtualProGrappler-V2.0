import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Match } from "../../src/game/combat/Match";
import type { CombatDebugScene } from "../../src/renderer/CombatDebugScene";

type Readback = NonNullable<ReturnType<CombatDebugScene["developmentReadback"]>>;
interface Sandbox extends HTMLElement {
  __vueParentComponent: {
    setupState: { match: Match };
    exposed: { getCombatRenderer: () => Readback | undefined };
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

async function ready(page: Page) {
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
async function checkAlignment(page: Page, label: string, snapSlots: number[] = []) {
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
  expect(result.endpointError, label).toBeLessThanOrEqual(.002);
  expect(result.lengthError, label).toBeLessThan(2e-6);
  for (const index of snapSlots) expect(result.snapMovement[index], label).toBeLessThan(1e-6);
  console.info(`${label}: endpoint ${result.endpointError.toExponential(3)} m, midpoint bone length ${result.lengthError.toExponential(3)} m`);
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
    expect(rig.bounds).toHaveLength(13);
    for (const { min, max } of rig.bounds!) {
      expect(min.every((value, axis) => Number.isFinite(value) && value <= max[axis])).toBe(true);
    }
    await expect(page.locator(".ring-badge").filter({ hasText: `P${index + 1}` })).toBeVisible();
    await expect(slotModel(page, index)).toHaveValue(modelPath("steve_austin"));
  }
  expect(await slotModel(page, 0).locator("option").count()).toBe(23);
  expect(requests).toHaveLength(1);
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
  await step(page, 7);
  const before = await inspect(page);
  await slotModel(page, 0).selectOption(modelPath("aki_man"));
  await ready(page);
  const after = await inspect(page, true);
  expect(after[0]).toMatchObject({ path: modelPath("aki_man"), animationGroupCount: 0, activePrimitives: 21 });
  expect(after[0].joints).toHaveLength(19);
  expect(after[0].skeletonId).not.toBe(before[0].skeletonId);
  for (const index of [1, 2, 3]) expect(after[index].skeletonId).toBe(before[index].skeletonId);
  await expect(page.locator(".tick strong")).toHaveText("7");
  await checkAlignment(page, "rebuilt AKI Man");
  await slotModel(page, 1).selectOption(modelPath("aki_man"));
  await ready(page);
  expect(requests).toHaveLength(1);
  const shared = await inspect(page);
  expect(shared[1].skeletonId).not.toBe(shared[0].skeletonId);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator(".tick strong")).toHaveText("0");
  expect((await inspect(page)).map(slot => slot.skeletonId)).toEqual(shared.map(slot => slot.skeletonId));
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
  const model = modelPath("chris_jericho");
  await page.route(`**/${model}`, route => route.abort("failed"));
  await slotModel(page, 2).selectOption(model);
  await expect(page.getByText("Model unavailable · showing skeleton", { exact: true })).toBeVisible();
  await expect.poll(async () => (await inspect(page)).map(slot => [slot.status, slot.overlays.skeleton])).toEqual([
    ["ready", false], ["ready", false], ["error", true], ["ready", false],
  ]);
  await step(page, 5);
  await expect(page.locator(".tick strong")).toHaveText("5");
  await page.unroute(`**/${model}`);
  await page.getByRole("button", { name: "Retry P3 model" }).click();
  await ready(page);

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
  expect(withoutChannels[2]).toMatchObject({ activePrimitives: 0, overlays: { skeleton: true } });
  expect(withoutChannels.filter(slot => slot.index !== 2).every(slot => slot.activePrimitives > 0)).toBe(true);
});

async function expectPair(page: Page, leaves: number[], files: number[], frame?: number) {
  const pair = (await states(page)).slice(0, 2);
  expect(pair.map(w => w.state)).toEqual(leaves);
  expect(pair.map(w => w.file)).toEqual(files);
  if (frame !== undefined) expect(pair.map(w => w.frame)).toEqual([frame, frame]);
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

test("Form L aligns through front lock-up, the paired move and pin entry to hold", async ({ page }) => {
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
  await step(page, 42);
  await expectPair(page, [48, 49], [12519, 12877]);
  await step(page);
  await hold(page, "ArrowLeft", 20);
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
});
