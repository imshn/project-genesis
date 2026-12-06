# Surface exploration: what is computed and what is invented

**Landforms** (`packages/adventure/src/landforms.ts`) follow the processes a world can run:
- Craters only where little or no air erodes them. They use a simple-crater profile: depth ≈ 0.2 D, with a rim that falls off as (R/r)³ (Melosh 1989).
- Dunes on windy sandy worlds, with a steep lee face near the angle of repose (Bagnold 1941).
- Mesas and wind-cut towers on eroding layered rock.
- Pressure ridges on ice and flow lobes on lava.
- Rock can stand taller under weak gravity. Counts and shapes are approximations.

**Rover driving** is friction-limited:
- Drive and brake force are capped at μ g cos θ, using textbook wheel–ground μ and rolling resistance per surface (Wong, *Theory of Ground Vehicles*).
- Gravity pulls along the slope.
- Sideways sliding is killed by friction, quickly on rock and slowly on ice.
- Each wheel has its own suspension travel, and contact is found by ray casts into the physics world.

**On foot**, the walking and running limits come from Froude similarity: walk ≈ √(0.25 g l) and run ≈ √(2 g l), with l = 0.9 m. The jump take-off speed is 2.4 m/s.

**Animals** come from each species record (mass, length, plan, diet) and the planet's gravity:
- Torso girth holds the body's volume at the density of water.
- Leg bones scale as √(M g) at equal stress.
- Walking and top speeds are √(Fr g h), with hip height h. Heavy animals are capped near Fr ≈ 1 (Alexander 1989).
- Shapes, skin patterns and behaviour are fictional: grazing, alarm and flight, hunting with a give-up time, rest at night, and bunching in storms.

**Plants**: tree height and cover come from deep time, and leaf colour from the pigment model. The growth forms are invented.
