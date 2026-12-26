// Maths, noise and asset loading helpers.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/GLTFLoader.js';

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const deg = Math.PI / 180;

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const P = new Uint8Array(512);
{ const r = rng(7), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const GX = [1, -1, 1, -1, 1.41, -1.41, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1.41, -1.41];
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = P[P[X] + Y] & 7, b = P[P[X + 1] + Y] & 7, c = P[P[X] + Y + 1] & 7, d = P[P[X + 1] + Y + 1] & 7;
  const n0 = GX[a] * xf + GY[a] * yf, n1 = GX[b] * (xf - 1) + GY[b] * yf, n2 = GX[c] * xf + GY[c] * (yf - 1), n3 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  return (n0 + (n1 - n0) * u) * (1 - v) + (n2 + (n3 - n2) * u) * v;
}
export function fbm(x, y, o = 4) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 11.3; y = y * 2.03 - 7.1; a *= 0.5; } return s; }
export function ridged(x, y, o = 4) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(noise(x, y)) * 2); x = x * 2.07 + 3.1; y = y * 2.07 + 5.7; a *= 0.5; } return s; }

// ---------------------------------------------------------------- loading
export const progress = { total: 0, done: 0 };
async function track(p) { progress.total++; const r = await p; progress.done++; return r; }
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, track(f())); return cache.get(k); };
async function grab(url, as) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status); return await r[as](); }
    catch (e) { if (i > 2) throw e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
  }
}
export const json = url => once(url, () => grab(url, 'json'));
export const bin = name => once('bin:' + name, async () => {
  const s = atob((await grab(`geo/${name}.json`, 'json')).b), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a.buffer;
});
export const glb = name => once('glb:' + name, async () => new Promise((ok, no) => bin(name + '_glb').then(b => new GLTFLoader().parse(b, '', ok, no), no)));
export const bitmap = url => createBitmap(url);
async function createBitmap(url) { return createImageBitmap(await grab(url, 'blob'), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' }); }

let maxAniso = 8;
export const setAniso = n => { maxAniso = n; };
export const texture = (url, srgb = false, opt = {}) => once('tex:' + url, async () => {
  const t = new THREE.Texture(await createBitmap(url));
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = opt.mip !== false;
  t.minFilter = opt.mip === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = opt.aniso || maxAniso; t.needsUpdate = true; return t;
});
// A texture array whose layers are uploaded straight from bitmaps.
export const textureArray = (renderer, urls, srgb, size = 1024) => once('arr:' + urls[0] + urls.length, async () => {
  const imgs = await Promise.all(urls.map(createBitmap)), gl = renderer.getContext();
  const t = new THREE.DataArrayTexture(null, size, size, urls.length);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = maxAniso;
  const g = gl.createTexture(), T = gl.TEXTURE_2D_ARRAY;
  renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(T, g);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texStorage3D(T, Math.log2(size) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, urls.length);
  imgs.forEach((im, i) => { gl.texSubImage3D(T, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); im.close(); });
  gl.generateMipmap(T);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const ext = renderer.extensions.get('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(T, ext.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  const p = renderer.properties.get(t); p.__webglTexture = g; p.__webglInit = true; t.version = 0; p.__version = 0;
  renderer.state.unbindTexture(); return t;
});

// Free one level's GPU textures before the next one loads.
export function purge(renderer, keep) {
  const gl = renderer.getContext();
  for (const [k, p] of cache) { if (keep(k)) continue; if (k.startsWith('arr:')) { cache.delete(k); p.then(t => { gl.deleteTexture(renderer.properties.get(t).__webglTexture); renderer.properties.remove(t); }); } else if (k.startsWith('tex:')) p.then(t => t.dispose && t.dispose()); }
}
