// The moving, one-off moments of each level: trains, boulders, bridges that let go, whales.
// Each piece owns its meshes, has step(dt, G) and reset(G), and is driven only by how far down the run the rider is.
import * as THREE from 'three';
import { clamp, lerp, smooth, damp, noise, fbm, glb, texture } from './util.js';
import { shared } from './field.js';
import { Builder, L } from './build.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), R = Math.random;
const keepA = { blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
const live = o => { o.userData.live = true; o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; } }); return o; };
async function model(name, size, rough = 0.7, metal = 0) { const s = (await glb(name)).scene.clone(true), g = new THREE.Group(); s.traverse(m => { if (m.isMesh) { m.geometry = m.geometry.clone(); m.material = m.material.clone(); m.material.roughness = rough; m.material.metalness = metal; } }); s.scale.setScalar(size); g.add(s); return live(g); }
// a builder whose output is one geometry, ready to be instanced
const kit = () => { const b = new Builder(); const q = b.bucket.bind(b); b.bucket = () => q(0); return b; };
const many = (b, mat, n) => { const g = b.build(mat).children[0].geometry, m = new THREE.InstancedMesh(g, mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; };
const glowMat = (frag, o = {}) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, ...keepA, uniforms: { uT: shared.uT }, vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: `uniform float uT; varying vec2 vU; varying vec3 vW; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){return n(p)*0.55+n(p*2.1+3.7)*0.3+n(p*4.3+9.1)*0.15;} void main(){ ${frag} }`, ...o });

// ------------------------------------------------------------------ Night Shift: freight trains under the gap
async function train(S, j) {
  const T = S.T, B = S.B, sm = (j.lip + j.kn) / 2, cx = T.cx(sm), y = S.railY, W = 62, out = [], keep = S.B, b = kit(); S.B = b; S.wagon(0, 0, 0); S.B = keep;
  for (const [o, dir, lag] of [[-2.9, 1, 0], [2.9, -1, 1.5]]) {
    const loco = await model('loco', 16.5, 0.55, 0.35), cars = many(b, S.mat, 10); cars.userData.live = true; loco.rotation.y = dir * Math.PI / 2; S.group.add(loco, cars);
    const lamp = { p: V(0, -99, 0), d: V(dir, -0.16, 0).normalize(), c: [1, 0.92, 0.78], i: 0 }; S.lights.push(lamp);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), glowMat('vec2 q=vU*2.0-1.0; float r=length(q); if(r>1.0) discard; float a=pow(1.0-r,3.0)*0.7+exp(-r*r*90.0)*7.0; gl_FragColor=vec4(vec3(1.0,0.85,0.62)*a,0.0);', { transparent: true, depthWrite: false, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); fl.userData.live = true; fl.frustumCulled = false; fl.renderOrder = 60; S.group.add(fl);
    out.push({ loco, cars, o, dir, lag, lamp, fl });
  }
  const m4 = new THREE.Matrix4(), hid = new THREE.Matrix4().makeScale(0, 0, 0);
  const place = (t) => { for (const q of out) { const h = (t - q.lag) * 23 - W, z = -sm + q.o, on = h > -W && h < W; q.loco.visible = on; q.loco.position.set(cx + q.dir * h, y + 0.28 + 2.23, z); q.fl.visible = on; q.fl.position.set(cx + q.dir * (h + 8.5), y + 3.3, z); q.lamp.p.set(cx + q.dir * (h + 9), y + 3.2, z); q.lamp.i = on ? 900 : 0; for (let i = 0; i < 10; i++) { const back = h - 15.4 - i * 13.2; let c = back; while (c > W) c -= 132; const real = c < h - 14; if (c > -W && real) { m4.makeTranslation(cx + q.dir * c, y + 0.28, z); q.cars.setMatrixAt(i, m4); } else q.cars.setMatrixAt(i, hid); } q.cars.instanceMatrix.needsUpdate = true; } };
  return { t: -1, reset(G) { this.t = -1; this.h = 0; place(-9); }, warm() { place(3.6); },
    step(dt, G) {
      const s = G.bike.s, near = smooth(130, 25, Math.abs(s - sm)); if (this.t < 0) { if (s > j.s0 - 74 && s < j.out) { this.t = 0; } else { G.snd.set('train', 0); return; } }
      if (s > j.out + 170) { this.t = -1; place(-9); G.snd.set('train', 0); return; } this.t += dt; place(this.t); G.snd.set('train', near * 0.85 * smooth(0, 1.5, this.t), 0.95);
      if (this.t > 0.7 && !this.h) { this.h = 1; G.snd.shot(G.snd.b.horn, 0.55); } if (this.h === 1 && s > j.lip - 12) { this.h = 2; G.snd.shot(G.snd.b.horn, 0.75, 1.06); }
      if (s > j.s0 - 25 && s < j.out) G.kick = Math.max(G.kick, 0.10); out.forEach(q => { q.fl.quaternion.copy(G.R.camera.quaternion); });
      if (G.bike.air && G.bike.lipJ === j && s > sm && this.h < 3) { this.h = 3; G.bonus('Train Hop', 600); }
    } };
}

// ------------------------------------------------------------------ Night Shift: the pour
function molten(S, j) {
  const T = S.T, B = S.B, a = j.lip + 5, b = j.kn - 5, sm = (a + b) / 2, cx = T.cx(sm), hw = (b - a) / 2, y = T.profile(sm, T.floor) + 1.1, W = 27;
  const g = new THREE.PlaneGeometry(W * 2, hw * 2, 1, 1); g.rotateX(-Math.PI / 2); const lava = new THREE.Mesh(g, glowMat('vec2 p=vW.xz*0.22; p.x-=uT*0.22; vec2 q=p+vec2(fb(p*1.3+uT*0.05),fb(p*1.3+4.0))*1.5; float c=fb(q*1.6), k=smoothstep(0.30,0.62,c); float cr=smoothstep(0.02,0.10,abs(fb(q*2.6+7.0)-0.5)); vec3 hot=mix(vec3(9.0,2.4,0.32),vec3(16.0,7.5,1.8),smoothstep(0.55,0.75,c)); vec3 col=mix(vec3(1.3,0.16,0.02),hot,k); col=mix(hot*0.8,col*0.75,cr); gl_FragColor=vec4(col,1.0);', { side: THREE.FrontSide })); lava.position.set(cx, y, -sm); S.group.add(lava);
  for (const e of [-1, 1]) { B.box(V(cx, y - 0.6, -sm + e * (hw + 0.5)), X, Y, Z, [W, 1.5, 0.5], L.conc, { d: 0.35 }); B.box(V(cx, y + 0.95, -sm + e * (hw + 0.5)), X, Y, Z, [W, 0.06, 0.62], L.rust); }
  T.blocks.push({ s0: a, s1: b, x0: cx - W, x1: cx + W, top: y + 0.1 });
  // ladle on its gantry
  const lx = cx + 15, ly = y + 12.5, lz = -sm; for (const e of [-1, 1]) for (const q of [-5, 5]) B.beam(V(lx + q, y - 3, lz + e * (hw + 2)), V(lx + q, ly + 9, lz + e * (hw + 2)), 0.7, 0.7, L.rust); for (const q of [-5, 5]) B.beam(V(lx + q, ly + 9, lz - hw - 3), V(lx + q, ly + 9, lz + hw + 3), 0.8, 1.3, L.rust); B.box(V(lx, ly + 10, lz), X, Y, Z, [6, 0.5, 2], L.plate); for (const e of [-1, 1]) B.beam(V(lx, ly + 9.5, lz + e * 3.4), V(lx, ly + 1, lz + e * 3.4), 0.3, 0.3, L.plate);
  const up = V(-Math.sin(0.72), Math.cos(0.72), 0), c = V(lx, ly, lz), p = k => c.clone().addScaledVector(up, k); B.tube(p(-2.4), p(2.4), 2.5, 3.2, 28, L.rust, { d: 0.3 }); for (const k of [-1.6, 0.4, 2.2]) B.tube(p(k), p(k + 0.35), 2.7 + (k + 1.6) * 0.17, 2.75 + (k + 1.6) * 0.17, 28, L.plate); B.tube(p(-0.1), V(lx, ly - 0.1, lz + 3.5), 0.4, 0.4, 12, L.plate); B.tube(p(-0.1), V(lx, ly - 0.1, lz - 3.5), 0.4, 0.4, 12, L.plate);
  const top = new THREE.Mesh(new THREE.CircleGeometry(2.9, 32), glowMat('gl_FragColor=vec4(vec3(14.0,5.2,1.0)*(0.6+0.7*fb(vW.xz*0.9+uT*0.4)),1.0);')); top.position.copy(p(2.42)); top.quaternion.setFromUnitVectors(Z, up); S.group.add(top);
  const lip = p(2.4).add(V(-Math.cos(0.72) * 3.1, -Math.sin(0.72) * 3.1, 0)), pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14 * Math.sqrt(2 * (lip.y - y) / 9.8); pts.push(V(lip.x - t * 1.5, lip.y - 4.9 * t * t, lz)); }
  const st = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.42, 10), glowMat('float k=fb(vec2(vU.x*9.0-uT*5.0,vU.y*3.0)); gl_FragColor=vec4(mix(vec3(9.0,2.8,0.4),vec3(24.0,12.0,3.6),k),1.0);')); S.group.add(st); const hit = pts[14];
  for (const [x, s, k] of [[cx - 1, a - 2, 420], [cx + 1, b + 2, 420], [cx - 12, sm, 380]]) S.lights.push({ p: V(x, y + 1.6, -s), d: V(0, 0.45, s < sm ? 0.9 : -0.9).normalize(), c: [1, 0.36, 0.08], i: k, warm: 1 });
  return { reset() { this.done = 0; this.g = null; this.e = 0; }, step(dt, G) {
    const s = G.bike.s, near = smooth(110, 12, Math.abs(s - sm)); G.snd.set('pour', near * 0.8); if (near <= 0) return; const P = V();
    for (let i = 0; i < 2; i++) if (R() < dt * 45) { P.set(hit.x + R() - 0.5, y + 0.3, hit.z + R() - 0.5); const A = R() * 6.28, q = 2 + R() * 6; G.fx.add(P, V(Math.cos(A) * q, 5 + R() * 8, Math.sin(A) * q), 0.05, 0.02, 0.9 + R() * 0.9, 1, [22, 9, 2], 1, 0.2, 9.8); }
    if (R() < dt * 9) { P.set(cx + (R() - 0.5) * 30, y + 0.4, -lerp(a, b, R())); G.fx.add(P, V(0, 1.6 + R() * 2, 0), 0.8, 3.4, 2.2, 0.10, [2.2, 0.55, 0.12], 0, 0.2, -0.3); for (let q = 0; q < 3; q++) G.fx.add(P, V((R() - 0.5) * 3, 5 + R() * 6, (R() - 0.5) * 3), 0.04, 0.015, 1.1, 1, [18, 6, 1.2], 1, 0.2, 7); }
    // the river erupts on both sides as you cross it
    if (s > j.lip - 22 && s < j.kn - 6) { this.e = (this.e || 0) - dt; if (this.e <= 0) { this.e = 0.34; this.sd = -(this.sd || 1); this.g = { x: cx + this.sd * (7 + R() * 7), z: -lerp(Math.min(b - 6, Math.max(a, s + 22)), b - 2, R()), t: 0.6 }; G.kick = Math.max(G.kick, 0.18); G.snd.shot(G.snd.thump, 0.3, 0.55); } }
    if (this.g && (this.g.t -= dt) > 0) for (let i = 0; i < 5; i++) if (R() < dt * 60) { P.set(this.g.x + R() - 0.5, y + 0.3, this.g.z + R() - 0.5); const h = Math.sqrt(19.6 * Math.max(12, (G.bike.air ? G.bike.p.y : T.profile(j.lip) + 6) - y + 3)) * (0.6 + R() * 0.45); G.fx.add(P, V((R() - 0.5) * 5 + this.sd * 1.5, h, (R() - 0.5) * 5), 0.22 + R() * 0.26, 0.08, 3.2, 1, [17, 3.9, 0.45], 1, 0.05, 9.8); }
    if (!this.done && G.bike.air && G.bike.lipJ === j && s > sm) { this.done = 1; G.bonus('Forged', 900); }
  } };
}

// ------------------------------------------------------------------ Night Shift: the breaker trips, and the storm
function blackout(S, s0, s1) {
  const T = S.T, def = S.def; let hemi, sc;
  return { reset(G) { this.p = 1; this.on = 0; S.power = 1; shared.uP.value = 1; this.next = 5; this.f = 0; this.th = 0; this.apply(G); },
    apply(G) { sc = G.scene || G.building; if (!sc) return; hemi ||= sc.children.find(o => o.isHemisphereLight); const k = 0.13 + 0.87 * this.p, f = this.f; sc.environmentIntensity = def.ibl * k + f * 3.2; if (hemi) hemi.intensity = k + f * 6; G.R.suns[0].intensity = def.sun.power * k; G.R.comp.u.expo.value = def.exposure * (0.62 + 0.38 * this.p) * (1 + f * 0.7); },
    step(dt, G) {
      const s = G.bike.s, want = s > s0 && s < s1 ? 0 : 1; if (!want && !this.on) { this.on = 1; G.snd.shot(G.snd.b.power, 0.9); this.ft = 0; } if (want && this.on) { this.on = 0; G.snd.shot(G.snd.thump, 0.8, 0.7); G.snd.shot(G.snd.b.land2, 0.35, 1.5); this.ft = 0; }
      this.ft = (this.ft || 0) + dt; const fl = this.ft < 0.55 ? (noise(this.ft * 34, 3) > 0 ? 0.75 : 0.05) : want; this.p = damp(this.p, fl, this.ft < 0.55 ? 40 : 14, dt); S.power = this.p; shared.uP.value = this.p;
      this.next -= dt; if (this.next < 0) { this.next = 8 + R() * 9; this.ft2 = 0; this.th = 0.35 + R() * 0.9; } if (this.ft2 !== undefined) { this.ft2 += dt; const t = this.ft2; this.f = t < 0.07 ? 1 : t < 0.13 ? 0.15 : t < 0.2 ? 0.8 : Math.max(0, 0.6 - (t - 0.2) * 2.2); if (t > 0.6) { this.f = 0; this.ft2 = undefined; } }
      if (this.th > 0) { this.th -= dt; if (this.th <= 0) G.snd.shot(G.snd.b.thunder, 0.6 + R() * 0.3, 0.85 + R() * 0.25); } this.apply(G);
    } };
}

// ------------------------------------------------------------------ Redline: the boulder
async function boulder(S, j, s0) {
  const T = S.T, RR = 2.7, src = []; (await glb('props')).scene.traverse(m => { if (m.isMesh && m.name === 'boulder_c_0') src.push(m); }); if (!src.length) (await glb('props2')).scene.traverse(m => { if (m.isMesh && m.name === 'boulder_c_0') src.push(m); });
  const [map, normalMap] = await Promise.all([texture('tex/p_namaqualand_boulder_03_c.webp', true), texture('tex/p_namaqualand_boulder_03_n.webp', false)]); const mt = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 1, color: new THREE.Color(1.15, 0.66, 0.44) }); const ge = src[0].geometry.clone(); ge.computeBoundingBox(); ge.translate(...ge.boundingBox.getCenter(V()).negate().toArray()); const mk = (r, sx = 1) => { const g = new THREE.Group(), m = new THREE.Mesh(ge, mt); m.scale.set(r / 1.15 * sx, r / 0.8, r / 1.4); g.add(m); S.group.add(g); return live(g); };
  const big = mk(RR), small = [...Array(7)].map((_, i) => ({ g: mk(0.32 + (i % 3) * 0.16), p: V(), v: V(), r: 0.32 + (i % 3) * 0.16, on: 0 })), ax = V(), q = new THREE.Quaternion();
  const spin = (g, v, r, dt) => { const l = Math.hypot(v.x, v.z); if (l < 0.1) return; ax.set(v.z / l, 0, -v.x / l); q.setFromAxisAngle(ax, l / r * dt); g.quaternion.premultiply(q); };
  const dust = (G, p, n, s) => { const D = S.def.dust, W = G.fx.light; for (let i = 0; i < n; i++) G.fx.add({ x: p.x + (R() - 0.5) * s, y: p.y + R() * 0.5, z: p.z + (R() - 0.5) * s }, V((R() - 0.5) * s * 1.6, 0.8 + R() * s, (R() - 0.5) * s * 1.6), 0.5, 1.4 + s * 0.7, 1.2 + R(), 0.30, [D[0] * W[0] * 1.5, D[1] * W[1] * 1.5, D[2] * W[2] * 1.5], 0, 1.4, -0.1); };
  const s9 = j.lip - 1;
  return { reset() { this.m = 0; big.visible = false; small.forEach(k => { k.on = 0; k.g.visible = false; }); }, warm() { big.visible = true; small.forEach(k => { k.g.visible = true; }); },
    step(dt, G) {
      const b = G.bike, s = b.s; for (const k of small) if (k.on > 0) { k.on -= dt; k.v.y -= 9.81 * dt; k.p.addScaledVector(k.v, dt); const h = T.height(k.p.x, k.p.z) + k.r * 0.8; if (k.p.y < h) { k.p.y = h; if (k.v.y < -2) dust(G, k.p, 2, 0.8); k.v.y = Math.abs(k.v.y) * 0.42; } k.g.position.copy(k.p); spin(k.g, k.v, k.r, dt); if (k.on <= 0) k.g.visible = false; }
      if (!this.m) { if (s > s0 && s < s9 - 25 && !G.dead) { this.m = 1; this.s = s0 - 27; this.v = 15; this.t = 0; this.y = 9; big.visible = true; this.n = 0; G.snd.shot(G.snd.b.snap, 0.5, 0.6); } else { G.snd.set('boulder', 0); return; } }
      this.t += dt; const p = big.position;
      if (this.m === 1) { // rolling: never lets the rider breathe, catches anyone who brakes
        const gap = s - this.s; this.v = damp(this.v, G.dead || gap < -1 ? 20 : gap > 13 ? b.v.length() + 3.5 : Math.max(11.5, b.v.length() - 0.3), 3, dt); this.s += this.v * dt; this.y = Math.max(0, this.y - dt * 14); const x = T.cx(this.s) + Math.sin(this.t * 1.3) * 0.4; p.set(x, T.profile(Math.max(0, this.s)) + RR * 0.86 + this.y + Math.abs(Math.sin(this.t * 5.1)) * 0.25, -this.s); spin(big, V(Math.sin(T.heading(this.s)) * this.v, 0, -this.v), RR, dt);
        if (R() < dt * 40) dust(G, V(p.x, p.y - RR, p.z), 1, 2.2); const near = clamp(1.25 - gap / 24); G.snd.set('boulder', 0.35 + near * 0.6, 0.85 + this.v * 0.01); if (!G.dead) G.kick = Math.max(G.kick, 0.12 + near * 0.32);
        this.n -= dt; if (this.n <= 0 && !G.dead && s < s9 - 16) { this.n = 0.55; const k = small.find(k => k.on <= 0); if (k) { const z = s + 15 + R() * 8, sd = R() < 0.5 ? -1 : 1, v = sd * (T.at(T.half, z) + 2.6), x0 = T.cx(z) + v; k.on = 3; k.g.visible = true; k.p.set(x0, T.height(x0, -z) + 2.5 + R() * 2, -z); k.v.set(sd * (1.4 + R() * 2.4), 1, -(9 + R() * 4)); } }
        if (!G.dead && Math.abs(gap) < RR + 0.55 && Math.abs(b.p.x - p.x) < RR && !b.air) { b.crash('hit', V(0, 0, -1)); }
        if (this.s > s9 || (b.air && s > j.lip + 3 && s < j.kn && this.s > s9 - 16)) { this.m = 2; this.w = V(3.5, 5.5, -Math.max(20, b.v.length() + 9)); if (!G.dead) G.bonus('Outran the Boulder', 1200); } }
      else if (this.m === 2) { // over the edge with you
        this.w.y -= 9.81 * dt; p.addScaledVector(this.w, dt); spin(big, this.w, RR, dt); const off = p.x - T.cx(-p.z); this.w.x = damp(this.w.x, (5.6 - off) * 1.1, 1.8, dt); G.snd.set('boulder', 0.25); const h = T.height(p.x, p.z) + RR * 0.8; if (p.y < h) { p.y = h; const hard = this.w.y < -4; if (hard) { dust(G, V(p.x, h - RR, p.z), 16, 4.5); G.kick = Math.max(G.kick, 0.9 * smooth(60, 8, p.distanceTo(b.p))); G.snd.shot(G.snd.b.land1, 0.9, 0.55); G.snd.shot(G.snd.b.snap, 0.45, 0.6); } this.w.y = Math.abs(this.w.y) * 0.36; this.w.x = 9; this.w.z *= 0.8; } if (this.t > 26 || p.y < T.profile(j.out) - 60 || Math.abs(off) > 45) { this.m = 3; big.visible = false; } }
      else G.snd.set('boulder', 0);
    } };
}

// ------------------------------------------------------------------ Redline: the bridge that lets go behind you
function bridge(S, d) {
  const T = S.T, n = Math.round(d.b - d.a), b = kit(), hw = d.w; for (let i = 0; i < 4; i++) b.box(V(0, -0.045, -0.375 + i * 0.25), X, Y, Z, [hw + 0.12, 0.035, 0.108], L.plank, { tint: [0.85 + 0.2 * noise(i, 2), 0.8, 0.72] }); for (const e of [-1, 1]) { b.box(V(e * (hw - 0.2), -0.17, 0), X, Y, Z, [0.07, 0.10, 0.5], L.wood); b.beam(V(e * (hw + 0.1), -0.1, 0), V(e * (hw + 0.16), 1.08, 0), 0.06, 0.06, L.wood); for (const h of [0.55, 1.05]) b.tube(V(e * (hw + 0.15), h, -0.5), V(e * (hw + 0.15), h, 0.5), 0.022, 0.022, 6, L.wood, { caps: false, tint: [1.2, 1, 0.75] }); }
  const im = many(b, S.mat, n); im.userData.live = true; S.group.add(im); const P = [...Array(n)].map((_, i) => ({ s: d.a + i + 0.5 })), o = new THREE.Object3D();
  for (const s of [d.a - 0.2, d.b + 0.2]) for (const e of [-1, 1]) S.B.tube(V(T.cx(s) + e * (hw + 0.25), T.profile(s) - 1.5, -s), V(T.cx(s) + e * (hw + 0.25), T.profile(s) + 1.7, -s), 0.13, 0.11, 10, L.wood);
  // hanging braces under the span
  const put = (q, i) => { const g = Math.atan((T.profile(q.s + 0.5) - T.profile(q.s - 0.5))); o.position.set(T.cx(q.s) + (q.x || 0), T.profile(q.s) + (q.y || 0), -q.s + (q.z || 0)); o.rotation.set(g + (q.rx || 0), -T.heading(q.s) + (q.ry || 0), q.rz || 0, 'YXZ'); o.updateMatrix(); im.setMatrixAt(i, o.matrix); };
  return { reset() { d.front = -1; this.on = 0; this.w = 0; P.forEach((q, i) => { q.t = -1; q.x = q.y = q.z = q.rx = q.ry = q.rz = 0; put(q, i); }); im.instanceMatrix.needsUpdate = true; },
    step(dt, G) {
      const k = G.bike, s = k.s; if (!this.on) { if (s > d.a + 9 && s < d.b && !G.dead) { this.on = 1; d.front = d.a; G.snd.shot(G.snd.b.snap, 0.95); G.kick = Math.max(G.kick, 0.4); } else return; }
      if (d.front < d.b) { const f0 = d.front; d.front = Math.min(d.b, d.front + Math.max(10.5, s - d.front > 13 ? k.v.length() + 3 : k.v.length() - 0.4) * dt); if (!G.dead && s > d.b && !this.w) { this.w = 1; G.bonus('Burned Bridge', 800); } if (Math.floor(f0 / 14) !== Math.floor(d.front / 14)) G.snd.shot(G.snd.b.snap, 0.6, 0.9 + R() * 0.3); if (!G.dead && s < d.b) G.kick = Math.max(G.kick, 0.16); }
      let any = 0; P.forEach((q, i) => { if (q.t < 0) { if (q.s < d.front) { q.t = 0; q.a = [(R() - 0.5) * 3, (R() - 0.5) * 1.6, (R() - 0.5) * 3.4, (R() - 0.5) * 2]; if (R() < 0.35) G.fx.add(V(T.cx(q.s), T.profile(q.s), -q.s), V(R() - 0.5, 1, -1), 0.3, 1.5, 1.3, 0.2, [0.5, 0.34, 0.22].map((v, c) => v * G.fx.light[c] * 1.5), 0, 1.4, 0); } } else if (q.t < 5) { q.t += dt; const t = q.t; q.y = -4.9 * t * t; q.x = q.a[3] * t; q.rx = q.a[0] * t; q.ry = q.a[1] * t; q.rz = q.a[2] * t; } else return; any = 1; put(q, i); }); if (any) im.instanceMatrix.needsUpdate = true;
    } };
}

// ------------------------------------------------------------------ Redline: sandstorm
function storm(S, s0, s1) {
  return { reset(G) { this.k = 0; G.R.haze = 0; }, step(dt, G) {
    const s = G.bike.s, w = smooth(s0, s0 + 26, s) * smooth(s1, s1 - 20, s); this.k = damp(this.k, w, 2.2, dt); G.R.haze = this.k; G.gale = this.k; if (this.k < 0.03) return; const c = G.R.camera.position, W = G.fx.light, D = S.def.dust;
    const n = this.k * 130 * dt; for (let i = 0; i < n || (i < 1 && R() < n); i++) { const st = R() < 0.65; G.fx.add({ x: c.x - 9 + R() * 12, y: c.y - 1.5 + R() * 4.5, z: c.z - 3 - R() * 18 }, V(15 + R() * 9, (R() - 0.5) * 2, (R() - 0.4) * 6 + G.bike.v.z * 0.5), st ? 0.008 : 0.7, st ? 0.008 : 2.6, st ? 0.5 : 0.8, st ? 0.6 : 0.10, [D[0] * W[0] * 1.6, D[1] * W[1] * 1.6, D[2] * W[2] * 1.6], st ? 1 : 0, 0.1, 0); }
  } };
}

// ------------------------------------------------------------------ Redline: helicopter with a ring of fire
async function heli(S, j, s0) {
  const T = S.T, h = await model('heli', 13, 0.4, 0.2), RR = 5.2; let mesh; h.traverse(m => { if (m.isMesh) mesh = m; });
  { // lift the rotor out of the scan so it can turn
    const g = mesh.geometry, P = g.attributes.position, I = g.index, A = [], B2 = []; for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; let r = 1; for (const v of t) if (P.getY(v) < 0.098 || P.getZ(v) < -0.345 || Math.hypot(P.getX(v), P.getY(v) - 0.098) < 0.0) r = 0; (r ? B2 : A).push(...t); } const g2 = g.clone(); g.setIndex(A); g2.setIndex(B2); const hub = V(0, 0, 0.139); g2.translate(0, 0, -hub.z); const ro = new THREE.Mesh(g2, mesh.material); ro.position.z = hub.z; ro.castShadow = true; ro.frustumCulled = false; mesh.parent.add(ro); h.userData.rotor = ro; }
  const vx = j.V * Math.cos(j.a), vy = j.V * Math.sin(j.a) + 1.6, tt = 1.55, rs = j.lip + vx * tt, C = V(T.cx(rs), T.profile(j.lip - 0.05) + 0.9 + vy * tt - 4.905 * tt * tt, -rs);
  const ring = live(new THREE.Group()), tor = new THREE.Mesh(new THREE.TorusGeometry(RR, 0.14, 12, 72), new THREE.MeshStandardMaterial({ color: 0x191512, roughness: 0.6, metalness: 0.7, emissive: new THREE.Color(1, 0.22, 0.03), emissiveIntensity: 3 })); ring.add(tor); const cab = new THREE.MeshStandardMaterial({ color: 0x111111 }); for (const e of [-1, 1]) { const a = V(e * RR * 0.7, RR * 0.72, 0), b = V(e * 0.5, 13, 0), l = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, l.length(), 6), cab); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y, l.normalize()); ring.add(m); } live(ring);
  const fire = new THREE.Mesh(new THREE.TorusGeometry(RR + 0.35, 0.85, 10, 90), glowMat('float a=vU.x*6.2831; vec2 p=vec2(cos(a),sin(a))*4.0; float up=vU.y; float f=fb(p*1.7+vec2(0.0,-uT*3.4)+up*2.0); float k=smoothstep(0.38,0.72,f); gl_FragColor=vec4(mix(vec3(7.0,1.1,0.08),vec3(20.0,9.0,2.0),k)*k,0.0);', { transparent: true, depthWrite: false, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); fire.renderOrder = 59; ring.add(fire); fire.userData.live = true; S.group.add(h, ring);
  const pos = V(), from = V(60, 40, -90);
  return { reset() { this.t = -1; this.done = 0; this.go = 0; h.visible = ring.visible = false; this.lz = null; }, warm() { h.visible = ring.visible = true; h.position.copy(C).add(V(0, 15, 0)); ring.position.copy(C); },
    step(dt, G) {
      const b = G.bike, s = b.s; if (this.t < 0) { if (s > s0 && s < j.out) { this.t = 0; h.visible = ring.visible = true; } else { G.snd.set('heli', 0); return; } } this.t += dt; if (s > j.kn) this.go += dt;
      const k = 1 - smooth(0, 5.5, this.t), a = this.t; pos.copy(C).addScaledVector(from, k); pos.x += Math.sin(a * 0.9) * 0.25 + this.go * this.go * 3; pos.y += 15.4 + Math.sin(a * 1.3) * 0.2 + this.go * 3; h.position.copy(pos); h.rotation.set(0.04 + k * 0.25, Math.PI * 0.78 + k * 0.6, Math.sin(a) * 0.03 - k * 0.2 - Math.min(0.35, this.go * 0.2)); h.userData.rotor.rotation.y += dt * 34; ring.position.set(pos.x - k * 5 - Math.min(5, this.go), pos.y - 15.4, pos.z); ring.rotation.set(0, 0, Math.sin(a * 1.1) * 0.02);
      const near = smooth(230, 20, pos.distanceTo(b.p)); G.snd.set('heli', near * 0.75); if (near <= 0 && s > j.out) { h.visible = ring.visible = false; return; }
      if (near > 0) for (let i = 0; i < 2; i++) if (R() < dt * 50) { const A = R() * 6.28; G.fx.add(V(ring.position.x + Math.cos(A) * RR, ring.position.y + Math.sin(A) * RR, ring.position.z), V((R() - 0.5) * 1.5, 1 + R() * 2.5, (R() - 0.5) * 1.5), 0.05, 0.02, 0.9, 1, [18, 6, 1], 1, 0.6, -1); }
      const z = b.p.z, zr = ring.position.z; if (!this.done && !G.dead && b.air && this.lz !== null) { if (!this.sl && z - zr < 16 && z > zr) { this.sl = 1; if (Math.hypot(b.p.x + b.v.x * 0.9 - ring.position.x, 0) < RR + 1) G.slowmo(0.75, 0.38); } if (this.lz > zr && z <= zr) { this.done = 1; if (Math.hypot(b.p.x - ring.position.x, b.p.y - ring.position.y) < RR) { G.bonus('Ring of Fire', 2500); G.snd.whoosh(0.9, 0.7); G.snd.shot(G.snd.b.cheer, 0.6); for (let i = 0; i < 40; i++) { const A = R() * 6.28; G.fx.add(V(ring.position.x + Math.cos(A) * RR, ring.position.y + Math.sin(A) * RR, zr), V(-Math.cos(A) * 4 * R(), -Math.sin(A) * 4 * R() + 2, b.v.z * 0.5), 0.06, 0.02, 1, 1, [20, 7, 1.3], 1, 0.5, 2); } } } } if (!b.air) this.sl = 0; this.lz = z;
    } };
}

// ------------------------------------------------------------------ Saltwind: whale
async function whale(S, j, v0, ds, size) {
  const T = S.T, w = await model('whale', size, 0.32, 0); S.group.add(w); const s1 = j.lip + ds, O = V(T.cx(s1) + v0, 0, -s1), TT = 4.1, VY = 9.81 * 0.62 * TT / 2;
  const spray = (G, p, n, k) => { const L0 = G.fx.light; for (let i = 0; i < n; i++) { const a = R() * 6.28, r = R() * size * 0.18, q = 2 + R() * 6 * k, st = R() < 0.45; G.fx.add(V(p.x + Math.cos(a) * r, 0.4 + R(), p.z + Math.sin(a) * r), V(Math.cos(a) * q, (5 + R() * 11) * k, Math.sin(a) * q), st ? 0.10 : 1.0, st ? 0.05 : 4.2, 1.3 + R() * 1.3, st ? 0.9 : 0.5, [0.95 * L0[0], 0.98 * L0[1], 1.02 * L0[2]], st ? 1 : 0, 0.3, 8); } };
  return { reset() { this.t = -1; this.d = 0; w.visible = false; }, warm() { w.visible = true; w.position.set(O.x, 9, O.z); },
    step(dt, G) {
      if (this.t < 0) { if (!this.d && G.bike.s > j.lip - 11 && G.bike.s < j.out) { this.t = 0; this.d = 1; this.f = 0; w.visible = true; spray(G, O, 70, 1); G.snd.shot(G.snd.b.whale, 0.85, 0.95); } else return; }
      this.t += dt; const t = this.t, y = VY * t - 9.81 * 0.31 * t * t, k = t / TT; w.position.set(O.x + (t - TT / 2) * 2.2, y - size * 0.10, O.z - (t - TT / 2) * 3.5); w.rotation.set(lerp(-1.25, 0.65, smooth(0, 1, k)), 2.5, lerp(0, 1.5, smooth(0.15, 1, k)), 'YXZ');
      if (t < 1.4 && R() < dt * 40) spray(G, w.position, 2, 0.4); if (t > TT * 0.86 && !this.f) { this.f = 1; spray(G, w.position, 130, 1.25); G.snd.shot(G.snd.b.whale, 1, 0.8, 0.15); if (G.bike.air) G.bonus('Whale Watch', 700); } if (t > TT + 0.9) { w.visible = false; this.t = -1; }
    } };
}
function balloons(S) {
  const T = S.T, cols = [[0xd8361e, 0xf4e3c0], [0x1c5d99, 0xf2b632], [0xe8e2d2, 0x2c8f7b], [0xf08a24, 0x7a1f3d], [0x3c3b8f, 0xef6f53]], prof = []; for (let i = 0; i <= 30; i++) { const t = i / 30, a = Math.min(t / 0.7, 1) * 2.05, e = Math.max(0, (t - 0.7) / 0.3); prof.push(new THREE.Vector2(lerp(8 * Math.sin(a), 1.4, e), lerp(7 + 8 * Math.cos(a), -2.2, e))); } prof[0].x = 0.01;
  [[0.13, -44, 34], [0.30, -70, 20], [0.52, -58, 12], [0.64, 46, 44], [0.86, -78, 26]].forEach(([f, v, h], i) => {
    const s = f * T.length, g = new THREE.LatheGeometry(prof, 48), c = [], A = new THREE.Color(cols[i][0]), Bc = new THREE.Color(cols[i][1]), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) { const e = Math.floor(uv.getX(k) * 12 + 1e-4) % 2 ^ (uv.getY(k) > 0.42 && uv.getY(k) < 0.52 ? 1 : 0) ? A : Bc; c.push(e.r, e.g, e.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const G = new THREE.Group(), en = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide })); G.add(en); const bm = new THREE.MeshStandardMaterial({ color: 0x5a3a1e, roughness: 0.9 }), bk = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.2, 1.7), bm); bk.position.y = -6; G.add(bk); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4, 5), bm); m.position.set(x * 1.1, -3.7, z * 1.1); G.add(m); } live(G); const base = V(T.cx(s) + v, T.profile(s) + h, -s); S.group.add(G); S.anim.push((cam, t) => { G.position.set(base.x + Math.sin(t * 0.05 + i) * 6, base.y + Math.sin(t * 0.21 + i * 2) * 1.6, base.z); G.rotation.y = t * 0.03 + i; }); });
}

export function reserve(S) { // called before the level is dressed, so buildings leave room
  if (S.def.key === 'l2') { const j = S.T.jumps.find(j => j.over === 'rail'), k = S.T.jumps.find(j => j.over === 'molten'), sm = (j.lip + j.kn) / 2; const m = (k.lip + k.kn) / 2; return [[S.T.cx(sm), -sm, 72, 8], [S.T.cx(m), -m, 30, (k.kn - k.lip) / 2]]; } return [];
}
export async function setPieces(S) {
  const T = S.T, J = T.jumps, k = S.def.key, A = []; if (k === 'l1') { A.push(await whale(S, J[4], -105, 95, 36), await whale(S, J[10], -46, 78, 27)); balloons(S); }
  if (k === 'l2') { A.push(await train(S, J.find(j => j.over === 'rail')), molten(S, J.find(j => j.over === 'molten')), blackout(S, J[7].out + 5, J[8].s0 - 13)); }
  if (k === 'l3') { A.push(await boulder(S, J[3], J[2].out + 7), bridge(S, T.decks.find(d => d.fall)), storm(S, J[7].out + 2, J[8].s0 - 6), await heli(S, J[9], J[8].lip + 10)); }
  return A;
}
