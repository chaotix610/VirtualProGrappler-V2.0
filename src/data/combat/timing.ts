/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/timing.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import text from "#data/reference/no-mercy/nm-move-timing.csv?raw";
import { csvNumber, researchCsv } from "./researchCsv";
import type { AnimationTiming } from "./types";

const timings=new Map<number,AnimationTiming>();
for (const row of researchCsv(text)) {
  const n=(field:string)=>csvNumber(row,field);
  const file=n("anim_file");
  const hex=row.toki1_hex;
  if (!/^(?:[\da-f]{2}){20,}$/i.test(hex)) throw new Error(`Invalid timing bytes for ${file}`);
  const csvTurn=n("end_angle_deg");
  // The CSV stores an unsigned heading. GLB yaw rotates the other way (§6, recovery source packet).
  const endTurn=csvTurn>=180 ? 360-csvTurn : 0-csvTurn;
  const timing:AnimationTiming=Object.freeze({
    file,length:n("length_half_frames"),endCode:n("end_code"),endTurn,
    repeat:Boolean(n("repeat_flag")),locationCode:n("location_after_t0_low"),
    windowBegin:n("window_begin_effective"),windowEnd:n("window_end_effective"),reversalFrame:n("t9_reversal_frame_effective"),
    rawBytes:Object.freeze(Array.from({length:20},(_,index)=>parseInt(hex.slice(index*2,index*2+2),16))),
  });
  const previous=timings.get(file);
  if (previous && JSON.stringify(previous)!==JSON.stringify(timing)) throw new Error(`Conflicting gameplay timings for animation ${file}`);
  timings.set(file,timing);
}
export const animationTimings:ReadonlyMap<number,AnimationTiming>=timings;
