import { create } from 'zustand';
import { vegetationColor, type DeepTimeState, type DeepTimeWorld } from '@genesis/biology';
import { isTerraformed, terraformPlanet, type HostStar, type Planet, type PlanetarySystem, type TerraformPlan } from '@genesis/planetary';
import { useGenesis } from './store.ts';

/**
 * Per-universe changes the player has made to worlds: terraforming plans and which planets now
 * carry a surviving biosphere. The generated system is never mutated; these are re-applied on top
 * of it with the same physics every time it loads.
 */
interface WorldRecord {
  plan?: TerraformPlan;
  living?: boolean;
  /** Deep-time history of this world's biosphere, once the player has run it forward. */
  deep?: DeepTimeState;
  /** Creatures the rover has scanned here, by species id, with when they were first seen. */
  scanned?: Record<string, number>;
}

const KEY = 'project-genesis-worlds-v1';

function load(): Record<string, WorldRecord> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, WorldRecord>;
  } catch {
    return {};
  }
}

interface WorldsState {
  worlds: Record<string, WorldRecord>;
  setPlan(planet: string, plan: TerraformPlan | null): void;
  markLiving(planet: string): void;
  setDeep(planet: string, deep: DeepTimeState | null): void;
  markScanned(planet: string, species: string): boolean;
}

const seed = () => useGenesis.getState().config?.seed ?? 'genesis';
export const worldKey = (planetName: string, s = seed()) => `${s}|${planetName}`;

export const useWorlds = create<WorldsState>((set, get) => ({
  worlds: load(),
  setPlan(planet, plan) {
    const worlds = { ...get().worlds };
    const k = worldKey(planet);
    worlds[k] = { ...worlds[k] };
    if (plan && isTerraformed(plan)) worlds[k].plan = plan;
    else delete worlds[k].plan;
    persist(worlds);
    set({ worlds });
    refreshSystem();
  },
  setDeep(planet, deep) {
    const k = worldKey(planet);
    const rec = { ...get().worlds[k] };
    if (deep) rec.deep = deep;
    else delete rec.deep;
    const worlds = { ...get().worlds, [k]: rec };
    persist(worlds);
    set({ worlds });
  },
  markScanned(planet, species) {
    const k = worldKey(planet);
    const rec = get().worlds[k] ?? {};
    if (rec.scanned?.[species]) return false;
    const worlds = { ...get().worlds, [k]: { ...rec, scanned: { ...rec.scanned, [species]: Date.now() } } };
    persist(worlds);
    set({ worlds });
    return true;
  },
  markLiving(planet) {
    const k = worldKey(planet);
    if (get().worlds[k]?.living) return;
    const worlds = { ...get().worlds, [k]: { ...get().worlds[k], living: true } };
    persist(worlds);
    set({ worlds });
  },
}));

function persist(w: Record<string, WorldRecord>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
  } catch {
    /* storage full or blocked: changes last for this session only */
  }
}

export function planFor(planetName: string): TerraformPlan | undefined {
  return useWorlds.getState().worlds[worldKey(planetName)]?.plan;
}

/** Apply saved terraforming plans to a freshly generated system. */
export function applyPlans(base: PlanetarySystem): PlanetarySystem {
  const planets = base.planets.map((p) => {
    const plan = planFor(p.name);
    return plan ? terraformPlanet(p, base.star, plan).planet : p;
  });
  return { ...base, planets };
}

/** Recompute the shown system from the generated one after a plan changes. */
export function refreshSystem() {
  const g = useGenesis.getState();
  if (g.baseSystem) g.set({ system: applyPlans(g.baseSystem) });
}

/** The planet as it looks: with plant colour from its star once a biosphere has survived there. */
export function withLife(planet: Planet, star: HostStar, worlds = useWorlds.getState().worlds): Planet {
  if (!worlds[worldKey(planet.name)]?.living) return planet;
  return { ...planet, surface: { ...planet.surface, vegetation: vegetationColor(star.teff) } };
}

export function systemWithLife(system: PlanetarySystem, worlds = useWorlds.getState().worlds): PlanetarySystem {
  return { ...system, planets: system.planets.map((p) => withLife(p, system.star, worlds)) };
}

export function isLiving(planetName: string, worlds = useWorlds.getState().worlds): boolean {
  return !!worlds[worldKey(planetName)]?.living;
}
export function deepFor(planetName: string, worlds = useWorlds.getState().worlds): DeepTimeState | undefined {
  return worlds[worldKey(planetName)]?.deep;
}

/**
 * The inputs deep time needs, from the planet as it is now (terraforming included). The planet
 * model has no surface pressure, so a world with an atmosphere is taken to have about 1 bar,
 * the same assumption as its greenhouse (FICTIONAL placeholder).
 */
export function deepTimeWorld(planet: Planet, universeSeed = String(useGenesis.getState().config?.seed ?? 'genesis')): DeepTimeWorld {
  const T = planet.tSurface;
  const ocean = planet.surface.oceanFraction ?? 0;
  const ice = planet.surface.iceCover ?? 0;
  return {
    seed: `${universeSeed}/${planet.name}`,
    temperature: T,
    gravity: planet.gravity,
    pressure: planet.atmosphere ? 1 : 0,
    insolation: planet.insolation,
    liquidWater: planet.atmosphere && T > 273.15 && T < 373.15 && ocean > 0,
    landFraction: Math.max(0, 1 - ocean - ice),
  };
}
(globalThis as unknown as { genesisWorlds?: typeof useWorlds }).genesisWorlds = useWorlds;
