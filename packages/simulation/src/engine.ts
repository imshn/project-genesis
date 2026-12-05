import { Rng, type RngState } from '@genesis/mathematics';
import { SIMULATION_VERSION, SimulationError, type Quantity } from '@genesis/core';
import { SimulationClock, type ClockState } from './clock.ts';
import { EventBus, HistoryLog, type EventInput, type SimEvent } from './events.ts';
import { EntityRegistry, type EntityRegistryState } from './entities.ts';
import type { Diagnostic, StepContext, Subsystem } from './subsystem.ts';

export type Command =
  | { readonly type: 'setRate'; readonly clock: string; readonly rate: number; readonly mode?: 'linear' | 'logarithmic' }
  | { readonly type: 'intervene'; readonly subsystem: string; readonly key: string; readonly value: number };

export interface LoggedCommand {
  readonly tick: number;
  readonly command: Command;
}

export interface EngineSnapshot {
  readonly simulationVersion: string;
  readonly seed: string;
  readonly tick: number;
  readonly clocks: ClockState[];
  readonly rngStates: Record<string, RngState>;
  readonly entities: EntityRegistryState;
  readonly subsystems: Record<string, { version: string; state: unknown }>;
  readonly historyLength: number;
  readonly commandLog: LoggedCommand[];
}

export interface EngineConfig {
  seed: string;
  clocks: ClockState[];
  /** Take an automatic checkpoint every N ticks (0 disables). */
  checkpointInterval?: number;
  maxCheckpoints?: number;
}

export interface TickTiming {
  readonly subsystem: string;
  readonly ms: number;
}

/**
 * Central coordinator for all scientific subsystems.
 *
 * Determinism contract: given the same seed, registered subsystems and command log, the
 * engine produces bit-identical state at every tick. Wall-clock time never enters the
 * simulation — callers decide how many ticks to run per frame.
 */
export class SimulationEngine {
  readonly seed: string;
  readonly bus = new EventBus();
  readonly history = new HistoryLog();
  readonly entities = new EntityRegistry();
  private clocks = new Map<string, SimulationClock>();
  private subsystems: Subsystem[] = [];
  private rngs = new Map<string, Rng>();
  private rootRng: Rng;
  private tickCount = 0;
  private pending: Command[] = [];
  private commandLog: LoggedCommand[] = [];
  private checkpoints: EngineSnapshot[] = [];
  private started = false;
  private readonly checkpointInterval: number;
  private readonly maxCheckpoints: number;
  lastTimings: TickTiming[] = [];

  constructor(config: EngineConfig) {
    this.seed = config.seed;
    this.rootRng = Rng.fromSeed(config.seed);
    for (const c of config.clocks) this.clocks.set(c.id, new SimulationClock({ ...c }));
    this.checkpointInterval = config.checkpointInterval ?? 0;
    this.maxCheckpoints = config.maxCheckpoints ?? 256;
  }

  get tick(): number {
    return this.tickCount;
  }

  clock(id: string): SimulationClock {
    const c = this.clocks.get(id);
    if (!c) throw new SimulationError(`Unknown clock "${id}"`);
    return c;
  }

  register<S>(subsystem: Subsystem<S>): this {
    if (this.started) throw new SimulationError('Cannot register subsystems after start()');
    if (this.subsystems.some((s) => s.id === subsystem.id)) throw new SimulationError(`Duplicate subsystem "${subsystem.id}"`);
    this.clock(subsystem.clock); // validate
    this.subsystems.push(subsystem as Subsystem);
    this.rngs.set(subsystem.id, this.rootRng.fork(`subsystem:${subsystem.id}`));
    return this;
  }

  subsystem<T extends Subsystem>(id: string): T {
    const s = this.subsystems.find((x) => x.id === id);
    if (!s) throw new SimulationError(`Unknown subsystem "${id}"`);
    return s as T;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    const queued: SimEvent[] = [];
    for (const s of this.subsystems) s.init?.(this.context(s, queued));
    this.flush(queued);
    if (this.checkpointInterval > 0) this.checkpoint();
  }

  /** Queue a command; it is applied (and logged) at the start of the next tick. */
  enqueue(command: Command): void {
    this.pending.push(command);
  }

  /** Execute one fixed engine tick. */
  step(): void {
    this.ensureStarted();
    this.applyPending();
    for (const [id, c] of this.clocks) {
      const dt = c.nextIncrement();
      if (dt > 0) this.advanceSubstepped(id, c.time + dt);
      else if (dt !== 0) this.runSubsystems(new Map([[id, dt]]));
    }
    this.tickCount++;
    if (this.checkpointInterval > 0 && this.tickCount % this.checkpointInterval === 0) this.checkpoint();
  }

  run(ticks: number): void {
    for (let i = 0; i < ticks; i++) this.step();
  }

  /**
   * Advance one clock directly to a target time (used by the timeline scrubber). Forward jumps are
   * split into sub-steps no longer than any subsystem's `maxStep()`; backward jumps (reversible
   * subsystems only) are taken in one step. Counts as a single tick.
   */
  advanceClockTo(clockId: string, time: number): void {
    this.ensureStarted();
    this.applyPending();
    const c = this.clock(clockId);
    const [lo, hi] = c.bounds;
    const target = Math.min(hi, Math.max(lo, time));
    const dt = target - c.time;
    if (dt === 0) return;
    if (dt < 0) {
      const subs = this.subsystems.filter((s) => s.clock === clockId);
      if (!subs.every((s) => s.reversible)) {
        throw new SimulationError('advanceClockTo: backward step requires reversible subsystems; use seek()');
      }
    }
    if (dt < 0) this.runSubsystems(new Map([[clockId, dt]]));
    else this.advanceSubstepped(clockId, target);
    this.tickCount++;
  }

  /**
   * Move a clock to any time, forwards or backwards. Backward moves restore the latest
   * checkpoint at or before the target and re-simulate forward deterministically.
   */
  seek(clockId: string, time: number): void {
    const c = this.clock(clockId);
    if (time >= c.time) return this.advanceClockTo(clockId, time);
    const subs = this.subsystems.filter((s) => s.clock === clockId);
    if (subs.every((s) => s.reversible)) return this.advanceClockTo(clockId, time);
    const cp = [...this.checkpoints].reverse().find((s) => (s.clocks.find((k) => k.id === clockId)?.time ?? Infinity) <= time);
    if (!cp) throw new SimulationError('seek: no checkpoint before requested time');
    this.restore(cp);
    this.advanceClockTo(clockId, time);
  }

  checkpoint(): EngineSnapshot {
    const snap = this.snapshot();
    this.checkpoints.push(snap);
    if (this.checkpoints.length > this.maxCheckpoints) {
      // Thin older checkpoints (keep every other one) instead of dropping history entirely.
      this.checkpoints = this.checkpoints.filter((_, i) => i % 2 === 0 || i >= this.checkpoints.length - 8);
    }
    return snap;
  }

  listCheckpoints(): readonly EngineSnapshot[] {
    return this.checkpoints;
  }

  snapshot(): EngineSnapshot {
    const subsystems: EngineSnapshot['subsystems'] = {};
    for (const s of this.subsystems) subsystems[s.id] = { version: s.version, state: structuredClone(s.snapshot()) };
    const rngStates: Record<string, RngState> = { __root: this.rootRng.getState() };
    for (const [id, r] of this.rngs) rngStates[id] = r.getState();
    return {
      simulationVersion: SIMULATION_VERSION,
      seed: this.seed,
      tick: this.tickCount,
      clocks: [...this.clocks.values()].map((c) => c.snapshot()),
      rngStates,
      entities: this.entities.snapshot(),
      subsystems,
      historyLength: this.history.length,
      commandLog: [...this.commandLog],
    };
  }

  restore(snap: EngineSnapshot): void {
    if (snap.seed !== this.seed) throw new SimulationError('Snapshot belongs to a different universe seed');
    for (const s of this.subsystems) {
      const entry = snap.subsystems[s.id];
      if (!entry) throw new SimulationError(`Snapshot missing subsystem "${s.id}"`);
      if (entry.version !== s.version) {
        throw new SimulationError(`Subsystem "${s.id}" version ${entry.version} in snapshot, ${s.version} in engine`);
      }
      s.restore(structuredClone(entry.state));
    }
    for (const c of snap.clocks) this.clock(c.id).restore(c);
    this.rootRng = Rng.fromState(snap.rngStates.__root);
    for (const [id] of this.rngs) {
      const st = snap.rngStates[id];
      if (st) this.rngs.set(id, Rng.fromState(st));
    }
    this.entities.restore(snap.entities);
    this.history.truncate(snap.historyLength);
    this.commandLog = [...snap.commandLog];
    this.tickCount = snap.tick;
    this.pending = [];
    this.started = true;
  }

  observables(): Record<string, Record<string, Quantity>> {
    const out: Record<string, Record<string, Quantity>> = {};
    for (const s of this.subsystems) if (s.observables) out[s.id] = s.observables();
    return out;
  }

  diagnostics(): Diagnostic[] {
    const out: Diagnostic[] = [];
    for (const [id, c] of this.clocks) {
      if (c.rate !== 0 && c.precisionWarning()) {
        out.push({
          subsystem: 'engine',
          level: 'warning',
          code: 'clock-precision',
          message: `Clock "${id}" step is near float64 resolution at t = ${c.time.toExponential(3)} s`,
        });
      }
    }
    for (const s of this.subsystems) out.push(...(s.diagnostics?.() ?? []));
    return out;
  }

  private ensureStarted(): void {
    if (!this.started) this.start();
  }

  private applyPending(): void {
    const cmds = this.pending;
    this.pending = [];
    const queued: SimEvent[] = [];
    for (const command of cmds) {
      this.commandLog.push({ tick: this.tickCount, command });
      if (command.type === 'setRate') this.clock(command.clock).setRate(command.rate, command.mode);
      else {
        const s = this.subsystem(command.subsystem);
        const spec = s.interventions?.().find((i) => i.key === command.key);
        if (!spec || !s.applyIntervention) throw new SimulationError(`Subsystem "${s.id}" has no intervention "${command.key}"`);
        if (command.value < spec.min || command.value > spec.max) throw new SimulationError(`Intervention value out of range for ${command.key}`);
        s.applyIntervention(command.key, command.value);
        const ctx = this.context(s, queued);
        ctx.emit({
          type: 'intervention',
          title: `Intervention: ${spec.label} set to ${command.value} ${spec.unit}`,
          kind: spec.kind,
          payload: { key: command.key, value: command.value, note: spec.note },
        });
      }
    }
    this.flush(queued);
  }

  /** Forward to `target`, split into sub-steps no longer than any subsystem's maxStep(). */
  private advanceSubstepped(clockId: string, target: number): void {
    const c = this.clock(clockId);
    const subs = this.subsystems.filter((s) => s.clock === clockId && s.maxStep);
    const timings = new Map<string, number>();
    for (let guard = 0; guard < 100_000; guard++) {
      const end = Math.min(target, c.bounds[1]);
      const remaining = end - c.time;
      if (remaining <= 0) break;
      let step = remaining;
      for (const s of subs) step = Math.min(step, s.maxStep!());
      if (!(step > 0)) step = remaining;
      if (remaining - step < 1e-6 * step) step = remaining; // no sliver of a final step
      const before = c.time;
      this.runSubsystems(new Map([[clockId, step]]));
      for (const t of this.lastTimings) timings.set(t.subsystem, (timings.get(t.subsystem) ?? 0) + t.ms);
      if (c.time <= before) break;
    }
    this.lastTimings = [...timings].map(([subsystem, ms]) => ({ subsystem, ms }));
  }

  private runSubsystems(increments: Map<string, number>): void {
    const queued: SimEvent[] = [];
    const timings: TickTiming[] = [];
    for (const s of this.subsystems) {
      const dt = increments.get(s.clock);
      if (dt === undefined || dt === 0) continue;
      const t0 = performance.now();
      s.step(this.context(s, queued), dt);
      timings.push({ subsystem: s.id, ms: performance.now() - t0 });
    }
    for (const [id, dt] of increments) {
      const c = this.clock(id);
      c.setTime(c.time + dt);
    }
    this.lastTimings = timings;
    this.flush(queued);
  }

  private context(s: Subsystem, queue: SimEvent[]): StepContext {
    const clock = this.clock(s.clock);
    const rng = this.rngs.get(s.id)!;
    const tick = this.tickCount;
    const time = clock.time;
    return {
      tick,
      time,
      rng,
      entities: this.entities,
      limitClock: (maxTime: number) => clock.setBounds(clock.bounds[0], Math.min(clock.bounds[1], maxTime)),
      emit: (e: EventInput) => {
        queue.push({ ...e, id: this.entities.allocateId('event'), tick, time: e.time ?? time, clock: s.clock, source: s.id });
      },
    };
  }

  private flush(queue: SimEvent[]): void {
    for (const e of queue) this.history.append(e);
    for (const e of queue) this.bus.dispatch(e);
  }
}
