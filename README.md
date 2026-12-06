# Project Genesis

A scientifically grounded, procedurally generated universe simulator and 3D exploration game for the browser.
You set the initial conditions of a universe, watch it expand and form structure, intervene in its laws, and (in later
milestones) descend to the surface of planets it produces.

> **Status: Milestone 1 of 6.** Foundation, simulation engine, mathematics library, cosmology and the cosmic-mode
> shell work end to end. Astrophysics, planets, chemistry, adventure mode and biology are the next milestones
> (see [Roadmap](#roadmap)).

Every number shown in the interface is computed by an implemented model and carries a provenance badge:
**established**, **approximation**, **statistical**, **measured**, **fictional** (player interventions) or **placeholder**.
Approximations are never shown as exact results.

---

## Quick start

Requirements: Node.js ≥ 22, pnpm 10.

```bash
pnpm install
pnpm dev            # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the web app with hot reload |
| `pnpm test` | All unit and integration tests (Vitest, every package) |
| `pnpm typecheck` | Strict TypeScript check of every package and the app |
| `pnpm build` | Typecheck packages and build the production bundle |
| `pnpm test:e2e` | Playwright end-to-end tests (builds and serves the app). Set `PW_CHROME_PATH=/path/to/chrome` to use an installed Chrome |
| `pnpm bench` | Performance benchmarks for the simulation core |

## Architecture

```
project-genesis/
  apps/
    genesis-web/        React + Vite UI, Babylon.js renderer, simulation Web Worker
  packages/
    mathematics/        Linear algebra, quaternions, eigen, calculus, ODE solvers, FFT, RNG, statistics
    core/               Shared data models: entity ids, Quantity + provenance, CODATA constants, units, errors
    simulation/         Deterministic engine: clocks, scheduler, events, history, entities, checkpoints, diagnostics
    cosmology/          Friedmann background, linear growth, power spectrum, Zel'dovich structure formation
    storage/            Versioned save format (Zod), migrations, IndexedDB and memory stores
    universe/           Composes subsystems into one shared Universe used by every mode and renderer
  docs/
    architecture/       Engine design, threading, rendering integration, save format
    science/            Equations, parameters, citations, validation results
    algorithms/         Numerical methods and their error behaviour
  scripts/bench.ts      Benchmarks
```

Packages planned for later milestones (`astrophysics`, `planetary`, `chemistry`, `biology`, `evolution`, `procedural`,
`physics`, `rendering`, `assets`, `genesis-api`, the `simulations/*` labs) are added when they have real content, so the
repository never contains empty shells.

**Data flow.** One `Universe` (in `@genesis/universe`) owns one `SimulationEngine`. Subsystems (cosmology, structure, and
later stars, planets, chemistry, life) register on it, share its clocks, RNG streams, entity registry and event history.
The engine runs inside a Web Worker. The UI thread never simulates: it receives plain `UniverseView` snapshots and
renders them. Babylon.js renders worlds; Three.js will render laboratory views (molecules, cells) from the same views,
so no renderer ever keeps its own copy of the world. See [docs/architecture/overview.md](docs/architecture/overview.md).

**Determinism.** Same seed + same parameters + same command log ⇒ bit-identical state at every tick. Each subsystem gets
its own named RNG stream (xoshiro128**), so adding randomness to one subsystem never perturbs another. Wall-clock time
never enters the simulation.

**Time.** Clocks run in linear or logarithmic mode (a log tick multiplies cosmic time by a constant factor, so the first
year and the tenth billion years are both explorable). Backward scrubbing restores the latest checkpoint and
re-simulates forward deterministically; the event journal is rewound with it.

**Saves.** Versioned JSON validated with Zod on write and on read (`formatVersion` 1), with a migration registry for
future formats. Stored in IndexedDB.

## Simulation models (Milestone 1)

| Model | Kind | Notes |
| --- | --- | --- |
| Friedmann equations with radiation, matter, curvature, dark energy (constant w) | established | Integrated with adaptive Dormand–Prince RK5(4) and Friedmann-constraint projection |
| Radiation temperature T = T₀/a | established | Adiabatic blackbody cooling |
| Photon decoupling at T = 3000 K | approximation | Saha/Peebles recombination not yet implemented |
| Linear growth factor D(a) | approximation | Sub-horizon, pressureless linear theory; Mészáros initial conditions |
| Linear power spectrum | approximation | BBKS transfer function with Sugiyama shape parameter; no baryon acoustic oscillations |
| Structure formation | approximation | Particle-mesh N-body gravity (CIC mesh, FFT Poisson solver, KDK leapfrog in ln a) from Zel'dovich initial conditions at z = 49, for grids up to 64³; the truncated Zel'dovich approximation for 128³ |
| Cosmic-web classification | approximation | Count of deformation eigenvalues above a threshold (Zel'dovich analogue of the T-web) |
| Interventions (change Ω_Λ or w mid-history) | fictional | Curvature re-derived so the Friedmann constraint still holds |

## Simulation models (Milestone 2: stars and galaxies)

| Model | Kind | Notes |
| --- | --- | --- |
| Primordial abundances Y_p, D/H, ⁷Li/H | approximation | Steigman (2007) fits in η₁₀ and N_eff; flagged when extrapolated outside 4 ≤ η₁₀ ≤ 8 |
| Halo finding | approximation | Grid cells with D·δ ≥ 1.686 (spherical collapse), periodic face-connected groups; identity = density peak |
| Halo formation time | approximation | Time at which the peak cell reached δ_c, interpolated in ln D; independent of play vs scrub |
| Stellar mass of a galaxy | statistical | Moster et al. (2013) stellar-to-halo mass relation with redshift evolution |
| Metallicity | statistical | Andrews & Martini (2013) mass–metallicity relation, approximate 0.15 dex/z decline; Z☉ = 0.0134 |
| Initial mass function | statistical | Kroupa (2001) broken power law, 0.08–150 M☉ |
| Main-sequence L, R, T_eff | statistical | Eker et al. (2018) empirical relations for detached binaries |
| Main-sequence lifetime | approximation | t ≈ 10 Gyr (M/M☉)/(L/L☉), floored at 3 Myr |
| Post-main-sequence stages and remnants | approximation | Giant, core-helium, AGB, supergiant phases with fixed lifetime fractions; Kalirai (2008) white-dwarf masses; NS ≥ 8 M☉, BH ≥ 25 M☉ |
| Supernova counts | statistical | Number of stars above 8 M☉ per solar mass formed (Kroupa IMF) |

## Simulation models (Milestone 3: planets)

| Model | Kind | Notes |
| --- | --- | --- |
| Protoplanetary disk | approximation | Minimum-mass solar nebula profiles (Hayashi 1981) scaled by a log-normal disk mass ∝ M* and metallicity; log-normal lifetime, median 3 Myr |
| Snow line, inner edge | approximation | T = 280 K (r/AU)^-1/2 (L/L☉)^1/4; snow line at 170 K; inner edge at 1500 K or 0.05 AU |
| Planet growth | approximation | Oligarchic isolation masses (Kokubo & Ida 2002) on the Ida & Lin (2004) timescale; 10 M⊕ cores that form before the gas disperses become gas giants; giant impacts merge neighbours closer than 30 mutual Hill radii |
| Radius from mass | statistical | Chen & Kipping (2017) mean mass–radius relation |
| Orbits | established | Kepler's laws; eccentricities and inclinations Rayleigh-distributed (statistical) |
| Temperatures | approximation | Energy balance with assumed albedo; grey-atmosphere greenhouse with τ = 1 when an atmosphere is kept |
| Atmosphere retention | approximation | "Cosmic shoreline" I ∝ v_esc⁴ (Zahnle & Catling 2017), calibrated on Mars |
| Habitable zone | approximation | Kopparapu et al. (2013) fits, runaway to maximum greenhouse (conservative) and recent Venus to early Mars (optimistic) |
| Tidal locking | approximation | Gladman et al. (1996) despinning time with Q = 100, k₂ = 0.3 |
| Planet surfaces | fictional | Seeded noise terrain coloured by the computed temperature, water and ice |

Planetary systems are generated on demand when you visit a star, deterministically from the universe seed, the
galaxy and the star. Not modelled yet: migration (no hot Jupiters), moons, resonances, long-term orbital evolution.
Details: [docs/science/planetary.md](docs/science/planetary.md).

Individual stars are generated on demand from a galaxy's seed: the HR diagram is a statistical sample of the galaxy's
population, not a catalogue. Details and validation: [docs/science/astrophysics.md](docs/science/astrophysics.md).

Validation against analytic solutions and published values is part of the test suite; results are listed in
[docs/science/cosmology.md](docs/science/cosmology.md).

## Chemistry (Milestone 4)

| Model | Kind | Notes |
| --- | --- | --- |
| Element properties (all 118) | measured | PubChem periodic-table dataset (NIST, IUPAC CIAAW, CRC values); covalent radii from Pyykkö & Atsumi (2009). Missing values show "no data" |
| Table layout, valence electrons | established | Derived from Z (IUPAC 18-column layout, Lu/Lr in group 3) |
| Formulas, molar mass | established | Nested groups, hydrates, ionic charges; standard atomic weights |
| Equation balancing | established | Exact integer null space of the conservation matrix (elements and charge) |
| Reaction ΔH, ΔS, ΔG, K | established at 298 K, approximation elsewhere | Hess's law on CODATA Key Values / CRC formation data; ΔH, ΔS held constant away from 298 K |
| Gas equilibrium | established | Ideal gases at fixed T and P, extent solved by bisection |
| Kinetics | established | Mass-action ODEs (RK4) with Arrhenius rate constants |
| Molecular shapes | approximation | VSEPR domain repulsion with Lewis lone pairs; bond lengths from covalent radii (within ≈ 3 pm for C, N, O) |

Open the lab from the start screen or the cosmic view. Raw data and the generator script live in
`packages/chemistry/data` and `packages/chemistry/scripts`. Details: [docs/science/chemistry.md](docs/science/chemistry.md).

## Adventure mode (Milestone 5)

Land on any rocky or icy planet from the system view and explore a 512 m × 512 m patch in a third-person robotic rover. Gravity, hop height,
temperature, the star's size in the sky and which volatiles are frozen, liquid or gaseous all come from the planet
model; terrain shape is procedural (labelled fictional) and sample compositions are statistical. Physics is Rapier
(heightfield + kinematic character controller) with the planet's own surface gravity. Collected samples and landings go
into a notebook backed by an IndexedDB discovery database. Details: [docs/science/adventure.md](docs/science/adventure.md).

## Biology and evolution (Milestone 6)

For any rocky or icy planet the life screen checks the conditions three origin-of-life hypotheses need (warm ponds,
hydrothermal vents, ice) without inventing a probability. Seeding life is a labelled fictional action; after that an
agent-based ecosystem runs in a Web Worker: organisms carry seven mutating genes, pay metabolic costs from Kleiber's
law and the metabolic theory of ecology, photosynthesise or hunt, and reproduce. Adaptation, predators and new species
emerge; a family tree and population chart track them. Details: [docs/science/biology.md](docs/science/biology.md).

## Find-life campaign (Milestone 7)

A goal on top of the sandbox. Eleven objectives in six chapters take the player from visiting a first star to seeding
life that evolves predators and finding life-starting conditions in a second star system. A tracker at the top of every
screen shows the current objective; the mission log lists objectives with hints, eight theory pages (habitable zone,
surface gravity, phases of water, element origins, origin-of-life hypotheses, metabolic scaling, speciation,
predator-prey cycles, each with citations) that unlock when the player observes the effect they explain, and a score
breakdown. The campaign never computes physics: it reads facts the planet, adventure and biology models already
produced, and its points are labelled as a fictional game score. Progress is a log of player events per universe seed,
stored in IndexedDB (`@genesis/campaign`). Details: [docs/science/campaign.md](docs/science/campaign.md).

## Scientific assumptions

- Homogeneous, isotropic FLRW background; general relativity; constant dark-energy equation of state.
- Neutrinos are massless (Planck's 0.06 eV is neglected; age differs by ≈ 0.02%).
- Initial fluctuations are Gaussian and adiabatic with a power-law primordial spectrum.
- The simulation starts at a = 10⁻⁶ (≈ 80 years after the Big Bang). Inflation and baryogenesis are not simulated;
  nucleosynthesis yields come from published fits rather than a reaction network.
- Default parameters: Planck 2018 TT,TE,EE+lowE+lensing+BAO best fit; T₀ from Fixsen (2009); constants CODATA 2018.

## Known limitations

- The N-body solver resolves gravity down to about two mesh cells (8 h⁻¹ Mpc at 64³ in 256 h⁻¹ Mpc), so halos are
  group/cluster sized and their interiors are not resolved. It runs once per universe (≈ 5–8 s at 64³, with a progress
  bar) and again after an intervention changes the expansion. Snapshots are stored and interpolated, so scrubbing is free.
- Halo finding still uses the linear-theory collapse criterion; the N-body run places galaxies and draws the particles.
- 128³ universes use the truncated Zel'dovich approximation (particles stream through each other after shell crossing).
- 128³ particles need a discrete GPU. The GPU evaluates particle positions each frame; the CPU classification that feeds
  the statistics is recomputed each tick.
- Only halos of at least one grid cell are resolved (≈ 10¹³ M☉ at 64³ in 256 h⁻¹ Mpc), so the first galaxies appear
  later than the real first stars (z ≈ 20–30). Smaller boxes resolve smaller halos.
- Galaxies have no morphology, gas dynamics, feedback or star-formation history beyond a constant rate since formation.
- Stellar evolution uses fitted relations, not evolutionary tracks; binary evolution and Type Ia supernovae are absent.
- Planet formation is semi-analytic: no migration, moons or long-term dynamics, and star metallicity is the host
  galaxy's current value.
- WebGPU is used when available; the custom particle shader ships in both WGSL and GLSL. The end-to-end tests run on WebGL
  (headless Chrome).

## Performance

Measured with `pnpm bench` (Node 22, 4 vCPU container):

| Benchmark | Median |
| --- | --- |
| 3-D complex FFT 64³ | ≈ 29 ms |
| Zel'dovich field 32³ / 64³ | ≈ 58 ms / ≈ 520 ms (once per universe, in the worker) |
| Big Bang → 13.8 Gyr in 750 logarithmic ticks | ≈ 10 ms total |
| Single scrub jump Big Bang → 13.8 Gyr, cosmology only | ≈ 6 ms |
| Particle-mesh N-body 64³, z = 49 → a = 2 (47 steps) | ≈ 6–7 s (once per universe, in the worker) |
| Scrub Big Bang → 13.8 Gyr with galaxies, 64³ (sub-stepped, ≈ 970 galaxies) | ≈ 175 ms |

Rendering uses one instanced billboard per particle with positions computed on the GPU, so no per-frame uploads.
Resolution scaling drops automatically below 30 fps. The Babylon.js bundle is tree-shaken with deep imports
(≈ 1.8 MB minified, 460 KB gzip).

## Roadmap

1. **Foundation and cosmology** (done): engine, mathematics, cosmology, saves, cosmic-mode shell.
2. **Astrophysics** (done): nucleosynthesis, halos and galaxies in the cosmic web, stellar populations from an IMF,
   stellar life stages, supernovae, click-to-inspect galaxies with an HR diagram.
3. **Planets** (done): protoplanetary disks, planetary systems, accretion, interior/atmosphere/climate models, procedural terrain from deterministic seeds.
4. **Chemistry** (done): all 118 elements from cited data (NIST/IUPAC/PubChem), bonding, balanced reactions, kinetics,
   equilibrium, thermodynamics; Three.js molecular laboratory.
5. **Adventure mode** (done): third-person rover exploration with Rapier physics, scanner, sampling, notebook, discovery database.
6. **Biology and evolution** (done): prebiotic chemistry hypotheses, genomes, metabolism, agent-based ecosystems, speciation.
7. **Find-life campaign** (done): objectives, theory unlocks, discovery score and ranks, persisted per universe.

## License

Not yet chosen.
