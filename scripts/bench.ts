/**
 * Performance benchmarks for the simulation core. Run with `pnpm bench`.
 * Reports median wall time over several runs; compare against docs/architecture/performance.md.
 */
import { Rng, fft3d } from '@genesis/mathematics';
import { GYR } from '@genesis/core';
import { SimulationEngine } from '@genesis/simulation';
import { CosmologySubsystem, PowerSpectrum, PLANCK_2018, generateZeldovichField, nonlinearSmoothingRadius } from '@genesis/cosmology';

function bench(name: string, fn: () => void, runs = 5): void {
  fn(); // warm-up (JIT)
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  console.log(`${name.padEnd(64)} median ${times[Math.floor(runs / 2)].toFixed(1).padStart(8)} ms   min ${times[0].toFixed(1).padStart(8)} ms`);
}

const ps = new PowerSpectrum(PLANCK_2018);
const R = nonlinearSmoothingRadius(ps);
bench('3-D complex FFT, 64³', () => {
  const n = 64;
  fft3d(new Float64Array(n ** 3).fill(1), new Float64Array(n ** 3), n);
});
bench("Zel'dovich field 32³ (10 FFTs + 3×3 eigen per cell)", () => void generateZeldovichField(ps, 32, 256, Rng.fromSeed('b'), R));
bench("Zel'dovich field 64³", () => void generateZeldovichField(ps, 64, 256, Rng.fromSeed('b'), R), 3);
bench('Cosmology: Big Bang → 13.8 Gyr, 750 log-ticks (with epoch detection)', () => {
  const c = new CosmologySubsystem(PLANCK_2018);
  const e = new SimulationEngine({
    seed: 'b',
    clocks: [{ id: 'cosmic', time: c.startTimeSeconds, rate: Math.log(1.02), mode: 'logarithmic', minTime: 0, maxTime: 13.8 * GYR }],
  });
  e.register(c).start();
  e.run(750);
});
bench('Cosmology: single jump Big Bang → 13.8 Gyr (timeline scrub)', () => {
  const c = new CosmologySubsystem(PLANCK_2018);
  const e = new SimulationEngine({ seed: 'b', clocks: [{ id: 'cosmic', time: c.startTimeSeconds, rate: 1, minTime: 0, maxTime: 100 * GYR }] });
  e.register(c).start();
  e.advanceClockTo('cosmic', 13.8 * GYR);
});
