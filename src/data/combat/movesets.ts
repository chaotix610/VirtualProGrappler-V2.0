/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/movesets.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import setup from "#data/combat/reference-setup.json";
import { moveMasters, storedMaster } from "./masters";
import { slotDefinitions } from "./slots";
import type { ResolvedMoveset, ResolvedSlot, Fill } from "./types";

const holdParents=new Set([...setup.continuationParents,...setup.emptyContinuationParents]);

/** Approved repairs for this reference export only; generic movesets never guess by name. */
export function resolveReferenceMoveset(wrestlerId:string,stored:readonly {slot:number;animationFile?:number|null;named?:boolean}[]):ResolvedMoveset {
  const repairs=new Map(setup.storedSlotRepairs.filter(repair=>repair.wrestlerId===wrestlerId).map(repair=>[repair.slot,repair.master]));
  const normalized=stored.map(entry=>{
    const repair=repairs.get(entry.slot);
    if (repair===undefined) return entry;
    const master=moveMasters.get(repair);
    if (!master) throw new Error(`Invalid roster repair ${wrestlerId}/${entry.slot}`);
    if (entry.animationFile && entry.animationFile!==master.actorFile) throw new Error(`Roster repair conflicts with source ${wrestlerId}/${entry.slot}`);
    if (entry.animationFile===null && entry.named!==true) throw new Error(`Roster repair no longer identifies an assigned move ${wrestlerId}/${entry.slot}`);
    return {slot:entry.slot,master:master.id};
  });
  return resolveMoveset(normalized);
}

export function resolveMoveset(stored:readonly {slot:number;animationFile?:number|null;master?:number}[]):ResolvedMoveset {
  if (stored.length!==157 || new Set(stored.map(entry=>entry.slot)).size!==157) throw new Error("A Wrestling moveset must contain its 157 stored slots, including empty entries");
  const slots=new Map<number,ResolvedSlot|null>(Array.from({length:291},(_,i)=>[i+1,null]));
  function fill(slot:number,masterId:number,filledBy:Fill,parentSlot:number|null=null):void {
    const master=moveMasters.get(masterId);
    if (!master) throw new Error(`Missing master ${masterId} for slot ${slot}`);
    slots.set(slot,{slot,master:master.id,record:master.record,filledBy,continuationSlot:null,parentSlot});
  }
  for (const entry of stored) {
    if (slotDefinitions.get(entry.slot)?.fill!=="stored") throw new Error(`Slot ${entry.slot} is not stored`);
    if (entry.master!==undefined) fill(entry.slot,entry.master,"stored");
    else if (entry.animationFile) fill(entry.slot,storedMaster(entry.animationFile).id,"stored");
  }
  for (const fixed of setup.fixedSlots) {
    if (slotDefinitions.get(fixed.slot)?.fill!=="fixed") throw new Error(`Slot ${fixed.slot} is not fixed`);
    fill(fixed.slot,fixed.master,"fixed");
  }
  for (const definition of slotDefinitions.values()) {
    if (definition.fill!=="derived") continue;
    if (definition.base===null || definition.variant===null) throw new Error(`Missing derived recipe for slot ${definition.slot}`);
    const base=slots.get(definition.base);
    if (!base) continue;
    const candidate=moveMasters.get(base.master+2*definition.variant);
    if (candidate && candidate.familyBase===moveMasters.get(base.master)!.familyBase) fill(definition.slot,candidate.id,"derived");
  }
  let next=292;
  const continuations=new Map<number,number>();
  // Approved reference lookup: ascending slots, including separate copies of repeated masters.
  for (let slot=1;slot<=291;slot++) {
    const parent=slots.get(slot);
    if (!parent || !holdParents.has(parent.master)) continue;
    if (moveMasters.has(parent.master+1)) fill(next,parent.master+1,"continuation",slot);
    else slots.set(next,null); // Preserve the observed allocation hole; never invent its missing master.
    slots.set(slot,{...parent,continuationSlot:next});
    continuations.set(slot,next++);
  }
  for (const [slot,entry] of slots) if (entry) slots.set(slot,Object.freeze(entry));
  const capabilities=new Set([...slots].filter(([slot,entry])=>slot<=291 && entry!==null).map(([slot])=>slot));
  return Object.freeze({slots,continuations,capabilities});
}
