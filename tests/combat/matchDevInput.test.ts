import { afterEach, beforeAll, expect, it } from "vitest";
import { BUTTON } from "@/game/combat/input/buttons";
import { createController, loadFixture, sessionHarness } from "./matchDevHarness";

let resources: Awaited<ReturnType<typeof loadFixture>>;
const harnesses: ReturnType<typeof sessionHarness>[] = [];
beforeAll(async () => { resources = await loadFixture(); }, 30_000);
afterEach(() => harnesses.splice(0).forEach(h => h.release()));

function setup() {
  const h = sessionHarness(resources);
  harnesses.push(h);
  h.ready();
  h.frame();
  return h;
}

it("P1 Start pauses and resumes from the top level, while P2 Start never reaches gameplay or opens the menu", () => {
  const h = setup();
  h.key("Space");
  expect(h.session.snapshot().screen).toBe("paused");
  h.session.setDeck("outputs");
  h.key("Space");
  expect(h.session.snapshot()).toMatchObject({ screen: "paused", deck: "outputs" });
  h.session.setDeck("main");
  h.session.requestExit();
  h.key("Space");
  expect(h.session.snapshot().confirmingExit).toBe(true);
  h.session.cancelExit();

  const pad = h.snapshots[3] = createController(3);
  h.frame();
  h.router.assignDevice(1, h.router.devices().gamepads[0].device);
  expect(h.session.setOpponent("controller2")).toBe(true);
  h.key("Space");
  h.frame();
  pad.buttons[9].pressed = true;
  h.updates(1);
  expect(h.session.snapshot()).toMatchObject({ screen: "running", gameplay: { clock: { tick: 1 } } });
  expect(h.run.match.wrestlers[1].pad.down).toBe(0);
});

it.each([["Escape", 34, BUTTON.B], ["Enter", 80, BUTTON.A]] as const)(
  "cancels only an unresolved %s attempt at the next update and requires fresh input",
  (key, leaf, bit) => {
    const h = setup();
    const [actor] = h.run.match.wrestlers;
    h.rawButton(key, true);
    h.updates(1);
    expect(actor.state).toBe(leaf);
    expect(actor.pad.down).toBe(bit);

    h.key("Space");
    expect(actor.state).toBe(leaf);
    expect(actor.pad.down).toBe(0);
    expect(actor.input.history.every(sample => !sample.down && !sample.pressed)).toBe(true);
    h.key("Space");
    h.rawButton(key, true, true);
    h.frame(2000);
    expect(actor.state).toBe(leaf);
    h.updates(1);
    expect(actor.state).toBe(1);
    expect(actor.pad.down).toBe(0);
    h.rawButton(key, false);
    h.rawButton(key, true);
    h.updates(1);
    expect(actor.state).toBe(leaf);
    expect(actor.pad.pressed).toBe(bit);
  },
);

it("clears a former writer and cannot rejoin a held button or tilted axis until release/center", () => {
  const h = setup();
  const p2 = h.snapshots[2] = createController(2);
  h.frame();
  const device = () => h.router.devices().gamepads[0].device;
  h.router.assignDevice(1, device());
  h.session.pause();
  expect(h.session.setOpponent("controller2")).toBe(true);
  h.session.resume();
  h.frame();
  const [, wrestler] = h.run.match.wrestlers;
  p2.buttons[0].pressed = true;
  h.updates(1);
  expect(wrestler.state).toBe(80);
  h.session.pause();
  expect(h.session.setOpponent("idle")).toBe(true);
  h.session.resume();
  h.frame();
  h.updates(1);
  expect(wrestler.state).toBe(1);
  expect(wrestler.pad.down).toBe(0);

  h.snapshots[2] = null;
  h.frame();
  h.snapshots[2] = p2;
  p2.axes[0] = 1;
  h.frame();
  expect(h.router.devices().slots[1].state).toBe("disconnected");
  h.router.assignDevice(1, device());
  h.session.pause();
  h.session.setOpponent("controller2");
  h.session.resume();
  h.frame();
  h.updates(1);
  expect(wrestler.pad).toMatchObject({ down: 0, pressed: 0, stick: { x: 0, y: 0 } });
  p2.buttons[0].pressed = false;
  p2.axes[0] = 0;
  h.updates(1);
  p2.buttons[0].pressed = true;
  p2.axes[0] = 1;
  h.updates(1);
  expect(wrestler.pad).toMatchObject({ down: BUTTON.A, pressed: BUTTON.A, stick: { x: 80, y: 0 } });
});

it.each([false, true])("keeps an armed C-Up transit and uses the eight-update hold boundary (paused=%s)", pause => {
  const h = setup();
  const [actor] = h.run.match.wrestlers;
  actor.body!.position.z = 210;
  h.rawButton("ArrowUp", true);
  h.rawButton("KeyI", true);
  h.updates(1);
  expect(actor.state).toBe(110);
  expect(actor.body!.animation!.clip.file).toBe(12109);
  if (pause) {
    h.updates(6);
    expect(actor.pad.heldUpdates(BUTTON.C_UP)).toBe(7);
    h.key("Space");
    h.frame(1000);
    expect(actor.body!.animation!.clip.file).toBe(12109);
    h.key("Space");
    h.frame();
  }
  h.updates(pause ? 18 : 24);
  expect(actor.state).toBe(110);
  expect(actor.body!.animation!.clip.file).toBe(pause ? 12110 : 12111);
});
