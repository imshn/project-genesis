import type { InterventionSpec } from '@genesis/simulation';
import type { GalaxySummary, StellarState } from '@genesis/astrophysics';
import type { PlanetarySystem } from '@genesis/planetary';
import type { SaveFile } from '@genesis/storage';
import type { UniverseConfig, UniverseView } from '@genesis/universe';

/** Messages from the UI thread to the simulation worker. */
export type ToWorker =
  | { type: 'create'; config: UniverseConfig }
  | { type: 'load'; file: SaveFile }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'setRate'; rate: number; mode: 'linear' | 'logarithmic' }
  | { type: 'seek'; timeSeconds: number }
  | { type: 'intervene'; subsystem: string; key: string; value: number }
  | { type: 'save'; id: string; name: string }
  | { type: 'inspectGalaxy'; id: string }
  | { type: 'inspectSystem'; galaxyId: string; starIndex: number };

/** The Zel'dovich field, sent once per universe. Arrays are transferred, not copied. */
export interface FieldPayload {
  n: number;
  boxSize: number;
  displacement: Float32Array;
  eigenvalues: Float32Array;
  webThreshold: number;
  /** N-body trajectory snapshots, when the universe uses the particle-mesh solver. */
  nbody: NBodyPayload | null;
}

/** Particle-mesh snapshots: displacement per particle (Int16, 1/scale cells), sent once per trajectory. */
export interface NBodyPayload {
  version: string;
  a: Float64Array;
  scale: number;
  displacement: Int16Array[];
}

/** Messages from the worker to the UI thread. */
export type FromWorker =
  | { type: 'ready'; config: UniverseConfig; field: FieldPayload; interventions: Record<string, InterventionSpec[]>; view: UniverseView }
  | { type: 'view'; view: UniverseView; eventsFrom: number; tickMs: number; playing: boolean }
  | { type: 'saved'; file: SaveFile }
  | { type: 'progress'; label: string; fraction: number }
  | { type: 'trajectory'; nbody: NBodyPayload | null }
  | { type: 'galaxy'; detail: GalaxyDetail | null }
  | { type: 'system'; system: PlanetarySystem | null }
  | { type: 'error'; message: string; issues?: readonly string[] };

/** A galaxy plus a representative sample of its stars, generated on demand in the worker. */
export interface GalaxyDetail {
  summary: GalaxySummary;
  ageGyr: number;
  stars: StellarState[];
}
