import type { Rng } from './rng.ts';

/**
 * Sampling from probability distributions. All samplers are stateless functions of the
 * supplied generator so the generator state fully determines the sequence (no hidden
 * caches), which keeps save/restore exact.
 */

/** Standard normal via the Marsaglia polar method. */
export function sampleNormal(rng: Rng, mean = 0, stdDev = 1): number {
  let u: number;
  let v: number;
  let s: number;
  do {
    u = rng.next() * 2 - 1;
    v = rng.next() * 2 - 1;
    s = u * u + v * v;
  } while (s >= 1 || s === 0);
  return mean + stdDev * u * Math.sqrt((-2 * Math.log(s)) / s);
}

export function sampleLogNormal(rng: Rng, mu: number, sigma: number): number {
  return Math.exp(sampleNormal(rng, mu, sigma));
}

export function sampleExponential(rng: Rng, rate: number): number {
  return -Math.log(1 - rng.next()) / rate;
}

/**
 * Poisson sampling. Knuth's multiplication method for λ < 30, otherwise the PTRS
 * transformed-rejection method (Hörmann 1993), which is exact (not a normal approximation).
 */
export function samplePoisson(rng: Rng, lambda: number): number {
  if (lambda < 0) throw new RangeError('lambda must be >= 0');
  if (lambda === 0) return 0;
  if (lambda < 30) {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= rng.next();
    } while (p > L);
    return k - 1;
  }
  const slam = Math.sqrt(lambda);
  const loglam = Math.log(lambda);
  const b = 0.931 + 2.53 * slam;
  const a = -0.059 + 0.02483 * b;
  const invalpha = 1.1239 + 1.1328 / (b - 3.4);
  const vr = 0.9277 - 3.6224 / (b - 2);
  for (;;) {
    const U = rng.next() - 0.5;
    const V = rng.next();
    const us = 0.5 - Math.abs(U);
    const k = Math.floor(((2 * a) / us + b) * U + lambda + 0.43);
    if (us >= 0.07 && V <= vr) return k;
    if (k < 0 || (us < 0.013 && V > us)) continue;
    if (Math.log(V) + Math.log(invalpha) - Math.log(a / (us * us) + b) <= -lambda + k * loglam - logGamma(k + 1)) {
      return k;
    }
  }
}

/**
 * Truncated power law p(x) ∝ x^(−alpha) on [xMin, xMax] by inverse-CDF sampling.
 * (Used later for stellar initial mass functions.)
 */
export function samplePowerLaw(rng: Rng, alpha: number, xMin: number, xMax: number): number {
  const u = rng.next();
  if (Math.abs(alpha - 1) < 1e-12) return xMin * Math.pow(xMax / xMin, u);
  const e = 1 - alpha;
  const a = Math.pow(xMin, e);
  const b = Math.pow(xMax, e);
  return Math.pow(a + u * (b - a), 1 / e);
}

/** Lanczos approximation of ln Γ(x), |relative error| < 2e-10 for x > 0. */
export function logGamma(x: number): number {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Plain Monte Carlo estimate of ∫ f over an axis-aligned box, with standard error. */
export function monteCarloIntegrate(
  rng: Rng,
  f: (x: number[]) => number,
  lower: readonly number[],
  upper: readonly number[],
  samples: number,
): { estimate: number; standardError: number } {
  const dim = lower.length;
  let volume = 1;
  for (let d = 0; d < dim; d++) volume *= upper[d] - lower[d];
  let mean = 0;
  let m2 = 0;
  const x = new Array<number>(dim);
  for (let i = 1; i <= samples; i++) {
    for (let d = 0; d < dim; d++) x[d] = rng.uniform(lower[d], upper[d]);
    const fx = f(x);
    const delta = fx - mean;
    mean += delta / i;
    m2 += delta * (fx - mean);
  }
  const variance = samples > 1 ? m2 / (samples - 1) : 0;
  return { estimate: volume * mean, standardError: volume * Math.sqrt(variance / samples) };
}

/**
 * Conjugate Bayesian update for a Beta(α, β) prior on a Bernoulli probability.
 */
export function betaBernoulliUpdate(
  prior: { alpha: number; beta: number },
  successes: number,
  failures: number,
): { alpha: number; beta: number; mean: number } {
  const alpha = prior.alpha + successes;
  const beta = prior.beta + failures;
  return { alpha, beta, mean: alpha / (alpha + beta) };
}
