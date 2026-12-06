import type { CampaignEvent, PlanetFacts } from './events.ts';

/**
 * The "find life" campaign. Everything here is derived from the player's event log, so the same
 * log always gives the same progress and score. Physics never happens here: events carry facts
 * that the planet, adventure and biology models already computed.
 *
 * Points are a game score (FICTIONAL): they reward exploration, they are not a measurement.
 */

type Biosphere = Extract<CampaignEvent, { type: 'biosphere' }>;

export interface CampaignStats {
  systems: Set<string>;
  surveyed: Map<string, PlanetFacts>;
  landed: Map<string, { facts: PlanetFacts; water: 'solid' | 'liquid' | 'gas' }>;
  samples: number;
  /** Element symbols (and H2O) found in any sample. */
  elements: Set<string>;
  /** Planet key → ids of hypotheses whose conditions are all met. */
  assessed: Map<string, string[]>;
  /** Systems with at least one planet where some hypothesis has all its conditions. */
  sparkSystems: Set<string>;
  biospheres: Map<string, Biosphere>;
  labTools: Set<string>;
  /** Planet key → result of the latest terraforming. */
  terraformed: Map<string, { hypothesesMet: string[]; stable: boolean }>;
  /** Planet key → deep-time transitions reached and oxygen level. */
  deepTime: Map<string, { milestones: string[]; oxygen: number }>;
  /** Creature species scanned on any surface (planet key / species). */
  creatures: Map<string, number>;
}

export function computeStats(events: readonly CampaignEvent[]): CampaignStats {
  const s: CampaignStats = {
    systems: new Set(), surveyed: new Map(), landed: new Map(), samples: 0, elements: new Set(),
    assessed: new Map(), sparkSystems: new Set(), biospheres: new Map(), labTools: new Set(), terraformed: new Map(),
    deepTime: new Map(), creatures: new Map(),
  };
  const seen = new Set<string>();
  for (const e of events) {
    const key = 'planet' in e ? `${e.system}/${e.planet}` : '';
    switch (e.type) {
      case 'system-visited':
        s.systems.add(e.system);
        break;
      case 'planet-surveyed':
        s.systems.add(e.system);
        s.surveyed.set(key, e.facts);
        break;
      case 'landed':
        s.surveyed.set(key, e.facts);
        s.landed.set(key, { facts: e.facts, water: e.water });
        break;
      case 'sample-collected':
        if (!seen.has(e.id)) s.samples++;
        for (const c of e.contents) s.elements.add(c);
        break;
      case 'life-assessed':
        s.assessed.set(key, e.hypothesesMet);
        if (e.hypothesesMet.length) s.sparkSystems.add(e.system);
        break;
      case 'biosphere': {
        const prev = s.biospheres.get(key);
        s.biospheres.set(
          key,
          prev
            ? {
                ...e,
                ticks: Math.max(prev.ticks, e.ticks),
                livingSpecies: Math.max(prev.livingSpecies, e.livingSpecies),
                totalSpecies: Math.max(prev.totalSpecies, e.totalSpecies),
                predators: prev.predators || e.predators,
              }
            : e,
        );
        break;
      }
      case 'lab-used':
        s.labTools.add(e.tool);
        break;
      case 'terraformed':
        s.terraformed.set(key, { hypothesesMet: e.hypothesesMet, stable: e.stable });
        break;
      case 'deep-time':
        s.deepTime.set(key, { milestones: e.milestones, oxygen: e.oxygen });
        break;
      case 'creature-scanned':
        s.creatures.set(`${key}/${e.species}`, e.mass);
        break;
    }
    seen.add(e.id);
  }
  return s;
}

const max = <T>(xs: Iterable<T>, f: (x: T) => number) => {
  let m = 0;
  for (const x of xs) m = Math.max(m, f(x));
  return m;
};

export interface Objective {
  id: string;
  chapter: number;
  title: string;
  /** What to do, written for the player. */
  goal: string;
  /** How to do it in the game. */
  hint: string;
  target: number;
  progress(s: CampaignStats): number;
  bonus: number;
}

/** Ordered chapters. Each one is shown once the one before it is done. */
export const OBJECTIVES: readonly Objective[] = [
  {
    id: 'first-star', chapter: 1, title: 'First light', goal: 'Visit a star system.', bonus: 20, target: 1,
    hint: 'In the cosmic web, pick a galaxy in the side panel, then choose one of its stars.',
    progress: (s) => s.systems.size,
  },
  {
    id: 'survey', chapter: 1, title: 'Survey the neighbourhood', goal: 'Inspect 5 planets.', bonus: 30, target: 5,
    hint: 'Click planets in a star system to read their temperature, gravity and orbit.',
    progress: (s) => s.surveyed.size,
  },
  {
    id: 'first-landing', chapter: 2, title: 'Boots on the ground', goal: 'Land on a planet.', bonus: 40, target: 1,
    hint: 'Choose a rocky or icy planet and press "Land and explore".',
    progress: (s) => s.landed.size,
  },
  {
    id: 'geologist', chapter: 2, title: 'Field geologist', goal: 'Collect 5 samples.', bonus: 40, target: 5,
    hint: 'Walk to the glowing rings on the surface and press E.',
    progress: (s) => s.samples,
  },
  {
    id: 'goldilocks', chapter: 3, title: 'Goldilocks', goal: 'Land on a planet in its star’s habitable zone.', bonus: 80, target: 1,
    hint: 'Planets marked "potentially habitable" orbit inside the habitable zone. Some systems have none, so keep looking.',
    progress: (s) => Math.min(1, [...s.landed.values()].filter((l) => l.facts.inHabitableZone).length),
  },
  {
    id: 'water', chapter: 3, title: 'Where water flows', goal: 'Stand on a world where water is liquid.', bonus: 80, target: 1,
    hint: 'Water is liquid between 273 K and 373 K. The scanner’s phase list shows it once you land.',
    progress: (s) => Math.min(1, [...s.landed.values()].filter((l) => l.water === 'liquid').length),
  },
  {
    id: 'spark', chapter: 4, title: 'A spark', goal: 'Find a world where an origin-of-life hypothesis has every condition it needs.', bonus: 120, target: 1,
    hint: 'Press "Could life start here?" on a planet to check the hypotheses.',
    progress: (s) => Math.min(1, [...s.assessed.values()].filter((h) => h.length > 0).length),
  },
  {
    id: 'worldsmith', chapter: 4, title: 'Worldsmith', goal: 'Terraform a planet until an origin-of-life hypothesis has every condition it needs, with a climate that lasts.', bonus: 160, target: 1,
    hint: 'Pick a rocky world that already meets at least one condition, then press Terraform. Greenhouse gas warms it, dust darkens it, comets bring water.',
    progress: (s) => Math.min(1, [...s.terraformed.values()].filter((t) => t.stable && t.hypothesesMet.length > 0).length),
  },
  {
    id: 'living-world', chapter: 4, title: 'A living world', goal: 'Seed life that survives 1,000 time steps.', bonus: 150, target: 1000,
    hint: 'Seed a single-celled ancestor and let it run. If it dies out, try another ancestor or another world.',
    progress: (s) => Math.min(1000, max(s.biospheres.values(), (b) => b.ticks)),
  },
  {
    id: 'tree-of-life', chapter: 5, title: 'Tree of life', goal: 'Have 5 species alive at once.', bonus: 150, target: 5,
    hint: 'Species split when a lineage drifts far enough from its founder. Bigger, warmer worlds diversify faster.',
    progress: (s) => Math.min(5, max(s.biospheres.values(), (b) => b.livingSpecies)),
  },
  {
    id: 'food-chain', chapter: 5, title: 'Food chain', goal: 'Watch a predator species evolve.', bonus: 150, target: 1,
    hint: 'Predators appear on their own when prey is plentiful. Red rings mark them.',
    progress: (s) => Math.min(1, [...s.biospheres.values()].filter((b) => b.predators).length),
  },
  {
    id: 'complex-cells', chapter: 6, title: 'Complex cells', goal: 'Run a living world through deep time until complex cells evolve.', bonus: 150, target: 1,
    hint: 'Once a biosphere has lasted 200 steps, open Deep time in the Life view and run it forward. Oxygen has to build up first.',
    progress: (s) => Math.min(1, [...s.deepTime.values()].filter((d) => d.milestones.includes('complex-cells')).length),
  },
  {
    id: 'forests', chapter: 6, title: 'Forests', goal: 'Grow forests on a world.', bonus: 200, target: 1,
    hint: 'Plants need land, an ozone shield (oxygen) and liquid water before they can leave the sea.',
    progress: (s) => Math.min(1, [...s.deepTime.values()].filter((d) => d.milestones.includes('forests')).length),
  },
  {
    id: 'field-guide', chapter: 6, title: 'Field guide', goal: 'Scan 3 species of animal on a planet’s surface.', bonus: 200, target: 3,
    hint: 'Land on a world where animals have reached land, drive close to one and press Q.',
    progress: (s) => Math.min(3, s.creatures.size),
  },
  {
    id: 'giants', chapter: 6, title: 'Giants', goal: 'Evolve giants: land animals as large as the world’s gravity allows.', bonus: 250, target: 1,
    hint: 'Giants need forests to feed them and air at least half as oxygen-rich as Earth’s.',
    progress: (s) => Math.min(1, [...s.deepTime.values()].filter((d) => d.milestones.includes('giants')).length),
  },
  {
    id: 'second-genesis', chapter: 7, title: 'Second genesis', goal: 'Find life-starting conditions in 2 different star systems.', bonus: 250, target: 2,
    hint: 'Go back to the cosmic web and search other galaxies.',
    progress: (s) => Math.min(2, s.sparkSystems.size),
  },
];

export interface Theory {
  id: string;
  title: string;
  /** How the player unlocks it. */
  unlock: string;
  /** What the science says, in plain words. */
  summary: string;
  citation: string;
  unlocked(s: CampaignStats): boolean;
}

/** Notebook pages unlocked by observing the effect the theory explains. */
export const THEORIES: readonly Theory[] = [
  {
    id: 'habitable-zone', title: 'The habitable zone',
    unlock: 'Inspect planets both inside and outside a habitable zone.',
    summary:
      'Around every star there is a band of orbits where a rocky planet with a CO₂-H₂O atmosphere could keep liquid water. Too close and a runaway greenhouse boils the oceans; too far and even a thick CO₂ blanket cannot stop them freezing. The band moves outward as the star gets brighter.',
    citation: 'Kopparapu et al. (2013), ApJ 765, 131.',
    unlocked: (s) => [...s.surveyed.values()].some((f) => f.inHabitableZone) && [...s.surveyed.values()].some((f) => !f.inHabitableZone),
  },
  {
    id: 'gravity', title: 'Surface gravity',
    unlock: 'Land on two worlds whose gravity differs by at least 50%.',
    summary:
      'Surface gravity is g = GM/R². A planet twice as massive but also bigger can have weaker gravity than a small dense one. Your jump height scales as 1/g because the same push gives the same take-off speed.',
    citation: 'Newton (1687), Principia; any introductory mechanics text.',
    unlocked: (s) => {
      const g = [...s.landed.values()].map((l) => l.facts.gravity).filter((x) => x > 0);
      return g.length >= 2 && Math.max(...g) / Math.min(...g) >= 1.5;
    },
  },
  {
    id: 'phases', title: 'Phases of water',
    unlock: 'Land on worlds where water is in two different phases.',
    summary:
      'Whether water is ice, liquid or vapour depends on temperature and pressure. At 1 atmosphere it melts at 273.15 K and boils at 373.15 K. At lower pressure the liquid range shrinks, and below 611 Pa liquid water cannot exist at all.',
    citation: 'Wagner & Pruss (2002), J. Phys. Chem. Ref. Data 31, 387 (IAPWS-95).',
    unlocked: (s) => new Set([...s.landed.values()].map((l) => l.water)).size >= 2,
  },
  {
    id: 'abundances', title: 'Where the elements come from',
    unlock: 'Find 10 different elements in your samples.',
    summary:
      'Hydrogen and helium come from the Big Bang. Elements up to iron are forged in stars, and most heavier ones in supernovae and neutron-star mergers. Rocky crusts are mostly oxygen and silicon because those make the light silicate minerals that float to the top of a molten planet.',
    citation: 'Burbidge, Burbidge, Fowler & Hoyle (1957), Rev. Mod. Phys. 29, 547; Asplund et al. (2009), ARA&A 47, 481.',
    unlocked: (s) => [...s.elements].filter((e) => e !== 'H2O').length >= 10,
  },
  {
    id: 'origin-hypotheses', title: 'How might life begin?',
    unlock: 'Check whether life could start on 3 different planets.',
    summary:
      'Nobody knows how life started. Leading ideas include warm little ponds that dry and re-wet to build RNA, hydrothermal vents whose chemical gradients power early metabolism, and freezing brines that concentrate molecules between ice crystals. Each needs different conditions.',
    citation: 'Pearce et al. (2017), PNAS 114, 11327; Lane & Martin (2012), Cell 151, 1406; Attwater et al. (2013), Nature Chemistry 5, 1011.',
    unlocked: (s) => s.assessed.size >= 3,
  },
  {
    id: 'terraforming', title: 'Engineering a climate',
    unlock: 'Terraform a planet.',
    summary:
      'A planet’s temperature is a balance between the starlight it absorbs and the heat it radiates. Greenhouse gases trap outgoing infrared, dark surfaces absorb more light, and mirrors or sunshades change how much arrives. A thin atmosphere on a small, strongly lit world leaks away to space, so some changes would need endless resupply.',
    citation: 'McKay, Toon & Kasting (1991), Nature 352, 489; Zahnle & Catling (2017), ApJ 843, 122; Kopparapu et al. (2013), ApJ 765, 131.',
    unlocked: (s) => s.terraformed.size >= 1,
  },
  {
    id: 'alien-plants', title: 'The colour of alien plants',
    unlock: 'Keep a biosphere alive for 200 time steps, so plants spread over its land.',
    summary:
      'Plants tune their pigments to the light they get. Under a star hotter than the Sun they might absorb blue and look golden; under the Sun they reflect green; under cool red dwarfs they may soak up every photon and look almost black. These are predictions: no alien plant has been seen.',
    citation: 'Kiang et al. (2007), Astrobiology 7, 252.',
    unlocked: (s) => max(s.biospheres.values(), (b) => b.ticks) >= 200,
  },
  {
    id: 'metabolism', title: 'The pace of life',
    unlock: 'Keep a biosphere alive for 500 time steps.',
    summary:
      'Metabolic rate rises with body mass to about the 3/4 power (Kleiber’s law) and roughly exponentially with temperature. So small organisms live fast, and warm worlds run faster than cold ones. Your organisms pay these costs every step.',
    citation: 'Kleiber (1932), Hilgardia 6, 315; Gillooly et al. (2001), Science 293, 2248; Brown et al. (2004), Ecology 85, 1771.',
    unlocked: (s) => max(s.biospheres.values(), (b) => b.ticks) >= 500,
  },
  {
    id: 'speciation', title: 'The origin of species',
    unlock: 'See 5 species appear in one biosphere.',
    summary:
      'Populations that stop exchanging genes drift apart through mutation and selection until they count as different species. Here a lineage becomes a new species when it drifts far enough from its founder, as palaeontologists do with fossils.',
    citation: 'Darwin (1859), On the Origin of Species; Mayr (1942), Systematics and the Origin of Species.',
    unlocked: (s) => max(s.biospheres.values(), (b) => b.totalSpecies) >= 5,
  },
  {
    id: 'predation', title: 'Predators and prey',
    unlock: 'Watch a predator evolve.',
    summary:
      'Predators and prey can cycle: prey boom, predators multiply, prey crash, predators starve. Lotka and Volterra first wrote this down as a pair of equations. Real food webs damp these swings with many species and refuges.',
    citation: 'Lotka (1925), Elements of Physical Biology; Volterra (1926), Nature 118, 558.',
    unlocked: (s) => [...s.biospheres.values()].some((b) => b.predators),
  },
  {
    id: 'oxygenation', title: 'How the air filled with oxygen',
    unlock: 'Run deep time until oxygen builds up in the air.',
    summary:
      'Microbes that split water with sunlight released oxygen for hundreds of millions of years before it could stay in the air: iron in the oceans and gases from volcanoes soaked it up first. Only once those sinks were used up did oxygen rise, in the Great Oxidation Event about 2.4 billion years ago. Complex cells, large bodies and the ozone layer all came after.',
    citation: 'Lyons, Reinhard & Planavsky (2014), Nature 506, 307; Catling & Zahnle (2020), Science Advances 6, eaax1420.',
    unlocked: (s) => [...s.deepTime.values()].some((d) => d.milestones.includes('great-oxidation')),
  },
  {
    id: 'size-limits', title: 'How big can life get?',
    unlock: 'Grow forests or evolve land animals.',
    summary:
      'The largest living things on Earth jumped in size twice, each time after oxygen rose. Gravity sets hard limits too: a tree can only pull water about 120 m up on Earth, and weaker gravity lets it grow taller before it buckles. Bones must carry weight that grows faster than their strength (the square–cube law), so on a world with twice Earth’s gravity the largest land animal would be about eight times lighter.',
    citation: 'Payne et al. (2009), PNAS 106, 24; Koch et al. (2004), Nature 428, 851; Greenhill (1881), Proc. Camb. Phil. Soc. 4, 65; Haldane (1926), On Being the Right Size.',
    unlocked: (s) => [...s.deepTime.values()].some((d) => d.milestones.includes('forests') || d.milestones.includes('land-animals')),
  },
];

export interface ScoreLine {
  label: string;
  points: number;
}

/** Discovery points, grouped by what earned them. FICTIONAL game score. */
export function scoreBreakdown(s: CampaignStats): ScoreLine[] {
  const landed = [...s.landed.values()];
  const bios = [...s.biospheres.values()];
  const sparks = [...s.assessed.values()].reduce((n, h) => n + h.length, 0);
  const lines: ScoreLine[] = [
    { label: `Star systems visited (${s.systems.size} × 10)`, points: 10 * s.systems.size },
    { label: `Planets surveyed (${s.surveyed.size} × 5)`, points: 5 * s.surveyed.size },
    { label: `Landings (${landed.length} × 25)`, points: 25 * landed.length },
    { label: 'Landings in a habitable zone (× 50)', points: 50 * landed.filter((l) => l.facts.inHabitableZone).length },
    { label: 'Landings with liquid water (× 50)', points: 50 * landed.filter((l) => l.water === 'liquid').length },
    { label: `Samples (${s.samples} × 5)`, points: 5 * s.samples },
    { label: `Elements identified (${s.elements.size} × 10)`, points: 10 * s.elements.size },
    { label: `Origin-of-life hypotheses satisfied (${sparks} × 100)`, points: 100 * sparks },
    { label: 'Biospheres past 1,000 steps (× 150)', points: 150 * bios.filter((b) => b.ticks >= 1000).length },
    { label: 'Species that evolved (× 20, up to 50 per world)', points: 20 * bios.reduce((n, b) => n + Math.min(50, b.totalSpecies), 0) },
    { label: 'Worlds with predators (× 100)', points: 100 * bios.filter((b) => b.predators).length },
    { label: 'Life that survived where no hypothesis predicted it (× 200)', points: 200 * bios.filter((b) => !b.conditionsMet && b.ticks >= 1000).length },
    { label: `Lab tools used (${s.labTools.size} × 10)`, points: 10 * s.labTools.size },
  ];
  const done = OBJECTIVES.filter((o) => o.progress(s) >= o.target);
  lines.push({ label: `Objectives completed (${done.length})`, points: done.reduce((n, o) => n + o.bonus, 0) });
  const th = THEORIES.filter((t) => t.unlocked(s)).length;
  lines.push({ label: `Theories unlocked (${th} × 40)`, points: 40 * th });
  return lines.filter((l) => l.points > 0);
}

export const RANKS: readonly { min: number; title: string }[] = [
  { min: 0, title: 'Cadet' },
  { min: 200, title: 'Surveyor' },
  { min: 600, title: 'Explorer' },
  { min: 1500, title: 'Astrobiologist' },
  { min: 3000, title: 'Pioneer of life' },
];

export interface ObjectiveStatus {
  objective: Objective;
  value: number;
  done: boolean;
}

export interface CampaignState {
  stats: CampaignStats;
  objectives: ObjectiveStatus[];
  /** First objective not yet done, or null when the campaign is complete. */
  current: ObjectiveStatus | null;
  /** Highest chapter the player can see (chapters open in order). */
  chapter: number;
  theories: { theory: Theory; unlocked: boolean }[];
  score: number;
  breakdown: ScoreLine[];
  rank: string;
  nextRank: { title: string; at: number } | null;
  complete: boolean;
}

export function campaignState(events: readonly CampaignEvent[]): CampaignState {
  const stats = computeStats(events);
  const objectives = OBJECTIVES.map((objective) => {
    const value = objective.progress(stats);
    return { objective, value, done: value >= objective.target };
  });
  const current = objectives.find((o) => !o.done) ?? null;
  const breakdown = scoreBreakdown(stats);
  const score = breakdown.reduce((n, l) => n + l.points, 0);
  let ri = 0;
  RANKS.forEach((r, i) => {
    if (score >= r.min) ri = i;
  });
  return {
    stats,
    objectives,
    current,
    chapter: current ? current.objective.chapter : OBJECTIVES[OBJECTIVES.length - 1].chapter,
    theories: THEORIES.map((theory) => ({ theory, unlocked: theory.unlocked(stats) })),
    score,
    breakdown,
    rank: RANKS[ri].title,
    nextRank: RANKS[ri + 1] ? { title: RANKS[ri + 1].title, at: RANKS[ri + 1].min } : null,
    complete: current === null,
  };
}

export interface Unlock {
  kind: 'objective' | 'theory' | 'rank';
  title: string;
  detail: string;
}

/** What became true between two states, for toasts. */
export function newUnlocks(prev: CampaignState, next: CampaignState): Unlock[] {
  const out: Unlock[] = [];
  next.objectives.forEach((o, i) => {
    if (o.done && !prev.objectives[i].done) out.push({ kind: 'objective', title: o.objective.title, detail: `Objective complete: +${o.objective.bonus} points` });
  });
  next.theories.forEach((t, i) => {
    if (t.unlocked && !prev.theories[i].unlocked) out.push({ kind: 'theory', title: t.theory.title, detail: 'New theory in your notebook' });
  });
  if (next.rank !== prev.rank) out.push({ kind: 'rank', title: next.rank, detail: 'New rank' });
  return out;
}
