import { vec3, type Vec3 } from './vector.ts';

/**
 * Dense square matrices stored row-major in Float64Array.
 * (Rendering libraries use column-major float32; conversion happens at the render boundary.)
 */
export class Matrix {
  readonly data: Float64Array;
  constructor(
    readonly n: number,
    data?: ArrayLike<number>,
  ) {
    this.data = new Float64Array(n * n);
    if (data) {
      if (data.length !== n * n) throw new RangeError(`Matrix: expected ${n * n} entries, got ${data.length}`);
      this.data.set(data);
    }
  }

  static identity(n: number): Matrix {
    const m = new Matrix(n);
    for (let i = 0; i < n; i++) m.data[i * n + i] = 1;
    return m;
  }

  static fromRows(rows: readonly (readonly number[])[]): Matrix {
    return new Matrix(rows.length, rows.flat());
  }

  get(i: number, j: number): number {
    return this.data[i * this.n + j];
  }

  set(i: number, j: number, v: number): void {
    this.data[i * this.n + j] = v;
  }

  multiply(b: Matrix): Matrix {
    const n = this.n;
    if (b.n !== n) throw new RangeError('Matrix dimension mismatch');
    const out = new Matrix(n);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < n; k++) {
        const aik = this.data[i * n + k];
        if (aik === 0) continue;
        for (let j = 0; j < n; j++) out.data[i * n + j] += aik * b.data[k * n + j];
      }
    return out;
  }

  multiplyVector(v: ArrayLike<number>): Float64Array {
    const n = this.n;
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += this.data[i * n + j] * v[j];
      out[i] = s;
    }
    return out;
  }

  transpose(): Matrix {
    const n = this.n;
    const out = new Matrix(n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.data[j * n + i] = this.data[i * n + j];
    return out;
  }

  /** LU decomposition with partial pivoting (Doolittle). */
  lu(): { lu: Float64Array; perm: Int32Array; sign: number } {
    const n = this.n;
    const a = Float64Array.from(this.data);
    const perm = new Int32Array(n);
    for (let i = 0; i < n; i++) perm[i] = i;
    let sign = 1;
    for (let k = 0; k < n; k++) {
      let p = k;
      let max = Math.abs(a[k * n + k]);
      for (let i = k + 1; i < n; i++) {
        const v = Math.abs(a[i * n + k]);
        if (v > max) {
          max = v;
          p = i;
        }
      }
      if (max === 0) throw new RangeError('Matrix is singular');
      if (p !== k) {
        for (let j = 0; j < n; j++) {
          const t = a[k * n + j];
          a[k * n + j] = a[p * n + j];
          a[p * n + j] = t;
        }
        const t = perm[k];
        perm[k] = perm[p];
        perm[p] = t;
        sign = -sign;
      }
      for (let i = k + 1; i < n; i++) {
        const f = (a[i * n + k] /= a[k * n + k]);
        for (let j = k + 1; j < n; j++) a[i * n + j] -= f * a[k * n + j];
      }
    }
    return { lu: a, perm, sign };
  }

  determinant(): number {
    try {
      const { lu, sign } = this.lu();
      let d = sign;
      for (let i = 0; i < this.n; i++) d *= lu[i * this.n + i];
      return d;
    } catch {
      return 0;
    }
  }

  /** Solve A x = b. */
  solve(b: ArrayLike<number>): Float64Array {
    const n = this.n;
    const { lu, perm } = this.lu();
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = b[perm[i]];
      for (let j = 0; j < i; j++) s -= lu[i * n + j] * x[j];
      x[i] = s;
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = x[i];
      for (let j = i + 1; j < n; j++) s -= lu[i * n + j] * x[j];
      x[i] = s / lu[i * n + i];
    }
    return x;
  }

  inverse(): Matrix {
    const n = this.n;
    const out = new Matrix(n);
    const e = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      e.fill(0);
      e[j] = 1;
      const col = this.solve(e);
      for (let i = 0; i < n; i++) out.data[i * n + j] = col[i];
    }
    return out;
  }
}

/** 4×4 affine helpers (row-major, column vectors: p' = M p). */
export const mat4 = {
  translation(t: Vec3): Matrix {
    return Matrix.fromRows([
      [1, 0, 0, t.x],
      [0, 1, 0, t.y],
      [0, 0, 1, t.z],
      [0, 0, 0, 1],
    ]);
  },
  scaling(s: Vec3): Matrix {
    return Matrix.fromRows([
      [s.x, 0, 0, 0],
      [0, s.y, 0, 0],
      [0, 0, s.z, 0],
      [0, 0, 0, 1],
    ]);
  },
  rotationZ(theta: number): Matrix {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return Matrix.fromRows([
      [c, -s, 0, 0],
      [s, c, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ]);
  },
  transformPoint(m: Matrix, p: Vec3): Vec3 {
    const r = m.multiplyVector([p.x, p.y, p.z, 1]);
    return vec3(r[0] / r[3], r[1] / r[3], r[2] / r[3]);
  },
};
