import { SAVE_FORMAT_VERSION } from '@genesis/core';
import type { SimulationEngine } from '@genesis/simulation';
import type { SaveFile } from './schema.ts';

/** Capture an engine (state + full history) into a save document. */
export function buildSaveFile(args: {
  id: string;
  name: string;
  engine: SimulationEngine;
  universeConfig: Record<string, unknown>;
  savedAt?: Date;
}): SaveFile {
  const snapshot = args.engine.snapshot();
  return {
    format: 'project-genesis-save',
    formatVersion: SAVE_FORMAT_VERSION as 1,
    id: args.id,
    name: args.name,
    savedAt: (args.savedAt ?? new Date()).toISOString(),
    universe: { seed: args.engine.seed, config: structuredClone(args.universeConfig) },
    engine: JSON.parse(JSON.stringify(snapshot)) as SaveFile['engine'],
    history: JSON.parse(JSON.stringify(args.engine.history.all())) as SaveFile['history'],
  };
}

/** Restore engine state and history from a validated save document. */
export function applySaveFile(engine: SimulationEngine, file: SaveFile): void {
  engine.history.replaceAll(file.history as never);
  engine.restore(file.engine as never);
}
