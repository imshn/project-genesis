import { describe, expect, it } from 'vitest';
import { advanceDeepTime, startDeepTime, seaLifeFor, peopleFor, mindTimeline, type DeepTimeWorld } from '../src/index.ts';

const earthy: DeepTimeWorld = { seed: 'surface-life', temperature: 290, gravity: 9.81, pressure: 1, insolation: 1, liquidWater: true, landFraction: 0.3 };

describe('sea life and people on the surface', () => {
  it('sea animals appear with animals; apes and people follow the minds timeline', () => {
    let s = startDeepTime(earthy);
    expect(seaLifeFor(s, earthy)).toEqual([]);
    let sawSea = false;
    let sawPeople = false;
    for (let i = 0; i < 400 && !sawPeople; i++) {
      s = advanceDeepTime(s, earthy, 25);
      const sea = seaLifeFor(s, earthy);
      if (sea.length) {
        sawSea = true;
        for (const c of sea) expect(c.plan).toBe('swimmer');
      }
      const p = peopleFor(s, earthy);
      const tl = mindTimeline(s, earthy);
      expect(p.species.length > 0).toBe(tl.reached.length > 0);
      if (p.species.some((c) => c.plan === 'biped')) {
        sawPeople = true;
        expect(tl.reached.some((e) => e.id === 'upright')).toBe(true);
        const person = p.species.find((c) => c.plan === 'biped')!;
        expect(person.mind).toBe(p.stage);
        expect(person.length).toBeGreaterThan(1.4);
        expect(person.length).toBeLessThan(1.8);
      }
    }
    expect(sawSea).toBe(true);
  });
  it('no surface species without water', () => {
    const dry = { ...earthy, liquidWater: false };
    const s = advanceDeepTime(startDeepTime(dry), dry, 4000);
    expect(seaLifeFor(s, dry)).toEqual([]);
    expect(peopleFor(s, dry).species).toEqual([]);
  });
});
