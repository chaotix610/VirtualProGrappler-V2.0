import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { saveData, stored } from "./helpers";
import { expectRunning, leaveRing, matchClock, matchResult, openSingles, pauseAndExit, setCountOutRules, watchBrowser } from "./matchHelpers";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const savedNote = "Match result saved.";
const oneLoss = "1 match · vs CPU 0W-1L-0D";

async function startCountOutMatch(page: Page) {
  await openSingles(page, "Single Play");
  await setCountOutRules(page, "10");
  // The visible bell transition lets P1 leave just after input is rearmed.
  await page.getByRole("combobox", { name: "Pre-Bell Intro" }).selectOption({ label: "30 ticks" });
  await page.getByRole("combobox", { name: "P2 CPU Difficulty" }).selectOption({ label: "Easy" });
  await page.evaluate(() => {
    // Keep the CPU's opening repeatable while exercising live inputs and
    // assigning each result its ordinary browser-generated run ID.
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = values => {
      if (values instanceof Uint32Array && values.length === 2) {
        values.set([0, 42]);
        crypto.getRandomValues = random;
        return values;
      }
      return random(values);
    };
  });
  await button(page, "Start Match").click();
  await expectRunning(page);
  await expect(page.getByLabel("Match clock").locator(".official-label")).toHaveText("Time");
}

async function completeCountOut(page: Page) {
  await leaveRing(page, "10");
  const result = matchResult(page);
  await expect(result.locator('[data-result="finish"]')).toHaveText("Count-out", { timeout: 25_000 });
  await expect(result.locator('[data-result="winner"]')).toHaveText("P2 · AKI MAN");
  return result;
}

async function exhibition(page: Page) {
  const workspace = await stored(page);
  expect(workspace.schemaVersion).toBe(5);
  const active = workspace.saves.find(save => save.id === workspace.activeSaveId);
  expect(active).toBeDefined();
  return active!.progress.exhibition;
}

async function downloadBackup(page: Page, file: string) {
  const downloading = page.waitForEvent("download");
  await button(page, "Download Backup").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.vpg$/);
  await download.saveAs(file);
}

test("one completed Exhibition result persists through reload and a clean-profile backup restore", async ({ page, browser, baseURL }, info) => {
  const errors: string[] = [];
  watchBrowser(page, errors);
  await page.goto("/");
  await startCountOutMatch(page);
  const result = await completeCountOut(page);
  await expect(result.getByRole("status")).toHaveText(savedNote);

  const committed = await exhibition(page);
  expect(committed.summary).toMatchObject({ totalMatches: 1, vsCpu: { wins: 0, losses: 1, draws: 0 }, byFinish: { count_out: 1 } });
  expect(committed.recentMatches).toHaveLength(1);
  const [record] = committed.recentMatches;
  expect(record).toMatchObject({
    runId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
    mode: "exhibition_singles", arenaId: "raw", arenaDisplayName: "RAW is WAR",
    result: { winner: 1, loser: 0, kind: "count_out" },
  });
  expect(record.participants).toEqual([
    { slot: 0, wrestlerId: "steve-austin", wrestlerSource: "bundled", displayName: "STEVE AUSTIN", control: "human", cpuDifficulty: null },
    { slot: 1, wrestlerId: "aki-man", wrestlerSource: "bundled", displayName: "AKI MAN", control: "cpu", cpuDifficulty: "easy" },
  ]);

  await page.reload();
  await saveData(page);
  await expect(page.getByText(`Exhibition progress: ${oneLoss}.`, { exact: true })).toBeVisible();
  expect(await exhibition(page)).toEqual(committed);
  const file = info.outputPath("exhibition.vpg");
  await downloadBackup(page, file);

  const clean = await browser.newContext({ baseURL });
  try {
    const restored = await clean.newPage();
    watchBrowser(restored, errors);
    await restored.goto("/");
    await saveData(restored);
    expect((await exhibition(restored)).summary.totalMatches).toBe(0);
    await restored.locator("input[type=file][accept^='.vpg']").setInputFiles(file);
    const staged = restored.getByRole("group", { name: "Restore backup", exact: true });
    await expect(staged).toContainText(`Exhibition: ${oneLoss}.`);
    await staged.getByRole("button", { name: "Restore Backup", exact: true }).click();
    await expect(restored.getByText("Backup restored and saved in this browser.", { exact: true })).toBeVisible();
    await expect(restored.getByText(`Exhibition progress: ${oneLoss}.`, { exact: true })).toBeVisible();
    expect(await exhibition(restored)).toEqual(committed);
  } finally {
    await clean.close();
  }
  expect(errors).toEqual([]);
});

test("a one-shot result write failure keeps navigation enabled and retries exactly once", async ({ page }) => {
  const errors: string[] = [];
  watchBrowser(page, errors);
  await page.goto("/");
  await startCountOutMatch(page);
  const before = await stored(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === "saves") {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Injected match result write failure", "QuotaExceededError");
      }
      return put.apply(this, args);
    };
  });

  const result = await completeCountOut(page);
  const failure = result.getByRole("alert");
  const retry = failure.getByRole("button", { name: "Retry Saving", exact: true });
  await expect(retry).toBeVisible();
  for (const name of ["Rematch", "Match Setup", "Main Menu"]) {
    await expect(result.getByRole("button", { name, exact: true })).toBeEnabled();
  }
  expect(await stored(page)).toEqual(before);

  await retry.click();
  await expect(failure).toHaveCount(0);
  await expect(result.getByRole("status")).toHaveText(savedNote);
  const after = await exhibition(page);
  const original = before.saves.find(save => save.id === before.activeSaveId)!;
  expect(after.summary.totalMatches).toBe(original.progress.exhibition.summary.totalMatches + 1);
  expect(after.summary.vsCpu.losses).toBe(1);
  expect(after.recentMatches).toHaveLength(1);
  await page.reload();
  await saveData(page);
  await expect(page.getByText(`Exhibition progress: ${oneLoss}.`, { exact: true })).toBeVisible();
  expect(await exhibition(page)).toEqual(after);
  expect(errors).toEqual([]);
});

test("abandoned bouts leave storage untouched and a temporary session can export its result", async ({ page, browser, baseURL }, info) => {
  const errors: string[] = [];
  watchBrowser(page, errors);
  await page.goto("/");
  await startCountOutMatch(page);
  await expect(matchClock(page)).not.toHaveText("00:00");
  const before = await exhibition(page);
  await pauseAndExit(page, "Main Menu");
  expect(await exhibition(page)).toEqual(before);
  expect(before.summary.totalMatches).toBe(0);

  const temporaryContext = await browser.newContext({ baseURL });
  try {
    const temporary = await temporaryContext.newPage();
    watchBrowser(temporary, errors);
    await temporary.addInitScript(() => {
      indexedDB.open = () => { throw new DOMException("IndexedDB blocked for test", "SecurityError"); };
    });
    await temporary.goto("/");
    const banner = temporary.locator(".storage-status");
    await expect(banner).toContainText("Temporary session");
    await startCountOutMatch(temporary);
    const bannerBounds = await banner.boundingBox();
    const clockBounds = await matchClock(temporary).boundingBox();
    expect(bannerBounds!.y).toBeGreaterThan(clockBounds!.y + clockBounds!.height);
    const result = await completeCountOut(temporary);
    await expect(result.getByRole("status")).toContainText("Saved for this temporary session");
    await result.getByRole("button", { name: "Main Menu", exact: true }).click();
    await saveData(temporary);
    await expect(temporary.getByText(`Exhibition progress: ${oneLoss}.`, { exact: true })).toBeVisible();
    const file = info.outputPath("temporary-exhibition.vpg");
    await downloadBackup(temporary, file);
    const archive = await JSZip.loadAsync(await readFile(file));
    const entry = archive.file("state/progress.json");
    expect(entry).not.toBeNull();
    const progress = JSON.parse(await entry!.async("string"));
    expect(progress.exhibition.summary).toMatchObject({ totalMatches: 1, vsCpu: { wins: 0, losses: 1, draws: 0 } });
    expect(progress.exhibition.recentMatches).toHaveLength(1);
  } finally {
    await temporaryContext.close();
  }
  expect(errors).toEqual([]);
});
