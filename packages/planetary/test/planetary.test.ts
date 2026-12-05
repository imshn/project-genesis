import { describe, expect, it } from 'vitest';
import {
  chenKippingRadius,
  equilibriumTemperature,
  generateSystem,
  greenhouseSurfaceTemperature,
  isolationMass,
  kopparapuHabitableZone,
  orbitalPeriodYears,
  retainsAtmosphere,
  escapeVelocity,
  surfaceGravity,
  tidalLockTimeYears,
  M_JUPITER_IN_EARTH,
  type HostStar,
} from '../src/index.ts';

const SUN: HostStar = { name: 'Sol', massSun: 1, luminositySun: 1, teff: 5772, radiusSun: 1, ageGyr: 4.6, metallicity: 1 };

describe('planet physics', () => {
  it('Earth: radius, gravity, escape velocity, temperatures', () => {
    expect(chenKippingRadius(1)).toBeCloseTo(1.008, 3);
    expect(surfaceGravity(1, 1)).toBeCloseTo(9.80, 1);
    expect(escapeVelocity(1, 1)).toBeCloseTo(11.18, 1);
    const tEq = equilibriumTemperature(1, 1, 0.3);
    expect(tEq).toBeGreaterThan(253);
    expect(tEq).toBeLessThan(256);
    expect(greenhouseSurfaceTemperature(tEq, 0.83)).toBeGreaterThan(282);
    expect(greenhouseSurfaceTemperature(tEq, 0.83)).toBeLessThan(292);
  });
  it("Kepler's third law", () => {
    expect(orbitalPeriodYears(1, 1)).toBe(1);
    expect(orbitalPeriodYears(5.2, 1)).toBeCloseTo(11.86, 1);
  });
  it('Chen & Kipping is continuous and puts Jupiter near 1 R_J (within the relation offset)', () => {
    for (const m of [2.04, 0.414 * M_JUPITER_IN_EARTH]) expect(chenKippingRadius(m * 0.9999) / chenKippingRadius(m * 1.0001)).toBeCloseTo(1, 3);
    const rJ = chenKippingRadius(M_JUPITER_IN_EARTH) / 11.2;
    expect(rJ).toBeGreaterThan(1.0);
    expect(rJ).toBeLessThan(1.35);
  });
  it('Kopparapu (2013) habitable zone for the Sun', () => {
    const hz = kopparapuHabitableZone(1, 5780);
    expect(hz.inner).toBeCloseTo(Math.sqrt(1 / 1.0512), 6);
    expect(hz.outer).toBeCloseTo(Math.sqrt(1 / 0.3438), 6);
    expect(hz.optimisticInner).toBeLessThan(hz.inner);
    expect(hz.optimisticOuter).toBeGreaterThan(hz.outer);
    // Cooler stars: closer habitable zone
    expect(kopparapuHabitableZone(0.01, 3000).inner).toBeLessThan(0.15);
  });
  it('cosmic shoreline: Earth, Venus keep atmospheres; Mercury and the Moon do not', () => {
    expect(retainsAtmosphere(1, 11.2)).toBe(true);
    expect(retainsAtmosphere(1.91, 10.4)).toBe(true);
    expect(retainsAtmosphere(6.67, 4.25)).toBe(false);
    expect(retainsAtmosphere(1, 2.38)).toBe(false);
  });
  it('tidal locking: the Moon-like case is fast, Earth around the Sun is not locked', () => {
    expect(tidalLockTimeYears(1, 1, 1, 1)).toBeGreaterThan(4.6e9);
    expect(tidalLockTimeYears(1, 1, 0.03, 0.15)).toBeLessThan(1e8);
  });
});

describe('planet formation', () => {
  it('isolation mass ≈ 0.07 M⊕ at 1 AU for the MMSN (Kokubo & Ida)', () => {
    const m = isolationMass(7.1, 1, 1);
    expect(m).toBeGreaterThan(0.05);
    expect(m).toBeLessThan(0.1);
  });
  it('generates deterministic, ordered, physically consistent systems', () => {
    const a = generateSystem('g1/s1', 'seed', SUN);
    const b = generateSystem('g1/s1', 'seed', SUN);
    expect(b).toEqual(a);
    expect(a.disk.snowLineAU).toBeCloseTo(2.71, 1);
    for (let i = 1; i < a.planets.length; i++) expect(a.planets[i].aAU).toBeGreaterThan(a.planets[i - 1].aAU);
    for (const p of a.planets) {
      expect(p.massEarth).toBeGreaterThanOrEqual(0.01);
      if (p.aAU < a.disk.snowLineAU && !p.formation.giantCore) expect(p.composition).toBe('rocky');
    }
  });
  it('a population of Sun-like systems has rocky inner planets and occasional giants', () => {
    let giants = 0, rockyInner = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const s = generateSystem(`p/${i}`, 'pop', SUN);
      if (s.planets.some((p) => p.composition === 'gas-giant')) giants++;
      if (s.planets.some((p) => p.composition === 'rocky')) rockyInner++;
    }
    // Observed giant-planet occurrence around Sun-like stars is ~10–20%; allow a broad range.
    expect(giants / N).toBeGreaterThan(0.03);
    expect(giants / N).toBeLessThan(0.6);
    expect(rockyInner / N).toBeGreaterThan(0.8);
  });
  it('metal-rich stars form giants more often (planet–metallicity correlation)', () => {
    const count = (Z: number) => {
      let g = 0;
      for (let i = 0; i < 200; i++) if (generateSystem(`m/${i}`, 'met', { ...SUN, metallicity: Z }).planets.some((p) => p.composition === 'gas-giant')) g++;
      return g;
    };
    expect(count(2)).toBeGreaterThan(count(0.5));
  });
});
