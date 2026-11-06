/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser/images-memory.spec.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { png, saveData, stored, storedImages } from "./helpers";

/**
 * The 64-image limit, each of incompressible noise re-encoded to just under
 * 1 MiB: close to the 64 MiB library limit as well.
 */
const COUNT = 64;
const SIDE = 540;

/** Resident memory of the given Chromium processes, from Linux /proc. */
function rssMiB(pids: number[]): number {
  let kib = 0;
  for (const pid of pids) {
    try { kib += Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0); }
    catch { /* The process exited while sampling. */ }
  }
  return kib / 1024;
}

test("a near-limit image library exports and restores in Chromium, with memory recorded", async ({ page, browser }, info) => {
  test.skip(!fs.existsSync("/proc/self/status"), "Process memory sampling reads Linux /proc.");
  test.setTimeout(300_000);
  const cdp = await browser.newBrowserCDPSession();
  const results: string[] = [];
  const measure = async <T,>(label: string, action: () => Promise<T>): Promise<T> => {
    const pids = (await cdp.send("SystemInfo.getProcessInfo")).processInfo.map((process) => process.id);
    const base = rssMiB(pids);
    let peak = base;
    const timer = setInterval(() => { peak = Math.max(peak, rssMiB(pids)); }, 25);
    const started = Date.now();
    try { return await action(); }
    finally {
      clearInterval(timer);
      peak = Math.max(peak, rssMiB(pids));
      results.push(`${label}: ${Date.now() - started} ms; Chromium RSS ${base.toFixed(0)} MiB, peak ${peak.toFixed(0)} MiB (+${(peak - base).toFixed(0)} MiB)`);
    }
  };

  await page.goto("/"); await saveData(page);
  const input = page.locator("input[type=file][accept='image/png,image/jpeg']");
  for (let i = 0; i < COUNT; i++) {
    const noise = png(SIDE, SIDE, () => [Math.random() * 256, Math.random() * 256, Math.random() * 256]);
    await input.setInputFiles({ name: `noise-${i}.png`, mimeType: "image/png", buffer: noise });
    await expect(page.getByText(`Imported “noise-${i}”`, { exact: false })).toBeVisible();
  }
  const library = (await stored(page)).saves[0].images;
  const libraryBytes = library.reduce((sum, image) => sum + image.byteLength, 0);
  expect(library).toHaveLength(COUNT);
  expect(libraryBytes).toBeGreaterThan(56 * 1048576);
  await input.setInputFiles({ name: "one-more.png", mimeType: "image/png", buffer: png(8, 8, () => [0, 0, 0]) });
  await expect(page.getByText("This save already holds 64 imported images. Delete unused ones first.", { exact: true })).toBeVisible();

  const file = info.outputPath("near-limit.vpg");
  await measure("Export", async () => {
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Backup", exact: true }).click();
    await (await downloading).saveAs(file);
  });
  const archiveBytes = fs.statSync(file).size;
  expect(archiveBytes).toBeLessThanOrEqual(80 * 1048576);

  const clean = await browser.newContext(); const restored = await clean.newPage();
  await restored.goto("/"); await saveData(restored);
  await measure("Stage restore (extract, hash and decode every image)", async () => {
    await restored.locator("input[type=file][accept^='.vpg']").setInputFiles(file);
    await expect(restored.getByRole("heading", { name: "Restore “My Save”" })).toBeVisible({ timeout: 120_000 });
  });
  await measure("Commit restore", async () => {
    await restored.getByRole("button", { name: "Restore Backup", exact: true }).click();
    await expect(restored.getByText("Backup restored and saved in this browser.", { exact: true })).toBeVisible({ timeout: 120_000 });
  });
  expect(await storedImages(restored)).toHaveLength(COUNT);
  await clean.close();

  const summary = [`Library: ${COUNT} images, ${(libraryBytes / 1048576).toFixed(1)} MiB; archive ${(archiveBytes / 1048576).toFixed(1)} MiB`, ...results].join("\n");
  process.stderr.write(`${summary}\n`);
  await info.attach("memory", { body: summary, contentType: "text/plain" });
});
