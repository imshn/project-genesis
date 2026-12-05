import { adaptiveSimpson } from '@genesis/mathematics';
import type { CosmologyParameters } from './parameters.ts';

/**
 * Linear matter power spectrum P(k) = A kⁿˢ T²(k), k in h Mpc⁻¹, P in (h⁻¹ Mpc)³.
 *
 * Transfer function: BBKS fitting formula (Bardeen, Bond, Kaiser & Szalay 1986, ApJ 304, 15,
 * eq. G3) with the Sugiyama (1995) baryon-corrected shape parameter
 *   Γ = Ω_m h exp(−Ω_b (1 + √(2h)/Ω_m)).
 * APPROXIMATION: no baryon acoustic oscillations, ~10–20% accuracy versus Boltzmann codes.
 * Normalised so that σ(R = 8 h⁻¹ Mpc) = σ₈ at a = 1.
 */
export function bbksTransfer(k: number, gamma: number): number {
  if (k === 0) return 1;
  const q = k / gamma;
  return (Math.log(1 + 2.34 * q) / (2.34 * q)) * Math.pow(1 + 3.89 * q + (16.1 * q) ** 2 + (5.46 * q) ** 3 + (6.71 * q) ** 4, -0.25);
}

export function shapeParameter(p: CosmologyParameters): number {
  const h = p.h0 / 100;
  return p.omegaM * h * Math.exp(-p.omegaB * (1 + Math.sqrt(2 * h) / p.omegaM));
}

/** Fourier transform of a spherical top-hat window, W(x) = 3(sin x − x cos x)/x³. */
export function topHatWindow(x: number): number {
  if (x < 1e-3) return 1 - (x * x) / 10;
  return (3 * (Math.sin(x) - x * Math.cos(x))) / (x * x * x);
}

export class PowerSpectrum {
  readonly gamma: number;
  readonly amplitude: number;

  constructor(readonly params: CosmologyParameters) {
    this.gamma = shapeParameter(params);
    this.amplitude = 1;
    const s8 = this.sigmaR(8);
    this.amplitude = (params.sigma8 * params.sigma8) / (s8 * s8);
  }

  /** P(k) at a = 1 in (h⁻¹ Mpc)³. */
  P(k: number): number {
    const T = bbksTransfer(k, this.gamma);
    return this.amplitude * Math.pow(k, this.params.ns) * T * T;
  }

  /** RMS fluctuation smoothed with a Gaussian window W = exp(−k²R²/2). */
  sigmaGaussian(R: number): number {
    const integrand = (lnk: number) => {
      const k = Math.exp(lnk);
      return k * k * k * this.P(k) * Math.exp(-k * k * R * R);
    };
    return Math.sqrt(adaptiveSimpson(integrand, Math.log(1e-5), Math.log(1e3), 1e-10).value / (2 * Math.PI * Math.PI));
  }

  /** σ(R) = [ (1/2π²) ∫ k² P(k) W²(kR) dk ]^{1/2}, integrated in ln k. */
  sigmaR(R: number): number {
    const integrand = (lnk: number) => {
      const k = Math.exp(lnk);
      const W = topHatWindow(k * R);
      return k * k * k * this.P(k) * W * W;
    };
    const r = adaptiveSimpson(integrand, Math.log(1e-5), Math.log(1e3), 1e-10);
    return Math.sqrt(r.value / (2 * Math.PI * Math.PI));
  }
}
