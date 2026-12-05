import { parseFormula, type Composition } from './formula.ts';

export interface BalancedEquation {
  readonly reactants: readonly { formula: string; coefficient: number }[];
  readonly products: readonly { formula: string; coefficient: number }[];
  /** Pretty string, e.g. "2 H2 + O2 → 2 H2O". */
  readonly text: string;
}

export class BalanceError extends Error {}

/**
 * Balances a reaction exactly with rational arithmetic: the coefficient vector is the
 * one-dimensional null space of the element (and charge) conservation matrix, scaled to the
 * smallest positive integers. Accepts "->", "→" or "=" between sides and "+" between species.
 * Fails if the null space is not one-dimensional (no balance, or several independent ones).
 */
export function balanceEquation(equation: string): BalancedEquation {
  const sides = equation.split(/->|→|=/);
  if (sides.length !== 2) throw new BalanceError('Write the reaction as "reactants -> products".');
  // Species are separated by "+"; with ionic charges ("^2+") the separator must have spaces.
  const split = (s: string) => s.split(s.includes('^') ? /\s+\+\s+/ : /\+/).map((x) => x.trim()).filter(Boolean);
  const left = split(sides[0]);
  const right = split(sides[1]);
  if (!left.length || !right.length) throw new BalanceError('Both sides need at least one species.');
  const species = [...left, ...right];
  const comps: Composition[] = species.map((f) => parseFormula(f.replace(/^\d+\s*/, '')));
  const rows: string[] = [...new Set(comps.flatMap((c) => [...c.counts.keys()]))];
  const hasCharge = comps.some((c) => c.charge !== 0);
  const m: bigint[][] = rows.map((el) => comps.map((c, j) => BigInt((c.counts.get(el) ?? 0) * (j < left.length ? 1 : -1))));
  if (hasCharge) m.push(comps.map((c, j) => BigInt(c.charge * (j < left.length ? 1 : -1))));
  const coeffs = nullVector(m, species.length);
  if (!coeffs) throw new BalanceError('This reaction cannot be balanced uniquely (check the species).');
  if (coeffs.some((c) => c <= 0n)) throw new BalanceError('No balance with all species on the given sides.');
  const names = species.map((f) => f.replace(/^\d+\s*/, ''));
  const fmt = (i: number) => (coeffs[i] === 1n ? names[i] : `${coeffs[i]} ${names[i]}`);
  const reactants = left.map((_, i) => ({ formula: names[i], coefficient: Number(coeffs[i]) }));
  const products = right.map((_, k) => ({ formula: names[left.length + k], coefficient: Number(coeffs[left.length + k]) }));
  const text = `${left.map((_, i) => fmt(i)).join(' + ')} → ${right.map((_, k) => fmt(left.length + k)).join(' + ')}`;
  return { reactants, products, text };
}

const gcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};

/** Fraction-free Gaussian elimination; returns the integer basis vector of a 1-D null space. */
function nullVector(matrix: bigint[][], n: number): bigint[] | null {
  const a = matrix.map((r) => r.slice());
  const pivots: number[] = [];
  let row = 0;
  for (let col = 0; col < n && row < a.length; col++) {
    const p = a.findIndex((r, i) => i >= row && r[col] !== 0n);
    if (p < 0) continue;
    [a[row], a[p]] = [a[p], a[row]];
    for (let i = 0; i < a.length; i++) {
      if (i === row || a[i][col] === 0n) continue;
      const f = a[i][col];
      const g = a[row][col];
      for (let k = 0; k < n; k++) a[i][k] = a[i][k] * g - a[row][k] * f;
      const d = a[i].reduce((acc, v) => gcd(acc, v), 0n);
      if (d > 1n) for (let k = 0; k < n; k++) a[i][k] /= d;
    }
    pivots.push(col);
    row++;
  }
  const free = [...Array(n).keys()].filter((c) => !pivots.includes(c));
  if (free.length !== 1) return null;
  const f = free[0];
  // x_f = L (lcm of pivot diagonals); x_pc = -a[r][f] * L / a[r][pc].
  let L = 1n;
  pivots.forEach((pc, r) => {
    const d = a[r][pc] < 0n ? -a[r][pc] : a[r][pc];
    L = (L * d) / gcd(L, d);
  });
  const x: bigint[] = new Array(n).fill(0n);
  x[f] = L;
  pivots.forEach((pc, r) => {
    x[pc] = (-a[r][f] * L) / a[r][pc];
  });
  let g = x.reduce((acc, v) => gcd(acc, v), 0n);
  if (g === 0n) return null;
  if (x[0] < 0n) g = -g;
  return x.map((v) => v / g);
}
