# Deep time and complex life

`packages/biology/src/deeptime.ts` runs a living world forward in steps of 5 million years.

- **Major transitions** (Maynard Smith & Szathmáry 1995): oxygenic photosynthesis, the Great Oxidation Event, complex cells, many-celled life, animals, a radiation of body plans, land plants, forests, animals on land, giants and flight. Each has a physical gate (oxygen level, land, air, an ozone shield) and, once open, an exponential waiting time. Mean waits are FICTIONAL calibration to Earth's single history.
- **Oxygen**: a one-box model. Photosynthetic oxygen first uses up reduced sinks, then relaxes to a steady state set by productivity (about 0.02, 0.15, 0.5 and 1.1 × Earth's present level for microbes, algae, land plants and forests). APPROXIMATION (Lyons et al. 2014; Catling & Zahnle 2020).
- **Size limits** (APPROXIMATION): tallest tree 120 m × min(g⊕/g, (g⊕/g)^⅓) from water transport (Koch et al. 2004) and buckling (Greenhill 1881); largest land animal 70 t × (g⊕/g)³ × min(1, O₂)² from the square–cube law and oxygen (Payne et al. 2009); largest flyer 250 kg × ρ^1.5 × (g⊕/g)³.
- **Surface**: forests and herds use those limits. Legs thicken as √g. Shapes, colours and behaviour are FICTIONAL.
- **Saving**: each biosphere autosaves to IndexedDB every 3 s and resumes bit for bit (`Ecosystem.save` / `Ecosystem.restore`); deep time, scanned animals and terraforming are stored per world.

The planet model has no surface pressure yet, so worlds with an atmosphere are taken as 1 bar.
