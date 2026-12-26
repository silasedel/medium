// A track is a height profile + centre line along s (metres downhill, s = -z).
// Everything (physics, visuals, scattering) reads the same functions.
import { clamp, lerp, smooth, deg, noise, fbm } from './util.js';
const DS = 0.25, G = 9.81;

export class Track {
  constructor(def) {
    this.def = def; this.jumps = []; this.decks = []; this.turns = [];
    const slope = [], half = [], rough = [], side = [], offs = [], fixed = [];   // per-sample
    let g = def.start.grade, w = def.start.w, rg = def.start.rough ?? 1, sd = def.start.side ?? 0;
    const push = (gr, fix = 0) => { slope.push(gr); half.push(w); rough.push(rg); side.push(sd); fixed.push(fix); };
    let cx = 0; const cpts = []; // turn list [s0,s1,dx]
    const S = () => slope.length * DS;
    for (const it of def.items) {
      if (it.w) w = it.w; if (it.rough !== undefined) rg = it.rough; if (it.side !== undefined) sd = it.side;
      if (it.run) {
        const s0 = S(), n = Math.round(it.run / DS), g1 = it.grade ?? g, tr = Math.min(n, 6 / DS);
        for (let i = 0; i < n; i++) {
          let q = lerp(g, g1, smooth(0, tr, i));
          if (it.rollers) { const k = it.run / it.rollers, env = smooth(0, 4, i * DS) * smooth(it.run, it.run - 4, i * DS); q += Math.sin(i * DS / k * Math.PI * 2) * it.rh * Math.PI * 2 / k * env; }
          push(q);
        }
        g = g1; if (it.turn) { cpts.push([s0, S(), it.turn]); this.turns.push([s0, S(), it.turn]); }
      } else if (it.jump) {
        const j = { ...it, i: this.jumps.length }, a = it.ang * deg, a0 = Math.atan(g), R = it.R || 12;
        j.s0 = S();
        let th = a0; while (th < a) { push(Math.tan(th), 1); th += DS / Math.cos(th) / R; }
        for (let k = 0; k < (it.lipLen ?? 0.9) / DS; k++) push(Math.tan(a), 1);
        j.lip = S(); const vx = it.V * Math.cos(a), vy = it.V * Math.sin(a) + (it.pop ?? 0.9), T = j.T = it.T ?? (vy + Math.sqrt(vy * vy + 2 * G * (it.dr ?? 0.7))) / G;
        const px = vx * T, py = vy * T - G / 2 * T * T, phi = Math.atan2(G * T - vy, vx);
        const la = clamp(phi - (it.soft ?? 7) * deg, 9 * deg, (it.maxLand ?? 40) * deg), up = (it.land ?? 14) * 0.30, LL = (it.land ?? 14) * 1.28;
        const kx = px - up * Math.cos(la), ky = py + up * Math.sin(la);   // knuckle, relative to lip
        const n = Math.max(2, Math.round(kx / DS)); j.gap = kx; j.drop = -ky;
        // the span between lip and knuckle is written as raw heights later
        const m = ky / (n * DS); for (let k = 0; k < n; k++) push(m, 1);
        j.kn = S(); for (let k = 0; k < LL * Math.cos(la) / DS; k++) push(-Math.tan(la), 1);
        j.end = S(); let t2 = -la; const g1 = it.out ?? g, a1 = Math.atan(g1), R2 = it.R2 || 18;
        while (t2 < a1) { push(Math.tan(t2), 0); t2 += DS / Math.cos(t2) / R2; }
        j.out = S(); j.la = la; j.phi = phi; j.a = a; g = g1; this.jumps.push(j);
      }
    }
    this.n = slope.length; this.length = this.n * DS;
    const N = this.n; this.P = new Float32Array(N); this.C = new Float32Array(N); this.half = Float32Array.from(half); this.rough = Float32Array.from(rough); this.side = Float32Array.from(side);
    let y = 0; for (let i = 0; i < N; i++) { this.P[i] = y; y += slope[i] * DS; }
    const lift = (def.endY ?? 0) - y; for (let i = 0; i < N; i++) this.P[i] += lift;
    // smooth joins except at lips/knuckles
    const lipSet = new Set(this.jumps.map(j => Math.round(j.lip / DS)));
    // centre line
    for (let i = 0; i < N; i++) { const s = i * DS; let c = 0; for (const [a, b, dx] of cpts) { const t = clamp((s - a) / (b - a)); c += dx * t * t * t * (t * (6 * t - 15) + 10); } this.C[i] = c; }
    this.blur(this.half, 2.5); this.blur(this.rough, 4); this.blur(this.side, 12);
    // curvature for berms
    this.K = new Float32Array(N); for (let i = 4; i < N - 4; i++) { const d1 = (this.C[i + 4] - this.C[i - 4]) / (8 * DS), d2 = (this.C[i + 4] - 2 * this.C[i] + this.C[i - 4]) / (16 * DS * DS); this.K[i] = d2 / Math.pow(1 + d1 * d1, 1.5); }
    this.blur(this.K, 5);
    // natural ground reference: profile with jumps shaved off
    this.nb = Float32Array.from(this.P);
    for (const j of this.jumps) {
      const a = Math.round(j.s0 / DS), b = Math.min(N - 1, Math.round(j.out / DS)), ya = this.P[a], yb = this.P[b];
      for (let i = a; i <= b; i++) { const t = (i - a) / (b - a); this.nb[i] = Math.min(this.P[i], lerp(ya, yb, t)) - (j.kind === 'drop' ? 0 : 0.0); }
      if (j.kind === 'drop') { const l = Math.round(j.lip / DS); for (let i = a; i <= b; i++) { const s = i * DS; const up = lerp(ya, this.P[l] - 0.6, (i - a) / Math.max(1, l - a)); this.nb[i] = lerp(up, Math.min(this.P[i], this.P[Math.round(j.kn / DS)] - (s < j.kn ? 1.5 : 0)), smooth(j.lip - 0.5, j.lip + 4, s)); } }
    }
    this.blur(this.nb, 3.5);
    this.nbS = Float32Array.from(this.nb); this.blur(this.nbS, 16); this.nbS2 = Float32Array.from(this.nbS); this.blur(this.nbS2, 24);
    // gaps
    this.floor = Float32Array.from(this.P);
    for (const j of this.jumps) {
      const l = Math.round(j.lip / DS), k = Math.round(j.kn / DS), d = j.depth ?? (j.kind === 'table' ? 0 : 2.2), wl = j.wall ?? 1.0;
      for (let i = l; i < k; i++) {
        const s = i * DS, e = Math.min(smooth(j.lip, j.lip + wl, s), smooth(j.kn, j.kn - wl * 1.3, s));
        if (j.kind === 'table') this.floor[i] = this.P[i] - 0.18 * e;
        else this.floor[i] = lerp(this.P[i], Math.min(this.P[i] - 0.4, this.nb[i] - d + fbm(s * 0.15, j.i, 2) * Math.min(3, d * 0.3)), e);
      }
      if (j.kind !== 'table') for (let i = l; i < k; i++) { const s = i * DS, e = Math.min(smooth(j.lip - 1, j.lip + wl + 2, s), smooth(j.kn + 1, j.kn - wl - 2, s)); this.nb[i] = Math.min(this.nb[i], lerp(this.nb[i], this.floor[i], e)); }
      if (j.deck) this.decks.push({ a: j.s0 + (j.deckFrom ?? 0), b: j.lip, kind: j.deck, w: j.deckW ?? 1.7, j });
      if (j.landDeck) this.decks.push({ a: j.kn, b: j.end + 0.5, kind: j.landDeck, w: (j.deckW ?? 1.7) + 0.6, j, land: 1 });
    }
    for (const b of def.bridges || []) { const j = this.jumps[b.after]; this.decks.push({ a: j.out + b.off, b: j.out + b.off + b.len, kind: b.kind, w: b.w ?? 1.5, bridge: 1, depth: b.depth ?? 3, fall: b.fall, front: -1 }); }
    this.deckAt = new Int8Array(N).fill(-1); this.decks.forEach((d, k) => { for (let i = Math.round(d.a / DS); i < Math.round(d.b / DS); i++) this.deckAt[i] = k; });
    for (const d of this.decks) if (d.bridge) for (let i = Math.round(d.a / DS); i < Math.round(d.b / DS); i++) { const s = i * DS, e = Math.min(smooth(d.a + 0.5, d.a + 2.5, s), smooth(d.b - 0.5, d.b - 2.5, s)); this.floor[i] -= d.depth * e; this.nb[i] = lerp(this.nb[i], this.floor[i], e); }
    this.finish = this.length - (def.runout ?? 45);
  }
  blur(a, r) { const k = Math.round(r / DS); for (let p = 0; p < 2; p++) { let s = 0; const o = Float32Array.from(a), n = a.length; for (let i = -k; i <= k; i++) s += o[clamp(i, 0, n - 1)]; for (let i = 0; i < n; i++) { a[i] = s / (2 * k + 1); s += o[Math.min(n - 1, i + k + 1)] - o[Math.max(0, i - k)]; } } }
  at(A, s) { const f = clamp(s / DS, 0, this.n - 1.001), i = f | 0, t = f - i; return A[i] + (A[i + 1] - A[i]) * t; }
  cx(s) { return s < 0 ? this.C[0] : this.at(this.C, s); }
  profile(s, A = this.P) { if (s < 0) return A[0] - s * 0.12; if (s > this.length - 0.5) return A[this.n - 1] + (this.length - 0.5 - s) * 0.03; return this.at(A, s); }
  // Lateral shaping of the bed: berms, a shallow worn groove, small chatter
  bed(v, s, w) {
    const k = this.at(this.K, s), out = -Math.sign(k) * v, kk = Math.min(1, Math.abs(k) * 28);  // out>0 : outside of the turn
    let h = 0; const u = out / w; if (u > -0.2) h += kk * 1.5 * Math.pow(Math.max(0, u + 0.2) / 1.2, 2.0); else h -= 0;
    const r = this.at(this.rough, s);
    return h + 0.03 * Math.min(1.6, (v / w) * (v / w)) + r * (0.030 * noise(v * 0.9, s * 0.55) + 0.016 * noise(v * 2.1 + 9, s * 1.7) + 0.05 * noise(v * 0.25 + 4, s * 0.16));
  }
  // visual = terrain mesh height; otherwise rideable height (including decks)
  // surroundings: close to the trail they follow it, further out jumps and drops melt into the hillside
  base(s, av) { const n = this.profile(s, this.nb); if (av < 7) return n; const a = smooth(7, 22, av), b = smooth(24, 60, av); return lerp(lerp(n, this.profile(s, this.nbS), a), this.profile(s, this.nbS2), b); }
  height(x, z, visual = false) {
    const s = -z, c = this.cx(s), v = x - c; return this.hv(v, s, x, visual);
  }
  hv(v, s, x, visual) {
    const av = Math.abs(v), w = s < 0 ? this.half[0] : this.at(this.half, s), i = clamp(Math.round(s / DS - 0.5), 0, this.n - 1), dk = s >= 0 ? this.deckAt[i] : -1;
    if (dk >= 0) { const d = this.decks[dk]; if (!visual) { if (av <= d.w + 0.05 && !(d.fall && s < d.front)) return this.profile(s); }
      const f = Math.min(this.base(s, av), av < 12 ? this.profile(s) - 0.35 : 1e9); const base = f + this.def.nat(this, v, s, x) * smooth(d.w + 0.6, d.w + 7, av); return visual ? Math.min(base, av < d.w + 0.4 ? this.profile(s) - 0.3 : base) : base; }
    const sh = this.shoulder(s), m = smooth(w, w + sh, av);
    let h = 0; if (m < 1) h = this.profile(s, this.floor) + this.bed(v, s, w);
    if (m > 0) { const nt = this.base(s, av) + this.def.nat(this, v, s, x); h = m < 1 ? lerp(h, nt, m) : nt; }
    return h;
  }
  shoulder(s) { const d = Math.abs(this.profile(s) - this.profile(s, this.nb)); return 1.6 + Math.min(6, d * 1.1) + Math.min(1.6, Math.abs(this.at(this.K, s)) * 40); }
  normal(x, z, out, visual = false, e = 0.12) {
    const hx = this.height(x + e, z, visual) - this.height(x - e, z, visual), hz = this.height(x, z + e, visual) - this.height(x, z - e, visual);
    const nx = -hx, nz = -hz, ny = 2 * e, l = 1 / Math.hypot(nx, ny, nz); out.x = nx * l; out.y = ny * l; out.z = nz * l; return out;
  }
  heading(s) { return Math.atan2(this.cx(s + 1) - this.cx(s - 1), 2); }   // + = toward +x
  nextJump(s) { return this.jumps.find(j => j.lip > s - 0.5); }
}
