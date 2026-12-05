import { L_SUN, R_SUN, SIGMA_SB, type Citation, type ModelKind } from '@genesis/core';

export const EKER_2018: Citation = {
  id: 'eker2018',
  text: 'Eker et al. (2018), Interrelated main-sequence mass–luminosity, mass–radius and mass–effective temperature relations, MNRAS 479, 5491 — Tables 4 and 5',
  url: 'https://arxiv.org/abs/1807.02568',
};
export const KALIRAI_2008: Citation = {
  id: 'kalirai2008',
  text: 'Kalirai et al. (2008), The initial-final mass relation: direct constraints at the low-mass end, ApJ 676, 594 — M_f = 0.109 M_i + 0.394 M☉',
};

/** Solar effective temperature from L☉, R☉ (IAU nominal) via Stefan–Boltzmann: ≈ 5772 K. */
export const T_SUN = Math.pow(L_SUN / (4 * Math.PI * R_SUN * R_SUN * SIGMA_SB), 0.25);

/** Eker et al. (2018) Table 4: log L = a log M + b on six mass domains (0.179–31 M☉). */
const MLR: readonly { max: number; a: number; b: number }[] = [
  { max: 0.45, a: 2.028, b: -0.976 },
  { max: 0.72, a: 4.572, b: -0.102 },
  { max: 1.05, a: 5.743, b: -0.007 },
  { max: 2.4, a: 4.329, b: 0.01 },
  { max: 7, a: 3.967, b: 0.093 },
  { max: Infinity, a: 2.865, b: 1.105 },
];
export const MLR_RANGE: [number, number] = [0.179, 31];

export function mainSequenceLuminosity(mass: number): number {
  const lm = Math.log10(mass);
  const seg = MLR.find((s) => mass <= s.max)!;
  return Math.pow(10, seg.a * lm + seg.b);
}

export function effectiveTemperatureFromLR(lSun: number, rSun: number): number {
  return T_SUN * Math.pow(lSun, 0.25) / Math.sqrt(rSun);
}

export function radiusFromLT(lSun: number, teff: number): number {
  return Math.sqrt(lSun) * (T_SUN / teff) ** 2;
}

/**
 * Typical zero-age-to-mid main-sequence radius (R☉) and T_eff (K).
 * M ≤ 1.5: Eker MRR R = 0.438M² + 0.479M + 0.075, T from L and R.
 * M > 1.5: Eker MTR log T = −0.170(log M)² + 0.888 log M + 3.671, R from L and T.
 */
export function mainSequenceRadiusTemperature(mass: number): { radius: number; teff: number } {
  const L = mainSequenceLuminosity(mass);
  if (mass <= 1.5) {
    const R = 0.438 * mass * mass + 0.479 * mass + 0.075;
    return { radius: R, teff: effectiveTemperatureFromLR(L, R) };
  }
  const lm = Math.log10(mass);
  const T = Math.pow(10, -0.17 * lm * lm + 0.888 * lm + 3.671);
  return { radius: radiusFromLT(L, T), teff: T };
}

/**
 * Main-sequence lifetime t_MS ≈ 10 Gyr · (M/M☉)/(L/L☉): the fuel available scales with M and
 * the burn rate with L, calibrated to the Sun (≈ 10 Gyr). APPROXIMATION (factor ~2 for
 * very low and very high masses; floored at 3 Myr).
 */
export function mainSequenceLifetimeGyr(mass: number): number {
  // Floor of 3 Myr: real massive-star lifetimes saturate near the Eddington limit, which the
  // M/L scaling does not capture.
  return Math.max(0.003, (10 * mass) / mainSequenceLuminosity(mass));
}

export type StellarStage =
  | 'brown-dwarf'
  | 'main-sequence'
  | 'red-giant'
  | 'horizontal-branch'
  | 'asymptotic-giant'
  | 'red-supergiant'
  | 'white-dwarf'
  | 'neutron-star'
  | 'black-hole';

export const STAGE_LABELS: Record<StellarStage, string> = {
  'brown-dwarf': 'Brown dwarf',
  'main-sequence': 'Main sequence',
  'red-giant': 'Red giant',
  'horizontal-branch': 'Core helium burning',
  'asymptotic-giant': 'Asymptotic giant branch',
  'red-supergiant': 'Red supergiant',
  'white-dwarf': 'White dwarf',
  'neutron-star': 'Neutron star',
  'black-hole': 'Black hole',
};

export interface StellarState {
  readonly initialMass: number;
  readonly ageGyr: number;
  readonly stage: StellarStage;
  readonly mass: number;
  /** L☉ */
  readonly luminosity: number;
  /** R☉ */
  readonly radius: number;
  /** K */
  readonly teff: number;
  /** Nuclear burning currently active ("none" for remnants). */
  readonly fusion: string;
  readonly kind: ModelKind;
  readonly note: string;
}

/** Mass thresholds (solar metallicity, single stars). APPROXIMATION; real values depend on Z, rotation, binarity. */
export const HYDROGEN_BURNING_LIMIT = 0.075;
export const SUPERNOVA_THRESHOLD = 8;
export const BLACK_HOLE_THRESHOLD = 25;

/**
 * Evolutionary state of a single star of initial mass M at a given age.
 *
 * Main sequence: Eker (2018) relations. Post-main-sequence: phase durations as fractions of
 * t_MS (red giant ≈ 10%, core He burning ≈ 10%, AGB ≈ 1%; supergiant ≈ 10% for M ≥ 8 M☉)
 * with REPRESENTATIVE luminosities/temperatures, not evolutionary tracks. Remnants:
 * white dwarfs from the Kalirai (2008) initial–final mass relation and Mestel cooling
 * L ∝ M t^−7/5; neutron stars 1.4 M☉; black holes ≈ 0.3 M_i (crude, depends on mass loss).
 */
export function stellarState(initialMass: number, ageGyr: number): StellarState {
  const M = initialMass;
  if (M < HYDROGEN_BURNING_LIMIT) {
    // Brown dwarfs cool; deuterium burning briefly above ~0.013 M☉. Representative cooling law.
    const L = 1e-4 * Math.pow(M / 0.05, 2.6) * Math.pow(Math.max(ageGyr, 0.01), -1.3);
    const R = 0.1;
    return { initialMass: M, ageGyr, stage: 'brown-dwarf', mass: M, luminosity: L, radius: R, teff: effectiveTemperatureFromLR(L, R), fusion: M > 0.013 && ageGyr < 0.1 ? 'deuterium' : 'none', kind: 'approximation', note: 'Below the hydrogen-burning limit. Burrows-like cooling, representative values.' };
  }
  const tMS = mainSequenceLifetimeGyr(M);
  const L0 = mainSequenceLuminosity(M);
  const { radius, teff } = mainSequenceRadiusTemperature(M);
  const extrapolated = M < MLR_RANGE[0] || M > MLR_RANGE[1];
  if (ageGyr < tMS) {
    return {
      initialMass: M, ageGyr, stage: 'main-sequence', mass: M, luminosity: L0, radius, teff,
      fusion: M < 1.3 ? 'hydrogen (p–p chain)' : 'hydrogen (CNO cycle)',
      kind: 'approximation',
      note: extrapolated ? 'Eker (2018) relations EXTRAPOLATED outside 0.179–31 M☉.' : 'Empirical Eker (2018) main-sequence relations (mean values; no evolution within the MS).',
    };
  }
  const after = ageGyr - tMS;
  const giant = (stage: StellarStage, L: number, T: number, fusion: string, note: string): StellarState => ({
    initialMass: M, ageGyr, stage, mass: M, luminosity: L, radius: radiusFromLT(L, T), teff: T, fusion, kind: 'approximation',
    note: `Representative values for this phase, not an evolutionary track. ${note}`,
  });
  if (M >= SUPERNOVA_THRESHOLD) {
    if (after < 0.1 * tMS) return giant('red-supergiant', Math.max(L0, 1e5 * Math.pow(M / 15, 1.5)), 3600, 'helium → carbon, then C, Ne, O, Si shells', 'Core collapse follows after silicon burning builds an iron core.');
    if (M >= BLACK_HOLE_THRESHOLD) {
      const mbh = 0.3 * M;
      return { initialMass: M, ageGyr, stage: 'black-hole', mass: mbh, luminosity: 0, radius: (2 * 6.6743e-11 * mbh * 1.98840987e30) / (299792458 ** 2) / 6.957e8, teff: 0, fusion: 'none', kind: 'approximation', note: 'Remnant mass ≈ 0.3 M_initial (crude). Radius is the Schwarzschild radius.' };
    }
    return { initialMass: M, ageGyr, stage: 'neutron-star', mass: 1.4, luminosity: 0, radius: 12e3 / 6.957e8, teff: 0, fusion: 'none', kind: 'approximation', note: 'Canonical 1.4 M☉, 12 km neutron star after a core-collapse supernova.' };
  }
  if (M >= 0.5) {
    if (after < 0.1 * tMS) return giant('red-giant', 100 * Math.pow(M, 1.5), 4200, 'hydrogen shell around inert helium core', 'Low-mass giants climb the RGB to ≈ 2000 L☉ at the helium flash.');
    if (after < 0.2 * tMS) return giant('horizontal-branch', 50 * Math.pow(M, 1.2), 5000, 'helium → carbon + oxygen (triple-α) in the core', '');
    if (after < 0.21 * tMS) return giant('asymptotic-giant', 3000 * Math.pow(M, 1.2), 3300, 'H and He shell burning; s-process', 'Strong winds return enriched gas; planetary nebula follows.');
  }
  // White dwarf: Kalirai IFMR (0.5 M☉ floor ≈ helium WD for the lowest masses), Mestel cooling.
  const mwd = Math.min(1.38, M >= 0.5 ? 0.109 * M + 0.394 : 0.45);
  const cool = Math.max(after - 0.21 * tMS, 1e-4);
  const L = 1e-3 * (mwd / 0.6) * Math.pow(cool, -1.4);
  const R = 0.0126 * Math.pow(mwd / 0.6, -1 / 3);
  return { initialMass: M, ageGyr, stage: 'white-dwarf', mass: mwd, luminosity: L, radius: R, teff: effectiveTemperatureFromLR(L, R), fusion: 'none', kind: 'approximation', note: 'Kalirai (2008) initial–final mass relation; Mestel cooling L ∝ M t^−1.4.' };
}
