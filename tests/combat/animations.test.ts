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
import { clipDefinition, clipLoader, engineYaw, loadLocomotionClips, locomotionFiles } from "../../src/data/combat/animations";
import { researchCsv } from "../../src/data/combat/researchCsv";
import { AnimationPlayer } from "../../src/game/combat/animation";
import { Body } from "../../src/game/combat/body";
import { rotate } from "../../src/game/combat/geometry";
import type { ClipLibrary } from "../../src/game/combat/animation";
import { numericClip } from "../../src/data/combat/clips";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { VirtualPad } from "../../src/game/VirtualController";
import { wallSphere } from "../../src/game/combat/collision";

let clips: ClipLibrary;
beforeAll(async () => {
  clips = await loadLocomotionClips(async path => {
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  });
});

describe("locomotion animation data boundary", () => {
  it("verifies the grab/lock-up, grapple-defense, kneel and drag file identities against both embedded GLB source fields",async()=>{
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
      [12168,"going-down-on-one-knee-12168"],
      // The drag (drag source packet, 2026-11-25): approaches 1–4, steps 1–3, actor then receiver.
      ...[12326,12334,12342,12350].flatMap((first,i)=>[1,2,3].flatMap(step=>[
        [first+2*(step-1),`dragging-a-downed-target-approach-${i+1}-step-${step}`],
        [first+2*(step-1)+1,`being-dragged-on-the-mat-approach-${i+1}-step-${step}`],
      ] as const)),
    ] as const) {
      expect(fileMap.animations.find(entry=>entry.file===file)?.clipId).toBe(id);
      const clip=catalog.animations.find(entry=>entry.id===id)!;
      const bytes=await readFile(new URL(`../../assets/animations/${clip.path}`,import.meta.url));
      const document=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString("utf8"));
      expect(document.asset.extras.animation_file).toBe(file);
      expect(document.animations[0].extras.file).toBe(file);
    }
  });

  it("loads weak/strong grabs with the spec clocks and the approved lock-up stand-ins",async()=>{
    const load=clipLoader(async path=>{
      const bytes=await readFile(new URL(`../../${path}`,import.meta.url));
      return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
    });
    for(const [file,length] of [[11892,22],[11893,34]]) {
      expect(clipDefinition(file)).toMatchObject({length,timingSource:"grab-fallback",endCode:1,endTurn:0});
      const clip=await load(file);expect(clip.length).toBe(length);expect(clip.frames).toHaveLength(length+1);
    }
    // UNVERIFIED: HFSM-BLUEPRINT §5.3: user-approved 2026-11-23 loop/release clocks; no source timing rows exist.
    for(const [file,length] of [[11905,30],[11906,30],[11907,26],[11908,26]]) {
      expect(clipDefinition(file)).toMatchObject({length,timingSource:"lockup-fallback",endCode:1,endTurn:0});
      const clip=await load(file);expect(clip.length).toBe(length);expect(clip.frames).toHaveLength(length+1);
    }
  });

  it("converts CSV end turns to engine yaw so turned clips hand off continuously",async()=>{
    expect(Object.is(engineYaw(0),0)).toBe(true);expect(engineYaw(90)).toBe(-90);expect(engineYaw(-20)).toBe(20);
    expect([12154,12156,12161,11795,11796].map(file=>Math.round(clipDefinition(file).endTurn))).toEqual([-90,-160,20,90,-90]);
    const load=clipLoader(async path=>{
      const bytes=await readFile(new URL(`../../${path}`,import.meta.url));
      return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
    });
    const stand=await load(12157);
    // Getting up kind 1 steps 2 and 4 end on the kneel that 12157 starts from, turned by their CSV +90° / +160°.
    for(const file of [12154,12156]) {
      const clip=await load(file);
      const handoff=(turn:number)=>{
        const body=new Body({position:{x:0,y:0,z:0},yaw:30,speed:2,movementStyle:0}),player=new AnimationPlayer(clip,false,true);
        body.animation=player;
        while(!player.done){const delta=rotate(player.advance(),body.yaw);body.position.x+=delta.x;body.position.z+=delta.z;}
        const before=body.joints;body.yaw+=turn;body.animation=new AnimationPlayer(stand,false,true);
        return Math.max(...body.joints.map((joint,i)=>Math.hypot(joint.x-before[i].x,joint.y-before[i].y,joint.z-before[i].z)));
      };
      expect(handoff(clip.endTurn)).toBeLessThan(13);   // measured 12.6 / 11.9 cm
      expect(handoff(-clip.endTurn)).toBeGreaterThan(50); // the CSV sign: 148.8 / 50.6 cm
    }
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
  it("validates the explicit map and loads all 63 entries as 19 numeric joints", () => {
    expect(new Ajv().validate(schema, fileMap)).toBe(true);
    expect(new Set(fileMap.animations.map(entry => entry.file)).size).toBe(435);
    expect(locomotionFiles).toHaveLength(63);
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
