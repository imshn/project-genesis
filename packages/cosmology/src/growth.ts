import { adaptiveSimpson } from '@genesis/mathematics';
import type { FriedmannModel } from './friedmann.ts';

/**
 * Linear growth of matter density perturbations δ(a) = D(a) δ₀ in the sub-horizon,
 * pressureless (cold dark matter) limit:
 *
 *   δ̈ + 2H δ̇ = 4πG ρ_m δ   ⇔   d²D/dτ² + 2(ȧ/a) dD/dτ − (3/2) Ω_m a⁻³ D = 0   (τ = H₀t)
 *
 * The cosmology subsystem integrates this ODE together with a(τ). This module provides the
 * closed-form Heath (1977) integral used to validate it:
 *
 *   D(a) ∝ (5Ω_m/2) E(a) ∫₀^a da′ / (a′E(a′))³
 *
 * which is exact only for matter + curvature + cosmological constant (no radiation, w = −1).
 */
export function heathGrowth(model: FriedmannModel, a: number): number {
  const f = (x: number) => 1 / Math.pow(x * model.E(x), 3);
  const lower = 1e-6;
  // Below `lower` the integrand ∝ a^{3/2} in matter domination; integrate analytically.
  const head = (2 / 5) * Math.pow(lower, 2.5) / Math.pow(model.params.omegaM, 1.5);
  const tail = adaptiveSimpson(f, lower, a, 1e-14).value;
  return 2.5 * model.params.omegaM * model.E(a) * (head + tail);
}

/**
 * Logarithmic growth rate f = d ln D / d ln a, using the Linder (2005) fit f ≈ Ω_m(a)^γ with
 * γ = 0.55 + 0.05(1 + w(z=1)). Approximation, accurate to ~0.5% for wCDM.
 */
export function growthRateApprox(model: FriedmannModel, a: number): number {
  const gamma = 0.55 + 0.05 * (1 + model.params.w);
  return Math.pow(model.densityFractions(a).matter, gamma);
}
