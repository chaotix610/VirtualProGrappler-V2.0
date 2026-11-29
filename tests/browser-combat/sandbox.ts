/**
 * Shared driver for the development combat Chromium gate (package F).
 * File: tests/browser-combat/sandbox.ts
 *
 * Every helper goes through the sandbox's real controls: the Step button, the per-player Control buttons and the
 * default keyboard bindings (data/settings/control-mappings.json). Switching control clears the previous pad, exactly
 * as `connectVirtualController` does, so a wrestler you stop controlling has no held input.
 */
import { expect, type Locator, type Page } from "@playwright/test";

export const stepButton = (page: Page) => page.getByRole("button", { name: "Step one update", exact: true });
export const players = (page: Page) => page.getByRole("region", { name: "Wrestlers" }).locator("article");
export const state = (player: Locator) => player.locator(".state strong");
/** Position, yaw, focus and the current animation file / frame. */
export const motion = (player: Locator) => player.locator("p.motion").first();
/** Health, Spirit, last damage, the five joints and the held limb. */
export const condition = (player: Locator) => player.locator("p.motion").nth(1);
/** The pin or submission clocks while the wrestler is in one (kick-out or escape, referee count, accepted presses). */
export const hold = (player: Locator) => player.locator("p.hold");

/** The sandbox's development aid: HP 40 and Spirit 0 for one wrestler, to stage a pin that lasts to the counts. */
export async function wearDown(page: Page, index: number): Promise<void> {
  await players(page).nth(index).getByRole("button", { name: "Debug: wear down", exact: true }).click();
  await expect(condition(players(page).nth(index))).toContainText("HP 40/");
}
export const effects = (counters: number, strikes = 0) =>
  `Effect dispatches: strikes ${strikes} · counters ${counters} · blocks 0 · cuts 0. Austin uses his own hit bounds. AKI Man's model supplies hit bounds for The Rock, Undertaker and Kane.`;

export async function step(page: Page, count = 1): Promise<void> {
  for (let update = 0; update < count; update++) await stepButton(page).click();
}

export async function control(page: Page, index: number): Promise<void> {
  const button = players(page).nth(index).locator(".player-heading button");
  if (await button.textContent() === "Control") await button.click();
  await expect(button).toHaveText("Human pad");
}

export async function reset(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator(".tick strong")).toHaveText("0");
}

/** Press and release before the update: the pad keeps the press edge for the next sample. */
export async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.keyboard.up(key);
  await step(page);
}

export async function holdKey(page: Page, key: string, updates: number): Promise<void> {
  await page.keyboard.down(key);
  try { await step(page, updates); }
  finally { await page.keyboard.up(key); }
}

export async function walkRockIntoRange(page: Page): Promise<void> {
  await control(page, 0);
  await holdKey(page, "ArrowRight", 21);
  await expect(motion(players(page).nth(0))).toContainText("x 16.0 · z 110.0");
}

export interface Failures {
  readonly pageErrors: string[];
  readonly consoleErrors: string[];
  readonly failedResponses: string[];
  readonly failedRequests: string[];
}

/** Records page errors, console errors, HTTP error responses and failed requests for the whole test. */
export function watchFailures(page: Page): Failures {
  const failures: Failures = { pageErrors: [], consoleErrors: [], failedResponses: [], failedRequests: [] };
  page.on("pageerror", error => failures.pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") failures.consoleErrors.push(message.text()); });
  page.on("response", response => { if (response.status() >= 400) failures.failedResponses.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", request => failures.failedRequests.push(`${request.failure()?.errorText ?? "request failed"} ${request.url()}`));
  return failures;
}

export function expectNoFailures(failures: Failures): void {
  expect(failures.pageErrors).toEqual([]);
  expect(failures.consoleErrors).toEqual([]);
  expect(failures.failedResponses).toEqual([]);
  expect(failures.failedRequests).toEqual([]);
}

/** Opens the paused sandbox with the strike preview loaded and its WebGL2 debug renderer running. */
export async function openStrikePreview(page: Page): Promise<void> {
  await page.goto("/?combat=1");
  await expect(page.getByRole("heading", { name: "Combat state machine" })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Load strike preview", exact: true }).click();
  await expect(page.getByText("Combat preview · Strikes, reactions, guard, counters, condition, Spirit and taunts.", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(players(page).nth(0)).toContainText("THE ROCK");
  await expect(players(page).nth(1)).toContainText("STEVE AUSTIN");

  const canvas = page.getByLabel("Ring and animated wrestler skeletons");
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate(node => {
    const context = (node as HTMLCanvasElement).getContext("webgl2");
    return Boolean(context && !context.isContextLost());
  })).toBe(true);
  await expect(page.getByRole("alert")).toHaveCount(0);
}
