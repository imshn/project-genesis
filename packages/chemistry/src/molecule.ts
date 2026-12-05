import { Rng } from '@genesis/mathematics';
import { element, valenceElectrons } from './elements.ts';
import { hillFormula, molarMass } from './formula.ts';

export interface MoleculeSpec {
  readonly name: string;
  readonly atoms: readonly string[];
  /** [i, j, order] with order 1, 2 or 3 (1.5 for aromatic). */
  readonly bonds: readonly (readonly [number, number, number])[];
  /** Net charge of the species. */
  readonly charge?: number;
  /** Formal charge per atom (index → charge) where it differs from zero. */
  readonly formalCharges?: Readonly<Record<number, number>>;
}

export interface MoleculeGeometry {
  readonly spec: MoleculeSpec;
  /** Å, xyz per atom. */
  readonly positions: Float64Array;
  /** Lone-pair counts per atom. */
  readonly lonePairs: readonly number[];
  readonly formula: string;
  readonly molarMass: number;
  /** Equilibrium bond lengths used, Å. */
  readonly bondLengths: readonly number[];
  readonly converged: boolean;
}

/** Single-bond covalent radius (Å) with a fallback of 1.5 Å for elements without data. */
function covalentRadius(sym: string): number {
  const r = element(sym).covalentRadius;
  return r == null ? 1.5 : r / 100;
}

/**
 * Bond length estimate: sum of Pyykkö single-bond radii, shortened for multiple bonds by the
 * empirical factors 0.87 (double) and 0.78 (triple). APPROXIMATION, typically within 3 pm for
 * C, N, O compounds (e.g. C–C 150 vs 154 pm, C=C 130 vs 134, C≡C 117 vs 120).
 */
export function bondLength(a: string, b: string, order: number): number {
  const sum = covalentRadius(a) + covalentRadius(b);
  const f = order >= 3 ? 0.78 : order >= 2 ? 0.87 : order > 1 ? 0.93 : 1;
  return sum * f;
}

/** Pauling electronegativity difference and the conventional bond classification. */
export function bondPolarity(a: string, b: string): { delta: number | null; kind: 'nonpolar covalent' | 'polar covalent' | 'ionic' | 'unknown' } {
  const ea = element(a).electronegativity;
  const eb = element(b).electronegativity;
  if (ea == null || eb == null) return { delta: null, kind: 'unknown' };
  const delta = Math.abs(ea - eb);
  return { delta, kind: delta < 0.4 ? 'nonpolar covalent' : delta < 1.7 ? 'polar covalent' : 'ionic' };
}

/**
 * Lone pairs on an atom: (valence electrons − bonding electrons it supplies − formal charge)/2.
 * Uses the octet/Lewis model. APPROXIMATION.
 */
export function lonePairCount(sym: string, bondOrderSum: number, formalCharge = 0): number {
  return Math.max(0, Math.floor((valenceElectrons(element(sym)) - bondOrderSum - formalCharge) / 2));
}

/**
 * VSEPR-style geometry: bonds are springs at their estimated lengths; around every atom with two
 * or more neighbours, the directions of its electron domains (bonds, with multiple bonds counted
 * once, and lone pairs) repel each other. Lone pairs repel more strongly than bonding pairs
 * (weights from VSEPR's LP–LP > LP–BP > BP–BP rule, tuned so H2O ≈ 104.5° and NH3 ≈ 107°).
 * APPROXIMATION: qualitative molecular shape, not a quantum-chemical optimisation.
 */
export function buildGeometry(spec: MoleculeSpec, seed = 1): MoleculeGeometry {
  const n = spec.atoms.length;
  const neighbors: number[][] = spec.atoms.map(() => []);
  const orderSum = new Array(n).fill(0);
  for (const [i, j, o] of spec.bonds) {
    neighbors[i].push(j);
    neighbors[j].push(i);
    orderSum[i] += o;
    orderSum[j] += o;
  }
  const lonePairs = spec.atoms.map((s, i) => lonePairCount(s, Math.round(orderSum[i]), spec.formalCharges?.[i] ?? 0));
  // Particles: atoms 0..n-1, then lone pairs of centre atoms.
  const lpOwner: number[] = [];
  spec.atoms.forEach((_, i) => {
    if (neighbors[i].length >= 2)
      for (let k = 0; k < lonePairs[i]; k++) lpOwner.push(i);
  });
  const m = n + lpOwner.length;
  const rng = Rng.fromSeed(`molecule:${spec.name}:${seed}`);
  const p = new Float64Array(3 * m);
  // Breadth-first initial placement with random directions; small z jitter keeps planar molecules planar.
  const placed = new Array(n).fill(false);
  const queue = [0];
  placed[0] = true;
  while (queue.length) {
    const i = queue.shift()!;
    for (const j of neighbors[i]) {
      if (placed[j]) continue;
      const th = rng.uniform(0, 2 * Math.PI);
      const z = rng.uniform(-0.3, 0.3);
      const L = 1.2;
      p[3 * j] = p[3 * i] + L * Math.cos(th);
      p[3 * j + 1] = p[3 * i + 1] + L * Math.sin(th);
      p[3 * j + 2] = p[3 * i + 2] + z;
      placed[j] = true;
      queue.push(j);
    }
  }
  for (let i = 0; i < n; i++) if (!placed[i]) for (let k = 0; k < 3; k++) p[3 * i + k] = rng.uniform(-3, 3);
  lpOwner.forEach((o, k) => {
    const q = n + k;
    p[3 * q] = p[3 * o] + rng.uniform(-0.5, 0.5);
    p[3 * q + 1] = p[3 * o + 1] + rng.uniform(-0.5, 0.5);
    p[3 * q + 2] = p[3 * o + 2] + rng.uniform(-0.5, 0.5);
  });
  const springs: [number, number, number][] = spec.bonds.map(([i, j, o]) => [i, j, bondLength(spec.atoms[i], spec.atoms[j], o)]);
  lpOwner.forEach((o, k) => springs.push([o, n + k, 0.5]));
  const domains: number[][] = spec.atoms.map((_, i) => [...neighbors[i]]);
  lpOwner.forEach((o, k) => domains[o].push(n + k));
  const isLP = (q: number) => q >= n;
  const W_BB = 1, W_LB = 1.35, W_LL = 1.6;
  const pairs: [number, number, number, number][] = []; // centre, a, b, weight
  domains.forEach((d, c) => {
    if (d.length < 2) return;
    for (let a = 0; a < d.length; a++)
      for (let b = a + 1; b < d.length; b++) {
        const lp = Number(isLP(d[a])) + Number(isLP(d[b]));
        pairs.push([c, d[a], d[b], lp === 0 ? W_BB : lp === 1 ? W_LB : W_LL]);
      }
  });
  // Weak non-bonded repulsion between atoms further than two bonds apart.
  const near = spec.atoms.map(() => new Set<number>());
  spec.atoms.forEach((_, i) => {
    near[i].add(i);
    for (const j of neighbors[i]) {
      near[i].add(j);
      for (const k of neighbors[j]) near[i].add(k);
    }
  });
  const KB = 20, KA = 0.05, KN = 0.5, RN = 2.2;
  const grad = new Float64Array(3 * m);
  const energy = (x: Float64Array, g: Float64Array | null): number => {
    let e = 0;
    if (g) g.fill(0);
    for (const [i, j, r0] of springs) {
      const dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
      const r = Math.hypot(dx, dy, dz) || 1e-9;
      e += KB * (r - r0) ** 2;
      if (g) {
        const f = (2 * KB * (r - r0)) / r;
        g[3 * i] += f * dx; g[3 * i + 1] += f * dy; g[3 * i + 2] += f * dz;
        g[3 * j] -= f * dx; g[3 * j + 1] -= f * dy; g[3 * j + 2] -= f * dz;
      }
    }
    for (const [c, a, b, w] of pairs) {
      const ua = [x[3 * a] - x[3 * c], x[3 * a + 1] - x[3 * c + 1], x[3 * a + 2] - x[3 * c + 2]];
      const ub = [x[3 * b] - x[3 * c], x[3 * b + 1] - x[3 * c + 1], x[3 * b + 2] - x[3 * c + 2]];
      const ra = Math.hypot(ua[0], ua[1], ua[2]) || 1e-9;
      const rb = Math.hypot(ub[0], ub[1], ub[2]) || 1e-9;
      for (let k = 0; k < 3; k++) { ua[k] /= ra; ub[k] /= rb; }
      const v = [ua[0] - ub[0], ua[1] - ub[1], ua[2] - ub[2]];
      const v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2] + 1e-6;
      e += (KA * w) / (v2 * v2);
      if (g) {
        const s = (-4 * KA * w) / (v2 * v2 * v2);
        const gua = [s * v[0], s * v[1], s * v[2]];
        const gub = [-gua[0], -gua[1], -gua[2]];
        const proj = (u: number[], gu: number[], r: number) => {
          const d = u[0] * gu[0] + u[1] * gu[1] + u[2] * gu[2];
          return [(gu[0] - u[0] * d) / r, (gu[1] - u[1] * d) / r, (gu[2] - u[2] * d) / r];
        };
        const ga = proj(ua, gua, ra);
        const gb = proj(ub, gub, rb);
        for (let k = 0; k < 3; k++) {
          g[3 * a + k] += ga[k];
          g[3 * b + k] += gb[k];
          g[3 * c + k] -= ga[k] + gb[k];
        }
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        if (near[i].has(j)) continue;
        const dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
        const r = Math.hypot(dx, dy, dz) || 1e-9;
        if (r >= RN) continue;
        e += KN * (RN - r) ** 2;
        if (g) {
          const f = (-2 * KN * (RN - r)) / r;
          g[3 * i] += f * dx; g[3 * i + 1] += f * dy; g[3 * i + 2] += f * dz;
          g[3 * j] -= f * dx; g[3 * j + 1] -= f * dy; g[3 * j + 2] -= f * dz;
        }
      }
    return e;
  };
  // FIRE minimiser (Bitzek et al. 2006, PRL 97, 170201).
  const v = new Float64Array(3 * m);
  let dt = 0.02;
  let alpha = 0.1;
  let positiveSteps = 0;
  let converged = false;
  energy(p, grad);
  for (let it = 0; it < 20000; it++) {
    let gmax = 0;
    for (let k = 0; k < 3 * m; k++) gmax = Math.max(gmax, Math.abs(grad[k]));
    if (gmax < 1e-6) {
      converged = true;
      break;
    }
    let P = 0, vn = 0, fn = 0;
    for (let k = 0; k < 3 * m; k++) {
      P -= grad[k] * v[k];
      vn += v[k] * v[k];
      fn += grad[k] * grad[k];
    }
    vn = Math.sqrt(vn);
    fn = Math.sqrt(fn) || 1e-30;
    for (let k = 0; k < 3 * m; k++) v[k] = (1 - alpha) * v[k] - (alpha * vn * grad[k]) / fn;
    if (P > 0) {
      if (++positiveSteps > 5) {
        dt = Math.min(dt * 1.1, 0.1);
        alpha *= 0.99;
      }
    } else {
      positiveSteps = 0;
      dt *= 0.5;
      alpha = 0.1;
      v.fill(0);
    }
    for (let k = 0; k < 3 * m; k++) {
      v[k] -= dt * grad[k];
      p[k] += dt * v[k];
    }
    energy(p, grad);
  }
  // Centre the molecule on its centre of mass.
  const masses = spec.atoms.map((s) => element(s).atomicMass);
  const M = masses.reduce((a, b) => a + b, 0);
  const com = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) com[k] += (masses[i] * p[3 * i + k]) / M;
  const positions = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) positions[3 * i + k] = p[3 * i + k] - com[k];
  const counts = new Map<string, number>();
  for (const s of spec.atoms) counts.set(s, (counts.get(s) ?? 0) + 1);
  const formula = hillFormula(counts);
  return { spec, positions, lonePairs, formula, molarMass: molarMass(formula), bondLengths: springs.slice(0, spec.bonds.length).map((s) => s[2]), converged };
}

export function bondAngle(g: MoleculeGeometry, a: number, centre: number, b: number): number {
  const p = g.positions;
  const u = [p[3 * a] - p[3 * centre], p[3 * a + 1] - p[3 * centre + 1], p[3 * a + 2] - p[3 * centre + 2]];
  const v = [p[3 * b] - p[3 * centre], p[3 * b + 1] - p[3 * centre + 1], p[3 * b + 2] - p[3 * centre + 2]];
  const d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return (Math.acos(Math.max(-1, Math.min(1, d / (Math.hypot(u[0], u[1], u[2]) * Math.hypot(v[0], v[1], v[2]))))) * 180) / Math.PI;
}

const S = (name: string, atoms: string, bonds: [number, number, number][], extra: Partial<MoleculeSpec> = {}): MoleculeSpec => ({
  name,
  atoms: atoms.split(' '),
  bonds,
  ...extra,
});

/** A small library of molecules for the lab and the prebiotic-chemistry model. */
export const MOLECULES: readonly MoleculeSpec[] = [
  S('hydrogen', 'H H', [[0, 1, 1]]),
  S('oxygen', 'O O', [[0, 1, 2]]),
  S('nitrogen', 'N N', [[0, 1, 3]]),
  S('water', 'O H H', [[0, 1, 1], [0, 2, 1]]),
  S('carbon dioxide', 'C O O', [[0, 1, 2], [0, 2, 2]]),
  S('methane', 'C H H H H', [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]]),
  S('ammonia', 'N H H H', [[0, 1, 1], [0, 2, 1], [0, 3, 1]]),
  S('ammonium', 'N H H H H', [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]], { charge: 1, formalCharges: { 0: 1 } }),
  S('boron trifluoride', 'B F F F', [[0, 1, 1], [0, 2, 1], [0, 3, 1]]),
  S('sulfur dioxide', 'S O O', [[0, 1, 2], [0, 2, 2]]),
  S('sulfur hexafluoride', 'S F F F F F F', [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1]]),
  S('hydrogen cyanide', 'H C N', [[0, 1, 1], [1, 2, 3]]),
  S('formaldehyde', 'C O H H', [[0, 1, 2], [0, 2, 1], [0, 3, 1]]),
  S('acetylene', 'C C H H', [[0, 1, 3], [0, 2, 1], [1, 3, 1]]),
  S('ethylene', 'C C H H H H', [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]]),
  S('ethane', 'C C H H H H H H', [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [1, 7, 1]]),
  S('methanol', 'C O H H H H', [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1]]),
  S('ethanol', 'C C O H H H H H H', [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [1, 6, 1], [1, 7, 1], [2, 8, 1]]),
  S('glycine', 'N C C O O H H H H H', [[0, 1, 1], [1, 2, 1], [2, 3, 2], [2, 4, 1], [0, 5, 1], [0, 6, 1], [1, 7, 1], [1, 8, 1], [4, 9, 1]]),
  S('benzene', 'C C C C C C H H H H H H', [[0, 1, 1.5], [1, 2, 1.5], [2, 3, 1.5], [3, 4, 1.5], [4, 5, 1.5], [5, 0, 1.5], [0, 6, 1], [1, 7, 1], [2, 8, 1], [3, 9, 1], [4, 10, 1], [5, 11, 1]]),
];

export function moleculeSpec(name: string): MoleculeSpec {
  const m = MOLECULES.find((x) => x.name === name);
  if (!m) throw new RangeError(`Unknown molecule ${name}`);
  return m;
}
