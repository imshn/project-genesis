import { brent, integrateAdaptive, type Derivative } from '@genesis/mathematics';
import { C, GYR, MPC, quantity, type ModelKind, type Quantity } from '@genesis/core';
import type { Diagnostic, InterventionSpec, StepContext, Subsystem } from '@genesis/simulation';
import { FriedmannModel } from './friedmann.ts';
import { deriveParameters, validateParameters, type CosmologyParameters, type DerivedParameters } from './parameters.ts';

/** Indices into the ODE state vector. */
const A = 0;
const AP = 1; // da/dτ
const D = 2; // growth factor (unnormalised)
const DP = 3; // dD/dτ
const CHI = 4; // comoving particle horizon in c/H₀

export interface CosmologyState {
  params: CosmologyParameters;
  /** Present when an intervention altered Ω_Λ / w (and therefore curvature). */
  overrides: { omegaLambda: number; omegaK: number; w: number } | null;
  aStart: number;
  tau: number;
  y: number[];
  /** D at a = 1 for the unperturbed parameters; used to normalise D(1) = 1. */
  growthNorm: number;
  emitted: string[];
  ended: boolean;
  maxErrorRatio: number;
}

interface EpochDef {
  readonly key: string;
  readonly title: string;
  readonly kind: ModelKind;
  readonly describe: string;
  /** Sign-change function of the state; event fires when it crosses from + to − (or − to + if rising). */
  readonly g: (y: Float64Array, m: FriedmannModel, s: CosmologyState) => number;
  readonly rising?: boolean;
  readonly requires?: string;
}

const EPOCHS: readonly EpochDef[] = [
  {
    key: 'radiation-matter-equality',
    title: 'Matter–radiation equality',
    kind: 'established',
    describe: 'Matter density overtakes radiation density (Ω_m a⁻³ = Ω_r a⁻⁴). Structure growth speeds up.',
    g: (y, m) => m.derived.omegaR - m.params.omegaM * y[A],
  },
  {
    key: 'photon-decoupling',
    title: 'Photon decoupling (CMB released)',
    kind: 'approximation',
    describe:
      'Radiation temperature falls below 3000 K, the approximate temperature at which hydrogen recombines and the universe becomes transparent. Approximation: a Saha/Peebles recombination model is not yet implemented.',
    g: (y, m) => m.temperature(y[A]) - 3000,
  },
  {
    key: 'matter-dark-energy-equality',
    title: 'Dark energy overtakes matter',
    kind: 'established',
    describe: 'Dark-energy density exceeds matter density.',
    g: (y, m) => m.params.omegaM / y[A] ** 3 - m.derived.omegaLambda * Math.pow(y[A], -3 * (1 + m.params.w)),
  },
  {
    key: 'acceleration-onset',
    title: 'Expansion begins to accelerate',
    kind: 'established',
    describe: 'The deceleration parameter q changes sign: ä > 0.',
    g: (y, m) => -m.accelerationOverA(y[A]),
  },
  {
    key: 'present-epoch',
    title: 'Reference epoch (a = 1)',
    kind: 'established',
    describe: 'The scale factor reaches 1: the CMB temperature equals the chosen T₀. Our universe reaches this point today.',
    g: (y) => 1 - y[A],
  },
  {
    key: 'turnaround',
    title: 'Expansion halts: turnaround',
    kind: 'established',
    describe: 'ȧ = 0. Gravity has won; the universe begins to contract.',
    g: (y) => y[AP],
  },
  {
    key: 'big-crunch',
    title: 'Big Crunch',
    kind: 'approximation',
    describe: 'The scale factor returns to its starting value. Physics beyond this point (quantum gravity) is unknown; the simulation ends.',
    g: (y, _m, s) => y[A] - s.aStart,
    requires: 'turnaround',
  },
];

/**
 * Homogeneous background cosmology subsystem. Integrates, in τ = H₀t,
 *   a'' = a · (ä/(aH₀²)),  D'' = −2(a'/a)D' + (3/2)Ω_m a⁻³ D,  χ' = 1/a
 * with adaptive Dormand–Prince RK5(4). Using the second-order (acceleration) equation
 * instead of a' = aE(a) lets recollapsing universes turn around naturally; the first
 * Friedmann equation is then monitored as a constraint (see diagnostics).
 */
export class CosmologySubsystem implements Subsystem<CosmologyState> {
  readonly id = 'cosmology';
  readonly version = '1.0.0';
  readonly clock = 'cosmic';
  private state: CosmologyState;
  private model: FriedmannModel;
  private derivative: Derivative;

  constructor(params: CosmologyParameters, aStart = 1e-6) {
    validateParameters(params);
    this.state = CosmologySubsystem.initialState(params, aStart);
    this.model = this.buildModel();
    this.derivative = this.buildDerivative();
    this.state.growthNorm = this.computeGrowthNorm();
  }

  static initialState(params: CosmologyParameters, aStart: number): CosmologyState {
    const model = new FriedmannModel(params);
    const tau = model.earlyTau(aStart);
    const ap = aStart * model.E(aStart);
    const { omegaR } = model.derived;
    // Growing mode at the start: Meszaros solution D ∝ 1 + 3a/(2a_eq) in radiation era.
    let d: number;
    let dp: number;
    if (omegaR > 0) {
      const aEq = omegaR / params.omegaM;
      d = 1 + (1.5 * aStart) / aEq;
      dp = (1.5 / aEq) * ap;
    } else {
      d = aStart;
      dp = ap;
    }
    return {
      params,
      overrides: null,
      aStart,
      tau,
      y: [aStart, ap, d, dp, model.earlyHorizon(aStart)],
      growthNorm: 1,
      emitted: [],
      ended: false,
      maxErrorRatio: 0,
    };
  }

  /** Simulated seconds at which this subsystem starts. */
  get startTimeSeconds(): number {
    return this.state.tau / this.model.derived.h0PerSecond;
  }

  get params(): CosmologyParameters {
    return this.state.params;
  }

  /** Expansion parameters changed by interventions (null = original). */
  get overrides(): { omegaLambda: number; omegaK: number; w: number } | null {
    return this.state.overrides;
  }

  get friedmann(): FriedmannModel {
    return this.model;
  }

  get scaleFactor(): number {
    return this.state.y[A];
  }

  /** Linear growth factor normalised to D(a = 1) = 1 for the original parameters. */
  get growthFactor(): number {
    return this.state.y[D] / this.state.growthNorm;
  }

  get tau(): number {
    return this.state.tau;
  }

  get ended(): boolean {
    return this.state.ended;
  }

  get timeSeconds(): number {
    return this.state.tau / this.model.derived.h0PerSecond;
  }

  step(ctx: StepContext, dt: number): void {
    if (this.state.ended) return;
    const h0 = this.model.derived.h0PerSecond;
    const tau0 = this.state.tau;
    const r = this.integrate(tau0, Float64Array.from(this.state.y), tau0 + dt * h0, (tA, yA, tB, yB) => {
      // Epoch detection per segment: segments are short (≤ 5% change in a), so each
      // monitored function crosses zero at most once inside one.
      const crossings: { epoch: EpochDef; tau: number }[] = [];
      for (const epoch of EPOCHS) {
        if (this.state.emitted.includes(epoch.key)) continue;
        if (epoch.requires && !this.state.emitted.includes(epoch.requires)) continue;
        if (epoch.g(yA, this.model, this.state) > 0 && epoch.g(yB, this.model, this.state) <= 0) {
          const f = (t: number) => epoch.g(this.integrateRaw(tA, yA, t), this.model, this.state);
          crossings.push({ epoch, tau: brent(f, tA, tB, 1e-13) });
        }
      }
      crossings.sort((p, q) => p.tau - q.tau);
      for (const { epoch, tau } of crossings) {
        const ys = this.integrateRaw(tA, yA, tau);
        this.state.emitted.push(epoch.key);
        ctx.emit({
          type: `cosmology.${epoch.key}`,
          title: epoch.title,
          kind: epoch.kind,
          time: tau / h0,
          payload: {
            description: epoch.describe,
            scaleFactor: ys[A],
            redshift: 1 / ys[A] - 1,
            temperatureK: this.model.temperature(ys[A]),
            ageGyr: tau / h0 / GYR,
          },
        });
      }
    });
    this.state.maxErrorRatio = Math.max(this.state.maxErrorRatio, r.maxErrorRatio);
    this.state.y = Array.from(r.y);
    this.state.tau = r.tau;
    if (r.crunched) {
      this.state.ended = true;
      ctx.limitClock(r.tau / h0);
    }
  }

  snapshot(): CosmologyState {
    return structuredClone(this.state);
  }

  restore(s: CosmologyState): void {
    this.state = structuredClone(s);
    this.model = this.buildModel();
    this.derivative = this.buildDerivative();
  }

  observables(): Record<string, Quantity> {
    const m = this.model;
    const a = this.state.y[A];
    const ap = this.state.y[AP];
    const H = (ap / a) * m.params.h0; // signed Hubble rate in km/s/Mpc
    const f = m.densityFractions(a);
    const model = 'cosmology.friedmann';
    const note = 'Friedmann equations integrated numerically (RK5(4), rel. tol 1e-10).';
    return {
      age: quantity(this.timeSeconds / GYR, 'Gyr', 'established', model, { note }),
      scaleFactor: quantity(a, '', 'established', model, { note }),
      redshift: quantity(1 / a - 1, '', 'established', model),
      hubble: quantity(H, 'km/s/Mpc', 'established', model),
      temperature: quantity(m.temperature(a), 'K', 'established', 'cosmology.adiabatic-cooling', { note: 'T = T₀/a for a blackbody in an expanding universe' }),
      criticalDensity: quantity(m.criticalDensity(a), 'kg/m³', 'established', model),
      omegaMatter: quantity(f.matter, '', 'established', model),
      omegaRadiation: quantity(f.radiation, '', 'established', model),
      omegaDarkEnergy: quantity(f.darkEnergy, '', this.state.overrides ? 'fictional' : 'established', model, {
        note: this.state.overrides ? 'Altered by a player intervention' : 'Cosmological constant (w = −1) or constant-w fluid',
      }),
      omegaCurvature: quantity(f.curvature, '', 'established', model),
      deceleration: quantity(m.deceleration(a), '', 'established', model),
      growthFactor: quantity(this.growthFactor, '', 'approximation', 'cosmology.linear-growth', {
        note: 'Linear theory, pressureless matter, sub-horizon scales. Normalised to D(a=1) = 1.',
      }),
      particleHorizon: quantity((this.state.y[CHI] * C) / 1000 / m.params.h0 / 1000, 'Gpc (comoving)', 'established', model, {
        note: 'Comoving distance light has travelled since the start of the simulation (radiation-era start analytic).',
      }),
      hubbleRadius: quantity(m.hubbleRadiusMpc(a) / 1000, 'Gpc', 'established', model),
    };
  }

  diagnostics(): Diagnostic[] {
    const a = this.state.y[A];
    const ap = this.state.y[AP];
    const target = a * a * this.model.E(a) ** 2;
    const residual = Math.abs(ap * ap - target) / Math.max(target, 1e-300);
    const out: Diagnostic[] = [
      {
        subsystem: this.id,
        level: residual > 1e-6 ? 'warning' : 'info',
        code: 'friedmann-constraint',
        message: `First Friedmann equation relative residual ${residual.toExponential(2)}`,
        value: residual,
      },
      {
        subsystem: this.id,
        level: this.state.maxErrorRatio > 1 ? 'warning' : 'info',
        code: 'integrator-error',
        message: `Max normalised local error ${this.state.maxErrorRatio.toFixed(3)} (≤ 1 is within tolerance)`,
        value: this.state.maxErrorRatio,
      },
    ];
    return out;
  }

  interventions(): InterventionSpec[] {
    return [
      {
        key: 'omegaLambda',
        label: 'Dark-energy density Ω_Λ',
        unit: '',
        min: -0.5,
        max: 3,
        kind: 'fictional',
        note: 'Instantly changes the vacuum energy. No known physical process does this; spatial curvature is re-derived so the Friedmann constraint still holds.',
      },
      {
        key: 'w',
        label: 'Dark-energy equation of state w',
        unit: '',
        min: -2,
        max: -1 / 3,
        kind: 'fictional',
        note: 'Changes how dark-energy density scales with expansion. w < −1 ("phantom") can lead to a Big Rip.',
      },
    ];
  }

  applyIntervention(key: string, value: number): void {
    const a = this.state.y[A];
    const ap = this.state.y[AP];
    const d = this.model.derived;
    const current = this.state.overrides ?? { omegaLambda: d.omegaLambda, omegaK: d.omegaK, w: this.state.params.w };
    const next = { ...current, [key]: value };
    // Choose Ω_k so that a'² = a² E²(a) still holds at the current a with the current a'.
    next.omegaK = ap * ap - (d.omegaR / (a * a) + this.state.params.omegaM / a + next.omegaLambda * Math.pow(a, -1 - 3 * next.w));
    this.state.overrides = next;
    this.model = this.buildModel();
    this.derivative = this.buildDerivative();
  }

  private buildModel(): FriedmannModel {
    const p = this.state.params;
    const o = this.state.overrides;
    if (!o) return new FriedmannModel(p);
    const base = deriveParameters(p);
    const derived: DerivedParameters = { ...base, omegaLambda: o.omegaLambda, omegaK: o.omegaK };
    return new FriedmannModel({ ...p, w: o.w, flat: false, omegaLambda: o.omegaLambda }, derived);
  }

  private buildDerivative(): Derivative {
    const m = this.model;
    const omegaM = m.params.omegaM;
    return (_t, y, dy) => {
      const a = y[A];
      dy[A] = y[AP];
      dy[AP] = a * m.accelerationOverA(a);
      dy[D] = y[DP];
      dy[DP] = -2 * (y[AP] / a) * y[DP] + 1.5 * (omegaM / (a * a * a)) * y[D];
      dy[CHI] = 1 / a;
    };
  }

  /**
   * Integrate from tau0 to tau1 in short segments (≤ 5% change in a, ≤ 0.02 Hubble times)
   * and project a' back onto the Friedmann constraint a' = ±aE(a) after each segment.
   *
   * Why: in the second-order formulation an error in a' acts like spurious curvature, whose
   * relative weight grows ∝ a; integrating from a = 10⁻⁶ would amplify a 10⁻¹⁰ local error to
   * ~10⁻⁴ by today. Projection (constraint stabilisation) removes that drift. It is skipped
   * near turnaround, where E² → 0 and the sign of a' carries the physics.
   * Integration stops early if the universe recollapses to its starting scale factor.
   */
  private integrate(
    tau0: number,
    y0: Float64Array,
    tau1: number,
    onSegment?: (tA: number, yA: Float64Array, tB: number, yB: Float64Array) => void,
  ): { y: Float64Array; tau: number; maxErrorRatio: number; crunched: boolean } {
    let t = tau0;
    let y: Float64Array = Float64Array.from(y0);
    let maxErrorRatio = 0;
    while (t < tau1) {
      const a = y[A];
      const ap = y[AP];
      const seg = Math.min(tau1 - t, 0.02, (0.05 * a) / Math.max(Math.abs(ap), 1e-300));
      const tNext = tau1 - t - seg < 1e-15 * Math.abs(tau1) ? tau1 : t + seg;
      const r = integrateAdaptive(this.derivative, t, y, tNext, { relTol: 1e-11, absTol: 1e-30, maxSteps: 100_000 });
      maxErrorRatio = Math.max(maxErrorRatio, r.maxErrorRatio);
      let yNext = r.y;
      if (yNext[AP] < 0 && yNext[A] <= this.state.aStart) {
        // Recollapse reached the starting scale factor: stop exactly there (Big Crunch).
        const tc = brent((tt) => this.integrateRaw(t, y, tt)[A] - this.state.aStart, t, tNext, 1e-14);
        yNext = this.integrateRaw(t, y, tc);
        onSegment?.(t, y, tc, yNext);
        return { y: yNext, tau: tc, maxErrorRatio, crunched: true };
      }
      this.project(yNext);
      onSegment?.(t, y, tNext, yNext);
      y = yNext;
      t = tNext;
    }
    return { y, tau: tau1, maxErrorRatio, crunched: false };
  }

  /** Single unprojected adaptive integration (used inside one short segment). */
  private integrateRaw(tau0: number, y0: Float64Array, tau1: number): Float64Array {
    return integrateAdaptive(this.derivative, tau0, y0, tau1, { relTol: 1e-11, absTol: 1e-30, maxSteps: 100_000 }).y;
  }

  private project(y: Float64Array): void {
    const a = y[A];
    const m = this.model;
    const d = m.derived;
    const terms = [d.omegaR / a ** 4, m.params.omegaM / a ** 3, d.omegaK / (a * a), d.omegaLambda * Math.pow(a, -3 * (1 + m.params.w))];
    const e2v = terms.reduce((s, v) => s + v, 0);
    const scale = terms.reduce((s, v) => s + Math.abs(v), 0);
    if (e2v > 1e-6 * scale) y[AP] = Math.sign(y[AP] || 1) * a * Math.sqrt(e2v);
  }

  private computeGrowthNorm(): number {
    const tau1 = this.model.tauOfA(1);
    if (tau1 <= this.state.tau) return this.state.y[D];
    return this.integrate(this.state.tau, Float64Array.from(this.state.y), tau1).y[D];
  }
}

/** Seconds ↔ Gyr convenience for UI layers. */
export const secondsToGyr = (s: number): number => s / GYR;
export const gyrToSeconds = (g: number): number => g * GYR;
export const MPC_IN_M = MPC;
