import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import type { BackupManifest, BundledWrestlerEditRecord, CreatedWrestlerRecord } from "../../src/data/save/types";
import { bundledWrestlerEdit, createdWrestler } from "../wrestlerFixture";
import { saveData, stored } from "./helpers";

async function download(page: Page): Promise<JSZip> {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Backup", exact: true }).click();
  const path = await (await pending).path();
  return JSZip.loadAsync(await readFile(path));
}

function addRecord(zip: JSZip, manifest: BackupManifest, record: CreatedWrestlerRecord | BundledWrestlerEditRecord): string {
  const folder = record.source === "user" ? "wrestlers" : "edits";
  const path = `data/characters/${folder}/${record.id}.json`;
  const json = JSON.stringify(record);
  manifest.entries.push({ component: "wrestlers", schemaVersion: 1, path, byteLength: Buffer.byteLength(json) });
  zip.file(path, json, { createFolders: false });
  return path;
}

test("restores both wrestler record types in Chromium, reloads and exports them again", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await saveData(page);
  const zip = await download(page);
  const manifest: BackupManifest = JSON.parse(await zip.file("save.json")!.async("string"));
  expect(manifest).toMatchObject({ formatVersion: 4, components: { wrestlers: 1 } });
  const createdRecord = createdWrestler();
  const bundledEdit = bundledWrestlerEdit();
  const createdPath = addRecord(zip, manifest, createdRecord);
  const editPath = addRecord(zip, manifest, bundledEdit);
  zip.file("save.json", JSON.stringify(manifest), { createFolders: false });
  await page.locator("input[type=file][accept^='.vpg']").setInputFiles({
    name: "wrestlers.vpg", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  const staged = page.getByRole("group", { name: "Restore backup" });
  await expect(staged.getByText(/1 created wrestler records and 1 bundled wrestler edits/)).toBeVisible();
  await staged.getByRole("button", { name: "Restore Backup", exact: true }).click();
  await expect(page.getByText("Backup restored and saved in this browser.", { exact: true })).toBeVisible();

  const catalogRequests: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (/\/(?:wrestlers|catalog)-[^/]+\.js$/.test(path)) catalogRequests.push(path);
  });
  await page.reload();
  await saveData(page);
  const workspace = await stored(page);
  expect(workspace.schemaVersion).toBe(5);
  expect(workspace.saves.find(save => save.id === workspace.activeSaveId)).toMatchObject({
    wrestlers: [createdRecord], bundledWrestlerEdits: [bundledEdit],
  });
  const restored = await download(page);
  expect(JSON.parse(await restored.file(createdPath)!.async("string"))).toEqual(createdRecord);
  expect(JSON.parse(await restored.file(editPath)!.async("string"))).toEqual(bundledEdit);
  expect(catalogRequests).toEqual([]);
  expect(errors).toEqual([]);
});
