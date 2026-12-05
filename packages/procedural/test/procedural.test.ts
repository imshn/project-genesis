import { describe, expect, it } from 'vitest';
import { Noise3, PlanetSurface } from '../src/index.ts';

describe('noise', () => {
  it('is deterministic per seed and bounded', () => {
    const a = new Noise3('s');
    const b = new Noise3('s');
    const c = new Noise3('t');
    let diff = 0;
    for (let i = 0; i < 200; i++) {
      const x = i * 0.137, y = i * 0.071, z = i * 0.311;
      expect(a.noise(x, y, z)).toBe(b.noise(x, y, z));
      expect(Math.abs(a.fbm(x, y, z))).toBeLessThanOrEqual(1);
      diff += Math.abs(a.noise(x, y, z) - c.noise(x, y, z));
    }
    expect(diff).toBeGreaterThan(1);
  });
  it('is continuous', () => {
    const n = new Noise3('c');
    expect(Math.abs(n.noise(1.5, 2.5, 3.5) - n.noise(1.5001, 2.5, 3.5))).toBeLessThan(1e-3);
  });
});

describe('planet surface', () => {
  it('floods roughly the requested ocean fraction', () => {
    const s = new PlanetSurface({ seed: 'earthish', kind: 'temperate', oceanFraction: 0.7, iceCover: 0.1, reliefMetres: 8000 });
    let below = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      // Fibonacci sphere directions
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const phi = i * Math.PI * (3 - Math.sqrt(5));
      if (s.elevation(r * Math.cos(phi), y, r * Math.sin(phi)) < s.seaLevel) below++;
    }
    expect(below / N).toBeGreaterThan(0.45);
    expect(below / N).toBeLessThan(0.9);
  });
});
