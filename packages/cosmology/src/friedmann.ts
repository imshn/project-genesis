import { adaptiveSimpson, brent } from '@genesis/mathematics';
import { G, C, MPC } from '@genesis/core';
import { deriveParameters, e2, type CosmologyParameters, type DerivedParameters } from './parameters.ts';

/**
 * Background (homogeneous) cosmology from the Friedmann equations.
 *
 *   (ȧ/a)² = H₀² E²(a)                                   (first Friedmann equation)
 *   ä/a   = −(H₀²/2) Σᵢ (1 + 3wᵢ) Ωᵢ a^{−3(1+wᵢ)}           (acceleration equation)
 *
 * Components: radiation (w = 1/3), matter (w = 0), curvature (w = −1/3, no acceleration
 * term), dark energy (constant w). Dimensionless time τ = H₀ t is used internally.
 */
export class FriedmannModel {
  readonly derived: DerivedParameters;
  constructor(readonly params: CosmologyParameters, derived?: DerivedParameters) {
    this.derived = derived ?? deriveParameters(params);
  }

  E(a: number): number {
    return Math.sqrt(Math.max(0, e2(this.derived, this.params, a)));
  }

  /** Hubble parameter in km/s/Mpc. */
  hubble(a: number): number {
    return this.params.h0 * this.E(a);
  }

  /** ä/(a H₀²): dimensionless acceleration per unit scale factor. */
  accelerationOverA(a: number): number {
    const d = this.derived;
    const w = this.params.w;
    return -0.5 * (2 * d.omegaR / a ** 4 + this.params.omegaM / a ** 3 + (1 + 3 * w) * d.omegaLambda * Math.pow(a, -3 * (1 + w)));
  }

  /** Deceleration parameter q = −ä a / ȧ². Negative means accelerating expansion. */
  deceleration(a: number): number {
    return -this.accelerationOverA(a) / (this.E(a) ** 2);
  }

  /** Density parameters as functions of a: Ωᵢ(a) = Ωᵢ a^{−3(1+wᵢ)} / E²(a). */
  densityFractions(a: number): { matter: number; radiation: number; darkEnergy: number; curvature: number } {
    const E2 = this.E(a) ** 2;
    const d = this.derived;
    return {
      matter: this.params.omegaM / a ** 3 / E2,
      radiation: d.omegaR / a ** 4 / E2,
      darkEnergy: (d.omegaLambda * Math.pow(a, -3 * (1 + this.params.w))) / E2,
      curvature: d.omegaK / (a * a) / E2,
    };
  }

  /** Critical density ρ_c = 3H²/(8πG) in kg/m³. */
  criticalDensity(a: number): number {
    const H = (this.hubble(a) * 1000) / MPC;
    return (3 * H * H) / (8 * Math.PI * G);
  }

  /** CMB/radiation temperature T = T₀/a (adiabatic expansion of a blackbody). */
  temperature(a: number): number {
    return this.params.tcmb / a;
  }

  /** Hubble radius c/H in Mpc. */
  hubbleRadiusMpc(a: number): number {
    return C / 1000 / this.hubble(a);
  }

  /**
   * Cosmic time τ(a) = H₀ t = ∫₀^a da′/(a′ E(a′)), valid while the universe is expanding.
   * The integral is done in ln a with adaptive Simpson; the segment a < a_min uses the
   * analytic radiation+matter solution (curvature and dark energy negligible there).
   */
  tauOfA(a: number, tol = 1e-12): number {
    const aMin = Math.min(1e-8, a);
    const early = this.earlyTau(aMin);
    if (a <= aMin) return early;
    const r = adaptiveSimpson((lna) => 1 / this.E(Math.exp(lna)), Math.log(aMin), Math.log(a), tol);
    return early + r.value;
  }

  /** Age in seconds at scale factor a (expanding branch). */
  ageSeconds(a: number): number {
    return this.tauOfA(a) / this.derived.h0PerSecond;
  }

  /** Inverse of tauOfA by Brent root finding (expanding branch only). */
  aOfTau(tau: number): number {
    let hi = 1;
    while (this.tauOfA(hi) < tau) hi *= 2;
    return brent((a) => this.tauOfA(a) - tau, 1e-12, hi, 1e-15);
  }

  /**
   * Exact radiation+matter solution (Ω_Λ, Ω_k neglected), used to start the integration:
   *   τ(a) = (4 a_eq² / (3√Ω_r)) [1 − (1 − y/2)√(1 + y)],  y = a/a_eq, a_eq = Ω_r/Ω_m.
   */
  earlyTau(a: number): number {
    const { omegaR } = this.derived;
    const omegaM = this.params.omegaM;
    if (omegaR === 0) return (2 / 3) * Math.pow(a, 1.5) / Math.sqrt(omegaM);
    const aEq = omegaR / omegaM;
    const y = a / aEq;
    if (y < 1e-4) {
      // series expansion avoids catastrophic cancellation: (4aeq²/3√Ωr)(3y²/8 − y³/8 + 9y⁴/128)
      return ((4 * aEq * aEq) / (3 * Math.sqrt(omegaR))) * ((3 * y * y) / 8 - (y * y * y) / 8 + (9 * y ** 4) / 128);
    }
    return ((4 * aEq * aEq) / (3 * Math.sqrt(omegaR))) * (1 - (1 - y / 2) * Math.sqrt(1 + y));
  }

  /** Comoving particle horizon χ_p(a) = c ∫ dt/a in units of c/H₀ (radiation-era start analytic). */
  earlyHorizon(a: number): number {
    const { omegaR } = this.derived;
    if (omegaR === 0) return 2 * Math.sqrt(a / this.params.omegaM);
    // ∫ da/(a² E) with E ≈ √(Ω_r a⁻⁴ + Ω_m a⁻³) = (2/Ω_m)(√(Ω_r + Ω_m a) − √Ω_r)
    return (2 / this.params.omegaM) * (Math.sqrt(omegaR + this.params.omegaM * a) - Math.sqrt(omegaR));
  }
}
