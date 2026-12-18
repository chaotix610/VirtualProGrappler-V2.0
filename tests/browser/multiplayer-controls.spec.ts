import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { addGamepads, displayFrames, gamepadInput } from "../gamepadMock";
import { settings, saveData, stored } from "./helpers";

async function controls(page: Page): Promise<void> {
  await settings(page);
  await page.locator(".items .item", { hasText: /^Controls$/ }).click();
  await expect(page.getByRole("heading", { name: "Controls", exact: true })).toBeVisible();
}

const slot = (page: Page) => page.getByLabel("Player slot");
const device = (page: Page) => page.getByLabel("Assigned Device");
const row = (page: Page, label: string) => page.locator(".rows .row").filter({ has: page.locator(".row__label").and(page.getByText(label, { exact: true })) });
const bindLabel = (page: Page, label: string) => row(page, label).locator(".row__key");

test("assigns, captures, resolves conflict, persists a player profile and restores it from a backup", async ({ page, browser }, info) => {
  await addGamepads(page, [{ index: 1, id: "Twin Pad" }, { index: 3, id: "Twin Pad" }]);
  await page.goto("/");
  await controls(page);
  const originalP1 = (await stored(page)).settings.controls[0];
  await expect(device(page).locator(":checked")).toHaveText("Keyboard & Mouse");
  await page.keyboard.press("ArrowUp");
  await expect(slot(page)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(device(page)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(slot(page)).toBeFocused();
  await page.keyboard.press("KeyK");
  await page.keyboard.press("ArrowRight");
  await expect(slot(page)).toHaveValue("1");
  await page.keyboard.press("KeyK");
  await expect(device(page).locator(":checked")).toHaveText("Unassigned");
  await device(page).selectOption({ label: "Gamepad #4 · Twin Pad" });
  await expect(device(page).locator(":checked")).toHaveText("Gamepad #4 · Twin Pad");
  await slot(page).selectOption("2");
  await device(page).selectOption({ label: "Gamepad #4 · Twin Pad · assigned to P2" });
  await expect(page.getByRole("status").filter({ hasText: "Release it from P2 first." })).toBeVisible();
  await expect(device(page).locator(":checked")).toHaveText("Unassigned");

  await slot(page).selectOption("1");
  await row(page, "B").click();
  await displayFrames(page);
  await page.keyboard.press("Enter");
  await gamepadInput(page, 1, { buttons: { 0: 1 } });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(bindLabel(page, "B")).toHaveText("Waiting for input…");
  await gamepadInput(page, 3, { buttons: { 0: 1 } });
  const conflict = page.getByRole("dialog", { name: "Replace existing binding?" });
  await expect(conflict).toContainText("On P2");
  await expect(conflict).toContainText("A will become unbound.");
  await expect(conflict.getByRole("button", { name: "Replace" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(conflict.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(conflict.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(conflict.getByRole("button", { name: "Replace" })).toBeFocused();
  await page.keyboard.press("KeyK");
  await expect(conflict).toHaveCount(0);
  await expect(bindLabel(page, "A")).toHaveText("unbound");
  await expect(bindLabel(page, "B")).toHaveText("Gamepad Button 1");

  await row(page, "A").click();
  await page.keyboard.press("Escape");
  await expect(bindLabel(page, "A")).toHaveText("unbound");
  await row(page, "A").click();
  await displayFrames(page);
  await gamepadInput(page, 3, { axes: { 0: -0.85 } });
  await expect(conflict).toContainText("Control Stick Left");
  await conflict.getByRole("button", { name: "Replace" }).click();
  await expect(bindLabel(page, "A")).toHaveText("Gamepad Stick 1 -");
  await gamepadInput(page, 3, { axes: { 0: 0 }, buttons: { 0: 0 } });

  const exporting = page.waitForEvent("download");
  await row(page, "Export JSON").click();
  const exported = await exporting;
  expect(exported.suggestedFilename()).toBe("control-mappings-p2.json");
  const profile = JSON.parse(await readFile((await exported.path())!, "utf8"));
  expect(profile.bindings.a).toEqual(["gamepad:axis:0:negative"]);
  await row(page, "Reset Defaults").click();
  await expect(bindLabel(page, "A")).toHaveText("Gamepad Button 1");
  await expect(device(page).locator(":checked")).toHaveText("Gamepad #4 · Twin Pad");
  await row(page, "A").click();
  await displayFrames(page);
  await gamepadInput(page, 3, { buttons: { 3: 1 } });
  await expect(bindLabel(page, "A")).toHaveText("Gamepad Button 4");
  await expect.poll(async () => (await stored(page)).settings.controls[1].bindings.a).toEqual(["gamepad:button:3"]);
  expect((await stored(page)).settings.controls[0]).toEqual(originalP1);

  await page.reload();
  await controls(page);
  await expect(device(page).locator(":checked")).toHaveText("Keyboard & Mouse");
  await slot(page).selectOption("1");
  await expect(device(page).locator(":checked")).toHaveText("Unassigned");
  await expect(bindLabel(page, "A")).toHaveText("Gamepad Button 4");
  await device(page).selectOption({ label: "Gamepad #4 · Twin Pad" });

  await page.reload();
  await saveData(page);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Backup", exact: true }).click();
  const file = info.outputPath("multiplayer.vpg");
  await (await downloading).saveAs(file);
  const clean = await browser.newContext();
  try {
    const restored = await clean.newPage();
    await restored.goto("/");
    await saveData(restored);
    await restored.locator("input[type=file][accept^='.vpg']").setInputFiles(file);
    await restored.getByLabel("Also restore global controls, audio and backup reminders").check();
    await restored.getByRole("button", { name: "Restore Backup", exact: true }).click();
    await expect(restored.getByText("Backup restored and saved in this browser.", { exact: true })).toBeVisible();
    const state = await stored(restored);
    expect(state.settings.controls[0]).toEqual(originalP1);
    expect(state.settings.controls[1].bindings.a).toEqual(["gamepad:button:3"]);
    expect(JSON.stringify(state.settings.controls)).not.toContain("Twin Pad");
  } finally {
    await clean.close();
  }
});

test("P1 can recover with native controls, keep keyboard bindings and explicitly reset the gamepad family", async ({ page }) => {
  await addGamepads(page, [{ index: 3, id: "P1 pad" }]);
  await page.addInitScript(() => localStorage.setItem("vpg-control-mappings", JSON.stringify({ bindings: { l: ["KeyU"] } })));
  await page.goto("/");
  await controls(page);
  await expect(bindLabel(page, "L")).toHaveText("U");
  await row(page, "Start").click();
  await page.keyboard.press("KeyL");
  await expect(page.getByRole("dialog")).toContainText("B");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await row(page, "Start").click();
  await page.getByRole("button", { name: "Cancel rebinding", exact: true }).click();
  await expect(bindLabel(page, "Start")).toHaveText("Enter, Gamepad Button 10");

  await device(page).selectOption({ label: "Gamepad #4 · P1 pad" });
  await row(page, "Reset Gamepad Bindings").click();
  await expect(bindLabel(page, "L")).toHaveText("Gamepad Button 5, U");
  await displayFrames(page);
  await gamepadInput(page, 3, { buttons: { 1: 1 } });
  await expect(page.getByRole("heading", { name: "Controls", exact: true })).toHaveCount(0);
  await gamepadInput(page, 3, { buttons: { 1: 0 } });
  await page.locator(".items .item", { hasText: /^Controls$/ }).click();
  await page.evaluate(() => window.mockGamepads.disconnect(3));
  await expect(device(page).locator(":checked")).toHaveText("Disconnected · Gamepad #4 · P1 pad");
  await page.evaluate(() => window.mockGamepads.connect(3, "P1 pad", { buttons: { 0: 1 } }));
  await expect(device(page).locator("option").filter({ hasText: "Rejoin · Gamepad #4" })).toHaveCount(1);
  await expect(device(page).locator(":checked")).toContainText("Disconnected");
  await device(page).selectOption({ label: "Keyboard & Mouse" });
  await expect(device(page).locator(":checked")).toHaveText("Keyboard & Mouse");
  await expect(bindLabel(page, "L")).toHaveText("U, Gamepad Button 5");
});
