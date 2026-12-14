/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/grappleRules.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it } from "vitest";
import { grappleDirection, grabTiming, inGrabWindow, lockupMoveSlot, lockupOptionAvailable, lockupPick, lockupPickDuration, projectLockupPick } from "../../src/game/combat/grappleRules";
import type { GrappleDirection, LockupHold } from "../../src/game/combat/grappleRules";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { STATE } from "../../src/game/combat/types";
import { Engagement } from "../../src/game/combat/Engagement";
import { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad } from "../../src/game/VirtualController";
import type { VirtualInput } from "../../src/game/VirtualController";

function input(buttons:readonly VirtualInput[],hold:Partial<LockupHold>={}) {
  const source=new VirtualPad(),actor=new Wrestler(0,{source}),receiver=new Wrestler(1);
  const pair=new Engagement("lockup",actor,receiver);Object.assign(pair.hold,hold);
  for(const button of buttons)source.setInput(button,true);
  actor.sampleInput();
  return {source,actor,receiver,pair,pick:(companion=false,ropeThrow=false)=>lockupPick(pair,actor.pad,companion,ropeThrow)};
}

const front: LockupHold = {
  strong:false,back:false,turnbuckle:false,defenderOnApron:false,attackerOnApron:false,
  specialAtGrab:false,specialRequested:false,
};
const directions:readonly GrappleDirection[]=[0,1,2,3];

describe("lock-up virtual-pad selection",()=>{
  it.each([
    ["up","right",2,3],["up","left",2,3],["down","right",3,4],["down","left",3,4],
  ] as const)("uses the vertical row for %s + %s",(vertical,horizontal,direction,slot)=>{
    const s=input([vertical,horizontal,"a"]);
    expect(grappleDirection(s.actor.pad)).toBe(direction);
    expect(s.pick()).toEqual({kind:"move",choice:{owner:s.actor,slot,stolen:false}});
  });

  it("resolves opposing directions through the virtual pad before choosing a row",()=>{
    const s=input(["up","down","left","right","a"]);
    expect(grappleDirection(s.actor.pad)).toBe(3);
    s.source.setInput("down",false);s.actor.sampleInput();
    expect(grappleDirection(s.actor.pad)).toBe(2);
  });

  it.each([
    [["a","b","cRight","cUp","l","cDown"],"option",BUTTON.C_DOWN,11,12],
    [["a","b","cRight","cUp","l"],"option",BUTTON.L,62,63],
    [["a","b","cRight","cUp"],"option",BUTTON.C_RIGHT,STATE.STRENGTH_ENTRY_ACTOR,STATE.STRENGTH_ENTRY_RECEIVER],
    [["a","b","cRight"],"option",BUTTON.C_RIGHT,STATE.STRENGTH_ENTRY_ACTOR,STATE.STRENGTH_ENTRY_RECEIVER],
    [["cLeft","cRight","a","b"],"option",BUTTON.C_RIGHT,STATE.STRENGTH_ENTRY_ACTOR,STATE.STRENGTH_ENTRY_RECEIVER],
    [["cLeft","a","b"],"option",BUTTON.C_LEFT,STATE.LOCKUP_SPIN_ACTOR,STATE.LOCKUP_SPIN_RECEIVER],
    [["a","b"],"move",null,1,null],
    [["b"],"move",null,5,null],
  ] as const)("prioritizes simultaneous %j",(buttons,kind,button,actorState,receiverState)=>{
    const s=input(buttons);
    expect(s.pick()).toEqual(kind==="move" ? {kind,choice:{owner:s.actor,slot:actorState,stolen:false}} :
      {kind,button,actorState,receiverState});
  });

  it("gives finisher steal priority over positional options and retains the defender's moveset owner",()=>{
    for(const back of [false,true]) {
      const s=input(["a","b","cDown","l","cUp","cRight"],{strong:true,specialAtGrab:true,back});
      expect(s.pick()).toEqual({kind:"move",choice:{owner:s.receiver,slot:back?81:70,stolen:true}});
      expect(s.pick(true)).toEqual(back ? {kind:"move",choice:{owner:s.actor,slot:77,stolen:false}} :
        {kind:"option",button:BUTTON.C_DOWN,actorState:11,receiverState:12});
    }
    for(const hold of [{strong:false,specialAtGrab:true},{strong:true,specialAtGrab:false}]) {
      expect(input(["a","b","cDown"],hold).pick()).toMatchObject({kind:"option",button:BUTTON.C_DOWN});
    }
  });

  it("skips ineligible back options before picking a move",()=>{
    expect(input(["a","cDown"],{back:true}).pick()).toMatchObject({kind:"move",choice:{slot:73}});
    expect(input(["a","l","cUp"],{back:true}).pick()).toMatchObject({kind:"move",choice:{slot:73}});
    expect(input(["a","l"],{back:true}).pick()).toMatchObject({kind:"move",choice:{slot:73}});
  });

  it("projects spins only for ordinary front and back holds with room", () => {
    const context = { hasCornerAnchor: false, actorCapabilities: null, recent: BUTTON.C_LEFT, down: 0,
      tilted: false, defenderCompanion: false };
    for (const back of [false, true]) for (const floor of [false, true]) {
      const hold = { ...front, back };
      expect(projectLockupPick({ ...context, hold, floor })).toMatchObject({
        kind: "option", button: BUTTON.C_LEFT, actorState: STATE.LOCKUP_SPIN_ACTOR, receiverState: STATE.LOCKUP_SPIN_RECEIVER,
      });
    }
    for (const hold of [{ turnbuckle: true }, { attackerOnApron: true }, { defenderOnApron: true }]) {
      expect(lockupOptionAvailable({ ...front, ...hold }, BUTTON.C_LEFT, { hasCornerAnchor: true })).toBe(false);
      expect(lockupOptionAvailable({ ...front, ...hold }, BUTTON.C_LEFT, { hasCornerAnchor: false, hasRopeAnchor: true })).toBe(false);
    }
    expect(projectLockupPick({ ...context, hold: front, floor: true, spinFits: false, recent: BUTTON.C_LEFT | BUTTON.A }))
      .toMatchObject({ kind: "move", slot: 1 });
  });

  it("MR-D1 permits C-Down in front ring holds with a corner or rope-lean anchor",()=>{
    const hold = {...front,turnbuckle:true};
    const rope = {hasCornerAnchor:false,hasRopeAnchor:true};
    expect(lockupOptionAvailable(hold,BUTTON.C_DOWN,rope)).toBe(true);
    expect(lockupOptionAvailable(hold,BUTTON.C_DOWN,{hasCornerAnchor:true})).toBe(true);
    expect(lockupOptionAvailable(hold,BUTTON.C_DOWN,{hasCornerAnchor:false})).toBe(false);
    expect(lockupOptionAvailable(hold,BUTTON.C_DOWN,{...rope,floor:true})).toBe(false);
    expect(lockupOptionAvailable({...hold,back:true},BUTTON.C_DOWN,rope)).toBe(false);
    expect(lockupOptionAvailable({...hold,attackerOnApron:true},BUTTON.C_DOWN,rope)).toBe(false);
    expect(lockupOptionAvailable({...hold,defenderOnApron:true},BUTTON.C_DOWN,rope)).toBe(false);
    for (const button of [BUTTON.L,BUTTON.C_UP,BUTTON.C_RIGHT]) {
      expect(lockupOptionAvailable(hold,button,rope)).toBe(false);
    }
    const s=input(["cDown"],hold);
    s.pair.ropeLeanSide=0;
    expect(s.pick()).toEqual({kind:"option",button:BUTTON.C_DOWN,actorState:11,receiverState:12});
  });

  it("picks an eligible rope throw below finisher steal, C-Down and L, and above A/B",()=>{
    expect(input(["a","b","cUp"],{strong:true,specialAtGrab:true}).pick(false,true)).toMatchObject({kind:"move",choice:{stolen:true}});
    expect(input(["cDown","l","cUp","a"]).pick(false,true)).toMatchObject({kind:"option",button:BUTTON.C_DOWN});
    expect(input(["l","cUp","a"]).pick(false,true)).toMatchObject({kind:"option",button:BUTTON.L});
    expect(input(["cUp","a","b"]).pick(false,true)).toEqual({kind:"option",button:BUTTON.C_UP,actorState:81,receiverState:82});
    expect(input(["cUp","cRight","b"]).pick(false,true)).toMatchObject({kind:"option",button:BUTTON.C_UP});
    expect(input(["cUp","a","b"]).pick()).toMatchObject({kind:"move",choice:{slot:1}});
  });

  it("breaks off only for R alone and gives an A press one update of grace",()=>{
    expect(input(["r"]).pick()).toEqual({kind:"release"});
    expect(input(["r","up"]).pick()).toEqual({kind:"none"});
    const s=input(["a"]);s.source.setInput("a",false);s.actor.sampleInput();
    expect(s.pick()).toMatchObject({kind:"move",choice:{slot:1}});
    s.actor.sampleInput();expect(s.pick()).toEqual({kind:"none"});
  });

  it("latches a stick request only for a strong grab that started in Special!",()=>{
    for(const hold of [{strong:false,specialAtGrab:true},{strong:true,specialAtGrab:false},{strong:true,specialAtGrab:true}]) {
      const s=input([],hold);s.source.setInput("stickRight",true);s.actor.sampleInput();
      const pick=s.pick(),allowed=hold.strong && hold.specialAtGrab;
      expect(s.pair.hold.specialRequested).toBe(allowed);
      expect(pick).toEqual(allowed?{kind:"move",choice:{owner:s.actor,slot:70,stolen:false}}:{kind:"none"});
      s.source.setInput("stickRight",false);s.actor.sampleInput();
      expect(s.pick()).toEqual(pick);
    }
  });
});

describe("grab and lock-up numbers",()=>{
  it("uses 22/34 updates and the two inclusive 13–14/20–21 grab windows",()=>{
    expect(grabTiming(false).length).toBe(22);expect(grabTiming(true).length).toBe(34);
    expect([12,13,14,15].map(frame=>inGrabWindow(false,frame))).toEqual([false,true,true,false]);
    expect([19,20,21,22].map(frame=>inGrabWindow(true,frame))).toEqual([false,true,true,false]);
  });
  it("uses 150/210 updates and overrides either hold with 90 for a Special! defender",()=>{
    expect(lockupPickDuration(false,false)).toBe(150);expect(lockupPickDuration(true,false)).toBe(210);
    expect(lockupPickDuration(false,true)).toBe(90);expect(lockupPickDuration(true,true)).toBe(90);
  });
});

describe("REVERSALS §4.2 numeric lock-up table",()=>{
  it.each([
    [false,BUTTON.A,[1,2,3,4]], [false,BUTTON.B,[5,10,15,20]],
    [true,BUTTON.A,[25,30,35,40]], [true,BUTTON.B,[45,50,55,60]],
  ] as const)("front strong=%s button=%i selects all four directions",(strong,button,expected)=>{
    expect(directions.map(direction=>lockupMoveSlot({...front,strong},button,direction))).toEqual(expected);
  });
  it.each([
    [false,BUTTON.A,[73,74,74,74]], [false,BUTTON.B,[75,76,76,76]],
    [true,BUTTON.A,[77,78,78,78]], [true,BUTTON.B,[79,80,80,80]],
  ] as const)("back strong=%s button=%i collapses any direction to the second choice",(strong,button,expected)=>{
    expect(directions.map(direction=>lockupMoveSlot({...front,back:true,strong},button,direction))).toEqual(expected);
  });
  it.each([
    [false,false,BUTTON.A,108], [false,false,BUTTON.B,113], [false,true,BUTTON.A,118], [false,true,BUTTON.B,123],
    [true,false,BUTTON.A,130], [true,false,BUTTON.B,132], [true,true,BUTTON.A,134], [true,true,BUTTON.B,136],
  ] as const)("turnbuckle back=%s strong=%s button=%i selects slot %i regardless of direction",(back,strong,button,slot)=>{
    for(const direction of directions)expect(lockupMoveSlot({...front,turnbuckle:true,back,strong},button,direction)).toBe(slot);
  });
  it.each([
    [true,false,false,145], [true,false,true,146], [false,true,false,149], [false,true,true,150],
  ] as const)("apron defender=%s actor=%s strong=%s selects slot %i",(defenderOnApron,attackerOnApron,strong,slot)=>{
    for(const button of [BUTTON.A,BUTTON.B])for(const direction of directions) {
      expect(lockupMoveSlot({...front,defenderOnApron,attackerOnApron,strong},button,direction)).toBe(slot);
    }
  });
  it.each([
    [{},70], [{back:true},81], [{turnbuckle:true},128], [{turnbuckle:true,back:true},138],
    [{defenderOnApron:true},147], [{attackerOnApron:true},151],
  ] as const)("Special! for %j selects %i only with all three gates",(position,slot)=>{
    const hold={...front,...position,strong:true,specialAtGrab:true,specialRequested:true};
    expect(lockupMoveSlot(hold,null,0)).toBe(slot);
    expect(lockupMoveSlot({...hold,strong:false},null,0)).toBeNull();
    expect(lockupMoveSlot({...hold,specialAtGrab:false},null,0)).toBeNull();
    expect(lockupMoveSlot({...hold,specialRequested:false},null,0)).toBeNull();
  });
});
