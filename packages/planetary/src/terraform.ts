import { quantity, type Quantity } from '@genesis/core';
import {
  equilibriumTemperature,
  greenhouseSurfaceTemperature,
  insolation,
  kopparapuHabitableZone,
  retainsAtmosphere,
} from './physics.ts';
import { classifySurface, iceCoverAt, type HostStar, type Planet } from './system.ts';

/**
 * Terraforming: the player changes a few inputs of the planet model and the SAME physics
 * (energy balance, grey greenhouse, cosmic shoreline, Kopparapu runaway limit) recomputes the
 * world. The engineering itself (mirrors in orbit, comet steering, gas factories) is FICTIONAL:
 * nobody knows how to do it or how long it takes. The resulting climate is an APPROXIMATION.
 *
 * Ideas follow the planetary-engineering literature: McKay, Toon & Kasting (1991), Making Mars
 * habitable, Nature 352, 489; Pollack & Sagan (1993), Planetary engineering, in Resources of
 * Near-Earth Space; Zubrin & McKay (1997), orbital mirrors, JBIS 50, 383.
 */
export interface TerraformPlan {
  /** Extra infrared optical depth from greenhouse gases (CO₂, CH₄, fluorocarbons), 0–4. */
  readonly greenhouse: number;
  /** Change in Bond albedo: negative = dark dust or soot, positive = reflective aerosols; −0.25 to +0.3. */
  readonly albedoShift: number;
  /** Starlight multiplier from orbital mirrors (> 1) or a sunshade at L1 (< 1), 0.5–1.6. */
  readonly mirror: number;
  /** Water delivered by steering icy comets, as added ocean fraction, 0–0.8. */
  readonly water: number;
  /** Release volatiles to build an atmosphere on a world that has none. */
  readonly buildAtmosphere: boolean;
}

export const NO_TERRAFORM: TerraformPlan = { greenhouse: 0, albedoShift: 0, mirror: 1, water: 0, buildAtmosphere: false };

export const TERRAFORM_LIMITS = {
  greenhouse: [0, 4],
  albedoShift: [-0.25, 0.3],
  mirror: [0.5, 1.6],
  water: [0, 0.8],
} as const;

export interface TerraformWarning {
  readonly id: 'atmosphere-escapes' | 'runaway-greenhouse' | 'boils' | 'snowball' | 'no-surface';
  readonly text: string;
}

export interface TerraformResult {
  readonly planet: Planet;
  readonly warnings: readonly TerraformWarning[];
  /** Whether the new state would last without continual effort. */
  readonly stable: boolean;
  readonly quantities: Record<string, Quantity>;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function isTerraformed(plan: TerraformPlan): boolean {
  return plan.greenhouse !== 0 || plan.albedoShift !== 0 || plan.mirror !== 1 || plan.water !== 0 || plan.buildAtmosphere;
}

/** Baseline optical depth used by generation for worlds with an atmosphere (system.ts). */
const BASE_TAU = 1;
/** A freshly released, thin atmosphere starts with little infrared opacity. */
const NEW_ATMOSPHERE_TAU = 0.3;

export function terraformPlanet(base: Planet, star: HostStar, plan: TerraformPlan): TerraformResult {
  const giant = base.composition === 'gas-giant' || base.composition === 'ice-giant';
  const warnings: TerraformWarning[] = [];
  if (giant) {
    warnings.push({ id: 'no-surface', text: 'Giant planets have no surface to terraform.' });
    return { planet: base, warnings, stable: true, quantities: {} };
  }
  const g = clamp(plan.greenhouse, ...TERRAFORM_LIMITS.greenhouse);
  const mirror = clamp(plan.mirror, ...TERRAFORM_LIMITS.mirror);
  const albedo = clamp(base.albedo + clamp(plan.albedoShift, ...TERRAFORM_LIMITS.albedoShift), 0.05, 0.85);
  const L = star.luminositySun * mirror;
  const S = insolation(L, base.aAU);
  const tEq = equilibriumTemperature(L, base.aAU, albedo);
  const atmosphere = base.atmosphere || plan.buildAtmosphere;
  const tau = atmosphere ? (base.atmosphere ? BASE_TAU : NEW_ATMOSPHERE_TAU) + g : 0;
  const tSurface = atmosphere ? greenhouseSurfaceTemperature(tEq, tau) : tEq;
  const liquid = atmosphere && tSurface > 273.15 && tSurface < 373.15;
  const water = clamp(plan.water, ...TERRAFORM_LIMITS.water);
  const oceanFraction = clamp(base.surface.oceanFraction + (liquid ? water : 0), 0, 0.97);
  // Delivered water that cannot stay liquid freezes onto the surface as ice.
  const iceCover = clamp(iceCoverAt(tSurface) + (!liquid && tSurface < 273.15 ? water * 0.8 : 0), 0, 1);
  const kind = classifySurface(base.composition, tSurface, atmosphere, liquid);

  const retained = retainsAtmosphere(S, base.vEscape);
  if (atmosphere && !retained)
    warnings.push({ id: 'atmosphere-escapes', text: `At ${S.toFixed(2)} × Earth's starlight and an escape velocity of ${base.vEscape.toFixed(1)} km/s this world sits above the cosmic shoreline: the air would leak to space and must be resupplied.` });
  const hz = kopparapuHabitableZone(L, star.teff);
  if (S > L / hz.inner ** 2 && oceanFraction > 0 && atmosphere)
    warnings.push({ id: 'runaway-greenhouse', text: 'More starlight than the runaway-greenhouse limit (Kopparapu et al. 2013): oceans would evaporate and their hydrogen escape over time.' });
  if (tSurface >= 373.15 && atmosphere) warnings.push({ id: 'boils', text: `At ${tSurface.toFixed(0)} K water boils at 1 atm.` });
  if (tSurface < 230) warnings.push({ id: 'snowball', text: `At ${tSurface.toFixed(0)} K the surface freezes over completely.` });

  const planet: Planet = {
    ...base,
    insolation: S,
    albedo,
    tEq,
    tSurface,
    atmosphere,
    inHabitableZone: base.aAU >= hz.inner && base.aAU <= hz.outer,
    potentiallyHabitable: liquid && base.composition === 'rocky' && base.massEarth >= 0.3 && base.massEarth <= 5,
    surface: { ...base.surface, kind, oceanFraction, iceCover },
  };
  const M = 'planetary.terraform';
  return {
    planet,
    warnings,
    stable: !warnings.some((w) => w.id === 'atmosphere-escapes' || w.id === 'runaway-greenhouse'),
    quantities: {
      surfaceTemperature: quantity(tSurface, 'K', 'approximation', 'planetary.grey-greenhouse', { note: `Grey greenhouse with infrared optical depth τ = ${tau.toFixed(2)}.` }),
      insolation: quantity(S, 'S⊕', 'established', 'planetary.inverse-square', { note: mirror === 1 ? 'Unchanged.' : `Starlight × ${mirror.toFixed(2)} from orbital mirrors or a sunshade (fictional engineering).` }),
      albedo: quantity(albedo, '', 'approximation', M, { note: 'Bond albedo after dust or aerosols.' }),
      ocean: quantity(oceanFraction * 100, '%', 'fictional', M, { note: 'Comet-delivered water stays liquid only between 273 and 373 K.' }),
    },
  };
}
