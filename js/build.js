// Man-made things: ramps, decks, scaffolds, containers, buildings, fences. One material, one texture array.
import * as THREE from 'three';
import { textureArray, texture, rng, lerp, clamp } from './util.js';
export const L = { plank: 0, wood: 1, plate: 2, corr: 3, cont: 4, rust: 5, conc: 6, brick: 7, bark: 8, paint: 9 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Builder {
  constructor(size = 30) { this.size = size; this.m = new Map(); this.r = rng(77); }
  bucket(z) { const k = Math.floor(z / this.size); let b = this.m.get(k); if (!b) this.m.set(k, b = { p: [], n: [], u: [], l: [], t: [], i: [] }); return b; }
  quad(b, a, c, d, e, n, uw, uh, lay, tint, met, uo, vo, turn) {
    const k = b.p.length / 3; for (const q of [a, c, d, e]) { b.p.push(q.x, q.y, q.z); b.n.push(n.x, n.y, n.z); b.l.push(lay); b.t.push(tint[0], tint[1], tint[2], met); }
    const U = turn ? [[uo, vo], [uo, vo + uw], [uo + uh, vo + uw], [uo + uh, vo]] : [[uo, vo], [uo + uw, vo], [uo + uw, vo + uh], [uo, vo + uh]]; for (const q of U) b.u.push(q[0], q[1]); b.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  // c centre, X/Y/Z unit axes, h half extents. uv runs along X unless turned
  box(c, X, Y, Z, h, lay, o = {}) {
    const b = this.bucket(c.z), d = o.d ?? 0.5, T = o.tint || [1, 1, 1], m = o.met ?? (lay === 2 || lay === 5 || lay === 3 ? 0.6 : 0), uo = this.r() * 7, vo = this.r() * 7, x = X.clone().multiplyScalar(h[0]), y = Y.clone().multiplyScalar(h[1]), z = Z.clone().multiplyScalar(h[2]);
    const P = (a, e, f) => c.clone().addScaledVector(x, a).addScaledVector(y, e).addScaledVector(z, f), w = h[0] * 2 * d, hh = h[1] * 2 * d, dp = h[2] * 2 * d, t = o.turn, nX = X.clone().negate(), nY = Y.clone().negate(), nZ = Z.clone().negate();
    this.quad(b, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), Z, w, hh, lay, T, m, uo, vo, t); this.quad(b, P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), nZ, w, hh, lay, T, m, uo, vo, t);
    this.quad(b, P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), Y, w, dp, lay, T, m, uo, vo, t); if (!o.noBottom) this.quad(b, P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), nY, w, dp, lay, T, m, uo, vo, t);
    if (!o.noEnds) { this.quad(b, P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), X, dp, hh, lay, T, m, uo, vo, t); this.quad(b, P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), nX, dp, hh, lay, T, m, uo, vo, t); }
  }
  // beam of rectangular section between two points
  beam(a, b, w, h, lay, o) { const X = b.clone().sub(a), l = X.length(); if (l < 1e-3) return; X.divideScalar(l); const up = Math.abs(X.y) > 0.95 ? V(0, 0, 1) : V(0, 1, 0), Z = X.clone().cross(up).normalize(), Y = Z.clone().cross(X); this.box(a.clone().add(b).multiplyScalar(0.5), X, Y, Z, [l / 2, h / 2, w / 2], lay, o); }
  tube(a, b, r0, r1, seg, lay, o = {}) {
    const k = this.bucket((a.z + b.z) / 2), X = b.clone().sub(a), l = X.length(); X.divideScalar(l); const up = Math.abs(X.y) > 0.95 ? V(0, 0, 1) : V(0, 1, 0), Z = X.clone().cross(up).normalize(), Y = Z.clone().cross(X), d = o.d ?? 0.5, T = o.tint || [1, 1, 1], m = o.met ?? (lay === 2 || lay === 5 || lay === 3 ? 0.6 : 0), uo = this.r() * 5, vo = this.r() * 5, base = k.p.length / 3, rep = Math.max(1, Math.round(2 * Math.PI * Math.max(r0, r1) * d));
    for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, n = Y.clone().multiplyScalar(Math.cos(t)).addScaledVector(Z, Math.sin(t)); for (const [q, r, f] of [[a, r0, 0], [b, r1, 1]]) { const p = q.clone().addScaledVector(n, r); k.p.push(p.x, p.y, p.z); k.n.push(n.x, n.y, n.z); const al = f * l * d + uo, ar = i / seg * rep + vo; o.turn ? k.u.push(ar, al) : k.u.push(al, ar); k.l.push(lay); k.t.push(...T, m); } if (i < seg) { const j = base + i * 2; k.i.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); } }
    if (o.caps !== false) for (const [q, r, n, s] of [[a, r0, X.clone().negate(), 1], [b, r1, X, 0]]) { if (r < 0.01) continue; const c = k.p.length / 3; k.p.push(q.x, q.y, q.z); k.n.push(n.x, n.y, n.z); k.u.push(uo, vo); k.l.push(o.cap ?? lay); k.t.push(...(o.capTint || T), m); for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, p = q.clone().addScaledVector(Y, Math.cos(t) * r).addScaledVector(Z, Math.sin(t) * r); k.p.push(p.x, p.y, p.z); k.n.push(n.x, n.y, n.z); k.u.push(uo + Math.cos(t) * r * d * 2, vo + Math.sin(t) * r * d * 2); k.l.push(o.cap ?? lay); k.t.push(...(o.capTint || T), m); if (i) s ? k.i.push(c, c + i, c + i + 1) : k.i.push(c, c + i + 1, c + i); } }
  }
  build(mat) {
    const g = new THREE.Group(); for (const b of this.m.values()) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); q.setAttribute('lay', new THREE.Float32BufferAttribute(b.l, 1)); q.setAttribute('tnt', new THREE.Float32BufferAttribute(b.t, 4)); q.setIndex(b.i); q.computeBoundingSphere(); const m = new THREE.Mesh(q, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; g.add(m); } return g;
  }
}
export async function buildMaterial(render, wet) {
  const n = [...Array(9).keys()], [tc, tn] = await Promise.all([textureArray(render.r, n.map(i => `tex/st_${i}_c.webp`), true), textureArray(render.r, n.map(i => `tex/st_${i}_n.webp`), false)]);
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.tc = { value: tc }; s.uniforms.tn = { value: tn };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute float lay; attribute vec4 tnt; varying vec2 vU; varying float vL; varying vec4 vT; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vU=uv; vL=lay; vT=tnt; vWP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      uniform highp sampler2DArray tc, tn; varying vec2 vU; varying float vL; varying vec4 vT; varying vec3 vWP; vec4 nS;
      float hh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float hn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', /* glsl */`float ly=floor(vL+0.5); bool pt=ly>8.5; float l2=pt?2.0:ly; vec4 cS=texture(tc,vec3(vU,l2)); nS=texture(tn,vec3(vU,l2)); 
        vec3 al=pt?vT.rgb*(0.75+0.5*dot(cS.rgb,vec3(0.4))):cS.rgb*vT.rgb; float gr=hn(vWP.xz*0.9+vWP.y*1.3)*0.6+hn(vWP.xy*3.1+vWP.z*2.0)*0.4; al*=0.72+0.5*gr; diffuseColor.rgb=al;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=clamp(nS.z${wet ? '*0.62' : ''},0.08,1.0); if(ly<1.5||ly==8.0) roughnessFactor=max(roughnessFactor,0.62); if(vL>8.5) roughnessFactor=${wet ? '0.28' : '0.45'};`).replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vT.a;')
      .replace('#include <normal_fragment_maps>', /* glsl */`{ vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vU), s1=dFdy(vU); vec3 N=normal, q1p=cross(q1,N), q0p=cross(N,q0); vec3 T=q1p*s0.x+q0p*s1.x, B=q1p*s0.y+q0p*s1.y; float dm=max(dot(T,T),dot(B,B)); float sc=dm==0.0?0.0:inversesqrt(dm)*faceDirection; vec2 nn=(nS.xy*2.0-1.0)*(vL>8.5?0.35:1.0); normal=normalize(T*nn.x*sc-B*nn.y*sc+N); }`);
  };
  m.customProgramCacheKey = () => 'build' + (wet ? 1 : 0); return m;
}
// Facade boxes with their own large textures, optional lit windows
export async function facadeMaterial(name, lit) {
  const [map, nm] = await Promise.all([texture(`tex/${name}.webp`, true), texture(`tex/${name}_n.webp`, false)]), m = new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 0.8 });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'vec3 nrT=texture2D(normalMap,vNormalMapUv).xyz; float roughnessFactor=nrT.z*0.8;').replace('#include <normal_fragment_maps>', 'vec3 mapN=vec3(nrT.xy*2.0-1.0,0.0); mapN.z=sqrt(max(0.05,1.0-dot(mapN.xy,mapN.xy))); normal=normalize(tbn*mapN);')
    .replace('#include <emissivemap_fragment>', lit ? /* glsl */`{ vec2 q=vMapUv, id=floor(q), f=fract(q); float w=-1.0; ${name === 'fa' ? 'if(f.y>0.27&&f.y<0.66){ if(f.x>0.217&&f.x<0.313) w=1.0; else if(f.x>0.355&&f.x<0.451) w=2.0; else if(f.x>0.549&&f.x<0.646) w=3.0; else if(f.x>0.687&&f.x<0.784) w=4.0; else if(f.x>0.880) w=5.0; }' : 'if(f.y>0.18&&f.y<0.34&&f.x>0.04&&f.x<0.955) w=floor(f.x*4.0);'}
      float h=fract(sin(dot(id+w*0.37,vec2(127.1,311.7)))*43758.5453); if(w>=0.0&&h>${name === 'fa' ? '0.80' : '0.66'}){ float g=smoothstep(0.03,0.16,dot(diffuseColor.rgb,vec3(0.33))); totalEmissiveRadiance+=vec3(1.0,0.62,0.28)*g*(0.9+fract(h*91.0)*1.4); } }` : ''); }; m.customProgramCacheKey = () => 'fac' + name + lit; return m;
}
export function facadeBox(group, mat, roofB, x, y, z, w, h, d, tw, th, o = {}) {
  const P = [], N = [], U = [], I = [], hw = w / 2, hd = d / 2, q = (a, b, n, len) => { const k = P.length / 3; P.push(a[0], y, a[1], b[0], y, b[1], b[0], y + h, b[1], a[0], y + h, a[1]); for (let i = 0; i < 4; i++) N.push(...n); const uo = o.uo || 0; U.push(uo, 1, uo + len / tw, 1, uo + len / tw, 1 - h / th, uo, 1 - h / th); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const A = [x - hw, z + hd], B = [x + hw, z + hd], C = [x + hw, z - hd], D = [x - hw, z - hd]; q(A, B, [0, 0, 1], w); q(B, C, [1, 0, 0], d); q(C, D, [0, 0, -1], w); q(D, A, [-1, 0, 0], d);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
  if (roofB) { const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), lay = o.roof ?? L.conc; roofB.box(V(x, y + h + 0.1, z), X, Y, Z, [hw + 0.25, 0.2, hd + 0.25], lay, { d: 0.25 }); for (const [cx, cz, sx, sz] of [[0, hd, hw, 0.2], [0, -hd, hw, 0.2], [hw, 0, 0.2, hd], [-hw, 0, 0.2, hd]]) roofB.box(V(x + cx, y + h + 0.6, z + cz), X, Y, Z, [sx + 0.2, 0.5, sz], lay, { d: 0.25 }); }
  return m;
}
export function container(B, c, yaw, long, col, tilt = 0) {
  const X = V(Math.cos(yaw), tilt, -Math.sin(yaw)).normalize(), Z = V(Math.sin(yaw), 0, Math.cos(yaw)), Y = Z.clone().cross(X), hl = long / 2, hw = 1.22, hh = 1.295, o = { tint: col, d: 1 / 2.44, met: 0.25 }, C = c.clone().addScaledVector(Y, hh);
  B.box(C, X, Y, Z, [hl - 0.05, hh - 0.05, hw - 0.04], L.cont, o); const dk = col.map(v => v * 0.7);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { B.box(C.clone().addScaledVector(X, a * (hl - 0.08)).addScaledVector(Z, b * (hw - 0.08)), X, Y, Z, [0.08, hh, 0.08], L.paint, { tint: dk, met: 0.3 }); B.box(C.clone().addScaledVector(Y, a * (hh - 0.07)).addScaledVector(Z, b * (hw - 0.05)), X, Y, Z, [hl, 0.07, 0.06], L.paint, { tint: dk, met: 0.3 }); B.box(C.clone().addScaledVector(Y, a * (hh - 0.07)).addScaledVector(X, b * (hl - 0.05)), X, Y, Z, [0.06, 0.07, hw], L.paint, { tint: dk, met: 0.3 }); }
  for (const k of [-0.75, -0.3, 0.3, 0.75]) { const q = C.clone().addScaledVector(X, hl + 0.03).addScaledVector(Z, k * hw); B.tube(q.clone().addScaledVector(Y, -hh + 0.1), q.clone().addScaledVector(Y, hh - 0.1), 0.022, 0.022, 6, L.plate, { tint: [0.9, 0.9, 0.9] }); B.box(q.clone().addScaledVector(Y, -0.25), X, Y, Z, [0.02, 0.05, 0.13], L.plate); }
}
// Rideable surfaces: ramps, landing platforms, bridges
export function buildDeck(B, T, d, ground) {
  const Zs = s => -s, w = d.w, R = B.r, steel = d.kind === 'steel', log = d.kind === 'log', at = (s, v) => { const x = T.cx(s) + v; return V(x, T.profile(s), Zs(s)); };
  const step = steel ? 1.2 : log ? 0.155 : 0.172;
  for (let s = d.a; s < d.b - 0.02; s += step) {
    const s1 = Math.min(d.b, s + step), a = at(s, 0), b = at(s1, 0), F = b.clone().sub(a), l = F.length(); F.divideScalar(l); const X = V(1, 0, 0), Y = X.clone().cross(F); if (Y.y < 0) Y.negate(); const c = a.add(b).multiplyScalar(0.5), jw = log ? w + 0.04 + R() * 0.24 : w + (steel ? 0 : R() * 0.05), g = 0.82 + R() * 0.3;
    if (log) { const e = (R() - 0.5) * 0.1; B.tube(c.clone().addScaledVector(X, -jw + e).addScaledVector(Y, -0.074), c.clone().addScaledVector(X, jw + e).addScaledVector(Y, -0.074), 0.076 + R() * 0.008, 0.076, 9, L.bark, { tint: [g * 1.25, g * 1.15, g], d: 1.0, cap: L.wood, capTint: [1.5, 1.3, 1] }); }
    else if (steel) B.box(c.addScaledVector(Y, -0.02), X, Y, F, [jw, 0.02, l / 2 - 0.006], L.plate, { tint: [g, g, g], d: 0.8, met: 0.7 });
    else B.box(c.addScaledVector(Y, -0.022 - R() * 0.004), X, Y, F, [jw, 0.02, l / 2 - 0.006], L.plank, { tint: [g * 1.75, g * 1.60, g * 1.25], d: 0.5, turn: 1 });
  }
  // side rails follow the curve
  const N = Math.max(2, Math.ceil((d.b - d.a) / 0.9)), lay = steel ? L.rust : L.wood; for (let k = 0; k < N; k++) for (const v of [-w + 0.12, 0, w - 0.12]) { const a = at(lerp(d.a, d.b, k / N), v), b = at(lerp(d.a, d.b, (k + 1) / N), v); a.y -= 0.17; b.y -= 0.17; B.beam(a, b, steel ? 0.09 : 0.07, 0.2, log ? L.bark : lay); }
  const M = Math.max(1, Math.round((d.b - d.a) / 1.9)), post = []; for (let k = 0; k <= M; k++) { const s = lerp(d.a + 0.15, d.b - 0.12, k / M); for (const v of [-w + 0.12, w - 0.12]) { const t = at(s, v); t.y -= 0.2; const y0 = ground(t.x, t.z) - 0.4; if (t.y - y0 < 0.25) { post.push(null); continue; } const b = V(t.x, y0, t.z); steel ? B.tube(b, t, 0.04, 0.04, 8, L.rust) : log ? B.tube(b, t, 0.08, 0.07, 8, L.bark, { d: 1 }) : B.beam(b, t, 0.1, 0.1, L.wood); post.push([b, t]); } }
  for (let k = 0; k < post.length; k++) { const p = post[k]; if (!p) continue; const br = (a, b) => steel ? B.tube(a, b, 0.024, 0.024, 6, L.rust) : B.beam(a, b, 0.035, 0.11, L.wood); const lift = (q, f) => q[0].clone().lerp(q[1], f), hgt = p[1].y - p[0].y; if (hgt < 0.9) continue;
    const n = Math.max(1, Math.round(hgt / 2.6)); for (const o of [k % 2 === 0 ? post[k + 1] : null, post[k + 2]]) if (o) for (let i = 0; i < n; i++) { br(lift(p, (i + 0.15) / n), lift(o, (i + 0.95) / n)); if (steel || i) br(lift(p, (i + 0.95) / n), lift(o, (i + 0.95) / n)); } }
  if (steel && !d.bridge && !d.land) { for (const v of [-w, w]) for (let k = 0; k < N; k++) { const a = at(lerp(d.a, d.b, k / N), v), b = at(lerp(d.a, d.b, (k + 1) / N), v), ya = ground(a.x, a.z), h = Math.min(a.y, b.y) - ya; if (h > 0.6) B.box(V((a.x + b.x) / 2 + Math.sign(v) * 0.03, ya + h / 2 - 0.15, (a.z + b.z) / 2), V(0, 0, 1), V(0, 1, 0), V(1, 0, 0), [Math.abs(a.z - b.z) / 2, h / 2 - 0.12, 0.015], L.corr, { d: 0.5 }); } }
}
