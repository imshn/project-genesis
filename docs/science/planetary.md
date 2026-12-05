# Planets (Milestone 3)

Planetary systems are generated when you visit a star (`@genesis/planetary`, `generateSystem`). The result is a
deterministic function of the universe seed, the galaxy and the star.

## Disk

- Minimum-mass solar nebula (Hayashi 1981): Σ_solid = 7.1 (r/AU)^-3/2 g cm⁻² (×4.2 beyond the snow line for ice),
  Σ_gas = 1700 (r/AU)^-3/2 g cm⁻², midplane T = 280 (r/AU)^-1/2 (L/L☉)^1/4 K.
- Disk mass factor: log-normal with σ_ln = 1 (≈ 0.43 dex, like observed disk masses), proportional to the stellar mass.
  Solids also scale with the star's metallicity Z/Z☉.
- Snow line at 170 K; inner edge at the dust sublimation radius (1500 K) or 0.05 AU (magnetospheric truncation),
  whichever is farther; outer edge 30 AU √(M/M☉).
- Gas disk lifetime: log-normal, median 3 Myr, σ_ln = 0.6 (Haisch, Lada & Lada 2001).

## Growth

1. Oligarchic growth (Kokubo & Ida 2002): protoplanets spaced by 10 Hill radii reach the isolation mass
   M_iso = (2π a² b Σ_s)^{3/2} / (3 M_star)^{1/2}. For the MMSN at 1 AU this is ≈ 0.07 M⊕ (tested).
2. Growth time (Ida & Lin 2004): τ ≈ 1.2×10⁵ yr η_d⁻¹ η_g^{-2/5} (a/AU)^{27/10} (M/M⊕)^{1/3} (M_star/M☉)^{-1/6}.
   Protoplanets that cannot finish in the time available keep M ∝ (t/τ)³.
3. Gas giants: a 10 M⊕ core that forms before the gas disperses accretes gas to a few times the thermal mass
   3h³M_star (h = H/r), then clears 5 Hill radii around it.
4. Giant impacts after the gas: neighbours closer than 30 mutual Hill radii merge (mass and angular-momentum-weighted
   semi-major axis), closest pair first. Leftovers below 0.01 M⊕ become debris belts.

Population checks (tests): Sun-like stars have rocky inner planets in > 80% of systems and gas giants in 3–60%
(our runs give ≈ 14%, close to the observed 10–20%); metal-rich stars form giants more often.

## Planet properties

- Radius: Chen & Kipping (2017) mean relation (R = 1.008 R⊕ at 1 M⊕; continuous at 2.04 M⊕ and 0.414 M_J).
- Equilibrium temperature with Bond albedo 0.3 (rocky, ice giant), 0.5 (icy), 0.34 (gas giant); surface temperature
  with a grey Eddington greenhouse T_s = T_eq (1 + 3τ/4)^{1/4}, τ = 1 when the planet keeps an atmosphere.
- Atmosphere retention: the cosmic shoreline of Zahnle & Catling (2017), I < 0.43 I⊕ (v_esc / 5 km s⁻¹)⁴. Earth and
  Venus keep atmospheres, Mercury and the Moon do not (tested).
- Habitable zone: Kopparapu et al. (2013) Table 3 coefficients; for the Sun 0.975–1.705 AU (conservative).
- Tidal locking: Gladman et al. (1996) with Q = 100, k₂ = 0.3, initial 12 h rotation.
- "Potentially habitable": rocky, 0.3–5 M⊕, keeps an atmosphere, inside the conservative habitable zone.

## Surfaces (fictional)

`@genesis/procedural` turns a planet's temperature, water and ice into a surface: seeded gradient noise (improved
Perlin noise with a seeded permutation), fractal Brownian motion for continents and ridged noise for mountains, a sea
level chosen to flood the planet's ocean fraction, polar ice from the surface temperature, and colour bands for giants.
The continents are invented; the colours follow the physics.
