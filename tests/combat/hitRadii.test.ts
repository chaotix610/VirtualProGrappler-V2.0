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
import { loadModelHitRadii, numericHitRadii } from "../../src/data/combat/hitRadii";

function fixture(blended=false,inverseBindScale=1):ArrayBuffer {
  const binary=new ArrayBuffer(64),v=new DataView(binary);
  [1,0,0,3,0,1].forEach((x,i)=>v.setFloat32(i*4,x,true));
  // Two zero-filled VEC4 unsigned-short joint arrays both assign the pelvis.
  const data=new Uint8Array(72+19*64);data.set(new Uint8Array(binary,0,40));
  const weights=new DataView(data.buffer);weights.setFloat32(40,blended?0.5:1,true);weights.setFloat32(56,1,true);
  if(blended)weights.setFloat32(44,0.5,true);
  for(let i=0;i<19;i++)for(let j=0;j<4;j++)weights.setFloat32(72+i*64+j*20,j===3?1:inverseBindScale,true);
  const g={asset:{version:"2.0"},buffers:[{byteLength:data.byteLength}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:24},{buffer:0,byteOffset:24,byteLength:16},{buffer:0,byteOffset:40,byteLength:32},{buffer:0,byteOffset:72,byteLength:19*64}],
    accessors:[{bufferView:0,componentType:5126,count:2,type:"VEC3"},{bufferView:1,componentType:5123,count:2,type:"VEC4"},{bufferView:2,componentType:5126,count:2,type:"VEC4"},{bufferView:3,componentType:5126,count:19,type:"MAT4"}],
    nodes:[{name:"root",scale:[2,2,2],children:Array.from({length:20},(_,i)=>i+1)},{name:"mesh",mesh:0,skin:0,scale:[4,1,1]},...catalog.skeleton.map(j=>({name:j.node}))],
    skins:[{joints:Array.from({length:19},(_,i)=>i+2),inverseBindMatrices:3}],meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2}}]}]};
  const text=new TextEncoder().encode(JSON.stringify(g)),padded=Math.ceil(text.length/4)*4;
  const result=new ArrayBuffer(12+8+padded+8+data.byteLength),view=new DataView(result),out=new Uint8Array(result);
  view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,result.byteLength,true);
  view.setUint32(12,padded,true);view.setUint32(16,0x4e4f534a,true);out.fill(32,20,20+padded);out.set(text,20);
  view.setUint32(20+padded,data.byteLength,true);view.setUint32(24+padded,0x004e4942,true);out.set(data,28+padded);return result;
}
const bytes=async(path:string)=>{
  const b=await readFile(new URL(`../../${path}`,import.meta.url));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
};
const modelPaths=["assets/characters/models/aki_man.glb","assets/characters/models/steve_austin.glb"] as const;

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
    expect(()=>numericHitRadii(new ArrayBuffer(20))).toThrow("Invalid model GLB");
  });
  it("loads both supplied rigid wrestler models and reports model-specific radii",async()=>{
    const loads=modelPaths.map(path=>loadModelHitRadii(path,bytes));
    expect(loadModelHitRadii(modelPaths[0],bytes)).toBe(loads[0]);
    const [aki,austin]=await Promise.all(loads);
    for(const radii of [aki,austin]) {
      expect(radii).toHaveLength(19);expect(radii.every(r=>Number.isFinite(r)&&r>=0)).toBe(true);
      expect(radii[4]).toBeGreaterThan(5);expect(radii[4]).toBeLessThan(100);
      expect(radii[3]).toBeCloseTo(5,3);
    }
    expect(aki[4]).toBeCloseTo(18.75,3);
    expect(austin[4]).toBeCloseTo(17.25,3);
  });
  it("sizes both wrestler models at the approved 0.01 combat root scale",async()=>{
    const authoredRootScale=0.010966712608933449;
    for(const path of modelPaths) {
      const authored=numericHitRadii(await bytes(path));
      const combat=await loadModelHitRadii(path,bytes);
      expect(combat[0]).toBeCloseTo(41.6,3);
      combat.forEach((radius,i)=>expect(radius).toBeCloseTo(authored[i]*0.01/authoredRootScale,3));
    }
  });
});

function glbChunks(buffer:ArrayBuffer) {
  const view=new DataView(buffer),jsonLength=view.getUint32(12,true);
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLength)));
  return {json,bin:new Uint8Array(buffer,28+jsonLength,view.getUint32(20+jsonLength,true))};
}
describe("AKI Man model on Austin's rig (CHAR-01)",()=>{
  it("carries Austin's nodes, skin, inverse binds and 119 animations, with no reference-only generator text",async()=>{
    const [aki,austin]=(await Promise.all(modelPaths.map(bytes))).map(glbChunks);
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
