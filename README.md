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
| Structure formation | approximation | Truncated Zel'dovich approximation on a periodic grid; no virialisation after shell crossing |
| Cosmic-web classification | approximation | Count of deformation eigenvalues above a threshold (Zel'dovich analogue of the T-web) |
| Interventions (change Ω_Λ or w mid-history) | fictional | Curvature re-derived so the Friedmann constraint still holds |

Validation against analytic solutions and published values is part of the test suite; results are listed in
[docs/science/cosmology.md](docs/science/cosmology.md).

## Scientific assumptions

- Homogeneous, isotropic FLRW background; general relativity; constant dark-energy equation of state.
- Neutrinos are massless (Planck's 0.06 eV is neglected; age differs by ≈ 0.02%).
- Initial fluctuations are Gaussian and adiabatic with a power-law primordial spectrum.
- The simulation starts at a = 10⁻⁶ (≈ 80 years after the Big Bang). Inflation, baryogenesis and nucleosynthesis are not
  simulated yet; nucleosynthesis arrives with the astrophysics/chemistry milestones.
- Default parameters: Planck 2018 TT,TE,EE+lowE+lensing+BAO best fit; T₀ from Fixsen (2009); constants CODATA 2018.

## Known limitations

- Zel'dovich particles stream through each other after shell crossing; collapsed regions (knots) are not virialised.
  A particle-mesh N-body solver is planned. The inspector shows the fraction of the box where this applies.
- The truncation scale of the Zel'dovich field is tuned for a = 1 and fixed in time.
- 128³ particles need a discrete GPU. The GPU evaluates particle positions each frame; the CPU classification that feeds
  the statistics is recomputed each tick.
- No individual galaxies, stars or planets yet. Picking an object in the 3D view is not yet possible.
- WebGPU is used when available; the custom particle shader ships in both WGSL and GLSL. The end-to-end tests run on WebGL
  (headless Chrome).

## Performance

Measured with `pnpm bench` (Node 22, 4 vCPU container):

| Benchmark | Median |
| --- | --- |
| 3-D complex FFT 64³ | ≈ 29 ms |
| Zel'dovich field 32³ / 64³ | ≈ 58 ms / ≈ 520 ms (once per universe, in the worker) |
| Big Bang → 13.8 Gyr in 750 logarithmic ticks | ≈ 10 ms total |
| Single scrub jump Big Bang → 13.8 Gyr | ≈ 6 ms |

Rendering uses one instanced billboard per particle with positions computed on the GPU, so no per-frame uploads.
Resolution scaling drops automatically below 30 fps. The Babylon.js bundle is tree-shaken with deep imports
(≈ 1.8 MB minified, 460 KB gzip).

## Roadmap

1. **Foundation and cosmology** (done): engine, mathematics, cosmology, saves, cosmic-mode shell.
2. **Astrophysics**: galaxies seeded in the cosmic web's knots and filaments, stellar populations from an IMF, stellar
   evolution tracks, supernovae and element production, protoplanetary disks.
3. **Planets**: planetary systems, accretion, interior/atmosphere/climate models, procedural terrain from deterministic seeds.
4. **Chemistry**: all 118 elements from cited data (NIST/IUPAC/PubChem), bonding, balanced reactions, kinetics,
   equilibrium, thermodynamics; Three.js molecular laboratory.
5. **Adventure mode**: first-person exploration with Rapier physics, scanner, sampling, notebook, discovery database.
6. **Biology and evolution**: prebiotic chemistry hypotheses, genomes, metabolism, agent-based ecosystems, speciation.

## License

Not yet chosen.
