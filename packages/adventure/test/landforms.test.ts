import { describe, expect, it } from 'vitest';
import { generateSystem, type HostStar } from '@genesis/planetary';
import { canLandOn, createLandingSite, landformsFor, siteEnvironment, withLandforms } from '../src/index.ts';

const SUN: HostStar = { name: 'Sol-like', massSun: 1, luminositySun: 1, teff: 5772, radiusSun: 1, ageGyr: 4.6, metallicity: 1 };

function sites(n: number) {
  const out = [];
  for (let k = 0; k < 80 && out.length < n; k++) {
    const sys = generateSystem(`lf${k}`, 'landforms', SUN);
    sys.planets.forEach((p, i) => {
      if (canLandOn(p) && out.length < n) out.push(createLandingSite(sys, i, 7));
    });
  }
  return out;
}

describe('landforms', () => {
  const all = sites(24);
  it('are deterministic and keep the landing spot level', () => {
    for (const site of all) {
      const env = siteEnvironment(site);
      const a = landformsFor(site, env);
      const b = landformsFor(site, env);
      expect(a.height(40, -90)).toBe(b.height(40, -90));
      expect(a.height(0, 0)).toBe(0);
      expect(a.height(10, 12)).toBe(0);
      const s = withLandforms(site, a);
      expect(s.height(0, 0)).toBeCloseTo(site.height(0, 0), 9);
      expect(s.samples).toBe(site.samples);
    }
  });
  it('follow the processes the world can run', () => {
    for (const site of all) {
      const env = siteEnvironment(site);
      const f = landformsFor(site, env);
      if (f.kinds.includes('crater')) expect(env.atmosphere && env.material !== 'regolith').toBe(false);
      if (f.kinds.includes('mesa') || f.kinds.includes('dunes')) expect(env.atmosphere).toBe(true);
      for (const c of f.craters) expect(Math.hypot(c.x, c.z)).toBeGreaterThan(c.r + 30);
      // Craters are bowls: the centre sits below the surrounding plain.
      for (const c of f.craters.slice(0, 3)) expect(f.height(c.x, c.z)).toBeLessThan(f.height(c.x + c.r * 2.5, c.z) + 1e-9);
    }
    expect(all.some((s) => landformsFor(s, siteEnvironment(s)).kinds.length > 0)).toBe(true);
  });
});
