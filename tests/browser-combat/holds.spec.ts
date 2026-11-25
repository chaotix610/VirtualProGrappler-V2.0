/**
 * Package F extension: the in-ring back hold (decision log §30), the submission crawl into a rope break (§31) and the
 * sandbox referee count (§31), driven through the sandbox's real virtual pad.
 * File: tests/browser-combat/holds.spec.ts
 *
 * Back grabs need the target's back to the grabber: the target presses C-Right to focus another wrestler and walks
 * toward him (wrestlers face their focus while walking), and the grabber walks in behind. Transforms and clocks were
 * taken from a headless replica of the same key sequence. The referee count needs a pin that outlasts three counts; a
 * fresh wrestler kicks out after about 16 updates, so that test wears Rock down with the sandbox's debug control first.
 */
import { expect, test, type Page } from "@playwright/test";
import { condition, control, expectNoFailures, hold, holdKey, motion, openStrikePreview, players, reset, state, step, tap, watchFailures, wearDown } from "./sandbox";

/** `target` presses C-Right (focus the wrestler beyond him) and walks `down` updates; `grabber` walks in behind. */
async function stageBehind(page: Page, target: number, grabber: number, targetRight: number, walk: number): Promise<void> {
  await control(page, target);
  if (targetRight) await holdKey(page, "ArrowRight", targetRight);
  await tap(page, "KeyL");
  await holdKey(page, "ArrowDown", 15);
  await control(page, grabber);
  await holdKey(page, grabber === 0 ? "ArrowRight" : "ArrowLeft", walk);
}

/** Hold A for eight updates: the strong grab. */
async function strongGrab(page: Page): Promise<void> {
  await page.keyboard.down("Enter");
  try { await step(page, 8); }
  finally { await page.keyboard.up("Enter"); }
}

test("real input forms the back hold from behind, positions it and breaks off with R", async ({ page }, info) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];

  await reset(page);
  await stageBehind(page, 1, 0, 0, 37);
  await expect(motion(rock)).toContainText("x 112.0 · z 110.0");
  await expect(motion(austin)).toContainText("x 110.0 · z 20.0 · yaw -180.0°");
  await expect(motion(austin)).toContainText("focus P4");
  // A weak grab from behind forms the back hold (81/82, 11909/11910): Austin's back is to Rock.
  await tap(page, "Enter");
  await expect(state(rock)).toHaveText("80");
  await expect(motion(rock)).toContainText("animation 11892 / 1");
  await step(page, 12);
  await expect(state(rock)).toHaveText("81");
  await expect(state(austin)).toHaveText("82");
  await expect(motion(rock)).toContainText("x 110.9 · z 62.5 · yaw 181.3°");
  await expect(motion(rock)).toContainText("animation 11909 / 0");
  await expect(motion(austin)).toContainText("x 109.6 · z 3.7 · yaw -180.2°");
  await expect(motion(austin)).toContainText("animation 11910 / 0");
  // Six positioning updates slide Austin to 0.47 m ahead of Rock, facing the same way.
  await step(page, 6);
  await expect(motion(rock)).toContainText("x 110.9 · z 62.5 · yaw 181.3°");
  await expect(motion(austin)).toContainText("x 109.9 · z 15.5 · yaw -178.7°");
  await expect(motion(austin)).toContainText("animation 11910 / 6");
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("back-hold.png") });
  // R alone breaks off into the approved 11911/11912 release; both end standing, Austin turned to face Rock.
  await tap(page, "KeyE");
  await expect(motion(rock)).toContainText("animation 11911 / 0");
  await expect(motion(austin)).toContainText("animation 11912 / 1");
  await step(page, 38);
  await expect(state(rock)).toHaveText("48");
  await expect(state(austin)).toHaveText("1");
  await expect(motion(rock)).toContainText("x 112.1 · z 117.5 · yaw 172.3°");
  await expect(motion(austin)).toContainText("x 110.2 · z -50.5 · yaw -11.7°");
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("back-hold-release.png") });

  expectNoFailures(failures);
});

test("real input crawls a submission 4 units per accepted press until the rope breaks it", async ({ page }, info) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];

  // Staged 0.4 m further right, so that the crawl reaches the +x rope before Austin's escape clock runs out.
  await reset(page);
  await stageBehind(page, 1, 0, 10, 43);
  await expect(motion(rock)).toContainText("x 148.0 · z 110.0");
  await expect(motion(austin)).toContainText("x 150.0 · z 20.0 · yaw -116.6°");
  // A strong back grab, then A: Rock's slot 77, the Surfboard Stretch, into its submission loop (72/73).
  await strongGrab(page);
  await expect(motion(rock)).toContainText("animation 11893 / 1");
  await step(page, 19);
  await expect(state(rock)).toHaveText("81");
  await expect(motion(austin)).toContainText("x 150.1 · z 16.3 · yaw -116.1°");
  await step(page, 6);
  await tap(page, "Enter");
  await expect(state(rock)).toHaveText("85");
  await expect(motion(rock)).toContainText("animation 14404 / 0");
  await step(page, 28);
  await expect(state(rock)).toHaveText("72");
  await expect(state(austin)).toHaveText("73");
  await expect(motion(austin)).toContainText("x 149.4 · z 59.3 · yaw 179.1°");
  await expect(motion(austin)).toContainText("animation 14407 / 0");
  await expect(hold(austin)).toHaveText("Submission · escape 39 · presses 0 · wrenches 0");
  await page.screenshot({ path: info.outputPath("submission.png") });
  // Austin mashes A. An accepted press runs the escape clock down one more and crawls the pair 4 units toward the
  // nearest rope (+x); a second press within 3 updates is ignored.
  await control(page, 1);
  await tap(page, "Enter");
  await expect(motion(austin)).toContainText("x 153.4 · z 59.3");
  await expect(motion(rock)).toContainText("x 153.2 · z 75.3");
  await expect(hold(austin)).toHaveText("Submission · escape 38 · presses 1 · wrenches 0");
  await tap(page, "Enter");
  await expect(motion(austin)).toContainText("x 153.4 · z 59.3");
  await expect(hold(austin)).toHaveText("Submission · escape 37 · presses 1 · wrenches 0");
  await step(page);
  for (let press = 2; press <= 8; press++) {
    await tap(page, "Enter");
    await expect(motion(austin)).toContainText(`x ${(149.4 + 4 * press).toFixed(1)} · z 59.3`);
    await step(page, 2);
  }
  await expect(hold(austin)).toHaveText("Submission · escape 13 · presses 8 · wrenches 0");
  await tap(page, "Enter");
  await expect(motion(austin)).toContainText("x 185.4 · z 59.3");
  await expect(hold(rock)).toHaveText("Submission · escape 12 · presses 9 · wrenches 0");
  await page.screenshot({ path: info.outputPath("submission-crawl.png") });
  // The ninth press brings Austin into the rope: the hold breaks with 12 updates still on his escape clock, and the
  // immediate release stands both up where the crawl left them.
  await step(page);
  await expect(state(rock)).toHaveText("48");
  await expect(state(austin)).toHaveText("48");
  await expect(motion(austin)).toContainText("x 185.4 · z 59.3");
  await expect(hold(austin)).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0);

  expectNoFailures(failures);
});

test("real input pins a worn-down opponent through the referee's three counts", async ({ page }, info) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];

  await reset(page);
  await wearDown(page, 0);
  await expect(condition(rock)).toContainText("Spirit 0");
  await stageBehind(page, 0, 1, 0, 37);
  await expect(motion(rock)).toContainText("x -110.0 · z 20.0 · yaw -180.0°");
  await expect(motion(austin)).toContainText("x -112.0 · z 110.0");
  // Austin's strong back grab, then A: his slot 77, the School Boy, into its pin loop (68/69).
  await strongGrab(page);
  await expect(motion(austin)).toContainText("animation 11893 / 1");
  await step(page, 19);
  await expect(state(austin)).toHaveText("81");
  await expect(state(rock)).toHaveText("82");
  await expect(motion(austin)).toContainText("x -111.2 · z 75.3 · yaw -181.3°");
  await step(page, 6);
  await tap(page, "Enter");
  await expect(state(austin)).toHaveText("85");
  await expect(motion(austin)).toContainText("animation 14414 / 0");
  await step(page, 42);
  await expect(state(austin)).toHaveText("68");
  await expect(state(rock)).toHaveText("69");
  await expect(motion(austin)).toContainText("x -112.2 · z 73.3 · yaw -181.3°");
  await expect(motion(austin)).toContainText("animation 14416 / 0");
  await expect(motion(rock)).toContainText("x -111.8 · z 57.3 · yaw -181.3°");
  await expect(motion(rock)).toContainText("animation 14417 / 0");
  await expect(hold(rock)).toHaveText("Pin · kick-out 99 · count 0 · presses 0");
  // The sandbox referee counts once every 30 updates of the pin; worn down, Rock's kick-out clock outlasts them.
  await step(page, 30);
  await expect(hold(rock)).toHaveText("Pin · kick-out 69 · count 1 · presses 0");
  await page.screenshot({ path: info.outputPath("pin-count-1.png") });
  await step(page, 30);
  await expect(hold(rock)).toHaveText("Pin · kick-out 39 · count 2 · presses 0");
  await expect(page.getByRole("status")).toHaveCount(0);
  await step(page, 30);
  await expect(hold(austin)).toHaveText("Pin · kick-out 10 · count 3 · presses 0");
  await expect(page.getByRole("status")).toContainText("Player 1 reached state 69");
  await expect(page.getByRole("status")).toContainText("Preview paused: Pinfall (match end needs the director).");
  await page.screenshot({ path: info.outputPath("pinfall.png") });

  expectNoFailures(failures);
});
