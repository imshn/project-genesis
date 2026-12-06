import type { EcosystemOptions, EcosystemSave } from '@genesis/biology';

/** What is stored per world: the options it was started with, and its full state. */
export interface BiosphereRecord {
  options: EcosystemOptions;
  data: EcosystemSave;
  savedAt: number;
}

export const biosphereKey = (world: string) => `biosphere:${world}`;
