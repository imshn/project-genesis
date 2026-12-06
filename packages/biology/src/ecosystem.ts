import { Rng } from '@genesis/mathematics';
import { GENE_COUNT, geneticDistance, genomeOf, mutate, phenotype, type Genome, type Phenotype } from './genome.ts';
import { generalistPenalty, lifespanTicks, metabolicRate, photosynthesisFactor, thermalPerformance, T_REF } from './metabolism.ts';

export interface EcosystemOptions {
  readonly seed: string;
  readonly width?: number;
  readonly height?: number;
  /** Mean surface temperature, K (from the planet model). */
  readonly temperature: number;
  /** Equator-to-pole temperature difference, K. */
  readonly temperatureRange?: number;
  /** Starlight relative to Earth's (S/S⊕). */
  readonly insolation: number;
  readonly maxAgents?: number;
  /** Mutation step per gene (σ). */
  readonly mutationSigma?: number;
  /** Genetic distance from a species' founder at which a lineage counts as a new species. */
  readonly speciesThreshold?: number;
  readonly founder?: Genome;
  readonly initialCount?: number;
}

export interface Organism {
  id: number;
  x: number;
  y: number;
  energy: number;
  age: number;
  genome: Genome;
  traits: Phenotype;
  species: number;
  generation: number;
}

export interface SpeciesRecord {
  readonly id: number;
  readonly parent: number | null;
  readonly founder: Genome;
  readonly bornTick: number;
  extinctTick: number | null;
  count: number;
  peak: number;
  /** Human-readable name built from its traits. */
  readonly name: string;
}

export interface HistoryPoint {
  readonly tick: number;
  readonly population: number;
  readonly species: number;
  readonly bySpecies: Readonly<Record<number, number>>;
  readonly meanTempOpt: number;
  readonly meanMass: number;
  readonly meanPredation: number;
  readonly resource: number;
}

/** Everything needed to resume an ecosystem exactly where it stopped (plain JSON). */
export interface EcosystemSave {
  readonly version: 1;
  readonly tick: number;
  readonly births: number;
  readonly deaths: number;
  readonly nextId: number;
  readonly nextSpecies: number;
  readonly rng: [number, number, number, number];
  readonly resources: number[];
  /** Per organism: id, x, y, energy, age, species, generation, then the genome. */
  readonly organisms: number[][];
  readonly species: { id: number; parent: number | null; founder: number[]; bornTick: number; extinctTick: number | null; count: number; peak: number; name: string }[];
  readonly history: HistoryPoint[];
}

const UPTAKE = 0.5;
const COST = 0.03;
const MOVE_COST = 0.006;
const STORE = 3;
const REGROW = 0.04;
const ASSIMILATION = 0.5;

/**
 * Agent-based ecosystem with heritable variation, selection and speciation.
 * Mechanisms: Kleiber/metabolic-theory energy costs (approximation), thermal performance curves
 * (approximation), resource regrowth (logistic), predation with a size window, asexual
 * reproduction with Gaussian mutation. Trait ranges, rates and the tick length are FICTIONAL
 * calibration; evolution is not scripted: it emerges from who survives and reproduces.
 * Deterministic for a given seed.
 */
export class Ecosystem {
  readonly width: number;
  readonly height: number;
  readonly resources: Float32Array;
  private readonly capacity: Float32Array;
  readonly organisms: Organism[] = [];
  readonly species = new Map<number, SpeciesRecord>();
  readonly history: HistoryPoint[] = [];
  tick = 0;
  births = 0;
  deaths = 0;
  private nextId = 1;
  private nextSpecies = 1;
  private rng: Rng;
  private readonly maxAgents: number;
  private readonly sigma: number;
  private readonly threshold: number;
  private readonly tRange: number;
  private grid: Organism[][] = [];

  constructor(readonly options: EcosystemOptions) {
    this.width = options.width ?? 96;
    this.height = options.height ?? 64;
    this.maxAgents = options.maxAgents ?? 2500;
    this.sigma = options.mutationSigma ?? 0.015;
    this.threshold = options.speciesThreshold ?? 0.4;
    this.tRange = options.temperatureRange ?? 30;
    this.rng = Rng.fromSeed(`ecosystem:${options.seed}`);
    const n = this.width * this.height;
    this.resources = new Float32Array(n);
    this.capacity = new Float32Array(n);
    const light = Math.max(0.05, Math.min(3, options.insolation));
    for (let y = 0; y < this.height; y++) {
      const lat = Math.abs((y + 0.5) / this.height - 0.5) * 2; // 0 equator, 1 pole
      for (let x = 0; x < this.width; x++) {
        const patch = 0.75 + 0.5 * this.rng.next();
        const k = light * Math.cos(lat * 1.3) * patch * 0.3;
        this.capacity[y * this.width + x] = Math.max(0.05, k);
        this.resources[y * this.width + x] = this.capacity[y * this.width + x];
      }
    }
    const founder = options.founder ?? genomeOf({ size: 0.3, predation: 0.02, tempOpt: Math.max(0, Math.min(1, (options.temperature - 230) / 150)), tempTolerance: 0.3, speed: 0.2, reproduction: 0.5, hue: 0.55 });
    const root = this.newSpecies(null, founder);
    for (let i = 0; i < (options.initialCount ?? 80); i++) {
      const g = mutate(founder, this.rng, this.sigma * 0.5);
      this.spawn(g, this.rng.uniform(0, this.width), this.rng.uniform(0, this.height), 0.8, root.id, 0);
    }
    this.record();
  }

  /** Local temperature: warm equator (middle rows), cold poles. */
  temperatureAt(y: number): number {
    const lat = Math.abs(y / this.height - 0.5) * 2;
    return this.options.temperature + this.tRange * (0.5 - lat);
  }

  private newSpecies(parent: number | null, founder: Genome): SpeciesRecord {
    const id = this.nextSpecies++;
    const rec: SpeciesRecord = { id, parent, founder: Float64Array.from(founder), bornTick: this.tick, extinctTick: null, count: 0, peak: 0, name: speciesName(id, phenotype(founder)) };
    this.species.set(id, rec);
    return rec;
  }

  private spawn(g: Genome, x: number, y: number, energyFraction: number, species: number, generation: number): Organism {
    const traits = phenotype(g);
    const o: Organism = { id: this.nextId++, x, y, energy: energyFraction * this.storeOf(traits), age: 0, genome: g, traits, species, generation };
    this.organisms.push(o);
    const s = this.species.get(species)!;
    s.count++;
    return o;
  }

  private storeOf(t: Phenotype) {
    return STORE * metabolicRate(t.mass, T_REF);
  }

  private wrapX(x: number) {
    return ((x % this.width) + this.width) % this.width;
  }

  private clampY(y: number) {
    return Math.max(0, Math.min(this.height - 1e-6, y));
  }

  step(): void {
    this.tick++;
    const W = this.width;
    // Resource regrowth (logistic).
    for (let i = 0; i < this.resources.length; i++) this.resources[i] += REGROW * (this.capacity[i] - this.resources[i]);
    // Spatial hash for predation.
    this.grid = Array.from({ length: W * this.height }, () => []);
    for (const o of this.organisms) this.grid[Math.floor(o.y) * W + Math.floor(o.x)].push(o);
    // Shuffle order (Fisher–Yates) so no organism always acts first.
    const order = this.organisms.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const dead = new Set<Organism>();
    const babies: [Organism, Genome][] = [];
    for (const o of order) {
      if (dead.has(o)) continue;
      const t = o.traits;
      const T = this.temperatureAt(o.y);
      const perf = Math.min(1.6, thermalPerformance(T, t.tempOpt, t.tempTolerance) * generalistPenalty(t.tempTolerance));
      const m75 = Math.pow(t.mass, 0.75);
      // Movement: predators chase, everyone else wanders.
      let prey: Organism | null = null;
      if (t.predation > 0.08) prey = this.findPrey(o, dead);
      const step = t.speed * 0.35;
      if (prey) {
        const dx = this.dxWrap(prey.x - o.x);
        const dy = prey.y - o.y;
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, step / d);
        o.x = this.wrapX(o.x + dx * k);
        o.y = this.clampY(o.y + dy * k);
      } else {
        const a = this.rng.next() * 2 * Math.PI;
        o.x = this.wrapX(o.x + Math.cos(a) * step);
        o.y = this.clampY(o.y + Math.sin(a) * step);
      }
      // Photosynthesis.
      const cell = Math.floor(o.y) * W + Math.floor(o.x);
      const want = UPTAKE * m75 * (1 - t.predation) * perf * photosynthesisFactor(T, this.options.temperature);
      const got = Math.min(this.resources[cell], want);
      this.resources[cell] -= got;
      o.energy += got;
      // Predation: success depends on investment, performance and relative speed.
      if (prey && Math.hypot(this.dxWrap(prey.x - o.x), prey.y - o.y) < 0.8) {
        const chance = t.predation * perf * Math.min(1, (0.5 + t.speed) / (0.5 + prey.traits.speed));
        if (this.rng.next() < chance) {
          o.energy += ASSIMILATION * (prey.energy + 0.5 * this.storeOf(prey.traits));
          dead.add(prey);
        }
      }
      // Costs: metabolism (metabolic theory of ecology) and locomotion.
      o.energy -= COST * metabolicRate(t.mass, T, this.options.temperature) + MOVE_COST * t.speed * t.speed * m75;
      o.age++;
      const store = this.storeOf(t);
      if (o.energy > store) o.energy = store;
      if (o.energy <= 0 || o.age > lifespanTicks(t.mass)) {
        dead.add(o);
        continue;
      }
      if (o.energy > t.reproduction * store && this.organisms.length + babies.length < this.maxAgents) {
        o.energy /= 2;
        babies.push([o, mutate(o.genome, this.rng, this.sigma)]);
      }
    }
    if (dead.size) {
      for (const o of dead) {
        this.species.get(o.species)!.count--;
        this.deaths++;
      }
      const alive = this.organisms.filter((o) => !dead.has(o));
      this.organisms.length = 0;
      this.organisms.push(...alive);
    }
    for (const [parent, g] of babies) {
      if (dead.has(parent)) continue;
      let sp = parent.species;
      const rec = this.species.get(sp)!;
      if (geneticDistance(g, rec.founder) > this.threshold) sp = this.newSpecies(sp, g).id;
      const a = this.rng.next() * 2 * Math.PI;
      const child = this.spawn(g, this.wrapX(parent.x + Math.cos(a) * 0.5), this.clampY(parent.y + Math.sin(a) * 0.5), 0, sp, parent.generation + 1);
      child.energy = parent.energy;
      this.births++;
    }
    for (const s of this.species.values()) {
      if (s.count > s.peak) s.peak = s.count;
      if (s.count === 0 && s.extinctTick === null && s.peak > 0) s.extinctTick = this.tick;
    }
    if (this.tick % 10 === 0) this.record();
  }

  run(ticks: number): void {
    for (let i = 0; i < ticks; i++) this.step();
  }

  private dxWrap(dx: number) {
    if (dx > this.width / 2) return dx - this.width;
    if (dx < -this.width / 2) return dx + this.width;
    return dx;
  }

  private findPrey(o: Organism, dead: Set<Organism>): Organism | null {
    const W = this.width;
    const cx = Math.floor(o.x);
    const cy = Math.floor(o.y);
    let best: Organism | null = null;
    let bestD = 2.5;
    for (let dy = -2; dy <= 2; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= this.height) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const x = ((cx + dx) % W + W) % W;
        for (const p of this.grid[y * W + x]) {
          if (p === o || dead.has(p)) continue;
          const ratio = p.traits.mass / o.traits.mass;
          if (ratio > 1.2 || ratio < 0.02) continue; // gape limitation: prey up to 1.2× own mass
          if (geneticDistance(p.genome, o.genome) < 0.05) continue; // no cannibalism of close kin
          const d = Math.hypot(this.dxWrap(p.x - o.x), p.y - o.y);
          if (d < bestD) {
            bestD = d;
            best = p;
          }
        }
      }
    }
    return best;
  }

  private record() {
    const bySpecies: Record<number, number> = {};
    let tOpt = 0, mass = 0, pred = 0;
    for (const o of this.organisms) {
      bySpecies[o.species] = (bySpecies[o.species] ?? 0) + 1;
      tOpt += o.traits.tempOpt;
      mass += Math.log10(o.traits.mass);
      pred += o.traits.predation;
    }
    const n = this.organisms.length || 1;
    let res = 0;
    for (let i = 0; i < this.resources.length; i++) res += this.resources[i];
    this.history.push({
      tick: this.tick,
      population: this.organisms.length,
      species: Object.keys(bySpecies).length,
      bySpecies,
      meanTempOpt: tOpt / n,
      meanMass: Math.pow(10, mass / n),
      meanPredation: pred / n,
      resource: res / this.resources.length,
    });
    if (this.history.length > 2000) this.history.splice(0, this.history.length - 2000);
  }

  /** A JSON-safe copy of the full state; `Ecosystem.restore` continues it bit for bit. */
  save(): EcosystemSave {
    return {
      version: 1,
      tick: this.tick,
      births: this.births,
      deaths: this.deaths,
      nextId: this.nextId,
      nextSpecies: this.nextSpecies,
      rng: [...this.rng.getState()] as [number, number, number, number],
      resources: Array.from(this.resources),
      organisms: this.organisms.map((o) => [o.id, o.x, o.y, o.energy, o.age, o.species, o.generation, ...o.genome]),
      species: [...this.species.values()].map((s) => ({ ...s, founder: Array.from(s.founder) })),
      history: this.history.slice(-300),
    };
  }

  static restore(options: EcosystemOptions, data: EcosystemSave): Ecosystem {
    const e = new Ecosystem({ ...options, initialCount: 0 });
    e.species.clear();
    e.organisms.length = 0;
    e.history.length = 0;
    e.tick = data.tick;
    e.births = data.births;
    e.deaths = data.deaths;
    e.nextId = data.nextId;
    e.nextSpecies = data.nextSpecies;
    e.rng = Rng.fromState(data.rng);
    e.resources.set(data.resources);
    for (const s of data.species) e.species.set(s.id, { ...s, founder: Float64Array.from(s.founder) });
    for (const r of data.organisms) {
      const genome = Float64Array.from(r.slice(7));
      e.organisms.push({ id: r[0], x: r[1], y: r[2], energy: r[3], age: r[4], species: r[5], generation: r[6], genome, traits: phenotype(genome) });
    }
    e.history.push(...data.history);
    return e;
  }

  /** Living species, most numerous first. */
  livingSpecies(): SpeciesRecord[] {
    return [...this.species.values()].filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  }
}

const SYLL = ['ka', 'lo', 'mi', 'ru', 'ta', 've', 'no', 'si', 'pa', 'zu', 'el', 'or', 'an', 'ix', 'um', 'ae'];

/** Deterministic Latin-flavoured name: genus from diet and size, epithet from the id. */
function speciesName(id: number, t: Phenotype): string {
  const genus = t.predation > 0.5 ? (t.mass > 1 ? 'Raptor' : 'Venator') : t.predation > 0.2 ? 'Mixotrophus' : t.mass > 1 ? 'Phyton' : 'Lumen';
  let s = '';
  let k = id * 2654435761;
  for (let i = 0; i < 3; i++) {
    s += SYLL[(k >>> (i * 4)) & 15];
    k = Math.imul(k, 1103515245) + 12345;
  }
  return `${genus} ${s}`;
}

export { GENE_COUNT };
