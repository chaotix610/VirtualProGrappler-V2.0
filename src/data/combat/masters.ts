/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/masters.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import text from "#data/reference/no-mercy/nm-master-moves.csv?raw";
import { csvNumber, researchCsv } from "./researchCsv";
import { moveRecords } from "./records";
import type { MoveMaster } from "./types";

export const moveMasters: ReadonlyMap<number, MoveMaster> = new Map(researchCsv(text).map(row => {
  const actorFile=csvNumber(row,"attacker_anim_file"),receiverFile=csvNumber(row,"receiver_anim_file");
  const master:MoveMaster=Object.freeze({
    id:csvNumber(row,"master_id"),record:csvNumber(row,"damage_record"),familyBase:csvNumber(row,"family_base"),
    actorFile,receiverFile,noAnimation:actorFile===13090 && receiverFile===13091,
  });
  if (!moveRecords.has(master.record)) throw new Error(`Master ${master.id} refers to missing record ${master.record}`);
  return [master.id,master];
}));

const baseByFile=new Map<number,MoveMaster[]>();
for (const master of moveMasters.values()) if (master.id===master.familyBase) {
  const group=baseByFile.get(master.actorFile) ?? [];
  group.push(master); baseByFile.set(master.actorFile,group);
}

/** Stored assignments select the original family member, never an inverse record join. */
export function storedMaster(animationFile:number):MoveMaster {
  const matches=baseByFile.get(animationFile) ?? [];
  if (matches.length!==1) throw new Error(`Stored animation file ${animationFile} resolves to ${matches.length} base masters`);
  return matches[0];
}
