/**
 * Numerical precision management.
 * JavaScript numbers are IEEE-754 binary64: 53-bit significand, ε = 2^-52 ≈ 2.22e-16.
 */

export const MACHINE_EPSILON = Number.EPSILON;

/** Unit in the last place: spacing between x and the next larger representable double. */
export function ulp(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const ax = Math.abs(x);
  if (ax === 0) return Number.MIN_VALUE;
  const exp = Math.floor(Math.log2(ax));
  const u = Math.pow(2, exp - 52);
  return Math.max(u, Number.MIN_VALUE);
}

export function relativeError(approx: number, exact: number): number {
  if (exact === 0) return Math.abs(approx);
  return Math.abs((approx - exact) / exact);
}

export function nearlyEqual(a: number, b: number, relTol = 1e-12, absTol = 0): boolean {
  return Math.abs(a - b) <= Math.max(absTol, relTol * Math.max(Math.abs(a), Math.abs(b)));
}

/**
 * Smallest resolvable increment for a quantity of magnitude `x`, e.g. how finely a clock
 * storing seconds can tick at time x. Used by diagnostics to warn when a timestep would
 * be lost to round-off.
 */
export function resolvableIncrement(x: number): number {
  return ulp(x);
}

/** True if adding `dx` to `x` would be (partly) lost to rounding at the given tolerance. */
export function incrementLostToRounding(x: number, dx: number, tolerance = 1e-9): boolean {
  if (dx === 0) return false;
  const realized = x + dx - x;
  return Math.abs(realized - dx) > tolerance * Math.abs(dx);
}
