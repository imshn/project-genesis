import { vec3, type Vec3 } from './vector.ts';
import { Matrix } from './matrix.ts';

/** Unit quaternions for rotations, q = w + xi + yj + zk. */
export interface Quat {
  readonly w: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const quat = (w = 1, x = 0, y = 0, z = 0): Quat => ({ w, x, y, z });

export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const l = Math.hypot(axis.x, axis.y, axis.z);
  const s = Math.sin(angle / 2) / l;
  return quat(Math.cos(angle / 2), axis.x * s, axis.y * s, axis.z * s);
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  return quat(
    a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  );
}

export const quatConjugate = (q: Quat): Quat => quat(q.w, -q.x, -q.y, -q.z);

export function quatNormalize(q: Quat): Quat {
  const l = Math.hypot(q.w, q.x, q.y, q.z);
  return quat(q.w / l, q.x / l, q.y / l, q.z / l);
}

/** Rotate v by unit quaternion q: v' = q v q*. */
export function quatRotate(q: Quat, v: Vec3): Vec3 {
  const p = quatMultiply(quatMultiply(q, quat(0, v.x, v.y, v.z)), quatConjugate(q));
  return vec3(p.x, p.y, p.z);
}

/** Spherical linear interpolation along the shortest arc. */
export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let cos = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z;
  let bb = b;
  if (cos < 0) {
    cos = -cos;
    bb = quat(-b.w, -b.x, -b.y, -b.z);
  }
  if (cos > 0.9995) {
    return quatNormalize(
      quat(a.w + t * (bb.w - a.w), a.x + t * (bb.x - a.x), a.y + t * (bb.y - a.y), a.z + t * (bb.z - a.z)),
    );
  }
  const theta = Math.acos(cos);
  const s = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / s;
  const wb = Math.sin(t * theta) / s;
  return quat(wa * a.w + wb * bb.w, wa * a.x + wb * bb.x, wa * a.y + wb * bb.y, wa * a.z + wb * bb.z);
}

export function quatToMatrix3(q: Quat): Matrix {
  const { w, x, y, z } = q;
  return Matrix.fromRows([
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ]);
}
