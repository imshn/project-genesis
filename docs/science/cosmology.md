# Cosmology models

## Background expansion

Density parameters are defined at the reference epoch a = 1 (when the CMB temperature equals T₀).

First Friedmann equation, with τ = H₀t:

    (a′/a)² = E²(a) = Ω_r a⁻⁴ + Ω_m a⁻³ + Ω_k a⁻² + Ω_Λ a^{−3(1+w)}

Acceleration equation, integrated as the evolution equation:

    a″ = a · [ −½ (2Ω_r a⁻⁴ + Ω_m a⁻³ + (1+3w) Ω_Λ a^{−3(1+w)}) ]

The second-order form lets closed universes turn around and recollapse naturally. Its weakness is that an error in a′
behaves like spurious curvature whose relative weight grows ∝ a; we therefore integrate in short segments (≤ 5% change
in a) and project a′ back onto the constraint a′ = ±aE(a) after each, except near turnaround where E² → 0.

Radiation: Ω_γ h² = 2.469×10⁻⁵ (T₀/2.7255 K)⁴, Ω_r = Ω_γ (1 + 0.2271 N_eff).
Flat universes set Ω_Λ = 1 − Ω_m − Ω_r.

Start: a = 10⁻⁶ with the exact radiation+matter solution
τ(a) = (4a_eq²/3√Ω_r)[1 − (1 − y/2)√(1 + y)], y = a/a_eq (series expansion for y < 10⁻⁴).

### Epoch events

Detected as sign changes inside each integration segment, located with Brent's method on the integrated trajectory:

| Event | Condition | Kind |
| --- | --- | --- |
| Matter–radiation equality | Ω_m a⁻³ = Ω_r a⁻⁴ | established |
| Photon decoupling | T = 3000 K | approximation |
| Dark energy overtakes matter | Ω_m a⁻³ = Ω_Λ a^{−3(1+w)} | established |
| Acceleration begins | ä = 0 | established |
| Reference epoch | a = 1 | established |
| Turnaround | ȧ = 0 | established |
| Big Crunch | a returns to its starting value | approximation (physics beyond is unknown) |

## Linear growth

    D″ + 2(a′/a) D′ − (3/2) Ω_m a⁻³ D = 0

integrated alongside a(τ), starting from the Mészáros growing mode D ∝ 1 + 3a/(2a_eq). Normalised to D(1) = 1 for the
original parameters.

## Power spectrum

P(k) = A kⁿˢ T²(k) with the BBKS transfer function (Bardeen et al. 1986, eq. G3) and Sugiyama (1995) shape parameter
Γ = Ω_m h exp(−Ω_b(1 + √(2h)/Ω_m)); A fixed by σ(8 h⁻¹ Mpc) = σ₈ with a spherical top-hat window.

## Structure formation

Gaussian random field on an n³ periodic grid (white noise → FFT → scale by √(n³P(k)/V)), displacement
ψ(k) = ikδ(k)/k², deformation tensor T_ij(k) = k_i k_j δ(k)/k². Particles: x = q + D(a)ψ(q).
Truncated Zel'dovich approximation (Coles, Melott & Shandarin 1993): the field is smoothed with a Gaussian of radius R
where σ_G(R) = 1 at a = 1. Shell crossing where D λ₁ ≥ 1. Web class = number of D λᵢ above 0.3.

## Validation (automated tests)

| Test | Expected | Tolerance |
| --- | --- | --- |
| Einstein–de Sitter age | 2/(3H₀) | 10⁻¹⁰ |
| Flat ΛCDM t(a) vs closed form (2/3√Ω_Λ) asinh(√(Ω_Λ/Ω_m) a^{3/2}) | exact | 10⁻⁹ relative |
| Radiation era t = a²/(2H₀√Ω_r) | exact limit | 10⁻³ |
| Age with Planck 2018 parameters | 13.787 Gyr (Planck) | 13.74–13.84 Gyr |
| ODE reaches a = 1 at the analytic age (ΛCDM) | 1 | 10⁻⁸ |
| Growth ODE vs Heath (1977) integral | equal | 10⁻⁵ relative |
| EdS growth D = a | exact | 10⁻⁶ |
| Friedmann constraint after 140 ticks | 0 | < 10⁻⁶ |
| z of matter–radiation equality | 3387 ± 21 (Planck) | ±50 |
| Closed matter-only Big Crunch time πΩ_m/(H₀(Ω_m−1)^{3/2}) | exact | 10⁻³ Gyr |
| σ₈ recovered from the normalised spectrum | input | 10⁻⁵ |
| Grid variance of δ vs Σ P(k)/V | equal | ±10% (statistical) |
| Trace of deformation tensor = δ in every cell | exact | 10⁻⁴ |

## References

- Planck Collaboration (2020), A&A 641, A6.
- Fixsen (2009), ApJ 707, 916.
- Tiesinga et al. (2021), CODATA 2018, Rev. Mod. Phys. 93, 025010.
- Bardeen, Bond, Kaiser & Szalay (1986), ApJ 304, 15.
- Sugiyama (1995), ApJS 100, 281.
- Heath (1977), MNRAS 179, 351.
- Zel'dovich (1970), A&A 5, 84.
- Coles, Melott & Shandarin (1993), MNRAS 260, 765.
- Hahn, Porciani, Carollo & Dekel (2007), MNRAS 375, 489.
- Linder (2005), PRD 72, 043529.


## Particle-mesh N-body gravity

Equations (comoving x in mesh cells, p = a² dx/dt, time unit 1/H₀):

    dx/da = p / (a³ E(a)),   dp/da = −(3/2) Ω_m ∇φ̃ / (a² E(a)),   ∇²φ̃ = δ

- Mass assignment: cloud-in-cell onto mesh nodes at integer positions; particles start at cell centres, half a cell
  from the nodes. (Starting particles exactly on nodes makes the CIC response one-sided and slowed linear growth by ≈ 35%
  in our tests.)
- Poisson: FFT with the discrete-Laplacian Green's function −1/Σ4 sin²(k_i/2); force by central differences; CIC
  interpolation back to the particles.
- Time integration: kick–drift–kick leapfrog uniform in ln a (Δln a = 0.1); drift and kick factors ∫da/(a³E) and
  ∫da/(a²E) by Simpson's rule over each step, so the expansion history (including interventions) enters exactly.
- Initial conditions: Zel'dovich displacements of the unsmoothed field at a = 0.02, p = a² D f E ψ, with D and f from
  integrating the linear growth equation in ln a (Mészáros start in the radiation era).
- Validation (tests): the linear growth history matches the Heath integral to 10⁻⁴; a small plane wave on a 32³ mesh
  grows at 0.96–1.01 of the linear rate (the discrete operators weaken the force ≈ 1% at that wavelength); total
  momentum stays ≈ 0; runs are bit-for-bit reproducible; density contrast grows monotonically into the non-linear regime.
- Interventions: the run is repeated with a piecewise expansion history E(a) (original before the intervention, changed
  after). Closed universes stop the run before turnaround.
