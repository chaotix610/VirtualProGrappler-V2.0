/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/strikes.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { availableAttack, runningStrikeSlot, standingStrikeChoice } from "../../src/game/combat/attackSelection";
import { guardAnswer, guardCanRelease, guardFile, kickCatchLimit } from "../../src/game/combat/guardRules";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { InputHistory } from "../../src/game/combat/input/inputWords";
import { HIT, chooseReaction, endPosture, endState, ordinaryReactionFile, quickRecoveryChance, reactionWeights } from "../../src/game/combat/reactionRules";
import { hitFromBehind, inHitWindow, jointHitRadius, jointStrikeConnects, strikeDirection } from "../../src/game/combat/strikeGeometry";

describe("strike reaction tables (MOVE-SYSTEM §10.2)",()=>{
  const health=[128,64,32,0];
  const rows=(state:number,flags:number,hitCount=1)=>health.map(health=>reactionWeights({state,flags,hitCount,health}));
  it("keeps every weak standing hit-count/health cell and each strong/runner threshold",()=>{
    const light=[[900,800,700,550],[800,700,550,450],[700,550,450,400],[550,450,400,200]];
    for(let count=1;count<=4;count++)expect(rows(1,HIT.WEAK,count)).toEqual(light[count-1].map(p=>[p,1000-p,0]));
    expect(rows(1,HIT.STRONG)).toEqual([[0,900,100],[0,700,300],[0,500,500],[0,350,650]]);
    expect(rows(1,HIT.WEAPON)).toEqual(rows(1,HIT.STRONG));
    expect(rows(1,HIT.WEAPON_RUN)).toEqual(rows(1,HIT.STRONG));
    expect(rows(1,HIT.AT_RUNNER)).toEqual(Array(4).fill([0,300,700]));
    expect(rows(1,HIT.RUNNING)).toEqual(Array(4).fill([900,100,0]));
    expect(rows(1,0x40)).toEqual([[750,250,0],[600,400,0],[350,650,0],[250,750,0]]);
  });
  it("uses the separate running, doubled-over and dazed rows, including the approved repair",()=>{
    expect(rows(3,HIT.WEAK)).toEqual([[700,300,0],[600,400,0],[500,500,0],[300,700,0]]);
    expect(rows(4,HIT.STRONG)).toEqual([[0,600,400],[0,500,500],[0,350,650],[0,250,750]]);
    expect(rows(3,HIT.AT_RUNNER)).toEqual(Array(4).fill([0,300,700]));
    expect(rows(3,HIT.RUNNING)).toEqual(Array(4).fill([200,800,0]));
    expect(rows(51,HIT.WEAK)).toEqual([[850,150,0],[700,300,0],[500,500,0],[400,600,0]]);
    expect(rows(51,HIT.STRONG)).toEqual([[0,400,600],[0,300,700],[0,200,800],[0,100,900]]);
    expect(rows(51,HIT.RUNNING)).toEqual(Array(4).fill([400,600,0]));
    expect(rows(50,HIT.STRONG)).toEqual([[0,300,700],[0,200,800],[0,100,900],[0,50,950]]);
    expect(rows(50,HIT.WEAK)).toEqual([[850,150,0],[600,300,100],[500,200,300],[500,300,200]]);
    expect(rows(50,HIT.RUNNING)).toEqual(Array(4).fill([200,800,0]));
    expect(rows(50,HIT.AT_RUNNER)).toEqual(Array(4).fill([0,0,1000]));
    expect(rows(51,HIT.AT_RUNNER)).toEqual(Array(4).fill([0,0,1000]));
  });
  it("uses inclusive shared-chance boundaries, with no roll for unconditional heavy",()=>{
    const s={state:50,health:32,hitCount:1,flags:HIT.WEAK};
    for(const [roll,size] of [[0,"light"],[500,"light"],[501,"stagger"],[700,"stagger"],[701,"heavy"],[999,"heavy"]] as const) {
      const draw=vi.fn(()=>roll); expect(chooseReaction(s,{draw})).toBe(size); expect(draw).toHaveBeenCalledTimes(1);
    }
    const draw=vi.fn(()=>0);
    expect(chooseReaction({...s,flags:HIT.AT_RUNNER},{draw})).toBe("heavy");expect(draw).not.toHaveBeenCalled();
    expect(chooseReaction({...s,state:1,flags:HIT.STRONG},{draw})).toBe("stagger");
  });
  it("changes health rows exactly at 128/64/32 and rejects invalid hit counts",()=>{
    const s={state:1,hitCount:1,flags:HIT.WEAK};
    expect([255,128,127,64,63,32,31,0].map(health=>reactionWeights({...s,health})[0])).toEqual([900,900,800,800,700,700,550,550]);
    expect(()=>reactionWeights({...s,health:-1})).toThrow(RangeError);
    expect(()=>reactionWeights({...s,health:255,hitCount:0})).toThrow(RangeError);
  });
  it("selects class/behind/low-health files without conflating animation end codes with states",()=>{
    expect(Array.from({length:7},(_,i)=>ordinaryReactionFile("light",i,255,false))).toEqual([12531,12533,12535,12537,12575,12539,12531]);
    expect(Array.from({length:7},(_,i)=>ordinaryReactionFile("heavy",i,100,false))).toEqual([12565,12567,12569,12571,12571,12569,12573]);
    expect(ordinaryReactionFile("heavy",0,99,true)).toBe(12580);
    expect(ordinaryReactionFile("stagger",4,20,true)).toBe(12544);
    expect(ordinaryReactionFile("stagger",4,20,false)).toBe(12543);
    expect(endState(46)).toBe(49);expect(endPosture(46)).toEqual({lying:true,faceDown:false,sitting:false});
    expect(endPosture(45)).toEqual({lying:true,faceDown:true,sitting:true});
    expect([0,1,2,13,49,3,4,7,8,10,55].map(endState)).toEqual([48,48,48,48,48,51,50,24,24,52,1]);
  });
  it("uses only the approved type-7 quick-recovery probability",()=>{
    expect(quickRecoveryChance(128,0,false)).toBe(62.5);
    expect(quickRecoveryChance(127,0,false)).toBe(125);
    expect(quickRecoveryChance(127,50,false)).toBe(62.5);
    expect(quickRecoveryChance(127,61,false)).toBe(0);
    expect(quickRecoveryChance(127,0,true)).toBe(0);
  });
});

describe("standing/running slot choices",()=>{
  const words=(down:number,updates=1)=>{
    const input=new InputHistory();let pad=input.sample({down,pressed:down,stick:{x:0,y:0}});
    for(let i=1;i<updates;i++)pad=input.sample({down,pressed:0,stick:{x:0,y:0}});
    return {input,pad};
  };
  it("waits for the 8-sample decision, then chooses numeric close/alternate/combined strong slots",()=>{
    expect(standingStrikeChoice(words(BUTTON.B,7).pad,99,false)).toBeNull();
    expect(standingStrikeChoice(words(BUTTON.B,8).pad,99,false)).toEqual({state:35,slot:186});
    expect(standingStrikeChoice(words(BUTTON.B|BUTTON.LEFT,8).pad,99,false)).toEqual({state:35,slot:188});
    expect(standingStrikeChoice(words(BUTTON.B|BUTTON.A|BUTTON.LEFT,8).pad,99,false)).toEqual({state:35,slot:190});
    expect(standingStrikeChoice(words(BUTTON.B,8).pad,100,false)).toEqual({state:34,slot:174});
    expect(standingStrikeChoice(words(BUTTON.B,8).pad,200,true)).toEqual({state:35,slot:186});
  });
  it("handles entirely-between-sample taps, the 100-unit boundary and runner precedence",()=>{
    const input=new InputHistory();
    const pad=input.sample({down:0,pressed:BUTTON.B,stick:{x:0,y:0}});
    expect(standingStrikeChoice(pad,99,false)).toEqual({state:34,slot:172});
    expect(standingStrikeChoice(pad,100,false)).toEqual({state:34,slot:174});
    expect(standingStrikeChoice(pad,200,true)).toEqual({state:36,slot:205});
    const alternate=input.sample({down:BUTTON.RIGHT,pressed:BUTTON.B,stick:{x:0,y:0}});
    expect(standingStrikeChoice(alternate,99,false)).toEqual({state:34,slot:173});
    expect(standingStrikeChoice(alternate,100,false)).toEqual({state:34,slot:175});
  });
  it("uses aimed/rebounded bit 2 for running alternatives and the corner/tree overrides",()=>{
    const pad=words(BUTTON.B).pad,combined=words(BUTTON.B|BUTTON.A).pad;
    expect(runningStrikeSlot(pad,4,false,false)).toBe(192);
    expect(runningStrikeSlot(combined,4,false,false)).toBe(194);
    expect(runningStrikeSlot(pad,3,false,false)).toBe(196);
    expect(runningStrikeSlot(combined,3,false,false)).toBe(198);
    expect(runningStrikeSlot(pad,3,true,false)).toBe(200);
    expect(runningStrikeSlot(combined,3,true,false)).toBe(202);
    expect(runningStrikeSlot(combined,3,true,true)).toBe(204);
  });
  it("keeps all 53 repaired Chop assignments filled but unavailable as attacks",()=>{
    for(const repair of combatCatalog.rosterRepairs) {
      const w=combatCatalog.wrestlers.find(w=>w.profile.id===repair.wrestlerId)!;
      expect(w.moveset.slots.get(repair.slot)?.master).toBe(4760);
      expect(availableAttack(w.moveset,repair.slot,combatCatalog)).toBeNull();
    }
    const w=combatCatalog.wrestlers[0];
    const attack=availableAttack(w.moveset,172,combatCatalog)!;
    expect(attack.slot).toBe(172);expect(attack.master.noAnimation).toBe(false);
    expect(attack.master.record).toBe(attack.record.id);
    expect(availableAttack(w.moveset,0,combatCatalog)).toBeNull();
  });
});

describe("strike windows and model radii",()=>{
  it("normalizes 0/255 and includes both window endpoints",()=>{
    expect([0,1,2,19,20,21].map(f=>inHitWindow(f,0,255,20))).toEqual([false,true,true,true,true,false]);
    expect([2,3,4,5].map(f=>inHitWindow(f,3,4,20))).toEqual([false,true,true,false]);
    expect(inHitWindow(20,255,255,20)).toBe(true);
    expect(inHitWindow(0,3,4,20,24)).toBe(true);
  });
  it("uses the documented bone multipliers rather than the movement body radius",()=>{
    expect(Array.from({length:19},(_,i)=>jointHitRadius(i+1,10))).toEqual([13,7.5,6.25,5,7.5,10,10,10,10,10,15,10,10,10,7.5,15,10,10,10]);
    expect(jointHitRadius(5,20)).toBe(15);
    expect(()=>jointHitRadius(0,10)).toThrow(RangeError);
  });
  it("tests horizontal contact inclusively, only at head/pelvis, within a 180-unit height band",()=>{
    const pose=()=>Array.from({length:19},()=>({x:0,y:0,z:0}));
    const a=pose(),t=pose(),r=Array(19).fill(5);
    a[15]={x:10,y:180,z:0};
    expect(jointStrikeConnects([16],a,r,t,r)).toBe(true);
    a[15].x=10.001;expect(jointStrikeConnects([16],a,r,t,r)).toBe(false);
    a[15]={x:0,y:180.001,z:0};expect(jointStrikeConnects([16],a,r,t,r)).toBe(false);
    a[15].y=-0.001;expect(jointStrikeConnects([16],a,r,t,r)).toBe(false);
    a[15].y=0;t[0].x=100;t[4].x=100;
    expect(jointStrikeConnects([16],a,r,t,r)).toBe(false);
    expect(()=>jointStrikeConnects([20],a,r,t,r)).toThrow(RangeError);
  });
  it("averages yaw across the wrap and includes 90° in the from-behind half",()=>{
    const a={x:0,y:0,z:0},t={x:0,y:0,z:-10};
    expect(Math.abs(strikeDirection(179,a,t))).toBeCloseTo(179.5);
    expect(hitFromBehind(0,90)).toBe(true);expect(hitFromBehind(0,90.001)).toBe(false);
    expect(hitFromBehind(0,180)).toBe(false);
  });
});

describe("guard and strike-counter rules (REVERSALS §§5–6)",()=>{
  const guard={age:0,companion:false,special:false,spirit:50,location:1};
  const strike={state:34,slot:172,flags:HIT.WEAK,behind:false};
  it("uses the defender's punch counter/special, with age < 3 inclusive on updates 0/1/2",()=>{
    for(const age of [0,1,2])expect(guardAnswer(strike,{...guard,age})).toEqual({kind:"counter",actorState:100,receiverState:101,slot:180,owner:"defender"});
    expect(guardAnswer(strike,{...guard,special:true,spirit:100})).toMatchObject({slot:181});
    expect(guardAnswer(strike,{...guard,special:true,spirit:99})).toMatchObject({slot:180});
    expect(guardAnswer(strike,{...guard,age:3})).toEqual({kind:"block",state:77});
  });
  it("catches weak kicks, uses attacker-owned derived counters, and never counters 36/37",()=>{
    for(const slot of [174,175])expect(guardAnswer({...strike,slot},guard)).toEqual({kind:"catch",actorState:105,receiverState:106,immediateSlot:null});
    expect(guardAnswer({...strike,slot:174},{...guard,special:true})).toMatchObject({immediateSlot:185});
    for(const slot of [186,188,190,192,194,196,198,200,202])expect(guardAnswer({...strike,state:35,slot,flags:HIT.STRONG},guard)).toMatchObject({slot:slot+1,owner:"attacker"});
    for(const state of [36,37])expect(guardAnswer({...strike,state,slot:205},guard)).toEqual({kind:"block",state:77});
    expect(guardAnswer({...strike,state:7,slot:204},guard)).toEqual({kind:"block",state:77});
  });
  it("handles behind/companion/area gates and the unblockable flag without damage",()=>{
    expect(guardAnswer({...strike,behind:true},guard)).toEqual({kind:"hit"});
    expect(guardAnswer(strike,{...guard,companion:true})).toEqual({kind:"block",state:77});
    expect(guardAnswer(strike,{...guard,location:8})).toEqual({kind:"block",state:77});
    expect(guardAnswer({...strike,flags:HIT.NO_COUNT},guard)).toEqual({kind:"evade",state:144});
    expect(guardAnswer({...strike,flags:HIT.NO_COUNT},{...guard,location:8})).toEqual({kind:"evade",state:144});
    expect(guardAnswer({...strike,flags:HIT.NO_COUNT},{...guard,age:3})).toEqual({kind:"hit"});
  });
  it("keeps the 5-update minimum, the mapped 4-update block sets and 90/30 catch limits",()=>{
    expect([0,4,5,6].map(guardCanRelease)).toEqual([false,false,true,true]);
    expect(Array.from({length:7},(_,style)=>guardFile(style,null,50,false))).toEqual([11863,11864,11864,11864,11863,11863,11863]);
    expect(Array.from({length:4},(_,limb)=>guardFile(0,limb,14.99,true))).toEqual([11872,11873,11874,11875]);
    expect(guardFile(0,0,15,true)).toBe(11870);
    expect([kickCatchLimit(false),kickCatchLimit(true)]).toEqual([90,30]);
  });
});
