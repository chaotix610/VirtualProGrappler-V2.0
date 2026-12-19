/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser-combat/strike-counter.spec.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Match } from "../../src/game/combat/Match";
import { angleDifference, bearing, distance, rotate } from "../../src/game/combat/geometry";
import { SeededRng } from "../../src/game/combat/rng";
import type { StrikePreview } from "../../src/ui/combat/strikePreview";
import type { CombatDebugScene } from "../../src/renderer/CombatDebugScene";
import { addGamepads, gamepadInput } from "../gamepadMock";

interface PreviewElement extends HTMLElement {
  __vueParentComponent: {
    setupState: { match: Match; refresh: () => void; strikePreview: StrikePreview };
    exposed: { getCombatRenderer: () => ReturnType<CombatDebugScene["developmentReadback"]> };
  };
}

const stepButton = (page: Page) => page.getByRole("button", { name: "Step one update", exact: true });
const players = (page: Page) => page.getByRole("region", { name: "Wrestlers" }).locator("article");
const state = (player: Locator) => player.locator(".state strong");
const motion = (player: Locator) => player.locator("p.motion").first();

async function step(page: Page, count = 1): Promise<void> {
  for (let update = 0; update < count; update++) await stepButton(page).click({ timeout: 15_000 });
}

async function control(page: Page, index: number): Promise<void> {
  const button = players(page).nth(index).locator(".player-heading button");
  if (await button.textContent() === "Control") await button.click();
  await expect(button).toHaveText("Human pad");
}

async function reset(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator(".tick strong")).toHaveText("0");
}

async function walkRockIntoRange(page: Page): Promise<void> {
  await control(page, 0);
  await page.keyboard.down("KeyD");
  try { await step(page, 21); }
  finally { await page.keyboard.up("KeyD"); }
  await expect(motion(players(page).nth(0))).toContainText("x 16.0 · z 110.0");
}

async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.keyboard.up(key);
  await step(page);
}

async function loadPreview(page: Page) {
  const pageErrors: string[] = [], consoleErrors: string[] = [], failedResponses: string[] = [], failedRequests: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", response => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", request => failedRequests.push(`${request.failure()?.errorText ?? "request failed"} ${request.url()}`));

  await page.goto("/?combat=1");
  await expect(page.getByRole("heading", { name: "Combat state machine" })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Load strike preview", exact: true }).click();
  await expect(page.getByText("Combat preview · Strikes, counters, lock-ups, condition, Spirit and taunts.", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(players(page).nth(0)).toContainText("THE ROCK");
  await expect(players(page).nth(1)).toContainText("STEVE AUSTIN");

  const canvas = page.getByLabel("Ring and animated wrestler skeletons");
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate(node => {
    const context = (node as HTMLCanvasElement).getContext("webgl2");
    return Boolean(context && !context.isContextLost());
  })).toBe(true);
  await expect(page.getByRole("alert")).toHaveCount(0);
  return () => {
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
    expect(failedRequests).toEqual([]);
  };
}

test("real combat input reaches both reviewed counters and their links", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  // Real weak-strike input: Rock 172 -> Austin's fresh-guard parry 180 -> automatic slot 188.
  await reset(page);
  await walkRockIntoRange(page);
  await tap(page, "KeyL");
  await step(page, 6);
  await expect(motion(players(page).nth(0))).toContainText("animation 13093 / 7");
  await control(page, 1);
  await page.keyboard.down("BracketRight");
  try {
    await step(page);
    await expect(state(players(page).nth(1))).toHaveText("76");
    await expect(motion(players(page).nth(0))).toContainText("animation 13093 / 8");
    await step(page);
  } finally { await page.keyboard.up("BracketRight"); }
  await expect(state(players(page).nth(0))).toHaveText("101");
  await expect(state(players(page).nth(1))).toHaveText("100");
  await expect(motion(players(page).nth(0))).toContainText("x 11.9 · z 124.8 · yaw 98.4°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15347 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 120.7 · z 108.7 · yaw -81.6°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15346 / 0");
  await page.screenshot({ path: info.outputPath("parry-180.png") });
  await step(page, 25);
  await expect(state(players(page).nth(0))).toHaveText("51");
  await expect(state(players(page).nth(1))).toHaveText("35");
  await expect(motion(players(page).nth(1))).toContainText("animation 15198 / 0");
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0.", { exact: true })).toBeVisible();
  for (let slot = 1; slot <= 4; slot++) {
    await expect(page.getByText(`P${slot} hit radii · Steve Austin · normalized 0.01 m/unit`, { exact: true })).toBeVisible();
  }
  await page.screenshot({ path: info.outputPath("automatic-austin-punch.png") });
  await step(page, 18);
  await expect(page.getByText("Effect dispatches: strikes 1 · counters 1 · blocks 0 · cuts 0.", { exact: true })).toBeVisible();

  // Real strong A+B selection: Rock 190 -> reviewed 15020/15021 -> hold 15022/15023.
  await reset(page);
  await walkRockIntoRange(page);
  await page.keyboard.down("KeyL");
  try {
    await step(page, 7);
    await page.keyboard.down("KeyK");
    try { await step(page); }
    finally { await page.keyboard.up("KeyK"); }
  } finally { await page.keyboard.up("KeyL"); }
  await expect(state(players(page).nth(0))).toHaveText("35");
  await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 1");
  await step(page, 14);
  await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 15");
  await control(page, 1);
  await page.keyboard.down("BracketRight");
  try {
    await step(page);
    await expect(state(players(page).nth(1))).toHaveText("76");
    await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 16");
    await step(page);
  } finally { await page.keyboard.up("BracketRight"); }
  await expect(state(players(page).nth(0))).toHaveText("101");
  await expect(state(players(page).nth(1))).toHaveText("100");
  await expect(motion(players(page).nth(0))).toContainText("x 50.1 · z 68.5 · yaw 63.6°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15021 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 115.8 · z 116.2 · yaw -116.4°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15020 / 1");
  await page.screenshot({ path: info.outputPath("15020-15021-counter.png") });
  await step(page, 34);
  await expect(state(players(page).nth(0))).toHaveText("73");
  await expect(state(players(page).nth(1))).toHaveText("72");
  await expect(motion(players(page).nth(0))).toContainText("x 106.2 · z 160.3 · yaw 63.6°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15023 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 69.4 · z 110.8 · yaw -116.4°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15022 / 0");
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0.", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("15022-15023-hold.png") });
  // Rock is in ring-rope contact from this approach and breaks the hold.
  await step(page);
  await assertPair(page, [49, 48], [12521, 12519]);
  checkRuntime();
});

async function walk(page: Page, key: string, count: number): Promise<void> {
  await page.keyboard.down(key);
  try { await step(page, count); }
  finally { await page.keyboard.up(key); }
}

async function assertPair(page: Page, leaves: readonly [number, number], files?: readonly [number, number], frame?: number): Promise<void> {
  for (const index of [0, 1] as const) {
    const wrestler = players(page).nth(index);
    await expect(state(wrestler)).toHaveText(String(leaves[index]));
    if (files) await expect(motion(wrestler)).toContainText(`animation ${files[index]} / ${frame ?? ""}`);
  }
}

async function position(player: Locator): Promise<{ x: number; z: number; yaw: number }> {
  const display = await motion(player).innerText();
  const transform = display.match(/x (-?[\d.]+) · z (-?[\d.]+) · yaw (-?[\d.]+)°/);
  if (!transform) throw new Error(`No body transform in ${display}`);
  return { x: Number(transform[1]), z: Number(transform[2]), yaw: Number(transform[3]) };
}

async function assertPlacement(page: Page, offset: number, facing = 180, actorIndex = 0): Promise<void> {
  const [actor, target] = await Promise.all([actorIndex, 1-actorIndex].map(index => position(players(page).nth(index))));
  const yaw = actor.yaw * Math.PI / 180;
  expect(Math.abs(target.x - actor.x - offset * Math.sin(yaw))).toBeLessThan(0.2);
  expect(Math.abs(target.z - actor.z - offset * Math.cos(yaw))).toBeLessThan(0.2);
  expect(Math.abs(Math.cos((target.yaw - actor.yaw - facing) * Math.PI / 180) - 1)).toBeLessThan(1e-5);
}

async function startFrontLockup(page: Page, { strong = false, reversal = false } = {}): Promise<void> {
  await control(page, 0);
  await walk(page, "KeyD", strong ? 17 : 11);
  const rock = players(page).nth(0);
  const clip = strong ? 11893 : 11892;
  const contact = strong ? 20 : 13;
  if (strong) await walk(page, "KeyK", 8);
  else await tap(page, "KeyK");
  await expect(state(rock)).toHaveText("80");
  await expect(motion(rock)).toContainText(`animation ${clip} / 1`);
  await step(page, contact - 2);
  await expect(motion(rock)).toContainText(`animation ${clip} / ${contact - 1}`);
  await step(page);
  await assertPair(page, [81, 82], [11905, 11906], 0);
  for (let frame = 1; frame <= 6; frame++) {
    if (reversal && frame === 6) {
      await control(page, 1);
      await tap(page, "BracketRight");
      await control(page, 0);
    } else await step(page);
    await assertPair(page, [81, 82], [11905, 11906], frame);
  }
  await assertPlacement(page, 74);
}

async function knockAustinDown(page: Page): Promise<void> {
  await reset(page);
  await startFrontLockup(page, { strong: true });
  await page.keyboard.down("KeyS");
  try { await tap(page, "KeyL"); }
  finally { await page.keyboard.up("KeyS"); }
  await step(page);
  await assertPair(page, [85, 86], [13539, 13540]);
  await step(page, 74);
  await assertPair(page, [48, 49], [12519, 12877]);
}

test("giant fallback 159 plays", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await page.getByRole("combobox", { name: "P2 control", exact: true }).selectOption("idle");
  await page.getByLabel("P2 model").selectOption("assets/characters/models/andre_the_giant.glb");
  await expect(page.getByText("P2 hit radii · Andre The Giant · normalized 0.01 m/unit")).toBeVisible();

  // The sandbox model selector only changes rendering. Use the roster profiles for the move pick.
  await previewElement(page).evaluate(async element => {
    const module = "/src/data/combat/singlesRoster.ts";
    const { singlesRosterRecord } = await import(/* @vite-ignore */ module);
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    for (const [index, id] of ["steve-austin", "andre-the-giant"].entries()) {
      const { profile, moveset } = singlesRosterRecord(id);
      Object.assign(match.wrestlers[index], { profile, moveset });
    }
    refresh();
  });
  await expect(players(page).nth(0)).toContainText("STEVE AUSTIN");
  await expect(players(page).nth(1)).toContainText("ANDRE THE GIANT");
  await walk(page, "KeyD", 17);
  await walk(page, "KeyK", 8);
  await stepUntil(page, players(page).nth(0), 81, 40);
  await assertPair(page, [81, 82], [11905, 11906], 0);
  await combatUpdates(page, 6);
  await page.keyboard.down("KeyW");
  try { await tap(page, "KeyK"); }
  finally { await page.keyboard.up("KeyW"); }
  await step(page);
  await assertPair(page, [85, 86], [17158, 17159]);
  expect((await combatPose(page, 0)).slot).toBe(159);
  await combatUpdates(page, 141);
  expect((await cornerPair(page)).engagements).toBe(0);
  await expect(page.getByText(/Preview paused|Match interrupted/)).toHaveCount(0);
  checkRuntime();
});

async function approachDownedAustin(page: Page): Promise<void> {
  await knockAustinDown(page);
  await step(page);
  await walk(page, "KeyA", 20);
  await walk(page, "KeyS", 7);
  await step(page);
  await assertPair(page, [1, 49]);
}

test("real weak grab positions for six updates and R breaks off through 48", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await startFrontLockup(page);
  await page.screenshot({ path: info.outputPath("11905-11906-front-lockup.png") });
  await tap(page, "BracketRight");
  await assertPair(page, [81, 82], [11907, 11908]);
  await expect(motion(players(page).nth(0))).toContainText("animation 11907 / 0");
  await expect(motion(players(page).nth(1))).toContainText("animation 11908 / 1");
  await page.screenshot({ path: info.outputPath("11907-11908-break-off.png") });
  await step(page, 26);
  await assertPair(page, [48, 48], [12519, 12519], 0);
  await assertPlacement(page, 181);
  await step(page);
  await assertPair(page, [1, 1]);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real weak grab plays the selected front grapple and a distant grab misses", async ({ page }, info) => {
  const frontFiles = new Set<string>();
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    // Count the GLB fetches rather than Vite's asset URL modules.
    if (request.resourceType() === "fetch" && path.includes("/front-grapple/") && path.endsWith(".glb")) {
      frontFiles.add(path.split("/").at(-1)!);
    }
  });
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await startFrontLockup(page);
  // Startup holds each Special Back Grapple's slot-81 link (record 856) and, per CHAINED-COUNTERS-TB-SPEC CT-D9,
  // the deferred Double Handed Choke Lift whip-throw continuation (13807/13808). Ordinary grapples stay on demand.
  const backGrappleLinks = [
    "last-ride-target.glb", "last-ride.glb", "rockbottom-target.glb", "rockbottom.glb",
    "stone-cold-stunner-target.glb", "stone-cold-stunner.glb", "tombstone-piledriver-target.glb", "tombstone-piledriver.glb",
    "two-handed-choke-lift-part-2-target.glb", "two-handed-choke-lift-part-2.glb",
  ];
  expect([...frontFiles].sort()).toEqual(backGrappleLinks);
  await tap(page, "KeyK");
  await assertPair(page, [81, 82], [11905, 11906], 6);
  await step(page);
  await assertPair(page, [85, 86], [13201, 13202]);
  expect([...frontFiles].filter(file => !backGrappleLinks.includes(file)).sort())
    .toEqual(["headlock-and-punch-target.glb", "headlock-and-punch.glb"]);
  await page.screenshot({ path: info.outputPath("13201-13202-front-grapple.png") });
  await step(page, 54);
  // Both members finish the paired tick before Austin enters the sitting face-down pose.
  await assertPair(page, [48, 49], [12519, 12227], 0);
  await step(page);
  await assertPair(page, [1, 79]);
  await expect(motion(players(page).nth(1))).toContainText("animation 12245 / 0");
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0.", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(stepButton(page)).toBeEnabled();

  await reset(page);
  await control(page, 0);
  await tap(page, "KeyK");
  await step(page, 20);
  await expect(state(players(page).nth(0))).toHaveText("80");
  await expect(motion(players(page).nth(0))).toContainText("animation 11892 / 21");
  await step(page);
  await assertPair(page, [48, 1]);
  await step(page);
  await assertPair(page, [1, 1]);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("a fresh virtual-pad reversal switches the front grapple roles at t9", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await page.getByRole("textbox", { name: "Match seed" }).fill("7");
  await reset(page);
  await startFrontLockup(page, { reversal: true });
  await tap(page, "KeyL");
  await step(page);
  await assertPair(page, [85, 86], [13397, 13398]);
  await expect(motion(players(page).nth(0))).toContainText("animation 13397 / 0");
  await step(page, 46);
  await expect(motion(players(page).nth(0))).toContainText("animation 13397 / 46");
  await assertPair(page, [85, 86]);
  await step(page);
  // Rock swaps at t9 on his turn (13402 / 0), then Austin takes his one turn on the same tick (13401 / 1).
  await assertPair(page, [86, 85], [13402, 13401]);
  await expect(motion(players(page).nth(0))).toContainText("animation 13402 / 0");
  await expect(motion(players(page).nth(1))).toContainText("animation 13401 / 1");
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("front-grapple-t9.png") });
  checkRuntime();
});

test("real grapple input knocks a wrestler down, runs both get-up phases and allows another attack", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await knockAustinDown(page);
  const austin = players(page).nth(1);
  await expect(state(austin)).toHaveText("49");
  await expect(motion(austin)).toContainText("animation 12877 /");
  const timer = austin.getByText(/^Get-up timer \d+$/);
  const updates = Number((await timer.innerText()).split(" ").at(-1));
  expect(updates).toBeGreaterThan(0);
  await step(page, updates);
  await expect(timer).toHaveText("Get-up timer 0");
  await step(page);
  await assertPair(page, [1, 79]);
  await expect(motion(austin)).toContainText("animation 12153 / 0");
  await step(page, 33);
  await expect(state(austin)).toHaveText("79");
  await expect(motion(austin)).toContainText("animation 12157 / 0");
  await page.screenshot({ path: info.outputPath("12157-kneel-to-stand.png") });
  await step(page, 10);
  await assertPair(page, [1, 48]);
  await expect(motion(austin)).toContainText("animation 12519 / 0");
  await step(page);
  await assertPair(page, [1, 1]);

  await tap(page, "KeyL");
  await step(page, 12);
  await expect(page.getByText(/^Effect dispatches: strikes 1 · counters 1 · blocks 0 · cuts 0\./)).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real grabs and strikes wait for get-up protection to end", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  const rock = players(page).nth(0), austin = players(page).nth(1);
  const seatRock = () => previewElement(page).evaluate(element => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [attacker, target, ...others] = match.wrestlers;
    others.forEach((w, i) => { Object.assign(w.body!.position, { x: i ? 200 : -200, z: 170 }); w.body!.commitPose(true); });
    attacker.body!.yaw = 0;
    attacker.body!.focus = target;
    attacker.body!.rebasePelvis({ x: target.body!.pelvis.x, z: target.body!.pelvis.z - 72 });
    attacker.body!.commitPose(true);
    refresh();
  });
  const effects = () => previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    return {
      health: strikePreview.condition.snapshot(match.wrestlers[1]).health,
      hits: strikePreview.strikeEffects,
      engaged: match.wrestlers[1].engagement !== null,
    };
  });
  for (const [key, attemptState, contactUpdates] of [["KeyK", "80", 14], ["KeyL", "34", 12]] as const) {
    await reset(page);
    await control(page, 0);
    await previewElement(page).evaluate(element => {
      const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      const target = match.wrestlers[1];
      Object.assign(target.body!.position, { x: 0, y: 90, z: 38 });
      target.body!.yaw = 180;
      target.setEndPosture(20);
      match.rng.draw = () => 999;
      match.setState(target, 79);
      target.body!.commitPose(true);
      refresh();
    });
    await seatRock();
    await expect(state(austin)).toHaveText("79");
    const before = await effects();
    await tap(page, key);
    await expect(state(rock)).toHaveText(attemptState);
    await combatUpdates(page, contactUpdates);
    await expect(state(austin)).toHaveText("79");
    expect(await effects()).toEqual(before);

    await stepUntil(page, austin, 1, 48);
    await stepUntil(page, rock, 1, 35);
    await seatRock();
    await tap(page, key);
    if (key === "KeyK") {
      await stepUntil(page, rock, 81, 16);
      await assertPair(page, [81, 82]);
    } else {
      await combatUpdates(page, contactUpdates);
      expect((await effects()).hits).toBe(before.hits + 1);
      expect((await effects()).health).toBeLessThan(before.health);
    }
  }
  await expect(page.getByRole("alert")).toHaveCount(0);
  checkRuntime();
});

// Ground holds load on demand; ground-strike actors under moves/ground/strikes/
// are startup preloads (GROUND-STRIKES-SPEC GS-D11), so they are not counted.
function lazyGroundClip(path: string): boolean {
  return path.includes("/moves/ground/") && !path.includes("/moves/ground/strikes/") && path.endsWith(".glb");
}

test("real C-Left rolls a lying target over and real A takes the reviewed ground hold", async ({ page }) => {
  const groundFiles: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType()==="fetch" && lazyGroundClip(path)) {
      groundFiles.push(path.split("/").at(-1)!);
    }
  });
  const checkRuntime = await loadPreview(page);
  await approachDownedAustin(page);
  const before = await position(players(page).nth(1));
  await tap(page, "Comma");
  await assertPair(page, [54, 55], [12366, 12367]);
  await step(page, 30);
  // Kane's taunt blocks Austin's get-up after the rollover while Rock moves in.
  await control(page, 3);
  await expect(motion(players(page).nth(3))).toContainText("focus P2");
  await walk(page, "ArrowUp", 1);
  await expect(state(players(page).nth(3))).toHaveText("27");
  await assertPair(page, [48, 49], [12519, 12521]);
  const after = await position(players(page).nth(1));
  expect(Math.abs(after.yaw - before.yaw)).toBeCloseTo(180);
  await control(page, 0);
  await step(page);
  await walk(page, "KeyD", 7);
  await step(page);
  await tap(page, "KeyK");
  await assertPair(page, [70, 71], [12168, 12521]);
  expect(groundFiles).toEqual([]);
  await step(page, 10);
  await assertPair(page, [85, 86], [15975, 15976]);
  expect(groundFiles.sort()).toEqual([
    "sitting-reverse-armbar-part-2-target.glb", "sitting-reverse-armbar-part-2.glb",
    "sitting-reverse-armbar-target.glb", "sitting-reverse-armbar.glb",
  ]);
  await step(page, 52);
  await assertPair(page, [85, 86], [15975, 15976]);
  const opener = (await cornerPair(page)).members;
  await step(page);
  await assertPair(page, [72, 73], [15977, 15978]);
  const hold = (await cornerPair(page)).members;
  for (const index of [0, 1]) {
    const before = opener[index], after = hold[index];
    expect(after.position.y).toBe(before.position.y);
    expect(Math.hypot(distance(before.pelvis, after.pelvis), after.pelvis.y - before.pelvis.y)).toBeLessThan(20);
  }
  const timer=players(page).nth(1).getByText(/^Submission timer \d+$/);
  const remaining=Number((await timer.innerText()).split(" ").at(-1));
  await step(page, remaining);
  await expect(timer).toHaveText("Submission timer 0");
  await step(page);
  await assertPair(page, [48, 49], [12519, 12521]);
  checkRuntime();
});

test("real A takes Austin's Head Pound and fetches only its opener and hold", async ({ page }) => {
  const groundFiles: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "fetch" && lazyGroundClip(path)) {
      groundFiles.push(path.split("/").at(-1)!);
    }
  });
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 1);
  await previewElement(page).evaluate(element => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [target, austin] = match.wrestlers;
    Object.assign(austin.body!.position, { x: 0, y: 90, z: -75 });
    Object.assign(target.body!.position, { x: 0, y: 90, z: 0 });
    target.body!.yaw = 0;
    austin.body!.yaw = 0;
    austin.body!.focus = target;
    target.setEndPosture(46);
    match.setState(target, 49);
    strikePreview.timers.extendGetUp(target, 120);
    refresh();
  });
  await tap(page, "KeyK");
  await assertPair(page, [71, 70], [12520, 12168]);
  expect(groundFiles).toEqual([]);
  await step(page, 10);
  await assertPair(page, [86, 85], [15910, 15909]);
  expect(groundFiles.sort()).toEqual([
    "head-pound-part-2-target.glb", "head-pound-part-2.glb", "head-pound-target.glb", "head-pound.glb",
  ]);
  await step(page, 26);
  await assertPair(page, [73, 72], [15912, 15911], 0);
  checkRuntime();
});

const HUMAN_GROUND_SEED = 37n;

function groundRequests(page: Page): string[] {
  const files: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "fetch" && lazyGroundClip(path)) {
      files.push(path.split("/").at(-1)!);
    }
  });
  return files;
}

async function seedHumanGround(page: Page, actorIndex: number, anchorZ: number, yaw: number, offsetZ: number) {
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await page.getByLabel("P2 Assigned Device").selectOption({ label: "Gamepad #2 · Ground Pad" });
  await page.getByRole("textbox", { name: "Match seed" }).fill(String(HUMAN_GROUND_SEED));
  await reset(page);
  await previewElement(page).evaluate((element, {actorIndex, anchorZ, yaw, offsetZ}) => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const actor = match.wrestlers[actorIndex], defender = match.wrestlers[1 - actorIndex];
    const heading = yaw * Math.PI / 180;
    Object.assign(actor.body!.position, { x: Math.sin(heading) * offsetZ, y: 90, z: anchorZ + Math.cos(heading) * offsetZ });
    Object.assign(defender.body!.position, { x: 0, y: 90, z: anchorZ });
    actor.body!.yaw = yaw + (offsetZ > 0 ? 180 : 0);
    actor.body!.focus = defender;
    defender.body!.yaw = yaw;
    defender.setEndPosture(46);
    match.setState(defender, 49);
    strikePreview.timers.extendGetUp(defender, 300);
    for (const w of [actor, defender]) w.body!.commitPose(true);
    refresh();
  }, {actorIndex, anchorZ, yaw, offsetZ});
}

async function groundButton(page: Page, index: number, button: "A" | "L") {
  if (index === 0) {
    await tap(page, button === "A" ? "KeyK" : "BracketLeft");
  } else {
    const input = button === "A" ? 0 : 4;
    await gamepadInput(page, 1, { buttons: { [input]: 1 } });
    await step(page);
    await gamepadInput(page, 1, { buttons: { [input]: 0 } });
  }
}

function groundResult(page: Page) {
  return previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const pair = match.wrestlers[0].engagement;
    return {
      tick: match.tick, rng: match.rng.stateHex, effects: strikePreview.pairedEffects,
      health: match.wrestlers.map(w => strikePreview.condition.snapshot(w).health),
      actor: pair?.actor.index, slot: pair?.move?.move.slot, reversed: pair?.reversal.reversed, swapped: pair?.reversal.swapDone,
    };
  });
}

test("cold human ground reversal loads on the winning L and rises from the kneel", async ({ page }, info) => {
  await addGamepads(page, [{ index: 1, id: "Ground Pad" }]);
  const files = groundRequests(page);
  let releaseClip!: () => void;
  const clipReady = new Promise<void>(resolve => { releaseClip = resolve; });
  await page.route(/\/upkick-and-get-up-target\.glb$/, async route => {
    await clipReady;
    await route.continue();
  });
  const checkRuntime = await loadPreview(page);
  await seedHumanGround(page, 0, 0, 0, -70);
  await groundButton(page, 0, "A");
  await assertPair(page, [70, 71], [12168, 12520]);
  await combatUpdates(page, 8);
  expect(files).toEqual([]);
  const rng = new SeededRng(HUMAN_GROUND_SEED);
  expect(rng.draw()).toBe(569); // The lying entry consumes the first draw.
  const setup = await groundResult(page);
  expect(setup.rng).toBe(rng.stateHex);
  expect(rng.roll(31)).toBe(true);
  await groundButton(page, 1, "L");
  expect(await groundResult(page)).toMatchObject({ rng: rng.stateHex, actor: 0, reversed: true });
  try {
    await expect.poll(() => [...files].sort()).toEqual(["upkick-and-get-up-target.glb", "upkick-and-get-up.glb"]);
    await expect(stepButton(page)).toBeDisabled();
    await expect(page.getByText("Loading selected grapple animations…", { exact: true })).toBeVisible();
    await assertPair(page, [70, 71], [12168, 12520]);
    expect(await groundResult(page)).toMatchObject({ tick: setup.tick + 1, rng: rng.stateHex, actor: 0, effects: 0 });
  } finally {
    releaseClip();
  }
  await step(page);
  await assertPair(page, [86, 85], [16038, 16037]);
  const swapped = await groundResult(page);
  expect(swapped).toMatchObject({ actor: 1, slot: 237, swapped: true, effects: 0 });
  await untilCornerEnds(page, 100);
  await assertPair(page, [49, 48], [12877, 12157], 0);
  expect(await groundResult(page)).toMatchObject({ actor: undefined, effects: 1 });
  await page.screenshot({ path: info.outputPath("ground-reversal-237.png") });
  checkRuntime();
});

test("Knee Strikes 01 keeps its facing through two hold wraps and releases on both drawn pelvises", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await previewElement(page).evaluate(element => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, receiver] = match.wrestlers;
    const { profile, moveset } = actor;
    Object.assign(actor, { profile: receiver.profile, moveset: receiver.moveset });
    Object.assign(receiver, { profile, moveset });
    strikePreview.condition.set(receiver, { health: 145 });
    refresh();
  });
  await startFrontLockup(page, { strong: true });
  await tap(page, "KeyL");
  await step(page);
  await assertPair(page, [85, 86], [13333, 13334]);
  await stepUntil(page, players(page).nth(0), 72, 50);
  await assertPair(page, [72, 73], [13335, 13336], 0);
  const entry = (await cornerPair(page)).members;
  const loopLength = await previewElement(page).evaluate(element => {
    const { match } = (element as PreviewElement).__vueParentComponent.setupState;
    return match.wrestlers[0].body!.animation!.clip.length;
  });
  for (let cycle = 0; cycle < 2; cycle++) {
    await combatUpdates(page, loopLength);
    await assertPair(page, [72, 73], [13335, 13336]);
    const { members } = await cornerPair(page);
    expect(members[0].frame).toBe(0);
    expect(members.map(w => w.yaw)).toEqual(entry.map(w => w.yaw));
  }
  const timer = players(page).nth(1).getByText(/^Submission timer \d+$/);
  await combatUpdates(page, Number((await timer.innerText()).split(" ").at(-1)));
  await expect(timer).toHaveText("Submission timer 0");
  const endpoints = await stepButton(page).evaluate(element => {
    const root = element.closest<PreviewElement>("main.sandbox")!;
    const { match } = root.__vueParentComponent.setupState;
    const release = match.release;
    let pelvises: { x: number; z: number }[] | undefined;
    match.release = (...args) => {
      pelvises = match.wrestlers.slice(0, 2).map(w => w.body!.pelvis);
      release.call(match, ...args);
    };
    try {
      (element as HTMLButtonElement).click();
    } finally {
      match.release = release;
    }
    if (!pelvises) throw new Error("The hold did not release on this update");
    return pelvises;
  });
  await assertPair(page, [48, 49]);
  const after = (await cornerPair(page)).members;
  for (const [index, member] of after.entries()) {
    expect(distance(member.pelvis, endpoints[index])).toBeLessThan(1e-4);
  }
  expect(after[0].yaw).toBe(entry[0].yaw);
  checkRuntime();
});

// VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC §11 Q3.
for (const { inward, actor, yaw } of [{ inward: true, actor: 0, yaw: 180 }, { inward: false, actor: 1, yaw: 0 }]) {
  test(`slot 241 at the rope side ${inward ? "fits inward" : "uses the original opener outward"}`, async ({ page }) => {
    await addGamepads(page, [{ index: 1, id: "Ground Pad" }]);
    const files = groundRequests(page);
    const checkRuntime = await loadPreview(page);
    await seedHumanGround(page, actor, 150, yaw, 70);
    const defender = 1 - actor;
    await groundButton(page, actor, "A");
    await assertPair(page, actor === 0 ? [70, 71] : [71, 70]);
    await combatUpdates(page, 8);
    expect(files).toEqual([]);
    const rng = new SeededRng(HUMAN_GROUND_SEED);
    expect(rng.draw()).toBe(569);
    const setup = await groundResult(page);
    expect(setup.rng).toBe(rng.stateHex);
    expect(rng.roll(31)).toBe(true);
    await groundButton(page, defender, "L");
    expect(await groundResult(page)).toMatchObject({ rng: rng.stateHex, reversed: true });
    await step(page, inward ? 2 : 3);
    // Inward swaps P2 into 85. Outward keeps P2 in 85 as the original attacker.
    await assertPair(page, [86, 85], inward ? [16515, 16514] : [16423, 16422]);
    expect(await groundResult(page)).toMatchObject({ rng: rng.stateHex, actor: 1, slot: inward ? 241 : 240,
      swapped: inward, reversed: false, effects: 0, health: setup.health });
    expect([...files].sort()).toEqual(inward ? ["kick-down-target.glb", "kick-down.glb"]
      : ["groin-knee-drop-target.glb", "groin-knee-drop.glb", "kick-down-target.glb", "kick-down.glb"]);
    await untilCornerEnds(page, 135);
    const end = await groundResult(page);
    expect(end.effects).toBe(1);
    expect(end.health[0]).toBeLessThan(setup.health[0]);
    expect(end.health[1]).toBe(setup.health[1]);
    await combatUpdates(page, 2);
    expect((await groundResult(page)).effects).toBe(1);
    checkRuntime();
  });
}

// VPG design: GROUND-MOVES-REMAINING-SPEC GM-D2/GM-D6; UNVERIFIED: GM-D7 (Special! opener wall fit).
for (const { fits, anchorZ } of [{ fits: true, anchorZ: 120 }, { fits: false, anchorZ: -120 }]) {
  test(`real A in Special! ${fits ? "lands Benoit's Release German Suplex with both wrestlers lying"
    : "falls back from the German suplex to Knee Stomp near the ropes"}`, async ({ page }, info) => {
    const files = groundRequests(page);
    const checkRuntime = await loadPreview(page);
    await page.getByLabel("Match input mode").selectOption("two");
    await expect(players(page)).toHaveCount(2);
    await page.getByRole("combobox", { name: "P2 control", exact: true }).selectOption("idle");
    await reset(page);
    // The Sandbox selects models only, so P1 takes Chris Benoit's own profile and moveset here. Austin lies face
    // down 1.2 m off centre; Benoit kneels at his feet. Thrown toward the centre the suplex fits; toward the ropes not.
    await previewElement(page).evaluate(async (element, anchorZ) => {
      const module = "/src/data/combat/singlesRoster.ts";
      const { singlesRosterRecord } = await import(/* @vite-ignore */ module);
      const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      const [actor, defender] = match.wrestlers;
      const benoit = singlesRosterRecord("chris-benoit");
      Object.assign(actor, { profile: benoit.profile, moveset: benoit.moveset });
      Object.assign(actor.body!.position, { x: 0, y: 90, z: anchorZ - 70 });
      Object.assign(defender.body!.position, { x: 0, y: 90, z: anchorZ });
      actor.body!.yaw = 0;
      defender.body!.yaw = 0;
      actor.body!.focus = defender;
      defender.setEndPosture(47);
      match.setState(defender, 49);
      strikePreview.timers.extendGetUp(defender, 300);
      strikePreview.spirit.set(actor, { spirit: 100, mode: "special", timer: 600 });
      for (const w of [actor, defender]) w.body!.commitPose(true);
      refresh();
    }, anchorZ);
    await tap(page, "KeyK");
    await assertPair(page, [70, 71], [12168, 12521]);
    expect(files).toEqual([]);
    await step(page, 10);
    await expect(stepButton(page)).toBeEnabled();
    if (!fits) await step(page);
    await assertPair(page, [85, 86], fits ? [16500, 16501] : [16502, 16503]);
    expect(await groundResult(page)).toMatchObject({ actor: 0, slot: fits ? 158 : 242, effects: 0 });
    expect([...files].sort()).toEqual(fits
      ? ["release-german-suplex-lower-body-facing-down-target.glb", "release-german-suplex-lower-body-facing-down.glb"]
      : ["knee-stomp-lower-body-facing-down-target.glb", "knee-stomp-lower-body-facing-down.glb",
        "release-german-suplex-lower-body-facing-down-target.glb", "release-german-suplex-lower-body-facing-down.glb"]);
    await untilCornerEnds(page, 120);
    // GM-D6: the suplex leaves Benoit lying (end code 20) next to Austin instead of jumping him to stance.
    if (fits) await assertPair(page, [49, 49], [12877, 12878], 0);
    else await assertPair(page, [48, 49]);
    const end = await cornerPair(page);
    expect(end.effects).toBe(1);
    if (fits) expect(end.members[0].endCode).toBe(20);
    for (const member of end.members) expect(Math.max(Math.abs(member.pelvis.x), Math.abs(member.pelvis.z))).toBeLessThan(230);
    const gap = await previewElement(page).evaluate(element =>
      (element as PreviewElement).__vueParentComponent.setupState.strikePreview.namedGap());
    expect(gap).toBeNull();
    await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(fits ? "ground-158-release-german-suplex.png" : "ground-158-fallback-242.png") });
    checkRuntime();
  });
}

for (const outcome of ["kick-out", "release", "missing referee count"] as const) {
  test(`real knockdown and sandbox cover play entry and hold through ${outcome}`, async ({ page }) => {
    const checkRuntime=await loadPreview(page);
    await approachDownedAustin(page);
    const referee=page.getByRole("checkbox", {name:"Sandbox referee count 0"});
    await expect(referee).not.toBeChecked();
    if (outcome !== "missing referee count") await referee.check();
    await page.getByRole("button", {name:"Sandbox cover focused opponent"}).click();
    await assertPair(page, [68, 69], [12256, 12257], 0);
    const austin=players(page).nth(1);
    await expect(austin.getByText(/^Pin entry · timer \d+$/)).toBeVisible();
    await step(page, 16);
    await assertPair(page, [68, 69], [12258, 12259], 0);
    await expect(page.getByRole("status")).toHaveCount(0);

    if (outcome === "missing referee count") {
      await step(page);
      await expect(page.getByRole("status")).toContainText("Missing referee count");
      await expect(stepButton(page)).toBeDisabled();
      await assertPair(page, [68, 69], [12258, 12259]);
    } else if (outcome === "kick-out") {
      await control(page, 1);
      await tap(page, "KeyK");
      const timer=austin.getByText(/^Pin hold · timer \d+$/);
      const remaining=Number((await timer.innerText()).split(" ").at(-1));
      await step(page, remaining);
      await expect(timer).toHaveText("Pin hold · timer 0");
      await step(page);
      await assertPair(page, [68, 69], [12260, 12261], 0);
      await step(page, 38);
      await assertPair(page, [49, 49], [12520, 12520]);
    } else {
      await page.getByRole("button", {name:"Sandbox release cover"}).click();
      await step(page);
      await assertPair(page, [68, 69], [12262, 12263], 0);
      await step(page, 36);
      await assertPair(page, [48, 49], [12519, 12520]);
    }
    checkRuntime();
  });
}

async function startRearGrab(page: Page): Promise<void> {
  await control(page, 1);
  await tap(page, "Slash");
  await control(page, 0);
  await walk(page, "KeyW", 7);
  await walk(page, "KeyD", 12);
  await tap(page, "KeyK");
  await expect(motion(players(page).nth(0))).toContainText("animation 11892 / 1");
}

async function reverseLockup(page: Page, actorIndex = 0): Promise<void> {
  await control(page, 1-actorIndex);
  await tap(page, "BracketRight");
  await control(page, actorIndex);
}

async function releaseRearLockup(page: Page, actorFile: number, length: number): Promise<void> {
  const [rock,austin] = [players(page).nth(0),players(page).nth(1)];
  const before = await position(austin);
  await tap(page, "BracketRight");
  await assertPair(page, [81,82], [actorFile,actorFile+1]);
  await step(page,length);
  await assertPair(page,[48,48],[12519,12519]);
  const after = await position(austin);
  expect(after.yaw-before.yaw).toBeCloseTo(180,1);
  const actorYaw = (await position(rock)).yaw;
  await step(page);
  await assertPair(page,[1,1]);
  expect((await position(austin)).yaw).toBe(after.yaw);
  expect((await position(rock)).yaw).toBe(actorYaw);
}

test("real rear grab selects a back move, breaks off facing front and allows the defender's immediate counter", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByRole("textbox", { name: "Match seed" }).fill("7");
  await reset(page);
  await startRearGrab(page);
  await step(page, 18);
  await assertPair(page,[81,82],[11909,11910],6);
  await assertPlacement(page,70,0);
  await tap(page,"KeyK");
  await step(page);
  await assertPair(page,[85,86],[14380,14381]);
  // The receiver advances on the selection tick and adds 8 u of authored travel.
  await expect(motion(players(page).nth(1))).toContainText("animation 14381 / 1");
  await assertPlacement(page,47,0);

  await reset(page);
  await startRearGrab(page);
  await step(page,18);
  await releaseRearLockup(page,11911,38);

  await reset(page);
  await startRearGrab(page);
  await step(page,17);
  await reverseLockup(page);
  await tap(page,"KeyK");
  await step(page);
  await assertPair(page,[86,85],[14764,14763]);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

async function startCornerLockup(page: Page, code: 7 | 8, actorIndex = 0, strong = false): Promise<void> {
  // Seed only the positional-stun precondition through the development Vue
  // instance. Code 8 has no incoming sandbox move in the recovered source table.
  await page.locator("main.sandbox").evaluate((element, {code,actorIndex,strong}) => {
    const { match, refresh, strikePreview } = (element as HTMLElement & {
      __vueParentComponent: { setupState: { match: Match; refresh: () => void; strikePreview: StrikePreview } };
    }).__vueParentComponent.setupState;
    const actor = match.wrestlers[actorIndex], target = match.wrestlers[1-actorIndex];
    Object.assign(target.body!.position,{x:230,y:90,z:230});
    strikePreview.condition.set(target,{health:100});
    target.setEndPosture(code);
    match.setState(target,24);
    const yaw = target.body!.yaw-(code===7?180:0);
    const distance = strong ? 115 : 142;
    Object.assign(actor.body!.position,{
      x:target.body!.position.x-Math.sin(yaw*Math.PI/180)*distance,
      y:90,
      z:target.body!.position.z-Math.cos(yaw*Math.PI/180)*distance,
    });
    actor.body!.yaw=yaw;
    actor.body!.focus=target;
    actor.body!.previousPosition={...actor.body!.position};
    refresh();
  }, {code,actorIndex,strong});
  const target = players(page).nth(1-actorIndex);
  await expect(state(target)).toHaveText("24");
  if (code===7) await step(page, 18);
  await expect(motion(target)).toContainText(`animation ${code===7?12056:12057} /`);
  const anchor = await position(target);
  await control(page,actorIndex);
  if (strong) await walk(page,"KeyK",8);
  else await tap(page,"KeyK");
  await step(page,strong?26:18);
  const [actorFile,targetFile] = code===7 ? [11913,11914] : [11917,11918];
  if (actorIndex===0) await assertPair(page,[81,82],[actorFile,targetFile]);
  else await assertPair(page,[82,81],[targetFile,actorFile]);
  expect(await position(target)).toEqual(anchor);
  await assertPlacement(page,code===7?70:38,code===7?180:0,actorIndex);
}

test("real front corner grab anchors for flurry and plays the style-0 t9 response", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByRole("textbox", { name: "Match seed" }).fill("7");
  await reset(page);
  await startCornerLockup(page,7,1,true);
  await tap(page,"KeyL");
  await step(page);
  await assertPair(page,[86,85],[15559,15558]);
  await assertPlacement(page,70,180,1);

  await reset(page);
  await startCornerLockup(page,7);
  await reverseLockup(page);
  await tap(page,"KeyK");
  await step(page);
  await assertPair(page,[85,86],[15572,15573]);
  await expect(motion(players(page).nth(0))).toContainText("animation 15572 / 0");
  await step(page);
  await assertPair(page,[86,85],[15463,15462]);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real front-corner R releases both wrestlers at 48 frame zero and allows an immediate re-grab", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await startCornerLockup(page, 7);
  const before = await cornerPair(page);
  await tap(page, "BracketRight");
  const released = await cornerPair(page);
  expect(released.engagements).toBe(0);
  for (const [i, wrestler] of released.members.entries()) {
    expect(wrestler).toMatchObject({ state: 48, file: 12519, frame: 0, location: 1, position: { y: 90 }, yaw: before.members[i].yaw });
    expect(distance(wrestler.pelvis, before.members[i].pelvis)).toBeLessThan(1e-4);
  }
  expect(angleDifference(released.members[1].yaw, 225)).toBeCloseTo(0, 4);
  await step(page);
  await assertPair(page, [1, 1]);
  await tap(page, "KeyK");
  await expect(state(players(page).nth(0))).toHaveText("80");
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real strong front corner B plays both climb halves through the Superplex and mat landing", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await startCornerLockup(page, 7, 0, true);
  await tap(page, "KeyL");
  await step(page);
  const first = await cornerPair(page);
  expect(first).toMatchObject({ phase: "setup", effects: 0, members: [
    { state: 81, file: 12099, frame: 0, rootMotion: true, position: { y: 90 } },
    { state: 82, file: 12100, frame: 0, rootMotion: true, position: { y: 90 } },
  ] });
  // A late defender R and actor R cannot roll a reversal or release during setup.
  await reverseLockup(page);
  await tap(page, "BracketRight");
  await combatUpdates(page, 77);
  const last = await cornerPair(page);
  expect(last).toMatchObject({
    phase: "setup", pickTimer: first.pickTimer, reversal: { rolled: false }, effects: 0,
    members: [{ state: 81, file: 12099, frame: 79 }, { state: 82, file: 12100, frame: 79 }],
  });
  expect(last.members.every(w => w.pelvis.y > 200)).toBe(true);
  await step(page);
  await assertPair(page, [85, 86], [15600, 15601], 0);
  await assertPlacement(page, 64, 180);
  await untilCornerEnds(page, 110);
  expect(await cornerPair(page)).toMatchObject({ effects: 1, members: [
    { state: 49, endCode: 20, location: 1, position: { y: 90 } },
    { state: 49, endCode: 38, location: 1, position: { y: 90 } },
  ] });
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

for (const reverse of [false, true]) {
  test(`real strong rear corner A climbs to Super Back Drop${reverse ? ", swaps at t9 and climbs down from the adopted perch" : " and lands on the mat"}`, async ({ page }) => {
    const checkRuntime = await loadPreview(page);
    if (reverse) await page.getByRole("textbox", { name: "Match seed" }).fill("7");
    await reset(page);
    await startCornerLockup(page, 8, 0, true);
    const lockup = await cornerPair(page);
    if (reverse) {
      await reverseLockup(page);
      expect((await cornerPair(page)).reversal).toMatchObject({ rolled: true, reversed: true });
    }
    await tap(page, "KeyK");
    await step(page);
    expect(await cornerPair(page)).toMatchObject({ phase: "setup", effects: 0, members: [
      { state: 81, file: 12101, frame: 0, rootMotion: false, position: lockup.members[0].position },
      { state: 82, file: 12102, frame: 0, rootMotion: false, position: lockup.members[1].position },
    ] });
    await combatUpdates(page, 111);
    const last = await cornerPair(page);
    expect(last).toMatchObject({ phase: "setup", effects: 0, members: [
      { state: 81, file: 12101, frame: 111, position: lockup.members[0].position },
      { state: 82, file: 12102, frame: 111, position: lockup.members[1].position },
    ] });
    expect(last.members.every(w => w.pelvis.y > 200)).toBe(true);
    await step(page);
    await assertPair(page, [85, 86], [15698, 15699], 0);
    await assertPlacement(page, 38, 0);
    const move = await cornerPair(page);
    expect(distance(move.members[0].pelvis, last.members[0].pelvis)).toBeLessThan(7);
    expect(distance(move.members[1].pelvis, last.members[1].pelvis)).toBeLessThan(5);
    if (reverse) {
      expect(move.reversal).toMatchObject({ frontPending: true, swapDone: false });
      await step(page);
      await assertPair(page, [86, 85], [15705, 15704]);
      const swapped = await cornerPair(page);
      expect(swapped.reversal).toMatchObject({ frontPending: false, swapDone: true });
      expect(distance(swapped.members[1].pelvis, move.members[1].pelvis)).toBeLessThan(10);
      await untilCornerEnds(page, 70);
      const perched = await cornerPair(page);
      expect(perched).toMatchObject({ effects: 1, members: [
        { state: 49, location: 1, position: { y: 90 } },
        { state: 10, step: 3, file: 12092, location: 0x800, position: { y: 90 } },
      ] });
      expect(perched.members[1].pelvis.y).toBeCloseTo(267, 0);
      await control(page, 1);
      await tap(page, "BracketRight");
      expect((await cornerPair(page)).members[1]).toMatchObject({ state: 10, step: 4, file: 12089 });
      await stepUntil(page, players(page).nth(1), 1, 50);
      expect((await cornerPair(page)).members[1]).toMatchObject({ location: 1, position: { y: 90 } });
    } else {
      await untilCornerEnds(page, 140);
      expect(await cornerPair(page)).toMatchObject({ effects: 1, members: [
        { state: 48, location: 1, position: { y: 90 } },
        { state: 49, location: 1, position: { y: 90 } },
      ] });
    }
    await expect(page.getByRole("status")).toHaveCount(0);
    checkRuntime();
  });
}

for (const resisted of [false, true]) {
  test(`real front-corner C-Down ${resisted ? "resists the whip and returns both wrestlers to stance" : "opens the opposite-corner grapple after the arrival turn"}`, async ({ page }) => {
    const checkRuntime = await loadPreview(page);
    await page.getByRole("textbox", { name: "Match seed" }).fill("7");
    await reset(page);
    if (!resisted) {
      // The default P3 spawn is directly in the forced-run lane.
      await previewElement(page).evaluate(element => {
        const { match } = (element as PreviewElement).__vueParentComponent.setupState;
        const body = match.wrestlers[2].body!;
        body.position.z = 110;
        body.commitPose(true);
      });
    }
    await startCornerLockup(page, 7, 0, resisted);
    if (resisted) {
      await reverseLockup(page);
      expect((await cornerPair(page)).reversal).toMatchObject({ rolled: true, reversed: true });
    }
    await tap(page, "Period");
    await assertPair(page, [11, 12], resisted ? [11993, 11994] : [11991, 11992], 0);
    if (resisted) {
      await combatUpdates(page, 97);
      await assertPair(page, [11, 12], [11993, 11994], 97);
      await step(page);
      await assertPair(page, [48, 48], [12519, 12519]);
      expect(await cornerPair(page)).toMatchObject({ engagements: 0, members: [
        { location: 1, position: { y: 90 } }, { location: 1, position: { y: 90 } },
      ] });
      await step(page);
      await assertPair(page, [1, 1]);
    } else {
      await combatUpdates(page, 33);
      const beforeChain = await cornerPair(page);
      await step(page);
      await assertPair(page, [11, 12], [11983, 11984], 0);
      const chained = await cornerPair(page);
      for (const [i, wrestler] of chained.members.entries()) {
        expect(distance(wrestler.pelvis, beforeChain.members[i].pelvis)).toBeLessThan(15);
      }
      await combatUpdates(page, 16);
      const beforeLaunch = (await cornerPair(page)).members[1].pelvis;
      await step(page);
      await assertPair(page, [48, 3], [11983, 11839]);
      const launched = (await cornerPair(page)).members[1];
      expect(distance(launched.pelvis, beforeLaunch)).toBeLessThan(15);
      expect(launched.run.bits & 0x20).toBe(0x20);
      expect(launched.run).toMatchObject({ corner: 2, strongWhip: false });
      expect(angleDifference(launched.yaw, -135)).toBeCloseTo(0, 3);
      expect(angleDifference(bearing(launched.run.direction), -135)).toBeCloseTo(0, 3);
      await control(page, 1);
      await tap(page, "Period");
      await expect(state(players(page).nth(1))).toHaveText("3");
      expect((await cornerPair(page)).members[1].run.bits & 0x20).toBe(0x20);
      await stepUntil(page, players(page).nth(1), 25, 80);
      expect((await combatPose(page, 1)).file).toBe(12055);
      const seatAttacker = () => previewElement(page).evaluate(element => {
        const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
        const [actor, receiver] = match.wrestlers;
        strikePreview.condition.set(receiver, { health: 100 });
        actor.body!.yaw = -135;
        actor.body!.focus = receiver;
        actor.body!.rebasePelvis({ x: receiver.body!.pelvis.x + 72 * Math.SQRT1_2, z: receiver.body!.pelvis.z + 72 * Math.SQRT1_2 });
        actor.body!.commitPose(true);
        refresh();
      });
      await control(page, 0);
      await seatAttacker();
      await tap(page, "KeyK");
      await combatUpdates(page, 12);
      await assertPair(page, [80, 25], [11892, 12055]);
      expect((await cornerPair(page)).engagements).toBe(0);
      await stepUntil(page, players(page).nth(1), 24, 8);
      expect((await combatPose(page, 1)).file).toBe(12056);
      expect(distance((await cornerPair(page)).members[1].position, { x: -230, z: -230 })).toBeCloseTo(56.6);
      await stepUntil(page, players(page).nth(0), 1, 25);
      await seatAttacker();
      await tap(page, "KeyK");
      await stepUntil(page, players(page).nth(0), 81, 16);
      await assertPair(page, [81, 82], [11913, 11914]);
    }
    await expect(page.getByRole("status")).toHaveCount(0);
    checkRuntime();
  });
}

test("real C-Right and B mash win Test of Strength against CPU and play the Salto", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await expect(stepButton(page)).toBeEnabled();
  const p2Control = page.getByRole("combobox", { name: "P2 control", exact: true });
  await p2Control.selectOption("idle");
  await walk(page, "KeyD", 11);
  await tap(page, "KeyK");
  await combatUpdates(page, 18);
  await assertPair(page, [81, 82], [11905, 11906]);
  expect((await cornerPair(page)).phase).toBe("picking");
  await p2Control.selectOption("cpu");
  await page.getByLabel("P2 difficulty").selectOption("easy");
  await tap(page, "Slash");
  await expect(stepButton(page)).toBeEnabled();
  await step(page);
  await assertPair(page, [1000, 1001], [11945, 11946], 0);
  await combatUpdates(page, 48);
  await assertPair(page, [1002, 1003], [11947, 11948], 0);
  const meter = page.getByLabel("Test of Strength", { exact: true });
  await expect(meter).toBeVisible();
  await expect(meter).toHaveAttribute("aria-valuetext", "Even");
  await combatUpdates(page, 1);
  await expect(meter).toHaveAttribute("aria-valuetext", "P2 +8.0");
  for (let press = 0; press < 24 && (await combatPose(page, 0)).state === 1002; press++) {
    await tap(page, "KeyL");
    if ((await combatPose(page, 0)).state === 1002) await combatUpdates(page, 2);
  }
  await assertPair(page, [85, 86], [15456, 15457], 0);
  const blended = await previewElement(page).evaluate(element => {
    const renderer = (element as PreviewElement).__vueParentComponent.exposed.getCombatRenderer()!;
    renderer.render(.5);
    return renderer.inspect().map(rig => rig.blending);
  });
  expect(blended).toEqual([true, true]);
  await expect(meter).toHaveCount(0);
  await untilCornerEnds(page, 110);
  await assertPair(page, [49, 49]);
  expect((await cornerPair(page)).members.map(w => w.endCode)).toEqual([20, 20]);
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  checkRuntime();
});

test("real C-Left chains a front lock-up spin into a back lock-up spin", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await expect(stepButton(page)).toBeEnabled();
  await page.getByRole("combobox", { name: "P2 control", exact: true }).selectOption("idle");
  await walk(page, "KeyD", 11);
  await tap(page, "KeyK");
  await combatUpdates(page, 18);
  await assertPair(page, [81, 82], [11905, 11906]);
  expect((await cornerPair(page)).phase).toBe("picking");

  await tap(page, "Comma");
  await expect(stepButton(page)).toBeEnabled();
  await step(page);
  await assertPair(page, [1006, 1007], [11929, 11930], 0);
  await combatUpdates(page, 26);
  await assertPair(page, [81, 82], [11909, 11910]);
  expect((await cornerPair(page)).phase).toBe("picking");

  await tap(page, "Comma");
  await expect(stepButton(page)).toBeEnabled();
  await step(page);
  await assertPair(page, [1006, 1007], [11933, 11934], 0);
  await combatUpdates(page, 36);
  await assertPair(page, [81, 82], [11905, 11906]);
  expect((await cornerPair(page)).phase).toBe("picking");
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  checkRuntime();
});

test("real standing C-Left spins a dazed opponent and preserves the stun countdown", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await expect(stepButton(page)).toBeEnabled();
  await page.getByRole("combobox", { name: "P2 control", exact: true }).selectOption("idle");
  const stunAtPress = await previewElement(page).evaluate(element => {
    const { match, refresh, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, receiver] = match.wrestlers;
    actor.body!.focus = receiver;
    actor.body!.yaw = 0;
    receiver.body!.yaw = 180;
    actor.body!.rebasePelvis({ x: 0, z: -37 });
    receiver.body!.rebasePelvis({ x: 0, z: 37 });
    strikePreview.condition.set(receiver, { health: 100 });
    strikePreview.timers.startStun(receiver, { type: 4 });
    match.setState(receiver, 50);
    refresh();
    return strikePreview.timers.snapshot(receiver).stun;
  });
  await tap(page, "Comma");
  await assertPair(page, [151, 152], [11929, 11930], 0);
  await combatUpdates(page, 20);
  await assertPair(page, [48, 50]);
  expect((await combatPose(page, 1)).stun).toBe(stunAtPress - 21);
  await combatUpdates(page, 1);
  await assertPair(page, [1, 50]);
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  checkRuntime();
});

test("real gamepad R dodges a rear strike while staggering", async ({ page }) => {
  await addGamepads(page, [{ index: 1, id: "Counter Pad" }]);
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await page.getByLabel("P2 Assigned Device").selectOption({ label: "Gamepad #2 · Counter Pad" });
  await page.getByRole("textbox", { name: "Match seed" }).fill("7");
  await reset(page);

  const stageRearStrike = () => previewElement(page).evaluate(async element => {
    const catalogPath = "/src/data/combat/catalog.ts";
    const { combatCatalog } = await import(/* @vite-ignore */ catalogPath);
    const { match, refresh, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, target] = match.wrestlers;
    actor.body!.focus = target;
    actor.body!.yaw = target.body!.yaw = 0;
    match.reactToStrike(target, {
      attacker: actor, slot: 172, flags: 1, resultFlags: 0, size: "stagger", file: 12543,
      damagePending: false, freshCut: false, quickRecoveryRolled: false, record: combatCatalog.records.get(1535)!,
    });
    // Start outside the close-range B selection, then place the kick at contact range during wind-up.
    Object.assign(actor.body!.position, { x: 0, z: -142 });
    target.body!.rebasePelvis({ x: 0, z: 0 });
    strikePreview.condition.set(target, { health: 100 });
    strikePreview.timers.startStun(target, { type: 4 });
    refresh();
  });
  const snapshot = () => previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, target] = match.wrestlers;
    const strikes = strikePreview.combat.strikes;
    const attack = strikes.activeMove(actor) ? strikes.instance(actor) : null;
    return {
      rng: match.rng.stateHex, effects: strikePreview.strikeEffects,
      health: strikePreview.condition.snapshot(target).health, stun: strikePreview.timers.snapshot(target).stun,
      state: target.state, file: target.body!.animation!.clip.file, frame: target.frame,
      position: { ...target.body!.position }, yaw: target.body!.yaw,
      framesToContact: attack && attack.timing.windowBegin - actor.frame,
      connected: attack?.connected ?? false,
    };
  });
  const windUpStrike = async () => {
    await tap(page, "KeyL");
    const slot = await previewElement(page).evaluate(element => {
      const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
      const [actor] = match.wrestlers;
      Object.assign(actor.body!.position, { x: 0, z: -83 });
      return strikePreview.combat.strikes.instance(actor).move.slot;
    });
    expect(slot).toBe(174);
    const ready = await snapshot();
    expect(ready.framesToContact).toBeGreaterThanOrEqual(2);
    // Give P2 one sample before the first hit-window update regardless of turn order.
    await combatUpdates(page, ready.framesToContact! - 2);
    expect((await snapshot()).connected).toBe(false);
  };
  const finishContact = async () => {
    let current = await snapshot();
    for (let i = 0; i < 4 && !current.connected; i++) {
      await combatUpdates(page, 1);
      current = await snapshot();
    }
    expect(current.connected).toBe(true);
    return current;
  };

  const expectedRng = new SeededRng(7n);
  await stageRearStrike();
  await windUpStrike();
  const before = await snapshot();
  expect(before).toMatchObject({ state: 53, rng: expectedRng.stateHex, health: 100 });
  expect(expectedRng.roll(500)).toBe(true);
  await gamepadInput(page, 1, { buttons: { 5: 1 } });
  const dodge = await finishContact();
  expect(dodge).toMatchObject({ state: 104, file: 11887, rng: expectedRng.stateHex, health: 100, stun: 0, effects: 0 });
  await gamepadInput(page, 1, { buttons: { 5: 0 } });
  await combatUpdates(page, 27 - dodge.frame);
  expect(await snapshot()).toMatchObject({ state: 104, frame: 27 });
  await combatUpdates(page, 1);
  const finish = await snapshot();
  expect(finish).toMatchObject({ state: 48, file: 12519, rng: expectedRng.stateHex, health: 100, effects: 0 });
  expect(Math.abs(distance(dodge.position, finish.position) - 219.2)).toBeLessThan(5);
  expect(angleDifference(finish.yaw, dodge.yaw - 149.765625)).toBeCloseTo(0, 6);
  await combatUpdates(page, 1);
  expect((await snapshot()).state).toBe(1);
  await stepUntil(page, players(page).nth(0), 1, 30);

  await stageRearStrike();
  await windUpStrike();
  expect((await snapshot()).rng).toBe(expectedRng.stateHex);
  // The ordinary reaction consumes its own draw. Released R adds no counter draw.
  expectedRng.draw();
  expect(await finishContact()).toMatchObject({ rng: expectedRng.stateHex });
  await combatUpdates(page, 1);
  const hit = await snapshot();
  expect([45, 53]).toContain(hit.state);
  expect(hit.effects).toBe(1);
  expect(hit.health).toBeLessThan(100);
  expect(hit.rng).toBe(expectedRng.stateHex);
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  checkRuntime();
});

// HANDLING-STATES-SPEC §9: Big Boss Man's Rope Drop Clothesline lifts in 85/86, carries in 89/90 and lands 48/49.
test("real strong front grab and Up carry Big Boss Man's Rope Drop Clothesline through 89/90 to 48/49", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await expect(stepButton(page)).toBeEnabled();
  await page.getByRole("combobox", { name: "P2 control", exact: true }).selectOption("idle");
  // The Sandbox selects models only, so P1 takes Big Boss Man's own profile and moveset here.
  await previewElement(page).evaluate(async element => {
    const module = "/src/data/combat/singlesRoster.ts";
    const { singlesRosterRecord } = await import(/* @vite-ignore */ module);
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const boss = singlesRosterRecord("big-boss-man");
    Object.assign(match.wrestlers[0], { profile: boss.profile, moveset: boss.moveset });
    refresh();
  });
  const carry = () => previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, receiver] = match.wrestlers;
    return {
      states: [actor.state, receiver.state], files: [actor.body!.animation!.clip.file, receiver.body!.animation!.clip.file],
      phase: strikePreview.carries.snapshot(actor)?.phase ?? null, health: strikePreview.condition.snapshot(receiver).health,
      effects: strikePreview.pairedEffects, gap: strikePreview.handoffReason,
    };
  });
  const rock = players(page).nth(0);
  await walk(page, "KeyD", 17);
  await walk(page, "KeyK", 8);
  await expect(state(rock)).toHaveText("80");
  await stepUntil(page, rock, 81, 40);
  await assertPair(page, [81, 82], [11905, 11906], 0);
  await combatUpdates(page, 6);
  await assertPair(page, [81, 82], [11905, 11906], 6);
  const start = await carry();

  await page.keyboard.down("KeyW");
  try { await tap(page, "KeyK"); }
  finally { await page.keyboard.up("KeyW"); }
  await expect(stepButton(page)).toBeEnabled();
  await step(page);
  await assertPair(page, [85, 86], [13475, 13476]);

  const trace = [await carry()];
  for (let i = 0; i < 300 && trace.at(-1)!.states[0] !== 48; i++) {
    await combatUpdates(page, 1);
    trace.push(await carry());
  }
  const phases = trace.map(row => `${row.states.join("/")} ${row.files.join("/")}${row.phase ? ` ${row.phase}` : ""}`)
    .filter((row, i, rows) => i === 0 || rows[i - 1] !== row);
  expect(phases).toEqual([
    "85/86 13475/13476", "89/90 13477/13478 loop", "89/90 13479/13480 finish", "48/49 12519/12881",
  ]);
  await assertPair(page, [48, 49], [12519, 12881]);
  // HS-D11: the receiver's HP drops once, at the finish, through one paired effect.
  const drops = trace.filter((row, i) => row.health < (i === 0 ? start.health : trace[i - 1].health));
  expect(drops).toHaveLength(1);
  expect(drops[0].states).toEqual([48, 49]);
  expect([start.effects, trace.at(-1)!.effects]).toEqual([0, 1]);
  expect(trace.every(row => row.gap === null)).toBe(true);
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  checkRuntime();
});

test("real mid-rope grab and diagonal C-Down whip to the far turnbuckle", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await previewElement(page).evaluate(element => {
    const { match, refresh, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const receiver = match.wrestlers[1];
    Object.assign(receiver.body!.position, { x: 100, y: 90, z: 230 });
    strikePreview.condition.set(receiver, { health: 100 });
    match.setState(receiver, 23);
    refresh();
  });
  await combatUpdates(page, 19);
  expect(await combatPose(page, 1)).toMatchObject({ state: 23, file: 12148, location: 1 });
  await previewElement(page).evaluate(element => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, receiver] = match.wrestlers;
    Object.assign(actor.body!.position, { x: 100, y: 90, z: receiver.body!.position.z - 142 });
    actor.body!.yaw = 0;
    actor.body!.focus = receiver;
    actor.body!.previousPosition = { ...actor.body!.position };
    refresh();
  });
  await control(page, 0);
  await tap(page, "KeyK");
  await combatUpdates(page, 18);
  await assertPair(page, [81, 82], [11913, 11914]);
  expect((await cornerPair(page)).phase).toBe("picking");
  await page.keyboard.down("KeyD");
  await page.keyboard.down("KeyS");
  try { await tap(page, "Period"); }
  finally {
    await page.keyboard.up("KeyS");
    await page.keyboard.up("KeyD");
  }
  await assertPair(page, [11, 12], [11991, 11992], 0);
  await combatUpdates(page, 34);
  await assertPair(page, [11, 12], [11983, 11984], 0);
  await combatUpdates(page, 17);
  await assertPair(page, [48, 3], [11983, 11839]);
  expect((await cornerPair(page)).members[1].run.corner).toBe(1);
  for (let update = 0; update < 80 && (await combatPose(page, 1)).state === 3; update++) await combatUpdates(page, 1);
  expect(await combatPose(page, 1)).toMatchObject({ state: 25, file: 12055 });
  for (let update = 0; update < 40 && (await combatPose(page, 1)).state === 25; update++) await combatUpdates(page, 1);
  const arrived = await combatPose(page, 1);
  expect(arrived).toMatchObject({ state: 24, file: 12056, endCode: 7, location: 1 });
  expect(distance(arrived.position, { x: 230, z: -230 })).toBeCloseTo(56.6);
  expect(await page.getByRole("status").count()).toBe(0);
  checkRuntime();
});

test("real back corner grab plays Forearm Smash, chains the swap to Rock's 85 and breaks off into stance", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByRole("textbox", { name: "Match seed" }).fill("7");
  await reset(page);
  await startCornerLockup(page,8);
  await tap(page,"KeyK");
  await step(page);
  await assertPair(page,[85,86],[15706,15707]);
  const [actor,receiver] = await Promise.all([0,1].map(index => position(players(page).nth(index))));
  expect(receiver.yaw).toBe(actor.yaw);
  // The receiving pose reaches over the top rope and gets a wall adjustment.
  expect(Math.max(Math.abs(receiver.x),Math.abs(receiver.z))).toBeLessThan(230);
  await expect(motion(players(page).nth(1))).toContainText("location 1");

  await reset(page);
  await startCornerLockup(page,8,1);
  await reverseLockup(page,1);
  await tap(page,"KeyK");
  await step(page);
  await assertPair(page,[86,85],[15707,15706]);
  await expect(motion(players(page).nth(1))).toContainText("animation 15706 / 0");
  await step(page);
  await assertPair(page,[85,86],[15700,15701]);
  await step(page,26);
  await assertPair(page,[85,86],[14767,14768]);
  await stepUntil(page,players(page).nth(0),81,36);
  await assertPair(page,[81,82]);

  await reset(page);
  await startCornerLockup(page,8);
  await releaseRearLockup(page,11919,42);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real standing L counters a front grab into 48/51 and rear contact bypasses it", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page,0);
  await walk(page,"KeyD",17);
  await tap(page,"KeyK");
  await step(page,10);
  await control(page,1);
  await tap(page,"BracketLeft");
  await assertPair(page,[80,107],[11892,11878]);
  await step(page);
  await assertPair(page,[109,108],[11859,11858]);
  await stepUntil(page,players(page).nth(0),51,18);
  await assertPair(page,[51,48],[12562,12519]);
  await expect(players(page).nth(0).getByText(/^Stun timer [1-9]\d*$/)).toBeVisible();

  await reset(page);
  await startRearGrab(page);
  await step(page,10);
  await control(page,1);
  await tap(page,"BracketLeft");
  await assertPair(page,[80,107],[11892,11878]);
  await step(page);
  await assertPair(page,[81,82],[11909,11910],0);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real C-Up reaches the apron and floor, then held Run slides back onto the mat", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0), trace = motion(rock);
  await page.keyboard.down("KeyW");
  try {
    await step(page, 30);
    await tap(page, "Semicolon");
  } finally { await page.keyboard.up("KeyW"); }
  await expect(state(rock)).toHaveText("110");
  await expect(trace).toContainText("animation 12109 / 0");
  await step(page, 24);
  await expect(trace).toContainText("animation 12110 / 0");
  await step(page, 33);
  await expect(state(rock)).toHaveText("1");
  await expect(trace).toContainText("z 265.0 · yaw 180.0° · y 0.00 m");
  await expect(trace).toContainText("animation 11745 / 0 · location 2");
  const apronX = Number((await trace.innerText()).match(/^x ([\d.-]+)/)![1]);
  await walk(page, "KeyD", 4);
  await expect(trace).toContainText(`x ${(apronX + 12).toFixed(1)} · z 265.0 · yaw 180.0°`);
  await expect(trace).toContainText("animation 11757");
  await step(page);
  await expect(trace).toContainText("animation 11745");

  await page.keyboard.down("KeyW");
  try { await tap(page, "Semicolon"); }
  finally { await page.keyboard.up("KeyW"); }
  await expect(state(rock)).toHaveText("110");
  await expect(trace).toContainText("animation 12128 / 0");
  await step(page, 26);
  await expect(trace).toContainText("yaw 180.0° · y -0.90 m");
  await expect(trace).toContainText("location 4");
  await step(page);
  await page.keyboard.down("KeyS");
  await page.keyboard.down("Period");
  try {
    for (let i = 0; i < 9 && await state(rock).textContent() !== "155"; i++) await step(page);
  } finally {
    await page.keyboard.up("Period");
    await page.keyboard.up("KeyS");
  }
  await expect(state(rock)).toHaveText("155");
  await expect(trace).toContainText("animation 11853 / 0 · location 4");
  await step(page, 35);
  await expect(state(rock)).toHaveText("48");
  await expect(trace).toContainText("y 0.00 m");
  await expect(trace).toContainText("location 1");
  await step(page);
  await expect(state(rock)).toHaveText("1");
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real running L plays the duck-around in 3 step 4 and finishes facing back through 48", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0), trace = motion(rock);
  await page.keyboard.down("KeyS");
  try { await tap(page, "Period"); }
  finally { await page.keyboard.up("KeyS"); }
  await expect(state(rock)).toHaveText("3");
  await expect(trace).toContainText("yaw 180.0°");
  const startZ = Number((await trace.innerText()).match(/z ([\d.-]+)/)![1]);
  await tap(page, "BracketLeft");
  await expect(rock.locator(".state")).toHaveText("State 3 · step 4");
  await expect(trace).toContainText("animation 11850 / 0");
  await step(page, 9);
  await expect(trace).toContainText("animation 11850 / 9");
  await step(page);
  await expect(trace).toContainText("animation 11851 / 0");
  await step(page, 14);
  await expect(trace).toContainText("animation 11851 / 14");
  await step(page);
  await expect(state(rock)).toHaveText("48");
  await expect(trace).toContainText("yaw 360.0°");
  const finishZ = Number((await trace.innerText()).match(/z ([\d.-]+)/)![1]);
  expect(startZ - finishZ).toBeCloseTo(137.5, 0);
  await step(page);
  await expect(state(rock)).toHaveText("1");
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

async function stepUntil(page: Page, player: Locator, leaf: number, limit: number): Promise<void> {
  for (let i = 0; i < limit && await state(player).textContent() !== String(leaf); i++) await step(page);
  await expect(state(player)).toHaveText(String(leaf));
}

const previewElement = (page: Page) => page.locator("main.sandbox");

function cornerPair(page: Page) {
  return previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const wrestlers = match.wrestlers.slice(0, 2), pair = wrestlers[0].engagement;
    return {
      phase: pair ? strikePreview.grapples.lockupPhase(pair)?.phase : null,
      pickTimer: pair?.pickTimer, reversal: pair?.reversal,
      engagements: match.engagements.length, effects: strikePreview.pairedEffects,
      members: wrestlers.map(w => {
        const body = w.body!;
        return {
          state: w.state, step: w.step, frame: w.frame, file: body.animation!.clip.file, endCode: w.lastEndCode,
          rootMotion: body.animation!.rootMotion, position: body.position, pelvis: body.pelvis,
          location: body.loc.bits, yaw: body.yaw, run: body.run,
        };
      }),
    };
  });
}

async function untilCornerEnds(page: Page, limit: number) {
  for (let i = 0; i < limit && (await cornerPair(page)).engagements > 0; i++) await combatUpdates(page, 1);
  expect((await cornerPair(page)).engagements).toBe(0);
}

async function combatUpdates(page: Page, count: number): Promise<void> {
  await expect(stepButton(page)).toBeEnabled();
  await stepButton(page).evaluate(async (element, updates) => {
    for (let i = 0; i < updates; i++) {
      (element as HTMLButtonElement).click();
      await Promise.resolve();
    }
  }, count);
}

async function combatPose(page: Page, index: number) {
  return previewElement(page).evaluate((element, i) => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const w = match.wrestlers[i], b = w.body!, move = w.engagement?.move;
    return {
      state: w.state, step: w.step, frame: w.frame, file: b.animation!.clip.file,
      position: { ...b.position }, pelvisY: b.pelvis.y, side: b.loc.baseSide, location: b.loc.bits, yaw: b.yaw,
      slot: move?.move.slot ?? null, owner: move?.owner.index ?? null,
      endCode: w.lastEndCode, stun: strikePreview.timers.snapshot(w).stun, effects: strikePreview.pairedEffects,
    };
  }, index);
}

async function seedApronGrab(page: Page, actor: number, target: number, apronActor: boolean, special: boolean) {
  await previewElement(page).evaluate((element, settings) => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const actor = match.wrestlers[settings.actor], target = match.wrestlers[settings.target];
    for (const [w, apron] of [[actor, settings.apronActor], [target, !settings.apronActor]] as const) {
      const b = w.body!;
      Object.assign(b.position, { x: 0, z: apron ? 265 : 195 });
      b.loc.applyCode(apron ? 3 : 1, b.position);
      b.yaw = apron ? 180 : 0;
      b.focus = w === actor ? target : actor;
      b.loc.updateSides(b.position, b.pelvis);
    }
    if (settings.special) strikePreview.spirit.startSpecial(actor, true);
    match.rng.draw = () => 999;
    refresh();
  }, { actor, target, apronActor, special });
}

async function startApronGrab(page: Page, actor: number, target: number, apronActor: boolean, strong: boolean, special = false) {
  await seedApronGrab(page, actor, target, apronActor, special);
  await control(page, actor);
  if (strong) await walk(page, "KeyK", 8);
  else await tap(page, "KeyK");
  const attempt = apronActor ? (strong ? 11903 : 11902) : (strong ? 11893 : 11892);
  const loop = apronActor ? 11925 : 11921;
  await expect(motion(players(page).nth(actor))).toContainText(`animation ${attempt} / 1`);
  const contact = apronActor ? (strong ? 17 : 8) : (strong ? 20 : 13);
  await combatUpdates(page, contact - 1);
  const grabbed = await combatPose(page, actor);
  expect([grabbed.state, grabbed.file]).toEqual([81, loop]);
  expect((await combatPose(page, target)).file).toBe(loop + 1);
  await combatUpdates(page, 6);
  expect((await combatPose(page, apronActor ? actor : target)).position.z).toBeCloseTo(265);
  expect((await combatPose(page, apronActor ? target : actor)).position.z).toBeCloseTo(apronActor ? 180 : 192);
}

test("real ring and apron grabs pick slots 145, 146, 149, 150 and 151 and keep both landing surfaces", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  const cases = [
    { actor: 0, target: 1, apronActor: false, strong: false, special: false, slot: 145, file: 16827, ends: [1, 4], states: [48, 49] },
    { actor: 0, target: 1, apronActor: false, strong: true, special: true, slot: 146, file: 16825, ends: [1, 1], states: [49, 49] },
    { actor: 0, target: 1, apronActor: true, strong: false, special: false, slot: 149, file: 16841, ends: [2, 1], states: [48, 49] },
    { actor: 1, target: 0, apronActor: true, strong: true, special: false, slot: 150, file: 16837, ends: [4, 1], states: [48, 49] },
    { actor: 2, target: 1, apronActor: true, strong: true, special: true, slot: 151, file: 16853, ends: [4, 4], states: [48, 49] },
  ];
  for (const route of cases) {
    await reset(page);
    await startApronGrab(page, route.actor, route.target, route.apronActor, route.strong, route.special);
    if (route.special) await walk(page, "ArrowUp", 1);
    else await tap(page, "KeyL");
    await combatUpdates(page, 1);
    const start = await combatPose(page, route.actor), other = await combatPose(page, route.target);
    expect([start.state, other.state, start.slot, start.owner, start.file, other.file]).toEqual([
      85, 86, route.slot, route.actor, route.file, route.file + 1,
    ]);
    const remaining = await previewElement(page).evaluate((element, index) => {
      const { match } = (element as PreviewElement).__vueParentComponent.setupState;
      const move = match.wrestlers[index].engagement!.move!;
      return Math.max(move.actorClip.length - move.actor.frame, move.receiverClip.length - move.receiver.frame);
    }, route.actor);
    await combatUpdates(page, remaining - 1);
    const before = [await combatPose(page, route.actor), await combatPose(page, route.target)];
    await combatUpdates(page, 1);
    const after = [await combatPose(page, route.actor), await combatPose(page, route.target)];
    expect(after.map(pose => pose.state)).toEqual(route.states);
    expect(after.map(pose => pose.location)).toEqual(route.ends);
    expect(after.map(pose => pose.position.y)).toEqual(route.ends.map(location => location === 4 ? 0 : 90));
    for (const [index, pose] of after.entries()) expect(Math.abs(pose.pelvisY - before[index].pelvisY)).toBeLessThanOrEqual(3.001);
    expect(after[0].effects).toBe(1);
  }
  checkRuntime();
});

test("real defender R chooses immediate apron counters 148 and 152 and actor R re-bases both releases", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  for (const apronActor of [false, true]) {
    await reset(page);
    await startApronGrab(page, 0, 1, apronActor, false);
    await previewElement(page).evaluate(element => {
      const { match } = (element as PreviewElement).__vueParentComponent.setupState;
      let first = true;
      match.rng.draw = () => { const roll = first ? 0 : 999; first = false; return roll; };
    });
    await reverseLockup(page);
    await tap(page, "KeyL");
    await combatUpdates(page, 1);
    const counter = await combatPose(page, 1);
    expect([counter.state, counter.slot, counter.owner, counter.file]).toEqual(apronActor ? [85, 152, 1, 16859] : [85, 148, 1, 16831]);

    await reset(page);
    await startApronGrab(page, 0, 1, apronActor, false);
    await tap(page, "BracketRight");
    await assertPair(page, [81, 82], apronActor ? [11927, 11928] : [11923, 11924]);
    if (apronActor) {
      await combatUpdates(page, 40);
      expect((await combatPose(page, 0)).file).toBe(12559);
      await combatUpdates(page, 13);
    } else await combatUpdates(page, 32);
    await assertPair(page, [48, 48], apronActor ? [11745, 12519] : [12519, 11745]);
    await combatUpdates(page, 1);
    await assertPair(page, [1, 1], apronActor ? [11745, 11737] : [11737, 11745]);
  }
  checkRuntime();
});

test("real floor grab and diagonal whip lean the runner back against the barricade", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await startFloorLockup(page, false, true);
  await page.keyboard.down("KeyW");
  await page.keyboard.down("KeyD");
  try { await tap(page, "Period"); }
  finally {
    await page.keyboard.up("KeyD");
    await page.keyboard.up("KeyW");
  }
  await assertPair(page, [11, 12], [11981, 11982]);
  await combatUpdates(page, 45);
  await expect(state(players(page).nth(1))).toHaveText("3");
  await stepUntil(page, players(page).nth(1), 23, 26);
  const impact = await combatPose(page, 1);
  expect([impact.file, impact.location, impact.position.y]).toEqual([12147, 4, 0]);
  expect(angleDifference(impact.yaw, 270)).toBeCloseTo(0);
  const contact = await previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const contacts = match.wrestlers[1].body!.loc.touched;
    return strikePreview.motion.navigationGeometry().ringsideWalls.find(wall => contacts.includes(wall.id));
  });
  expect(contact).toMatchObject({ collision: "fixture", type: 8, normal: { x: -1, z: 0 } });
  await combatUpdates(page, 19);
  const lean = await combatPose(page, 1);
  expect([lean.state, lean.file, lean.location, lean.position.y]).toEqual([23, 12148, 4, 0]);
  expect(lean.stun).toBeGreaterThan(0);
  await combatUpdates(page, lean.stun + 1);
  expect((await combatPose(page, 1)).file).toBe(12149);
  await stepUntil(page, players(page).nth(1), 48, 22);
  expect((await combatPose(page, 1)).location).toBe(4);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("running with over-the-top bits and a heavy strike produce both rope falls in WebGL", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  for (const backward of [false, true]) {
    await reset(page);
    await control(page, 0);
    await previewElement(page).evaluate((element, strike) => {
      const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      const [rock, austin] = match.wrestlers;
      const b = rock.body!, target = austin.body!;
      // The clothesline travels right before impact. Start it from the
      // southwest so Austin is still facing into the ring at contact.
      Object.assign(b.position, { x: strike ? -34 : 0, z: strike ? 124 : 155 });
      Object.assign(target.position, { x: strike ? 0 : 110, z: strike ? 199 : 0 });
      b.yaw = strike ? 25 : 0; target.yaw = strike ? 205 : 180;
      b.focus = austin; target.focus = rock;
      match.rng.draw = () => 999;
      refresh();
    }, backward);
    if (backward) await walk(page, "KeyL", 8);
    else {
      await page.keyboard.down("KeyW");
      try { await tap(page, "Period"); }
      finally { await page.keyboard.up("KeyW"); }
      await previewElement(page).evaluate(element => {
        const { match } = (element as PreviewElement).__vueParentComponent.setupState;
        match.wrestlers[0].body!.run.bits |= 0x80; // The native setter is untraced.
      });
    }
    const index = backward ? 1 : 0;
    await stepUntil(page, players(page).nth(index), 112, backward ? 35 : 7);
    const fall = await combatPose(page, index);
    expect([fall.file, fall.location]).toEqual([backward ? 12144 : 12143, 1]);
    await combatUpdates(page, (backward ? 42 : 40) - 1);
    const before = await combatPose(page, index);
    await combatUpdates(page, 1);
    const finish = await combatPose(page, index);
    expect([finish.state, finish.location, finish.position.y, finish.endCode]).toEqual([49, 4, 0, backward ? 20 : 21]);
    expect(Math.abs(finish.pelvisY - before.pelvisY)).toBeLessThanOrEqual(3.001);
  }
  checkRuntime();
});

test("real South + Right crosses the SE apron corner and held Run climbs instead", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  for (const climb of [false, true]) {
    await reset(page);
    await control(page, 0);
    await previewElement(page).evaluate(element => {
      const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      const b = match.wrestlers[0].body!;
      Object.assign(b.position, { x: 175, z: -265 });
      b.loc.applyCode(3, b.position);
      b.yaw = 360;
      b.loc.updateSides(b.position, b.pelvis);
      refresh();
    });
    await page.keyboard.down("KeyD");
    if (climb) await page.keyboard.down("Period");
    try {
      await combatUpdates(page, 1);
      if (climb) {
        expect((await combatPose(page, 0)).state).toBe(10);
        continue;
      }
      await combatUpdates(page, 29);
      const tip = await combatPose(page, 0);
      expect(tip.position.x).toBeCloseTo(265);
      expect(tip.position.z).toBeCloseTo(-265);
      expect(tip.yaw).toBeCloseTo(315);
      await combatUpdates(page, 29);
      const end = await combatPose(page, 0);
      expect([end.state, end.location, end.side, end.yaw]).toEqual([1, 2, 1, 270]);
      expect(end.position.x).toBeCloseTo(265);
      expect(end.position.z).toBeCloseTo(-178);
    } finally {
      await page.keyboard.up("KeyD");
      if (climb) await page.keyboard.up("Period");
    }
  }
  checkRuntime();
});

for (const rollIn of [false, true]) test(`real C-Up ${rollIn ? "rolls a floor opponent into the ring" : "throws an opponent through the ropes"}`, async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  await previewElement(page).evaluate(element => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, receiver] = match.wrestlers;
    for (const [w, other, z, yaw] of [[actor, receiver, 197, 180], [receiver, actor, 52, 0]] as const) {
      const b = w.body!;
      Object.assign(b.position, { x: 0, z });
      b.yaw = yaw;
      b.focus = other;
      b.loc.updateSides(b.position, b.pelvis);
      b.commitPose(true);
    }
    refresh();
  });
  await tap(page, "KeyK");
  await stepUntil(page, players(page).nth(0), 81, 16);
  await combatUpdates(page, 6);
  await assertPair(page, [81, 82], [11905, 11906]);
  if (rollIn) {
    await previewElement(page).evaluate(element => {
      const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      // Stage a floor lock-up to exercise the pad selection and paired playback.
      for (const [index, w] of match.wrestlers.slice(0, 2).entries()) {
        const b = w.body!;
        Object.assign(b.position, { x: 0, z: 345 + 74 * index });
        b.loc.applyCode(2, b.position);
        b.yaw = index * 180;
        b.loc.updateSides(b.position, b.pelvis);
        b.commitPose(true);
      }
      refresh();
    });
  } else {
    await page.keyboard.down("KeyW");
    try { await combatUpdates(page, 24); }
    finally { await page.keyboard.up("KeyW"); }
  }
  const direction = rollIn ? "KeyS" : "KeyW";
  await page.keyboard.down(direction);
  try { await tap(page, "Semicolon"); }
  finally { await page.keyboard.up(direction); }
  await combatUpdates(page, 1);
  await assertPair(page, [81, 82], rollIn ? [11997, 11998] : [11995, 11996], 0);
  const start = await Promise.all([combatPose(page, 0), combatPose(page, 1)]);
  expect(start.map(body => [body.step, body.location])).toEqual(rollIn ? [[4, 4], [4, 4]] : [[4, 1], [4, 1]]);
  await combatUpdates(page, rollIn ? 54 : 60);
  await assertPair(page, [48, 49], [12519, 12520], 0);
  const end = await Promise.all([combatPose(page, 0), combatPose(page, 1)]);
  expect(end.map(body => [body.location, body.position.y])).toEqual(rollIn ? [[4, 0], [1, 90]] : [[1, 90], [4, 0]]);
  expect(angleDifference(end[0].yaw, start[0].yaw + 180)).toBeCloseTo(0, 6);
  expect(angleDifference(end[1].yaw, start[1].yaw + (rollIn ? -71 : -100))).toBeCloseTo(0, 6);
  await expect(page.getByRole("alert")).toHaveCount(0);
  checkRuntime();
});

async function startFloorLockup(page: Page, rollIn: boolean, barricade = false) {
  await reset(page);
  await control(page, 0);
  await previewElement(page).evaluate((element, { radial, barricade }) => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, receiver] = match.wrestlers;
    const poses = barricade ? [[410, -33, 0], [410, 33, 180]]
      : radial ? [[0, 313, 0], [0, 413, 180]] : [[-33, 400, 90], [33, 400, 270]];
    if (barricade) strikePreview.condition.set(receiver, { health: 100 });
    for (const [index, w] of [actor, receiver].entries()) {
      const [x, z, yaw] = poses[index], body = w.body!;
      Object.assign(body.position, { x, z });
      body.loc.applyCode(2, body.position);
      body.yaw = yaw;
      body.focus = index === 0 ? receiver : actor;
      body.loc.updateSides(body.position, body.pelvis);
      body.commitPose(true);
    }
    match.rng.draw = () => 999;
    refresh();
  }, { radial: rollIn, barricade });
  await tap(page, "KeyK");
  await assertPair(page, [80, 1]);
  await combatUpdates(page, 12);
  await assertPair(page, [81, 82], [11905, 11906], 0);
  await combatUpdates(page, 6);
  await assertPlacement(page, 74);
  for (const index of [0, 1]) {
    const w = await combatPose(page, index);
    expect([w.location, w.position.y]).toEqual([4, 0]);
  }
}

test("real floor grab enters a lock-up and plays the A move on the floor", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await startFloorLockup(page, false);
  await tap(page, "KeyK");
  await combatUpdates(page, 1);
  await assertPair(page, [85, 86], [13201, 13202]);
  const remaining = await previewElement(page).evaluate(element => {
    const { match } = (element as PreviewElement).__vueParentComponent.setupState;
    return Math.max(...match.wrestlers.slice(0, 2).map(w => w.body!.animation!.clip.length - w.frame)) - 1;
  });
  await combatUpdates(page, remaining);
  await assertPair(page, [48, 49]);
  const landed = await Promise.all([combatPose(page, 0), combatPose(page, 1)]);
  expect(landed.map(w => [w.location, w.position.y])).toEqual([[4, 0], [4, 0]]);
  expect(landed[0].effects).toBe(1);
  checkRuntime();
});

test("real floor grab followed by C-Up rolls the opponent into the ring", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await startFloorLockup(page, true);
  await page.keyboard.down("KeyS");
  try { await tap(page, "Semicolon"); }
  finally { await page.keyboard.up("KeyS"); }
  await combatUpdates(page, 1);
  await assertPair(page, [81, 82], [11997, 11998], 0);
  await combatUpdates(page, 54);
  await assertPair(page, [48, 49], [12519, 12520], 0);
  const landed = await Promise.all([combatPose(page, 0), combatPose(page, 1)]);
  expect(landed.map(w => [w.location, w.position.y])).toEqual([[4, 0], [1, 90]]);
  checkRuntime();
});

for (const counter of [false, true]) test(`real Run selects an Irish whip and ${counter ? "B holds the first rope" : "rebound plays at the first rope"}`, async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  if (counter) await page.getByRole("textbox", { name: "Match seed" }).fill("7");
  await reset(page);
  await startFrontLockup(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];
  await tap(page, "Period");
  await assertPair(page, [11, 12], [11981, 11982], 0);
  await step(page, 28);
  await assertPair(page, [11, 12], [11983, 11984], 0);
  await step(page, 17);
  await expect(state(austin)).toHaveText("3");
  await expect(motion(austin)).toContainText("animation 11839 / 0");
  await expect(motion(rock)).toContainText("animation 11983 / 17");
  await stepUntil(page, austin, 4, 45);
  await expect(motion(austin)).toContainText("animation 11953 / 0");
  if (counter) {
    await control(page, 1);
    await tap(page, "KeyL");
    await expect(motion(austin)).toContainText("animation 11955 / 1");
    await step(page, 4);
    await expect(motion(austin)).toContainText("animation 11956 / 0");
    await step(page, 34);
    await expect(state(austin)).toHaveText("48");
  } else {
    await step(page, 5);
    await expect(motion(austin)).toContainText("animation 11954 / 0");
    await step(page, 3);
    await expect(state(austin)).toHaveText("4");
    await expect(motion(austin)).toContainText("animation 11954 / 3");
  }
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real corner Run climbs to a perch, taunts, dives and can cancel back into the ring", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  const rock = players(page).nth(0), trace = motion(rock);
  async function climb(cancel = false) {
    await control(page, 0);
    for (const key of ["KeyW", "KeyA", "Period"]) await page.keyboard.down(key);
    try {
      await stepUntil(page, rock, 10, 50);
      await expect(trace).toContainText(/animation 1208[4-7] \/ 0/);
      if (cancel) await tap(page, "BracketRight");
      const min = cancel ? "120(?:89|90)" : "12092";
      const pattern = new RegExp(`animation ${min} / 0`);
      for (let i = 0; i < 81 && !pattern.test(await trace.innerText()); i++) await step(page);
      await expect(trace).toContainText(pattern);
      if (!cancel) {
        await page.keyboard.down("KeyK");
        await step(page);
      }
    } finally {
      for (const key of ["Period", "KeyA", "KeyW"]) await page.keyboard.up(key);
    }
  }
  await reset(page);
  await climb();
  try {
    await walk(page, "ArrowUp", 1);
    await step(page);
    await expect(trace).toContainText("animation 17144 / 0");
    await step(page, 119);
    await expect(trace).toContainText("animation 12092 / 0 · location 2048");
  } finally { await page.keyboard.up("KeyK"); }
  await stepUntil(page, rock, 121, 4);
  await expect(trace).toContainText("animation 16566 / 0");
  await stepUntil(page, rock, 48, 43);
  await expect(trace).toContainText("location 1");
  await reset(page);
  await climb(true);
  await stepUntil(page, rock, 48, 42);
  await expect(trace).toContainText("animation 12519 / 0 · location 1");
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real ringside A pulls a facing ring opponent down to the floor with kind 3", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  await previewElement(page).evaluate(element => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [actor, receiver] = match.wrestlers;
    for (const [w, z, yaw, surface] of [[actor, 285, 180, 2], [receiver, 200, 0, 1]] as const) {
      const body = w.body!;
      Object.assign(body.position, { x: 0, z });
      body.loc.applyCode(surface, body.position);
      body.yaw = yaw;
      body.loc.updateSides(body.position, body.pelvis);
      body.commitPose(true);
    }
    refresh();
  });
  await tap(page, "KeyK");
  await assertPair(page, [80, 1], [11892, 11737]);
  await stepUntil(page, players(page).nth(0), 134, 14);
  await assertPair(page, [134, 135], [13072, 13073], 0);
  await combatUpdates(page, 54);
  await assertPair(page, [48, 49]);
  expect((await combatPose(page, 1)).location).toBe(4);
  expect((await combatPose(page, 1)).endCode).toBe(22);
  checkRuntime();
});

test("real ringside A grabs a standing apron opponent with slot 154 down to the floor", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];
  async function goToApron(index: number) {
    await control(page, index);
    await page.keyboard.down("KeyW");
    try { await step(page, 30); await tap(page, "Semicolon"); }
    finally { await page.keyboard.up("KeyW"); }
    await step(page, 57);
    await expect(motion(players(page).nth(index))).toContainText("animation 11745 / 0 · location 2");
  }
  await goToApron(1);
  await goToApron(0);
  await walk(page, "KeyD", 65);
  await page.keyboard.down("KeyW");
  try { await tap(page, "Semicolon"); }
  finally { await page.keyboard.up("KeyW"); }
  await step(page, 27);
  await expect(motion(rock)).toContainText("y -0.90 m");
  await step(page, 4);
  await tap(page, "KeyK");
  await stepUntil(page, rock, 156, 14);
  await assertPair(page, [156, 157], [16870, 16871], 0);
  await expect(motion(austin)).toContainText("y 0.00 m");
  await step(page, 45);
  await assertPair(page, [48, 51], [12519, 12562]);
  await expect(motion(austin)).toContainText("y -0.90 m");
  await expect(motion(austin)).toContainText("location 4");
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

async function seedFrontKick(page: Page, separation: number, special = false): Promise<void> {
  await reset(page);
  await control(page, 0);
  await previewElement(page).evaluate((element, settings) => {
    const { match, refresh, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin, taker, kane] = match.wrestlers;
    Object.assign(rock.body!.position, { x: 0, y: 90, z: -206 });
    rock.body!.yaw = 0;
    rock.body!.focus = austin;
    Object.assign(austin.body!.position, { x: 0, y: 90, z: -206 + settings.separation });
    austin.body!.yaw = 180;
    austin.body!.focus = rock;
    Object.assign(taker.body!.position, { x: -200, y: 90, z: 200 });
    Object.assign(kane.body!.position, { x: 200, y: 90, z: 200 });
    for (const w of match.wrestlers) w.body!.commitPose(true);
    if (settings.special) strikePreview.spirit.startSpecial(rock, true);
    match.rng.draw = () => 999;
    refresh();
  }, { separation, special });
}

test("a fresh guard catches Rock's weak kick, loops, and hands off to the A pick or timeout escape", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];
  const catchKick = async (special = false) => {
    await seedFrontKick(page, 142, special);
    await tap(page, "KeyL");
    await expect(motion(rock)).toContainText("animation 13116 / 1");
    await combatUpdates(page, 6);
    await expect(motion(rock)).toContainText("animation 13116 / 7");
    await control(page, 1);
    await page.keyboard.down("BracketRight");
    let anchor;
    try {
      await step(page);
      await expect(state(austin)).toHaveText("76");
      await expect(motion(rock)).toContainText("animation 13116 / 8");
      anchor = await position(austin);
      await step(page);
    } finally { await page.keyboard.up("BracketRight"); }
    await assertPair(page, [106, 105], [11889, 11888]);
    const [caught, catcher] = await Promise.all([position(rock), position(austin)]);
    expect(catcher).toEqual(anchor);
    const offset = rotate({ x: -3, y: 0, z: 108 }, catcher.yaw);
    expect(distance(caught, { x: catcher.x + offset.x, z: catcher.z + offset.z })).toBeLessThanOrEqual(0.1);
    expect(Math.abs(angleDifference(caught.yaw, catcher.yaw + 191))).toBeLessThanOrEqual(0.1);
    const frames = await Promise.all([combatPose(page, 0), combatPose(page, 1)]);
    for (const pose of frames) expect(pose.frame).toBeLessThanOrEqual(1);
    return frames[1].frame;
  };

  const frame = await catchKick();
  await page.screenshot({ path: info.outputPath("kick-catch-105.png") });
  await combatUpdates(page, 13 - frame);
  await expect(motion(austin)).toContainText("animation 11888 / 13");
  await combatUpdates(page, 1 + frame);
  await expect(motion(austin)).toContainText(`animation 11888 / ${frame}`);
  const caught = await position(rock);
  await tap(page, "KeyK");
  await assertPair(page, [101, 100], [15417, 15416]);
  await expect(motion(austin)).toContainText("animation 15416 / 0");
  expect(distance(caught, await position(rock))).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("kick-catch-183.png") });

  for (const [special, limit] of [[false, 90], [true, 30]] as const) {
    const age = await catchKick(special);
    await combatUpdates(page, limit - age - 1);
    await assertPair(page, [106, 105], [11889, 11888]);
    const catcher = await position(austin);
    await step(page);
    await assertPair(page, [100, 101], [15454, 15455]);
    expect(distance(catcher, await position(austin))).toBeLessThanOrEqual(1.5);
  }
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  checkRuntime();
});

test("real weak B Front Kick hits at 142 cm and misses at 148 cm with normalized Austin radii", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  for (const [separation, shouldHit] of [[142, true], [148, false]] as const) {
    await seedFrontKick(page, separation);
    await tap(page, "KeyL");
    await expect(motion(players(page).nth(0))).toContainText("animation 13116 / 1");
    let contactFrame: number | null = null;
    for (let update = 0; update < 18; update++) {
      await step(page);
      const read = await previewElement(page).evaluate(element => {
        const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
        return {
          frame: match.wrestlers[0].frame,
          dispatches: strikePreview.strikeEffects,
          health: strikePreview.condition.snapshot(match.wrestlers[1]).health,
        };
      });
      if (contactFrame === null && read.dispatches > 0) contactFrame = read.frame;
    }
    const result = await previewElement(page).evaluate(element => {
      const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
      return {
        dispatches: strikePreview.strikeEffects,
        health: strikePreview.condition.snapshot(match.wrestlers[1]).health,
      };
    });
    expect(contactFrame).toBe(shouldHit ? 9 : null);
    expect(result).toEqual({ dispatches: shouldHit ? 1 : 0, health: shouldHit ? 252 : 255 });
    await expect(page.getByText(
      `Effect dispatches: strikes ${shouldHit ? 1 : 0} · counters 0 · blocks 0 · cuts 0.`,
      { exact: true },
    )).toBeVisible();
  }
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("controlled turnbuckle dive hits at 370 cm and misses at 371 cm with exact health and dispatch checks", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  for (const [separation, shouldHit] of [[370, true], [371, false]] as const) {
    await reset(page);
    await control(page, 0);
    const climbLength = await previewElement(page).evaluate(element => {
      const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      const [rock, austin, taker, kane] = match.wrestlers;
      Object.assign(taker.body!.position, { x: -200, y: 90, z: -200 });
      Object.assign(kane.body!.position, { x: 200, y: 90, z: -200 });
      rock.body!.focus = austin;
      austin.body!.focus = rock;
      match.rng.draw = () => 999;
      strikePreview.turnbuckle.climb(rock, match, 0);
      refresh();
      return rock.body!.animation!.clip.length;
    });
    await page.keyboard.down("Period");
    try {
      await combatUpdates(page, climbLength);
      await expect(motion(players(page).nth(0))).toContainText("animation 12092 / 0 · location 2048");
    } finally {
      await page.keyboard.up("Period");
    }
    // Stage 16566 first, then place perched P1 at (193, 90, 193) and P2 along ray 225° so launch runs cleanly.
    await step(page);
    await expect(stepButton(page)).toBeEnabled();
    await previewElement(page).evaluate((element, d) => {
      const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      const [rock, austin] = match.wrestlers;
      Object.assign(rock.body!.position, { x: 193, y: 90, z: 193 });
      rock.body!.loc.applyCode(4, rock.body!.position);
      rock.body!.commitPose(true);
      const stepRay = -Math.SQRT1_2;
      Object.assign(austin.body!.position, { x: 193 + stepRay * d, y: 90, z: 193 + stepRay * d });
      austin.body!.loc.applyCode(1, austin.body!.position);
      austin.body!.yaw = 45;
      match.setState(austin, 0);
      match.setState(austin, 1);
      austin.body!.commitPose(true);
      refresh();
    }, separation);
    await step(page);
    await expect(state(players(page).nth(0))).toHaveText("121");
    await expect(motion(players(page).nth(0))).toContainText("animation 16566 / 0");
    // DIVES-AND-PINS-SPEC DV-D1: a standing target takes the forced 45 on 12626 (Austin faces the dive);
    // the dispatch follows at the reaction's step 0.
    let receiverStateAtContact: number | null = null;
    for (let i = 0; i < 45 && await state(players(page).nth(0)).textContent() === "121"; i++) {
      await step(page);
      if (receiverStateAtContact === null) {
        receiverStateAtContact = await previewElement(page).evaluate(element => {
          const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
          const austin = match.wrestlers[1];
          return strikePreview.strikeEffects > 0 || austin.state === 45 ? austin.state : null;
        });
        if (receiverStateAtContact !== null) {
          await expect(motion(players(page).nth(1))).toContainText("animation 12626");
          await page.screenshot({ path: info.outputPath("dive-hit-45.png") });
        }
      }
    }
    await expect(state(players(page).nth(0))).toHaveText("48");
    const outcome = await previewElement(page).evaluate(element => {
      const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
      const [rock, austin] = match.wrestlers;
      return {
        rockLoc: rock.body!.loc.bits,
        austinState: austin.state,
        austinHealth: strikePreview.condition.snapshot(austin).health,
        dispatches: strikePreview.strikeEffects,
      };
    });
    expect(outcome.rockLoc).toBe(1);
    expect(outcome.dispatches).toBe(shouldHit ? 1 : 0);
    if (shouldHit) {
      expect(receiverStateAtContact).toBe(45);
      expect(outcome.austinHealth).toBeLessThan(255);
    } else {
      expect(receiverStateAtContact).toBeNull();
      expect(outcome.austinState).toBe(1);
      expect(outcome.austinHealth).toBe(255);
    }
  }
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("turnbuckle Knee Drop hits a lying opponent at landing", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  // DIVES-AND-PINS-SPEC DV-D5: Rock's slot 261 (1623 Knee Drop) against Austin lying face up on the dive line.
  const layAustin = () => previewElement(page).evaluate(element => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const austin = match.wrestlers[1];
    match.setState(austin, 0);
    austin.setEndPosture(20);
    match.setState(austin, 49);
    strikePreview.timers.extendGetUp(austin, 200);
    austin.body!.commitPose(true);
    refresh();
  });
  const climbLength = await previewElement(page).evaluate(element => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin, taker, kane] = match.wrestlers;
    Object.assign(taker.body!.position, { x: -200, y: 90, z: -200 });
    Object.assign(kane.body!.position, { x: 200, y: 90, z: -200 });
    rock.body!.focus = austin;
    austin.body!.focus = rock;
    match.rng.draw = () => 999;
    strikePreview.turnbuckle.climb(rock, match, 0);
    refresh();
    return rock.body!.animation!.clip.length;
  });
  await layAustin();
  await expect(state(players(page).nth(1))).toHaveText("49");
  await page.keyboard.down("Period");
  try {
    await combatUpdates(page, climbLength);
    await expect(motion(players(page).nth(0))).toContainText("animation 12092 / 0 · location 2048");
  } finally {
    await page.keyboard.up("Period");
  }
  await step(page);
  await expect(stepButton(page)).toBeEnabled();
  await previewElement(page).evaluate((element, d) => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin] = match.wrestlers;
    Object.assign(rock.body!.position, { x: 193, y: 90, z: 193 });
    rock.body!.loc.applyCode(4, rock.body!.position);
    rock.body!.commitPose(true);
    const stepRay = -Math.SQRT1_2;
    Object.assign(austin.body!.position, { x: 193 + stepRay * d, y: 90, z: 193 + stepRay * d });
    austin.body!.loc.applyCode(1, austin.body!.position);
    austin.body!.yaw = 45;
    refresh();
  }, 300);
  await layAustin();
  await step(page);
  const launch = await state(players(page).nth(0)).textContent();
  expect(["121", "123"]).toContain(launch);
  await expect(motion(players(page).nth(0))).toContainText("animation 16643 / 0");
  const rockStep = () => previewElement(page).evaluate(element => {
    const { match } = (element as PreviewElement).__vueParentComponent.setupState;
    return match.wrestlers[0].step;
  });
  for (let i = 0; i < 60 && await state(players(page).nth(0)).textContent() === launch && await rockStep() === 0; i++) {
    await step(page);
  }
  await expect(state(players(page).nth(0))).toHaveText(launch!);
  expect(await rockStep()).toBe(1);
  await expect(motion(players(page).nth(0))).toContainText("animation 16644 / 0");
  await expect(state(players(page).nth(1))).toHaveText("99");
  await expect(motion(players(page).nth(1))).toContainText("animation 12107");
  const dispatches = () => previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    return { strikes: strikePreview.strikeEffects, health: strikePreview.condition.snapshot(match.wrestlers[1]).health };
  });
  expect((await dispatches()).strikes).toBe(1);
  expect((await dispatches()).health).toBeLessThan(255);
  await page.screenshot({ path: info.outputPath("dive-lying-99.png") });
  // Austin's 12107 ends first (back to 49, then his get-up runs); Rock's A+1 rise ends in 48.
  let rockBack = false;
  let austinAfterHit: string | null = null;
  for (let i = 0; i < 120 && !(rockBack && austinAfterHit !== null); i++) {
    await step(page);
    rockBack ||= await state(players(page).nth(0)).textContent() === "48";
    const austinState = await state(players(page).nth(1)).textContent();
    if (austinAfterHit === null && austinState !== "99") austinAfterHit = austinState;
  }
  expect([rockBack, austinAfterHit]).toEqual([true, "49"]);
  expect((await dispatches()).strikes).toBe(1);
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

// GROUND-STRIKES-SPEC GS-D1..D13: real B (KeyL) and Run (Period) next to a lying Austin; Taker and Kane stand 2 m away.
async function seedGroundStrike(page: Page, settings: { code: number; austin: { x: number; z: number }; rock: { side: number; along: number; facing: number } }) {
  await previewElement(page).evaluate((element, s) => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin, taker, kane] = match.wrestlers;
    Object.assign(taker.body!.position, { x: -200, y: 90, z: -200 });
    Object.assign(kane.body!.position, { x: 200, y: 90, z: -200 });
    Object.assign(austin.body!.position, { x: s.austin.x, y: 90, z: s.austin.z });
    austin.body!.yaw = 0;
    match.setState(austin, 0);
    austin.setEndPosture(s.code);
    match.setState(austin, 49);
    strikePreview.timers.extendGetUp(austin, 200);
    // Rock beside (side, cm) and along (cm) Austin's pelvis-to-chest line, turned `facing` degrees from his torso.
    const [pelvis, , chest] = austin.body!.joints;
    const length = Math.hypot(chest.x - pelvis.x, chest.z - pelvis.z);
    const along = { x: (chest.x - pelvis.x) / length, z: (chest.z - pelvis.z) / length }, across = { x: -along.z, z: along.x };
    const point = { x: pelvis.x + across.x * s.rock.side + along.x * s.rock.along, z: pelvis.z + across.z * s.rock.side + along.z * s.rock.along };
    Object.assign(rock.body!.position, { x: point.x, y: 90, z: point.z });
    rock.body!.yaw = Math.atan2(pelvis.x - point.x, pelvis.z - point.z) * 180 / Math.PI + s.rock.facing;
    rock.body!.focus = austin;
    austin.body!.focus = rock;
    for (const w of match.wrestlers) w.body!.commitPose(true);
    refresh();
  }, settings);
}

function groundStrikeReadout(page: Page) {
  return previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin] = match.wrestlers;
    return {
      gap: Math.hypot(rock.body!.pelvis.x - austin.body!.pelvis.x, rock.body!.pelvis.z - austin.body!.pelvis.z),
      strikes: strikePreview.strikeEffects,
      health: strikePreview.condition.snapshot(austin).health,
      sitting: austin.posture.sitting, lying: austin.posture.lying,
      rockMove: strikePreview.activeMove(rock),
    };
  });
}

async function finishGroundStrike(page: Page): Promise<void> {
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0);
}

test("real B next to a lying opponent plays the Rock Stomp and 12901", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0), austin = players(page).nth(1);
  await seedGroundStrike(page, { code: 20, austin: { x: 60, z: 20 }, rock: { side: 90, along: 15, facing: 0 } });
  await expect(state(austin)).toHaveText("49");
  await expect(state(rock)).toHaveText("1");
  await tap(page, "KeyL");
  await expect(state(rock)).toHaveText("97");
  await expect(motion(rock)).toContainText("animation 16543 / 1");
  expect((await groundStrikeReadout(page)).rockMove).toMatchObject({ slot: 209, record: 1142 });
  await stepUntil(page, austin, 99, 40);
  await expect(motion(austin)).toContainText("animation 12901");
  await expect(state(rock)).toHaveText("97");
  await step(page);
  expect(await groundStrikeReadout(page)).toMatchObject({ strikes: 1, health: 253 });
  await page.screenshot({ path: info.outputPath("ground-strike-97.png") });
  await stepUntil(page, rock, 48, 40);
  await step(page);
  await expect(state(rock)).toHaveText("1");
  await stepUntil(page, austin, 49, 20);
  expect((await groundStrikeReadout(page)).strikes).toBe(1);
  await finishGroundStrike(page);
  checkRuntime();
});

test("real running B plays the People's Elbow and Rock gets up through 12157", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0), austin = players(page).nth(1);
  // Austin 3 m ahead of Rock on +x (KeyD runs toward +x).
  await seedGroundStrike(page, { code: 20, austin: { x: 150, z: 0 }, rock: { side: 0, along: 0, facing: 0 } });
  await previewElement(page).evaluate(element => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin] = match.wrestlers;
    Object.assign(rock.body!.position, { x: austin.body!.pelvis.x - 300, y: 90, z: austin.body!.pelvis.z });
    rock.body!.yaw = 90;
    rock.body!.commitPose(true);
    refresh();
  });
  await page.keyboard.down("KeyD");
  try { await tap(page, "Period"); }
  finally { await page.keyboard.up("KeyD"); }
  await expect(state(rock)).toHaveText("3");
  for (let i = 0; i < 40 && (await groundStrikeReadout(page)).gap >= 130; i++) await step(page);
  const { gap } = await groundStrikeReadout(page);
  expect(gap).toBeLessThan(130);
  expect(gap).toBeGreaterThan(66);
  await expect(state(rock)).toHaveText("3");
  await tap(page, "KeyL");
  await expect(state(rock)).toHaveText("98");
  await expect(motion(rock)).toContainText("animation 16563 / 1");
  expect((await groundStrikeReadout(page)).rockMove).toMatchObject({ slot: 211, record: 1157 });
  await stepUntil(page, austin, 99, 40);
  await expect(motion(austin)).toContainText("animation 12901");
  await page.screenshot({ path: info.outputPath("ground-strike-98.png") });
  await stepUntil(page, rock, 79, 80);
  await expect(motion(rock)).toContainText("animation 12157 / 0");
  await stepUntil(page, rock, 48, 20);
  await stepUntil(page, rock, 1, 5);
  expect(await groundStrikeReadout(page)).toMatchObject({ strikes: 1, health: 249 });
  await finishGroundStrike(page);
  checkRuntime();
});

test("real B facing away from a lying opponent still throws a standing strike", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0), austin = players(page).nth(1);
  await seedGroundStrike(page, { code: 20, austin: { x: 60, z: 20 }, rock: { side: 90, along: 15, facing: 180 } });
  await tap(page, "KeyL");
  await expect(state(rock)).toHaveText("34");
  for (let i = 0; i < 40; i++) {
    await step(page);
    await expect(state(austin)).toHaveText("49");
  }
  expect((await groundStrikeReadout(page)).strikes).toBe(0);
  await finishGroundStrike(page);
  checkRuntime();
});

test("real B at a sitting opponent plays the sitting flinch", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0), austin = players(page).nth(1);
  await seedGroundStrike(page, { code: 44, austin: { x: 60, z: 20 }, rock: { side: 0, along: 0, facing: 0 } });
  // Austin sits facing +z (yaw 0); Rock stands in front of him and faces him.
  await previewElement(page).evaluate(element => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin] = match.wrestlers;
    Object.assign(rock.body!.position, { x: austin.body!.pelvis.x, y: 90, z: austin.body!.pelvis.z + 80 });
    rock.body!.yaw = 180;
    rock.body!.commitPose(true);
    refresh();
  });
  await tap(page, "KeyL");
  await expect(state(rock)).toHaveText("97");
  await expect(motion(rock)).toContainText("animation 16210 / 1");
  expect((await groundStrikeReadout(page)).rockMove).toMatchObject({ slot: 213, record: 1203 });
  await stepUntil(page, austin, 99, 40);
  await expect(motion(austin)).toContainText("animation 12218");
  await stepUntil(page, austin, 49, 20);
  expect(await groundStrikeReadout(page)).toMatchObject({ strikes: 1, health: 253, sitting: true, lying: true });
  await finishGroundStrike(page);
  checkRuntime();
});

type RunningGrappleCase = "Swinging Neck Breaker" | "Face Crusher 01" | "Monkey Flip" | "Bulldog" | "miss" | "block" | "rope slide";

async function expectRunningGrappleWebGL(page: Page) {
  const canvas = page.getByLabel("Ring and animated wrestler skeletons");
  expect(await canvas.evaluate(node => {
    const gl = (node as HTMLCanvasElement).getContext("webgl2");
    return Boolean(gl && !gl.isContextLost() && gl.getError() === gl.NO_ERROR);
  })).toBe(true);
}

function runningGrappleReadout(page: Page) {
  return previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    return {
      tick: match.tick, loading: strikePreview.loadingMove, pairedEffects: strikePreview.pairedEffects,
      gap: strikePreview.namedGap() ?? strikePreview.runningGrappleGap,
      members: match.wrestlers.slice(0, 2).map(w => ({
        state: w.state, frame: w.frame, file: w.body!.animation!.clip.file, position: w.body!.position,
        pelvis: w.body!.pelvis, pad: { down: w.pad.down, pressed: w.pad.pressed },
        location: w.body!.loc.bits, touched: w.body!.loc.touched,
        health: strikePreview.condition.snapshot(w).health, spirit: strikePreview.spirit.snapshot(w).spirit,
        stun: strikePreview.timers.snapshot(w).stun, move: strikePreview.activeMove(w),
      })),
    };
  });
}

async function seedRunningGrapple(page: Page, route: RunningGrappleCase) {
  await reset(page);
  await control(page, 0);
  if (route === "Swinging Neck Breaker") {
    await page.getByLabel("P2 model").selectOption("assets/characters/models/aki_man.glb");
    await expect(page.getByText("P2 hit radii · Aki Man · normalized 0.01 m/unit", { exact: true })).toBeVisible();
  }
  await previewElement(page).evaluate(async (element, route) => {
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const module = "/src/data/combat/catalog.ts";
    const { combatCatalog } = await import(/* @vite-ignore */ module) as typeof import("../../src/data/combat/catalog");
    const rear = route === "Face Crusher 01" || route === "Bulldog";
    const owner = combatCatalog.wrestlers.find(w => {
      if (route === "Face Crusher 01") return w.moveset.slots.get(105)?.master === 3670;
      if (route === "Monkey Flip") return w.moveset.slots.get(104)?.master === 3580;
      return w.profile.id === "steve-austin";
    })!;
    const [actor, target, ...others] = match.wrestlers;
    Object.assign(actor, owner);
    if (route === "Swinging Neck Breaker") {
      const rosterModule = "/src/data/combat/singlesRoster.ts";
      const { singlesRosterRecord } = await import(/* @vite-ignore */ rosterModule) as typeof import("../../src/data/combat/singlesRoster");
      const { profile, moveset } = singlesRosterRecord("aki-man");
      Object.assign(target, { profile, moveset });
    }
    const lane = route === "rope slide" ? { x: 164, start: -90, end: 180 }
      : route === "Bulldog" ? { x: 0, start: -110, end: 110 }
      : { x: 0, start: -130, end: route === "miss" ? 215 : 130 };
    Object.assign(actor.body!.position, { x: lane.x, y: 90, z: lane.start });
    Object.assign(target.body!.position, { x: lane.x, y: 90, z: lane.end });
    actor.body!.yaw = 0;
    target.body!.yaw = rear ? 0 : 180;
    actor.body!.focus = target;
    target.body!.focus = actor;
    for (const [i, other] of others.entries()) {
      Object.assign(other.body!.position, { x: i ? -180 : 180, y: 90, z: -190 });
      other.body!.available = false;
    }
    for (const w of match.wrestlers) w.body!.commitPose(true);
    refresh();
  }, route);
}

for (const route of ["Swinging Neck Breaker", "Face Crusher 01", "miss", "block", "rope slide"] as const) {
  test(`real running A plays ${route} with one on-demand animation pause`, async ({ page }, info) => {
    const checkRuntime = await loadPreview(page);
    await seedRunningGrapple(page, route);
    const rear = route === "Face Crusher 01";
    const files = rear ? [16759, 16760, 16761] : [16724, 16725, 16726];
    const requested: string[] = [];
    let release!: () => void;
    const download = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/running-grapple/*.glb", async request => {
      requested.push(new URL(request.request().url()).pathname.split("/").at(-1)!);
      await download;
      await request.continue();
    });
    await tap(page, "Period");
    await expect(state(players(page).nth(0))).toHaveText("3");
    await page.keyboard.down("KeyK");
    try {
      await step(page);
      const before = await runningGrappleReadout(page);
      expect(before.loading).toBe(false);
      expect(before.members[0].state).toBe(3);
      await step(page);
      const staged = await runningGrappleReadout(page);
      expect(staged).toMatchObject({ tick: before.tick + 1, loading: true });
      expect(staged.members[0]).toMatchObject({ state: 3, move: { slot: rear ? 105 : 104 } });
      await expect(stepButton(page)).toBeDisabled();
      await expect.poll(() => requested.length).toBe(3);
      expect((await runningGrappleReadout(page)).tick).toBe(staged.tick);
    } finally {
      await page.keyboard.up("KeyK");
      release();
    }
    await expect(stepButton(page)).toBeEnabled();
    await step(page);
    const attempt = await runningGrappleReadout(page);
    expect(attempt.members[0]).toMatchObject({ state: 80, frame: 0, file: files[0] });
    expect(attempt.pairedEffects).toBe(0);
    const actor = players(page).nth(0);
    if (route === "block") {
      await combatUpdates(page, 18);
      await control(page, 1);
      await tap(page, "BracketLeft");
      await assertPair(page, [80, 107], [16724, 11878]);
      await step(page);
      await assertPair(page, [109, 108], [11859, 11858]);
      await stepUntil(page, actor, 51, 25);
      expect((await runningGrappleReadout(page)).pairedEffects).toBe(0);
    } else if (route === "miss") {
      await combatUpdates(page, 53);
      expect((await runningGrappleReadout(page)).members[0]).toMatchObject({ state: 80, file: 16724, frame: 53 });
      await step(page);
      expect((await runningGrappleReadout(page)).members[0]).toMatchObject({ state: 48, file: 12519 });
      await stepUntil(page, actor, 1, 10);
      const miss = await runningGrappleReadout(page);
      expect(miss.pairedEffects).toBe(0);
      for (const member of miss.members) expect(member).toMatchObject({ health: 255, spirit: 50, stun: 0 });
    } else {
      await combatUpdates(page, rear ? 18 : 19);
      await assertPair(page, [80, 1]);
      await stepUntil(page, actor, 85, 2);
      await assertPair(page, [85, 86], [files[1], files[2]], 0);
      const started = await runningGrappleReadout(page);
      expect(started.pairedEffects).toBe(0);
      await page.screenshot({ path: info.outputPath("running-grapple-connect.png") });
      let touched = false;
      for (let frame = 0; frame < 90 && await state(actor).textContent() === "85"; frame++) {
        await combatUpdates(page, 1);
        const { members, gap, loading } = await runningGrappleReadout(page);
        expect(gap).toBeNull();
        expect(loading).toBe(false);
        for (const member of members) {
          expect(member.location).toBe(1);
          expect(Math.max(Math.abs(member.position.x), Math.abs(member.position.z))).toBeLessThan(245);
          touched ||= member.touched.length > 0;
        }
      }
      if (route === "rope slide") expect(touched).toBe(true);
      await assertPair(page, [48, 49]);
      const finished = await runningGrappleReadout(page);
      expect(finished.members[0]).toMatchObject({ file: rear ? 12519 : 12157, spirit: 53 });
      expect(finished.members[1].health).toBeLessThan(started.members[1].health);
      expect(finished.members[1].spirit).toBe(48);
      expect(finished.pairedEffects).toBe(1);
      await stepUntil(page, actor, 1, 40);
      expect((await runningGrappleReadout(page)).pairedEffects).toBe(1);
    }
    expect(new Set(requested).size).toBe(3);
    expect(requested).toHaveLength(3);
    expect((await runningGrappleReadout(page)).gap).toBeNull();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expectRunningGrappleWebGL(page);
    checkRuntime();
  });
}

for (const { route, slot, files, finish } of [
  { route: "Monkey Flip", slot: 104, files: [16714, 16715, 16716], finish: 49 },
  { route: "Bulldog", slot: 105, files: [16754, 16755, 16756], finish: 48 },
] as const) {
  test(`real running A connects ${route} and plays its approved recovery`, async ({ page }) => {
    const checkRuntime = await loadPreview(page);
    await seedRunningGrapple(page, route);
    const actor = players(page).nth(0);
    await tap(page, "Period");
    await expect(state(actor)).toHaveText("3");
    await page.keyboard.down("KeyK");
    try {
      await step(page);
      await step(page);
    } finally {
      await page.keyboard.up("KeyK");
    }
    await expect(stepButton(page)).toBeEnabled();
    await step(page);
    expect((await runningGrappleReadout(page)).members[0]).toMatchObject({ state: 80, frame: 0, file: files[0] });
    await stepUntil(page, actor, 85, 24);
    await assertPair(page, [85, 86], [files[1], files[2]], 0);
    expect((await runningGrappleReadout(page)).members[0].move?.slot).toBe(slot);
    await stepUntil(page, actor, finish, 100);
    await assertPair(page, [finish, 49]);
    if (finish === 49) await stepUntil(page, actor, 79, 40);
    await stepUntil(page, actor, 1, 80);
    expect(await runningGrappleReadout(page)).toMatchObject({ pairedEffects: 1, gap: null });
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expectRunningGrappleWebGL(page);
    checkRuntime();
  });
}

test("Hard CPU Austin runs and connects Swinging Neck Breaker with a forced token", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await expect(stepButton(page)).toBeEnabled();
  await page.getByRole("combobox", { name: "P2 control", exact: true }).selectOption("cpu");
  await page.getByLabel("P2 difficulty").selectOption("hard");
  const a = await previewElement(page).evaluate(async element => {
    const rngModule = "/src/game/combat/rng.ts";
    const policyModule = "/src/game/combat/cpu/policy.ts";
    const buttonsModule = "/src/game/combat/input/buttons.ts";
    const { SeededRng } = await import(/* @vite-ignore */ rngModule) as typeof import("../../src/game/combat/rng");
    const { cpuStream } = await import(/* @vite-ignore */ policyModule) as typeof import("../../src/game/combat/cpu/policy");
    const { BUTTON } = await import(/* @vite-ignore */ buttonsModule) as typeof import("../../src/game/combat/input/buttons");
    const draw = SeededRng.prototype.draw;
    let first = true;
    SeededRng.prototype.draw = function () {
      if (this.stream !== cpuStream(1)) return draw.call(this);
      if (first) { first = false; return 999; } // Decline the opening taunt.
      return 0; // Accept the voluntary run and its grapple token.
    };
    const { match, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [human, cpu] = match.wrestlers;
    human.body!.yaw = 180;
    cpu.body!.yaw = 0;
    human.body!.rebasePelvis({ x: 0, z: 148 });
    cpu.body!.rebasePelvis({ x: 0, z: -148 });
    human.body!.commitPose(true);
    cpu.body!.commitPose(true);
    refresh();
    return BUTTON.A;
  });
  const requested: string[] = [];
  page.on("request", request => {
    if (/\/running-grapple\/.*\.glb$/.test(request.url())) requested.push(request.url());
  });
  const actor = players(page).nth(1);
  await stepUntil(page, actor, 3, 6);
  let startedHold = false;
  for (let i = 0; i < 4 && !startedHold; i++) {
    const { members: [human, cpu] } = await runningGrappleReadout(page);
    const gap = distance(human.pelvis, cpu.pelvis);
    await step(page);
    const { members } = await runningGrappleReadout(page);
    startedHold = Boolean(members[1].pad.pressed & a);
    if (startedHold) {
      expect(gap).toBeGreaterThanOrEqual(248);
      expect(gap).toBeLessThanOrEqual(287);
    }
  }
  expect(startedHold).toBe(true);
  await step(page);
  expect((await runningGrappleReadout(page)).members[1].pad.down & a).toBe(a);
  await expect(stepButton(page)).toBeEnabled();
  await step(page);
  expect((await runningGrappleReadout(page)).members[1]).toMatchObject({ state: 80, frame: 0, file: 16724, move: { slot: 104 } });
  await stepUntil(page, actor, 85, 22);
  await assertPair(page, [86, 85], [16726, 16725], 0);
  await stepUntil(page, actor, 48, 100);
  await assertPair(page, [49, 48]);
  expect(requested).toHaveLength(3);
  expect(await runningGrappleReadout(page)).toMatchObject({ pairedEffects: 1, gap: null });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectRunningGrappleWebGL(page);
  checkRuntime();
});

async function seedWhipCatch(page: Page, route: "normal" | "strong" | "miss" | "special" | "sleeper") {
  const actorIndex = route === "strong" ? 1 : 0;
  await reset(page);
  await control(page, actorIndex);
  await previewElement(page).evaluate(async (element, { route, actorIndex }) => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const module = "/src/data/combat/catalog.ts";
    const { combatCatalog } = await import(/* @vite-ignore */ module);
    const actor = match.wrestlers[actorIndex], target = match.wrestlers[1 - actorIndex];
    const row = combatCatalog.wrestlers.find((w: { profile: { id: string } }) =>
      w.profile.id === (route === "strong" ? "faarooq" : "steve-austin"));
    Object.assign(actor, row);
    if (route === "strong") {
      const loader = strikePreview as unknown as { loadMoveClips: (files: readonly number[]) => Promise<void> };
      await loader.loadMoveClips([14896, 14894, 14895]);
    }
    const b = actor.body!, t = target.body!;
    const special = route === "special";
    Object.assign(b.position, { x: 0, y: 90, z: 0 });
    b.yaw = special ? -36 : 0;
    b.focus = target;
    t.focus = actor;
    t.yaw = special ? -90 : 180;
    Object.assign(t, { speed: 1 });
    Object.assign(t.position, { x: 0, y: 90, z: 0 });
    if (special) strikePreview.spirit.startSpecial(actor, true);
    strikePreview.motion.prepareWhippedRun(target, actor, match, null, route === "strong" || route === "sleeper");
    match.setState(target, 3);
    t.rebasePelvis(special ? { x: 115, z: 93 } : route === "miss" ? { x: 90, z: 106 } : { x: 0, z: 120 });
    if (route === "miss") t.run.whipAMark = true;
    for (const [index, other] of match.wrestlers.slice(2).entries()) {
      Object.assign(other.body!.position, { x: index ? -190 : 190, y: 90, z: -190 });
      other.body!.commitPose(true);
    }
    b.commitPose(true);
    t.commitPose(true);
    refresh();
  }, { route, actorIndex });
  return { actorIndex, actor: players(page).nth(actorIndex), target: players(page).nth(1 - actorIndex) };
}

test("real A catches normal and strong whip returns, and a miss preserves the runner", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  for (const route of ["normal", "strong", "miss"] as const) {
    const { actorIndex, actor, target } = await seedWhipCatch(page, route);
    await tap(page, "KeyK");
    expect(await combatPose(page, actorIndex)).toMatchObject({ state: 80, file: route === "strong" ? 14896 : 14886 });
    if (route === "miss") {
      await stepUntil(page, actor, 48, 38);
      const runner = await previewElement(page).evaluate(element => {
        const { match } = (element as PreviewElement).__vueParentComponent.setupState;
        const w = match.wrestlers[1];
        return { state: w.state, whip: Boolean(w.body!.run.bits & 0x20), mark: w.body!.run.whipAMark };
      });
      expect([3, 4]).toContain(runner.state);
      expect(runner).toMatchObject({ whip: true, mark: true });
      expect((await combatPose(page, actorIndex)).effects).toBe(0);
      continue;
    }
    await stepUntil(page, actor, 91, 20);
    expect(await combatPose(page, actorIndex)).toMatchObject({ file: route === "strong" ? 14894 : 14884,
      frame: 0, slot: route === "strong" ? 91 : 87, owner: actorIndex, location: 1, effects: 0 });
    expect(await combatPose(page, 1 - actorIndex)).toMatchObject({ state: 92, frame: 0, location: 1 });
    await page.screenshot({ path: info.outputPath(`${route}-whip-catch-entry.png`) });
    await combatUpdates(page, 10);
    expect((await combatPose(page, actorIndex)).frame).toBe((await combatPose(page, 1 - actorIndex)).frame);
    await page.screenshot({ path: info.outputPath(`${route}-whip-catch-throw.png`) });
    await stepUntil(page, actor, 48, 50);
    expect(await combatPose(page, actorIndex)).toMatchObject({ file: route === "strong" ? 12157 : 12519, effects: 1 });
    await expect(state(target)).toHaveText("49");
    await stepUntil(page, actor, 1, 25);
  }
  await finishGroundStrike(page);
  checkRuntime();
});

// VPG design: WHIP-PERCH-POLISH-SPEC WP-D2–WP-D4. Austin's own 90/91 Sleeper Hold hands off to its allocated loop 301.
test("real A catches a strong whip return into Sleeper Hold, holds 72/73 and releases", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  const { actor, target } = await seedWhipCatch(page, "sleeper");
  await tap(page, "KeyK");
  expect(await combatPose(page, 0)).toMatchObject({ state: 80, file: 14848 });
  await stepUntil(page, actor, 91, 20);
  await assertPair(page, [91, 92], [14853, 14854], 0);
  expect(await combatPose(page, 0)).toMatchObject({ slot: 91, owner: 0, location: 1, effects: 0 });
  await page.screenshot({ path: info.outputPath("sleeper-whip-catch-entry.png") });
  await stepUntil(page, actor, 72, 24);
  await assertPair(page, [72, 73], [14855, 14856]);
  const hold = () => previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const [austin, rock] = match.wrestlers;
    return { phase: strikePreview.mat.submissionSnapshot(austin)?.phase ?? null, pending: strikePreview.mat.pending(austin),
      engaged: austin.engagement !== null && austin.engagement === rock.engagement, effects: strikePreview.pairedEffects };
  });
  expect(await hold()).toEqual({ phase: "hold", pending: null, engaged: true, effects: 1 });
  await page.screenshot({ path: info.outputPath("sleeper-whip-catch-hold.png") });
  await combatUpdates(page, 10);
  await assertPair(page, [72, 73], [14855, 14856]);
  // The full-health receiver's escape timer runs out; the hold releases through the generic 48/49 clips.
  await stepUntil(page, actor, 48, 60);
  await expect(state(target)).toHaveText("49");
  expect(await combatPose(page, 0)).toMatchObject({ file: 12519, effects: 1 });
  await stepUntil(page, actor, 1, 12);
  expect((await hold()).engaged).toBe(false);
  await finishGroundStrike(page);
  checkRuntime();
});

test("fresh real direction in Special catches a glancing whip return and links to slot 70", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  const { actor } = await seedWhipCatch(page, "special");
  await tap(page, "KeyW");
  expect(await combatPose(page, 0)).toMatchObject({ state: 80, file: 14995 });
  await stepUntil(page, actor, 91, 22);
  await assertPair(page, [91, 92], [14993, 14994], 0);
  await page.screenshot({ path: info.outputPath("special-whip-catch.png") });
  await stepUntil(page, actor, 85, 15);
  expect(await combatPose(page, 0)).toMatchObject({ slot: 70, owner: 0, effects: 1, location: 1 });
  await finishGroundStrike(page);
  checkRuntime();
});

// VPG design: WHIP-PERCH-POLISH-SPEC WP-D8. Austin's outward 142 Super Back Drop now passes the torso-only arc.
test("real standing A throws an inward stable perch at two headings, lands an outward Super Back Drop and misses a protected target", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  for (const [corner, kind] of [[0, "inward"], [2, "inward"], [0, "outward"], [0, "protected"]] as const) {
    await reset(page);
    await control(page, 0);
    await previewElement(page).evaluate(async (element, { corner, kind }) => {
      const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
      const module = "/src/data/combat/catalog.ts";
      const { combatCatalog } = await import(/* @vite-ignore */ module);
      const [actor, target, ...others] = match.wrestlers;
      Object.assign(actor, combatCatalog.wrestlers.find((w: { profile: { id: string } }) => w.profile.id === "steve-austin"));
      const sign = corner === 0 ? 1 : -1, xy = sign * (230 + 14 * Math.SQRT1_2);
      strikePreview.turnbuckle.adoptPerch(target, match, corner, { x: xy, z: xy });
      actor.body!.rebasePelvis({ x: xy - sign * 105 * Math.SQRT1_2, z: xy - sign * 105 * Math.SQRT1_2 });
      actor.body!.yaw = corner === 0 ? 45 : 225;
      actor.body!.focus = target;
      target.body!.focus = actor;
      if (kind === "outward") target.body!.yaw += 180;
      if (kind === "protected") match.setState(target, 10, 4);
      for (const [index, other] of others.entries()) {
        Object.assign(other.body!.position, { x: index ? -175 : 175, z: index ? 175 : -175 });
      }
      for (const w of match.wrestlers) w.body!.commitPose(true);
      refresh();
    }, { corner, kind });
    await combatUpdates(page, 12);
    await tap(page, "KeyK");
    const actor = players(page).nth(0);
    if (kind === "protected") {
      await stepUntil(page, actor, 48, 32);
      expect(await combatPose(page, 1)).toMatchObject({ state: 10, location: 2048, effects: 0 });
      continue;
    }
    const name = kind === "inward" ? "throw" : "super-back-drop";
    let lastY = (await combatPose(page, 1)).pelvisY;
    for (let i = 0; i < 30 && (await combatPose(page, 0)).state !== 136; i++) {
      lastY = (await combatPose(page, 1)).pelvisY;
      await step(page);
    }
    await assertPair(page, [136, 137], kind === "inward" ? [15720, 15721] : [15724, 15725], 0);
    expect(await combatPose(page, 0)).toMatchObject({ slot: kind === "inward" ? 141 : 142, owner: 0, effects: 0 });
    const entry = await combatPose(page, 1);
    expect(Math.abs(entry.pelvisY - lastY)).toBeLessThan(1);
    await page.screenshot({ path: info.outputPath(`perch-${name}-c${corner}-entry.png`) });
    await combatUpdates(page, 17);
    await page.screenshot({ path: info.outputPath(`perch-${name}-c${corner}-arc.png`) });
    if (kind === "inward") {
      await stepUntil(page, actor, 48, 45);
      expect(await combatPose(page, 1)).toMatchObject({ state: 49, location: 1, endCode: 28, effects: 1 });
      await page.screenshot({ path: info.outputPath(`perch-${name}-c${corner}-landing.png`) });
      continue;
    }
    // Both wrestlers finish lying (actor code 20, receiver code 28) inside the ring, then the attacker rises.
    await stepUntil(page, actor, 49, 110);
    expect(await combatPose(page, 0)).toMatchObject({ location: 1, endCode: 20, effects: 1 });
    expect(await combatPose(page, 1)).toMatchObject({ state: 49, location: 1, endCode: 28, effects: 1 });
    await page.screenshot({ path: info.outputPath(`perch-${name}-c${corner}-landing.png`) });
    await stepUntil(page, actor, 79, 20);
    await stepUntil(page, actor, 1, 120);
    expect((await combatPose(page, 0)).effects).toBe(1);
  }
  await finishGroundStrike(page);
  checkRuntime();
});

test("Sandbox two-wrestler P2 CPU enables groundStrike and expanded ground offense while keeping undirected pickUp/stepOver/matRoll off (CPU-D1)", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await page.getByLabel("Match input mode").selectOption("two");
  await expect(players(page)).toHaveCount(2);
  await expect(stepButton(page)).toBeEnabled();
  await page.getByRole("combobox", { name: "P2 control", exact: true }).selectOption("cpu");
  await page.getByLabel("P2 difficulty").selectOption("hard");

  await previewElement(page).evaluate(element => {
    const { match, strikePreview, refresh } = (element as PreviewElement).__vueParentComponent.setupState;
    const [p1, p2] = match.wrestlers;
    p1.body!.yaw = 0;
    p1.setEndPosture(46);
    match.setState(p1, 49);
    strikePreview.timers.extendGetUp(p1, 300);
    p1.body!.rebasePelvis({ x: 0, z: 0 });
    p2.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
    if (p2.state !== 1) match.setState(p2, 1);
    p2.body!.yaw = -90;
    p2.body!.rebasePelvis({ x: 85, z: 0 });
    for (const w of [p1, p2]) {
      w.body!.previousPosition = { ...w.body!.position };
      w.body!.previousYaw = w.body!.yaw;
      w.body!.commitPose(true);
    }
    refresh();
  });

  let sawGroundOffense = false;
  for (let u = 0; u < 90; u++) {
    await step(page);
    await expect(stepButton(page)).toBeEnabled();
    const p2 = await combatPose(page, 1);
    expect([56, 158, 159, 153]).not.toContain(p2.state);
    if (p2.state === 97 || p2.state === 70 || p2.state === 85) {
      sawGroundOffense = true;
      break;
    }
  }
  expect(sawGroundOffense).toBe(true);
  await expect(page.getByText(/Preview paused:/)).toHaveCount(0);
  checkRuntime();
});
