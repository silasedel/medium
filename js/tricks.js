// Bike tricks: what each key does to the body, and what a landed jump is worth.
import { clamp, lerp, smooth, deg } from './util.js';
const TAU = Math.PI * 2;
const limb = (o, k, w, p, pole) => { const L = o[k]; if (w > L.w) { L.w = w; L.p.set(...p); if (pole) (L.pole ||= L.p.clone()).set(...pole); } };
const both = (o, w, l, r) => { limb(o, 'fl', w, l); limb(o, 'fr', w, r || [-l[0], l[1], l[2]]); };

// spin = one full turn of something, hold = stretch it as far as you dare
export const TRICKS = [
  { id: 'whip', see: 0.34, key: 'KeyJ', name: 'Tailwhip', opp: 'Opposite Tailwhip', spin: 1, dur: 0.66, pts: 700, pose(o, e, d) { const a = env(e); o.whip += e * TAU * d; both(o, Math.min(1, a * 1.6), [-0.16, 0.86, 0.30], [0.16, 0.86, 0.30]); o.hips.y += 0.16 * a; o.hips.z -= 0.02 * a; o.tp += 0.12 * a; o.br.z += 0.16 * a * d; o.bp.y -= 0.05 * a; } },
  { id: 'bar', key: 'KeyK', name: 'Barspin', opp: 'Opposite Barspin', spin: 1, dur: 0.50, pts: 550, pose(o, e, d) { const a = env(e); o.bar += e * TAU * d; limb(o, 'hl', Math.min(1, a * 1.8), [-0.44, 1.26, -0.12]); limb(o, 'hr', Math.min(1, a * 1.8), [0.44, 1.26, -0.12]); o.hips.y += 0.03 * a; o.tp -= 0.22 * a; } },
  { id: 'crank', see: 0.74, key: 'KeyV', name: 'Crankflip', opp: 'Forward Crankflip', spin: 1, dur: 0.52, pts: 450, pose(o, e, d) { const a = env(e); o.crank -= e * TAU * d; both(o, Math.min(1, a * 1.8), [-0.40, 0.72, 0.02], [0.40, 0.74, 0.12]); o.hips.y += 0.14 * a; o.hips.z += 0.10 * a; o.br.x += 0.12 * a; } },
  { id: 'bflip', see: 0.06, key: 'KeyB', name: 'Bikeflip', opp: 'Opposite Bikeflip', spin: 1, dur: 0.86, pts: 1600, pose(o, e, d) { const a = env(e), b = Math.min(1, a * 1.5); o.br.x += e * TAU * d; o.bp.y -= 0.42 * a; o.bp.z -= 0.52 * a; limb(o, 'hl', b, [-0.42, 1.42, -0.26]); limb(o, 'hr', b, [0.42, 1.42, -0.26]); both(o, b, [-0.22, 1.02, 0.12]); o.hips.y += 0.44 * a; o.tp -= 0.35 * a; } },
  { id: 'varial', see: 0.36, key: 'KeyG', name: 'Body Varial', opp: 'Opposite Body Varial', spin: 1, dur: 0.78, pts: 1300, pose(o, e, d) { const a = env(e), b = Math.min(1, a * 1.5); o.br.y += e * TAU * d; o.bp.y -= 0.12 * a; o.br.x += 0.35 * a; limb(o, d > 0 ? 'hr' : 'hl', b, [0.42 * d, 1.45, -0.18]); limb(o, d > 0 ? 'hl' : 'hr', b * 0.9, [-0.20 * d, 1.24, -0.30]); both(o, b, [-0.17, 1.0, 0.25]); o.hips.y += 0.32 * a; } },
  { id: 'nohand', key: 'KeyL', name: 'No Hander', opp: 'Tuck No Hander', pts: 420, pose(o, e, d) { if (d > 0) { limb(o, 'hl', e, [-0.66, 1.46, -0.26]); limb(o, 'hr', e, [0.66, 1.46, -0.26]); o.tp -= 0.42 * e; o.hips.y += 0.02 * e; } else { limb(o, 'hl', e, [-0.62, 1.30, 0.42]); limb(o, 'hr', e, [0.62, 1.30, 0.42]); o.tp += 0.34 * e; o.bp.y += 0.14 * e; o.br.x += 0.16 * e; } } },
  { id: 'onehand', key: 'KeyP', name: 'One Hander', opp: 'Left One Hander', pts: 220, pose(o, e, d) { limb(o, d > 0 ? 'hr' : 'hl', e, [0.68 * d, 1.48, -0.24]); o.ty -= 0.28 * e * d; o.tp -= 0.10 * e; } },
  { id: 'superman', key: 'KeyU', name: 'Superman', opp: 'Oversaddle Superman', pts: 900, pose(o, e, d) { o.hips.y += (d > 0 ? 0.36 : 0.52) * e; o.hips.z += 0.42 * e; o.tp += 0.52 * e; o.hp += 0.95 * e; o.look += 0.05 * e; both(o, e, [-0.12, 1.46 + (d > 0 ? 0 : 0.14), 1.62]); o.br.x += 0.30 * e; o.bp.y -= 0.05 * e; o.bp.z += 0.12 * e; } },
  { id: 'seatgrab', see: 0.1, key: 'Period', name: 'Superman Seat Grab', opp: 'Left Seat Grab', pts: 1200, pose(o, e, d) { o.hips.y += 0.40 * e; o.hips.z += 0.40 * e; o.tp += 0.50 * e; o.hp += 0.95 * e; o.ty += 0.20 * e * d; both(o, e, [-0.12, 1.50, 1.60]); limb(o, d > 0 ? 'hr' : 'hl', e, [0.05 * d, 1.00, 0.18]); o.br.x += 0.42 * e; o.bp.z += 0.14 * e; } },
  { id: 'indian', see: 0.05, key: 'KeyY', name: 'Indian Air', opp: 'Opposite Indian Air', pts: 1100, pose(o, e, d) { o.hips.y += 0.40 * e; o.hips.z += 0.38 * e; o.tp += 0.48 * e; o.hp += 0.95 * e; o.tr += 0.2 * e * d; limb(o, 'fl', e, [0.24 * d, 1.44, 1.42]); limb(o, 'fr', e, [-0.24 * d, 1.62, 1.42]); o.br.x += 0.30 * e; o.bp.z += 0.10 * e; } },
  { id: 'cancan', see: 0.22, key: 'KeyI', name: 'Can Can', opp: 'Left Can Can', pts: 480, pose(o, e, d) { limb(o, d > 0 ? 'fr' : 'fl', e, [-0.56 * d, 1.00, -0.34], [0.0, 1, -0.4]); o.hips.x -= 0.10 * e * d; o.hips.y += 0.14 * e; o.br.z -= 0.20 * e * d; o.hy += 0.35 * e * d; o.tp -= 0.10 * e; } },
  { id: 'nofoot', see: 0.30, key: 'KeyO', name: 'No Footer', opp: 'Bar Hop No Footer', pts: 380, pose(o, e, d) { if (d > 0) both(o, e, [-0.70, 1.02, -0.38]); else both(o, e, [-0.46, 1.20, -0.52]); o.hips.y += 0.15 * e; o.tp -= 0.12 * e; } },
  { id: 'nacnac', see: 0.2, key: 'KeyN', name: 'Nac Nac', opp: 'Opposite Nac Nac', pts: 520, pose(o, e, d) { limb(o, d > 0 ? 'fr' : 'fl', e, [-0.62 * d, 0.74, 0.78], [0, -0.2, -1]); o.hips.x -= 0.18 * e * d; o.hips.y += 0.06 * e; o.br.y += 0.34 * e * d; o.br.z += 0.26 * e * d; o.hy -= 0.4 * e * d; o.steer += 0.4 * e * d; } },
  { id: 'heel', see: 0.12, key: 'Comma', name: 'Heel Clicker', opp: 'Wide Heel Clicker', pts: 900, pose(o, e, d) { const x = d > 0 ? 0.07 : 0.34; limb(o, 'fl', e, [-x, 1.24, -0.58], [-1, 0.8, 0.1]); limb(o, 'fr', e, [x, 1.24, -0.58], [1, 0.8, 0.1]); o.hips.y += 0.20 * e; o.hips.z -= 0.12 * e; o.hp -= 0.35 * e; o.tp -= 0.40 * e; o.bp.y -= 0.06 * e; } },
  { id: 'tabletop', see: 0.12, key: 'KeyH', name: 'Tabletop', opp: 'Invert', pts: 480, pose(o, e, d) { o.br.z += 1.18 * e * d; o.br.y += 0.26 * e * d; o.bp.x += 0.20 * e * d; o.bp.y += 0.18 * e; o.steer -= 0.80 * e * d; o.hips.x += 0.10 * e * d; o.hips.y += 0.06 * e; o.tr -= 0.12 * e * d; } },
  { id: 'xup', see: 0.1, key: 'KeyM', name: 'X-Up', opp: 'Opposite X-Up', pts: 400, pose(o, e, d) { o.bar += 1.80 * e * d; o.tp += 0.12 * e; o.hips.y += 0.04 * e; } },
  { id: 'toboggan', see: 0.22, key: 'KeyT', name: 'Toboggan', opp: 'Opposite Toboggan', pts: 560, pose(o, e, d) { limb(o, d > 0 ? 'hr' : 'hl', e, [0.10 * d, 0.98, 0.26]); o.bar += 1.25 * e * d; o.br.x += 0.38 * e; o.br.z += 0.30 * e * d; o.bp.y += 0.10 * e; o.ty += 0.35 * e * d; o.hips.y += 0.05 * e; } },
  { id: 'cliff', see: 0.18, key: 'KeyF', name: 'Cliffhanger', opp: 'Backhand Cliffhanger', pts: 1500, pose(o, e, d) { limb(o, 'fl', e, [-0.20, 1.10, -0.24], [-0.6, 0.5, -0.6]); limb(o, 'fr', e, [0.20, 1.10, -0.24], [0.6, 0.5, -0.6]); limb(o, 'hl', e, [-0.62, 2.10, d > 0 ? -0.25 : 0.4]); limb(o, 'hr', e, [0.62, 2.10, d > 0 ? -0.25 : 0.4]); o.hips.y += 0.62 * e; o.hips.z -= 0.24 * e; o.tp -= 0.80 * e; o.hp -= 0.45 * e; o.bp.y -= 0.12 * e; o.br.x += 0.25 * e; } },
];
function env(e) { const f = e - Math.floor(e); return e <= 0 ? 0 : smooth(0, 0.22, f) * smooth(1, 0.80, f); }
const ORD = ['', '', 'Double ', 'Triple ', 'Quad ', 'Quint ', 'Sext ', 'Sept '];

export class Tricks {
  constructor() { this.reset(); this.used = new Map(); }
  reset() { this.st = TRICKS.map(() => ({ e: 0, on: false, d: 1, n: 0, t: 0, best: 0, full: 0, pend: false })); this.order = []; }
  // keys: Set of codes; air: can start tricks
  update(dt, keys, air, airT) {
    let busy = 0; const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
    TRICKS.forEach((T, i) => {
      const s = this.st[i], k = keys.has(T.key), press = k && !s.k; s.k = k;
      if (T.spin) {
        if (air && airT > 0.04 && press && s.on && s.e % 1 > 0.55) s.pend = true;
        if (air && airT > 0.04 && (press) && !s.on) { s.on = true; s.d = shift ? -1 : 1; s.e = 0; this.touch(i); }
        if (s.on) { const e0 = s.e; s.e += dt / T.dur * (0.75 + 0.5 * Math.sin(Math.PI * (s.e % 1))) / 1.05; if (Math.floor(s.e) > Math.floor(e0)) { s.n += s.d === 0 ? 0 : 1; if (!s.sd) s.sd = s.d; if (!(k || s.pend) || !air) { s.on = false; s.e = 0; } s.pend = false; } busy = Math.max(busy, s.on ? Math.min(s.e % 1, 1 - s.e % 1) * 2 : 0); }
      } else {
        const want = air && airT > 0.04 && k ? 1 : 0; if (want && s.e < 0.05) s.d = shift ? -1 : 1; const r = want ? 1 / 0.26 : 1 / 0.24; s.v = want ? Math.min(1, (s.v || 0) + dt * r) : Math.max(0, (s.v || 0) - dt * r); s.e = s.v * s.v * (3 - 2 * s.v);
        if (s.e > 0.05 && want) this.touch(i); if (s.e > 0.6) s.t += dt; s.best = Math.max(s.best, s.e); busy = Math.max(busy, s.e);
      }
    }); this.busy = busy; return busy;
  }
  touch(i) { if (!this.order.includes(i)) this.order.push(i); }
  apply(o) { TRICKS.forEach((T, i) => { const s = this.st[i]; if (s.e > 0.001) T.pose(o, s.e, s.d); }); }
  look() { let v = 0; TRICKS.forEach((T, i) => { const s = this.st[i]; if (T.see && s.e > 0.001) v = Math.max(v, T.see * (T.spin ? env(s.e) : s.e)); }); return v; }
  // what is still unfinished at touchdown (0 = everything back in place)
  unfinished() { let u = 0; TRICKS.forEach((T, i) => { const s = this.st[i]; if (T.spin) { if (s.on) { const f = s.e % 1; u = Math.max(u, f < 0.10 ? 0 : f > 0.86 ? 0 : 1); } } else u = Math.max(u, s.e > 0.62 ? 1 : s.e > 0.3 ? 0.5 : 0); }); return u; }
  settle() { TRICKS.forEach((T, i) => { const s = this.st[i]; if (T.spin && s.on && s.e % 1 > 0.8) { s.n++; s.sd ||= s.d; s.on = false; s.e = 0; } }); }

  // rot = accumulated body angles (rad), land = landing report
  score(rot, land, popQ, airT) {
    // flips are counted by how often the rider really went upside down, turns by how far the bike rotated in total
    const L = [], ax = Math.abs(rot.x) / TAU, ay = Math.abs(rot.y) / TAU, az = Math.abs(rot.z) / TAU, back = rot.x > 0, tags = {}; const inv = land.inv ?? Math.round(ax), T2 = Math.round((land.turn ?? 0) / Math.PI), offY = ay > 0.3, offR = az > 0.3;
    let nf = inv, ns = 0, nr = 0, nm = '', p = 0;
    if (inv && !offY && !offR) { nm = `${ORD[inv]}${back ? 'Backflip' : 'Frontflip'}`; p = (back ? 850 : 1050) * inv * (1 + 0.55 * (inv - 1)); }
    else if (!inv) { ns = Math.round(ay * 2); if (ns) { nm = (ax > 0.22 || az > 0.22 ? 'Off-Axis ' : '') + ns * 180; p = 180 * ns * (1 + 0.22 * (ns - 1)) * (ax > 0.22 || az > 0.22 ? 1.5 : 1); } }
    else if (offR && az > ax * 1.3 && az > ay * 1.3) { nr = inv; nf = 0; nm = `${ORD[inv]}Barrel Roll`; p = 1250 * inv * (1 + 0.55 * (inv - 1)); }
    else {
      ns = Math.max(1, Math.round(ay * 2)); const D = Math.max(2 * inv, T2) * 180, fam = offR && !offY ? (back ? 'Lawn Dart' : 'Cartwheel') : offR ? (back ? 'Cash Roll' : 'Bio') : ax > ay * 1.45 ? (back ? 'Rodeo' : 'Misty') : ay > ax * 1.45 ? 'Flat Spin' : back ? 'Cork' : 'Underflip';
      nm = land.fakie && inv === 1 && !offR && ax > ay * 1.3 ? (back ? 'Flair' : 'Front Flair') : `${ORD[inv]}${fam} ${D}`; p = 1300 * inv * (1 + 0.42 * (inv - 1)) + 2.1 * (D - 360 * inv) + (offR && offY ? 500 : 0);
    }
    if (nm) L.push({ name: nm, pts: p, id: 'r' + nm });
    for (const i of this.order) {
      const T = TRICKS[i], s = this.st[i]; if (T.spin) { if (!s.n) continue; const nm = ORD[Math.min(7, s.n)] + (s.sd < 0 ? T.opp : T.name); L.push({ name: nm, pts: T.pts * s.n * (1 + 0.5 * (s.n - 1)), id: T.id + s.n + s.sd, t: T.id, n: s.n }); }
      else { if (s.best < 0.72) continue; const k = 0.7 + Math.min(1.1, s.t * 1.0); L.push({ name: s.d < 0 ? T.opp : T.name, pts: T.pts * k, id: T.id + s.d, t: T.id, n: 1, k }); }
    }
    // named combinations
    const has = t => L.find(q => q.t === t), one = t => has(t) && has(t).n === 1; let combo = null; const fl = nf === 1 && !ns && !nr;
    if (L.length >= 2) {
      if (one('bar') && one('whip') && !nf && !ns) combo = 'Truck Whip'; if (one('bar') && ns === 2 && !nf && L.length === 2) combo = 'Truckdriver'; if (one('whip') && ns === 2 && !nf && L.length === 2) combo = '360 Whip'; if (one('whip') && fl && back && L.length === 2) combo = 'Flip Whip'; if (one('bar') && fl && back && L.length === 2) combo = 'Flip Bar'; if (one('whip') && fl && !back && L.length === 2) combo = 'Front Whip'; if (has('superman') && fl && L.length === 2) combo = back ? 'Super Flip' : 'Super Front'; if (has('nohand') && fl && L.length === 2) combo = back ? 'Flip No Hander' : 'Front No Hander';
      if (has('whip')?.n === 2 && ns === 2 && !nf) combo = 'Windshield Wiper'; if (has('cliff') && fl) combo = 'Cliff Flip'; if (has('bflip') && fl) combo = 'Total Inversion'; if (has('nohand') && has('nofoot')) combo = 'Nothing'; if (has('nofoot') && has('cancan')) combo = 'Split Can'; if (has('tabletop') && ns === 2) combo = 'Table Three'; if (has('indian') && fl) combo = 'Bollywood'; if (has('heel') && fl) combo = 'Kiss the Sky'; if (has('varial') && ns >= 1) combo = 'Merry Go Round'; if (nf && ns >= 2 && has('whip')) combo = 'Twister Whip'; if (nf && ns >= 2 && has('bar')) combo = 'Corkscrew Bar'; if (L.length >= 5) combo = 'Kitchen Sink';
    }
    if (!L.length) { if (airT > 1.0 && land) return { list: [], total: 0, combo: null, clean: 0 }; return { list: [], total: 0, combo: null, clean: 0 }; }
    let base = 0; for (const q of L) { const u = this.used.get(q.id) || 0; q.pts = Math.round(q.pts * Math.max(0.35, 1 - 0.22 * u) / 10) * 10; q.rep = u; base += q.pts; }
    const mix = 1 + (L.length - 1) * 0.75 + Math.max(0, L.length - 3) * 0.35 + (combo ? 0.25 : 0);
    const ang = Math.max(land.yaw / 48, land.roll / 38, Math.abs(land.pitch - 2) / 42), bump = clamp((land.imp - 6) / 5.5), sk = land.sketch || 0, q = clamp(1 - ang * 0.8 - bump * 0.35 - sk * 0.5), clean = q > 0.80 ? 1.35 : q > 0.55 ? 1.1 : q > 0.32 ? 0.9 : 0.6, word = q > 0.80 ? 'Stomped' : q > 0.55 ? 'Clean' : q > 0.32 ? '' : 'Sketchy';
    const fk = land.fakie && ns % 2 === 1 ? 1.05 : 1; const total = Math.round(base * mix * clean * fk * (1 + 0.12 * (popQ || 0)) / 10) * 10; return { list: L, mix, clean, q, word, combo, total };
  }
  bank(res) { for (const q of res.list) this.used.set(q.id, (this.used.get(q.id) || 0) + 1); }
}
