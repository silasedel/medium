// Menus and the little text there is.
import { LEVELS } from './levels.js';
import { TRICKS } from './tricks.js';
const $ = q => document.querySelector(q), fmt = n => n.toLocaleString('en-US'), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
export class Hud {
  constructor(g) {
    this.g = g; this.sel = 0; this.n = 0; const L = $('#levels'); LEVELS.forEach((d, i) => { const b = el('button', 'lv'); b.append(el('span', 'nm', d.name), el('span', 'pl', d.place), el('span', 'bs')); b.onclick = () => g.play(i); b.onmouseenter = b.onfocus = () => this.pick(i); L.append(b); const im = el('div', 'bg'); im.style.backgroundImage = `url(img/${d.key}.webp)`; $('#bgs').append(im); });
    $('#resume').onclick = () => g.resume(); $('#again').onclick = $('#retry').onclick = () => { g.restart(); g.state = 'ride'; if (g.snd.x) g.snd.x.resume(); this.show('ride'); }; $('#next').onclick = () => g.play(g.li + 1); $('#quit').onclick = $('#quit2').onclick = () => g.menu(); for (const q of ['#vol', '#vol2']) $(q).oninput = e => { g.snd.setVol(+e.target.value); $('#vol').value = $('#vol2').value = e.target.value; }; this.settings(); this.show('menu'); this.pick(0);
  }
  settings() {
    const g = this.g, KEY = { Period: '.', Comma: ',' }, row = (id, k, n, o) => { const r = el('div', 'kr'), t = el('span', '', n); if (o) t.append(el('small', '', o)); r.append(el('kbd', '', k), t); $(id).append(r); };
    [['W', 'Pedal'], ['S', 'Brake'], ['A  D', 'Steer'], ['Space', 'Hold, let go to pop'], ['Shift', 'Manual'], ['C', 'First / third person'], ['Drag', 'Look around'], ['R', 'Restart'], ['Esc', 'Pause']].forEach(q => row('#kg', ...q));
    [['W', 'Front flip'], ['S', 'Backflip'], ['A  D', 'Spin'], ['Q  E', 'Off-axis roll'], ['Shift', 'With a trick: opposite version']].forEach(q => row('#ka', ...q));
    TRICKS.forEach((t, i) => row(i < TRICKS.length / 2 ? '#k1' : '#k2', KEY[t.key] || t.key.replace('Key', ''), t.name, /^(Opposite|Left)/.test(t.opp) ? '' : t.opp));
    $('#sbtn').onclick = $('#sbtn2').onclick = () => this.openSet(); $('#back').onclick = () => this.show(this.from); $('#sbtn').onmouseenter = () => this.pick(3);
    document.querySelectorAll('#cam button').forEach(b => b.onclick = () => g.setThird(b.dataset.t === '1')); this.cam(g.third);
  }
  openSet() { this.from = this.s; document.body.dataset.from = this.s; this.cam(this.g.third); this.show('set'); $('#set').scrollTop = 0; }
  cam(t) { document.querySelectorAll('#cam button').forEach(b => { const on = (b.dataset.t === '1') === !!t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
  pick(i) { this.sel = i; $('#sbtn').classList.toggle('on', i === 3); if (i === 3) { document.querySelectorAll('.lv').forEach(b => b.classList.remove('on')); return; } document.querySelectorAll('.lv').forEach((b, k) => b.classList.toggle('on', k === i)); document.querySelectorAll('.bg').forEach((b, k) => b.classList.toggle('on', k === i)); }
  show(s) { this.s = s; document.body.dataset.s = s; if (s === 'menu') document.querySelectorAll('.lv').forEach((b, i) => { const v = this.g.best?.[LEVELS[i].id]; b.querySelector('.bs').textContent = v ? fmt(v) : ''; }); if (s === 'pause') $('#resume').focus({ preventScroll: true }); if (s === 'ride') document.activeElement?.blur(); }
  key(k) {
    if (this.s === 'menu') { if (k === 'ArrowDown' || k === 'KeyS') this.pick((this.sel + 1) % 4); else if (k === 'ArrowUp' || k === 'KeyW') this.pick((this.sel + 3) % 4); else if (k === 'Enter' || k === 'Space') { document.activeElement?.blur(); if (this.sel === 3) this.openSet(); else this.g.play(this.sel); } else return false; return true; }
    if (this.s === 'set') { if (k === 'Escape') $('#back').click(); else if (k === 'KeyC') this.g.setThird(!this.g.third); return true; }
    if (this.s === 'pause') { if (k === 'Escape') this.g.resume(); return true; }
    if (this.s === 'finish') { if (k === 'KeyR') $('#again').click(); else if (k === 'Escape') this.g.menu(); return true; }
    return this.s === 'load';
  }
  loading(d, f) { this.show('load'); this.pick(LEVELS.indexOf(d)); $('#ldn').textContent = d.name; let m = 0; const t = () => { if (this.s !== 'load') return; m = Math.max(m, f() * 0.94); $('#bar').style.transform = `scaleX(${m})`; setTimeout(t, 60); }; t(); }
  fail() { $('#err').hidden = false; }
  score(v, now) { this.to = v; if (now) { this.n = v; $('#score').textContent = v ? fmt(v) : ''; return; } const a = this.n, t0 = performance.now(), run = () => { if (this.to !== v) return; const f = Math.min(1, (performance.now() - t0) / 700), e = 1 - Math.pow(1 - f, 3); this.n = Math.round(a + (v - a) * e); $('#score').textContent = fmt(this.n); if (f < 1) requestAnimationFrame(run); }; run(); const s = $('#score'); s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }
  clear() { $('#pop').replaceChildren(); }
  landed(r) {
    const p = $('#pop'), c = el('div', 'card'); if (r.combo) c.append(el('div', 'combo', r.combo)); const l = el('div', 'list'); r.list.forEach((q, i) => { const w = el('div', 'row'); w.style.animationDelay = i * 70 + 'ms'; w.append(el('span', 'tn', q.name), el('span', 'tp', fmt(q.pts))); l.append(w); }); c.append(l); const f = el('div', 'tot'); f.style.animationDelay = r.list.length * 70 + 80 + 'ms'; f.append(el('b', '', fmt(r.total))); const m = r.mix * r.chain * r.clean; if (Math.abs(m - 1) > 0.04) f.append(el('span', 'mx', '×' + m.toFixed(1))); if (r.word) f.append(el('span', 'wd ' + r.word.toLowerCase(), r.word)); c.append(f); p.replaceChildren(c); clearTimeout(this.pt); this.pt = setTimeout(() => c.classList.add('out'), 2300 + r.list.length * 160);
  }
  crashed() { this.clear(); }
  finish(o) { $('#fn').textContent = o.def.name; $('#fs').textContent = fmt(o.score); $('#fb').textContent = o.isBest ? 'New best' : 'Best ' + fmt(o.best); $('#fb').classList.toggle('nb', o.isBest); const t = $('#ft'); t.replaceChildren(); if (o.trick) { t.append(el('span', '', o.trick.combo || o.trick.list.map(q => q.name).join(' + ')), el('b', '', fmt(o.trick.total))); } $('#next').hidden = !o.next; this.show('finish'); }
}
