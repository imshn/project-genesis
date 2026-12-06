import { Rng } from '@genesis/mathematics';
import { hasMilestone, type CreatureSpec, type DeepTimeState, type DeepTimeWorld } from './deeptime.ts';

/**
 * The rise of minds: when could a "race of humans" start on a simulated world?
 *
 * Earth gives a single example, so there is no known rate for intelligence. This module does not
 * guess a probability. It does two things instead:
 *
 * 1. PHYSICAL GATES (approximation, cited): steps that need something the world must provide.
 *    - Large brains are expensive: the human brain uses about a fifth of the body's resting energy,
 *      which needs an oxygen-rich atmosphere (here: at least half of Earth's oxygen level).
 *    - Fire needs oxygen: flames do not spread below about 15% oxygen (Belcher & McElwain 2008,
 *      Science 321, 1197), i.e. about 0.71 of Earth's level, and need fuel (forests) on dry land.
 *      Without fire there is no cooking, no smelting and no metal, so no technology.
 *    - Hands freed by walking upright need land; a water world can grow clever swimmers (like
 *      dolphins) but they cannot make fire.
 * 2. WAITING TIMES (fictional calibration): once a gate is open, the step arrives after an
 *    exponential waiting time whose mean copies the gap Earth took. Another world could be far
 *    faster or never get there.
 *
 * The timeline is a pure function of the world seed and the deep-time history, so it needs no
 * saved state and replays identically.
 */

export type MindStageId =
  | 'social-brains'
  | 'upright'
  | 'tool-makers'
  | 'fire'
  | 'symbols'
  | 'farming'
  | 'cities'
  | 'radio';

export interface MindStage {
  readonly id: MindStageId;
  readonly title: string;
  readonly summary: string;
  /** When Earth reached it, million years ago (comparison only). */
  readonly earthMa: number;
  /** Earth example. */
  readonly earth: string;
  /** Mean waiting time after the previous stage once the gate is open, Myr. FICTIONAL. */
  readonly meanWaitMyr: number;
}

export const MIND_STAGES: readonly MindStage[] = [
  { id: 'social-brains', title: 'Big-brained social animals', summary: 'Animals living in groups evolve larger brains to keep track of each other.', earthMa: 66, earth: 'The first primates, soon after the dinosaurs died out', meanWaitMyr: 250 },
  { id: 'upright', title: 'Walking upright', summary: 'One lineage stands on two legs, leaving its hands free to carry and make things.', earthMa: 7, earth: 'Sahelanthropus and the first hominins', meanWaitMyr: 50 },
  { id: 'tool-makers', title: 'Stone tools', summary: 'Hands shape stones into cutting edges.', earthMa: 3.3, earth: 'Lomekwi 3, Kenya', meanWaitMyr: 4 },
  { id: 'fire', title: 'Mastering fire', summary: 'Fire for warmth, light, protection and cooking. Cooked food frees energy for a bigger brain.', earthMa: 1, earth: 'Homo erectus; everyday hearths by 400,000 years ago', meanWaitMyr: 2 },
  { id: 'symbols', title: 'Language and symbols', summary: 'A species that speaks, paints and passes knowledge on: the race of "humans" has begun.', earthMa: 0.1, earth: 'Homo sapiens: ochre engravings and shell beads', meanWaitMyr: 0.8 },
  { id: 'farming', title: 'Farming', summary: 'Growing food instead of finding it: villages, then more people than ever.', earthMa: 0.0115, earth: 'The Fertile Crescent, about 11,500 years ago', meanWaitMyr: 0.09 },
  { id: 'cities', title: 'Cities and writing', summary: 'Cities, writing, metal and law.', earthMa: 0.0055, earth: 'Uruk, Mesopotamia', meanWaitMyr: 0.006 },
  { id: 'radio', title: 'Radio', summary: 'The planet begins to shine in radio waves: from now on it could be heard from the stars.', earthMa: 0.00013, earth: 'Radio transmitters, about 130 years ago', meanWaitMyr: 0.0055 },
];

export const mindStage = (id: MindStageId) => MIND_STAGES.find((m) => m.id === id)!;

/** Oxygen needed for big, active brains, × Earth's present level. APPROXIMATION. */
export const BRAIN_OXYGEN = 0.5;
/** Fire's lower oxygen limit: 15% vs Earth's 20.95%. Belcher & McElwain 2008. */
export const FIRE_OXYGEN = 0.15 / 0.2095;
/** Least dry land for upright walkers and fire, fraction of the surface. APPROXIMATION. */
export const MIN_LAND = 0.03;

export type MindBlock = 'oxygen-brain' | 'oxygen-fire' | 'no-land' | 'no-air' | 'no-forests' | 'no-animals';

export const BLOCK_TEXT: Record<MindBlock, string> = {
  'oxygen-brain': 'Not enough oxygen to power large brains (needs about half of Earth\'s level).',
  'oxygen-fire': 'Too little oxygen for fire: flames go out below about 15% oxygen (71% of Earth\'s level).',
  'no-land': 'Almost no dry land: minds can grow in the sea, but swimmers cannot walk upright or keep a fire.',
  'no-air': 'No thick air: no fire and no sound to speak with.',
  'no-forests': 'No forests yet: nothing to climb in and no wood to burn.',
  'no-animals': 'There are no land animals yet.',
};

export interface MindEvent {
  readonly id: MindStageId;
  /** Myr after life began. */
  readonly myr: number;
}

export interface MindTimeline {
  /** Stages already reached by `state.myr`, in order. */
  readonly reached: readonly MindEvent[];
  /** The next stage, if it can still happen. */
  readonly next: MindStageId | null;
  /** Why the next stage cannot happen yet (empty if nothing blocks it). */
  readonly blocked: readonly MindBlock[];
  /** True if all the clever animals are aquatic (a water world). */
  readonly aquatic: boolean;
}

/** First time (Myr after life began) when oxygen was at least `level`, from the deep-time history. */
function oxygenSince(s: DeepTimeState, level: number, after: number): number | null {
  // Oxygen at `after` is the last recorded value at or before it.
  let before: { myr: number; oxygen: number } | null = null;
  for (const h of s.history) if (h.myr <= after) before = h;
  if (before && before.oxygen >= level && after <= s.myr) return after;
  for (const h of s.history) if (h.myr > after && h.oxygen >= level) return h.myr;
  return s.myr >= after && s.oxygen >= level ? s.myr : null;
}

const when = (s: DeepTimeState, id: Parameters<typeof hasMilestone>[1]) => s.milestones.find((m) => m.id === id)?.myr ?? null;

/**
 * The rise of minds up to `state.myr`. Deterministic per world seed: each stage draws one fixed
 * random number, so running deep time in small or large jumps gives the same history.
 */
export function mindTimeline(state: DeepTimeState, world: DeepTimeWorld): MindTimeline {
  const rng = Rng.fromSeed(`minds:${world.seed}`);
  const draws = MIND_STAGES.map(() => Math.max(1e-12, rng.next()));
  const wait = (i: number) => -MIND_STAGES[i].meanWaitMyr * Math.log(draws[i]);
  const land = world.landFraction >= MIN_LAND;
  const air = world.pressure > 0.05;
  const reached: MindEvent[] = [];
  const done = (t: number | null, i: number) => {
    if (t == null || t > state.myr) return false;
    reached.push({ id: MIND_STAGES[i].id, myr: t });
    return true;
  };
  const stop = (i: number, blocked: MindBlock[]): MindTimeline => ({ reached, next: MIND_STAGES[i]?.id ?? null, blocked, aquatic: !land && reached.length > 0 });

  // Stage 0: big brains. On land they need animals on land and forests; in a water world they
  // can arise among sea animals.
  const animals = land ? when(state, 'land-animals') : when(state, 'radiation');
  if (animals == null || !world.liquidWater) return stop(0, ['no-animals']);
  const habitat = land ? when(state, 'forests') : animals;
  if (habitat == null) return stop(0, ['no-forests']);
  const o2Brain = oxygenSince(state, BRAIN_OXYGEN, Math.max(animals, habitat));
  if (o2Brain == null) return stop(0, ['oxygen-brain']);
  let t = o2Brain + wait(0);
  if (!done(t, 0)) return stop(0, []);

  // Stage 1–2: upright walking and tools need land.
  if (!land) return stop(1, ['no-land']);
  for (const i of [1, 2]) {
    t += wait(i);
    if (!done(t, i)) return stop(i, []);
  }

  // Stage 3: fire needs air, fuel and oxygen.
  if (!air) return stop(3, ['no-air']);
  const o2Fire = oxygenSince(state, FIRE_OXYGEN, t);
  if (o2Fire == null) return stop(3, ['oxygen-fire']);
  t = o2Fire + wait(3);
  if (!done(t, 3)) return stop(3, []);

  for (let i = 4; i < MIND_STAGES.length; i++) {
    t += wait(i);
    if (!done(t, i)) return stop(i, []);
  }
  return { reached, next: null, blocked: [], aquatic: false };
}

/** Myr after life began when the race of "humans" (language and symbols) began, if it has. */
export function humanityStart(tl: MindTimeline): number | null {
  return tl.reached.find((e) => e.id === 'symbols')?.myr ?? null;
}

/**
 * The clever animals on the explorable surface, from the minds timeline:
 *  - once big-brained social animals exist, a troop of ape-like climbers;
 *  - once a lineage walks upright, the people themselves, carrying what their stage allows.
 * Body mass and height copy Earth's apes and hominins (chimpanzee ~45 kg; people 50–70 kg and
 * 1.5–1.7 m), because nothing better is known; shapes and colours are FICTIONAL. Each species
 * records its latest stage in `mind`, which the surface uses to build camps, villages or cities.
 */
export function peopleFor(state: DeepTimeState, world: DeepTimeWorld): { species: CreatureSpec[]; stage: MindStageId | null } {
  const tl = mindTimeline(state, world);
  if (tl.reached.length === 0 || tl.aquatic) return { species: [], stage: null };
  const stage = tl.reached[tl.reached.length - 1]!.id;
  const rng = Rng.fromSeed(`people:${world.seed}`);
  const syl = ['an', 'ka', 'mi', 'ro', 'te', 'ul', 'sa', 'vi', 'no', 'ze'];
  const word = () => syl[Math.floor(rng.next() * syl.length)]! + syl[Math.floor(rng.next() * syl.length)]!;
  const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);
  const species: CreatureSpec[] = [];
  const apeName = cap(word());
  const peopleName = cap(word() + word().slice(0, 1));
  const hue = rng.next();
  species.push({ id: 'ape', name: `${apeName} ape`, plan: 'ape', mass: 35 + 30 * rng.next(), length: 1.1, legFactor: 1, diet: 'grazer', hue, herd: 5 + Math.floor(rng.next() * 5), mind: 'social-brains' });
  if (tl.reached.some((e) => e.id === 'upright')) {
    species.push({ id: 'people', name: `${peopleName} people`, plan: 'biped', mass: 50 + 20 * rng.next(), length: 1.5 + 0.2 * rng.next(), legFactor: 1, diet: 'grazer', hue: (hue + 0.1) % 1, herd: 1, mind: stage });
  }
  return { species, stage };
}
