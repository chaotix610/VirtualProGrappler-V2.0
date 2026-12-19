/**
 * Remaining-ground-moves packet engine probe (read-only; never edits src/, tests/ or data/).
 *
 *   GM_ENUM=<work>/enum.json GM_OUT=<work>/probe.json [GM_CONTRACT=<work>/proposed.json] \
 *     npx vitest run --config docs/animations/ground-moves-remaining-packet/scripts/vitest.probe.config.mts
 *
 * Plays the real StrikePreview / Mat / PairedMoves code and records:
 *   editor        the Character Creator candidates of every ground slot (155-158, 236-255) and the slots the
 *                 standing families that share a population continuation can be assigned to;
 *   gaps          clipGap, catalog path, actorPath and placement status of every file in the population's moves;
 *   reach         which of the 64 reference and 23 playable movesets own each move, and which reversal variants of
 *                 standing moves reach a population continuation (any defender style 0..5);
 *   plays         every ground opener of the population, played by a Character Creator wrestler (donor Steve Austin,
 *                 one slot override) from the 12168 kneel against The Rock, plus the three Singles owners and the
 *                 standing reversal-variant edges; at every state or clip change both members' joint steps (cm);
 *   certificates  the 529 directed Singles CPU certificates (hash and ground opener count) and the CPU certificate of
 *                 every Character Creator moveset above.
 * With GM_CONTRACT the same code runs with the spec's edits applied in memory (contract.mts).
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { eligibleMastersForSlot, isEligibleMasterForSlot } from "@/data/characters/movesetEditor";
import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { groundGrappleClips } from "@/data/combat/groundGrappleClips";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { ringGeometry } from "@/data/combat/movement";
import { SINGLES_INVENTORY, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { slotDefinitions } from "@/data/combat/slots";
import { loadStrikeClips, strikeClipFiles } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { ResolvedMoveset } from "@/data/combat/types";
import { resolveCreatedWrestlerMoveset } from "@/data/save/wrestlers";
import { availableAttack } from "@/game/combat/attackSelection";
import type { Vec3 } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { reversalVariantOffset } from "@/game/combat/reversalRules";
import type { CombatSpirit } from "@/game/combat/spirit";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad } from "@/game/VirtualController";
import { buildHostCapabilityCertificate } from "@/ui/combat/matchBootstrap";
import { StrikePreview } from "@/ui/combat/strikePreview";

interface Unit { master: number; name: string; files: [number, number]; kind: string; slot: number; class: string | null;
  continuation_master: number | null; continuation_files: [number, number] | null; playable_owners: [string, number][] }
interface Shared { parent_master: number; parent_files: [number, number]; family_base: number; continuation_files: [number, number] }
const ENUM = JSON.parse(readFileSync(process.env.GM_ENUM!, "utf8")) as { units: Unit[]; shared_continuation_parents: Shared[] };
const bytes = async (path: string) => {
  const b = await readFile(new URL(`../../../../${path}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const range = (a: number, b: number, by = 1) => Array.from({ length: Math.floor((b - a) / by) + 1 }, (_, i) => a + i * by);
const r = (v: number) => Math.round(v * 100) / 100;
const GROUND_SLOTS = [155, 156, 157, 158, ...range(236, 255)];
// REVERSALS §4.2: tables whose reversible base swaps into a derived variant (continuation-seams probe).
const SWAP_BASES = [...range(5, 60, 5), 108, 113, 118, 123, 130, 132, 134, 136, 159];
const STORED = [...slotDefinitions.values()].filter(s => s.fill === "stored").map(s => s.slot);
const record = new Map(SINGLES_INVENTORY.map(e => [e.id, singlesRosterRecord(e.id)]));
const the = (id: string) => record.get(id) ?? combatCatalog.wrestlers.find(w => w.profile.id === id)!;
const DONOR = "steve-austin";
const custom = (overrides: Record<string, number>) => ({
  ...the(DONOR), id: `custom-${Object.entries(overrides).map(([s, m]) => `${s}-${m}`).join("-")}`,
  moveset: resolveCreatedWrestlerMoveset({ donorId: DONOR, slotOverrides: overrides }) as ResolvedMoveset,
});
let clips: StrikeClipLibrary, radii: readonly number[];
const out: Record<string, unknown> = { contract: Boolean(process.env.GM_CONTRACT) };

beforeAll(async () => {
  const cast = [...record.values()].map(w => w.moveset);
  [clips, radii] = await Promise.all([loadStrikeClips(cast, combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes)]);
});
afterAll(async () => { if (process.env.GM_OUT) await writeFile(process.env.GM_OUT, JSON.stringify(out, null, 1)); });

const placement = (file: number) => {
  const p = combatCatalog.clip(file).placement;
  if (!p) throw new Error(`File ${file} lacks paired placement`);
  return p;
};
const step = (a: readonly Vec3[], b: readonly Vec3[]) => {
  const d = a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y, p.z - b[i].z));
  return { mean: r(d.reduce((s, v) => s + v, 0) / d.length), max: r(Math.max(...d)), pelvis: r(Math.hypot(a[0].x - b[0].x, a[0].z - b[0].z)) };
};
const clearance = (pose: readonly Vec3[]) => Math.min(...ringGeometry.walls.map(wall => Math.min(...pose.map(j =>
  (j.x - wall.a.x) * wall.normal.x + (j.z - wall.a.z) * wall.normal.z))));

function host(members: readonly { profile: unknown; moveset: unknown }[], load = clips.load) {
  const preview = new StrikePreview(clips, () => radii, placement, load, { directed: true, refereeCount: () => 0 });
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = members.map(() => new VirtualPad());
  const players = members.map((w, i) => match.addWrestler({ source: pads[i], profile: w.profile as never, moveset: w.moveset as never, state: 1,
    regions: preview.regions, body: { position: { x: 0, y: 90, z: i * 66 }, yaw: i * 180, speed: 2, movementStyle: 0 } }));
  preview.motion.initializeFocus(match);
  return { preview, match, pads, players };
}

/** Play until `until` (or the preview stops), logging every state/clip change and the first two loop wraps. */
async function play(h: ReturnType<typeof host>, limit: number, until: (u: number) => boolean) {
  const { preview, match, players } = h, log: unknown[] = [];
  const look = () => ({ pose: players.map(w => w.body!.pose), st: players.map(w => w.state), fl: players.map(w => w.body!.animation!.clip.file),
    yaw: players.map(w => w.body!.yaw), fr: players.map(w => w.body!.animation!.frame) });
  let was = look(), wraps = 0, far = 0, minClear = Infinity, maxStep = [0, 0];
  for (let u = 0; u < limit; u++) {
    for (let spin = 0; preview.loadingMove && spin < 2000; spin++) await new Promise(resolve => setTimeout(resolve, 1));
    match.update();
    const now = look();
    const changed = now.fl.some((f, i) => f !== was.fl[i]) || now.st.some((v, i) => v !== was.st[i]);
    const looped = !changed && now.st[0] >= 68 && now.st[0] <= 75 && players[0].frame === 0 && wraps++ < 2;
    const steps = now.pose.map((p, i) => step(was.pose[i], p));
    if (!changed) steps.forEach((s, i) => { maxStep[i] = Math.max(maxStep[i], s.max); });
    if (changed || looped || preview.handoff !== null) {
      log.push({ u, event: changed ? "change" : looped ? "wrap" : "stop", from: [was.st, was.fl, was.fr], to: [now.st, now.fl, now.fr],
        step: steps, turn: now.yaw.map((v, i) => r(v - was.yaw[i])) });
    }
    far = Math.max(far, ...now.pose.flat().map(p => Math.max(Math.abs(p.x), Math.abs(p.z))));
    minClear = Math.min(minClear, ...now.pose.map(clearance));
    was = now;
    if (preview.handoff !== null || until(u)) break;
  }
  return { log, reason: preview.handoffReason, far_cm: r(far), min_rope_clearance_cm: r(minClear), max_inplay_joint_step_cm: maxStep.map(r) };
}

// Lying end code of each class's receiver (46 face up, 47 face down, 44 sitting, 45 all fours) and the attacker's side.
const GROUND: Record<number, readonly [code: number, z: number]> = {
  236: [46, -70], 238: [47, 70], 240: [46, 70], 242: [47, -70], 244: [44, -70], 246: [45, 70], 248: [44, 70], 250: [45, -70] };
function kneel(h: ReturnType<typeof host>, base: number) {
  const [a, b] = h.players, [code, z] = GROUND[base];
  Object.assign(a.body!.position, { x: 0, y: 90, z });
  a.body!.yaw = z < 0 ? 0 : 180;
  Object.assign(b.body!.position, { x: 0, y: 90, z: 0 });
  b.body!.yaw = 0;
  b.setEndPosture(code);
  h.match.setState(b, 49);
  h.preview.timers.extendGetUp(b, 4000);
  return h.preview.mat.requestGroundGrapple(a, b, h.match);
}
const free = (w: Wrestler) => w.engagement === null && w.state < 60;
const baseOf = (slot: number) => slot >= 236 ? slot : 236 + 2 * (slot - 155);

it("lists the Character Creator candidates and the gaps", () => {
  out.editor = Object.fromEntries(GROUND_SLOTS.map(s => [s, eligibleMastersForSlot(s).map(m => m.masterId)]));
  const families = [...new Set([...ENUM.shared_continuation_parents.map(s => s.family_base), ...ENUM.units.map(u => u.master)])];
  out.editor_family_slots = Object.fromEntries(families.map(f => [f, STORED.filter(s => isEligibleMasterForSlot(s, f))]));
  const files = new Set<number>();
  for (const u of ENUM.units) [...u.files, ...(u.continuation_files ?? [])].forEach(f => files.add(f));
  for (const s of ENUM.shared_continuation_parents) [...s.parent_files, ...s.continuation_files].forEach(f => files.add(f));
  out.gaps = [...files].sort((x, y) => x - y).map(f => {
    const gap = clipGap(f);
    if (gap) return { file: f, gap };
    const d = clipDefinition(f);
    return { file: f, gap: null, path: d.path, actorPath: d.actorPath ?? null, status: d.placement?.status ?? null,
      endCode: d.endCode, endTurn: d.endTurn, length: d.length, locationCode: d.locationCode ?? null };
  });
});

it("finds every owner and reversal variant that reaches the population", () => {
  const masters = new Set(ENUM.units.flatMap(u => [u.master, ...(u.continuation_master ? [u.continuation_master] : [])]));
  const variantParents = new Set(ENUM.shared_continuation_parents.map(s => s.parent_master));
  const wrestlers = [...combatCatalog.wrestlers.map(w => ["reference", w.profile.id, w.moveset] as const),
    ...[...record.values()].map(w => ["playable", w.id, w.moveset] as const)];
  const styles = [0, 1, 2, 3, 4, 5];
  const owned: unknown[] = [], variants: unknown[] = [];
  const scan = (kind: string, id: string, moveset: ResolvedMoveset) => {
    for (const [slot, entry] of moveset.slots) if (entry && masters.has(entry.master)) owned.push({ kind, id, slot, master: entry.master, filledBy: entry.filledBy });
    for (const slot of SWAP_BASES) {
      const move = availableAttack(moveset, slot, combatCatalog);
      if (!move?.record.reversible) continue;
      for (const style of styles) {
        const derived = slot + 1 + reversalVariantOffset(slot, move.record.id, style, combatCatalog.reversalVariants);
        const dm = moveset.slots.get(derived)?.master;
        if (dm !== undefined && variantParents.has(dm)) {
          let ending: string;
          try {
            const att = availableAttack(moveset, derived, combatCatalog)!;
            const e = attackEnding(moveset, att, clipDefinition(att.master.actorFile).endCode, clipDefinition(att.master.receiverFile).endCode, combatCatalog);
            ending = e.kind === "hold" || e.kind === "pin" ? `${e.kind}:${e.continuation?.master.actorFile ?? "cover"}` : e.kind;
          } catch (error) { ending = error instanceof ContinuationResolutionError ? `ContinuationResolutionError: ${error.message}` : String(error); }
          variants.push({ kind, id, slot, base: move.master.id, style, derived, master: dm, ending });
        }
      }
    }
  };
  for (const [kind, id, moveset] of wrestlers) scan(kind, id, moveset);
  // Character Creator: each family base alone in every swap-base slot it may take.
  const families = [...new Set(ENUM.shared_continuation_parents.map(s => s.family_base))];
  for (const f of families) for (const slot of SWAP_BASES) if (isEligibleMasterForSlot(slot, f)) scan("custom", `custom-${slot}-${f}`, custom({ [slot]: f }).moveset);
  const playableStyles = [...new Set([...record.values()].map(w => w.profile.parameters[1] ?? 0))].sort();
  out.reach = { owned, variants, playable_styles: playableStyles };
});

interface PlayCase { key: string; owner: string; slot: number; special: boolean; unit: number; moveset: ResolvedMoveset; actor: { profile: unknown; moveset: unknown } }
function cases(): PlayCase[] {
  const list: PlayCase[] = [];
  for (const u of ENUM.units) {
    if (u.slot > 250) continue;  // 252-255: no selector in the match code
    const slot = [u.slot, ...GROUND_SLOTS].find(s => s <= 250 && isEligibleMasterForSlot(s, u.master));
    if (slot === undefined) continue;
    const actor = custom({ [slot]: u.master });
    list.push({ key: `custom:${slot}:${u.master}`, owner: actor.id, slot, special: slot < 236, unit: u.master, moveset: actor.moveset, actor });
    for (const [id, s] of u.playable_owners) {
      if (s > 250) continue;
      const w = the(id);
      list.push({ key: `owner:${id}:${s}:${u.master}`, owner: id, slot: s, special: s < 236, unit: u.master, moveset: w.moveset as ResolvedMoveset, actor: w });
    }
  }
  return list;
}

it("plays every population ground opener for a Character Creator wrestler and its Singles owners", async () => {
  const rows: unknown[] = [];
  for (const k of cases()) {
    const fetched: number[] = [];
    const load = async (files: readonly number[]) => { fetched.push(...files); await clips.load(files); };
    const h = host([k.actor, the("the-rock")], load as typeof clips.load), [a, b] = h.players;
    if (k.special) (h.preview as unknown as { spirit: CombatSpirit }).spirit.startSpecial(a, true);
    const started = kneel(h, baseOf(k.slot));
    const attack = availableAttack(k.moveset, k.slot, combatCatalog)!;
    const loader = { human: groundGrappleClips(k.moveset, attack, combatCatalog), cpu: groundGrappleClips(k.moveset, attack, combatCatalog, { cpu: true }) };
    const res = await play(h, 1500, u => u > 12 && free(a) && free(b));
    rows.push({ ...k, moveset: undefined, actor: undefined, started, loader, fetched: [...new Set(fetched)].sort(), end: [a.state, b.state],
      end_files: [a.body!.animation!.clip.file, b.body!.animation!.clip.file], ...res });
  }
  out.plays = rows;
  expect(rows.length).toBeGreaterThan(36);
});

it("plays the standing reversal variants that continue into a population hold", async () => {
  const rows: unknown[] = [], seen = new Set<string>();
  const reach = out.reach as { variants: { kind: string; id: string; slot: number; base: number; derived: number; master: number; ending: string }[] };
  for (const v of reach.variants) {
    const key = `${v.master}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const actor = v.kind === "custom" ? custom({ [v.slot]: v.base }) : the(v.id);
    const moveset = actor.moveset as ResolvedMoveset;
    const attack = availableAttack(moveset, v.derived, combatCatalog)!;
    await clips.load([attack.master.actorFile, attack.master.receiverFile, 15739, 15740]);
    const h = host([actor, the("the-rock")]), [a, b] = h.players;
    h.preview.combat.counters.moves.start(a, v.derived, a, b, h.match, 85, 86, undefined, "move");
    rows.push({ ...v, files: [attack.master.actorFile, attack.master.receiverFile], ...await play(h, 900, () => a.state < 60 && a.state !== 1) });
  }
  out.variant_plays = rows;
});

it("hashes the 529 Singles CPU certificates and certifies every Character Creator case", () => {
  const ids = [...record.keys()], files = new Map(ids.map(id => [id, strikeClipFiles([record.get(id)!.moveset], combatCatalog)]));
  const hash = createHash("sha256"), ground: Record<string, number[]> = {};
  let total = 0;
  const opts = { directed: true, pinSupported: true, pinHoldReleaseSupported: true, submissionCrawlSupported: true };
  for (const actor of ids) for (const opponent of ids) {
    const loaded = new Set([...files.get(actor)!, ...files.get(opponent)!]);
    const get = (file: number) => { if (!loaded.has(file)) throw new Error(`Animation file ${file} is not in this pair's startup union`); return clips.get(file); };
    const certificate = buildHostCapabilityCertificate(record.get(actor)!, [record.get(opponent)!], { clips: { get }, ...opts });
    ground[actor] = certificate.groundOpeners.map(o => o.slot).sort((x, y) => x - y);
    total += certificate.groundOpeners.length;
    hash.update(`${actor}>${opponent}:${JSON.stringify(certificate, (_, v) => v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)}\n`);
  }
  const custom: unknown[] = [];
  for (const k of cases()) {
    const rock = the("the-rock") as never;
    const certificate = buildHostCapabilityCertificate({ ...(k.actor as object), id: k.owner } as never, [rock], { clips: { get: (f: number) => clips.get(f) }, ...opts });
    custom.push({ key: k.key, slot: k.slot, base: baseOf(k.slot), ground: certificate.groundOpeners.map(o => o.slot).sort((x, y) => x - y),
      certified: certificate.groundOpeners.some(o => o.slot === baseOf(k.slot)) });
  }
  const startup = [...new Set([...files.values()].flat())].sort((x, y) => x - y);
  const population = new Set(ENUM.units.flatMap(u => [...u.files, ...(u.continuation_files ?? [])]));
  out.certificates = { pairs: ids.length ** 2, sha256: hash.digest("hex"), ground_openers_total: total, ground, custom,
    startup_files: startup.length, population_files_at_startup: startup.filter(f => population.has(f)) };
});
