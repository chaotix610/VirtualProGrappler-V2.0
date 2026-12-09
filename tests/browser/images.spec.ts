/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser/images.spec.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { commissioner, magentaShare, png, saveData, stored, storedImages } from "./helpers";

const imageInput = (page: Page) => page.locator("input[type=file][accept='image/png,image/jpeg']");

async function openInViewer(page: Page, name: string) {
  await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Viewer$/ }).click();
  await page.locator(".rows .row", { hasText: new RegExp(`^${name}$`) }).click();
  await expect(page.locator(".hud__name")).toHaveText(name);
  await expect(page.locator(".loading")).toBeHidden();
  await expect(page.locator("canvas")).toHaveAttribute("data-active", "true");
}

test("an imported texture renders, survives reload and restores in a clean browser without its file", async ({ page, browser }, info) => {
  const errors: string[] = [], missing: string[] = [];
  const watch = (target: Page) => {
    target.on("pageerror", (error) => errors.push(error.message));
    target.on("response", (response) => { if (response.status() >= 400) missing.push(response.url()); });
  };
  watch(page);
  await page.goto("/"); await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Editor$/ }).click();
  await page.locator(".row__name").first().click();
  await page.getByLabel("Live preview").uncheck();
  await page.getByLabel("Arena ID", { exact: true }).fill("image_arena");
  await page.getByLabel("Display name", { exact: true }).fill("Image Arena");
  const canvasSlot = page.locator(".slot", { has: page.getByText("Canvas", { exact: true }) });
  const choosing = page.waitForEvent("filechooser");
  await canvasSlot.getByRole("button", { name: "Import image…" }).click();
  await (await choosing).setFiles({ name: "magenta.png", mimeType: "image/png", buffer: png(256, 256, () => [255, 0, 255]) });
  await expect(page.locator(".panel__status").first()).toContainText("Imported “magenta” (256×256 PNG");
  await expect(canvasSlot.locator("select")).toHaveValue(/^user-image:[a-f0-9]{64}$/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".panel__status").first()).toContainText("Created image_arena in My Save");

  await page.reload(); await openInViewer(page, "Image Arena");
  await expect.poll(() => magentaShare(page), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await page.screenshot({ path: info.outputPath("imported-texture.png") });

  await page.reload(); await saveData(page);
  const row = page.locator(".images li", { hasText: "magenta" });
  await expect(row).toContainText("Used by Image Arena");
  await expect(row.locator("img")).toHaveAttribute("src", /^blob:/);
  await row.getByRole("button", { name: "Delete…" }).click();
  await expect(page.getByText("“magenta” is used by Image Arena. Change those textures before deleting it.")).toBeVisible();
  expect((await stored(page)).saves[0].images).toHaveLength(1);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Backup", exact: true }).click();
  const file = info.outputPath("image-arena.vpg"); await (await downloading).saveAs(file);

  const clean = await browser.newContext(); const restored = await clean.newPage(); watch(restored);
  await restored.goto("/"); await openInViewer(restored, "King of the Ring");
  // The same check against bundled art finds nothing, so a hit below is the imported texture.
  await restored.waitForTimeout(1000);
  expect(await magentaShare(restored)).toBeLessThan(0.002);
  await restored.reload(); await saveData(restored);
  await restored.locator("input[type=file][accept^='.vpg']").setInputFiles(file);
  await expect(restored.getByRole("heading", { name: "Restore “My Save”" })).toBeVisible();
  await expect(restored.getByText("1 custom arenas, 1 imported images", { exact: false })).toBeVisible();
  await restored.getByRole("button", { name: "Restore Backup", exact: true }).click();
  await expect(restored.getByText("Backup restored and saved in this browser.", { exact: true })).toBeVisible();
  await expect(restored.locator(".images li", { hasText: "magenta" })).toContainText("Used by Image Arena");
  expect(await storedImages(restored)).toHaveLength(1);
  await restored.reload(); await openInViewer(restored, "Image Arena");
  await expect.poll(() => magentaShare(restored), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await restored.screenshot({ path: info.outputPath("restored-texture.png") });
  await clean.close();
  expect(errors).toEqual([]); expect(missing).toEqual([]);
});

test("imports are re-encoded, deduplicated and validated, and unused images can be deleted", async ({ page }) => {
  await page.goto("/"); await saveData(page);
  const wide = png(3000, 1000, (x, y) => [x % 256, y % 256, 128], { Comment: "secret-location 51.5N" });
  await imageInput(page).setInputFiles({ name: "wide banner.png", mimeType: "image/png", buffer: wide });
  await expect(page.getByText("Imported “wide banner” (2048×682 PNG", { exact: false })).toBeVisible();

  // A 40×20 photo, red then blue, whose EXIF says to turn it a quarter clockwise.
  const photo = Buffer.from(await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(40, 20);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#ff0000"; context.fillRect(0, 0, 20, 20);
    context.fillStyle = "#0000ff"; context.fillRect(20, 0, 20, 20);
    return [...new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.95 })).arrayBuffer())];
  }));
  const exif = Buffer.from([0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  await imageInput(page).setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([photo.subarray(0, 2), exif, photo.subarray(2)]) });
  await expect(page.getByText("Imported “photo” (20×40 JPEG", { exact: false })).toBeVisible();

  const library = (await stored(page)).saves[0].images;
  expect(library.map((image) => [image.name, image.mime, image.width, image.height]).sort()).toEqual([["photo", "image/jpeg", 20, 40], ["wide banner", "image/png", 2048, 682]]);
  const records = await storedImages(page, ["secret-location", "Exif"]);
  expect(records.map((record) => record.found)).toEqual([[], []]);
  // Upright: red now fills the top, blue the bottom.
  const jpegId = library.find((image) => image.mime === "image/jpeg")!.id;
  const [top, bottom] = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve) => { const req = indexedDB.open("vpg-player-data"); req.onsuccess = () => resolve(req.result); });
    const record = await new Promise<{ blob: Blob }>((resolve) => { const req = db.transaction("images").objectStore("images").get(id); req.onsuccess = () => resolve(req.result); });
    db.close();
    const bitmap = await createImageBitmap(record.blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!; context.drawImage(bitmap, 0, 0);
    return [[...context.getImageData(10, 8, 1, 1).data], [...context.getImageData(10, 32, 1, 1).data]];
  }, jpegId);
  expect(top[0]).toBeGreaterThan(200); expect(top[2]).toBeLessThan(60);
  expect(bottom[2]).toBeGreaterThan(200); expect(bottom[0]).toBeLessThan(60);

  await imageInput(page).setInputFiles({ name: "wide banner copy.png", mimeType: "image/png", buffer: wide });
  await expect(page.getByText("“wide banner” is already in this save.")).toBeVisible();
  for (const bad of [
    { name: "animated.png", mimeType: "image/png", buffer: Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;", "latin1"), message: "Only PNG and JPEG images can be imported." },
    { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), message: "Only PNG and JPEG images can be imported." },
    { name: "broken.png", mimeType: "image/png", buffer: png(64, 64, () => [1, 2, 3]).subarray(0, 60), message: "The image could not be decoded." },
  ]) {
    await imageInput(page).setInputFiles(bad);
    await expect(page.getByText(bad.message, { exact: true })).toBeVisible();
  }
  expect((await stored(page)).saves[0].images).toHaveLength(2);

  const row = page.locator(".images li", { hasText: "photo" });
  await expect(row).toContainText("Unused");
  await row.getByRole("button", { name: "Delete…" }).click();
  await page.getByRole("button", { name: "Delete Image", exact: true }).click();
  await expect(page.getByText("Deleted “photo”.")).toBeVisible();
  expect((await stored(page)).saves[0].images.map((image) => image.name)).toEqual(["wide banner"]);
  expect(await storedImages(page)).toHaveLength(1);
});

test("a version 1 browser database upgrades in place and keeps its saves", async ({ page }) => {
  await page.route("**/__setup", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>setup</title>" }));
  await page.goto("/__setup");
  const { version, profile, bindings } = JSON.parse(fs.readFileSync("data/settings/control-mappings.json", "utf8"));
  const arena = { ...JSON.parse(fs.readFileSync("data/environments/arenas/raw.json", "utf8")), id: "legacy_arena", displayName: "Legacy Arena" };
  const now = new Date().toISOString(), saveId = crypto.randomUUID();
  const metadata = {
    schemaVersion: 1, revision: 3, activeSaveId: saveId, settingsRevision: 0, legacyMigrated: true,
    settings: { controls: { version, profile, bindings }, audio: { muted: false, volume: 0.5 }, preferences: { remindOnExit: true } },
  };
  const save = { id: saveId, name: "Legacy Save", createdAt: now, updatedAt: now, revision: 2, arenas: [arena], drafts: [] };
  await page.evaluate(async ({ metadata, save }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("vpg-player-data", 1);
      req.onupgradeneeded = () => { req.result.createObjectStore("metadata"); req.result.createObjectStore("saves", { keyPath: "id" }); };
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["metadata", "saves"], "readwrite");
      tx.objectStore("metadata").put(metadata, "workspace"); tx.objectStore("saves").put(save);
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, { metadata, save });

  await page.goto("/"); await commissioner(page);
  await page.locator(".items .item", { hasText: /^Arena Viewer$/ }).click();
  await expect(page.locator(".rows .row", { hasText: /^Legacy Arena$/ })).toHaveCount(1);
  const version2 = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => { const req = indexedDB.open("vpg-player-data"); req.onsuccess = () => resolve(req.result); });
    const result = { version: db.version, stores: [...db.objectStoreNames] };
    db.close();
    return result;
  });
  expect(version2).toEqual({ version: 2, stores: ["images", "metadata", "saves"] });
  await page.reload(); await saveData(page);
  await expect(page.getByLabel("Selected save").locator("option:checked")).toHaveText("Legacy Save");
  await page.getByLabel("Save name", { exact: true }).fill("Upgraded Save");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByLabel("Selected save").locator("option:checked")).toHaveText("Upgraded Save");
  const upgraded = await stored(page);
  expect(upgraded.schemaVersion).toBe(5);
  expect(upgraded.saves[0]).toMatchObject({ id: saveId, images: [], arenas: [{ id: "legacy_arena" }], wrestlers: [], bundledWrestlerEdits: [] });
});
