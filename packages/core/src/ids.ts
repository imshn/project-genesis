/**
 * Entity identifiers. IDs are deterministic: a simulation allocates them from a
 * monotonically increasing counter that is part of the saved state, so replaying the same
 * seed and inputs yields identical IDs. The prefix names the entity type.
 */
declare const entityIdBrand: unique symbol;
export type EntityId = string & { readonly [entityIdBrand]: true };

export const ENTITY_TYPES = ['universe', 'region', 'galaxy', 'star', 'planet', 'event', 'sample', 'organism'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export function makeEntityId(type: EntityType, serial: number): EntityId {
  return `${type}:${serial.toString(36).padStart(6, '0')}` as EntityId;
}

export function parseEntityId(id: string): { type: EntityType; serial: number } {
  const m = /^([a-z]+):([0-9a-z]+)$/.exec(id);
  if (!m || !(ENTITY_TYPES as readonly string[]).includes(m[1])) throw new Error(`Invalid entity id: ${id}`);
  return { type: m[1] as EntityType, serial: parseInt(m[2], 36) };
}

export function isEntityId(id: string): id is EntityId {
  try {
    parseEntityId(id);
    return true;
  } catch {
    return false;
  }
}
