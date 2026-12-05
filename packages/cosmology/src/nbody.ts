import { fft3d, fftFrequencyIndex, integrateAdaptive, sampleNormal, type Rng } from '@genesis/mathematics';
import type { PowerSpectrum } from './power-spectrum.ts';

/**
 * Particle-mesh (PM) N-body gravity in a periodic comoving box.
 *
 * Model (ESTABLISHED physics, APPROXIMATE numerics). Collisionless matter in comoving coordinates
 * x with canonical momentum p = a² dx/dt, time unit 1/H₀, length unit one mesh cell:
 *
 *   dx/da = p / (a³ E(a))
 *   dp/da = −(3/2) Ω_m ∇φ̃ / (a² E(a)),    ∇²φ̃ = δ(x)
 *
 * δ is the cloud-in-cell (CIC) density contrast of the particles on an n³ mesh; φ̃ is solved by
 * FFT with the discrete-Laplacian Green's function, the force is a central difference of φ̃,
 * interpolated back to particles with CIC. Time integration: kick–drift–kick leapfrog in ln a,
 * with drift ∫da/(a³E) and kick ∫da/(a²E) integrated exactly (Simpson) over each step.
 *
 * Initial conditions: Zel'dovich displacements of the UNSMOOTHED Gaussian field at a_start
 * (z ≈ 49), x = q + D ψ, p = a² D f E ψ. Limits: force resolution ≈ 2 cells, no baryons, no
 * 2LPT (start-up transients of order 1% at z = 0).
 */

export interface ExpansionModel {
  /** Dimensionless Hubble rate E(a) = H/H₀. */
  E(a: number): number;
  /** Ω_m today (matter density only matters through Ω_m a⁻³). */
  readonly omegaM: number;
  /** Ω_r today, used only for the growth-factor start in the radiation era. */
  readonly omegaR: number;
}

export interface PMOptions {
  readonly aStart?: number;
  readonly aEnd?: number;
  /** Step in ln a. */
  readonly dlnA?: number;
  /** Store a snapshot every this many steps. */
  readonly snapshotEvery?: number;
  readonly onProgress?: (fraction: number) => void;
  /** Growth factor and rate at a_start for the initial conditions (default: from `model`). */
  readonly initialGrowth?: { D: number; f: number };
}

export interface PMTrajectory {
  readonly n: number;
  readonly boxSize: number;
  /** Scale factor of each snapshot. */
  readonly a: Float64Array;
  /** Displacement x − q per snapshot (minimal image), Int16 in units of 1/scale cells, interleaved xyz. */
  readonly displacement: Int16Array[];
  readonly scale: number;
  /** RMS CIC density contrast on the mesh at each snapshot (nonlinear). */
  readonly deltaRms: Float64Array;
  /** Maximum CIC density / mean at each snapshot. */
  readonly maxDensity: Float64Array;
  /** Linear growth factor at each snapshot, normalised to D(1) = 1 for the same model. */
  readonly growth: Float64Array;
  readonly steps: number;
}

/** Linear growth D(a) (normalised to 1 at a = 1) and f = dlnD/dlna, integrating the ODE in ln a. */
export function linearGrowthHistory(model: ExpansionModel, aOut: readonly number[]): { D: number[]; f: number[] } {
  const aEq = model.omegaR > 0 ? model.omegaR / model.omegaM : 0;
  const a0 = 1e-6;
  const dlnE = (a: number) => {
    const h = 1e-5;
    return (Math.log(model.E(a * Math.exp(h))) - Math.log(model.E(a * Math.exp(-h)))) / (2 * h);
  };
  // y = [D, dD/dlna];  D'' + (2 + dlnE/dlna) D' − (3/2) Ω_m(a) D = 0
  const deriv = (x: number, y: Float64Array, dy: Float64Array) => {
    const a = Math.exp(x);
    const e = model.E(a);
    dy[0] = y[1];
    dy[1] = -(2 + dlnE(a)) * y[1] + (1.5 * model.omegaM * y[0]) / (a * a * a * e * e);
  };
  // Mészáros growing mode in the radiation era: D ∝ 1 + 3a/(2a_eq).
  let y: Float64Array = aEq > 0 ? Float64Array.from([1 + (1.5 * a0) / aEq, (1.5 * a0) / aEq]) : Float64Array.from([a0, a0]);
  let x = Math.log(a0);
  const targets = [...aOut.map((a, i) => ({ a, i })), { a: 1, i: -1 }].sort((p, q) => p.a - q.a);
  const D: number[] = new Array(aOut.length);
  const f: number[] = new Array(aOut.length);
  let D1 = 1;
  for (const t of targets) {
    const xt = Math.log(t.a);
    if (xt > x) {
      y = integrateAdaptive(deriv, x, y, xt, { relTol: 1e-10, absTol: 1e-30, maxSteps: 100_000 }).y;
      x = xt;
    }
    if (t.i < 0) D1 = y[0];
    else {
      D[t.i] = y[0];
      f[t.i] = y[1] / y[0];
    }
  }
  return { D: D.map((d) => d / D1), f };
}

/**
 * Zel'dovich displacement field ψ (h⁻¹ Mpc at D = 1) with exactly the phases of
 * generateZeldovichField for the same rng state, but without smoothing (N-body initial conditions).
 */
export function initialDisplacement(spectrum: PowerSpectrum, n: number, boxSize: number, rng: Rng): Float64Array[] {
  const N3 = n * n * n;
  const V = boxSize ** 3;
  const re = new Float64Array(N3);
  const im = new Float64Array(N3);
  for (let i = 0; i < N3; i++) re[i] = sampleNormal(rng);
  fft3d(re, im, n);
  const dk = (2 * Math.PI) / boxSize;
  const half = n / 2;
  const out: Float64Array[] = [];
  for (let c = 0; c < 3; c++) {
    const r = new Float64Array(N3);
    const m = new Float64Array(N3);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (let l = 0; l < n; l++) {
          const idx = (i * n + j) * n + l;
          if (i === half || j === half || l === half) continue;
          const kv = [fftFrequencyIndex(i, n) * dk, fftFrequencyIndex(j, n) * dk, fftFrequencyIndex(l, n) * dk];
          const k2 = kv[0] ** 2 + kv[1] ** 2 + kv[2] ** 2;
          if (k2 === 0) continue;
          const amp = Math.sqrt((N3 * spectrum.P(Math.sqrt(k2))) / V);
          const fac = (kv[c] / k2) * amp;
          // ψ_k = i k δ_k / k²
          r[idx] = -im[idx] * fac;
          m[idx] = re[idx] * fac;
        }
    fft3d(r, m, n, true);
    out.push(r);
  }
  return out;
}

function simpson(f: (x: number) => number, a: number, b: number, n = 16): number {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
}

/**
 * Run a PM simulation from Zel'dovich initial conditions. `psi` is the displacement field at
 * D = 1 in h⁻¹ Mpc (3 arrays, cell index (i·n + j)·n + k), particles start at cell centres.
 */
export function runParticleMesh(psi: readonly Float64Array[], n: number, boxSize: number, model: ExpansionModel, opts: PMOptions = {}): PMTrajectory {
  const aStart = opts.aStart ?? 0.02;
  const aEnd = opts.aEnd ?? 1;
  const dlnA = opts.dlnA ?? 0.1;
  const every = opts.snapshotEvery ?? 2;
  const steps = Math.max(1, Math.ceil(Math.log(aEnd / aStart) / dlnA));
  const lnA = Array.from({ length: steps + 1 }, (_, k) => Math.log(aStart) + (k * Math.log(aEnd / aStart)) / steps);
  const aGrid = lnA.map(Math.exp);
  const halfGrid = lnA.slice(0, -1).map((x, k) => Math.exp(0.5 * (x + lnA[k + 1])));
  const N3 = n * n * n;
  const cell = boxSize / n;
  const x = new Float64Array(3 * N3);
  const p = new Float64Array(3 * N3);
  const lin = opts.initialGrowth ?? (() => {
    const h = linearGrowthHistory(model, [aStart]);
    return { D: h.D[0], f: h.f[0] };
  })();
  const D0 = lin.D;
  const f0 = lin.f;
  const E0 = model.E(aStart);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) {
        const idx = (i * n + j) * n + k;
        const q = [i + 0.5, j + 0.5, k + 0.5];
        for (let c = 0; c < 3; c++) {
          const s = psi[c][idx] / cell;
          x[3 * idx + c] = wrap(q[c] + D0 * s, n);
          p[3 * idx + c] = aStart * aStart * D0 * f0 * E0 * s;
        }
      }

  const solver = createPMSolver(n);
  const acc = new Float64Array(3 * N3);
  const stats = solver.stats;
  const forces = () => solver.accelerations(x, acc);
  const kick = (a0: number, a1: number) => {
    const K = -1.5 * model.omegaM * simpson((a) => 1 / (a * a * model.E(a)), a0, a1);
    for (let i = 0; i < 3 * N3; i++) p[i] += K * acc[i];
  };
  const drift = (a0: number, a1: number) => {
    const Dr = simpson((a) => 1 / (a * a * a * model.E(a)), a0, a1);
    for (let i = 0; i < 3 * N3; i++) x[i] = wrap(x[i] + Dr * p[i], n);
  };

  const scale = Math.floor(32000 / (n / 2));
  const snapA: number[] = [];
  const snaps: Int16Array[] = [];
  const rms: number[] = [];
  const maxD: number[] = [];
  const snapshot = (a: number) => {
    const out = new Int16Array(3 * N3);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (let k = 0; k < n; k++) {
          const idx = (i * n + j) * n + k;
          const q = [i + 0.5, j + 0.5, k + 0.5];
          for (let c = 0; c < 3; c++) {
            let d = x[3 * idx + c] - q[c];
            d -= n * Math.round(d / n);
            out[3 * idx + c] = Math.max(-32767, Math.min(32767, Math.round(d * scale)));
          }
        }
    snapA.push(a);
    snaps.push(out);
    rms.push(stats.deltaRms);
    maxD.push(stats.max);
  };

  forces();
  snapshot(aStart);
  kick(aGrid[0], halfGrid[0]);
  for (let s = 0; s < steps; s++) {
    drift(aGrid[s], aGrid[s + 1]);
    forces();
    const last = s === steps - 1;
    kick(halfGrid[s], last ? aGrid[s + 1] : halfGrid[s + 1]);
    if ((s + 1) % every === 0 || last) snapshot(aGrid[s + 1]);
    opts.onProgress?.((s + 1) / steps);
  }
  const growth = linearGrowthHistory(model, snapA).D;
  return {
    n,
    boxSize,
    a: Float64Array.from(snapA),
    displacement: snaps,
    scale,
    deltaRms: Float64Array.from(rms),
    maxDensity: Float64Array.from(maxD),
    growth: Float64Array.from(growth),
    steps,
  };
}

/** PM force solver with reusable work arrays: acc = ∇φ̃ with ∇²φ̃ = δ_CIC (cells). */
export function createPMSolver(n: number) {
  const N3 = n * n * n;
  const rho = new Float64Array(N3);
  const re = new Float64Array(N3);
  const im = new Float64Array(N3);
  const green = new Float64Array(N3);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) {
        const s = (m: number) => Math.sin((Math.PI * fftFrequencyIndex(m, n)) / n) ** 2;
        const k2 = 4 * (s(i) + s(j) + s(k));
        green[(i * n + j) * n + k] = k2 > 0 ? -1 / k2 : 0;
      }
  const phi = new Float64Array(N3);
  const g = [new Float64Array(N3), new Float64Array(N3), new Float64Array(N3)];
  const stats = { deltaRms: 0, max: 0 };
  const accelerations = (x: Float64Array, acc: Float64Array) => {
    rho.fill(0);
    cicDeposit(x, n, rho);
    let s2 = 0;
    let mx = 0;
    for (let c = 0; c < N3; c++) {
      const d = rho[c] - 1;
      s2 += d * d;
      if (rho[c] > mx) mx = rho[c];
      re[c] = d;
      im[c] = 0;
    }
    stats.deltaRms = Math.sqrt(s2 / N3);
    stats.max = mx;
    fft3d(re, im, n);
    for (let c = 0; c < N3; c++) {
      re[c] *= green[c];
      im[c] *= green[c];
    }
    fft3d(re, im, n, true);
    phi.set(re);
    for (let i = 0; i < n; i++) {
      const ip = ((i + 1) % n) * n * n, im1 = ((i - 1 + n) % n) * n * n, i0 = i * n * n;
      for (let j = 0; j < n; j++) {
        const jp = ((j + 1) % n) * n, jm = ((j - 1 + n) % n) * n, j0 = j * n;
        for (let k = 0; k < n; k++) {
          const kp = (k + 1) % n, km = (k - 1 + n) % n;
          const c = i0 + j0 + k;
          g[0][c] = 0.5 * (phi[ip + j0 + k] - phi[im1 + j0 + k]);
          g[1][c] = 0.5 * (phi[i0 + jp + k] - phi[i0 + jm + k]);
          g[2][c] = 0.5 * (phi[i0 + j0 + kp] - phi[i0 + j0 + km]);
        }
      }
    }
    acc.fill(0);
    cicGather(x, n, g, acc);
  };
  return { accelerations, stats };
}

function wrap(v: number, n: number): number {
  v %= n;
  return v < 0 ? v + n : v;
}

/** Cloud-in-cell assignment to mesh nodes at integer positions (particles start half a cell off the nodes, which keeps the lattice response symmetric). Positions must lie in [0, n). */
function cicDeposit(x: Float64Array, n: number, rho: Float64Array): void {
  const N = x.length / 3;
  const norm = (n * n * n) / N;
  const nn = n * n;
  for (let p = 0; p < N; p++) {
    const fx = x[3 * p], fy = x[3 * p + 1], fz = x[3 * p + 2];
    const i0 = Math.floor(fx), j0 = Math.floor(fy), k0 = Math.floor(fz);
    const dx = fx - i0, dy = fy - j0, dz = fz - k0;
    const ia = (i0 % n) * nn, ib = ((i0 + 1) % n) * nn;
    const ja = (j0 % n) * n, jb = ((j0 + 1) % n) * n;
    const ka = k0 % n, kb = (k0 + 1) % n;
    const ex = 1 - dx, ey = 1 - dy, ez = 1 - dz;
    rho[ia + ja + ka] += ex * ey * ez * norm;
    rho[ia + ja + kb] += ex * ey * dz * norm;
    rho[ia + jb + ka] += ex * dy * ez * norm;
    rho[ia + jb + kb] += ex * dy * dz * norm;
    rho[ib + ja + ka] += dx * ey * ez * norm;
    rho[ib + ja + kb] += dx * ey * dz * norm;
    rho[ib + jb + ka] += dx * dy * ez * norm;
    rho[ib + jb + kb] += dx * dy * dz * norm;
  }
}

function cicGather(x: Float64Array, n: number, g: Float64Array[], out: Float64Array): void {
  const N = x.length / 3;
  const nn = n * n;
  const [g0, g1, g2] = g;
  for (let p = 0; p < N; p++) {
    const fx = x[3 * p], fy = x[3 * p + 1], fz = x[3 * p + 2];
    const i0 = Math.floor(fx), j0 = Math.floor(fy), k0 = Math.floor(fz);
    const dx = fx - i0, dy = fy - j0, dz = fz - k0;
    const ia = (i0 % n) * nn, ib = ((i0 + 1) % n) * nn;
    const ja = (j0 % n) * n, jb = ((j0 + 1) % n) * n;
    const ka = k0 % n, kb = (k0 + 1) % n;
    const ex = 1 - dx, ey = 1 - dy, ez = 1 - dz;
    const w0 = ex * ey * ez, w1 = ex * ey * dz, w2 = ex * dy * ez, w3 = ex * dy * dz;
    const w4 = dx * ey * ez, w5 = dx * ey * dz, w6 = dx * dy * ez, w7 = dx * dy * dz;
    const c0 = ia + ja + ka, c1 = ia + ja + kb, c2 = ia + jb + ka, c3 = ia + jb + kb;
    const c4 = ib + ja + ka, c5 = ib + ja + kb, c6 = ib + jb + ka, c7 = ib + jb + kb;
    const gx = w0 * g0[c0] + w1 * g0[c1] + w2 * g0[c2] + w3 * g0[c3] + w4 * g0[c4] + w5 * g0[c5] + w6 * g0[c6] + w7 * g0[c7];
    const gy = w0 * g1[c0] + w1 * g1[c1] + w2 * g1[c2] + w3 * g1[c3] + w4 * g1[c4] + w5 * g1[c5] + w6 * g1[c6] + w7 * g1[c7];
    const gz = w0 * g2[c0] + w1 * g2[c1] + w2 * g2[c2] + w3 * g2[c3] + w4 * g2[c4] + w5 * g2[c5] + w6 * g2[c6] + w7 * g2[c7];
    out[3 * p] = gx;
    out[3 * p + 1] = gy;
    out[3 * p + 2] = gz;
  }
}

/** Interpolated displacement (cells) of particle `idx` at scale factor a, linear between snapshots. */
export function trajectoryDisplacement(t: PMTrajectory, idx: number, a: number, out: number[] = [0, 0, 0]): number[] {
  const { i0, i1, w, early } = trajectoryBracket(t, a);
  const s0 = t.displacement[i0], s1 = t.displacement[i1];
  for (let c = 0; c < 3; c++) out[c] = (early * ((1 - w) * s0[3 * idx + c] + w * s1[3 * idx + c])) / t.scale;
  return out;
}

/**
 * Which two snapshots bracket a, and the interpolation weight. Before the first snapshot the
 * displacement is scaled down with linear growth (`early` = D(a)/D(a_start)); after the last
 * it is held fixed.
 */
export function trajectoryBracket(t: PMTrajectory, a: number, growthAt?: (a: number) => number): { i0: number; i1: number; w: number; early: number } {
  const last = t.a.length - 1;
  if (a <= t.a[0]) {
    const early = growthAt ? Math.max(0, growthAt(a) / t.growth[0]) : Math.max(0, a / t.a[0]);
    return { i0: 0, i1: 0, w: 0, early };
  }
  if (a >= t.a[last]) return { i0: last, i1: last, w: 0, early: 1 };
  let i = 0;
  while (t.a[i + 1] < a) i++;
  return { i0: i, i1: i + 1, w: Math.log(a / t.a[i]) / Math.log(t.a[i + 1] / t.a[i]), early: 1 };
}
