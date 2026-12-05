/**
 * Scientific provenance. Every number the simulation shows the player is wrapped in a
 * `Quantity` that states *how* it was obtained, so approximations are never presented as
 * exact results and placeholders are never presented as science.
 */

export const MODEL_KINDS = ['established', 'approximation', 'statistical', 'fictional', 'placeholder', 'measured'] as const;
export type ModelKind = (typeof MODEL_KINDS)[number];

export const MODEL_KIND_DESCRIPTIONS: Record<ModelKind, string> = {
  established: 'Established scientific model evaluated numerically (e.g. Friedmann equations).',
  approximation: 'Simplified or fitted model with known limits of validity.',
  statistical: 'Statistical model: describes populations or distributions, not individual objects.',
  fictional: 'Fictional or experimental mechanic. Not a scientific claim.',
  placeholder: 'Placeholder value. Not yet backed by a simulation.',
  measured: 'Observational/reference data from a cited source.',
};

export interface Quantity {
  readonly value: number;
  /** SI or conventional astronomical unit symbol, e.g. "km/s/Mpc", "Gyr", "K". */
  readonly unit: string;
  readonly kind: ModelKind;
  /** Identifier of the model/function that produced the value, e.g. "cosmology.friedmann.hubble". */
  readonly model: string;
  /** Optional 1σ absolute uncertainty (numerical or physical). */
  readonly uncertainty?: number;
  /** Short note on validity limits. */
  readonly note?: string;
}

export function quantity(value: number, unit: string, kind: ModelKind, model: string, extra: Partial<Pick<Quantity, 'uncertainty' | 'note'>> = {}): Quantity {
  return { value, unit, kind, model, ...extra };
}

/** Bibliographic reference for data and models. */
export interface Citation {
  readonly id: string;
  readonly text: string;
  readonly url?: string;
}
