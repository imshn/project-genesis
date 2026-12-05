/**
 * Deterministic pseudo-random number generation.
 *
 * Generator: xoshiro128** (Blackman & Vigna, 2018) — 128-bit state, period 2^128 − 1,
 * passes BigCrush. Implemented with 32-bit integer arithmetic so results are
 * bit-identical across JavaScript engines.
 *
 * Seeding: string seeds are hashed with cyrb128 and expanded with SplitMix32 so that
 * nearby seeds give uncorrelated streams. Named sub-streams (`fork`) let every subsystem
 * own an independent stream, so adding randomness to one subsystem never changes another.
 */

export type RngState = readonly [number, number, number, number];

/** cyrb128 string hash → four 32-bit words. Public-domain hash by bryc. */
export function hashString128(input: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < input.length; i++) {
    const k = input.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** SplitMix32 step, used to expand/whiten seeds. */
export function splitMix32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

export class Rng {
  private s0: number;
  private s1: number;
  private s2: number;
  private s3: number;

  private constructor(state: RngState) {
    [this.s0, this.s1, this.s2, this.s3] = state;
    if ((this.s0 | this.s1 | this.s2 | this.s3) === 0) this.s0 = 1; // all-zero state is invalid
  }

  /** Create a generator from any string or integer seed. */
  static fromSeed(seed: string | number): Rng {
    const h = hashString128(String(seed));
    const mix = splitMix32(h[0] ^ h[1] ^ h[2] ^ h[3]);
    return new Rng([(h[0] ^ mix()) >>> 0, (h[1] ^ mix()) >>> 0, (h[2] ^ mix()) >>> 0, (h[3] ^ mix()) >>> 0]);
  }

  static fromState(state: RngState): Rng {
    return new Rng(state);
  }

  getState(): RngState {
    return [this.s0, this.s1, this.s2, this.s3];
  }

  /** Uniform unsigned 32-bit integer. */
  nextU32(): number {
    const result = Math.imul(rotl(Math.imul(this.s1, 5) >>> 0, 7), 9) >>> 0;
    const t = (this.s1 << 9) >>> 0;
    this.s2 = (this.s2 ^ this.s0) >>> 0;
    this.s3 = (this.s3 ^ this.s1) >>> 0;
    this.s1 = (this.s1 ^ this.s2) >>> 0;
    this.s0 = (this.s0 ^ this.s3) >>> 0;
    this.s2 = (this.s2 ^ t) >>> 0;
    this.s3 = rotl(this.s3, 11);
    return result;
  }

  /** Uniform double in [0, 1) with 53 bits of randomness. */
  next(): number {
    const hi = this.nextU32() >>> 5; // 27 bits
    const lo = this.nextU32() >>> 6; // 26 bits
    return (hi * 67108864 + lo) / 9007199254740992;
  }

  /** Uniform double in [min, max). */
  uniform(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [min, max] (inclusive), unbiased via rejection. */
  int(min: number, max: number): number {
    const range = max - min + 1;
    if (!Number.isInteger(range) || range <= 0 || range > 0x100000000) {
      throw new RangeError(`Rng.int: invalid range [${min}, ${max}]`);
    }
    const limit = 0x100000000 - (0x100000000 % range);
    let x: number;
    do x = this.nextU32();
    while (x >= limit);
    return min + (x % range);
  }

  /**
   * Derive an independent generator for a named purpose. The child depends only on this
   * generator's *current state* and the label, not on how many numbers are drawn later.
   */
  fork(label: string): Rng {
    const h = hashString128(label);
    return new Rng([
      (this.s0 ^ h[0]) >>> 0,
      (this.s1 ^ h[1]) >>> 0,
      (this.s2 ^ h[2]) >>> 0,
      (this.s3 ^ h[3]) >>> 0,
    ]).warm();
  }

  private warm(): this {
    for (let i = 0; i < 16; i++) this.nextU32();
    return this;
  }
}
