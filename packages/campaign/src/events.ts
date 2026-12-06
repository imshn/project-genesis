import { z } from 'zod';

/**
 * Facts about a planet, copied from the planet model when the player looks at it. The campaign
 * only reads these; it never computes physics of its own.
 */
export const planetFactsSchema = z.object({
  composition: z.enum(['rocky', 'icy', 'ice-giant', 'gas-giant']),
  inHabitableZone: z.boolean(),
  potentiallyHabitable: z.boolean(),
  /** Surface temperature, K. */
  tSurface: z.number(),
  /** Surface gravity, m/s². */
  gravity: z.number(),
});
export type PlanetFacts = z.infer<typeof planetFactsSchema>;

const base = {
  /** Stable id: recording the same finding twice overwrites it instead of scoring twice. */
  id: z.string().min(1),
  universeSeed: z.string(),
  at: z.string(),
};

export const campaignEventSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('system-visited'), system: z.string() }),
  z.object({ ...base, type: z.literal('planet-surveyed'), system: z.string(), planet: z.string(), facts: planetFactsSchema }),
  z.object({
    ...base,
    type: z.literal('landed'),
    system: z.string(),
    planet: z.string(),
    facts: planetFactsSchema,
    /** Phase of water at the surface temperature (1 atm phase limits). */
    water: z.enum(['solid', 'liquid', 'gas']),
  }),
  z.object({
    ...base,
    type: z.literal('sample-collected'),
    system: z.string(),
    planet: z.string(),
    sampleKind: z.string(),
    /** Element symbols (and H2O) present in the sample. */
    contents: z.array(z.string()),
  }),
  z.object({
    ...base,
    type: z.literal('life-assessed'),
    system: z.string(),
    planet: z.string(),
    /** Ids of origin-of-life hypotheses whose conditions are all met. */
    hypothesesMet: z.array(z.string()),
  }),
  z.object({
    ...base,
    type: z.literal('biosphere'),
    system: z.string(),
    planet: z.string(),
    /** Best values reached so far in this biosphere. */
    ticks: z.number(),
    livingSpecies: z.number(),
    totalSpecies: z.number(),
    predators: z.boolean(),
    conditionsMet: z.boolean(),
  }),
  z.object({ ...base, type: z.literal('lab-used'), tool: z.string() }),
  z.object({
    ...base,
    type: z.literal('terraformed'),
    system: z.string(),
    planet: z.string(),
    /** Surface temperature after the change, K. */
    tSurface: z.number(),
    /** Ids of origin-of-life hypotheses whose conditions are all met after the change. */
    hypothesesMet: z.array(z.string()),
    /** Whether the new climate lasts without continual effort. */
    stable: z.boolean(),
  }),
  z.object({
    ...base,
    type: z.literal('deep-time'),
    system: z.string(),
    planet: z.string(),
    /** Major transitions reached so far, in order. */
    milestones: z.array(z.string()),
    /** Million years run. */
    myr: z.number(),
    /** Atmospheric oxygen, fraction of Earth's present level. */
    oxygen: z.number(),
  }),
  z.object({
    ...base,
    type: z.literal('creature-scanned'),
    system: z.string(),
    planet: z.string(),
    species: z.string(),
    /** Body mass, kg. */
    mass: z.number(),
  }),
]);
export type CampaignEvent = z.infer<typeof campaignEventSchema>;
export type CampaignEventType = CampaignEvent['type'];

/** Ids that make repeats of the same finding collapse into one record. */
export const eventId = {
  system: (system: string) => `system:${system}`,
  survey: (system: string, planet: string) => `survey:${system}/${planet}`,
  landed: (system: string, planet: string) => `landed:${system}/${planet}`,
  sample: (sampleId: string) => `sample:${sampleId}`,
  assessed: (system: string, planet: string) => `assessed:${system}/${planet}`,
  biosphere: (system: string, planet: string) => `biosphere:${system}/${planet}`,
  lab: (tool: string) => `lab:${tool}`,
  terraformed: (system: string, planet: string) => `terraformed:${system}/${planet}`,
  deepTime: (system: string, planet: string) => `deep-time:${system}/${planet}`,
  creature: (system: string, planet: string, species: string) => `creature:${system}/${planet}/${species}`,
};
