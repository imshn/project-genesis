import type { Citation } from '@genesis/core';
import { ELEMENT_ROWS } from './elements.data.ts';

/**
 * The 118 elements. Every property comes from a cited dataset (see `ELEMENT_SOURCES`); a
 * property that the source does not give is `null` and must be shown as "no data", never
 * guessed. Period, group and block are derived from Z by the Aufbau/IUPAC table layout,
 * which is exact for the standard 18-column table.
 */
export const ELEMENT_SOURCES: Record<string, Citation> = {
  pubchem: {
    id: 'pubchem-ptable',
    text: 'PubChem Periodic Table of Elements dataset (NCBI/NLM, public domain); values compiled from NIST, IUPAC CIAAW and the CRC Handbook of Chemistry and Physics.',
    url: 'https://pubchem.ncbi.nlm.nih.gov/ptable/',
  },
  pyykko: {
    id: 'pyykko-atsumi-2009',
    text: 'P. Pyykkö & M. Atsumi (2009), Molecular single-bond covalent radii for elements 1–118, Chem. Eur. J. 15, 186–197.',
    url: 'https://doi.org/10.1002/chem.200800987',
  },
};

export type ElementCategory =
  | 'Nonmetal' | 'Noble gas' | 'Alkali metal' | 'Alkaline earth metal' | 'Metalloid' | 'Halogen'
  | 'Post-transition metal' | 'Transition metal' | 'Lanthanide' | 'Actinide';

export interface ChemicalElement {
  readonly z: number;
  readonly symbol: string;
  readonly name: string;
  /** Standard atomic weight (u); for elements without stable isotopes, mass of the longest-lived isotope. */
  readonly atomicMass: number;
  readonly cpkColor: string | null;
  readonly electronConfiguration: string;
  /** Pauling electronegativity. */
  readonly electronegativity: number | null;
  /** Van der Waals radius, pm (PubChem "AtomicRadius"). */
  readonly vdwRadius: number | null;
  /** Single-bond covalent radius, pm (Pyykkö & Atsumi 2009). */
  readonly covalentRadius: number | null;
  /** First ionization energy, eV. */
  readonly ionizationEnergy: number | null;
  /** Electron affinity, eV. */
  readonly electronAffinity: number | null;
  readonly oxidationStates: readonly number[];
  /** Standard state at 298.15 K, 1 bar, as given by the source (may say "Expected to be …"). */
  readonly standardState: string;
  /** K at 1 atm. */
  readonly meltingPoint: number | null;
  /** K at 1 atm. */
  readonly boilingPoint: number | null;
  /** g/cm³ (gases at STP, also in g/cm³). */
  readonly density: number | null;
  readonly category: ElementCategory;
  /** Year of discovery; 'ancient' for elements known since antiquity. */
  readonly yearDiscovered: number | 'ancient' | null;
  readonly period: number;
  /** IUPAC group 1–18; null for the f-block (lanthanides La–Yb, actinides Ac–No). */
  readonly group: number | null;
  readonly block: 's' | 'p' | 'd' | 'f';
  /** Column/row in the 18-wide display table, with the f-block as rows 9–10. */
  readonly tableX: number;
  readonly tableY: number;
}

const PERIOD_STARTS = [1, 3, 11, 19, 37, 55, 87, 119];

export function periodOf(z: number): number {
  for (let p = 1; p < PERIOD_STARTS.length; p++) if (z < PERIOD_STARTS[p]) return p;
  throw new RangeError(`Z=${z} out of range`);
}

/**
 * Table placement from Z. The f-block is La–Yb (57–70) and Ac–No (89–102), with Lu and Lr in
 * group 3, following the IUPAC 2021 provisional recommendation.
 */
export function tablePosition(z: number): { period: number; group: number | null; block: 's' | 'p' | 'd' | 'f'; x: number; y: number } {
  const period = periodOf(z);
  const start = PERIOD_STARTS[period - 1];
  const len = PERIOD_STARTS[period] - start;
  const i = z - start; // 0-based index within the period
  if (period === 1) return z === 1 ? { period, group: 1, block: 's', x: 1, y: 1 } : { period, group: 18, block: 's', x: 18, y: 1 };
  if (len === 8) {
    const group = i < 2 ? i + 1 : i + 11;
    return { period, group, block: i < 2 ? 's' : 'p', x: group, y: period };
  }
  if (len === 18) {
    const group = i + 1;
    return { period, group, block: group <= 2 ? 's' : group <= 12 ? 'd' : 'p', x: group, y: period };
  }
  // 32-wide periods 6 and 7.
  if (i < 2) return { period, group: i + 1, block: 's', x: i + 1, y: period };
  if (i < 16) return { period, group: null, block: 'f', x: i + 2, y: period + 3 }; // La..Yb / Ac..No → rows 9/10, cols 4..17
  const group = i - 13; // Lu/Lr (i=16) → group 3
  return { period, group, block: group <= 12 ? 'd' : 'p', x: group, y: period };
}

function build(row: readonly unknown[]): ChemicalElement {
  const [z, symbol, name, mass, cpk, config, en, radius, ie, ea, ox, state, mp, bp, density, block, year, cov] = row as [
    number, string, string, number, string | null, string, number | null, number | null, number | null, number | null, number[], string,
    number | null, number | null, number | null, ElementCategory, number | 'ancient' | null, number | null,
  ];
  const pos = tablePosition(z);
  return {
    z, symbol, name, atomicMass: mass, cpkColor: cpk ? `#${cpk}` : null, electronConfiguration: config,
    electronegativity: en, vdwRadius: radius, covalentRadius: cov, ionizationEnergy: ie, electronAffinity: ea,
    oxidationStates: ox, standardState: state, meltingPoint: mp, boilingPoint: bp, density, category: block,
    yearDiscovered: year, period: pos.period, group: pos.group, block: pos.block, tableX: pos.x, tableY: pos.y,
  };
}

export const ELEMENTS: readonly ChemicalElement[] = ELEMENT_ROWS.map(build);
const BY_SYMBOL = new Map(ELEMENTS.map((e) => [e.symbol, e]));

export function element(symbolOrZ: string | number): ChemicalElement {
  const e = typeof symbolOrZ === 'number' ? ELEMENTS[symbolOrZ - 1] : BY_SYMBOL.get(symbolOrZ);
  if (!e) throw new RangeError(`Unknown element ${symbolOrZ}`);
  return e;
}

export function isElementSymbol(s: string): boolean {
  return BY_SYMBOL.has(s);
}

/**
 * Valence electrons of a main-group element (s + p electrons in the outermost shell);
 * for d/f-block elements, the group number capped at 12 (a convention, not a physical count).
 */
export function valenceElectrons(e: ChemicalElement): number {
  if (e.z === 2) return 2;
  if (e.group == null) return 3;
  if (e.group <= 2) return e.group;
  if (e.group >= 13) return e.group - 10;
  return e.group;
}

/** Phase at the given temperature and 1 atm from the tabulated melting/boiling points. */
export function phaseAt(e: { meltingPoint: number | null; boilingPoint: number | null }, kelvin: number): 'solid' | 'liquid' | 'gas' | 'unknown' {
  if (e.meltingPoint == null || e.boilingPoint == null) return 'unknown';
  if (kelvin < e.meltingPoint) return 'solid';
  if (kelvin < e.boilingPoint) return 'liquid';
  return 'gas';
}
