import { describe, expect, it } from 'vitest';
import { Rng, RunningStats } from '@genesis/mathematics';
import { GYR } from '@genesis/core';
import { SimulationEngine } from '@genesis/simulation';
import { CosmologySubsystem, StructureSubsystem, PLANCK_2018 } from '@genesis/cosmology';
import {
  primordialAbundances, imfIntegral, imfMeanMass, sampleKroupa, mainSequenceLuminosity, mainSequenceRadiusTemperature,
  mainSequenceLifetimeGyr, stellarState, T_SUN, stellarMassFromHalo, closedBoxMetallicity, massMetallicity, Z_SUN, GalaxySubsystem, SN_PER_SOLAR_MASS,
} from '../src/index.ts';

describe('Big Bang nucleosynthesis (Steigman 2007 fits)', () => {
  it('Planck Ω_b h² gives observed-like abundances', () => {
    const p = primordialAbundances(0.02242);
    expect(p.eta10).toBeCloseTo(6.14, 2);
    expect(p.heliumMassFraction).toBeGreaterThan(0.245);
    expect(p.heliumMassFraction).toBeLessThan(0.25);
    // Cooke et al. 2018 measure D/H = (2.527 ± 0.030)×10⁻⁵
    expect(p.deuteriumToHydrogen / 2.527e-5).toBeCloseTo(1, 1);
  });
  it('more baryons → more helium, less deuterium; extra neutrinos → more helium', () => {
    const lo = primordialAbundances(0.015);
    const hi = primordialAbundances(0.03);
    expect(hi.heliumMassFraction).toBeGreaterThan(lo.heliumMassFraction);
    expect(hi.deuteriumToHydrogen).toBeLessThan(lo.deuteriumToHydrogen);
    expect(primordialAbundances(0.0224, 4.046).heliumMassFraction).toBeGreaterThan(primordialAbundances(0.0224).heliumMassFraction + 0.01);
  });
});

describe('Kroupa IMF', () => {
  it('is continuous and has a mean mass ≈ 0.38 M☉ over 0.01–150', () => {
    expect(imfMeanMass()).toBeGreaterThan(0.3);
    expect(imfMeanMass()).toBeLessThan(0.45);
  });
  it('sampler reproduces the analytic mass fraction above 1 M☉', () => {
    const rng = Rng.fromSeed('imf');
    let above = 0;
    const N = 200000;
    for (let i = 0; i < N; i++) if (sampleKroupa(rng, 0.08, 150) > 1) above++;
    const expected = imfIntegral(1, 150) / imfIntegral(0.08, 150);
    expect(Math.abs(above / N - expected)).toBeLessThan(4 * Math.sqrt(expected / N));
  });
  it('≈ 1 core-collapse supernova per 100 M☉ formed', () => {
    expect(SN_PER_SOLAR_MASS).toBeGreaterThan(0.008);
    expect(SN_PER_SOLAR_MASS).toBeLessThan(0.015);
  });
});

describe('main-sequence stars (Eker 2018)', () => {
  it('reproduces the Sun to within the scatter of the relations', () => {
    expect(T_SUN).toBeCloseTo(5772, -1);
    expect(mainSequenceLuminosity(1)).toBeCloseTo(0.984, 2);
    const { radius, teff } = mainSequenceRadiusTemperature(1);
    expect(radius).toBeCloseTo(0.992, 2);
    expect(Math.abs(teff - 5772) / 5772).toBeLessThan(0.03);
    expect(mainSequenceLifetimeGyr(1)).toBeCloseTo(10, 0);
  });
  it('matches the binned means of Eker Table 6 within ~25%', () => {
    for (const [m, T] of [[0.503, 3547], [2.573, 10030], [9.083, 25057], [16.886, 31579]]) {
      expect(Math.abs(mainSequenceRadiusTemperature(m).teff - T) / T).toBeLessThan(0.25);
    }
  });
  it('luminosity is continuous enough and monotonic', () => {
    let prev = 0;
    for (let m = 0.18; m < 30; m *= 1.05) {
      const L = mainSequenceLuminosity(m);
      expect(L).toBeGreaterThan(prev);
      prev = L;
    }
  });
});

describe('stellar lifecycles', () => {
  it('Sun-like star: MS → red giant → He burning → AGB → white dwarf', () => {
    const t = mainSequenceLifetimeGyr(1);
    expect(stellarState(1, 4.6).stage).toBe('main-sequence');
    expect(stellarState(1, t * 1.05).stage).toBe('red-giant');
    expect(stellarState(1, t * 1.15).stage).toBe('horizontal-branch');
    expect(stellarState(1, t * 1.205).stage).toBe('asymptotic-giant');
    const wd = stellarState(1, t * 1.5);
    expect(wd.stage).toBe('white-dwarf');
    expect(wd.mass).toBeCloseTo(0.503, 3);
    expect(wd.radius).toBeLessThan(0.02);
  });
  it('massive stars end as neutron stars or black holes within tens of Myr', () => {
    expect(stellarState(12, 0.1).stage).toBe('neutron-star');
    expect(stellarState(40, 0.1).stage).toBe('black-hole');
    expect(stellarState(0.05, 1).stage).toBe('brown-dwarf');
    expect(stellarState(0.2, 13.8).stage).toBe('main-sequence');
  });
});

describe('galaxy formation', () => {
  it('Moster relation peaks near M_halo ≈ 10¹² M☉ with m*/M ≈ 3%', () => {
    let best = 0;
    let bestM = 0;
    for (let lm = 10; lm < 15; lm += 0.01) {
      const M = 10 ** lm;
      const r = stellarMassFromHalo(M, 1) / M;
      if (r > best) [best, bestM] = [r, lm];
    }
    expect(bestM).toBeGreaterThan(11.5);
    expect(bestM).toBeLessThan(12.2);
    expect(best).toBeGreaterThan(0.02);
    expect(best).toBeLessThan(0.05);
  });
  it('closed box: Z = p ln(1/μ)', () => {
    expect(closedBoxMetallicity(1)).toBe(0);
    expect(closedBoxMetallicity(Math.exp(-1))).toBeCloseTo(0.02, 12);
  });
  it('mass–metallicity relation (Andrews & Martini 2013): ~solar for Milky-Way-mass galaxies, lower for dwarfs and at high z', () => {
    const mw = massMetallicity(6e10, 0) / Z_SUN;
    expect(mw).toBeGreaterThan(0.9);
    expect(mw).toBeLessThan(1.5);
    expect(massMetallicity(1e8, 0)).toBeLessThan(0.4 * Z_SUN);
    expect(massMetallicity(6e10, 2)).toBeLessThan(massMetallicity(6e10, 0));
  });
  it('halos form, galaxies get entities and events, deterministically', () => {
    const run = () => {
      const cosmology = new CosmologySubsystem(PLANCK_2018);
      const structure = new StructureSubsystem(cosmology, { gridSize: 32, boxSize: 256, webThreshold: 0.3, truncated: true });
      const galaxies = new GalaxySubsystem(cosmology, structure);
      const engine = new SimulationEngine({ seed: 'gal', clocks: [{ id: 'cosmic', time: cosmology.startTimeSeconds, rate: 0.25 * GYR, minTime: 0, maxTime: 100 * GYR }] });
      engine.register(cosmology).register(structure).register(galaxies).start();
      engine.run(56);
      return { engine, galaxies };
    };
    const { engine, galaxies } = run();
    const list = galaxies.summaries();
    expect(list.length).toBeGreaterThan(5);
    expect(engine.entities.byType('galaxy').length).toBeGreaterThanOrEqual(list.length);
    const types = engine.history.all().map((e) => e.type);
    expect(types).toContain('astro.first-halo');
    expect(types).toContain('astro.first-supernova');
    for (const g of list) {
      expect(g.haloMass).toBeGreaterThan(1e12);
      expect(g.stellarMass).toBeLessThan(0.2 * g.haloMass);
      for (const x of g.position) expect(x).toBeGreaterThanOrEqual(0);
    }
    expect(run().galaxies.summaries().map((g) => g.id)).toEqual(list.map((g) => g.id));
    const pop = galaxies.samplePopulation(list[0].id, 2000, 'gal');
    const stages = new Set(pop.map((s) => s.stage));
    expect(stages.has('main-sequence')).toBe(true);
    expect(stages.has('white-dwarf')).toBe(true);
    const ms = new RunningStats();
    pop.filter((s) => s.stage === 'main-sequence').forEach((s) => ms.push(s.initialMass));
    expect(ms.mean).toBeLessThan(1);
  });
  it('snapshot/restore keeps galaxy identities', () => {
    const cosmology = new CosmologySubsystem(PLANCK_2018);
    const structure = new StructureSubsystem(cosmology, { gridSize: 16, boxSize: 256, webThreshold: 0.3, truncated: true });
    const galaxies = new GalaxySubsystem(cosmology, structure);
    const engine = new SimulationEngine({ seed: 'g2', clocks: [{ id: 'cosmic', time: cosmology.startTimeSeconds, rate: 0.5 * GYR, minTime: 0, maxTime: 100 * GYR }] });
    engine.register(cosmology).register(structure).register(galaxies).start();
    engine.run(20);
    const snap = engine.snapshot();
    const ids = galaxies.summaries().map((g) => g.id);
    engine.run(10);
    engine.restore(snap);
    expect(galaxies.summaries().map((g) => g.id)).toEqual(ids);
  });
  it('playing and scrubbing produce the same galaxies with physical formation times', () => {
    const make = () => {
      const cosmology = new CosmologySubsystem(PLANCK_2018);
      const structure = new StructureSubsystem(cosmology, { gridSize: 32, boxSize: 256, webThreshold: 0.3, truncated: true });
      const galaxies = new GalaxySubsystem(cosmology, structure);
      const engine = new SimulationEngine({ seed: 'same', clocks: [{ id: 'cosmic', time: cosmology.startTimeSeconds, rate: 0.5 * GYR, minTime: 0, maxTime: 100 * GYR }] });
      engine.register(cosmology).register(structure).register(galaxies).start();
      return { engine, galaxies, structure };
    };
    const played = make();
    played.engine.run(27); // ≈ 13.5 Gyr in 0.5 Gyr ticks
    const scrubbed = make();
    scrubbed.engine.seek('cosmic', played.engine.clock('cosmic').time);
    const key = (g: { position: number[] }) => g.position.map((x) => x.toFixed(3)).join(',');
    const a = new Map(played.galaxies.summaries().map((g) => [key(g), g]));
    const b = new Map(scrubbed.galaxies.summaries().map((g) => [key(g), g]));
    expect(a.size).toBeGreaterThan(5);
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    for (const [k, g] of a) {
      const h = b.get(k)!;
      expect(h.haloMass).toBeCloseTo(g.haloMass, 6);
      // Formation is interpolated in ln D within ≤ 5% steps, so the two paths agree closely.
      expect(Math.abs(h.formedAt - g.formedAt) / g.formedAt).toBeLessThan(0.03);
      // And a galaxy cannot have formed before its density peak reached δ_c.
      expect(g.formedAt).toBeGreaterThan(0.1 * GYR);
    }
  });
});

import { earlyTypeFraction, galaxyMorphology } from '../src/index.ts';
describe('galaxy morphology (Bamford et al. 2009 trend)', () => {
  it('massive galaxies are mostly elliptical, small ones mostly spiral', () => {
    expect(earlyTypeFraction(1e10)).toBeLessThan(0.3);
    expect(earlyTypeFraction(3e11)).toBeGreaterThan(0.8);
    let ell = 0;
    for (let i = 0; i < 2000; i++) if (galaxyMorphology(`g${i}`, 10 ** 10.6).kind === 'elliptical') ell++;
    expect(ell / 2000).toBeGreaterThan(0.44);
    expect(ell / 2000).toBeLessThan(0.56);
    expect(galaxyMorphology('x', 1e11)).toEqual(galaxyMorphology('x', 1e11));
  });
});
