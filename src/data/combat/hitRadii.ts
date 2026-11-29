/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/hitRadii.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import catalog from "#data/animations/animations.json";
import { requireAsset } from "../assets";
import { jointHitRadius } from "@/game/combat/strikeGeometry";
import type { ClipBytes } from "./animations";

interface Node {name?:string;children?:number[];translation?:number[];rotation?:number[];scale?:number[];matrix?:number[];mesh?:number;skin?:number}
interface Document {
  nodes:Node[];
  skins:{joints:number[];inverseBindMatrices?:number}[];
  meshes:{primitives:{attributes:Record<string,number>}[]}[];
  accessors:{bufferView:number;byteOffset?:number;componentType:number;count:number;type:string;normalized?:boolean;sparse?:unknown}[];
  bufferViews:{buffer:number;byteOffset?:number;byteLength:number;byteStride?:number}[];
}
type Matrix=readonly number[];
/** Metres per raw unit on the combat rig, shared with the numeric clips. */
export const COMBAT_MODEL_ROOT_SCALE = 0.01;

const identity=():Matrix=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function multiply(a:Matrix,b:Matrix):Matrix {
  return Array.from({length:16},(_,i)=>{
    const row=i%4,column=Math.floor(i/4);
    return a[row]*b[column*4]+a[4+row]*b[column*4+1]+a[8+row]*b[column*4+2]+a[12+row]*b[column*4+3];
  });
}
function transform(node:Node):Matrix {
  if(node.matrix) {
    if(node.matrix.length!==16 || node.matrix.some(v=>!Number.isFinite(v)))throw new Error("Invalid model matrix");
    return node.matrix;
  }
  const [x,y,z,w]=node.rotation??[0,0,0,1],s=node.scale??[1,1,1],p=node.translation??[0,0,0];
  const m=[(1-2*(y*y+z*z))*s[0],2*(x*y+z*w)*s[0],2*(x*z-y*w)*s[0],0,
    2*(x*y-z*w)*s[1],(1-2*(x*x+z*z))*s[1],2*(y*z+x*w)*s[1],0,
    2*(x*z+y*w)*s[2],2*(y*z-x*w)*s[2],(1-2*(x*x+y*y))*s[2],0,p[0],p[1],p[2],1];
  if(m.some(v=>!Number.isFinite(v)))throw new Error("Invalid model transform");
  return m;
}

// UNVERIFIED: MOVE-SYSTEM §10.1: approved rigid-vertex bind-pose bounds, with model scale.
export function numericHitRadii(buffer:ArrayBuffer, rootScale?:number):readonly number[] {
  if(rootScale!==undefined && (!Number.isFinite(rootScale) || rootScale<=0)) throw new RangeError("Invalid combat model root scale");
  const view=new DataView(buffer);
  if(buffer.byteLength<20 || view.getUint32(0,true)!==0x46546c67 || view.getUint32(4,true)!==2 || view.getUint32(8,true)!==buffer.byteLength)throw new Error("Invalid model GLB");
  let document:Document|undefined,bin:DataView|undefined;
  for(let offset=12;offset<buffer.byteLength;) {
    if(offset+8>buffer.byteLength)throw new Error("Truncated model chunk");
    const size=view.getUint32(offset,true),type=view.getUint32(offset+4,true);offset+=8;
    if(offset+size>buffer.byteLength)throw new Error("Truncated model payload");
    if(type===0x4e4f534a)document=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,offset,size))) as Document;
    if(type===0x004e4942)bin=new DataView(buffer,offset,size);
    offset+=size;
  }
  if(!document || !bin)throw new Error("Model needs JSON and embedded binary chunks");
  const g=document,binary=bin;
  function accessor(index:number,expected:string):number[][] {
    const a=g.accessors[index];
    if(!a || a.type!==expected || a.sparse)throw new Error(`Unsupported model accessor ${index}`);
    const v=g.bufferViews[a.bufferView],size=a.componentType===5121?1:a.componentType===5123?2:a.componentType===5126?4:0;
    if(!v || v.buffer!==0 || !size)throw new Error("Unsupported model component/buffer");
    const width=expected==="MAT4"?16:expected==="VEC3"?3:4,stride=v.byteStride??width*size,start=(v.byteOffset??0)+(a.byteOffset??0);
    if(stride<width*size || start<0 || start+Math.max(0,a.count-1)*stride+width*size>(v.byteOffset??0)+v.byteLength || (v.byteOffset??0)+v.byteLength>binary.byteLength)throw new Error("Model accessor out of bounds");
    return Array.from({length:a.count},(_,i)=>Array.from({length:width},(_,j)=>{
      const offset=start+i*stride+j*size;
      let value=a.componentType===5126?binary.getFloat32(offset,true):a.componentType===5123?binary.getUint16(offset,true):binary.getUint8(offset);
      if(a.normalized && a.componentType!==5126)value/=a.componentType===5123?65535:255;
      if(!Number.isFinite(value))throw new Error("Nonfinite model component");
      return value;
    }));
  }
  const parents=new Map<number,number>();
  g.nodes.forEach((n,i)=>{for(const child of n.children??[]){if(parents.has(child))throw new Error("Ambiguous model hierarchy");parents.set(child,i);}});
  const worlds=new Map<number,Matrix>(),visiting=new Set<number>();
  function world(index:number):Matrix {
    const cached=worlds.get(index);if(cached)return cached;
    if(visiting.has(index) || !g.nodes[index])throw new Error("Invalid model hierarchy");
    visiting.add(index);
    const parent=parents.get(index);
    let matrix=transform(g.nodes[index]);
    if(parent!==undefined) {
      matrix=multiply(world(parent),matrix);
    } else if(rootScale!==undefined) {
      const authoredScale=Math.hypot(matrix[0],matrix[1],matrix[2]);
      const scaleY=Math.hypot(matrix[4],matrix[5],matrix[6]);
      const scaleZ=Math.hypot(matrix[8],matrix[9],matrix[10]);
      if(!(authoredScale>0) || Math.abs(scaleY-authoredScale)>1e-6 || Math.abs(scaleZ-authoredScale)>1e-6) {
        throw new Error("Combat models require a uniform rig root scale");
      }
      const adjustment=rootScale/authoredScale;
      matrix=matrix.map((value,i)=>i<12?value*adjustment:value);
    }
    visiting.delete(index);worlds.set(index,matrix);return matrix;
  }
  const names=catalog.skeleton.map(j=>j.node);
  const modelBones=["Pelvis","LowerAbdomen","UpperBody","Neck","Head","LeftLowerLeg","LeftUpperLeg","LeftFoot","LeftHand","LeftFingers","LeftForearm","LeftUpperArm","RightLowerLeg","RightUpperLeg","RightFoot","RightForearm","RightHand","RightFingers","RightUpperArm"];
  const boneIndices=new Map<string,number>();
  names.forEach((name,i)=>{boneIndices.set(name,i);boneIndices.set(modelBones[i],i);});
  const bounds=names.map(()=>({minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity,count:0}));
  let vertices=0;
  for(const [index,node] of g.nodes.entries())if(node.mesh!==undefined && node.skin!==undefined) {
    const skin=g.skins[node.skin],mesh=g.meshes[node.mesh];
    if(!skin || !mesh)throw new Error("Missing skinned mesh");
    const joints=skin.joints.map(joint=>{
      const mapped=boneIndices.get(g.nodes[joint]?.name??"");if(mapped===undefined)throw new Error("Model uses an unknown bone");return mapped;
    });
    const inverseBinds=skin.inverseBindMatrices===undefined?skin.joints.map(()=>identity()):accessor(skin.inverseBindMatrices,"MAT4");
    if(inverseBinds.length!==skin.joints.length)throw new Error("Mismatched inverse-bind matrices");
    // Mesh-global * inverse(mesh-global) cancels in glTF skinning. The supplied
    // exports' inverse binds already compensate their armature scale.
    const matrices=skin.joints.map((joint,i)=>multiply(world(joint),inverseBinds[i]));
    for(const primitive of mesh.primitives) {
      const p=accessor(primitive.attributes.POSITION,"VEC3"),j=accessor(primitive.attributes.JOINTS_0,"VEC4"),w=accessor(primitive.attributes.WEIGHTS_0,"VEC4");
      if(p.length!==j.length || p.length!==w.length)throw new Error("Mismatched model vertex attributes");
      for(let i=0;i<p.length;i++) {
        const influences=w[i].map((weight,k)=>weight>0?k:-1).filter(k=>k>=0);
        if(w[i].some(weight=>weight<0) || influences.length!==1 || Math.abs(w[i][influences[0]]-1)>0.000001)throw new Error("Blended skin weights need a separately approved hit-bounds rule");
        const skinJoint=j[i][influences[0]];
        if(!Number.isInteger(skinJoint) || joints[skinJoint]===undefined)throw new Error("Invalid skin joint index");
        const b=bounds[joints[skinJoint]],matrix=matrices[skinJoint],[x,y,z]=p[i];
        // Metres -> game units, including every parent transform and the model's scale.
        const X=(matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])*100,Z=(matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14])*100;
        b.minX=Math.min(b.minX,X);b.maxX=Math.max(b.maxX,X);b.minZ=Math.min(b.minZ,Z);b.maxZ=Math.max(b.maxZ,Z);b.count++;vertices++;
      }
    }
  }
  if(!vertices)throw new Error("No rigid skinned vertices in model");
  return Object.freeze(bounds.map((b,i)=>jointHitRadius(i+1,b.count?Math.max(b.maxX-b.minX,b.maxZ-b.minZ):0)));
}

const fetchModelBytes:ClipBytes=async path=>{
  const response=await fetch(requireAsset(path));
  if(!response.ok)throw new Error(`Cannot load ${path}: ${response.status}`);
  return response.arrayBuffer();
};
const modelCaches=new WeakMap<ClipBytes,Map<string,Promise<readonly number[]>>>();

export function loadModelHitRadii(path:string,bytes:ClipBytes=fetchModelBytes):Promise<readonly number[]> {
  let cache=modelCaches.get(bytes);
  if(!cache) {
    cache=new Map();
    modelCaches.set(bytes,cache);
  }
  const cached=cache.get(path);
  if(cached)return cached;
  const load=Promise.resolve().then(()=>bytes(path)).then(buffer=>numericHitRadii(buffer,COMBAT_MODEL_ROOT_SCALE)).catch(error=>{
    cache.delete(path);
    throw error;
  });
  cache.set(path,load);
  return load;
}
