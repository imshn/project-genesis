import type { Citation } from '@genesis/core';

export const ABUNDANCE_SOURCES: Record<string, Citation> = {
  asplund: {
    id: 'asplund-2009',
    text: 'M. Asplund, N. Grevesse, A. J. Sauval & P. Scott (2009), The Chemical Composition of the Sun, ARA&A 47, 481 (photospheric values, Table 1).',
    url: 'https://doi.org/10.1146/annurev.astro.46.060407.145222',
  },
  crust: {
    id: 'crc-crust-abundance',
    text: 'CRC Handbook of Chemistry and Physics, "Abundance of Elements in the Earth\'s Crust and in the Sea" (crustal mass fractions).',
  },
};

/** Solar photospheric abundances, log ε = log10(N_X/N_H) + 12 (Asplund et al. 2009). MEASURED. */
export const SOLAR_LOG_EPSILON: Readonly<Record<string, number>> = {
  H: 12, He: 10.93, C: 8.43, N: 7.83, O: 8.69, Ne: 7.93, Na: 6.24, Mg: 7.6, Al: 6.45, Si: 7.51, P: 5.41, S: 7.12,
  Cl: 5.5, Ar: 6.4, K: 5.03, Ca: 6.34, Ti: 4.95, Cr: 5.64, Mn: 5.43, Fe: 7.5, Ni: 6.22,
};

/** Earth's continental crust, mass fraction (CRC Handbook). MEASURED. */
export const EARTH_CRUST_MASS_FRACTION: Readonly<Record<string, number>> = {
  O: 0.461, Si: 0.282, Al: 0.0823, Fe: 0.0563, Ca: 0.0415, Na: 0.0236, Mg: 0.0233, K: 0.0209, Ti: 0.00565,
  H: 0.0014, P: 0.00105, Mn: 0.00095, F: 0.000585, Ba: 0.000425, Sr: 0.00037, S: 0.00035, C: 0.0002,
};
