import type { Quantity } from '@genesis/core';
import type { StepContext, Subsystem } from '@genesis/simulation';
import type { CosmologySubsystem } from '@genesis/cosmology';
import { bbnValidity, primordialAbundances, primordialQuantities, type PrimordialAbundances } from './bbn.ts';

/**
 * Records the primordial composition produced by Big Bang nucleosynthesis (≈ 3–20 minutes after
 * the Big Bang, before the simulation's start at a = 10⁻⁶). Stateless apart from the emitted flag:
 * the abundances are a function of Ω_b h² and N_eff.
 */
export class NucleosynthesisSubsystem implements Subsystem<{ emitted: boolean }> {
  readonly id = 'nucleosynthesis';
  readonly version = '1.0.0';
  readonly clock = 'cosmic';
  private emitted = false;
  readonly abundances: PrimordialAbundances;
  private readonly valid: boolean;

  constructor(private readonly cosmology: CosmologySubsystem) {
    const p = cosmology.params;
    const obh2 = p.omegaB * (p.h0 / 100) ** 2;
    this.abundances = primordialAbundances(obh2, p.nEff);
    this.valid = bbnValidity(obh2);
  }

  init(ctx: StepContext): void {
    if (this.emitted) return;
    this.emitted = true;
    const a = this.abundances;
    ctx.emit({
      type: 'astro.bbn',
      title: 'Big Bang nucleosynthesis: the first nuclei',
      kind: 'approximation',
      time: this.cosmology.startTimeSeconds,
      payload: {
        description: `In the first ~20 minutes protons and neutrons fused into light nuclei: ${(a.heliumMassFraction * 100).toFixed(1)}% helium-4 by mass, D/H = ${a.deuteriumToHydrogen.toExponential(2)}, ⁷Li/H = ${a.lithium7ToHydrogen.toExponential(2)}. Everything heavier must be made in stars.${this.valid ? '' : ' (Baryon density outside the fit range: values extrapolated.)'}`,
      },
    });
  }

  step(): void {}

  snapshot() {
    return { emitted: this.emitted };
  }

  restore(s: { emitted: boolean }): void {
    this.emitted = s.emitted;
  }

  observables(): Record<string, Quantity> {
    return primordialQuantities(this.abundances, this.valid);
  }
}
