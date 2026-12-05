# Astrophysics (Milestone 2)

Every quantity below is tagged in the UI with its model kind. This page lists the models, their sources, and how the
tests check them.

## Big Bang nucleosynthesis

Fits from Steigman (2007, Annu. Rev. Nucl. Part. Sci. 57, 463), with η₁₀ = 273.9 Ω_b h² and the speed-up factor
S = [1 + 7(N_eff − 3)/43]^½:

- Y_p = 0.2485 + 0.0016 [(η₁₀ − 6) + 100 (S − 1)]
- D/H = 2.6×10⁻⁵ (6 / η_D)^1.6, η_D = η₁₀ − 6 (S − 1)
- ⁷Li/H = 4.82×10⁻¹⁰ (η_Li / 6)², η_Li = η₁₀ − 3 (S − 1)

The fits are valid for 4 ≤ η₁₀ ≤ 8; outside that range the values are flagged as extrapolated. Test: Planck Ω_b h²
gives Y_p ≈ 0.247 and D/H ≈ 2.5×10⁻⁵, consistent with observations; the predicted ⁷Li is ≈ 3× the observed value
(the cosmological lithium problem), which the UI says.

## Halos and galaxies

- Collapse: a grid cell collapses when its linearly extrapolated overdensity D(a)·δ reaches δ_c = 1.686 (spherical
  collapse in an Einstein–de Sitter background; the weak Ω_m dependence is ignored).
- Groups of face-connected collapsed cells (periodic) form one halo of mass N_cells × ρ̄_m V_cell. A halo is identified
  by its density peak, which keeps its identity as the halo grows.
- When a galaxy's peak stops being a peak because a neighbouring halo has swallowed it, it is recorded as a merger.
- Formation time: the peak cell crossed δ_c when D = δ_c/δ_peak. The time is interpolated in ln D within the step.
  Because the engine sub-steps so that ln D grows by at most 5% per step (`GalaxySubsystem.maxStep`), playing and
  scrubbing give the same galaxies and formation times to within a few percent (tested).
- Stellar mass: Moster, Naab & White (2013) abundance matching, m*/M = 2N [(M/M₁)^−β + (M/M₁)^γ]^−1 with
  M₁₀ = 11.59, M₁₁ = 1.195, N₁₀ = 0.0351, N₁₁ = −0.0247, β₁₀ = 1.376, β₁₁ = −0.826, γ₁₀ = 0.608, γ₁₁ = 0.329, each
  evolving as X₁₀ + X₁₁ (1 − a). Test: peak efficiency ≈ 3% near M ≈ 10¹² M☉.
- Metallicity: closed box, Z = p ln(1/μ) with yield p = 0.02 and gas fraction μ = 1 − m*/(f_b M).

## Stars

- IMF: Kroupa (2001), slopes 0.3 / 1.3 / 2.3 with breaks at 0.08 and 0.5 M☉. Tests: mean mass ≈ 0.38 M☉ over
  0.01–150 M☉; ≈ 1 core-collapse supernova per 100 M☉ formed; the sampler reproduces the analytic mass fractions.
- Main sequence: Eker et al. (2018, MNRAS 479, 5491) six-piece mass–luminosity relation, the quadratic mass–radius
  relation for M ≤ 1.5 M☉ and the mass–temperature relation above. Tests: the Sun within the relations' scatter; binned
  means of their Table 6 within ≈ 25%.
- Lifetimes: t_MS ≈ 10 Gyr (M/M☉)(L/L☉)⁻¹, floored at 3 Myr.
- Later stages (approximation): red giant, core-helium burning, AGB (M < 8 M☉) or red supergiant (M ≥ 8 M☉) with fixed
  fractions of the main-sequence lifetime. Remnants: white dwarfs with Kalirai et al. (2008) initial–final masses,
  neutron stars from 8 M☉, black holes from 25 M☉. Brown dwarfs below 0.075 M☉.

## What is not modelled yet

Gas cooling, feedback, galaxy morphology, star-formation histories other than constant, binary evolution, Type Ia
supernovae, detailed nucleosynthetic yields (arriving with the chemistry milestone), and halos smaller than one grid cell.
