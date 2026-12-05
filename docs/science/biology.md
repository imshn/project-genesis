# Biology and evolution

Package: `@genesis/biology`; screen `LifeView`, which runs the ecosystem in its own Web Worker.

From a rocky or icy planet in the system view, choose **Could life start here?**.

## Origin-of-life hypotheses (no probabilities)

Science does not know how life began or how common it is, so the simulation never computes a probability of life.
`prebioticHypotheses` checks the conditions each hypothesis needs, using the planet model:

| Hypothesis | Conditions checked | Reference |
| --- | --- | --- |
| RNA world in warm ponds | liquid surface water, dry land, UV-bright star (T_eff > 3500 K), more than 0.5 Gyr | Pearce et al. 2017, PNAS 114, 11327 |
| Metabolism first at hydrothermal vents | liquid water (surface or under ice), rock–water reactions, time | Lane & Martin 2012, Cell 151, 1406 |
| Cold origins in ice | 250–273 K, water ice, time | Attwater et al. 2013, Nature Chemistry 5, 1011 |

Seeding life is a game action and is labelled **fictional**. Everything after it emerges from the model.

## Organisms

Each organism has seven genes in [0, 1]: body mass (0.1–100 g), investment in predation, preferred temperature
(230–380 K), thermal tolerance (3–30 K), speed, the energy level at which it divides, and a neutral marker gene that
only sets its colour. Offspring inherit mutated copies (Gaussian, σ = 0.015 per gene).

| Mechanism | Kind | Form |
| --- | --- | --- |
| Metabolic cost | approximation | Metabolic theory of ecology, B ∝ M^{3/4} e^{−E/kT} with E = 0.65 eV (Kleiber 1932; Gillooly et al. 2001), normalised at the planet's mean temperature |
| Photosynthetic uptake | approximation | ∝ M^{3/4}, e^{−E/kT} with E = 0.32 eV (Allen, Gillooly & Brown 2005), limited by the food in the organism's cell |
| Thermal performance | approximation | Gaussian curve around the preferred temperature; wider tolerance lowers the peak (specialist–generalist trade-off) |
| Lifespan | approximation | ∝ M^{1/4} |
| Predation | fictional calibration | Hunters chase the nearest non-kin organism of up to 1.2× their mass; success depends on predation investment, thermal performance and relative speed; 50% assimilation |
| Food | approximation | Light-driven resource per cell, logistic regrowth, capacity ∝ starlight × cos(latitude) |
| Temperature map | approximation | Planet's mean surface temperature ± 15 K from equator to pole (± 30 K when tidally locked) |

## Evolution and speciation

Nothing is scripted. Selection acts only through survival and reproduction. Tests check that:

- Kleiber scaling holds (16× mass gives 8× metabolic rate) and Q₁₀ ≈ 2.4 near room temperature.
- Without light, life dies out.
- A population started at 291 K in a 300 K world evolves its preferred temperature above 296 K within 1500 ticks.
- Lineages split into new species and the family tree is consistent.

A new species is founded when a lineage drifts more than 0.4 (genetic distance over the functional genes) from its
species' founder. This is a morphological, chronospecies-style criterion, not reproductive isolation (organisms are
asexual).

The tick is model time and is not calibrated to years. On hot planets organisms often retreat to the cooler poles;
on planets too far outside the 230–380 K range, life dies out and the screen says so.
