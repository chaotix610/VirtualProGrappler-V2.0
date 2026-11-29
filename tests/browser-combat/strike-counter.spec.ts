/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser-combat/strike-counter.spec.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { expect, test } from "@playwright/test";
import { condition, control, effects, expectNoFailures, holdKey, openStrikePreview, players, reset, state, step, stepButton, motion, tap, walkRockIntoRange, watchFailures } from "./sandbox";

test("real combat input reaches both reviewed counters, their links, and the approved front lock-up", async ({ page }, info) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);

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
  await expect(page.getByText(effects(1), { exact: true })).toBeVisible();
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
  // Continuation re-anchoring (2026-11-24): Austin's base continues his pelvis (his authored 3.6 cm root offset)
  // and Rock is placed from it by the approved P2. Since 2026-11-25 the corner ropes push the engaged pair as a unit
  // (drag packet, decision 4), so the 48.7 cm push that moved only Rock during the counter now moves both: the pair
  // keeps P2 throughout and both sit 48.7 cm further from the corner (previously Austin 104.0 / 139.9, Rock 140.8 / 189.5).
  await expect(motion(players(page).nth(0))).toContainText("x 104.4 · z 157.2 · yaw 63.6°");
  await expect(motion(players(page).nth(0))).toContainText("animation 15023 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 67.6 · z 107.6 · yaw -116.4°");
  await expect(motion(players(page).nth(1))).toContainText("animation 15022 / 0");
  await expect(page.getByText(effects(1), { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("15022-15023-hold.png") });

  // Package D: the approved front lock-up slice (grapple source packet, 2026-11-23) through real input.
  await reset(page);
  await walkRockIntoRange(page);
  await tap(page, "Enter");
  await expect(state(players(page).nth(0))).toHaveText("80");
  await expect(motion(players(page).nth(0))).toContainText("animation 11892 / 1");
  await step(page, 12);
  await expect(state(players(page).nth(0))).toHaveText("81");
  await expect(state(players(page).nth(1))).toHaveText("82");
  await expect(motion(players(page).nth(0))).toContainText("x 65.9 · z 109.0 · yaw 90.6°");
  await expect(motion(players(page).nth(0))).toContainText("animation 11905 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 124.6 · z 110.2 · yaw -91.1°");
  await expect(motion(players(page).nth(1))).toContainText("animation 11906 / 0");
  // Six positioning updates: Rock turns to face Austin, who slides to 63 units ahead and faces back.
  await step(page, 6);
  await expect(motion(players(page).nth(0))).toContainText("x 65.9 · z 109.0 · yaw 88.8°");
  await expect(motion(players(page).nth(1))).toContainText("x 128.9 · z 110.3 · yaw -91.2°");
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("front-lockup-positioned.png") });
  // R breaks off into the approved 11907/11908 release; both end standing 170 units apart.
  await tap(page, "KeyE");
  await expect(motion(players(page).nth(0))).toContainText("animation 11907 / 0");
  await expect(motion(players(page).nth(1))).toContainText("animation 11908 / 1");
  await step(page, 26);
  await expect(state(players(page).nth(0))).toHaveText("48");
  await expect(state(players(page).nth(1))).toHaveText("1");
  await expect(motion(players(page).nth(0))).toContainText("x 16.9 · z 108.0 · yaw 88.8°");
  await expect(motion(players(page).nth(1))).toContainText("x 186.9 · z 111.5 · yaw -91.2°");
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("front-lockup-release.png") });

  // A picks Rock's slot 1; its source placement equals the lock-up's, so Austin is not re-placed.
  await reset(page);
  await walkRockIntoRange(page);
  await tap(page, "Enter");
  await step(page, 18);
  await expect(state(players(page).nth(0))).toHaveText("81");
  await tap(page, "Enter");
  await expect(state(players(page).nth(0))).toHaveText("85");
  await expect(state(players(page).nth(1))).toHaveText("86");
  await expect(motion(players(page).nth(0))).toContainText("x 65.9 · z 109.0 · yaw 88.8°");
  await expect(motion(players(page).nth(0))).toContainText("animation 13201 / 0");
  await expect(motion(players(page).nth(1))).toContainText("x 128.9 · z 110.3 · yaw 268.8°");
  await expect(motion(players(page).nth(1))).toContainText("animation 13202 / 1");
  await page.screenshot({ path: info.outputPath("front-lockup-move.png") });
  // The move completes once. Austin lands sitting face down (13202, end code 45); his get-up clock is 0, so the
  // approved package-E selectors take him straight into 79: kind 7 (12245) to the kneel, then 12157 to standing.
  await step(page, 54);
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(state(players(page).nth(1))).toHaveText("79");
  await expect(motion(players(page).nth(1))).toContainText("animation 12245 / ");
  await page.screenshot({ path: info.outputPath("recovery-getting-up.png") });
  await step(page, 24);
  await expect(state(players(page).nth(1))).toHaveText("79");
  await expect(motion(players(page).nth(1))).toContainText("animation 12157 / 0");
  await step(page, 11);
  await expect(state(players(page).nth(1))).toHaveText("1");
  await expect(state(players(page).nth(0))).toHaveText("1");
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByText(effects(1), { exact: true })).toBeVisible();
  await expect(stepButton(page)).toBeEnabled();
  await page.screenshot({ path: info.outputPath("recovery-standing.png") });

  expectNoFailures(failures);
});

test("Rock's Front Kick 01 misses Austin from 148 cm and connects from 142 cm", async ({ page }) => {
  const failures = watchFailures(page);
  await openStrikePreview(page);
  const rock = players(page).nth(0);
  const austin = players(page).nth(1);

  for (const { walkUpdates, rockX, strikes, health } of [
    { walkUpdates: 12, rockX: "-38.0", strikes: 0, health: 255 },
    { walkUpdates: 13, rockX: "-32.0", strikes: 1, health: 252 },
  ]) {
    await reset(page);
    await control(page, 0);
    await holdKey(page, "ArrowRight", walkUpdates);
    await expect(motion(rock)).toContainText(`x ${rockX} · z 110.0`);
    await expect(motion(austin)).toContainText("x 110.0 · z 110.0");
    await tap(page, "Escape");
    await expect(motion(rock)).toContainText("animation 13116 / 1");
    await step(page, 33);
    await expect(page.getByText(effects(0, strikes), { exact: true })).toBeVisible();
    await expect(condition(austin)).toContainText(`HP ${health}/`);
  }
  expectNoFailures(failures);
});
