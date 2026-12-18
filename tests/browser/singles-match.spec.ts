import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { addGamepads, gamepadInput } from "../gamepadMock";
import { settings, magentaShare, png, stored } from "./helpers";
import {
  countOut, expectMainMenu, expectRunning, expectWebGLFrame, leaveRing, matchClock,
  matchPaused, matchResult, openSingles, pauseAndExit, select, selected, setCountOutRules, watchBrowser,
} from "./matchHelpers";

test.use({ actionTimeout: 15_000 });

const pad = { index: 1, id: "Pad Two" };
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const picker = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const arenaOptions = (page: Page) => picker(page, "Arena").locator("option");

async function assignPadTwo(page: Page) {
  await settings(page);
  await button(page, "Controls").click();
  await select(page, "Player slot").selectOption("1");
  await select(page, "Assigned Device").selectOption({ label: "Gamepad #2 · Pad Two" });
  await expect(selected(page, "Assigned Device")).toHaveText("Gamepad #2 · Pad Two");
  await button(page, "Back").click();
  await expect(button(page, "Controls")).toBeVisible();
  await page.keyboard.press("KeyL");
  await expectMainMenu(page);
}

async function openArenaEditor(page: Page) {
  await settings(page);
  await button(page, "Arena Editor").click();
}

async function backFromEditor(page: Page) {
  await page.locator(".row--back").click();
  await expect(button(page, "Arena Editor")).toBeVisible();
  await page.keyboard.press("KeyL");
  await expectMainMenu(page);
}

test("Exhibition rules, pause settings and an official 20-count finish survive a rematch", async ({ page }) => {
  const errors: string[] = [];
  watchBrowser(page, errors);
  await addGamepads(page, [pad]);
  await page.goto("/");
  await assignPadTwo(page);
  await openSingles(page, "Exhibition");

  await expect(selected(page, "Match Type")).toHaveText("Single Match (1 vs. 1)");
  for (const type of ["Tag Match", "Triple Threat Match", "Handicap Match", "Cage Match"]) {
    await expect(page.getByLabel("Planned match types").getByRole("listitem").filter({ hasText: `${type} Planned` })).toBeVisible();
    await expect(picker(page, "Match Type").locator("option").filter({ hasText: type })).toBeDisabled();
  }
  await picker(page, "P1 Wrestler").selectOption("edge");
  await picker(page, "P2 Wrestler").selectOption("chyna");
  await picker(page, "P2 Controller").selectOption({ label: "Controller 2" });
  await picker(page, "Arena").selectOption({ label: "Royal Rumble" });
  await setCountOutRules(page, "20");
  await button(page, "Start Match").click();
  await expectRunning(page);
  await expect(page.getByLabel("Participant HUD").getByRole("heading")).toHaveText([/^P1\s*EDGE$/, /^P2\s*CHYNA$/]);
  await expectWebGLFrame(page);

  await button(page, "Pause").click();
  const paused = matchPaused(page);
  await expect(paused).toBeVisible();
  expect(await paused.locator("select").count()).toBe(0);
  const pauseBox = await paused.boundingBox();
  expect(pauseBox).not.toBeNull();
  const frozen = await matchClock(page).innerText();
  await paused.getByRole("button", { name: /^Camera Angle/ }).click();
  const cameraDialog = page.getByRole("dialog", { name: "Camera Angle", exact: true });
  await expect(cameraDialog).toBeVisible();
  expect(await cameraDialog.locator("select").count()).toBe(0);
  const cameraBox = await cameraDialog.boundingBox();
  expect(Math.abs(cameraBox!.width - pauseBox!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(cameraBox!.height - pauseBox!.height)).toBeLessThanOrEqual(1);
  await cameraDialog.getByRole("button", { name: "Stage Wide", exact: true }).click();
  await expect(paused.getByRole("button", { name: /^Camera Angle/ })).toContainText("Stage Wide");
  for (const label of ["Sound Effects", "Background Music"]) {
    const toggle = paused.getByRole("button", { name: new RegExp(`^${label}`) });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    const prompt = page.getByRole("dialog", { name: label, exact: true });
    await expect(prompt).toBeVisible();
    await prompt.getByRole("button", { name: "Off", exact: true }).click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
  }
  await page.waitForTimeout(1_200);
  await expect(matchClock(page)).toHaveText(frozen);
  await button(page, "Resume").click();

  await leaveRing(page, "20");
  await expect(countOut(page)).toHaveText(/Count-out · 20 \/ 20 P1$/, { timeout: 40_000 });
  const result = matchResult(page);
  await expect(result).toBeVisible();
  await expect(result.locator('[data-result="winner"]')).toHaveText("P2 · CHYNA");
  await expect(result.locator('[data-result="loser"]')).toHaveText("P1 · EDGE");
  await expect(result.locator('[data-result="finish"]')).toHaveText("Count-out");
  await expect(result.locator('[data-result="elapsed"]')).not.toHaveText("00:00");

  await button(page, "Rematch").click();
  await expectRunning(page);
  await expect(result).toHaveCount(0);
  await expect(countOut(page)).toHaveCount(0);
  await button(page, "Pause").click();
  await expect(paused).toBeVisible();
  await expect(paused.getByRole("button", { name: /^Camera Angle/ })).toContainText("Stage Wide");
  await expect(paused.getByRole("button", { name: /Sound Effects/ })).toHaveAttribute("aria-pressed", "false");
  await expect(paused.getByRole("button", { name: /Background Music/ })).toHaveAttribute("aria-pressed", "false");
  await button(page, "Exit to Main Menu").click();
  await button(page, "Confirm").click();
  await expectMainMenu(page);
  expect(errors).toEqual([]);
});

test("Single Play restores focus, and Controller 2 requires explicit rejoin before the clock resumes", async ({ page }) => {
  const errors: string[] = [];
  watchBrowser(page, errors);
  await addGamepads(page, [pad]);
  await page.goto("/");
  await button(page, "Single Play").click();
  const singlePlay = page.getByRole("img", { name: "Single Play", exact: true })
    .or(page.getByRole("heading", { name: "Single Play", exact: true }));
  await expect(page.locator(".items .item")).toHaveText(["Single Match", "Championship", "Survival"]);
  for (const mode of ["Championship", "Survival"]) {
    await button(page, mode).click();
    await expect(singlePlay).toBeVisible();
    await expect(page.getByRole("status")).toHaveText(new RegExp(`${mode} is planned and not available yet`));
  }
  await button(page, "Single Match").click();
  await expect(selected(page, "P1 Wrestler")).toHaveText(/^STEVE AUSTIN ·/);
  await expect(selected(page, "P2 Wrestler")).toHaveText(/^AKI MAN ·/);
  await expect(selected(page, "P1 Controller")).toHaveText("P1 Human");
  await expect(selected(page, "P2 Controller")).toHaveText("CPU");
  await expect(selected(page, "P2 CPU Difficulty")).toHaveText("Normal");
  await expect(selected(page, "Arena")).toHaveText("RAW is WAR");
  for (const label of ["Pinfall", "Submission", "Rope Break", "Winner Taunt"]) await expect(picker(page, label)).toBeChecked();
  await expect(picker(page, "KO")).not.toBeChecked();
  await expect(selected(page, "Count-out")).toHaveText("10");
  await expect(selected(page, "Time Limit")).toHaveText("Unlimited");
  await expect(selected(page, "Pre-Bell Intro")).toHaveText("30 ticks");

  await expect(picker(page, "P1 Wrestler")).toBeFocused();
  for (const label of ["P1 Controller", "P1 Device"]) {
    await page.keyboard.press("ArrowDown");
    await expect(picker(page, label)).toBeFocused();
  }
  await page.keyboard.press("ArrowRight");
  await expect(picker(page, "P2 Device")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(picker(page, "P1 Device")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(picker(page, "P1 Controller")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(picker(page, "P1 Wrestler")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(picker(page, "P2 Wrestler")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(button(page, "Preview P1")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(button(page, "Preview P2")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(button(page, "Preview P1")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(picker(page, "P2 Wrestler")).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(picker(page, "P2 Controller")).toBeFocused();
  await expect(picker(page, "P2 Controller").locator("option").filter({ hasText: "Controller 2" })).toBeDisabled();
  await page.keyboard.press("KeyK");
  await expect(picker(page, "P2 Controller")).toHaveAttribute("data-menu-editing", "true");
  await page.keyboard.press("ArrowRight");
  await expect(selected(page, "P2 Controller")).toHaveText("CPU");
  await page.keyboard.press("KeyK");
  await expect(picker(page, "P2 Controller")).not.toHaveAttribute("data-menu-editing", "true");
  await page.keyboard.press("ArrowDown");
  await expect(picker(page, "P2 CPU Difficulty")).toBeFocused();
  await page.keyboard.press("KeyK");
  await page.keyboard.press("ArrowRight");
  await expect(selected(page, "P2 CPU Difficulty")).toHaveText("Hard");
  await page.keyboard.press("ArrowLeft");
  await expect(selected(page, "P2 CPU Difficulty")).toHaveText("Normal");
  await page.keyboard.press("KeyL");
  await expect(picker(page, "P2 CPU Difficulty")).toBeFocused();
  await expect(picker(page, "P2 CPU Difficulty")).not.toHaveAttribute("data-menu-editing", "true");
  await page.keyboard.press("ArrowUp");
  await expect(picker(page, "P2 Controller")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(picker(page, "P2 CPU Difficulty")).toBeFocused();

  // Exercise 2D navigation in Rules and Setup Actions without Up/Down jumping sideways on [Start Match] [Back]
  await picker(page, "Pinfall").focus();
  await page.keyboard.press("ArrowRight");
  await expect(picker(page, "Submission")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(picker(page, "Count-out")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(picker(page, "Submission")).toBeFocused();

  await button(page, "Start Match").focus();
  await page.keyboard.press("ArrowRight");
  await expect(button(page, "Back")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(button(page, "Start Match")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(button(page, "Back")).toBeFocused();
  await button(page, "Back").click();
  await expect(singlePlay).toBeVisible();
  await expect(button(page, "Single Match")).toBeFocused();
  await expect(button(page, "Single Match")).toHaveClass(/item--active/);

  await page.keyboard.press("KeyK");
  await picker(page, "P2 CPU Difficulty").selectOption({ label: "Hard" });
  await button(page, "Start Match").click();
  await expectRunning(page);
  await expect(page.getByLabel("Participant HUD").getByRole("heading").nth(1)).toHaveText(/^P2 · CPU\s*AKI MAN$/);
  await expectWebGLFrame(page);
  await button(page, "Pause").click();
  await page.getByRole("dialog", { name: "Match paused", exact: true }).getByRole("button", { name: "Exit to Main Menu", exact: true }).click();
  const exitConfirm = page.getByRole("alertdialog", { name: "Exit to Main Menu?" });
  await expect(exitConfirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(exitConfirm.getByRole("button", { name: "Confirm", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(exitConfirm.getByRole("button", { name: "Confirm", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(exitConfirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(exitConfirm.getByRole("button", { name: "Confirm", exact: true })).toBeFocused();
  await page.keyboard.press("KeyK");
  await expectMainMenu(page);

  await assignPadTwo(page);
  await openSingles(page, "Exhibition");
  await picker(page, "P2 Controller").selectOption({ label: "Controller 2" });
  await button(page, "Start Match").click();
  await expectRunning(page);
  await expect(matchClock(page)).not.toHaveText("00:00");
  await page.evaluate(index => window.mockGamepads.disconnect(index), pad.index);
  const disconnected = page.getByRole("dialog", { name: "Controller disconnected", exact: true });
  const resume = button(page, "Resume");
  await expect(disconnected.getByRole("alert")).toContainText("P2 is disconnected");
  await expect(resume).toBeDisabled();
  expect(await disconnected.locator("select").count()).toBe(0);
  const frozen = await matchClock(page).innerText();
  await page.evaluate(({ index, id }) => window.mockGamepads.connect(index, id, { buttons: { 0: 1 }, axes: { 0: 0.9 } }), pad);
  await expect(resume).toBeDisabled();
  await disconnected.getByRole("button", { name: /^P2 Device/ }).click();
  const deviceDialog = page.getByRole("dialog", { name: "P2 Device", exact: true });
  await expect(deviceDialog).toBeVisible();
  await deviceDialog.getByRole("button", { name: "Rejoin · Gamepad #2 · Pad Two", exact: true }).click();
  await expect(matchPaused(page)).toBeVisible();
  await expect(resume).toBeEnabled();
  await page.waitForTimeout(1_200);
  await expect(matchClock(page)).toHaveText(frozen);
  await gamepadInput(page, pad.index, { buttons: { 0: 0 }, axes: { 0: 0 } });
  await resume.click();
  await expectRunning(page);
  await expect(matchClock(page)).not.toHaveText(frozen);
  await expect(countOut(page)).toHaveCount(0);
  await pauseAndExit(page, "Main Menu");
  expect(errors).toEqual([]);
});

test("a saved Monday Nitro canvas renders its imported texture and follows local edits and deletion", async ({ page }) => {
  const errors: string[] = [];
  watchBrowser(page, errors);
  await page.goto("/");
  await openArenaEditor(page);
  await page.locator(".row__name", { hasText: /^Monday Nitro$/ }).click();
  await picker(page, "Live preview").uncheck();
  await picker(page, "Arena ID").fill("magenta_nitro");
  await picker(page, "Display name").fill("Magenta Nitro");
  const canvasSlot = page.locator(".slot", { has: page.getByText("Canvas", { exact: true }) });
  const choosing = page.waitForEvent("filechooser");
  await canvasSlot.getByRole("button", { name: "Import image…" }).click();
  await (await choosing).setFiles({ name: "magenta.png", mimeType: "image/png", buffer: png(16, 16, () => [255, 0, 255]) });
  await expect(canvasSlot.locator("select")).toHaveValue(/^user-image:[a-f0-9]{64}$/);
  await button(page, "Save").click();
  await expect(page.locator(".panel__status").first()).toContainText("Created magenta_nitro in My Save");
  await button(page, "Discard draft").click();
  await page.locator(".row__name", { hasText: /^Monday Nitro$/ }).click();
  await picker(page, "Display name").fill("Unsaved Nitro Draft");
  await expect.poll(async () => (await stored(page)).saves[0].drafts[0]?.draft.displayName).toBe("Unsaved Nitro Draft");

  await page.reload();
  await openSingles(page, "Exhibition");
  await expect(arenaOptions(page).filter({ hasText: /Budokan|Unsaved Nitro Draft/i })).toHaveCount(0);
  const arena = picker(page, "Arena");
  await arena.selectOption({ label: "Magenta Nitro · Custom · Monday Nitro" });
  const card = page.getByRole("article", { name: "Selected arena" });
  await expect(card.getByText("Monday Nitro", { exact: true })).toBeVisible();
  await expect(card.getByText("Custom", { exact: true })).toBeVisible();
  await button(page, "Start Match").click();
  await expectRunning(page);
  await expect.poll(() => magentaShare(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await pauseAndExit(page, "Setup");
  await expect(selected(page, "Arena")).toHaveText("Magenta Nitro · Custom · Monday Nitro");
  await button(page, "Back").click();
  await expect(button(page, "Exhibition")).toBeFocused();
  await page.keyboard.press("KeyL");
  await expectMainMenu(page);

  await openArenaEditor(page);
  await expect(picker(page, "Display name")).toHaveValue("Unsaved Nitro Draft");
  await button(page, "Discard draft").click();
  await page.locator(".row__name", { hasText: /^Magenta Nitro$/ }).click();
  await picker(page, "Live preview").uncheck();
  await picker(page, "Display name").fill("Magenta Nitro Edited");
  await button(page, "Save").click();
  await expect(page.locator(".panel__status").first()).toContainText("Saved magenta_nitro in My Save");
  await button(page, "Discard draft").click();
  await backFromEditor(page);
  await openSingles(page, "Exhibition");
  await arena.selectOption({ label: "Magenta Nitro Edited · Custom · Monday Nitro" });
  await button(page, "Start Match").click();
  await expectRunning(page);
  await expect(page.locator("canvas.match-canvas")).toHaveAttribute("aria-label", "Magenta Nitro Edited match");
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.01);
  await pauseAndExit(page, "Main Menu");

  await openArenaEditor(page);
  const edited = page.locator(".row__name", { hasText: /^Magenta Nitro Edited$/ });
  await edited.click();
  await button(page, "Delete Arena…").click();
  const confirmation = page.getByRole("group", { name: "Confirm arena deletion" });
  await expect(confirmation).toContainText("Magenta Nitro Edited");
  await confirmation.getByRole("button", { name: "Delete Arena", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Arena Editor", exact: true })).toBeVisible();
  await expect(edited).toHaveCount(0);
  await backFromEditor(page);
  await openSingles(page, "Exhibition");
  await expect(arenaOptions(page).filter({ hasText: /Magenta Nitro/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("production ignores dev flags and recovers from an aborted wrestler model without leaking the match", async ({ page }) => {
  const errors: string[] = [];
  const aborted = new Set<string>();
  watchBrowser(page, errors, aborted);
  const requested: string[] = [];
  const record = (request: { url: () => string }) => requested.push(new URL(request.url()).pathname);
  page.on("request", record);
  const buildDir = resolve(process.env.VPG_BUILD_DIR ?? "dist");
  const files = await readdir(resolve(buildDir, "assets"));
  expect(files.filter(file => /(?:CombatSandbox|MatchDevTool).*\.m?js$/i.test(file))).toEqual([]);

  for (const url of ["/", "/?match=1", "/?combat=1", "/?match=1&combat=1"]) {
    await page.goto(url, { waitUntil: "networkidle" });
    await expectMainMenu(page);
    await expect(page.getByText(/Match Dev Tool|Combat sandbox/i)).toHaveCount(0);
  }
  page.off("request", record);
  const matchAssets = /(?:babylon|CombatSandbox|MatchDevTool|MatchSetup|ProductionMatch|singlesRoster|singlesSetup|MatchRosterPreview|rosterPreviewScene|MatchArenaScene|animations|\/(?:core|glTF)-).*\.m?js$|\.glb$/i;
  expect(requested.filter(url => matchAssets.test(url))).toEqual([]);
  expect((await stored(page)).saves[0].progress.exhibition.recentMatches).toEqual([]);

  await openSingles(page, "Single Play");
  await setCountOutRules(page, "10");
  const model = /\/aki_man-[\w-]+\.glb$/;
  await page.route(model, async route => {
    if (aborted.size) return route.continue();
    aborted.add(route.request().url());
    await route.abort("failed");
  });
  await button(page, "Start Match").click();
  const unavailable = page.getByRole("alertdialog", { name: "Match unavailable", exact: true });
  await expect(unavailable).toBeVisible();
  await expect(unavailable).not.toContainText(/assets\/|\.glb|https?:\/\/|Error:|\bat\s+\S+\s*\(/i);
  expect(aborted.size).toBe(1);
  await page.unroute(model);

  await page.keyboard.down("ArrowUp");
  await page.keyboard.down("Semicolon");
  try {
    await button(page, "Rematch").click();
    await expectRunning(page);
    await expect(matchClock(page)).toHaveText("00:00");
  } finally {
    await page.keyboard.up("Semicolon");
    await page.keyboard.up("ArrowUp");
  }
  await expect(matchClock(page)).not.toHaveText("00:00");
  await expect(countOut(page)).toHaveCount(0);
  await pauseAndExit(page, "Main Menu");
  await openSingles(page, "Single Play");
  await button(page, "Start Match").click();
  await expectRunning(page);
  await expectWebGLFrame(page);
  await button(page, "Pause").click();
  await page.getByRole("dialog", { name: "Match paused", exact: true }).getByRole("button", { name: "Exit to Main Menu", exact: true }).click();
  const exitConfirm = page.getByRole("alertdialog", { name: "Exit to Main Menu?" });
  await expect(exitConfirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(exitConfirm.getByRole("button", { name: "Confirm", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(exitConfirm.getByRole("button", { name: "Confirm", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(exitConfirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(exitConfirm.getByRole("button", { name: "Confirm", exact: true })).toBeFocused();
  await page.keyboard.press("KeyK");
  await expectMainMenu(page);
  expect(errors).toEqual([]);
});
