import type { Citation } from '@genesis/core';

export const KIANG_2007: Citation = {
  id: 'kiang-2007',
  text: 'N. Y. Kiang et al. (2007), Spectral signatures of photosynthesis. II. Coevolution with other stars and the atmosphere on extrasolar worlds, Astrobiology 7, 252.',
  url: 'https://doi.org/10.1089/ast.2006.0108',
};

/**
 * Likely colour of land plants under a star of effective temperature `teff`, after Kiang et al. (2007):
 * pigments tune to where the surface photon flux peaks. Under F stars (more blue) plants may absorb
 * blue and look yellow-orange; under the Sun they reflect green; under K stars the peak moves red and
 * foliage may look red-brown; under M dwarfs photons are scarce and plants likely absorb across the
 * visible and look dark, near black. HYPOTHESIS, not observation: no alien plant has been seen.
 * Returns linear RGB in 0..1.
 */
export function vegetationColor(teff: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [2600, [0.05, 0.04, 0.06]],
    [3500, [0.14, 0.07, 0.13]],
    [4500, [0.5, 0.2, 0.12]],
    [5200, [0.32, 0.38, 0.12]],
    [5800, [0.16, 0.4, 0.15]],
    [6600, [0.62, 0.5, 0.14]],
    [7500, [0.75, 0.42, 0.12]],
  ];
  if (teff <= stops[0][0]) return [...stops[0][1]];
  for (let i = 1; i < stops.length; i++) {
    if (teff <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
      const u = (teff - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * u, c0[1] + (c1[1] - c0[1]) * u, c0[2] + (c1[2] - c0[2]) * u];
    }
  }
  return [...stops[stops.length - 1][1]];
}

/** Plain-words description of the predicted plant colour. */
export function vegetationDescription(teff: number): string {
  if (teff < 3900) return 'dark, almost black foliage that soaks up every scarce photon';
  if (teff < 5000) return 'red-brown foliage tuned to the red-shifted light';
  if (teff < 6200) return 'green foliage, like Earth’s';
  return 'golden-orange foliage that absorbs the abundant blue light';
}
