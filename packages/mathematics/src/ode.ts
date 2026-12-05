/**
 * Ordinary differential equation solvers for systems y' = f(t, y).
 * State vectors are Float64Array; derivative functions write into an output buffer to
 * avoid allocation in hot loops.
 */

export type Derivative = (t: number, y: Float64Array, dydt: Float64Array) => void;

/** Explicit (forward) Euler, first order. Conditionally stable: |1 + hλ| ≤ 1. */
export function eulerStep(f: Derivative, t: number, y: Float64Array, h: number, out = new Float64Array(y.length)): Float64Array {
  const k = new Float64Array(y.length);
  f(t, y, k);
  for (let i = 0; i < y.length; i++) out[i] = y[i] + h * k[i];
  return out;
}

/** Classical fourth-order Runge–Kutta. Local error O(h⁵), global O(h⁴). */
export function rk4Step(f: Derivative, t: number, y: Float64Array, h: number, out = new Float64Array(y.length)): Float64Array {
  const n = y.length;
  const k1 = new Float64Array(n);
  const k2 = new Float64Array(n);
  const k3 = new Float64Array(n);
  const k4 = new Float64Array(n);
  const tmp = new Float64Array(n);
  f(t, y, k1);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + 0.5 * h * k1[i];
  f(t + 0.5 * h, tmp, k2);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + 0.5 * h * k2[i];
  f(t + 0.5 * h, tmp, k3);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + h * k3[i];
  f(t + h, tmp, k4);
  for (let i = 0; i < n; i++) out[i] = y[i] + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
}

/**
 * Mechanical systems with position x, velocity v and acceleration a(x, v, t).
 * Used for particle and orbital dynamics where symplectic integrators conserve energy
 * far better than general-purpose RK methods over long times.
 */
export type Acceleration = (t: number, x: Float64Array, v: Float64Array, a: Float64Array) => void;

/** Semi-implicit (symplectic) Euler: v ← v + h a(x); x ← x + h v. First order, symplectic. */
export function semiImplicitEulerStep(acc: Acceleration, t: number, x: Float64Array, v: Float64Array, h: number): void {
  const a = new Float64Array(x.length);
  acc(t, x, v, a);
  for (let i = 0; i < x.length; i++) {
    v[i] += h * a[i];
    x[i] += h * v[i];
  }
}

/** Velocity Verlet: second order, symplectic, time-reversible (for velocity-independent forces). */
export function velocityVerletStep(acc: Acceleration, t: number, x: Float64Array, v: Float64Array, h: number): void {
  const n = x.length;
  const a0 = new Float64Array(n);
  const a1 = new Float64Array(n);
  acc(t, x, v, a0);
  for (let i = 0; i < n; i++) x[i] += h * v[i] + 0.5 * h * h * a0[i];
  acc(t + h, x, v, a1);
  for (let i = 0; i < n; i++) v[i] += 0.5 * h * (a0[i] + a1[i]);
}

export interface AdaptiveOptions {
  relTol?: number;
  absTol?: number;
  initialStep?: number;
  minStep?: number;
  maxStep?: number;
  maxSteps?: number;
}

export interface AdaptiveResult {
  y: Float64Array;
  t: number;
  acceptedSteps: number;
  rejectedSteps: number;
  /** Suggested step size to continue integration. */
  nextStep: number;
  /** Largest normalised local error estimate among accepted steps (≤ 1 means within tolerance). */
  maxErrorRatio: number;
}

// Dormand–Prince 5(4) Butcher tableau.
const DP_C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
const DP_A = [
  [],
  [1 / 5],
  [3 / 40, 9 / 40],
  [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
];
const DP_B5 = [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0];
const DP_B4 = [5179 / 57600, 0, 7571 / 16695, 393 / 640, -92097 / 339200, 187 / 2100, 1 / 40];

/**
 * Adaptive Dormand–Prince RK5(4) integration from t0 to t1 with embedded error estimate
 * and standard step-size control (Hairer, Nørsett & Wanner, "Solving ODEs I", §II.4).
 * Integration direction may be negative (t1 < t0).
 */
export function integrateAdaptive(f: Derivative, t0: number, y0: Float64Array, t1: number, opts: AdaptiveOptions = {}): AdaptiveResult {
  const relTol = opts.relTol ?? 1e-9;
  const absTol = opts.absTol ?? 1e-12;
  const maxSteps = opts.maxSteps ?? 100000;
  const dir = Math.sign(t1 - t0) || 1;
  const span = Math.abs(t1 - t0);
  const maxStep = opts.maxStep ?? span;
  const minStep = opts.minStep ?? span * 1e-14;
  let h = Math.min(opts.initialStep ?? span / 100, maxStep) || maxStep;
  const n = y0.length;
  let y = Float64Array.from(y0);
  let t = t0;
  const k = Array.from({ length: 7 }, () => new Float64Array(n));
  const tmp = new Float64Array(n);
  const y5 = new Float64Array(n);
  let accepted = 0;
  let rejected = 0;
  let maxErrorRatio = 0;
  if (span === 0) return { y, t, acceptedSteps: 0, rejectedSteps: 0, nextStep: h, maxErrorRatio: 0 };

  while (dir * (t1 - t) > 0) {
    if (accepted + rejected >= maxSteps) throw new Error(`integrateAdaptive: exceeded ${maxSteps} steps`);
    if (h > Math.abs(t1 - t)) h = Math.abs(t1 - t);
    const hs = dir * h;
    f(t, y, k[0]);
    for (let s = 1; s < 7; s++) {
      for (let i = 0; i < n; i++) {
        let acc = y[i];
        for (let j = 0; j < s; j++) acc += hs * DP_A[s][j] * k[j][i];
        tmp[i] = acc;
      }
      f(t + DP_C[s] * hs, tmp, k[s]);
    }
    let errNorm = 0;
    for (let i = 0; i < n; i++) {
      let s5 = 0;
      let s4 = 0;
      for (let j = 0; j < 7; j++) {
        s5 += DP_B5[j] * k[j][i];
        s4 += DP_B4[j] * k[j][i];
      }
      y5[i] = y[i] + hs * s5;
      const sc = absTol + relTol * Math.max(Math.abs(y[i]), Math.abs(y5[i]));
      errNorm += ((hs * (s5 - s4)) / sc) ** 2;
    }
    errNorm = Math.sqrt(errNorm / n);
    if (errNorm <= 1 || h <= minStep) {
      t += hs;
      y = Float64Array.from(y5);
      accepted++;
      if (errNorm > maxErrorRatio) maxErrorRatio = errNorm;
    } else {
      rejected++;
    }
    const factor = errNorm === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * Math.pow(errNorm, -1 / 5)));
    h = Math.min(maxStep, Math.max(minStep, h * factor));
  }
  return { y, t: t1, acceptedSteps: accepted, rejectedSteps: rejected, nextStep: h, maxErrorRatio };
}

/**
 * Stability analysis for the linear test equation y' = λy: the amplification factor R(z),
 * z = hλ, such that y_{n+1} = R(z) y_n. A method is stable for z where |R(z)| ≤ 1.
 */
export function amplificationFactor(method: 'euler' | 'rk4' | 'implicit-euler', zRe: number, zIm = 0): number {
  const z = { re: zRe, im: zIm };
  const mul = (a: typeof z, b: typeof z) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
  switch (method) {
    case 'euler':
      return Math.hypot(1 + z.re, z.im);
    case 'implicit-euler':
      return 1 / Math.hypot(1 - z.re, z.im);
    case 'rk4': {
      const z2 = mul(z, z);
      const z3 = mul(z2, z);
      const z4 = mul(z3, z);
      return Math.hypot(1 + z.re + z2.re / 2 + z3.re / 6 + z4.re / 24, z.im + z2.im / 2 + z3.im / 6 + z4.im / 24);
    }
  }
}
