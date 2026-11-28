/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/hitRadii.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import catalog from "../../data/animations/animations.json";
import { CombatModelResources, loadModelHitRadii, numericHitRadii } from "../../src/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE } from "../../src/data/combat/skeleton";

interface FixtureOptions {
  blended?: boolean;
  inverseBindScale?: number;
  /** Authored transform of the pelvis's parent ("root"). */
  root?: Record<string, unknown>;
  /** Put the joints at the scene top level, leaving the pelvis without a root. */
  topLevelJoints?: boolean;
  /** Add a second node named like the pelvis to the used skin. */
  extraPelvis?: boolean;
}

function fixture(blended=false,inverseBindScale=1,options:FixtureOptions={}):ArrayBuffer {
  ({blended=blended,inverseBindScale=inverseBindScale}=options);
  const binary=new ArrayBuffer(64),v=new DataView(binary);
  [1,0,0,3,0,1].forEach((x,i)=>v.setFloat32(i*4,x,true));
  // Two zero-filled VEC4 unsigned-short joint arrays both assign the pelvis.
  const data=new Uint8Array(72+19*64);data.set(new Uint8Array(binary,0,40));
  const weights=new DataView(data.buffer);weights.setFloat32(40,blended?0.5:1,true);weights.setFloat32(56,1,true);
  if(blended)weights.setFloat32(44,0.5,true);
  for(let i=0;i<19;i++)for(let j=0;j<4;j++)weights.setFloat32(72+i*64+j*20,j===3?1:inverseBindScale,true);
  const root={name:"root",scale:[2,2,2],...options.root,children:options.topLevelJoints?[1]:Array.from({length:20},(_,i)=>i+1)};
  const joints=Array.from({length:19},(_,i)=>i+2);
  const g={asset:{version:"2.0"},buffers:[{byteLength:data.byteLength}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:24},{buffer:0,byteOffset:24,byteLength:16},{buffer:0,byteOffset:40,byteLength:32},{buffer:0,byteOffset:72,byteLength:19*64}],
    accessors:[{bufferView:0,componentType:5126,count:2,type:"VEC3"},{bufferView:1,componentType:5123,count:2,type:"VEC4"},{bufferView:2,componentType:5126,count:2,type:"VEC4"},{bufferView:3,componentType:5126,count:19,type:"MAT4"}],
    nodes:[root,{name:"mesh",mesh:0,skin:0,scale:[4,1,1]},...catalog.skeleton.map(j=>({name:j.node})),...options.extraPelvis?[{name:"Pelvis"}]:[]],
    skins:[{joints:options.extraPelvis?[...joints,21]:joints,inverseBindMatrices:3}],meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2}}]}]};
  const text=new TextEncoder().encode(JSON.stringify(g)),padded=Math.ceil(text.length/4)*4;
  const result=new ArrayBuffer(12+8+padded+8+data.byteLength),view=new DataView(result),out=new Uint8Array(result);
  view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,result.byteLength,true);
  view.setUint32(12,padded,true);view.setUint32(16,0x4e4f534a,true);out.fill(32,20,20+padded);out.set(text,20);
  view.setUint32(20+padded,data.byteLength,true);view.setUint32(24+padded,0x004e4942,true);out.set(data,28+padded);return result;
}
const bytes=async(path:string)=>{
  const b=await readFile(new URL(`../../${path}`,import.meta.url));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
};
const normalized={rootScale:COMBAT_MODEL_ROOT_SCALE};
const yawQuaternion=(degrees:number)=>[0,Math.sin(degrees*Math.PI/360),0,Math.cos(degrees*Math.PI/360)];
/** Column-major uniform scale times a yaw rotation, translated. */
function yawMatrix(degrees:number,scale:number):number[] {
  const c=Math.cos(degrees*Math.PI/180)*scale,s=Math.sin(degrees*Math.PI/180)*scale;
  return [c,0,-s,0, 0,scale,0,0, s,0,c,0, 5,-2,7,1];
}
const paths={
  aki:"assets/characters/models/aki_man.glb",
  austin:"assets/characters/models/steve_austin.glb",
  legacy:"assets/characters/models/legacy/aki_man_2x.glb",
};

describe("model bone hit-radii boundary",()=>{
  it("uses glTF skin bind transforms, converts metres once, and preserves empty bone bounds",()=>{
    const radii=numericHitRadii(fixture());
    // Pelvis x extent = (3 - 1) * joint-parent scale 2 * 100 = 400.
    // The mesh-node transform cancels in skinning; it must not multiply this again.
    expect(radii[0]).toBeCloseTo(520);expect(radii.slice(1)).toEqual(Array(18).fill(0));expect(Object.isFrozen(radii)).toBe(true);
    expect(numericHitRadii(fixture(false,0.5))[0]).toBeCloseTo(260);
  });
  it("rejects blended weights instead of assigning a guessed dominant bone",()=>{
    expect(()=>numericHitRadii(fixture(true))).toThrow("Blended skin weights");
    expect(()=>numericHitRadii(fixture(true),normalized)).toThrow("Blended skin weights");
    expect(()=>numericHitRadii(new ArrayBuffer(20))).toThrow("Invalid model GLB");
  });
  it("loads rebuilt AKI Man, Steve Austin, and the legacy hit-size fixture with model-specific radii",async()=>{
    const [aki,austin,legacy]=await Promise.all([
      loadModelHitRadii(paths.aki,bytes),
      loadModelHitRadii(paths.austin,bytes),
      loadModelHitRadii(paths.legacy,bytes),
    ]);
    for(const radii of [aki,austin,legacy]) {
      expect(radii).toHaveLength(19);expect(radii.every(r=>Number.isFinite(r)&&r>=0)).toBe(true);
      expect(radii[4]).toBeGreaterThan(5);expect(radii[4]).toBeLessThan(100);
    }
    expect(aki).not.toEqual(austin);
    expect(aki[0]).toBeCloseTo(austin[0],3);
    expect(aki[3]).toBeCloseTo(austin[3],3);
    expect(aki[3]).toBeGreaterThan(5);
    expect(legacy[3]).toBe(0);
    expect(legacy[0]).toBeCloseTo(91.52001,4);
    expect(legacy[0]/aki[0]).toBeCloseTo(0.022/0.010966712608933449,4);
  });
});

describe("normalized per-model hit radii (CHAR-D1)",()=>{
  it("normalizes the rebuilt roster and the legacy export to the renderer's 0.01 m/unit scale",async()=>{
    const [aki,austin,legacy]=await Promise.all([
      loadModelHitRadii(paths.aki,normalized,bytes),
      loadModelHitRadii(paths.austin,normalized,bytes),
      loadModelHitRadii(paths.legacy,normalized,bytes),
    ]);
    for(const radii of [aki,austin,legacy]) {
      expect(Object.isFrozen(radii)).toBe(true);
      expect(radii).toHaveLength(19);
      expect(radii[0]).toBeCloseTo(41.6,4);
    }
    expect(aki[3]).toBeCloseTo(5,4);
    expect(austin[3]).toBeCloseTo(5,4);
    expect(aki[4]).toBeCloseTo(18.75,4);
    expect(austin[4]).toBeCloseTo(17.25,4);
    expect([aki[6],austin[6],aki[8],austin[8],aki[10],austin[10]].map(r=>Number(r.toFixed(4)))).toEqual([25,24,11,12,21,19.5]);
    // The legacy export keeps its empty Neck and otherwise matches rebuilt AKI Man.
    expect(legacy[3]).toBe(0);
    legacy.forEach((radius,joint)=>{ if(joint!==3)expect(radius).toBeCloseTo(aki[joint],3); });
    // Raw reads stay in authored space through both loader overloads.
    expect((await loadModelHitRadii(paths.aki,{},bytes))[0]).toBeCloseTo(45.62153,4);
    expect((await loadModelHitRadii(paths.aki,bytes))[3]).toBeCloseTo(5.48336,4);
  });

  it("applies the target over the detected root scale and undoes an arbitrary root yaw",()=>{
    // Synthetic root scale 2: the raw 520 cm pelvis becomes 520 × 0.01 / 2.
    expect(numericHitRadii(fixture(),normalized)[0]).toBeCloseTo(2.6,9);
    expect(numericHitRadii(fixture(false,0.5),normalized)[0]).toBeCloseTo(1.3,9);
    for(const yaw of [0,45,90,180,-135]) {
      const trs=fixture(false,1,{root:{scale:[3,3,3],rotation:yawQuaternion(yaw),translation:[4,0,-9]}});
      const matrix=fixture(false,1,{root:{scale:undefined,matrix:yawMatrix(yaw,3)}});
      expect(numericHitRadii(trs,normalized)[0]).toBeCloseTo(2.6,9);
      expect(numericHitRadii(matrix,normalized)[0]).toBeCloseTo(2.6,9);
      expect(numericHitRadii(trs,{rootScale:0.02})[0]).toBeCloseTo(5.2,9);
    }
    // The raw read keeps the yawed world extents: 45° widens the X/Z bounds.
    const raw=numericHitRadii(fixture(false,1,{root:{scale:[3,3,3],rotation:yawQuaternion(45)}}))[0];
    expect(raw).toBeCloseTo(0.5*2.6*300*1.5*Math.SQRT2,6);
  });

  it.each([
    ["an invalid target scale",{},{rootScale:0},"Invalid target model root scale"],
    ["a negative target scale",{},{rootScale:-0.01},"Invalid target model root scale"],
    ["a nonuniform root",{root:{scale:[2,2,2.0001]}},normalized,"yaw and uniform positive scale"],
    ["a negative root scale",{root:{scale:[-2,-2,-2]}},normalized,"yaw and uniform positive scale"],
    ["a tilted root",{root:{rotation:[Math.sin(0.01),0,0,Math.cos(0.01)]}},normalized,"yaw and uniform positive scale"],
    ["a non-unit rotation",{root:{rotation:[0,0,0,2]}},normalized,"unit quaternion"],
    ["a sheared matrix",{root:{scale:undefined,matrix:[2,0,0,0, 0,2,0,0, 0.5,0,2,0, 0,0,0,1]}},normalized,"yaw and uniform positive scale"],
    ["a reflected matrix",{root:{scale:undefined,matrix:[-2,0,0,0, 0,2,0,0, 0,0,2,0, 0,0,0,1]}},normalized,"yaw and uniform positive scale"],
    ["a missing root",{topLevelJoints:true},normalized,"top-level root"],
    ["an ambiguous pelvis",{extraPelvis:true},normalized,"Ambiguous model pelvis"],
  ] as const)("rejects %s",(_,options,request,message)=>{
    expect(()=>numericHitRadii(fixture(false,1,options as FixtureOptions),request)).toThrow(message);
  });

  it("validates normalized roots only on request",()=>{
    // Raw diagnostics keep reading assets the renderer would reject.
    expect(numericHitRadii(fixture(false,1,{root:{scale:[2,2,3]}}))[0]).toBeGreaterThan(0);
    expect(numericHitRadii(fixture(false,1,{topLevelJoints:true}))[0]).toBeCloseTo(260);
  });
});

describe("tool-session model resources (CHAR-D2)",()=>{
  function counted(read:(path:string)=>Promise<ArrayBuffer>=bytes) {
    const calls:string[]=[];
    const resources=new CombatModelResources(async path=>{calls.push(path);return read(path);});
    return {resources,calls};
  }

  it("caches two distinct immutable model vectors and shares one read with the renderer bytes",async()=>{
    const {resources,calls}=counted();
    const [aki,austin,again,buffer]=await Promise.all([
      resources.radii(paths.aki),resources.radii(paths.austin),resources.radii(paths.aki),resources.bytes(paths.aki),
    ]);
    expect(again).toBe(aki);
    expect(aki[4]).toBeCloseTo(18.75,4);
    expect(austin[4]).toBeCloseTo(17.25,4);
    expect(Object.isFrozen(aki) && Object.isFrozen(austin)).toBe(true);
    expect(calls.sort()).toEqual([paths.aki,paths.austin]);
    expect(resources.counts).toEqual({reads:2,decodes:2});
    expect(buffer.byteLength).toBe((await bytes(paths.aki)).byteLength);
    expect([...resources.vectors.keys()].sort()).toEqual([paths.aki,paths.austin]);
    expect(resources.peek(paths.austin)).toBe(austin);
    expect(await resources.radii(paths.austin)).toBe(austin);
    expect(resources.counts).toEqual({reads:2,decodes:2});
    // Raw diagnostic reads never enter the normalized cache.
    expect((await loadModelHitRadii(paths.austin,bytes))[0]).toBeGreaterThan(austin[0]);
    expect(resources.peek(paths.austin)).toBe(austin);
  });

  it("names a failed path, drops the rejection and retries",async()=>{
    let fail=true;
    const {resources,calls}=counted(async path=>{
      if(fail)throw new Error("HTTP 404");
      return bytes(path);
    });
    const [first,second]=await Promise.allSettled([resources.radii(paths.austin),resources.radii(paths.austin)]);
    expect(first).toMatchObject({status:"rejected",reason:{message:`${paths.austin}: HTTP 404`}});
    expect(second).toMatchObject({status:"rejected"});
    expect(calls).toEqual([paths.austin]);
    expect(resources.peek(paths.austin)).toBeUndefined();
    fail=false;
    expect((await resources.radii(paths.austin))[4]).toBeCloseTo(17.25,4);
    expect(calls).toEqual([paths.austin,paths.austin]);
    let corrupt=true;
    const malformed=new CombatModelResources(async path=>corrupt?new ArrayBuffer(24):bytes(path));
    await expect(malformed.radii(paths.aki)).rejects.toThrow(`${paths.aki}: Invalid model GLB`);
    corrupt=false;
    expect((await malformed.radii(paths.aki))[4]).toBeCloseTo(18.75,4);
    expect(malformed.counts).toEqual({reads:2,decodes:2});
  });

  it("aborts pending work, ignores late bytes and releases its caches",async()=>{
    let finish!:(buffer:ArrayBuffer)=>void;
    const held=new Promise<ArrayBuffer>(resolve=>{finish=resolve;});
    const controller=new AbortController();
    let signal:AbortSignal|undefined;
    const resources=new CombatModelResources((_,abort)=>{signal=abort;return held;},controller.signal);
    const pending=resources.radii(paths.aki);
    const rejected=expect(pending).rejects.toThrow(`${paths.aki}: Exit`);
    await Promise.resolve();
    controller.abort(new Error("Exit"));
    expect(signal?.aborted).toBe(true);
    await rejected;
    finish(await bytes(paths.aki));
    await Promise.resolve();
    expect(resources.vectors.size).toBe(0);
    await expect(resources.bytes(paths.aki)).rejects.toThrow("Exit");
    const cached=new CombatModelResources(path=>bytes(path));
    await cached.radii(paths.austin);
    cached.dispose();
    expect(cached.vectors.size).toBe(0);
    await expect(cached.radii(paths.austin)).rejects.toThrow("released");
  });
});

function glbChunks(buffer:ArrayBuffer) {
  const view=new DataView(buffer),jsonLength=view.getUint32(12,true);
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLength)));
  return {json,bin:new Uint8Array(buffer,28+jsonLength,view.getUint32(20+jsonLength,true))};
}
describe("AKI Man model on Austin's rig (CHAR-01/D2)",()=>{
  it("carries Austin's nodes, skin, inverse binds and 119 animations, with no reference-only generator text",async()=>{
    const [aki,austin]=(await Promise.all(["aki_man","steve_austin"].map(id=>bytes(`assets/characters/models/${id}.glb`)))).map(glbChunks);
    const nodes=(g:typeof aki)=>g.json.nodes.map((n:{name:string},i:number)=>i===19||i===20?{...n,name:undefined}:n);
    expect(nodes(aki)).toEqual(nodes(austin));
    expect([aki.json.nodes[20].name,aki.json.nodes[19].name,aki.json.meshes[0].name]).toEqual(["akiman","akiman_mesh","AkiMan"]);
    expect(aki.json.skins[0].joints).toEqual(austin.json.skins[0].joints);
    const ibm=(g:typeof aki)=>{const v=g.json.bufferViews[g.json.accessors[g.json.skins[0].inverseBindMatrices].bufferView];return g.bin.slice(v.byteOffset,v.byteOffset+v.byteLength);};
    expect(ibm(aki)).toEqual(ibm(austin));
    expect(aki.json.animations.map((a:{name:string})=>a.name)).toEqual(austin.json.animations.map((a:{name:string})=>a.name));
    expect(aki.json.animations).toHaveLength(119);
    expect(aki.json.samplers).toEqual(austin.json.samplers);
    expect(aki.json.asset.generator).not.toMatch(/local reference only/i);
  });
});
