import { create } from 'zustand';
import { vegetationColor } from '@genesis/biology';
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
(globalThis as unknown as { genesisWorlds?: typeof useWorlds }).genesisWorlds = useWorlds;
