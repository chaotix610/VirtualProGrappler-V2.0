import { expect, test, type Page } from "@playwright/test";
import type { CombatDebugScene } from "../../src/renderer/CombatDebugScene";
import { addGamepads, displayFrames, gamepadInput } from "../gamepadMock";

type Readback = NonNullable<ReturnType<CombatDebugScene["developmentReadback"]>>;
interface SandboxElement extends HTMLElement {
  __vueParentComponent: {
    exposed: {
      getCombatRenderer: () => Readback | undefined;
      getModelState: () => { committed: string[]; pending: boolean[] };
    };
  };
}

const players = (page: Page) => page.getByRole("region", { name: "Wrestlers" }).locator("article");
const down = (page: Page, player: number) => players(page).nth(player - 1).locator("dd").nth(0);
const pressed = (page: Page, player: number) => players(page).nth(player - 1).locator("dd").nth(1);
const stick = (page: Page, player: number) => players(page).nth(player - 1).locator("dd").nth(3);
const state = (page: Page, player: number) => players(page).nth(player - 1).locator(".state strong");
const tick = (page: Page) => page.locator(".tick strong");
const device = (page: Page, player: number) => page.getByLabel(`P${player} Assigned Device`);
const stepButton = (page: Page) => page.getByRole("button", { name: "Step one update", exact: true });
const changeMode = (page: Page, mode: "single" | "two" | "four") =>
  page.getByLabel("Match input mode").selectOption(mode);

async function openSandbox(page: Page, count: "two" | "four") {
  await addGamepads(page, [{ index: 1, id: "Twin Pad" }, { index: 3, id: "Twin Pad" }, { index: 5, id: "Third Pad" }]);
  await page.goto("/?combat=1");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await changeMode(page, count);
  await expect(players(page)).toHaveCount(count === "two" ? 2 : 4);
}

test("two wrestlers receive independent inputs and disconnected players rejoin only after release and center", async ({ page }) => {
  await openSandbox(page, "two");
  await device(page, 2).selectOption({ label: "Gamepad #4 · Twin Pad" });
  await page.getByRole("button", { name: "Load ring locomotion" }).click();
  await expect(page.getByLabel("Ring and animated wrestler skeletons")).toBeVisible();
  const p1 = players(page).nth(0).locator("p.motion").first();
  const p2 = players(page).nth(1).locator("p.motion").first();
  await expect(p1).toContainText("x -110.0");
  await expect(p2).toContainText("x 110.0");
  await displayFrames(page);
  await page.keyboard.down("ArrowRight");
  await gamepadInput(page, 3, { buttons: { 0: 1, 15: 1, 9: 1 }, axes: { 0: 0.525 } });
  await stepButton(page).click();
  await expect(down(page, 1)).toHaveText("0100");
  await expect(down(page, 2)).toHaveText("9100");
  await expect(pressed(page, 2)).toHaveText("9100");
  await expect(stick(page, 2)).toHaveText("42, 0 · tilted");
  await expect(p1).not.toContainText("x -110.0");
  await expect(p2).not.toContainText("x 110.0");

  await page.evaluate(() => window.mockGamepads.disconnect(3));
  await expect(device(page, 2).locator(":checked")).toHaveText("Disconnected · Gamepad #4 · Twin Pad");
  await stepButton(page).click();
  await expect(down(page, 1)).toHaveText("0100");
  await expect(down(page, 2)).toHaveText("0000");
  await expect(stick(page, 2)).toHaveText("0, 0");
  await page.evaluate(() => window.mockGamepads.connect(3, "Twin Pad", { buttons: { 0: 1 }, axes: { 0: 0.8 } }));
  await expect(device(page, 2).locator("option").filter({ hasText: "Rejoin · Gamepad #4" })).toHaveCount(1);
  await stepButton(page).click();
  await expect(down(page, 2)).toHaveText("0000");

  await device(page, 2).selectOption({ label: "Rejoin · Gamepad #4 · Twin Pad" });
  await displayFrames(page);
  await gamepadInput(page, 3, { axes: { 0: -0.8 } });
  await stepButton(page).click();
  await expect(down(page, 2)).toHaveText("0000");
  await expect(stick(page, 2)).toHaveText("0, 0");
  await gamepadInput(page, 3, { buttons: { 0: 0 }, axes: { 0: 0 } });
  await gamepadInput(page, 3, { buttons: { 0: 1 }, axes: { 0: -0.6 } });
  await stepButton(page).click();
  await expect(down(page, 2)).toHaveText("8000");
  await expect(stick(page, 2)).toHaveText("-48, 0 · tilted");
  await page.keyboard.up("ArrowRight");

  await device(page, 2).selectOption({ label: "Unassigned" });
  await device(page, 1).selectOption({ label: "Gamepad #4 · Twin Pad" });
  await displayFrames(page);
  await stepButton(page).click();
  await expect(down(page, 1)).toHaveText("0000");
  await gamepadInput(page, 3, { buttons: { 0: 0 } });
  await gamepadInput(page, 3, { buttons: { 0: 1 } });
  await stepButton(page).click();
  await expect(down(page, 1)).toHaveText("8000");
  await expect(down(page, 2)).toHaveText("0000");
});

test("four slots write independent pads and only P1 can pause or resume the clock", async ({ page }) => {
  await openSandbox(page, "four");
  await expect(down(page, 4)).toHaveText("0000");
  await device(page, 2).selectOption({ label: "Gamepad #2 · Twin Pad" });
  await device(page, 3).selectOption({ label: "Gamepad #4 · Twin Pad" });
  await device(page, 4).selectOption({ label: "Gamepad #6 · Third Pad" });
  await displayFrames(page);
  await page.getByRole("heading", { name: "Combat state machine" }).click();
  await page.keyboard.down("KeyZ");
  await gamepadInput(page, 1, { buttons: { 9: 1 } });
  await gamepadInput(page, 3, { buttons: { 5: 1 } });
  await gamepadInput(page, 5, { buttons: { 0: 1 } });
  await stepButton(page).click();
  await expect(down(page, 1)).toHaveText("2000");
  await expect(down(page, 2)).toHaveText("1000");
  await expect(down(page, 3)).toHaveText("0010");
  await expect(down(page, 4)).toHaveText("8000");

  await page.getByRole("button", { name: "Run", exact: true }).click();
  await displayFrames(page);
  await gamepadInput(page, 1, { buttons: { 9: 0 } });
  await gamepadInput(page, 1, { buttons: { 9: 1 } });
  await expect(down(page, 2)).toHaveText("1000");
  await page.keyboard.down("Space");
  await expect(page.getByText("Match paused. Press P1 Start or Run to resume.")).toBeVisible();
  await expect(stepButton(page)).toBeDisabled();
  const stoppedAt = await tick(page).textContent();
  await gamepadInput(page, 1, { buttons: { 9: 0 } });
  await gamepadInput(page, 1, { buttons: { 9: 1 } });
  await expect(tick(page)).toHaveText(stoppedAt!);
  await page.keyboard.up("Space");
  await page.keyboard.press("Space");
  await expect(page.getByText("Match paused. Press P1 Start or Run to resume.")).toHaveCount(0);
  await expect.poll(() => tick(page).textContent()).not.toBe(stoppedAt);
  await expect(down(page, 1)).toHaveText("0000");
  await expect(down(page, 2)).toHaveText("0000");
  await expect(down(page, 4)).toHaveText("0000");
  await page.keyboard.up("KeyZ");

  await page.keyboard.down("ArrowDown");
  await expect(down(page, 1)).toHaveText("0400");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.keyboard.up("ArrowDown");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(down(page, 1)).toHaveText("0000");
  await page.keyboard.down("ArrowDown");
  await expect(down(page, 1)).toHaveText("0400");
  await page.keyboard.up("ArrowDown");
});

test("a rendered mode rebuilds for participant changes and a disconnect cancels an unresolved strike", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await openSandbox(page, "two");
  await device(page, 2).selectOption({ label: "Gamepad #2 · Twin Pad" });
  await page.getByRole("button", { name: "Load strike preview", exact: true }).click();
  await expect(page.getByText(/Combat preview · Strikes/)).toBeVisible();
  const preview = page.getByRole("region", { name: "Locomotion preview" });
  const canvas = page.getByLabel("Ring and animated wrestler skeletons");
  await expect(canvas).toBeVisible();
  await expect(preview.getByRole("combobox")).toHaveCount(2);
  await expect(page.locator("#model-status-2")).toHaveText("Skinned model", { timeout: 60_000 });

  await gamepadInput(page, 1, { buttons: { 1: 1 } });
  await stepButton(page).click();
  await expect(state(page, 2)).toHaveText("34");
  await page.evaluate(() => window.mockGamepads.disconnect(1));
  await stepButton(page).click();
  await expect(state(page, 2)).toHaveText("1");
  await expect(pressed(page, 2)).toHaveText("0000");
  await expect(players(page).nth(1).locator(".decisions")).toContainText("B: pending");

  const inspect = () => page.locator("main.sandbox").evaluate(element =>
    (element as SandboxElement).__vueParentComponent.exposed.getCombatRenderer()?.inspect() ?? []);
  const pending = () => page.locator("main.sandbox").evaluate(element =>
    (element as SandboxElement).__vueParentComponent.exposed.getModelState().pending);
  const slotModel = (index: number) => page.getByRole("combobox", { name: `P${index + 1} model`, exact: true });
  const aki = "assets/characters/models/aki_man.glb";
  const chyna = "assets/characters/models/chyna.glb";
  const cactus = "assets/characters/models/cactus_jack.glb";
  const austin = "assets/characters/models/steve_austin.glb";

  await page.getByRole("checkbox", { name: "Hit bounds", exact: true }).check();
  await slotModel(0).selectOption(aki);
  await slotModel(1).selectOption(chyna);
  await expect.poll(pending).toEqual([false, false, false, false]);
  await expect(page.locator("#model-status-1")).toHaveText("Skinned model", { timeout: 60_000 });
  await expect(page.locator("#model-status-2")).toHaveText("Skinned model", { timeout: 60_000 });
  await expect.poll(async () => (await inspect()).map(slot => slot.path)).toEqual([aki, chyna]);
  const twoInitial = await inspect();
  expect(twoInitial[0].hitCircles![4]).toBeCloseTo(0.1875, 4);
  expect(twoInitial[1].hitCircles![0]).toBeCloseTo(0.325, 4);

  await changeMode(page, "four");
  await expect(players(page)).toHaveCount(4);
  await expect(preview.getByRole("combobox")).toHaveCount(4);
  await expect(page.locator("#model-status-4")).toHaveText("Skinned model", { timeout: 60_000 });
  await expect.poll(async () => (await inspect()).map(slot => [slot.path, slot.status])).toEqual([
    [aki, "ready"], [chyna, "ready"], [austin, "ready"], [austin, "ready"],
  ]);
  const fourInitial = await inspect();
  expect(fourInitial[0].hitCircles![4]).toBeCloseTo(0.1875, 4);
  expect(fourInitial[1].hitCircles![0]).toBeCloseTo(0.325, 4);
  expect(fourInitial[2].hitCircles![4]).toBeCloseTo(0.1725, 4);
  expect(fourInitial[3].hitCircles![4]).toBeCloseTo(0.1725, 4);
  await slotModel(2).selectOption(cactus);
  await expect.poll(pending).toEqual([false, false, false, false]);
  await expect(page.locator("#model-status-3")).toHaveText("Skinned model", { timeout: 60_000 });
  await expect.poll(async () => (await inspect())[2].hitCircles?.[0] ?? 0).toBeCloseTo(0.663, 4);

  await players(page).nth(3).getByRole("button", { name: "Inspect" }).click();
  await changeMode(page, "two");
  await expect(players(page)).toHaveCount(2);
  await expect(preview.getByRole("combobox")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Player 2 virtual pad" })).toBeVisible();
  await expect.poll(() => canvas.evaluate(node => {
    const context = (node as HTMLCanvasElement).getContext("webgl2");
    return Boolean(context && !context.isContextLost());
  })).toBe(true);
  await expect(page.locator("#model-status-2")).toHaveText("Skinned model", { timeout: 60_000 });
  await expect.poll(async () => (await inspect()).map(slot => [slot.path, slot.status])).toEqual([
    [aki, "ready"], [chyna, "ready"],
  ]);
  const twoRebuilt = await inspect();
  expect(twoRebuilt).toHaveLength(2);
  expect(twoRebuilt[0].hitCircles![4]).toBeCloseTo(0.1875, 4);
  expect(twoRebuilt[1].hitCircles![0]).toBeCloseTo(0.325, 4);

  // Post-gate 2P strike-preview Sandbox P2 CPU control, difficulty, Step handoff, and retirement on 4P switch.
  const p2Control = page.getByRole("combobox", { name: "P2 control", exact: true });
  await expect(p2Control).toHaveValue("controller2");
  await p2Control.selectOption("cpu");
  const p2Difficulty = page.getByRole("combobox", { name: "P2 difficulty", exact: true });
  await expect(p2Difficulty).toHaveValue("normal");
  await p2Difficulty.selectOption("hard");
  await expect(page.getByLabel("P2 CPU diagnostic")).toContainText("preset hard");
  // First Step after acquiring CPU emits neutral while observing, then subsequent steps navigate/act.
  await stepButton(page).click();
  await expect(down(page, 2)).toHaveText("0000");
  await expect(page.getByLabel("P2 CPU diagnostic")).toContainText("acquired-neutral");
  for (let i = 0; i < 6; i++) await stepButton(page).click();
  await expect(page.getByLabel("P2 CPU diagnostic")).not.toContainText("acquired-neutral");
  // Switching to 4P retires Sandbox P2 CPU cleanly.
  await changeMode(page, "four");
  await expect(page.getByRole("combobox", { name: "P2 control", exact: true })).toHaveCount(0);
  await expect(preview.getByRole("combobox")).toHaveCount(4);
  expect(errors).toEqual([]);
});
