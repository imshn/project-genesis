import { describe, expect, it } from 'vitest';
import { eulerStep, rk4Step, integrateAdaptive, velocityVerletStep, semiImplicitEulerStep, amplificationFactor, type Derivative } from '../src/index.ts';

const decay: Derivative = (_t, y, d) => {
  d[0] = -y[0];
};

function globalError(step: typeof eulerStep, n: number): number {
  let y: Float64Array = new Float64Array([1]);
  const h = 1 / n;
  for (let i = 0; i < n; i++) y = step(decay, i * h, y, h);
  return Math.abs(y[0] - Math.exp(-1));
}

describe('fixed-step integrators', () => {
  it('Euler converges at first order', () => {
    expect(Math.log2(globalError(eulerStep, 100) / globalError(eulerStep, 200))).toBeCloseTo(1, 1);
  });
  it('RK4 converges at fourth order', () => {
    expect(Math.abs(Math.log2(globalError(rk4Step, 10) / globalError(rk4Step, 20)) - 4)).toBeLessThan(0.15);
  });
});

describe('symplectic integrators conserve energy of a harmonic oscillator', () => {
  const acc = (_t: number, x: Float64Array, _v: Float64Array, a: Float64Array) => {
    a[0] = -x[0];
  };
  const energy = (x: Float64Array, v: Float64Array) => 0.5 * (x[0] ** 2 + v[0] ** 2);

  it('velocity Verlet keeps bounded energy error over 10⁴ periods-ish', () => {
    const x = new Float64Array([1]);
    const v = new Float64Array([0]);
    const e0 = energy(x, v);
    let maxDrift = 0;
    for (let i = 0; i < 100000; i++) {
      velocityVerletStep(acc, 0, x, v, 0.05);
      maxDrift = Math.max(maxDrift, Math.abs(energy(x, v) - e0) / e0);
    }
    expect(maxDrift).toBeLessThan(1e-3);
  });
  it('semi-implicit Euler energy stays bounded while explicit Euler grows', () => {
    const x = new Float64Array([1]);
    const v = new Float64Array([0]);
    for (let i = 0; i < 10000; i++) semiImplicitEulerStep(acc, 0, x, v, 0.05);
    expect(Math.abs(energy(x, v) - 0.5)).toBeLessThan(0.05);

    let y: Float64Array = new Float64Array([1, 0]);
    const f: Derivative = (_t, s, d) => {
      d[0] = s[1];
      d[1] = -s[0];
    };
    for (let i = 0; i < 10000; i++) y = eulerStep(f, 0, y, 0.05);
    expect(0.5 * (y[0] ** 2 + y[1] ** 2)).toBeGreaterThan(1);
  });
});

describe('adaptive Dormand–Prince', () => {
  it('meets tolerance on exponential decay', () => {
    const r = integrateAdaptive(decay, 0, new Float64Array([1]), 10, { relTol: 1e-10, absTol: 1e-14 });
    expect(Math.abs(r.y[0] - Math.exp(-10)) / Math.exp(-10)).toBeLessThan(1e-8);
    expect(r.maxErrorRatio).toBeLessThanOrEqual(1);
  });
  it('integrates backwards in time', () => {
    const r = integrateAdaptive(decay, 2, new Float64Array([Math.exp(-2)]), 0);
    expect(r.y[0]).toBeCloseTo(1, 8);
  });
  it('handles a stiff-ish problem by shrinking steps (with rejections)', () => {
    const f: Derivative = (t, y, d) => {
      d[0] = -50 * (y[0] - Math.cos(t));
    };
    const r = integrateAdaptive(f, 0, new Float64Array([0]), 1, { initialStep: 0.5 });
    expect(r.rejectedSteps).toBeGreaterThan(0);
    expect(Math.abs(r.y[0] - 0.5631)).toBeLessThan(0.01);
  });
});

describe('stability analysis', () => {
  it('Euler is unstable for hλ = −2.5, RK4 stable at −2.5, implicit Euler A-stable', () => {
    expect(amplificationFactor('euler', -2.5)).toBeGreaterThan(1);
    expect(amplificationFactor('rk4', -2.5)).toBeLessThan(1);
    expect(amplificationFactor('implicit-euler', -1000)).toBeLessThan(1);
    expect(amplificationFactor('rk4', -2.7)).toBeLessThan(1); // real-axis boundary ≈ −2.785
    expect(amplificationFactor('rk4', -2.9)).toBeGreaterThan(1);
  });
});
