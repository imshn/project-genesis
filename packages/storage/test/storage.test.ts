import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { sampleNormal } from '@genesis/mathematics';
import { SimulationEngine, type Subsystem, type StepContext } from '@genesis/simulation';
import { buildSaveFile, applySaveFile, MemorySaveStore, IndexedDbSaveStore, migrateAndValidate, type SaveStore } from '../src/index.ts';
import { z } from 'zod';

class Noise implements Subsystem<{ x: number }> {
  readonly id = 'noise';
  readonly version = '1';
  readonly clock = 'main';
  x = 0;
  step(ctx: StepContext) {
    this.x += sampleNormal(ctx.rng);
    if (ctx.tick === 5) ctx.emit({ type: 'five', title: 'Tick five', kind: 'statistical', payload: { x: this.x } });
  }
  snapshot() {
    return { x: this.x };
  }
  restore(s: { x: number }) {
    this.x = s.x;
  }
}

const makeEngine = () => {
  const e = new SimulationEngine({ seed: 'save-test', clocks: [{ id: 'main', time: 0, rate: 1, minTime: 0, maxTime: 1e6 }] });
  e.register(new Noise()).start();
  return e;
};

describe.each<[string, () => SaveStore]>([
  ['memory', () => new MemorySaveStore()],
  ['indexeddb', () => new IndexedDbSaveStore()],
])('%s save store', (_name, makeStore) => {
  it('round-trips a running simulation and continues bit-identically', async () => {
    const store = makeStore();
    const a = makeEngine();
    a.run(20);
    await store.save(buildSaveFile({ id: 'slot-1', name: 'Test', engine: a, universeConfig: { foo: 1 } }));
    a.run(30);
    const b = makeEngine();
    applySaveFile(b, await store.load('slot-1'));
    expect(b.tick).toBe(20);
    expect(b.history.all()[0].title).toBe('Tick five');
    b.run(30);
    expect(b.subsystem<Noise>('noise').x).toBe(a.subsystem<Noise>('noise').x);
    const list = await store.list();
    expect(list.find((s) => s.id === 'slot-1')).toMatchObject({ seed: 'save-test', events: 1 });
    await store.remove('slot-1');
    await expect(store.load('slot-1')).rejects.toThrow();
  });
});

describe('save validation and migration', () => {
  const valid = () => {
    const e = makeEngine();
    e.run(10);
    return buildSaveFile({ id: 'x', name: 'X', engine: e, universeConfig: {} });
  };

  it('rejects corrupted data with a clear error', () => {
    const bad = valid() as unknown as { engine: { clocks: { time: unknown }[] } };
    bad.engine.clocks[0].time = 'yesterday';
    expect(() => migrateAndValidate(bad)).toThrow(/engine\.clocks\.0\.time/);
    expect(() => migrateAndValidate({ format: 'something-else' })).toThrow(/Not a Project Genesis/);
  });

  it('rejects saves from a newer format version', () => {
    expect(() => migrateAndValidate({ ...valid(), formatVersion: 99 })).toThrow(/newer version/);
  });

  it('detects inconsistent history', () => {
    const s = valid();
    s.history = [];
    expect(() => migrateAndValidate(s)).toThrow(/history length/);
  });

  it('applies migrations in sequence', () => {
    const schema = z.object({ format: z.literal('project-genesis-save'), formatVersion: z.literal(3), a: z.number(), b: z.number() });
    const out = migrateAndValidate(
      { format: 'project-genesis-save', formatVersion: 1, a: 1 },
      { 1: (d) => ({ ...d, a: (d.a as number) + 1 }), 2: (d) => ({ ...d, b: 10 }) },
      3,
      schema,
    ) as unknown as { a: number; b: number; formatVersion: number };
    expect(out).toMatchObject({ a: 2, b: 10, formatVersion: 3 });
  });
});
