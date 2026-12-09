// Run from the repository root: node docs/combat/package-k-audit/inventory.mjs [--summary]
// Read-only. Vite's transient cache goes under the OS temporary directory.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const cacheDir = mkdtempSync(join(tmpdir(), "vpg-package-k-"));
const read = path => readFileSync(join(root, path), "utf8");
const json = path => JSON.parse(read(path));
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, index) => first + index);
const frontSlots = range(108, 128);
const backSlots = range(130, 139);
const slots = [...frontSlots, ...backSlots];
const sandboxIds = ["the-rock", "steve-austin", "undertaker", "kane"];
const cornerBaseSlots = [108, 113, 118, 123, 128, 130, 132, 134, 136, 138];
const numberList = values => [...new Set(values)].sort((a, b) => a - b);
const groups = (rows, key) => Map.groupBy(rows, key);
const counts = (rows, key) => Object.fromEntries([...groups(rows, key)].map(([label, group]) => [label, group.length]));
const md = values => `| ${values.join(" | ")} |`;
function table(headings, rows) {
  console.log(`${[md(headings), md(headings.map(() => "---")), ...rows.map(md)].join("\n")}\n`);
}

function readGlbExtras(path) {
  const bytes = readFileSync(path);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.toString("ascii", 16, 20), "JSON");
  const glb = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  const file = glb.asset.extras?.animation_file;
  const action = glb.animations?.[0];
  if (file !== undefined) assert.equal(action?.extras?.file, file, path);
  return { path: relative(root, path), file, action: action?.extras };
}

let server;
try {
  server = await createServer({ root, cacheDir, optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null, ws: false } });
  const { combatCatalog } = await server.ssrLoadModule("/src/data/combat/catalog.ts");
  const { numericClip } = await server.ssrLoadModule("/src/data/combat/clips.ts");
  const { jointNames } = await server.ssrLoadModule("/src/data/combat/skeleton.ts");
  const { SINGLES_INVENTORY, singlesRosterRecord } = await server.ssrLoadModule("/src/data/combat/singlesRoster.ts");
  const { packageIGrappleResourceAudit } = await server.ssrLoadModule("/src/data/combat/grappleResources.ts");
  const { availableAttack } = await server.ssrLoadModule("/src/game/combat/attackSelection.ts");
  const { attackEnding } = await server.ssrLoadModule("/src/game/combat/moveEndings.ts");
  const { researchCsv } = await server.ssrLoadModule("/src/data/combat/researchCsv.ts");
  const { endState } = await server.ssrLoadModule("/src/game/combat/reactionRules.ts");
  const csv = name => researchCsv(read(`data/reference/no-mercy/nm-${name}.csv`));
  const reference = json("data/reference/no-mercy/_all-wrestlers.json").wrestlers;
  const referenceRows = new Map(csv("resolved-movesets").map(row => [`${row.wrestler_id}:${row.slot}`, row]));
  const engineRows = new Map(csv("engine-animations").map(row => [Number(row.anim_id), row]));
  const catalogClips = json("data/animations/animations.json").animations;
  const catalogPaths = new Set(catalogClips.map(clip => `assets/animations/${clip.path}`));
  const explicitIds = new Map(json("data/animations/animation-file-map.json").animations.map(entry => [entry.file, entry.clipId]));
  const category = json("docs/animations/back-corner-counter-packet/analysis.json").category_alignment;
  const surveyed = new Map([...category["turnbuckle front"].pairs, ...category["turnbuckle back"].pairs]
    .map(pair => [pair.target_id, pair.elevated]));
  const singlesIds = SINGLES_INVENTORY.map(entry => entry.id);
  const roster = [...new Set([...sandboxIds, ...singlesIds])].map(id => {
    const singles = singlesIds.includes(id);
    const row = singles ? singlesRosterRecord(id) : combatCatalog.wrestlers.find(wrestler => wrestler.profile.id === id);
    return { id, singles, sandbox: sandboxIds.includes(id), profile: row.profile, moveset: row.moveset,
      source: row.movesetSource ?? id };
  });
  assert.equal(roster.length, 26);
  const audit = packageIGrappleResourceAudit(roster.map(wrestler => wrestler.moveset), combatCatalog);
  const rawRows = new Map(audit.map(row => [`${row.moveset}:${row.slot}`, row]));
  const inventory = [];
  const continuations = [];
  const pairRows = new Map();
  const timing = file => {
    const row = combatCatalog.timings.get(file);
    assert.ok(row, `Missing move CSV timing ${file}`);
    return [row.length, row.endCode, row.endTurn, row.locationCode, row.rawBytes[16], row.rawBytes[9], row.rawBytes[0]];
  };
  function describe(attack, role) {
    const { id, actorFile, receiverFile } = attack.master;
    if (pairRows.has(id)) return pairRows.get(id);
    const actor = combatCatalog.clip(actorFile), receiver = combatCatalog.clip(receiverFile);
    for (const clip of [actor, receiver]) {
      assert.ok(existsSync(join(root, clip.path)), clip.path);
      assert.equal(clip.timingSource, "move-csv", clip.path);
    }
    let level = role === "continuation" ? "continuation" : surveyed.get(receiver.id) ? "elevated" :
      surveyed.has(receiver.id) ? "mat" : "unsurveyed";
    if (role?.includes("reversal") && (level === "elevated" || receiverFile === 15705)) level = "elevated swap";
    const pair = { id, record: attack.record.id, name: attack.record.name, flags: attack.record.flags.toString(16).toUpperCase().padStart(8, "0"),
      actorFile, receiverFile, actor, receiver, level, timing: [timing(actorFile), timing(receiverFile)] };
    pairRows.set(id, pair);
    return pair;
  }
  for (const [index, wrestler] of roster.entries()) {
    const source = reference.find(row => row.id === wrestler.source);
    for (const slot of slots) {
      const entry = wrestler.moveset.slots.get(slot);
      const raw = referenceRows.get(`${source.rosterIndex}:${slot}`);
      assert.equal(entry?.master, raw ? Number(raw.master_id) : undefined, `${wrestler.id}:${slot}`);
      assert.equal(entry?.record, raw ? Number(raw.damage_record) : undefined, `${wrestler.id}:${slot}`);
      const resource = rawRows.get(`${index}:${slot}`);
      const attack = availableAttack(wrestler.moveset, slot, combatCatalog);
      const pair = attack ? describe(attack, resource?.role) : null;
      const ending = attack ? attackEnding(wrestler.moveset, attack, pair.actor.endCode, pair.receiver.endCode, combatCatalog) : null;
      const row = { wrestler, slot, entry, resource, attack, pair, ending };
      inventory.push(row);
      const allocated = entry?.continuationSlot;
      if (allocated == null && ending?.kind !== "pin") continue;
      const continuation = allocated == null ? null : availableAttack(wrestler.moveset, allocated, combatCatalog);
      continuations.push({ ...row, allocated, continuation: continuation ? describe(continuation, "continuation") : null });
    }
  }

  const sharedFiles = [11913, 11914, 11915, 11916, 11917, 11918, 11919, 11920, 11981, 11982, 11983, 11984,
    11991, 11992, 11993, 11994, 12099, 12100, 12101, 12102, 11839];
  const glbs = new Map();
  for (const folder of ["unidentified", "shared/irish-whip", "shared/grappling", "shared/turnbuckle"]) {
    const base = join(root, "assets/animations", folder);
    for (const file of readdirSync(base, { recursive: true }).filter(file => file.endsWith(".glb"))) {
      const row = readGlbExtras(join(base, file));
      if (!sharedFiles.includes(row.file)) continue;
      glbs.set(row.file, [...(glbs.get(row.file) ?? []), row]);
    }
  }

  const classifications = row => row.pair ? row.pair.receiver.placement?.status ?? "missing" : row.entry ? "sentinel" : "empty";
  const pairKey = pair => `${pair.actorFile}/${pair.receiverFile}/${pair.record}`;
  const uniquePairs = [...groups([...pairRows.values()], pairKey).values()];
  const summary = subset => ({ profiles: new Set(subset.map(row => row.wrestler.id)).size, cells: subset.length,
    placements: counts(subset, classifications), ending: counts(subset.filter(row => row.ending), row => row.ending.kind),
    levels: counts(subset.filter(row => row.pair), row => row.pair.level),
    missingFiles: numberList(subset.filter(row => classifications(row) === "missing").map(row => row.pair.receiverFile)),
    masters: new Set(subset.filter(row => row.pair).map(row => row.pair.id)).size,
    pairs: new Set(subset.filter(row => row.pair).map(row => pairKey(row.pair))).size });
  const selectors = inventory.filter(row => row.pair && cornerBaseSlots.includes(row.slot));
  const selectedSlots = row => (row.resource?.variants ?? []).map(slot => {
    const selected = availableAttack(row.wrestler.moveset, slot, combatCatalog);
    return `${slot} / ${selected?.master.actorFile ?? "sentinel"}`;
  });
  const selectorGroups = groups(selectors, row => `${row.slot}:${row.pair.id}:${selectedSlots(row).join(";")}`);
  const displayEnd = end => !end ? "—" : end.kind === "release" ? `${end.actorState}/${end.receiverState}` :
    end.kind === "hold" || end.kind === "pin" ? `${end.kind} ${end.actorState}/${end.receiverState}` : `${end.kind} ${end.slot ?? "81/82"}`;
  const rounded = value => Number(value.toFixed(6));

  function pelvisSamples(file) {
    const def = combatCatalog.animationFiles.has(file) ? combatCatalog.clip(file) : null;
    const glb = (glbs.get(file) ?? [])[0];
    const playedHalfFrames = def?.playedHalfFrames ?? glb.action.played_half_frames;
    const bytes = readFileSync(join(root, def?.path ?? glb.path));
    const clip = numericClip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      def ?? { file, id: basename(glb.path, ".glb"), playedHalfFrames, length: playedHalfFrames }, jointNames);
    return [file, ...[0, Math.min(playedHalfFrames, clip.length - 1), playedHalfFrames].map(frame => {
      const { x, y, z } = clip.frames[frame][0];
      return [frame, ...[x, y, z].map(value => Number(value.toFixed(2)))];
    })];
  }

  if (process.argv.includes("--summary")) {
    console.log(JSON.stringify({ combined: summary(inventory), singles: summary(inventory.filter(row => row.wrestler.singles)),
      sandbox: summary(inventory.filter(row => row.wrestler.sandbox)),
      singlesOnly: summary(inventory.filter(row => !row.wrestler.sandbox)),
      continuations: counts(continuations, row => `${row.ending?.kind ?? "sentinel"}:${row.continuation ? row.continuation.receiver.placement?.status ?? "missing" : "empty"}`),
      uniqueContinuationPairs: new Set(continuations.flatMap(row => row.continuation ? [pairKey(row.continuation)] : [])).size,
      combinedPairsAndContinuations: uniquePairs.length,
      styles: counts(roster, row => row.profile.parameters[1]),
      missing: uniquePairs.map(([pair]) => pair).filter(pair => !pair.receiver.placement).map(pair =>
        [pair.actorFile, pair.receiverFile, pair.name, pair.level, ...pair.timing, pair.flags]),
      shared: sharedFiles.map(file => ({ file, identity: combatCatalog.animationFiles.get(file),
        explicit: explicitIds.has(file), moveCsv: combatCatalog.timings.has(file), engineCsv: engineRows.has(file),
        glbs: (glbs.get(file) ?? []).map(row => [row.path, catalogPaths.has(row.path), row.action]) })),
      sentinel: inventory.filter(row => row.entry && !row.pair).map(row => [row.wrestler.id, row.slot, row.entry.master, row.entry.continuationSlot]),
      back139: counts(inventory.filter(row => row.slot === 139), row => row.pair?.actorFile ?? "empty"),
      empty: inventory.filter(row => !row.entry).map(row => [row.wrestler.id, row.slot]),
      sentinelSelected: selectors.flatMap(row => row.resource?.variants?.some(slot => !availableAttack(row.wrestler.moveset, slot, combatCatalog)) ? [[row.wrestler.id, row.slot]] : []),
      specialMat: inventory.filter(row => [128, 138].includes(row.slot) && row.pair?.level === "mat").map(row => [row.wrestler.id, row.slot, row.pair.actorFile]),
      activeElevated: summary(inventory.filter(row => row.slot !== 139 && row.pair?.level.startsWith("elevated"))),
      missingContinuationUses: counts(continuations.filter(row => row.continuation && !row.continuation.receiver.placement), row => row.continuation.receiverFile),
      unusual: inventory.filter(row => row.pair?.level === "unsurveyed").map(row => [row.wrestler.id, row.slot, row.pair.name]),
      locations4and5: uniquePairs.flatMap(([pair]) => pair.timing.some(row => [4, 5].includes(row[3])) ? [[pair.actorFile, pair.receiverFile, ...pair.timing]] : []),
      timingMarkers: counts(uniquePairs.flatMap(([pair]) => pair.timing), row => row[4] === 0 ? "zero t16" : "nonzero t16"),
      flags: counts(uniquePairs.filter(([pair]) => pair.level !== "continuation"), ([pair]) => `${pair.level}:${Boolean(parseInt(pair.flags, 16) & 0x100000)}`),
      pelvisSamples: [11839, 11991, 11992, 11993, 11994, 12099, 12100, 12101, 12102, 12092,
        15602, 15616, 15704, 15718].map(pelvisSamples),
    }, null, 2));
  } else {
    console.log("## Appendix A. Exact roster slot assignments\n");
    console.log("Cells are actor/receiver animation file numbers. Appendix B gives master and record, linked GLB paths, timing and placement. `S` followed by a master ID means sentinel `13090/13091`. `—` is empty. Slot `139` is inventoried despite its `not_played` trigger. Austin appears once and belongs to both modes. AKI Man uses Austin’s moveset with his own profile. IDs below are the profile keys used by the audit.\n");
    const formatCell = row => row.pair ? `${row.pair.actorFile}/${row.pair.receiverFile}` : row.entry ? `S${row.entry.master}` : "—";
    for (const sandbox of [true, false]) {
      const wrestlers = roster.filter(row => row.sandbox === sandbox);
      for (const slice of [frontSlots.slice(0, 10), frontSlots.slice(10), backSlots]) {
        console.log(`### ${sandbox ? "Sandbox four" : "Singles-only 22"}, slots ${slice[0]}–${slice.at(-1)}\n`);
        table(["Profile", "Style", ...slice], wrestlers.map(row => [row.id, row.profile.parameters[1],
          ...slice.map(slot => formatCell(inventory.find(entry => entry.slot === slot && entry.wrestler === row)))]));
      }
    }

    console.log("## Appendix B. Files, timing, placement and exits\n");
    console.log("Each timing tuple is `length/endCode/endTurn°/t0 low/t16/raw t9/raw t0 hex`, in that order. The flags belong to the master’s damage record and apply to the pair. Placement is the receiver’s catalog status plus `[x,y,z]` in metres and yaw in degrees. `Mat` describes the Package I frame-0 classification, including reversal-only mat entries. `Elevated swap` marks derived reversal clips in the elevated family. Exits use current ending dispatch. The timing tuples retain each member’s own code even when the actor defaults to state `48`.\n");
    const link = clip => `[${basename(clip.path, ".glb")}](../../${clip.path})`;
    table(["Files", "Move / master / record", "Actor GLB", "Receiver GLB", "Level", "Actor timing", "Receiver timing", "Flags", "Placement", "Exit"],
      uniquePairs.sort(([a], [b]) => a.actorFile - b.actorFile).map(pairs => {
        const [pair] = pairs;
        const p = pair.receiver.placement;
        const placement = p ? `${p.status} [${[p.translation.x, p.translation.y, p.translation.z].map(unit => unit / 100).join(",")}] / ${p.yaw}°` : "**missing**";
        const exits = [...new Set(inventory.filter(row => row.pair && pairKey(row.pair) === pairKey(pair)).map(row => displayEnd(row.ending)))];
        return [`${pair.actorFile}/${pair.receiverFile}`, `${pair.name} / ${numberList(pairs.map(p => p.id)).join(", ")} / ${pair.record}`, link(pair.actor), link(pair.receiver), pair.level,
          ...pair.timing.map(row => [...row.slice(0, 6).map(rounded), `0x${row[6].toString(16).toUpperCase().padStart(2, "0")}`].join("/")),
          `\`0x${pair.flags}\``, placement,
          exits.join(", ") || `loop (clip codes map to ${pair.timing.map(row => endState(row[1])).join("/")})`];
      }));
    console.log("The sentinel has no joined move timing or GLB identity for either file. Flags are the raw record flags and never make these assignments playable.\n");
    table(["Sentinel master", "Record", "Flags", "Assignments"], [...groups(inventory.filter(row => row.entry && !row.pair), row => row.entry.master)]
      .sort(([a], [b]) => a - b).map(([master, rows]) => {
        const record = combatCatalog.records.get(rows[0].entry.record);
        return [master, record.id, `\`0x${record.flags.toString(16).toUpperCase().padStart(8, "0")}\``, rows.length];
      }));

    console.log("## Appendix C. Style selection and continuations\n");
    console.log("Style columns show `derived slot / actor file`. The receiver file and the selected record’s own ending are in Appendix B. The raw offsets are the six CSV values read from the chosen base record. Blank style columns mean no live swap (including Special!). Separate rows share a base only when their selected result differs.\n");
    table(["Base", "Actor file / record", "Raw offsets", "Raw / effective t9", ...range(0, 5).map(i => `Style ${i}`), "Owners"],
      [...selectorGroups.values()].sort(([a], [b]) => a.slot - b.slot || a.pair.actorFile - b.pair.actorFile).map(rows => {
        const r = rows[0], raw = combatCatalog.reversalVariants.get(r.pair.record)?.styles;
        const variants = selectedSlots(r);
        return [r.slot, `${r.pair.actorFile} / ${r.pair.record}`, raw?.join("/") ?? "—",
          `${r.pair.timing[0][5]} / ${r.resource?.swapFrame ?? "—"}`, ...(variants.length ? variants : Array(6).fill("—")),
          rows.map(row => row.wrestler.id).join(", ")];
      }));

    console.log("All parent-to-continuation allocations, including unavailable parents. Active continuations use the ending’s owner moveset. Files and placement are in Appendix B.\n");
    const continuationRows = continuations.map(row => [
      row.wrestler.id, row.slot, row.ending ? displayEnd(row.ending) : "unused sentinel", row.allocated ?? "—",
      row.continuation ? `${row.continuation.id} / ${row.continuation.record}` : "—",
      row.continuation ? `${row.continuation.actorFile}/${row.continuation.receiverFile}` : "—",
    ]);
    console.log([
      md(["Profile", "Parent", "Ending", "Allocated slot", "Continuation master / record", "Files"]),
      md(Array(6).fill("---")),
      ...continuationRows.map(md),
    ].join("\n"));
  }
} finally {
  await server?.close();
  rmSync(cacheDir, { recursive: true, force: true });
}
