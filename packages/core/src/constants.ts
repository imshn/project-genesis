import type { Citation } from './provenance.ts';

/**
 * Physical constants in SI units.
 * Source: CODATA 2018 recommended values (Tiesinga et al. 2021, Rev. Mod. Phys. 93, 025010).
 * Values marked "exact" are exact by the 2019 SI definition.
 */
export const CODATA_2018: Citation = {
  id: 'codata2018',
  text: 'Tiesinga, Mohr, Newell & Taylor (2021), CODATA recommended values of the fundamental physical constants: 2018, Rev. Mod. Phys. 93, 025010',
  url: 'https://physics.nist.gov/cuu/Constants/',
};

export const C = 299792458; // speed of light, m/s (exact)
export const G = 6.6743e-11; // Newtonian gravitational constant, m³ kg⁻¹ s⁻², rel. unc. 2.2e-5
export const H_PLANCK = 6.62607015e-34; // J s (exact)
export const HBAR = H_PLANCK / (2 * Math.PI);
export const K_B = 1.380649e-23; // Boltzmann constant J/K (exact)
export const SIGMA_SB = 5.670374419e-8; // Stefan–Boltzmann W m⁻² K⁻⁴
export const M_PROTON = 1.67262192369e-27; // kg
export const M_ELECTRON = 9.1093837015e-31; // kg
export const N_A = 6.02214076e23; // Avogadro (exact)
/** Radiation constant a = 4σ/c, J m⁻³ K⁻⁴. */
export const A_RAD = (4 * SIGMA_SB) / C;

// Astronomical units (IAU 2012/2015 resolutions).
export const AU = 1.495978707e11; // m (exact, IAU 2012 B2)
export const PARSEC = (648000 / Math.PI) * AU; // m (IAU 2015 B2)
export const MPC = 1e6 * PARSEC;
export const JULIAN_YEAR = 365.25 * 86400; // s (exact)
export const GYR = 1e9 * JULIAN_YEAR;
export const M_SUN = 1.98840987e30; // kg, from GM☉ (IAU 2015 B3) / G
export const L_SUN = 3.828e26; // W, IAU 2015 B3 nominal
export const R_SUN = 6.957e8; // m, IAU 2015 B3 nominal
export const M_EARTH = 3.986004e14 / 6.6743e-11; // kg, from GM⊕ (IAU 2015 B3) / G ≈ 5.972e24
export const R_EARTH = 6.3781e6; // m, equatorial, IAU 2015 B3 nominal
export const M_JUPITER = 1.26686534e17 / 6.6743e-11; // kg, from GM_J (IAU 2015 B3) / G ≈ 1.898e27
export const R_JUPITER = 7.1492e7; // m, equatorial, IAU 2015 B3 nominal

/** Hubble constant in km/s/Mpc → s⁻¹. */
export const kmPerSecPerMpcToPerSecond = (h0: number): number => (h0 * 1000) / MPC;
