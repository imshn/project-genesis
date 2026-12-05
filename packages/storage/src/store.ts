import { ValidationError } from '@genesis/core';
import { migrateAndValidate } from './migrations.ts';
import { saveFileSchema, summarize, type SaveFile, type SaveSummary } from './schema.ts';

export interface SaveStore {
  list(): Promise<SaveSummary[]>;
  load(id: string): Promise<SaveFile>;
  save(file: SaveFile): Promise<void>;
  remove(id: string): Promise<void>;
}

function assertValid(file: SaveFile): SaveFile {
  const r = saveFileSchema.safeParse(file);
  if (!r.success) throw new ValidationError('Refusing to write an invalid save', r.error.issues.map((i) => i.message));
  return r.data;
}

/** In-memory store (tests, and fallback when IndexedDB is unavailable e.g. private mode). */
export class MemorySaveStore implements SaveStore {
  private files = new Map<string, string>();
  async list() {
    return [...this.files.values()].map((j) => summarize(JSON.parse(j) as SaveFile)).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }
  async load(id: string) {
    const j = this.files.get(id);
    if (!j) throw new Error(`No save "${id}"`);
    return migrateAndValidate(JSON.parse(j));
  }
  async save(file: SaveFile) {
    this.files.set(file.id, JSON.stringify(assertValid(file)));
  }
  async remove(id: string) {
    this.files.delete(id);
  }
}

const DB_NAME = 'project-genesis';
const DB_VERSION = 1;
const STORE = 'saves';

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * IndexedDB-backed store. Records hold a small summary (for fast listing) and the full save
 * as a JSON string (structured clone of large nested objects is slower than one string).
 */
export class IndexedDbSaveStore implements SaveStore {
  private dbPromise: Promise<IDBDatabase> | null = null;
  constructor(private readonly factory: IDBFactory = globalThis.indexedDB) {
    if (!factory) throw new Error('IndexedDB is not available in this environment');
  }

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const req = this.factory.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
      });
    }
    return this.dbPromise;
  }

  private async tx(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.db()).transaction(STORE, mode).objectStore(STORE);
  }

  async list(): Promise<SaveSummary[]> {
    const rows = (await promisify((await this.tx('readonly')).getAll())) as { summary: SaveSummary }[];
    return rows.map((r) => r.summary).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  async load(id: string): Promise<SaveFile> {
    const row = (await promisify((await this.tx('readonly')).get(id))) as { json: string } | undefined;
    if (!row) throw new Error(`No save "${id}"`);
    return migrateAndValidate(JSON.parse(row.json));
  }

  async save(file: SaveFile): Promise<void> {
    const valid = assertValid(file);
    await promisify((await this.tx('readwrite')).put({ id: valid.id, summary: summarize(valid), json: JSON.stringify(valid) }));
  }

  async remove(id: string): Promise<void> {
    await promisify((await this.tx('readwrite')).delete(id));
  }
}

/** Use IndexedDB when available, otherwise memory. */
/**
 * IndexedDB when it works, otherwise memory. Some embedding contexts (sandboxed frames, private
 * windows) expose `indexedDB` but refuse to open it; the first failure switches to memory for the
 * rest of the session so saving still works (without persistence).
 */
export class FallbackSaveStore implements SaveStore {
  private active: SaveStore;
  private readonly memory = new MemorySaveStore();
  persistent: boolean;
  constructor(primary: SaveStore | null) {
    this.active = primary ?? this.memory;
    this.persistent = primary !== null;
  }
  private async run<T>(f: (s: SaveStore) => Promise<T>): Promise<T> {
    if (this.active === this.memory) return f(this.memory);
    try {
      return await f(this.active);
    } catch {
      this.active = this.memory;
      this.persistent = false;
      return f(this.memory);
    }
  }
  list(): Promise<SaveSummary[]> {
    return this.run((s) => s.list());
  }
  load(id: string): Promise<SaveFile> {
    return this.run((s) => s.load(id));
  }
  save(file: SaveFile): Promise<void> {
    return this.run((s) => s.save(file));
  }
  remove(id: string): Promise<void> {
    return this.run((s) => s.remove(id));
  }
}

export function createSaveStore(): SaveStore {
  let idb: SaveStore | null = null;
  try {
    if (typeof indexedDB !== 'undefined') idb = new IndexedDbSaveStore();
  } catch {
    idb = null;
  }
  return new FallbackSaveStore(idb);
}
