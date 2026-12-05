import { GYR, type Quantity } from '@genesis/core';
import { SimulationEngine, type Diagnostic, type SimEvent } from '@genesis/simulation';
import { CosmologySubsystem, StructureSubsystem } from '@genesis/cosmology';
import { GalaxySubsystem, NucleosynthesisSubsystem, type GalaxySummary } from '@genesis/astrophysics';
import { buildSaveFile, applySaveFile, type SaveFile } from '@genesis/storage';
import { universeConfigSchema, type UniverseConfig } from './config.ts';

/**
 * A Universe is the single shared world state. Cosmic mode, adventure mode and every renderer
 * (Babylon.js for worlds, Three.js for lab visualisations) read from it; none of them keep a
 * private simulation. Later milestones register astrophysics, planetary, chemistry and
 * biology subsystems on the same engine so all history lives in one timeline.
 */
export class Universe {
  readonly engine: SimulationEngine;
  readonly cosmology: CosmologySubsystem;
  readonly structure: StructureSubsystem;
  readonly nucleosynthesis: NucleosynthesisSubsystem;
  readonly galaxies: GalaxySubsystem;

  constructor(readonly config: UniverseConfig) {
    universeConfigSchema.parse(config);
    this.cosmology = new CosmologySubsystem(config.cosmology, config.aStart);
    this.structure = new StructureSubsystem(this.cosmology, config.structure);
    this.nucleosynthesis = new NucleosynthesisSubsystem(this.cosmology);
    this.galaxies = new GalaxySubsystem(this.cosmology, this.structure);
    const t0 = this.cosmology.startTimeSeconds;
    this.engine = new SimulationEngine({
      seed: config.seed,
      clocks: [
        // Cosmic clock: logarithmic by default so early epochs (years) and late epochs (Gyr) are both visible.
        { id: 'cosmic', time: t0, rate: Math.log(1.02), mode: 'logarithmic', minTime: t0, maxTime: 150 * GYR },
      ],
      checkpointInterval: 20,
      maxCheckpoints: 400,
    });
    this.engine.register(this.cosmology).register(this.nucleosynthesis).register(this.structure).register(this.galaxies);
    this.engine.start();
  }

  get timeSeconds(): number {
    return this.engine.clock('cosmic').time;
  }

  view(sinceEvent = 0): UniverseView {
    const clock = this.engine.clock('cosmic');
    return {
      tick: this.engine.tick,
      timeSeconds: clock.time,
      timeBounds: clock.bounds,
      rate: clock.rate,
      rateMode: clock.mode,
      scaleFactor: this.cosmology.scaleFactor,
      growthFactor: this.cosmology.growthFactor,
      ended: this.cosmology.ended,
      observables: this.engine.observables(),
      diagnostics: this.engine.diagnostics(),
      newEvents: this.engine.history.all().slice(sinceEvent),
      eventCount: this.engine.history.length,
      galaxies: this.galaxies.summaries(),
    };
  }

  toSave(id: string, name: string): SaveFile {
    return buildSaveFile({ id, name, engine: this.engine, universeConfig: this.config });
  }

  static fromSave(file: SaveFile): Universe {
    const config = universeConfigSchema.parse(file.universe.config);
    const u = new Universe(config);
    applySaveFile(u.engine, file);
    return u;
  }
}

/** Plain, structured-cloneable snapshot handed from the simulation worker to the UI. */
export interface UniverseView {
  tick: number;
  timeSeconds: number;
  timeBounds: [number, number];
  rate: number;
  rateMode: 'linear' | 'logarithmic';
  scaleFactor: number;
  growthFactor: number;
  ended: boolean;
  observables: Record<string, Record<string, Quantity>>;
  diagnostics: Diagnostic[];
  newEvents: readonly SimEvent[];
  eventCount: number;
  /** Live galaxies (comoving positions in h⁻¹ Mpc). */
  galaxies: GalaxySummary[];
}
