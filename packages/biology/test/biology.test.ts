import { describe, expect, it } from 'vitest';
import type { HostStar, Planet } from '@genesis/planetary';
import {
  Ecosystem, genomeOf, metabolicRate, thermalPerformance, prebioticHypotheses, lifePossible, phenotype, mutate, geneticDistance, lifespanTicks,
} from '../src/index.ts';
import { Rng } from '@genesis/mathematics';

const SUN: HostStar = { name: 'S', massSun: 1, luminositySun: 1, teff: 5772, radiusSun: 1, ageGyr: 4.6, metallicity: 1 };
const earthLike = {
  name: 'E', composition: 'rocky', atmosphere: true, tSurface: 288, massEarth: 1,
  surface: { seed: 's', kind: 'temperate', oceanFraction: 0.7, iceCover: 0.1, reliefMetres: 9000 },
} as unknown as Planet;

describe('metabolism', () => {
  it("follows Kleiber's 3/4 power law", () => {
    expect(metabolicRate(16, 293.15) / metabolicRate(1, 293.15)).toBeCloseTo(8, 10);
  });
  it('rises about 2.5-fold per 10 K near room temperature (E = 0.65 eV)', () => {
    const q10 = metabolicRate(1, 303.15) / metabolicRate(1, 293.15);
    expect(q10).toBeGreaterThan(2.2);
    expect(q10).toBeLessThan(2.6);
  });
  it('peaks thermal performance at the optimum', () => {
    expect(thermalPerformance(300, 300, 5)).toBe(1);
    expect(thermalPerformance(310, 300, 5)).toBeCloseTo(Math.exp(-2), 10);
    expect(lifespanTicks(16) / lifespanTicks(1)).toBeCloseTo(2, 10);
  });
});

describe('genomes', () => {
  it('mutates within bounds and keeps the neutral marker out of the distance', () => {
    const g = genomeOf({ size: 0.5 });
    const m = mutate(g, Rng.fromSeed(1), 0.05);
    for (const v of m) expect(v).toBeGreaterThanOrEqual(0);
    const h = Float64Array.from(g);
    h[6] = 0;
    expect(geneticDistance(g, h)).toBe(0);
    expect(phenotype(genomeOf({ size: 0 })).mass).toBeCloseTo(0.1, 10);
  });
});

describe('prebiotic hypotheses', () => {
  it('finds every warm-pond condition on an Earth-like planet and none on a hot airless one', () => {
    const h = prebioticHypotheses(earthLike, SUN);
    expect(h.find((x) => x.id === 'warm-little-pond')!.conditions.every((c) => c.met)).toBe(true);
    expect(lifePossible(h)).toBe(true);
    const hot = { ...earthLike, atmosphere: false, tSurface: 700, surface: { ...earthLike.surface, iceCover: 0, oceanFraction: 0 } } as Planet;
    expect(lifePossible(prebioticHypotheses(hot, SUN))).toBe(false);
  });
});

describe('ecosystem', () => {
  it('is deterministic', () => {
    const a = new Ecosystem({ seed: 'd', temperature: 290, insolation: 1 });
    const b = new Ecosystem({ seed: 'd', temperature: 290, insolation: 1 });
    a.run(200);
    b.run(200);
    expect(a.organisms.length).toBe(b.organisms.length);
    expect(a.organisms.map((o) => o.x)).toEqual(b.organisms.map((o) => o.x));
  });
  it('dies out without light', () => {
    const e = new Ecosystem({ seed: 'dark', temperature: 290, insolation: 0 });
    e.run(400);
    expect(e.organisms.length).toBe(0);
  });
  it('adapts: the thermal optimum evolves towards a warmer environment', () => {
    const founder = genomeOf({ size: 0.3, predation: 0.02, tempOpt: (291 - 230) / 150, tempTolerance: 0.3, speed: 0.2, reproduction: 0.5, hue: 0.5 });
    const e = new Ecosystem({ seed: 'adapt', temperature: 300, temperatureRange: 10, insolation: 1, founder });
    e.run(1500);
    expect(e.organisms.length).toBeGreaterThan(50);
    expect(e.history[e.history.length - 1].meanTempOpt).toBeGreaterThan(296);
  });
  it('forms new species with a consistent lineage tree', () => {
    const e = new Ecosystem({ seed: 'spec', temperature: 288, insolation: 1 });
    e.run(2000);
    expect(e.species.size).toBeGreaterThan(5);
    for (const s of e.species.values()) {
      if (s.parent !== null) {
        const p = e.species.get(s.parent)!;
        expect(p.bornTick).toBeLessThanOrEqual(s.bornTick);
      }
    }
    const living = e.livingSpecies().reduce((n, s) => n + s.count, 0);
    expect(living).toBe(e.organisms.length);
  });
});

import { vegetationColor } from '../src/index.ts';
describe('plant colours (Kiang et al. 2007)', () => {
  it('green under the Sun, dark under M dwarfs, warm under F stars', () => {
    const sun = vegetationColor(5800);
    expect(sun[1]).toBeGreaterThan(sun[0]);
    const m = vegetationColor(3000);
    expect(Math.max(...m)).toBeLessThan(0.15);
    const f = vegetationColor(7000);
    expect(f[0]).toBeGreaterThan(f[2]);
  });
});
