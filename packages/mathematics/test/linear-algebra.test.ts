import { describe, expect, it } from 'vitest';
import {
  Matrix, mat4, vec3, cross, dot, normalize, length, symmetricEigen, symmetric3Eigenvalues,
  quatFromAxisAngle, quatRotate, quatMultiply, quatSlerp, quatToMatrix3,
} from '../src/index.ts';

describe('vectors', () => {
  it('cross product is orthogonal and follows right-hand rule', () => {
    const c = cross(vec3(1, 0, 0), vec3(0, 1, 0));
    expect(c).toEqual(vec3(0, 0, 1));
    const a = vec3(1.3, -2, 0.7);
    const b = vec3(0.2, 4, -1);
    const axb = cross(a, b);
    expect(dot(axb, a)).toBeCloseTo(0, 12);
    expect(dot(axb, b)).toBeCloseTo(0, 12);
  });
  it('normalize gives unit length and rejects zero', () => {
    expect(length(normalize(vec3(3, 4, 12)))).toBeCloseTo(1, 15);
    expect(() => normalize(vec3())).toThrow();
  });
});

describe('Matrix', () => {
  const A = Matrix.fromRows([
    [4, -2, 1],
    [3, 6, -4],
    [2, 1, 8],
  ]);
  it('inverse times matrix is identity', () => {
    const I = A.multiply(A.inverse());
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(I.get(i, j)).toBeCloseTo(i === j ? 1 : 0, 12);
  });
  it('determinant matches cofactor expansion', () => {
    const det = 4 * (6 * 8 - -4 * 1) - -2 * (3 * 8 - -4 * 2) + 1 * (3 * 1 - 6 * 2);
    expect(A.determinant()).toBeCloseTo(det, 10);
  });
  it('solves linear systems', () => {
    const x = A.solve([1, 2, 3]);
    const b = A.multiplyVector(x);
    expect(Array.from(b).map((v) => +v.toFixed(12))).toEqual([1, 2, 3]);
  });
  it('determinant of singular matrix is 0', () => {
    expect(Matrix.fromRows([[1, 2], [2, 4]]).determinant()).toBe(0);
  });
  it('affine transforms compose', () => {
    const m = mat4.translation(vec3(1, 2, 3)).multiply(mat4.rotationZ(Math.PI / 2));
    const p = mat4.transformPoint(m, vec3(1, 0, 0));
    expect(p.x).toBeCloseTo(1, 12);
    expect(p.y).toBeCloseTo(3, 12);
    expect(p.z).toBeCloseTo(3, 12);
  });
});

describe('quaternions', () => {
  it('rotates 90° about z', () => {
    const q = quatFromAxisAngle(vec3(0, 0, 1), Math.PI / 2);
    const v = quatRotate(q, vec3(1, 0, 0));
    expect(v.x).toBeCloseTo(0, 12);
    expect(v.y).toBeCloseTo(1, 12);
  });
  it('composition equals sequential rotation and matches matrix form', () => {
    const q1 = quatFromAxisAngle(vec3(1, 1, 0), 0.7);
    const q2 = quatFromAxisAngle(vec3(0, 1, 2), -1.1);
    const v = vec3(0.3, -0.5, 2);
    const a = quatRotate(quatMultiply(q2, q1), v);
    const b = quatRotate(q2, quatRotate(q1, v));
    const m = quatToMatrix3(quatMultiply(q2, q1)).multiplyVector([v.x, v.y, v.z]);
    expect(a.x).toBeCloseTo(b.x, 12);
    expect(a.z).toBeCloseTo(b.z, 12);
    expect(m[1]).toBeCloseTo(a.y, 12);
  });
  it('slerp halfway is half the angle', () => {
    const q = quatSlerp(quatFromAxisAngle(vec3(0, 0, 1), 0), quatFromAxisAngle(vec3(0, 0, 1), 1), 0.5);
    expect(2 * Math.acos(q.w)).toBeCloseTo(0.5, 12);
  });
});

describe('eigen decomposition', () => {
  it('Jacobi recovers A v = λ v for a symmetric matrix', () => {
    const A = Matrix.fromRows([
      [2, -1, 0],
      [-1, 2, -1],
      [0, -1, 2],
    ]);
    const { values, vectors } = symmetricEigen(A);
    // Known eigenvalues: 2 + √2, 2, 2 − √2
    expect(values[0]).toBeCloseTo(2 + Math.SQRT2, 12);
    expect(values[1]).toBeCloseTo(2, 12);
    expect(values[2]).toBeCloseTo(2 - Math.SQRT2, 12);
    for (let c = 0; c < 3; c++) {
      const v = [vectors.get(0, c), vectors.get(1, c), vectors.get(2, c)];
      const Av = A.multiplyVector(v);
      for (let i = 0; i < 3; i++) expect(Av[i]).toBeCloseTo(values[c] * v[i], 10);
    }
  });
  it('analytic 3×3 eigenvalues agree with Jacobi', () => {
    const [xx, yy, zz, xy, xz, yz] = [1.2, -0.4, 0.9, 0.3, -0.7, 0.25];
    const fast = symmetric3Eigenvalues(xx, yy, zz, xy, xz, yz);
    const { values } = symmetricEigen(Matrix.fromRows([[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]]));
    for (let i = 0; i < 3; i++) expect(fast[i]).toBeCloseTo(values[i], 10);
  });
});
