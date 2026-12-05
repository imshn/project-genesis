import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { IndexedDbDiscoveryStore, MemoryDiscoveryStore, type Discovery } from '../src/index.ts';

const d = (id: string, seed: string, t: string): Discovery => ({
  id, kind: 'sample', universeSeed: seed, system: 'S', planet: 'P', title: id, foundAt: t,
  readings: [{ label: 'Gravity', value: 9.8, unit: 'm/s²', kind: 'established' }],
});

for (const [name, make] of [['memory', () => new MemoryDiscoveryStore()], ['indexeddb', () => new IndexedDbDiscoveryStore()]] as const) {
  describe(`discovery store (${name})`, () => {
    it('adds, lists by universe in time order, and clears', async () => {
      const s = make();
      await s.add(d('b', 'u1', '2026-01-02'));
      await s.add(d('a', 'u1', '2026-01-01'));
      await s.add(d('c', 'u2', '2026-01-03'));
      expect((await s.list('u1')).map((x) => x.id)).toEqual(['a', 'b']);
      await s.clear('u1');
      expect(await s.list('u1')).toEqual([]);
      expect((await s.list('u2')).length).toBe(1);
    });
  });
}
