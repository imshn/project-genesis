import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

/** Small deterministic hash noise for canvas textures (procedural art, no image assets). */
function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x: number, y: number, period: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (a: number, b: number) => hash(((a % period) + period) % period, ((b % period) + period) % period, s);
  return (w(xi, yi) * (1 - u) + w(xi + 1, yi) * u) * (1 - v) + (w(xi, yi + 1) * (1 - u) + w(xi + 1, yi + 1) * u) * v;
}
/** Tileable fBm in 0..1. */
export function tileFbm(x: number, y: number, base: number, octaves: number, seed: number) {
  let a = 0.5, f = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += a * valueNoise(x * base * f, y * base * f, base * f, seed + o);
    norm += a;
    a *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

function texture(name: string, size: number, scene: Scene, draw: (img: ImageData) => void, opts: { alpha?: boolean; wrap?: boolean } = {}) {
  const t = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const img = ctx.createImageData(size, size);
  draw(img);
  ctx.putImageData(img, 0, 0);
  t.update();
  t.hasAlpha = !!opts.alpha;
  if (opts.wrap) {
    t.wrapU = Texture.WRAP_ADDRESSMODE;
    t.wrapV = Texture.WRAP_ADDRESSMODE;
  }
  return t;
}

/** Soft round sprite for dust, snow and embers. */
export function softDot(scene: Scene) {
  return texture('soft-dot', 64, scene, (img) => {
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const r = Math.hypot(x - 31.5, y - 31.5) / 32;
        const a = Math.max(0, 1 - r) ** 2;
        const o = 4 * (y * 64 + x);
        img.data.set([255, 255, 255, Math.round(a * 255)], o);
      }
  }, { alpha: true });
}

/** Vertical streak for rain. */
export function streak(scene: Scene) {
  return texture('streak', 64, scene, (img) => {
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const a = Math.max(0, 1 - Math.abs(x - 31.5) / 3) * Math.sin((Math.PI * y) / 63);
        img.data.set([200, 220, 255, Math.round(a * 200)], 4 * (y * 64 + x));
      }
  }, { alpha: true });
}

/** Tileable grain detail (albedo multiplier) and the matching normal map, for terrain close up. */
export function terrainDetail(scene: Scene, seed: number, roughness: number) {
  const N = 256;
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const big = tileFbm(x / N, y / N, 4, 4, seed);
      const grain = tileFbm(x / N, y / N, 32, 3, seed + 9);
      h[y * N + x] = big * 0.6 + grain * 0.4 * roughness;
    }
  const albedo = texture('terrain-detail', N, scene, (img) => {
    for (let i = 0; i < N * N; i++) {
      const v = Math.round(255 * Math.min(1, 0.9 + 0.45 * (h[i] - 0.5)));
      img.data.set([v, v, v, 255], 4 * i);
    }
  }, { wrap: true });
  const normal = texture('terrain-normal', N, scene, (img) => {
    const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
    const k = 6 * roughness;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * k;
        const dy = (at(x, y + 1) - at(x, y - 1)) * k;
        const l = Math.hypot(dx, dy, 1);
        img.data.set([Math.round(127.5 * (1 - dx / l)), Math.round(127.5 * (1 - dy / l)), Math.round(255 / l), 255], 4 * (y * N + x));
      }
  }, { wrap: true });
  return { albedo, normal };
}

/** Star field drawn once into an equirectangular texture for the night sky. */
export function starTexture(scene: Scene, count: number, seed: number, nebula = 0) {
  const W = 2048, H = 1024;
  const t = new DynamicTexture('sky-stars', { width: W, height: H }, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  // A faint band, like the plane of a galaxy seen edge-on.
  const band = ctx.createLinearGradient(0, H * 0.3, 0, H * 0.7);
  band.addColorStop(0, 'rgba(0,0,0,0)');
  band.addColorStop(0.5, 'rgba(120,130,170,0.18)');
  band.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(0.45);
  ctx.fillStyle = band;
  ctx.fillRect(-W, -H * 0.2, W * 2, H * 0.4);
  // Dust lanes and star clouds along the band.
  for (let i = 0; i < 260; i++) {
    const u = hash(i, 11, seed) * 2 - 0.5, v = (hash(i, 12, seed) - 0.5) * 0.22;
    const x = u * W, y = H / 2 + v * H + Math.tan(0.45) * (x - W / 2);
    const r = 20 + 70 * hash(i, 13, seed);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = hash(i, 14, seed) < 0.35;
    g.addColorStop(0, dark ? 'rgba(0,0,0,0.35)' : 'rgba(200,200,230,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.restore();
  if (nebula > 0) {
    // The birth cloud of a young system: glowing hydrogen (H-alpha, 656 nm, pink-red) lit by hot
    // young stars, and bluish reflection nebulosity where dust scatters starlight.
    const cx = W * (0.2 + 0.6 * hash(1, 21, seed)), cy = H * (0.35 + 0.3 * hash(2, 21, seed));
    for (let i = 0; i < 420; i++) {
      const ang = hash(i, 22, seed) * Math.PI * 2;
      const rad = Math.pow(hash(i, 23, seed), 0.6) * W * 0.22;
      const x = cx + Math.cos(ang) * rad * 1.6, y = cy + Math.sin(ang) * rad * 0.7;
      const r = 25 + 90 * hash(i, 24, seed);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const col = hash(i, 25, seed) < 0.68 ? '235,80,125' : hash(i, 26, seed) < 0.6 ? '90,140,240' : '250,170,120';
      g.addColorStop(0, `rgba(${col},${(0.05 + 0.07 * hash(i, 27, seed)) * nebula})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }
  for (let i = 0; i < count; i++) {
    const x = hash(i, 1, seed) * W;
    // Uniform on the sphere: latitude from arcsin.
    const y = (0.5 - Math.asin(2 * hash(i, 2, seed) - 1) / Math.PI) * H;
    const m = hash(i, 3, seed);
    const r = m > 0.995 ? 1.6 : m > 0.97 ? 1.1 : 0.6;
    const temp = hash(i, 4, seed);
    const col = temp < 0.2 ? '255,190,150' : temp < 0.7 ? '255,250,240' : '190,210,255';
    ctx.fillStyle = `rgba(${col},${0.35 + 0.65 * hash(i, 5, seed)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  t.update();
  return t;
}

/** Tileable cloud coverage map (alpha) for the cloud layer. */
export function cloudTexture(scene: Scene, cover: number, seed: number) {
  const N = 512;
  return texture('clouds', N, scene, (img) => {
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const v = tileFbm(x / N, y / N, 3, 5, seed);
        const a = Math.max(0, Math.min(1, (v - (1 - cover) * 0.75 - 0.15) * 3.2));
        const shade = Math.round(255 * (0.85 + 0.15 * v));
        img.data.set([shade, shade, shade, Math.round(a * 235)], 4 * (y * N + x));
      }
  }, { alpha: true, wrap: true });
}
