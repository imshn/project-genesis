# The Big Bang sequence (first 380 000 years)

Code: `packages/cosmology/src/early-universe.ts` (physics), `apps/genesis-web/src/render/BigBangRenderer.ts` and
`components/BigBangView.tsx` (picture). It plays when a universe is created (Settings can turn that off) and from the
"Big Bang" button. Every number uses the player's own cosmological parameters.

## What is known, what is assumed, what is unknown

| Stage | Status in the game | Why |
|---|---|---|
| Before 5.4 × 10⁻⁴⁴ s (Planck time) | unknown physics | No quantum theory of gravity. No singularity is drawn: the "single point of infinite density" is what classical equations give if trusted past where they fail. |
| Inflation | theory, energy assumed | Supported by flatness, the horizon problem and the CMB fluctuation spectrum. Energy scale unmeasured; BICEP/Keck 2021 (r < 0.036) gives V¼ ≲ 1.6 × 10¹⁶ GeV. We assume V¼ = 10¹⁶ GeV and instant reheating. |
| Reheating, baryogenesis | assumed / unknown | Mechanisms not identified. The matter excess (about 1 in 1.6 billion) is observed, its cause is not. |
| From the electroweak scale (10⁻¹¹ s) on | tested physics | Standard Model, colliders, element abundances, CMB. |

## The "tiny dense" seed

With V¼ = 10¹⁶ GeV the Hubble rate in inflation is H = √(V/3M̄p²) ≈ 3.6 × 10³⁷ s⁻¹. The game takes the patch that
became our observable universe to start as one Hubble patch, radius c/H ≈ 8 × 10⁻³⁰ m (about 10¹⁴ times smaller than
a proton), holding about 6 g of vacuum energy at 2.3 × 10⁸⁴ kg/m³. The number of e-folds then follows from today's
observable radius (≈ 46 billion light-years for Planck 2018): N ≈ 62, lasting about 2 × 10⁻³⁶ s. Vacuum energy keeps
a constant density while space grows, so the total energy grows; it becomes hot particles at reheating, T ≈ 5 × 10²⁸ K.

## After inflation

- Time–temperature: t = 2.42 g*^{-1/2} (T/MeV)^{-2} s with the Standard Model g*(T) (Kolb & Turner 1990), blended
  into the full Friedmann solution below 10⁹ K.
- Size of our patch: R = χ₀ · a(T), with a = (3.91/g*s)^{1/3} T₀/T (entropy conservation). Checks: ~10 light-years at
  1 s, ~300 light-years after nucleosynthesis, ~42 million light-years at last scattering (unit test).
- Neutrons: equilibrium n/p = e^{−1.293 MeV/kT} until weak freeze-out (~0.8 MeV), then free decay (τ = 878.4 s) until
  nucleosynthesis at about 200 s. The freeze-out value is set so the result matches the Steigman (2007) helium yield
  Y_P for the player's Ω_b h² (approximation to a full network code).
- Last scattering: z* from Hu & Sugiyama (1996); ≈ 1092 and ≈ 370 000 years for Planck 2018.

## What the picture exaggerates

- Above 40 000 K the light was ultraviolet, X-rays or gamma rays, so a false-colour ramp is used (labelled on screen).
- Density ripples are one part in 100 000; they are drawn hugely stronger. Their tilt follows the player's n_s.
- Particles are a close-up, not to scale; 6 of 40 quark triplets survive annihilation instead of 1 in 1.6 billion.

Sources: Wikipedia "Chronology of the universe" summary table; E. Siegel, "Space wasn't infinitely small when the hot
Big Bang began"; BICEP/Keck PRL 127, 151301 (2021); Planck 2018 X (inflation); Hu & Sugiyama ApJ 471, 542 (1996);
PDG 2024.
