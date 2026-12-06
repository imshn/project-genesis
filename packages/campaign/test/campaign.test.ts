import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  campaignState, newUnlocks, OBJECTIVES, THEORIES, eventId, IndexedDbCampaignStore, MemoryCampaignStore,
  type CampaignEvent, type PlanetFacts,
} from '../src/index.ts';

const U = 'u1';
let t = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString();
const facts = (o: Partial<PlanetFacts> = {}): PlanetFacts => ({ composition: 'rocky', inHabitableZone: false, potentiallyHabitable: false, tSurface: 250, gravity: 9.8, ...o });

const visit = (sys: string): CampaignEvent => ({ type: 'system-visited', id: eventId.system(sys), universeSeed: U, at: at(), system: sys });
const survey = (sys: string, p: string, f = facts()): CampaignEvent => ({ type: 'planet-surveyed', id: eventId.survey(sys, p), universeSeed: U, at: at(), system: sys, planet: p, facts: f });
const land = (sys: string, p: string, f = facts(), water: 'solid' | 'liquid' | 'gas' = 'solid'): CampaignEvent => ({ type: 'landed', id: eventId.landed(sys, p), universeSeed: U, at: at(), system: sys, planet: p, facts: f, water });
const sample = (n: number, contents = ['O', 'Si']): CampaignEvent => ({ type: 'sample-collected', id: eventId.sample(`s${n}`), universeSeed: U, at: at(), system: 'A', planet: 'A b', sampleKind: 'rock', contents });
const assess = (sys: string, p: string, met: string[]): CampaignEvent => ({ type: 'life-assessed', id: eventId.assessed(sys, p), universeSeed: U, at: at(), system: sys, planet: p, hypothesesMet: met });
const bio = (o: Partial<Extract<CampaignEvent, { type: 'biosphere' }>>): CampaignEvent => ({
  type: 'biosphere', id: eventId.biosphere('A', 'A b'), universeSeed: U, at: at(), system: 'A', planet: 'A b', ticks: 0, livingSpecies: 1, totalSpecies: 1, predators: false, conditionsMet: true, ...o,
});

describe('campaign progress', () => {
  it('starts at chapter 1 with no score', () => {
    const s = campaignState([]);
    expect(s.score).toBe(0);
    expect(s.current?.objective.id).toBe('first-star');
    expect(s.rank).toBe('Cadet');
    expect(s.theories.every((x) => !x.unlocked)).toBe(true);
  });

  it('advances through objectives in order and scores each finding once', () => {
    const log = [visit('A'), survey('A', 'A b'), survey('A', 'A b'), survey('A', 'A c'), survey('A', 'A d'), survey('A', 'A e'), survey('A', 'A f')];
    const s = campaignState(log);
    expect(s.stats.surveyed.size).toBe(5);
    expect(s.objectives.slice(0, 2).every((o) => o.done)).toBe(true);
    expect(s.current?.objective.id).toBe('first-landing');
    // 1 system (10) + 5 surveys (25) + bonuses 20 + 30.
    expect(s.score).toBe(10 + 25 + 20 + 30);
  });

  it('rewards habitable-zone and liquid-water landings', () => {
    const s = campaignState([land('A', 'A b', facts({ inHabitableZone: true, tSurface: 290 }), 'liquid')]);
    const ids = s.objectives.filter((o) => o.done).map((o) => o.objective.id);
    expect(ids).toEqual(expect.arrayContaining(['first-landing', 'goldilocks', 'water']));
    expect(s.breakdown.find((l) => l.label.startsWith('Landings with liquid water'))?.points).toBe(50);
  });

  it('counts samples and distinct elements', () => {
    const s = campaignState([sample(1, ['O', 'Si', 'Al']), sample(1, ['O', 'Si', 'Al']), sample(2, ['Fe', 'H2O'])]);
    expect(s.stats.samples).toBe(2);
    expect(s.stats.elements.size).toBe(5);
  });

  it('tracks biosphere milestones and second genesis', () => {
    const s = campaignState([assess('A', 'A b', ['warm-ponds']), assess('B', 'B c', ['vents', 'ice']), bio({ ticks: 1200, livingSpecies: 6, totalSpecies: 9, predators: true })]);
    for (const id of ['spark', 'living-world', 'tree-of-life', 'food-chain', 'second-genesis']) expect(s.objectives.find((o) => o.objective.id === id)?.done).toBe(true);
    expect(s.theories.filter((x) => x.unlocked).map((x) => x.theory.id)).toEqual(expect.arrayContaining(['metabolism', 'speciation', 'predation']));
  });

  it('keeps the best biosphere values when a later report is lower', () => {
    const s = campaignState([bio({ ticks: 800, livingSpecies: 5 }), bio({ ticks: 900, livingSpecies: 2 })]);
    expect(s.stats.biospheres.get('A/A b')?.livingSpecies).toBe(5);
    expect(s.stats.biospheres.get('A/A b')?.ticks).toBe(900);
  });

  it('unlocks theories from what the player observed', () => {
    const s = campaignState([
      survey('A', 'A b', facts({ inHabitableZone: true })),
      survey('A', 'A c'),
      land('A', 'A b', facts({ gravity: 4, inHabitableZone: true }), 'liquid'),
      land('A', 'A c', facts({ gravity: 9.8 }), 'solid'),
    ]);
    const on = s.theories.filter((x) => x.unlocked).map((x) => x.theory.id);
    expect(on).toEqual(expect.arrayContaining(['habitable-zone', 'gravity', 'phases']));
    expect(on).not.toContain('abundances');
  });

  it('reports new unlocks between two states', () => {
    const a = campaignState([]);
    const b = campaignState([visit('A')]);
    const u = newUnlocks(a, b);
    expect(u.map((x) => x.title)).toContain('First light');
    expect(newUnlocks(b, b)).toEqual([]);
  });

  it('completes the campaign when every objective is met', () => {
    const log: CampaignEvent[] = [visit('A'), ...['b', 'c', 'd', 'e', 'f'].map((p) => survey('A', `A ${p}`)), land('A', 'A b', facts({ inHabitableZone: true }), 'liquid'),
      ...[1, 2, 3, 4, 5].map((n) => sample(n)), assess('A', 'A b', ['warm-ponds']), assess('B', 'B b', ['vents']),
      { type: 'terraformed', id: eventId.terraformed('A', 'A c'), universeSeed: U, at: at(), system: 'A', planet: 'A c', tSurface: 290, hypothesesMet: ['warm-ponds'], stable: true }, bio({ ticks: 1000, livingSpecies: 5, totalSpecies: 5, predators: true }),
      { type: 'deep-time', id: eventId.deepTime('A', 'A b'), universeSeed: U, at: at(), system: 'A', planet: 'A b', milestones: ['great-oxidation', 'complex-cells', 'forests', 'land-animals', 'giants'], myr: 3000, oxygen: 1 },
      ...['x', 'y', 'z'].map((sp): CampaignEvent => ({ type: 'creature-scanned', id: eventId.creature('A', 'A b', sp), universeSeed: U, at: at(), system: 'A', planet: 'A b', species: sp, mass: 50 }))];
    const s = campaignState(log);
    expect(s.theories.filter((x) => x.unlocked).map((x) => x.theory.id)).toEqual(expect.arrayContaining(['oxygenation', 'size-limits']));
    expect(s.complete).toBe(true);
    expect(s.current).toBeNull();
    expect(s.score).toBeGreaterThanOrEqual(1500);
  });

  it('an unstable terraforming does not count for Worldsmith', () => {
    const ev: CampaignEvent = { type: 'terraformed', id: eventId.terraformed('A', 'A c'), universeSeed: U, at: at(), system: 'A', planet: 'A c', tSurface: 290, hypothesesMet: ['warm-ponds'], stable: false };
    const s = campaignState([ev]);
    expect(s.objectives.find((o) => o.objective.id === 'worldsmith')!.done).toBe(false);
    expect(s.theories.find((t) => t.theory.id === 'terraforming')!.unlocked).toBe(true);
  });

  it('has unique ids and a citation for every theory', () => {
    expect(new Set(OBJECTIVES.map((o) => o.id)).size).toBe(OBJECTIVES.length);
    expect(new Set(THEORIES.map((x) => x.id)).size).toBe(THEORIES.length);
    for (const th of THEORIES) expect(th.citation).toMatch(/\(\d{4}\)/);
  });
});

for (const [name, make] of [['memory', () => new MemoryCampaignStore()], ['indexeddb', () => new IndexedDbCampaignStore()]] as const) {
  describe(`campaign store (${name})`, () => {
    it('records, replaces by id keeping the first time, and separates universes', async () => {
      const s = make();
      const first = visit('A');
      await s.record(first);
      await s.record({ ...visit('A'), at: '2027-01-01T00:00:00.000Z' });
      await s.record({ ...visit('B'), universeSeed: 'u2' });
      const rows = await s.list(U);
      expect(rows).toHaveLength(1);
      expect(rows[0].at).toBe(first.at);
      expect(await s.list('u2')).toHaveLength(1);
      await s.clear(U);
      expect(await s.list(U)).toHaveLength(0);
      expect(await s.list('u2')).toHaveLength(1);
    });

    it('rejects malformed events', async () => {
      await expect(make().record({ type: 'landed', id: 'x' } as unknown as CampaignEvent)).rejects.toThrow();
    });
  });
}
