/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/grappleResources.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { clipDefinition, clipGap } from "./animations";
import { reversalVariants } from "./reversalVariants";
import { slotDefinitions } from "./slots";
import { soloStrikeSlots } from "./strikeClips";
import type { ResolvedMoveset } from "./types";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackCatalog } from "@/game/combat/attackSelection";
import { attackEnding, MissingContinuationError } from "@/game/combat/moveEndings";
import type { MoveEnding } from "@/game/combat/moveEndings";
import { effectiveReversalFrame, reversalVariantOffset } from "@/game/combat/reversalRules";

const range=(from:number,to:number,step=1)=>Array.from({length:(to-from)/step+1},(_,i)=>from+i*step);

/** REVERSALS §4.2: the in-ring front table. Weak A 1–4 have no reversal slots. */
export const frontLockupSlots:readonly number[]=Object.freeze([1,2,3,4,...range(5,60,5)]);
/** REVERSALS §3.2: the four derived variants after each reversible base, taken from the attacker's moveset. */
export const frontReversalSlots:readonly number[]=Object.freeze(range(5,60,5).flatMap(base=>range(base+1,base+4)));
export const backLockupSlots:readonly number[]=Object.freeze(range(73,80));
export const lockupFinisherSlots:readonly number[]=Object.freeze([70,81]);
/** REVERSALS §3.1: the defender's own back counters. */
export const backCounterSlots:readonly number[]=Object.freeze([84,85]);
/** REVERSALS §2.6: fixed giant substitutions and their reversals. */
export const giantFallbackSlots:readonly number[]=Object.freeze([159,160,161,162]);

export type GrappleRole="front"|"front reversal"|"finisher"|"back"|"back counter"|"giant fallback"|"link"|"continuation";
export type GrappleResourceGap=`${"actor"|"receiver"} ${"identity"|"timing"}`|"receiver placement"|"continuation"|"continuation rule"|"swap frame"|"reversal variant";
export interface GrappleResource {
  readonly moveset:number;
  readonly slot:number;
  readonly role:GrappleRole;
  /** Ready means numeric clips, timing and placement exist; it never supplies a missing hook. */
  readonly status:"empty"|"no animation"|"ready"|"blocked";
  readonly master:number|null;
  readonly record:number|null;
  readonly actorFile:number|null;
  /** Null for a linked solo strike, which plays only the actor file. */
  readonly receiverFile:number|null;
  readonly placement:string|null;
  readonly ending:MoveEnding["kind"]|null;
  /** The linked slot, or the hold/pin continuation slot. */
  readonly next:number|null;
  /** Effective t9 for a reversible front-table move. */
  readonly swapFrame:number|null;
  /** The reversal slot each defender reversal style 0–5 selects for that move. */
  readonly variants:readonly number[]|null;
  readonly gaps:readonly GrappleResourceGap[];
}

const seeds:readonly (readonly [readonly number[],GrappleRole])[]=[
  [frontLockupSlots,"front"],[frontReversalSlots,"front reversal"],[lockupFinisherSlots,"finisher"],
  [backLockupSlots,"back"],[backCounterSlots,"back counter"],[giantFallbackSlots,"giant fallback"],
];

function resource(moveset:ResolvedMoveset,index:number,slot:number,role:GrappleRole,catalog:AttackCatalog):GrappleResource {
  const row={moveset:index,slot,role,master:null,record:null,actorFile:null,receiverFile:null,placement:null,ending:null,next:null,swapFrame:null,variants:null,gaps:[]};
  const entry=moveset.slots.get(slot);
  if(!entry)return Object.freeze({...row,status:"empty"});
  const move=availableAttack(moveset,slot,catalog);
  if(!move)return Object.freeze({...row,master:entry.master,record:entry.record,status:"no animation"});
  const gaps:GrappleResourceGap[]=[],solo=soloStrikeSlots.includes(slot);
  const actorFile=move.master.actorFile,receiverFile=solo?null:move.master.receiverFile;
  const actorGap=clipGap(actorFile),receiverGap=receiverFile===null?null:clipGap(receiverFile);
  if(actorGap)gaps.push(`actor ${actorGap}`);
  if(receiverGap)gaps.push(`receiver ${receiverGap}`);
  let placement:string|null=null,ending:MoveEnding|null=null,swapFrame:number|null=null,variants:readonly number[]|null=null;
  if(receiverFile!==null && !receiverGap) {
    placement=clipDefinition(receiverFile).placement?.status ?? null;
    if(!placement)gaps.push("receiver placement");
  }
  // A continuation loops inside its hold (Blueprint §5.5); it has no move ending of its own.
  if(receiverFile!==null && !actorGap && !receiverGap && role!=="continuation") {
    const actor=clipDefinition(actorFile);
    // Only a missing continuation is a data gap; any other failure is a defect and must surface.
    try{ending=attackEnding(moveset,move,actor.endCode,clipDefinition(receiverFile).endCode,catalog);}
    catch(error){if(!(error instanceof MissingContinuationError))throw error;gaps.push("continuation");}
    // The continuation is allocated for this master, but the ending dispatch never plays it.
    if(entry.continuationSlot!==null && ending && ending.kind!=="hold" && ending.kind!=="pin")gaps.push("continuation rule");
    if((role==="front" || slot===159) && move.record.reversible) {
      swapFrame=effectiveReversalFrame(actor.events?.reversalFrame);
      // PairedMoves completes once fewer than two updates remain, so a later swap never happens.
      if(swapFrame>actor.length-1)gaps.push("swap frame");
      variants=Object.freeze(range(0,5).map(style=>slot+1+reversalVariantOffset(slot,move.record.id,style,reversalVariants)));
      const derived=(variant:number)=>slotDefinitions.get(variant)?.fill==="derived" && slotDefinitions.get(variant)?.base===slot;
      if(variants.some(variant=>!derived(variant) || !availableAttack(moveset,variant,catalog)))gaps.push("reversal variant");
    }
  }
  const next=!ending ? null : ending.kind==="hold" || ending.kind==="pin" ? ending.continuation?.slot ?? null : "slot" in ending ? ending.slot : null;
  return Object.freeze({...row,status:gaps.length?"blocked":"ready",master:move.master.id,record:move.record.id,
    actorFile,receiverFile,placement,ending:ending?.kind ?? null,next,swapFrame,variants,gaps:Object.freeze(gaps)});
}

/** Package C audit: in-ring lock-up, reversal and back-counter slots, plus every link/continuation they reach. */
export function grappleResourceAudit(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog):readonly GrappleResource[] {
  const rows:GrappleResource[]=[];
  movesets.forEach((moveset,index)=>{
    const queue:[number,GrappleRole][]=seeds.flatMap(([slots,role])=>slots.map(slot=>[slot,role] as [number,GrappleRole]));
    const seen=new Set<number>();
    for(let item=queue.shift();item;item=queue.shift()) {
      const [slot,role]=item;
      if(seen.has(slot))continue;
      seen.add(slot);
      const row=resource(moveset,index,slot,role,catalog);
      rows.push(row);
      if(row.next===null)continue;
      // MOVE-SYSTEM §6.4: a back-grapple link picks one of its group of four.
      const linked=row.next>=73 && row.next<=76 ? range(73,76) : row.next>=77 && row.next<=80 ? range(77,80) : [row.next];
      for(const slot of linked)queue.push([slot,row.ending==="hold" || row.ending==="pin" ? "continuation" : "link"]);
    }
  });
  return Object.freeze(rows);
}

/** Explicit numeric files for the audited slots; files without identity or timing are reported, not loaded. */
export function grappleClipFiles(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog):readonly number[] {
  const files=new Set<number>();
  for(const row of grappleResourceAudit(movesets,catalog)) {
    if(row.actorFile!==null && !row.gaps.some(gap=>gap.startsWith("actor ")))files.add(row.actorFile);
    if(row.receiverFile!==null && !row.gaps.includes("receiver identity") && !row.gaps.includes("receiver timing"))files.add(row.receiverFile);
  }
  return Object.freeze([...files].sort((a,b)=>a-b));
}
