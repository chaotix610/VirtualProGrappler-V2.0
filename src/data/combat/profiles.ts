/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/profiles.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import source from "#data/reference/no-mercy/_all-wrestlers.json";
import type { Profile } from "./types";

export const rosterSource=source.wrestlers;
export const profiles:readonly Profile[]=Object.freeze(rosterSource.map(wrestler=>{
  const fields=wrestler.profile.allParams;
  const raw=Array<number>(49);
  if (fields.length!==49 || new Set(fields.map(field=>field.index)).size!==49) throw new Error(`Invalid profile fields for ${wrestler.id}`);
  for (const field of fields) {
    if (field.index<0 || field.index>=49 || !Number.isInteger(field.value) || field.value<field.min || field.value>field.max) throw new Error(`Invalid profile field ${wrestler.id}/${field.index}`);
    raw[field.index]=field.value;
  }
  const weightCode=wrestler.profile.weightRaw;
  // REVERSALS §2.5: reserved codes are effective weights, not literal pounds.
  const reserved:Readonly<Record<number,number>>={500:120,501:140,502:300,503:120};
  const weightLb=reserved[weightCode] ?? weightCode+100;
  const weightFactor=Math.floor((weightLb-100)/42);
  const effectiveCode=weightLb-100;
  const weightClass=effectiveCode<131 ? 0x400 : effectiveCode<300 ? 0x800 : 0x1000;
  const parameters=[...raw];
  parameters[21]=weightFactor;
  parameters[45]=((parameters[45]&~0x1c00)|weightClass)>>>0;
  return Object.freeze({id:wrestler.id,name:wrestler.profile.fullName,rosterIndex:wrestler.rosterIndex,
    costumeIndices:Object.freeze([...wrestler.costumeIndices]),sourceParameters:Object.freeze(raw),parameters:Object.freeze(parameters),weightLb,weightFactor,weightClass});
}));
