/**
 * Package F extension for the approved ground grapple and rollover slice (ground placement review, decision log
 * §§32–33), driven through the sandbox's real virtual pad.
 * File: tests/browser-combat/ground-grapple.spec.ts
 *
 * Nothing holds Austin down artificially: Rock's Shoulder Breaker leaves him face up in reach for 14 updates (his
 * get-up clock), and Rock presses A or C-Left in that window. Austin first walks to the middle of the ring so neither
 * the move nor the hold touches a rope (near the +x rope the hold breaks on rope contact). The second test drives the
 * approved drag (drag source packet, decision log §37) from the same setup.
 */
import { expect, test, type Page } from "@playwright/test";
import { condition, control, effects, expectNoFailures, holdKey, motion, openStrikePreview, players, reset, state, step, tap, watchFailures } from "./sandbox";

/** Weak grab, then B + D-pad Down (Rock's Shoulder Breaker) in mid-ring; ends with Rock standing and Austin in 49. */
async function shoulderBreakerInMidRing(page: Page): Promise<void> {
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];
  await reset(page);
  await control(page, 1);
  await holdKey(page, "ArrowLeft", 25);
  await expect(motion(austin)).toContainText("x -40.0 · z 110.0 · yaw -90.0°");
  await control(page, 0);
  await tap(page, "Enter");
  await step(page, 18);
  await expect(state(rock)).toHaveText("81");
  await expect(motion(rock)).toContainText("x -73.3 · z 110.0 · yaw 90.0°");
  await expect(motion(austin)).toContainText("x -10.3 · z 110.0 · yaw -90.0°");
  await page.keyboard.down("ArrowDown");
  try { await tap(page, "Escape"); }
  finally { await page.keyboard.up("ArrowDown"); }
  await expect(state(rock)).toHaveText("85");
  await expect(state(austin)).toHaveText("86");
  await expect(motion(rock)).toContainText("animation 13303 / 0");
  await expect(motion(austin)).toContainText("animation 13304 / 1");
  // Austin lands face up on the lying pose for the move's end code; the damage gives him a 14-update get-up clock.
  await step(page, 90);
  await expect(state(rock)).toHaveText("1");
  await expect(state(austin)).toHaveText("49");
  await expect(motion(rock)).toContainText("x -10.8 · z 105.0 · yaw 90.0°");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 12879 / 2");
  await expect(page.getByText(effects(1), { exact: true })).toBeVisible();
}

test("real input drives a ground grapple into its submission hold, and the rollover from the same setup", async ({ page }, info) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];

  // A near the downed Austin: 12168 for 10 updates (the entry update included) while Rock alone slides to the face-up
  // head spot, 1.0 m from Austin's root and facing along him ([0, 0, 1.0] m / 0°).
  await shoulderBreakerInMidRing(page);
  await tap(page, "Enter");
  await expect(state(rock)).toHaveText("70");
  await expect(state(austin)).toHaveText("71");
  await expect(motion(rock)).toContainText("x -11.3 · z 105.7 · yaw 86.7°");
  await expect(motion(rock)).toContainText("animation 12168 / 1");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
  await step(page, 4);
  await expect(motion(rock)).toContainText("animation 12168 / 5");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
  await page.screenshot({ path: info.outputPath("ground-setup.png") });
  // Rock's face-up head move (slot 236, Armbar 02) starts at the spot; its receiver placement leaves Austin in place.
  await step(page, 5);
  await expect(state(rock)).toHaveText("85");
  await expect(state(austin)).toHaveText("86");
  await expect(motion(rock)).toContainText("x -15.3 · z 111.7 · yaw 90.7°");
  await expect(motion(rock)).toContainText("animation 15747 / 0");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 15748 / 1");
  await page.screenshot({ path: info.outputPath("ground-move.png") });
  // The move hands off to its submission loop (72/73) without a pause. Rock's base is re-anchored on his pelvis; the
  // continuation's placement leaves Austin where he lies. The move's damage is dispatched once.
  await step(page, 74);
  await expect(state(rock)).toHaveText("72");
  await expect(state(austin)).toHaveText("73");
  await expect(motion(rock)).toContainText("x 60.9 · z 131.8 · yaw 90.7°");
  await expect(motion(rock)).toContainText("animation 15739 / 0");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 15740 / 0");
  await expect(condition(austin)).toContainText("HP 231/250");
  await expect(condition(austin)).toContainText("joints [50.0, 50.0, 46.0, 50.0, 50.0] · hold arms");
  await expect(page.getByText(effects(2), { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("ground-hold.png") });
  // One 31-update wrench on the held arm.
  await step(page, 30);
  await expect(condition(austin)).toContainText("joints [50.0, 50.0, 46.0, 50.0, 50.0] · hold arms");
  await step(page);
  await expect(condition(austin)).toContainText("HP 229/249");
  await expect(condition(austin)).toContainText("joints [50.0, 50.0, 44.0, 50.0, 50.0] · hold arms");
  // Austin's escape clock runs out 44 updates into the hold: the approved immediate release puts him on face-up lying
  // pose 1 where he lies. After escaping a submission his get-up clock is long (last damage counts as 180).
  await step(page, 13);
  await expect(state(rock)).toHaveText("48");
  await expect(state(austin)).toHaveText("49");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 12877 / 0");
  await step(page);
  await expect(state(rock)).toHaveText("1");
  await expect(state(austin)).toHaveText("49");
  await expect(motion(austin)).toContainText("animation 12877 / 1");
  await expect(page.getByText(effects(2), { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("ground-release.png") });

  // C-Left takes the same setup to the same spot, then the rollover from the head (approach 2, drawn from the match
  // RNG among 1, 2 and 4). Austin's root does not move; the 180° end turn leaves him face down where he lay.
  await shoulderBreakerInMidRing(page);
  await tap(page, "KeyJ");
  await expect(state(rock)).toHaveText("70");
  await expect(state(austin)).toHaveText("71");
  await expect(motion(rock)).toContainText("animation 12168 / 1");
  await step(page, 9);
  await expect(state(rock)).toHaveText("54");
  await expect(state(austin)).toHaveText("55");
  await expect(motion(rock)).toContainText("x -15.3 · z 111.7 · yaw 90.7°");
  await expect(motion(rock)).toContainText("animation 12368 / 0");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 12369 / 0");
  await step(page, 11);
  await expect(motion(rock)).toContainText("animation 12368 / 11");
  await page.screenshot({ path: info.outputPath("rollover.png") });
  await step(page, 12);
  await expect(state(rock)).toHaveText("48");
  await expect(state(austin)).toHaveText("49");
  await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw -89.3°");
  await expect(motion(austin)).toContainText("animation 12878 / 0");
  // His get-up clock is already 0: the face-down get-up (12158) to the kneel, then 12157 to standing, back in control.
  await step(page);
  await expect(state(rock)).toHaveText("1");
  await expect(state(austin)).toHaveText("79");
  await expect(motion(austin)).toContainText("animation 12158 / 0");
  await step(page, 29);
  await expect(state(austin)).toHaveText("79");
  await expect(motion(austin)).toContainText("animation 12157 / 0");
  await step(page, 11);
  await expect(state(rock)).toHaveText("1");
  await expect(state(austin)).toHaveText("1");
  await expect(motion(austin)).toContainText("x 114.7 · z 112.1 · yaw -89.3°");
  await expect(page.getByText(effects(1), { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("rollover-standing.png") });

  expectNoFailures(failures);
});

test("real input drags a downed opponent while C-Left stays held, and lets go after the cycle in progress", async ({ page }, info) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];

  // C-Left still held at the end of the 12168 setup drags instead of rolling (approach 1, face up at the head). The
  // entry starts at the face-up head spot; over its 22 updates Rock walks back to 1.3 m while Austin stays put.
  await shoulderBreakerInMidRing(page);
  await page.keyboard.down("KeyJ");
  try {
    await step(page);
    await expect(state(rock)).toHaveText("70");
    await expect(state(austin)).toHaveText("71");
    await expect(motion(rock)).toContainText("animation 12168 / 1");
    await step(page, 9);
    await expect(state(rock)).toHaveText("70");
    await expect(motion(rock)).toContainText("x -15.3 · z 111.7 · yaw 90.7°");
    await expect(motion(rock)).toContainText("animation 12326 / 0");
    await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
    await expect(motion(austin)).toContainText("animation 12327 / 0");
    await step(page, 11);
    await page.screenshot({ path: info.outputPath("drag-entry.png") });
    // The first cycle starts with Rock re-anchored on his pelvis and Austin placed 1.3 m from him (a 1 cm shift).
    await step(page, 11);
    await expect(motion(rock)).toContainText("x -44.3 · z 112.1 · yaw 90.7°");
    await expect(motion(rock)).toContainText("animation 12328 / 0");
    await expect(motion(austin)).toContainText("x 85.7 · z 110.5 · yaw 90.7°");
    await expect(motion(austin)).toContainText("animation 12329 / 0");
    await step(page, 10);
    await expect(motion(rock)).toContainText("x -50.3 · z 112.1 · yaw 90.7°");
    await expect(motion(rock)).toContainText("animation 12328 / 10");
    await expect(motion(austin)).toContainText("x 64.7 · z 110.7 · yaw 90.7°");
    await page.screenshot({ path: info.outputPath("drag-loop.png") });
  } finally { await page.keyboard.up("KeyJ"); }
  // Released mid-cycle: the cycle finishes (62 cm for both), then the let-go.
  await step(page, 15);
  await expect(state(rock)).toHaveText("70");
  await expect(motion(rock)).toContainText("animation 12328 / 25");
  await step(page);
  await expect(motion(rock)).toContainText("x -106.3 · z 112.8 · yaw 90.7°");
  await expect(motion(rock)).toContainText("animation 12330 / 0");
  await expect(motion(austin)).toContainText("x 23.7 · z 111.2 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 12331 / 0");
  // After the let-go Rock stands (48) and Austin lies face up (49) where it left him; his get-up clock is 0.
  await step(page, 10);
  await expect(state(rock)).toHaveText("48");
  await expect(state(austin)).toHaveText("49");
  await expect(motion(rock)).toContainText("x -106.3 · z 112.8 · yaw 90.7°");
  await expect(motion(austin)).toContainText("x 23.7 · z 111.2 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 12877 / 0");
  await page.screenshot({ path: info.outputPath("drag-let-go.png") });
  await step(page);
  await expect(state(rock)).toHaveText("1");
  await expect(state(austin)).toHaveText("79");
  await expect(page.getByText(effects(1), { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);

  expectNoFailures(failures);
});

test("real input picks up a downed opponent with R held: lift, pull and stand-up, both back on their feet", async ({ page }, info) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);
  const [rock, austin] = [players(page).nth(0), players(page).nth(1)];

  // R near the face-up Austin picks him up (pick-up source packet, decision log §38). Over the 18-update lift Rock
  // walks round to Austin's side for approach 1; Austin does not move. His health is above 128, so no roll is made.
  await shoulderBreakerInMidRing(page);
  await page.keyboard.down("KeyE");
  try {
    await step(page);
    await expect(state(rock)).toHaveText("56");
    await expect(state(austin)).toHaveText("57");
    await expect(motion(rock)).toContainText("x -10.8 · z 105.0 · yaw 86.3°");
    await expect(motion(rock)).toContainText("animation 12248 / 0");
    await expect(motion(austin)).toContainText("x 84.7 · z 110.5 · yaw 90.7°");
    await expect(motion(austin)).toContainText("animation 12249 / 0");
    await step(page, 9);
    await page.screenshot({ path: info.outputPath("pick-up-lift.png") });
    // R is still held when the lift ends: the full pick-up continues with the pull.
    await step(page, 9);
    await expect(motion(rock)).toContainText("x 76.8 · z 34.6 · yaw 0.7°");
    await expect(motion(rock)).toContainText("animation 12174 / 0");
    await expect(motion(austin)).toContainText("x 83.7 · z 110.5 · yaw 90.7°");
    await expect(motion(austin)).toContainText("animation 12175 / 0");
    await step(page, 3);
  } finally { await page.keyboard.up("KeyE"); }
  await step(page, 23);
  await expect(state(rock)).toHaveText("56");
  await expect(motion(rock)).toContainText("x 77.7 · z 33.6 · yaw 0.7°");
  await expect(motion(rock)).toContainText("animation 12178 / 0");
  await expect(motion(austin)).toContainText("x 84.7 · z 109.5 · yaw 90.7°");
  await expect(motion(austin)).toContainText("animation 12179 / 0");
  await page.screenshot({ path: info.outputPath("pick-up-stand-up.png") });
  // The stand-up ends with both back to stance (48), each turned onto his stance's facing, then standing (1).
  await step(page, 22);
  await expect(state(rock)).toHaveText("48");
  await expect(state(austin)).toHaveText("48");
  await expect(motion(rock)).toContainText("x -1.5 · z 92.6 · yaw 86.7°");
  await expect(motion(austin)).toContainText("x 87.5 · z 94.5 · yaw -65.3°");
  await step(page);
  await expect(state(rock)).toHaveText("1");
  await expect(state(austin)).toHaveText("1");
  await page.screenshot({ path: info.outputPath("pick-up-standing.png") });
  await expect(page.getByText(effects(1), { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);

  expectNoFailures(failures);
});
