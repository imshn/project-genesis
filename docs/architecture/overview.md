# Architecture overview

## Principles

1. **One world state.** A single `Universe` owns a single `SimulationEngine`. Cosmic mode, adventure mode and every
   renderer read from it. Nothing else simulates.
2. **Deterministic by construction.** All randomness comes from named, seeded streams; wall-clock time never enters the
   simulation; commands (rate changes, interventions) are logged with the tick at which they apply.
3. **Provenance on every number.** Subsystems publish `Quantity` objects `{ value, unit, kind, model, note }`.
4. **Subsystems are plugins.** Each implements `Subsystem<S>` (`packages/simulation/src/subsystem.ts`): `step`,
   JSON-serialisable `snapshot`/`restore`, optional `observables`, `diagnostics`, `interventions`.

## Engine

`SimulationEngine` (`packages/simulation/src/engine.ts`)

- **Clocks**: several named clocks (cosmic now; local/planetary later). Each has a rate (seconds per tick, or Δln t per
  tick in logarithmic mode) and bounds. Subsystems bind to one clock.
- **Tick**: apply queued commands → compute each clock's increment → step subsystems in registration order → advance
  clocks → record and dispatch events. Events are dispatched after the tick so listeners never see half-updated state.
- **Entities**: `EntityRegistry` allocates ids like `galaxy:00002s` from a saved counter, so ids are reproducible.
- **History**: append-only `HistoryLog` of `SimEvent`s, each tagged with its model kind.
- **Checkpoints**: full snapshots every N ticks, thinned geometrically when the buffer is full. `seek(t)` restores the
  latest checkpoint before t and re-simulates; history is truncated to the checkpoint.
- **Diagnostics**: clock precision (warns when the increment approaches float64 resolution) plus subsystem diagnostics
  (Friedmann constraint residual, integrator error, Zel'dovich validity).

Large derived data (the 64³ Zel'dovich field, ≈ 8 MB) is not saved: it is a pure function of the seed, parameters and
grid, and is regenerated on restore.

## Threads

```
UI thread (React, Zustand, Babylon.js)         Simulation worker
  CreateUniverse ── create(config) ───────────▶  new Universe(config)
                 ◀── ready(field arrays, view) ─  (field arrays transferred zero-copy)
  Timeline       ── play / seek / setRate ────▶  engine.step() at 30 Hz, engine.seek()
                 ◀── view (≈ 2 KB, 30 Hz) ──────  observables, diagnostics, new events
  Renderer reads latest view each frame (growth factor D) and evaluates x = q + Dψ on the GPU
```

## Rendering integration

Babylon.js is the primary engine (worlds, cosmic view). Three.js will be used only for laboratory visualisations
(molecules, cells). Both consume the same `UniverseView`/entity snapshots; neither holds simulation state. A renderer is
a pure function of (view, camera, quality settings).

WebGPU is preferred where supported, with automatic WebGL2 fallback. Custom shaders ship in GLSL and WGSL.

## Save format

`packages/storage/src/schema.ts` defines `SaveFile` (format `project-genesis-save`, `formatVersion` 1):
universe config, engine snapshot (clocks, RNG states, entities, subsystem states with versions, command log) and the full
event history. Validation runs on write and on read; future versions add a migration to `BUILTIN_MIGRATIONS`. Restoring a
subsystem whose version differs from the save is refused rather than silently reinterpreted.
