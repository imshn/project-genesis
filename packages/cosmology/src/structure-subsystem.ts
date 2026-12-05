import { Rng } from '@genesis/mathematics';
import { quantity, type Quantity } from '@genesis/core';
import type { Diagnostic, StepContext, Subsystem } from '@genesis/simulation';
import type { CosmologySubsystem } from './cosmology-subsystem.ts';
import { generateZeldovichField, classifyCell, nonlinearSmoothingRadius, type ZeldovichField } from './initial-conditions.ts';
import { PowerSpectrum } from './power-spectrum.ts';
import { FriedmannModel } from './friedmann.ts';
import { deriveParameters, type CosmologyParameters, type DerivedParameters } from './parameters.ts';
import { initialDisplacement, linearGrowthHistory, runParticleMesh, trajectoryBracket, type ExpansionModel, type PMTrajectory } from './nbody.ts';

export interface StructureConfig {
  /** Grid cells per side (power of two). Particles = n³. */
  readonly gridSize: number;
  /** Comoving box side, h⁻¹ Mpc. */
  readonly boxSize: number;
  /** Eigenvalue threshold for web classification. */
  readonly webThreshold: number;
  /** Use the truncated Zel'dovich approximation (recommended). */
  readonly truncated: boolean;
  /**
   * How particles move: 'nbody' (particle-mesh gravity, default for ≤ 64³) or 'zeldovich'
   * (truncated Zel'dovich approximation only, fast; default for 128³).
   */
  readonly method?: 'nbody' | 'zeldovich';
}

export const DEFAULT_STRUCTURE_CONFIG: StructureConfig = { gridSize: 64, boxSize: 256, webThreshold: 0.3, truncated: true, method: 'nbody' };

/** A change of the background expansion (an intervention), recorded at scale factor a. */
export interface ExpansionChange {
  a: number;
  overrides: { omegaLambda: number; omegaK: number; w: number } | null;
}

/** Scale factor up to which the N-body run is integrated (≈ 23 Gyr for Planck); later times hold. */
export const NBODY_A_END = 2;
export const NBODY_A_START = 0.02;

export interface StructureState {
  config: StructureConfig;
  /** Seed for the Gaussian field; the field itself is regenerated, never saved. */
  fieldSeed: string;
  emitted: string[];
  shellCrossedFraction: number;
  webFractions: [number, number, number, number];
  /** Expansion history the N-body run must follow (first entry: the original parameters). */
  expansion?: ExpansionChange[];
}

/**
 * Large-scale structure in a periodic comoving box, using the Zel'dovich approximation
 * driven by the cosmology subsystem's linear growth factor D(a). See initial-conditions.ts
 * for the model and its limits. The field is a deterministic function of (seed, parameters,
 * config) so it is regenerated on restore instead of stored.
 */
export class StructureSubsystem implements Subsystem<StructureState> {
  readonly id = 'structure';
  readonly version = '1.0.0';
  readonly clock = 'cosmic';
  private state: StructureState;
  private fieldCache: ZeldovichField | null = null;
  private trajectoryCache = new Map<string, PMTrajectory>();
  /** Called during long N-body runs with a fraction in [0, 1]. */
  onProgress: ((label: string, fraction: number) => void) | null = null;

  constructor(
    private readonly cosmology: CosmologySubsystem,
    config: StructureConfig = DEFAULT_STRUCTURE_CONFIG,
  ) {
    if ((config.gridSize & (config.gridSize - 1)) !== 0 || config.gridSize < 4 || config.gridSize > 128) {
      throw new RangeError('gridSize must be a power of two between 4 and 128');
    }
    this.state = { config, fieldSeed: '', emitted: [], shellCrossedFraction: 0, webFractions: [1, 0, 0, 0], expansion: [{ a: 0, overrides: null }] };
  }

  /** True when particles follow the N-body solution. */
  get usesNBody(): boolean {
    const m = this.state.config.method ?? (this.state.config.gridSize <= 64 ? 'nbody' : 'zeldovich');
    return m === 'nbody';
  }

  private trajectoryKey(): string {
    return `${this.state.fieldSeed}|${this.state.config.gridSize}|${this.state.config.boxSize}|${JSON.stringify(this.state.expansion)}`;
  }

  /** Identifies the current N-body trajectory; changes when an intervention forces a new run. */
  get trajectoryVersion(): string {
    return this.usesNBody ? this.trajectoryKey() : 'zeldovich';
  }

  private modelFor(overrides: ExpansionChange['overrides']): FriedmannModel {
    const p: CosmologyParameters = this.cosmology.params;
    if (!overrides) return new FriedmannModel(p);
    const derived: DerivedParameters = { ...deriveParameters(p), omegaLambda: overrides.omegaLambda, omegaK: overrides.omegaK };
    return new FriedmannModel({ ...p, w: overrides.w, flat: false, omegaLambda: overrides.omegaLambda }, derived);
  }

  /** The N-body trajectory (computed on first use, a few seconds for 64³; cached per expansion history). */
  get trajectory(): PMTrajectory | null {
    if (!this.usesNBody) return null;
    const key = this.trajectoryKey();
    const hit = this.trajectoryCache.get(key);
    if (hit) return hit;
    const history = (this.state.expansion ?? [{ a: 0, overrides: null }]).map((h) => ({ a: h.a, model: this.modelFor(h.overrides) }));
    const pick = (a: number) => {
      let m = history[0].model;
      for (const h of history) if (h.a <= a) m = h.model;
      return m;
    };
    const original = history[0].model;
    const model: ExpansionModel = { E: (a) => pick(a).E(a), omegaM: original.params.omegaM, omegaR: original.derived.omegaR };
    // Stop before a turnaround (closed universes): the solver integrates in increasing a.
    let aEnd = NBODY_A_END;
    for (let a = NBODY_A_START; a < NBODY_A_END; a *= 1.01) {
      if (!(model.E(a) > 1e-4)) {
        aEnd = a / 1.02;
        break;
      }
    }
    const { n, boxSize } = { n: this.state.config.gridSize, boxSize: this.state.config.boxSize };
    const psi = initialDisplacement(new PowerSpectrum(this.cosmology.params), n, boxSize, Rng.fromSeed(this.state.fieldSeed));
    // Initial conditions use the original universe's growth (σ₈ is defined for it).
    const ic = linearGrowthHistory({ E: (a) => original.E(a), omegaM: model.omegaM, omegaR: model.omegaR }, [NBODY_A_START]);
    const t = runParticleMesh(psi, n, boxSize, model, {
      aStart: NBODY_A_START,
      aEnd: Math.max(aEnd, NBODY_A_START * 1.2),
      initialGrowth: { D: ic.D[0], f: ic.f[0] },
      onProgress: (f) => this.onProgress?.('Gravity simulation', f),
    });
    if (this.trajectoryCache.size >= 2) this.trajectoryCache.delete(this.trajectoryCache.keys().next().value!);
    this.trajectoryCache.set(key, t);
    return t;
  }

  /** Current comoving position (h⁻¹ Mpc, wrapped into the box) of the particle that started in cell idx. */
  particlePosition(idx: number): [number, number, number] {
    const n = this.state.config.gridSize;
    const L = this.state.config.boxSize;
    const cell = L / n;
    const i = Math.floor(idx / (n * n));
    const j = Math.floor(idx / n) % n;
    const k = idx % n;
    const q = [(i + 0.5) * cell, (j + 0.5) * cell, (k + 0.5) * cell];
    const wrap = (x: number) => ((x % L) + L) % L;
    const t = this.trajectory;
    if (t) {
      const { i0, i1, w, early } = trajectoryBracket(t, this.cosmology.scaleFactor);
      const s0 = t.displacement[i0];
      const s1 = t.displacement[i1];
      const d = (c: number) => ((early * ((1 - w) * s0[3 * idx + c] + w * s1[3 * idx + c])) / t.scale) * cell;
      return [wrap(q[0] + d(0)), wrap(q[1] + d(1)), wrap(q[2] + d(2))];
    }
    const D = this.cosmology.growthFactor;
    const f = this.field;
    return [wrap(q[0] + D * f.displacement[3 * idx]), wrap(q[1] + D * f.displacement[3 * idx + 1]), wrap(q[2] + D * f.displacement[3 * idx + 2])];
  }

  init(ctx: StepContext): void {
    if (!this.state.fieldSeed) this.state.fieldSeed = `ics-${ctx.rng.nextU32().toString(16)}-${ctx.rng.nextU32().toString(16)}`;
    this.updateStatistics(ctx);
  }

  /** The displacement/eigenvalue field (generated lazily, ~100 ms for 64³). */
  get field(): ZeldovichField {
    if (!this.fieldCache) {
      const spectrum = new PowerSpectrum(this.cosmology.params);
      const R = this.state.config.truncated ? nonlinearSmoothingRadius(spectrum) : 0;
      this.fieldCache = generateZeldovichField(spectrum, this.state.config.gridSize, this.state.config.boxSize, Rng.fromSeed(this.state.fieldSeed), R);
    }
    return this.fieldCache;
  }

  get config(): StructureConfig {
    return this.state.config;
  }

  step(ctx: StepContext): void {
    const hist = (this.state.expansion ??= [{ a: 0, overrides: null }]);
    const ov = this.cosmology.overrides;
    if (JSON.stringify(ov) !== JSON.stringify(hist[hist.length - 1].overrides)) {
      hist.push({ a: this.cosmology.scaleFactor, overrides: ov ? { ...ov } : null });
    }
    this.updateStatistics(ctx);
  }

  private updateStatistics(ctx: StepContext): void {
    const D = this.cosmology.growthFactor;
    const f = this.field;
    const n3 = f.n ** 3;
    const counts = [0, 0, 0, 0];
    let crossed = 0;
    for (let i = 0; i < n3; i++) {
      const l1 = f.eigenvalues[3 * i];
      counts[classifyCell(l1, f.eigenvalues[3 * i + 1], f.eigenvalues[3 * i + 2], D, this.state.config.webThreshold)]++;
      if (D * l1 >= 1) crossed++;
    }
    this.state.shellCrossedFraction = crossed / n3;
    this.state.webFractions = counts.map((c) => c / n3) as [number, number, number, number];
    if (crossed > 0 && !this.state.emitted.includes('first-shell-crossing')) {
      this.state.emitted.push('first-shell-crossing');
      ctx.emit({
        type: 'structure.first-shell-crossing',
        title: 'First collapsed structures (shell crossing)',
        kind: 'approximation',
        payload: {
          description:
            this.usesNBody
              ? 'Somewhere in the box, matter streams have crossed (D·λ₁ ≥ 1): the first "pancake" has collapsed. From here on the particle-mesh gravity solver, not linear theory, decides where matter goes.'
              : 'Somewhere in the box, matter streams have crossed (D·λ₁ ≥ 1): the first Zel’dovich "pancake" has collapsed. Beyond this point the Zel’dovich approximation is no longer accurate there (this universe uses the fast Zel’dovich mode, not the N-body solver).',
          growthFactor: D,
        },
      });
    }
    if (this.state.shellCrossedFraction > 0.01 && !this.state.emitted.includes('cosmic-web')) {
      this.state.emitted.push('cosmic-web');
      ctx.emit({
        type: 'structure.cosmic-web',
        title: 'Cosmic web emerges',
        kind: 'approximation',
        payload: {
          description: 'More than 1% of the volume has undergone shell crossing; sheets, filaments and knots are clearly defined.',
          growthFactor: D,
          webFractions: this.state.webFractions,
        },
      });
    }
  }

  snapshot(): StructureState {
    return structuredClone(this.state);
  }

  restore(s: StructureState): void {
    const regenerate = s.fieldSeed !== this.state.fieldSeed || s.config.gridSize !== this.state.config.gridSize || s.config.boxSize !== this.state.config.boxSize;
    this.state = structuredClone(s);
    this.state.expansion ??= [{ a: 0, overrides: null }];
    if (regenerate) this.fieldCache = null;
  }

  observables(): Record<string, Quantity> {
    const [v, s, f, k] = this.state.webFractions;
    const note = `Zel'dovich deformation eigenvalue count with threshold ${this.state.config.webThreshold}`;
    const model = 'cosmology.zeldovich';
    return {
      boxSize: quantity(this.state.config.boxSize, 'Mpc/h (comoving)', 'established', model),
      smoothingRadius: quantity(this.field.smoothingRadius, 'Mpc/h', 'approximation', 'cosmology.truncated-zeldovich', {
        note: 'Gaussian truncation scale where σ = 1 today (Coles, Melott & Shandarin 1993). 0 = untruncated.',
      }),
      particles: quantity(this.state.config.gridSize ** 3, '', 'established', model),
      voidFraction: quantity(v, '', 'approximation', model, { note }),
      sheetFraction: quantity(s, '', 'approximation', model, { note }),
      filamentFraction: quantity(f, '', 'approximation', model, { note }),
      knotFraction: quantity(k, '', 'approximation', model, { note }),
      shellCrossedFraction: quantity(this.state.shellCrossedFraction, '', 'approximation', model, {
        note: 'Fraction of cells where the Zel’dovich approximation has broken down (D·λ₁ ≥ 1).',
      }),
      ...this.nbodyObservables(),
      linearDeltaRms: quantity(this.field.stats.deltaRms * this.cosmology.growthFactor, '', 'approximation', model, {
        note: 'RMS linear overdensity on the grid scale; linear theory only.',
      }),
    };
  }

  private nbodyObservables(): Record<string, Quantity> {
    const t = this.usesNBody ? this.trajectory : null;
    if (!t) return {};
    const { i0, i1, w, early } = trajectoryBracket(t, this.cosmology.scaleFactor);
    const lerp = (arr: Float64Array) => (1 - w) * arr[i0] + w * arr[i1];
    const model = 'cosmology.particle-mesh';
    const note = `Particle-mesh N-body, ${t.n}³ particles, CIC mesh of ${(t.boxSize / t.n).toFixed(1)} h⁻¹ Mpc; integrated from z = ${(1 / t.a[0] - 1).toFixed(0)} to a = ${t.a[t.a.length - 1].toFixed(2)} in ${t.steps} steps.`;
    return {
      nonlinearDeltaRms: quantity(lerp(t.deltaRms) * early, '', 'approximation', model, { note: `RMS density contrast of the particles on the mesh (non-linear). ${note}` }),
      maxDensity: quantity(1 + (lerp(t.maxDensity) - 1) * early, '× mean', 'approximation', model, { note: `Densest mesh cell; limited by the mesh resolution. ${note}` }),
    };
  }

  diagnostics(): Diagnostic[] {
    if (this.usesNBody) {
      const cell = this.state.config.boxSize / this.state.config.gridSize;
      return [
        {
          subsystem: this.id,
          level: 'info',
          code: 'nbody-resolution',
          message: `Particle-mesh gravity resolves structure down to ≈ ${(2 * cell).toFixed(1)} h⁻¹ Mpc (2 mesh cells); smaller halos are not resolved.`,
          value: 2 * cell,
        },
      ];
    }
    const fr = this.state.shellCrossedFraction;
    return [
      {
        subsystem: this.id,
        level: fr > 0.1 ? 'warning' : 'info',
        code: 'zeldovich-validity',
        message:
          fr > 0.1
            ? `${(fr * 100).toFixed(1)}% of the box is past shell crossing; Zel'dovich positions are unreliable in collapsed regions.`
            : `Zel'dovich approximation valid in ${(100 - fr * 100).toFixed(1)}% of cells.`,
        value: fr,
      },
    ];
  }
}
