import { describe, expect, it } from 'vitest';
import { Rng } from '@genesis/mathematics';
import { FriedmannModel } from '../src/friedmann.ts';
import { PLANCK_2018 } from '../src/parameters.ts';
import { PowerSpectrum } from '../src/power-spectrum.ts';
import { heathGrowth } from '../src/growth.ts';
import { initialDisplacement, linearGrowthHistory, runParticleMesh, trajectoryDisplacement, type ExpansionModel } from '../src/nbody.ts';

const fm = new FriedmannModel(PLANCK_2018);
const model: ExpansionModel = { E: (a) => fm.E(a), omegaM: PLANCK_2018.omegaM, omegaR: fm.derived.omegaR };

describe('linear growth history', () => {
  it('matches the Heath integral where radiation is negligible', () => {
    const noRad: ExpansionModel = { E: (a) => Math.sqrt(0.3 / a ** 3 + 0.7), omegaM: 0.3, omegaR: 0 };
    const fm2 = { E: noRad.E, params: { omegaM: 0.3 } } as unknown as FriedmannModel;
    const { D } = linearGrowthHistory(noRad, [0.1, 0.5]);
    const h1 = heathGrowth(fm2, 1);
    expect(D[0]).toBeCloseTo(heathGrowth(fm2, 0.1) / h1, 4);
    expect(D[1]).toBeCloseTo(heathGrowth(fm2, 0.5) / h1, 4);
  });
});

describe('particle-mesh N-body', () => {
  it('grows a small-amplitude plane wave at the linear-theory rate', () => {
    const n = 32;
    const box = 32 * 6.25;
    const N3 = n ** 3;
    const psi = [new Float64Array(N3), new Float64Array(N3), new Float64Array(N3)];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      psi[0][(i * n + j) * n + k] = 1.5 * Math.sin((2 * Math.PI * (i + 0.5)) / n);
    }
    const t = runParticleMesh(psi, n, box, model, { aStart: 0.02, aEnd: 1, dlnA: 0.1 });
    const idx = (2 * n + 3) * n + 5; // i = 2
    const want = (1.5 * Math.sin((2 * Math.PI * 2.5) / n)) / (box / n);
    const d = trajectoryDisplacement(t, idx, 1);
    // Discrete gradient, Laplacian and CIC smoothing weaken the force by ≈ 1% at this wavelength.
    expect(d[0] / want).toBeGreaterThan(0.96);
    expect(d[0] / want).toBeLessThan(1.01);
    expect(Math.abs(d[1]) + Math.abs(d[2])).toBeLessThan(1e-3 * Math.abs(want));
  });

  it('is deterministic and becomes non-linear by z = 0', () => {
    const run = () => {
      const spec = new PowerSpectrum(PLANCK_2018);
      const psi = initialDisplacement(spec, 16, 128, Rng.fromSeed('pm'));
      return runParticleMesh(psi, 16, 128, model, { aEnd: 1 });
    };
    const a = run();
    const b = run();
    expect(Array.from(a.displacement.at(-1)!)).toEqual(Array.from(b.displacement.at(-1)!));
    // Density contrast grows monotonically and the densest cells are strongly non-linear today.
    for (let i = 1; i < a.deltaRms.length; i++) expect(a.deltaRms[i]).toBeGreaterThan(a.deltaRms[i - 1]);
    expect(a.deltaRms.at(-1)!).toBeGreaterThan(0.3);
    expect(a.maxDensity.at(-1)!).toBeGreaterThan(3);
  });

  it('conserves total momentum', () => {
    const spec = new PowerSpectrum(PLANCK_2018);
    const n = 16;
    const psi = initialDisplacement(spec, n, 128, Rng.fromSeed('mom'));
    const t = runParticleMesh(psi, n, 128, model, { aEnd: 1 });
    // Mean displacement of all particles stays ≈ 0 (no net force on the box).
    let s = 0, s2 = 0;
    const last = t.displacement.at(-1)!;
    for (let i = 0; i < last.length; i += 3) { s += last[i]; s2 += last[i] ** 2; }
    const N = last.length / 3;
    expect(Math.abs(s / N)).toBeLessThan(0.01 * Math.sqrt(s2 / N));
  });
});
