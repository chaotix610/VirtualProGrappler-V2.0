/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser/saves.spec.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { test, expect } from "@playwright/test";
import type { Workspace } from "../../src/data/save/types";
import { commissioner, saveData, stored } from "./helpers";

test("production arena save, reload, download and clean-browser restore with WebGL", async ({ page, browser }, info) => {
  const errors: string[] = [], missing: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 400) missing.push(response.url()); });
  await page.goto("/"); await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Editor$/ }).click();
  await page.locator(".row__name", { hasText: /^RAW is WAR$/ }).click();
  await page.getByLabel("Live preview").uncheck();
  await page.getByLabel("Arena ID", { exact: true }).fill("browser_arena");
  await page.getByLabel("Display name", { exact: true }).fill("Browser Arena");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".panel__status").first()).toContainText("Created browser_arena in My Save");
  await page.reload(); await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Viewer$/ }).click();
  await page.locator(".rows .row", { hasText: /^Browser Arena$/ }).click();
  await expect(page.locator(".hud__name")).toHaveText("Browser Arena");
  await expect(page.locator(".loading")).toBeHidden();
  await expect(page.locator("canvas")).toHaveAttribute("data-active", "true");
  await page.screenshot({ path: info.outputPath("saved-arena.png") });
  await page.reload(); await saveData(page);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Backup", exact: true }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.vpg$/);
  const file = info.outputPath("saved-arena.vpg"); await download.saveAs(file);
  await expect(page.getByText("No changes since the last backup download request.", { exact: true })).toBeVisible();

  const clean = await browser.newContext(); const restored = await clean.newPage();
  restored.on("pageerror", (error) => errors.push(error.message));
  await restored.goto("/"); await saveData(restored);
  await restored.locator("input[type=file][accept^='.vpg']").setInputFiles(file);
  await expect(restored.getByRole("heading", { name: "Restore “My Save”" })).toBeVisible();
  await expect(restored.getByLabel("Also restore global controls, audio and backup reminders")).not.toBeChecked();
  await restored.getByRole("button", { name: "Restore Backup", exact: true }).click();
  await expect(restored.getByText("Backup restored and saved in this browser.", { exact: true })).toBeVisible();
  await expect(restored.locator(".save-data li")).toContainText(["Browser Arena"]);
  await restored.reload(); await commissioner(restored);
  await restored.locator(".items .item", { hasText: /^Arena Viewer$/ }).click();
  await restored.locator(".rows .row", { hasText: /^Browser Arena$/ }).click();
  await expect(restored.locator(".hud__name")).toHaveText("Browser Arena");
  await expect(restored.locator(".loading")).toBeHidden();
  await expect(restored.locator("canvas")).toHaveAttribute("data-active", "true");
  await clean.close();
  expect(errors).toEqual([]); expect(missing).toEqual([]);
});

test("legacy settings hydrate once and survive real IndexedDB reload", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("vpg-control-mappings", JSON.stringify({ bindings: { a: ["ArrowUp"], b: [] } }));
    localStorage.setItem("vpg-audio", JSON.stringify({ muted: true, volume: .25 }));
  });
  await page.goto("/"); await expect(page.locator(".items")).toBeVisible();
  let state = await stored(page);
  expect(state.settings.controls.bindings.a).toEqual(["ArrowUp"]);
  expect(state.settings.controls.bindings.dpadUp).toEqual([]);
  expect(state.settings.controls.bindings.b).toEqual([]);
  expect(state.settings.audio).toEqual({ muted: true, volume: .25 });
  await page.reload(); await expect(page.locator(".items")).toBeVisible();
  state = await stored(page); expect(state.revision).toBe(0);
});

test("a second tab cannot write shared saves and can reconnect after the owner closes", async ({ page, context }) => {
  await page.goto("/"); await expect(page.locator(".items")).toBeVisible();
  const second = await context.newPage(); await second.goto("/");
  await expect(second.locator(".storage-status")).toContainText("Temporary session");
  await saveData(second);
  await expect(second.getByText("Another game tab owns local saves.", { exact: false })).toBeVisible();
  await page.close(); await second.reload(); await expect(second.locator(".items")).toBeVisible();
  await expect(second.locator(".storage-status")).toHaveCount(0);
});

test("unavailable storage provides a labeled temporary session with a working backup", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "indexedDB", { get() { throw new Error("Storage blocked for test"); } }); });
  await page.goto("/"); await expect(page.locator(".storage-status")).toContainText("Temporary session");
  await saveData(page);
  const downloading = page.waitForEvent("download"); await page.getByRole("button", { name: "Download Backup", exact: true }).click();
  expect((await downloading).suggestedFilename()).toMatch(/\.vpg$/);
  await expect(page.getByText("Kept for this session", { exact: false }).first()).toBeVisible();
});

test("failed transactions leave committed data usable and can be retried", async ({ page }) => {
  await page.goto("/"); await saveData(page);
  await page.evaluate(() => {
    const real = IDBDatabase.prototype.transaction;
    (window as typeof window & { restoreTransactions?: () => void }).restoreTransactions = () => { IDBDatabase.prototype.transaction = real; };
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof real>) {
      const tx = real.apply(this, args);
      if (args[1] === "readwrite") queueMicrotask(() => tx.abort());
      return tx;
    };
  });
  await page.getByLabel("Save name", { exact: true }).fill("Rejected Rename");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("aborted");
  expect((await stored(page)).activeSaveId).toBeTruthy();
  await page.evaluate(() => (window as typeof window & { restoreTransactions?: () => void }).restoreTransactions?.());
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByLabel("Selected save").locator("option:checked")).toHaveText("Rejected Rename");
  await page.reload(); await saveData(page);
  await expect(page.getByLabel("Selected save").locator("option:checked")).toHaveText("Rejected Rename");
});

test("explicit exit flushes and offers a cancellable backup reminder", async ({ page }) => {
  await page.goto("/"); await page.locator(".items .item", { hasText: /^Exit$/ }).click();
  await expect(page.getByText("Your changes are saved in this browser. Download a backup before leaving?")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".items")).toBeVisible();
  await page.locator(".items .item", { hasText: /^Exit$/ }).click();
  await page.getByRole("button", { name: "Continue Without Backup" }).click();
  await expect(page.getByRole("heading", { name: "Session ended" })).toBeVisible();
});

test("unfinished arena drafts recover after reload without becoming playable records", async ({ page }) => {
  await page.goto("/"); await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Editor$/ }).click();
  await page.locator(".row__name").first().click();
  await page.getByLabel("Live preview").uncheck();
  await page.getByLabel("Display name", { exact: true }).fill("Recovered Draft");
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => { const req = indexedDB.open("vpg-player-data"); req.onsuccess = () => resolve(req.result); });
    try {
      const records = await new Promise<Workspace["saves"]>((resolve) => { const req = db.transaction("saves").objectStore("saves").getAll(); req.onsuccess = () => resolve(req.result); });
      return records[0]?.drafts[0]?.draft.displayName;
    } finally { db.close(); }
  })).toBe("Recovered Draft");
  await page.reload(); await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Viewer$/ }).click();
  await expect(page.locator(".rows .row", { hasText: /^Recovered Draft$/ })).toHaveCount(0);
  await page.reload(); await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Editor$/ }).click();
  await expect(page.getByLabel("Display name", { exact: true })).toHaveValue("Recovered Draft");
  await expect(page.locator(".panel__status").first()).toContainText("Recovered your unfinished arena draft");
});

test("cancelled/invalid imports and failed restore leave the selected save usable", async ({ page }, info) => {
  await page.goto("/"); await saveData(page);
  const downloading = page.waitForEvent("download"); await page.getByRole("button", { name: "Download Backup", exact: true }).click();
  const path = info.outputPath("rollback.vpg"); await (await downloading).saveAs(path);
  await expect(page.getByText("Backup download requested.", { exact: false }).last()).toBeVisible();
  await page.getByLabel("Save name", { exact: true }).fill("Keep Me");
  await page.getByRole("button", { name: "Create New Save" }).click();
  await expect(page.getByLabel("Selected save").locator("option:checked")).toHaveText("Keep Me");
  const selected = (await stored(page)).activeSaveId;
  await page.locator("input[type=file][accept^='.vpg']").setInputFiles([]);
  await expect(page.getByRole("group", { name: "Restore backup" })).toHaveCount(0);
  await page.locator("input[type=file][accept^='.vpg']").setInputFiles({ name: "bad.vpg", mimeType: "application/zip", buffer: Buffer.from("This is not a backup archive") });
  await expect(page.getByRole("group", { name: "Restore backup" })).toHaveCount(0);
  expect((await stored(page)).activeSaveId).toBe(selected);
  await page.locator("input[type=file][accept^='.vpg']").setInputFiles(path);
  await expect(page.getByRole("button", { name: "Restore Backup", exact: true })).toBeVisible();
  await page.evaluate(() => {
    const real = IDBDatabase.prototype.transaction;
    (window as typeof window & { restoreTransactions?: () => void }).restoreTransactions = () => { IDBDatabase.prototype.transaction = real; };
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof real>) {
      const tx = real.apply(this, args); if (args[1] === "readwrite") queueMicrotask(() => tx.abort()); return tx;
    };
  });
  await page.getByRole("button", { name: "Restore Backup", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("aborted");
  expect((await stored(page)).activeSaveId).toBe(selected);
  await expect(page.getByLabel("Selected save").locator("option")).toHaveCount(2);
  await page.evaluate(() => (window as typeof window & { restoreTransactions?: () => void }).restoreTransactions?.());
  await page.getByRole("button", { name: "Restore Backup", exact: true }).click();
  await expect(page.getByLabel("Selected save").locator("option")).toHaveCount(3);
});

test("mapped menu inputs navigate Options and Save Data without activating the underlying menu", async ({ page }) => {
  await page.goto("/"); await commissioner(page);
  await page.keyboard.press("Enter"); // Commissioner starts on Options.
  await page.keyboard.press("Enter"); // Options starts on Save Data.
  await expect(page.getByRole("heading", { name: "Save Data", exact: true })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByLabel("Selected save")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Save Data", exact: true })).toHaveCount(0);
  await expect(page.locator(".items .item", { hasText: /^Save Data$/ })).toBeVisible();
});
