# Terraforming and alien plants

## Terraforming (`packages/planetary/src/terraform.ts`)

Any rocky or icy planet that already meets at least one origin-of-life condition about the planet itself (water, land, rock–water chemistry, temperature or ice) can be terraformed. The system's age does not count, because nothing can change it.

The player changes five inputs. The **same** physics the planet was generated with then recomputes the world:

| Lever | What it changes | Physics used |
| --- | --- | --- |
| Greenhouse gases | Infrared optical depth τ (+0 to +4) | Grey Eddington greenhouse, T_s = T_eq (1 + 3τ/4)^¼ |
| Surface brightness | Bond albedo (−0.25 to +0.3) | Energy balance, T_eq ∝ (1 − A)^¼ |
| Orbital mirrors or sunshade | Starlight received (50–160%) | Inverse-square flux, energy balance |
| Comet water | Ocean fraction (+0 to +80%) | Stays liquid only between 273.15 and 373.15 K; otherwise it freezes as ice |
| Build an atmosphere | Gives an airless world a thin atmosphere (τ = 0.3) | Kept only below the cosmic shoreline (Zahnle & Catling 2017) |

Warnings appear when the result would not last: air above the cosmic shoreline leaks to space, and starlight above the Kopparapu et al. (2013) runaway-greenhouse limit evaporates oceans. Only a stable result counts towards the Worldsmith objective.

How the engineering is done, and how long it would take, is **fictional**. The resulting climate is an **approximation** at the level of the planet model. Plans are saved per universe in localStorage and re-applied on top of the generated system every time it loads, so the generator itself never changes.

Background: McKay, Toon & Kasting (1991), *Making Mars habitable*, Nature 352, 489; Zubrin & McKay (1997), JBIS 50, 383.

## Plant colours (`packages/biology/src/pigments.ts`)

Land is never painted green unless life is there. Once a biosphere has lasted 200 time steps on a planet, its land shows vegetation in the colour predicted for its star by Kiang et al. (2007, Astrobiology 7, 252):

- golden-orange under F stars,
- green under Sun-like stars,
- red-brown under K stars,
- almost black under M dwarfs.

This is a **hypothesis**: no alien plant has been seen.

## Galaxy shapes (`packages/astrophysics/src/galaxies.ts`)

Each galaxy marker is drawn as a spiral or an elliptical. The fraction of ellipticals rises with stellar mass, following the Galaxy Zoo trend (Bamford et al. 2009, MNRAS 393, 1324). This is **statistical**: a deterministic draw per galaxy id.

## Young-system nebulae

A system whose gas disk is still present, or whose star is younger than 50 Myr, shows its birth nebula in the sky. It glows pink-red from H-alpha emission and blue from reflection off dust. Older systems show only their galaxy's band of stars.

## Generated art (Higgsfield, one pass)

`apps/genesis-web/public/models/rover.glb` (an original rover design, about 20k triangles) and `alien-plant.glb` (about 5k triangles, uncoloured so the game tints it with the predicted pigment colour) were generated with Meshy 7 image-to-3D from original concept images. The title artwork `public/art/key-art.webp` came from the same pass. Textures were re-encoded to 1024 px (rover) and 512 px (plant) JPEG with `scripts/shrink_glb.py`. All of these are decoration: no simulated quantity depends on them, and the game falls back to procedural visuals if they are missing.

A second pass made the main theme (`public/audio/theme.mp3`, ElevenLabs Music, instrumental), six chapter illustrations, ten theory illustrations and four loading screens (`public/art/*.webp`), and narration for 15 of the 20 tutorial hints (`public/audio/vo/<key>.mp3`; the hint texts live in `src/state/tips.ts`). Import a downloaded set with `python3 -I scripts/import_media.py <folder>`. The same rule holds: these only decorate menus, cards, loading screens and hints. Loading screens are captioned as illustrations, the planets, stars and creatures you explore are always rendered from the simulation, and every file is optional (`src/media.ts` checks for each one before using it).
