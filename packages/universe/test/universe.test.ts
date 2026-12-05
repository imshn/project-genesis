import { describe, expect, it } from 'vitest';
import { GYR } from '@genesis/core';
import { migrateAndValidate } from '@genesis/storage';
import { Universe, defaultUniverseConfig, UNIVERSE_PRESETS } from '../src/index.ts';

const small = (seed = 'u') => ({ ...defaultUniverseConfig(seed), structure: { gridSize: 16 as const, boxSize: 256, webThreshold: 0.3, truncated: true } });

describe('Universe', () => {
  it('runs cosmology and structure on one shared clock and history', () => {
    const u = new Universe(small());
    u.engine.advanceClockTo('cosmic', 13.8 * GYR);
    const v = u.view();
    expect(v.observables.cosmology.age.value).toBeCloseTo(13.8, 6);
    expect(v.observables.cosmology.temperature.value).toBeCloseTo(2.7255, 2);
    expect(v.observables.structure.particles.value).toBe(16 ** 3);
    expect(v.newEvents.map((e) => e.source)).toEqual(expect.arrayContaining(['cosmology', 'structure']));
  });

  it('every observable carries provenance', () => {
    const u = new Universe(small());
    for (const group of Object.values(u.view().observables))
      for (const q of Object.values(group)) {
        expect(q.model).toMatch(/\./);
        expect(['established', 'approximation', 'statistical', 'fictional', 'placeholder', 'measured']).toContain(q.kind);
      }
  });

  it('logarithmic cosmic clock spans early and late universe', () => {
    const u = new Universe(small());
    const t0 = u.timeSeconds;
    u.engine.run(100);
    expect(u.timeSeconds / t0).toBeCloseTo(1.02 ** 100, 6);
  });

  it('scrubbing backwards restores consistent state', () => {
    const u = new Universe(small());
    u.engine.run(1500);
    const events = u.engine.history.length;
    u.engine.seek('cosmic', 1 * GYR);
    expect(u.view().observables.cosmology.age.value).toBeCloseTo(1, 9);
    expect(u.engine.history.length).toBeLessThan(events);
    expect(u.engine.history.all().every((e) => e.time <= 1 * GYR + 1)).toBe(true);
  });

  it('save → validate → load reproduces the universe', () => {
    const u = new Universe(small('save'));
    u.engine.run(800);
    const file = JSON.parse(JSON.stringify(u.toSave('s1', 'My universe')));
    const restored = Universe.fromSave(migrateAndValidate(file));
    expect(restored.cosmology.scaleFactor).toBe(u.cosmology.scaleFactor);
    u.engine.run(50);
    restored.engine.run(50);
    expect(restored.cosmology.scaleFactor).toBe(u.cosmology.scaleFactor);
    expect(restored.engine.history.length).toBe(u.engine.history.length);
  });

  it('all presets are valid universes', () => {
    for (const p of Object.values(UNIVERSE_PRESETS)) {
      const c = small();
      expect(() => new Universe({ ...c, cosmology: { ...c.cosmology, ...p.cosmology } })).not.toThrow();
    }
  });
});
