// Bike + rider as one heavy rigid body on two sprung wheels. 240 Hz fixed step.
import * as THREE from 'three';
import { clamp, lerp, smooth, deg } from './util.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), G = 9.81;
export const DT = 1 / 240, WR = 0.352;
const M = 92, I = V(14, 12, 8.5), TRAVEL = 0.28, HUB = [V(0, -0.60, -0.64), V(0, -0.60, 0.56)];
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), n1 = V(), F = V(), Tq = V(), q1 = new THREE.Quaternion();

export class Bike {
  constructor(T, def, sc) {
    this.T = T; this.def = def; this.sc = sc; this.p = V(); this.v = V(); this.q = new THREE.Quaternion(); this.w = V(); // w is body-frame angular velocity
    this.fw = V(); this.up = V(); this.rt = V(); this.x = [0, 0]; this.xv = [0, 0]; this.contact = [false, false]; this.cn = [V(0, 1, 0), V(0, 1, 0)]; this.cp = [V(), V()]; this.slip = [0, 0]; this.load = [0, 0]; this.spin = [0, 0]; this.steer = 0; this.lean = 0; this.pre = 0; this.crank = 0; this.events = []; this.spawn(4);
  }
  spawn(s, v = null) {
    const T = this.T, a = T.heading(s), g = (T.profile(s + 0.6) - T.profile(s - 0.6)) / 1.2; this.s = s;
    const f = V(Math.sin(a), g, -Math.cos(a)).normalize(), r = V(Math.cos(a), 0, Math.sin(a)), u = r.clone().cross(f); this.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, f.clone().negate()));
    this.p.set(T.cx(s), T.profile(s) + 0.03, -s).addScaledVector(u, 0.60 + WR + TRAVEL * 0 - 0.075); this.v.copy(f).multiplyScalar(v ?? this.def.speed0); this.w.set(0, 0, 0); this.x = [0.07, 0.07]; this.xv = [0, 0]; this.contact = [true, true];
    this.air = false; this.airT = 0; this.gndT = 1; this.rot = V(); this.steer = 0; this.pre = 0; this.popT = 9; this.switch = false; this.acc = V(); this.busy = 0; this.revert = 0; this.dead = false; this.latA = 0; this.brakeV = 0; this.pedalV = 0; this.ctl = V(); this.lipJ = null; this.man = 0; this.manA = 0; this.manV = 0; this.manReq = false; this.axes(); this.hist = 0; this.pumpW = 0;
  }
  axes() { this.rt.set(1, 0, 0).applyQuaternion(this.q); this.up.set(0, 1, 0).applyQuaternion(this.q); this.fw.set(0, 0, -1).applyQuaternion(this.q); }
  height(x, z) { let h = this.T.height(x, z); const s = -z; for (const b of this.T.blocks) if (s > b.s0 && s < b.s1 && x > b.x0 && x < b.x1) h = Math.max(h, b.top); return h; }
  normalAt(x, z, out) { const e = 0.10; const hx = this.height(x + e, z) - this.height(x - e, z), h0 = this.height(x, z), a = this.height(x, z + e) - h0, b = h0 - this.height(x, z - e), hz = 2 * (Math.abs(a) < Math.abs(b) ? a : b); return out.set(-hx, 2 * e, -hz).normalize(); }
  // in: {w,s,a,d,space,q,e} booleans (or analogue 0..1)
  step(inp) {
    const T = this.T, dt = DT, p = this.p, v = this.v, q = this.q; this.axes(); const { fw, up, rt } = this; const s = this.s = -p.z;
    F.set(0, -M * G, 0); Tq.set(0, 0, 0); const wasAir = this.air, spd = v.length(); const sgn = this.switch ? -1 : 1;
    const manual = this.man > 0; if (manual) inp = { ...inp, manW: inp.w, manS: inp.s, w: 0, s: 0 };
    const steerIn = ((inp.d || 0) - (inp.a || 0)) * (manual ? 0.7 : 1); let any = false; const grounded = this.contact[0] || this.contact[1];
    // ---- wheels
    for (let i = 0; i < 2; i++) {
      const h = t1.copy(HUB[i]).applyQuaternion(q).add(p); // hub with the suspension fully extended
      let best = -1, bx = 0, bz = 0; // deepest penetration along the lower arc
      for (let k = -2; k <= 2; k++) { const a = k * 0.38, sx = -up.x * Math.cos(a) + fw.x * Math.sin(a), sy = -up.y * Math.cos(a) + fw.y * Math.sin(a), sz = -up.z * Math.cos(a) + fw.z * Math.sin(a), X = h.x + sx * WR, Yy = h.y + sy * WR, Z = h.z + sz * WR, pen = (this.height(X, Z) - Yy); const e = pen * Math.max(0.25, Math.cos(a)); if (e > best && pen > 0) { best = e; bx = X; bz = Z; } }
      const jl = best > 0 && v.y > -1.5 && T.jumps.find(j => -bz > j.lip + 0.02 && -bz < j.lip + 1.4); if (jl || (i === 0 && manual && this.manA > 0.12)) best = -1;
      if (best <= 0) { this.contact[i] = false; this.xv[i] = 0; this.x[i] += (0 - this.x[i]) * Math.min(1, dt * 16); this.load[i] = 0; this.slip[i] = 0; continue; }
      const n = this.normalAt(bx, bz, this.cn[i]); const c = Math.max(0.35, n.dot(up)); let x = best * n.y / c; any = true;
      const xv = (x - this.x[i]) / dt; const first = !this.contact[i]; this.contact[i] = true; const vv = first ? Math.max(0, -this.pointVel(t2.set(bx, h.y - WR, bz), t3).dot(n)) : clamp(xv, -6, 12);
      this.x[i] = x; this.xv[i] = vv;
      let f = 6200 * x + 26000 * x * x + (vv > 0 ? 1250 : 950) * vv * (0.35 + 0.65 * Math.min(1, x / 0.08)); if (x > TRAVEL) { f += (x - TRAVEL) * 90000; } f = clamp(f, 0, 14000); this.load[i] = f;
      const P = this.cp[i].set(bx, this.height(bx, bz), bz), r = t2.copy(P).sub(p); const pv = this.pointVel(P, t3);
      // tyre frame
      const st = i === 0 ? this.steer : 0, dir = t4.copy(fw).applyAxisAngle(up, -st).projectOnPlane(n).normalize(), lat = n1.copy(dir).cross(n); const vl = pv.dot(lat), vf = pv.dot(dir);
      const mu = this.def.surface === 'hard' ? 0.98 : 0.92, max = mu * f; let fx = 0;
      if (inp.w && i === 1 && !this.switch && vf < 12.5) fx += Math.min(330, 1500 / Math.max(1.5, vf));
      const br = inp.s ? 1 : 0; if (br) fx -= Math.sign(vf) * Math.min(Math.abs(vf) * 900, f * (i ? (Math.abs(steerIn) > 0.5 ? 0.5 : 0.62) : 0.55) + 40);
      let grip = max * (br && i === 1 && Math.abs(steerIn) > 0.5 ? 0.50 : 1); let fy = clamp(-vl * 1500, -grip, grip); const tot = Math.hypot(fx, fy); if (tot > max) { fx *= max / tot; fy *= max / tot; } this.slip[i] = Math.abs(vl) + (br ? 1.6 : 0) * Math.min(1, spd / 6);
      const W = t3.set(0, 0, 0).addScaledVector(n, f).addScaledVector(dir, fx).addScaledVector(lat, fy); F.add(W);
      // drive the moment only from the normal force and a softened share of traction, the rider's body absorbs the rest
      const mv = W.set(0, 0, 0).addScaledVector(n, f).addScaledVector(dir, fx * 0.25); Tq.add(r.cross(mv)); this.spin[i] += vf / WR * dt;
      if (i === 0) this.vfF = vf; 
    }
    for (let i = 0; i < 2; i++) if (!this.contact[i]) this.spin[i] += (this.sf || 0) / WR * dt; this.sf = v.dot(fw);
    Tq.applyQuaternion(q1.copy(q).invert()); Tq.z = 0; // to body frame; the rider does the balancing
    // ---- aero, wind
    F.addScaledVector(v, -(any ? 0.30 : 0.06) * spd);
    const w = this.w; const gnd = any; if (gnd) { this.gndT += dt; } else this.gndT = 0;
    if (gnd) {
      this.air = false; const n = t1.set(0, 0, 0); for (let i = 0; i < 2; i++) if (this.contact[i]) n.add(this.cn[i]); n.normalize();
      const vn = v.dot(n); if (this.gndT < 0.45 && vn > 0.5 && this.popT > 0.2 && !(this.lj)) v.addScaledVector(n, -(vn - 0.5) * Math.min(1, dt * 25));
      // --- steering: yaw-rate target from input, path curvature and centring
      const k0 = T.at(T.K, s + spd * 0.12), h = T.heading(s + spd * 0.10), c = T.cx(s), off = p.x - c, w2 = T.at(T.half, clamp(s, 0, T.length - 1)), hd = Math.atan2(v.x, -v.z), jn = T.nextJump(s), lipD = jn ? jn.lip - s : 99, run = lipD < 26 && lipD > -1;
      const helpK = Math.abs(steerIn) > 0.1 ? 0.45 : 0.85, ctr = Math.abs(steerIn) > 0.1 ? 0.15 : 1; let want = steerIn * clamp(20 / Math.max(5, spd), 0.9, 1.9) * (run && lipD < 5 ? 0.5 : 1);
      let he = hd - h; he = Math.atan2(Math.sin(he), Math.cos(he)); const desired = clamp(-off * (run ? 0.16 : 0.10), -0.35, 0.35); want += k0 * spd * helpK + clamp(desired - he, -0.6, 0.6) * (run ? 3.4 : 2.3) * ctr;
      if (Math.abs(off) > w2 * 0.8) want += -Math.sign(off) * (Math.abs(off) - w2 * 0.8) * 1.1;
      if (spd < 1.2) want *= spd / 1.2; this.wantYaw = want;
      const drift = inp.s && Math.abs(steerIn) > 0.5 && this.contact[1]; const yr = -w.y; const heading = Math.atan2(fw.x, -fw.z) + (this.switch ? Math.PI : 0); let sl = Math.atan2(Math.sin(heading - hd), Math.cos(heading - hd)); // body vs travel direction
      const tgtSlip = drift ? steerIn * 0.45 : 0; const yawAcc = (want - yr) * 15 + (tgtSlip - sl) * 32; Tq.y += -clamp(yawAcc, -40, 40) * I.y;
      // velocity follows the wanted turn through the tyres
      const lf = t2.set(-v.z, 0, v.x).normalize(), ay = want * spd, maxA = (drift ? 0.75 : 1.0) * (this.load[0] + this.load[1]) * 1.0; F.addScaledVector(lf, clamp(ay * M * 0.9, -maxA, maxA));
      this.steer = lerp(this.steer, clamp(want * 0.14 + (drift ? -steerIn * 0.35 : 0), -0.5, 0.5) * sgn, 1 - Math.exp(-dt * 11));
      this.latA = lerp(this.latA, ay, 1 - Math.exp(-dt * 9));
      // roll: balance gravity against cornering, partly following the surface
      const eff = t2.copy(lf).multiplyScalar(clamp(this.latA, -11, 11) * 0.85).add(t3.set(0, G, 0)).normalize().lerp(n, 0.25).normalize(); const rollE = Math.asin(clamp(eff.dot(rt), -1, 1)); Tq.z += -(rollE * 1000 + (w.z * 1) * 130) ; this.lean = rollE;
      // pitch: rider keeps the bike parallel to the ground, moves with preload
      const nb = t3.copy(n).applyQuaternion(q1.copy(q).invert()), pe = Math.atan2(nb.z, nb.y); if (this.contact[0] !== this.contact[1]) { Tq.x += clamp(pe * 300 - w.x * 38, -420, 420); } else Tq.x += -w.x * 34;
      const lj = this.lj = T.jumps.find(j => s > j.s0 && s < j.lip + 1.2); if (lj && s > lj.lip - 1.6) { const pt = Math.atan2(fw.y, Math.hypot(fw.x, fw.z)), tg = Math.min(lj.a, Math.max(Math.atan2(v.y, Math.hypot(v.x, v.z)), lj.a - 0.12)); Tq.x = (tg - pt) * 900 - w.x * 150; }
      // manual: front wheel up, balanced over the rear axle. It gets twitchier the longer it is held
      const clear = !jn || s < jn.s0 - 3.5; if (this.manReq) { this.manReq = false; if (!manual && clear && spd > 4 && this.gndT > 0.05 && s < T.finish - 5) { this.man = 1e-3; this.manS0 = s; this.manA = 0.02; this.manV = 2.1; this.pre = 0; } }
      if (this.man > 0) {
        this.man += dt; const m = this.man, A = this.manA, on = inp.shift && clear && s < T.finish, wob = Math.sin(m * 2.3 + this.manS0) * 0.7 + Math.sin(m * 5.1 + this.manS0 * 2) * 0.4;
        if (on) { const settle = m < 0.5 ? 1 : 0; this.manV += (settle ? (0.46 - A) * 22 - this.manV * 6 : (A - 0.50) * (5 + Math.min(6, m * 0.8)) + ((inp.manS || 0) - (inp.manW || 0)) * 3.6 + wob * Math.min(1.6, 0.5 + m * 0.12) - this.manV * 1.7) * dt; } else this.manV += (-9 - this.manV * 1.5) * dt;
        this.manA = Math.max(0, A + this.manV * dt); const pr = Math.atan2(-nb.z, nb.y); Tq.x = (this.manA - pr) * 1500 - (w.x - this.manV) * 190;
        if (this.manA > 1.02) { this.man = 0; this.crash('loop'); } else if (this.manA <= 0 && m > 0.15) { this.events.push(['manual', m]); this.man = 0; this.manV = 0; }
      }
      // pump: hold space = compress, release = pop
      // pumping: push into a downslope, go light over the rise. The ground's shape turns the legs' work into speed
      const gr = (T.profile(s + 0.35) - T.profile(s - 0.35)) / 0.7, rel = gr - (T.profile(s + 5) - T.profile(s - 5)) / 10, hot = s < T.finish && !(jn && s > jn.s0 - 1) && spd > 2;
      if (hot && rel < -0.05 && inp.space) { const f = Math.min(1, -rel * 5) * (0.4 + 0.6 * this.pre); F.addScaledVector(fw, f * 620 * smooth(21, 15, spd)); this.pumpW += f * dt; }
      else if (hot && rel > 0.05 && !inp.space && this.pumpW > 0.05) F.addScaledVector(fw, 260 * smooth(21, 15, spd));
      if (this.pumpW > 0 && (rel > 0.02 || !inp.space)) { if (this.pumpW > 0.07) this.events.push(['pump', Math.min(1, this.pumpW * 4)]); this.pumpW = 0; }
      if (inp.space) { this.pre = Math.min(1, this.pre + dt * 3.4); F.addScaledVector(n, -this.pre * 420); } else if (this.pre > 0.06 && this.popT > 0.25) this.pop(n, lipD); else this.pre = Math.max(0, this.pre - dt * 3);
      // approach speed help (never while braking)
      if (jn && lipD < 46 && lipD > 0.4 && !inp.s) { const e = Math.sqrt(Math.max(9, (jn.V + 0.3) ** 2 + 2 * G * 0.93 * (T.profile(jn.lip - 0.05) - T.profile(s)))) - spd; if (e > 0) F.addScaledVector(fw, clamp(e * 700, 0, spd > 3 ? 1250 : 420)); else if (e < -0.35) F.addScaledVector(v, clamp(e * 210, -900, 0) / Math.max(1, spd)); }
      else if (!inp.s && spd > 17) F.addScaledVector(v, -(spd - 17) * 60 / spd);
      if (s > T.finish) F.addScaledVector(v, -M * 2.1 / Math.max(1, spd) * Math.min(1, spd));
      this.airT = 0; if (wasAir && this.wasAirT > 0.12) this.land(n); this.takeoffN = (this.takeoffN || V()).copy(n); this.lastLip = lipD;
      w.x *= 1 - dt * 1.2; w.z *= 1 - dt * 2;
    } else {
      if (!wasAir) { if (this.man > 0.15) this.events.push(['manual', this.man]); this.man = 0; this.manA = 0; this.air = true; this.airT = 0; this.rot.set(0, 0, 0); this.turn = 0; this.inv = 0; this.upsd = 0; this.steer0 = this.steer; this.launch = { v: v.clone(), p: p.clone(), s }; this.peak = p.y; w.y *= 0.25; w.z *= 0.2; w.x = clamp(w.x * 0.4, -0.5, 0.5);
        this.lipJ = T.jumps.find(j => Math.abs(s - j.lip) < 1.6) || null; if (this.lipJ) { const vh = Math.hypot(v.x, v.z), A = Math.atan2(v.y, vh), A2 = lerp(A, this.lipJ.a, 0.92), popped = this.popT < 0.4 ? this.popI : 0, sv = Math.min(popped ? Math.max(this.popV, spd) : spd, this.lipJ.V + 0.8 + Math.max(0, spd - this.lipJ.V - 0.8) * 0.2); v.x *= Math.cos(A2) * sv / vh; v.z *= Math.cos(A2) * sv / vh; v.y = Math.sin(A2) * sv + popped; this.lipV = sv; if (this.popT > 0.4 && this.pre < 0.06) v.y += this.lipJ.kind === 'drop' ? 0.2 : 0.8; }
        if (this.pre > 0.06 && this.popT > 0.25) this.pend = 0.13; }
      this.airT += dt; this.wasAirT = this.airT; this.peak = Math.max(this.peak, p.y); this.steer *= 1 - dt * 5;
      if (this.pend > 0) { this.pend -= dt; if (!inp.space) { this.pop(t1.set(0, 1, 0), 0.0, 0.75); this.pend = 0; } } else this.pre = Math.max(0, this.pre - dt * 5);
      // rotation: the rider throws and gathers. rates in rad/s about body axes
      const ramp = smooth(0.02, 0.22, this.airT), P = (inp.s || 0) - (inp.w || 0), Yw = (inp.a || 0) - (inp.d || 0), R = (inp.q || 0) - (inp.e || 0); const tuck = 1 + 0.18 * (Math.abs(P) + Math.abs(Yw) > 1 ? 0 : 1);
      const slow = (1 - 0.16 * (this.busy || 0)) * [1, 1, 0.84, 0.74][Math.abs(P) + Math.abs(Yw) + Math.abs(R)], tx = P * 6.5 * tuck * slow, ty = Yw * 7.0 * tuck * slow, tz = R * 5.6 * slow; this.ctl.set(P, Yw, R);
      const kp = P ? 7.5 : 5.5, ky = Yw ? 7.5 : 5.5, kr = R ? 7 : 5; let ax = (tx - w.x) * kp, ay = (ty - w.y) * ky, az = (tz - w.z) * kr;
      // no input: settle toward the flight path when nearly aligned, so landings can be stomped but not automated
      const eta = this.eta = this.timeToGround(); 
      if (!P || !Yw || !R) { const vh = Math.hypot(v.x, v.z), ls = this.landSlope(eta), tgtUp = t1.set(0, 1, 0); const fd = t2.set(v.x / vh, 0, v.z / vh); if (fw.dot(fd) < 0) fd.negate(); 
        // desired frame at touchdown
        const slope = lerp(clamp(v.y / Math.max(1, vh), -1.2, 0.9) * 0.9, ls, smooth(1.0, 0.3, eta)) * Math.sign(t2.x * v.x + t2.z * v.z || 1), f2 = t3.set(fd.x, slope, fd.z).normalize(), r2 = t4.copy(f2).cross(tgtUp).normalize(), u2 = tgtUp.copy(r2).cross(f2);
        const cu = u2.dot(up); if (cu > 0.2 && fw.dot(f2) > 0.25) { const k = smooth(0.2, 0.72, cu) * smooth(0.25, 0.7, fw.dot(f2)); const ex = Math.asin(clamp(f2.dot(up), -1, 1)), ey = -Math.asin(clamp(f2.dot(rt), -1, 1)), ez = -Math.asin(clamp(u2.dot(rt), -1, 1)); const g = k * 14; const cp = 1; if (!P) ax += ex * g * cp; if (!Yw) ay += ey * g; if (!R) az += ez * g; } }
      w.x += ax * ramp * dt; w.y += ay * ramp * dt; w.z += az * ramp * dt; this.rot.x += w.x * dt; this.rot.y += w.y * dt; this.rot.z += w.z * dt; this.turn += w.length() * dt; if (up.y < 0.2) this.upsd = 1; else if (this.upsd && up.y > 0.42) { this.upsd = 0; this.inv++; }
      // tiny drift control keeps you over the track
      const lf = t2.set(-v.z, 0, v.x).normalize(), off = p.x - T.cx(s), jn2 = T.jumps.find(j => s > j.lip - 1 && s < j.out); if (jn2) { const te = clamp(eta, 0.25, 2.5), ex = p.x + v.x * te - T.cx(s - v.z * te); F.addScaledVector(lf, clamp(-ex * 2 / (te * te), -2.2, 2.2) * M * 0.5); }
      if (this.def.gusts) { const g = Math.sin(this.airT * 2.1 + s * 0.05) * 0.55; F.addScaledVector(lf, g * M * 0.6); }
      if (p.y - 0.42 < this.height(p.x, p.z)) this.crash('body');
    }
    this.popT += dt;
    // ---- integrate
    this.acc.copy(F).multiplyScalar(1 / M); v.addScaledVector(F, dt / M); p.addScaledVector(v, dt);
    if (gnd) { w.x += Tq.x / I.x * dt; w.y += Tq.y / I.y * dt; w.z += Tq.z / I.z * dt; }
    const wl = w.length(); if (wl > 1e-6) { q1.setFromAxisAngle(t1.copy(w).multiplyScalar(1 / wl), wl * dt); q.multiply(q1).normalize(); }
    // ---- failure checks
    this.axes(); if (gnd && this.gndT > 0.05) { const n = this.cn[this.contact[1] ? 1 : 0]; if (this.up.dot(n) < 0.50 && !(this.lj && s > this.lj.lip - 2)) this.crash('tip'); if (p.y - 0.30 < this.height(p.x, p.z)) this.crash('body'); }
    const sp = v.length(); if (sp > 2.5) for (const c of this.sc.near(p.z)) { const dx = p.x - c[0], dz = p.z - c[1], rr = c[2] + 0.26; if (dx * dx + dz * dz < rr * rr && p.y - 0.55 < c[4] && p.y + 0.6 > c[3]) { this.crash('hit', V(dx, 0, dz).normalize()); break; } }
    for (const b of T.blocks) if (-p.z > b.s0 - 0.5 && -p.z < b.s1 && p.x > b.x0 && p.x < b.x1 && p.y - 0.55 < b.top && p.y + 1 > b.top - 3) this.crash('hit', V(0, 0, 1));
    if (p.y < T.height(p.x, p.z) - 1.5 || (this.def.sea && p.y < 0.4) || Math.abs(p.x - T.cx(this.s)) > 60) this.crash('fall');
  }
  pointVel(P, out) { const r = t4.copy(P).sub(this.p); out.copy(this.w).applyQuaternion(this.q).cross(r).add(this.v); return out; }
  pop(n, lipD, k = 1) { const time = Math.max(1, this.v.length()), tl = Math.abs(lipD) / time, good = 1 - smooth(0.11, 0.42, tl), hop = tl > 1.1 ? 0.85 : 0, imp = (0.8 + 2.5 * Math.max(good, hop)) * (0.3 + 0.7 * this.pre) * k; this.popV = this.v.length(); this.popI = imp * 0.72; this.v.addScaledVector(n, imp); this.popQ = lipD < 12 ? good * this.pre : 0; this.pre = 0; this.popT = 0; this.events.push(['pop', imp / 2, this.popQ]); if (this.contact[0] && this.contact[1]) this.w.x += 0.7; }
  timeToGround() { const p = this.p, v = this.v; let t = 0; for (let i = 0; i < 40; i++) { t += 0.08; const y = p.y + v.y * t - G / 2 * t * t; if (y - 0.88 < this.T.height(p.x + v.x * t, p.z + v.z * t)) return t; } return t; }
  landSlope(t) { const x = this.p.x + this.v.x * t, z = this.p.z + this.v.z * t, vh = Math.hypot(this.v.x, this.v.z), dx = this.v.x / vh, dz = this.v.z / vh; return clamp((this.T.height(x + dx * 0.7, z + dz * 0.7) - this.T.height(x - dx * 0.7, z - dz * 0.7)) / 1.4, -1.1, 0.4); }
  land(n) {
    const v = this.v, imp = Math.max(0, -v.dot(n)), vt = t2.copy(v).projectOnPlane(n), f = t3.copy(this.fw).projectOnPlane(n).normalize(), yaw = Math.abs(Math.atan2(t4.copy(f).cross(vt).dot(n), f.dot(vt))) / deg, roll = Math.abs(Math.asin(clamp(this.rt.dot(n), -1, 1))) / deg, pitch = Math.asin(clamp(this.fw.dot(n), -1, 1)) / deg, upd = this.up.dot(n);
    const fak = yaw > 90, ye = fak ? 180 - yaw : yaw; const r = { imp, yaw: ye, roll, pitch, fakie: fak, air: this.wasAirT, turn: this.turn, inv: this.inv + this.upsd, rot: this.rot.clone(), s: this.s }; this.landing = r;
    let why = null; if (upd < 0.62) why = 'over'; else if (ye > 48) why = 'side'; else if (roll > 38) why = 'roll'; else if (pitch < -40) why = 'nose'; else if (pitch > 50) why = 'loop'; else if (imp > 11.5) why = 'hard'; r.crash = why; this.events.push(['land', r]); if (why) { this.crash(why); return; }
    // absorb: legs soak a share of the hit; crooked landings scrub speed
    v.addScaledVector(n, imp * 0.45); v.addScaledVector(vt, -clamp((ye - 6) / 90, 0, 0.4)); this.w.x *= 0.25; this.w.y *= 0.2; this.w.z *= 0.3; if (fak) this.flip180();
    this.hitN = imp;
  }
  // fakie landing: hop the bike round so the next jump is ridden forwards
  flip180() { this.revert = 1; this.events.push(['revert']); this.q.multiply(q1.setFromAxisAngle(t1.set(0, 1, 0), Math.PI)); this.axes(); }
  crash(why, n) { if (this.dead) return; this.dead = true; this.events.push(['crash', why, n]); }
}
