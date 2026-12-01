import type { Rgb } from "@domain/palette";
import type { Vec3 } from "@domain/vec3";

export type Quat = readonly [number, number, number, number];

/** One axis-aligned 3D gaussian: a soft coloured blob in space. */
export interface Splat {
  readonly position: Vec3;
  /** Standard deviation along each of the splat's own axes (world axes unless rotated). */
  readonly scale: Vec3;
  /**
   * Optional orientation as a unit quaternion [w, x, y, z]. Turns the blob into a stroke that can point any
   * way: one long thin splat draws a feather, petal or blade of grass that would otherwise take a chain of dots.
   */
  readonly rotation?: Quat;
  readonly color: Rgb;
  readonly opacity: number;
  /** Optional skinning-lite: which limb/element this splat belongs to and how far along it (0..1). */
  readonly rig?: { readonly group: number; readonly weight: number };
}

/** The rotation that turns the x axis to point along `dir`, then rolls `roll` radians about it. */
export function quatAlong(dir: Vec3, roll = 0): Quat {
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const [dx, dy, dz] = [dir[0] / len, dir[1] / len, dir[2] / len];
  // shortest arc from +x to dir
  let [w, x, y, z] = [1 + dx, 0, -dz, dy];
  if (w < 1e-6) [w, x, y, z] = [0, 0, 0, 1]; // dir is -x: half-turn about z
  const n = Math.hypot(w, x, y, z);
  [w, x, y, z] = [w / n, x / n, y / n, z / n];
  if (roll === 0) return [w, x, y, z];
  // then roll about the local x axis: q * (cos r/2, sin r/2, 0, 0)
  const [c, s] = [Math.cos(roll / 2), Math.sin(roll / 2)];
  return [w * c - x * s, w * s + x * c, y * c + z * s, z * c - y * s];
}

/** Rotation matrix rows of a unit quaternion. */
export function quatMatrix(q: Quat): readonly [Vec3, Vec3, Vec3] {
  const [w, x, y, z] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

/** A stroke along `dir` lying flat against a surface: its thin axis turned to the surface `normal`. */
export function quatFacing(dir: Vec3, normal: Vec3): Quat {
  const m = quatMatrix(quatAlong(dir));
  const ny = normal[0] * m[0][1] + normal[1] * m[1][1] + normal[2] * m[2][1];
  const nz = normal[0] * m[0][2] + normal[1] * m[1][2] + normal[2] * m[2][2];
  return quatAlong(dir, ny === 0 && nz === 0 ? 0 : Math.atan2(-ny, nz));
}

/** The rotation that applies `b` first, then `a` (the Hamilton product a * b). */
export function quatMul(a: Quat, b: Quat): Quat {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

/** The rotation of `angle` radians about the unit `axis`. */
export const quatAxis = (axis: Vec3, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
};

/** A rotation seen in the mirror y -> -y (a reflection about the water line); its own inverse. */
export const quatMirrorY = (q: Quat): Quat => [q[0], -q[1], q[2], -q[3]];
