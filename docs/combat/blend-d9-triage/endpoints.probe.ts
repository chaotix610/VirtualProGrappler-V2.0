import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import timingText from "#data/reference/no-mercy/nm-move-timing.csv?raw";
import engineText from "#data/reference/no-mercy/nm-engine-animations.csv?raw";
import { animationFileIds, clipDefinition, clipGap, sharedMatFiles } from "@/data/combat/animations";
import { numericClip } from "@/data/combat/clips";
import { combatCatalog as catalog } from "@/data/combat/catalog";
import { frontGrappleClips } from "@/data/combat/frontGrappleClips";
import { groundGrappleClips } from "@/data/combat/groundGrappleClips";
import { researchCsv } from "@/data/combat/researchCsv";
import { jointNames } from "@/data/combat/skeleton";
import { singlesRosterEntries, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { soloStrikeSlots, strikeCounterSlots, strikeClipFiles } from "@/data/combat/strikeClips";
import { multiplyQuaternion as product, type PoseQuaternion as Q } from "@/game/combat/animation";
import { availableAttack } from "@/game/combat/attackSelection";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { endPosture, ordinaryReactionFile } from "@/game/combat/reactionRules";
import { lockupMoveSlot } from "@/game/combat/grappleRules";
import { BUTTON } from "@/game/combat/input/buttons";

const yaw = (angle: number): Q => [0, Math.sin(angle * Math.PI / 360), 0, Math.cos(angle * Math.PI / 360)];
const dot = (a: Q, b: Q) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const wrap = (angle: number) => ((angle + 180) % 360 + 360) % 360 - 180;
const rounded = (x: number) => Number(x.toFixed(5));
function degrees(a: Q, b: Q) {
  return Math.acos(Math.min(1, Math.abs(dot(a,b)) / (Math.hypot(...a) * Math.hypot(...b)))) * 360 / Math.PI;
}
function compared(outgoing: Q, incoming: Q, turn: number) {
  const a = dot(outgoing, incoming), b = dot(outgoing, product(yaw(180), incoming));
  const heading = wrap(Math.atan2(b, a) * 360 / Math.PI);
  return {
    current: rounded(degrees(outgoing, product(yaw(turn), incoming))),
    zero: rounded(degrees(outgoing, incoming)),
    opposite: rounded(degrees(outgoing, product(yaw(-turn), incoming))),
    optimalYaw: rounded(heading),
    correction: rounded(wrap(heading - turn)),
    residual: rounded(degrees(outgoing, product(yaw(heading), incoming))),
  };
}
const lyingFile = (code: number) => code <= 43 ? 12877 + code - 20 : [12202,12227,12520,12521][code-44];
const samples = new Map<number, { frames: Q[]; clip: ReturnType<typeof clipDefinition> }>();
function load(file: number) {
  if (!samples.has(file)) {
    const clip = clipDefinition(file);
    const bytes = readFileSync(clip.path);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const decoded = numericClip(buffer, clip, jointNames);
    samples.set(file, {clip, frames: decoded.localChannels!.map(c => c.rotations[0])});
  }
  return samples.get(file)!;
}
function measure(file: number, code: number, clock: "full" | "paired" | "hold", turnApplied = true) {
  const to = lyingFile(code);
  const gap = clipGap(file) ?? clipGap(to);
  if (gap) return {file, code, to, clock, gap};
  const {clip, frames} = load(file);
  const target = load(to).frames[0];
  const frame = Math.min(clip.playedHalfFrames, clip.length - Number(clock !== "full"));
  const turn = turnApplied ? clip.endTurn : 0;
  const result = compared(frames[frame], target, turn);
  const previous = compared(frames[Math.max(0, frame - 1)], target, turn);
  const earlyTurn = degrees(frames[Math.max(0, frame - 1)], product(yaw(turn), frames[frame]));
  let loop;
  if (clock === "hold") {
    const phases = Array.from({length: clip.length}, (_, f) => {
      const source = frames[Math.min(f, clip.playedHalfFrames)];
      const current = compared(source,target,turn);
      const best = (codes: readonly number[]) => codes.map(code => ({
        code, ...compared(source,load(lyingFile(code)).frames[0],turn),
      })).sort((a,b)=>a.residual-b.residual || a.code-b.code)[0];
      return {...current, canonical:best([44,45,46,47]), all:best(Array.from({length:28},(_,i)=>i+20))};
    });
    loop = {
      phases: phases.length, flips: phases.filter(p => p.current > 90).length,
      min: Math.min(...phases.map(p => p.current)), max: Math.max(...phases.map(p => p.current)),
      residualMax: Math.max(...phases.map(p => p.residual)),
      residualFlips: phases.filter(p => p.residual > 90).length,
      canonicalMax: Math.max(...phases.map(p => p.canonical.residual)),
      canonicalFlips: phases.filter(p => p.canonical.residual > 90).length,
      allMax: Math.max(...phases.map(p => p.all.residual)),
      allFlips: phases.filter(p => p.all.residual > 90).length,
      phase0: phases[0],
    };
  }
  return {file, code, to, clock, frame, turn, ...result, preCompletionSample: previous.current, earlyTurn:rounded(earlyTurn), loop};
}

type Route = ReturnType<typeof measure> & {
  context: string; owner: string; slot: number; record: number; role: "actor" | "receiver";
  mateFile?: number; finishLeafOffset?: number; crosses?: boolean;
};
const members = [
  ...singlesRosterEntries().map(({id}) => ({id, mode: "Singles", ...singlesRosterRecord(id)})),
  ...catalog.wrestlers.slice(0, 4).map(row => ({id: row.profile.id, mode: "Sandbox", ...row})),
];

// Project the position tables, including immediate and swap variants, the direct links,
// giant substitutes and the explicit reviewed ground/counter/aerial families.
const lockupSlots = new Set([131,133,135,137,148,152,159,161,162,45,50,55,60,70,81,85]);
for (const strong of [false,true]) for (const special of [false,true]) {
  for (const [back,turnbuckle,attackerOnApron,defenderOnApron] of [
    [false,false,false,false], [true,false,false,false], [false,true,false,false],
    [true,true,false,false], [false,false,true,false], [false,false,false,true],
  ]) for (const button of [BUTTON.A,BUTTON.B] as const) for (const direction of [0,1,2,3] as const) {
    const slot = lockupMoveSlot({strong,back,turnbuckle,attackerOnApron,defenderOnApron,
      specialAtGrab:special,specialRequested:special}, button, direction);
    if (slot !== null) lockupSlots.add(slot);
  }
}
const groundSlot = (slot: number) => slot >= 236 && slot <= 251 || slot >= 155 && slot <= 158;
const groundPairs = new Set([15910,15976,16423,16134]);
const solo = new Set([...soloStrikeSlots,207,219,25,26]);
const aerial = (slot: number) => [256,257,261,262,263,264,271].includes(slot);
const loaded = new Set(strikeClipFiles(members.map(p => p.moveset),catalog));

it("inventories state-49 endpoints and playable assignment routes", () => {
  const rows = researchCsv(timingText);
  const engineRows = researchCsv(engineText);
  expect([catalog.records.size, rows.length, catalog.timings.size]).toEqual([2136,4189,3145]);
  const timing = rows.flatMap(row => {
    const code = Number(row.end_code), file = Number(row.anim_file);
    if (!endPosture(code).lying) return [];
    const record = catalog.records.get(Number(row.record_index))!;
    const role = row.role === "attacker" ? "actor" : "receiver";
    const direct = !record.linkSlot && !(record.flags & 0x600) && !record.endsInPin;
    const condition = record.linkSlot ? ([186,188,190,192,194,196,198].includes(record.linkSlot) && role === "receiver"
      ? "linked strike can release receiver" : "linked continuation") :
      direct ? (role === "receiver" || record.noReturnToStance ? "release candidate" : "actor flag-gated") : "hold/pin parent";
    const mateFile = role === "actor" ? record.receiverFile : record.actorFile;
    const uniqueTiming = catalog.timings.get(file)!;
    const mate = mateFile === null ? null : catalog.timings.get(mateFile);
    return [{
      record: record.id, role, condition, location: Number(row.location_after_t0_low), csvTurn: Number(row.end_angle_deg),
      mateFile, finishLeafOffset:mate ? uniqueTiming.length-mate.length : null,
      ...measure(file, code, "paired"), full: measure(file, code, "full"),
    }];
  });
  const reactionCandidates = new Set<number>([12603,12060]);
  const reactionClasses = [...new Set([...catalog.records.values()].map(r => r.reactionClass))].filter(c => c >= 0 && c <= 6);
  for (const kind of ["light","stagger","heavy"] as const) for (const c of reactionClasses) {
    for (const health of [99,100]) for (const behind of [false,true]) {
      reactionCandidates.add(ordinaryReactionFile(kind,c,health,behind));
    }
  }
  const reactions = [...reactionCandidates].sort((a,b) => a-b).map(file => {
    const gap = clipGap(file);
    if (gap) return {file,gap};
    const {endCode} = clipDefinition(file);
    return endPosture(endCode).lying ? measure(file,endCode,"full") : {file,endCode};
  });
  const other = [...new Set([...sharedMatFiles,12143,12144,11891,12913,13073,12081,12557,12563,12153,12157,12158,12220,12245])]
    .filter(file => !clipGap(file))
    .flatMap(file => {
      const {endCode} = clipDefinition(file);
      return endPosture(endCode).lying ? [measure(file,endCode,"full")] : [];
    });
  const sharedMeasurementFiles = new Set(other.map(r => r.file));
  const engineLying = engineRows.filter(row => endPosture(Number(row.end_code)).lying).map(row => {
    const file = Number(row.anim_id);
    return {name:row.anvil_name, usedBy:row.used_by, reaction:reactionCandidates.has(file),
      shared:sharedMeasurementFiles.has(file), ...measure(file,Number(row.end_code),"full")};
  });

  const routes: Route[] = [];
  const gaps = [];
  const holdEvidence = new Map<string, ReturnType<typeof measure>>();
  const holdMeasure = (file: number, code: number) => {
    const key = `${file}/${code}`;
    if (!holdEvidence.has(key)) holdEvidence.set(key,measure(file,code,"hold",false));
    return holdEvidence.get(key)!;
  };
  const addHold = (file: number, priorCode: number, slot: number, record: number, owner: string, context: string) => {
    const code = endPosture(priorCode).lying ? priorCode : 46;
    routes.push({...holdMeasure(file,code),context,owner,slot,record,role:"receiver"});
  };
  const primaryByReceiver = new Map<number, number>();
  for (const member of members) {
    const owner = `${member.mode}/${member.id}`;
    for (const slot of member.moveset.capabilities) {
      const attack = availableAttack(member.moveset,slot,catalog);
      if (!attack) continue;
      const {master,record} = attack;
      const actorFile = master.actorFile, receiverFile = master.receiverFile;
      const add = (file: number, code: number, role: "actor" | "receiver", context: string, clock: "full" | "paired") => {
        const mateFile = role === "actor" ? receiverFile : actorFile;
        const finishLeafOffset = clock === "paired" && !clipGap(mateFile)
          ? clipDefinition(file).length - clipDefinition(mateFile).length : undefined;
        routes.push({...measure(file,code,clock),context,owner,slot,record:record.id,role,mateFile,finishLeafOffset,
          crosses:slot>=145 && slot<=152});
      };
      if (solo.has(slot) && !clipGap(actorFile)) {
        const {endCode} = clipDefinition(actorFile);
        if (endPosture(endCode).lying && record.noReturnToStance) add(actorFile,endCode,"actor","solo strike","full");
      }
      const counter = strikeCounterSlots.includes(slot);
      const lockup = lockupSlots.has(slot);
      const ground = groundSlot(slot) && groundPairs.has(receiverFile);
      if (!(counter || lockup || ground || slot === 154 || aerial(slot))) continue;
      if(aerial(slot)) {
        if (!clipGap(actorFile)) {
          const {endCode} = clipDefinition(actorFile);
          const code = catalog.timings.get(actorFile)?.rawBytes[12] === 255 ? 20 : endCode;
          if (endPosture(code).lying) add(actorFile,code,"actor","aerial landing","full");
        }
        continue;
      }
      if (clipGap(actorFile) || clipGap(receiverFile) || !clipDefinition(receiverFile).placement) {
        gaps.push({owner,slot,record:record.id,actorFile,receiverFile,gap:clipGap(actorFile) ?? clipGap(receiverFile) ?? "placement"});
        continue;
      }
      const actorCode = clipDefinition(actorFile).endCode, receiverCode = clipDefinition(receiverFile).endCode;
      let ending;
      try { ending = attackEnding(member.moveset, attack, actorCode, receiverCode, catalog); }
      catch (error) {
        if (!(error instanceof ContinuationResolutionError)) throw error;
        gaps.push({owner,slot,record:record.id,actorFile,receiverFile,gap:"continuation assignment"});
        continue;
      }
      const lock = lockup && !(record.flags & 0x1800) &&
        !("gap" in frontGrappleClips(member.moveset, attack,catalog,"lock-up move",{actorMoveset:member.moveset,receiverIsGiant:false}));
      const mat = ground && groundGrappleClips(member.moveset,attack,catalog) !== null;
      const kind = counter && loaded.has(actorFile) && loaded.has(receiverFile) ? "strike counter" :
        lock ? "lock-up move/variant" : mat ? "reviewed ground move" : slot === 154 ? "ringside handling candidate" : null;
      if (kind === null) {
        gaps.push({owner,slot,record:record.id,actorFile,receiverFile,gap:"selector preflight"});
        continue;
      }
      primaryByReceiver.set(receiverFile, (primaryByReceiver.get(receiverFile) ?? 0)+1);
      if (ending.kind === "release") {
        const clock = slot>=145 && slot<=152 || slot===154 ? "full" : "paired";
        if (ending.actorState === 49 || slot === 154 && endPosture(actorCode).lying) add(actorFile,actorCode,"actor",kind,clock);
        if (ending.receiverState === 49) add(receiverFile,receiverCode,"receiver",kind,clock);
      }
      if (ending.kind === "strike" && ending.receiverState === 49) add(receiverFile,receiverCode,"receiver","linked strike","paired");
      if (ending.kind === "hold" || ending.kind === "pin" && ending.continuation) {
        const next = ending.continuation!;
        const nextFile = next.master.receiverFile;
        const has = !clipGap(next.master.actorFile) && !clipGap(nextFile) && clipDefinition(nextFile).placement;
        const verified = !mat || groundGrappleClips(member.moveset,attack,catalog)?.includes(nextFile);
        if (!has || !verified) {
          gaps.push({owner,slot,record:record.id,actorFile:next.master.actorFile,receiverFile:nextFile,gap:"hold playback"});
          continue;
        }
        if (ending.kind === "hold") addHold(nextFile,receiverCode,slot,next.record.id,owner,
          ending.actorState === 74 ? "directed pin hold release" : "immediate submission release");
      }
    }
  }

  // Catalog-wide assignment inventory for holds. Their loop timing rows
  // normally have code 0, so the raw end-code scan alone cannot find releases.
  const catalogHolds = new Map<string, {parent:number; record:number; slot:number; kind:string; assigned:number; evidence:ReturnType<typeof measure>}>();
  for (const {moveset} of [...catalog.wrestlers,...members]) {
    for (const [slot, entry] of moveset.slots) {
      if (!entry?.continuationSlot) continue;
      const parent = availableAttack(moveset,slot,catalog);
      const hold = availableAttack(moveset,entry.continuationSlot,catalog);
      if (!parent || !hold || parent.record.linkSlot || !(parent.record.flags & 0x400)) continue;
      const prior = catalog.timings.get(parent.master.receiverFile)?.endCode ?? 0;
      const code = endPosture(prior).lying ? prior : 46;
      const kind = parent.record.flags & 0x200 ? "directed pin hold" : "submission";
      const key = [parent.record.id,hold.record.id,slot,hold.master.receiverFile,code].join("/");
      if (!catalogHolds.has(key)) catalogHolds.set(key,{parent:parent.record.id,record:hold.record.id,slot,kind,assigned:0,
        evidence:holdMeasure(hold.master.receiverFile,code)});
      catalogHolds.get(key)!.assigned++;
    }
  }

  const canonical = Array.from({length:28}, (_, i) => {
    const file = lyingFile(i+20);
    const first = load(file).frames[0];
    return {code:i+20,file,toFaceUp:compared(first,load(12520).frames[0],0),toFaceDown:compared(first,load(12521).frames[0],0)};
  });
  const evidence = [
    measure(13540,20,"paired"), measure(13540,20,"full"), measure(15023,46,"hold",false),
    measure(15023,20,"hold",false),measure(15023,47,"hold",false),
  ];
  const special = [11795,11796,11912,11920,12143,12144,12153,12157].map(file => ({
    file, ...Object.fromEntries(Object.entries(clipDefinition(file)).filter(([key]) =>
      ["length","playedHalfFrames","endCode","endTurn","locationCode","timingSource"].includes(key))),
  }));
  const output = {
    coverage: {records:catalog.records.size,timingRows:rows.length,timingFiles:catalog.timings.size,
      engineRows:engineRows.length,knownIdentities:animationFileIds.size, members:members.map(p => `${p.mode}/${p.id}`),
      lockupSlots:[...lockupSlots].sort((a,b)=>a-b),preflightDistinctReceiverFiles:primaryByReceiver.size},
    timing,reactions,other,engineLying,routes,gaps,catalogHolds:[...catalogHolds.values()],holdEvidence:[...holdEvidence.values()],canonical,evidence,special,
  };
  writeFileSync(process.env.D9_ENDPOINT_OUT ?? join(tmpdir(),"vpg-d9-endpoints.json"), JSON.stringify(output)+"\n");
  console.log(JSON.stringify(output.coverage));
});
