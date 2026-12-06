import { Rng, type RngState } from '@genesis/mathematics';

/**
 * Deep time: what a biosphere could become over hundreds of millions of years.
 *
 * The agent ecosystem follows the first microbes tick by tick. Deep time works at the scale of
 * geology instead (steps of millions of years) and follows the "major transitions" (Maynard Smith
 * & Szathmáry 1995) that Earth's record shows: oxygenic photosynthesis, the oxidation of the
 * atmosphere, complex (eukaryotic) cells, multicellular life, animals, land plants, forests, giants
 * and flight.
 *
 * What is physics and what is a guess:
 * - Each transition is gated by conditions that have a physical reason (oxygen for large aerobic
 *   bodies, an ozone shield before life leaves the water, land to stand on, air to fly in).
 * - Once a gate is open, the transition happens at a random time with an exponential waiting
 *   time. Mean waits are loosely calibrated to Earth's history, which is a single example: they
 *   are FICTIONAL calibration, and another world could be much faster or never get there.
 * - Oxygen follows a one-box model: oxygen made by photosynthesis first has to use up reduced
 *   sinks (iron, volcanic gases) before it can build up (the Great Oxidation Event), then relaxes
 *   to a steady state set by productivity. APPROXIMATION.
 * - Size limits use scaling laws (square–cube law for bones, tree height limits from water
 *   transport and buckling, lift for flyers). APPROXIMATION.
 */

export interface DeepTimeWorld {
  readonly seed: string;
  /** Mean surface temperature, K. */
  readonly temperature: number;
  /** Surface gravity, m/s². */
  readonly gravity: number;
  /** Surface pressure, bar (0 without an atmosphere). */
  readonly pressure: number;
  /** Starlight relative to Earth's. */
  readonly insolation: number;
  /** True if the surface holds liquid water. */
  readonly liquidWater: boolean;
  /** Fraction of the surface that is dry land (0–1). */
  readonly landFraction: number;
}

export type MilestoneId =
  | 'oxygenic-photosynthesis'
  | 'great-oxidation'
  | 'complex-cells'
  | 'multicellular'
  | 'animals'
  | 'radiation'
  | 'land-plants'
  | 'forests'
  | 'land-animals'
  | 'giants'
  | 'flight';

export interface MilestoneInfo {
  readonly id: MilestoneId;
  readonly title: string;
  readonly summary: string;
  /** When it happened on Earth, million years ago (for comparison only). */
  readonly earthMya: number;
}

export const MILESTONES: readonly MilestoneInfo[] = [
  { id: 'oxygenic-photosynthesis', title: 'Oxygen-making photosynthesis', summary: 'Microbes learn to split water with starlight and release oxygen as waste.', earthMya: 3000 },
  { id: 'great-oxidation', title: 'The air turns oxygen-rich', summary: 'Oxygen outpaces the rocks and gases that soak it up, and starts to build up in the air.', earthMya: 2400 },
  { id: 'complex-cells', title: 'Complex cells', summary: 'One cell swallows another that survives inside it. With these power stations, cells can grow far larger and more complex.', earthMya: 1800 },
  { id: 'multicellular', title: 'Many-celled life', summary: 'Cells stay together and divide the work. Seaweeds and mats can now grow to visible size.', earthMya: 1000 },
  { id: 'animals', title: 'Animals', summary: 'Many-celled organisms that move and eat others appear in the oceans.', earthMya: 600 },
  { id: 'radiation', title: 'An explosion of body plans', summary: 'Shells, eyes, jaws and limbs: body plans multiply in a geological instant.', earthMya: 540 },
  { id: 'land-plants', title: 'Plants reach land', summary: 'With an ozone shield against ultraviolet light, plants creep out of the water.', earthMya: 470 },
  { id: 'forests', title: 'Forests', summary: 'Woody stems and roots let plants grow tall. Forests change the soil, the rain and the air.', earthMya: 385 },
  { id: 'land-animals', title: 'Animals on land', summary: 'Animals follow the plants onto land and learn to breathe air.', earthMya: 375 },
  { id: 'giants', title: 'Giants', summary: 'With rich air and plenty of food, land animals reach the largest sizes their bones can carry.', earthMya: 200 },
  { id: 'flight', title: 'Flight', summary: 'Wings evolve. How big a flyer can be depends on air density and gravity.', earthMya: 320 },
];

export const milestoneInfo = (id: MilestoneId) => MILESTONES.find((m) => m.id === id)!;

export interface DeepTimeState {
  readonly version: 1;
  /** Million years since life was seeded. */
  readonly myr: number;
  /** Atmospheric oxygen, as a fraction of Earth's present level (PAL). */
  readonly oxygen: number;
  /** Reduced sinks left to oxidise before oxygen can build up (1 at the start). */
  readonly sinks: number;
  readonly milestones: readonly { readonly id: MilestoneId; readonly myr: number }[];
  readonly history: readonly { readonly myr: number; readonly oxygen: number }[];
  readonly rng: RngState;
}

export function startDeepTime(world: DeepTimeWorld): DeepTimeState {
  return { version: 1, myr: 0, oxygen: 1e-5, sinks: 1, milestones: [], history: [{ myr: 0, oxygen: 1e-5 }], rng: Rng.fromSeed(`deeptime:${world.seed}`).getState() };
}

export const hasMilestone = (s: DeepTimeState, id: MilestoneId) => s.milestones.some((m) => m.id === id);

/** Mean waiting time once the gate is open, Myr. FICTIONAL calibration to Earth's single history. */
const MEAN_WAIT: Record<MilestoneId, number> = {
  'oxygenic-photosynthesis': 600,
  'great-oxidation': 0,
  'complex-cells': 500,
  multicellular: 600,
  animals: 200,
  radiation: 60,
  'land-plants': 120,
  forests: 80,
  'land-animals': 60,
  giants: 120,
  flight: 90,
};

/** Productivity multiplier from starlight and temperature (0 when water is frozen or boiling). */
function productivity(w: DeepTimeWorld): number {
  if (!w.liquidWater) return 0;
  const light = Math.min(2, Math.max(0, w.insolation)) ** 0.5;
  const t = Math.exp(-0.5 * ((w.temperature - 300) / 30) ** 2);
  return light * t;
}

/**
 * Oxygen at steady state (PAL) for the biosphere present, relative to Earth's at the same stage.
 * Earth: about 0.01 PAL in the Proterozoic, 0.1–0.5 after algae spread, about 1 with forests.
 */
function oxygenTarget(s: DeepTimeState, w: DeepTimeWorld): number {
  const p = productivity(w);
  let base = 0;
  if (hasMilestone(s, 'oxygenic-photosynthesis')) base = 0.02;
  if (hasMilestone(s, 'multicellular')) base = 0.15;
  if (hasMilestone(s, 'land-plants')) base = 0.5;
  if (hasMilestone(s, 'forests')) base = 1.1;
  // A planet with little land supports fewer land plants.
  const land = hasMilestone(s, 'land-plants') ? 0.6 + 0.4 * Math.min(1, w.landFraction / 0.3) : 1;
  return base * p * land;
}

function gateOpen(id: MilestoneId, s: DeepTimeState, w: DeepTimeWorld): boolean {
  const o = s.oxygen;
  const has = (m: MilestoneId) => hasMilestone(s, m);
  const air = w.pressure > 0.05;
  switch (id) {
    case 'oxygenic-photosynthesis':
      return productivity(w) > 0.05;
    case 'great-oxidation':
      return false; // decided by the oxygen budget, not by chance
    case 'complex-cells':
      return has('great-oxidation') && o >= 0.005;
    case 'multicellular':
      return has('complex-cells');
    case 'animals':
      return has('multicellular') && o >= 0.05;
    case 'radiation':
      return has('animals') && o >= 0.1;
    case 'land-plants':
      // Ozone shields the land from ultraviolet light from about 1–10% PAL of oxygen.
      return has('multicellular') && o >= 0.05 && w.landFraction > 0.02 && air;
    case 'forests':
      return has('land-plants') && treeHeightLimit(w) > 3;
    case 'land-animals':
      return has('land-plants') && has('animals') && o >= 0.1;
    case 'giants':
      return has('land-animals') && has('forests') && o >= 0.5;
    case 'flight':
      return has('land-animals') && flightPossible(w);
  }
}

/** Advance by `myr` million years in steps of 5 Myr. */
export function advanceDeepTime(state: DeepTimeState, world: DeepTimeWorld, myr: number): DeepTimeState {
  const rng = Rng.fromState(state.rng);
  let s = { ...state, milestones: [...state.milestones], history: [...state.history] };
  const dt = 5;
  const steps = Math.max(1, Math.round(myr / dt));
  const p = productivity(world);
  for (let i = 0; i < steps; i++) {
    const now = s.myr + dt;
    // Oxygen: production first eats into the sinks, then builds up toward the steady state.
    let { oxygen, sinks } = s;
    if (hasMilestone(s, 'oxygenic-photosynthesis')) {
      if (sinks > 0) {
        // Earth took roughly 400–600 Myr to exhaust its sinks.
        sinks = Math.max(0, sinks - (dt / 500) * Math.max(0.2, p));
      } else {
        const target = oxygenTarget(s, world);
        oxygen = target + (oxygen - target) * Math.exp(-dt / 40);
      }
    }
    s = { ...s, myr: now, oxygen: Math.max(1e-5, oxygen), sinks };
    if (sinks === 0 && !hasMilestone(s, 'great-oxidation')) s.milestones.push({ id: 'great-oxidation', myr: now });
    for (const m of MILESTONES) {
      if (hasMilestone(s, m.id) || !gateOpen(m.id, s, world)) continue;
      if (rng.next() < 1 - Math.exp(-dt / MEAN_WAIT[m.id])) s.milestones.push({ id: m.id, myr: now });
    }
    if (i % 4 === 3 || i === steps - 1) s.history.push({ myr: now, oxygen: s.oxygen });
  }
  if (s.history.length > 400) s.history = s.history.filter((_, i) => i % 2 === 0 || i === s.history.length - 1);
  return { ...s, rng: rng.getState() };
}

/** Earth's gravity, m/s². */
const G_EARTH = 9.81;

/**
 * Tallest tree the world allows, m. Earth's limit is about 120 m, set by pulling water up the
 * trunk (Koch et al. 2004, Nature 428, 851), which scales as 1/g. Elastic buckling (Greenhill
 * 1881) scales as g^(−1/3). The tighter of the two applies. APPROXIMATION.
 */
export function treeHeightLimit(w: Pick<DeepTimeWorld, 'gravity' | 'pressure'>): number {
  if (w.pressure <= 0.05) return 0;
  const r = G_EARTH / Math.max(0.5, w.gravity);
  return 120 * Math.min(r, Math.cbrt(r));
}

/**
 * Largest land animal, kg. Bone stress grows as M^(1/3)·g, so at equal bone strength the largest
 * mass scales as g^−3 (square–cube law); Earth's sauropods reached about 70 t. Lower oxygen also
 * caps size (Payne et al. 2009, PNAS 106, 24). APPROXIMATION.
 */
export function landAnimalLimit(w: Pick<DeepTimeWorld, 'gravity'>, oxygen: number): number {
  const r = G_EARTH / Math.max(0.5, w.gravity);
  return Math.min(1e6, 70_000 * r ** 3 * Math.min(1, Math.max(0, oxygen)) ** 2);
}

/** Air density relative to Earth's sea level (same temperature scaling, ideal gas). */
function airDensity(w: Pick<DeepTimeWorld, 'pressure' | 'temperature'>): number {
  return (w.pressure / 1.013) * (288 / Math.max(150, w.temperature));
}

export function flightPossible(w: Pick<DeepTimeWorld, 'pressure' | 'temperature' | 'gravity'>): boolean {
  return airDensity(w) > 0.2 && w.gravity < 25;
}

/**
 * Largest flyer, kg. Lift ∝ ρ v² S and weight ∝ M g; with wing area ∝ M^(2/3) and the power
 * available ∝ M^(3/4), the size limit grows with air density and shrinks fast with gravity. Earth's
 * largest flyers (pterosaurs) were about 250 kg. APPROXIMATION.
 */
export function flyerLimit(w: Pick<DeepTimeWorld, 'pressure' | 'temperature' | 'gravity'>): number {
  if (!flightPossible(w)) return 0;
  return Math.min(5000, 250 * airDensity(w) ** 1.5 * (G_EARTH / w.gravity) ** 3);
}

export type Era = 'microbial' | 'oxygenated' | 'complex-cells' | 'multicellular' | 'animals' | 'land' | 'forests' | 'giants';

export function eraOf(s: DeepTimeState): { era: Era; title: string } {
  const has = (m: MilestoneId) => hasMilestone(s, m);
  if (has('giants')) return { era: 'giants', title: 'Age of giants' };
  if (has('forests')) return { era: 'forests', title: 'Age of forests' };
  if (has('land-plants')) return { era: 'land', title: 'Greening of the land' };
  if (has('animals')) return { era: 'animals', title: 'Age of early animals' };
  if (has('multicellular')) return { era: 'multicellular', title: 'Many-celled seas' };
  if (has('complex-cells')) return { era: 'complex-cells', title: 'Complex cells' };
  if (has('great-oxidation')) return { era: 'oxygenated', title: 'Oxygenated microbial world' };
  return { era: 'microbial', title: 'Microbial world' };
}

/** Largest organism alive, kg, from the stage reached and the physical limits. */
export function largestOrganism(s: DeepTimeState, w: DeepTimeWorld): number {
  const has = (m: MilestoneId) => hasMilestone(s, m);
  const o = Math.min(1, s.oxygen);
  if (has('forests')) {
    // A tree's mass grows roughly as height^2.5 (about 2000 t for a 110 m redwood).
    const h = treeHeightLimit(w);
    return Math.max(landAnimalLimit(w, s.oxygen), 2e6 * (h / 110) ** 2.5);
  }
  if (has('land-animals')) return Math.max(10, landAnimalLimit(w, s.oxygen) * 0.05);
  if (has('animals')) return 10 * o; // early animals: up to metres long in rich water
  if (has('multicellular')) return 1;
  if (has('complex-cells')) return 1e-9; // large single cells
  return 1e-15; // bacteria
}

export interface CreatureSpec {
  readonly id: string;
  readonly name: string;
  readonly plan: 'quadruped' | 'hexapod' | 'crawler' | 'flyer' | 'swimmer' | 'ape' | 'biped';
  /** For thinking species: the furthest step on the rise of minds they have reached. */
  readonly mind?: string;
  /** Body mass, kg. */
  readonly mass: number;
  /** Body length, m. */
  readonly length: number;
  /** Leg thickness relative to an Earth animal of the same mass (thicker under high gravity). */
  readonly legFactor: number;
  readonly diet: 'grazer' | 'hunter';
  /** 0–1 colour hue. */
  readonly hue: number;
  readonly herd: number;
}

export interface FloraSpec {
  /** Ground cover by plants, 0–1. */
  readonly cover: number;
  /** Tallest trees, m (0 without forests). */
  readonly treeHeight: number;
}

/** Plant cover from temperature and water (forests need neither frost nor heat stress). */
export function floraFor(s: DeepTimeState, w: DeepTimeWorld): FloraSpec {
  if (!hasMilestone(s, 'land-plants') || !w.liquidWater) return { cover: 0, treeHeight: 0 };
  const warmth = Math.exp(-0.5 * ((w.temperature - 295) / 22) ** 2);
  const cover = Math.min(1, (hasMilestone(s, 'forests') ? 0.85 : 0.4) * warmth + 0.05);
  const treeHeight = hasMilestone(s, 'forests') ? treeHeightLimit(w) * (0.35 + 0.5 * warmth) : 0;
  return { cover, treeHeight };
}

const SYL = ['ka', 'lo', 'mi', 'ru', 'ta', 've', 'no', 'si', 'pa', 'zu', 'el', 'or', 'an', 'ix', 'um', 'ae', 'th', 'qu'];

/**
 * Land animals for the explorable surface. The body plans and colours are invented, but every
 * size obeys the world's limits, and legs thicken with gravity (bone cross-section ∝ (M·g)^(1/2)
 * at equal stress, relative to an Earth animal of the same mass). Deterministic per world and era.
 */
export function faunaFor(s: DeepTimeState, w: DeepTimeWorld): CreatureSpec[] {
  if (!hasMilestone(s, 'land-animals') || !w.liquidWater) return [];
  const rng = Rng.fromSeed(`fauna:${w.seed}:${eraOf(s).era}`);
  const maxLand = Math.max(1, landAnimalLimit(w, s.oxygen) * (hasMilestone(s, 'giants') ? 1 : 0.02));
  const legFactor = Math.sqrt(Math.max(0.3, w.gravity) / G_EARTH);
  const out: CreatureSpec[] = [];
  const name = () => {
    let n = '';
    for (let i = 0; i < 3; i++) n += SYL[Math.floor(rng.next() * SYL.length)];
    return n[0].toUpperCase() + n.slice(1);
  };
  // Nose-to-tail length of an elongated body at the density of water: an elephant (6 t)
  // comes out near 5.1 m, a 70 t sauropod-sized animal near 11.5 m of body (neck and tail extra).
  const lengthOf = (kg: number) => 2.8 * Math.cbrt(kg / 1000);
  const count = 3 + Math.floor(rng.next() * 3);
  for (let i = 0; i < count; i++) {
    // Log-uniform between 1 kg and the limit, most species small.
    // With giants, one species always grows close to the limit.
    const u = i === 0 && hasMilestone(s, 'giants') ? 0.85 + 0.15 * rng.next() : rng.next() ** 1.8;
    const mass = Math.exp(Math.log(1) + u * (Math.log(maxLand) - Math.log(1)));
    const plan = mass < 5 && rng.next() < 0.5 ? (rng.next() < 0.5 ? 'hexapod' : 'crawler') : 'quadruped';
    out.push({
      id: `c${i}`,
      name: name(),
      plan,
      mass,
      length: lengthOf(mass),
      legFactor,
      diet: i === count - 1 ? 'hunter' : 'grazer',
      hue: rng.next(),
      herd: mass > 1000 ? 2 + Math.floor(rng.next() * 4) : 3 + Math.floor(rng.next() * 6),
    });
  }
  if (hasMilestone(s, 'flight')) {
    const mass = Math.max(0.05, flyerLimit(w) * (0.05 + 0.4 * rng.next()));
    out.push({ id: 'f0', name: name(), plan: 'flyer', mass, length: lengthOf(mass), legFactor, diet: 'hunter', hue: rng.next(), herd: 3 + Math.floor(rng.next() * 4) });
  }
  return out;
}

/**
 * Sea animals, for the standing water of the explorable surface. They appear with the first animals
 * in the oceans (long before land animals). Water carries their weight, so gravity sets no size
 * limit; oxygen does (dissolved oxygen follows the air). Masses are log-uniform from 10 g up to
 * 50 kg × (O₂/PAL) before the explosion of body plans and 2 t × (O₂/PAL) after it (APPROXIMATION,
 * scaled to Earth's Ediacaran and Phanerozoic seas). Shapes and colours are FICTIONAL.
 */
export function seaLifeFor(s: DeepTimeState, w: DeepTimeWorld): CreatureSpec[] {
  if (!hasMilestone(s, 'animals') || !w.liquidWater) return [];
  const rng = Rng.fromSeed(`sea:${w.seed}:${eraOf(s).era}`);
  const big = hasMilestone(s, 'radiation');
  const maxMass = Math.max(0.2, (big ? 2000 : 50) * Math.min(1, s.oxygen));
  const out: CreatureSpec[] = [];
  const count = big ? 3 : 1;
  for (let i = 0; i < count; i++) {
    const u = i === 0 && big ? 0.7 + 0.3 * rng.next() : rng.next() ** 1.6;
    const mass = Math.exp(Math.log(0.01) + u * (Math.log(maxMass) - Math.log(0.01)));
    out.push({
      id: `s${i}`, name: `${['Ae', 'Lu', 'Ma', 'Ri', 'So', 'Te'][Math.floor(rng.next() * 6)]}${['rel', 'quon', 'vash', 'thil', 'mor', 'sae'][Math.floor(rng.next() * 6)]}`,
      plan: 'swimmer', mass, length: 3.2 * Math.cbrt(mass / 1000), legFactor: 1,
      diet: i === count - 1 && big ? 'hunter' : 'grazer', hue: rng.next(), herd: mass > 200 ? 2 + Math.floor(rng.next() * 3) : 6 + Math.floor(rng.next() * 10),
    });
  }
  return out;
}
