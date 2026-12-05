import { z } from 'zod';

/** A notebook entry: something the player found, with the readings taken at the time. */
export const discoverySchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['landing', 'sample', 'molecule', 'organism']),
  universeSeed: z.string(),
  system: z.string(),
  planet: z.string(),
  title: z.string(),
  /** Real time of discovery (ISO). */
  foundAt: z.string(),
  /** Free-form readings, each a {label, value, unit, kind} row. */
  readings: z.array(z.object({ label: z.string(), value: z.union([z.number(), z.string()]), unit: z.string().optional(), kind: z.string() })),
});
export type Discovery = z.infer<typeof discoverySchema>;

export interface DiscoveryStore {
  list(universeSeed?: string): Promise<Discovery[]>;
  add(d: Discovery): Promise<void>;
  clear(universeSeed: string): Promise<void>;
}

export class MemoryDiscoveryStore implements DiscoveryStore {
  private rows = new Map<string, Discovery>();
  async list(seed?: string) {
    return [...this.rows.values()].filter((d) => seed == null || d.universeSeed === seed).sort((a, b) => a.foundAt.localeCompare(b.foundAt));
  }
  async add(d: Discovery) {
    this.rows.set(d.id, discoverySchema.parse(d));
  }
  async clear(seed: string) {
    for (const [k, v] of this.rows) if (v.universeSeed === seed) this.rows.delete(k);
  }
}

/** IndexedDB discovery database (separate DB from saves so either can evolve independently). */
export class IndexedDbDiscoveryStore implements DiscoveryStore {
  private db: Promise<IDBDatabase>;
  constructor(factory: IDBFactory = globalThis.indexedDB) {
    this.db = new Promise((resolve, reject) => {
      const req = factory.open('project-genesis-discoveries', 1);
      req.onupgradeneeded = () => {
        const s = req.result.createObjectStore('discoveries', { keyPath: 'id' });
        s.createIndex('universeSeed', 'universeSeed');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  private async store(mode: IDBTransactionMode) {
    return (await this.db).transaction('discoveries', mode).objectStore('discoveries');
  }
  async list(seed?: string): Promise<Discovery[]> {
    const s = await this.store('readonly');
    const req = seed == null ? s.getAll() : s.index('universeSeed').getAll(seed);
    const rows = await new Promise<unknown[]>((res, rej) => {
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    return rows.flatMap((r) => {
      const p = discoverySchema.safeParse(r);
      return p.success ? [p.data] : [];
    }).sort((a, b) => a.foundAt.localeCompare(b.foundAt));
  }
  async add(d: Discovery): Promise<void> {
    const s = await this.store('readwrite');
    const req = s.put(discoverySchema.parse(d));
    await new Promise<void>((res, rej) => {
      req.onsuccess = () => res();
      req.onerror = () => rej(req.error);
    });
  }
  async clear(seed: string): Promise<void> {
    for (const d of await this.list(seed)) {
      const s = await this.store('readwrite');
      s.delete(d.id);
    }
  }
}

/** IndexedDB when it opens, otherwise memory for the rest of the session. */
export function createDiscoveryStore(): DiscoveryStore {
  const memory = new MemoryDiscoveryStore();
  let active: DiscoveryStore = memory;
  try {
    if (typeof indexedDB !== 'undefined') active = new IndexedDbDiscoveryStore();
  } catch {
    active = memory;
  }
  const run = async <T>(f: (s: DiscoveryStore) => Promise<T>): Promise<T> => {
    try {
      return await f(active);
    } catch {
      active = memory;
      return f(memory);
    }
  };
  return { list: (s) => run((x) => x.list(s)), add: (d) => run((x) => x.add(d)), clear: (s) => run((x) => x.clear(s)) };
}
