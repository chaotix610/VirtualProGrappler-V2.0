/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/grapples.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import type { AttackCatalog } from "../../src/game/combat/attackSelection";
import type { CarryPlan } from "../../src/game/combat/carries";
import { Grapples } from "../../src/game/combat/grapples";
import type { GrabContact, HoldBits, LockupPick } from "../../src/game/combat/grapples";
import { frontLockupPosition, grabContacts, inRingHold } from "../../src/game/combat/frontLockup";
import { lockupPick } from "../../src/game/combat/grappleRules";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { Match } from "../../src/game/combat/Match";
import { LOCATION } from "../../src/game/combat/location";
import { PairedMoves } from "../../src/game/combat/pairedMoves";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import { VirtualPad } from "../../src/game/VirtualController";
import type { Wrestler } from "../../src/game/combat/Wrestler";

const hold:HoldBits={strong:false,back:false,turnbuckle:false,defenderOnApron:false,attackerOnApron:false,
  specialAtGrab:false,specialRequested:false,swapped:false,whipMode:false};
const contact=(target:Wrestler):GrabContact=>({target,hold:{back:false,turnbuckle:false,defenderOnApron:false,attackerOnApron:false}});

// Explicit contact/positioning/release fixtures isolate the state clocks; none is a production default.
function setup(settings:{giant?:boolean;unavailable?:boolean;reversible?:boolean;endLockup?:boolean}={},
  hooks:Partial<ConstructorParameters<typeof Grapples>[0]>={}) {
  const states=new StateRegistry(),specials=new Set<number>();
  const roster=[combatCatalog.wrestlers[0],settings.giant?combatCatalog.wrestlers.find(w=>w.profile.id==="andre-the-giant")!:combatCatalog.wrestlers[1],combatCatalog.wrestlers[2]];
  const records=new Map(combatCatalog.records);
  if(settings.giant || settings.reversible)for(const slot of [1,73]) {
    const selected=roster[0].moveset.slots.get(slot)!;
    records.set(selected.record,{...records.get(selected.record)!,worksOnGiant:false,reversible:settings.reversible??false});
  }
  const catalog:AttackCatalog={masters:combatCatalog.masters,records};
  const receivers=new Set([...combatCatalog.masters.values()].map(m=>m.receiverFile));
  const clips:ClipLibrary={get(file):AnimationClip {
    const length=file===11892?22:file===11893?34:file===11905 || file===11906?30:file===11737?2:file===11738?3:receivers.has(file)?6:4;
    return {file,id:String(file),length,playedHalfFrames:length,endCode:settings.endLockup && receivers.has(file)?6:2,endTurn:0,
      frames:Array.from({length:length+1},()=>Array.from({length:19},()=>({x:0,y:88,z:0})))};
  }};
  let grapples:Grapples;
  for(const id of [1,48,34,107])states.define({id,name:`fixture ${id}`,parent:"Control",update:(w,m)=>{
    if(id===1 && w.pad.pressed&BUTTON.A)grapples.request(w,m);
  }});
  const damage=vi.fn(),end=vi.fn(),missing=vi.fn(),position=vi.fn(),reversal=vi.fn(),divert=vi.fn();
  let lockReady=true,releaseReady=true,contacts:readonly GrabContact[]|null=[],outside:number|null=null;
  const contactFrames:number[]=[];
  let response:(()=>void)|false|null=null,reversed:(()=>void)|null=null,option:(()=>void)|null=null;
  let overridePick:LockupPick|null=null;
  const moves=new PairedMoves({catalog,clips,placement:()=>({translation:{x:0,y:0,z:63},yaw:180}),damage,receiverEnd:end,afterUpdate:()=>{},
    prepareEnd:(move,ending,m)=>{
      if(ending.kind==="lockup")return grapples.prepareLockup(move.actor,move.receiver,{...move.actor.engagement!.hold},m,move.actor.engagement!);
      if(ending.kind!=="release")throw new Error(`Fixture ending ${ending.kind} is outside this test`);
      return ()=>m.release(move.actor.engagement!,ending.actorState,ending.receiverState);
    }});
  grapples=new Grapples({states,clips,catalog,moves,special:w=>specials.has(w.index),
    contacts:w=>{contactFrames.push(w.frame);return contacts;},
    lockup:()=>lockReady?{actor:{file:11905,loop:true,rootMotion:false},receiver:{file:11906,loop:true,rootMotion:false},position}:null,
    release:()=>releaseReady?{actor:{file:11737,loop:false,rootMotion:false},receiver:{file:11738,loop:false,rootMotion:false}}:null,
    pick:pair=>overridePick??lockupPick(pair,pair.actor.pad,false),grabResponse:()=>response,
    checkReversal:reversal,reversedMove:()=>reversed,option:()=>option,walkDelta:()=>({x:0,z:6}),outsideSlot:()=>outside,
    divertToStrike:(w,m)=>{divert();m.setState(w,34);},missing,...hooks});
  const match=new Match({seed:42n,states}),pads=roster.map(()=>new VirtualPad());
  const players=roster.map((data,index)=>{
    const slots=new Map(data.moveset.slots),capabilities=new Set(data.moveset.capabilities);
    if(settings.unavailable && index===0){slots.set(1,null);capabilities.delete(1);}
    const w=match.addWrestler({state:1,source:pads[index],profile:data.profile,moveset:{...data.moveset,slots,capabilities},
      body:{position:{x:0,y:90,z:index*100},yaw:0,speed:2,movementStyle:0}});
    w.body!.animation=new AnimationPlayer(clips.get(11737),true,false);return w;
  });
  return {match,pads,players,grapples,moves,damage,end,missing,position,reversal,divert,contactFrames,
    ticks:(n:number)=>{for(let i=0;i<n;i++)match.update();},
    enter:(bits:Partial<HoldBits>={})=>grapples.prepareLockup(players[0],players[1],{...hold,...bits},match)!(),
    contacts:(value:typeof contacts)=>{contacts=value;},lockReady:(value:boolean)=>{lockReady=value;},releaseReady:(value:boolean)=>{releaseReady=value;},
    special:(index:number,value:boolean)=>{if(value)specials.add(index);else specials.delete(index);},
    outside:(value:number|null)=>{outside=value;},response:(value:typeof response)=>{response=value;},
    reversed:(value:typeof reversed)=>{reversed=value;},option:(value:typeof option)=>{option=value;},pick:(value:LockupPick|null)=>{overridePick=value;}};
}

describe("state 80 virtual-pad grab lifecycle",()=>{
  it("searches actual horizontal hand/body joints in index order and identifies rear contact",()=>{
    const {players:[actor,first,second]}=setup();
    const body=actor.body!,clip=body.animation!.clip;
    const joints=Array.from({length:19},(_,index)=>({x:0,y:index===8?150:88,z:index===8?55:0}));
    body.animation=new AnimationPlayer({...clip,length:1,playedHalfFrames:0,frames:[joints]},false,false);
    first.body!.position.z=82;first.body!.yaw=180;
    second.body!.position.z=66;second.body!.yaw=0;
    expect(grabContacts(actor,[second,first,actor])?.map(({target,hold})=>[target.index,hold.back])).toEqual([[1,false],[2,true]]);
    expect(inRingHold(actor,second,{...hold,back:true})).toBe(true);
    first.posture={lying:true,faceDown:true,sitting:false};
    second.body!.loc.bits=LOCATION.FLOOR;
    expect(grabContacts(actor,[first,second])).toEqual([]);
    first.posture={lying:false,faceDown:false,sitting:false};
    first.body!.position.z=97;
    expect(grabContacts(actor,[first])).toEqual([]);
    first.body!.position.z=3;first.body!.position.x=20;
    expect(grabContacts(actor,[first])).toEqual([]);
    body.animation=null;
    expect(grabContacts(actor,[first])).toBeNull();
  });

  it("uses the shortest yaw paths and fits exact front placement next to the ropes",()=>{
    const s=setup(),pair=s.enter(),[actor,receiver]=s.players;
    Object.assign(actor.body!.position,{x:170,z:40});
    Object.assign(receiver.body!.position,{x:210,z:40});
    actor.body!.yaw=65;receiver.body!.yaw=-160;
    const geometry={corners:[{x:-230,y:90,z:-230,collision:"turnbuckle"},{x:230,y:90,z:230,collision:"turnbuckle"}] as const,walls:[],matHeight:90};
    const position=frontLockupPosition(actor,receiver,{translation:{x:0,y:0,z:74},yaw:180},geometry);
    for(let progress=1;progress<=6;progress++) {
      position(actor,pair,progress,s.match);position(receiver,pair,progress,s.match);
      expect(actor.body!.yaw).toBeCloseTo(65+25*progress/6);
      expect(receiver.body!.yaw).toBeCloseTo(-160+70*progress/6);
    }
    expect(actor.body!.position.x).toBe(123);
    expect(receiver.body!.position.x).toBe(197);
    expect(receiver.body!.position.z-actor.body!.position.z).toBeCloseTo(0);
  });

  it.each([false,true])("uses the exact %s strong grab clock/window, then the approved miss fallback",strong=>{
    const s=setup(),w=s.players[0];s.pads[0].setInput("a",true);
    if(!strong)s.pads[0].setInput("a",false);
    if(strong){s.ticks(7);expect(w.state).toBe(80);expect(w.step).toBe(1);expect(w.frame).toBe(0);}
    s.match.update();expect(w.state).toBe(80);expect(w.frame).toBe(1);
    const length=strong?34:22;
    for(let i=1;i<length;i++){w.rerun=true;s.match.update();}
    expect(w.state).toBe(48);expect(s.contactFrames).toEqual(strong?[20,21]:[13,14]);
    expect(w.input.sampleCount).toBe(strong?41:22);expect(s.damage).not.toHaveBeenCalled();
  });

  it("diverts A+B to the strike owner before selecting a grab clip",()=>{
    const s=setup();s.pads[0].setInput("a",true);s.pads[0].setInput("b",true);s.match.update();
    expect(s.players[0].state).toBe(34);expect(s.divert).toHaveBeenCalledTimes(1);expect(s.contactFrames).toEqual([]);
  });

  it("holds the contact frame when geometry is missing, then resumes without sampling twice",()=>{
    const s=setup();s.contacts(null);s.pads[0].setInput("a",true);s.pads[0].setInput("a",false);s.ticks(13);
    expect(s.players[0].frame).toBe(13);expect(s.grapples.pending(s.players[0])).toBe("grab contact");
    s.ticks(3);expect(s.players[0].frame).toBe(13);expect(s.missing).toHaveBeenCalledTimes(1);
    s.contacts([]);s.match.update();expect(s.players[0].frame).toBe(13);
    s.match.update();expect(s.players[0].frame).toBe(14);expect(s.players[0].input.sampleCount).toBe(18);
  });

  it("uses the supplied candidate order, creates both leaves atomically and captures Special! at grab start",()=>{
    const s=setup(),[a,,target]=s.players;
    s.special(0,true);s.contacts([contact(target),contact(s.players[1])]);s.pads[0].setInput("a",true);s.match.update();
    s.special(0,false);s.ticks(26);
    expect([a.state,target.state]).toEqual([81,82]);expect(a.engagement).toBe(target.engagement);
    expect(a.engagement!.hold).toMatchObject({strong:true,specialAtGrab:true,back:false});
    expect(a.engagement!.pickTimer).toBe(210);expect(s.position).not.toHaveBeenCalled();
    expect(s.players[1].state).toBe(1);expect(s.damage).not.toHaveBeenCalled();
  });

  it("preflights missing lock-up setup without moving the target into a partial pair",()=>{
    const s=setup();s.contacts([contact(s.players[1])]);s.lockReady(false);
    s.pads[0].setInput("a",true);s.pads[0].setInput("a",false);s.ticks(13);
    expect(s.players.map(w=>w.state)).toEqual([80,1,1]);expect(s.match.engagements).toHaveLength(0);
    expect(s.grapples.pending(s.players[0])).toBe("lock-up setup");
    s.lockReady(true);s.match.update();expect(s.players.slice(0,2).map(w=>w.state)).toEqual([81,82]);
    expect(s.players[0].frame).toBe(0);expect(s.players[1].frame).toBe(0);
  });

  it("defers a grapple-block response to its owner rather than fabricating a counter",()=>{
    const s=setup();s.match.setState(s.players[1],107);s.contacts([contact(s.players[1])]);
    s.pads[0].setInput("a",true);s.pads[0].setInput("a",false);s.ticks(13);
    expect(s.players[0].state).toBe(80);expect(s.players[1].state).toBe(107);
    expect(s.grapples.pending(s.players[0])).toBe("grab response");expect(s.match.engagements).toHaveLength(0);
  });
});

describe("lock-up positioning, timers and moves",()=>{
  it.each([[false,false,150],[true,false,210],[false,true,90],[true,true,90]] as const)("preserves all %i strong/%s Special pick updates after six positioning updates",(strong,special,duration)=>{
    const s=setup();s.special(1,special);const pair=s.enter({strong});
    s.ticks(6);expect(pair.pickTimer).toBe(duration);expect(s.position).toHaveBeenCalledTimes(12);
    for(const member of s.players.slice(0,2))expect(s.position.mock.calls.filter(call=>call[0]===member).map(call=>call[2])).toEqual([1,2,3,4,5,6]);
    s.match.update();expect(pair.pickTimer).toBe(duration-1);
    expect(s.reversal).toHaveBeenCalledTimes(7);
  });

  it("accepts the last pick update, enters 85/86 with owner preserved, then applies effects once at atomic completion",()=>{
    const s=setup(),[a,b]=s.players,pair=s.enter();s.ticks(6+149);expect(pair.pickTimer).toBe(1);
    s.pads[0].setInput("b",true);s.pads[0].setInput("b",false);a.rerun=true;b.rerun=true;s.match.update();
    expect([a.state,b.state]).toEqual([85,86]);expect(pair.kind).toBe("move");expect(pair.move!.owner).toBe(a);expect(pair.move!.move.slot).toBe(5);
    expect([a.frame,b.frame]).toEqual([0,1]);expect(s.damage).not.toHaveBeenCalled();
    s.ticks(4);expect([a.state,b.state]).toEqual([48,48]);expect(s.match.engagements).toHaveLength(0);
    expect(s.damage).toHaveBeenCalledTimes(1);expect(s.end).toHaveBeenCalledTimes(1);
  });

  it("times out into supplied release animations and releases both members without move damage",()=>{
    const s=setup(),pair=s.enter();s.ticks(6+149);expect(pair.pickTimer).toBe(1);
    s.match.update();expect(pair.pickTimer).toBe(0);expect(s.players.slice(0,2).map(w=>w.step)).toEqual([2,2]);
    s.ticks(2);expect(s.players.slice(0,2).map(w=>w.state)).toEqual([48,48]);expect(s.damage).not.toHaveBeenCalled();
  });

  it("R alone breaks off, preserving the pair until its supplied release clips finish",()=>{
    const s=setup(),pair=s.enter();s.ticks(6);s.pads[0].setInput("r",true);s.pads[0].setInput("r",false);s.match.update();
    expect(pair.pickTimer).toBe(0);expect(s.players[0].engagement).toBe(pair);expect(s.players[0].step).toBe(2);
    s.ticks(2);expect(s.match.engagements).toHaveLength(0);expect(s.damage).not.toHaveBeenCalled();
  });

  it("steals the defender's own finisher, with ownership retained through normal playback",()=>{
    const s=setup(),pair=s.enter({strong:true,specialAtGrab:true});s.ticks(6);
    s.pads[0].setInput("a",true);s.pads[0].setInput("b",true);s.match.update();
    expect(pair.move!.owner).toBe(s.players[1]);expect(pair.move!.move.slot).toBe(70);
    expect(pair.move!.move.master.id).toBe(combatCatalog.wrestlers[1].moveset.slots.get(70)!.master);
  });

  it.each([[false,159],[true,161]] as const)("substitutes the numeric giant fallback for back=%s",(back,slot)=>{
    const s=setup({giant:true});s.enter({back});s.ticks(6);s.pads[0].setInput("a",true);s.match.update();
    const move=s.players[0].engagement!.move!;
    // The fixture forces the chosen record's works-on-giant flag off; no original selector is guessed.
    expect(move.move.slot).toBe(slot);expect(move.owner).toBe(s.players[0]);
  });

  it("an unavailable slot leaves the lock-up active and still consumes its normal pick update",()=>{
    const s=setup({unavailable:true}),pair=s.enter();s.ticks(6);s.pads[0].setInput("a",true);s.match.update();
    expect(s.players[0].state).toBe(81);expect(pair.pickTimer).toBe(149);expect(pair.move).toBeNull();
  });

  it("reports a missing release selector without bypassing the release animation",()=>{
    const s=setup(),pair=s.enter();s.releaseReady(false);s.ticks(6);s.pads[0].setInput("r",true);s.match.update();
    expect(pair.pickTimer).toBe(0);expect(s.players[0].state).toBe(81);expect(s.grapples.pending(s.players[0])).toBe("lock-up release");
    s.releaseReady(true);s.match.update();s.ticks(2);expect(s.players[0].state).toBe(48);
  });

  it("keeps reversal resolution behind its required hook",()=>{
    const s=setup({reversible:true}),pair=s.enter();pair.reversal.reversed=true;s.ticks(6);s.pads[0].setInput("a",true);s.match.update();
    expect(s.grapples.pending(s.players[0])).toBe("lock-up reversal");expect(pair.move).toBeNull();
    s.reversed(()=>s.match.release(pair,48,48));s.match.update();expect(s.players[0].state).toBe(48);expect(s.damage).not.toHaveBeenCalled();
  });

  // HANDLING-STATES-SPEC HS-D3/HS-D4: a 0x1800 pick no longer short-circuits; its plan joins the preflight.
  it("resolves the carry plan, then preflights and rolls the reversal before starting the lift",()=>{
    const order:string[]=[];
    const plan={definition:{record:188},continuation:{slot:297}} as unknown as CarryPlan;
    let resources:"loading"|null="loading";
    const carry=vi.fn(()=>{order.push("carry");return plan;});
    const moveResources=vi.fn((..._args:Parameters<NonNullable<ConstructorParameters<typeof Grapples>[0]["moveResources"]>>)=>{
      order.push("resources");return resources;
    });
    const s=setup({reversible:true},{carry,moveResources}),pair=s.enter();
    const prepare=vi.spyOn(s.moves,"prepare");
    s.ticks(6);s.pads[0].setInput("a",true);s.match.update();
    expect(order).toEqual(["carry","resources"]);
    expect(carry.mock.calls[0].slice(1)).toEqual([expect.objectContaining({slot:1}),s.players[0]]);
    expect(moveResources.mock.calls[0][3]).toBe(plan);
    // "loading" keeps the pick latched with nothing started.
    expect([s.players[0].state,pair.move,prepare.mock.calls.length]).toEqual([81,null,0]);
    // The reversal still wins over the plan: a reversed lift never carries.
    resources=null;pair.reversal.reversed=true;
    s.reversed(()=>s.match.release(pair,48,48));s.match.update();
    expect(s.players[0].state).toBe(48);expect(prepare).not.toHaveBeenCalled();
  });

  it("hands an un-reversed carry plan to the ordinary 85/86 move start",()=>{
    const plan={definition:{record:188},continuation:{slot:297}} as unknown as CarryPlan;
    const s=setup({},{carry:()=>plan,moveResources:()=>null}),pair=s.enter();
    const prepare=vi.spyOn(s.moves,"prepare").mockReturnValue(()=>pair);
    s.ticks(6);s.pads[0].setInput("a",true);s.match.update();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(prepare.mock.calls[0].slice(5)).toEqual([85,86,pair,"move",null,plan]);
  });

  it("names the carry gap before any preflight when the plan is missing",()=>{
    const moveResources=vi.fn(()=>null);
    const s=setup({},{carry:()=>"missing",moveResources}),pair=s.enter();
    s.ticks(6);s.pads[0].setInput("a",true);s.match.update();
    expect(s.grapples.pending(s.players[0])).toBe("lock-up carry playback");
    expect(moveResources).not.toHaveBeenCalled();expect(pair.move).toBeNull();expect(s.players[0].state).toBe(81);
  });

  it("sends Run plus a still-held A to the option owner before selecting a move",()=>{
    const s=setup(),pair=s.enter();s.ticks(6);
    s.pads[0].setInput("a",true);s.pads[0].setInput("cDown",true);s.match.update();
    expect(s.grapples.pending(s.players[0])).toBe("lock-up option");expect(pair.move).toBeNull();expect(pair.pickTimer).toBe(150);
    const action=vi.fn(()=>s.match.release(pair,48,48));s.option(action);s.match.update();
    expect(action).toHaveBeenCalledTimes(1);expect(s.match.engagements).toHaveLength(0);expect(s.damage).not.toHaveBeenCalled();
  });

  it("requires the outside substitution query before starting a paired move",()=>{
    const s=setup(),pair=s.enter();s.players[0].body!.loc.bits=0;s.ticks(6);
    s.pads[0].setInput("a",true);s.match.update();
    expect(s.grapples.pending(s.players[0])).toBe("outside substitution");expect(pair.move).toBeNull();
    s.outside(287);s.match.update();expect(pair.move!.move.slot).toBe(287);expect(pair.kind).toBe("move");
  });

  it("walks both members once after seven held D-pad samples, including positioning samples",()=>{
    const s=setup();s.enter();s.pads[0].setInput("up",true);s.ticks(6);
    expect(s.players.slice(0,2).map(w=>w.body!.position.z)).toEqual([0,100]);
    s.players[0].rerun=true;s.players[1].rerun=true;s.match.update();
    expect(s.players.slice(0,2).map(w=>w.body!.position.z)).toEqual([6,106]);
    expect(s.players[0].input.sampleCount).toBe(7);expect(s.players[1].input.sampleCount).toBe(7);
  });

  it("preflights an end-code-6 lock-up before effects and reuses the same pair when setup becomes available",()=>{
    const s=setup({endLockup:true}),pair=s.enter();s.ticks(6);s.pads[0].setInput("a",true);s.match.update();
    const old=pair.move!;s.lockReady(false);s.ticks(4);
    expect(old.finished).toBe(false);expect(s.damage).not.toHaveBeenCalled();expect(s.players[0].state).toBe(85);
    expect(s.grapples.pending(s.players[0])).toBe("lock-up setup");
    s.lockReady(true);s.match.update();expect(s.players[0].engagement).toBe(pair);expect(pair.kind).toBe("lockup");expect(pair.move).toBeNull();
    expect(s.players.slice(0,2).map(w=>w.state)).toEqual([81,82]);expect(pair.pickTimer).toBe(150);
    expect(s.damage).toHaveBeenCalledTimes(1);expect(old.finished).toBe(true);
  });
});
