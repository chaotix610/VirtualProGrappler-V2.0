/**
 * Audit-only inventory of authored grapple resources. Production preflight
 * follows the selected attack and its endings without importing this module.
 */
import animationCatalog from "#data/animations/animations.json";
import { animationFileIds, clipDefinition, clipGap } from "./animations";
import type { ClipDefinition } from "./animations";
import { reversalVariants } from "./reversalVariants";
import { slotDefinitions } from "./slots";
import { soloStrikeSlots } from "./strikeClips";
import { animationTimings } from "./timing";
import type { ResolvedMoveset } from "./types";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackCatalog } from "@/game/combat/attackSelection";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import type { MoveEnding } from "@/game/combat/moveEndings";
import { effectiveReversalFrame, isSpecialGrappleChoice, reversalVariantOffset } from "@/game/combat/reversalRules";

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
export const turnbuckleFrontSlots:readonly number[]=Object.freeze([108,113,118,123,128]);
export const turnbuckleBackSlots:readonly number[]=Object.freeze([130,132,134,136,138]);
export const turnbuckleFrontReversalSlots:readonly number[]=Object.freeze(range(108,123,5).flatMap(base=>range(base+1,base+4)));
export const turnbuckleBackReversalSlots:readonly number[]=Object.freeze([131,133,135,137]);

export type GrappleRole="front"|"front reversal"|"finisher"|"back"|"back counter"|"giant fallback"|
  "turnbuckle front"|"turnbuckle front reversal"|"turnbuckle back"|"turnbuckle back reversal"|
  "defender on apron"|"attacker on apron"|"apron reversal"|"carry"|"link"|"continuation";
export type GrappleResourceGap=`${"actor"|"receiver"} ${"identity"|"timing"}`|"receiver placement"|"continuation"|"continuation rule"|"swap frame"|"reversal variant";
export interface GrappleClipResource {
  readonly id:string|null;
  readonly path:string|null;
  readonly timing:ClipDefinition["timingSource"]|null;
}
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
  readonly actorClip:GrappleClipResource|null;
  readonly receiverClip:GrappleClipResource|null;
  readonly placement:string|null;
  readonly ending:MoveEnding["kind"]|null;
  /** The linked slot, or the hold/pin continuation slot. */
  readonly next:number|null;
  /** Effective t9 for a reversible in-ring front or turnbuckle-table move. */
  readonly swapFrame:number|null;
  /** The reversal slot each defender reversal style 0–5 selects for that move. */
  readonly variants:readonly number[]|null;
  readonly gaps:readonly GrappleResourceGap[];
}

export interface GrappleTimingResource {
  readonly length:number;
  readonly endCode:number;
  /** Engine yaw in degrees. */
  readonly endTurn:number;
  readonly locationCode:number|null;
  /** Raw move CSV byte t16. Zero means no marked frame. */
  readonly t16:number|null;
}

export interface PackageJGrappleResource extends GrappleResource {
  readonly actorTiming:GrappleTimingResource|null;
  readonly receiverTiming:GrappleTimingResource|null;
  readonly carryFlags:number;
  readonly allocatedContinuation:number|null;
  readonly parentSlot:number|null;
}

type AuditSeeds = readonly (readonly [readonly number[],GrappleRole])[];
const ordinarySeeds:AuditSeeds=[
  [frontLockupSlots,"front"],[frontReversalSlots,"front reversal"],[lockupFinisherSlots,"finisher"],
  [backLockupSlots,"back"],[backCounterSlots,"back counter"],[giantFallbackSlots,"giant fallback"],
];
const packageISeeds:AuditSeeds=[
  [backLockupSlots,"back"],[[81],"finisher"],[backCounterSlots,"back counter"],[[161,162],"giant fallback"],
  [turnbuckleFrontSlots,"turnbuckle front"],[turnbuckleFrontReversalSlots,"turnbuckle front reversal"],
  [turnbuckleBackSlots,"turnbuckle back"],[turnbuckleBackReversalSlots,"turnbuckle back reversal"],
];
const apronSeeds:AuditSeeds=[
  [[145,146,147],"defender on apron"],[[148],"apron reversal"],
  [[149,150,151],"attacker on apron"],[[152],"apron reversal"],
];

const clipsById=new Map(animationCatalog.animations.map(clip=>[clip.id,clip]));

function clipResource(file:number,definition:ClipDefinition|null):GrappleClipResource {
  const id=animationFileIds.get(file) ?? null;
  return Object.freeze({
    id,
    path:id===null ? null : `assets/animations/${clipsById.get(id)!.path}`,
    timing:definition?.timingSource ?? null,
  });
}

function resource(moveset:ResolvedMoveset,index:number,slot:number,role:GrappleRole,catalog:AttackCatalog):GrappleResource {
  const row={moveset:index,slot,role,master:null,record:null,actorFile:null,receiverFile:null,
    actorClip:null,receiverClip:null,placement:null,ending:null,next:null,swapFrame:null,variants:null,gaps:[]};
  const entry=moveset.slots.get(slot);
  if(!entry)return Object.freeze({...row,status:"empty"});
  const move=availableAttack(moveset,slot,catalog);
  if(!move)return Object.freeze({...row,master:entry.master,record:entry.record,status:"no animation"});
  const gaps:GrappleResourceGap[]=[],solo=soloStrikeSlots.includes(slot);
  const actorFile=move.master.actorFile,receiverFile=solo?null:move.master.receiverFile;
  const actorGap=clipGap(actorFile),receiverGap=receiverFile===null?null:clipGap(receiverFile);
  if(actorGap)gaps.push(`actor ${actorGap}`);
  if(receiverGap)gaps.push(`receiver ${receiverGap}`);
  const actor=actorGap ? null : clipDefinition(actorFile);
  const receiver=receiverFile===null || receiverGap ? null : clipDefinition(receiverFile);
  const actorClip=clipResource(actorFile,actor),receiverClip=receiverFile===null ? null : clipResource(receiverFile,receiver);
  const placement=receiverClip?.id ? clipsById.get(receiverClip.id)!.placement?.status ?? null : null;
  if(receiverFile!==null && !placement)gaps.push("receiver placement");
  let ending:MoveEnding|null=null,swapFrame:number|null=null,variants:readonly number[]|null=null;
  // A continuation loops inside its hold (Blueprint §5.5); it has no move ending of its own.
  if(actor && receiver && role!=="continuation") {
    try{ending=attackEnding(moveset,move,actor.endCode,receiver.endCode,catalog);}
    catch(error){
      if(error instanceof ContinuationResolutionError)gaps.push("continuation");
      else throw error;
    }
    // The continuation is allocated for this master, but the ending dispatch never plays it.
    if(entry.continuationSlot!==null && ending && ending.kind!=="hold" && ending.kind!=="pin")gaps.push("continuation rule");
    const canSwap=role==="front" || role==="turnbuckle front" || role==="turnbuckle back" || slot===159;
    if(canSwap && move.record.reversible && !isSpecialGrappleChoice(slot,false)) {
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
    actorFile,receiverFile,actorClip,receiverClip,placement,ending:ending?.kind ?? null,next,swapFrame,variants,gaps:Object.freeze(gaps)});
}

function auditGrappleTable(moveset:ResolvedMoveset,index:number,catalog:AttackCatalog,seeds:AuditSeeds):GrappleResource[] {
  const rows:GrappleResource[]=[];
  const queue:[number,GrappleRole][]=seeds.flatMap(([slots,role])=>slots.map(slot=>[slot,role] as [number,GrappleRole]));
  const seen=new Set<number>();
  for(let item=queue.shift();item;item=queue.shift()) {
    const [slot,role]=item;
    if(seen.has(slot))continue;
    seen.add(slot);
    const row=resource(moveset,index,slot,role,catalog);
    rows.push(row);
    const continuation=moveset.slots.get(slot)?.continuationSlot;
    if(role==="carry" && continuation!=null)queue.push([continuation,"continuation"]);
    if(row.next===null)continue;
    // MOVE-SYSTEM §6.4: a back-grapple link picks one of its group of four.
    const linked=row.next>=73 && row.next<=76 ? range(73,76) : row.next>=77 && row.next<=80 ? range(77,80) : [row.next];
    for(const slot of linked)queue.push([slot,row.ending==="hold" || row.ending==="pin" ? "continuation" : "link"]);
  }
  return rows;
}

function auditGrappleTables(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog,seeds:AuditSeeds):readonly GrappleResource[] {
  return Object.freeze(movesets.flatMap((moveset,index)=>auditGrappleTable(moveset,index,catalog,seeds)));
}

/** Package C audit: in-ring lock-up, reversal and back-counter slots, plus every link/continuation they reach. */
export function grappleResourceAudit(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog):readonly GrappleResource[] {
  return auditGrappleTables(movesets,catalog,ordinarySeeds);
}

/** Package I includes all derived corner slots, even ones no current defender style selects. */
export function packageIGrappleResourceAudit(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog):readonly GrappleResource[] {
  return auditGrappleTables(movesets,catalog,packageISeeds);
}

function timingResource(file:number|null):GrappleTimingResource|null {
  if(file===null)return null;
  const moveTiming=animationTimings.get(file);
  const timing=moveTiming ?? (clipGap(file)===null ? clipDefinition(file) : null);
  if(!timing)return null;
  const {length,endCode,endTurn,locationCode}=timing;
  return Object.freeze({length,endCode,endTurn,locationCode,t16:moveTiming?.rawBytes[16] ?? null});
}

/** Package J inventories both apron tables and every carry-flagged assignment, including allocated continuations. */
export function packageJGrappleResourceAudit(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog):readonly PackageJGrappleResource[] {
  return Object.freeze(movesets.flatMap((moveset,index)=>{
    const carryFlags=new Map<number,number>();
    const carrySeeds:AuditSeeds=[...moveset.slots.values()].flatMap(entry=>{
      if(!entry)return [];
      const flags=(catalog.records.get(entry.record)?.flags ?? 0)&0x1800;
      if(!flags)return [];
      carryFlags.set(entry.slot,flags);
      return [[[entry.slot],entry.parentSlot===null ? "carry" : "continuation"] as const];
    });
    return auditGrappleTable(moveset,index,catalog,[...apronSeeds,...carrySeeds]).map(row=>{
      const entry=moveset.slots.get(row.slot);
      return Object.freeze({...row,actorTiming:timingResource(row.actorFile),receiverTiming:timingResource(row.receiverFile),
        carryFlags:carryFlags.get(row.slot) ?? 0,allocatedContinuation:entry?.continuationSlot ?? null,parentSlot:entry?.parentSlot ?? null});
    });
  }));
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
