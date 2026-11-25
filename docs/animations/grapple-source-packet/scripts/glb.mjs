// Mirrors src/data/combat/clips.ts numericClip: world joint positions in game units (cm).
import fs from "node:fs";
const REPO = "/home/Development/GitHub/chaotix610/VirtualProGrappler-V2/";
const cat = JSON.parse(fs.readFileSync(REPO + "data/animations/animations.json"));
export const JOINTS = cat.skeleton.map(j => j.node);
const mul = (a, b) => { const [x,y,z,w]=a,[X,Y,Z,W]=b; return [w*X+x*W+y*Z-z*Y, w*Y-x*Z+y*W+z*X, w*Z+x*Y-y*X+z*W, w*W-x*X-y*Y-z*Z]; };
const rot = (v, q) => { const [x,y,z,w]=q; const tx=2*(y*v[2]-z*v[1]), ty=2*(z*v[0]-x*v[2]), tz=2*(x*v[1]-y*v[0]); return [v[0]+w*tx+y*tz-z*ty, v[1]+w*ty+z*tx-x*tz, v[2]+w*tz+x*ty-y*tx]; };
const scanCache = new Map();
export function pathOf(file) {
  if (!scanCache.size) {
    const walk = d => { for (const e of fs.readdirSync(d, {withFileTypes:true})) { const p = d + "/" + e.name; if (e.isDirectory()) walk(p); else if (p.endsWith(".glb")) { const fd=fs.openSync(p,"r"); const h=Buffer.alloc(20); fs.readSync(fd,h,0,20,0); const n=h.readUInt32LE(12); const jb=Buffer.alloc(n); fs.readSync(fd,jb,0,n,20); fs.closeSync(fd); try { const id=JSON.parse(jb).asset?.extras?.animation_file; if (typeof id==="number" && !scanCache.has(id)) scanCache.set(id,p); } catch {} } } };
    walk(REPO + "assets/animations");
  }
  return scanCache.get(file);
}
export function load(file) {
  const p = typeof file === "string" ? file : pathOf(file);
  const buf = fs.readFileSync(p);
  const jl = buf.readUInt32LE(12); const g = JSON.parse(buf.subarray(20, 20 + jl));
  const binStart = 20 + jl + 8; const bin = buf.subarray(binStart);
  const acc = i => { const a=g.accessors[i], bv=g.bufferViews[a.bufferView]; const n = a.type==="SCALAR"?1:a.type==="VEC3"?3:4; const st=bv.byteStride??n*4; const o=(bv.byteOffset??0)+(a.byteOffset??0); return Array.from({length:a.count},(_,r)=>Array.from({length:n},(_,c)=>bin.readFloatLE(o+r*st+c*4))); };
  const parents = new Map(); g.nodes.forEach((n,i)=>(n.children??[]).forEach(c=>parents.set(c,i)));
  const jn = JOINTS.map(name => g.nodes.findIndex(n => n.name === name));
  const an = g.animations[0];
  const ch = an.channels.map(c => ({ node: c.target.node, path: c.target.path, v: acc(an.samplers[c.sampler].output) }));
  const count = acc(an.samplers[0].input).length;
  const frames = [];
  for (let f = 0; f < count; f++) {
    const L = g.nodes.map(n => ({ p: n.translation ?? [0,0,0], q: n.rotation ?? [0,0,0,1] }));
    for (const c of ch) { if (c.path === "translation") L[c.node] = {...L[c.node], p: c.v[f]}; else if (c.path==="rotation") L[c.node] = {...L[c.node], q: c.v[f]}; }
    const W = new Map();
    const at = i => { if (W.has(i)) return W.get(i); const pi = parents.get(i); let r = L[i]; if (pi !== undefined) { const P = at(pi), pp = rot(r.p, P.q); r = { p: [P.p[0]+pp[0], P.p[1]+pp[1], P.p[2]+pp[2]], q: mul(P.q, r.q) }; } W.set(i, r); return r; };
    frames.push(jn.map(i => { const p = at(i).p; return [p[0]*100, p[1]*100, p[2]*100]; }));
  }
  return { file, path: p, name: an.name, frames, played: count - 1 };
}
// Pelvis-relative horizontal pose (vertical kept absolute), optionally turned by yaw (deg) about +Y (engine rotate convention).
export function rel(frame, yaw = 0) {
  const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), [px,, pz] = frame[0];
  return frame.map(([x,y,z]) => { const dx = x-px, dz = z-pz; return [dx*c + dz*s, y, dz*c - dx*s]; });
}
export function poseDist(a, b, yaw = 0) {
  const A = rel(a), B = rel(b, yaw); let mx = 0, sum = 0;
  for (let i = 0; i < A.length; i++) { const d = Math.hypot(A[i][0]-B[i][0], A[i][1]-B[i][1], A[i][2]-B[i][2]); mx = Math.max(mx, d); sum += d; }
  return { max: mx, mean: sum / A.length };
}
export function bestYaw(a, b) { let best = null; for (let y = -180; y < 180; y += 5) { const d = poseDist(a, b, y); if (!best || d.mean < best.mean) best = { yaw: y, ...d }; } return best; }
