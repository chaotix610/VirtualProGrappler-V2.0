/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/strikeCounters.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { AnimationPlayer } from "./animation";
import type { Engagement } from "./Engagement";
import { clampLockupTravel } from "./frontLockup";
import { rotate } from "./geometry";
import type { RingGeometry } from "./geometry";
import { BUTTON } from "./input/buttons";
import type { GuardAnswer } from "./guardRules";
import { kickCatchLimit } from "./guardRules";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { PairedMoves } from "./pairedMoves";
import type { PairedMoveOptions } from "./pairedMoves";
import type { StateRegistry } from "./stateRegistry";
import type { Wrestler } from "./Wrestler";

interface Catch { readonly catcher:Wrestler;readonly kicker:Wrestler;readonly limit:number;age:number;lastTick:number }
export interface StrikeCounterOptions extends PairedMoveOptions {
  readonly states:StateRegistry;
  readonly special:(w:Wrestler)=>boolean;
  readonly geometry?:RingGeometry;
}

export class StrikeCounters {
  readonly moves:PairedMoves;
  private readonly catches=new WeakMap<Engagement,Catch>();
  constructor(private readonly options:StrikeCounterOptions) {
    this.moves=new PairedMoves(options);
    for(const [id,name] of [[100,"strike counter"],[101,"strike countered"]] as const) {
      options.states.define({id,name,parent:"Engaged.Counters",paired:true,enter:w=>this.moves.enter(w),update:(w,m)=>this.moves.update(w,m)});
    }
    for(const [id,name] of [[105,"catching a kick"],[106,"kick caught"]] as const) {
      options.states.define({id,name,parent:"Engaged.Counters",paired:true,
        // VPG design: KICK-CATCH-SPEC KC-D2 and KC-D5. Loop and snap only the kicker's pose.
        enter:w=>{
          w.body!.animation=new AnimationPlayer(options.clips.get(id===105?11888:11889),true,false);
          w.frame=0;
          if(id===106)w.body!.commitPose(true);
        },
        update:(w,m)=>{
          const state=w.state;
          this.waiting(w,m);
          if(w.state===state) {
            const animation=w.body!.animation!;
            animation.advance();
            w.frame=animation.frame;
            options.afterUpdate(w,m,"shared");
          }
        }});
    }
  }

  counter(attacker:Wrestler,defender:Wrestler,answer:Exclude<GuardAnswer,{kind:"hit"}|{kind:"block"}>,match:Match):void {
    if(answer.kind==="evade")throw new Error("State 144 needs its separate evasion selector");
    if(answer.kind==="counter") {
      this.moves.start(answer.owner==="attacker"?attacker:defender,answer.slot,defender,attacker,match,100,101);
      return;
    }
    // VPG design: KICK-CATCH-SPEC KC-D3 and KC-D5. Anchor the catcher and snap the kicker.
    const catcher=defender.body!,kicker=attacker.body!;
    const placement=this.options.placement(11889);
    const offset=rotate(placement.translation,catcher.yaw);
    const end={x:catcher.position.x+offset.x,z:catcher.position.z+offset.z};
    // VPG design: KICK-CATCH-SPEC KC-D6. Fit both roots in the ring before snapping.
    const geometry=this.options.geometry;
    const sharedSurface=catcher.loc.bits&kicker.loc.bits;
    if(geometry && (sharedSurface&LOCATION.RING) && !(sharedSurface&LOCATION.FLOOR)) {
      const shift=clampLockupTravel(geometry,catcher.position,end,{x:0,z:0});
      catcher.position.x+=shift.x;catcher.position.z+=shift.z;
      end.x+=shift.x;end.z+=shift.z;
    }
    kicker.position.x=end.x;kicker.position.z=end.z;
    kicker.yaw=catcher.yaw+placement.yaw;
    for(const body of [catcher,kicker]) {
      body.previousPosition={...body.position};
      body.previousYaw=body.yaw;
    }
    const pair=match.pair("counter",defender,105,attacker,106);
    this.catches.set(pair,{catcher:defender,kicker:attacker,limit:kickCatchLimit(this.options.special(attacker)),age:0,lastTick:-1});
    // VPG design: KICK-CATCH-SPEC KC-D7. Special! starts its follow-up immediately.
    if(answer.immediateSlot===185)this.followUp(pair,defender,185,defender,attacker,match);
  }

  catchAge(pair:Engagement):number {return this.catch(pair).age;}

  private waiting(w:Wrestler,match:Match):void {
    const pair=w.engagement!,caught=this.catch(pair);
    w.body!.previousPosition={...w.body!.position};
    w.body!.previousYaw=w.body!.yaw;
    // The catcher's input was sampled in this turn; never read the partner's future pad.
    if(w!==caught.catcher || caught.lastTick===match.tick)return;
    caught.lastTick=match.tick;
    if(this.options.special(w)) {this.followUp(pair,w,185,w,caught.kicker,match);return;}
    const a=Boolean(w.pad.pressed&BUTTON.A),b=Boolean(w.pad.pressed&BUTTON.B);
    if(a || b) {
      // VPG decision, REVERSALS §6: A takes priority when both press edges are present.
      const slot=a?183:184;
      this.followUp(pair,w,slot,w,caught.kicker,match);return;
    }
    if(++caught.age>=caught.limit)this.followUp(pair,caught.kicker,182,caught.kicker,caught.catcher,match);
  }
  private followUp(pair:Engagement,owner:Wrestler,slot:number,actor:Wrestler,receiver:Wrestler,match:Match):void {
    this.moves.start(owner,slot,actor,receiver,match,100,101,pair);
  }
  private catch(pair:Engagement):Catch {
    const caught=this.catches.get(pair);if(!caught)throw new Error("No kick-catch clock");return caught;
  }
}
