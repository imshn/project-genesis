import { AU, G, JULIAN_YEAR, L_SUN, M_EARTH, M_SUN, R_EARTH, R_SUN, SIGMA_SB } from '@genesis/core';

/** Earth's mass in Jupiter masses and vice versa (IAU 2015 nominal GM values). */
export const M_JUPITER_IN_EARTH = 1.26686534e17 / 3.986004e14; // ≈ 317.83

/**
 * Probabilistic mass–radius relation of Chen & Kipping (2017, ApJ 834, 17), mean relation:
 * R ∝ M^S with S = 0.279 (Terran, < 2.04 M⊕), 0.589 (Neptunian, < 0.414 M_J), −0.044 (Jovian,
 * < 0.080 M☉), normalised by R = 1.008 R⊕ at 1 M⊕ and continuous at the transitions.
 * STATISTICAL: the published intrinsic scatter is 4–14% (Terran) to 7–8% (Jovian).
 */
export function chenKippingRadius(massEarth: number): number {
  const t1 = 2.04;
  const t2 = 0.414 * M_JUPITER_IN_EARTH;
  const r1 = 1.008 * Math.pow(t1, 0.279);
  const r2 = r1 * Math.pow(t2 / t1, 0.589);
  if (massEarth <= t1) return 1.008 * Math.pow(massEarth, 0.279);
  if (massEarth <= t2) return r1 * Math.pow(massEarth / t1, 0.589);
  return r2 * Math.pow(massEarth / t2, -0.044);
}

/** Orbital period in years from Kepler's third law (planet mass neglected). ESTABLISHED. */
export function orbitalPeriodYears(aAU: number, starMassSun: number): number {
  return Math.sqrt((aAU * aAU * aAU) / starMassSun);
}

/** Stellar flux at distance a relative to Earth's (S/S⊕). ESTABLISHED inverse-square law. */
export function insolation(luminositySun: number, aAU: number): number {
  return luminositySun / (aAU * aAU);
}

/** Equilibrium temperature with Bond albedo A and full heat redistribution. ESTABLISHED (given A). */
export function equilibriumTemperature(luminositySun: number, aAU: number, albedo: number): number {
  const flux = (luminositySun * L_SUN) / (4 * Math.PI * (aAU * AU) ** 2);
  return Math.pow((flux * (1 - albedo)) / (4 * SIGMA_SB), 0.25);
}

/**
 * Grey-atmosphere greenhouse: T_s = T_eq (1 + 3τ/4)^{1/4} (Eddington approximation).
 * APPROXIMATION; τ is an assumed infrared optical depth (τ ≈ 0.83–1 reproduces Earth's 288 K).
 */
export function greenhouseSurfaceTemperature(tEq: number, tau: number): number {
  return tEq * Math.pow(1 + 0.75 * tau, 0.25);
}

/** Surface gravity in m/s². ESTABLISHED. */
export function surfaceGravity(massEarth: number, radiusEarth: number): number {
  return (G * massEarth * M_EARTH) / (radiusEarth * R_EARTH) ** 2;
}

/** Escape velocity in km/s. ESTABLISHED. */
export function escapeVelocity(massEarth: number, radiusEarth: number): number {
  return Math.sqrt((2 * G * massEarth * M_EARTH) / (radiusEarth * R_EARTH)) / 1000;
}

/** Bulk density in g/cm³. */
export function bulkDensity(massEarth: number, radiusEarth: number): number {
  return (massEarth * M_EARTH * 1000) / ((4 / 3) * Math.PI * (radiusEarth * R_EARTH * 100) ** 3);
}

export interface HabitableZone {
  /** Optimistic inner edge (recent Venus), AU. */
  readonly optimisticInner: number;
  /** Conservative inner edge (runaway greenhouse), AU. */
  readonly inner: number;
  /** Conservative outer edge (maximum greenhouse), AU. */
  readonly outer: number;
  /** Optimistic outer edge (early Mars), AU. */
  readonly optimisticOuter: number;
  /** Whether T_eff is inside the fit's 2600–7200 K range. */
  readonly valid: boolean;
}

/**
 * Habitable-zone boundaries of Kopparapu et al. (2013, ApJ 765, 131, Table 3):
 * S_eff = S_eff☉ + aT + bT² + cT³ + dT⁴ with T = T_eff − 5780 K, d = √(L/S_eff).
 * APPROXIMATION from a 1-D cloud-free climate model of an Earth-like planet.
 */
export function kopparapuHabitableZone(luminositySun: number, teff: number): HabitableZone {
  const coeffs = {
    recentVenus: [1.7753, 1.4316e-4, 2.9875e-9, -7.5702e-12, -1.1635e-15],
    runaway: [1.0512, 1.3242e-4, 1.5418e-8, -7.9895e-12, -1.8328e-15],
    maxGreenhouse: [0.3438, 5.8942e-5, 1.6558e-9, -3.0045e-12, -5.2983e-16],
    earlyMars: [0.3179, 5.4513e-5, 1.5313e-9, -2.7786e-12, -4.8997e-16],
  };
  const T = Math.min(7200, Math.max(2600, teff)) - 5780;
  const d = (c: number[]) => Math.sqrt(luminositySun / (c[0] + c[1] * T + c[2] * T * T + c[3] * T ** 3 + c[4] * T ** 4));
  return {
    optimisticInner: d(coeffs.recentVenus),
    inner: d(coeffs.runaway),
    outer: d(coeffs.maxGreenhouse),
    optimisticOuter: d(coeffs.earlyMars),
    valid: teff >= 2600 && teff <= 7200,
  };
}

/**
 * "Cosmic shoreline" (Zahnle & Catling 2017, ApJ 843, 122): bodies retain atmospheres when the
 * stellar insolation is below a line I ∝ v_esc⁴ in the I–v_esc plane. Calibrated here so Mars
 * (v_esc = 5.0 km/s, I = 0.43 I⊕) sits on the line. APPROXIMATION (empirical).
 */
export function retainsAtmosphere(insolationEarth: number, vEscKmS: number): boolean {
  return insolationEarth < 0.43 * Math.pow(vEscKmS / 5.0, 4);
}

/**
 * Time to spin down to synchronous rotation (Gladman et al. 1996):
 * t = ω a⁶ I Q / (3 G M*² k₂ R⁵), with I = 0.4 m R², Q = 100, k₂ = 0.3, ω₀ = 2π / 12 h.
 * APPROXIMATION: Q and k₂ are uncertain by an order of magnitude.
 */
export function tidalLockTimeYears(massEarth: number, radiusEarth: number, aAU: number, starMassSun: number): number {
  const m = massEarth * M_EARTH;
  const R = radiusEarth * R_EARTH;
  const a = aAU * AU;
  const Ms = starMassSun * M_SUN;
  const omega = (2 * Math.PI) / (12 * 3600);
  const t = (omega * a ** 6 * 0.4 * m * R * R * 100) / (3 * G * Ms * Ms * 0.3 * R ** 5);
  return t / JULIAN_YEAR;
}

/** Stellar radius in AU (for drawing and transit geometry). */
export const solarRadiiToAU = (r: number): number => (r * R_SUN) / AU;
