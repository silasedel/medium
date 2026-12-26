import { clamp, lerp, smooth, noise, fbm, ridged } from './util.js';

const terrace = (h, st, k = 0.62) => { const q = Math.floor(h / st), f = h / st - q; return (q + smooth(k, 1, f) * 0.86 + f * 0.14) * st; };

// berms are ridden dirt too: widen the trail towards the outside of a turn
const berm = (T, v, s) => { const k = s > 0 && s < T.length ? T.at(T.K, s) : 0; return -Math.sign(k) * v > 0 ? 1.9 * Math.min(1, Math.abs(k) * 28) : 0; };

export const LEVELS = [
  // -------------------------------------------------------------- 1. coastal headland
  {
    id: 'saltwind', name: 'Saltwind', place: 'Coastal headland', key: 'l1', surface: 'dirt', amb: 'amb1',
    sun: { el: 46, az: 42, color: [1, 0.93, 0.82], power: 5.2 }, sky: { scale: 2.1, sunU: 34.1, sunE: 47.87, tint: [1, 1, 1] }, ibl: 0.95, bounce: [1.5, 1.5, 0.95],
    fog: { dens: 0.00055, h: 0.012, col: [0.27, 0.33, 0.44], sun: [0.45, 0.46, 0.44] }, exposure: 1.0, grade: { sat: 1.24, con: 1.08, warm: 0.03 },
    sea: true, wind: 0.8, dust: [0.42, 0.34, 0.25],
    start: { grade: -0.10, w: 1.9, side: 0, rough: 1 }, endY: 2.4, runout: 40, speed0: 7,
    items: [
      { run: 34, grade: -0.13 }, { jump: 1, kind: 'table', V: 9.4, ang: 18, R: 9, land: 8, w: 1.8 },
      { run: 40, grade: -0.14, turn: 13, w: 1.6 }, { run: 12 }, { jump: 1, kind: 'table', V: 10.2, ang: 21, R: 9, land: 9 },
      { run: 46, grade: -0.13, turn: -19, rollers: 5, rh: 0.16 }, { run: 13, grade: -0.12 }, { jump: 1, kind: 'gap', V: 10.8, ang: 23, R: 9, land: 10, deck: 'log', deckW: 1.25, depth: 1.5 },
      { run: 30, grade: -0.10, rollers: 5, rh: 0.14 }, { run: 40, grade: -0.15, turn: 17, w: 1.8 }, { run: 13 }, { jump: 1, kind: 'table', V: 11.8, ang: 26, R: 10, land: 11, w: 2.0 },
      { run: 48, grade: -0.12, turn: -22 }, { run: 13, grade: -0.12 }, { jump: 1, kind: 'drop', T: 0.95, V: 10.5, ang: 3, R: 12, land: 11, pop: 0.3 },
      { run: 42, grade: -0.14, turn: -14, w: 2.0 }, { run: 13 }, { jump: 1, kind: 'gap', V: 14.6, dr: 1.5, ang: 32, R: 11, land: 16, depth: 1.8 },
      { run: 48, grade: -0.12, turn: 22 }, { run: 14 }, { jump: 1, kind: 'table', V: 12.6, ang: 30, R: 10, land: 13, w: 2.2 },
      { run: 13, grade: -0.10 }, { jump: 1, kind: 'table', V: 12, ang: 24, R: 10, land: 10 }, { run: 11, grade: -0.10 }, { jump: 1, kind: 'table', V: 11.6, ang: 27, R: 9.5, land: 10 },
      { run: 48, grade: -0.12, turn: -20 }, { run: 15 }, { jump: 1, kind: 'gap', V: 15.6, dr: 2, ang: 35, R: 11.5, land: 18, depth: 3, deck: 'log', deckFrom: 0, deckW: 1.6 },
      { run: 46, grade: -0.11, turn: 16, w: 2.3 }, { run: 16 }, { jump: 1, kind: 'table', V: 18.6, dr: 5, ang: 38, R: 13, R2: 24, land: 25, w: 2.8, out: -0.05 },
      { run: 62, grade: -0.03, w: 3 },
    ],
    nat(T, v, s, x) {
      const y = T.profile(s, T.nb), p = s / T.length, a = Math.abs(v), far = smooth(2, 18, a);
      let h = 0.16 * noise(x * 0.35, s * 0.35) + 0.30 * noise(x * 0.13, s * 0.13) * smooth(1, 6, a) + 2.4 * fbm(x * 0.028, s * 0.028) * far;
      const beach = smooth(0.90, 0.97, p);
      if (v > 0) h += (v * 0.10 * smooth(0, 30, v) + smooth(10, 130, v) * (26 + 26 * fbm(x * 0.008, s * 0.008)) + smooth(100, 300, v) * 40) * lerp(1, 0.75, beach);
      else {
        const ce = lerp(lerp(120, 17, smooth(0.20, 0.36, p)), 15, beach) + 9 * fbm(s * 0.02, 3.3, 3) + (1 - smooth(0.2, 0.34, p)) * 10;
        h -= a * 0.05; const d = a - ce, wd = 4 + y * 0.30;
        if (d > -4) { const t = -6 - y + 2.5 * fbm(x * 0.09, s * 0.09, 3) * smooth(0, 6, d), e = smooth(-1, wd, d); let q = lerp(h, t, e); q += (ridged(x * 0.05, s * 0.05, 4) - 0.5) * 7 * e * (1 - smooth(wd * 0.8, wd * 1.5, d)) * Math.min(1, y / 14); h = q; }
      }
      return h;
    },
    bio(T, v, s, x, y, sl, w, out) {
      const p = s / T.length, a = Math.abs(v), forest = 1 - smooth(0.24, 0.36, p + 0.05 * noise(x * 0.03, s * 0.03)), beach = Math.max(smooth(0.925, 0.96, p + 0.02 * noise(x * 0.1, s * 0.1)), smooth(4.2, 2.6, y));
      w += berm(T, v, s); const trail = smooth(w + 0.55 + 0.5 * noise(x * 0.8, s * 0.8), w - 0.35, a), rock = smooth(0.62, 0.95, sl), n = noise(x * 0.16, s * 0.16) + 0.5 * noise(x * 0.6, s * 0.6);
      out[0] = trail * (1 - 0.35 * smooth(0.1, 0.5, n)); out[5] = trail * smooth(0.0, 0.5, n) * 0.9 + smooth(w + 1.8, w + 0.2, a) * (1 - trail) * 0.5;
      const o = (1 - trail) * (1 - rock); out[2] = o * forest; out[1] = o * (1 - forest) * (0.8 + 0.4 * n); out[3] = rock * (1 - trail * smooth(2.6, 1.8, sl)) + (1 - forest) * o * smooth(0.35, 0.6, n) * 0.35; out[4] = 0;
      if (beach > 0) { for (let i = 0; i < 6; i++) out[i] *= 1 - beach * (i === 3 ? 0.4 : 1); out[4] = beach; }
    },
  },
  // -------------------------------------------------------------- 2. abandoned steelworks at dusk
  {
    id: 'nightshift', name: 'Night Shift', place: 'Dead steelworks', key: 'l2', surface: 'hard', amb: 'amb2',
    sun: { el: 6, az: 24, color: [1, 0.50, 0.26], power: 1.35 }, sky: { scale: 0.44, sunU: 37.6, sunE: 3.45, tint: [0.90, 0.94, 1.10] }, ibl: 1.45, bounce: [0.34, 0.28, 0.28],
    fog: { dens: 0.0030, h: 0.02, col: [0.055, 0.06, 0.09], sun: [1.3, 0.75, 0.36] }, exposure: 0.95, grade: { sat: 1.12, con: 1.05, warm: 0.0 },
    wet: 1, night: true, wind: 0.3, dust: [0.35, 0.36, 0.40], rain: true,
    start: { grade: -0.08, w: 2.6, side: 0, rough: 0.5 }, endY: 6, runout: 42, speed0: 8,
    items: [
      { run: 36, grade: -0.12 }, { jump: 1, kind: 'gap', V: 12.5, ang: 24, R: 9, land: 11, deck: 'wood', landDeck: 'wood', deckW: 1.6, depth: 0.4, w: 2.8 },
      { run: 44, grade: -0.12, turn: 17 }, { run: 13 }, { jump: 1, kind: 'drop', T: 1.2, V: 12.5, ang: 2, R: 12, land: 13, pop: 0.3, w: 2.6 },
      { run: 42, grade: -0.12, turn: -20 }, { run: 13 }, { jump: 1, kind: 'gap', V: 13.5, ang: 28, R: 9, land: 13, deck: 'steel', landDeck: 'steel', deckW: 1.7, depth: 0.4, over: 'containers' },
      { run: 14, grade: -0.10 }, { jump: 1, kind: 'gap', V: 13.2, ang: 26, R: 9, land: 12, deck: 'wood', landDeck: 'wood', deckW: 1.7, depth: 0.4 },
      { run: 13, grade: -0.10 }, { jump: 1, kind: 'gap', V: 13, ang: 24, R: 9, land: 11, deck: 'wood', landDeck: 'wood', deckW: 1.7, depth: 0.4 },
      { run: 48, grade: -0.13, turn: 23, rollers: 5, rh: 0.10 }, { run: 14 }, { jump: 1, kind: 'gap', V: 17.4, dr: 2.5, ang: 35, R: 11.5, land: 21, deck: 'steel', deckW: 1.9, depth: 3.5, over: 'rail' },
      { run: 46, grade: -0.12, turn: -18 }, { run: 14 }, { jump: 1, kind: 'gap', V: 14.5, ang: 33, R: 9.5, land: 14, deck: 'wood', landDeck: 'wood', deckW: 1.8, depth: 0.4, over: 'cars' },
      { run: 46, grade: -0.13, turn: -21 }, { run: 14 }, { jump: 1, kind: 'gap', V: 16.4, dr: 1.5, ang: 37, R: 11, land: 18, deck: 'steel', landDeck: 'steel', deckW: 1.9, depth: 0.4, over: 'containers' },
      { run: 48, grade: -0.12, turn: 22 }, { run: 14 }, { jump: 1, kind: 'drop', T: 1.55, V: 14.5, ang: 4, R: 12, land: 15, pop: 0.3 },
      { run: 46, grade: -0.12, turn: 15, rollers: 6, rh: 0.075 }, { run: 15 }, { jump: 1, kind: 'gap', V: 18.4, dr: 3, ang: 40, R: 12, land: 23, deck: 'steel', landDeck: 'steel', deckW: 2.1, depth: 5, over: 'molten' },
      { run: 48, grade: -0.12, turn: -24 }, { run: 16 }, { jump: 1, kind: 'gap', V: 20.6, dr: 7, ang: 42, R: 14, R2: 26, land: 30, maxLand: 43, deck: 'steel', landDeck: 'steel', deckW: 2.3, depth: 0.5, over: 'containers', out: -0.04 },
      { run: 60, grade: -0.03, w: 3.5 },
    ],
    nat(T, v, s, x) {
      const a = Math.abs(v); let h = 0.05 * noise(x * 0.3, s * 0.3) * smooth(2, 5, a) + 0.5 * fbm(x * 0.03, s * 0.03) * smooth(6, 20, a);
      if (v > 0) h += smooth(34, 110, v) * (24 + 14 * fbm(x * 0.012, s * 0.012)) + smooth(100, 260, v) * 40;
      else h -= smooth(30, 150, a) * (22 + 10 * fbm(x * 0.012, s * 0.012)) + smooth(120, 260, a) * 30;
      return h;
    },
    bio(T, v, s, x, y, sl, w, out) {
      const a = Math.abs(v), n = noise(x * 0.09, s * 0.09) + 0.4 * noise(x * 0.4, s * 0.4), road = smooth(w + 2.2 + n, w + 0.6 + n, a), yard = smooth(34, 24, a);
      out[0] = road * (1 - smooth(0.15, 0.45, n)); out[1] = road * smooth(0.15, 0.45, n) + (1 - road) * yard * smooth(0.0, 0.3, n);
      out[2] = (1 - road) * yard * smooth(0.25, -0.15, n); out[4] = (1 - yard) * smooth(0.4, 0, n) + (1 - road) * yard * smooth(-0.1, -0.45, n); out[5] = (1 - yard) * smooth(-0.1, 0.3, n); out[3] = 0;
      const rock = smooth(0.7, 1.0, sl); for (let i = 0; i < 6; i++) out[i] *= 1 - rock; out[3] = rock;
    },
  },
  // -------------------------------------------------------------- 3. red canyon freeride
  {
    id: 'redline', name: 'Redline', place: 'Sandstone canyon', key: 'l3', surface: 'dirt', amb: 'amb3',
    sun: { el: 12.5, az: -38, color: [1, 0.70, 0.42], power: 6.2 }, sky: { scale: 1.0, sunU: 35.9, sunE: 6.10, haze: 0.20, tint: [1.0, 0.98, 1.0] }, ibl: 0.85, bounce: [1.5, 0.78, 0.42],
    fog: { dens: 0.00105, h: 0.006, col: [0.40, 0.38, 0.37], sun: [2.2, 1.2, 0.5] }, exposure: 1.0, grade: { sat: 1.1, con: 1.08, warm: 0.05 },
    wind: 1.0, gusts: true, dust: [0.62, 0.36, 0.22],
    start: { grade: -0.12, w: 1.8, side: -0.9, rough: 1.3 }, endY: 12, runout: 62, speed0: 9, bridges: [{ after: 3, off: 16, len: 62, kind: 'wood', w: 1.7, depth: 26, fall: 1 }],
    items: [
      { run: 38, grade: -0.17 }, { jump: 1, kind: 'drop', T: 1.5, V: 13.5, ang: 2, R: 14, land: 17, pop: 0.3, maxLand: 38 },
      { run: 40, grade: -0.15, turn: 15, side: -0.8 }, { run: 13 }, { jump: 1, kind: 'gap', V: 17.2, dr: 3, ang: 36, R: 13, land: 22, depth: 5 },
      { run: 48, grade: -0.16, turn: -21, w: 1.7, side: 0.8 }, { run: 14 }, { jump: 1, kind: 'gap', V: 16, dr: 2, ang: 35, R: 12, land: 19, depth: 5, deck: 'wood', deckW: 1.6 },
      { run: 48, grade: -0.15, turn: 21, side: 0.4, rough: 2.5 }, { run: 14, rough: 1.2 }, { jump: 1, kind: 'drop', T: 2.3, V: 16.5, ang: 6, R: 14, R2: 22, land: 24, maxLand: 42, pop: 0.3 },
      { run: 92, grade: -0.14, turn: 20, side: -1 }, { run: 20 }, { jump: 1, kind: 'gap', V: 21, dr: 6, ang: 40, R: 15, R2: 24, land: 29, maxLand: 43, depth: 34, wall: 2.4, deck: 'wood', deckW: 1.9, side: -1 },
      { run: 48, grade: -0.15, turn: -20, side: -0.3, w: 1.9, rollers: 5, rh: 0.11 }, { run: 15 }, { jump: 1, kind: 'table', V: 16.8, dr: 3, ang: 37, R: 12, land: 20, w: 2.2 },
      { run: 16, grade: -0.13 }, { jump: 1, kind: 'table', V: 15.8, dr: 1.4, ang: 27, R: 12, land: 15, w: 2.1 },
      { run: 48, grade: -0.15, turn: -16, side: 1, w: 1.8 }, { run: 15 }, { jump: 1, kind: 'gap', V: 18.6, dr: 4, ang: 40, R: 13, land: 24, depth: 7, deck: 'wood', deckW: 1.8 },
      { run: 50, grade: -0.15, turn: 24, side: -0.6, rough: 2.7 }, { run: 15, rough: 1.2 }, { jump: 1, kind: 'drop', T: 2.9, V: 18, ang: 8, R: 15, R2: 26, land: 30, pop: 0.3, maxLand: 45 },
      { run: 54, grade: -0.15, turn: -20, side: -1 }, { run: 26 }, { jump: 1, kind: 'gap', V: 25.5, dr: 16, ang: 41, R: 19, R2: 32, land: 42, depth: 50, wall: 3, deck: 'wood', deckW: 2.4, w: 2.6, out: -0.05, maxLand: 45 },
      { run: 80, grade: -0.04, w: 3, side: 0.6 },
    ],
    nat(T, v, s, x) {
      const a = Math.abs(v), sd = T.at(T.side, clamp(s, 0, T.length - 1)) + 0.35 * noise(s * 0.012 + (v > 0 ? 9 : 0), v > 0 ? 3 : 8), e = Math.max(0, a - 3), nz = fbm(x * 0.035, s * 0.035, 4);
      let h = 0.25 * noise(x * 0.3, s * 0.3) * smooth(1, 4, a);
      const up = Math.min(1, e / 70), rise = (Math.pow(e, 1.12) * 0.62 + nz * 26 * smooth(4, 30, e)) * smooth(0, 14, e);
      const R = terrace(Math.min(rise, 58 + 20 * nz), 6.5), F = -terrace(Math.min(Math.pow(e, 1.1) * 0.8 + nz * 14 * smooth(6, 30, e), 75), 8);
      h += sd > 0 ? R * Math.min(1, sd) : F * Math.min(1, -sd);
      const b = fbm(x * 0.0085 + 4, s * 0.0085, 3); h += smooth(0.12, 0.2, b) * smooth(38, 75, a) * 46 + smooth(0.24, 0.3, b) * smooth(50, 90, a) * 30;
      return h + ridged(x * 0.09, s * 0.09, 3) * 1.4 * smooth(6, 16, a);
    },
    bio(T, v, s, x, y, sl, w, out) {
      const a = Math.abs(v), n = noise(x * 0.11, s * 0.11) + 0.5 * noise(x * 0.5, s * 0.5), bm = (w += berm(T, v, s)), trail = smooth(w + 0.6 + 0.5 * n, w - 0.4, a), rock = smooth(0.55, 0.85, sl) * (1 - trail * 0.8 * smooth(1.6, 1.1, sl));
      out[0] = trail * (1 - 0.6 * smooth(0, 0.5, n)); out[1] = trail * smooth(0, 0.5, n) * 0.6 + (1 - trail) * smooth(-0.1, 0.3, n); out[2] = (1 - trail) * smooth(0.1, -0.3, n) * 0.8;
      out[4] = (1 - trail) * smooth(0.15, 0.5, noise(x * 0.06 + 5, s * 0.06)) * 0.9; out[5] = (1 - trail) * smooth(0.3, 0.1, Math.abs(n)) * 0.35; out[3] = 0;
      for (let i = 0; i < 6; i++) out[i] *= 1 - rock; out[3] = rock;
    },
  },
];
