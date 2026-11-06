/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/catalog.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { animationFileIds, clipDefinition } from "./animations";
import { animationTimings } from "./timing";
import { moveMasters } from "./masters";
import { moveRecords } from "./records";
import { reversalVariants } from "./reversalVariants";
import { resolveReferenceMoveset } from "./movesets";
import { profiles, rosterSource } from "./profiles";
import { slotDefinitions } from "./slots";
import setup from "#data/combat/reference-setup.json";

const wrestlers=Object.freeze(profiles.map((profile,index)=>Object.freeze({
  profile,moveset:resolveReferenceMoveset(profile.id,rosterSource[index].moveset.slots),
})));
const missing=new Map<number,{file:number;masterIds:number[];hasIdentity:boolean;hasTiming:boolean}>();
for (const master of moveMasters.values()) if (!master.noAnimation) {
  for (const file of [master.actorFile,master.receiverFile]) {
    if (animationFileIds.has(file) && animationTimings.has(file)) continue;
    const issue=missing.get(file) ?? {file,masterIds:[],hasIdentity:animationFileIds.has(file),hasTiming:animationTimings.has(file)};
    issue.masterIds.push(master.id); missing.set(file,issue);
  }
}

/** Data only; no expected-results CSV, device, renderer or simulation mutation. */
export const combatCatalog=Object.freeze({
  slots:slotDefinitions,records:moveRecords,masters:moveMasters,reversalVariants,wrestlers,
  animationFiles:animationFileIds,timings:animationTimings,
  issues:Object.freeze([...missing.values()].sort((a,b)=>a.file-b.file).map(issue=>Object.freeze({...issue,masterIds:Object.freeze(issue.masterIds)}))),
  continuationGaps:Object.freeze([...setup.emptyContinuationParents]),
  rosterRepairs:Object.freeze(setup.storedSlotRepairs.map(repair=>Object.freeze({...repair}))),
  clip:clipDefinition,
});
