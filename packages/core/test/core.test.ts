import { describe, expect, it } from 'vitest';
import { makeEntityId, parseEntityId, isEntityId, PARSEC, AU, MPC, kmPerSecPerMpcToPerSecond, formatSeconds, GYR, formatNumber } from '../src/index.ts';

describe('entity ids', () => {
  it('round-trip', () => {
    const id = makeEntityId('galaxy', 12345);
    expect(parseEntityId(id)).toEqual({ type: 'galaxy', serial: 12345 });
    expect(isEntityId('nonsense')).toBe(false);
    expect(isEntityId('dragon:01')).toBe(false);
  });
});

describe('constants', () => {
  it('parsec is ≈ 3.0857e16 m and 206265 AU', () => {
    expect(PARSEC / 3.0856775814913673e16).toBeCloseTo(1, 12);
    expect(PARSEC / AU).toBeCloseTo(206264.806, 3);
  });
  it('Hubble time for H0 = 70 is ≈ 13.97 Gyr', () => {
    expect(1 / kmPerSecPerMpcToPerSecond(70) / GYR).toBeCloseTo(13.968, 2);
    expect(MPC).toBeGreaterThan(3e22);
  });
});

describe('formatting', () => {
  it('formats times and numbers', () => {
    expect(formatSeconds(13.8 * GYR)).toBe('13.80 Gyr');
    expect(formatNumber(1.5e-7)).toBe('1.500×10^-7');
  });
});
