import type { Rng } from '@genesis/mathematics';

/**
 * Kroupa (2001, MNRAS 322, 231) initial mass function, ξ(m) ∝ m^−α with
 *   α = 0.3 (0.01–0.08 M☉), 1.3 (0.08–0.5 M☉), 2.3 (0.5–150 M☉),
 * continuous at the break masses. STATISTICAL model of stellar populations.
 */
const BREAKS = [0.01, 0.08, 0.5, 150];
const ALPHAS = [0.3, 1.3, 2.3];

/** Piece normalisations making ξ continuous (ξ = k_i m^−α_i). */
const K: number[] = (() => {
  const k = [1];
  for (let i = 1; i < ALPHAS.length; i++) k[i] = k[i - 1] * Math.pow(BREAKS[i], ALPHAS[i] - ALPHAS[i - 1]);
  return k;
})();

const powInt = (k: number, alpha: number, a: number, b: number, extra: number) => {
  // ∫_a^b k m^{extra−α} dm
  const e = extra - alpha + 1;
  return Math.abs(e) < 1e-12 ? k * Math.log(b / a) : (k * (Math.pow(b, e) - Math.pow(a, e))) / e;
};

export const IMF_MIN_MASS = BREAKS[0];
export const IMF_MAX_MASS = BREAKS[BREAKS.length - 1];

/** Number weight ∫ ξ dm and mass weight ∫ m ξ dm between m1 and m2. */
export function imfIntegral(m1: number, m2: number, moment: 0 | 1 = 0): number {
  let s = 0;
  for (let i = 0; i < ALPHAS.length; i++) {
    const a = Math.max(m1, BREAKS[i]);
    const b = Math.min(m2, BREAKS[i + 1]);
    if (b > a) s += powInt(K[i], ALPHAS[i], a, b, moment);
  }
  return s;
}

/** Mean stellar mass of the IMF (M☉). */
export function imfMeanMass(mMin = IMF_MIN_MASS, mMax = IMF_MAX_MASS): number {
  return imfIntegral(mMin, mMax, 1) / imfIntegral(mMin, mMax, 0);
}

/** Exact inverse-CDF sampling of the broken power law. */
export function sampleKroupa(rng: Rng, mMin = 0.08, mMax = IMF_MAX_MASS): number {
  const total = imfIntegral(mMin, mMax);
  let target = rng.next() * total;
  for (let i = 0; i < ALPHAS.length; i++) {
    const a = Math.max(mMin, BREAKS[i]);
    const b = Math.min(mMax, BREAKS[i + 1]);
    if (b <= a) continue;
    const w = powInt(K[i], ALPHAS[i], a, b, 0);
    if (target <= w || i === ALPHAS.length - 1) {
      const e = 1 - ALPHAS[i];
      const u = Math.min(1, target / w);
      return Math.pow(Math.pow(a, e) + u * (Math.pow(b, e) - Math.pow(a, e)), 1 / e);
    }
    target -= w;
  }
  return mMax;
}
