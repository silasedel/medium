// The bike model, the rigged rider and the solver that ties hands to grips and feet to pedals.
import * as THREE from 'three';
import { clamp, lerp, smooth, damp, deg, glb, json, texture } from './util.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), M4 = () => new THREE.Matrix4(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
export const BASE_Y = 0.952; // ground under the wheels sits this far below the body origin
const N = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const m1 = M4(), m2 = M4(), a1 = V(), a2 = V(), a3 = V(), q0 = Q();
const basis = (d, n, out) => { const y = a1.copy(n).addScaledVector(d, -n.dot(d)).normalize(), z = a2.copy(d).cross(y); return out.makeBasis(d, y, z); };
const align = (d0, n0, d1, n1, out) => { basis(d0, n0, m1); basis(d1, n1, m2); return out.setFromRotationMatrix(m2.multiply(m1.transpose())); };

export function maskMat(m) { // tells the lens pass that these pixels move with the camera
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, 0.0);'); }; m.customProgramCacheKey = () => 'mask' + (globalThis.__lv || ''); return m;
}
export const newPose = () => ({ hips: V(0, 1.0, 0.42), hp: 0.5, tp: 0.85, tr: 0, ty: 0, hy: 0, look: 0, hl: { w: 0, p: V() }, hr: { w: 0, p: V() }, fl: { w: 0, p: V() }, fr: { w: 0, p: V() }, bp: V(), br: new THREE.Euler(0, 0, 0, 'YXZ'), whip: 0, bar: 0, crank: 0, steer: 0 });

export class Rider {
  async load() {
    const [bike, glove, rid, piv, gc, go, gn, rc, ro, rn] = await Promise.all([glb('bike'), glb('glove'), glb('rider'), json('geo/bike.json'), texture('tex/glove_c.webp', true), texture('tex/glove_orm.webp'), texture('tex/glove_n.webp'), texture('tex/rider_c.webp', true), texture('tex/rider_orm.webp'), texture('tex/rider_n.webp')]);
    const P = this.P = Object.fromEntries(Object.entries(piv).filter(([, v]) => v.length === 3 && !Array.isArray(v[0])).map(([k, v]) => [k, V(...v)])); this.axis = P.steerAxis.clone().normalize();
    this.root = new THREE.Group(); this.base = new THREE.Group(); this.base.position.y = -BASE_Y; this.root.add(this.base); this.tilt = new THREE.Group(); this.base.add(this.tilt); this.S = new THREE.Group(); this.F = new THREE.Group(); this.tilt.add(this.S, this.F); this.S.position.copy(P.steer); this.F.position.copy(P.steer);
    const n = {}; bike.scene.updateMatrixWorld(true); bike.scene.traverse(o => { if (o.name) n[o.name] = o; }); this.mats = [];
    const LOOK = { steel: [0.62, 0.62, 0.64, 1, 0.26], black: [0.018, 0.018, 0.020, 0.2, 0.42], orange: [0.80, 0.16, 0.015, 0.0, 0.32], frame: [0.022, 0.06, 0.075, 0.55, 0.26], saddle: [0.014, 0.014, 0.016, 0, 0.6], stanchion: [0.50, 0.33, 0.12, 1, 0.12], hose: [0.01, 0.01, 0.01, 0, 0.45], rubber: [0.020, 0.019, 0.018, 0, 0.88], grip: [0.018, 0.018, 0.02, 0, 0.82], spoke: [0.3, 0.3, 0.32, 1, 0.3] };
    const seen = new Map(); bike.scene.traverse(o => { if (o.isMesh) { let m = seen.get(o.material.name); if (!m) { const L = LOOK[o.material.name] || LOOK.black, fr = o.material.name === 'frame' || o.material.name === 'orange'; m = maskMat(new (fr ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ color: new THREE.Color(L[0], L[1], L[2]), metalness: L[3], roughness: L[4], ...(fr ? { clearcoat: 1, clearcoatRoughness: 0.08 } : {}) })); m.name = o.material.name; seen.set(o.material.name, m); this.mats.push(m); } o.material = m; } });
    const put = (name, par, rel) => { const o = n[name]; par.add(o); o.position.copy(P[name] || P.steer).sub(rel); o.rotation.set(0, 0, 0); return this[name] = o; };
    put('steer', this.S, P.steer); put('lower', this.S, P.steer); this.lower0 = this.lower.position.clone(); put('wheelF', this.S, P.steer); this.wf0 = this.wheelF.position.clone();
    put('frame', this.F, P.steer); put('swing', this.F, P.steer); put('wheelR', this.swing, P.swing); put('crank', this.F, P.steer); put('pedalL', this.crank, P.crank); put('pedalR', this.crank, P.crank);
    this.grip = { l: V(...piv.gripL[0]).lerp(V(...piv.gripL[1]), 0.5).sub(P.steer), r: V(...piv.gripR[0]).lerp(V(...piv.gripR[1]), 0.5).sub(P.steer) }; this.gdir = { l: V(...piv.gripL[0]).sub(V(...piv.gripL[1])).normalize(), r: V(...piv.gripR[1]).sub(V(...piv.gripR[0])).normalize() };
    // gloves
    const gm = maskMat(new THREE.MeshStandardMaterial({ map: gc, normalMap: gn, roughnessMap: go, metalnessMap: go, aoMap: go, roughness: 1, metalness: 0 })), gm2 = maskMat(gm.clone()); gm2.side = THREE.BackSide; this.mats.push(gm, gm2); let gg; glove.scene.traverse(o => { if (o.isMesh) { gg = o.geometry; gg.applyMatrix4(o.matrixWorld); } });
    if (!gg.attributes.uv1) gg.setAttribute('uv1', gg.attributes.uv);
    this.gl = { r: new THREE.Mesh(gg, gm), l: new THREE.Mesh(gg.clone(), gm) }; { const g = this.gl.l.geometry; const p = g.attributes.position, nn = g.attributes.normal; for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); nn.setX(i, -nn.getX(i)); } if (g.index) { const I = g.index; for (let i = 0; i < I.count; i += 3) { const t = I.getX(i); I.setX(i, I.getX(i + 1)); I.setX(i + 1, t); } } if (g.attributes.tangent) g.deleteAttribute('tangent'); }
    this.base.add(this.gl.l, this.gl.r); this.wrist = V(0.0097, -0.174, 0.037);
    // rider
    const rs = rid.scene; rs.updateMatrixWorld(true); this.b = {}; rs.traverse(o => { if (o.isBone) this.b[o.name.replace(/^mixamorig:?/, '')] = o; if (o.isSkinnedMesh) this.skin = o; });
    const rm = maskMat(new THREE.MeshStandardMaterial({ map: rc, normalMap: rn, roughnessMap: ro, metalnessMap: ro, aoMap: ro, roughness: 1, metalness: 1, side: THREE.DoubleSide })); this.mats.push(rm); if (!this.skin.geometry.attributes.uv1) this.skin.geometry.setAttribute('uv1', this.skin.geometry.attributes.uv); this.skin.material = rm; this.skin.frustumCulled = false; this.rig = rs; this.base.add(rs);
    const flip = Q().setFromAxisAngle(Y, Math.PI); this.p0 = {}; this.q0 = {}; this.D = {}; this.par = {}; this.G = {};
    for (const k of N) { const o = this.b[k]; const p = V(), q = Q(); o.matrixWorld.decompose(p, q, a3); this.p0[k] = p.applyQuaternion(flip); this.q0[k] = flip.clone().multiply(q); this.D[k] = Q(); this.G[k] = p.clone(); let u = o.parent; while (u && !N.includes((u.name || '').replace(/^mixamorig:?/, ''))) u = u.parent; this.par[k] = u && u !== rs ? u.name.replace(/^mixamorig:?/, '') : null; if (!N.includes(this.par[k])) this.par[k] = null; }
    const hp = this.b.Hips.parent; hp.updateMatrixWorld(true); this.hipInv = hp.matrixWorld.clone().invert(); this.hipPQ = Q(); hp.matrixWorld.decompose(a1, this.hipPQ, a2);
    const d = (a, b) => this.p0[b].clone().sub(this.p0[a]).normalize(), f = V(0, 0, -1); this.rest = {};
    for (const s of ['Left', 'Right']) { const u = d(s + 'Arm', s + 'ForeArm'), l = d(s + 'ForeArm', s + 'Hand'), t = d(s + 'UpLeg', s + 'Leg'), h = d(s + 'Leg', s + 'Foot'); this.rest[s] = { u, l, t, h, nu: u.clone().cross(f).normalize(), nl: l.clone().cross(f).normalize(), nt: t.clone().cross(f).negate().normalize(), nh: h.clone().cross(f).negate().normalize(), foot: d(s + 'Foot', s + 'ToeBase'), lu: this.p0[s + 'Arm'].distanceTo(this.p0[s + 'ForeArm']), ll: this.p0[s + 'ForeArm'].distanceTo(this.p0[s + 'Hand']), lt: this.p0[s + 'UpLeg'].distanceTo(this.p0[s + 'Leg']), lh: this.p0[s + 'Leg'].distanceTo(this.p0[s + 'Foot']) }; }
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.renderOrder = 60; o.frustumCulled = false; } }); this.el = { l: V(-0.4, 1.2, 0), r: V(0.4, 1.2, 0) }; this.knee = { l: V(), r: V() }; this.J = {}; this.fp = true; return this;
  }
  relevel() { for (const m of this.mats) m.dispose(); }
  fk(k) { const p = this.par[k]; if (p) this.G[k].copy(this.p0[k]).sub(this.p0[p]).applyQuaternion(this.D[p]).add(this.G[p]); return this.G[k]; }
  commit() {
    for (const k of N) { const o = this.b[k], p = this.par[k], g = q0.copy(this.D[k]).multiply(this.q0[k]); if (p) { const pq = Q().copy(this.D[p]).multiply(this.q0[p]).invert(); o.quaternion.copy(pq.multiply(g)); } else { o.quaternion.copy(Q().copy(this.hipPQ).invert().multiply(g)); o.position.copy(a3.copy(this.G[k]).applyMatrix4(this.hipInv)); } }
  }
  // two-bone reach. pole = direction the joint should point to.
  reach(a, target, l1, l2, pole, mid) { const d = a1.copy(target).sub(a); let L = d.length(); const mx = (l1 + l2) * 0.9985; if (L > mx) { target.copy(a).addScaledVector(d, mx / L); L = mx; } L = Math.max(L, Math.abs(l1 - l2) + 0.02); d.normalize(); const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - c * c); const p = a2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); return mid.copy(a).addScaledVector(d, l1 * c).addScaledVector(p, l1 * s); }
  limb(s, kind, a, mid, end) {
    const R = this.rest[s], arm = kind === 'arm', d1 = V().copy(mid).sub(a).normalize(), d2 = V().copy(end).sub(mid).normalize(); const n = V().copy(d1).cross(d2); if (n.lengthSq() < 1e-5) n.copy(this['_n' + s + kind] || X); else n.normalize(); this['_n' + s + kind] = n.clone();
    if (arm) { align(R.u, R.nu, d1, n, this.D[s + 'Arm']); align(R.l, R.nl, d2, n, this.D[s + 'ForeArm']); } else { align(R.t, R.nt, d1, n, this.D[s + 'UpLeg']); align(R.h, R.nh, d2, n, this.D[s + 'Leg']); }
  }
  torso(hipsPos, hipsQ, chestQ, headQ) {
    const D = this.D; this.G.Hips.copy(hipsPos); D.Hips.copy(hipsQ); D.Spine.copy(hipsQ).slerp(chestQ, 0.3); this.fk('Spine'); D.Spine1.copy(hipsQ).slerp(chestQ, 0.65); this.fk('Spine1'); D.Spine2.copy(chestQ); this.fk('Spine2'); D.Neck.copy(chestQ).slerp(headQ, 0.5); this.fk('Neck'); D.Head.copy(headQ); this.fk('Head');
    for (const s of ['Left', 'Right']) { D[s + 'Shoulder'].copy(chestQ); this.fk(s + 'Shoulder'); this.fk(s + 'Arm'); this.fk(s + 'UpLeg'); }
  }
  // ph: {x:[f,r], spin:[f,r]}, pose: see newPose
  pose(ph, o) {
    const P = this.P, tf = Math.min(ph.x[0], 0.19), tr = Math.min(ph.x[1], 0.19), lift = Math.max(0, (ph.x[0] - tf + ph.x[1] - tr) / 2);
    this.root.position.copy(ph.p); this.root.quaternion.copy(ph.q); this.root.visible = true;
    const pv = a1.set(0, 0.95, -0.05); this.tilt.quaternion.setFromEuler(o.br); this.tilt.position.copy(pv).sub(a2.copy(pv).applyQuaternion(this.tilt.quaternion)).add(o.bp); this.tilt.position.y += lift;
    this.S.quaternion.setFromAxisAngle(this.axis, -o.steer + o.bar); this.F.quaternion.setFromAxisAngle(this.axis, o.whip); const up = tf / 0.9063; this.lower.position.copy(this.lower0).addScaledVector(this.axis, up); this.wheelF.position.copy(this.wf0).addScaledVector(this.axis, up); this.wheelF.rotation.x = -ph.spin[0]; this.swing.rotation.x = -Math.asin(clamp(tr / 0.407, 0, 0.6)); this.wheelR.rotation.x = -ph.spin[1];
    this.crank.rotation.x = -o.crank; this.pedalL.rotation.x = this.pedalR.rotation.x = o.crank;
    this.tilt.updateMatrix(); this.S.updateMatrix(); this.F.updateMatrix(); this.crank.updateMatrix(); const mS = M4().multiplyMatrices(this.tilt.matrix, this.S.matrix), mC = M4().multiplyMatrices(this.tilt.matrix, this.F.matrix).multiply(this.crank.matrix); const qS = Q().setFromRotationMatrix(mS), qF = Q().copy(this.tilt.quaternion).multiply(this.F.quaternion);
    // torso
    const hq = Q().setFromEuler(new THREE.Euler(-o.hp, o.hy, o.tr * 0.6, 'YXZ')), cq = Q().setFromEuler(new THREE.Euler(-o.tp, o.ty, o.tr, 'YXZ')), heq = Q().setFromEuler(new THREE.Euler(o.look - 0.18, o.ty * 0.5, o.tr * 0.4, 'YXZ')); this.torso(o.hips, hq, cq, heq);
    // keep the shoulders within reach of whatever the hands still hold
    for (let it = 0; it < 2; it++) { let mv = false; for (const [k, s] of [['l', 'Left'], ['r', 'Right']]) { const H = k === 'l' ? o.hl : o.hr; if (H.w > 0.3) continue; const g = a1.copy(this.grip[k]).applyMatrix4(mS), sh = this.G[s + 'Arm'], d = g.distanceTo(sh), mx = 0.63; if (d > mx) { o.hips.addScaledVector(g.sub(sh).normalize(), (d - mx) * (it ? 1 : 0.8) * (1 - H.w)); mv = true; } } if (!mv) break; this.torso(o.hips, hq, cq, heq); }
    // arms
    for (const [k, s, sd] of [['l', 'Left', -1], ['r', 'Right', 1]]) {
      const R = this.rest[s], sh = this.G[s + 'Arm'], g = V().copy(this.grip[k]).applyMatrix4(mS), ax = V().copy(this.gdir[k]).applyQuaternion(qS).normalize(), H = k === 'l' ? o.hl : o.hr; const el = this.el[k];
      // roll the glove round the bar until its cuff points at the elbow
      const to = V().copy(el).sub(g).addScaledVector(ax, -a1.copy(el).sub(g).dot(ax)).normalize(), w0 = V(0, -1, 0.2126).normalize(), gx = ax, base = Q().setFromUnitVectors(X, gx); const w1 = w0.clone().applyQuaternion(base); w1.addScaledVector(gx, -w1.dot(gx)).normalize(); let an = Math.atan2(a1.copy(w1).cross(to).dot(gx), w1.dot(to)); const gq = Q().setFromAxisAngle(gx, an).multiply(base); const wr = V(this.wrist.x * sd, this.wrist.y, this.wrist.z).applyQuaternion(gq).add(g);
      const on = 1 - H.w, target = V().copy(wr); if (H.w > 0) target.lerp(a3.copy(H.p), smooth(0, 1, H.w)); const pole = V(sd * 0.95, 0.35 - H.w * 0.6, 0.35).applyQuaternion(Q().setFromAxisAngle(Y, o.ty)); const over = V().copy(target).sub(sh).length() - (R.lu + R.ll);
      if (over > 0 && H.w < 0.02) { const pull = V().copy(target).sub(sh).normalize().multiplyScalar(Math.min(over, 0.07)); this.D[s + 'Shoulder'].copy(cq); sh.add(pull); }
      this.reach(sh, target, R.lu, R.ll, pole, el); this.limb(s, 'arm', sh, el, target); this.G[s + 'ForeArm'].copy(el); this.G[s + 'Hand'].copy(target); const grip = H.w < 0.06 && a3.copy(wr).distanceTo(target) < 0.035; this.gl[k].visible = grip; this.b[s + 'Hand'].scale.setScalar(grip ? 0.001 : 1); this.D[s + 'Hand'].copy(this.D[s + 'ForeArm']);
      if (!grip) { const q = Q().copy(this.D[s + 'ForeArm']); this.D[s + 'Hand'].copy(q); } this.gl[k].position.copy(g); this.gl[k].quaternion.copy(gq);
    }
    // legs
    for (const [k, s, sd] of [['l', 'Left', -1], ['r', 'Right', 1]]) {
      const R = this.rest[s], hip = this.G[s + 'UpLeg'], ped = V().copy(P[k === 'l' ? 'pedalL' : 'pedalR']).sub(P.crank).applyMatrix4(mC), fo = V(sd * 0.05, -0.22, -1).normalize().applyQuaternion(qF), up2 = V(0, 1, -0.22).normalize().applyQuaternion(qF), FT = k === 'l' ? o.fl : o.fr;
      const ank = V().copy(ped).addScaledVector(fo, -0.145).addScaledVector(up2, 0.080); if (FT.w > 0) ank.lerp(FT.p, smooth(0, 1, FT.w)); const pole = V(sd * 0.42, 0.35, -1).applyQuaternion(hq); this.reach(hip, ank, R.lt, R.lh, FT.pole || pole, this.knee[k]); this.limb(s, 'leg', hip, this.knee[k], ank); this.G[s + 'Leg'].copy(this.knee[k]); this.G[s + 'Foot'].copy(ank);
      const D = this.D[s + 'Foot']; const flat = align(R.foot, Y, fo.clone(), up2, Q()); if (FT.w > 0) { const shin = this.D[s + 'Leg'].clone().multiply(Q().setFromAxisAngle(X, -0.35)); flat.slerp(shin, smooth(0, 1, FT.w)); } D.copy(flat); this.D[s + 'ToeBase'].copy(D);
    }
    this.finish();
  }
  finish() { const h = this.fp ? 0.001 : 1; this.b.Head.scale.setScalar(h); this.b.Neck.scale.setScalar(this.fp ? 0.4 : 1); this.commit(); }
  // world positions of the joints, to seed the ragdoll
  joints() { const w = p => p.clone().add(a3.set(0, -BASE_Y, 0)).applyQuaternion(this.root.quaternion).add(this.root.position), G = this.G; return { hips: w(G.Hips), neck: w(G.Neck), head: w(V().copy(G.Head).add(a3.set(0, 0.14, 0).applyQuaternion(this.D.Head))), sl: w(G.LeftArm), sr: w(G.RightArm), el: w(G.LeftForeArm), er: w(G.RightForeArm), hl: w(G.LeftHand), hr: w(G.RightHand), pl: w(G.LeftUpLeg), pr: w(G.RightUpLeg), kl: w(G.LeftLeg), kr: w(G.RightLeg), fl: w(G.LeftFoot), fr: w(G.RightFoot) }; }
  // place everything from ragdoll joints (world) and a loose bike frame
  loose(j, bp, bq, ph, o) {
    this.root.position.copy(bp); this.root.quaternion.copy(bq); this.root.updateMatrixWorld(true); this.tilt.position.set(0, 0, 0); this.tilt.quaternion.identity(); this.F.quaternion.identity(); this.S.quaternion.setFromAxisAngle(this.axis, -o.steer); this.wheelF.rotation.x = -ph.spin[0]; this.wheelR.rotation.x = -ph.spin[1];
    const inv = Q().copy(bq).invert(), L = {}; for (const k in j) L[k] = j[k].clone().sub(bp).applyQuaternion(inv).add(V(0, BASE_Y, 0));
    const f = (r, l, up) => { const x = V().copy(r).sub(l).normalize(), y = V().copy(up).addScaledVector(x, -up.dot(x)).normalize(), z = V().copy(x).cross(y); return Q().setFromRotationMatrix(M4().makeBasis(x, y, z)); }; const sp = V().copy(L.neck).sub(L.hips); const hq = f(L.pr, L.pl, sp), cq = f(L.sr, L.sl, sp), hd = f(L.sr, L.sl, V().copy(L.head).sub(L.neck)); this.torso(L.hips, hq, cq, hd); 
    for (const [k, s] of [['l', 'Left'], ['r', 'Right']]) { this.limb(s, 'arm', L['s' + k], L['e' + k], L['h' + k]); this.D[s + 'Hand'].copy(this.D[s + 'ForeArm']); this.b[s + 'Hand'].scale.setScalar(1); this.gl[k].visible = false; const lg = this.limb(s, 'leg', L['p' + k], L['k' + k], L['f' + k]); this.D[s + 'Foot'].copy(this.D[s + 'Leg']).multiply(Q().setFromAxisAngle(X, -0.3)); this.D[s + 'ToeBase'].copy(this.D[s + 'Foot']); } this.headQ = cq; this.finish();
  }
}
