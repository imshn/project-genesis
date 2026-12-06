import { GYR, quantity, type Citation, type EntityId, type Quantity } from '@genesis/core';
import { Rng } from '@genesis/mathematics';
import type { Diagnostic, StepContext, Subsystem } from '@genesis/simulation';
import { growthRateApprox, type CosmologySubsystem, type StructureSubsystem } from '@genesis/cosmology';
import { imfIntegral, sampleKroupa } from './imf.ts';
import { mainSequenceLifetimeGyr, stellarState, SUPERNOVA_THRESHOLD, type StellarState } from './stars.ts';

export const MOSTER_2013: Citation = {
  id: 'moster2013',
  text: 'Moster, Naab & White (2013), Galactic star formation and accretion histories from matching galaxies to dark matter haloes, MNRAS 428, 3121 — eqs. 2, 11–14, Table 1',
  url: 'https://arxiv.org/abs/1205.5807',
};

/** Spherical top-hat collapse threshold (linear overdensity at collapse, EdS). */
export const DELTA_COLLAPSE = 1.686;
/** Critical density today in h² M☉ Mpc⁻³. */
const RHO_CRIT_H2 = 2.775e11;
/** Net metal yield p for the closed-box model (approximation; Tinsley 1980 range 0.01–0.03). */
export const METAL_YIELD = 0.02;
/** Solar metal mass fraction (Asplund et al. 2009). */
export const Z_SUN = 0.0134;
/** Core-collapse supernovae per solar mass of stars formed, from the Kroupa IMF (8–150 M☉). */
export const SN_PER_SOLAR_MASS = imfIntegral(SUPERNOVA_THRESHOLD, 150) / imfIntegral(0.01, 150, 1);

/**
 * Stellar-to-halo mass relation (Moster et al. 2013):
 *   m/M = 2N [(M/M₁)^−β + (M/M₁)^γ]^−1, parameters evolving linearly in (1 − a).
 * Valid where calibrated, 0 ≤ z ≲ 4 and 10¹⁰ ≲ M ≲ 10¹⁵ M☉; beyond it is extrapolated.
 * For a > 1 (the future) the z = 0 relation is used.
 */
export function stellarMassFromHalo(haloMass: number, a: number): number {
  const x = Math.max(0, 1 - Math.min(a, 1));
  const logM1 = 11.59 + 1.195 * x;
  const N = 0.0351 - 0.0247 * x;
  const beta = 1.376 - 0.826 * x;
  const gamma = 0.608 + 0.329 * x;
  const r = haloMass / Math.pow(10, logM1);
  return haloMass * 2 * N / (Math.pow(r, -beta) + Math.pow(r, gamma));
}

/**
 * Gas-phase mass–metallicity relation of Andrews & Martini (2013, ApJ 765, 140, direct-method
 * abundances): 12 + log(O/H) = 8.798 − log[1 + (M_TO/M*)^0.640], log M_TO = 8.901, relative to the
 * solar 8.69 (Asplund et al. 2009). STATISTICAL (z ≈ 0); an APPROXIMATE decline of 0.15 dex per unit
 * redshift (up to z = 4) stands in for the observed evolution (Maiolino & Mannucci 2019).
 * Returns Z (mass fraction), using Z☉ = 0.0134.
 */
export function massMetallicity(stellarMass: number, redshift: number): number {
  if (!(stellarMass > 0)) return 0;
  const oh = 8.798 - Math.log10(1 + Math.pow(10 ** 8.901 / stellarMass, 0.64)) - 0.15 * Math.min(Math.max(redshift, 0), 4);
  return Z_SUN * 10 ** (oh - 8.69);
}

/** Closed-box chemical evolution with instantaneous recycling: Z = p ln(1/μ), μ = gas fraction. */
export function closedBoxMetallicity(gasFraction: number, yieldP = METAL_YIELD): number {
  return yieldP * Math.log(1 / Math.min(1, Math.max(gasFraction, 1e-6)));
}

interface GalaxyRecord {
  id: EntityId;
  /** Grid cell of the halo's density peak (stable identity across time). */
  peak: number;
  formedAt: number;
  mergedInto: EntityId | null;
}

export interface GalaxyState {
  galaxies: GalaxyRecord[];
  emitted: string[];
  mergers: number;
}

export interface GalaxySummary {
  id: EntityId;
  /** Comoving position in h⁻¹ Mpc inside the box. */
  position: [number, number, number];
  haloMass: number;
  stellarMass: number;
  metallicity: number;
  formedAt: number;
}

interface HaloInfo {
  peak: number;
  cells: number;
}

/**
 * Dark-matter halos and their central galaxies.
 *
 * Halo finding (APPROXIMATION, in the spirit of peak-patch / excursion-set methods): a grid
 * cell has collapsed once its linear overdensity D(a)·δ ≥ δ_c = 1.686; face-connected collapsed
 * cells (periodic) form one halo with mass n_cells × ρ̄_m × V_cell. Each halo is identified by its
 * density peak, so identity persists as halos grow, and merging halos keep the higher peak.
 * Only halos of at least one grid cell are resolved (group scale for 64³ in 256 h⁻¹ Mpc).
 *
 * Galaxies (STATISTICAL): stellar mass from the Moster (2013) abundance-matching relation,
 * metallicity from the Andrews & Martini (2013) mass–metallicity relation, supernova counts from the Kroupa IMF.
 */
export class GalaxySubsystem implements Subsystem<GalaxyState> {
  readonly id = 'galaxies';
  readonly version = '1.0.0';
  readonly clock = 'cosmic';
  private state: GalaxyState = { galaxies: [], emitted: [], mergers: 0 };
  private halos = new Map<number, HaloInfo>();
  private haloGrowth = -1;
  private haloTime = 0;
  private peakDensity: { field: unknown; max: number } = { field: null, max: 0 };
  private byPeak = new Map<number, GalaxyRecord>();

  constructor(
    private readonly cosmology: CosmologySubsystem,
    private readonly structure: StructureSubsystem,
  ) {}

  init(ctx: StepContext): void {
    this.update(ctx);
  }

  step(ctx: StepContext): void {
    this.update(ctx);
  }

  private findHalos(D: number): Map<number, HaloInfo> {
    const f = this.structure.field;
    const n = f.n;
    const n3 = n * n * n;
    const threshold = DELTA_COLLAPSE / D;
    const label = new Int32Array(n3).fill(-1);
    const halos = new Map<number, HaloInfo>();
    const stack: number[] = [];
    for (let start = 0; start < n3; start++) {
      if (label[start] !== -1 || f.density[start] < threshold) continue;
      let peak = start;
      let cells = 0;
      label[start] = start;
      stack.push(start);
      while (stack.length) {
        const c = stack.pop()!;
        cells++;
        if (f.density[c] > f.density[peak] || (f.density[c] === f.density[peak] && c < peak)) peak = c;
        const i = Math.floor(c / (n * n));
        const j = Math.floor(c / n) % n;
        const k = c % n;
        const nb = [
          (((i + 1) % n) * n + j) * n + k, (((i - 1 + n) % n) * n + j) * n + k,
          (i * n + ((j + 1) % n)) * n + k, (i * n + ((j - 1 + n) % n)) * n + k,
          (i * n + j) * n + ((k + 1) % n), (i * n + j) * n + ((k - 1 + n) % n),
        ];
        for (const m of nb) if (label[m] === -1 && f.density[m] >= threshold) {
          label[m] = start;
          stack.push(m);
        }
      }
      halos.set(peak, { peak, cells });
    }
    return halos;
  }

  /** Recompute halos when D has grown by > 0.5% and register new galaxies / mergers. */
  private update(ctx: StepContext): void {
    const D = this.cosmology.growthFactor;
    if (this.haloGrowth > 0 && Math.abs(D / this.haloGrowth - 1) < 0.005 && this.halos.size) return;
    const prevD = this.haloGrowth;
    const prevT = this.haloTime;
    const t = this.cosmology.timeSeconds;
    this.haloGrowth = D;
    this.haloTime = t;
    this.halos = this.findHalos(D);
    this.byPeak = new Map(this.state.galaxies.map((g) => [g.peak, g]));
    // Formation time from physics, not from when we happened to look: the peak cell crossed the
    // collapse threshold when D = δ_c / δ_peak; interpolate t linearly in ln D within the last step.
    const formationTime = (peak: number): number => {
      const dForm = DELTA_COLLAPSE / this.structure.field.density[peak];
      if (!(prevD > 0) || dForm <= prevD || D <= prevD) return prevD > 0 ? prevT : t;
      const frac = Math.min(1, Math.log(dForm / prevD) / Math.log(D / prevD));
      return prevT + frac * (t - prevT);
    };
    let formed = 0;
    for (const peak of [...this.halos.keys()].sort((a, b) => a - b)) {
      if (this.byPeak.has(peak)) continue;
      const tf = formationTime(peak);
      const ent = ctx.entities.create({ type: 'galaxy', name: `Galaxy ${this.state.galaxies.length + 1}`, createdAt: tf, owner: this.id, properties: { peakCell: peak } });
      const rec: GalaxyRecord = { id: ent.id, peak, formedAt: tf, mergedInto: null };
      this.state.galaxies.push(rec);
      this.byPeak.set(peak, rec);
      formed++;
    }
    // A live galaxy whose peak is no longer a halo peak has been absorbed by a larger halo.
    const f = this.structure.field;
    const n = f.n;
    for (const g of this.state.galaxies) {
      if (g.mergedInto || this.halos.has(g.peak)) continue;
      if (f.density[g.peak] * D < DELTA_COLLAPSE) continue; // un-collapsed (e.g. after an intervention): leave as is
      const host = this.hostOf(g.peak, n);
      if (host !== null && host !== g.peak) {
        g.mergedInto = this.byPeak.get(host)?.id ?? null;
        this.state.mergers++;
        if (!this.state.emitted.includes('first-merger')) {
          this.state.emitted.push('first-merger');
          ctx.emit({ type: 'astro.first-merger', title: 'First galaxy merger', kind: 'approximation', payload: { description: `${g.id} merged into ${g.mergedInto}: two collapsed regions of the cosmic web joined into one halo.` } });
        }
      }
    }
    if (formed && !this.state.emitted.includes('first-halo')) {
      this.state.emitted.push('first-halo');
      const first = this.state.galaxies.reduce((a, b) => (b.formedAt < a.formedAt ? b : a));
      const z = 1 / this.cosmology.scaleFactor - 1;
      ctx.emit({
        type: 'astro.first-halo',
        time: first.formedAt,
        title: 'First dark-matter halo collapses; first stars ignite',
        kind: 'approximation',
        payload: {
          description: `The densest region of the box has reached the spherical-collapse threshold D·δ = 1.686. Gas cools inside it and the first stars form (${first.id}). Only halos larger than one grid cell are resolved, so in reality smaller halos collapsed earlier.`,
          redshift: z,
        },
      });
      const tSN = mainSequenceLifetimeGyr(150) * GYR;
      ctx.emit({
        type: 'astro.first-supernova',
        title: 'First core-collapse supernovae seed heavy elements',
        kind: 'approximation',
        time: first.formedAt + tSN,
        payload: {
          description: `The most massive stars (> ${SUPERNOVA_THRESHOLD} M☉) exhaust their fuel in a few Myr and explode, dispersing carbon, oxygen, silicon and iron. ${(SN_PER_SOLAR_MASS * 1000).toFixed(1)} supernovae per 1000 M☉ of stars formed (Kroupa IMF).`,
        },
      });
    }
  }

  private hostOf(cell: number, n: number): number | null {
    // Find which current halo contains this cell by walking uphill in density among collapsed neighbours.
    const f = this.structure.field;
    let c = cell;
    for (let guard = 0; guard < n * n * n; guard++) {
      if (this.halos.has(c)) return c;
      const i = Math.floor(c / (n * n));
      const j = Math.floor(c / n) % n;
      const k = c % n;
      const nb = [
        (((i + 1) % n) * n + j) * n + k, (((i - 1 + n) % n) * n + j) * n + k,
        (i * n + ((j + 1) % n)) * n + k, (i * n + ((j - 1 + n) % n)) * n + k,
        (i * n + j) * n + ((k + 1) % n), (i * n + j) * n + ((k - 1 + n) % n),
      ];
      let best = c;
      for (const m of nb) if (f.density[m] > f.density[best]) best = m;
      if (best === c) return null;
      c = best;
    }
    return null;
  }

  private cellMass(): number {
    const p = this.cosmology.params;
    const h = p.h0 / 100;
    const cell = this.structure.config.boxSize / this.structure.config.gridSize;
    return (p.omegaM * RHO_CRIT_H2 * cell ** 3) / h; // M☉
  }

  /** Live (un-merged) galaxies with current properties. */
  summaries(): GalaxySummary[] {
    const a = this.cosmology.scaleFactor;
    const mCell = this.cellMass();
    const out: GalaxySummary[] = [];
    for (const g of this.state.galaxies) {
      const halo = this.halos.get(g.peak);
      if (g.mergedInto || !halo) continue;
      const pos = this.structure.particlePosition(g.peak);
      const haloMass = halo.cells * mCell;
      const stellarMass = stellarMassFromHalo(haloMass, a);
      out.push({ id: g.id, position: pos, haloMass, stellarMass, metallicity: massMetallicity(stellarMass, 1 / a - 1), formedAt: g.formedAt });
    }
    return out;
  }

  /**
   * A representative sample of individual stars in a galaxy (hierarchical simulation: the
   * galaxy is statistical, individual stars are generated on demand from its seed).
   * Constant star-formation rate since the galaxy formed (APPROXIMATION).
   */
  samplePopulation(id: EntityId, count: number, seed: string): StellarState[] {
    const g = this.state.galaxies.find((x) => x.id === id);
    if (!g) throw new Error(`Unknown galaxy ${id}`);
    const rng = Rng.fromSeed(`${seed}/${id}/population`);
    const nowGyr = this.cosmology.timeSeconds / GYR;
    const startGyr = g.formedAt / GYR;
    const stars: StellarState[] = [];
    for (let s = 0; s < count; s++) {
      const m = sampleKroupa(rng, 0.08, 150);
      const born = startGyr + rng.next() * Math.max(0, nowGyr - startGyr);
      stars.push(stellarState(m, nowGyr - born));
    }
    return stars;
  }

  snapshot(): GalaxyState {
    return structuredClone(this.state);
  }

  restore(s: GalaxyState): void {
    this.state = structuredClone(s);
    this.halos = new Map();
    this.haloGrowth = -1;
    this.byPeak = new Map(this.state.galaxies.map((g) => [g.peak, g]));
    this.halos = this.findHalos(this.cosmology.growthFactor);
    this.haloGrowth = this.cosmology.growthFactor;
    this.haloTime = this.cosmology.timeSeconds;
  }

  /**
   * Sub-step limit so that halo formation and mergers are resolved the same way whether the
   * timeline is played or scrubbed: ln D may grow by at most 5% per step once any cell is within
   * 10% of collapse (before that, the step may run up to that point).
   */
  maxStep(): number {
    const c = this.cosmology;
    if (c.ended) return Infinity;
    const f = this.structure.field;
    if (this.peakDensity.field !== f) {
      let max = 0;
      for (let i = 0; i < f.density.length; i++) if (f.density[i] > max) max = f.density[i];
      this.peakDensity = { field: f, max };
    }
    if (!(this.peakDensity.max > 0)) return Infinity;
    const D = c.growthFactor;
    const a = c.scaleFactor;
    const m = c.friedmann;
    const rate = Math.abs(growthRateApprox(m, a) * m.derived.h0PerSecond * m.E(a)); // d ln D / dt
    if (!(rate > 0)) return Infinity;
    const dFirst = DELTA_COLLAPSE / this.peakDensity.max;
    const allowedLn = Math.max(0.05, Math.log((0.9 * dFirst) / D));
    return allowedLn / rate;
  }

  observables(): Record<string, Quantity> {
    const list = this.summaries();
    const totalStars = list.reduce((s, g) => s + g.stellarMass, 0);
    const totalHalo = list.reduce((s, g) => s + g.haloMass, 0);
    const meanZ = totalStars > 0 ? list.reduce((s, g) => s + g.metallicity * g.stellarMass, 0) / totalStars : 0;
    const V = (this.structure.config.boxSize / (this.cosmology.params.h0 / 100)) ** 3;
    return {
      galaxies: quantity(list.length, '', 'approximation', 'astrophysics.halo-finder', { note: 'Resolved halos (≥ 1 grid cell) above the collapse threshold.' }),
      mergers: quantity(this.state.mergers, '', 'approximation', 'astrophysics.halo-finder'),
      collapsedFraction: quantity(totalHalo / (this.cellMass() * this.structure.config.gridSize ** 3), '', 'approximation', 'astrophysics.halo-finder', { note: 'Mass fraction in resolved halos.' }),
      stellarMassDensity: quantity(totalStars / V, 'M☉/Mpc³', 'statistical', 'astrophysics.moster2013', { note: 'Moster et al. (2013) stellar-to-halo relation applied to resolved halos only.' }),
      supernovae: quantity(totalStars * SN_PER_SOLAR_MASS, '', 'statistical', 'astrophysics.imf', { note: 'Cumulative core-collapse supernovae in the box (Kroupa IMF, M > 8 M☉).' }),
      meanMetallicity: quantity(meanZ / Z_SUN, 'Z☉', 'statistical', 'astrophysics.mass-metallicity', { note: `Andrews & Martini (2013) mass–metallicity relation with an approximate redshift decline; Z☉ = ${Z_SUN}.` }),
    };
  }

  diagnostics(): Diagnostic[] {
    return [{ subsystem: this.id, level: 'info', code: 'halo-resolution', message: `Minimum resolved halo mass ${this.cellMass().toExponential(2)} M☉ (one grid cell).`, value: this.cellMass() }];
  }
}

/**
 * Fraction of central galaxies that are early-type (elliptical or lenticular) at a given stellar
 * mass. STATISTICAL: a logistic curve with midpoint 10^10.6 M☉ and width 0.45 dex, shaped after the
 * Galaxy Zoo morphology–mass trend (Bamford et al. 2009, MNRAS 393, 1324), where the early-type
 * fraction rises from about 20% at 10^10 M☉ to 70–90% above 10^11 M☉.
 */
export function earlyTypeFraction(stellarMass: number): number {
  const x = Math.log10(Math.max(stellarMass, 1));
  return 1 / (1 + Math.exp(-(x - 10.6) / 0.45));
}

/** Deterministic shape draw for one galaxy: the same id always gets the same shape. STATISTICAL. */
export function galaxyMorphology(id: string, stellarMass: number): { kind: 'spiral' | 'elliptical'; orientation: number } {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const u = ((h >>> 0) % 1_000_003) / 1_000_003;
  const v = ((Math.imul(h, 2654435761) >>> 0) % 999_983) / 999_983;
  return { kind: u < earlyTypeFraction(stellarMass) ? 'elliptical' : 'spiral', orientation: v };
}
