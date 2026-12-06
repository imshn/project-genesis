import type { EarlyState, EarlyUniverse } from '@genesis/cosmology';

/**
 * Draws the first 380 000 years. Two layers:
 *  1. A full-screen WebGL2 shader for the medium itself: the inflating patch, the glowing plasma, the
 *     frozen density ripples and finally the cosmic microwave background.
 *  2. A 2D particle close-up on top (quarks, nucleons, electrons, photons), whose make-up at every
 *     moment is read from the physics state (confinement, annihilation, n/p, helium, transparency),
 *     so scrubbing backwards and forwards always shows the right particles.
 * Colours above ~10 000 K are false colour: the real light then was ultraviolet, X-rays or gamma rays.
 */

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 uRes; uniform float uTime; uniform float uSeed;
uniform float uPlanck; uniform float uInfl; uniform float uHeat; uniform vec3 uCol;
uniform float uFog; uniform float uCmb; uniform float uFlash; uniform float uPatch; uniform float uTilt; uniform float uDark;
uniform float uBlast; uniform float uExpand;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
// Ripples with a power-law spectrum: amplitude per octave ∝ 2^{-k(1 - tilt)} (scale-invariant when tilt = 1).
float field(vec2 p){ float s = 0.0, a = 1.0, w = 0.0;
  for (int i = 0; i < 6; i++){ s += a * (n(p) - 0.5); w += a; p = p * 2.03 + 17.1; a *= 0.5 * pow(2.0, 1.0 - uTilt); }
  return s / w; }
// Infinite zoom: octaves slide outward and new small ripples appear, as modes leave the horizon during inflation.
float stretched(vec2 p, float z){ float s = 0.0; float fz = fract(z);
  for (int i = 0; i < 5; i++){ float k = float(i) - fz; float sc = pow(2.0, k);
    float wgt = sin(3.14159 * clamp((k + 1.0) / 5.0, 0.0, 1.0));
    s += wgt * (n(p * sc + float(i) * 7.3 + floor(z - float(i)) * 3.1) - 0.5); }
  return s * 0.55; }
vec3 cmbPalette(float x){ // Planck-style: blue (cold) through white to orange-red (hot)
  x = clamp(x * 0.5 + 0.5, 0.0, 1.0);
  vec3 c1 = vec3(0.05, 0.15, 0.55), c2 = vec3(0.35, 0.75, 1.0), c3 = vec3(1.0, 0.95, 0.85), c4 = vec3(1.0, 0.55, 0.1), c5 = vec3(0.7, 0.05, 0.05);
  if (x < 0.25) return mix(c1, c2, x / 0.25); if (x < 0.5) return mix(c2, c3, (x - 0.25) / 0.25);
  if (x < 0.75) return mix(c3, c4, (x - 0.5) / 0.25); return mix(c4, c5, (x - 0.75) / 0.25); }
void main(){
  vec2 q = (uv - 0.5) * uRes / min(uRes.x, uRes.y);
  float r = length(q);
  vec3 col = vec3(0.0);
  // Planck epoch: unknowable foam, flickering, with no centre and no edge.
  if (uPlanck > 0.0){
    float f = field(q * 7.0 + uTime * 0.6) + 0.5; f *= n(q * 3.0 - uTime * 0.9);
    float core = exp(-r * r * 900.0);
    col += uPlanck * (vec3(0.55, 0.45, 1.0) * pow(f, 3.0) * 0.6 + vec3(0.9, 0.85, 1.0) * core * (0.6 + 0.4 * sin(uTime * 23.0)));
  }
  // Inflation: our patch (ring) grows; the ripple field is stretched and new ripples keep appearing.
  if (uInfl >= 0.0){
    float rad = uPatch;
    float inside = smoothstep(rad + 0.004, rad - 0.004, r);
    float z = uInfl * 14.0;
    float rip = stretched(q * 6.0, z);
    vec3 vac = vec3(0.45, 0.35, 1.0) * (0.35 + rip * 0.9);
    col += mix(vac * 0.35, vac * 1.2 + vec3(0.25, 0.2, 0.5) * exp(-r * r / max(rad * rad, 1e-6)), inside) * (1.0 - uHeat);
    col += vec3(0.8, 0.85, 1.0) * smoothstep(0.006, 0.0, abs(r - rad)) * 0.8 * (1.0 - uHeat);
  }
  // Expansion: after the blast, space keeps stretching, so every feature drifts away from every other.
  vec2 q0 = q;
  q = q / (1.0 + uExpand);
  // Hot plasma: everywhere, glowing, with ripples of one part in 10⁵ (shown far stronger).
  if (uHeat > 0.0){
    float d = field(q * 3.5 + vec2(uTime * 0.01, 0.0));
    vec2 w = q * 5.0 + vec2(n(q * 3.0 + uTime * 0.15), n(q * 3.0 - uTime * 0.12)) * 1.6;
    float ridge = 1.0 - abs(n(w) * 2.0 - 1.0);
    ridge = pow(ridge, 4.0);
    float boil = n(q * 40.0 + uTime * 2.0) - 0.5;
    vec3 plasma = uCol * (0.38 + d * 0.9 + ridge * 0.75 * uFog + boil * 0.12 * uFog) + vec3(1.0) * ridge * 0.18 * uFog * uHeat;
    col = mix(col, plasma * uHeat, min(1.0, uHeat * 1.2));
    // the patch outline stays at a constant size: we now ride along with the expansion
    col += vec3(1.0) * smoothstep(0.004, 0.0, abs(r - uPatch)) * 0.25 * uHeat * (1.0 - uCmb);
  }
  // Last scattering: the fog clears to reveal the frozen pattern of hot and cold spots.
  if (uCmb > 0.0){
    float d = field(q * 3.5);
    float acoustic = 0.35 * (n(q * 26.0) - 0.5);
    vec3 cm = cmbPalette((d * 2.6 + acoustic));
    // the pattern keeps its shape while the light reddens and fades into the dark ages
    vec3 aged = mix(cm, vec3(dot(cm, vec3(0.3, 0.5, 0.2))) * vec3(1.0, 0.35, 0.12), uDark);
    col = mix(col, aged, uCmb);
    col *= 1.0 - uDark * 0.75;
  }
  // The blast: a white-hot core and a shock front racing outward, with radial streaks.
  if (uBlast >= 0.0 && uBlast < 1.0){
    float b = uBlast;
    float front = 0.03 + pow(b, 0.7) * 1.5;
    // beyond the front the cold inflaton field still shows; behind it, the fireball
    float inside = smoothstep(front + 0.06, front - 0.06, r);
    vec3 cold = vec3(0.12, 0.08, 0.3) * (0.6 + stretched(q0 * 6.0, 14.0) * 0.9);
    col = mix(cold, col * (1.0 + (1.0 - b) * 0.6), inside);
    float ring = exp(-pow((r - front) / (0.02 + b * 0.18), 2.0));
    float core = exp(-r * r / (0.002 + b * b * 0.9)) * (1.0 - b);
    float ang = atan(q0.y, q0.x);
    float rays = pow(n(vec2(ang * 9.0, b * 2.0)), 3.0) * smoothstep(front, 0.0, r) * (1.0 - b);
    vec3 hot = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.55, 0.85), b);
    col += hot * (ring * 2.2 * (1.0 - b) + core * 4.0 + rays * 1.4);
  }
  col += vec3(1.0, 0.97, 0.9) * uFlash * 1.8;
  col *= 1.0 - 0.35 * smoothstep(0.5, 1.2, r);
  col = vec3(1.0) - exp(-col * 1.25); // filmic roll-off so the hottest moments glow instead of clipping
  o = vec4(pow(col, vec3(0.9)), 1.0);
}`;

/** Approximate sRGB of a blackbody (Tanner Helland fit), clamped to 1 000–40 000 K. */
export function blackbody(T: number): [number, number, number] {
  const t = Math.min(40000, Math.max(1000, T)) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  const c = (x: number) => Math.min(1, Math.max(0, x / 255));
  return [c(r), c(g), c(b)];
}

/**
 * Colour of the glowing medium. Below 40 000 K this is the true blackbody colour. Above it the light
 * was invisible (ultraviolet, X-rays, gamma rays), so a false-colour ramp is used, hotter = more violet
 * and then white-magenta, so each era looks different.
 */
export function plasmaColour(T: number): [number, number, number] {
  if (T <= 40000) return blackbody(T);
  const stops: Array<[number, [number, number, number]]> = [
    [Math.log10(40000), blackbody(40000)],
    [6, [0.3, 0.5, 1.0]],
    [9, [0.42, 0.32, 1.0]],
    [11.5, [0.75, 0.3, 0.95]],
    [15, [0.95, 0.4, 0.8]],
    [18, [1.0, 0.42, 0.55]],
    [28, [1.0, 0.62, 0.28]],
  ];
  const l = Math.log10(T);
  for (let i = 1; i < stops.length; i++) {
    const [l1, c1] = stops[i]!;
    const [l0, c0] = stops[i - 1]!;
    if (l <= l1 || i === stops.length - 1) {
      const f = Math.min(1, Math.max(0, (l - l0) / (l1 - l0)));
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return [1, 1, 1];
}

type Kind = 'q' | 'aq' | 'nuc' | 'e' | 'pos' | 'ph' | 'nu';
interface P { x: number; y: number; vx: number; vy: number; seed: number; kind: Kind; i: number; }

const BARYONS = 48; // nucleons in the close-up after annihilation
const QSLOTS = 40; // baryon slots in the quark era
const PAIRS = 34; // of which annihilate with antibaryons (exaggerated: really 1 in ~1.6 billion survives)
const PHOTONS = 140;

export class BigBangRenderer {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private ctx: CanvasRenderingContext2D;
  private ps: P[] = [];
  private flashes: Array<{ x: number; y: number; life: number; color: string; size: number }> = [];
  private prev: { conf: number; anti: number; pos: number; neutrons: number; t: number } | null = null;
  private seedNum: number;
  private lastBlast = -1;
  private clock = 0;
  private w = 1;
  private h = 1;

  constructor(private glCanvas: HTMLCanvasElement, private fxCanvas: HTMLCanvasElement, private eu: EarlyUniverse, seed: string, private tilt: number) {
    const gl = glCanvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL 2 is not available, so the Big Bang cannot be drawn.');
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link error');
    this.prog = prog;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const k of ['uRes', 'uTime', 'uSeed', 'uPlanck', 'uInfl', 'uHeat', 'uCol', 'uFog', 'uCmb', 'uFlash', 'uPatch', 'uTilt', 'uDark', 'uBlast', 'uExpand']) this.u[k] = gl.getUniformLocation(prog, k);
    this.ctx = fxCanvas.getContext('2d')!;
    let s = 0;
    for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
    this.seedNum = (s % 1000) / 1000;
    this.spawn();
  }

  private rand = (() => { let a = 0x9e3779b9; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

  private spawn() {
    const R = this.rand;
    const mk = (kind: Kind, i: number): P => ({ x: R(), y: R(), vx: R() - 0.5, vy: R() - 0.5, seed: R(), kind, i });
    for (let i = 0; i < QSLOTS * 3; i++) this.ps.push(mk('q', i));
    for (let i = 0; i < PAIRS * 3; i++) this.ps.push(mk('aq', i));
    for (let i = 0; i < BARYONS; i++) this.ps.push(mk('nuc', i));
    for (let i = 0; i < BARYONS; i++) this.ps.push(mk('e', i));
    for (let i = 0; i < 30; i++) this.ps.push(mk('pos', i));
    for (let i = 0; i < PHOTONS; i++) this.ps.push(mk('ph', i));
    for (let i = 0; i < 24; i++) this.ps.push(mk('nu', i));
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w;
    this.h = h;
    for (const c of [this.glCanvas, this.fxCanvas]) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Draw the state at cosmic time t. dt is wall-clock seconds since the last frame. */
  draw(s: EarlyState, dt: number, storyFlash: number, blast = -1, expansion = 0) {
    this.clock += dt;
    const eu = this.eu;
    const lt = Math.log10(s.t);
    const inflStart = Math.log10(eu.tInflationStart);
    const planck = s.inflation <= 0 ? 1 - Math.max(0, (lt - inflStart + 0.4) / 0.4) : 0;
    const hot = s.inflation >= 1;
    // Screen radius of our patch: tiny dot growing to a fixed ring, then fixed (we ride with the expansion).
    const patch = s.inflation <= 0 ? 0.006 : Math.min(0.42, 0.006 * Math.exp(s.inflation * 9));
    const T = s.temperature;
    const heat = hot ? Math.min(1, Math.max(0.0, (Math.log10(T) - 1.3) / 3.2)) : 0;
    const darkAges = hot ? Math.min(1, Math.max(0, (Math.log10(eu.tStar * 1.4) - Math.log10(s.t)) * -2.4)) : 0;
    const col = hot ? plasmaColour(T) : [1, 1, 1];
    const bright = hot ? 0.75 + 0.5 * Math.min(1, Math.max(0, (Math.log10(T) - 3.4) / 6)) : 1;
    const gl = this.gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.prog);
    gl.uniform2f(this.u.uRes!, this.w, this.h);
    gl.uniform1f(this.u.uTime!, this.clock);
    gl.uniform1f(this.u.uSeed!, this.seedNum);
    gl.uniform1f(this.u.uPlanck!, Math.max(0, planck));
    gl.uniform1f(this.u.uInfl!, s.inflation <= 0 && planck > 0.99 ? -1 : s.inflation);
    gl.uniform1f(this.u.uHeat!, hot ? Math.max(0.45, heat) : 0);
    gl.uniform3f(this.u.uCol!, col[0] * bright, col[1] * bright, col[2] * bright);
    gl.uniform1f(this.u.uFog!, 1 - s.transparency);
    gl.uniform1f(this.u.uCmb!, s.transparency);
    gl.uniform1f(this.u.uFlash!, storyFlash);
    gl.uniform1f(this.u.uPatch!, patch);
    gl.uniform1f(this.u.uTilt!, this.tilt);
    gl.uniform1f(this.u.uDark!, darkAges);
    gl.uniform1f(this.u.uBlast!, blast);
    gl.uniform1f(this.u.uExpand!, expansion * 0.04);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.particles(s, dt, hot, blast);
  }

  private particles(s: EarlyState, dt: number, hot: boolean, blast = -1) {
    const ctx = this.ctx;
    const W = this.w;
    const H = this.h;
    ctx.clearRect(0, 0, W, H);
    if (!hot) { this.prev = null; this.lastBlast = -1; return; }
    const T = s.temperature;
    const lT = Math.log10(T);
    // Two close-ups: the quark era (zoomed right in) cross-fades to the nucleon era (zoomed out).
    const quarkEra = 1 - Math.min(1, Math.max(0, (11.6 - lT) / 0.5));
    const nucleonEra = 1 - quarkEra;
    const speed = Math.min(1, Math.max(0.03, (lT - 3) / 9));
    const conf = s.confinement;
    const anti = s.antiquarks;
    const tr = s.transparency;
    // nucleon make-up
    const np = Number.isFinite(s.neutronToProton) ? s.neutronToProton : 1;
    const neutrons = Math.round((BARYONS * np) / (1 + np));
    const heFrac = s.helium / Math.max(1e-6, this.eu.helium); // 0 → 1 through nucleosynthesis
    const heGroups = Math.floor(neutrons / 2);
    const heliumNow = Math.round(heGroups * heFrac);
    const capture = Math.min(1, Math.max(0, (tr - 0.05) / 0.6));

    // events: annihilation flashes and neutron decays, detected as the state changes
    const prev = this.prev;
    if (prev && Math.abs(prev.t - s.t) / s.t < 2) {
      for (let k = 0; k < PAIRS; k++) {
        const th = ((k * 0.6180339) % 1) * 0.9 + 0.05;
        if ((prev.anti - th) * (anti - th) < 0) this.flashAt(this.slot(k).x * W, this.slot(k).y * H, '#fff6d8', 26);
      }
      for (let k = 0; k < 30; k++) {
        const th = ((k * 0.7548776) % 1) * 0.9 + 0.05;
        if ((prev.pos - th) * (s.positrons - th) < 0) { const p = this.ps.find((x) => x.kind === 'pos' && x.i === k)!; this.flashAt(p.x * W, p.y * H, '#ffe9a8', 18); }
      }
      if (prev.neutrons > neutrons && nucleonEra > 0.5) { const p = this.ps.find((x) => x.kind === 'nuc' && x.i === neutrons)!; this.flashAt(p.x * W, p.y * H, '#a8ffcf', 14); }
    }
    this.prev = { conf, anti, pos: s.positrons, neutrons, t: s.t };

    ctx.globalCompositeOperation = 'lighter';
    const step = Math.min(dt, 0.05);
    if (blast >= 0 && this.lastBlast < 0) {
      // the moment of the blast: every particle starts at the centre and is flung outward
      for (const p of this.ps) {
        const a = p.seed * Math.PI * 2 + p.i;
        const d = 0.002 + Math.random() * 0.02;
        p.x = 0.5 + Math.cos(a) * d * (H / W);
        p.y = 0.5 + Math.sin(a) * d;
        p.vx = Math.cos(a);
        p.vy = Math.sin(a);
      }
    }
    this.lastBlast = blast;
    // outward flow: strong during the blast, then gentle (space expanding), weaker as it ages
    const flow = blast >= 0 && blast < 1 ? 1.6 * (1 - blast) + 0.15 : blast >= 1 ? 0.03 : 0;
    if (flow > 0) {
      for (const p of this.ps) {
        const dx = (p.x - 0.5) * W;
        const dy = (p.y - 0.5) * H;
        const d = Math.hypot(dx, dy) || 1;
        const v = flow * step * (blast < 1 ? 160 : d);
        p.x += ((dx / d) * v) / W;
        p.y += ((dy / d) * v) / H;
        if (blast >= 1 && (p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99)) {
          // a particle that drifts off screen is replaced by one from nearer the middle
          p.x = 0.5 + (Math.random() - 0.5) * 0.5;
          p.y = 0.5 + (Math.random() - 0.5) * 0.5;
        }
      }
    }
    const drift = (p: P, v: number) => {
      p.x += p.vx * v * step;
      p.y += p.vy * v * step;
      if (Math.random() < 0.03) { p.vx += (Math.random() - 0.5) * 0.8; p.vy += (Math.random() - 0.5) * 0.8; const m = Math.hypot(p.vx, p.vy) || 1; p.vx /= m; p.vy /= m; }
      p.x = (p.x + 1) % 1;
      p.y = (p.y + 1) % 1;
    };
    const dot = (x: number, y: number, r: number, c: string, a: number, ring = false) => {
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (ring) { ctx.strokeStyle = c; ctx.lineWidth = 1.4; ctx.stroke(); } else { ctx.fillStyle = c; ctx.fill(); }
    };
    const QC = ['#ff5b5b', '#5bff7a', '#5b8bff'];
    const nucPos = new Map<number, { x: number; y: number }>();

    for (const p of this.ps) {
      if (p.kind === 'q' || p.kind === 'aq') {
        if (quarkEra <= 0) continue;
        const slotIdx = Math.floor(p.i / 3);
        const isAnti = p.kind === 'aq';
        const th = ((slotIdx * 0.6180339) % 1) * 0.9 + 0.05;
        if ((isAnti || slotIdx < PAIRS) && anti < th) continue; // annihilated
        drift(p, 0.25 * speed);
        const c = isAnti ? this.antiSlot(slotIdx) : this.slot(slotIdx);
        const ang = this.clock * 3 + (p.i % 3) * 2.094 + p.seed;
        const bx = c.x * W + Math.cos(ang) * 7;
        const by = c.y * H + Math.sin(ang) * 7;
        const x = (p.x * W) * (1 - conf) + bx * conf;
        const y = (p.y * H) * (1 - conf) + by * conf;
        dot(x, y, 9, QC[p.i % 3]!, 0.14 * quarkEra);
        dot(x, y, 4, QC[p.i % 3]!, 0.95 * quarkEra, isAnti);
        if (conf > 0.85 && p.i % 3 === 0) dot(bx - Math.cos(ang) * 7, by - Math.sin(ang) * 7, 13, isAnti ? '#ff9bd6' : '#ffd29b', 0.12 * quarkEra);
      } else if (p.kind === 'nuc') {
        if (nucleonEra <= 0) continue;
        drift(p, 0.05 * speed);
        let x = p.x * W;
        let y = p.y * H;
        // helium: neutrons 2g, 2g+1 join protons (neutrons + 2g, +1)
        const isN = p.i < neutrons;
        let g = -1;
        if (isN) g = Math.floor(p.i / 2);
        else if (p.i - neutrons < heGroups * 2) g = Math.floor((p.i - neutrons) / 2);
        let inHe = false;
        if (g >= 0 && g < heliumNow) {
          const anchor = this.ps.find((q) => q.kind === 'nuc' && q.i === 2 * g)!;
          const k = isN ? p.i % 2 : 2 + ((p.i - neutrons) % 2);
          x = anchor.x * W + [-4.5, 4.5, 0, 0][k]!;
          y = anchor.y * H + [0, 0, -4.5, 4.5][k]!;
          inHe = true;
        }
        nucPos.set(p.i, { x, y });
        dot(x, y, inHe ? 13 : 10, isN ? '#8fa2c8' : '#ff8a4c', 0.16 * nucleonEra);
        dot(x, y, inHe ? 4.2 : 5, isN ? '#dfe6f5' : '#ffb27a', 0.95 * nucleonEra);
        if (inHe && isN && p.i % 2 === 0) dot(x, y, 18, '#ffe27a', 0.3 * nucleonEra, true);
      }
    }
    // electrons: one per proton; captured into atoms as the fog clears
    for (const p of this.ps) {
      if (p.kind === 'e') {
        const isProton = p.i >= neutrons;
        const show = quarkEra > 0 ? quarkEra : isProton ? nucleonEra : 0;
        if (show <= 0) continue;
        drift(p, 0.6 * speed);
        let x = p.x * W;
        let y = p.y * H;
        const home = nucPos.get(p.i);
        if (home && capture > 0) {
          const a = this.clock * (5 + p.seed * 3) + p.seed * 6;
          x = x * (1 - capture) + (home.x + Math.cos(a) * 14) * capture;
          y = y * (1 - capture) + (home.y + Math.sin(a) * 14) * capture;
          if (capture > 0.9) dot(home.x, home.y, 14, '#7cc4ff', 0.25, true);
        }
        dot(x, y, 5, '#7fe3ff', 0.15 * show);
        dot(x, y, 2.2, '#bff3ff', 0.95 * show);
      } else if (p.kind === 'pos') {
        const th = ((p.i * 0.7548776) % 1) * 0.9 + 0.05;
        if (s.positrons < th) continue;
        drift(p, 0.6 * speed);
        dot(p.x * W, p.y * H, 3, '#ff7fe0', 0.95, true);
      } else if (p.kind === 'nu') {
        const decoupled = Math.min(1, Math.max(0, (10.2 - lT) / 0.4));
        drift(p, (decoupled > 0.5 ? 0.9 : 0.5) * Math.max(speed, 0.4));
        if (decoupled > 0.5) { p.vx = p.vx * 0.98 + Math.sign(p.vx || 1) * 0.02; }
        dot(p.x * W, p.y * H, 1.3, '#d6ffd0', 0.5 * (1 - decoupled * 0.8) * (lT > 4 ? 1 : 0));
      } else if (p.kind === 'ph') {
        // photons: scatter constantly in the plasma, fly straight once it is transparent
        const scatter = (1 - tr) * 0.25;
        if (Math.random() < scatter) { const a = Math.random() * Math.PI * 2; p.vx = Math.cos(a); p.vy = Math.sin(a); }
        drift(p, 0.5);
        const len = 6 + 10 * tr;
        ctx.globalAlpha = (0.55 - 0.35 * tr) * (1 - Math.max(0, (lT < 3.1 ? (3.1 - lT) * 3 : 0)));
        const c = blackbody(T);
        ctx.strokeStyle = `rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x * W, p.y * H);
        ctx.lineTo(p.x * W - p.vx * len, p.y * H - p.vy * len);
        ctx.stroke();
      }
    }
    // gluon glow between free quarks
    if (quarkEra > 0 && conf < 0.9) {
      ctx.globalAlpha = 0.25 * (1 - conf) * quarkEra;
      ctx.strokeStyle = '#fffbe0';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let k = 0; k < 60; k++) {
        const x = ((k * 0.381966 + this.clock * 0.07 * (k % 3 + 1)) % 1) * W;
        const y = ((k * 0.7548776 + this.clock * 0.05 * (k % 2 + 1)) % 1) * H;
        ctx.moveTo(x, y);
        ctx.lineTo(x + 8 * Math.cos(k + this.clock * 9), y + 8 * Math.sin(k + this.clock * 9));
      }
      ctx.stroke();
    }
    for (const f of this.flashes) {
      const a = f.life;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.size * (1.6 - a));
      g.addColorStop(0, f.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = a;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size * (1.6 - a), 0, Math.PI * 2);
      ctx.fill();
      f.life -= dt * 1.6;
    }
    this.flashes = this.flashes.filter((f) => f.life > 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private slot(k: number) {
    const t = this.clock * 0.02;
    return { x: (k * 0.618034 + 0.13 + 0.02 * Math.sin(t + k)) % 1, y: (k * 0.381966 * 1.7 + 0.29 + 0.02 * Math.cos(t * 1.3 + k)) % 1 };
  }

  private antiSlot(k: number) {
    // each antibaryon sits beside the baryon it will annihilate with
    const s = this.slot(k);
    return { x: (s.x + 0.035) % 1, y: (s.y + 0.02) % 1 };
  }

  private flashAt(x: number, y: number, color: string, size: number) {
    if (this.flashes.length < 80) this.flashes.push({ x, y, life: 1, color, size });
  }

  dispose() {
    // Not loseContext(): React may mount the view again on the same canvas, which would get the lost context back.
    this.gl.deleteProgram(this.prog);
  }
}
