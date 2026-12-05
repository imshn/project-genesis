import type { Rng } from '@genesis/mathematics';
import type { ModelKind, Quantity } from '@genesis/core';
import type { EventInput } from './events.ts';
import type { EntityRegistry } from './entities.ts';

export interface Diagnostic {
  readonly subsystem: string;
  readonly level: 'info' | 'warning' | 'error';
  readonly code: string;
  readonly message: string;
  readonly value?: number;
}

export interface StepContext {
  /** Engine tick number being executed. */
  readonly tick: number;
  /** Time on this subsystem's clock at the start of the step (s). */
  readonly time: number;
  /** Deterministic RNG stream private to the subsystem (state is saved with it). */
  readonly rng: Rng;
  readonly entities: EntityRegistry;
  emit(event: EventInput): void;
  /** Restrict the subsystem's clock (e.g. a recollapsing universe ends at the Big Crunch). */
  limitClock(maxTime: number): void;
}

export interface InterventionSpec {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  /** How the scientific community would regard changing this mid-simulation. */
  readonly kind: ModelKind;
  readonly note: string;
}

/**
 * A scientific subsystem plugged into the engine. Subsystems own their state, must be
 * deterministic given (state, dt, rng), and must snapshot to JSON-serialisable data.
 */
export interface Subsystem<S = unknown> {
  readonly id: string;
  /** Bumped when the model changes in a way that alters results. */
  readonly version: string;
  /** Clock that drives this subsystem. */
  readonly clock: string;
  /** Called once when the engine starts or after restore if needed. */
  init?(ctx: StepContext): void;
  /** Advance by dt seconds (dt may be negative only if `reversible` is true). */
  step(ctx: StepContext, dt: number): void;
  readonly reversible?: boolean;
  /**
   * Largest forward step (seconds) this subsystem can take from its current state without losing
   * accuracy. The engine splits long jumps (timeline scrubbing) into sub-steps no larger than this,
   * so seeking and playing produce the same history. Omit for "no limit".
   */
  maxStep?(): number;
  snapshot(): S;
  restore(state: S): void;
  /** Observable quantities with provenance, for inspectors. */
  observables?(): Record<string, Quantity>;
  diagnostics?(): Diagnostic[];
  interventions?(): InterventionSpec[];
  applyIntervention?(key: string, value: number): void;
}
