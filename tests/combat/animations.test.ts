/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/animations.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import Ajv from "ajv";
import fileMap from "../../data/animations/animation-file-map.json";
import schema from "../../data/schemas/animation-file-map.schema.json";
import catalog from "../../data/animations/animations.json";
import { animationFileIds, clipDefinition, clipGap, clipLoader, loadLocomotionClips, locomotionFiles } from "../../src/data/combat/animations";
import { DIVE_OUTCOMES, DIVE_REACTION, diveOutcomeFiles, lyingDiveReaction } from "../../src/data/combat/diveOutcomes";
import { PICK_UP_CHAINS, PICK_UP_FILES } from "../../src/data/combat/pickUp";
import { RUN_HURDLE_FILE, STEP_OVER_FILE } from "../../src/data/combat/stepOver";
import { researchCsv } from "../../src/data/combat/researchCsv";
import { AnimationPlayer, multiplyQuaternion } from "../../src/game/combat/animation";
import type { ClipLibrary, PoseQuaternion } from "../../src/game/combat/animation";
import { numericClip } from "../../src/data/combat/clips";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { VirtualPad } from "../../src/game/VirtualController";
import { wallSphere } from "../../src/game/combat/collision";
import { angleDifference, bearing, DEGREES, rotate, type Vec3 } from "../../src/game/combat/geometry";

let clips: ClipLibrary;
const readClip = async (path: string): Promise<ArrayBuffer> => {
  const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};
const loadClip = clipLoader(readClip);
beforeAll(async () => {
  clips = await loadLocomotionClips(readClip);
});

function facing(joints: readonly Vec3[], yaw = 0): number {
  const [pelvis, , , neck, , , leftHip, , , , , , , rightHip] = joints;
  const hips = { x: leftHip.x - rightHip.x, y: leftHip.y - rightHip.y, z: leftHip.z - rightHip.z };
  const spine = { x: neck.x - pelvis.x, y: neck.y - pelvis.y, z: neck.z - pelvis.z };
  // Hips × spine points forward, calibrated against the standing GLB.
  return bearing(rotate({ x: hips.y * spine.z - hips.z * spine.y, y: 0, z: hips.x * spine.y - hips.y * spine.x }, yaw));
}

describe("locomotion animation data boundary", () => {
  it.each([
    [12270, 139.92188, 139.92, 0, 46, 12520],
    [12280, -20.39025, 20.39, 0.13, 47, 12521],
    [12290, -137.64157, 137.64, 1.18, 46, 12520],
  ])("uses the audited engine turn for pin kick-out %i into lying recovery", async (file, turn, before, after, endCode, lyingFile) => {
    const definition = clipDefinition(file);
    expect(definition).toMatchObject({ endCode, timingSource: "mat-fallback" });
    expect(definition.endTurn).toBeCloseTo(turn, 8);

    const [pin, recovery] = await Promise.all([loadClip(file), loadClip(lyingFile)]);
    const endpoint = pin.localChannels![Math.min(pin.length, pin.playedHalfFrames)].rotations[0];
    const lying = recovery.localChannels![0].rotations[0];
    const distanceToEndpoint = (rotation: PoseQuaternion) => {
      const dot = endpoint.reduce((sum, value, index) => sum + value * rotation[index], 0);
      const normalizedDot = Math.abs(dot) / (Math.hypot(...endpoint) * Math.hypot(...rotation));
      return 2 * Math.acos(Math.min(1, normalizedDot)) / DEGREES;
    };
    const halfYaw = pin.endTurn * DEGREES / 2;
    const turned = multiplyQuaternion([0, Math.sin(halfYaw), 0, Math.cos(halfYaw)], lying);
    expect(distanceToEndpoint(lying)).toBeCloseTo(before, 2);
    expect(Math.abs(distanceToEndpoint(turned) - after)).toBeLessThan(0.01);
  });

  it("verifies the grab/lock-up, grapple-defense and kneel file identities against both embedded GLB source fields",async()=>{
    for(const [file,id] of [
      [11858,"countering-a-grapple-attempt-11858"],
      [11859,"grapple-attempt-countered-11859"],
      [11879,"blocking-a-grapple-attempt-11879"],
      [11880,"blocking-a-grapple-attempt-11880"],
      [11881,"countering-a-grapple-attempt-11881"],
      [11882,"grapple-attempt-countered-11882"],
      [11892,"grapple-attempt-weak"],
      [11893,"grapple-attempt-strong"],
      [11905,"lock-up-actor"],
      [11906,"lock-up-target"],
      [11907,"lock-up-actor-kind-2"],
      [11908,"lock-up-target-kind-2"],
      [11909,"lock-up-actor-kind-3"],
      [11910,"lock-up-target-kind-3"],
      [11911,"lock-up-actor-kind-9"],
      [11912,"lock-up-target-kind-9"],
      [11913,"front-turnbuckle-lock-up-actor-11913"],
      [11914,"stuck-in-the-corner-11914"],
      [11917,"lock-up-actor-kind-7"],
      [11918,"lock-up-target-kind-7"],
      [11919,"lock-up-actor-kind-10"],
      [11920,"lock-up-target-kind-10"],
      [12168,"going-down-on-one-knee-12168"],
    ] as const) {
      expect(fileMap.animations.find(entry=>entry.file===file)?.clipId).toBe(id);
      const clip=catalog.animations.find(entry=>entry.id===id)!;
      const bytes=await readFile(new URL(`../../assets/animations/${clip.path}`,import.meta.url));
      const document=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString("utf8"));
      expect(document.asset.extras.animation_file).toBe(file);
      expect(document.animations[0].extras.file).toBe(file);
    }
  });

  it("loads the approved grab and lock-up fallback clocks",async()=>{
    const load=clipLoader(async path=>{
      const bytes=await readFile(new URL(`../../${path}`,import.meta.url));
      return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
    });
    for(const [file,length] of [[11892,22],[11893,34],[11902,26],[11903,34]]) {
      expect(clipDefinition(file)).toMatchObject({length,timingSource:"grab-fallback",endCode:1,endTurn:0});
      const clip=await load(file);expect(clip.length).toBe(length);expect(clip.frames).toHaveLength(length+1);
    }
    for(const [file,length,endCode,endTurn=0] of [
      [11905,30,0],[11906,30,0],[11907,26,1],[11908,26,1],
      [11909,30,0],[11910,30,0],[11911,38,1],[11912,38,1,180],
      [11913,30,0],[11914,30,0],[11917,24,0],[11918,24,0],[11919,42,1],[11920,42,1,180],
      [11921,30,0],[11922,30,0],[11923,16,1],[11924,33,1],
      [11925,30,0],[11926,30,0],[11927,40,1],[11928,34,1],
    ]) {
      expect(clipDefinition(file)).toMatchObject({length,timingSource:"lockup-fallback",endCode,endTurn});
      const clip=await load(file);
      expect(clip).toMatchObject({length,endCode,endTurn});
      expect(clip.frames).toHaveLength(length+1);
    }
    for(const file of [11906,11908]) {
      expect(clipDefinition(file).placement).toEqual({translation:{x:0,y:0,z:74},yaw:180,status:"likely"});
      expect(catalog.animations.find(entry=>entry.id===clipDefinition(file).id)?.placement).not.toHaveProperty("raw");
    }
    for(const file of [11915,11916,11939,11940,12006,12007,12438,12910]) {
      expect(clipGap(file)).toBe("identity");
    }
  });

  it("maps only the RT-D1 rope throw and roll-in halves to their baked clocks and endings", async () => {
    for (const [file, length, endCode, endTurn, locationCode] of [
      [11995, 46, 1, 180, null], [11996, 60, 46, -100, 2],
      [11997, 48, 1, 180, null], [11998, 54, 46, -71, 1],
    ] as const) {
      const definition = clipDefinition(file);
      expect(definition).toMatchObject({length, playedHalfFrames: length, endCode, endTurn, locationCode, timingSource: "ring-position-fallback"});
      const clip = await loadClip(file);
      expect(clip.frames).toHaveLength(length + 1);
      expect(definition.placement).toEqual(file % 2 === 0 ? {translation:{x:0,y:0,z:74},yaw:180,status:"likely"} : null);
    }
    for (const file of [13036, 13037, 13038, 13039, 11999, 12000, 12823, 12824]) expect(clipGap(file)).toBe("identity");
  });

  it("resolves the eight SP-D1 files with authored clocks and turns, keeping kind-6 duplicates unmapped", async () => {
    const variants = [
      [11929, 11930, 20, 109.5, -70.5],
      [11933, 11934, 30, -0.3, -178.6],
      [11935, 11936, 26, 0.5, -179.9],
      [11937, 11938, 20, -70, 104],
    ] as const;
    for (const [actor, receiver, length, actorTurn, receiverTurn] of variants) {
      for (const [file, turn] of [[actor, actorTurn], [receiver, receiverTurn]] as const) {
        expect(clipDefinition(file)).toMatchObject({ length, endCode: 0, endTurn: turn, timingSource: "lockup-fallback" });
        expect((await loadClip(file)).frames).toHaveLength(length + 1);
      }
    }
    for (const file of [11939, 11940]) expect(clipGap(file)).toBe("identity");
  });

  // UNVERIFIED: HANDLING-STATES-SPEC HS-D10. Samples − 1, nearest end-code clip, no end turn.
  it("gives the six carry arrival finishes their unverified stand-in clocks and end codes", async () => {
    const finishes = [
      [13479, "rope-drop-clothesline-part-3", 46, 0], [13480, "rope-drop-clothesline-part-3-target", 60, 24],
      [13469, "running-knee-strike-part-3", 42, 0], [13470, "running-knee-strike-part-3-target", 42, 46],
      [13489, "somersault-kick-front-strong-part-3", 54, 0], [13490, "somersault-kick-front-strong-part-3-target", 40, 3],
    ] as const;
    for (const [file, id, length, endCode] of finishes) {
      expect(clipGap(file)).toBeNull();
      expect(clipDefinition(file)).toMatchObject({
        file, id, path: `assets/animations/unidentified/unnamed/unnamed-${file}.glb`,
        length, playedHalfFrames: length, endCode, endTurn: 0, timingSource: "carry-fallback",
      });
      expect((await loadClip(file)).frames).toHaveLength(length + 1);
    }
    for (const [file] of finishes.filter(([file]) => file % 2 === 0)) {
      expect(clipDefinition(file).placement?.status).toBe("likely");
    }
  });

  it("uses the post crash source clock and the reviewed kind-4 apron fallback", async () => {
    expect(clipDefinition(12625)).toMatchObject({
      path: "assets/animations/shared/hit-reactions/knocked-flat-kind-2.glb",
      timingSource: "engine-csv", length: 45, endCode: 46,
    });
    expect(clips.get(12625).frames).toEqual((await loadClip(12603)).frames);
    expect(clipDefinition(13074)).toMatchObject({
      timingSource: "ring-position-fallback", length: 26, endCode: 1, endTurn: 0, locationCode: null,
    });
    expect(clipDefinition(13075)).toMatchObject({
      timingSource: "ring-position-fallback", length: 26, endCode: 23, endTurn: 0, locationCode: null,
      placement: { translation: { x: -20, y: 90, z: 140 }, yaw: 345, status: "hypothesis" },
    });
  });

  it("uses the embedded recovery identities and the manifest's narrow fallback clocks",async()=>{
    for(const [file,id,length,endCode,endTurn] of [
      [12202,"lying-on-the-mat-pose-25",42,44,0],[12227,"lying-on-the-mat-pose-26",42,45,0],
      [12520,"lying-on-the-mat-pose-27",30,46,0],[12521,"lying-on-the-mat-pose-28",30,47,0],
      [12220,"getting-up-kind-6",30,2,-110],[12245,"getting-up-kind-7",24,2,0],
      [12076,"hanging-upside-down-in-the-corner",44,10,0],
      [12081,"hanging-upside-down-in-the-corner-dropping-down",28,21,-155],
    ] as const) {
      expect(clipGap(file)).toBeNull();
      const definition=clipDefinition(file);
      expect(definition).toMatchObject({id,length,endCode,endTurn,timingSource:file===12076 || file===12081 ? "ring-position-fallback" : "recovery-fallback"});
      const bytes=Buffer.from(await readClip(definition.path));
      const document=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString("utf8"));
      expect(document.asset.extras.animation_file).toBe(file);
      expect(document.animations[0].extras.file).toBe(file);
      const clip=await loadClip(file);
      expect(clip).toMatchObject({file,length,playedHalfFrames:length,endCode,endTurn});
    }
    expect(clipGap(12221)).toBe("identity");
    expect(()=>clipDefinition(12221)).toThrow("no verified GLB identity");
  });

  it("verifies the 24 ground drag identities against both embedded GLB source fields with UNVERIFIED mat-fallback clocks",async()=>{
    // continuity-and-mat-gaps-packet MATREC-D1/D2/D3: placements in game units (metres × 100), engine yaw degrees.
    const groups=[
      {entry:12326,faceDown:false,placement:{x:3.2,y:0,z:136},yaw:0},
      {entry:12334,faceDown:false,placement:{x:-9.8,y:0,z:142},yaw:180},
      {entry:12342,faceDown:true,placement:{x:9.4,y:0,z:136.1},yaw:180},
      {entry:12350,faceDown:true,placement:{x:-6.7,y:0,z:141.6},yaw:0},
    ];
    for(const group of groups) for(const [step,length] of [[0,22],[2,26],[4,10]] as const) for(const receiver of [false,true]) {
      const file=group.entry+step+(receiver?1:0);
      const id=file===12342 ? "front-headlock-12342" : `unnamed-${file}`;
      expect(fileMap.animations.find(entry=>entry.file===file)?.clipId).toBe(id);
      expect(clipGap(file)).toBeNull();
      const definition=clipDefinition(file);
      const endCode=step!==4 ? 0 : receiver ? (group.faceDown ? 21 : 20) : 2;
      expect(definition).toMatchObject({file,id,length,playedHalfFrames:length,endCode,endTurn:0,locationCode:null,timingSource:"mat-fallback",events:null});
      expect(definition.path).toBe(file===12342
        ? "assets/animations/unidentified/named-by-similarity/front-headlock-12342.glb"
        : `assets/animations/unidentified/unnamed/${id}.glb`);
      const bytes=Buffer.from(await readClip(definition.path));
      const document=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString("utf8"));
      expect(document.asset.extras.animation_file).toBe(file);
      expect(document.animations[0].extras.file).toBe(file);
      const entry=catalog.animations.find(clip=>clip.id===id)!;
      if(receiver) {
        expect(definition.placement?.status).toBe("hypothesis");
        expect(definition.placement?.yaw).toBe(group.yaw);
        for(const axis of ["x","y","z"] as const) expect(definition.placement!.translation[axis]).toBeCloseTo(group.placement[axis],9);
        expect(entry.placement).not.toHaveProperty("raw");
      } else {
        expect(definition.placement).toBeNull();
        expect(entry).not.toHaveProperty("placement");
      }
    }
    for(const file of [12332,12333,12340,12341,12348,12349,12356,12357]) {
      expect(clipGap(file)).toBe("identity");
      expect(()=>clipDefinition(file)).toThrow("no verified GLB identity");
    }
  });

  it.each([[-1,11796],[1,11795]] as const)("turns in direction %i with GLB %i and preserves its final facing", (direction,file)=>{
    const motion=new Locomotion({data:movementData,geometry:ringGeometry,clips});
    const match=new Match({seed:42n,states:motion.states});
    const initialYaw=35;
    const w=match.addWrestler({state:1,body:{position:{x:0,y:90,z:0},yaw:initialYaw,speed:2,movementStyle:0}});
    const b=w.body!;
    motion.turn(w,match,direction);
    const clip=b.animation!.clip;
    expect(clip.file).toBe(file);
    expect(clip.endTurn).toBe(direction*90);
    for(let i=0;i<clip.length;i++)match.update();
    expect(w.state).toBe(1);
    expect(b.yaw).toBe(initialYaw+direction*90);
    const glbFacing=facing(clip.frames[clip.playedHalfFrames],initialYaw);
    expect(Math.abs(angleDifference(facing(clip.frames[0],b.yaw),glbFacing))).toBeLessThan(2);
    // Style-0 idle has its own authored hip angle, separate from the state-2 turn.
    expect(Math.abs(angleDifference(facing(b.joints),glbFacing))).toBeLessThan(12);
  });

  it.each([
    [12154,12157,90],[12156,12157,1820*360/4096],[12161,12157,-228*360/4096],
    [12617,12157,-936*360/4096],[13201,12519,51],
  ])("matches GLB %i's final facing to its follow-up %i using the corrected CSV turn",async(file,followUp,csvTurn)=>{
    const [clip,next]=await Promise.all([loadClip(file),loadClip(followUp)]);
    const endFacing=facing(clip.frames[clip.playedHalfFrames]);
    expect(clip.endTurn).toBeCloseTo(-csvTurn,6);
    expect(Math.abs(angleDifference(facing(next.frames[0],clip.endTurn),endFacing))).toBeLessThan(2);
    expect(Math.abs(angleDifference(facing(next.frames[0],csvTurn),endFacing))).toBeGreaterThan(38);
  });

  it("verifies all numeric samples of file 12544 against its reviewed canonical clip",async()=>{
    const metadata=clipDefinition(12544);
    const decode=async(path:string)=>{
      const b=await readFile(new URL(`../../${path}`,import.meta.url));
      return numericClip(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer,metadata,
        ["pelvis","lower-abdomen","upper-body","neck","head","left-lower-leg","left-upper-leg","left-foot","left-hand","left-fingers","left-forearm","left-upper-arm","right-lower-leg","right-upper-leg","right-foot","right-forearm","right-hand","right-fingers","right-upper-arm"]);
    };
    const [canonical,source]=await Promise.all([decode(metadata.path),decode("assets/animations/shared/hit-reactions/staggering-backward-12544.glb")]);
    expect(metadata).toMatchObject({file:12544,id:"staggering-backward-kind-2",length:25,playedHalfFrames:24,endCode:3});
    expect(source.frames).toEqual(canonical.frames);
  });
  it("validates the explicit map and loads locomotion entries as 19 numeric joints", () => {
    expect(new Ajv().validate(schema, fileMap)).toBe(true);
    expect(new Set(fileMap.animations.map(entry => entry.file)).size).toBe(fileMap.animations.length);
    expect(new Set(locomotionFiles).size).toBe(130);
    for (const file of locomotionFiles) {
      const clip = clips.get(file);
      expect(clip.id).toBe(fileMap.animations.find(entry=>entry.file===file)!.clipId); expect(clip.frames.length).toBe(clip.playedHalfFrames + 1);
      expect(clip.frames.every(frame => frame.length === 19 && frame.every(j => [j.x,j.y,j.z].every(Number.isFinite)))).toBe(true);
    }
    expect(clips.get(11737).frames[0][0].y).toBeCloseTo(88);
    expect(() => clips.get(17524)).toThrow("not loaded");
  });

  it("keeps CSV clocks while holding the final GLB sample at normal playback speed", () => {
    const clip = clips.get(11752);
    expect([clip.length, clip.playedHalfFrames]).toEqual([25,24]);
    const player = new AnimationPlayer(clip, false, false);
    for (let i=0; i<24; i++) player.advance();
    expect(player.done).toBe(false); expect(player.joints).toBe(clip.frames[24]);
    player.advance(); expect(player.done).toBe(true); expect(player.joints).toBe(clip.frames[24]);
    const stance = new AnimationPlayer(clips.get(12519), false, false);
    expect([stance.clip.length, stance.clip.playedHalfFrames]).toEqual([1,0]);
    stance.advance(); expect(stance.done).toBe(true); expect(stance.joints).toBe(stance.clip.frames[0]);
  });

  it("extracts real root travel once and retains 47/45/5/13-update durations", () => {
    expect([11796,11860,11953,11954].map(file => clips.get(file).length)).toEqual([47,45,5,13]);
    const clip = clips.get(11796), player = new AnimationPlayer(clip, false, true);
    let x=0, z=0;
    for (let i=0; i<47; i++) { const delta = player.advance(); x += delta.x; z += delta.z; }
    // Approved discrepancy rule: GLB trajectory, CSV clock (not CSV travel summaries).
    expect(x).toBeCloseTo(84); expect(z).toBeCloseTo(84);
    expect(player.localJoints()[0].x).toBeCloseTo(clip.frames[0][0].x);
    expect(player.localJoints()[0].z).toBeCloseTo(clip.frames[0][0].z);
  });

  it("keeps real animated joint bounds inside the ropes and samples immutable tick poses", () => {
    const motion=new Locomotion({data:movementData,geometry:ringGeometry,clips});
    const match=new Match({seed:42n,states:motion.states,animation:motion});
    const pad=new VirtualPad();
    const w=match.addWrestler({state:1,source:pad,body:{position:{x:-100,y:90,z:0},yaw:0,speed:3,movementStyle:0}});
    motion.initializeFocus(match);
    pad.setInput("right",true); pad.setInput("up",true); pad.setInput("cDown",true);
    for (let i=0;i<100;i++) {
      match.update();
      const sphere=wallSphere(w.body!.position,w.body!.joints,30);
      expect(Math.abs(sphere.center.x)+sphere.radius).toBeLessThanOrEqual(230.000001);
      expect(Math.abs(sphere.center.z)+sphere.radius).toBeLessThanOrEqual(230.000001);
      expect(w.body!.pose).toHaveLength(19); expect(w.body!.previousPose).toHaveLength(19);
      expect(w.body!.previousPose).not.toBe(w.body!.pose);
    }
    expect(w.state,JSON.stringify({base:w.body!.position,pelvis:w.body!.pelvis,sphere:wallSphere(w.body!.position,w.body!.joints,30),touched:w.body!.loc.touched})).toBe(1);
    expect(w.body!.run.ropes).toBe(0);
  });

  it("evaluates parent rotations and translations before converting metres to game units", () => {
    const document = {
      asset: { version: "2.0" }, buffers: [{ byteLength:20 }],
      nodes: [{ name:"armature",translation:[1,0,0],children:[1] },{ name:"pelvis",translation:[0,2,0],children:[2] },{ name:"hand",translation:[1,0,0] }],
      bufferViews: [{ buffer:0,byteOffset:0,byteLength:4 },{ buffer:0,byteOffset:4,byteLength:16 }],
      accessors: [{ bufferView:0,componentType:5126,count:1,type:"SCALAR" },{ bufferView:1,componentType:5126,count:1,type:"VEC4" }],
      animations: [{ samplers:[{ input:0,output:1,interpolation:"LINEAR" }],channels:[{ sampler:0,target:{ node:1,path:"rotation" } }] }],
    };
    const json = new TextEncoder().encode(JSON.stringify(document)); const size = Math.ceil(json.length/4)*4;
    const bytes = new ArrayBuffer(12+8+size+8+20), view=new DataView(bytes);
    for (const [offset,value] of [[0,0x46546c67],[4,2],[8,bytes.byteLength],[12,size],[16,0x4e4f534a],[20+size,20],[24+size,0x004e4942]]) view.setUint32(offset,value,true);
    new Uint8Array(bytes,20,size).fill(32); new Uint8Array(bytes,20,json.length).set(json);
    for (const [index,value] of [0,0,Math.SQRT1_2,0,Math.SQRT1_2].entries()) view.setFloat32(28+size+index*4,value,true);
    const clip=numericClip(bytes,{ file:1,id:"fixture",length:1,playedHalfFrames:0,endTurn:0,endCode:1 },["pelvis","hand"]);
    expect(clip.frames[0][0]).toEqual({ x:100,y:200,z:0 });
    expect(clip.frames[0][1].x).toBeCloseTo(100); expect(clip.frames[0][1].y).toBeCloseTo(200); expect(clip.frames[0][1].z).toBeCloseTo(-100);
  });

  it("parses quoted commas, escaped quotes, CRLF and embedded newlines without dropping blank values", () => {
    expect(researchCsv('a,b,c\r\n1,"two, words","a""b"\r\n2,,"line\nnext"\r\n')).toEqual([
      { a: "1", b: "two, words", c: 'a"b' }, { a: "2", b: "", c: "line\nnext" },
    ]);
    for (const text of ['a,a\n1,2', 'a,b\n1', 'a,b\n1,"unterminated', 'a,b\n1,"closed"junk']) expect(() => researchCsv(text)).toThrow();
    expect(() => numericClip(new ArrayBuffer(20), { file: 1, id: "invalid", length: 1, playedHalfFrames: 0, endTurn: 0, endCode: 0 }, [])).toThrow("header");
  });
});

describe("dives-and-pins clip data (DIVES-AND-PINS-SPEC DV-D12)", () => {
  // proposed_data.fallback_timings: [file, length, endCode] (end turn 0).
  const fallbacks = [
    [16585, 26, 21], [16586, 34, 2], [16595, 26, 21], [16596, 34, 2], [16605, 22, 21], [16606, 36, 2],
    [16610, 22, 21], [16611, 36, 2], [16615, 26, 21], [16616, 34, 2], [16620, 22, 21], [16621, 30, 2],
    [16625, 22, 21], [16626, 34, 2], [16634, 21, 21], [16638, 24, 20], [16642, 24, 20], [16646, 28, 20],
    [16650, 22, 20], [16654, 40, 21], [16658, 22, 21], [16662, 48, 21], [16666, 20, 21], [16667, 32, 2],
    [16671, 26, 20], [16675, 24, 20], [16679, 26, 20],
  ] as const;

  it("maps the 29 new file-map rows: 12105 to its identical strike counter, 12627 and the 27 unnamed landing outcomes", () => {
    const rows = new Map(fileMap.animations.map(entry => [entry.file, entry.clipId]));
    expect(rows.get(12105)).toBe("back-spinning-wheel-kick-strong-strike-counter");
    expect(rows.get(12627)).toBe("hit-by-a-strike-other-reaction-12627");
    for (const [file] of fallbacks) expect(rows.get(file)).toBe(`unnamed-${file}`);
    const byId = new Map(catalog.animations.map(clip => [clip.id, clip]));
    for (const [file] of fallbacks) {
      expect(byId.get(`unnamed-${file}`)).toMatchObject({
        group: "shared", directory: "unidentified/unnamed", role: null, shared_by_all_wrestlers: true,
        path: `unidentified/unnamed/unnamed-${file}.glb`,
      });
      expect(animationFileIds.get(file)).toBe(`unnamed-${file}`);
    }
  });

  it.each(fallbacks)("gives landing outcome %i the UNVERIFIED fallback length %i and end code %i", async (file, length, endCode) => {
    expect(clipDefinition(file)).toMatchObject({ length, endCode, endTurn: 0, timingSource: "dive-outcome-fallback", locationCode: null });
    const clip = await loadClip(file);
    expect([clip.length, clip.playedHalfFrames, clip.frames.length]).toEqual([length, length, length + 1]);
  });

  it("keeps 12105's engine timing and verifies its samples against an identical catalogued counter", async () => {
    expect(clipDefinition(12105)).toMatchObject({ id: "back-spinning-wheel-kick-strong-strike-counter", length: 23, endCode: 1, timingSource: "engine-csv" });
    const twin = [...animationFileIds].find(([, id]) => id === "dropkick-to-knee-running-strike-counter")![0];
    const [dodge, other] = await Promise.all([loadClip(12105), loadClip(twin)]);
    expect(dodge.frames).toHaveLength(other.frames.length);
    dodge.frames.forEach((frame, index) => frame.forEach((joint, j) => {
      const peer = other.frames[index][j];
      expect(Math.hypot(joint.x - peer.x, joint.y - peer.y, joint.z - peer.z)).toBeLessThan(1e-3);
    }));
  });

  it("has playable data for all 52 files the spec plays and the outcome rows of the 19 lying-target records", () => {
    const reactions = Object.values(DIVE_REACTION);
    const hits = [...DIVE_OUTCOMES.values()].map(row => row.hit);
    const misses = [...DIVE_OUTCOMES.values()].flatMap(row => row.noPin === null ? [row.miss] : [row.miss, row.noPin]);
    expect([reactions.length, hits.length, misses.length, DIVE_OUTCOMES.size]).toEqual([6, 19, 27, 19]);
    expect(new Set([...reactions, ...hits, ...misses]).size).toBe(52);
    for (const file of [...reactions, ...hits, ...misses]) expect(clipGap(file), String(file)).toBeNull();
    expect(misses.sort((a, b) => a - b)).toEqual(fallbacks.map(([file]) => file));
    expect(clipDefinition(12626)).toMatchObject({ length: 36, endCode: 39, timingSource: "engine-csv" });
    expect(clipDefinition(12627)).toMatchObject({ length: 32, endCode: 39, timingSource: "engine-csv" });
    expect([12106, 12107, 12108].map(file => clipDefinition(file).endCode)).toEqual([20, 20, 21]);
    expect(DIVE_OUTCOMES.get(16602)).toEqual({ hit: 16603, miss: 16605, noPin: 16606,
      cover: { translation: { x: 35, y: 0, z: 82 }, yaw: 90 }, coverAim: { x: 12, z: 82 } });
    expect([...DIVE_OUTCOMES.values()].filter(row => row.cover).length).toBe(8);
    expect(diveOutcomeFiles(16602)).toEqual([16603, 16605, 16606]);
    expect(diveOutcomeFiles(16635)).toEqual([16636, 16638]);
    expect(diveOutcomeFiles(16566)).toEqual([]);
    expect([lyingDiveReaction(true, 0x10), lyingDiveReaction(false, 0x10), lyingDiveReaction(false, 0)]).toEqual([12108, 12106, 12107]);
  });
});

describe("ground-strike reaction clip data (GROUND-STRIKES-SPEC GS-D6)", () => {
  // proposed_data.fallback_timings: [file, clipId, length, endCode] (end turn 0).
  const fallbacks = [
    [12205, "unnamed-12205", 26, 20], [12219, "unnamed-12219", 16, 44],
    [12230, "unnamed-12230", 18, 21], [12244, "lying-on-the-mat-12244", 16, 45],
  ] as const;

  it("maps the four new file-map rows and the three unnamed catalog entries", () => {
    const rows = new Map(fileMap.animations.map(entry => [entry.file, entry.clipId]));
    const byId = new Map(catalog.animations.map(clip => [clip.id, clip]));
    for (const [file, id] of fallbacks) {
      expect(rows.get(file)).toBe(id);
      expect(animationFileIds.get(file)).toBe(id);
      expect(byId.get(id)).toMatchObject({ group: "shared", role: null, shared_by_all_wrestlers: true });
    }
    for (const file of [12205, 12219, 12230]) {
      expect(byId.get(`unnamed-${file}`)).toMatchObject({ directory: "unidentified/unnamed", path: `unidentified/unnamed/unnamed-${file}.glb` });
      expect(byId.get(`unnamed-${file}`)!.notes).toEqual([expect.stringMatching(/^UNVERIFIED: GROUND-STRIKES-SPEC GS-D6\./)]);
    }
    // 526 explicit rows after ground strikes + 64 pick-up rows (PS-D1) + 2 Stage B roll-out rows (RA-D8); catalog is 4,035 entries.
    expect([fileMap.animations.length, catalog.animations.length]).toEqual([592, 4035]);
  });

  it.each(fallbacks)("gives %i (%s) the UNVERIFIED fallback length %i and end code %i", async (file, _id, length, endCode) => {
    expect(clipGap(file)).toBeNull();
    expect(clipDefinition(file)).toMatchObject({ length, endCode, endTurn: 0, timingSource: "ground-reaction-fallback", locationCode: null });
    const clip = await loadClip(file);
    expect([clip.length, clip.playedHalfFrames, clip.frames.length]).toEqual([length, length, length + 1]);
  });

  it("has playable data for all fourteen GS-D5 / GS-D6 reactions", () => {
    for (const file of [12204, 12218, 12229, 12243, 12901, 12902, 12903, 12904, 12905, 12906]) {
      expect(clipGap(file), String(file)).toBeNull();
      expect(clipDefinition(file).timingSource, String(file)).not.toBe("ground-reaction-fallback");
    }
  });
});

describe("pick-up and step-over clip data (PICKUP-AND-STEPOVER-SPEC PS-D1, PS-D6, PS-D7)", () => {
  it("resolves all 64 pick-up files with timingSource pick-up-fallback and reviewed placements", () => {
    expect(PICK_UP_FILES).toHaveLength(64);
    for (const file of PICK_UP_FILES) {
      expect(clipGap(file), String(file)).toBeNull();
      const def = clipDefinition(file);
      expect(def.timingSource, String(file)).toBe("pick-up-fallback");
      expect(def.length, String(file)).toBe(def.playedHalfFrames);
    }
    for (const chain of PICK_UP_CHAINS) {
      const expectedStatus = chain.approach <= 2 ? "likely" : "hypothesis";
      const actors = [chain.lift, chain.pull, chain.stand, chain.counter, chain.half].filter((f): f is number => f !== null);
      for (const actor of actors) {
        const rec = clipDefinition(actor + 1);
        expect(rec.placement, String(actor + 1)).not.toBeNull();
        expect(rec.placement!.status, String(actor + 1)).toBe(expectedStatus);
        expect(rec.placement!.yaw, String(actor + 1)).toBe(chain.placement.yaw);
        expect(rec.placement!.translation.x, String(actor + 1)).toBeCloseTo(chain.placement.translation.x, 6);
        expect(rec.placement!.translation.y, String(actor + 1)).toBeCloseTo(chain.placement.translation.y, 6);
        expect(rec.placement!.translation.z, String(actor + 1)).toBeCloseTo(chain.placement.translation.z, 6);
      }
    }
    expect(clipDefinition(12178)).toMatchObject({ length: 22, endCode: 1, endTurn: 86.4, timingSource: "pick-up-fallback" });
    expect(clipDefinition(12179)).toMatchObject({ length: 22, endCode: 4, endTurn: -178.9, timingSource: "pick-up-fallback" });
  });

  it("keeps 11979 (step-over) and 11980 (run hurdle) on engine-csv", () => {
    expect(clipGap(STEP_OVER_FILE)).toBeNull();
    expect(clipGap(RUN_HURDLE_FILE)).toBeNull();
    expect(clipDefinition(STEP_OVER_FILE)).toMatchObject({ length: 24, endCode: 1, endTurn: 180, timingSource: "engine-csv" });
    expect(clipDefinition(RUN_HURDLE_FILE)).toMatchObject({ length: 17, endCode: 12, timingSource: "engine-csv" });
  });
});

describe("stage B rope roll-out clip data (ROLLAWAY-153-SPEC RA-D8)", () => {
  it.each([
    [12141, "unnamed-12141"],
    [12142, "unnamed-12142"],
  ] as const)("maps %i (%s) with UNVERIFIED recovery fallback timing and floor location code 2", async (file, id) => {
    const rows = new Map(fileMap.animations.map(entry => [entry.file, entry.clipId]));
    const byId = new Map(catalog.animations.map(clip => [clip.id, clip]));
    expect(rows.get(file)).toBe(id);
    expect(animationFileIds.get(file)).toBe(id);
    expect(byId.get(id)).toMatchObject({
      group: "shared", directory: "unidentified/unnamed", path: `unidentified/unnamed/${id}.glb`,
      role: null, shared_by_all_wrestlers: true, keyframes: 23, played_half_frames: 44, samples: 45, duration_seconds: 1.4667,
    });
    expect(byId.get(id)!.notes).toEqual([expect.stringMatching(/^UNVERIFIED: ROLLAWAY-153-SPEC RA-D8\./)]);
    expect(clipGap(file)).toBeNull();
    expect(clipDefinition(file)).toMatchObject({
      length: 44, playedHalfFrames: 44, endCode: 20, endTurn: 0, locationCode: 2, timingSource: "recovery-fallback",
    });
    const clip = await loadClip(file);
    expect([clip.length, clip.playedHalfFrames, clip.frames.length, clip.locationCode]).toEqual([44, 44, 45, 2]);
  });
});
