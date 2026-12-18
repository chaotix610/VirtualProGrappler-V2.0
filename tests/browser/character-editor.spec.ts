import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { settings, saveData, stored } from "./helpers";
import {
  expectMainMenu,
  expectRunning,
  expectWebGLFrame,
  leaveRing,
  matchResult,
  openSingles,
  select,
  setCountOutRules,
  setRepeatableCountOutStart,
  watchBrowser,
} from "./matchHelpers";

async function openCharacterEditor(page: Page) {
  await settings(page);
  await page.locator(".items .item", { hasText: /^Character Editor$/ }).click();
  await expect(page.locator('[data-rig-bones="19"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('canvas.stage-canvas[data-active="true"]')).toBeVisible({ timeout: 30_000 });
}

test("creates a 19-bone AKI wrestler with custom moveset, exports GLB, plays Singles, and survives reload & .vpg backup", async ({ page, browser }, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const mainMenuRequests: string[] = [];
  watchBrowser(page, errors);
  const trackMenuReq = (url: string) => mainMenuRequests.push(url);
  const onRequest = (req: { url(): string }) => trackMenuReq(req.url());
  page.on("request", onRequest);

  await page.goto("/");
  await expectMainMenu(page);
  page.off("request", onRequest);

  // Main Menu must not eagerly fetch creator library or Babylon/combat chunks.
  expect(mainMenuRequests.some((u) => /assets\/characters\/creator\//.test(u))).toBe(false);
  expect(mainMenuRequests.some((u) => /CharacterEditor|CombatSandbox|MatchDevTool/.test(u))).toBe(false);

  // 1. Open Character Editor and verify 19-bone AKI rig preview.
  await openCharacterEditor(page);
  await expect(page.locator('[data-rig-bones="19"]')).toContainText("AKI RIG");
  await expect(page.getByText(/VPG RIG 2\.0|71 BONES/i)).toHaveCount(0);

  // 2. Create a new wrestler in IndexedDB.
  await page.locator('[data-create-wrestler="true"]').click();
  await expect(page.locator('[data-option-id="profile"]')).toBeVisible();
  await expect(page.locator("[data-wrestler-title]")).toContainText("NEW WRESTLER 1");

  // 3. Edit Profile: rename to IRON CYCLONE / CYCLONE, adjust weight, and export 19-bone AKI .glb.
  await page.locator('[data-option-id="profile"]').click();
  await page.locator('[data-profile-row="displayName"]').click();
  const nameInput = page.locator("input.inline-text");
  await expect(nameInput).toBeVisible();
  await nameInput.fill("IRON CYCLONE");
  await nameInput.press("Enter");
  await expect(page.locator("[data-wrestler-title]")).toHaveText("IRON CYCLONE");

  await page.locator('[data-profile-row="shortName"]').click();
  await page.locator("input.inline-text").fill("CYCLONE");
  await page.locator("input.inline-text").press("Enter");

  await page.locator('[data-profile-row="weight"] button[aria-label="Next WEIGHT"]').click();

  const glbFile = testInfo.outputPath("iron-cyclone-aki.glb");
  const [glbDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-profile-row="exportGlb"]').click(),
  ]);
  await glbDownload.saveAs(glbFile);
  const glbBytes = await readFile(glbFile);
  expect(glbBytes.byteLength).toBeGreaterThan(4096);
  expect(glbBytes.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
  expect(glbBytes.readUInt32LE(4)).toBe(2); // glTF 2.0

  await page.locator("[data-nav-back]").click();
  await expect(page.locator('[data-option-id="appearance"]')).toBeVisible();

  // 4. Customize Appearance (BODY -> Skin Color & Body Type).
  await page.locator('[data-option-id="appearance"]').click();
  await page.locator('[data-appearance-cat="body"]').click();
  await page.locator('[data-field-row="look:skin_color"] button[aria-label^="Next"]').click();
  await expect(page.locator('canvas.stage-canvas[data-active="true"]')).toBeVisible();
  await page.locator("[data-nav-back]").click();
  await page.locator("[data-nav-back]").click();
  await expect(page.locator('[data-option-id="parameter"]')).toBeVisible();

  // 5. Parameters: verify 30-point budget cap enforcement.
  await page.locator('[data-option-id="parameter"]').click();
  const budgetPill = page.locator("[data-stat-budget]");
  await expect(budgetPill).toContainText("/ 30 PTS");
  for (const [key, target] of [["attack.head", "5"], ["attack.body", "5"], ["attack.arms", "4"]] as const) {
    const slider = page.locator(`[data-param-row="${key}"] input[type="range"]`);
    await slider.evaluate((el: HTMLInputElement, val: string) => {
      el.value = val;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, target);
  }
  await expect(budgetPill).toHaveText("STAT BUDGET: 30 / 30 PTS");
  // Attempting one more increase beyond 30 must stay capped at 30.
  await page.locator('[data-param-row="defence.legs"] input[type="range"]').evaluate((el: HTMLInputElement) => {
    el.value = "5";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(budgetPill).toHaveText("STAT BUDGET: 30 / 30 PTS");
  await page.locator("[data-nav-back]").click();

  // 6. Moves (Option 2 full combat slot editor + live 3D ring preview).
  await page.locator('[data-option-id="moves"]').click();
  await expect(page.locator("[data-move-preview-pill]")).toBeVisible();
  await page.locator('[data-move-cat="standing"]').click();
  const firstSlot = page.locator("[data-move-slot]").first();
  await expect(firstSlot).toBeVisible();
  // Step to a different move on slot 1 and verify EDITED badge appears.
  await firstSlot.locator('button[aria-label^="Next move for"]').click();
  await expect(firstSlot.getByText("EDITED", { exact: true })).toBeVisible();
  // Open Quick Picker, pick a distinct non-donor move candidate, and confirm EDITED stays set.
  await firstSlot.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.locator(".picker-cell:not(.picker-cell--current)").nth(4).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(firstSlot.getByText("EDITED", { exact: true })).toBeVisible();

  // Back out of Character Editor to Main Menu and wait for IndexedDB commit.
  await page.locator("[data-nav-back]").click(); // movesDetail -> moves
  await page.locator("[data-nav-back]").click(); // moves -> options
  await page.locator("[data-nav-back]").click(); // options -> roster
  await page.locator("[data-nav-back]").click(); // roster -> Settings menu
  await expect(page.locator(".items .item", { hasText: /^Character Editor$/ })).toBeVisible();

  // 7. Reload page and verify Persistence S4 Workspace v5 survived cleanly.
  await page.reload();
  await expectMainMenu(page);
  const workspace = await stored(page);
  expect(workspace.schemaVersion).toBe(5);
  const activeSave = workspace.saves.find((s) => s.id === workspace.activeSaveId)!;
  expect(activeSave.wrestlers).toHaveLength(1);
  const caw = activeSave.wrestlers[0];
  expect(caw.displayName).toBe("IRON CYCLONE");
  expect(caw.shortName).toBe("CYCLONE");
  expect(Object.keys(caw.moveset.slotOverrides).length).toBeGreaterThanOrEqual(1);

  // 8. Select IRON CYCLONE in restyled Match Setup, preview in 3D, and play a real Singles match!
  await openSingles(page, "Single Play");
  await select(page, "P1 Wrestler").selectOption(caw.id);
  await expect(page.locator('.roster-preview[data-state="ready"]')).toBeVisible({ timeout: 30_000 });
  await setCountOutRules(page, "10");
  await setRepeatableCountOutStart(page);
  await page.getByRole("button", { name: "Start Match", exact: true }).click();
  await expectRunning(page);
  await expectWebGLFrame(page);
  await expect(page.getByLabel("Match clock").locator(".official-label")).toHaveText("Time");

  await expect(page.getByLabel("Participant HUD").getByRole("heading").first()).toContainText("IRON CYCLONE");
  await leaveRing(page, "10");
  const result = matchResult(page);
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result.locator('[data-result="finish"]')).toHaveText("Count-out");
  await expect(result.getByRole("status")).toHaveText("Match result saved.");

  const afterMatch = await stored(page);
  const activeAfter = afterMatch.saves.find((s) => s.id === afterMatch.activeSaveId)!;
  expect(activeAfter.progress.exhibition.recentMatches[0].participants[0]).toMatchObject({
    wrestlerId: caw.id,
    wrestlerSource: "user",
    displayName: "IRON CYCLONE",
  });

  // 9. Export .vpg Format v4 backup from Save Data and restore in a fresh isolated browser context.
  await result.getByRole("button", { name: "Main Menu", exact: true }).click();
  await expectMainMenu(page);
  await saveData(page);
  await expect(page.getByText("1 of 40 created wrestlers", { exact: false })).toBeVisible();
  await expect(page.locator(".wrestler-library li")).toContainText("IRON CYCLONE");

  const backupPath = testInfo.outputPath("iron-cyclone.vpg");
  const [backupDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download Backup", exact: true }).click(),
  ]);
  await backupDownload.saveAs(backupPath);

  const cleanContext = await browser.newContext();
  try {
    const restored = await cleanContext.newPage();
    watchBrowser(restored, errors);
    await restored.goto("/");
    await expectMainMenu(restored);
    await saveData(restored);
    await restored.locator("input[type=file][accept^='.vpg']").setInputFiles(backupPath);
    const staged = restored.getByRole("group", { name: "Restore backup", exact: true });
    await expect(staged).toContainText("1 created wrestlers");
    await staged.getByRole("button", { name: "Restore Backup", exact: true }).click();
    await expect(restored.getByText("Backup restored and saved in this browser.", { exact: true })).toBeVisible();
    await expect(restored.locator(".wrestler-library li")).toContainText("IRON CYCLONE");
  } finally {
    await cleanContext.close();
  }

  expect(errors).toEqual([]);
});
