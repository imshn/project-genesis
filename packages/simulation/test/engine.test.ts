import { describe, expect, it } from 'vitest';
import { sampleNormal } from '@genesis/mathematics';
import { SimulationEngine, type Subsystem, type StepContext } from '../src/index.ts';

/** Toy subsystem: random walk with drift, emits an event when crossing a threshold. */
class Walker implements Subsystem<{ x: number; crossed: boolean; drift: number }> {
  readonly id = 'walker';
  readonly version = '1';
  readonly clock = 'main';
  x = 0;
  crossed = false;
  drift = 1;
  step(ctx: StepContext, dt: number) {
    this.x += this.drift * dt + 0.1 * sampleNormal(ctx.rng) * Math.sqrt(Math.abs(dt));
    if (!this.crossed && this.x > 5) {
      this.crossed = true;
      const e = ctx.entities.create({ type: 'region', name: 'threshold', createdAt: ctx.time, owner: this.id });
      ctx.emit({ type: 'threshold', title: 'Crossed x = 5', kind: 'statistical', payload: { entity: e.id } });
    }
  }
  snapshot() {
    return { x: this.x, crossed: this.crossed, drift: this.drift };
  }
  restore(s: { x: number; crossed: boolean; drift: number }) {
    Object.assign(this, s);
  }
  interventions() {
    return [{ key: 'drift', label: 'Drift', unit: '1/s', min: -10, max: 10, kind: 'fictional' as const, note: 'test' }];
  }
  applyIntervention(_k: string, v: number) {
    this.drift = v;
  }
}

function makeEngine(seed = 'test') {
  const engine = new SimulationEngine({
    seed,
    clocks: [{ id: 'main', time: 0, rate: 0.1, minTime: 0, maxTime: 1e9 }],
    checkpointInterval: 10,
  });
  engine.register(new Walker());
  engine.start();
  return engine;
}

describe('SimulationEngine', () => {
  it('is deterministic for a seed', () => {
    const a = makeEngine();
    const b = makeEngine();
    a.run(200);
    b.run(200);
    expect(a.subsystem<Walker>('walker').x).toBe(b.subsystem<Walker>('walker').x);
    expect(makeEngine('other').subsystem<Walker>('walker').x).toBe(0);
  });

  it('records events in history and dispatches them after the tick', () => {
    const e = makeEngine();
    const seen: string[] = [];
    e.bus.on('threshold', (ev) => seen.push(ev.title));
    e.run(100);
    expect(seen).toEqual(['Crossed x = 5']);
    expect(e.history.all()[0].kind).toBe('statistical');
    expect(e.entities.byType('region')).toHaveLength(1);
  });

  it('restores a snapshot and replays bit-identically', () => {
    const e = makeEngine();
    e.run(37);
    const snap = e.snapshot();
    e.run(50);
    const x1 = e.subsystem<Walker>('walker').x;
    const hist1 = e.history.length;
    e.restore(snap);
    e.run(50);
    expect(e.subsystem<Walker>('walker').x).toBe(x1);
    expect(e.history.length).toBe(hist1);
  });

  it('seeks backwards via checkpoints and re-simulates', () => {
    const e = makeEngine();
    e.run(120);
    e.seek('main', 3.05);
    expect(e.clock('main').time).toBeCloseTo(3.05, 12);
    expect(e.history.length).toBe(0); // threshold event at x>5 has not happened yet at t≈3
  });

  it('logs commands and labels interventions with their model kind', () => {
    const e = makeEngine();
    e.enqueue({ type: 'intervene', subsystem: 'walker', key: 'drift', value: -2 });
    e.enqueue({ type: 'setRate', clock: 'main', rate: 0.5 });
    e.step();
    expect(e.snapshot().commandLog).toHaveLength(2);
    expect(e.history.all()[0]).toMatchObject({ type: 'intervention', kind: 'fictional' });
    expect(e.clock('main').time).toBeCloseTo(0.5, 12);
  });

  it('rejects out-of-range interventions and unknown subsystems', () => {
    const e = makeEngine();
    e.enqueue({ type: 'intervene', subsystem: 'walker', key: 'drift', value: 100 });
    expect(() => e.step()).toThrow(/out of range/);
    expect(() => e.subsystem('nope')).toThrow();
  });

  it('warns when the clock increment approaches float64 resolution', () => {
    const e = new SimulationEngine({ seed: 's', clocks: [{ id: 'main', time: 4e17, rate: 1, minTime: 0, maxTime: 1e20 }] });
    expect(e.diagnostics().some((d) => d.code === 'clock-precision')).toBe(true);
  });
});

describe('logarithmic clock', () => {
  it('advances by a constant factor per tick', () => {
    const e = new SimulationEngine({ seed: 's', clocks: [{ id: 'main', time: 1, rate: Math.log(10), mode: 'logarithmic', minTime: 0, maxTime: 1e9 }] });
    e.run(3);
    expect(e.clock('main').time).toBeCloseTo(1000, 9);
  });
});
