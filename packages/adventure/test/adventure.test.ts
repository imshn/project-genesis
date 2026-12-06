import { describe, expect, it } from 'vitest';
import { generateSystem, type HostStar } from '@genesis/planetary';
import { createLandingSite, canLandOn, jumpHeight, starAngularDiameterDeg, volatilePhase, VOLATILES, moleFractions, G0 } from '../src/index.ts';

const SUN: HostStar = { name: 'Sol-like', massSun: 1, luminositySun: 1, teff: 5772, radiusSun: 1, ageGyr: 4.6, metallicity: 1 };

function landable() {
  for (let k = 0; k < 40; k++) {
    const sys = generateSystem(`sys${k}`, 'adv-test', SUN);
    const i = sys.planets.findIndex(canLandOn);
    if (i >= 0) return { sys, i };
  }
  throw new Error('no landable planet');
}

describe('landing sites', () => {
  it('is deterministic and derives physics from the planet', () => {
    const { sys, i } = landable();
    const a = createLandingSite(sys, i, 42);
    const b = createLandingSite(sys, i, 42);
    expect(a.height(31, -77)).toBe(b.height(31, -77));
    expect(a.samples.map((s) => s.id)).toEqual(b.samples.map((s) => s.id));
    expect(a.gravity).toBe(sys.planets[i].gravity);
    expect(Math.abs(a.height(0, 0))).toBeLessThan(1e-9);
    for (const s of a.samples) {
      const sum = Object.values(s.composition).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });
  it('refuses gas giants', () => {
    for (let k = 0; k < 40; k++) {
      const sys = generateSystem(`sys${k}`, 'adv-test', SUN);
      const i = sys.planets.findIndex((p) => p.composition === 'gas-giant');
      if (i >= 0) {
        expect(() => createLandingSite(sys, i, 1)).toThrow();
        return;
      }
    }
  });
  it('puts a first sample close to the landing point', () => {
    const { sys, i } = landable();
    const s = createLandingSite(sys, i, 7).samples[0];
    expect(Math.hypot(s.x, s.z)).toBeLessThan(10);
  });
});

describe('physics helpers', () => {
  it('scales jump height inversely with gravity', () => {
    expect(jumpHeight(G0)).toBeCloseTo(0.5, 10);
    expect(jumpHeight(1.62)).toBeCloseTo(0.5 * (G0 / 1.62), 6); // the Moon: ≈ 3 m
  });
  it('gives the Sun 0.533° from Earth', () => {
    expect(starAngularDiameterDeg(SUN, 1)).toBeCloseTo(0.533, 3);
  });
  it('knows water is liquid at 288 K and methane is liquid on Titan (94 K)', () => {
    const water = VOLATILES.find((v) => v.formula === 'H2O')!;
    const methane = VOLATILES.find((v) => v.formula === 'CH4')!;
    expect(volatilePhase(water, 288)).toBe('liquid');
    expect(volatilePhase(methane, 94)).toBe('liquid');
    expect(volatilePhase(water, 94)).toBe('solid');
  });
  it('converts mass to mole fractions', () => {
    const m = moleFractions({ O: 0.5, Si: 0.5 });
    expect(m.O / m.Si).toBeCloseTo(28.085 / 15.999, 2);
  });
});

import { siteEnvironment, sunDirectionAt } from '../src/index.ts';

describe('site environment', () => {
  it('is deterministic and respects physical limits', () => {
    for (let k = 0; k < 30; k++) {
      const sys = generateSystem(`env${k}`, 'env-test', SUN);
      sys.planets.forEach((p, i) => {
        if (!canLandOn(p)) return;
        const site = createLandingSite(sys, i, 7);
        const a = siteEnvironment(site);
        const b = siteEnvironment(site);
        expect(a.weather).toBe(b.weather);
        expect(a.wind).toBe(b.wind);
        if (!p.atmosphere) {
          expect(a.weather).toBe('clear');
          expect(a.wind).toBe(0);
          expect(a.clouds).toBe(0);
        }
        if (a.weather === 'rain' || a.weather === 'storm') expect(p.tSurface).toBeGreaterThan(273.15);
        if (a.weather === 'snow') expect(p.tSurface).toBeLessThan(273.15);
        if (p.tidallyLocked) expect(a.dayLengthHours).toBeNull();
      });
    }
  });

  it('moves the sun across the sky over a day', () => {
    const { sys, i } = landable();
    const site = createLandingSite(sys, i, 3);
    const env = { ...siteEnvironment(site), dayLengthHours: 24 };
    const noon = sunDirectionAt(site, env, 0.5);
    const midnight = sunDirectionAt(site, env, 0);
    expect(noon[1]).toBeGreaterThan(midnight[1]);
    expect(Math.sign(sunDirectionAt(site, env, 0.3)[0])).toBe(-Math.sign(sunDirectionAt(site, env, 0.7)[0]));
  });
});
