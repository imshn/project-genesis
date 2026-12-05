import type { Citation } from '@genesis/core';
import type { Planet, HostStar } from '@genesis/planetary';

/**
 * Origin-of-life hypotheses. Science does not know how life began or how likely it is, so this
 * module never computes a probability. It checks, for each hypothesis, whether the conditions that
 * hypothesis needs are present on the planet. Whether life then appears in a game universe is a
 * FICTIONAL mechanic, and the UI says so.
 */
export interface Hypothesis {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly citation: Citation;
  readonly conditions: readonly { label: string; met: boolean; detail: string }[];
}

export function prebioticHypotheses(planet: Planet, star: HostStar): Hypothesis[] {
  const T = planet.tSurface;
  const liquidWater = planet.atmosphere && T > 273.15 && T < 373.15;
  const rocky = planet.composition === 'rocky';
  const icy = planet.composition === 'icy' || planet.surface.iceCover > 0.5;
  const uv = star.teff > 3500; // UV-driven photochemistry needs a reasonably hot star (cyanosulfidic chemistry).
  const timeGyr = star.ageGyr;
  const oldEnough = timeGyr > 0.5; // Earth had life by ≈ 3.7–4.1 Gyr ago, i.e. within ≈ 0.5–0.8 Gyr.
  const subsurfaceOcean = icy && planet.massEarth > 0.01;
  return [
    {
      id: 'warm-little-pond',
      name: 'RNA world in warm ponds',
      summary:
        'Wet–dry cycles on exposed land concentrate nucleotides, which polymerise into RNA that can both store information and catalyse reactions.',
      citation: { id: 'pearce-2017', text: 'B. K. D. Pearce et al. (2017), Origin of the RNA world: the fate of nucleobases in warm little ponds, PNAS 114, 11327.', url: 'https://doi.org/10.1073/pnas.1710339114' },
      conditions: [
        { label: 'Liquid surface water', met: liquidWater, detail: `Surface ${T.toFixed(0)} K${planet.atmosphere ? '' : ', no atmosphere'}` },
        { label: 'Dry land for wet–dry cycles', met: rocky && planet.surface.oceanFraction < 0.95, detail: `Ocean cover ${(planet.surface.oceanFraction * 100).toFixed(0)}%` },
        { label: 'Ultraviolet light for photochemistry', met: uv, detail: `Star ${star.teff.toFixed(0)} K` },
        { label: 'Time (more than 0.5 Gyr)', met: oldEnough, detail: `System age ${timeGyr.toFixed(2)} Gyr` },
      ],
    },
    {
      id: 'hydrothermal',
      name: 'Metabolism first at hydrothermal vents',
      summary:
        'Alkaline vents create natural proton gradients across thin mineral walls, driving the reduction of CO₂ by H₂ before genes existed.',
      citation: { id: 'lane-martin-2012', text: 'N. Lane & W. F. Martin (2012), The origin of membrane bioenergetics, Cell 151, 1406.', url: 'https://doi.org/10.1016/j.cell.2012.11.050' },
      conditions: [
        { label: 'Liquid water (surface or subsurface)', met: liquidWater || subsurfaceOcean, detail: liquidWater ? 'Surface ocean' : subsurfaceOcean ? 'Possible ice-covered ocean' : 'None expected' },
        { label: 'Rock–water reactions (serpentinisation)', met: rocky || subsurfaceOcean, detail: rocky ? 'Rocky crust' : 'Rocky core under ice' },
        { label: 'Time (more than 0.5 Gyr)', met: oldEnough, detail: `System age ${timeGyr.toFixed(2)} Gyr` },
      ],
    },
    {
      id: 'eutectic-ice',
      name: 'Cold origins in ice',
      summary: 'Freezing concentrates solutes in liquid veins between ice crystals, where RNA replication has been shown to work at −7 to −20 °C.',
      citation: { id: 'attwater-2013', text: 'J. Attwater et al. (2013), In-ice evolution of RNA polymerase ribozyme activity, Nature Chemistry 5, 1011.', url: 'https://doi.org/10.1038/nchem.1781' },
      conditions: [
        { label: 'Temperatures between about 250 and 273 K', met: T > 240 && T < 275, detail: `Surface ${T.toFixed(0)} K` },
        { label: 'Water ice present', met: icy || planet.surface.iceCover > 0.1, detail: `Ice cover ${(planet.surface.iceCover * 100).toFixed(0)}%` },
        { label: 'Time (more than 0.5 Gyr)', met: oldEnough, detail: `System age ${timeGyr.toFixed(2)} Gyr` },
      ],
    },
  ];
}

/** True when at least one hypothesis has all its conditions met. */
export function lifePossible(hyps: readonly Hypothesis[]): boolean {
  return hyps.some((h) => h.conditions.every((c) => c.met));
}
