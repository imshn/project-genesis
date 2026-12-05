import { describe, expect, it } from 'vitest';
import { GYR } from '@genesis/core';
import { SimulationEngine } from '@genesis/simulation';
import {
  FriedmannModel, PLANCK_2018, CosmologySubsystem, heathGrowth, validateParameters, deriveParameters,
  type CosmologyParameters,
} from '../src/index.ts';

const EDS: CosmologyParameters = { ...PLANCK_2018, omegaM: 1, omegaB: 0.05, flat: true, includeRadiation: false };
const LCDM_NORAD: CosmologyParameters = { ...PLANCK_2018, includeRadiation: false };

function runEngine(params: CosmologyParameters, untilGyr: number, ratePerTick = 0.5) {
  const cosmology = new CosmologySubsystem(params);
  const engine = new SimulationEngine({
    seed: 'cosmo-test',
    clocks: [{ id: 'cosmic', time: cosmology.startTimeSeconds, rate: ratePerTick * GYR, minTime: cosmology.startTimeSeconds, maxTime: 200 * GYR }],
  });
  engine.register(cosmology);
  engine.start();
  engine.advanceClockTo('cosmic', untilGyr * GYR);
  return { engine, cosmology };
}

describe('Friedmann background — analytic validation', () => {
  it('Einstein–de Sitter age is 2/(3H₀)', () => {
    const m = new FriedmannModel(EDS);
    expect(m.tauOfA(1)).toBeCloseTo(2 / 3, 10);
  });

  it('flat ΛCDM age matches the closed form (2/3√Ω_Λ) asinh(√(Ω_Λ/Ω_m) a^{3/2})', () => {
    const m = new FriedmannModel(LCDM_NORAD);
    const oL = m.derived.omegaLambda;
    for (const a of [0.1, 0.5, 1, 2]) {
      const exact = (2 / (3 * Math.sqrt(oL))) * Math.asinh(Math.sqrt(oL / LCDM_NORAD.omegaM) * a ** 1.5);
      expect(Math.abs(m.tauOfA(a) - exact) / exact).toBeLessThan(1e-9);
    }
  });

  it('radiation era: t = a²/(2H₀√Ω_r) at early times', () => {
    const m = new FriedmannModel(PLANCK_2018);
    const a = 1e-7;
    expect(m.tauOfA(a) / (a * a / (2 * Math.sqrt(m.derived.omegaR)))).toBeCloseTo(1, 3);
  });

  it('Planck 2018 parameters give an age of ≈ 13.79 Gyr', () => {
    const m = new FriedmannModel(PLANCK_2018);
    const age = m.ageSeconds(1) / GYR;
    // Planck 2018 quotes 13.787 ± 0.020 Gyr (includes 0.06 eV neutrino mass, which we neglect).
    expect(age).toBeGreaterThan(13.74);
    expect(age).toBeLessThan(13.84);
  });

  it('aOfTau inverts tauOfA', () => {
    const m = new FriedmannModel(PLANCK_2018);
    expect(m.aOfTau(m.tauOfA(0.37))).toBeCloseTo(0.37, 10);
  });

  it('density fractions sum to 1 and q₀ ≈ −0.53 for Planck', () => {
    const m = new FriedmannModel(PLANCK_2018);
    const f = m.densityFractions(0.3);
    expect(f.matter + f.radiation + f.darkEnergy + f.curvature).toBeCloseTo(1, 12);
    expect(m.deceleration(1)).toBeCloseTo(0.5 * 0.3111 - 0.6889 + 0.0001, 2);
  });

  it('critical density today ≈ 8.6e-27 kg/m³ for H₀ = 67.66', () => {
    expect(new FriedmannModel(PLANCK_2018).criticalDensity(1)).toBeCloseTo(8.6e-27, 28);
  });
});

describe('parameter validation', () => {
  it('rejects nonsense and universes that never reach a = 1', () => {
    expect(() => validateParameters({ ...PLANCK_2018, h0: 5 })).toThrow();
    expect(() => validateParameters({ ...PLANCK_2018, flat: false, omegaM: 0.3, omegaLambda: 2.9 })).toThrow(/stops expanding/);
    expect(() => validateParameters(PLANCK_2018)).not.toThrow();
  });
  it('flat universe derives Ω_Λ = 1 − Ω_m − Ω_r', () => {
    const d = deriveParameters(PLANCK_2018);
    expect(d.omegaLambda + PLANCK_2018.omegaM + d.omegaR).toBeCloseTo(1, 14);
    expect(d.omegaR).toBeCloseTo(9.1e-5, 6);
  });
});

describe('CosmologySubsystem — ODE integration', () => {
  it('reaches a = 1 at the analytic age for flat ΛCDM without radiation', () => {
    const m = new FriedmannModel(LCDM_NORAD);
    const { cosmology } = runEngine(LCDM_NORAD, m.ageSeconds(1) / GYR);
    expect(cosmology.scaleFactor).toBeCloseTo(1, 8);
  });

  it('growth ODE matches the Heath integral (ΛCDM, no radiation)', () => {
    const m = new FriedmannModel(LCDM_NORAD);
    const { cosmology } = runEngine(LCDM_NORAD, m.ageSeconds(0.5) / GYR);
    const ratio = heathGrowth(m, 0.5) / heathGrowth(m, 1);
    expect(cosmology.scaleFactor).toBeCloseTo(0.5, 8);
    expect(cosmology.growthFactor / ratio).toBeCloseTo(1, 5);
  });

  it('growth in Einstein–de Sitter is D = a', () => {
    const m = new FriedmannModel(EDS);
    const { cosmology } = runEngine(EDS, m.ageSeconds(0.25) / GYR);
    expect(cosmology.growthFactor).toBeCloseTo(0.25, 6);
  });

  it('keeps the Friedmann constraint to < 1e-6 over 13.8 Gyr in many small steps', () => {
    const cosmology = new CosmologySubsystem(PLANCK_2018);
    const engine = new SimulationEngine({
      seed: 's',
      clocks: [{ id: 'cosmic', time: cosmology.startTimeSeconds, rate: 0.1 * GYR, minTime: 0, maxTime: 13.8 * GYR }],
    });
    engine.register(cosmology).start();
    engine.run(140);
    const residual = cosmology.diagnostics().find((d) => d.code === 'friedmann-constraint')!.value!;
    expect(residual).toBeLessThan(1e-6);
    expect(cosmology.growthFactor).toBeCloseTo(1, 2);
  });

  it('records cosmic epochs in order with physically correct redshifts', () => {
    const { engine } = runEngine(PLANCK_2018, 14);
    const events = engine.history.all();
    const keys = events.map((e) => e.type);
    expect(keys).toEqual([
      'cosmology.radiation-matter-equality',
      'cosmology.photon-decoupling',
      'cosmology.acceleration-onset',
      'cosmology.matter-dark-energy-equality',
      'cosmology.present-epoch',
    ]);
    const z = (type: string) => events.find((e) => e.type === type)!.payload.redshift as number;
    expect(z('cosmology.radiation-matter-equality')).toBeCloseTo(3400, -2); // Planck: 3387 ± 21
    expect(z('cosmology.photon-decoupling')).toBeCloseTo(3000 / 2.7255 - 1, 3); // 3000 K criterion
    expect(z('cosmology.acceleration-onset')).toBeGreaterThan(0.6);
    expect(z('cosmology.acceleration-onset')).toBeLessThan(0.7);
    expect(z('cosmology.matter-dark-energy-equality')).toBeCloseTo(0.30, 2);
    const present = events.find((e) => e.type === 'cosmology.present-epoch')!;
    expect(present.time / GYR).toBeCloseTo(new FriedmannModel(PLANCK_2018).ageSeconds(1) / GYR, 6);
    expect(events.find((e) => e.type === 'cosmology.photon-decoupling')!.kind).toBe('approximation');
  });

  it('closed matter-only universe turns around and crunches at t = πΩ_m/(H₀(Ω_m−1)^{3/2})', () => {
    const closed: CosmologyParameters = { ...PLANCK_2018, omegaM: 2, omegaB: 0.05, flat: false, omegaLambda: 0, includeRadiation: false };
    const m = new FriedmannModel(closed);
    const tCrunch = (Math.PI * 2) / Math.pow(1, 1.5) / m.derived.h0PerSecond / GYR;
    const { engine, cosmology } = runEngine(closed, 200);
    const types = engine.history.all().map((e) => e.type);
    expect(types).toContain('cosmology.turnaround');
    expect(types).toContain('cosmology.big-crunch');
    const crunch = engine.history.all().find((e) => e.type === 'cosmology.big-crunch')!;
    expect(crunch.time / GYR).toBeCloseTo(tCrunch, 3);
    expect(cosmology.ended).toBe(true);
    expect(engine.clock('cosmic').time / GYR).toBeCloseTo(tCrunch, 3);
  });

  it('interventions are fictional, keep the constraint, and change the future', () => {
    const { engine, cosmology } = runEngine(PLANCK_2018, 5);
    const aBefore = cosmology.scaleFactor;
    engine.enqueue({ type: 'intervene', subsystem: 'cosmology', key: 'omegaLambda', value: 0 });
    engine.advanceClockTo('cosmic', 30 * GYR);
    const ev = engine.history.all().find((e) => e.type === 'intervention')!;
    expect(ev.kind).toBe('fictional');
    expect(cosmology.observables().omegaDarkEnergy.kind).toBe('fictional');
    expect(cosmology.diagnostics()[0].value!).toBeLessThan(1e-6);
    expect(cosmology.scaleFactor).toBeGreaterThan(aBefore);
    // Without dark energy there is no acceleration onset after 5 Gyr.
    expect(engine.history.all().some((e) => e.type === 'cosmology.acceleration-onset')).toBe(false);
  });

  it('snapshot/restore reproduces the trajectory exactly', () => {
    const { engine, cosmology } = runEngine(PLANCK_2018, 2);
    const snap = engine.snapshot();
    engine.advanceClockTo('cosmic', 9 * GYR);
    const a1 = cosmology.scaleFactor;
    engine.restore(snap);
    engine.advanceClockTo('cosmic', 9 * GYR);
    expect(cosmology.scaleFactor).toBe(a1);
  });
});
