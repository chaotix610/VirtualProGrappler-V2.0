import { expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const matchClock = (page: Page) => page.locator('[aria-label="Match clock"] strong');
export const countOut = (page: Page) => page.locator('[data-callout="count-out"]');
export const matchResult = (page: Page) => page.getByRole("dialog", { name: "Match Result", exact: true });
export const matchPaused = (page: Page) => page.getByRole("dialog", { name: "Match paused", exact: true });
export const select = (page: Page, label: string) => page.getByRole("combobox", { name: label, exact: true });
export const selected = (page: Page, label: string) => select(page, label).locator("option:checked");

export function watchBrowser(page: Page, errors: string[], expectedAborts = new Set<string>()): void {
  const abortedRequests = new Set<string>();
  const abortMessages = new Set<string>();
  page.on("pageerror", error => errors.push(`Uncaught error: ${error.message}`));
  page.on("console", message => {
    const detail = message.text();
    if (message.type() !== "error" && !/shader.*(?:error|fail)|(?:error|fail).*shader/i.test(detail)) return;
    const url = message.location().url;
    if (expectedAborts.has(url) && !abortMessages.has(url) && /Failed to load resource: net::ERR_FAILED/.test(detail)) {
      abortMessages.add(url);
      return;
    }
    errors.push(`Console ${message.type()}: ${detail} (${url})`);
  });
  page.on("requestfailed", request => {
    const failure = request.failure()?.errorText;
    // Superseded previews and cancelled match loads abort their own in-flight fetches.
    if (failure === "net::ERR_ABORTED") return;
    const url = request.url();
    if (expectedAborts.has(url) && !abortedRequests.has(url) && failure === "net::ERR_FAILED") {
      abortedRequests.add(url);
      return;
    }
    errors.push(`Request failed: ${failure} (${url})`);
  });
  page.on("response", response => {
    if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
  });
}

export async function expectMainMenu(page: Page) {
  await expect(page.getByRole("img", { name: "Main Menu", exact: true })).toBeVisible();
  await expect(button(page, "Multi Play")).toBeVisible();
}

export async function openSingles(page: Page, origin: "Single Play" | "Exhibition") {
  await button(page, origin === "Single Play" ? "Single Play" : "Multi Play").click();
  await button(page, origin === "Single Play" ? "Single Match" : "Exhibition").click();
  await expect(page.getByRole("heading", {
    name: origin === "Single Play" ? "Single Match Setup" : "Exhibition Setup", exact: true,
  })).toBeVisible();
}

export async function setCountOutRules(page: Page, limit: "10" | "20") {
  await page.getByLabel("Count-out", { exact: true }).selectOption(limit);
  for (const label of ["Pinfall", "Submission", "KO", "Rope Break", "Winner Taunt"]) {
    await page.getByLabel(label, { exact: true }).uncheck();
  }
  await page.getByLabel("Time Limit", { exact: true }).selectOption({ label: "5 min" });
  await page.getByLabel("Pre-Bell Intro", { exact: true }).selectOption({ label: "Immediate" });
}

export async function setRepeatableCountOutStart(page: Page) {
  // The bell re-arms input before P1 runs to the ropes. Keep the CPU opening repeatable.
  await select(page, "Pre-Bell Intro").selectOption({ label: "30 ticks" });
  await select(page, "P2 CPU Difficulty").selectOption({ label: "Easy" });
  await page.evaluate(() => {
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
}

export async function expectRunning(page: Page) {
  await expect(button(page, "Pause")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("dialog", { name: "Loading match…" })).toBeHidden();
}

export async function expectWebGLFrame(page: Page) {
  // Read the actual drawing buffer before Chromium composites and clears it.
  // HUD and overlays cannot contribute pixels to this check.
  await expect.poll(() => page.locator("canvas.match-canvas").evaluate(canvas => new Promise<number>(resolve => {
    const gl = (canvas as HTMLCanvasElement).getContext("webgl2");
    if (!gl) return resolve(0);
    requestAnimationFrame(() => {
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const colors = new Set<number>();
      for (let i = 0; i < pixels.length; i += 4 * 31) {
        colors.add((pixels[i] >> 4) * 256 + (pixels[i + 1] >> 4) * 16 + (pixels[i + 2] >> 4));
      }
      resolve(colors.size);
    });
  }))).toBeGreaterThan(8);
}

/** P1 starts on the -X (screen-right / east) side. Run to the nearest ropes and use C-Up twice. */
export async function leaveRing(page: Page, limit: "10" | "20") {
  // An immediate bell still rearms input on the first 30 Hz update. Let it
  // clear the loading/resume input before holding a gameplay direction.
  await page.waitForTimeout(150);
  await page.keyboard.down("KeyD");
  try {
    await page.keyboard.press("Period", { delay: 100 }); // C-Down runs away from P2.
    for (let attempt = 0; attempt < 24 && await countOut(page).count() === 0; attempt++) {
      // The tap must land at the ropes. Stop tapping once the referee starts counting.
      await page.keyboard.press("Semicolon", { delay: 100 });
      await page.waitForTimeout(70);
    }
  } finally {
    await page.keyboard.up("KeyD");
  }

  await expect(countOut(page)).toHaveText(new RegExp(`Count-out · [1-9] / ${limit} P1$`));
  await page.keyboard.down("KeyD");
  try {
    await page.keyboard.press("Semicolon", { delay: 150 });
  } finally {
    await page.keyboard.up("KeyD");
  }
}

export async function pauseAndExit(page: Page, target: "Setup" | "Main Menu") {
  await button(page, "Pause").click();
  await matchPaused(page).getByRole("button", { name: `Exit to ${target}`, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm", exact: true }).click();
  if (target === "Main Menu") await expectMainMenu(page);
}
