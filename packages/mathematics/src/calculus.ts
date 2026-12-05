/** Numerical differentiation and quadrature. */

/** Central difference f'(x) ≈ [f(x+h) − f(x−h)] / 2h, truncation error O(h²). */
export function derivative(f: (x: number) => number, x: number, h = 1e-5 * Math.max(1, Math.abs(x))): number {
  return (f(x + h) - f(x - h)) / (2 * h);
}

/**
 * Richardson-extrapolated central difference: combines step sizes h and h/2 to cancel
 * the O(h²) term, giving O(h⁴) truncation error.
 */
export function derivativeRichardson(f: (x: number) => number, x: number, h = 1e-3 * Math.max(1, Math.abs(x))): number {
  const d1 = derivative(f, x, h);
  const d2 = derivative(f, x, h / 2);
  return (4 * d2 - d1) / 3;
}

export function secondDerivative(f: (x: number) => number, x: number, h = 1e-4 * Math.max(1, Math.abs(x))): number {
  return (f(x + h) - 2 * f(x) + f(x - h)) / (h * h);
}

/** Composite trapezoidal rule, error O(h²). */
export function trapezoid(f: (x: number) => number, a: number, b: number, n = 1000): number {
  const h = (b - a) / n;
  let s = 0.5 * (f(a) + f(b));
  for (let i = 1; i < n; i++) s += f(a + i * h);
  return s * h;
}

/** Composite Simpson's rule (n even), error O(h⁴). */
export function simpson(f: (x: number) => number, a: number, b: number, n = 1000): number {
  if (n % 2) n++;
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}

export interface QuadratureResult {
  value: number;
  /** Estimated absolute error. */
  error: number;
  evaluations: number;
}

/**
 * Adaptive Simpson quadrature with Richardson error estimate (Lyness 1969).
 * Recursively bisects intervals until |S₂ − S₁|/15 < tol.
 * By default `tol` is *relative* to the magnitude ∫|f| (estimated with a coarse rule), so
 * integrals of very small or very large quantities get the same number of significant
 * digits. Pass `relative = false` for an absolute tolerance.
 */
export function adaptiveSimpson(
  f: (x: number) => number,
  a: number,
  b: number,
  tol = 1e-10,
  maxDepth = 50,
  relative = true,
): QuadratureResult {
  let evaluations = 0;
  const F = (x: number) => {
    evaluations++;
    return f(x);
  };
  let errorSum = 0;
  const recurse = (a: number, b: number, fa: number, fm: number, fb: number, whole: number, tol: number, depth: number): number => {
    const m = (a + b) / 2;
    const lm = (a + m) / 2;
    const rm = (m + b) / 2;
    const flm = F(lm);
    const frm = F(rm);
    const left = ((m - a) / 6) * (fa + 4 * flm + fm);
    const right = ((b - m) / 6) * (fm + 4 * frm + fb);
    const delta = left + right - whole;
    if (depth <= 0 || Math.abs(delta) <= 15 * tol) {
      errorSum += Math.abs(delta) / 15;
      return left + right + delta / 15;
    }
    return recurse(a, m, fa, flm, fm, left, tol / 2, depth - 1) + recurse(m, b, fm, frm, fb, right, tol / 2, depth - 1);
  };
  const fa = F(a);
  const fb = F(b);
  const fm = F((a + b) / 2);
  const whole = ((b - a) / 6) * (fa + 4 * fm + fb);
  if (relative) {
    const scale = Math.abs(simpson((x) => Math.abs(F(x)), a, b, 32));
    tol *= scale > 0 ? scale : 1;
  }
  const value = recurse(a, b, fa, fm, fb, whole, tol, maxDepth);
  return { value, error: errorSum, evaluations };
}

// 7-point Gauss–Legendre nodes and weights on [−1, 1].
const GL7_X = [0, 0.4058451513773972, -0.4058451513773972, 0.7415311855993945, -0.7415311855993945, 0.9491079123427585, -0.9491079123427585];
const GL7_W = [0.4179591836734694, 0.3818300505051189, 0.3818300505051189, 0.2797053914892766, 0.2797053914892766, 0.1294849661688697, 0.1294849661688697];

/** Composite 7-point Gauss–Legendre quadrature (exact for polynomials of degree ≤ 13 per panel). */
export function gaussLegendre(f: (x: number) => number, a: number, b: number, panels = 16): number {
  const h = (b - a) / panels;
  let s = 0;
  for (let p = 0; p < panels; p++) {
    const mid = a + (p + 0.5) * h;
    for (let i = 0; i < 7; i++) s += GL7_W[i] * f(mid + 0.5 * h * GL7_X[i]);
  }
  return s * 0.5 * h;
}
