import { readdir, readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { strikeClipFiles } from "@/data/combat/strikeClips";
import { availableAttack } from "@/game/combat/attackSelection";
import { UNCONNECTED_PAD } from "@/game/combat/input/inputWords";
import { createMatch } from "@/ui/combat/matchBootstrap";
import { developmentRefereeCount } from "@/ui/combat/matchDevSession";
import { participantLabel, readGameplay } from "@/ui/combat/matchDevSnapshots";
import { StrikePreview } from "@/ui/combat/strikePreview";
import { loadFixture } from "./matchDevHarness";

let loaded: Awaited<ReturnType<typeof loadFixture>>;
beforeAll(async () => { loaded = await loadFixture(); }, 30_000);

it("uses the same 79 leaves and clip selection as the preview with separate mutable matches", () => {
  const { fixture, prepared } = loaded;
  const rows = fixture.participants.map(row => ({ ...row, source: UNCONNECTED_PAD }));
  const first = createMatch(prepared, rows, 42n);
  const second = createMatch(prepared, rows, 42n);
  expect(readGameplay(first)).toEqual(readGameplay(second));
  expect(first.runtime).not.toBe(second.runtime);
  expect(first.match.wrestlers[0].body!.pose).not.toBe(second.match.wrestlers[0].body!.pose);
  expect(first.match.wrestlers.map(w => w.body?.focus?.index)).toEqual([1, 0]);
  expect(first.match.wrestlers.map(w => w.body?.position)).toEqual([{ x: -110, y: 90, z: 0 }, { x: 110, y: 90, z: 0 }]);
  first.match.update();
  expect(second.match.tick).toBe(0);
  expect(Object.isFrozen(prepared.radii)).toBe(true);

  const sandbox = new StrikePreview(prepared.clips, prepared.radii, prepared.placement, prepared.clips.load);
  const registered = (run: StrikePreview) => Array.from({ length: 211 }, (_, id) => {
    try { return run.motion.states.get(id).name; }
    catch { return ""; }
  });
  expect(registered(first.runtime)).toEqual(registered(sandbox));
  expect(registered(sandbox).filter(Boolean)).toHaveLength(79);
  expect(sandbox.sandboxRefereeCount).toBeNull();
  const referenceRows = combatCatalog.wrestlers.slice(0, 4);
  const four = createMatch(prepared, referenceRows.map((row, index) => ({
    ...row, source: UNCONNECTED_PAD, setup: { ...rows[index % 2].setup,
      position: { x: index % 2 ? 110 : -110, y: 90, z: index < 2 ? 110 : -110 }, yaw: 0 },
  })), 42n);
  expect(four.match.wrestlers.map(w => w.profile)).toEqual(referenceRows.map(row => row.profile));
  expect(fixture.startupClipFiles).toEqual(strikeClipFiles(rows.map(row => row.moveset), combatCatalog));
  expect(fixture.startupClipFiles).toHaveLength(367);
  expect(strikeClipFiles(referenceRows.map(row => row.moveset), combatCatalog)).toHaveLength(412);
});

it("prefers a trimmed authored display name and falls back to the short name", () => {
  const { profile } = loaded.fixture.participants[0];
  expect(participantLabel({ ...profile, displayName: "  Stone Cold  " })).toBe("Stone Cold");
  expect(participantLabel({ ...profile, displayName: " " })).toBe("AUSTIN");
  expect(participantLabel({ ...profile, displayName: undefined })).toBe("AUSTIN");
});

it.each([[29, 0], [30, 1], [59, 1], [60, 2], [89, 2], [90, 3]])(
  "uses the development count at eligible pin-hold update %i",
  (ordinal, count) => expect(developmentRefereeCount(ordinal)).toBe(count),
);

it("emits one confirmed strike with its fresh-cut annotation after the reaction commits damage", () => {
  const { fixture, prepared } = loaded;
  const effect = vi.fn();
  const { match, runtime } = createMatch(prepared, fixture.participants.map(row => ({ ...row, source: UNCONNECTED_PAD })), 42n,
    { onEffect: effect });
  const [actor, target] = match.wrestlers;
  const move = availableAttack(actor.moveset!, 174, combatCatalog)!;
  runtime.combat.reactions.receive(actor, target, 0, move.record, false, match, 0, move.slot);
  vi.spyOn(match.rng, "roll").mockReturnValueOnce(false).mockReturnValueOnce(true);
  match.update();
  expect(runtime.strikeEffects).toBe(1);
  expect(runtime.freshCuts).toBe(1);
  expect(effect).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    kind: "strike", tick: 0, actor: 0, target: 1, owner: 0, slot: 174, freshCut: true, healthDelta: expect.any(Number),
  }));
  expect(runtime.condition.snapshot(target).bleeding).toBe(true);
});

it("keeps the grapple resource inventory audit-only", async () => {
  const root = new URL("../../src/", import.meta.url);
  const files = await readdir(root, { recursive: true });
  const source = files.filter(path => /\.(?:ts|vue)$/.test(path) && path !== "data/combat/grappleResources.ts");
  const uses = await Promise.all(source.map(async path => /grappleResources/.test(await readFile(new URL(path, root), "utf8")) ? path : null));
  expect(uses.filter(Boolean)).toEqual([]);
});
