# Adventure mode

Package: `@genesis/adventure`; renderer `apps/genesis-web/src/render/SurfaceRenderer.ts`.

Open a planetary system, select a rocky or icy planet and press **Land and explore**. Gas and ice giants have no
surface to land on.

## What comes from the shared universe state

The landing site is built from the same `Planet` object the system view shows, which itself comes from the star the
galaxy population produced. Nothing is re-rolled for the surface:

| Reading | Kind | Source |
| --- | --- | --- |
| Surface gravity | established | g = GM/R² from the planet's mass and Chen–Kipping radius. The physics world uses this value, so driving, hopping and falling follow it |
| Hop height | established | h = v²/2g. The rover's hop thrusters give the take-off speed of a 0.5 m hop on Earth (3.13 m/s, a game design choice), no drag. The e2e test checks that the simulated hop peak matches this value within 20% |
| Rover weight | established | 180 kg × g (the rover's mass is a game design value) |
| Surface temperature | approximation | Grey-atmosphere energy balance from the planet model |
| Star size in the sky | established | 2 atan(R★/a). The Sun from Earth: 0.533° (unit-tested) |
| Phases of H₂O, CO₂, NH₃, CH₄, N₂ | approximation | CRC melting and boiling points at 1 atm; surface pressure is not modelled yet |
| Year length | established | Kepler's third law |

## What is invented, and labelled so

- **Terrain shape and colour** (fictional). Kilometre-scale relief is the planet's own procedural surface around the
  landing point; metre-scale hills and rocks come from seeded local noise. Colours follow the surface kind derived from
  temperature, water and ice.
- **Sample composition** (statistical). Earth's crustal mass fractions (CRC Handbook) with log-normal scatter of
  σ_ln = 0.35 per element, iron and magnesium enriched in regolith, sodium, potassium and sulfur depleted above 700 K,
  and water ice added on icy worlds. This stands in for a geochemical differentiation model.
- **Sky colour** (approximation). Black without an atmosphere; with one, a Rayleigh-like blue tinted by the star's
  temperature and dimmed with lower starlight.

## Physics

Rapier 0.21 (WebAssembly, loaded only when you land) with a heightfield collider sampled from the terrain function on
a 129 × 129 grid (4 m spacing over 512 m × 512 m) and a kinematic character controller (capsule 1.8 m tall, autostep
0.5 m, maximum climbable slope 50°). Vertical motion integrates the planet's gravity each frame.

## Notebook and discovery database

Landings and collected samples are written to an IndexedDB database (`project-genesis-discoveries`, separate from
saves) through `createDiscoveryStore` in `@genesis/storage`, validated with Zod. Each entry keeps the readings taken at
the time, with their model kind. If IndexedDB is unavailable the notebook falls back to memory for the session.

## Controls

You drive an original six-wheeled robotic rover in third person. W/S drive forward and back, A/D (or the arrow keys)
steer like a tank, Shift boosts, Space fires the hop thrusters. Drag with the mouse to orbit the camera, scroll
to zoom, C recentres it and V switches to the rover's mast camera. Q scans the sample nearest the rover's arm, E
collects it. The rover's body tilts to the slope under its wheels and each wheel spins with the distance its side travels.
The collider is a 1.9 m capsule moved by Rapier's kinematic character controller.
