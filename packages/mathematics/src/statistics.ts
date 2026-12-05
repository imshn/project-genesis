/** Descriptive statistics and numerically careful accumulation. */

/** Kahan–Babuška (Neumaier) compensated summation. */
export function compensatedSum(values: Iterable<number>): number {
  let sum = 0;
  let c = 0;
  for (const v of values) {
    const t = sum + v;
    if (Math.abs(sum) >= Math.abs(v)) c += sum - t + v;
    else c += v - t + sum;
    sum = t;
  }
  return sum + c;
}

/** Welford's online algorithm for mean and variance. */
export class RunningStats {
  count = 0;
  mean = 0;
  private m2 = 0;
  min = Infinity;
  max = -Infinity;

  push(x: number): void {
    this.count++;
    const delta = x - this.mean;
    this.mean += delta / this.count;
    this.m2 += delta * (x - this.mean);
    if (x < this.min) this.min = x;
    if (x > this.max) this.max = x;
  }

  /** Unbiased sample variance. */
  get variance(): number {
    return this.count > 1 ? this.m2 / (this.count - 1) : 0;
  }

  get stdDev(): number {
    return Math.sqrt(this.variance);
  }
}

export function mean(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i];
  return values.length ? s / values.length : NaN;
}

export function variance(values: ArrayLike<number>): number {
  const stats = new RunningStats();
  for (let i = 0; i < values.length; i++) stats.push(values[i]);
  return stats.variance;
}

export function histogram(values: ArrayLike<number>, bins: number, min: number, max: number): Uint32Array {
  const counts = new Uint32Array(bins);
  const w = (max - min) / bins;
  for (let i = 0; i < values.length; i++) {
    const b = Math.floor((values[i] - min) / w);
    if (b >= 0 && b < bins) counts[b]++;
    else if (values[i] === max) counts[bins - 1]++;
  }
  return counts;
}
