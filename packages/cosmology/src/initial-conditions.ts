import { Rng, brent, fft3d, fftFrequencyIndex, sampleNormal, symmetric3Eigenvalues } from '@genesis/mathematics';
import type { PowerSpectrum } from './power-spectrum.ts';

/**
 * Gaussian random density field and Zel'dovich displacement field on a periodic cubic grid.
 *
 * Method (standard for cosmological initial conditions, e.g. Efstathiou et al. 1985):
 *  1. Draw unit white noise w(x) on N³ cells (deterministic RNG stream).
 *  2. FFT → W(k), scale by √(N³ P(k)/V) so ⟨δ²⟩ = Σ_k P(k)/V (discrete σ² of the field).
 *     Using real-space noise guarantees the Hermitian symmetry of a real field.
 *  3. Displacement ψ(k) = i k δ(k)/k² (so ∇·ψ = −δ) and deformation (tidal) tensor
 *     T_ij(k) = k_i k_j δ(k)/k² (trace T = δ); inverse FFT each component.
 *  4. Diagonalise T per cell → eigenvalues λ₁ ≥ λ₂ ≥ λ₃.
 *
 * Particle positions then follow the Zel'dovich approximation (Zel'dovich 1970):
 *   x(q, a) = q + D(a) ψ(q),   ρ/ρ̄ = 1 / Π(1 − D λᵢ)
 * which is exact in 1-D until shell crossing and a good approximation in 3-D for the
 * formation of sheets ("pancakes"), filaments and knots. It does NOT capture virialisation
 * after shell crossing; particles keep streaming through each other.
 */
export interface ZeldovichField {
  readonly n: number;
  /** Comoving box side in h⁻¹ Mpc. */
  readonly boxSize: number;
  /** Displacement field at D = 1 (h⁻¹ Mpc), interleaved xyz per cell, cell index (i·n + j)·n + k. */
  readonly displacement: Float32Array;
  /** Deformation-tensor eigenvalues at D = 1, interleaved λ₁λ₂λ₃ (descending). */
  readonly eigenvalues: Float32Array;
  /** Linear overdensity δ at D = 1. */
  readonly density: Float32Array;
  /** Gaussian smoothing radius applied to the initial field (h⁻¹ Mpc), 0 = none. */
  readonly smoothingRadius: number;
  readonly stats: {
    readonly deltaRms: number;
    readonly displacementRms: number;
    readonly maxLambda1: number;
  };
}

/**
 * Truncated Zel'dovich approximation (Coles, Melott & Shandarin 1993, MNRAS 260, 765):
 * smoothing the initial field with a Gaussian of radius R_nl, where σ_G(R_nl) = 1 at a = 1,
 * removes small-scale power that has gone non-linear and would otherwise smear out the web.
 * It agrees markedly better with N-body simulations than the plain approximation.
 */
export function nonlinearSmoothingRadius(spectrum: PowerSpectrum): number {
  if (spectrum.sigmaGaussian(0.01) <= 1) return 0;
  return brent((R) => spectrum.sigmaGaussian(R) - 1, 0.01, 100, 1e-6);
}

export function generateZeldovichField(spectrum: PowerSpectrum, n: number, boxSize: number, rng: Rng, smoothingRadius = 0): ZeldovichField {
  const N3 = n * n * n;
  const V = boxSize ** 3;
  const re = new Float64Array(N3);
  const im = new Float64Array(N3);
  for (let i = 0; i < N3; i++) re[i] = sampleNormal(rng);
  fft3d(re, im, n);

  const dk = (2 * Math.PI) / boxSize;
  const deltaRe = new Float64Array(N3);
  const deltaIm = new Float64Array(N3);
  const kx = new Float64Array(N3);
  const ky = new Float64Array(N3);
  const kz = new Float64Array(N3);
  const half = n / 2;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let l = 0; l < n; l++) {
        const idx = (i * n + j) * n + l;
        if (i === half || j === half || l === half) continue; // drop Nyquist planes (keeps fields real)
        const fx = fftFrequencyIndex(i, n) * dk;
        const fy = fftFrequencyIndex(j, n) * dk;
        const fz = fftFrequencyIndex(l, n) * dk;
        const k = Math.hypot(fx, fy, fz);
        if (k === 0) continue; // mean density is fixed: δ(k=0) = 0
        const amp = Math.sqrt((N3 * spectrum.P(k)) / V) * Math.exp(-0.5 * k * k * smoothingRadius * smoothingRadius);
        deltaRe[idx] = re[idx] * amp;
        deltaIm[idx] = im[idx] * amp;
        kx[idx] = fx;
        ky[idx] = fy;
        kz[idx] = fz;
      }

  const inverse = (mulRe: (idx: number) => number, imaginaryUnit: boolean): Float64Array => {
    const r = new Float64Array(N3);
    const m = new Float64Array(N3);
    for (let idx = 0; idx < N3; idx++) {
      const f = mulRe(idx);
      if (imaginaryUnit) {
        // multiply by i·f: (a + ib)·i f = −b f + i a f
        r[idx] = -deltaIm[idx] * f;
        m[idx] = deltaRe[idx] * f;
      } else {
        r[idx] = deltaRe[idx] * f;
        m[idx] = deltaIm[idx] * f;
      }
    }
    fft3d(r, m, n, true);
    return r;
  };
  const k2 = (idx: number) => kx[idx] ** 2 + ky[idx] ** 2 + kz[idx] ** 2 || 1;

  const density64 = inverse(() => 1, false);
  const psi = [inverse((i) => kx[i] / k2(i), true), inverse((i) => ky[i] / k2(i), true), inverse((i) => kz[i] / k2(i), true)];
  const comps = [kx, ky, kz];
  const T = (a: number, b: number) => inverse((i) => (comps[a][i] * comps[b][i]) / k2(i), false);
  const txx = T(0, 0);
  const tyy = T(1, 1);
  const tzz = T(2, 2);
  const txy = T(0, 1);
  const txz = T(0, 2);
  const tyz = T(1, 2);

  const displacement = new Float32Array(3 * N3);
  const eigenvalues = new Float32Array(3 * N3);
  const density = new Float32Array(N3);
  let d2 = 0;
  let p2 = 0;
  let maxL1 = -Infinity;
  for (let idx = 0; idx < N3; idx++) {
    displacement[3 * idx] = psi[0][idx];
    displacement[3 * idx + 1] = psi[1][idx];
    displacement[3 * idx + 2] = psi[2][idx];
    const [l1, l2, l3] = symmetric3Eigenvalues(txx[idx], tyy[idx], tzz[idx], txy[idx], txz[idx], tyz[idx]);
    eigenvalues[3 * idx] = l1;
    eigenvalues[3 * idx + 1] = l2;
    eigenvalues[3 * idx + 2] = l3;
    if (l1 > maxL1) maxL1 = l1;
    density[idx] = density64[idx];
    d2 += density64[idx] ** 2;
    p2 += psi[0][idx] ** 2 + psi[1][idx] ** 2 + psi[2][idx] ** 2;
  }
  return {
    n,
    boxSize,
    displacement,
    eigenvalues,
    density,
    smoothingRadius,
    stats: { deltaRms: Math.sqrt(d2 / N3), displacementRms: Math.sqrt(p2 / N3), maxLambda1: maxL1 },
  };
}

/** Expected discrete field variance Σ_k P(k)/V over the modes kept on the grid. */
export function expectedGridVariance(spectrum: PowerSpectrum, n: number, boxSize: number): number {
  const dk = (2 * Math.PI) / boxSize;
  let s = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let l = 0; l < n; l++) {
        if (i === n / 2 || j === n / 2 || l === n / 2) continue;
        const k = dk * Math.hypot(fftFrequencyIndex(i, n), fftFrequencyIndex(j, n), fftFrequencyIndex(l, n));
        if (k > 0) s += spectrum.P(k);
      }
  return s / boxSize ** 3;
}

export type WebClass = 0 | 1 | 2 | 3;
export const WEB_CLASS_NAMES = ['void', 'sheet', 'filament', 'knot'] as const;

/**
 * Cosmic-web classification by counting deformation eigenvalues above a threshold
 * (the Zel'dovich analogue of the "T-web" of Hahn et al. 2007, MNRAS 375, 489):
 * number of collapsing axes = #{i : D λᵢ > λ_th}. 0 void, 1 sheet, 2 filament, 3 knot.
 */
export function classifyCell(l1: number, l2: number, l3: number, growth: number, threshold = 0.3): WebClass {
  return ((growth * l1 > threshold ? 1 : 0) + (growth * l2 > threshold ? 1 : 0) + (growth * l3 > threshold ? 1 : 0)) as WebClass;
}
