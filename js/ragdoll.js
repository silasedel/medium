// Crash physics: rider and bike as linked particles that tumble, slide and settle.
import * as THREE from 'three';
import { clamp } from './util.js';
import { BASE_Y } from './rider.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), t1 = V(), t2 = V();
const RAD = { hips: 0.15, neck: 0.12, head: 0.16, sl: 0.1, sr: 0.1, el: 0.06, er: 0.06, hl: 0.05, hr: 0.05, pl: 0.12, pr: 0.12, kl: 0.07, kr: 0.07, fl: 0.09, fr: 0.09 };
const MASS = { hips: 3, neck: 2.5, head: 1.4, pl: 2, pr: 2, sl: 1.6, sr: 1.6 };
const L = [['hips', 'neck'], ['neck', 'head'], ['neck', 'sl'], ['neck', 'sr'], ['sl', 'sr'], ['hips', 'sl'], ['hips', 'sr'], ['hips', 'pl'], ['hips', 'pr'], ['pl', 'pr'], ['pl', 'neck'], ['pr', 'neck'], ['pl', 'sr'], ['pr', 'sl'], ['head', 'sl'], ['head', 'sr'], ['sl', 'el'], ['el', 'hl'], ['sr', 'er'], ['er', 'hr'], ['pl', 'kl'], ['kl', 'fl'], ['pr', 'kr'], ['kr', 'fr']];
const LIM = [['fl', 'pl', 0.32], ['fr', 'pr', 0.32], ['hl', 'sl', 0.24], ['hr', 'sr', 0.24], ['kl', 'neck', 0.5], ['kr', 'neck', 0.5], ['head', 'hips', 0.55], ['kl', 'kr', 0.12], ['fl', 'fr', 0.12], ['el', 'hips', 0.2], ['er', 'hips', 0.2]];
const BP = [V(0, 0.352, -0.64), V(0, 0.352, 0.56), V(-0.36, 1.05, -0.31), V(0.36, 1.05, -0.31), V(0, 0.85, 0.24), V(0, 0.345, 0.125)], BR = [0.35, 0.35, 0.04, 0.04, 0.05, 0.12];

export class Ragdoll {
  start(bike, joints, push, T, near, height) {
    this.T = T; this.near = near; this.height = height; this.t = 0; this.hits = []; const w = bike.w.clone().applyQuaternion(bike.q); const vel = (p, tw) => w.clone().multiplyScalar(0.75).add(t2.copy(tw || V()).applyQuaternion(bike.q)).cross(t1.copy(p).sub(bike.p)).add(bike.v);
    this.n = {}; for (const k in joints) { const p = joints[k], v = vel(p, push.tb).add(push.body); v.x += (Math.random() - 0.5) * 0.7; v.z += (Math.random() - 0.5) * 0.7; this.n[k] = { p: p.clone(), v, m: MASS[k] || 1, r: RAD[k] }; }
    this.links = L.map(([a, b]) => [this.n[a], this.n[b], this.n[a].p.distanceTo(this.n[b].p)]); this.lims = LIM.map(([a, b, d]) => [this.n[a], this.n[b], d]);
    this.b = BP.map((q, i) => { const p = q.clone(); p.y -= BASE_Y; p.applyQuaternion(bike.q).add(bike.p); return { p, v: vel(p, push.tk).add(push.bike), m: 1.5, r: BR[i] }; }); this.bl = []; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) this.bl.push([this.b[i], this.b[j], BP[i].distanceTo(BP[j])]);
    this.all = [...Object.values(this.n), ...this.b]; for (const a of this.all) a.o = a.p.clone(); this.bq = bike.q.clone(); this.bp = bike.p.clone(); this.rest = false; this.acc = 0;
  }
  update(dt) { this.acc = Math.min(this.acc + dt, 0.05); while (this.acc > 1 / 180) { this.step(1 / 180); this.acc -= 1 / 180; } this.frame(); }
  step(h) {
    this.t += h; let e = 0; const near = this.near(this.n.hips.p.z);
    for (const a of this.all) { a.v.y -= 9.81 * h; a.v.multiplyScalar(1 - 0.10 * h); a.o.copy(a.p); a.p.addScaledVector(a.v, h); }
    for (let k = 0; k < 7; k++) {
      for (const S of [this.links, this.bl]) for (const [a, b, d] of S) { t1.copy(b.p).sub(a.p); const l = t1.length() || 1e-4, f = (l - d) / l / (1 / a.m + 1 / b.m); a.p.addScaledVector(t1, f / a.m); b.p.addScaledVector(t1, -f / b.m); }
      for (const [a, b, d] of this.lims) { t1.copy(b.p).sub(a.p); const l = t1.length() || 1e-4; if (l < d) { const f = (l - d) / l * 0.5; a.p.addScaledVector(t1, f); b.p.addScaledVector(t1, -f); } }
      if (k > 3) for (const a of this.all) { const y = this.height(a.p.x, a.p.z) + a.r; if (a.p.y < y) { const n = this.T.normal(a.p.x, a.p.z, t2), dn = Math.min(0.25, (y - a.p.y) * n.y); a.p.addScaledVector(n, dn); a.hit = n.clone(); } }
    }
    for (const a of this.all) {
      const v0 = a.v.clone(); a.v.copy(a.p).sub(a.o).multiplyScalar(1 / h); if (a.v.lengthSq() > 900) a.v.setLength(30);
      if (a.hit) { const n = a.hit, vn = a.v.dot(n), in0 = -v0.dot(n); t1.copy(a.v).addScaledVector(n, -vn); const tl = t1.length(), fr = Math.max(0, tl - Math.max(0.3, in0) * 0.36 - 9.81 * 0.46 * h * 1.2); if (tl > 0) t1.multiplyScalar(fr / tl); a.v.copy(t1).addScaledVector(n, Math.min(Math.max(vn, 0), Math.max(0, in0) * 0.30)); if (in0 > 2.2) this.hits.push([in0, a.p.clone()]); a.hit = null; }
      for (const c of near) { const dx = a.p.x - c[0], dz = a.p.z - c[1], R = c[2] + a.r, q = dx * dx + dz * dz; if (q < R * R && a.p.y < c[4] && a.p.y > c[3]) { const l = Math.sqrt(q) || 0.01; a.p.x = c[0] + dx / l * R; a.p.z = c[1] + dz / l * R; const vn = (a.v.x * dx + a.v.z * dz) / l; if (vn < 0) { a.v.x -= dx / l * vn * 1.2; a.v.z -= dz / l * vn * 1.2; if (vn < -2.5) this.hits.push([-vn, a.p.clone()]); } } }
    }
  }
  frame() { // rebuild the bike's frame from its particles
    const [f, r, bl, br, s, bb] = this.b.map(q => q.p), z = r.clone().sub(f).normalize(), x = br.clone().sub(bl); x.addScaledVector(z, -x.dot(z)).normalize(); const y = z.clone().cross(x); this.bq.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); const c = V(), c0 = V(); BP.forEach((q, i) => { c.add(this.b[i].p); c0.add(q); }); c.multiplyScalar(1 / 6); c0.multiplyScalar(1 / 6); c0.y -= BASE_Y; this.bp.copy(c).sub(c0.applyQuaternion(this.bq));
  }
  joints() { return Object.fromEntries(Object.entries(this.n).map(([k, a]) => [k, a.p])); }
}
