import type { Citation } from '@genesis/core';
import { balanceEquation, type BalancedEquation } from './balance.ts';

export const R_GAS = 8.314462618; // J/(mol·K), CODATA 2018 exact (N_A·k_B)
export const T_STANDARD = 298.15;

export const THERMO_SOURCES: Record<string, Citation> = {
  codata: {
    id: 'codata-key-values-1989',
    text: 'J. D. Cox, D. D. Wagman & V. A. Medvedev (1989), CODATA Key Values for Thermodynamics, Hemisphere, New York.',
    url: 'https://www.codata.info/resources/databases/key1.html',
  },
  crc: {
    id: 'crc-standard-thermo',
    text: 'CRC Handbook of Chemistry and Physics, "Standard Thermodynamic Properties of Chemical Substances" (values at 298.15 K, 1 bar).',
  },
};

export type Phase = 's' | 'l' | 'g' | 'aq';

export interface SpeciesThermo {
  /** Formula with phase, e.g. "H2O(l)". */
  readonly key: string;
  readonly name: string;
  /** Standard enthalpy of formation at 298.15 K, kJ/mol. */
  readonly dHf: number;
  /** Standard molar entropy at 298.15 K, J/(mol·K). */
  readonly S: number;
  readonly source: 'codata' | 'crc';
}

/** Reference data at 298.15 K and 1 bar. MEASURED (cited); not extrapolated. */
export const SPECIES_THERMO: readonly SpeciesThermo[] = [
  { key: 'H2(g)', name: 'hydrogen', dHf: 0, S: 130.68, source: 'codata' },
  { key: 'O2(g)', name: 'oxygen', dHf: 0, S: 205.152, source: 'codata' },
  { key: 'N2(g)', name: 'nitrogen', dHf: 0, S: 191.609, source: 'codata' },
  { key: 'Cl2(g)', name: 'chlorine', dHf: 0, S: 223.081, source: 'codata' },
  { key: 'C(s)', name: 'graphite', dHf: 0, S: 5.74, source: 'codata' },
  { key: 'H2O(l)', name: 'water', dHf: -285.83, S: 69.95, source: 'codata' },
  { key: 'H2O(g)', name: 'water vapour', dHf: -241.826, S: 188.835, source: 'codata' },
  { key: 'CO2(g)', name: 'carbon dioxide', dHf: -393.51, S: 213.785, source: 'codata' },
  { key: 'CO(g)', name: 'carbon monoxide', dHf: -110.53, S: 197.66, source: 'codata' },
  { key: 'NH3(g)', name: 'ammonia', dHf: -45.94, S: 192.77, source: 'codata' },
  { key: 'HCl(g)', name: 'hydrogen chloride', dHf: -92.31, S: 186.902, source: 'codata' },
  { key: 'SO2(g)', name: 'sulfur dioxide', dHf: -296.81, S: 248.223, source: 'codata' },
  { key: 'CH4(g)', name: 'methane', dHf: -74.6, S: 186.3, source: 'crc' },
  { key: 'C2H6(g)', name: 'ethane', dHf: -84.0, S: 229.2, source: 'crc' },
  { key: 'C2H4(g)', name: 'ethylene', dHf: 52.4, S: 219.3, source: 'crc' },
  { key: 'C2H2(g)', name: 'acetylene', dHf: 227.4, S: 200.9, source: 'crc' },
  { key: 'CH3OH(l)', name: 'methanol', dHf: -239.2, S: 126.8, source: 'crc' },
  { key: 'C2H5OH(l)', name: 'ethanol', dHf: -277.6, S: 160.7, source: 'crc' },
  { key: 'CH3COOH(l)', name: 'acetic acid', dHf: -484.3, S: 159.8, source: 'crc' },
  { key: 'HCHO(g)', name: 'formaldehyde', dHf: -108.6, S: 218.8, source: 'crc' },
  { key: 'HCN(g)', name: 'hydrogen cyanide', dHf: 135.1, S: 201.8, source: 'crc' },
  { key: 'C6H12O6(s)', name: 'glucose', dHf: -1273.3, S: 209.2, source: 'crc' },
  { key: 'C2H5NO2(s)', name: 'glycine', dHf: -528.5, S: 103.5, source: 'crc' },
  { key: 'NO(g)', name: 'nitric oxide', dHf: 91.3, S: 210.8, source: 'crc' },
  { key: 'NO2(g)', name: 'nitrogen dioxide', dHf: 33.2, S: 240.1, source: 'crc' },
  { key: 'O3(g)', name: 'ozone', dHf: 142.7, S: 238.9, source: 'crc' },
  { key: 'H2O2(l)', name: 'hydrogen peroxide', dHf: -187.8, S: 109.6, source: 'crc' },
  { key: 'H2S(g)', name: 'hydrogen sulfide', dHf: -20.6, S: 205.8, source: 'crc' },
  { key: 'Fe(s)', name: 'iron', dHf: 0, S: 27.3, source: 'crc' },
  { key: 'Fe2O3(s)', name: 'haematite', dHf: -824.2, S: 87.4, source: 'crc' },
  { key: 'Si(s)', name: 'silicon', dHf: 0, S: 18.8, source: 'crc' },
  { key: 'SiO2(s)', name: 'quartz', dHf: -910.7, S: 41.5, source: 'crc' },
  { key: 'Mg(s)', name: 'magnesium', dHf: 0, S: 32.7, source: 'crc' },
  { key: 'MgO(s)', name: 'magnesium oxide', dHf: -601.6, S: 27.0, source: 'crc' },
  { key: 'Ca(s)', name: 'calcium', dHf: 0, S: 41.6, source: 'crc' },
  { key: 'CaO(s)', name: 'lime', dHf: -634.9, S: 38.1, source: 'crc' },
  { key: 'CaCO3(s)', name: 'calcite', dHf: -1207.6, S: 91.7, source: 'crc' },
  { key: 'Na(s)', name: 'sodium', dHf: 0, S: 51.3, source: 'crc' },
  { key: 'NaCl(s)', name: 'halite', dHf: -411.2, S: 72.1, source: 'crc' },
  { key: 'S(s)', name: 'sulfur (rhombic)', dHf: 0, S: 32.1, source: 'crc' },
];

const BY_KEY = new Map(SPECIES_THERMO.map((s) => [s.key, s]));

/** Looks up "H2O(l)"; a bare formula picks the first listed phase (gas before liquid for H2O is not guaranteed). */
export function speciesThermo(key: string): SpeciesThermo | undefined {
  const hit = BY_KEY.get(key);
  if (hit) return hit;
  if (/\((s|l|g|aq)\)$/.test(key)) return undefined;
  return SPECIES_THERMO.find((s) => s.key.replace(/\((s|l|g|aq)\)$/, '') === key);
}

export interface ReactionThermo {
  readonly equation: BalancedEquation;
  /** kJ/mol of reaction as written. */
  readonly dH: number;
  /** J/(mol·K). */
  readonly dS: number;
  /** kJ/mol at temperature T. */
  readonly dG: number;
  readonly temperature: number;
  /** Thermodynamic equilibrium constant K = exp(−ΔG/RT) (activities; gases in bar). */
  readonly K: number;
  /** Change in moles of gas, Δn_gas. */
  readonly dnGas: number;
  /** Species whose data are missing (if any, the numbers are NaN). */
  readonly missing: readonly string[];
  /** True when T ≠ 298.15 K: ΔH and ΔS are held at their 298 K values (Ellingham approximation). */
  readonly extrapolated: boolean;
}

/**
 * Reaction thermodynamics from tabulated formation data (Hess's law). Every species must carry a
 * phase, e.g. "CH4(g) + 2 O2(g) -> CO2(g) + 2 H2O(l)"; coefficients are balanced automatically.
 * ESTABLISHED at 298.15 K; APPROXIMATION at other T (ΔCp neglected).
 */
export function reactionThermo(equation: string, temperature = T_STANDARD): ReactionThermo {
  const balanced = balanceEquation(equation);
  let dH = 0;
  let dS = 0;
  let dnGas = 0;
  const missing: string[] = [];
  const add = (formula: string, nu: number) => {
    const s = speciesThermo(formula);
    if (!s) {
      missing.push(formula);
      return;
    }
    dH += nu * s.dHf;
    dS += nu * s.S;
    if (s.key.endsWith('(g)')) dnGas += nu;
  };
  for (const r of balanced.reactants) add(r.formula, -r.coefficient);
  for (const p of balanced.products) add(p.formula, p.coefficient);
  if (missing.length) return { equation: balanced, dH: NaN, dS: NaN, dG: NaN, temperature, K: NaN, dnGas, missing, extrapolated: false };
  const dG = dH - (temperature * dS) / 1000;
  const K = Math.exp((-dG * 1000) / (R_GAS * temperature));
  return { equation: balanced, dH, dS, dG, temperature, K, dnGas, missing, extrapolated: Math.abs(temperature - T_STANDARD) > 0.01 };
}

/**
 * Equilibrium composition of an ideal-gas reaction at constant T and total pressure P (bar),
 * solving K = Π (x_i P)^ν_i for the extent ξ by bisection. Condensed species have unit activity
 * and are excluded from the mole fractions. ESTABLISHED for ideal gases.
 */
export function gasEquilibrium(
  thermo: ReactionThermo,
  initial: Record<string, number>,
  pressureBar = 1,
): { extent: number; moles: Record<string, number> } {
  const nu = new Map<string, number>();
  for (const r of thermo.equation.reactants) nu.set(r.formula, -r.coefficient);
  for (const p of thermo.equation.products) nu.set(p.formula, p.coefficient);
  const gas = [...nu.keys()].filter((k) => speciesThermo(k)?.key.endsWith('(g)'));
  const n0 = (k: string) => initial[k] ?? 0;
  let lo = -Infinity;
  let hi = Infinity;
  for (const [k, v] of nu) {
    const lim = -n0(k) / v; // ξ where species k runs out
    if (v < 0) hi = Math.min(hi, lim);
    else lo = Math.max(lo, lim);
  }
  const lnK = Math.log(thermo.K);
  const f = (xi: number) => {
    const n = (k: string) => n0(k) + (nu.get(k) ?? 0) * xi;
    const total = gas.reduce((acc, k) => acc + n(k), 0);
    let q = 0;
    for (const k of gas) q += (nu.get(k) ?? 0) * Math.log(Math.max(n(k), 1e-300) / total * pressureBar);
    return q - lnK;
  };
  // f increases monotonically with ξ (reaction quotient grows as products form).
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  const extent = (lo + hi) / 2;
  const moles: Record<string, number> = {};
  for (const k of nu.keys()) moles[k] = n0(k) + (nu.get(k) ?? 0) * extent;
  return { extent, moles };
}
