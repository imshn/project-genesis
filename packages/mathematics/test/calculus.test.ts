import { describe, expect, it } from 'vitest';
import {
  derivative, derivativeRichardson, secondDerivative, trapezoid, simpson, adaptiveSimpson, gaussLegendre,
  brent, bisection, fft1d, fft3d, interpolateLinear, compensatedSum, ulp, incrementLostToRounding,
} from '../src/index.ts';

describe('differentiation', () => {
  it('central difference and Richardson extrapolation', () => {
    expect(derivative(Math.sin, 1)).toBeCloseTo(Math.cos(1), 9);
    expect(Math.abs(derivativeRichardson(Math.exp, 2) - Math.exp(2))).toBeLessThan(1e-10);
    expect(secondDerivative(Math.sin, 0.5)).toBeCloseTo(-Math.sin(0.5), 6);
  });
  it('Richardson is more accurate than plain central difference at the same h', () => {
    const h = 1e-2;
    const e1 = Math.abs(derivative(Math.exp, 1, h) - Math.E);
    const e2 = Math.abs(derivativeRichardson(Math.exp, 1, h) - Math.E);
    expect(e2).toBeLessThan(e1 / 100);
  });
});

describe('quadrature', () => {
  it('rules converge at their theoretical orders', () => {
    const exact = 2; // ∫₀^π sin
    const errT = (n: number) => Math.abs(trapezoid(Math.sin, 0, Math.PI, n) - exact);
    const errS = (n: number) => Math.abs(simpson(Math.sin, 0, Math.PI, n) - exact);
    expect(Math.log2(errT(16) / errT(32))).toBeCloseTo(2, 1);
    expect(Math.log2(errS(16) / errS(32))).toBeCloseTo(4, 1);
  });
  it('adaptive Simpson meets its tolerance and reports error', () => {
    const r = adaptiveSimpson((x) => 1 / (1 + x * x), 0, 1, 1e-12);
    expect(Math.abs(r.value - Math.PI / 4)).toBeLessThan(1e-11);
    expect(r.error).toBeLessThan(1e-10);
  });
  it('Gauss–Legendre is exact for high-degree polynomials', () => {
    expect(gaussLegendre((x) => x ** 12, 0, 1, 1)).toBeCloseTo(1 / 13, 14);
  });
});

describe('root finding', () => {
  it('brent and bisection find √2', () => {
    const f = (x: number) => x * x - 2;
    expect(brent(f, 0, 2)).toBeCloseTo(Math.SQRT2, 13);
    expect(bisection(f, 0, 2)).toBeCloseTo(Math.SQRT2, 11);
  });
  it('rejects unbracketed intervals', () => {
    expect(() => brent((x) => x * x + 1, -1, 1)).toThrow();
  });
});

describe('FFT', () => {
  it('matches a direct DFT and round-trips', () => {
    const n = 16;
    const re = new Float64Array(n).map((_, i) => Math.sin(i) + 0.3 * i);
    const im = new Float64Array(n).map((_, i) => Math.cos(2 * i));
    const r0 = Float64Array.from(re);
    const i0 = Float64Array.from(im);
    fft1d(re, im, n);
    for (const k of [0, 3, 9]) {
      let sr = 0;
      let si = 0;
      for (let t = 0; t < n; t++) {
        const a = (-2 * Math.PI * k * t) / n;
        sr += r0[t] * Math.cos(a) - i0[t] * Math.sin(a);
        si += r0[t] * Math.sin(a) + i0[t] * Math.cos(a);
      }
      expect(re[k]).toBeCloseTo(sr, 10);
      expect(im[k]).toBeCloseTo(si, 10);
    }
    fft1d(re, im, n, true);
    for (let i = 0; i < n; i++) expect(re[i]).toBeCloseTo(r0[i], 12);
  });
  it('3-D FFT satisfies Parseval', () => {
    const n = 8;
    const re = new Float64Array(n ** 3).map((_, i) => Math.sin(i * 0.37));
    const im = new Float64Array(n ** 3);
    const energy = re.reduce((s, v) => s + v * v, 0);
    fft3d(re, im, n);
    let spec = 0;
    for (let i = 0; i < re.length; i++) spec += re[i] ** 2 + im[i] ** 2;
    expect(spec / n ** 3).toBeCloseTo(energy, 9);
  });
  it('rejects non power-of-two sizes', () => {
    expect(() => fft1d(new Float64Array(6), new Float64Array(6), 6)).toThrow();
  });
});

describe('precision', () => {
  it('compensated summation beats naive summation', () => {
    const values = [1e16, 1, -1e16, 1];
    expect(compensatedSum(values)).toBe(2);
  });
  it('ulp and lost increments', () => {
    expect(ulp(1)).toBe(Number.EPSILON);
    expect(incrementLostToRounding(4e17, 1)).toBe(true);
    expect(incrementLostToRounding(1e6, 1)).toBe(false);
  });
  it('linear interpolation', () => {
    expect(interpolateLinear([0, 1, 3], [0, 10, 30], 2)).toBe(20);
  });
});
