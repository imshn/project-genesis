import { describe, expect, it } from 'vitest';
import { Rng, sampleNormal, samplePoisson, samplePowerLaw, monteCarloIntegrate, RunningStats, betaBernoulliUpdate, logGamma } from '../src/index.ts';

describe('Rng (xoshiro128**)', () => {
  it('is deterministic for a given seed', () => {
    const a = Rng.fromSeed('genesis');
    const b = Rng.fromSeed('genesis');
    for (let i = 0; i < 1000; i++) expect(a.nextU32()).toBe(b.nextU32());
  });

  it('gives different streams for different seeds', () => {
    const a = Rng.fromSeed('genesis-1');
    const b = Rng.fromSeed('genesis-2');
    let same = 0;
    for (let i = 0; i < 100; i++) if (a.nextU32() === b.nextU32()) same++;
    expect(same).toBeLessThan(2);
  });

  it('restores exactly from saved state', () => {
    const a = Rng.fromSeed(42);
    for (let i = 0; i < 37; i++) a.next();
    const b = Rng.fromState(a.getState());
    for (let i = 0; i < 100; i++) expect(b.next()).toBe(a.next());
  });

  it('forks independent, reproducible child streams', () => {
    const root = Rng.fromSeed('x');
    const c1 = root.fork('cosmology').next();
    const c2 = Rng.fromSeed('x').fork('cosmology').next();
    const other = Rng.fromSeed('x').fork('biology').next();
    expect(c1).toBe(c2);
    expect(c1).not.toBe(other);
  });

  it('produces approximately uniform doubles in [0,1)', () => {
    const r = Rng.fromSeed('uniform');
    const s = new RunningStats();
    for (let i = 0; i < 200000; i++) {
      const x = r.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      s.push(x);
    }
    expect(s.mean).toBeCloseTo(0.5, 2);
    expect(s.variance).toBeCloseTo(1 / 12, 3);
  });

  it('int() is inclusive and unbiased across bins', () => {
    const r = Rng.fromSeed('dice');
    const counts = new Array(6).fill(0);
    for (let i = 0; i < 60000; i++) counts[r.int(1, 6) - 1]++;
    for (const c of counts) expect(Math.abs(c - 10000)).toBeLessThan(400);
  });
});

describe('distributions', () => {
  it('normal sampler has requested mean and std dev', () => {
    const r = Rng.fromSeed('normal');
    const s = new RunningStats();
    for (let i = 0; i < 100000; i++) s.push(sampleNormal(r, 3, 2));
    expect(s.mean).toBeCloseTo(3, 1);
    expect(s.stdDev).toBeCloseTo(2, 1);
  });

  it.each([4, 100])('poisson sampler with λ=%d has mean ≈ variance ≈ λ', (lambda) => {
    const r = Rng.fromSeed('poisson' + lambda);
    const s = new RunningStats();
    for (let i = 0; i < 50000; i++) s.push(samplePoisson(r, lambda));
    expect(Math.abs(s.mean - lambda) / lambda).toBeLessThan(0.02);
    expect(Math.abs(s.variance - lambda) / lambda).toBeLessThan(0.05);
  });

  it('power law respects bounds', () => {
    const r = Rng.fromSeed('imf');
    for (let i = 0; i < 1000; i++) {
      const m = samplePowerLaw(r, 2.35, 0.1, 100);
      expect(m).toBeGreaterThanOrEqual(0.1);
      expect(m).toBeLessThanOrEqual(100);
    }
  });

  it('logGamma matches factorials', () => {
    expect(Math.exp(logGamma(6))).toBeCloseTo(120, 6);
    expect(Math.exp(logGamma(0.5))).toBeCloseTo(Math.sqrt(Math.PI), 9);
  });

  it('Monte Carlo integration estimates π/4 with an honest error bar', () => {
    const r = Rng.fromSeed('mc');
    const { estimate, standardError } = monteCarloIntegrate(r, ([x, y]) => (x * x + y * y <= 1 ? 1 : 0), [0, 0], [1, 1], 100000);
    expect(Math.abs(estimate - Math.PI / 4)).toBeLessThan(4 * standardError);
  });

  it('Bayesian beta-bernoulli update', () => {
    expect(betaBernoulliUpdate({ alpha: 1, beta: 1 }, 7, 3).mean).toBeCloseTo(8 / 12, 12);
  });
});
