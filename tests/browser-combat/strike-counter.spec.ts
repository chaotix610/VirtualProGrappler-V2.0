/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser-combat/strike-counter.spec.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

const stepButton = (page: Page) => page.getByRole("button", { name: "Step one update", exact: true });
const players = (page: Page) => page.getByRole("region", { name: "Wrestlers" }).locator("article");
const state = (player: Locator) => player.locator(".state strong");
const motion = (player: Locator) => player.locator("p.motion").first();

async function step(page: Page, count = 1): Promise<void> {
  for (let update = 0; update < count; update++) await stepButton(page).click();
}

async function control(page: Page, index: number): Promise<void> {
  const button = players(page).nth(index).locator(".player-heading button");
  if (await button.textContent() === "Control") await button.click();
  await expect(button).toHaveText("Human pad");
}

async function reset(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.locator(".tick strong")).toHaveText("0");
}

async function walkRockIntoRange(page: Page): Promise<void> {
  await control(page, 0);
  await page.keyboard.down("ArrowRight");
  try { await step(page, 21); }
  finally { await page.keyboard.up("ArrowRight"); }
  await expect(motion(players(page).nth(0))).toContainText("x 16.0 · z 110.0");
}

async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.keyboard.up(key);
  await step(page);
}

test("real combat input reaches both reviewed counters, their links, and the strict grab gap", async ({ page }, info) => {
  const pageErrors: string[] = [], consoleErrors: string[] = [], failedResponses: string[] = [], failedRequests: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", response => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", request => failedRequests.push(`${request.failure()?.errorText ?? "request failed"} ${request.url()}`));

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

  // Real weak-strike input: Rock 172 -> Austin's fresh-guard parry 180 -> automatic slot 188.
  await reset(page);
  await walkRockIntoRange(page);
  await tap(page, "Escape");
  await step(page, 6);
  await expect(motion(players(page).nth(0))).toContainText("animation 13093 / 7");
  await control(page, 1);
  await page.keyboard.down("KeyE");
  try {
    await step(page);
    await expect(state(players(page).nth(1))).toHaveText("76");
    await expect(motion(players(page).nth(0))).toContainText("animation 13093 / 8");
    await step(page);
  } finally { await page.keyboard.up("KeyE"); }
  await expect(state(players(page).nth(0))).toHaveText("101");
  await expect(state(players(page).nth(1))).toHaveText("100");
  await expect(motion(players(page).nth(0))).toContainText("x 11.9 · z 124.8 · yaw 98.4°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15347 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 120.7 · z 108.7 · yaw -81.6°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15346 / 0");
  await page.screenshot({ path: info.outputPath("parry-180.png") });
  await step(page, 25);
  await expect(state(players(page).nth(0))).toHaveText("51");
  await expect(state(players(page).nth(1))).toHaveText("35");
  await expect(motion(players(page).nth(1))).toContainText("animation 15198 / 0");
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0. Debug skeletons use AKI Man hit bounds.", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("automatic-austin-punch.png") });

  // Real strong A+B selection: Rock 190 -> reviewed 15020/15021 -> hold 15022/15023.
  await reset(page);
  await walkRockIntoRange(page);
  await page.keyboard.down("Escape");
  try {
    await step(page, 7);
    await page.keyboard.down("Enter");
    try { await step(page); }
    finally { await page.keyboard.up("Enter"); }
  } finally { await page.keyboard.up("Escape"); }
  await expect(state(players(page).nth(0))).toHaveText("35");
  await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 1");
  await step(page, 14);
  await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 15");
  await control(page, 1);
  await page.keyboard.down("KeyE");
  try {
    await step(page);
    await expect(state(players(page).nth(1))).toHaveText("76");
    await expect(motion(players(page).nth(0))).toContainText("animation 15030 / 16");
    await step(page);
  } finally { await page.keyboard.up("KeyE"); }
  await expect(state(players(page).nth(0))).toHaveText("101");
  await expect(state(players(page).nth(1))).toHaveText("100");
  await expect(motion(players(page).nth(0))).toContainText("x 50.1 · z 68.5 · yaw 63.6°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15021 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 115.8 · z 116.2 · yaw -116.4°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15020 / 1");
  await page.screenshot({ path: info.outputPath("15020-15021-counter.png") });
  await step(page, 34);
  await expect(state(players(page).nth(0))).toHaveText("73");
  await expect(state(players(page).nth(1))).toHaveText("72");
  await expect(motion(players(page).nth(0))).toContainText("x 142.6 · z 192.6 · yaw 63.6°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15023 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 105.8 · z 143.0 · yaw -116.4°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15022 / 0");
  await expect(page.getByText("Effect dispatches: strikes 0 · counters 1 · blocks 0 · cuts 0. Debug skeletons use AKI Man hit bounds.", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("15022-15023-hold.png") });

  // Package C remains a strict preparation boundary: no invented contact selector is used.
  await reset(page);
  await walkRockIntoRange(page);
  await tap(page, "Enter");
  await expect(state(players(page).nth(0))).toHaveText("80");
  await expect(motion(players(page).nth(0))).toContainText("animation 11892 / 1");
  await step(page, 12);
  await expect(page.getByRole("status")).toHaveText("Player 1 reached state 80. Preview paused: Missing grab contact. Reset to restart.");
  await expect(motion(players(page).nth(0))).toContainText("animation 11892 / 13");
  await expect(stepButton(page)).toBeDisabled();
  await page.screenshot({ path: info.outputPath("missing-grab-contact.png") });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(failedResponses).toEqual([]);
  expect(failedRequests).toEqual([]);
});
