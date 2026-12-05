import { describe, expect, it } from 'vitest';
import { Rng } from '@genesis/mathematics';
import { GYR } from '@genesis/core';
import { SimulationEngine } from '@genesis/simulation';
import {
  PowerSpectrum, PLANCK_2018, topHatWindow, generateZeldovichField, expectedGridVariance,
  CosmologySubsystem, StructureSubsystem, FriedmannModel, classifyCell, nonlinearSmoothingRadius,
} from '../src/index.ts';

describe('linear power spectrum', () => {
  const ps = new PowerSpectrum(PLANCK_2018);
  it('is normalised to σ₈', () => {
    expect(ps.sigmaR(8)).toBeCloseTo(PLANCK_2018.sigma8, 8);
  });
  it('σ(R) decreases with scale; window function limits', () => {
    expect(ps.sigmaR(4)).toBeGreaterThan(ps.sigmaR(8));
    expect(ps.sigmaR(32)).toBeLessThan(ps.sigmaR(8));
    expect(topHatWindow(0)).toBe(1);
    expect(topHatWindow(4.4934)).toBeCloseTo(0, 3); // first zero of W at tan x = x
  });
  it('turns over: P(k) peaks near k ≈ 0.02 h/Mpc for Planck-like Γ', () => {
    const ks = Array.from({ length: 200 }, (_, i) => Math.pow(10, -3 + (3 * i) / 199));
    const kPeak = ks.reduce((best, k) => (ps.P(k) > ps.P(best) ? k : best));
    expect(kPeak).toBeGreaterThan(0.01);
    expect(kPeak).toBeLessThan(0.03);
  });
});

describe("Zel'dovich field", () => {
  const ps = new PowerSpectrum(PLANCK_2018);
  const field = generateZeldovichField(ps, 32, 256, Rng.fromSeed('field'));

  it('has the expected grid variance (statistically)', () => {
    const expected = expectedGridVariance(ps, 32, 256);
    expect(field.stats.deltaRms ** 2 / expected).toBeGreaterThan(0.9);
    expect(field.stats.deltaRms ** 2 / expected).toBeLessThan(1.1);
  });

  it('trace of the deformation tensor equals the overdensity in every cell', () => {
    for (let i = 0; i < field.density.length; i += 97) {
      const tr = field.eigenvalues[3 * i] + field.eigenvalues[3 * i + 1] + field.eigenvalues[3 * i + 2];
      expect(tr).toBeCloseTo(field.density[i], 4);
    }
  });

  it('has zero mean displacement (momentum conservation in the box)', () => {
    let sx = 0;
    for (let i = 0; i < field.displacement.length; i += 3) sx += field.displacement[i];
    expect(Math.abs(sx / (field.displacement.length / 3))).toBeLessThan(1e-4);
  });

  it('is reproducible from the seed', () => {
    const again = generateZeldovichField(ps, 32, 256, Rng.fromSeed('field'));
    expect(again.displacement[12345]).toBe(field.displacement[12345]);
    const other = generateZeldovichField(ps, 32, 256, Rng.fromSeed('other'));
    expect(other.displacement[12345]).not.toBe(field.displacement[12345]);
  });

  it('classifies cells by number of collapsing axes', () => {
    expect(classifyCell(1, 1, 1, 1)).toBe(3);
    expect(classifyCell(1, 0.1, -1, 1)).toBe(1);
    expect(classifyCell(1, 1, 1, 0.01)).toBe(0);
  });
});

describe('StructureSubsystem in the engine', () => {
  it('emits first shell crossing and cosmic web before today, deterministically', () => {
    const run = () => {
      const cosmology = new CosmologySubsystem(PLANCK_2018);
      const structure = new StructureSubsystem(cosmology, { gridSize: 32, boxSize: 256, webThreshold: 0.3, truncated: true });
      const engine = new SimulationEngine({
        seed: 'web',
        clocks: [{ id: 'cosmic', time: cosmology.startTimeSeconds, rate: 0.25 * GYR, minTime: 0, maxTime: 100 * GYR }],
      });
      engine.register(cosmology).register(structure).start();
      engine.run(60);
      return { engine, structure };
    };
    const { engine, structure } = run();
    const types = engine.history.all().map((e) => e.type);
    expect(types).toContain('structure.first-shell-crossing');
    expect(types).toContain('structure.cosmic-web');
    const firstCrossing = engine.history.all().find((e) => e.type === 'structure.first-shell-crossing')!;
    expect(firstCrossing.time).toBeLessThan(new FriedmannModel(PLANCK_2018).ageSeconds(1));
    const obs = structure.observables();
    expect(obs.voidFraction.value + obs.sheetFraction.value + obs.filamentFraction.value + obs.knotFraction.value).toBeCloseTo(1, 10);
    expect(run().structure.observables().filamentFraction.value).toBe(obs.filamentFraction.value);
  });
});

describe('truncated Zel\'dovich approximation', () => {
  it('smoothing radius gives σ_G = 1 and reduces small-scale power', () => {
    const ps = new PowerSpectrum(PLANCK_2018);
    const R = nonlinearSmoothingRadius(ps);
    expect(R).toBeGreaterThan(0.5);
    expect(R).toBeLessThan(10);
    expect(ps.sigmaGaussian(R)).toBeCloseTo(1, 5);
    const raw = generateZeldovichField(ps, 16, 256, Rng.fromSeed('t'));
    const smooth = generateZeldovichField(ps, 16, 256, Rng.fromSeed('t'), R);
    expect(smooth.stats.deltaRms).toBeLessThan(raw.stats.deltaRms);
  });
});
