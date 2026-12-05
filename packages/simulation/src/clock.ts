import { incrementLostToRounding } from '@genesis/mathematics';

/**
 * Simulation clocks. Different subsystems run on different time scales: cosmology advances
 * in millions of years per tick, while adventure-mode physics advances in milliseconds.
 * Each clock owns its simulated time (seconds, float64) and a rate (simulated seconds per
 * engine tick). The engine ticks at a fixed rate; the clock rate decides how much simulated
 * time a tick represents.
 */
export interface ClockState {
  readonly id: string;
  /** Simulated time in seconds since this clock's origin. */
  time: number;
  /**
   * Linear mode: simulated seconds per tick. Logarithmic mode: increment in ln(t) per tick,
   * so each tick advances time by t·(e^rate − 1) — useful for spanning cosmic epochs that
   * differ by many orders of magnitude. 0 = paused for this clock.
   */
  rate: number;
  mode?: 'linear' | 'logarithmic';
  /** Lower/upper bounds of the time the clock may reach (e.g. cosmology cannot go before its start). */
  minTime: number;
  maxTime: number;
}

export class SimulationClock {
  constructor(private state: ClockState) {}

  get id(): string {
    return this.state.id;
  }
  get time(): number {
    return this.state.time;
  }
  get rate(): number {
    return this.state.rate;
  }
  get bounds(): [number, number] {
    return [this.state.minTime, this.state.maxTime];
  }

  get mode(): 'linear' | 'logarithmic' {
    return this.state.mode ?? 'linear';
  }

  setRate(rate: number, mode?: 'linear' | 'logarithmic'): void {
    if (!Number.isFinite(rate)) throw new RangeError('Clock rate must be finite');
    this.state.rate = rate;
    if (mode) this.state.mode = mode;
  }

  setBounds(minTime: number, maxTime: number): void {
    this.state.minTime = minTime;
    this.state.maxTime = maxTime;
  }

  /** Time increment for the next tick, clamped to the clock bounds. */
  nextIncrement(): number {
    const raw =
      this.state.mode === 'logarithmic'
        ? this.state.time * Math.expm1(this.state.rate)
        : this.state.rate;
    const target = Math.min(this.state.maxTime, Math.max(this.state.minTime, this.state.time + raw));
    return target - this.state.time;
  }

  /** Whether an increment would be degraded by floating-point rounding at the current time. */
  precisionWarning(dt = this.nextIncrement() || this.state.rate): boolean {
    return incrementLostToRounding(this.state.time, dt, 1e-6);
  }

  advance(dt: number): void {
    this.state.time += dt;
  }

  setTime(t: number): void {
    this.state.time = Math.min(this.state.maxTime, Math.max(this.state.minTime, t));
  }

  snapshot(): ClockState {
    return { ...this.state };
  }

  restore(s: ClockState): void {
    this.state = { ...s };
  }
}
