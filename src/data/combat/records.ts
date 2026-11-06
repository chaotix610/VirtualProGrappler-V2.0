/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/records.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import text from "#data/reference/no-mercy/nm-move-data.csv?raw";
import { csvNumber, researchCsv } from "./researchCsv";
import type { MoveRecord, Part } from "./types";

function part(value:string): Part {
  if (!["head","body","arms","legs","flying"].includes(value)) throw new Error(`Unknown damage part: ${value}`);
  return value as Part;
}

export const moveRecords: ReadonlyMap<number, MoveRecord> = new Map(researchCsv(text).map(row => {
  const n=(field:string)=>csvNumber(row,field);
  const flagsSet=new Set(row.flags_set.split(";").filter(Boolean));
  const record: MoveRecord = Object.freeze({
    id:n("record_index"),key:row.aki_key,name:row.name,
    actorFile:row.attacker_anim_file ? n("attacker_anim_file") : null,
    receiverFile:row.receiver_anim_file ? n("receiver_anim_file") : null,
    baseDamage:n("base_damage"),specialDamage:n("special_damage"),specialDamageIfPreviousRecord:n("special_damage_if_previous_record"),
    knockoutChance:n("knockout_chance"),bleedChance:n("bleed_chance"),
    ownSpiritGain:n("own_spirit_gain"),theirSpiritChange:n("their_spirit_change"),diveMissSpirit:n("missed_spirit_change"),
    pinChance:n("pin_chance"),linkSlot:n("link_slot"),technicalNoHealthLoss:Boolean(n("technical_no_health_loss")),
    noReturnToStance:flagsSet.has("no_return_to_stance"),
    worksOnGiant:flagsSet.has("works_on_a_giant"),
    reversible:flagsSet.has("reversible"),
    submission:flagsSet.has("submission"),
    ropeBreakApplies:flagsSet.has("rope_break_applies"),
    endsInPin:flagsSet.has("ends_in_a_pin"),
    noCrawlToTheRopes:flagsSet.has("no_crawl_to_the_ropes"),
    ignoresTheRopes:flagsSet.has("ignores_the_ropes"),
    partUsed:part(row.part_used),partHit:part(row.part_hit),
    jointDamage:Object.freeze(["head_damage","body_damage","arm_damage","leg_damage","flying_damage"].map(n)),
    strikePoints:Object.freeze(["attack_with_joint","connect_point_1","connect_point_2"].map(n)),
    reactionClass:n("strike_reaction_1"),specialReactionIndex:n("strike_reaction"),
    diveAimJoint:n("attack_to_joint"),diveReach:n("fly_target"),flags:n("flags_hex"),
  });
  return [record.id,record];
}));
