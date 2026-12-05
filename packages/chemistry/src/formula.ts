import { element, isElementSymbol } from './elements.ts';

/** Element counts of a formula, e.g. Ca(OH)2 → {Ca:1, O:2, H:2}; charge in `charge`. */
export interface Composition {
  readonly counts: ReadonlyMap<string, number>;
  readonly charge: number;
}

export class FormulaError extends Error {}

/**
 * Parses a chemical formula: element symbols, integer subscripts, nested () and [] groups,
 * hydrate dots ("CuSO4·5H2O" or "CuSO4.5H2O"), and a trailing ionic charge written as
 * "^2+", "^-", "+" or "2-" after a caret, e.g. "SO4^2-", "NH4^+". Phase labels in parentheses
 * that are not formulas — (s), (l), (g), (aq) — are stripped.
 */
export function parseFormula(input: string): Composition {
  let s = input.trim().replace(/\((s|l|g|aq)\)$/i, '').trim();
  let charge = 0;
  const caret = s.indexOf('^');
  if (caret >= 0) {
    const m = /^(\d*)([+-])$/.exec(s.slice(caret + 1));
    if (!m) throw new FormulaError(`Bad charge in "${input}"`);
    charge = (m[1] ? Number(m[1]) : 1) * (m[2] === '+' ? 1 : -1);
    s = s.slice(0, caret);
  }
  const counts = new Map<string, number>();
  for (const part of s.split(/[·.*]/)) {
    const m = /^(\d*)(.*)$/.exec(part)!;
    const mult = m[1] ? Number(m[1]) : 1;
    const local = parseGroup(m[2], input);
    for (const [k, v] of local) counts.set(k, (counts.get(k) ?? 0) + v * mult);
  }
  if (counts.size === 0) throw new FormulaError(`Empty formula "${input}"`);
  return { counts, charge };
}

function parseGroup(s: string, original: string): Map<string, number> {
  const stack: Map<string, number>[] = [new Map()];
  let i = 0;
  const readNumber = () => {
    let j = i;
    while (j < s.length && s[j] >= '0' && s[j] <= '9') j++;
    const n = j > i ? Number(s.slice(i, j)) : 1;
    i = j;
    return n;
  };
  while (i < s.length) {
    const c = s[i];
    if (c === '(' || c === '[') {
      stack.push(new Map());
      i++;
    } else if (c === ')' || c === ']') {
      i++;
      const n = readNumber();
      const top = stack.pop();
      if (!top || stack.length === 0) throw new FormulaError(`Unbalanced brackets in "${original}"`);
      const into = stack[stack.length - 1];
      for (const [k, v] of top) into.set(k, (into.get(k) ?? 0) + v * n);
    } else if (c >= 'A' && c <= 'Z') {
      let sym = c;
      i++;
      while (i < s.length && s[i] >= 'a' && s[i] <= 'z') sym += s[i++];
      if (!isElementSymbol(sym)) throw new FormulaError(`Unknown element "${sym}" in "${original}"`);
      const n = readNumber();
      const top = stack[stack.length - 1];
      top.set(sym, (top.get(sym) ?? 0) + n);
    } else if (c === ' ') {
      i++;
    } else {
      throw new FormulaError(`Unexpected "${c}" in "${original}"`);
    }
  }
  if (stack.length !== 1) throw new FormulaError(`Unbalanced brackets in "${original}"`);
  return stack[0];
}

/** Molar mass in g/mol from standard atomic weights (PubChem/IUPAC). */
export function molarMass(formula: string | Composition): number {
  const c = typeof formula === 'string' ? parseFormula(formula) : formula;
  let m = 0;
  for (const [sym, n] of c.counts) m += element(sym).atomicMass * n;
  return m;
}

/** Hill-system formula string (C first, then H, then alphabetical; alphabetical if no C). */
export function hillFormula(counts: ReadonlyMap<string, number>): string {
  const keys = [...counts.keys()];
  const hasC = counts.has('C');
  keys.sort((a, b) => {
    if (hasC) {
      const rank = (k: string) => (k === 'C' ? 0 : k === 'H' ? 1 : 2);
      const d = rank(a) - rank(b);
      if (d !== 0) return d;
    }
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return keys.map((k) => k + (counts.get(k) === 1 ? '' : String(counts.get(k)))).join('');
}
