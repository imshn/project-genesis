import { Rng } from '@genesis/mathematics';
import { quantity, type Quantity } from '@genesis/core';
import type { Diagnostic, StepContext, Subsystem } from '@genesis/simulation';
import type { CosmologySubsystem } from './cosmology-subsystem.ts';
import { generateZeldovichField, classifyCell, nonlinearSmoothingRadius, type ZeldovichField } from './initial-conditions.ts';
import { PowerSpectrum } from './power-spectrum.ts';

export interface StructureConfig {
  /** Grid cells per side (power of two). Particles = n³. */
  readonly gridSize: number;
  /** Comoving box side, h⁻¹ Mpc. */
  readonly boxSize: number;
  /** Eigenvalue threshold for web classification. */
  readonly webThreshold: number;
  /** Use the truncated Zel'dovich approximation (recommended). */
  readonly truncated: boolean;
}

export const DEFAULT_STRUCTURE_CONFIG: StructureConfig = { gridSize: 64, boxSize: 256, webThreshold: 0.3, truncated: true };

export interface StructureState {
  config: StructureConfig;
  /** Seed for the Gaussian field; the field itself is regenerated, never saved. */
  fieldSeed: string;
  emitted: string[];
  shellCrossedFraction: number;
  webFractions: [number, number, number, number];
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

  constructor(
    private readonly cosmology: CosmologySubsystem,
    config: StructureConfig = DEFAULT_STRUCTURE_CONFIG,
  ) {
    if ((config.gridSize & (config.gridSize - 1)) !== 0 || config.gridSize < 4 || config.gridSize > 128) {
      throw new RangeError('gridSize must be a power of two between 4 and 128');
    }
    this.state = { config, fieldSeed: '', emitted: [], shellCrossedFraction: 0, webFractions: [1, 0, 0, 0] };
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
            'Somewhere in the box, matter streams have crossed (D·λ₁ ≥ 1): the first Zel’dovich "pancake" has collapsed. Beyond this point the Zel’dovich approximation is no longer accurate there; a gravitational N-body solver is planned.',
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
      linearDeltaRms: quantity(this.field.stats.deltaRms * this.cosmology.growthFactor, '', 'approximation', model, {
        note: 'RMS linear overdensity on the grid scale; linear theory only.',
      }),
    };
  }

  diagnostics(): Diagnostic[] {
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
