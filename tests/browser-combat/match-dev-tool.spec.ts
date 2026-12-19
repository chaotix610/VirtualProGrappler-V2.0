import { expect, test, type Page } from "@playwright/test";
import { addGamepads, displayFrames, gamepadInput } from "../gamepadMock";
import { OUTPUT_PANELS } from "../../src/ui/combat/matchDevSnapshots";
import type { MatchRun } from "../../src/ui/combat/matchBootstrap";
import type { Match } from "../../src/game/combat/Match";
import type { PreparedMatch } from "../../src/ui/combat/matchBootstrap";

interface MatchElement extends HTMLElement {
  __vueParentComponent: {
    setupState: {
      session: {
        frame(time: number): void;
        run: MatchRun;
        assets: { prepared: PreparedMatch };
      };
    };
  };
}

const stagePath = "assets/environments/arenas/shared/models/stage/raw_stage.glb";
const akiModelPath = "assets/characters/models/aki_man.glb";
const austinModelPath = "assets/characters/models/steve_austin.glb";
const snapshots = (page: Page) => page.evaluate(() => window.__matchDevTool?.snapshot());
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const tick = (page: Page) => page.evaluate(() => window.__matchDevTool?.snapshot().gameplay?.clock.tick ?? 0);
const start = (page: Page) => page.keyboard.press("Enter");

async function until(page: Page, ticks: number) {
  const end = await tick(page) + ticks;
  await expect.poll(() => tick(page)).toBeGreaterThanOrEqual(end);
}

async function launch(page: Page) {
  await page.goto("/?match=1");
  await expect(button(page, "Pause")).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => window.__matchDevTool?.renderer()?.inspect().map(row => row.status)))
    .toEqual(["ready", "ready"]);
}

function watchErrors(page: Page, expectedPaths: string | readonly string[] = []) {
  const expected = typeof expectedPaths === "string" ? [expectedPaths] : expectedPaths;
  const unexpected: string[] = [];
  page.on("pageerror", error => unexpected.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && !(expected.length && message.text().includes("404"))) unexpected.push(message.text());
    if (message.type() === "warning" && /GL_INVALID|WebGL.*(lost|error)/i.test(message.text())) unexpected.push(message.text());
  });
  page.on("response", response => {
    if (response.status() >= 400 && !expected.some(path => response.url().includes(path))) {
      unexpected.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on("requestfailed", request => {
    if (request.failure()?.errorText !== "net::ERR_ABORTED") unexpected.push(`${request.failure()?.errorText} ${request.url()}`);
  });
  return () => expect(unexpected).toEqual([]);
}

test("launches from the root menu, confirms Exit, cleans the URL and preserves sandbox priority", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await page.addInitScript(() => {
    const prototype = AudioContext.prototype;
    const original = prototype.createBufferSource;
    const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const tracked = new Set(["keydown", "pointerdown", "focus", "blur", "visibilitychange", "focusin"]);
    const originalAdd = EventTarget.prototype.addEventListener;
    const originalRemove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      originalAdd.call(this, type, listener, options);
      if ((this === window || this === document) && tracked.has(type) && listener) {
        const callbacks = listeners.get(type) ?? new Set();
        callbacks.add(listener);
        listeners.set(type, callbacks);
      }
    };
    EventTarget.prototype.removeEventListener = function (type, listener, options) {
      originalRemove.call(this, type, listener, options);
      if ((this === window || this === document) && listener) listeners.get(type)?.delete(listener);
    };
    const metrics = { live: 0, maximum: 0, listenerCounts: () =>
      [...tracked].map(type => listeners.get(type)?.size ?? 0) };
    Object.assign(window, { matchTestAudio: metrics });
    prototype.createBufferSource = function () {
      const node = original.call(this);
      const start = node.start.bind(node), stop = node.stop.bind(node);
      let counted = false;
      node.start = (...args) => {
        start(...args);
        if (node.loop && !counted) {
          counted = true;
          metrics.maximum = Math.max(metrics.maximum, ++metrics.live);
        }
      };
      node.stop = (...args) => {
        stop(...args);
        if (counted) { counted = false; metrics.live--; }
      };
      return node;
    };
  });
  const audio = () => page.evaluate(() => Reflect.get(window, "matchTestAudio") as { live: number; maximum: number });
  const listeners = () => page.evaluate(() => Reflect.get(window, "matchTestAudio").listenerCounts() as number[]);
  await page.goto("/");
  const launcher = button(page, "Match Dev Tool");
  await launcher.focus();
  const menuListeners = await listeners();
  await page.keyboard.press("KeyK");
  await expect(button(page, "Pause")).toBeVisible({ timeout: 60_000 });
  await start(page);
  await expect(page.getByRole("heading", { name: "Match paused" })).toBeVisible();
  await expect.poll(async () => (await audio()).live).toBe(1);
  const frozen = await snapshots(page);
  await button(page, "Exit").click();
  await expect(button(page, "No")).toBeFocused();
  await button(page, "No").click();
  await expect(button(page, "Exit")).toBeFocused();
  expect(await snapshots(page)).toEqual(frozen);
  await button(page, "Exit").click();
  await button(page, "Yes").click();
  await expect(launcher).toBeVisible();
  expect(await snapshots(page)).toBeUndefined();
  expect(await listeners()).toEqual(menuListeners);
  await launcher.click();
  await expect(button(page, "Pause")).toBeVisible({ timeout: 60_000 });
  await button(page, "Pause").click();
  await expect.poll(async () => (await audio()).live).toBe(1);
  expect((await audio()).maximum).toBeLessThanOrEqual(3);
  await button(page, "Exit").click();
  await button(page, "Yes").click();
  await expect(launcher).toBeVisible();
  expect(await listeners()).toEqual(menuListeners);

  await page.goto("/?match=1&theme=red&match=2#ring");
  await expect(button(page, "Pause")).toBeVisible({ timeout: 60_000 });
  await button(page, "Pause").click();
  await button(page, "Exit").click();
  await button(page, "Yes").click();
  await expect(page).toHaveURL(/\?theme=red&match=2#ring$/);
  await page.goto("/?combat=1&match=1");
  await expect(page.getByRole("heading", { name: "Combat state machine" })).toBeVisible();
  expect(await snapshots(page)).toBeUndefined();
  checkErrors();
});

test("loads strict RAW assets with two skinned rigs and the approved alignment, lighting and camera", async ({ page }, info) => {
  const checkErrors = watchErrors(page);
  const modelRequests: string[] = [];
  page.on("request", request => {
    const pathname = new URL(request.url()).pathname.slice(1);
    if (request.resourceType() !== "script" && pathname.startsWith("assets/characters/models/") && pathname.endsWith(".glb")) {
      modelRequests.push(pathname);
    }
  });
  await launch(page);
  expect(modelRequests.sort()).toEqual([akiModelPath, austinModelPath]);
  const inspect = () => page.evaluate(() => {
    const renderer = window.__matchDevTool?.renderer();
    return { arena: renderer?.inspectArena(), characters: renderer?.inspect(true) };
  });
  const initial = await inspect();
  expect(initial.arena).toMatchObject({
    ready: true, rightHanded: true, preset: "B2", lightingPreset: "D", bloom: true,
    floorWalls: false, camera: { mode: "default", orbitEnabled: false, alpha: -Math.PI / 2 },
    wrappers: { ring_platform: { scaling: [0.825314, 0.825314, 0.825314] } },
    steps: [{ position: [2.895939, 0.472763, 3.004894] }, { position: [-2.895939, 0.472763, -3.004894] }],
  });
  expect(initial.characters).toHaveLength(2);
  expect(initial.characters?.map(row => row.path)).toEqual([
    "assets/characters/models/steve_austin.glb", "assets/characters/models/aki_man.glb",
  ]);
  expect(new Set(initial.characters?.map(row => row.skeletonId)).size).toBe(2);
  expect(initial.characters?.every(row => row.jointIds.length === 19 && row.activePrimitives > 0)).toBe(true);
  const canvasBounds = initial.arena?.landmarks.find(row => row.name === "canvas")?.bounds;
  expect(canvasBounds?.max[1]).toBeCloseTo(0.90, 1);
  expect(initial.arena?.landmarks.some(row => row.name === "canvas")).toBe(true);
  expect(initial.arena?.lights.map(row => row.name)).toEqual(["arena-fill", "wrestler-fill", "wrestler-key", "wrestler-rim"]);
  await start(page);
  const pauseDialog = page.getByRole("dialog", { name: "Match paused" });
  await expect(pauseDialog).toBeVisible();
  expect(await pauseDialog.locator("select").count()).toBe(0);
  const mainBox = await pauseDialog.boundingBox();
  expect(mainBox).not.toBeNull();
  // Main pause list overflows the fixed-height body slightly and scrolls inside it without clipping or expanding the frame.
  const bodyScroll = await pauseDialog.locator(".hud-dialog-body--pause").evaluate(el => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
  }));
  expect(bodyScroll.clientHeight).toBeGreaterThan(150);
  expect(bodyScroll.scrollHeight).toBeGreaterThanOrEqual(bodyScroll.clientHeight);
  await info.attach("RAW match camera", { body: await page.screenshot(), contentType: "image/png" });
  await button(page, "Camera & Overlays").click();
  expect(await page.getByRole("dialog").locator("select").count()).toBe(0);
  await button(page, /^Camera preset/).click();
  const presetDialog = page.getByRole("dialog", { name: "Camera preset" });
  await expect(presetDialog).toBeVisible();
  expect(await presetDialog.locator("select").count()).toBe(0);
  const presetBox = await presetDialog.boundingBox();
  expect(presetBox).not.toBeNull();
  expect(Math.abs(presetBox!.width - mainBox!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(presetBox!.height - mainBox!.height)).toBeLessThanOrEqual(1);
  // Fewer items stay vertically centered inside the same-size match-dialog.
  const centering = await presetDialog.evaluate(dialog => {
    const body = dialog.querySelector(".hud-dialog-body--pause")!.getBoundingClientRect();
    const content = dialog.querySelector(".hud-dialog-content--pause")!.getBoundingClientRect();
    const topSpace = content.top - body.top;
    const bottomSpace = body.bottom - content.bottom;
    return { diff: Math.abs(topSpace - bottomSpace), topSpace };
  });
  expect(centering.topSpace).toBeGreaterThan(10);
  expect(centering.diff).toBeLessThanOrEqual(4);
  await button(page, "Stage wide").click();
  await expect(page.getByRole("heading", { name: "Camera & Overlays" })).toBeVisible();
  for (const label of ["Dev orbit", "Debug skeleton", "Hit bounds", "Focus lines", "Floor walls"]) {
    await button(page, new RegExp(`^${label}`)).click();
    const toggleDialog = page.getByRole("dialog", { name: label });
    await expect(toggleDialog).toBeVisible();
    await toggleDialog.getByRole("button", { name: "On", exact: true }).click();
  }
  await expect.poll(async () => (await inspect()).arena?.camera).toMatchObject({ mode: "stageWide", orbitEnabled: true });
  await expect.poll(async () => (await inspect()).arena?.floorWalls).toBe(true);
  await expect.poll(async () => (await inspect()).characters?.map(row => row.overlays)).toEqual([
    { skeleton: true, hitBounds: true, focus: true }, { skeleton: true, hitBounds: true, focus: true },
  ]);
  const withHitBounds = (await inspect()).characters!;
  expect(withHitBounds[0].hitRadii?.[4]).toBeCloseTo(17.25, 4);
  expect(withHitBounds[1].hitRadii?.[4]).toBeCloseTo(18.75, 4);
  expect(withHitBounds[0].hitCircles?.[0]).toBeCloseTo(0.416, 4);
  expect(withHitBounds[0].hitCircles?.[3]).toBeCloseTo(0.05, 4);
  expect(withHitBounds[0].hitCircles?.[4]).toBeCloseTo(0.1725, 4);
  expect(withHitBounds[1].hitCircles?.[0]).toBeCloseTo(0.416, 4);
  expect(withHitBounds[1].hitCircles?.[3]).toBeCloseTo(0.05, 4);
  expect(withHitBounds[1].hitCircles?.[4]).toBeCloseTo(0.1875, 4);
  const previousAngle = (await inspect()).arena!.camera.alpha;
  await page.mouse.move(160, 795);
  await page.mouse.down();
  await page.mouse.move(255, 795, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await inspect()).arena?.camera.alpha).not.toBe(previousAngle);
  await button(page, /^Dev orbit/).click();
  await page.getByRole("dialog", { name: "Dev orbit" }).getByRole("button", { name: "Off", exact: true }).click();
  await button(page, /^Camera preset/).click();
  await button(page, "Match camera").click();
  await expect.poll(async () => (await inspect()).arena?.camera).toMatchObject({
    mode: "default", orbitEnabled: false, alpha: -Math.PI / 2,
  });
  const contextReady = await page.getByLabel("RAW is WAR match").evaluate(node => {
    const gl = (node as HTMLCanvasElement).getContext("webgl2");
    return Boolean(gl && !gl.isContextLost() && gl.getError() === gl.NO_ERROR);
  });
  expect(contextReady).toBe(true);
  checkErrors();
});

test("allows Exit while a strict asset waits and names a failed RAW asset", async ({ page }) => {
  const checkErrors = watchErrors(page, [stagePath, akiModelPath]);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await page.route(`**/${stagePath}`, async route => {
    requested = true;
    await held;
    await route.fulfill({ status: 404, body: "Stage fixture missing" }).catch(() => {});
  });
  await page.goto("/?match=1");
  await expect(page.getByRole("status", { name: "" }).filter({ hasText: "Loading match…" })).toBeVisible();
  await expect.poll(() => requested).toBe(true);
  expect(await tick(page)).toBe(0);
  await button(page, "Exit").click();
  await expect(button(page, "No")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Loading match…")).toBeVisible();
  await button(page, "Exit").click();
  await button(page, "Yes").click();
  await expect(button(page, "Match Dev Tool")).toBeVisible();
  release();
  await page.unroute(`**/${stagePath}`);
  await page.route(`**/${stagePath}`, route => route.fulfill({ status: 404, body: "Stage fixture missing" }));
  await button(page, "Match Dev Tool").click();
  await expect(page.getByRole("heading", { name: "Match unavailable" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("alert")).toContainText(stagePath);
  await expect(page.getByRole("alert")).toContainText("404");
  await button(page, "Exit").click();
  await button(page, "No").click();
  await expect(page.getByRole("heading", { name: "Match unavailable" })).toBeVisible();
  await button(page, "Exit").click();
  await button(page, "Yes").click();
  await expect(button(page, "Match Dev Tool")).toBeVisible();

  await page.unroute(`**/${stagePath}`);
  await page.route(`**/${akiModelPath}`, route => route.fulfill({ status: 404, body: "AKI model missing" }));
  await button(page, "Match Dev Tool").click();
  await expect(page.getByRole("heading", { name: "Match unavailable" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("alert")).toContainText(akiModelPath);
  await expect(page.getByRole("alert")).toContainText("404");
  await button(page, "Exit").click();
  await button(page, "Yes").click();
  await expect(button(page, "Match Dev Tool")).toBeVisible();
  checkErrors();
});

test("runs real P1 combat, preserves neutral Idle turns and gates Controller 2 through explicit rejoin", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await addGamepads(page, [{ index: 3, id: "Second controller" }]);
  await launch(page);
  expect((await snapshots(page))?.opponent).toBe("idle");
  await page.keyboard.down("KeyA");
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[0].spatial.x).toBeGreaterThan(12);
  await page.keyboard.up("KeyA");
  await page.keyboard.press("KeyL");
  await expect.poll(async () => (await snapshots(page))!.effects.some(effect => effect.kind === "strike")).toBe(true);
  const hit = (await snapshots(page))!.gameplay!.participants[1];
  expect(hit.condition.health).toBeLessThan(255);
  expect((await snapshots(page))!.gameplay!.participants.some(row => row.attitude.spirit !== 50)).toBe(true);
  expect(hit.input).toMatchObject({ down: 0, pressed: 0, stick: { x: 0, y: 0 } });
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[1].state.leaf).toBe(1);

  await start(page);
  await button(page, /^Opponent Control/).click();
  const cpu = button(page, "CPU");
  await expect(cpu).toBeEnabled();
  await cpu.click();
  await expect(cpu).toHaveAttribute("aria-pressed", "true");
  expect(await page.getByRole("dialog").locator("select").count()).toBe(0);
  await button(page, /^CPU difficulty/).click();
  await expect(page.getByRole("heading", { name: "CPU difficulty" })).toBeVisible();
  await button(page, "Hard").click();
  await expect(button(page, /^CPU difficulty/)).toContainText("Hard");
  await button(page, "Back").click();
  await expect(button(page, /^Opponent Control/)).toContainText("CPU · Hard");
  await start(page);
  await expect(page.getByText("P2 · CPU · Hard")).toBeVisible();
  const p2StartX = (await snapshots(page))!.gameplay!.participants[1].spatial.x;
  await expect.poll(async () => {
    const view = (await snapshots(page))!;
    return Math.abs(view.gameplay!.participants[1].spatial.x - p2StartX) > 10 || view.gameplay!.participants[1].state.leaf !== 1;
  }).toBe(true);
  expect((await snapshots(page))?.cpu).toMatchObject({ writer: "cpu", preset: "hard" });
  expect((await snapshots(page))?.screen).toBe("running");

  // Reset match restores P2 to Idle and Normal difficulty.
  await start(page);
  await button(page, "Reset match").click();
  expect((await snapshots(page))?.opponent).toBe("idle");
  expect((await snapshots(page))?.difficulty).toBe("normal");
  expect(await tick(page)).toBe(0);

  await start(page);
  await button(page, /^Opponent Control/).click();
  await button(page, "Controller 2").click();
  await expect(page.getByRole("status").filter({ hasText: "Unassigned" })).toBeVisible();
  await button(page, /^P2 device/).click();
  await expect(page.getByRole("heading", { name: "P2 device" })).toBeVisible();
  await button(page, "Gamepad #4 · Second controller").click();
  await expect(page.getByRole("status").filter({ hasText: "Connected · Gamepad #4 · Second controller" })).toBeVisible();
  await button(page, "Back").click();
  await start(page);
  await expect(button(page, "Pause")).toBeVisible();
  await displayFrames(page);
  const initialZ = (await snapshots(page))!.gameplay!.participants[0].spatial.z;
  await page.keyboard.down("KeyW");
  await gamepadInput(page, 3, { axes: { 0: -0.8 }, buttons: { 9: 1, 5: 1 } });
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants.map(row => row.input.down)).toEqual([0x800, 0x10]);
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[1].state.leaf).toBe(76);
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[0].spatial.z).toBeGreaterThan(initialZ);
  const before = await tick(page);
  await until(page, 3);
  expect(await tick(page)).toBeGreaterThan(before);
  expect((await snapshots(page))?.screen).toBe("running");
  await page.keyboard.up("KeyW");
  await page.evaluate(() => window.mockGamepads.disconnect(3));
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[1].input.stick.x).toBe(0);
  await expect(page.getByText(/P2 ·.*Second controller/)).toBeVisible();

  await start(page);
  await button(page, /^Opponent Control/).click();
  await expect(page.getByRole("status").filter({ hasText: "Disconnected · Gamepad #4 · Second controller" })).toBeVisible();
  await page.evaluate(() => window.mockGamepads.connect(3, "Second controller", { axes: { 0: -0.8 }, buttons: { 0: 1 } }));
  await button(page, /^P2 device/).click();
  await button(page, "Rejoin · Gamepad #4 · Second controller").click();
  await button(page, "Back").click();
  await start(page);
  await until(page, 5);
  expect((await snapshots(page))!.gameplay!.participants[1].input).toMatchObject({ down: 0, pressed: 0, stick: { x: 0, y: 0 } });
  await gamepadInput(page, 3, { axes: { 0: 0 }, buttons: { 0: 0 } });
  await gamepadInput(page, 3, { axes: { 0: 0.85 }, buttons: { 1: 1 } });
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[1].input).toMatchObject({
    down: 0x4000, stick: { x: 68 },
  });
  checkErrors();
});

test("freezes gameplay at Start and keeps HUD, all developer panels and both audio switches independent", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await expect(page.getByRole("meter", { name: "AUSTIN Spirit / Attitude" })).toHaveAttribute("value", "50");
  await expect(page.getByRole("meter", { name: "AKI MAN Spirit / Attitude" })).toHaveAttribute("value", "50");
  const hudSlots = page.locator(".spirit-hud-slot");
  await expect(hudSlots).toHaveCount(2);
  await expect(hudSlots.nth(0)).toHaveAttribute("data-corner", "bottom-left");
  await expect(hudSlots.nth(1)).toHaveAttribute("data-corner", "bottom-right");
  await expect(hudSlots.nth(0)).toHaveAttribute("data-spirit-level", "1");
  await expect(hudSlots.nth(1)).toHaveAttribute("data-spirit-level", "1");
  await expect(hudSlots.nth(0).locator(".spirit-hud-name")).toHaveText("AUSTIN");
  await expect(hudSlots.nth(1).locator(".spirit-hud-name")).toHaveText("AKI MAN");
  await expect(hudSlots.nth(0).locator(".spirit-hud-controller")).toHaveText("1");
  await expect(hudSlots.nth(1).locator(".spirit-hud-controller")).toHaveText("2");
  await expect(hudSlots.nth(0).locator(".spirit-bar-fill")).toHaveAttribute("fill", "#67E504");
  const hudColors = [
    await hudSlots.nth(0).getAttribute("data-hud-color"),
    await hudSlots.nth(1).getAttribute("data-hud-color"),
  ];
  expect(hudColors[0]).not.toBe(hudColors[1]);
  await expect(page.getByLabel("Match clock")).toContainText(/\d{2}:\d{2}/);
  await page.keyboard.down("KeyL");
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[0].state.leaf,
    { intervals: [5, 10, 20] }).toBe(34);
  await start(page);
  const frozen = (await snapshots(page))!.gameplay;
  await page.waitForTimeout(350);
  expect((await snapshots(page))!.gameplay).toEqual(frozen);

  await button(page, /^Sound Effects/).click();
  const sfxDialog = page.getByRole("dialog", { name: "Sound Effects" });
  await expect(sfxDialog).toBeVisible();
  await sfxDialog.getByRole("button", { name: "Off", exact: true }).click();
  await expect(button(page, /^Sound Effects/)).toHaveAttribute("aria-pressed", "false");
  await expect(button(page, /^Background Music/)).toHaveAttribute("aria-pressed", "true");
  await button(page, /^Background Music/).click();
  await page.getByRole("dialog", { name: "Background Music" }).getByRole("button", { name: "Off", exact: true }).click();
  await expect(button(page, /^Background Music/)).toHaveAttribute("aria-pressed", "false");
  await button(page, /^Sound Effects/).click();
  await page.getByRole("dialog", { name: "Sound Effects" }).getByRole("button", { name: "On", exact: true }).click();
  await expect(button(page, /^Sound Effects/)).toHaveAttribute("aria-pressed", "true");
  await button(page, /^HUD/).click();
  await page.getByRole("dialog", { name: "HUD" }).getByRole("button", { name: "Off", exact: true }).click();
  await button(page, /^Dev Outputs/).click();
  for (const panel of OUTPUT_PANELS) {
    await page.getByRole("dialog").getByRole("button", { name: `${panel} Off`, exact: true }).click();
    await page.getByRole("dialog", { name: panel }).getByRole("button", { name: "On", exact: true }).click();
  }
  await start(page);
  await expect(page.getByRole("heading", { name: "Dev Outputs", exact: true })).toBeVisible();
  await button(page, "Back").click();
  await start(page);
  await expect(button(page, "Pause")).toBeVisible();
  expect(await tick(page)).toBeLessThan((frozen?.clock.tick ?? 0) + 15);
  await expect.poll(async () => (await snapshots(page))!.gameplay!.participants[0].state.leaf).toBe(1);
  await page.keyboard.up("KeyL");
  await expect(page.getByRole("meter")).toHaveCount(0);
  for (const panel of OUTPUT_PANELS) await expect(page.getByRole("heading", { name: panel, exact: true })).toBeVisible();
  const fixture = page.getByRole("region", { name: "Fixture & Movesets" });
  await expect(fixture).toContainText("raw_is_war");
  await expect(fixture).toContainText("steve-austin");
  await expect(fixture).toContainText("157");
  // CT-D9 adds Austin’s 23 catch, throw and perch files to the 514 Stage B baseline.
  await expect(fixture).toContainText('"selectedClips": 537');
  await expect(fixture).toContainText("Normalized per model · 0.01 m/unit");
  await expect(fixture).toContainText(austinModelPath);
  await expect(fixture).toContainText(akiModelPath);
  await expect(fixture).not.toContainText("aki_man_2x");
  const refereePanel = page.getByRole("region", { name: "Timers & Referee" });
  await expect(refereePanel).toContainText('"phase": "active"');
  await expect(refereePanel).toContainText('"elapsedActiveTicks"');
  checkErrors();
});

const root = (page: Page) => page.locator("main.match-tool");
const advance = (page: Page, updates = 0) => page.evaluate(count => Reflect.get(window, "advanceMatch")(count), updates);

test("real floor whip hits the c1 post in RAW is WAR and leaves the runner face up", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });

    const { match, runtime } = session.run;
    const [actor, receiver] = match.wrestlers;
    // Stage a diagonal floor lock-up with a run-up toward the step-free c1 post.
    for (const [w, x, yaw] of [[actor, 423, 315], [receiver, 371, 135]] as const) {
      const body = w.body!;
      Object.assign(body.position, { x, z: -x });
      body.loc.applyCode(2, body.position);
      body.yaw = yaw;
      body.loc.updateSides(body.position, body.pelvis);
      body.commitPose(true);
    }
    const enter = runtime.grapples.prepareLockup(actor, receiver, {
      strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
      specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
    }, match);
    if (!enter) throw new Error("Could not stage the floor lock-up");
    enter();
  });
  const receiver = async () => (await snapshots(page))!.gameplay!.participants[1];
  await advance(page);
  await advance(page, 7);
  await page.keyboard.down("KeyW");
  await page.keyboard.down("KeyD");
  try {
    await page.keyboard.press("Period");
    await advance(page, 1);
  } finally {
    await page.keyboard.up("KeyD");
    await page.keyboard.up("KeyW");
  }
  expect((await receiver()).state).toMatchObject({ leaf: 12, clip: 11982 });
  for (let i = 0; i < 75 && (await receiver()).state.leaf !== 22; i++) await advance(page, 1);
  const impact = await receiver();
  expect(impact.state).toMatchObject({ leaf: 22, clip: 12625, frame: 0 });
  expect(impact.spatial).toMatchObject({ location: "floor", y: 0 });
  expect(impact.spatial.yaw).toBeCloseTo(-45);
  expect(Math.hypot(impact.spatial.x - 280, impact.spatial.z + 280)).toBeLessThan(60);
  await advance(page, 44);
  expect((await receiver()).state).toMatchObject({ leaf: 22, clip: 12625, frame: 44 });
  await advance(page, 1);
  expect((await receiver()).state).toMatchObject({ leaf: 49, clip: 12520 });
  expect((await receiver()).spatial).toMatchObject({ location: "floor", y: 0 });
  expect((await snapshots(page))?.blockReason).toBeNull();
  checkErrors();
});

test("real P1 input rolls away from 49 and stands up", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });
  });
  const p1 = async () => (await snapshots(page))!.gameplay!.participants[0];
  const untilLeaf = async (leaf: number, maxUpdates: number) => {
    for (let update = 0; update < maxUpdates && (await p1()).state.leaf !== leaf; update++) {
      await advance(page, 1);
    }
    expect((await p1()).state.leaf).toBe(leaf);
  };
  await advance(page);
  await advance(page, 16);

  for (const roll of [true, false]) {
    await root(page).evaluate(element => {
      const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
      const [roller, opponent] = match.wrestlers;
      roller.body!.yaw = 0;
      roller.setEndPosture(46);
      opponent.body!.rebasePelvis({ x: 0, z: 150 });
      match.rng.draw = () => 999;
      match.setState(roller, 49);
      roller.body!.rebasePelvis({ x: 0, z: 0 });
      runtime.timers.extendGetUp(roller, 4);
    });
    await advance(page, 1);
    const lying = await p1();
    expect(lying.state.leaf).toBe(49);
    expect(lying.timers.getUp).toBeGreaterThan(0);

    if (roll) await page.keyboard.down("KeyA");
    try {
      await untilLeaf(roll ? 153 : 79, 12);
      if (roll) {
        const entry = (await p1()).state;
        expect(entry.step).toBe(0);
        expect([12135, 12137]).toContain(entry.clip);
      }
    } finally {
      if (roll) await page.keyboard.up("KeyA");
    }

    await untilLeaf(48, 115);
    if (roll) expect(Math.abs((await p1()).spatial.pose[0].x - lying.spatial.pose[0].x)).toBeGreaterThanOrEqual(40);
    await untilLeaf(1, 2);
    expect((await snapshots(page))?.blockReason).toBeNull();
    expect((await snapshots(page))?.diagnostic).toBeNull();
  }
  checkErrors();
});

test("real P1 input rolls out under the ropes onto the floor (Stage B RA-D8) and stands up", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });
  });
  const p1 = async () => (await snapshots(page))!.gameplay!.participants[0];
  await advance(page);
  await advance(page, 16);

  // Stage P1 lying face-down 70 cm from the -X rope (within RA-D8 face-down band 60..80 cm, along 0 in -160..+140 cm).
  await root(page).evaluate(element => {
    const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
    const [roller, opponent] = match.wrestlers;
    roller.body!.yaw = 0;
    roller.setEndPosture(47);
    opponent.body!.rebasePelvis({ x: 100, z: 0 });
    match.rng.draw = () => 999;
    match.setState(roller, 49);
    roller.body!.rebasePelvis({ x: -160, z: 0 });
    runtime.timers.extendGetUp(roller, 4);
  });
  await advance(page, 1);
  expect((await p1()).state.leaf).toBe(49);
  expect((await p1()).spatial.location).toBe("ring");

  const clipsSeen: number[] = [];
  let switchedToFloorOn12153 = false;
  await page.keyboard.down("KeyD");
  try {
    for (let u = 0; u < 12; u++) {
      await advance(page, 1);
      const cur = await p1();
      if (cur.state.leaf === 153) {
        clipsSeen.push(cur.state.clip!);
        break;
      }
    }
    expect((await p1()).state).toMatchObject({ leaf: 153, step: 0, clip: 12136 });
  } finally {
    await page.keyboard.up("KeyD");
  }

  // Advance through 12136 (15) -> 12142 (44) -> 12153 (33, floor) -> 12157 (10, floor) -> 48 -> 1.
  let entered48 = false;
  let entered1 = false;
  for (let u = 0; u < 115; u++) {
    await advance(page, 1);
    const cur = await p1();
    if (cur.state.leaf === 153 && clipsSeen.at(-1) !== cur.state.clip) {
      clipsSeen.push(cur.state.clip!);
      if (cur.state.clip === 12153 && cur.spatial.location === "floor" && cur.spatial.y === 0) {
        switchedToFloorOn12153 = true;
      }
    }
    if (cur.state.leaf === 48) entered48 = true;
    if (entered48 && cur.state.leaf === 1) {
      entered1 = true;
      break;
    }
  }

  const final = await p1();
  expect(clipsSeen).toEqual([12136, 12142, 12153, 12157]);
  expect(switchedToFloorOn12153).toBe(true);
  expect(entered48).toBe(true);
  expect(entered1).toBe(true);
  expect(final.spatial.location).toBe("floor");
  expect(final.spatial.y).toBe(0);
  expect(final.spatial.pose[0].x).toBeLessThan(-280);
  const directorSnap = (await snapshots(page))!.director;
  expect(directorSnap?.countOut.outside[0]).toBe(true);
  expect(directorSnap?.countOut.outsideTicks[0]).toBeGreaterThan(0);
  expect((await snapshots(page))?.blockReason).toBeNull();
  expect((await snapshots(page))?.diagnostic).toBeNull();
  checkErrors();
});

test("commits authored pinfall and submission results, prefers named gaps and replays a reset identically", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });
  });

  await start(page);
  await button(page, /^HUD/).click();
  await page.getByRole("dialog", { name: "HUD" }).getByRole("button", { name: "Off", exact: true }).click();
  await button(page, /^Opponent Control/).click();
  await button(page, "Controller 2").click();
  await button(page, "Back").click();
  await button(page, /^Dev Outputs/).click();
  await button(page, "Clock Off").click();
  await page.getByRole("dialog", { name: "Clock" }).getByRole("button", { name: "On", exact: true }).click();
  await button(page, "Back").click();
  await button(page, "Reset match").click();
  expect(await tick(page)).toBe(0);
  expect((await snapshots(page))?.opponent).toBe("idle");

  const replay = async () => {
    await advance(page);
    await page.keyboard.down("KeyA");
    await advance(page, 21);
    await page.keyboard.up("KeyA");
    await page.keyboard.press("KeyL");
    await advance(page, 28);
    const view = (await snapshots(page))!;
    return { game: view.gameplay, effects: view.effects.map(({ generation: _generation, ...event }) => event) };
  };
  const first = await replay();
  expect(first.effects).toEqual([expect.objectContaining({ kind: "strike", target: 1 })]);
  await start(page);
  await button(page, "Reset match").click();
  expect(await replay()).toEqual(first);
  expect((await snapshots(page))?.presentation).toMatchObject({ hud: false, outputs: ["Clock"] });

  await start(page);
  await button(page, /^HUD/).click();
  await page.getByRole("dialog", { name: "HUD" }).getByRole("button", { name: "On", exact: true }).click();
  await button(page, "Reset match").click();
  await root(page).evaluate(element => {
    const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
    const [actor, receiver] = match.wrestlers;
    // Seed the reviewed rear lock-up so the real A selection chooses Austin's School Boy.
    actor.body!.position.x = -32;
    receiver.body!.position.x = 32;
    receiver.body!.yaw = actor.body!.yaw;
    match.rng.draw = () => 999;
    runtime.condition.set(receiver, { health: 0, lastDamage: 60 });
    const enter = runtime.grapples.prepareLockup(actor, receiver, {
      strong: true, back: true, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
      specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
    }, match);
    if (!enter) throw new Error("Rear lock-up setup failed");
    enter();
  });
  await advance(page);
  await advance(page, 8);
  await page.keyboard.press("KeyK");
  await advance(page, 1);
  expect((await snapshots(page))?.blockReason).toBe("Loading selected animation");
  expect((await snapshots(page))?.gameplay?.participants[0].state.move?.slot).toBe(77);
  await expect.poll(async () => {
    await advance(page);
    return (await snapshots(page))?.blockReason;
  }).toBeNull();
  await advance(page, 1);
  expect((await snapshots(page))?.gameplay?.participants[0].state.clip).toBe(14414);
  const pin = async () => (await snapshots(page))?.gameplay?.participants[1].timers.pin;
  for (let check = 0; check < 100 && !(await pin()); check++) await advance(page, 1);
  expect(await pin()).toMatchObject({ holdOrdinal: 0 });
  for (const [ordinal, count] of [[29, 0], [30, 1], [59, 1], [60, 2], [89, 2]]) {
    await advance(page, ordinal - (await pin())!.holdOrdinal);
    expect(await pin()).toMatchObject({ holdOrdinal: ordinal, lastRefereeCount: count });
    if (count > 0) {
      await expect(page.locator("[data-callout='pin']")).toContainText(`Pin count · ${count}`);
    }
    if (ordinal === 30) {
      await start(page);
      const frozen = await snapshots(page);
      await advance(page, 60);
      expect(await snapshots(page)).toEqual(frozen);
      await start(page);
      await advance(page);
      expect(await pin()).toMatchObject({ holdOrdinal: 30, lastRefereeCount: 1 });
    }
  }
  const beforeFall = await tick(page);
  await advance(page, 20);
  await expect(page.getByRole("heading", { name: "Development result" })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Pinfall");
  await expect(page.getByRole("dialog")).toContainText("AUSTIN");
  await expect(page.getByRole("dialog")).toContainText("AKI MAN");
  expect(await tick(page)).toBe(beforeFall + 1);
  expect(await pin()).toMatchObject({ phase: "defeat", holdOrdinal: 90, lastRefereeCount: 3 });
  await button(page, "Exit").click();
  await button(page, "No").click();
  expect(await tick(page)).toBe(beforeFall + 1);
  await button(page, "Reset match").click();

  for (const gap of [false, true]) {
    await root(page).evaluate(async (element, competingGap) => {
      const { session } = (element as MatchElement).__vueParentComponent.setupState;
      const { match, runtime } = session.run;
      const [actor, receiver] = match.wrestlers;
      const catalogPath = "/src/data/combat/catalog.ts";
      const selectionPath = "/src/game/combat/attackSelection.ts";
      const { combatCatalog }: typeof import("../../src/data/combat/catalog") = await import(catalogPath);
      const { availableAttack }: typeof import("../../src/game/combat/attackSelection") = await import(selectionPath);
      const continuation = availableAttack(actor.moveset!, actor.moveset!.continuations.get(238)!, combatCatalog)!;
      await session.assets.prepared.clips.load([continuation.master.actorFile, continuation.master.receiverFile]);
      actor.body!.position.x = -40;
      runtime.condition.set(receiver, { health: 20, joints: [0, 0, 0, 0, 0] });
      if (!runtime.mat.startSubmission(actor, continuation, actor, receiver, match)) throw new Error("Submission setup failed");
      if (competingGap) {
        const readGap = runtime.namedGap.bind(runtime);
        runtime.namedGap = () => {
          if (!readGap() && runtime.mat.submissionSnapshot(receiver)?.phase === "defeat") {
            // Simulate an unreviewed continuation reported during the same source tick.
            const unresolved = { ...continuation, master: { ...continuation.master, receiverFile: -1 } };
            runtime.mat.startSubmission(actor, unresolved, actor, receiver, match);
          }
          return readGap();
        };
      }
    }, gap);
    await advance(page);
    await advance(page, 40);
    if (gap) {
      await expect(page.getByRole("heading", { name: "Named gap" })).toBeVisible();
      await expect(page.getByRole("alert")).toContainText("hold continuation");
      expect((await snapshots(page))?.result).toBeNull();
    } else {
      await expect(page.getByRole("heading", { name: "Development result" })).toBeVisible();
      await expect(page.getByRole("dialog")).toContainText("Submission");
      expect((await snapshots(page))?.effects).toEqual([expect.objectContaining({ kind: "wrench", sequence: 1 })]);
    }
    expect(await tick(page)).toBe(31);
    await button(page, "Reset match").click();
    expect(await tick(page)).toBe(0);
  }
  checkErrors();
});

test("real P1 R picks up a lying opponent, held for the full pick-up and tapped for the half", async ({ page }, testInfo) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });
  });
  const p1 = async () => (await snapshots(page))!.gameplay!.participants[0];
  const p2 = async () => (await snapshots(page))!.gameplay!.participants[1];
  const seatPair = () => root(page).evaluate(element => {
    const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
    const [actor, target] = match.wrestlers;
    match.rng.draw = () => 999;
    actor.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
    if (actor.state !== 1) match.setState(actor, 1);
    target.body!.yaw = 0;
    target.setEndPosture(46);
    if (target.state !== 49) match.setState(target, 49);
    else {
      match.setState(target, 1);
      target.setEndPosture(46);
      match.setState(target, 49);
    }
    target.body!.rebasePelvis({ x: 0, z: 0 });
    actor.body!.yaw = -90;
    actor.body!.rebasePelvis({ x: 80, z: 0 });
    runtime.timers.extendGetUp(target, 300);
    for (const w of [actor, target]) {
      w.body!.previousPosition = { ...w.body!.position };
      w.body!.previousYaw = w.body!.yaw;
      w.body!.commitPose(true);
    }
  });

  await advance(page);
  await advance(page, 16);

  // Full pick-up: hold BracketRight (R).
  await seatPair();
  await advance(page, 1);
  await page.keyboard.down("BracketRight");
  try {
    await advance(page, 1);
    expect((await p1()).state).toMatchObject({ leaf: 56, clip: 12248 });
    expect((await p2()).state).toMatchObject({ leaf: 57, clip: 12249 });
    await page.screenshot({ path: testInfo.outputPath("pickup-56-57.png") });
    for (let u = 0; u < 100 && (await p1()).state.leaf === 56; u++) await advance(page, 1);
    expect((await p1()).state.leaf).toBe(48);
    expect((await p2()).state.leaf).toBe(50);
  } finally {
    await page.keyboard.up("BracketRight");
  }
  expect((await snapshots(page))?.blockReason).toBeNull();
  expect((await snapshots(page))?.diagnostic).toBeNull();

  // Half pick-up: one-update BracketRight tap preserves saved getUp timer (PS-D8).
  await seatPair();
  await advance(page, 1);
  const beforeGetUp = (await p2()).timers.getUp;
  expect(beforeGetUp).toBeGreaterThan(100);
  await page.keyboard.down("BracketRight");
  await advance(page, 1);
  await page.keyboard.up("BracketRight");
  expect((await p1()).state).toMatchObject({ leaf: 56, clip: 12248 });
  expect((await p2()).state).toMatchObject({ leaf: 57, clip: 12249 });
  for (let u = 0; u < 80 && (await p1()).state.leaf === 56; u++) await advance(page, 1);
  expect((await p1()).state.leaf).toBe(48);
  expect((await p2()).state.leaf).toBe(49);
  expect(Math.abs((await p2()).timers.getUp - beforeGetUp)).toBeLessThanOrEqual(2);
  expect((await snapshots(page))?.blockReason).toBeNull();
  expect((await snapshots(page))?.diagnostic).toBeNull();
  checkErrors();
});

test("real P1 R still guards outside pick-up eligibility", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });
  });
  const p1 = async () => (await snapshots(page))!.gameplay!.participants[0];
  await advance(page);
  await advance(page, 16);

  const cases = [
    { name: "standing 80 cm ahead", lying: false, actorPos: { x: 0, z: -80 }, actorYaw: 0 },
    { name: "lying 100 cm away", lying: true, actorPos: { x: 0, z: -100 }, actorYaw: 0 },
    { name: "lying behind P1", lying: true, actorPos: { x: 0, z: -80 }, actorYaw: 180 },
  ] as const;

  for (const c of cases) {
    await root(page).evaluate((element, cfg) => {
      const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
      const [actor, target] = match.wrestlers;
      actor.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
      if (actor.state !== 1) match.setState(actor, 1);
      target.body!.yaw = 90;
      if (cfg.lying) {
        if (target.state !== 1) match.setState(target, 1);
        target.setEndPosture(46);
        match.setState(target, 49);
        runtime.timers.extendGetUp(target, 300);
      } else {
        target.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
        if (target.state !== 1) match.setState(target, 1);
      }
      target.body!.rebasePelvis({ x: 0, z: 0 });
      actor.body!.yaw = cfg.actorYaw;
      actor.body!.rebasePelvis(cfg.actorPos);
      for (const w of [actor, target]) {
        w.body!.previousPosition = { ...w.body!.position };
        w.body!.previousYaw = w.body!.yaw;
        w.body!.commitPose(true);
      }
    }, c);

    await page.keyboard.down("BracketRight");
    await advance(page, 1);
    await page.keyboard.up("BracketRight");
    expect((await p1()).state.leaf, c.name).toBe(76);
    for (let u = 0; u < 20 && (await p1()).state.leaf !== 1; u++) await advance(page, 1);
    expect((await snapshots(page))?.blockReason).toBeNull();
    expect((await snapshots(page))?.diagnostic).toBeNull();
  }
  checkErrors();
});

test("real P1 C-Down steps over a lying opponent and a run hurdles one", async ({ page }, testInfo) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });
  });
  const p1 = async () => (await snapshots(page))!.gameplay!.participants[0];
  const p2 = async () => (await snapshots(page))!.gameplay!.participants[1];
  await advance(page);
  await advance(page, 16);

  // Step-over 158: P2 lying face up across P1's facing, pelvis 90 cm ahead.
  await root(page).evaluate(element => {
    const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
    const [actor, target] = match.wrestlers;
    actor.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
    if (actor.state !== 1) match.setState(actor, 1);
    target.body!.yaw = 90;
    target.setEndPosture(46);
    match.setState(target, 49);
    runtime.timers.extendGetUp(target, 300);
    target.body!.rebasePelvis({ x: 0, z: 0 });
    actor.body!.yaw = 0;
    actor.body!.rebasePelvis({ x: 0, z: -90 });
    for (const w of [actor, target]) {
      w.body!.previousPosition = { ...w.body!.position };
      w.body!.previousYaw = w.body!.yaw;
      w.body!.commitPose(true);
    }
  });
  await advance(page, 1);
  const targetBefore = (await p2()).spatial.pose[0];

  await page.keyboard.down("Period");
  await advance(page, 1);
  await page.keyboard.up("Period");
  expect((await p1()).state).toMatchObject({ leaf: 158, clip: 11979 });
  await advance(page, 10);
  await page.screenshot({ path: testInfo.outputPath("stepover-158.png") });
  for (let u = 0; u < 30 && (await p1()).state.leaf === 158; u++) await advance(page, 1);
  expect((await p1()).state.leaf).toBe(48);
  expect((await p2()).state.leaf).toBe(49);
  const targetAfter = (await p2()).spatial.pose[0];
  expect(Math.hypot(targetAfter.x - targetBefore.x, targetAfter.z - targetBefore.z)).toBeLessThan(0.01);
  for (let u = 0; u < 5 && (await p1()).state.leaf !== 1; u++) await advance(page, 1);

  // Run hurdle 159: P1 runs across the ring toward P2 lying perpendicular, 3 -> 159 (11980) -> 3.
  await root(page).evaluate(element => {
    const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
    const [actor, target] = match.wrestlers;
    actor.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
    if (actor.state !== 1) match.setState(actor, 1);
    target.body!.yaw = 90;
    target.setEndPosture(46);
    if (target.state !== 49) match.setState(target, 49);
    runtime.timers.extendGetUp(target, 300);
    target.body!.rebasePelvis({ x: 0, z: 15 });
    actor.body!.yaw = 0;
    actor.body!.rebasePelvis({ x: 0, z: -185 });
    for (const w of [actor, target]) {
      w.body!.previousPosition = { ...w.body!.position };
      w.body!.previousYaw = w.body!.yaw;
      w.body!.commitPose(true);
    }
  });
  await advance(page, 1);

  await page.keyboard.down("Period");
  await advance(page, 1);
  await page.keyboard.up("Period");
  expect((await p1()).state.leaf).toBe(3);

  const states: number[] = [3];
  let hurdleClip: number | null = null;
  for (let u = 0; u < 45; u++) {
    await advance(page, 1);
    const s = (await p1()).state;
    if (states.at(-1) !== s.leaf) states.push(s.leaf);
    if (s.leaf === 159 && hurdleClip === null) {
      hurdleClip = s.clip;
      await page.screenshot({ path: testInfo.outputPath("hurdle-159.png") });
    }
    if (states.length >= 3 && states[0] === 3 && states[1] === 159 && states[2] === 3) break;
  }
  expect(hurdleClip).toBe(11980);
  expect(states.slice(0, 3)).toEqual([3, 159, 3]);
  expect((await p2()).state.leaf).toBe(49);
  expect((await snapshots(page))?.blockReason).toBeNull();
  expect((await snapshots(page))?.diagnostic).toBeNull();
  checkErrors();
});

async function enableP2Cpu(page: Page, difficulty: "Easy" | "Normal" | "Hard") {
  await start(page);
  await button(page, /^Opponent Control/).click();
  await button(page, "CPU").click();
  await button(page, /^CPU difficulty/).click();
  await button(page, difficulty).click();
  await button(page, "Back").click();
  await start(page);
  await expect(page.getByText(`P2 · CPU · ${difficulty}`)).toBeVisible();
}

async function takeDeterministicFrameControl(page: Page) {
  await root(page).evaluate(element => {
    const { session } = (element as MatchElement).__vueParentComponent.setupState;
    const frame = session.frame.bind(session);
    let time = performance.now();
    session.frame = () => {};
    Object.assign(window, { advanceMatch: (ticks: number) => frame(time += ticks * (1000 / 30)) });
  });
}

async function stepSettled(page: Page) {
  await advance(page, 1);
  if ((await snapshots(page))?.blockReason === "Loading selected animation") {
    await expect.poll(async () => {
      await advance(page);
      return (await snapshots(page))?.blockReason;
    }).toBeNull();
  }
}

test("Match Dev P2 CPU executes ground strike 97, pick-up 56/57, or expanded ground opener 236 with zero gaps (CPU-D1..D5)", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await takeDeterministicFrameControl(page);
  await advance(page);
  await advance(page, 16);
  await enableP2Cpu(page, "Hard");

  await root(page).evaluate(element => {
    const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
    const [p1, p2] = match.wrestlers;
    p1.body!.yaw = 0;
    p1.setEndPosture(46);
    match.setState(p1, 49);
    runtime.timers.extendGetUp(p1, 300);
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
  });

  let sawBatch34Offense = false;
  for (let u = 0; u < 120; u++) {
    await stepSettled(page);
    const snap = (await snapshots(page))!;
    expect(snap.diagnostic).toBeNull();
    const p2 = snap.gameplay!.participants[1].state;
    if (p2.leaf === 97 || p2.leaf === 56 || p2.leaf === 70 || (p2.leaf === 85 && p2.clip === 15909)) {
      sawBatch34Offense = true;
      break;
    }
  }
  expect(sawBatch34Offense).toBe(true);
  expect((await snapshots(page))?.blockReason).toBeNull();
  expect((await snapshots(page))?.diagnostic).toBeNull();
  checkErrors();
});

test("Match Dev P2 CPU reverses a P1 ground grapple in 71 on demand and rises via 12157 (CPU-D4)", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await takeDeterministicFrameControl(page);
  await advance(page);
  await advance(page, 16);
  await enableP2Cpu(page, "Hard");

  let sawReversalClip = false;
  let sawRise12157 = false;
  for (let attempt = 0; attempt < 12 && !sawRise12157; attempt++) {
    await root(page).evaluate(element => {
      const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
      const [p1, p2] = match.wrestlers;
      if (p1.engagement) match.release(p1.engagement, 1, 49);
      runtime.spirit.set(p2, { spirit: 100 });
      p2.body!.yaw = 0;
      p2.setEndPosture(46);
      match.setState(p2, 49);
      runtime.timers.extendGetUp(p2, 300);
      p2.body!.rebasePelvis({ x: 0, z: 0 });
      p2.body!.commitPose(true);
      const head = p2.body!.joints[4];
      p1.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
      match.setState(p1, 1);
      p1.body!.yaw = 180;
      p1.body!.rebasePelvis({ x: head.x, z: head.z + 55 });
      for (const w of [p1, p2]) {
        w.body!.previousPosition = { ...w.body!.position };
        w.body!.previousYaw = w.body!.yaw;
        w.body!.commitPose(true);
      }
    });
    await stepSettled(page);
    await page.keyboard.down("KeyK");
    await stepSettled(page);
    await page.keyboard.up("KeyK");

    let reversedThisAttempt = false;
    for (let u = 0; u < 110; u++) {
      await stepSettled(page);
      const snap = (await snapshots(page))!;
      expect(snap.diagnostic).toBeNull();
      const p2 = snap.gameplay!.participants[1].state;
      if (p2.leaf === 85 && p2.clip === 16037) {
        sawReversalClip = true;
        reversedThisAttempt = true;
      }
      if (reversedThisAttempt && p2.leaf === 48 && p2.clip === 12157) {
        sawRise12157 = true;
        break;
      }
      if (!reversedThisAttempt && u > 20 && p2.leaf === 86) break;
    }
  }
  expect(sawReversalClip).toBe(true);
  expect(sawRise12157).toBe(true);
  expect((await snapshots(page))?.blockReason).toBeNull();
  expect((await snapshots(page))?.diagnostic).toBeNull();
  checkErrors();
});

test("Match Dev P2 CPU voluntary run hurdles a perpendicular lying P1 (3 -> 159 -> 3) and can throw 98 (CPU-D3, CPU-D6)", async ({ page }) => {
  const checkErrors = watchErrors(page);
  await launch(page);
  await takeDeterministicFrameControl(page);
  await advance(page);
  await advance(page, 16);
  // Easy has 500‰ runningGroundStrike, so a short sequence exercises both 159 hurdle and 98 running ground strike.
  await enableP2Cpu(page, "Easy");

  let sawHurdleAndResume = false;
  let sawRunningStrike98 = false;
  for (let attempt = 0; attempt < 16 && (!sawHurdleAndResume || !sawRunningStrike98); attempt++) {
    await root(page).evaluate(element => {
      const { match, runtime } = (element as MatchElement).__vueParentComponent.setupState.session.run;
      const [p1, p2] = match.wrestlers;
      if (p1.engagement) match.release(p1.engagement, 49, 1);
      p1.body!.yaw = 0;
      p1.setEndPosture(46);
      match.setState(p1, 49);
      runtime.timers.extendGetUp(p1, 300);
      p1.body!.rebasePelvis({ x: 0, z: 0 });
      p1.body!.commitPose(true);
      p2.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
      match.setState(p2, 1);
      p2.body!.yaw = 90;
      p2.body!.rebasePelvis({ x: -140, z: 0 });
      for (const w of [p1, p2]) {
        w.body!.previousPosition = { ...w.body!.position };
        w.body!.previousYaw = w.body!.yaw;
        w.body!.commitPose(true);
      }
      runtime.motion.startRun(p2, match);
    });

    let saw159 = false;
    for (let u = 0; u < 50; u++) {
      await stepSettled(page);
      const snap = (await snapshots(page))!;
      expect(snap.diagnostic).toBeNull();
      const p2 = snap.gameplay!.participants[1].state;
      if (p2.leaf === 98) {
        sawRunningStrike98 = true;
        break;
      }
      if (p2.leaf === 159 && p2.clip === 11980) saw159 = true;
      if (saw159 && p2.leaf === 3) {
        sawHurdleAndResume = true;
        break;
      }
    }
  }
  expect(sawHurdleAndResume).toBe(true);
  expect(sawRunningStrike98).toBe(true);
  expect((await snapshots(page))?.blockReason).toBeNull();
  expect((await snapshots(page))?.diagnostic).toBeNull();
  checkErrors();
});
