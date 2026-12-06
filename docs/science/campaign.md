# Find-life campaign

The campaign turns the sandbox into a goal: find a world where life could begin, start it, watch it evolve, then find
a second one. It lives in `packages/campaign`.

## What the campaign may and may not do

- It never computes physics or biology. Each event carries facts the other models already computed: a planet's
  composition, habitable-zone flag, surface temperature and gravity (`@genesis/planetary`), the phase of water at the
  surface (`@genesis/adventure`, 1 atm phase limits), the hypotheses whose conditions are all met
  (`@genesis/biology`), and the best values a biosphere reached (ticks, living and total species, predators).
- Points, ranks and objective bonuses are a game score, shown with the FICTIONAL badge. They reward exploration and say
  nothing about how likely life is.
- "Life that survived where no hypothesis predicted it" is scored because the origin-of-life checks are hypotheses,
  not laws: the game rewards finding out where they fail.

## Event log

Progress is a pure function of an event log (`campaignState(events)`), so the same log always gives the same state.
Every event has a stable id (`eventId.*`): recording the same finding again replaces the record and keeps the time it
was first made, so nothing scores twice. Logs are kept per universe seed in IndexedDB (`project-genesis-campaign`),
with an in-memory fallback.

| Event | Sent when |
| --- | --- |
| `system-visited` | A star system opens |
| `planet-surveyed` | A planet is selected in the system view |
| `landed` | The surface view opens |
| `sample-collected` | A sample is collected |
| `life-assessed` | The life screen opens for a planet |
| `biosphere` | Every 100 ticks of a running biosphere, with the best values so far |
| `lab-used` | A chemistry lab tab opens |

## Objectives

| Chapter | Objective | Condition |
| --- | --- | --- |
| 1 Scout | First light | 1 system visited |
| 1 Scout | Survey the neighbourhood | 5 planets inspected |
| 2 Land | Boots on the ground | 1 landing |
| 2 Land | Field geologist | 5 samples |
| 3 Habitable worlds | Goldilocks | Landing inside the conservative habitable zone (Kopparapu et al. 2013) |
| 3 Habitable worlds | Where water flows | Landing where water is liquid at 1 atm |
| 4 Life | A spark | A planet where one hypothesis has all its conditions |
| 4 Life | A living world | A biosphere alive after 1,000 ticks |
| 5 Evolution | Tree of life | 5 species alive at once |
| 5 Evolution | Food chain | A predator species (mean predation investment > 0.5, at least 3 alive) |
| 6 Beyond one star | Second genesis | Life-starting conditions in 2 different systems |

## Theories

Each theory page unlocks when the player has observed the effect it explains, and cites its source:
habitable zone (Kopparapu et al. 2013), surface gravity (Newton 1687), phases of water (IAPWS-95, Wagner & Pruss
2002), element origins (Burbidge et al. 1957; Asplund et al. 2009), origin-of-life hypotheses (Pearce et al. 2017;
Lane & Martin 2012; Attwater et al. 2013), metabolic scaling (Kleiber 1932; Gillooly et al. 2001; Brown et al.
2004), speciation (Darwin 1859; Mayr 1942) and predator-prey cycles (Lotka 1925; Volterra 1926).

## Tests

`packages/campaign/test/campaign.test.ts` covers ordering, de-duplication, scoring, theory unlocks, completion and
both stores. `apps/genesis-web/e2e/campaign.spec.ts` plays the first chapters in the browser.
