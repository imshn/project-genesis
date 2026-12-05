/**
 * Fast Fourier transforms (iterative radix-2 Cooley–Tukey). Sizes must be powers of two.
 * Convention: forward X_k = Σ x_n e^{−2πi kn/N}; inverse includes the 1/N factor.
 */

export function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/** In-place 1-D complex FFT on (re, im) starting at `offset` with element `stride`. */
export function fft1d(re: Float64Array, im: Float64Array, n: number, inverse = false, offset = 0, stride = 1): void {
  if (!isPowerOfTwo(n)) throw new RangeError(`FFT size must be a power of two, got ${n}`);
  // bit reversal
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = offset + i * stride;
      const b = offset + j * stride;
      let t = re[a];
      re[a] = re[b];
      re[b] = t;
      t = im[a];
      im[a] = im[b];
      im[b] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = offset + (i + j) * stride;
        const b = offset + (i + j + len / 2) * stride;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[offset + i * stride] /= n;
      im[offset + i * stride] /= n;
    }
  }
}

/** In-place 3-D FFT of an n×n×n grid stored with index (x·n + y)·n + z. */
export function fft3d(re: Float64Array, im: Float64Array, n: number, inverse = false): void {
  if (re.length !== n * n * n || im.length !== n * n * n) throw new RangeError('fft3d: array size mismatch');
  const n2 = n * n;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) fft1d(re, im, n, inverse, (x * n + y) * n, 1);
  for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) fft1d(re, im, n, inverse, x * n2 + z, n);
  for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) fft1d(re, im, n, inverse, y * n + z, n2);
}

/** Signed wavenumber index for FFT bin i of an n-point transform: 0..n/2−1, −n/2..−1. */
export function fftFrequencyIndex(i: number, n: number): number {
  return i < n / 2 ? i : i - n;
}
