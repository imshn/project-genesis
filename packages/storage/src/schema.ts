import { z } from 'zod';
import { MODEL_KINDS, SAVE_FORMAT_VERSION } from '@genesis/core';

/**
 * Versioned on-disk save format. Every save is validated with Zod both when written and when
 * read, so corrupted or tampered data is rejected with a precise error instead of crashing
 * the simulation later.
 */
const finite = z.number().refine(Number.isFinite, 'must be a finite number');
const u32 = z.number().int().min(0).max(0xffffffff);

export const clockStateSchema = z.object({
  id: z.string().min(1),
  time: finite,
  rate: finite,
  mode: z.enum(['linear', 'logarithmic']).optional(),
  minTime: z.number(),
  maxTime: z.number(),
});

const entityIdSchema = z.string().regex(/^[a-z]+:[0-9a-z]+$/);

export const entityRecordSchema = z.object({
  id: entityIdSchema,
  type: z.string(),
  name: z.string(),
  parent: entityIdSchema.optional(),
  createdAt: finite,
  owner: z.string(),
  properties: z.record(z.string(), z.unknown()),
  relations: z.record(z.string(), entityIdSchema),
});

const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setRate'), clock: z.string(), rate: finite, mode: z.enum(['linear', 'logarithmic']).optional() }),
  z.object({ type: z.literal('intervene'), subsystem: z.string(), key: z.string(), value: finite }),
]);

export const engineSnapshotSchema = z.object({
  simulationVersion: z.string(),
  seed: z.string(),
  tick: z.number().int().min(0),
  clocks: z.array(clockStateSchema).min(1),
  rngStates: z.record(z.string(), z.tuple([u32, u32, u32, u32])),
  entities: z.object({ nextSerial: z.number().int().min(1), entities: z.array(entityRecordSchema) }),
  subsystems: z.record(z.string(), z.object({ version: z.string(), state: z.unknown() })),
  historyLength: z.number().int().min(0),
  commandLog: z.array(z.object({ tick: z.number().int().min(0), command: commandSchema })),
});

export const simEventSchema = z.object({
  id: entityIdSchema,
  tick: z.number().int().min(0),
  time: finite,
  clock: z.string(),
  source: z.string(),
  type: z.string(),
  title: z.string(),
  kind: z.enum(MODEL_KINDS),
  payload: z.record(z.string(), z.unknown()),
});

export const saveFileSchema = z
  .object({
    format: z.literal('project-genesis-save'),
    formatVersion: z.literal(SAVE_FORMAT_VERSION),
    id: z.string().min(1),
    name: z.string().min(1).max(200),
    savedAt: z.string().datetime(),
    /** Universe creation inputs (validated again by @genesis/universe). */
    universe: z.object({ seed: z.string().min(1), config: z.record(z.string(), z.unknown()) }),
    engine: engineSnapshotSchema,
    history: z.array(simEventSchema),
  })
  .superRefine((s, ctx) => {
    if (s.history.length !== s.engine.historyLength) {
      ctx.addIssue({ code: 'custom', message: 'history length does not match engine snapshot', path: ['history'] });
    }
    if (s.engine.seed !== s.universe.seed) {
      ctx.addIssue({ code: 'custom', message: 'engine seed does not match universe seed', path: ['engine', 'seed'] });
    }
  });

export type SaveFile = z.infer<typeof saveFileSchema>;

export interface SaveSummary {
  readonly id: string;
  readonly name: string;
  readonly savedAt: string;
  readonly seed: string;
  readonly simulationVersion: string;
  readonly events: number;
}

export const summarize = (s: SaveFile): SaveSummary => ({
  id: s.id,
  name: s.name,
  savedAt: s.savedAt,
  seed: s.universe.seed,
  simulationVersion: s.engine.simulationVersion,
  events: s.history.length,
});
