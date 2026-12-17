/**
 * The integration contract of docs/combat/CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md as exact text edits.
 *
 * `contractPlugin(repo, proposedPath)` is a Vite plugin that applies them in memory while modules load: the proposed
 * receiver placements replace the catalog rows of data/animations/animations.json, and every edit below replaces its
 * `find` text (which must occur exactly once at 8776e8ae) in its source file. Nothing is written to src/ or data/.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface Edit {
  readonly file: string; readonly decision: string; readonly find: string; readonly replace: string;
  /** Append `replace` to the end of the file (`find` is empty). */
  readonly append?: true;
}
interface Row { readonly id: string; readonly file: number; readonly placement: object }
interface Proposed {
  readonly rows: readonly Row[];
  readonly fitted: readonly { readonly continuation: number; readonly parent: number; readonly placement: readonly [number, number, number] | null }[];
}

const SPEC = "CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC";

/** CS-D1 / CS-D2: the new map in pairedHandoffs.ts (translations in cm, yaw in degrees), generated from proposed.json. */
export function fittedMapSource(fitted: Proposed["fitted"]): string {
  const byContinuation = new Map<number, string[]>();
  for (const { continuation, parent, placement } of fitted) {
    const value = placement ? `{ translation: { x: ${placement[0]}, y: 0, z: ${placement[1]} }, yaw: ${placement[2]} }` : "null";
    byContinuation.set(continuation, [...(byContinuation.get(continuation) ?? []), `[${parent}, ${value}]`]);
  }
  const rows = [...byContinuation].map(([file, parents]) => parents.length === 1 && parents[0].length < 60
    ? `  [${file}, new Map([${parents[0]}])],` : `  [${file}, new Map<number, PairPlacement | null>([\n${parents.map(p => `    ${p},`).join("\n")}\n  ])],`);
  return `
// UNVERIFIED: ${SPEC} CS-D1/CS-D2. Continuations that are not their parent's
// take but still start on its drawn pelvis: continuation actor file, then parent actor file. A placement replaces the
// receiver's catalog placement on that edge only.
export const fittedContinuationParents: ReadonlyMap<number, ReadonlyMap<number, PairPlacement | null>> = new Map<number, ReadonlyMap<number, PairPlacement | null>>([
${rows.join("\n")}
]);
`;
}

export const edits: readonly Edit[] = [
  {
    file: "src/game/combat/mat.ts", decision: "CS-D1",
    find: `import { sameTakeContinuationParents } from "../../data/combat/pairedHandoffs";`,
    replace: `import { fittedContinuationParents, sameTakeContinuationParents } from "../../data/combat/pairedHandoffs";`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D2",
    find: `        const placement = this.tryContinuationPlacement(continuation);
        if (!placement) {
          this.reportGap(move.actor, "hold continuation", match);`,
    replace: `        const placement = this.tryContinuationPlacement(continuation, move.actorClip.file);
        if (!placement) {
          this.reportGap(move.actor, "hold continuation", match);`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D2",
    find: `    const placement = this.tryContinuationPlacement(end.continuation);`,
    replace: `    const placement = this.tryContinuationPlacement(end.continuation, move.actorClip.file);`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D2",
    find: `  private tryContinuationPlacement(continuation: AttackMove): PairPlacement | null {
    try {
      this.options.clips.get(continuation.master.actorFile);
      this.options.clips.get(continuation.master.receiverFile);
      const placement = this.options.placement(continuation.master.receiverFile);`,
    replace: `  private tryContinuationPlacement(continuation: AttackMove, parentFile?: number): PairPlacement | null {
    try {
      this.options.clips.get(continuation.master.actorFile);
      this.options.clips.get(continuation.master.receiverFile);
      const fitted = parentFile === undefined ? null : fittedContinuationParents.get(continuation.master.actorFile)?.get(parentFile);
      const placement = fitted ?? this.options.placement(continuation.master.receiverFile);`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D1",
    find: `    if (!sameTakeContinuationParents.get(actorFile)?.has(move.actorClip.file)) return;
    const body = move.actor.body!;`,
    replace: `    const parentFile = move.actorClip.file;
    if (!sameTakeContinuationParents.get(actorFile)?.has(parentFile)
        && !fittedContinuationParents.get(actorFile)?.has(parentFile)) return;
    const body = move.actor.body!;`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D3",
    find: `    const drawn = rotate(body.animation!.localJoints()[0], body.yaw - move.actorClip.endTurn);`,
    replace: `    // VPG design: ${SPEC} CS-D3. The opener's end turn belongs to the exit to stance, not to the hold.
    body.yaw -= move.actorClip.endTurn;
    const drawn = rotate(body.animation!.localJoints()[0], body.yaw);`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D3",
    find: `    w.frame = player.frame;
    if (player.loop && player.frame === 0) b.yaw += player.clip.endTurn;
  }`,
    replace: `    w.frame = player.frame;
  }`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D4",
    find: `    const endpoints = rebase ? bodies.map(body => body.pelvis) : null;
    if (plan.kind === "immediate") {`,
    replace: `    // VPG design: ${SPEC} CS-D4. Standing-origin holds leave for 48/49 on the drawn pelvises too.
    const endpoints = rebase || plan.kind === "immediate" ? bodies.map(body => body.pelvis) : null;
    if (plan.kind === "immediate") {`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D4",
    find: `      const easePose = hold?.groundOpener ? bodies.map(body => body.preparePoseStepLimit(20)) : [];`,
    replace: `      const easePose = hold ? bodies.map(body => body.preparePoseStepLimit(20)) : [];`,
  },
  {
    file: "src/game/combat/mat.ts", decision: "CS-D6",
    find: `    if (pair.reversal.reversed) {
      const startReversal = this.tryPreparePairedMove(`,
    replace: `    if (pair.reversal.reversed) {
      // VPG design: ${SPEC} CS-D6. Fetch the fixed reversal's pair on demand, as for the openers below.
      const { moveset } = active.receiver;
      const reversal = moveset && availableAttack(moveset, choice.reversalSlot, this.options.catalog);
      const resources = reversal && this.options.groundMoveResources?.(pair, active.receiver, reversal);
      if (resources === "loading") return;
      if (resources === "missing") {
        this.reportGap(active.receiver, "ground reversal", match);
        return;
      }
      const startReversal = this.tryPreparePairedMove(`,
  },
  {
    file: "src/game/combat/locomotion.ts", decision: "CS-D9",
    find: `  private readonly finishingWhip = new WeakSet<Wrestler>();`,
    replace: `  private readonly finishingWhip = new WeakSet<Wrestler>();
  private readonly kneelRises = new WeakSet<Wrestler>();`,
  },
  {
    file: "src/game/combat/locomotion.ts", decision: "CS-D9",
    find: `        if (this.finishingWhip.has(w)) w.frame = this.body(w).animation!.frame;
        else this.play(`,
    replace: `        if (this.finishingWhip.has(w)) w.frame = this.body(w).animation!.frame;
        else if (this.kneelRises.delete(w)) this.play(w, 12157, false, true, true);
        else this.play(`,
  },
  {
    file: "src/game/combat/locomotion.ts", decision: "CS-D9",
    find: `  prepareWhipFollowThrough(w: Wrestler): void { this.finishingWhip.add(w); }`,
    replace: `  prepareWhipFollowThrough(w: Wrestler): void { this.finishingWhip.add(w); }

  /** Enter state 48 through the kneel-to-stand clip 12157. */
  prepareKneelRise(w: Wrestler): void { this.kneelRises.add(w); }`,
  },
  {
    file: "src/game/combat/strikeCombat.ts", decision: "CS-D9",
    find: `          return ()=>match.release(pair,end.actorState,end.receiverState);`,
    replace: `          // VPG design: ${SPEC} CS-D9. A ground reversal's winner ends
          // kneeling (end code 2); rise from that kneel, and keep both drawn pelvises.
          if(move.move.slot>=237 && move.move.slot<=251 && move.move.slot%2===1) {
            const bodies=[move.actor.body!,move.receiver.body!],pelvises=bodies.map(body=>body.pelvis);
            return ()=>{
              if(end.actorState===STATE.BACK_TO_STANCE && move.actorClip.endCode===2)options.motion.prepareKneelRise(move.actor);
              match.release(pair,end.actorState,end.receiverState);
              bodies.forEach((body,index)=>body.rebasePelvis(pelvises[index]));
            };
          }
          return ()=>match.release(pair,end.actorState,end.receiverState);`,
  },
  {
    file: "src/game/combat/matRules.ts", decision: "CS-D7",
    find: `    ? (atHead && !faceDown ? 55 : atHead ? 110 : 100)
    : atHead ? (faceDown ? 110 : 100) : (faceDown ? 115 : 140);`,
    replace: `    ? (atHead ? (faceDown ? 110 : 80) : (faceDown ? 100 : 130))
    : atHead ? (faceDown ? 110 : 100) : 140;`,
  },
];

const T = `VPG design: ${SPEC}`;

/** Spec §8: the unit tests that pin today's behaviour, changed to the proposal, and the new tests. */
export const testEdits: readonly Edit[] = [
  {
    file: "tests/combat/blendD9.test.ts", decision: "CS-D4",
    find: `    expect(quaternionDistance(oldRotation, receiver.poseChannels!.pelvisRotation)).toBeCloseTo(7.34, 2);`,
    replace: `    // ${T} CS-D4: every hold release eases the drawn pose (20 cm step limit).
    expect(quaternionDistance(oldRotation, receiver.poseChannels!.pelvisRotation)).toBeCloseTo(1.72, 2);`,
  },
  {
    file: "tests/combat/blendD9.test.ts", decision: "CS-D4",
    find: `    expect(quaternionDistance(before, rock.body!.poseChannels!.pelvisRotation)).toBeCloseTo(7.34, 2);`,
    replace: `    expect(quaternionDistance(before, rock.body!.poseChannels!.pelvisRotation)).toBeCloseTo(1.72, 2);`,
  },
  {
    file: "tests/combat/catalog.test.ts", decision: "CS-D2/CS-D5/CS-D8",
    find: `import groundGrapplePacket from "../../docs/animations/ground-grapples-packet/analysis.json";`,
    replace: `import continuationSeamsPacket from "../../docs/animations/continuation-seams-packet/analysis.json";
import groundGrapplePacket from "../../docs/animations/ground-grapples-packet/analysis.json";`,
  },
  {
    file: "tests/combat/catalog.test.ts", decision: "CS-D5/CS-D8",
    find: `    expect(groundGrapplePacket.proposed_data).toHaveLength(80);
    for (const proposal of groundGrapplePacket.proposed_data) {`,
    replace: `    expect(groundGrapplePacket.proposed_data).toHaveLength(80);
    // ${T} CS-D5/CS-D8 replace 34 of these rows.
    const superseded = new Map(continuationSeamsPacket.proposed_data.catalog_placements.map(row => [row.id, row.placement]));
    for (const proposal of groundGrapplePacket.proposed_data) {`,
  },
  {
    file: "tests/combat/catalog.test.ts", decision: "CS-D5/CS-D8",
    find: `      expect(placement).toEqual(proposal.placement);
      expect(["likely", "hypothesis"]).toContain(placement.status);`,
    replace: `      expect(placement).toEqual(superseded.get(proposal.catalog_id) ?? proposal.placement);
      expect(["likely", "hypothesis"]).toContain(placement.status);`,
  },
  {
    file: "tests/combat/catalog.test.ts", decision: "CS-D8",
    find: `    expect(groundGrappleClips(chyna, bostonCrab, combatCatalog)).toBeNull();`,
    replace: `    // ${T} CS-D8 promotes the feet / face-down class for human play only.
    expect(groundGrappleClips(chyna, bostonCrab, combatCatalog)).toEqual([16450, 16451, 16452, 16453]);
    expect(groundGrappleClips(chyna, bostonCrab, combatCatalog, { cpu: true })).toBeNull();`,
  },
  {
    file: "tests/combat/catalog.test.ts", decision: "CS-D2",
    find: `      [15220, [0, 0, 1.42], 180, [0, 1, 0, 0], "hypothesis"],`,
    replace: `      [15220, [0, 0, 0.95], 180, [0, 1, 0, 0], "hypothesis"], // ${T} CS-D2 (was 1.42).`,
  },
  {
    file: "tests/combat/catalog.test.ts", decision: "CS-D2/CS-D5/CS-D8", append: true, find: "",
    replace: `
describe("${SPEC} catalog rows", () => {
  it("applies every proposed row, never raw, keyed by id and file", () => {
    const entries = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
    const rows = continuationSeamsPacket.proposed_data.catalog_placements;
    expect(rows).toHaveLength(47);
    for (const row of rows) {
      expect(animationFileIds.get(row.file), String(row.file)).toBe(row.id);
      expect(entries.get(row.id)?.placement, row.id).toEqual(row.placement);
    }
  });
});
`,
  },
  {
    file: "tests/combat/mat.test.ts", decision: "CS-D1/CS-D3",
    find: `    { name: "Rolling Crutch Pin", opener: [14536, 14537], hold: [14578, 14579], states: [68, 69], z: 39, yaw: 0, sameTake: false },
  ])`,
    replace: `    // ${T} CS-D1: fitted parents start on the drawn pelvis like a same take.
    { name: "Rolling Crutch Pin", opener: [14536, 14537], hold: [14578, 14579], states: [68, 69], z: 39, yaw: 0, sameTake: true },
    { name: "Knee Strikes 01", opener: [13333, 13334], hold: [13335, 13336], states: [72, 73], z: 65, yaw: 180, sameTake: true },
  ])`,
  },
  {
    file: "tests/combat/mat.test.ts", decision: "CS-D3",
    find: `    expect(body.yaw).toBeCloseTo(startYaw + clip.endTurn, 6);
    if (sameTake) {`,
    replace: `    // ${T} CS-D3: the opener's end turn belongs to the exit to stance, not to the hold.
    expect(body.yaw).toBeCloseTo(startYaw, 6);
    if (sameTake) {`,
  },
  {
    file: "tests/combat/mat.test.ts", decision: "CS-D3",
    find: `    expect(target.position.z - body.position.z).toBeCloseTo(offset.z, 2);
    expect(angleDifference(target.yaw, body.yaw + yaw)).toBeCloseTo(0, 2);
  });`,
    replace: `    expect(target.position.z - body.position.z).toBeCloseTo(offset.z, 2);
    expect(angleDifference(target.yaw, body.yaw + yaw)).toBeCloseTo(0, 2);
    // CS-D3: no turn at the loop wraps either, for as long as the loop plays.
    for (let update = 0; update < 2 * body.animation!.clip.length && body.animation!.clip.file === hold[0]; update++) {
      match.update();
      if (body.animation!.clip.file === hold[0]) expect(body.yaw).toBeCloseTo(startYaw, 6);
    }
  });`,
  },
  {
    file: "tests/combat/mat.test.ts", decision: "CS-D1",
    find: `  it("keeps the standing Reverse Armbar actor root when entering the hold", () => {`,
    replace: `  it("starts the standing Reverse Armbar hold on the opener's drawn pelvis (CS-D1)", () => {`,
  },
  {
    file: "tests/combat/mat.test.ts", decision: "CS-D1",
    find: `    expect(actor.body!.position).toEqual(root);
    expect(actor.body!.pelvis.x).toBeCloseTo(root.x + 50);`,
    replace: `    // ${T} CS-D1: the fixture opener draws its pelvis on its root.
    expect(actor.body!.position).toEqual({ ...root, x: root.x - 50 });
    expect(actor.body!.pelvis.x).toBeCloseTo(root.x);`,
  },
  {
    file: "tests/combat/mat.test.ts", decision: "CS-D1/CS-D7", append: true, find: "",
    replace: `
describe("${SPEC} runtime data", () => {
  it("CS-D7 kneels at the measured class distances", async () => {
    const { groundClassPlacement } = await import("../../src/game/combat/matRules");
    const z = (atHead: boolean, sitting: boolean, faceDown: boolean) =>
      groundClassPlacement(atHead, { lying: true, sitting, faceDown }).translation.z;
    expect([z(true, false, false), z(true, false, true), z(false, false, false), z(false, false, true),
      z(true, true, false), z(true, true, true), z(false, true, false), z(false, true, true)])
      .toEqual([100, 110, 140, 140, 80, 110, 130, 100]);
  });

  it("CS-D1 keeps the 23 fitted continuation parents apart from the same-take parents", async () => {
    const { fittedContinuationParents, sameTakeContinuationParents } = await import("../../src/data/combat/pairedHandoffs");
    let count = 0;
    for (const [file, parents] of fittedContinuationParents) for (const parent of parents.keys()) {
      count++;
      expect(sameTakeContinuationParents.get(file)?.has(parent) ?? false, \`\${parent}->\${file}\`).toBe(false);
    }
    expect(count).toBe(23);
  });
});
`,
  },
  {
    file: "tests/combat/packageIAudit.test.ts", decision: "CS-D2",
    find: `    expect(counts(continuations)).toEqual({
      "inferred from category (front grapple)": 14, hypothesis: 20,
    });`,
    replace: `    // ${T} CS-D2 replaces the 14 category-inferred rows.
    expect(counts(continuations)).toEqual({ hypothesis: 34 });`,
  },
  {
    file: "tests/combat/packageIAudit.test.ts", decision: "CS-D2",
    find: `    for (const { target_id } of continuations) {
      const sameTake = sameTakeIds.has(target_id);`,
    replace: `    // ${T} CS-D2 refits the Spinning Hurracanrana pin.
    const refit = combatCatalog.clip(14569).id;
    expect(catalog.get(refit)?.placement).toEqual({ translation_m: [0, 0, -0.65], yaw_degrees: 0,
      rotation_xyzw: [0, 0, 0, 1], status: "hypothesis" });
    for (const { target_id } of continuations.filter((pair: { target_id: string }) => pair.target_id !== refit)) {
      const sameTake = sameTakeIds.has(target_id);`,
  },
  {
    file: "tests/combat/strikeClips.test.ts", decision: "CS-D8",
    find: `  it("reports Missing ground move for Chyna's hypothesis Boston Crab without loading it",()=>{
    const load=vi.fn(clips.load);
    const chyna=combatCatalog.wrestlers.find(w=>w.profile.id==="chyna")!;
    const h=previewMatch(catalogPlacement,66,load,42n,[chyna,roster[1]]);
    putOnMat(h,47,{x:0,z:-75});
    const [actor,target]=h.players;
    expect(h.preview.mat.requestGroundGrapple(actor,target,h.match)).toBe(true);
    updates(h,10);
    expect(leaves(h)).toEqual([70,71]);
    expect(h.preview.handoffReason).toBe("Missing ground move");
    expect(load).not.toHaveBeenCalled();
  });`,
    replace: `  // ${T} CS-D8.
  it("fetches Chyna's Boston Crab on demand and plays it into its hold",async ()=>{
    const load=vi.fn(clips.load);
    const chyna=combatCatalog.wrestlers.find(w=>w.profile.id==="chyna")!;
    const h=previewMatch(catalogPlacement,66,load,42n,[chyna,roster[1]]);
    putOnMat(h,47,{x:0,z:-75});
    const [actor,target]=h.players;
    expect(h.preview.mat.requestGroundGrapple(actor,target,h.match)).toBe(true);
    updates(h,10);
    await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
    updateUntil(h,()=>leaves(h)[0]===72,200);
    expect(leaves(h)).toEqual([72,73]);
    expect(files(h)).toEqual([16452,16453]);
    expect(h.preview.handoffReason).toBeNull();
    expect(load.mock.calls.flat(2)).toEqual([16450,16451,16452,16453]);
  });`,
  },
  {
    file: "tests/combat/strikeClips.test.ts", decision: "CS-D5/CS-D6/CS-D9",
    find: `  it("preflights a human ground reversal even with both hypothesis clips resident",async ()=>{
    await clips.load([16037,16038]);
    const placement=vi.fn(catalogPlacement);
    const h=previewMatch(placement,66,clips.load,42n,[roster[1],roster[0]]);`,
    replace: `  // ${T} CS-D5/CS-D6/CS-D9.
  it("fetches a human ground reversal on demand and rises from it",async ()=>{
    const load=vi.fn(clips.load);
    const placement=vi.fn(catalogPlacement);
    const h=previewMatch(placement,66,load,42n,[roster[1],roster[0]]);`,
  },
  {
    file: "tests/combat/strikeClips.test.ts", decision: "CS-D5/CS-D6/CS-D9",
    find: `    expect(actor.engagement?.reversal.reversed).toBe(true);
    expect(leaves(h)).toEqual([70,71]);
    expect(h.preview.mat.pending(target)).toBe("ground reversal");
    expect(placement).not.toHaveBeenCalledWith(16038);
  });`,
    replace: `    expect(actor.engagement?.reversal.reversed).toBe(true);
    await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
    updateUntil(h,()=>leaves(h)[1]===85);
    expect([leaves(h),files(h)]).toEqual([[86,85],[16038,16037]]);
    expect(placement).toHaveBeenCalledWith(16038);
    expect(load.mock.calls.flat(2)).toEqual(expect.arrayContaining([16037,16038]));
    updateUntil(h,()=>leaves(h)[1]===48);
    expect([files(h)[1],actor.lastEndCode]).toEqual([12157,20]);
    expect(h.preview.handoffReason).toBeNull();
  });

  it("keeps the fixed ground reversals out of CPU certificates and the startup files",async ()=>{
    const {groundGrappleClips}=await import("../../src/data/combat/groundGrappleClips");
    const startup=strikeClipFiles(movesets,combatCatalog);
    for(const moveset of movesets)for(let slot=237;slot<=251;slot+=2){
      const reversal=availableAttack(moveset,slot,combatCatalog)!;
      const pair=[reversal.master.actorFile,reversal.master.receiverFile];
      for(const file of pair)expect(startup,String(file)).not.toContain(file);
      expect(groundGrappleClips(moveset,reversal,combatCatalog),String(slot)).toEqual(pair);
      expect(groundGrappleClips(moveset,reversal,combatCatalog,{cpu:true}),String(slot)).toBeNull();
    }
  });`,
  },
];

export function applyEdits(code: string, file: string, proposed: Proposed, list: readonly Edit[] = edits): string {
  for (const edit of list.filter(e => e.file === file)) {
    if (edit.append) {
      code += edit.replace;
      continue;
    }
    if (code.split(edit.find).length !== 2) throw new Error(`${edit.decision}: text to replace is not unique in ${file}`);
    code = code.replace(edit.find, () => edit.replace);
  }
  return file === "src/data/combat/pairedHandoffs.ts" ? code + fittedMapSource(proposed.fitted) : code;
}

interface Analysis {
  readonly proposed_data: {
    readonly catalog_placements: readonly Row[];
    readonly fitted_continuation_parents: readonly {
      readonly continuation_actor_file: number; readonly parent_actor_file: number;
      readonly receiver_placement_cm_deg: { readonly translation: { readonly x: number; readonly z: number }; readonly yaw: number } | null;
    }[];
  };
}

/** proposed.json of a run_all.sh work dir, or the packet's analysis.json (`proposed_data`). */
export function readProposed(path: string): Proposed {
  const data = JSON.parse(readFileSync(path, "utf8")) as Proposed | Analysis;
  if (!("proposed_data" in data)) return data;
  const p = data.proposed_data;
  return {
    rows: p.catalog_placements,
    fitted: p.fitted_continuation_parents.map(f => ({
      continuation: f.continuation_actor_file, parent: f.parent_actor_file,
      placement: f.receiver_placement_cm_deg && [f.receiver_placement_cm_deg.translation.x,
        f.receiver_placement_cm_deg.translation.z, f.receiver_placement_cm_deg.yaw] as const,
    })),
  };
}

/** With `tests`, the unit-test changes of spec §8 (testEdits) are applied as well. */
export function contractPlugin(repo: string, proposedPath: string, options: { tests?: boolean } = {}) {
  const proposed = readProposed(proposedPath);
  const catalogPath = join(repo, "data/animations/animations.json");
  const list = options.tests ? [...edits, ...testEdits] : edits;
  const files = new Set([...list.map(e => e.file), "src/data/combat/pairedHandoffs.ts"]);
  return {
    name: "continuation-seams-contract",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      const path = id.split("?")[0];
      if (path === catalogPath) {
        const catalog = JSON.parse(code) as { animations: { id: string; placement?: object }[] };
        const byId = new Map(catalog.animations.map(a => [a.id, a]));
        for (const row of proposed.rows) {
          const entry = byId.get(row.id);
          if (!entry) throw new Error(`Unknown catalog id ${row.id}`);
          entry.placement = row.placement;
        }
        // Keep the catalog's -0.0 values: JSON.stringify writes them as 0, and the tests compare with Object.is.
        return JSON.stringify(catalog, (_, v) => Object.is(v, -0) ? "__negative_zero__" : v).replaceAll('"__negative_zero__"', "-0.0");
      }
      const file = path.startsWith(repo) ? path.slice(repo.length).replace(/^\//, "") : "";
      return files.has(file) ? applyEdits(code, file, proposed, list) : null;
    },
  };
}
