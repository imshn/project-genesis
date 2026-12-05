import { ValidationError, kmPerSecPerMpcToPerSecond, type Citation } from '@genesis/core';

/**
 * Cosmological parameters, defined at the reference epoch a = 1 (the moment the CMB
 * temperature equals `tcmb`). Density parameters are fractions of the critical density.
 */
export interface CosmologyParameters {
  /** Hubble constant H₀ in km s⁻¹ Mpc⁻¹. */
  readonly h0: number;
  /** Total matter density Ω_m (baryons + cold dark matter). */
  readonly omegaM: number;
  /** Baryon density Ω_b (part of Ω_m). */
  readonly omegaB: number;
  /** Dark-energy density Ω_Λ. Ignored when `flat` is true (then Ω_Λ = 1 − Ω_m − Ω_r). */
  readonly omegaLambda: number;
  readonly flat: boolean;
  /** Dark-energy equation of state w = p/(ρc²); −1 is a cosmological constant. */
  readonly w: number;
  /** CMB temperature today (K). */
  readonly tcmb: number;
  /** Effective number of relativistic neutrino species. */
  readonly nEff: number;
  /** Scalar spectral index of primordial fluctuations. */
  readonly ns: number;
  /** RMS linear density fluctuation in 8 h⁻¹ Mpc spheres at a = 1. */
  readonly sigma8: number;
  /** Include radiation (photons + massless neutrinos). Disable only for textbook tests. */
  readonly includeRadiation: boolean;
}

export const PLANCK_2018_CITATION: Citation = {
  id: 'planck2018',
  text: 'Planck Collaboration (2020), Planck 2018 results VI. Cosmological parameters, A&A 641, A6 — Table 2, TT,TE,EE+lowE+lensing+BAO',
  url: 'https://doi.org/10.1051/0004-6361/201833910',
};

export const FIXSEN_2009_CITATION: Citation = {
  id: 'fixsen2009',
  text: 'Fixsen (2009), The temperature of the cosmic microwave background, ApJ 707, 916 — T₀ = 2.72548 ± 0.00057 K',
  url: 'https://doi.org/10.1088/0004-637X/707/2/916',
};

/** Planck 2018 best-fit ΛCDM (TT,TE,EE+lowE+lensing+BAO). */
export const PLANCK_2018: CosmologyParameters = {
  h0: 67.66,
  omegaM: 0.3111,
  omegaB: 0.04897,
  omegaLambda: 0.6889,
  flat: true,
  w: -1,
  tcmb: 2.7255,
  nEff: 3.046,
  ns: 0.9665,
  sigma8: 0.8102,
  includeRadiation: true,
};

export interface DerivedParameters {
  readonly h: number;
  /** H₀ in s⁻¹. */
  readonly h0PerSecond: number;
  readonly omegaGamma: number;
  readonly omegaR: number;
  readonly omegaLambda: number;
  readonly omegaK: number;
  readonly omegaCDM: number;
}

/**
 * Derived densities. Photon density from the CMB temperature:
 *   Ω_γ h² = 2.469×10⁻⁵ (T/2.7255 K)⁴
 * Massless neutrinos add Ω_ν = Ω_γ · N_eff · (7/8)(4/11)^{4/3} = 0.2271 N_eff Ω_γ.
 */
export function deriveParameters(p: CosmologyParameters): DerivedParameters {
  const h = p.h0 / 100;
  const omegaGamma = p.includeRadiation ? (2.469e-5 / (h * h)) * Math.pow(p.tcmb / 2.7255, 4) : 0;
  const omegaR = omegaGamma * (1 + (7 / 8) * Math.pow(4 / 11, 4 / 3) * p.nEff);
  const omegaLambda = p.flat ? 1 - p.omegaM - omegaR : p.omegaLambda;
  const omegaK = 1 - p.omegaM - omegaR - omegaLambda;
  return {
    h,
    h0PerSecond: kmPerSecPerMpcToPerSecond(p.h0),
    omegaGamma,
    omegaR,
    omegaLambda,
    omegaK: Math.abs(omegaK) < 1e-15 ? 0 : omegaK,
    omegaCDM: p.omegaM - p.omegaB,
  };
}

/** Validate ranges (physically sensible, and numerically supported by the integrators). */
export function validateParameters(p: CosmologyParameters): void {
  const issues: string[] = [];
  const check = (cond: boolean, msg: string) => cond || issues.push(msg);
  check(p.h0 >= 20 && p.h0 <= 150, 'H₀ must be between 20 and 150 km/s/Mpc');
  check(p.omegaM > 0.01 && p.omegaM <= 3, 'Ω_m must be between 0.01 and 3');
  check(p.omegaB >= 0 && p.omegaB <= p.omegaM, 'Ω_b must be between 0 and Ω_m');
  check(p.flat || (p.omegaLambda >= -1 && p.omegaLambda <= 3), 'Ω_Λ must be between −1 and 3');
  check(p.w >= -2 && p.w <= -1 / 3 + 1e-9, 'w must be between −2 and −1/3');
  check(p.tcmb > 0.1 && p.tcmb < 100, 'T_CMB must be between 0.1 K and 100 K');
  check(p.nEff >= 0 && p.nEff <= 10, 'N_eff must be between 0 and 10');
  check(p.ns > 0.5 && p.ns < 1.5, 'n_s must be between 0.5 and 1.5');
  check(p.sigma8 > 0 && p.sigma8 < 3, 'σ₈ must be between 0 and 3');
  const d = deriveParameters(p);
  if (p.flat) check(d.omegaLambda >= -1, 'Flat universe would need Ω_Λ < −1');
  if (issues.length === 0) {
    // The universe must expand monotonically from the Big Bang to a = 1, i.e. E²(a) > 0.
    for (let i = 0; i <= 2000; i++) {
      const a = Math.pow(10, -8 + (8 * i) / 2000);
      if (e2(d, p, a) <= 0) {
        issues.push(`These parameters give a universe that stops expanding before the reference epoch (E² ≤ 0 at a = ${a.toPrecision(3)})`);
        break;
      }
    }
  }
  if (issues.length) throw new ValidationError(`Invalid cosmological parameters: ${issues.join('; ')}`, issues);
}

/** E²(a) = H²/H₀² = Ω_r a⁻⁴ + Ω_m a⁻³ + Ω_k a⁻² + Ω_Λ a^{−3(1+w)}. */
export function e2(d: DerivedParameters, p: Pick<CosmologyParameters, 'omegaM' | 'w'>, a: number): number {
  return d.omegaR / a ** 4 + p.omegaM / a ** 3 + d.omegaK / (a * a) + d.omegaLambda * Math.pow(a, -3 * (1 + p.w));
}
