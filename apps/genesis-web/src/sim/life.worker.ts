/// <reference lib="webworker" />
import { Ecosystem, type EcosystemOptions } from '@genesis/biology';

export interface LifeSnapshot {
  tick: number;
  births: number;
  deaths: number;
  /** Per organism: x, y, hue, log10 mass, predation, species id. */
  organisms: Float32Array;
  resources: Float32Array;
  width: number;
  height: number;
  history: { tick: number; population: number; species: number; bySpecies: Record<number, number>; meanTempOpt: number; meanMass: number; meanPredation: number }[];
  species: { id: number; parent: number | null; name: string; bornTick: number; extinctTick: number | null; count: number; peak: number; hue: number; mass: number; predation: number; tempOpt: number }[];
  totalSpecies: number;
  temperatureAt: number[];
}

export type LifeRequest = { type: 'init'; options: EcosystemOptions } | { type: 'run'; ticks: number };

let eco: Ecosystem | null = null;

function snapshot(): LifeSnapshot {
  const e = eco!;
  const org = new Float32Array(e.organisms.length * 6);
  e.organisms.forEach((o, i) => {
    org.set([o.x, o.y, o.traits.hue, Math.log10(o.traits.mass), o.traits.predation, o.species], i * 6);
  });
  // Send living species plus their ancestors (for the family tree), capped.
  const keep = new Set<number>();
  for (const s of e.livingSpecies()) {
    let id: number | null = s.id;
    while (id !== null && !keep.has(id)) {
      keep.add(id);
      id = e.species.get(id)!.parent;
    }
  }
  const species = [...keep].slice(-600).map((id) => {
    const s = e.species.get(id)!;
    const f = s.founder;
    return {
      id, parent: s.parent, name: s.name, bornTick: s.bornTick, extinctTick: s.extinctTick, count: s.count, peak: s.peak,
      hue: f[6], mass: Math.pow(10, -1 + 3 * f[0]), predation: f[1], tempOpt: 230 + 150 * f[2],
    };
  });
  return {
    tick: e.tick, births: e.births, deaths: e.deaths, organisms: org, resources: e.resources.slice(), width: e.width, height: e.height,
    history: e.history.slice(-300).map((h) => ({ ...h, bySpecies: { ...h.bySpecies } })),
    species, totalSpecies: e.species.size,
    temperatureAt: Array.from({ length: e.height }, (_, y) => e.temperatureAt(y + 0.5)),
  };
}

self.onmessage = (ev: MessageEvent<LifeRequest>) => {
  const m = ev.data;
  if (m.type === 'init') eco = new Ecosystem(m.options);
  else if (eco) eco.run(m.ticks);
  if (eco) {
    const s = snapshot();
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(s, [s.organisms.buffer, s.resources.buffer]);
  }
};
