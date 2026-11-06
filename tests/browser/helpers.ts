/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser/helpers.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { expect, type Page } from "@playwright/test";
import { crc32, deflateSync } from "node:zlib";
import type { Workspace } from "../../src/data/save/types";

export async function commissioner(page: Page) { await page.locator(".items .item", { hasText: /^Commissioner$/ }).click(); }

export async function saveData(page: Page) {
  await commissioner(page);
  await page.locator(".items .item", { hasText: /^Options$/ }).click();
  await page.locator(".items .item", { hasText: /^Save Data$/ }).click();
  await expect(page.getByRole("heading", { name: "Save Data", exact: true })).toBeVisible();
}

/** The committed workspace, read straight from IndexedDB at whatever version the app left it. */
export async function stored(page: Page): Promise<Workspace> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const req = indexedDB.open("vpg-player-data"); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    const read = <T,>(store: string, query: (s: IDBObjectStore) => IDBRequest) => new Promise<T>((resolve, reject) => { const req = query(db.transaction(store).objectStore(store)); req.onsuccess = () => resolve(req.result as T); req.onerror = () => reject(req.error); });
    try {
      const metadata = await read<Omit<Workspace, "saves">>("metadata", (s) => s.get("workspace"));
      const saves = await read<Workspace["saves"]>("saves", (s) => s.getAll());
      return { ...metadata, saves } as Workspace;
    } finally { db.close(); }
  });
}

/** Image byte records: id, size and whether the bytes contain any of `needles`. */
export async function storedImages(page: Page, needles: string[] = []): Promise<{ id: string; size: number; type: string; found: string[] }[]> {
  return page.evaluate(async (needles) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const req = indexedDB.open("vpg-player-data"); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    try {
      const records = await new Promise<{ id: string; blob: Blob }[]>((resolve, reject) => { const req = db.transaction("images").objectStore("images").getAll(); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
      return Promise.all(records.map(async ({ id, blob }) => {
        const text = new TextDecoder("latin1").decode(await blob.arrayBuffer());
        return { id, size: blob.size, type: blob.type, found: needles.filter((needle) => text.includes(needle)) };
      }));
    } finally { db.close(); }
  }, needles);
}

/** A real, decodable RGB PNG, optionally carrying text chunks a re-encode should drop. */
export function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number], text: Record<string, string> = {}): Buffer {
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * row + 1 + x * 3);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header),
    ...Object.entries(text).map(([key, value]) => chunk("tEXt", Buffer.from(`${key}\0${value}`, "latin1"))),
    chunk("IDAT", deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Share of the rendered canvas showing a saturated magenta, whatever the
 * lighting does to its brightness. No bundled art uses that colour.
 */
export async function magentaShare(page: Page): Promise<number> {
  const shot = await page.locator("canvas").first().screenshot();
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let hits = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r > 80 && b > 80 && g < 0.4 * Math.min(r, b) && Math.abs(r - b) < 0.35 * Math.max(r, b)) hits++;
    }
    return hits / (data.length / 4);
  }, shot.toString("base64"));
}
