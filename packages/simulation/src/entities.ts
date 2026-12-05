import { makeEntityId, type EntityId, type EntityType } from '@genesis/core';

export interface EntityRecord {
  readonly id: EntityId;
  readonly type: EntityType;
  name: string;
  parent?: EntityId;
  /** Simulated creation time (s) on the owning clock. */
  readonly createdAt: number;
  readonly owner: string;
  /** JSON-serialisable properties owned by the creating subsystem. */
  properties: Record<string, unknown>;
  /** Named relations to other entities, e.g. { orbits: 'star:00001a' }. */
  relations: Record<string, EntityId>;
}

export interface EntityRegistryState {
  nextSerial: number;
  entities: EntityRecord[];
}

/** Owns entity identity and relationships. Deterministic id allocation. */
export class EntityRegistry {
  private nextSerial = 1;
  private entities = new Map<EntityId, EntityRecord>();

  allocateId(type: EntityType): EntityId {
    return makeEntityId(type, this.nextSerial++);
  }

  create(input: Omit<EntityRecord, 'id' | 'relations' | 'properties'> & Partial<Pick<EntityRecord, 'relations' | 'properties'>>): EntityRecord {
    const record: EntityRecord = { relations: {}, properties: {}, ...input, id: this.allocateId(input.type) };
    this.entities.set(record.id, record);
    return record;
  }

  get(id: EntityId): EntityRecord | undefined {
    return this.entities.get(id);
  }

  byType(type: EntityType): EntityRecord[] {
    return [...this.entities.values()].filter((e) => e.type === type);
  }

  children(parent: EntityId): EntityRecord[] {
    return [...this.entities.values()].filter((e) => e.parent === parent);
  }

  remove(id: EntityId): boolean {
    return this.entities.delete(id);
  }

  get size(): number {
    return this.entities.size;
  }

  snapshot(): EntityRegistryState {
    return { nextSerial: this.nextSerial, entities: structuredClone([...this.entities.values()]) };
  }

  restore(s: EntityRegistryState): void {
    this.nextSerial = s.nextSerial;
    this.entities = new Map(structuredClone(s.entities).map((e) => [e.id, e]));
  }
}
