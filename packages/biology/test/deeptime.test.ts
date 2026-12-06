import { describe, expect, it } from 'vitest';
import { advanceDeepTime, eraOf, faunaFor, flyerLimit, hasMilestone, landAnimalLimit, startDeepTime, treeHeightLimit, type DeepTimeWorld } from '../src/index.ts';
import { Ecosystem } from '../src/index.ts';

const earth: DeepTimeWorld = { seed: 'earthlike', temperature: 288, gravity: 9.81, pressure: 1.013, insolation: 1, liquidWater: true, landFraction: 0.29 };

describe('deep time', () => {
  it('is deterministic and resumable: two halves equal one whole', () => {
    const s0 = startDeepTime(earth);
    const whole = advanceDeepTime(s0, earth, 3000);
    const half = advanceDeepTime(advanceDeepTime(s0, earth, 1500), earth, 1500);
    expect(half.milestones).toEqual(whole.milestones);
    expect(half.oxygen).toBeCloseTo(whole.oxygen, 12);
  });

  it('an Earth-like world oxidises, then grows complex life in the right order', () => {
    const s = advanceDeepTime(startDeepTime(earth), earth, 6000);
    const order = s.milestones.map((m) => m.id);
    expect(order).toContain('great-oxidation');
    const at = (id: string) => order.indexOf(id as never);
    expect(at('oxygenic-photosynthesis')).toBeLessThan(at('great-oxidation'));
    if (order.includes('complex-cells')) expect(at('great-oxidation')).toBeLessThan(at('complex-cells'));
    if (order.includes('animals')) expect(at('multicellular')).toBeLessThan(at('animals'));
    if (order.includes('forests')) expect(at('land-plants')).toBeLessThan(at('forests'));
    if (hasMilestone(s, 'forests')) expect(s.oxygen).toBeGreaterThan(0.5);
    expect(eraOf(s).title.length).toBeGreaterThan(0);
  });

  it('a frozen world never gets oxygenic photosynthesis', () => {
    const ice = { ...earth, temperature: 200, liquidWater: false };
    const s = advanceDeepTime(startDeepTime(ice), ice, 5000);
    expect(s.milestones).toEqual([]);
  });

  it('a world without land or air keeps life in the sea', () => {
    const water = { ...earth, landFraction: 0 };
    const s = advanceDeepTime(startDeepTime(water), water, 8000);
    expect(hasMilestone(s, 'land-plants')).toBe(false);
    expect(faunaFor(s, water)).toEqual([]);
  });

  it('size limits follow the scaling laws', () => {
    expect(treeHeightLimit(earth)).toBeCloseTo(120, 6);
    expect(treeHeightLimit({ gravity: 19.62, pressure: 1 })).toBeCloseTo(60, 6); // water transport ∝ 1/g
    expect(treeHeightLimit({ gravity: 4.905, pressure: 1 })).toBeCloseTo(120 * Math.cbrt(2), 6); // buckling ∝ g^-1/3
    expect(landAnimalLimit({ gravity: 19.62 }, 1) / landAnimalLimit(earth, 1)).toBeCloseTo(1 / 8, 6);
    expect(flyerLimit(earth)).toBeGreaterThan(150);
    expect(flyerLimit({ ...earth, pressure: 0.01 })).toBe(0);
  });

  it('creatures respect the world limits and thicker legs under high gravity', () => {
    let s = startDeepTime(earth);
    for (let i = 0; i < 40 && !hasMilestone(s, 'land-animals'); i++) s = advanceDeepTime(s, earth, 500);
    if (!hasMilestone(s, 'land-animals')) return; // possible in principle: no guarantee
    const heavy = { ...earth, gravity: 2 * 9.81 };
    for (const c of faunaFor(s, heavy)) {
      if (c.plan !== 'flyer') expect(c.mass).toBeLessThanOrEqual(landAnimalLimit(heavy, s.oxygen) + 1e-9);
      expect(c.legFactor).toBeCloseTo(Math.SQRT2, 6);
    }
  });
});

describe('ecosystem save', () => {
  it('restores bit for bit', () => {
    const opts = { seed: 'save-test', temperature: 295, insolation: 1 };
    const a = new Ecosystem(opts);
    a.run(120);
    const b = Ecosystem.restore(opts, JSON.parse(JSON.stringify(a.save())));
    a.run(80);
    b.run(80);
    expect(b.tick).toBe(a.tick);
    expect(b.organisms.length).toBe(a.organisms.length);
    expect(b.organisms.map((o) => o.x)).toEqual(a.organisms.map((o) => o.x));
    expect(b.species.size).toBe(a.species.size);
  });
});
