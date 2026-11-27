/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser-combat/strike-counter.spec.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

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
  await page.keyboard.down("ArrowRight");
  try { await step(page, 21); }
  finally { await page.keyboard.up("ArrowRight"); }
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
  await expect(page.getByText("Combat preview · Strikes, counters, front lock-ups, condition, Spirit and taunts.", { exact: true })).toBeVisible();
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
  await tap(page, "Escape");
  await step(page, 6);
  await expect(motion(players(page).nth(0))).toContainText("animation 13093 / 7");
  await control(page, 1);
  await page.keyboard.down("KeyE");
  try {
    await step(page);
    await expect(state(players(page).nth(1))).toHaveText("76");
    await expect(motion(players(page).nth(0))).toContainText("animation 13093 / 8");
    await step(page);
  } finally { await page.keyboard.up("KeyE"); }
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
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0. Debug skeletons use AKI Man hit bounds.", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("automatic-austin-punch.png") });

  // Real strong A+B selection: Rock 190 -> reviewed 15020/15021 -> hold 15022/15023.
  await reset(page);
  await walkRockIntoRange(page);
  await page.keyboard.down("Escape");
  try {
    await step(page, 7);
    await page.keyboard.down("Enter");
    try { await step(page); }
    finally { await page.keyboard.up("Enter"); }
  } finally { await page.keyboard.up("Escape"); }
  await expect(state(players(page).nth(0))).toHaveText("35");
  await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 1");
  await step(page, 14);
  await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 15");
  await control(page, 1);
  await page.keyboard.down("KeyE");
  try {
    await step(page);
    await expect(state(players(page).nth(1))).toHaveText("76");
    await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 16");
    await step(page);
  } finally { await page.keyboard.up("KeyE"); }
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
  await expect(motion(players(page).nth(0))).toContainText("x 142.6 · z 192.6 · yaw 63.6°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15023 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 105.8 · z 143.0 · yaw -116.4°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15022 / 0");
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0. Debug skeletons use AKI Man hit bounds.", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("15022-15023-hold.png") });
  // Rock is in ring-rope contact from this approach and breaks the hold.
  await step(page);
  await assertPair(page, [49, 48], [12520, 12519]);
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

async function assertPlacement(page: Page, offset: number): Promise<void> {
  const [actor, target] = await Promise.all([0, 1].map(index => position(players(page).nth(index))));
  const yaw = actor.yaw * Math.PI / 180;
  expect(Math.abs(target.x - actor.x - offset * Math.sin(yaw))).toBeLessThan(0.2);
  expect(Math.abs(target.z - actor.z - offset * Math.cos(yaw))).toBeLessThan(0.2);
  expect(Math.abs(Math.cos((target.yaw - actor.yaw) * Math.PI / 180) + 1)).toBeLessThan(1e-5);
}

async function startFrontLockup(page: Page, { strong = false, reversal = false } = {}): Promise<void> {
  await control(page, 0);
  await walk(page, "ArrowRight", strong ? 17 : 11);
  const rock = players(page).nth(0);
  const clip = strong ? 11893 : 11892;
  const contact = strong ? 20 : 13;
  if (strong) await walk(page, "Enter", 8);
  else await tap(page, "Enter");
  await expect(state(rock)).toHaveText("80");
  await expect(motion(rock)).toContainText(`animation ${clip} / 1`);
  await step(page, contact - 2);
  await expect(motion(rock)).toContainText(`animation ${clip} / ${contact - 1}`);
  await step(page);
  await assertPair(page, [81, 82], [11905, 11906], 0);
  for (let frame = 1; frame <= 6; frame++) {
    if (reversal && frame === 6) {
      await control(page, 1);
      await tap(page, "KeyE");
      await control(page, 0);
    } else await step(page);
    await assertPair(page, [81, 82], [11905, 11906], frame);
  }
  await assertPlacement(page, 74);
}

async function knockAustinDown(page: Page): Promise<void> {
  await reset(page);
  await startFrontLockup(page, { strong: true });
  await page.keyboard.down("ArrowDown");
  try { await tap(page, "Escape"); }
  finally { await page.keyboard.up("ArrowDown"); }
  await step(page);
  await assertPair(page, [85, 86], [13539, 13540]);
  await step(page, 74);
  await assertPair(page, [48, 49], [12519, 12877]);
}

async function approachDownedAustin(page: Page): Promise<void> {
  await knockAustinDown(page);
  await step(page);
  await walk(page, "ArrowLeft", 20);
  await walk(page, "ArrowDown", 7);
  await step(page);
  await assertPair(page, [1, 49]);
}

test("real weak grab positions for six updates and R breaks off through 48", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await startFrontLockup(page);
  await page.screenshot({ path: info.outputPath("11905-11906-front-lockup.png") });
  await tap(page, "KeyE");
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
  expect([...frontFiles]).toEqual([]);
  await tap(page, "Enter");
  await assertPair(page, [81, 82], [11905, 11906], 6);
  await step(page);
  await assertPair(page, [85, 86], [13201, 13202]);
  expect([...frontFiles].sort()).toEqual(["headlock-and-punch-target.glb", "headlock-and-punch.glb"]);
  await page.screenshot({ path: info.outputPath("13201-13202-front-grapple.png") });
  await step(page, 54);
  // Rock finishes on his turn (releasing Austin to 49 sitting face-down), and Austin's turn on the same tick starts 79 (get-up timer 0 for a fresh target) with 12245.
  await assertPair(page, [48, 79], [12519, 12245], 0);
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0. Debug skeletons use AKI Man hit bounds.", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(stepButton(page)).toBeEnabled();

  await reset(page);
  await control(page, 0);
  await tap(page, "Enter");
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
  await tap(page, "Escape");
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

  await tap(page, "Escape");
  await step(page, 12);
  await expect(page.getByText(/^Effect dispatches: strikes 1 · counters 1 · blocks 0 · cuts 0\./)).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  checkRuntime();
});

test("real C-Left rolls a lying target over and real A takes the reviewed ground hold", async ({ page }) => {
  const groundFiles: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType()==="fetch" && path.includes("/moves/ground/") && path.endsWith(".glb")) {
      groundFiles.push(path.split("/").at(-1)!);
    }
  });
  const checkRuntime = await loadPreview(page);
  await approachDownedAustin(page);
  const before = await position(players(page).nth(1));
  await tap(page, "KeyJ");
  await assertPair(page, [54, 55], [12366, 12367]);
  await step(page, 30);
  // Kane's taunt blocks Austin's get-up after the rollover while Rock moves in.
  await control(page, 3);
  await expect(motion(players(page).nth(3))).toContainText("focus P2");
  await walk(page, "KeyW", 1);
  await expect(state(players(page).nth(3))).toHaveText("27");
  await assertPair(page, [48, 49], [12519, 12521]);
  const after = await position(players(page).nth(1));
  expect(Math.abs(after.yaw - before.yaw)).toBeCloseTo(180);
  await control(page, 0);
  await step(page);
  await walk(page, "ArrowRight", 7);
  await step(page);
  await tap(page, "Enter");
  await assertPair(page, [70, 71], [12168, 12521]);
  expect(groundFiles).toEqual([]);
  await step(page, 10);
  await assertPair(page, [85, 86], [15975, 15976]);
  expect(groundFiles.sort()).toEqual([
    "sitting-reverse-armbar-part-2-target.glb", "sitting-reverse-armbar-part-2.glb",
    "sitting-reverse-armbar-target.glb", "sitting-reverse-armbar.glb",
  ]);
  await step(page, 53);
  await assertPair(page, [72, 73], [15977, 15978]);
  const timer=players(page).nth(1).getByText(/^Submission timer \d+$/);
  const remaining=Number((await timer.innerText()).split(" ").at(-1));
  await step(page, remaining);
  await expect(timer).toHaveText("Submission timer 0");
  await step(page);
  await assertPair(page, [48, 49], [12519, 12520]);
  checkRuntime();
});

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
      await tap(page, "Enter");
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

test("a back grab still pauses at the missing lock-up setup", async ({ page }, info) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 1);
  await tap(page, "KeyL");
  await control(page, 0);
  await walk(page, "ArrowUp", 7);
  await walk(page, "ArrowRight", 12);
  await tap(page, "Enter");
  await step(page, 12);
  await assertPair(page, [80, 1]);
  await expect(page.getByRole("status")).toHaveText("Player 1 reached state 80. Preview paused: Missing lock-up setup. Reset to restart.");
  await expect(motion(players(page).nth(0))).toContainText("animation 11892 / 13");
  await expect(stepButton(page)).toBeDisabled();
  await page.screenshot({ path: info.outputPath("missing-back-lockup-setup.png") });
  checkRuntime();
});

test("real C-Up reaches the apron and floor, then held Run slides back onto the mat", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0), trace = motion(rock);
  await page.keyboard.down("ArrowUp");
  try {
    await step(page, 30);
    await tap(page, "KeyI");
  } finally { await page.keyboard.up("ArrowUp"); }
  await expect(state(rock)).toHaveText("110");
  await expect(trace).toContainText("animation 12109 / 0");
  await step(page, 24);
  await expect(trace).toContainText("animation 12110 / 0");
  await step(page, 33);
  await expect(state(rock)).toHaveText("1");
  await expect(trace).toContainText("z 265.0 · yaw 180.0° · y 0.00 m");
  await expect(trace).toContainText("animation 11745 / 0 · location 2");
  const apronX = Number((await trace.innerText()).match(/^x ([\d.-]+)/)![1]);
  await walk(page, "ArrowRight", 4);
  await expect(trace).toContainText(`x ${(apronX + 12).toFixed(1)} · z 265.0 · yaw 180.0°`);
  await expect(trace).toContainText("animation 11757");
  await step(page);
  await expect(trace).toContainText("animation 11745");

  await page.keyboard.down("ArrowUp");
  try { await tap(page, "KeyI"); }
  finally { await page.keyboard.up("ArrowUp"); }
  await expect(state(rock)).toHaveText("110");
  await expect(trace).toContainText("animation 12128 / 0");
  await step(page, 26);
  await expect(trace).toContainText("yaw 180.0° · y -0.90 m");
  await expect(trace).toContainText("location 4");
  await step(page);
  await page.keyboard.down("ArrowDown");
  await page.keyboard.down("KeyK");
  try {
    for (let i = 0; i < 9 && await state(rock).textContent() !== "155"; i++) await step(page);
  } finally {
    await page.keyboard.up("KeyK");
    await page.keyboard.up("ArrowDown");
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
  await page.keyboard.down("ArrowDown");
  try { await tap(page, "KeyK"); }
  finally { await page.keyboard.up("ArrowDown"); }
  await expect(state(rock)).toHaveText("3");
  await expect(trace).toContainText("yaw 180.0°");
  const startZ = Number((await trace.innerText()).match(/z ([\d.-]+)/)![1]);
  await tap(page, "KeyQ");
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

for (const counter of [false, true]) test(`real Run selects an Irish whip and ${counter ? "B holds the first rope" : "rebound plays at the first rope"}`, async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  if (counter) await page.getByRole("textbox", { name: "Match seed" }).fill("7");
  await reset(page);
  await startFrontLockup(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];
  await tap(page, "KeyK");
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
    await tap(page, "Escape");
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
    for (const key of ["ArrowUp", "ArrowLeft", "KeyK"]) await page.keyboard.down(key);
    try {
      await stepUntil(page, rock, 10, 50);
      await expect(trace).toContainText(/animation 1208[4-7] \/ 0/);
      if (cancel) await tap(page, "KeyE");
      const min = cancel ? "120(?:89|90)" : "12092";
      const pattern = new RegExp(`animation ${min} / 0`);
      for (let i = 0; i < 81 && !pattern.test(await trace.innerText()); i++) await step(page);
      await expect(trace).toContainText(pattern);
      if (!cancel) {
        await page.keyboard.down("Enter");
        await step(page);
      }
    } finally {
      for (const key of ["KeyK", "ArrowLeft", "ArrowUp"]) await page.keyboard.up(key);
    }
  }
  await reset(page);
  await climb();
  try {
    await walk(page, "KeyW", 1);
    await step(page);
    await expect(trace).toContainText("animation 17144 / 0");
    await step(page, 119);
    await expect(trace).toContainText("animation 12092 / 0 · location 2048");
  } finally { await page.keyboard.up("Enter"); }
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

test("real ringside A grabs a standing apron opponent with slot 154 down to the floor", async ({ page }) => {
  const checkRuntime = await loadPreview(page);
  await reset(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];
  async function goToApron(index: number) {
    await control(page, index);
    await page.keyboard.down("ArrowUp");
    try { await step(page, 30); await tap(page, "KeyI"); }
    finally { await page.keyboard.up("ArrowUp"); }
    await step(page, 57);
    await expect(motion(players(page).nth(index))).toContainText("animation 11745 / 0 · location 2");
  }
  await goToApron(1);
  await goToApron(0);
  await walk(page, "ArrowRight", 65);
  await page.keyboard.down("ArrowUp");
  try { await tap(page, "KeyI"); }
  finally { await page.keyboard.up("ArrowUp"); }
  await step(page, 27);
  await expect(motion(rock)).toContainText("y -0.90 m");
  await step(page, 4);
  await tap(page, "Enter");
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
