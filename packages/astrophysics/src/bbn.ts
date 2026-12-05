import { quantity, type Citation, type Quantity } from '@genesis/core';

export const STEIGMAN_2007: Citation = {
  id: 'steigman2007',
  text: 'Steigman (2007), Primordial Nucleosynthesis in the Precision Cosmology Era, Annu. Rev. Nucl. Part. Sci. 57, 463 — fitting formulae eqs. for Y_P, D/H, ⁷Li/H',
  url: 'https://doi.org/10.1146/annurev.nucl.56.080805.140437',
};

export interface PrimordialAbundances {
  /** Baryon-to-photon ratio ×10¹⁰. */
  eta10: number;
  /** Helium-4 mass fraction Y_P. */
  heliumMassFraction: number;
  /** Hydrogen mass fraction X = 1 − Y_P (metals negligible). */
  hydrogenMassFraction: number;
  /** Deuterium number ratio D/H. */
  deuteriumToHydrogen: number;
  /** Lithium-7 number ratio ⁷Li/H. */
  lithium7ToHydrogen: number;
}

/**
 * Big Bang nucleosynthesis yields from the Steigman (2007) fits to full network codes:
 *   η₁₀ = 273.9 Ω_b h²,  S = √(1 + 7ΔN_ν/43)
 *   Y_P = 0.2485 + 0.0016[(η₁₀ − 6) + 100(S − 1)]
 *   10⁵ D/H = 2.6 (6/η_D)^1.6,     η_D = η₁₀ − 6(S − 1)
 *   10¹⁰ ⁷Li/H = 4.82 (η_Li/6)²,    η_Li = η₁₀ − 3(S − 1)
 * APPROXIMATION: fits are accurate to ≲ 0.2% (Y_P) and a few % (D, Li) for 4 ≲ η₁₀ ≲ 8;
 * outside that range they are extrapolations. Modern codes (PRIMAT, PArthENoPE) give
 * Y_P ≈ 0.247 for Planck Ω_b h², ≈ 0.6% below this fit.
 */
export function primordialAbundances(omegaBh2: number, nEff = 3.046): PrimordialAbundances {
  const eta10 = 273.9 * omegaBh2;
  const dN = nEff - 3.046;
  const S = Math.sqrt(Math.max(0, 1 + (7 * dN) / 43));
  const Y = 0.2485 + 0.0016 * (eta10 - 6 + 100 * (S - 1));
  const etaD = eta10 - 6 * (S - 1);
  const etaLi = eta10 - 3 * (S - 1);
  return {
    eta10,
    heliumMassFraction: Y,
    hydrogenMassFraction: 1 - Y,
    deuteriumToHydrogen: 2.6e-5 * Math.pow(6 / etaD, 1.6),
    lithium7ToHydrogen: 4.82e-10 * Math.pow(etaLi / 6, 2),
  };
}

export function bbnValidity(omegaBh2: number): boolean {
  const eta10 = 273.9 * omegaBh2;
  return eta10 >= 4 && eta10 <= 8;
}

export function primordialQuantities(p: PrimordialAbundances, valid: boolean): Record<string, Quantity> {
  const note = valid ? 'Steigman (2007) BBN fit' : 'Steigman (2007) fit EXTRAPOLATED outside 4 ≤ η₁₀ ≤ 8';
  const m = 'astrophysics.bbn';
  return {
    eta10: quantity(p.eta10, '×10⁻¹⁰', 'established', m, { note: 'η₁₀ = 273.9 Ω_b h²' }),
    heliumMassFraction: quantity(p.heliumMassFraction, '', 'approximation', m, { note }),
    deuteriumToHydrogen: quantity(p.deuteriumToHydrogen, '', 'approximation', m, { note }),
    lithium7ToHydrogen: quantity(p.lithium7ToHydrogen, '', 'approximation', m, {
      note: `${note}. Observed halo-star Li is ~3× lower (the cosmological lithium problem).`,
    }),
  };
}
