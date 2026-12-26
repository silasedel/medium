// Game flow: menu, loading, the ride itself, cameras, scoring and the frame loop.
import * as THREE from 'three';
import { clamp, lerp, smooth, damp, deg, noise, progress, purge } from './util.js';
import { LEVELS } from './levels.js';
import { Track } from './track.js';
import { Render, patchChunks } from './render.js';
import { terrainMaterial, buildTerrain, buildBackdrop, buildSea } from './terrain.js';
import { Scenery } from './scenery.js';
import { Bike, DT } from './physics.js';
import { Rider, newPose, BASE_Y } from './rider.js';
import { Tricks, TRICKS } from './tricks.js';
import { Ragdoll } from './ragdoll.js';
import { Fx, LensDrops } from './fx.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('dropline-medium.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('dropline-medium.' + k, JSON.stringify(v)); } catch (e) { } } };
{ const base = THREE.Material.prototype.customProgramCacheKey; THREE.Material.prototype.customProgramCacheKey = function () { return base.call(this) + '|' + (globalThis.__lv || ''); }; }

try { localStorage.removeItem('dropline.best'); } catch (e) { }

export class Game {
  constructor(canvas) {
    this.R = new Render(canvas); this.snd = new Sound(); this.keys = new Set(); this.state = 'menu'; this.third = store.get('third', false); this.best = store.get('best2', {}); this.hud = new Hud(this); this.tm = 0; this.auto = true; this.orbit = { x: 0, y: 0, on: false, t: 0 }; this.input();
    const rs = () => { this.R.resize(innerWidth, innerHeight, devicePixelRatio || 1); if (this.state === 'paused' || this.state === 'menu') this.draw && this.track && this.draw(0); }; addEventListener('resize', rs); rs(); this.last = 0; const loop = t => { requestAnimationFrame(loop); if (this.auto) this.frame(t); }; requestAnimationFrame(loop);
  }
  input() {
    addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) || this.state === 'ride') if (e.code.length !== 3 || !/^F\d/.test(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); this.press(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); if (this.state === 'ride' && !this.test) this.pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'ride' && !this.test) this.pause(); });
    const c = this.R.r.domElement; c.addEventListener('pointerdown', e => { this.orbit.on = true; c.setPointerCapture(e.pointerId); }); c.addEventListener('pointerup', () => { this.orbit.on = false; }); c.addEventListener('pointermove', e => { if (!this.orbit.on) return; this.orbit.x = clamp(this.orbit.x - e.movementX * 0.005, -3.2, 3.2); this.orbit.y = clamp(this.orbit.y - e.movementY * 0.004, -0.9, 0.9); this.orbit.t = 1.2; });
  }
  setThird(t) { this.third = t; store.set('third', t); this.cut = 1; this.cam3 = null; this.hud.cam(t); if (this.state === 'paused' && this.track) this.draw(0); }
  press(k) { if (this.dead && this.state === 'ride' && (k === 'KeyW' || k === 'Space')) this.up = true;
    if (this.hud.key(k)) return; if (this.state !== 'ride') return;
    if (k === 'Escape') this.pause(); else if (k === 'KeyC') this.setThird(!this.third); else if (k === 'KeyR') this.restart(); else if (k.startsWith('Shift') && !this.bike.air && !this.dead && !this.done) this.bike.manReq = true;
  }
  // ------------------------------------------------------------ level setup
  async play(i) {
    if (this.busy) return; this.busy = true; this.snd.start(); this.state = 'load'; const def = LEVELS[i]; this.li = i; progress.done = progress.total = 0; this.hud.loading(def, () => progress.total ? progress.done / progress.total : 0);
    try {
      if (this.key !== def.key) await this.build(def); this.hud.show('ride'); this.restart(); this.state = 'ride'; this.last = 0;
    } catch (e) { console.error(e); this.hud.show('menu'); this.hud.fail(); this.state = 'menu'; } this.busy = false;
  }
  async build(def) {
    const R = this.R; R.haze = 0; this.gale = 0; this.snd.quiet(); if (this.scene) { this.scene.remove(this.rider.root); this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(q => q.dispose()); if (o.customDepthMaterial) o.customDepthMaterial.dispose(); if (o.shadow) o.shadow.dispose(); }); this.rider.relevel(); this.track = null; purge(R.r, k => /glove|rider/.test(k)); }
    globalThis.__lv = def.key; patchChunks(def); const T = new Track(def), sc = new THREE.Scene(); this.key = null;
    const [, mat, rider] = await Promise.all([R.setupLevel(def, sc), terrainMaterial(R, def), this.rider || new Rider().load()]); this.rider = rider; await 0; sc.add(buildTerrain(T, def, mat)); const S = new Scenery(T, def, R); sc.add(await S.build()); sc.add(buildBackdrop(T, def, mat)); if (def.sea) { this.sea = buildSea(def, R); sc.add(this.sea); } else this.sea = null;
    // everything so far stands still: work out its matrices once and leave it out of the per-frame walk
    sc.updateMatrixWorld(true); const still = o => { if (o.userData.live) return true; let any = o.isLight || !o.isMesh && !o.children.length; o.children.forEach(c => { if (still(c)) any = true; }); if (!any && !o.isInstancedMesh && o !== sc) o.updateMatrixWorld = () => { }; return any || o.userData.live; }; still(sc);
    sc.add(rider.root); this.scene = sc; this.track = T; this.S = S; this.def = def; this.fx = new Fx(sc, def, R); this.drops = def.wet ? this.drops || new LensDrops() : null; this.bike = new Bike(T, def, S); this.rag = new Ragdoll(); this.key = def.key;
    // compile everything and touch every texture before the ride starts
    this.restart(); for (const s of [0, 0.3, 0.6, 0.92]) { this.bike.spawn(T.finish * s + 4); if (s < 0.1) S.sets.forEach(q => q.warm && q.warm()); this.snap(); this.pp.copy(this.bike.p); this.pq.copy(this.bike.q); this.cut = 1; this.draw(0.016); await new Promise(r => setTimeout(r)); } S.sets.forEach(q => q.reset(this)); this.R.r.getContext().finish();
  }
  restart() {
    this.bike.spawn(4); this.bike.events.length = 0; this.tr = new Tricks(); this.score = 0; this.chain = 0; this.bestTrick = null; this.crashes = 0; this.landed = 0; this.dead = 0; this.fadeOut = 0; this.time = 0; this.done = 0; this.fade = 1; this.acc = 0; this.cut = 1; this.snap(); this.hud.score(0, true); this.hud.clear(); this.crank = 0; this.slow = 1; this.smT = 0; this.pend = []; this.fk = 0; this.gale = 0; this.snd.quiet(); this.S.sets.forEach(q => q.reset(this)); this.kick = 0; this.cheer = 0; this.shave = null; this.shaveT = -9; this.shaveN = 0; this.cardT = -9; this.passed = false; this.lz = null;
  }
  snap() { const b = this.bike; this.pp = b.p.clone(); this.pq = b.q.clone(); this.vis = { x: [0.07, 0.07], spin: [0, 0], p: b.p.clone(), q: b.q.clone() }; this.cq = null; this.cam3 = null; this.dir3 = null; this.shY = 0; this.shV = 0; this.shP = 0; this.shPV = 0; this.rev = 0; this.revS = 1; this.airW = 0; this.crouch = 0; this.steerV = 0; this.latV = 0; this.legs = 0; this.legsV = 0; }
  respawn() { const T = this.track, b = this.bike; let s = b.s; if (this.rag) s = Math.max(s, -this.rag.n.hips.p.z - 4); const j = T.jumps.find(j => s > j.s0 - 6 && s < j.out + 2); if (j) s = j.out + 2; const d = T.decks.find(d => d.fall && d.front > 0 && s > d.a - 6 && s < d.b + 3); if (d) s = d.b + 4; this.pend = []; s = Math.min(s, T.finish - 6); b.spawn(s, 10); b.events.length = 0; this.dead = 0; this.lz = null; this.tr.reset(); this.snap(); this.cut = 1; this.fade = 1; }
  // set-piece rewards: shown at once on the ground, added to the landing card in the air
  bonus(name, pts) { if (this.dead || this.done) return; if (this.bike.air) { this.pend.push({ name, pts }); return; } this.score += pts; this.cardT = this.time; this.hud.landed({ list: [{ name, pts }], mix: 1, clean: 1, chain: 1, word: '', combo: null, total: pts }); this.hud.score(this.score); }
  slowmo(t, k) { this.smT = t; this.smK = k; }
  pause() { if (this.state !== 'ride') return; this.state = 'paused'; this.keys.clear(); this.hud.show('pause'); if (this.snd.x) this.snd.x.suspend(); }
  resume() { this.state = 'ride'; this.last = 0; this.hud.show('ride'); if (this.snd.x) this.snd.x.resume(); }
  menu() { this.state = 'menu'; this.hud.show('menu'); if (this.snd.x) { this.snd.x.resume(); this.snd.frame({ speed: 0, load: 0, slip: 0, brake: 0, rot: 0, live: 0, amb: this.def?.amb, dt: 0 }); } }
  // ------------------------------------------------------------ frame
  frame(t) {
    const dt = this.last ? Math.min(0.05, (t - this.last) / 1000) : 1 / 60, raw = t - this.last; this.last = t; if (this.state !== 'ride' && this.state !== 'finish') return; this.step(dt); this.draw(dt); this.pace(raw);
  }
  // keep the frame rate up by trading resolution, never the other way round mid-air
  pace(ms) { return; if (!(ms > 0 && ms < 250) || this.test) return; const p = this.pc ||= { n: 0, s: 0, t: 0 }; p.t++; if (p.t < 40) return; p.n++; p.s += ms; if (p.n >= 45) { const a = p.s / p.n; p.n = p.s = 0; const S = this.R.scale; p.top ||= S; if (a > 19 && !this.bike.air) { this.R.setScale(S * clamp(17 / a, 0.72, 0.94)); p.t = 0; p.g = 0; p.cap = S * 0.97; } else if (a < 17.4 && S < p.top * 0.99 && ++p.g > (p.cap && S * 1.06 > p.cap ? 24 : 6) && !this.bike.air) { this.R.setScale(Math.min(p.top, S * 1.06)); p.g = 0; p.t = 0; } } }
  step(dt) {
    const b = this.bike, K = this.keys, T = this.track; this.smT -= dt; this.slow = this.smT > 0 && !this.dead ? damp(this.slow, this.smK, 14, dt) : damp(this.slow, 1, 5, dt); dt *= this.slow; this.tm += dt; this.time += dt; this.fade = Math.max(0, this.fade - dt * 2.6);
    const inp = this.inp = { w: K.has('KeyW') || K.has('ArrowUp') ? 1 : 0, s: K.has('KeyS') || K.has('ArrowDown') ? 1 : 0, a: K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0, d: K.has('KeyD') || K.has('ArrowRight') ? 1 : 0, q: K.has('KeyQ') ? 1 : 0, e: K.has('KeyE') ? 1 : 0, space: K.has('Space'), shift: K.has('ShiftLeft') || K.has('ShiftRight') };
    if (this.done) { inp.w = inp.a = inp.d = inp.space = 0; }
    if (!this.dead) {
      b.busy = this.tr.update(dt, K, b.air && !this.done, b.airT); this.acc = Math.min(this.acc + dt, 0.06); while (this.acc >= DT && !this.dead) { this.pp.copy(b.p); this.pq.copy(b.q); b.step(inp); this.acc -= DT; this.events(); }
      if (!b.air && this.wasAir === false) this.tr.settle(); this.wasAir = b.air; if (!this.dead) this.close();
      if (!this.passed && this.score > (this.best[this.def.id] || 1e12)) { this.passed = true; this.snd.shot(this.snd.b.cheer, 0.55, 1.04); }
    } else { this.dead += dt; this.rag.update(dt); for (const h of this.rag.hits) { this.snd.hit(h[0]); if (h[0] > 2.5 && this.dead - (this.lb || -1) > 0.16) { this.lb = this.dead; this.fx.burst(h[1], V(), Math.min(5, h[0] * 0.5)); } this.kick += Math.min(1, h[0] * 0.05); } this.rag.hits.length = 0; if (this.up && this.dead > 0.8 && this.dead < 2.5) this.dead = 2.5; this.up = false; if (this.dead > 2.5) this.fadeOut = Math.min(1, (this.fadeOut || 0) + dt * 4); if (this.dead > 2.8) { this.fadeOut = 0; this.respawn(); } }
    for (const q of this.S.sets) q.step(dt, this); if (b.events.length) this.events();
    if (!this.done && b.s > T.finish && !this.dead) { this.done = this.time; this.cheer = 1; this.snd.shot(this.snd.b.cheer, 0.8); const old = this.best[this.def.id] || 0; this.isBest = this.score > old; this.oldBest = old; if (this.isBest) { this.best[this.def.id] = this.score; store.set('best2', this.best); } }
    if (this.done && this.state === 'ride' && this.time - this.done > 2.4) { this.state = 'finish'; this.hud.finish({ def: this.def, score: this.score, best: this.best[this.def.id] || 0, isBest: this.isBest, trick: this.bestTrick, crashes: this.crashes, landed: this.landed, next: this.li < 2 }); }
  }
  events() {
    const b = this.bike; for (const e of b.events) {
      if (e[0] === 'pop') { const q = e[2] || 0; this.snd.shot(this.snd.thump, 0.35 + e[1] * 0.35, 1.45 - q * 0.45); this.legsV += e[1] * 2.6; this.shV += 0.25 + e[1] * 0.55; this.shPV += e[1] * 0.45; this.fk += e[1] * 1.6; if (q > 0.5) { this.snd.whoosh(0.2 + q * 0.4, 1.25 - q * 0.35); this.kick = Math.max(this.kick, 0.12); } }
      else if (e[0] === 'pump') { const k = e[1]; this.snd.shot(this.snd.thump, 0.14 + k * 0.24, 0.85 + k * 0.15); this.snd.whoosh(0.05 + k * 0.13, 1.5); this.shV -= 0.35 + k * 0.5; this.fk += 0.5 + k * 1.1; }
      else if (e[0] === 'manual') { const t = e[1]; this.shV -= 0.5; this.snd.shot(this.snd.thump, 0.25, 1.2); if (t > 0.9) { this.chain++; const cm = 1 + Math.min(1.5, (this.chain - 1) * 0.15), pts = Math.round(170 * Math.pow(t, 1.45) / 10) * 10, res = { list: [{ name: t > 6 ? 'Endless Manual' : t > 3 ? 'Long Manual' : 'Manual', pts }], mix: 1, clean: 1, word: '', combo: null, chain: cm, total: Math.round(pts * cm / 10) * 10 }; this.score += res.total; this.hud.landed(res); this.hud.score(this.score); } }
      else if (e[0] === 'revert') { this.rev = Math.PI; this.revS = b.rot.y > 0 ? 1 : -1; for (const q of [this.pq, this.cq]) if (q) q.multiply(Q().setFromAxisAngle(Y, Math.PI)); }
      else if (e[0] === 'land') {
        const r = e[1]; const hard = this.def.surface === 'hard', dk = this.track.deckAt[clamp(Math.round(b.s / 0.25), 0, this.track.n - 1)] >= 0; this.snd.land(r.imp, hard, dk); const P = b.cp[1].clone().lerp(b.cp[0], 0.5); this.fx.burst(P, b.v, clamp(r.imp, 0, 9)); this.shV -= Math.min(2.6, r.imp * 0.26); this.shPV -= Math.min(3, r.imp * 0.22); this.legsV -= Math.min(4.5, r.imp * 0.55); if (r.crash) continue;
        const u = this.tr.unfinished(); if (u >= 1) { b.crash('trick'); continue; } r.sketch = u; this.tr.settle(); const res = this.tr.score(r.rot, r, b.popQ, r.air); if (r.air > 2.8) this.pend.push({ name: `${r.air > 3.6 ? 'Monster' : 'Huge'} Air ${r.air.toFixed(1)}s`, pts: Math.round((r.air - 1.5) * 26) * 10 }); const ex = this.pend; this.pend = []; if (res.total > 0) { this.chain++; const cm = 1 + Math.min(1.5, (this.chain - 1) * 0.15); res.chain = cm; res.total = Math.round(res.total * cm / 10) * 10; this.tr.bank(res); for (const q of ex) { res.list = [...res.list, q]; res.total += q.pts; } this.score += res.total; this.landed++; if (!this.bestTrick || res.total > this.bestTrick.total) this.bestTrick = res; this.cardT = this.time; this.hud.landed(res); this.hud.score(this.score); if (res.word === 'Stomped') { const h = Math.hypot(b.v.x, b.v.z) || 1, g = res.total > 0 ? 1 + 1.3 * (b.popQ || 0) : 0; b.v.x += b.v.x / h * g; b.v.z += b.v.z / h * g; } if (res.total > 2500) this.snd.shot(this.snd.b.cheer, clamp(res.total / 16000, 0.15, 0.7), 1, 0.12); } else if (ex.length) { const total = ex.reduce((a, q) => a + q.pts, 0); this.score += total; this.cardT = this.time; this.hud.landed({ list: ex, mix: 1, clean: 1, chain: 1, word: '', combo: null, total }); this.hud.score(this.score); }
        this.tr.reset();
      }
    }
    const c = b.events.find(e => e[0] === 'crash'); b.events.length = 0; if (c) this.crash(c[1], c[2]);
  }
  // points for shaving past something solid at speed; paid only if the bike is still upright a moment later
  close() {
    const b = this.bike, z = b.p.z, z0 = this.lz; this.lz = z; const sp = b.v.length();
    if (this.shave && this.time > this.shave.t) { const q = this.shave; this.shave = null; const pts = Math.round((60 + 14 * q.sp) * (1.4 - q.gap) * Math.pow(0.85, this.shaveN++) / 10) * 10; if (pts >= 20) { this.score += pts; this.hud.score(this.score); if (this.time - this.cardT > 1.6) this.hud.landed({ list: [{ name: q.gap < 0.18 ? 'Hair\u2019s Breadth' : 'Close Call', pts }], mix: 1, clean: 1, chain: 1, word: '', combo: null, total: pts }); } }
    if (z0 === null || b.air || this.done || sp < 8 || z0 - z > 3 || this.time - this.shaveT < 1.5) return;
    for (const q of this.S.near(z)) if (q[1] < z0 && q[1] >= z && b.p.y > q[3] - 0.5 && b.p.y < q[4] + 0.6) { const gap = Math.abs(b.p.x - q[0]) - q[2] - 0.38; if (gap > -0.1 && gap < 0.75) { this.shaveT = this.time; this.shave = { t: this.time + 0.35, gap: Math.max(0, gap), sp }; this.snd.whoosh(0.34, 1.35); return; } }
  }
  crash(why, n) {
    const b = this.bike, r = this.rider; if (this.dead) return; this.dead = 0.0001; this.shave = null; this.pend = []; this.smT = 0; this.lz = null; this.lb = -1; this.crashes++; this.chain = 0; this.hud.crashed(); this.snd.crash(b.v.length()); this.pose(1 / 60); const j = r.joints(), sp = b.v.length(), push = { body: V(0, 0.9, 0), bike: V(0, 0.5, 0), tb: V(-sp * 0.16, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2.5), tk: V(-sp * 0.22, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3) };
    if (why === 'hit') { push.bike.copy(b.v).multiplyScalar(-1.25).addScaledVector(n, 2.0); push.body.set(0, 1.6, 0); } else if (why === 'nose' || why === 'body') { push.body.addScaledVector(b.fw, 1.6).y += 0.8; push.bike.addScaledVector(b.fw, -1.4); push.tb.x *= 2.1; push.tk.x *= 1.8; } else if (why === 'side') { push.body.addScaledVector(b.v, 0.06).y += 0.7; push.bike.addScaledVector(b.v, -0.18); } else { push.body.addScaledVector(b.v, 0.05); push.bike.addScaledVector(b.v, -0.1).add(V((Math.random() - 0.5) * 2, 0, 0)); }
    this.rag.start(b, j, push, this.track, z => this.S.near(z), (x, z) => b.height(x, z)); this.fx.burst(b.p.clone().setY(b.height(b.p.x, b.p.z)), b.v, Math.min(6, 2 + sp * 0.2)); this.tr.reset(); this.kick = 1;
  }
  // ------------------------------------------------------------ rider pose from the physics state
  pose(dt) {
    const b = this.bike, o = newPose(), v = this.vis, a = clamp(this.acc / DT, 0, 1); v.p.copy(this.pp).lerp(b.p, a); v.q.copy(this.pq).slerp(b.q, a); if (this.rev) { v.q.multiply(Q().setFromAxisAngle(Y, -this.revS * this.rev)); this.rev = Math.max(0, this.rev - dt * (3.5 + 6 * this.rev / Math.PI)); }
    for (let i = 0; i < 2; i++) { v.x[i] = damp(v.x[i], b.x[i], b.contact[i] ? 60 : 14, dt); v.spin[i] = b.spin[i]; }
    // legs and arms work as a second spring on top of the fork and shock
    const k = 95, c = 13; this.legsV += (-(this.legs) * k - this.legsV * c + (this.air0 ? 0 : -clamp(b.acc.dot(b.up), -20, 40) * 0.12)) * dt; this.legs = clamp(this.legs + this.legsV * dt, -0.30, 0.12); this.air0 = b.air;
    const slope = Math.asin(clamp(b.fw.y, -1, 1)), pre = b.pre, air = b.air ? 1 : 0; this.airW = damp(this.airW, air, 9, dt); this.crouch = damp(this.crouch, pre, 14, dt); this.steerV = damp(this.steerV, b.steer, 20, dt); this.latV = damp(this.latV, b.air ? 0 : clamp(b.latA || 0, -10, 10), 7, dt);
    const cr = clamp(this.crouch * 0.62 - this.legs * 2.4, 0, 1), rx = b.air ? clamp(b.w.x / 7, -1, 1) : 0, ry = b.air ? clamp(b.w.y / 7, -1, 1) : 0; o.hips.y += 0.02 - 0.20 * cr + Math.max(0, this.legs) * 0.8; o.hips.z += 0.10 * cr - slope * 0.16 * (1 - this.airW) + 0.04 * rx; o.hips.x += -this.latV * 0.007; o.tp += 0.26 * cr + slope * 0.24 * (1 - this.airW) - 0.24 * rx; o.hp += 0.12 * cr; o.tr += this.latV * 0.012; o.ty += -this.steerV * 0.7 + ry * 0.28; o.look += 0.24 * cr + 0.16 * rx;
    if (b.air) { o.hips.y -= 0.05 * Math.abs(rx) + 0.05 * Math.abs(ry); o.hips.z -= 0.03 * Math.abs(rx); }
    const ped = this.inp?.w && !b.air && !this.done && b.v.length() < 13; if (ped) this.crank += dt * clamp(b.v.length() * 0.95, 2, 9.5); else { const r = Math.PI * 2; const t = Math.round(this.crank / Math.PI) * Math.PI; this.crank = damp(this.crank, t, 9, dt); } this.ped = ped; o.crank = this.crank; if (ped) { o.hips.x += Math.sin(this.crank) * 0.022; o.hips.y += 0.05; }
    o.steer = this.steerV; const mn = this.manE = damp(this.manE || 0, b.man > 0 ? clamp(b.manA / 0.5, 0, 1.3) : 0, 12, dt); o.hips.z += 0.20 * mn; o.hips.y -= 0.03 * mn; o.tp -= 0.10 * mn; o.look -= 0.12 * mn; const jit = b.air ? 0 : clamp(b.v.length() / 16) * 0.006 * this.track.at(this.track.rough, clamp(b.s, 0, this.track.length - 1)); o.steer += jit * 3 * noise(this.tm * 21, 3); this.tr.apply(o); this.rider.fp = !this.third; this.rider.pose(v, o); this.o = o;
  }
  camera(dt) {
    const R = this.R, c = R.camera, b = this.bike, v = this.vis, T = this.track, O = this.orbit; O.t -= dt; if (!O.on && O.t < 0) { O.x = damp(O.x, 0, 4, dt); O.y = damp(O.y, 0, 4, dt); } const sp = b.v.length(), rg = b.air || this.dead ? 0 : T.at(T.rough, clamp(b.s, 0, T.length - 1)), t = this.tm;
    this.shV += (-this.shY * 260 - this.shV * 21) * dt; this.shY = clamp(this.shY + this.shV * dt, -0.12, 0.08); this.shPV += (-this.shP * 210 - this.shPV * 17) * dt; this.shP = clamp(this.shP + this.shPV * dt, -0.16, 0.12); this.kick = damp(this.kick, 0, 5, dt); this.fk = Math.min(4, damp(this.fk, 0, 4.5, dt));
    const buzz = clamp(sp / 17) * (0.35 + rg * 0.55) * (b.air ? 0 : 1), wind = Math.pow(clamp(sp / 22), 2) * 0.25, am = buzz * 0.0085 + wind * 0.004 + this.kick * 0.05 + (b.air ? 0 : (b.slip[1] || 0) * 0.002); const N = (f, k) => noise(t * f, k) * 1.4;
    if (!this.third) {
      const r = this.rider; let pos, tq; if (this.dead) { const L = r.G.Head; pos = L.clone().add(V(0, -BASE_Y, 0)).applyQuaternion(r.root.quaternion).add(r.root.position).add(V(0, 0.10, -0.20).applyQuaternion(this.cq || r.root.quaternion)); const gy = b.height(pos.x, pos.z) + 0.24; if (pos.y < gy) pos.y = gy; tq = r.root.quaternion.clone().multiply(r.headQ).multiply(Q().setFromAxisAngle(X, 0.55)); if (this.cq) this.cq.slerp(tq, 1 - Math.exp(-dt * 7)); else this.cq = tq; }
      else {
        const L = r.G.Head, off = V(L.x * 0.8, L.y + 0.075, L.z - 0.015); if (!this.hp || this.cut) this.hp = off.clone(); this.hp.lerp(off, 1 - Math.exp(-dt * 22)); pos = this.hp.clone().add(V(N(9, 1) * am * 0.5, -BASE_Y + this.shY + N(17, 5) * am * 0.8, 0)).applyQuaternion(v.q).add(v.p);
        // riding: the head stays level-ish; flying: it is bolted to the bike
        const e = new THREE.Euler().setFromQuaternion(v.q, 'YXZ'), look = clamp(-(b.wantYaw || 0) * 0.13, -0.3, 0.3); const qg = Q().setFromEuler(new THREE.Euler(e.x * 0.80 - 0.33, e.y + look, e.z * 0.62, 'YXZ')); const flip = b.air ? b.w.x : 0, spot = b.air ? (flip > 2.5 ? 0.30 * smooth(0.5, -0.6, b.up.y) + 0.10 : flip < -2.5 ? -0.10 : -0.05 - 0.27 * smooth(0.25, 0.8, b.airT) * smooth(0.35, 1.0, b.eta || 0)) : 0; this.spot = damp(this.spot || 0, spot, 6, dt); const qa = v.q.clone().multiply(Q().setFromEuler(new THREE.Euler(-0.33 + this.spot - (this.see = damp(this.see || 0, this.tr.look(), 9, dt)), clamp(b.air ? b.w.y * 0.045 : 0, -0.35, 0.35), 0, 'YXZ'))); tq = qg.slerp(qa, smooth(0, 1, this.airW)); if (!this.cq || this.cut) this.cq = tq.clone(); this.cq.slerp(tq, 1 - Math.exp(-dt * (b.air ? 24 : 17)));
      }
      c.position.copy(pos); c.quaternion.copy(this.cq).multiply(Q().setFromEuler(new THREE.Euler(this.shP + N(23, 9) * am + O.y, N(19, 13) * am * 0.7 + O.x, N(15, 21) * am * 1.3, 'YXZ'))); R.lensV = 42.5 + clamp(sp / 26) * 3.4 + this.airW * 1.2 + this.fk;
    } else {
      const foc = this.dead ? this.rag.n.hips.p.clone() : v.p.clone(); const vel = this.dead ? this.dv || b.v : b.v; if (!this.dead) this.dv = b.v.clone(); const h = Math.atan2(vel.x, -vel.z); if (this.cam3 === null || this.cut) { this.dir3 = h; this.cam3 = { p: foc.clone(), y: foc.y, d: 4.3 }; } let dh = h - this.dir3; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.dir3 += dh * (1 - Math.exp(-dt * 4.2)); const C = this.cam3; C.p.lerp(foc, 1 - Math.exp(-dt * 26)); C.y = damp(C.y, foc.y, b.air ? 7 : 11, dt); C.d = damp(C.d, 3.0 + clamp(sp / 20) * 0.7 + (b.air ? 0.7 : 0), 3, dt);
      const gr = this.dead ? 0 : clamp(b.v.y / Math.max(4, Math.hypot(b.v.x, b.v.z)), -0.9, 0.5), an = this.dir3 + O.x, el = clamp(0.30 + (this.hi = damp(this.hi || 0, b.air && !this.dead && b.airT > 0.2 && (b.eta || 0) > 0.6 ? 0.22 : 0, 2.6, dt)) - gr * 0.55 + O.y * -0.8, 0.02, 1.25), dir = V(Math.sin(an), 0, -Math.cos(an)); const pos = V(C.p.x, C.y + 0.25, C.p.z).addScaledVector(dir, -C.d * Math.cos(el)); pos.y += C.d * Math.sin(el); let g = -1e9; for (const f of [0, 0.25, 0.5]) { const px = lerp(pos.x, foc.x, f), pz = lerp(pos.z, foc.z, f); g = Math.max(g, b.height(px, pz) + 0.45 - f * 0.5); } if (pos.y < g) pos.y = g; if (!C.gy) C.gy = pos.y; C.gy = damp(C.gy, pos.y, 14, dt); pos.y = Math.max(g - 0.15, C.gy);
      for (const q of this.S.near(pos.z)) { const dx = pos.x - q[0], dz = pos.z - q[1], rr = q[2] + 0.35, d2 = dx * dx + dz * dz; if (d2 < rr * rr && pos.y < q[4]) { const l = Math.sqrt(d2) || 0.01; pos.x = q[0] + dx / l * rr; pos.z = q[1] + dz / l * rr; } }
      c.position.copy(pos).add(V(N(11, 1) * am * 0.4, N(13, 2) * am * 0.4 + this.shY * 0.3, 0)); const tgt = V(C.p.x, lerp(C.y, foc.y, 0.6) + 0.12, C.p.z).addScaledVector(dir, 1.1 * Math.cos(O.x)); c.up.set(0, 1, 0); c.lookAt(tgt); c.quaternion.multiply(Q().setFromEuler(new THREE.Euler(N(9, 7) * am * 0.25, 0, -this.latV * 0.004))); R.lensV = 34 + clamp(sp / 26) * 2.5 + this.fk * 0.7;
    }
  }
  animate(dt) { if (this.dead && this.rag.n) { this.rider.fp = !this.third; this.rider.loose(this.rag.joints(), this.rag.bp, this.rag.bq, this.vis, this.o); this.rider.root.updateMatrixWorld(true); } else this.pose(dt); this.camera(dt); }
  draw(dt) {
    const b = this.bike, R = this.R; if (!this.track) return; this.animate(dt); const c = R.camera; c.updateMatrixWorld(); const d = c.getWorldDirection(V());
    if (dt > 0) {
      const sp = b.v.length(); if (!this.dead) for (let i = 0; i < 2; i++) if (b.contact[i]) { const amt = clamp((sp - 3) / 22) * (i ? 0.75 : 0.35) + clamp(b.slip[i] * 0.22) * (i ? 1 : 0.5); this.fx.tyre(b.cp[i], b.v, b.cn[i], amt, dt); } this.fx.update(dt);
      const s = this.snd; s.frame({ speed: this.dead ? 0 : sp, load: this.dead ? 0 : clamp((b.load[0] + b.load[1]) / 1300, 0, 1.3) * (b.contact[0] || b.contact[1] ? 1 : 0), slip: this.dead ? 0 : clamp((b.slip[1] || 0) * 0.3), brake: this.inp?.s && !b.air && !this.dead ? 1 : 0, hard: this.def.surface === 'hard', amb: this.def.amb, pedal: this.ped, rough: this.dead ? 0 : this.track.at(this.track.rough, clamp(b.s, 0, this.track.length - 1)), rot: clamp(b.air ? b.w.length() / 8 : 0), live: 1, gale: this.gale, dt });
      if (b.air && !this.dead) { const n = Math.floor((Math.abs(b.rot.x) + Math.abs(b.rot.y) + Math.abs(b.rot.z)) / Math.PI + 0.4); if (n > (this.wn || 0)) s.whoosh(0.16 + Math.min(0.2, n * 0.03), 0.8 + Math.random() * 0.3); this.wn = n; const m = this.tr.st.findIndex((q, i) => q.on && TRICKS[i].spin && q.e < 0.12 && !q.w); if (m >= 0) { this.tr.st[m].w = 1; s.whoosh(0.30, 1.15 + Math.random() * 0.2); } this.tr.st.forEach(q => { if (!q.on) q.w = 0; }); } else this.wn = 0;
    }
    if (this.sea) this.sea.material.userData.t.value = this.tm; if (this.S.rainMat) this.S.rainMat.uniforms.vel.value.copy(this.dead ? V() : b.v); this.S.lamp = { p: this.third && !this.dead ? b.p.clone().add(V(0, 1, 0)).addScaledVector(b.fw, 0.7) : c.position.clone(), d: this.third && !this.dead ? b.v.clone().normalize().add(V(0, -0.12, 0)) : d.clone().add(V(0, 0.12, 0)).normalize() }; this.S.update(c.position, this.tm, dt); R.placeSuns(this.third ? b.p : c.position, d);
    let tex = null, rain = 0; if (this.drops && !this.third) { tex = this.drops.update(dt, 14, b.v.length()); rain = 0.8; } R.render(dt || 1 / 60, { cut: !!this.cut, shutter: lerp(0.35, 0.95, clamp(b.v.length() / 20)), fade: Math.max(this.fade > 0 ? this.fade : 0, this.fadeOut || 0), rainTex: tex, rain }); this.cut = 0;
  }
}
