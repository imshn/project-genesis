/** Boltzmann constant, eV/K (CODATA 2018 exact). */
export const K_B_EV = 8.617333262e-5;
/** Mean activation energy of metabolism (Gillooly et al. 2001, Science 293, 2248). */
export const E_METABOLIC = 0.65;
export const T_REF = 293.15;

/**
 * Metabolic theory of ecology: B = B₀ M^{3/4} e^{−E/kT} (Kleiber 1932; Gillooly et al. 2001),
 * normalised to 1 for a 1 g organism at the reference temperature (293 K by default). The ecosystem
 * normalises at the planet's mean temperature, so a hot world's biosphere is not simply 17× hungrier
 * than Earth's (life there would be built from heat-adapted chemistry). APPROXIMATION.
 */
export function metabolicRate(massG: number, temperature: number, reference = T_REF): number {
  return Math.pow(massG, 0.75) * Math.exp((E_METABOLIC / K_B_EV) * (1 / reference - 1 / temperature));
}

/** Gaussian thermal performance curve, 1 at the optimum. APPROXIMATION (common TPC shape, symmetric). */
export function thermalPerformance(T: number, opt: number, tolerance: number): number {
  const d = (T - opt) / tolerance;
  return Math.exp(-0.5 * d * d);
}

/**
 * Specialist–generalist trade-off: a wider thermal niche lowers peak performance as
 * (σ_ref/σ)^0.35. FICTIONAL calibration of a widely assumed trade-off.
 */
export function generalistPenalty(tolerance: number): number {
  return Math.pow(8 / tolerance, 0.35);
}

/** Lifespan scales as M^{1/4} (allometric scaling), in ticks. APPROXIMATION. */
export function lifespanTicks(massG: number): number {
  return 400 * Math.pow(massG, 0.25);
}

/** Activation energy of photosynthesis (Allen, Gillooly & Brown 2005, Funct. Ecol. 19, 202). */
export const E_PHOTOSYNTHESIS = 0.32;

/** Temperature factor of photosynthetic uptake, e^{−E_p/kT} normalised at 293 K. APPROXIMATION. */
export function photosynthesisFactor(temperature: number, reference = T_REF): number {
  return Math.exp((E_PHOTOSYNTHESIS / K_B_EV) * (1 / reference - 1 / temperature));
}
