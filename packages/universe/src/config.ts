import { z } from 'zod';
import { PLANCK_2018, DEFAULT_STRUCTURE_CONFIG, type CosmologyParameters, type StructureConfig } from '@genesis/cosmology';

export const cosmologyParamsSchema = z.object({
  h0: z.number(),
  omegaM: z.number(),
  omegaB: z.number(),
  omegaLambda: z.number(),
  flat: z.boolean(),
  w: z.number(),
  tcmb: z.number(),
  nEff: z.number(),
  ns: z.number(),
  sigma8: z.number(),
  includeRadiation: z.boolean(),
}) satisfies z.ZodType<CosmologyParameters>;

export const structureConfigSchema = z.object({
  gridSize: z.union([z.literal(16), z.literal(32), z.literal(64), z.literal(128)]),
  boxSize: z.number().min(10).max(2000),
  webThreshold: z.number().min(0.01).max(2),
  truncated: z.boolean(),
}) satisfies z.ZodType<StructureConfig>;

export const universeConfigSchema = z.object({
  name: z.string().min(1).max(80),
  seed: z.string().min(1).max(200),
  cosmology: cosmologyParamsSchema,
  structure: structureConfigSchema,
  /** Scale factor at which the simulation begins. */
  aStart: z.number().min(1e-9).max(1e-2),
});

export type UniverseConfig = z.infer<typeof universeConfigSchema>;

export function defaultUniverseConfig(seed = 'genesis'): UniverseConfig {
  return {
    name: 'New universe',
    seed,
    cosmology: { ...PLANCK_2018 },
    structure: { ...DEFAULT_STRUCTURE_CONFIG, gridSize: 64 },
    aStart: 1e-6,
  };
}

/** Preset initial conditions, each a real, physically interesting variant. */
export const UNIVERSE_PRESETS: Record<string, { label: string; description: string; cosmology: Partial<CosmologyParameters> }> = {
  planck: { label: 'Our universe (Planck 2018)', description: 'Best-fit flat ΛCDM from Planck 2018 + BAO.', cosmology: {} },
  einsteinDeSitter: {
    label: 'Einstein–de Sitter',
    description: 'Flat, matter only. The textbook model before dark energy was discovered.',
    cosmology: { omegaM: 1, omegaB: 0.05, flat: true },
  },
  closed: {
    label: 'Closed, recollapsing',
    description: 'Ω_m = 2, no dark energy: expansion halts and the universe ends in a Big Crunch.',
    cosmology: { omegaM: 2, omegaB: 0.08, omegaLambda: 0, flat: false },
  },
  open: {
    label: 'Open, low density',
    description: 'Ω_m = 0.1 with no dark energy: negative curvature, structure growth stalls early.',
    cosmology: { omegaM: 0.1, omegaB: 0.02, omegaLambda: 0, flat: false },
  },
  phantom: {
    label: 'Phantom dark energy',
    description: 'w = −1.5: dark energy density grows with time.',
    cosmology: { w: -1.5 },
  },
};
