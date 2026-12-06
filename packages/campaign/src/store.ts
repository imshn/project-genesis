import { campaignEventSchema, type CampaignEvent } from './events.ts';

/** The player's campaign log for each universe. Recording an event with an existing id replaces it. */
export interface CampaignStore {
  list(universeSeed: string): Promise<CampaignEvent[]>;
  record(e: CampaignEvent): Promise<void>;
  clear(universeSeed: string): Promise<void>;
}

const byTime = (a: CampaignEvent, b: CampaignEvent) => a.at.localeCompare(b.at);

export class MemoryCampaignStore implements CampaignStore {
  private rows = new Map<string, CampaignEvent>();
  private key = (e: { universeSeed: string; id: string }) => `${e.universeSeed}|${e.id}`;
  async list(seed: string) {
    return [...this.rows.values()].filter((e) => e.universeSeed === seed).sort(byTime);
  }
  async record(e: CampaignEvent) {
    const parsed = campaignEventSchema.parse(e);
    const prev = this.rows.get(this.key(parsed));
    // Keep the first time a finding was made.
    this.rows.set(this.key(parsed), prev ? { ...parsed, at: prev.at } : parsed);
  }
  async clear(seed: string) {
    for (const [k, v] of this.rows) if (v.universeSeed === seed) this.rows.delete(k);
  }
}

const promised = <T>(req: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });

/** IndexedDB campaign log ('project-genesis-campaign'), keyed by [universeSeed, id]. */
export class IndexedDbCampaignStore implements CampaignStore {
  private db: Promise<IDBDatabase>;
  constructor(factory: IDBFactory = globalThis.indexedDB) {
    this.db = new Promise((resolve, reject) => {
      const req = factory.open('project-genesis-campaign', 1);
      req.onupgradeneeded = () => {
        const s = req.result.createObjectStore('events', { keyPath: ['universeSeed', 'id'] });
        s.createIndex('universeSeed', 'universeSeed');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  private async store(mode: IDBTransactionMode) {
    return (await this.db).transaction('events', mode).objectStore('events');
  }
  async list(seed: string): Promise<CampaignEvent[]> {
    const rows = await promised((await this.store('readonly')).index('universeSeed').getAll(seed));
    return rows
      .flatMap((r) => {
        const p = campaignEventSchema.safeParse(r);
        return p.success ? [p.data] : [];
      })
      .sort(byTime);
  }
  async record(e: CampaignEvent): Promise<void> {
    const parsed = campaignEventSchema.parse(e);
    const s = await this.store('readwrite');
    const prev = (await promised(s.get([parsed.universeSeed, parsed.id]))) as CampaignEvent | undefined;
    await promised(s.put(prev ? { ...parsed, at: prev.at } : parsed));
  }
  async clear(seed: string): Promise<void> {
    const s = await this.store('readwrite');
    const keys = await promised(s.index('universeSeed').getAllKeys(seed));
    await Promise.all(keys.map((k) => promised(s.delete(k))));
  }
}

/** IndexedDB when it opens, otherwise memory for the rest of the session. */
export function createCampaignStore(): CampaignStore {
  const memory = new MemoryCampaignStore();
  let active: CampaignStore = memory;
  try {
    if (typeof indexedDB !== 'undefined') active = new IndexedDbCampaignStore();
  } catch {
    active = memory;
  }
  const run = async <T>(f: (s: CampaignStore) => Promise<T>): Promise<T> => {
    try {
      return await f(active);
    } catch {
      active = memory;
      return f(memory);
    }
  };
  return { list: (s) => run((x) => x.list(s)), record: (e) => run((x) => x.record(e)), clear: (s) => run((x) => x.clear(s)) };
}
