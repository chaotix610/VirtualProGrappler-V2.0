/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/hitRadii.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { requireAsset } from "../assets";
import { jointHitRadius } from "@/game/combat/strikeGeometry";
import type { ClipBytes } from "./animations";
import { COMBAT_MODEL_ROOT_SCALE, jointNames, modelBoneNames } from "./skeleton";

/**
 * `rootScale` requests normalized radii: the model's authored root scale is
 * replaced by this metres-per-unit scale and its root yaw is undone, exactly
 * like `CombatCharacterRig`'s normalization wrapper. Omit it for raw
 * authored-space diagnostics.
 */
export interface HitRadiiOptions {
  readonly rootScale?: number;
}

interface Node {name?:string;children?:number[];translation?:number[];rotation?:number[];scale?:number[];matrix?:number[];mesh?:number;skin?:number}
interface Document {
  nodes:Node[];
  skins:{joints:number[];inverseBindMatrices?:number}[];
  meshes:{primitives:{attributes:Record<string,number>}[]}[];
  accessors:{bufferView:number;byteOffset?:number;componentType:number;count:number;type:string;normalized?:boolean;sparse?:unknown}[];
  bufferViews:{buffer:number;byteOffset?:number;byteLength:number;byteStride?:number}[];
}
type Matrix=readonly number[];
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

// The renderer's root criteria (CombatCharacterRig): yaw-only rotation and a
// positive uniform scale within these component tolerances.
const ROOT_ROTATION_TOLERANCE=1e-6,ROOT_SCALE_TOLERANCE=1e-9;
const ROOT_CRITERIA="Model root must use yaw and uniform positive scale";

/** Decomposes a supported character root into its uniform scale and yaw (radians). */
function rootScaleAndYaw(node:Node):{scale:number;yaw:number} {
  if(node.matrix) {
    const m=transform(node);
    if(Math.abs(m[3])>ROOT_SCALE_TOLERANCE || Math.abs(m[7])>ROOT_SCALE_TOLERANCE || Math.abs(m[11])>ROOT_SCALE_TOLERANCE || Math.abs(m[15]-1)>ROOT_SCALE_TOLERANCE) {
      throw new Error("Model root matrix is not affine");
    }
    const sx=Math.hypot(m[0],m[1],m[2]),sy=Math.hypot(m[4],m[5],m[6]),sz=Math.hypot(m[8],m[9],m[10]);
    if(!(sx>0) || Math.abs(sx-sy)>ROOT_SCALE_TOLERANCE || Math.abs(sx-sz)>ROOT_SCALE_TOLERANCE)throw new Error(ROOT_CRITERIA);
    // A yaw rotation keeps Y vertical and turns the X/Z columns as a proper
    // rotation pair; tilt, reflection and shear all break this pattern.
    const yaw=Math.atan2(m[8]/sz,m[0]/sx),c=Math.cos(yaw),n=Math.sin(yaw);
    const expected=[c,0,-n,0,1,0,n,0,c],actual=[m[0]/sx,m[1]/sx,m[2]/sx,m[4]/sy,m[5]/sy,m[6]/sy,m[8]/sz,m[9]/sz,m[10]/sz];
    if(actual.some((value,i)=>Math.abs(value-expected[i])>2*ROOT_ROTATION_TOLERANCE))throw new Error(ROOT_CRITERIA);
    return {scale:sx,yaw};
  }
  const rotation=node.rotation??[0,0,0,1],s=node.scale??[1,1,1],[x,y,z,w]=rotation;
  if(rotation.length!==4 || s.length!==3 || [...rotation,...s].some(v=>!Number.isFinite(v))) {
    throw new Error("Invalid model root transform");
  }
  if(Math.abs(Math.hypot(x,y,z,w)-1)>ROOT_ROTATION_TOLERANCE)throw new Error("Model root rotation must be a unit quaternion");
  if(Math.abs(x)>ROOT_ROTATION_TOLERANCE || Math.abs(z)>ROOT_ROTATION_TOLERANCE ||
    !(s[0]>0) || Math.abs(s[0]-s[1])>ROOT_SCALE_TOLERANCE || Math.abs(s[0]-s[2])>ROOT_SCALE_TOLERANCE)throw new Error(ROOT_CRITERIA);
  return {scale:s[0],yaw:2*Math.atan2(y,w)};
}

// UNVERIFIED: MOVE-SYSTEM §10.1: approved rigid-vertex bind-pose bounds, with model scale.
// CHAR-D1: with `rootScale`, normalize to the renderer's skeleton-exact scale.
export function numericHitRadii(buffer:ArrayBuffer,options:HitRadiiOptions={}):readonly number[] {
  const target=options.rootScale;
  if(target!==undefined && (!Number.isFinite(target) || target<=0))throw new Error("Invalid target model root scale");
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
    const parent=parents.get(index),m=multiply(parent===undefined?identity():world(parent),transform(g.nodes[index]));
    visiting.delete(index);worlds.set(index,m);return m;
  }
  const boneIndices=new Map<string,number>();
  jointNames.forEach((name,i)=>{boneIndices.set(name,i);boneIndices.set(modelBoneNames[i],i);});
  // Normalized mode: the one pelvis used by the skinned meshes identifies the
  // same authored root that CombatCharacterRig wraps.
  let factor=1,cos=1,sin=0;
  if(target!==undefined) {
    const pelvises=new Set<number>();
    for(const node of g.nodes)if(node.mesh!==undefined && node.skin!==undefined) {
      for(const joint of g.skins[node.skin]?.joints??[])if(boneIndices.get(g.nodes[joint]?.name??"")===0)pelvises.add(joint);
    }
    if(!pelvises.size)throw new Error("Model has no skinned pelvis");
    if(pelvises.size>1)throw new Error("Ambiguous model pelvis");
    const [pelvis]=pelvises,root=parents.get(pelvis);
    if(root===undefined || parents.has(root))throw new Error("Model pelvis needs a top-level root node");
    const {scale,yaw}=rootScaleAndYaw(g.nodes[root]);
    factor=target/scale;cos=Math.cos(yaw);sin=Math.sin(yaw);
  }
  const bounds=jointNames.map(()=>({minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity,count:0}));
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
        const worldX=(matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])*100,worldZ=(matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14])*100;
        // Undo the root yaw (identity in raw mode) so X/Z extents use the model's own axes.
        const X=worldX*cos-worldZ*sin,Z=worldX*sin+worldZ*cos;
        b.minX=Math.min(b.minX,X);b.maxX=Math.max(b.maxX,X);b.minZ=Math.min(b.minZ,Z);b.maxZ=Math.max(b.maxZ,Z);b.count++;vertices++;
      }
    }
  }
  if(!vertices)throw new Error("No rigid skinned vertices in model");
  return Object.freeze(bounds.map((b,i)=>jointHitRadius(i+1,b.count?Math.max(b.maxX-b.minX,b.maxZ-b.minZ)*factor:0)));
}

/** Fetches a bundled model GLB by repository path. */
export async function fetchModelBytes(path:string,signal?:AbortSignal):Promise<ArrayBuffer> {
  const response=await fetch(requireAsset(path),{signal});
  if(!response.ok)throw new Error(`Cannot load ${path}: ${response.status}`);
  return response.arrayBuffer();
}

/** Raw authored-space reads unless options request normalization (CHAR-D1). */
export function loadModelHitRadii(path:string,options?:HitRadiiOptions,bytes?:ClipBytes):Promise<readonly number[]>;
export function loadModelHitRadii(path:string,bytes:ClipBytes):Promise<readonly number[]>;
export async function loadModelHitRadii(path:string,second?:HitRadiiOptions|ClipBytes,third?:ClipBytes):Promise<readonly number[]> {
  const [options,bytes]=typeof second==="function"?[{},second]:[second??{},third??((input:string)=>fetchModelBytes(input))];
  return numericHitRadii(await bytes(path),options);
}

export type ModelBytes=(path:string,signal:AbortSignal)=>Promise<ArrayBuffer>;

function namedError(path:string,cause:unknown):Error {
  const message=cause instanceof Error?cause.message:String(cause);
  return new Error(message.includes(path)?message:`${path}: ${message}`,{cause});
}

/**
 * Tool-session model resources (CHAR-D2): one lazy, shared GLB byte read per
 * repository path for the numeric decoder and every scene's Babylon import,
 * plus normalized hit radii cached by path. Pending work is coalesced and
 * bound to this object's lifetime, failed reads are dropped for retry, and
 * `dispose()` aborts outstanding reads and releases every cache.
 */
export class CombatModelResources {
  private readonly controller=new AbortController();
  private readonly reads=new Map<string,Promise<ArrayBuffer>>();
  private readonly loads=new Map<string,Promise<readonly number[]>>();
  private readonly cache=new Map<string,readonly number[]>();
  private readonly unlink?:()=>void;
  /** Underlying byte reads and numeric decodes started, for lifecycle checks. */
  readonly counts={reads:0,decodes:0};

  constructor(private readonly read:ModelBytes=fetchModelBytes,signal?:AbortSignal) {
    if(signal?.aborted)this.controller.abort(signal.reason);
    else if(signal) {
      const abort=()=>this.dispose(signal.reason);
      signal.addEventListener("abort",abort,{once:true});
      this.unlink=()=>signal.removeEventListener("abort",abort);
    }
  }

  get signal():AbortSignal {return this.controller.signal;}
  /** Successful normalized vectors by model path; entries are frozen and never replaced. */
  get vectors():ReadonlyMap<string,readonly number[]> {return this.cache;}

  /** The shared GLB bytes. Consumers must treat the buffer as read-only. */
  bytes(path:string):Promise<ArrayBuffer> {
    const {signal}=this.controller;
    if(signal.aborted)return Promise.reject(signal.reason);
    let pending=this.reads.get(path);
    if(!pending) {
      this.counts.reads++;
      // Settle on abort even if the reader ignores its signal; late bytes are dropped.
      const read=new Promise<ArrayBuffer>((resolve,reject)=>{
        const abort=()=>reject(signal.reason);
        signal.addEventListener("abort",abort,{once:true});
        Promise.resolve().then(()=>this.read(path,signal)).then(buffer=>{
          signal.removeEventListener("abort",abort);
          if(signal.aborted)reject(signal.reason);else resolve(buffer);
        },error=>{signal.removeEventListener("abort",abort);reject(error);});
      });
      read.catch(()=>{if(this.reads.get(path)===read)this.reads.delete(path);});
      this.reads.set(path,pending=read);
    }
    return pending;
  }

  /** Normalized radii at the combat model scale, named by path on failure. */
  radii(path:string):Promise<readonly number[]> {
    const cached=this.cache.get(path);
    if(cached)return Promise.resolve(cached);
    const {signal}=this.controller;
    if(signal.aborted)return Promise.reject(signal.reason);
    let pending=this.loads.get(path);
    if(!pending) {
      const raw=this.bytes(path);
      const load:Promise<readonly number[]>=raw.then(buffer=>{
        this.counts.decodes++;
        let vector:readonly number[];
        try { vector=numericHitRadii(buffer,{rootScale:COMBAT_MODEL_ROOT_SCALE}); }
        catch(cause) {
          // Drop corrupt bytes so a subsequent retry can re-fetch the model.
          if(this.reads.get(path)===raw)this.reads.delete(path);
          throw cause;
        }
        signal.throwIfAborted();
        this.cache.set(path,vector);
        return vector;
      }).catch(cause=>{throw namedError(path,cause);}).finally(()=>{if(this.loads.get(path)===load)this.loads.delete(path);});
      this.loads.set(path,pending=load);
    }
    return pending;
  }

  peek(path:string):readonly number[]|undefined {return this.cache.get(path);}

  dispose(reason:unknown=new DOMException("Model resources were released","AbortError")):void {
    if(this.controller.signal.aborted && !this.cache.size && !this.reads.size)return;
    if(!this.controller.signal.aborted)this.controller.abort(reason);
    this.unlink?.();
    this.reads.clear();
    this.loads.clear();
    this.cache.clear();
  }
}
