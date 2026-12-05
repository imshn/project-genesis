import { R_GAS } from './thermo.ts';

/** Arrhenius rate constant k = A exp(−Ea/RT). ESTABLISHED empirical law; Ea in kJ/mol. */
export function arrhenius(A: number, EaKJ: number, temperature: number): number {
  return A * Math.exp((-EaKJ * 1000) / (R_GAS * temperature));
}

export interface ElementaryStep {
  /** Stoichiometry: species → count consumed. */
  readonly reactants: Readonly<Record<string, number>>;
  readonly products: Readonly<Record<string, number>>;
  /** Rate constant in units consistent with concentrations (mol/L and s). */
  readonly k: number;
}

export interface KineticsResult {
  readonly times: Float64Array;
  readonly species: readonly string[];
  /** concentrations[s][i] at times[i]. */
  readonly concentrations: Float64Array[];
}

/**
 * Integrates mass-action kinetics d[c]/dt = Σ ν·k·Π[c]^order for a network of elementary steps
 * with classical RK4 and step halving when a concentration would go negative.
 * ESTABLISHED (law of mass action for elementary reactions, ideal dilute solution / gas).
 */
export function integrateKinetics(steps: readonly ElementaryStep[], initial: Record<string, number>, tEnd: number, samples = 200): KineticsResult {
  const species = [...new Set([...Object.keys(initial), ...steps.flatMap((s) => [...Object.keys(s.reactants), ...Object.keys(s.products)])])];
  const idx = new Map(species.map((s, i) => [s, i]));
  const compiled = steps.map((s) => ({
    k: s.k,
    r: Object.entries(s.reactants).map(([k, v]) => [idx.get(k)!, v] as const),
    p: Object.entries(s.products).map(([k, v]) => [idx.get(k)!, v] as const),
  }));
  const deriv = (c: Float64Array, out: Float64Array) => {
    out.fill(0);
    for (const st of compiled) {
      let rate = st.k;
      for (const [i, n] of st.r) rate *= Math.pow(Math.max(c[i], 0), n);
      for (const [i, n] of st.r) out[i] -= n * rate;
      for (const [i, n] of st.p) out[i] += n * rate;
    }
  };
  const n = species.length;
  let c: Float64Array = new Float64Array(species.map((s) => initial[s] ?? 0));
  const times = new Float64Array(samples + 1);
  const conc = species.map(() => new Float64Array(samples + 1));
  const record = (j: number, t: number) => {
    times[j] = t;
    for (let i = 0; i < n; i++) conc[i][j] = c[i];
  };
  record(0, 0);
  const k1 = new Float64Array(n), k2 = new Float64Array(n), k3 = new Float64Array(n), k4 = new Float64Array(n), tmp = new Float64Array(n);
  let t = 0;
  let h = tEnd / samples / 16;
  for (let j = 1; j <= samples; j++) {
    const target = (tEnd * j) / samples;
    while (t < target - 1e-15 * tEnd) {
      const dt = Math.min(h, target - t);
      deriv(c, k1);
      for (let i = 0; i < n; i++) tmp[i] = c[i] + 0.5 * dt * k1[i];
      deriv(tmp, k2);
      for (let i = 0; i < n; i++) tmp[i] = c[i] + 0.5 * dt * k2[i];
      deriv(tmp, k3);
      for (let i = 0; i < n; i++) tmp[i] = c[i] + dt * k3[i];
      deriv(tmp, k4);
      const next: Float64Array = new Float64Array(n);
      let bad = false;
      for (let i = 0; i < n; i++) {
        next[i] = c[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
        if (next[i] < -1e-12 * (1 + Math.abs(c[i]))) bad = true;
      }
      if (bad && dt > 1e-12 * tEnd) {
        h = dt / 2;
        continue;
      }
      c = next;
      t += dt;
    }
    record(j, t);
  }
  return { times, species, concentrations: conc };
}
