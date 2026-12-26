// Terrain mesh (sheared grid along the track), its splat material, and the distant backdrop.
import * as THREE from 'three';
import { clamp, lerp, smooth, noise, fbm, ridged, textureArray } from './util.js';

function columns(max) {
  const c = [0]; let v = 0, d = 0.30; while (v < 4.2) { v += d; c.push(v); } while (v < max) { d *= 1.17; v += Math.min(d, 9); c.push(v); }
  return [...c.slice(1).reverse().map(x => -x), ...c];
}
function rows(T) {
  const keep = new Set(); const S = [];
  for (const j of T.jumps) { for (const x of [j.lip - 0.02, j.lip + 0.25, j.kn - 0.25, j.kn]) keep.add(+x.toFixed(2)); }
  for (const d of T.decks) keep.add(+d.a.toFixed(2));
  const near = s => T.jumps.some(j => s > j.s0 - 1 && s < j.out + 1);
  let s = -60; const base = []; while (s < T.length + 260) { base.push(s); s += s < -4 || s > T.length ? 3 : near(s) ? 0.42 : 0.7; }
  for (const b of base) S.push(b); for (const k of keep) S.push(k);
  S.sort((a, b) => a - b); return S.filter((x, i) => i === 0 || x - S[i - 1] > 0.015);
}

// the ridden line: tyre tracks and a worn groove on dirt; slabs, old paint and skid marks on concrete
const DIRT = /* glsl */`{ float U=vT.x*8.0, sm=-P.y, px=max(fwidth(U),0.002), on=clamp(vA.x+vB.z,0.0,1.0)*(1.0-smoothstep(1.6,2.4,abs(U)))*(1.0-vB.x); if(on>0.02){
          float gr=1.0-smoothstep(0.15,0.95,abs(U+0.35*(vn(vec2(sm*0.07,2.0))-0.5))); gC.rgb*=mix(vec3(1.0),GRV,gr*on*0.8); gN.z=mix(gN.z,gN.z*0.86,gr*on); float loose=smoothstep(0.7,1.5,abs(U))*on; gC.rgb*=1.0+0.10*loose;
          float tm=0.0, sg=0.0; for(int i=0;i<4;i++){ float f=float(i), c=(f-1.5)*0.34+1.15*(vn(vec2(sm*0.055+f*7.3,f*3.1))-0.5)+0.10*(vn(vec2(sm*0.4,f*5.0))-0.5), d=U-c, a=(1.0-smoothstep(0.026,0.036+px*1.2,abs(d)))*smoothstep(0.34,0.52,vn(vec2(sm*0.045+f*11.0,f*9.0))); if(a>tm){ tm=a; sg=d; } }
          float fk=1.0-smoothstep(0.012,0.05,px), kn=smoothstep(-0.15,0.35,sin(sm*88.0+sign(sg)*1.3))*step(0.007,abs(sg)); tm*=on; gC.rgb*=1.0-tm*mix(0.24,0.16+0.26*kn,fk); pn=normalize(pn+vec3(0.0,0.0,0.45*tm*fk*cos(sm*88.0))+vec3(sg*9.0*tm*fk,0.0,0.0)); } }`;
const HARD = /* glsl */`{ float U=vT.x*8.0, sm=-P.y, L=vT.y*40.0, px=max(fwidth(U),0.002), pz=max(fwidth(sm),0.002), on=clamp(vA.x+vA.y,0.0,1.0)*(1.0-smoothstep(4.6,5.6,abs(U)))*(1.0-vB.x); if(on>0.02){
          vec2 sl=vec2(U/3.1+0.5,sm/4.6), id=floor(sl), fr=abs(fract(sl)-0.5); float jn=max(smoothstep(0.5-0.006-px*0.45,0.5-px*0.2,fr.x),smoothstep(0.5-0.004-pz*0.30,0.5-pz*0.12,fr.y)); float tn=h21(id+3.7); gC.rgb*=mix(1.0,0.86+0.26*tn,on); gC.rgb*=1.0-jn*0.55*on; gN.z=mix(gN.z,min(1.0,gN.z*(0.86+0.3*h21(id+9.1))),on);
          float wear=smoothstep(0.30,0.62,vn(P*2.3)*0.55+vn(P*7.0)*0.30+gC.a*0.28), ed=1.0-smoothstep(0.055,0.065+px,abs(abs(U)-2.35)); float ch=0.0; if(L>7.0&&L<27.0){ float q=L-abs(U)*0.75; ch=(1.0-smoothstep(1.02,1.05+px,abs(U)))*step(0.06,abs(U))*(1.0-smoothstep(0.26,0.29+pz,abs(mod(q,5.0)-2.5))); }
          vec3 pc=mix(vec3(0.46,0.27,0.035),vec3(0.42,0.41,0.38),step(0.001,ch)); float pt=max(ed,ch)*wear*on*0.82; gC.rgb=mix(gC.rgb,pc*(0.7+0.5*gC.a),pt); gN.z=mix(gN.z,0.55,pt);
          float sk=0.0; for(int i=0;i<4;i++){ float f=float(i), c=(f-1.5)*0.62+1.7*(vn(vec2(sm*0.05+f*7.3,f*3.1))-0.5); sk=max(sk,(1.0-smoothstep(0.024,0.05+px,abs(U-c)))*smoothstep(0.52,0.70,vn(vec2(sm*0.07+f*13.0,f*9.0)))); } gC.rgb*=1.0-sk*0.50*on; } }`;

export async function terrainMaterial(render, def) {
  const n = [0, 1, 2, 3, 4, 5], tc = await textureArray(render.r, n.map(i => `tex/${def.key}_${i}_c.webp`), true), tn = await textureArray(render.r, n.map(i => `tex/${def.key}_${i}_n.webp`), false);
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0}); m.defines = { ...m.defines, TERRAIN_NL: '' };
  const wet = def.wet || 0, scales = { l1: [0.42, 0.22, 0.36, 0.11, 0.3, 0.36], l2: [0.22, 0.2, 0.3, 0.25, 0.3, 0.12], l3: [0.36, 0.25, 0.34, 0.085, 0.2, 0.45] }[def.key];
  m.onBeforeCompile = s => {
    s.uniforms.tc = { value: tc }; s.uniforms.tn = { value: tn };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n attribute vec3 wa, wb; attribute vec2 aux, trk; varying vec2 vT; varying vec3 vA, vB, vWP, vWN; varying vec2 vX;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vA=wa; vB=wb; vX=aux; vT=trk; vWP=position; vWN=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      uniform highp sampler2DArray tc, tn; varying vec3 vA, vB, vWP, vWN; varying vec2 vX, vT;
      vec4 gC, gN; vec3 gW; float gPud=0.0;
      float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
      void lay(float w, float id, vec2 u, vec2 dx, vec2 dy, inout vec4 cs, inout vec4 ns, inout float ws, float dist){
        if(w<0.012) return; vec4 c=textureGrad(tc,vec3(u,id),dx,dy); 
        float far=smoothstep(10.0,45.0,dist); if(far>0.0){ vec2 u2=u*0.231+vec2(0.37,0.11); vec4 c2=textureGrad(tc,vec3(u2,id),dx*0.231,dy*0.231); c=mix(c,vec4(mix(c.rgb,c2.rgb,0.6),c.a),far); }
        vec4 n=textureGrad(tn,vec3(u,id),dx,dy); float k=w*(0.12+c.a*c.a*1.8); k=pow(k,1.6); cs+=c*k; ns+=n*k; ws+=k; }`)
      .replace('#include <map_fragment>', /* glsl */`
      { vec2 P=vWP.xz; float dist=length(vFogV); vec4 cs=vec4(0.0), ns=vec4(0.0); float ws=1e-5; vec2 dx=dFdx(P), dy=dFdy(P);
        lay(vA.x,0.0,P*${scales[0]},dx*${scales[0]},dy*${scales[0]},cs,ns,ws,dist); lay(vA.y,1.0,P*${scales[1]},dx*${scales[1]},dy*${scales[1]},cs,ns,ws,dist); lay(vA.z,2.0,P*${scales[2]},dx*${scales[2]},dy*${scales[2]},cs,ns,ws,dist);
        lay(vB.y,4.0,P*${scales[4]},dx*${scales[4]},dy*${scales[4]},cs,ns,ws,dist); lay(vB.z,5.0,P*${scales[5]},dx*${scales[5]},dy*${scales[5]},cs,ns,ws,dist);
        ${def.key === 'l1' ? 'cs.rgb*=mix(vec3(1.0),vec3(0.56,0.64,0.40),clamp(vA.z,0.0,1.0))*mix(vec3(1.0),vec3(0.80,1.0,0.60),clamp(vA.y,0.0,1.0));' : ''} cs/=ws; ns/=ws; gC=cs; gN=ns; vec3 wn=normalize(vWN); vec3 tnn=vec3(ns.xy*2.0-1.0,0.0); vec3 pn=normalize(vec3(wn.x+tnn.x*1.1, wn.y, wn.z-tnn.y*1.1)); 
        float rk=vB.x; if(rk>0.01){ vec3 bw=pow(abs(wn),vec3(5.0)); bw/=bw.x+bw.y+bw.z; float sc=${scales[3]}; vec4 rc=vec4(0.0), rn; vec3 acc=vec3(0.0); float rr=0.0;
          vec3 q=vWP*sc; q.y+=vn(vWP.xz*0.05)*0.35; vec3 qx=dFdx(vWP*sc), qy=dFdy(vWP*sc);
          if(bw.x>0.02){ rc+=textureGrad(tc,vec3(q.z,-q.y,3.0),vec2(qx.z,-qx.y),vec2(qy.z,-qy.y))*bw.x; rn=textureGrad(tn,vec3(q.z,-q.y,3.0),vec2(qx.z,-qx.y),vec2(qy.z,-qy.y)); acc+=vec3(0.0,rn.y*2.0-1.0,rn.x*2.0-1.0)*bw.x; rr+=rn.z*bw.x; }
          if(bw.z>0.02){ rc+=textureGrad(tc,vec3(q.x,-q.y,3.0),vec2(qx.x,-qx.y),vec2(qy.x,-qy.y))*bw.z; rn=textureGrad(tn,vec3(q.x,-q.y,3.0),vec2(qx.x,-qx.y),vec2(qy.x,-qy.y)); acc+=vec3(rn.x*2.0-1.0,rn.y*2.0-1.0,0.0)*bw.z; rr+=rn.z*bw.z; }
          if(bw.y>0.02){ rc+=textureGrad(tc,vec3(q.xz,3.0),qx.xz,qy.xz)*bw.y; rn=textureGrad(tn,vec3(q.xz,3.0),qx.xz,qy.xz); acc+=vec3(rn.x*2.0-1.0,0.0,-(rn.y*2.0-1.0))*bw.y; rr+=rn.z*bw.y; }
          bool sx=abs(wn.x)>abs(wn.z); vec4 big=textureGrad(tc,vec3((sx?q.zy:q.xy)*vec2(0.21,-0.21),3.0),(sx?qx.zy:qx.xy)*vec2(0.21,-0.21),(sx?qy.zy:qy.xy)*vec2(0.21,-0.21)); rc.rgb=mix(rc.rgb,big.rgb,0.42*smoothstep(12.0,70.0,dist)+0.40*smoothstep(70.0,260.0,dist)); acc*=1.0-0.7*smoothstep(60.0,240.0,dist);
          float k=clamp((rk*1.6-0.3)+(rc.a-gC.a)*0.5,0.0,1.0); k=mix(k,rk,0.3); gC=mix(gC,rc,k); gN.z=mix(gN.z,rr,k); pn=normalize(mix(pn,normalize(wn+acc*1.2),k)); }
        float mac=vn(P*0.035)*0.6+vn(P*0.13+7.0)*0.4; gC.rgb*=0.80+0.42*mac; gC.rgb*=mix(1.0,vX.x,0.85);
        ${def.surface === 'hard' ? HARD : DIRT.replace('GRV', def.key === 'l1' ? 'vec3(0.74,0.72,0.72)' : 'vec3(0.86,0.80,0.78)')}
        ${wet ? `float pud=smoothstep(0.50,0.62,vn(P*0.17+3.0)*0.62+vn(P*0.6)*0.26+(1.0-gC.a)*0.26)*vX.y; float damp=vX.y*(0.55+0.45*pud); gC.rgb*=mix(1.0,0.52,damp); gN.z=mix(gN.z,gN.z*0.42,damp); gN.z=mix(gN.z,0.05,pud); gPud=damp; pn=normalize(mix(pn,vec3(0.0,1.0,0.0)*0.6+wn*0.4,pud*0.96));` : ''}
        gW=pn; diffuseColor.rgb=gC.rgb; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gN.z,0.03,1.0);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gW,0.0)).xyz);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectSpecular*=mix(1.0,0.34,gPud); reflectedLight.directSpecular*=mix(0.18,1.0,gPud); { float lm=max(reflectedLight.indirectSpecular.r,max(reflectedLight.indirectSpecular.g,reflectedLight.indirectSpecular.b)); reflectedLight.indirectSpecular/=1.0+lm*0.8; }');
  };
  m.customProgramCacheKey = () => 'terrain' + def.key; return m;
}

export function buildTerrain(T, def, mat, onStep) {
  const V = columns(300), S = rows(T); V.unshift(V[0] - 1.5); V.push(V[V.length - 1] + 1.5); S.unshift(S[0] - 1.5); S.push(S[S.length - 1] + 1.5); const nC = V.length, group = new THREE.Group(), per = 44, w6 = new Float32Array(6), e = 0.2;
  const H = (v, s) => T.hv(v, s, T.cx(s) + v, true), chunks = [];
  // heights first (shared by neighbours)
  const cache = new Float32Array(S.length * nC); for (let r = 0; r < S.length; r++) for (let c = 0; c < nC; c++) cache[r * nC + c] = H(V[c], S[r]);
  const cxs = S.map(s => T.cx(s)); const drop = (r, c) => c < 1 || c > nC - 2 || r < 1 || r > S.length - 2;
  // exact height of the drawn triangles, for placing things on the ground
  const find = (A, x) => { let a = 0, b = A.length - 1; while (b - a > 1) { const m = (a + b) >> 1; A[m] <= x ? a = m : b = m; } return a; };
  T.meshY = (x, z) => {
    const s = -z; if (s <= S[0] || s >= S[S.length - 1]) return T.height(x, z, true); const r = find(S, s), f = (s - S[r]) / (S[r + 1] - S[r]), v = x - lerp(cxs[r], cxs[r + 1], f); if (Math.abs(v) >= V[nC - 1]) return T.height(x, z, true); const c = find(V, v), g = (v - V[c]) / (V[c + 1] - V[c]), k = r * nC + c, a = cache[k], b = cache[k + 1], d = cache[k + nC], e2 = cache[k + nC + 1];
    if (((r % per) + c) & 1) return g + f < 1 ? a + (b - a) * g + (d - a) * f : e2 + (d - e2) * (1 - g) + (b - e2) * (1 - f); return g > f ? a + (b - a) * g + (e2 - b) * f : a + (e2 - d) * g + (d - a) * f;
  };
  const nor = (r, c, o) => { r = clamp(r, 1, S.length - 2); c = clamp(c, 1, nC - 2); const r0 = Math.max(1, r - 1), r1 = Math.min(S.length - 2, r + 1), c0 = Math.max(1, c - 1), c1 = Math.min(nC - 2, c + 1);
    const dv = (cache[r * nC + c1] - cache[r * nC + c0]) / (V[c1] - V[c0]), dsT = (cache[r1 * nC + c] - cache[r0 * nC + c]) / (S[r1] - S[r0]), cp = (cxs[r1] - cxs[r0]) / (S[r1] - S[r0]);
    const dhdx = dv, dhds = dsT - dv * cp; const l = 1 / Math.hypot(dhdx, 1, dhds); o[0] = -dhdx * l; o[1] = l; o[2] = dhds * l; return Math.hypot(dhdx, dhds); };
  for (let r0 = 0; r0 < S.length - 1; r0 += per) {
    const r1 = Math.min(S.length - 1, r0 + per), nr = r1 - r0 + 1, n = nr * nC, pos = new Float32Array(n * 3), no = new Float32Array(n * 3), wa = new Uint8Array(n * 3), wb = new Uint8Array(n * 3), aux = new Uint8Array(n * 2), trk = new Int16Array(n * 2), N = [0, 0, 0];
    for (let r = r0; r <= r1; r++) for (let c = 0; c < nC; c++) {
      const i = (r - r0) * nC + c, s = S[r], x = cxs[r] + V[c], y = cache[r * nC + c] - (drop(r, c) ? 320 : 0), sl = nor(r, c, N);
      const nj = T.jumps.find(j => j.lip > s - 0.3); trk[i * 2] = clamp(V[c] / 8, -1, 1) * 32767; trk[i * 2 + 1] = nj && s < T.length ? clamp((nj.lip - s) / 40) * 32767 : 32767;
      pos.set([x, y, -s], i * 3); no.set(N, i * 3); w6.fill(0); const w = s < 0 ? T.half[0] : T.at(T.half, s); def.bio(T, V[c], s, x, y, sl, w, w6);
      wa.set([clamp(w6[0]) * 255, clamp(w6[1]) * 255, clamp(w6[2]) * 255], i * 3); wb.set([clamp(w6[3]) * 255, clamp(w6[4]) * 255, clamp(w6[5]) * 255], i * 3);
      // cheap ambient occlusion from local concavity
      const k = 3, a = cache[Math.max(0, r - k) * nC + c], b = cache[Math.min(S.length - 1, r + k) * nC + c], L = cache[r * nC + Math.max(0, c - k)], R = cache[r * nC + Math.min(nC - 1, c + k)], span = V[Math.min(nC - 1, c + k)] - V[Math.max(0, c - k)];
      const cv = ((a + b + L + R) / 4 - y) / Math.max(1.2, span * 0.5); aux[i * 2] = drop(r, c) ? 200 : clamp(1 - cv * 1.1, 0.35, 1) * 255; aux[i * 2 + 1] = def.wet ? smooth(0.34, 0.17, sl) * 255 : 0;
    }
    const idx = new Uint32Array((nr - 1) * (nC - 1) * 6); let q = 0;
    for (let r = 0; r < nr - 1; r++) for (let c = 0; c < nC - 1; c++) { const a = r * nC + c, b = a + 1, d = a + nC, f = d + 1; if ((r + c) & 1) { idx[q++] = a; idx[q++] = b; idx[q++] = d; idx[q++] = b; idx[q++] = f; idx[q++] = d; } else { idx[q++] = a; idx[q++] = b; idx[q++] = f; idx[q++] = a; idx[q++] = f; idx[q++] = d; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 3)); g.setAttribute('wa', new THREE.BufferAttribute(wa, 3, true)); g.setAttribute('wb', new THREE.BufferAttribute(wb, 3, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 2, true)); g.setAttribute('trk', new THREE.BufferAttribute(trk, 2, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false; group.add(m);
  }
  return group;
}

// Far scenery: a coarse 9 km sheet that starts where the detailed mesh ends.
export function buildBackdrop(T, def, mat) {
  const n = 220, size = 9000, g = new THREE.PlaneGeometry(1, 1, n, n), p = g.attributes.position, N = p.count, wa = new Uint8Array(N * 3), wb = new Uint8Array(N * 3), aux = new Uint8Array(N * 2).fill(255), midZ = -T.length / 2, w6 = [0, 0, 0, 0, 0, 0];
  const hid = new Uint8Array(N), curve = t => Math.sign(t) * Math.pow(Math.abs(t), 2.1) * size / 2;
  for (let i = 0; i < N; i++) {
    const x = curve(p.getX(i) * 2), z = midZ + curve(-p.getY(i) * 2), s = -z, sc = clamp(s, -55, T.length + 255), v = x - T.cx(sc), ds = Math.abs(s - sc), dv = Math.max(0, Math.abs(v) - 296), out = Math.hypot(ds, dv);
    const y0 = out > 0 ? T.hv(clamp(v, -296, 296), sc, T.cx(sc) + clamp(v, -296, 296), true) : -1e3; let y;
    if (def.key === 'l1') { const head = smooth(0.10, 0.34, fbm(x * 0.0006 + 7.7, z * 0.0006 + 1.2, 3)) * (90 + 160 * ridged(x * 0.0015, z * 0.0015, 4)) * smooth(900, 1900, out) - 30; const L2 = fbm(x * 0.0009 + 3, z * 0.0009, 5) * 260 + 60 + Math.max(0, v) * 0.05 + 80 * smooth(200, 2000, out), tgt = lerp(head, L2, smooth(-250, 500, v + 260 * fbm(z * 0.002, 4.4, 3))); y = lerp(y0, tgt, smooth(0, 420, out)); }
    else if (def.key === 'l2') { const hill = v > 0 ? 90 + 210 * ridged(x * 0.0011, z * 0.0011, 5) : -42 + smooth(1800, 3600, out) * 300 * ridged(x * 0.0008, z * 0.0008, 5); const ahead = -34 + smooth(2200, 4200, out) * 340 * ridged(x * 0.0009, z * 0.0009, 5); y = lerp(y0, s > T.length ? lerp(ahead, hill, smooth(200, 900, v)) : hill, smooth(0, 480, out)); }
    else { const m = fbm(x * 0.0011 + 2, z * 0.0011, 4), t = smooth(0.02, 0.10, m) * 120 + smooth(0.16, 0.2, m) * 110 + smooth(0.27, 0.3, m) * 80, y1 = 8 + t * (0.8 + 0.4 * noise(x * 0.003, z * 0.003)) + 16 * fbm(x * 0.006, z * 0.006, 3); y = lerp(y0, y1, smooth(0, 380, out)); }
    if (out <= 0) { y = -400; hid[i] = Math.abs(v) < 256 && s > -15 && s < T.length + 215 ? 1 : 0; } p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); const nn = g.attributes.normal;
  for (let i = 0; i < N; i++) { const sl = Math.sqrt(1 / Math.max(0.02, nn.getY(i) ** 2) - 1), x = p.getX(i), z = p.getZ(i); w6.fill(0); def.bio(T, 80 * Math.sign(x), def.key === 'l1' ? T.length * 0.5 : -z, x, 50, sl * (def.key === 'l3' ? 1.6 : 1.2), 2, w6); wa.set([w6[0] * 255, clamp(w6[1]) * 255, clamp(w6[2]) * 255], i * 3); wb.set([clamp(w6[3]) * 255, clamp(w6[4]) * 255, clamp(w6[5]) * 255], i * 3); if (def.wet) aux[i * 2 + 1] = 0; }
  // drop triangles hidden under the detailed mesh
  const ix = g.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) { if (!hid[ix[i]] || !hid[ix[i + 1]] || !hid[ix[i + 2]]) keep.push(ix[i], ix[i + 1], ix[i + 2]); }
  // vertices tucked just inside the seam sit slightly below the detailed mesh
  for (let i = 0; i < N; i++) if (p.getY(i) < -399) { const x = p.getX(i), s = -p.getZ(i); p.setY(i, T.hv(x - T.cx(s), s, x, true) - (def.key === 'l3' ? 16 : 6)); }
  g.setIndex(keep); g.setAttribute('wa', new THREE.BufferAttribute(wa, 3, true)); g.setAttribute('wb', new THREE.BufferAttribute(wb, 3, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 2, true)); g.setAttribute('trk', new THREE.BufferAttribute(new Int16Array(N * 2).fill(32767), 2, true)); g.deleteAttribute('uv'); g.computeVertexNormals(); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = false; return m;
}

export function buildSea(def, render) {
  const g = new THREE.PlaneGeometry(1, 1, 200, 200), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = t => Math.sign(t) * Math.pow(Math.abs(t), 2.4) * 6000; p.setXYZ(i, f(p.getX(i) * 2) - 60, 0, f(-p.getY(i) * 2) - 700); }
  const m = new THREE.MeshStandardMaterial({ color: 0x0b3a44, roughness: 0.08, metalness: 0, transparent: false }); m.userData.t = { value: 0 };
  m.onBeforeCompile = s => {
    s.uniforms.uT = m.userData.t; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWP; uniform float uT;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.0,1.0,0.0);').replace('#include <begin_vertex>', `vec3 transformed=position; vWP=position; float fd=1.0-smoothstep(200.0,900.0,length(position.xz-cameraPosition.xz)); transformed.y+=fd*(0.35*sin(position.x*0.11+uT*0.9+position.z*0.05)+0.22*sin(position.z*0.17-uT*1.2+position.x*0.07));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec3 vWP; uniform float uT; float foamG;
      float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
      float wv(vec2 p){ float a=0.0,w=0.5; mat2 R=mat2(0.8,0.6,-0.6,0.8); for(int i=0;i<5;i++){ a+=w*(1.0-abs(2.0*n2(p+uT*vec2(0.28,0.22)*(1.0+float(i)*0.35))-1.0)); p=R*p*1.93; w*=0.5; } return a; }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`{ float d=length(vFogV); vec2 q=vWP.xz*0.10; float e=0.05+d*0.0006; float a=wv(q); vec3 n=normalize(vec3(a-wv(q+vec2(e,0.0)), e*mix(2.1,4.2,smoothstep(50.0,1500.0,d)), a-wv(q+vec2(0.0,e)))); { vec3 Vw=-normalize((vec4(vFogV,0.0)*viewMatrix).xyz); vec3 Rw=reflect(-Vw,n); Rw.y=max(abs(Rw.y),0.06); n=normalize(Vw+normalize(Rw)); } normal=normalize((viewMatrix*vec4(n,0.0)).xyz); float br=n2(vWP.xz*1.3+uT*0.2)*0.6+n2(vWP.xz*4.1-uT*0.3)*0.4; foamG=smoothstep(0.84,1.0,a+0.30*n2(vWP.xz*0.021+uT*0.01)-0.06+0.16*(br-0.5))*(0.25+0.55*br)*(1.0-smoothstep(300.0,1500.0,d)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.02,0.24,0.26),smoothstep(0.45,0.9,a)*0.6); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.8),foamG); roughnessFactor=mix(roughnessFactor+smoothstep(100.0,2500.0,d)*0.16,0.7,foamG); }`);
  };
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.receiveShadow = false; return me;
}
