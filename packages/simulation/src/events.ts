import type { EntityId, ModelKind } from '@genesis/core';

/**
 * Event-driven architecture. Subsystems emit events during a tick; the engine records them
 * in the history log (deterministic order: emission order) and dispatches them to listeners
 * after the tick finishes so listeners never observe a half-updated world.
 */
export interface SimEvent<P = Record<string, unknown>> {
  readonly id: EntityId;
  readonly tick: number;
  /** Simulated time (seconds) on the emitting subsystem's clock. */
  readonly time: number;
  readonly clock: string;
  readonly source: string;
  readonly type: string;
  readonly title: string;
  readonly kind: ModelKind;
  readonly payload: P;
}

export type EventInput<P = Record<string, unknown>> = Omit<SimEvent<P>, 'id' | 'tick' | 'time' | 'clock' | 'source'> & {
  /** Exact simulated time of the event if it falls inside the step (defaults to step start). */
  readonly time?: number;
};

export type Listener = (event: SimEvent) => void;

export class EventBus {
  private listeners = new Map<string, Set<Listener>>();

  /** Subscribe to an event type, or '*' for all events. Returns an unsubscribe function. */
  on(type: string, listener: Listener): () => void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(listener);
    return () => set.delete(listener);
  }

  dispatch(event: SimEvent): void {
    for (const l of this.listeners.get(event.type) ?? []) l(event);
    for (const l of this.listeners.get('*') ?? []) l(event);
  }
}

/** Append-only record of everything that happened, truncated when history is rewound. */
export class HistoryLog {
  private events: SimEvent[] = [];

  append(e: SimEvent): void {
    this.events.push(e);
  }
  get length(): number {
    return this.events.length;
  }
  all(): readonly SimEvent[] {
    return this.events;
  }
  truncate(length: number): void {
    this.events.length = Math.min(this.events.length, length);
  }
  replaceAll(events: readonly SimEvent[]): void {
    this.events = [...events];
  }
}
