// Chunked instancing for plants, rocks, props and people, with per-instance LOD and wind.
import * as THREE from 'three';
import { texture, bin, json, glb } from './util.js';

export const shared = { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uWind: { value: 0.6 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uP: { value: 1 } };

const VERT = /* glsl */`
attribute vec4 iA, iB; uniform vec3 uCam, uSun; uniform float uT, uWind, uNear, uFar; varying float vTint; varying vec3 vCtr;
mat3 iRot(){ float c=cos(iB.x), s=sin(iB.x); mat3 R=mat3(c,0.,-s, 0.,1.,0., s,0.,c); vec3 u=normalize(vec3(iB.z,1.,iB.w)); vec3 r=normalize(cross(u,vec3(0.,0.,1.))); vec3 f=cross(r,u); return mat3(r,u,f)*R; }
float iVis(){ float d=distance(uCam.xz,iA.xz)*(0.94+0.12*fract(iA.x*7.13+iA.z*3.7)); return step(uNear,d)*step(d,uFar); }
`;
// kind: 'solid' | 'grass' | 'leaf' | 'card' (billboard)
export function instanced(mat, o) {
  const prev = mat.onBeforeCompile; mat.userData.o = o;
  mat.onBeforeCompile = (s, r) => {
    if (prev) prev(s, r);
    Object.assign(s.uniforms, shared, { uNear: { value: o.near || 0 }, uFar: { value: o.far || 1e4 } });
    const wind = o.wind ? `float hh=max(transformed.y,0.0)*${o.wind.toFixed(4)}; float ph=iA.x*0.21+iA.z*0.17; float g=0.55+0.45*sin(uT*0.7+iA.x*0.045+iA.z*0.03); float k=uWind*hh*hh; transformed.x+=k*(sin(uT*1.9+ph)*0.35+0.5)*g; transformed.z+=k*cos(uT*1.6+ph*1.3)*0.3*g; ${o.flutter ? `transformed+=uWind*${o.flutter.toFixed(3)}*vec3(sin(uT*7.0+position.x*9.0+position.y*5.0),sin(uT*6.1+position.z*8.0),cos(uT*6.7+position.y*7.0));` : ''}` : '';
    const face = o.kind === 'card' ? /* glsl */`
      vec3 toC=${o.shadow ? 'uSun' : 'uCam-iA.xyz'}; vec2 fd=normalize(toC.xz+vec2(1e-4)); vec3 rt=vec3(fd.y,0.0,-fd.x); 
      ${o.views ? `float az=(atan(fd.x,fd.y)-iB.x)/6.2831853*4.0+0.5; float vi=mod(floor(az),4.0); vMapUv=vec2((uv.x+vi)*0.25,uv.y);` : o.cells ? `vMapUv=vec2((uv.x+floor(iB.y*${o.cells}.0))/${o.cells}.0,uv.y); ` : ''}
      transformed=iA.xyz+(rt*position.x*${o.flip ? '(fract(iB.y*37.0)>0.5?1.0:-1.0)' : '1.0'}+vec3(0.,position.y${o.bob ? '*(1.0+0.02*sin(uT*5.0+iA.x*3.0))+max(0.0,sin(uT*7.0+iA.x*5.0+iA.z))*0.10*step(0.5,fract(iB.y*11.0))' : ''},0.))*iA.w*vv;` : `transformed=iRot()*(transformed*iA.w*vv)+iA.xyz;`;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <beginnormal_vertex>', o.kind === 'card' ? `vec2 fdn=normalize(uCam.xz-iA.xz); vec3 objectNormal=normalize(vec3(fdn.x,0.0,fdn.y)*0.55+vec3(fdn.y,0.0,-fdn.x)*position.x*${(o.bulge || 0).toFixed(3)}+vec3(0.0,${o.views ? '0.75' : '0.35'},0.0));` : `#include <beginnormal_vertex>\n objectNormal=iRot()*objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n float vv=iVis(); vTint=iB.y; vCtr=iA.xyz; ${o.kind === 'grass' ? 'vv*=smoothstep(uFar,uFar*0.55,distance(uCam.xz,iA.xz));' : ''} ${wind} ${face}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying float vTint; varying vec3 vCtr; uniform vec3 uSun, uSunCol; float gTr;`);
    if (o.frag) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + o.frag);
    if (o.leaf) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n { vec3 V=normalize(vViewPosition); vec3 L=normalize((viewMatrix*vec4(uSun,0.0)).xyz); float tr=pow(max(dot(-V,L),0.0),3.0)*0.9+0.28; float wrap=max(0.0,0.35-dot(normal,L)*0.35); reflectedLight.directDiffuse+=diffuseColor.rgb*uSunCol*(sunShadow*(tr*0.30+wrap*0.22)*${(o.leaf).toFixed(2)}); }`);
    if (o.nrm) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'vec3 nrT=texture2D(normalMap,vNormalMapUv).xyz; float roughnessFactor=nrT.z;')
      .replace('#include <normal_fragment_maps>', o.leaf ? '' : 'vec3 mapN=vec3(nrT.xy*2.0-1.0,0.0); mapN.z=sqrt(max(0.05,1.0-dot(mapN.xy,mapN.xy))); mapN.xy*=normalScale; normal=normalize(tbn*mapN);');
  };
  mat.customProgramCacheKey = () => JSON.stringify([o, mat.type]);
  return mat;
}
const keepMask = m => { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; };

// One species/prop at one LOD.
export class Field {
  constructor(geo, mat, o = {}) { this.geo = geo; this.mat = mat; this.o = o; this.near = o.near || 0; this.far = o.far || 1e4; this.items = o.items || []; this.size = o.size || 24; this.chunks = []; this.group = new THREE.Group(); }
  add(x, y, z, s, rot, tint, nx = 0, nz = 0) { this.items.push([x, y, z, s, rot, tint, nx, nz]); }
  build() {
    const m = new Map(), q = this.size; for (const it of this.items) { const k = Math.floor(it[0] / q) + ',' + Math.floor(it[2] / q); let a = m.get(k); if (!a) m.set(k, a = []); a.push(it); }
    this.geo.computeBoundingSphere(); const br = this.geo.boundingSphere.radius + this.geo.boundingSphere.center.length();
    for (const a of m.values()) {
      const A = new Float32Array(a.length * 4), B = new Float32Array(a.length * 4), c = new THREE.Vector3(); let ms = 0;
      a.forEach((t, i) => { A.set([t[0], t[1], t[2], t[3]], i * 4); B.set([t[4], t[5], t[6], t[7]], i * 4); c.x += t[0]; c.y += t[1]; c.z += t[2]; ms = Math.max(ms, t[3]); }); c.divideScalar(a.length); let r = 0; for (const t of a) r = Math.max(r, Math.hypot(t[0] - c.x, t[1] - c.y, t[2] - c.z));
      const g = new THREE.InstancedBufferGeometry(); for (const k in this.geo.attributes) g.setAttribute(k, this.geo.attributes[k]); g.setIndex(this.geo.index); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = a.length; g.boundingSphere = new THREE.Sphere(c, r + br * ms);
      const me = new THREE.Mesh(g, this.mat); me.receiveShadow = this.o.receive !== false; me.matrixAutoUpdate = false; if (this.o.cast) { me.castShadow = true; me.customDepthMaterial = this.o.depth; } if (this.o.order) me.renderOrder = this.o.order; me.userData = { c, r }; this.group.add(me); this.chunks.push(me);
    }
    this.items = null; const n = this.chunks.length; this.cx = new Float32Array(n * 4); this.chunks.forEach((m, i) => { const q = m.userData; this.cx.set([q.c.x, q.c.z, this.far + q.r, this.near - q.r], i * 4); }); return this.group;
  }
  update(cam) { const q = this.cx, M = this.chunks, X = cam.x, Z = cam.z; if (!q) return; for (let i = 0, k = 0; i < M.length; i++, k += 4) { const a = q[k] - X, b = q[k + 1] - Z, d = Math.sqrt(a * a + b * b); M[i].visible = d < q[k + 2] && d > q[k + 3]; } }
}
function depthMat(o, map) { return instanced(new THREE.MeshDepthMaterial({ ...(map ? { map } : {}), alphaTest: map ? 0.4 : 0, side: THREE.DoubleSide }), { ...o, frag: '', leaf: 0, nrm: 0, shadow: 1 }); }

// ------------------------------------------------------------------ trees
let treeInfo;
async function treeGeo(name) {
  treeInfo = await json('geo/trees.json'); const I = treeInfo[name], b = await bin(name + '_bin');
  const rd = ([o]) => { const h = new Uint32Array(b, o, 2), n = h[0], ni = h[1], f = new Float32Array(b, o + 8, n * 9), ix = new Uint32Array(b, o + 8 + n * 36, ni), g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(f, 9); g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 6)); g.setAttribute('ao', new THREE.InterleavedBufferAttribute(ib, 1, 8)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g; };
  return { I, cards: rd(I.cards), trunk: I.trunk && rd(I.trunk) };
}
const AO = m => { const p = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { p && p(s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute float ao; varying float vAo;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vAo=ao;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying float vAo;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vAo; reflectedLight.directDiffuse*=mix(0.45,1.0,vAo);'); }; return m; };
export async function treeFields(name, o = {}) {
  const [G, map, imp, bark] = await Promise.all([treeGeo(name), texture(`tex/${name}_atlas.webp`, true, { clamp: true }), texture(`tex/${name}_imp.webp`, true, { clamp: true }), o.bark && texture('tex/st_8_c.webp', true)]);
  const lod = o.lod || 50, far = o.far || 700, items = [], hue = o.frag || 'diffuseColor.rgb*=0.80+0.42*vTint; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.18,1.04,0.62),fract(vTint*7.3)*0.5);', w = 1 / G.I.H, out = [];
  const ko = { kind: 'leaf', near: 0, far: lod, wind: w, flutter: o.flutter ?? 0.012 };
  const cm = keepMask(AO(new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.82, envMapIntensity: 0.8 }))); instanced(cm, { ...ko, leaf: 1, frag: hue });
  out.push(new Field(G.cards, cm, { near: 0, far: lod, items, cast: true, depth: depthMat(ko, map), order: 5 }));
  if (G.trunk) { const tm = AO(new THREE.MeshStandardMaterial({ ...(bark ? { map: bark } : {}), color: o.barkCol || 0x9a8877, roughness: 0.95 })); instanced(tm, { kind: 'solid', near: 0, far: lod, wind: w }); out.push(new Field(G.trunk, tm, { near: 0, far: lod, items, cast: true, depth: depthMat({ kind: 'solid', near: 0, far: lod, wind: w }) })); }
  const q = new THREE.PlaneGeometry(G.I.W, G.I.hh, 4, 1); q.translate(0, G.I.hh / 2, 0); { const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); }
  const io = { kind: 'card', views: 1, near: lod, far, bulge: 1.3 / G.I.W };
  const im = keepMask(new THREE.MeshStandardMaterial({ map: imp, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.8 })); instanced(im, { ...io, leaf: 1, frag: hue + (o.impMul ? `diffuseColor.rgb*=${o.impMul.toFixed(2)};` : '') });
  out.push(new Field(q, im, { near: lod, far, items, cast: true, depth: depthMat(io, imp), order: 4, size: 96 }));
  return { add: (x, y, z, s, rot, tint) => items.push([x, y - 0.12 * s, z, s, rot, tint, 0, 0]), fields: out, H: G.I.H, R: G.I.R, items };
}

// ------------------------------------------------------------------ scanned props
let propMap;
export async function propFields(name, o = {}) {
  const two = ['lamp', 'flood', 'car'].includes(name), G = await glb(two ? 'props2' : 'props'); const src = o.src;
  const [map, nm] = await Promise.all([texture(`tex/p_${src}_c.webp`, true), texture(`tex/p_${src}_n.webp`, false)]);
  G.scene.updateMatrixWorld(true); const get = i => { const m = G.scene.getObjectByName(name + '_' + i), g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld); if (o.flat) { g.rotateX(Math.PI / 2); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0); } return g; };
  const plant = o.plant, lod = o.lod || 16, far = o.far || 160, items = [], fields = [];
  const mk = (i, a, b) => { const mo = { map, normalMap: nm, metalness: o.metal || 0, roughness: 1 }; const m = new THREE.MeshStandardMaterial(plant ? { ...mo, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide } : mo); if (plant) keepMask(m); const io = { kind: plant ? 'leaf' : 'solid', near: a, far: b, wind: plant ? 0.7 / plant : 0 };
    instanced(m, { ...io, nrm: 1, leaf: plant ? 0.9 : 0, frag: o.frag || 'diffuseColor.rgb*=0.82+0.36*vTint;' }); return new Field(get(i), m, { near: a, far: b, items, cast: o.cast !== false, depth: depthMat(io, plant ? map : null), order: plant ? 6 : 0, size: o.size || (plant ? 34 : i ? 96 : 40) }); };
  fields.push(mk(0, 0, lod), mk(1, lod, far));
  return { add: (x, y, z, s, rot, tint, nx, nz) => items.push([x, y, z, s, rot, tint, nx || 0, nz || 0]), fields, items };
}

// ------------------------------------------------------------------ grass
export function grassField(o) {
  const g = new THREE.BufferGeometry(), P = [], N = [], C = [], I = []; let seed = 5; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < (o.blades || 11); b++) { const a = R() * 6.28, r = R() * (o.spread || 0.13), h = (o.h || 0.3) * (0.55 + 0.6 * R()), w = (o.w || 0.0065) * (0.7 + 0.6 * R()), l = a + (R() - 0.5) * 2, bend = h * (0.25 + 0.55 * R()), t = R(), base = P.length / 3, sg = 3;
    for (let k = 0; k <= sg; k++) { const f = k / sg, y = h * f * (1 - 0.18 * f), d = r + 0, bx = Math.cos(a) * d + Math.cos(l) * bend * f * f, bz = Math.sin(a) * d + Math.sin(l) * bend * f * f, ww = w * (1 - f * f * 0.92), px = -Math.sin(l) * ww, pz = Math.cos(l) * ww; P.push(bx - px, y, bz - pz, bx + px, y, bz + pz); const n = [Math.cos(l) * 0.35, 0.9, Math.sin(l) * 0.35]; N.push(...n, ...n); C.push(f, t, 0, f, t, 0); if (k < sg) { const q = base + k * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('gc', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, envMapIntensity: 0.9 }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute vec3 gc; varying vec3 vG;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vG=gc;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vG;'); };
  const io = { kind: 'grass', near: 0, far: o.far || 38, wind: 1.6 };
  instanced(m, { ...io, leaf: 1.2, frag: `vec3 ga=mix(${o.a},${o.b},clamp(vTint*0.75+vG.y*0.35,0.0,1.0)); diffuseColor.rgb=ga*mix(0.30,1.25,vG.x);` });
  return new Field(g, m, { near: 0, far: io.far, size: 8, cast: false });
}
// ------------------------------------------------------------------ spectators
export async function crowdField() {
  const map = await texture('tex/crowd.webp', true, { clamp: true }), g = new THREE.PlaneGeometry(0.95, 1.9); g.translate(0, 0.95, 0); { const u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setY(i, 1 - u.getY(i)); }
  const io = { kind: 'card', cells: 8, near: 0, far: 260, bulge: 0.7, bob: 1 }, m = keepMask(new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9 })); instanced(m, { ...io, frag: '' });
  return new Field(g, m, { near: 0, far: 260, cast: true, depth: depthMat(io, map), order: 6 });
}

// gorse: a tight dome of needle sprigs with yellow blossom on the outside
export async function gorseFields(o = {}) {
  const map = await texture('tex/sapling_atlas.webp', true, { clamp: true }), items = [], fields = []; let q = 7; const R = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const geo = (n, sz) => { const P = [], N = [], U = [], I = []; const c = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), o = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Vector3();
    for (let i = 0; i < n; i++) { const y = Math.pow((i + 0.5) / n, 0.8), t = i * 2.39996, rr = Math.sqrt(1 - y * y), bump = 0.80 + 0.20 * Math.sin(t * 3.0 + y * 9) * R() + 0.08 * R(); o.set(Math.cos(t) * rr, y, Math.sin(t) * rr); c.copy(o).multiply(e.set(0.62, 0.86, 0.62)).multiplyScalar(bump - 0.12);
      b.copy(o).multiplyScalar(0.75).add(e.set(R() - 0.5, 0.55 + R() * 0.4, R() - 0.5)).normalize(); a.set(R() - 0.5, R() - 0.5, R() - 0.5).cross(b).normalize(); const k = (R() * 64) | 0, u = (k % 8) / 8, v = ((k / 8) | 0) / 8, z = sz * (0.8 + R() * 0.5), j = P.length / 3;
      for (const [x, w] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.copy(c).addScaledVector(a, x * z * 0.5).addScaledVector(b, (w - 0.45) * z); P.push(p.x, Math.max(p.y, -0.05), p.z); e.copy(p).setY(p.y + 0.15).normalize(); N.push(e.x, e.y, e.z); U.push(u + (x + 1) / 16, v + (1 - w) / 8); } I.push(j, j + 1, j + 2, j, j + 2, j + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; };
  const mk = (n, sz, a, b) => { const io = { kind: 'leaf', near: a, far: b, wind: 0.25, flutter: 0.004 }, m = keepMask(new THREE.MeshStandardMaterial({ map, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9 }));
    instanced(m, { ...io, leaf: 0.6, frag: o.frag || 'float bl=fract(sin(dot(floor(vMapUv*170.0),vec2(12.99,78.23)))*43758.5); diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.5,1.55,0.95)*(0.8+0.4*vTint),vec3(0.72,0.47,0.02),step(1.0-0.62*smoothstep(0.25,0.9,fract(vTint*5.0)),bl));' });
    return new Field(geo(n, sz), m, { near: a, far: b, items, cast: !a, depth: depthMat(io, map), order: 6, size: a ? 160 : 60 }); };
  fields.push(mk(230, 0.42, 0, 26), mk(64, 0.72, 26, o.far || 260));
  return { add: (x, y, z, s, rot, tint, nx, nz) => items.push([x, y, z, s, rot, tint, nx || 0, nz || 0]), fields };
}
