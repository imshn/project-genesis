import { describe, expect, it } from 'vitest';
import {
  advanceDeepTime, aliveAt, earthCalendar, FIRE_OXYGEN, humanityStart, lineage, LINEAGES, LINEAGE_SOURCES, MIND_STAGES, mindTimeline, startDeepTime,
  type DeepTimeState, type DeepTimeWorld,
} from '../src/index.ts';

const earth: DeepTimeWorld = { seed: 'earthlike', temperature: 288, gravity: 9.81, pressure: 1.013, insolation: 1, liquidWater: true, landFraction: 0.29 };

/** A deep-time state that already has forests and rich air, to test the minds layer on its own. */
function richWorld(myr: number, oxygen = 1): DeepTimeState {
  const s = startDeepTime(earth);
  const ids = ['oxygenic-photosynthesis', 'great-oxidation', 'complex-cells', 'multicellular', 'animals', 'radiation', 'land-plants', 'forests', 'land-animals'] as const;
  return { ...s, myr, oxygen, milestones: ids.map((id, i) => ({ id, myr: i * 10 })), history: [{ myr: 0, oxygen: 1e-5 }, { myr: 90, oxygen }, { myr, oxygen }] };
}

describe('lineage codex', () => {
  it('every species has valid dates and cited sources', () => {
    for (const l of LINEAGES) {
      expect(l.species.length).toBeGreaterThan(3);
      for (const s of l.species) {
        expect(s.fromMa).toBeGreaterThanOrEqual(s.toMa);
        expect(s.sources.length).toBeGreaterThan(0);
        for (const src of s.sources) expect(LINEAGE_SOURCES[src].url).toMatch(/^https:\/\//);
        if (s.brainCc) expect(s.brainCc[0]).toBeLessThanOrEqual(s.brainCc[1]);
      }
    }
  });

  it('humans are the only living hominin, and we shared the planet with others', () => {
    const h = lineage('humans');
    expect(h.species.filter((s) => s.relation === 'living').map((s) => s.id)).toEqual(['h-sapiens']);
    const at100ka = aliveAt(h, 0.1).map((s) => s.id);
    expect(at100ka).toEqual(expect.arrayContaining(['h-sapiens', 'neanderthals', 'denisovans', 'h-floresiensis']));
    expect(aliveAt(h, 0).map((s) => s.id)).toEqual(['h-sapiens']);
  });

  it('the cosmic calendar puts humans on the evening of December 31', () => {
    expect(earthCalendar(4540).month).toBe('January 1');
    const us = earthCalendar(0.315);
    expect(us.month).toBe('December 31');
    expect(us.time > '23:20').toBe(true);
  });
});

describe('rise of minds', () => {
  it('stages come in order and the timeline is deterministic', () => {
    const tl = mindTimeline(richWorld(5000), earth);
    expect(tl.reached.map((e) => e.id)).toEqual(MIND_STAGES.map((m) => m.id));
    for (let i = 1; i < tl.reached.length; i++) expect(tl.reached[i].myr).toBeGreaterThanOrEqual(tl.reached[i - 1].myr);
    expect(mindTimeline(richWorld(5000), earth)).toEqual(tl);
    expect(humanityStart(tl)).not.toBeNull();
  });

  it('an earlier look shows a prefix of the same history', () => {
    const full = mindTimeline(richWorld(5000), earth);
    const mid = full.reached[2].myr + 1e-6;
    const part = mindTimeline(richWorld(mid), earth);
    expect(part.reached).toEqual(full.reached.slice(0, part.reached.length));
    expect(part.next).toBe(full.reached[part.reached.length]?.id ?? null);
  });

  it('too little oxygen blocks fire, so there is no technology', () => {
    const o = (FIRE_OXYGEN + 0.5) / 2; // enough for brains, not for fire
    const tl = mindTimeline(richWorld(50_000, o), earth);
    expect(tl.reached.map((e) => e.id)).toEqual(['social-brains', 'upright', 'tool-makers']);
    expect(tl.blocked).toEqual(['oxygen-fire']);
  });

  it('a water world grows clever swimmers but never fire', () => {
    const sea = { ...earth, landFraction: 0 };
    const tl = mindTimeline(richWorld(50_000), sea);
    expect(tl.reached.map((e) => e.id)).toEqual(['social-brains']);
    expect(tl.blocked).toEqual(['no-land']);
    expect(tl.aquatic).toBe(true);
  });

  it('a microbial world has no minds and says why', () => {
    const tl = mindTimeline(startDeepTime(earth), earth);
    expect(tl.reached).toEqual([]);
    expect(tl.blocked).toEqual(['no-animals']);
  });

  it('runs on top of real deep time', () => {
    const s = advanceDeepTime(startDeepTime(earth), earth, 12_000);
    const tl = mindTimeline(s, earth);
    for (const e of tl.reached) expect(e.myr).toBeLessThanOrEqual(s.myr);
  });
});
