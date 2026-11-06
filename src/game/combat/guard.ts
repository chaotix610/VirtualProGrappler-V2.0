/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/guard.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { guardFile } from "./guardRules";
import { BUTTON } from "./input/buttons";
import type { Match } from "./Match";
import type { StateRegistry } from "./stateRegistry";
import type { Wrestler } from "./Wrestler";

interface GuardClock { age:number; release:number|null; resume:boolean }
export interface GuardOptions {
  readonly states:StateRegistry;
  readonly clips:ClipLibrary;
  readonly faceFocus:(w:Wrestler,match:Match)=>void;
  readonly injury:(w:Wrestler)=>{limb:number|null;stamina:number};
  /** Engine-record-3 effect, not move record 3. Spirit implementation arrives in milestone 6. */
  readonly blockSpirit:(w:Wrestler,amount:1,match:Match)=>void;
  readonly afterUpdate?:(w:Wrestler,match:Match)=>void;
}

/** REVERSALS §5: guard and block clocks; counters are selected by guardRules. */
export class Guard {
  private readonly clocks=new WeakMap<Wrestler,GuardClock>();
  constructor(private readonly options:GuardOptions) {
    options.states.define({id:76,name:"guarding",parent:"Control.Defending",
      enter:w=>{
        const old=this.clocks.get(w);
        // Only the <3 counter window and >=5 release gate read this age.
        // Five represents the source's "high" age after a block in both comparisons.
        this.clocks.set(w,old?.resume?{age:Math.max(5,old.age),release:null,resume:false}:{age:0,release:null,resume:false});
        this.play(w,this.file(w,false),true);
      },update:(w,m)=>{this.beforeUpdate(w);this.guarding(w,m);options.afterUpdate?.(w,m);}});
    options.states.define({id:77,name:"blocking a strike",parent:"Control.Defending",
      enter:w=>this.play(w,this.file(w,true),false),update:(w,m)=>{
        this.beforeUpdate(w);
        if(this.advance(w)) {
          options.blockSpirit(w,1,m);
          this.clock(w).resume=true;
          m.setState(w,76);
        }
        options.afterUpdate?.(w,m);
      }});
  }

  start(w:Wrestler,match:Match):void {
    if(w.state!==1)throw new Error("Start guarding from standing state 1");
    match.setState(w,76);
  }
  block(w:Wrestler,match:Match):void {
    const same=w.state===77;
    match.blockStrike(w);
    if(same)this.restartBlock(w);
  }
  restartBlock(w:Wrestler):void {
    if(w.state!==77)throw new Error("Restart only a block reaction");
    this.play(w,this.file(w,true),false);
  }
  age(w:Wrestler):number {return this.clock(w).age;}

  private beforeUpdate(w:Wrestler):void {
    const b=w.body!;b.previousPosition={...b.position};b.previousYaw=b.yaw;
  }

  private guarding(w:Wrestler,match:Match):void {
    const clock=this.clock(w);
    this.options.faceFocus(w,match);
    if(clock.release===null && clock.age>=5 && !(w.pad.down&BUTTON.R)) {
      clock.release=6;
      const injury=this.options.injury(w);
      this.play(w,injury.limb!==null && injury.stamina<15?11746+injury.limb:11737+w.body!.movementStyle,true);
    }
    this.advance(w);
    if(clock.release!==null) {
      if(--clock.release===0)match.setState(w,1);
    } else clock.age++;
  }
  private file(w:Wrestler,blocking:boolean):number {
    if(!w.body)throw new Error("Guarding requires a body");
    const injury=this.options.injury(w);
    return guardFile(w.body.movementStyle,injury.limb,injury.stamina,blocking);
  }
  private play(w:Wrestler,file:number,loop:boolean):void {
    if(!w.body)throw new Error("Guarding requires a body");
    w.body.animation=new AnimationPlayer(this.options.clips.get(file),loop,false);w.frame=0;
  }
  private advance(w:Wrestler):boolean {
    const player=w.body!.animation!;player.advance();w.frame=player.frame;return player.done;
  }
  private clock(w:Wrestler):GuardClock {
    const clock=this.clocks.get(w);if(!clock)throw new Error("No active guard clock");return clock;
  }
}
