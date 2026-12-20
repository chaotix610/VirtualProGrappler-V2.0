/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/browser-combat/missing-1v1-part1.spec.ts
 *
 * Real keyboard input in the development combat sandbox covers the recovering attack (37), apron strike (31),
 * second-rope dive (116), and rope, apron, and springboard dives (113, 118–120). The pad starts each move.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { combatCatalog } from "../../src/data/combat/catalog";
import type { Match } from "../../src/game/combat/Match";
import type { StrikePreview } from "../../src/ui/combat/strikePreview";

interface PreviewElement extends HTMLElement {
  __vueParentComponent: { setupState: { match: Match; refresh: () => void; strikePreview: StrikePreview; catalog: typeof combatCatalog } };
}
interface Readout {
  readonly tick: number;
  readonly loading: boolean;
  readonly gap: unknown;
  readonly strikeEffects: number;
  readonly blockEffects: number;
  readonly members: readonly {
    readonly state: number; readonly frame: number; readonly file: number; readonly yaw: number;
    readonly position: { x: number; y: number; z: number }; readonly pelvis: { x: number; y: number; z: number };
    readonly location: number; readonly spirit: number; readonly slot: number | null; readonly latched: boolean;
  }[];
}

const stepButton = (page: Page) => page.getByRole("button", { name: "Step one update", exact: true });
const players = (page: Page) => page.getByRole("region", { name: "Wrestlers" }).locator("article");
const state = (player: Locator) => player.locator(".state strong");
const motion = (player: Locator) => player.locator("p.motion").first();
const previewElement = (page: Page) => page.locator("main.sandbox");

async function step(page: Page, count = 1): Promise<void> {
  for (let update = 0; update < count; update++) await stepButton(page).click({ timeout: 15_000 });
}

async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.keyboard.up(key);
  await step(page);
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

async function loadPreview(page: Page) {
  const pageErrors: string[] = [], consoleErrors: string[] = [], failedResponses: string[] = [], failedRequests: string[] = [];
  const glbRequests: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", response => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", request => failedRequests.push(`${request.failure()?.errorText ?? "request failed"} ${request.url()}`));
  page.on("request", request => { if (request.url().endsWith(".glb")) glbRequests.push(new URL(request.url()).pathname); });

  await page.goto("/?combat=1");
  await expect(page.getByRole("heading", { name: "Combat state machine" })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Load strike preview", exact: true }).click();
  await expect(page.getByText("Combat preview · Strikes, counters, lock-ups, condition, Spirit and taunts.", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(players(page).nth(0)).toContainText("THE ROCK");
  await expect(players(page).nth(1)).toContainText("STEVE AUSTIN");
  const canvas = page.getByLabel("Ring and animated wrestler skeletons");
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate(node => {
    const context = (node as HTMLCanvasElement).getContext("webgl2");
    return Boolean(context && !context.isContextLost());
  })).toBe(true);
  return {
    /** The .glb paths fetched after this call whose file name contains `name`. */
    requests: (name: string) => glbRequests.filter(path => path.includes(name)),
    check: async () => {
      expect(await canvas.evaluate(node => {
        const gl = (node as HTMLCanvasElement).getContext("webgl2");
        return Boolean(gl && !gl.isContextLost() && gl.getError() === gl.NO_ERROR);
      })).toBe(true);
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(page.getByRole("status")).toHaveCount(0);
      expect((await readout(page)).gap).toBeNull();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
      expect(failedRequests).toEqual([]);
    },
  };
}

function readout(page: Page): Promise<Readout> {
  return previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    return {
      tick: match.tick, loading: strikePreview.loadingMove, gap: strikePreview.namedGap(),
      strikeEffects: strikePreview.strikeEffects, blockEffects: strikePreview.blockEffects,
      members: match.wrestlers.slice(0, 2).map(w => ({
        state: w.state, frame: w.frame, file: w.body!.animation!.clip.file, yaw: w.body!.yaw,
        position: { ...w.body!.position }, pelvis: { ...w.body!.pelvis }, location: w.body!.loc.bits,
        spirit: strikePreview.spirit.snapshot(w).spirit, slot: strikePreview.activeMove(w)?.slot ?? null,
        latched: strikePreview.combat.strikes.recoveringLatched(w),
      })),
    };
  });
}

/**
 * Place Rock (0) and Austin (1), park Undertaker and Kane in the far corners, and point the pair's focus at each
 * other. `lying` lays that wrestler face up (end code 20) in 49 with its drawn pelvis at its position.
 */
async function stage(page: Page, settings: {
  rock: { x: number; z: number; yaw: number; code: number };
  austin: { x: number; z: number; yaw: number; code: number };
  lying?: 0 | 1;
  gettingUp?: 0 | 1;
  owner?: "steve-austin" | "chris-jericho";
}): Promise<void> {
  await previewElement(page).evaluate((element, s) => {
    const { match, strikePreview, refresh, catalog } = (element as PreviewElement).__vueParentComponent.setupState;
    const [rock, austin, taker, kane] = match.wrestlers;
    if (s.owner) {
      const owner = catalog.wrestlers.find(row => row.profile.id === s.owner)!;
      Object.assign(rock, { profile: owner.profile, moveset: owner.moveset });
    }
    for (const [w, x, z] of [[taker, -200, -200], [kane, 200, -200]] as const) {
      Object.assign(w.body!.position, { x, z });
      w.body!.loc.updateSides(w.body!.position, w.body!.pelvis);
    }
    for (const [w, at] of [[rock, s.rock], [austin, s.austin]] as const) {
      const b = w.body!;
      Object.assign(b.position, { x: at.x, z: at.z });
      b.loc.applyCode(at.code, b.position);
      b.yaw = b.previousYaw = at.yaw;
      b.previousPosition = { ...b.position };
      b.loc.updateSides(b.position, b.pelvis);
    }
    rock.body!.focus = austin;
    austin.body!.focus = rock;
    match.rng.draw = () => 999;
    if (s.lying !== undefined) {
      const w = match.wrestlers[s.lying], at = s.lying === 0 ? s.rock : s.austin;
      w.setEndPosture(20);
      match.setState(w, 49);
      strikePreview.timers.extendGetUp(w, 300);
      w.body!.rebasePelvis({ x: at.x, z: at.z });
    }
    if (s.gettingUp !== undefined) {
      const w = match.wrestlers[s.gettingUp];
      w.setEndPosture(20);
      match.setState(w, 79);
    }
    for (const w of match.wrestlers) w.body!.commitPose(true);
    refresh();
  }, settings);
}

test("real R + B while getting up latches Rock's Low Blow, enters 37 at 12157 sample 0 and rises from the kneel", async ({ page }) => {
  const runtime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0);
  // Rock rises face up (12153 → 12157) 100 cm from Austin, who faces him.
  await stage(page, { rock: { x: 0, z: -60, yaw: 0, code: 1 }, austin: { x: 0, z: 40, yaw: 180, code: 1 }, gettingUp: 0 });
  await expect(state(rock)).toHaveText("79");
  await expect(motion(rock)).toContainText("animation 12153 / 0");
  await step(page, 4);
  // MISSING-1V1-PART1-SPEC M1-D1: hold R and press B during the first get-up phase; the press latches.
  await page.keyboard.down("BracketRight");
  try { await tap(page, "KeyL"); }
  finally { await page.keyboard.up("BracketRight"); }
  const latched = await readout(page);
  expect(latched.members[0]).toMatchObject({ state: 79, file: 12153, latched: true });
  let last = latched;
  for (let i = 0; i < 40 && last.members[0].state === 79; i++) {
    await step(page);
    const next = await readout(page);
    if (next.members[0].state !== 79) {
      // M1-D2: Low Blow (15733) enters at 12157 sample 0, on the update 12153 hands over to 12157.
      expect([last.members[0].file, last.members[0].frame]).toEqual([12153, 32]);
      expect(next.members[0]).toMatchObject({ state: 37, file: 15733, frame: 0, slot: 217 });
    }
    last = next;
  }
  await expect(motion(rock)).toContainText("animation 15733 / 0");
  const reactions = new Set<number>();
  for (let i = 0; i < 60 && last.members[0].state === 37; i++) {
    await step(page);
    last = await readout(page);
    reactions.add(last.members[1].state);
  }
  // M1-D3: Low Blow ends kneeling (code 2) and rises through 12157 instead of popping to the stance.
  expect(last.members[0]).toMatchObject({ state: 48, file: 12157, frame: 0 });
  expect(last.strikeEffects).toBe(1);
  expect([...reactions].some(leaf => leaf === 45 || leaf === 53)).toBe(true);
  for (let i = 0; i < 20 && last.members[0].state !== 1; i++) {
    await step(page);
    last = await readout(page);
  }
  expect(last.members[0].state).toBe(1);
  await runtime.check();
});

test("real B on the apron stages Rock's Middle Kick on demand and kicks into the ring in 31", async ({ page }) => {
  const runtime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  const rock = players(page).nth(0);
  // Rock on the south apron facing the ring; Austin in the ring 75 cm inside, facing him.
  await stage(page, { rock: { x: 0, z: 265, yaw: 180, code: 3 }, austin: { x: 0, z: 190, yaw: 0, code: 1 } });
  expect(runtime.requests("middle-kick-apron-attack-to-inside")).toEqual([]);
  // MISSING-1V1-PART1-SPEC M1-D5/M1-D7: D-pad toward the ring (S on the south apron) + B; the file loads on demand.
  await page.keyboard.down("KeyS");
  try { await tap(page, "KeyL"); }
  finally { await page.keyboard.up("KeyS"); }
  const staged = await readout(page);
  expect(staged.members[0]).toMatchObject({ state: 1, location: 2 });
  await expect(stepButton(page)).toBeEnabled();
  expect(runtime.requests("middle-kick-apron-attack-to-inside")).toHaveLength(1);
  await step(page);
  let last = await readout(page);
  // M1-D6: no +180° flip; Rock keeps the apron stance's inward yaw.
  expect(last.members[0]).toMatchObject({ state: 31, file: 16861, frame: 0, slot: 218, location: 2 });
  expect(last.members[0].yaw).toBeCloseTo(180, 6);
  await expect(state(rock)).toHaveText("31");
  const path: string[] = [], reactions = new Set<number>();
  for (let i = 0; i < 40 && (last.members[0].state !== 1 || !path.length); i++) {
    await step(page);
    last = await readout(page);
    reactions.add(last.members[1].state);
    const leaf = `${last.members[0].state}:${last.members[0].file}`;
    if (path.at(-1) !== leaf) path.push(leaf);
  }
  // 31 → 48 (one update of apron stance 11745) → 1 on the apron.
  expect(path).toEqual(["31:16861", "48:11745", "1:11745"]);
  expect(last.members[0].location).toBe(2);
  expect(last.strikeEffects).toBe(1);
  expect([...reactions].some(leaf => leaf === 45 || leaf === 53)).toBe(true);
  // A second neutral B at the ring focus reuses the staged file and starts on the press update.
  await stage(page, { rock: { x: 0, z: 265, yaw: 180, code: 3 }, austin: { x: 0, z: 190, yaw: 0, code: 1 } });
  await tap(page, "KeyL");
  expect((await readout(page)).members[0]).toMatchObject({ state: 31, file: 16861 });
  expect(runtime.requests("middle-kick-apron-attack-to-inside")).toHaveLength(1);
  for (let i = 0; i < 40 && (await readout(page)).members[0].state !== 1; i++) await step(page);
  await runtime.check();
});

test("real corner A stages Austin's Diving Elbow, dives off the second rope in 116 and lands lying with a rebased pelvis", async ({ page }) => {
  const runtime = await loadPreview(page);
  await reset(page);
  await control(page, 1);
  const austin = players(page).nth(1);
  const corner = await previewElement(page).evaluate(element => {
    const { strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    const geometry = (strikePreview.turnbuckle as unknown as { options: { geometry: { corners: { x: number; z: number }[] } } }).options.geometry;
    return { x: geometry.corners[0].x, z: geometry.corners[0].z };
  });
  const out = Math.hypot(corner.x, corner.z), ux = corner.x / out, uz = corner.z / out;
  const outwardYaw = Math.atan2(ux, uz) * 180 / Math.PI;
  // Austin stands 50 cm in from corner 0 (NE); Rock lies face up 240 cm in along the diagonal.
  await stage(page, {
    austin: { x: corner.x - ux * 50, z: corner.z - uz * 50, yaw: outwardYaw, code: 1 },
    rock: { x: corner.x - ux * 240, z: corner.z - uz * 240, yaw: outwardYaw + 180, code: 1 },
    lying: 0,
  });
  await expect(state(players(page).nth(0))).toHaveText("49");
  const getUp = () => previewElement(page).evaluate(element => {
    const { match, strikePreview } = (element as PreviewElement).__vueParentComponent.setupState;
    return strikePreview.timers.snapshot(match.wrestlers[0]).getUp;
  });
  const spirit = (await readout(page)).members[1].spirit;
  // MISSING-1V1-PART1-SPEC M1-D9: D-pad into the corner (W + D) and A. The press stages 16817 (M1-D13).
  for (const key of ["KeyW", "KeyD"]) await page.keyboard.down(key);
  try { await tap(page, "KeyK"); }
  finally { for (const key of ["KeyD", "KeyW"]) await page.keyboard.up(key); }
  expect((await readout(page)).members[1]).toMatchObject({ state: 1 });
  await expect(stepButton(page)).toBeEnabled();
  expect(runtime.requests("diving-elbow-turnbuckle-inside-attack")).toHaveLength(1);
  const before = await getUp();
  await step(page);
  let last = await readout(page);
  expect(last.members[1]).toMatchObject({ state: 116, file: 16817, frame: 0, slot: 270 });
  await expect(state(austin)).toHaveText("116");
  // M1-D10: 66 cm in from the corner point, the body turned to face the corner within the ±20° clamp.
  const launched = last.members[1];
  expect(Math.hypot(launched.position.x - corner.x, launched.position.z - corner.z)).toBeCloseTo(66, 3);
  expect(Math.abs(((launched.yaw - outwardYaw) % 360 + 540) % 360 - 180)).toBeLessThanOrEqual(20);
  // M1-D9: the target's get-up clock is extended by the flight end (16817 t12 = 83 updates).
  expect(await getUp()).toBe(before - 1 + 83);
  const targetLeaves = new Set<number>();
  let pelvis = last.members[1].pelvis;
  for (let i = 0; i < 140 && last.members[1].state === 116; i++) {
    pelvis = last.members[1].pelvis;
    await step(page);
    last = await readout(page);
    targetLeaves.add(last.members[0].state);
  }
  // M1-D12: Diving Elbow ends lying (code 21 → 49 on 12878) with the next pose starting at the landed pelvis.
  expect(last.members[1]).toMatchObject({ state: 49, file: 12878 });
  expect(Math.hypot(last.members[1].pelvis.x - pelvis.x, last.members[1].pelvis.z - pelvis.z)).toBeLessThan(2);
  expect(targetLeaves.has(99)).toBe(true);
  expect(last.strikeEffects).toBe(1);
  expect(last.members[1].spirit).toBeGreaterThanOrEqual(spirit);
  await runtime.check();
});

// MISSING-1V1-DIVES-SPEC MD-D2/MD-D10. Stage only the starting positions and roster selection.
async function untilP1(page: Page, updates: number, done: (frame: Readout) => boolean): Promise<Readout> {
  let frame = await readout(page);
  for (let i = 0; i < updates && !done(frame); i++) {
    await step(page);
    frame = await readout(page);
  }
  expect(done(frame), JSON.stringify(frame.members[0])).toBe(true);
  return frame;
}

async function holdForUpdate(page: Page, ...keys: string[]): Promise<void> {
  for (const key of keys) await page.keyboard.down(key);
  try { await step(page); }
  finally { for (const key of keys.reverse()) await page.keyboard.up(key); }
}

test("real Run and held A stage both Baseball Slide clips and return to the ring mat in 48", async ({ page }) => {
  const runtime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  await stage(page, { owner: "steve-austin",
    rock: { x: 0, z: 0, yaw: 0, code: 1 }, austin: { x: 0, z: 332, yaw: 180, code: 2 },
  });
  await holdForUpdate(page, "Period");
  expect((await readout(page)).members[0]).toMatchObject({ state: 3, location: 1 });
  await page.keyboard.down("KeyK");
  try {
    await untilP1(page, 10, frame => frame.members[0].state === 113);
  } finally { await page.keyboard.up("KeyK"); }
  expect((await readout(page)).members[0]).toMatchObject({ state: 113, file: 16800, frame: 0, slot: 265 });
  await step(page);
  expect((await readout(page)).members[0]).toMatchObject({ state: 113, file: 16801, frame: 0, location: 1 });
  const end = await untilP1(page, 55, frame => frame.members[0].state !== 113);
  expect(end.members[0]).toMatchObject({ state: 48, file: 12157, location: 1, position: { y: 90 } });
  expect(end.strikeEffects).toBe(1);
  await runtime.check();
});

test("real tangent Run and held A launch Austin's apron elbow into a clean floor landing", async ({ page }) => {
  const runtime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  await stage(page, { owner: "steve-austin",
    rock: { x: 0, z: 265, yaw: 180, code: 3 }, austin: { x: 12, z: 458, yaw: 180, code: 2 },
  });
  await holdForUpdate(page, "KeyD", "Period");
  expect((await readout(page)).members[0]).toMatchObject({ state: 3, file: 11839, location: 2, position: { x: 12, z: 265 } });
  await holdForUpdate(page, "KeyK");
  const start = await untilP1(page, 3, frame => frame.members[0].state === 118);
  expect(start.members[0]).toMatchObject({ file: 16822, frame: 0, slot: 272, location: 2 });
  const end = await untilP1(page, 40, frame => frame.members[0].state !== 118);
  expect(end.members[0]).toMatchObject({ state: 49, file: 12878, location: 4, position: { y: 0 } });
  expect(end.members[0].pelvis.z).toBeGreaterThan(310);
  expect(end.strikeEffects).toBe(1);
  await runtime.check();
});

test("real inward D-pad and A slingshot into the ring and rise through 12157", async ({ page }) => {
  const runtime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  await stage(page, { owner: "chris-jericho",
    rock: { x: 0, z: 265, yaw: 180, code: 3 }, austin: { x: 0, z: 110, yaw: 0, code: 1 },
  });
  await holdForUpdate(page, "KeyS", "KeyK");
  const start = await untilP1(page, 3, frame => frame.members[0].state === 119);
  expect(start.members[0]).toMatchObject({ file: 16873, frame: 0, slot: 273, location: 2 });
  expect(start.members[0].position.z).toBeCloseTo(256.8);
  const end = await untilP1(page, 72, frame => frame.members[0].state !== 119);
  expect(end.members[0]).toMatchObject({ state: 48, file: 12157, location: 1, position: { y: 90 } });
  expect(end.strikeEffects).toBe(1);
  await runtime.check();
});

test("real Run rebounds across the ring and fresh A springboards Jericho into a Lionsault", async ({ page }) => {
  const runtime = await loadPreview(page);
  await reset(page);
  await control(page, 0);
  await stage(page, { owner: "chris-jericho",
    rock: { x: 0, z: -182, yaw: 180, code: 1 }, austin: { x: 72, z: 149, yaw: 0, code: 1 },
  });
  await holdForUpdate(page, "KeyS", "Period");
  await untilP1(page, 8, frame => frame.members[0].state === 4);
  await untilP1(page, 68, frame => frame.members[0].state === 3 && frame.members[0].position.z >= 110);
  await tap(page, "KeyK");
  const start = await untilP1(page, 3, frame => frame.members[0].state === 120);
  expect(start.members[0]).toMatchObject({ file: 16880, frame: 0, slot: 278, location: 1 });
  expect(start.members[0].position.z).toBeCloseTo(180.3);
  const end = await untilP1(page, 45, frame => frame.members[0].state !== 120);
  expect(end.members[0]).toMatchObject({ state: 49, file: 12878, location: 1, position: { y: 90 } });
  expect(end.members[0].pelvis.z).toBeLessThan(150);
  await runtime.check();
});
