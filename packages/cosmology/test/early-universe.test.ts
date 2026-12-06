import { describe, expect, it } from 'vitest';
import { EarlyUniverse, PLANCK_2018, PLANCK_TIME, gStar } from '../src/index.ts';

const eu = new EarlyUniverse(PLANCK_2018, { heliumFraction: 0.247 });

describe('early universe timeline', () => {
  it('prints a summary', () => {
    console.log({ efolds: eu.efolds, H: eu.hInflation, seedR: eu.seedRadius, seedMass: eu.seedMass, rho: eu.inflationDensity, Treh: eu.reheatK, tEnd: eu.tInflationEnd, chi0Gly: eu.observableRadius / 9.4607e24, zStar: eu.zStar, tStarYr: eu.tStar / 3.156e7, npF: eu.npFreeze });
    for (const e of eu.epochs) console.log(e.id, e.from.toFixed(2));
    for (const lt of [-30, -11, -5, 0, 1, 2, 2.3, 3, 10, 13]) { const s = eu.at(10 ** lt); console.log(lt, s.temperature.toExponential(2), (s.radius / 9.46e15).toExponential(2) + ' ly', s.density.toExponential(2), s.epoch.id, s.neutronToProton?.toFixed(3), s.helium.toFixed(3), s.transparency.toFixed(2)); }
  });
  it('matches textbook landmarks', () => {
    expect(PLANCK_TIME).toBeCloseTo(5.39e-44, 46);
    expect(gStar(1e6)).toBe(106.75);
    expect(gStar(0.01)).toBeCloseTo(3.36, 2);
    // 1 MeV ≈ 1.16e10 K at about 1 s
    const t1 = eu.timeAtTemperature(1.16e10);
    expect(t1).toBeGreaterThan(0.5);
    expect(t1).toBeLessThan(2);
    // last scattering near z ≈ 1090, ~370 000 yr
    expect(eu.zStar).toBeGreaterThan(1080);
    expect(eu.zStar).toBeLessThan(1100);
    expect(eu.tStar / 3.156e7).toBeGreaterThan(3.3e5);
    expect(eu.tStar / 3.156e7).toBeLessThan(4.2e5);
    // observable universe today ≈ 46 billion light-years in radius
    expect(eu.observableRadius / 9.4607e24).toBeGreaterThan(44);
    expect(eu.observableRadius / 9.4607e24).toBeLessThan(48);
    // at last scattering the observable patch was ≈ 42 million light-years
    const rRec = eu.at(eu.tStar).radius / 9.4607e15;
    expect(rRec).toBeGreaterThan(3.5e7);
    expect(rRec).toBeLessThan(5e7);
    // inflation needs roughly 60 e-folds and lasts ~1e-36 s at the assumed scale
    expect(eu.efolds).toBeGreaterThan(50);
    expect(eu.efolds).toBeLessThan(70);
    expect(eu.tInflationEnd).toBeLessThan(1e-34);
    // time and temperature are monotonic and invert each other
    for (const T of [1e27, 1e15, 1e12, 1e10, 1e9, 3e8, 1e5, 4000]) {
      expect(eu.temperatureAt(eu.timeAtTemperature(T)) / T).toBeCloseTo(1, 2);
    }
  });
  it('helium comes out as passed in and the patch only grows', () => {
    expect(eu.at(1e4).helium).toBeCloseTo(0.247, 3);
    let last = 0;
    for (let lt = -37.5; lt < 13; lt += 0.25) { const r = eu.at(10 ** lt).radius; expect(r).toBeGreaterThanOrEqual(last * 0.999); last = r; }
  });
});
