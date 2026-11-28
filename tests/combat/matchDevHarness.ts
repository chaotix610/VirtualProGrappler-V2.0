import { readFile } from "node:fs/promises";
import { vi } from "vitest";
import { loadMatchDevResources, resolveMatchDevFixture } from "@/data/combat/matchDevFixture";
import { InputRouter, type InputRouterEnvironment } from "@/game/InputRouter";
import { UPDATE_MS } from "@/game/combat/fixedTick";
import { createMatch, prepareMatch, type MatchRun } from "@/ui/combat/matchBootstrap";
import { MatchDevSession } from "@/ui/combat/matchDevSession";

export const bytes = async (path: string) => Uint8Array.from(await readFile(new URL(`../../${path}`, import.meta.url))).buffer;

export async function loadFixture() {
  const fixture = resolveMatchDevFixture();
  const prepared = await prepareMatch(fixture.participants, () => loadMatchDevResources(fixture, { bytes }));
  return { fixture, prepared };
}

export function createController(index: number) {
  return {
    index, id: `Controller ${index}`, mapping: "standard", connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, (): { pressed: boolean; touched: boolean; value: number } =>
      ({ pressed: false, touched: false, value: 0 })),
  } satisfies NonNullable<ReturnType<InputRouterEnvironment["gamepads"]>[number]>;
}

export function sessionHarness(resources: Awaited<ReturnType<typeof loadFixture>>, createRun: typeof createMatch = createMatch) {
  const window = new EventTarget();
  const snapshots: (ReturnType<typeof createController> | null)[] = [];
  let poll: FrameRequestCallback | undefined;
  const router = new InputRouter({
    window, document: new EventTarget(), hidden: () => false, gamepads: () => snapshots,
    requestFrame: callback => { poll = callback; return 1; },
    cancelFrame: () => { poll = undefined; },
  });
  const rawButton = (code: string, down: boolean, repeat = false) => window.dispatchEvent(Object.assign(
    new Event(down ? "keydown" : "keyup", { cancelable: true }), { code, key: code, repeat },
  ));
  const audio = {
    start: vi.fn(async () => {}), retry: vi.fn(async () => {}), release: vi.fn(), clearImpacts: vi.fn(),
    setSfxEnabled: vi.fn(), setBgmEnabled: vi.fn(), setMusicDepth: vi.fn(), playImpact: vi.fn(), playMenuCue: vi.fn(),
  };
  let run!: MatchRun;
  let now = 0;
  const render = vi.fn<(run: MatchRun, alpha: number) => void>();
  const session = new MatchDevSession({ router, audio, render, changed() {}, menuInput: () => false });
  router.start();
  const ready = () => session.ready(resources.fixture, resources.prepared, (...args) => {
    run = createRun(...args);
    return run;
  });
  return {
    router, session, audio, render, snapshots, ready, rawButton,
    get run() { return run; },
    key(code: string) { rawButton(code, true); rawButton(code, false); },
    frame(ms = 0) { now += ms; poll?.(now); session.frame(now); },
    updates(n: number) { for (let i = 0; i < n; i++) this.frame(UPDATE_MS); },
    release() { session.dispose(); router.dispose(); },
  };
}
