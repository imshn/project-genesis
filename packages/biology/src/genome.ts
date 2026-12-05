import type { Rng } from '@genesis/mathematics';

/**
 * Genes are real numbers in [0, 1] mapped to traits. The trait ranges and trade-offs are model
 * choices (FICTIONAL calibration of a real mechanism: heritable variation + selection).
 */
export const GENES = ['size', 'predation', 'tempOpt', 'tempTolerance', 'speed', 'reproduction', 'hue'] as const;
export type GeneName = (typeof GENES)[number];
export type Genome = Float64Array;

export const GENE_COUNT = GENES.length;
export const gi = (g: GeneName) => GENES.indexOf(g);

export interface Phenotype {
  /** Body mass, g (0.1 g to 100 g). */
  readonly mass: number;
  /** 0 = pure phototroph, 1 = pure predator. */
  readonly predation: number;
  /** Temperature of best performance, K. */
  readonly tempOpt: number;
  /** Width of the thermal performance curve (1σ), K. */
  readonly tempTolerance: number;
  /** Body lengths per tick. */
  readonly speed: number;
  /** Fraction of maximum energy store at which the organism divides. */
  readonly reproduction: number;
  /** Neutral marker (no effect on fitness): drifts freely and colours the species. */
  readonly hue: number;
}

export function phenotype(g: Genome): Phenotype {
  return {
    mass: Math.pow(10, -1 + 3 * g[0]),
    predation: g[1],
    tempOpt: 230 + 150 * g[2],
    tempTolerance: 3 + 27 * g[3],
    speed: 0.2 + 2.8 * g[4],
    reproduction: 0.4 + 0.55 * g[5],
    hue: g[6],
  };
}

export function mutate(g: Genome, rng: Rng, sigma: number): Genome {
  const out = new Float64Array(g.length);
  for (let i = 0; i < g.length; i++) {
    const z = Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
    out[i] = Math.max(0, Math.min(1, g[i] + sigma * z));
  }
  return out;
}

/** Euclidean distance over the functional genes (the neutral hue marker is excluded). */
export function geneticDistance(a: Genome, b: Genome): number {
  let s = 0;
  for (let i = 0; i < GENE_COUNT - 1; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
}

export function genomeOf(values: Partial<Record<GeneName, number>>): Genome {
  const g = new Float64Array(GENE_COUNT).fill(0.5);
  for (const [k, v] of Object.entries(values)) g[gi(k as GeneName)] = v!;
  return g;
}
